/**
 * 7 GÜNLÜK GEÇİŞ — uçtan uca, gerçek (deneme) veritabanında: anahtar kapalıyken satılmaz, onay kutusu zorunlu,
 * yüksek plan/kupon/yabancı hesap engellenir, ödeme tamamlanınca Plus 7 gün açılır, iade edilmez, süre bitince FREE.
 * PayTR / fatura servisi / e-posta SAHTEDİR (dışarı istek gitmez).
 */
import { createHmac } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const smtp = vi.hoisted(() => ({ send: vi.fn(async (_m: { subject: string; text: string }) => ({})) }));
vi.mock("nodemailer", () => ({ default: { createTransport: () => ({ sendMail: smtp.send, verify: async () => true }) } }));
vi.mock("../lib/feature-switches.js", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  invoicingPaused: vi.fn(async () => false),
  exportExemptionOpen: vi.fn(async () => false),
  foreignPaymentsOpen: vi.fn(async () => false),
}));

const apiRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const dbDir = mkdtempSync(join(tmpdir(), "nbpdf-gecis-"));
Object.assign(process.env, {
  DATABASE_URL: `file:${join(dbDir, "gecis.db").split(sep).join("/")}`,
  PAYMENTS_PROVIDER: "paytr",
  PAYTR_MERCHANT_ID: "100000",
  PAYTR_MERCHANT_KEY: "test-key",
  PAYTR_MERCHANT_SALT: "test-salt",
  PAYTR_TEST_MODE: "true",
  INVOICE_DELAY_HOURS: "0",
  BILLING_ENCRYPTION_KEY: process.env.BILLING_ENCRYPTION_KEY || "a".repeat(64),
  JWT_ACCESS_SECRET: process.env.JWT_ACCESS_SECRET || "x".repeat(40),
  JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET || "y".repeat(40),
});
execFileSync(process.execPath, [join(apiRoot, "node_modules", "prisma", "build", "index.js"), "db", "push"], {
  cwd: apiRoot,
  env: process.env,
  stdio: "pipe",
});

const { prisma } = await import("../lib/prisma.js");
const { initializePaymentsController } = await import("../modules/payment/payments.controller.js");
const { processRefund } = await import("../modules/payment/payment.service.js");
const { PLAN_CHECKOUT_WHERE } = await import("../modules/payment/subscription-period.js");
const { getSubscriptionStatus } = await import("../modules/subscription/subscription.service.js");
const { processPaytrNotification } = await import("../modules/payment/paytr/paytr.notify.js");
const { setSetting } = await import("../lib/site-config.service.js");
const { SITE_SETTING_KEYS } = await import("../lib/site-setting-keys.js");

type Form = Record<string, string>;
const paytrForms: Form[] = [];
const invoices: Array<Record<string, unknown>> = [];

beforeAll(() => {
  vi.stubGlobal("fetch", async (url: unknown, init?: { body?: unknown }) => {
    const u = String(url);
    const reply = (body: unknown) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });
    if (u.includes("get-token")) {
      paytrForms.push(Object.fromEntries(new URLSearchParams(String(init?.body ?? ""))) as Form);
      return reply({ status: "success", token: "tkn" });
    }
    if (u.endsWith("/api/internal/invoice")) {
      invoices.push(JSON.parse(String(init?.body)));
      return reply({ success: true, invoice_id: `F-${invoices.length}`, invoice_number: `NB${invoices.length}` });
    }
    throw new Error(`beklenmeyen dış istek: ${u}`);
  });
});

afterAll(async () => {
  vi.unstubAllGlobals();
  await prisma.$disconnect();
  try {
    rmSync(dbDir, { recursive: true, force: true });
  } catch {
    /* Windows dosyayı kısa süre kilitli tutabilir */
  }
});

let seq = 0;
async function makeUser(plan: "FREE" | "STARTER" | "PLUS" | "PRO" = "FREE", opts: { expiredDays?: number; country?: string } = {}) {
  seq += 1;
  const expiry = plan === "FREE" ? null : new Date(Date.now() + (opts.expiredDays ? -opts.expiredDays : 12) * 24 * 60 * 60 * 1000);
  const organization = await prisma.organization.create({
    data: { name: `o${seq}`, slug: `gecis-${seq}-${Date.now()}`, plan, ...(plan === "FREE" ? {} : { subscriptionStatus: "active" as const }), subscriptionExpiry: expiry },
  });
  const user = await prisma.user.create({
    data: {
      email: `gecis${seq}@example.test`,
      passwordHash: "x",
      firstName: "Deneme",
      lastName: "Müşteri",
      organizationId: organization.id,
      isVerified: true,
      plan,
      preferredLanguage: "tr",
      phone: "0532 111 22 33",
      billingAddressLine: "Örnek Mahallesi Deneme Sokak No 5",
      billingDistrict: "Kadıköy",
      city: "İstanbul",
      billingCountryCode: opts.country ?? "TR",
      distanceSalesConsentedAt: new Date(),
      withdrawalWaivedAt: new Date(),
      guardianDeclaredAt: new Date(),
    },
  });
  return user.id;
}

const consent = { termsAccepted: true, noRefundAccepted: true, documentVersion: "2026-12-15-bilet" };

async function call(userId: string, body: Record<string, unknown>, plan = "FREE") {
  let status = 0;
  let json: Record<string, unknown> = {};
  const res = {
    status(code: number) {
      status = code;
      return this;
    },
    json(value: Record<string, unknown>) {
      json = value;
      return this;
    },
  };
  await initializePaymentsController(
    { authUser: { id: userId, plan, role: "USER" }, body: { currency: "TRY", billingCycle: "MONTHLY", planId: "PLUS", shortPass: true, consent, ...body }, headers: {}, ip: "81.2.3.4", socket: {} } as never,
    res as never,
  );
  expect(status).toBe(200);
  const checkout = await prisma.paymentCheckout.findUniqueOrThrow({ where: { conversationId: String(json.conversationId) } });
  return { checkout, form: paytrForms.at(-1)! };
}

function notification(form: Form) {
  const amount = form.payment_amount!;
  const hash = createHmac("sha256", "test-key").update(`${form.merchant_oid}test-salt` + `success${amount}`).digest("base64");
  return { merchant_oid: form.merchant_oid, status: "success", total_amount: amount, payment_amount: amount, hash, test_mode: "1", currency: "TL" };
}

async function setSwitch(open: boolean) {
  await setSetting(SITE_SETTING_KEYS.GLOBAL_FLAGS, { featureFlags: open ? { shortPassDisabled: false } : {} });
  // Ayar önbelleği: yeni değerin hemen okunması için tazele.
  const mod = await import("../lib/site-config.service.js");
  mod.clearAllSettingCache();
}

describe("7 Günlük Geçiş — satış anahtarı ve onay", () => {
  it("anahtar kapalıyken (varsayılan) satılmaz: 403", async () => {
    await setSwitch(false);
    const id = await makeUser("FREE");
    await expect(call(id, {})).rejects.toMatchObject({ statusCode: 403, message: expect.stringMatching(/satışta değil/) });
    expect(await prisma.paymentCheckout.count({ where: { userId: id } })).toBe(0);
  });

  it("onay kutusu işaretlenmeden satılmaz: 403 (ödeme kaydı oluşmaz)", async () => {
    await setSwitch(true);
    const id = await makeUser("FREE");
    await expect(call(id, { consent: undefined })).rejects.toMatchObject({ statusCode: 403, message: expect.stringMatching(/iade edilmez/) });
    await expect(call(id, { consent: { ...consent, noRefundAccepted: false } })).rejects.toMatchObject({ statusCode: 403 });
    expect(await prisma.paymentCheckout.count({ where: { userId: id } })).toBe(0);
  });

  it("Pro / Başlangıç / İşletme aktifken 400 ve açık neden; kupon 400; USD 400; yabancı hesap 400", async () => {
    await setSwitch(true);
    for (const plan of ["PRO", "STARTER"] as const) {
      const id = await makeUser(plan);
      await expect(call(id, {}, plan)).rejects.toMatchObject({ statusCode: 400, message: expect.stringMatching(/aktif/) });
    }
    const free = await makeUser("FREE");
    await expect(call(free, { couponCode: "INDIRIM" })).rejects.toMatchObject({ statusCode: 400, message: expect.stringMatching(/kupon/i) });
    await expect(call(free, { applyExitIntentDiscount: true })).rejects.toMatchObject({ statusCode: 400 });
    await expect(call(free, { currency: "USD" })).rejects.toMatchObject({ statusCode: 400 });
    await expect(call(free, { planId: "PRO" })).rejects.toMatchObject({ statusCode: 400 });
    await expect(call(free, { billingCycle: "YEARLY" })).rejects.toMatchObject({ statusCode: 400 });
    const foreign = await makeUser("FREE", { country: "DE" });
    await expect(call(foreign, {})).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe("7 Günlük Geçiş — satın alma, iade yok, süre bitişi", () => {
  it("anahtar açık: FREE hesap 149 TL öder; onay kaydı yazılır; ödeme sonrası Plus 7 gün; fatura adı ayrı", async () => {
    await setSwitch(true);
    const id = await makeUser("FREE");
    const { checkout, form } = await call(id, {});
    expect(checkout.plan).toBe("PLUS");
    expect(checkout.subscriptionDays).toBe(7);
    expect(checkout.priceTry).toBe("149.00");
    expect(checkout.couponId).toBeNull();
    expect(checkout.discountPercent).toBeNull();
    expect(checkout.contractVersion).toBe("2026-12-15-bilet");
    expect(checkout.withdrawalWaivedAt).not.toBeNull();
    expect(Number(form.payment_amount)).toBe(14900);

    const before = invoices.length;
    expect((await processPaytrNotification(notification(form))).kind).toBe("ok");
    const user = await prisma.user.findUniqueOrThrow({ where: { id }, include: { organization: true } });
    expect(user.plan).toBe("PLUS");
    expect(user.organization?.plan).toBe("PLUS");
    const days = (user.organization!.subscriptionExpiry!.getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(6.99);
    expect(days).toBeLessThan(7.01);
    await vi.waitFor(() => expect(invoices.length).toBe(before + 1), { timeout: 5000 });
    expect(JSON.stringify(invoices.at(-1))).toContain("Plus 7 Günlük Geçiş (7 Gün)");
  });

  it("iade edilmez: otomatik 7 gün iadesi reddedilir, iade uygunluk filtresi bileti görmez; yönetici zorlaması geçer", async () => {
    await setSwitch(true);
    const id = await makeUser("FREE");
    const { checkout, form } = await call(id, {});
    await processPaytrNotification(notification(form));
    expect(await processRefund(checkout.conversationId, "müşteri istedi")).toEqual({ ok: false, reason: "no_refund_final" });
    expect(await prisma.paymentCheckout.count({ where: { userId: id, status: "completed", ...PLAN_CHECKOUT_WHERE } })).toBe(0);
    expect((await prisma.user.findUniqueOrThrow({ where: { id } })).plan).toBe("PLUS");
    // Bizden kaynaklanan hata için yönetici zorlaması mümkündür (hesap Ücretsiz'e döner).
    const forced = await processRefund(checkout.conversationId, "çift çekim", undefined, { ignoreWindow: true, allowUsedCredits: true });
    expect(forced.ok).toBe(true);
    expect((await prisma.user.findUniqueOrThrow({ where: { id } })).plan).toBe("FREE");
  });

  it("süre bitince hesap kendiliğinden Ücretsiz plana döner (mevcut abonelik bitiş mekanizması)", async () => {
    await setSwitch(true);
    const id = await makeUser("FREE");
    const { form } = await call(id, {});
    await processPaytrNotification(notification(form));
    const u = await prisma.user.findUniqueOrThrow({ where: { id } });
    await prisma.organization.update({ where: { id: u.organizationId! }, data: { subscriptionExpiry: new Date(Date.now() - 60_000) } });
    const status = await getSubscriptionStatus(id);
    expect(status.plan).toBe("FREE");
    expect((await prisma.user.findUniqueOrThrow({ where: { id } })).plan).toBe("FREE");
  });

  it("zaten Plus olan hesap alabilir; süre mevcut bitişin ÜSTÜNE eklenir (gün kaybı yok)", async () => {
    await setSwitch(true);
    const id = await makeUser("PLUS");
    const before = (await prisma.organization.findFirstOrThrow({ where: { members: { some: { id } } } })).subscriptionExpiry!;
    const { form } = await call(id, {}, "PLUS");
    await processPaytrNotification(notification(form));
    const after = (await prisma.organization.findFirstOrThrow({ where: { members: { some: { id } } } })).subscriptionExpiry!;
    expect(Math.round((after.getTime() - before.getTime()) / 86_400_000)).toBe(7);
  });

  it("bitmiş (eski) Pro hesabı Ücretsiz sayılır ve alabilir", async () => {
    await setSwitch(true);
    const id = await makeUser("PRO", { expiredDays: 3 });
    const { checkout } = await call(id, {}, "PRO");
    expect(checkout.plan).toBe("PLUS");
  });
});

describe("iade garantisi kapsamı — Başlangıç ve bilet iade dışı, Plus iadeli, eski Başlangıç iadeli", () => {
  const starterBody = { planId: "STARTER", shortPass: false, consent: { ...consent, documentVersion: "2026-12-15-iadesiz" } };

  it("yeni Başlangıç ödemesi: onay şart (403), onayla alınır, noRefund yazılır, otomatik iade reddedilir, iade filtresi görmez", async () => {
    const id = await makeUser("FREE");
    await expect(call(id, { ...starterBody, consent: undefined })).rejects.toMatchObject({ statusCode: 403, message: expect.stringMatching(/iade edilmez/) });
    await expect(call(id, { ...starterBody, consent: consent })).rejects.toMatchObject({ statusCode: 403 }); // bilet etiketi Başlangıç'ta geçmez
    const { checkout, form } = await call(id, starterBody);
    expect(checkout.noRefund).toBe(true);
    expect(checkout.contractVersion).toBe("2026-12-15-iadesiz");
    await processPaytrNotification(notification(form));
    expect(await processRefund(checkout.conversationId, "istedi")).toEqual({ ok: false, reason: "no_refund_final" });
    expect(await prisma.paymentCheckout.count({ where: { userId: id, status: "completed", ...PLAN_CHECKOUT_WHERE } })).toBe(0);
  });

  it("ESKİ Başlangıç ödemesi (noRefund=false) o günkü 7 günlük iade sözüne bağlı kalır: iade edilir", async () => {
    const id = await makeUser("FREE");
    const u = await prisma.user.findUniqueOrThrow({ where: { id } });
    await prisma.user.update({ where: { id }, data: { plan: "STARTER" } });
    await prisma.paymentCheckout.create({
      data: { conversationId: `eski-${id}`, userId: id, organizationId: u.organizationId, plan: "STARTER", status: "completed", priceTry: "129.00", completedAt: new Date() },
    });
    expect(await prisma.paymentCheckout.count({ where: { userId: id, status: "completed", ...PLAN_CHECKOUT_WHERE } })).toBe(1);
    expect((await processRefund(`eski-${id}`, "müşteri istedi")).ok).toBe(true);
  });

  it("Plus ödemesi iadelidir (noRefund=false, filtre görür, iade edilir)", async () => {
    const id = await makeUser("FREE");
    const { checkout, form } = await call(id, { planId: "PLUS", shortPass: false, consent: undefined });
    expect(checkout.noRefund).toBe(false);
    await processPaytrNotification(notification(form));
    expect(await prisma.paymentCheckout.count({ where: { userId: id, status: "completed", ...PLAN_CHECKOUT_WHERE } })).toBe(1);
    expect((await processRefund(checkout.conversationId, "istedi")).ok).toBe(true);
  });

  it("7 günlük bilet noRefund=true yazılır", async () => {
    const id = await makeUser("FREE");
    await setSwitch(true);
    expect((await call(id, {})).checkout.noRefund).toBe(true);
  });
});

describe("CV Geçişi — iade yok onayı sunucuda zorunlu", () => {
  async function cv(userId: string, body: Record<string, unknown>) {
    const { createCvPassCheckoutController } = await import("../modules/payment/payment.controller.js");
    let status = 0;
    let json: Record<string, unknown> = {};
    const res = { status(c: number) { status = c; return this; }, json(v: Record<string, unknown>) { json = v; return this; } };
    await createCvPassCheckoutController({ authUser: { id: userId, plan: "FREE", role: "USER" }, body, headers: {}, ip: "81.2.3.4", socket: {} } as never, res as never);
    return { status, json };
  }
  it("onay yoksa 403 ve kayıt oluşmaz; onayla alınır ve sürüm ödeme kaydına yazılır", async () => {
    const id = await makeUser("FREE");
    await expect(cv(id, { passId: "cv-7d" })).rejects.toMatchObject({ statusCode: 403, message: expect.stringMatching(/iade yapılmaz/) });
    await expect(cv(id, { passId: "cv-7d", consent: { termsAccepted: true, noRefundAccepted: false, documentVersion: "2026-12-15" } })).rejects.toMatchObject({ statusCode: 403 });
    expect(await prisma.paymentCheckout.count({ where: { userId: id } })).toBe(0);
    const r = await cv(id, { passId: "cv-7d", consent: { termsAccepted: true, noRefundAccepted: true, documentVersion: "2026-12-15" } });
    expect(r.status).toBe(200);
    const row = await prisma.paymentCheckout.findFirstOrThrow({ where: { userId: id } });
    expect(row.cvPassHours).toBe(168);
    expect(row.contractVersion).toBe("2026-12-15");
    expect(row.withdrawalWaivedAt).not.toBeNull();
  });
});

describe("Plus + 7 Günlük Geçiş: aylık Plus iade edilince geçiş günleri silinmez", () => {
  const plusBody = { planId: "PLUS", shortPass: false, consent: undefined };
  async function daysLeft(id: string) {
    const u = await prisma.user.findUniqueOrThrow({ where: { id }, include: { organization: true } });
    return { plan: u.plan, days: u.organization?.subscriptionExpiry ? (u.organization.subscriptionExpiry.getTime() - Date.now()) / 86_400_000 : null };
  }
  it("önce aylık Plus, sonra geçiş, sonra aylık iade: hesap Plus kalır, ~7 gün kalır", async () => {
    await setSwitch(true);
    const id = await makeUser("FREE");
    const monthly = await call(id, plusBody);
    await processPaytrNotification(notification(monthly.form));
    const pass = await call(id, {});
    await processPaytrNotification(notification(pass.form));
    expect((await daysLeft(id)).days).toBeGreaterThan(36.9);
    expect((await processRefund(monthly.checkout.conversationId, "istedi")).ok).toBe(true);
    const after = await daysLeft(id);
    expect(after.plan).toBe("PLUS");
    expect(after.days).toBeGreaterThan(6.9);
    expect(after.days).toBeLessThan(7.1);
  });
  it("önce geçiş, sonra aylık Plus, sonra aylık iade: hesap Plus kalır, ~7 gün kalır", async () => {
    await setSwitch(true);
    const id = await makeUser("FREE");
    const pass = await call(id, {});
    await processPaytrNotification(notification(pass.form));
    const monthly = await call(id, plusBody);
    await processPaytrNotification(notification(monthly.form));
    expect((await daysLeft(id)).days).toBeGreaterThan(36.9);
    expect((await processRefund(monthly.checkout.conversationId, "istedi")).ok).toBe(true);
    const after = await daysLeft(id);
    expect(after.plan).toBe("PLUS");
    expect(after.days).toBeGreaterThan(6.9);
    expect(after.days).toBeLessThan(7.1);
  });
  it("panelden süresiz/geçici Plus verilmiş hesaba geçiş satılmaz (süre kısalmaz)", async () => {
    await setSwitch(true);
    const id = await makeUser("PLUS");
    const u = await prisma.user.findUniqueOrThrow({ where: { id } });
    await prisma.organization.update({ where: { id: u.organizationId! }, data: { subscriptionExpiry: null } });
    await expect(call(id, {})).rejects.toMatchObject({ statusCode: 400, message: expect.stringMatching(/panelden/) });
    await prisma.organization.update({ where: { id: u.organizationId! }, data: { subscriptionExpiry: new Date(Date.now() + 10 * 864e5), overrideExpiresAt: new Date(Date.now() + 2 * 864e5), basePlan: "FREE" } });
    await expect(call(id, {})).rejects.toMatchObject({ statusCode: 400 });
  });
  it("eski onay sürümü sunucuda reddedilir", async () => {
    await setSwitch(true);
    const id = await makeUser("FREE");
    await expect(call(id, { consent: { ...consent, documentVersion: "2026-12-01-bilet" } })).rejects.toMatchObject({ statusCode: 403 });
  });
});
