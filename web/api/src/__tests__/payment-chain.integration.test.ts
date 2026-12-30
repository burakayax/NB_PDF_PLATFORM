/**
 * ÖDEME → PLAN/KOLTUK → FATURA → İADE zinciri, gerçek (deneme) veritabanında uçtan uca.
 *
 * PayTR, fatura servisi ve e-posta SAHTEDİR (dışarıya istek gitmez); aradaki her adım gerçek koddur:
 * ödeme başlatma ucu, PayTR formu ve imzası, imzalı bildirim işleme, plan/koltuk açma,
 * faturaya giden bilgiler ve iade.
 */
import { createHmac } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// E-posta en alt katmanda sahtedir: bu testten dışarıya hiçbir ileti çıkamaz.
const smtp = vi.hoisted(() => ({ send: vi.fn(async (_m: { subject: string; text: string }) => ({})) }));
vi.mock("nodemailer", () => ({ default: { createTransport: () => ({ sendMail: smtp.send, verify: async () => true }) } }));
vi.mock("../lib/feature-switches.js", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  invoicingPaused: vi.fn(async () => false),
  exportExemptionOpen: vi.fn(async () => false),
  foreignPaymentsOpen: vi.fn(async () => false),
}));

const apiRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const dbDir = mkdtempSync(join(tmpdir(), "nbpdf-pay-"));
Object.assign(process.env, {
  DATABASE_URL: `file:${join(dbDir, "pay.db").split(sep).join("/")}`,
  PAYMENTS_PROVIDER: "paytr",
  PAYTR_MERCHANT_ID: "100000",
  PAYTR_MERCHANT_KEY: "test-key",
  PAYTR_MERCHANT_SALT: "test-salt",
  PAYTR_TEST_MODE: "true",
  INVOICE_DELAY_HOURS: "0",
  BILLING_ENCRYPTION_KEY: process.env.BILLING_ENCRYPTION_KEY || "a".repeat(64),
});
execFileSync(process.execPath, [join(apiRoot, "node_modules", "prisma", "build", "index.js"), "db", "push"], {
  cwd: apiRoot,
  env: process.env,
  stdio: "pipe",
});

const { prisma } = await import("../lib/prisma.js");
const { initializePaymentsController } = await import("../modules/payment/payments.controller.js");
const { createTopupCheckoutController, createCvPassCheckoutController } = await import("../modules/payment/payment.controller.js");
const CONSENT = { termsAccepted: true, noRefundAccepted: true, documentVersion: "2026-12-01" };
const { cancelSubscriptionController } = await import("../modules/subscription/subscription.controller.js");
const { getAiQuota, reserveAiQuota, currentYearMonth } = await import("../modules/ai/ai.quota.js");
const { AI_HOLD_DAYS } = await import("../modules/ai/ai-refund-hold.js");
const { unlockAiHoldController } = await import("../modules/ai/ai.controller.js");
const { REFUND_WINDOW_DAYS } = await import("../modules/payment/payment.service.js");
const { TOPUP_PACKS } = await import("../lib/plan-catalogue.js");
const { processPaytrNotification } = await import("../modules/payment/paytr/paytr.notify.js");
const { executeAdminRefund } = await import("../modules/payment/admin-refund.service.js");
const { processDueInvoices } = await import("../modules/payment/invoice-schedule.service.js");
const { triggerInvoiceGeneration } = await import("../modules/payment/payment.service.js");

const mails = () => smtp.send.mock.calls.map(([m]) => m);
const subjects = () => mails().map((m) => m.subject);

const DAY = 24 * 60 * 60 * 1000;
type Form = Record<string, string>;
const paytrForms: Form[] = [];
const invoices: Array<Record<string, unknown> & { paidPrice: number; basketItems: Array<{ name: string; price: number }> }> = [];
const refunds: Form[] = [];
let failRefund = false;
/** Yalnız bu ödeme numarasının iadesi reddedilir. */
let failRefundOid = "";

beforeAll(() => {
  vi.stubGlobal("fetch", async (url: unknown, init?: { body?: unknown }) => {
    const u = String(url);
    const reply = (body: unknown) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });
    const form = () => Object.fromEntries(new URLSearchParams(String(init?.body ?? ""))) as Form;
    if (u.includes("get-token")) {
      paytrForms.push(form());
      return reply({ status: "success", token: "tkn" });
    }
    if (u.includes("/odeme/iade")) {
      if (failRefund || (failRefundOid && form().merchant_oid === failRefundOid)) return reply({ status: "error", err_no: "001", err_msg: "deneme reddi" });
      refunds.push(form());
      return reply({ status: "success" });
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

let userId = "";
let orgId = "";

function response() {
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
  return { res: res as never, status: () => status, json: () => json };
}

const request = (actorId: string, body: Record<string, unknown>) =>
  ({ authUser: { id: actorId, plan: "BUSINESS", role: "USER" }, body, headers: {}, ip: "81.2.3.4", socket: {} }) as never;

async function start(body: Record<string, unknown>, actorId = userId) {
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
    {
      authUser: { id: actorId, plan: "FREE", role: "USER" },
      body: { currency: "TRY", billingCycle: "MONTHLY", ...body },
      headers: {},
      ip: "81.2.3.4",
      socket: {},
    } as never,
    res as never,
  );
  expect(status).toBe(200);
  const conversationId = String(json.conversationId);
  const checkout = await prisma.paymentCheckout.findUniqueOrThrow({ where: { conversationId } });
  return { checkout, form: paytrForms.at(-1)! };
}

/** PayTR'nin gönderdiği imzalı bildirim. */
function notification(form: Form, over: Partial<{ status: string; amount: string; hash: string }> = {}) {
  const status = over.status ?? "success";
  const amount = over.amount ?? form.payment_amount!;
  const hash =
    over.hash ?? createHmac("sha256", "test-key").update(`${form.merchant_oid}test-salt${status}${amount}`).digest("base64");
  return { merchant_oid: form.merchant_oid, status, total_amount: amount, payment_amount: amount, hash, test_mode: "1", currency: "TL" };
}

/** Fatura servisine istek ödeme yanıtından sonra gidebilir; gelene kadar beklenir. */
async function invoiceCount(n: number) {
  await vi.waitFor(() => expect(invoices.length).toBe(n), { timeout: 5000 });
}

const team = () => prisma.team.findUniqueOrThrow({ where: { ownerId: userId }, include: { seatGrants: true } });
const org = () => prisma.organization.findUniqueOrThrow({ where: { id: orgId } });
const kurus = (try_: number) => String(Math.round(try_ * 100));

describe("ödeme → plan/koltuk → fatura → iade", () => {
  let monthSeatConversation = "";

  beforeAll(async () => {
    const organization = await prisma.organization.create({ data: { name: "pay", slug: `pay-${Date.now()}`, plan: "FREE" } });
    orgId = organization.id;
    const user = await prisma.user.create({
      data: {
        email: "musteri@example.test",
        passwordHash: "x",
        firstName: "Deneme",
        lastName: "Müşteri",
        organizationId: orgId,
        isVerified: true,
        preferredLanguage: "tr",
        phone: "0532 111 22 33",
        billingAddressLine: "Örnek Mahallesi Deneme Sokak No 5",
        billingDistrict: "Kadıköy",
        city: "İstanbul",
        billingCountryCode: "TR",
        distanceSalesConsentedAt: new Date(),
        withdrawalWaivedAt: new Date(),
        guardianDeclaredAt: new Date(),
      },
    });
    userId = user.id;
  });

  it("yıllık Business: ekrandaki tutar PayTR'ye gider, plan açılır, fatura aynı tutarla kesilir", async () => {
    const { checkout, form } = await start({ planId: "BUSINESS", billingCycle: "YEARLY" });
    expect(form.payment_amount).toBe(kurus(Number(checkout.priceTry)));
    expect(Buffer.from(form.user_basket!, "base64").toString("utf8")).toContain("1 yıl");
    expect(form.user_phone).toBe("05321112233");
    expect(checkout.billingCycle).toBe("YEARLY");
    // Bildirim gelmeden hiçbir hak açılmaz.
    expect((await org()).plan).toBe("FREE");

    expect((await processPaytrNotification(notification(form))).kind).toBe("ok");
    const o = await org();
    expect(o.plan).toBe("BUSINESS");
    expect(Math.round((o.subscriptionExpiry!.getTime() - Date.now()) / DAY)).toBe(365);
    expect((await team()).extraSeats).toBe(0);

    await invoiceCount(1);
    expect(invoices[0]!.paidPrice).toBe(Number(checkout.priceTry));
    expect(invoices[0]!.basketItems[0]!.name).toBe("İşletme Abonelik (1 Yıllık)");
    expect(String(invoices[0]!.paymentId)).toBe(`paytr:${form.merchant_oid}`);
    const record = await prisma.invoice.findUniqueOrThrow({ where: { checkoutId: checkout.id } });
    expect(Number(record.grossAmount)).toBe(Number(checkout.priceTry));
    expect(Number(record.netAmount) + Number(record.kdvAmount)).toBeCloseTo(Number(checkout.priceTry), 2);
  });

  it("yanlış imza ve yanlış tutar hak açmaz", async () => {
    const { checkout, form } = await start({ planId: "BUSINESS", seatsOnly: true, extraSeats: 1, seatTerm: "MONTH" });
    expect((await processPaytrNotification(notification(form, { hash: "sahte" }))).kind).toBe("reject");
    await processPaytrNotification(notification(form, { amount: "100" }));
    expect((await team()).seatGrants).toHaveLength(0);
    expect((await prisma.paymentCheckout.findUniqueOrThrow({ where: { id: checkout.id } })).status).toBe("pending");
  });

  it("yıllık müşteri 1 aylık koltuk alır: tek aylık fiyat, kendi bitiş tarihi, çift bildirimde tek koltuk", async () => {
    const before = invoices.length;
    const { checkout, form } = await start({ planId: "BUSINESS", seatsOnly: true, extraSeats: 1, seatTerm: "MONTH" });
    monthSeatConversation = checkout.conversationId;
    expect(Number(checkout.priceTry)).toBeCloseTo(299, 1);
    expect(checkout).toMatchObject({ seatTerm: "MONTH", subscriptionDays: 30 });

    await processPaytrNotification(notification(form));
    await processPaytrNotification(notification(form));
    const t = await team();
    expect(t.extraSeats).toBe(0);
    expect(t.seatGrants).toHaveLength(1);
    expect(Math.round((t.seatGrants[0]!.endsAt.getTime() - Date.now()) / DAY)).toBe(30);
    // Koltuk alımı paketin süresini uzatmaz.
    expect(Math.round(((await org()).subscriptionExpiry!.getTime() - Date.now()) / DAY)).toBe(365);

    await invoiceCount(before + 1);
    expect(invoices.at(-1)!.paidPrice).toBe(Number(checkout.priceTry));
    expect(invoices.at(-1)!.basketItems[0]!.name).toBe("1 Ek Koltuk (1 Aylık)");
    // E-posta koltuğu anlatır; "planınız 30 gün sonra bitiyor" izlenimi vermez.
    await vi.waitFor(() => expect(subjects().some((x) => x.includes("1 ek koltuk ekibinize eklendi"))).toBe(true));
    const mail = mails().find((m) => m.subject.includes("ek koltuk"))!;
    expect(mail.text).toContain("Ek koltuk bitişi");
    expect(mail.text).toContain("bitiş tarihi değişmedi");
    expect(mail.text).not.toContain("Erişim bitişi");
  });

  it("yıllık müşteri koltuğu paket sonuna kadar alır: indirim yok, tam yıl = 12 aylık fiyat", async () => {
    const before = invoices.length;
    const { checkout, form } = await start({ planId: "BUSINESS", seatsOnly: true, extraSeats: 2, seatTerm: "PERIOD" });
    // 2 koltuk × 299 ₺ × 12 ay = 7.176 ₺ (dönemin başında alındığı için tam yıl)
    expect(Number(checkout.priceTry)).toBeCloseTo(2 * 299 * 12, -1);
    await processPaytrNotification(notification(form));
    expect((await team()).extraSeats).toBe(2);
    await invoiceCount(before + 1);
    expect(invoices.at(-1)!.basketItems[0]!.name).toBe("2 Ek Koltuk (1 Yıllık)");
  });

  it("1 aylık koltuğun iadesi PayTR'ye tam tutarla gider ve yalnız o koltuğu geri alır", async () => {
    const checkout = await prisma.paymentCheckout.findUniqueOrThrow({ where: { conversationId: monthSeatConversation } });
    await executeAdminRefund(monthSeatConversation, "deneme", true);
    expect(refunds.at(-1)!.return_amount).toBe(checkout.priceTry);
    const t = await team();
    expect(t.seatGrants).toHaveLength(0);
    expect(t.extraSeats).toBe(2);
    expect((await org()).plan).toBe("BUSINESS");
  });

  it("aynı anda gelen iki bildirim süreyi bir kez ekler; iade edilen ödemenin tekrar bildirimi paketi yeniden açmaz", async () => {
    const before = (await org()).subscriptionExpiry?.getTime() ?? Date.now();
    const { checkout, form } = await start({ planId: "BUSINESS", extraSeats: 0 });
    const [a, b] = await Promise.all([processPaytrNotification(notification(form)), processPaytrNotification(notification(form))]);
    expect([a.kind, b.kind]).toEqual(["ok", "ok"]);
    const added = Math.round((((await org()).subscriptionExpiry?.getTime() ?? 0) - Math.max(before, Date.now())) / DAY);
    expect(added).toBe(30);

    await executeAdminRefund(checkout.conversationId, "deneme", true);
    const afterRefund = (await org()).subscriptionExpiry?.getTime() ?? null;
    expect(await processPaytrNotification(notification(form))).toEqual({ kind: "ok" });
    expect((await org()).subscriptionExpiry?.getTime() ?? null).toBe(afterRefund);
    const row = await prisma.paymentCheckout.findUniqueOrThrow({ where: { id: checkout.id } });
    expect(row.status).toBe("refunded");
  });

  it("süre aşımlı yönetici iadesi de kesilmiş faturayı 'iptal gerekiyor' olarak işaretler", async () => {
    const checkout = await prisma.paymentCheckout.findFirstOrThrow({
      where: { userId, seatsOnly: true, seatTerm: "PERIOD", status: "completed" },
    });
    await prisma.paymentCheckout.update({
      where: { id: checkout.id },
      data: { completedAt: new Date(Date.now() - 20 * DAY) },
    });
    await expect(executeAdminRefund(checkout.conversationId, "deneme", false)).rejects.toMatchObject({ statusCode: 422 });
    await executeAdminRefund(checkout.conversationId, "deneme", true);
    expect((await team()).extraSeats).toBe(0);
    await vi.waitFor(async () => {
      const invoice = await prisma.invoice.findUniqueOrThrow({ where: { checkoutId: checkout.id } });
      expect(invoice.returnStatus).toBe("cancel_needed");
    });
  });

  it("ertelenmiş fatura: vadesinde doğru bilgiyle kesilir; vadeden önce iade edilene hiç kesilmez", async () => {
    process.env.INVOICE_DELAY_HOURS = "156";
    try {
      const before = invoices.length;
      const kept = await start({ planId: "BUSINESS", seatsOnly: true, extraSeats: 3, seatTerm: "MONTH" });
      await processPaytrNotification(notification(kept.form));
      const returned = await start({ planId: "BUSINESS", seatsOnly: true, extraSeats: 1, seatTerm: "MONTH" });
      await processPaytrNotification(notification(returned.form));
      const status = async (id: string) => (await prisma.paymentCheckout.findUniqueOrThrow({ where: { id } })).invoiceStatus;
      await vi.waitFor(async () => {
        expect(await status(kept.checkout.id)).toBe("scheduled");
        expect(await status(returned.checkout.id)).toBe("scheduled");
      });
      await executeAdminRefund(returned.checkout.conversationId, "deneme", true);
      expect(invoices.length).toBe(before);

      await processDueInvoices(triggerInvoiceGeneration as never, new Date(Date.now() + 157 * 60 * 60 * 1000));
      expect(invoices.length).toBe(before + 1);
      expect(invoices.at(-1)!.paidPrice).toBe(Number(kept.checkout.priceTry));
      expect(invoices.at(-1)!.basketItems[0]!.name).toBe("3 Ek Koltuk (1 Aylık)");
      expect(String(invoices.at(-1)!.paymentId)).toBe(`paytr:${kept.form.merchant_oid}`);
      expect(await status(returned.checkout.id)).toBe("skipped_refunded");
    } finally {
      process.env.INVOICE_DELAY_HOURS = "0";
    }
  });

  it("ek koltuklu aylık yenileme: koltuk sayısı satın alınana eşitlenir, süre kalan günlerin üstüne eklenir", async () => {
    const before = invoices.length;
    // Dönem bitmek üzere (erken yenileme).
    await prisma.organization.update({ where: { id: orgId }, data: { subscriptionExpiry: new Date(Date.now() + 5 * DAY) } });
    const { checkout, form } = await start({ planId: "BUSINESS", extraSeats: 1 });
    await processPaytrNotification(notification(form));
    expect((await team()).extraSeats).toBe(1);
    const expiry = (await org()).subscriptionExpiry!;
    expect(Math.round((expiry.getTime() - Date.now()) / DAY)).toBe(35);
    await invoiceCount(before + 1);
    expect(invoices.at(-1)!.basketItems[0]!.name).toBe("İşletme Abonelik + 1 Ek Koltuk (1 Aylık)");
    expect(invoices.at(-1)!.paidPrice).toBe(Number(checkout.priceTry));
    const shown = expiry.toLocaleDateString("tr-TR", { dateStyle: "long", timeZone: "Europe/Istanbul" });
    const en = expiry.toLocaleDateString("en-US", { dateStyle: "long", timeZone: "Europe/Istanbul" });
    await vi.waitFor(() => {
      const last = mails().at(-1)!;
      expect(last.text.includes(shown) || last.text.includes(en)).toBe(true);
    });
  });

  describe("ekipte satın alma ve iade yetkisi", () => {
    let employeeId = "";
    let managerId = "";

    beforeAll(async () => {
      const make = async (email: string, role: "MEMBER" | "MANAGER") =>
        (
          await prisma.user.create({
            data: {
              email,
              passwordHash: "x",
              firstName: "Ekip",
              lastName: role,
              organizationId: orgId,
              isVerified: true,
              preferredLanguage: "tr",
              plan: "BUSINESS",
              isTeamMember: true,
              teamOwnerId: userId,
              teamMemberRole: role,
              // Yöneticinin KENDİ fatura adresi yok; yalnız kendi satın alma onayı var.
              distanceSalesConsentedAt: new Date(),
              distanceSalesVersion: "yonetici-onayi",
              withdrawalWaivedAt: new Date(),
              guardianDeclaredAt: new Date(),
            },
          })
        ).id;
      employeeId = await make("calisan@example.test", "MEMBER");
      managerId = await make("yonetici@example.test", "MANAGER");
    });

    const seatBody = { planId: "BUSINESS", seatsOnly: true, extraSeats: 1, seatTerm: "MONTH", currency: "TRY", billingCycle: "MONTHLY" };

    it("çalışan koltuk, kredi ve CV geçişi alamaz; aboneliği iptal edemez", async () => {
      const count = () => prisma.paymentCheckout.count();
      const before = await count();
      const blocked = { statusCode: 403 };
      await expect(initializePaymentsController(request(employeeId, seatBody), response().res)).rejects.toMatchObject(blocked);
      await expect(createTopupCheckoutController(request(employeeId, { packId: TOPUP_PACKS[0]!.id, consent: CONSENT }), response().res)).rejects.toMatchObject(blocked);
      await expect(createCvPassCheckoutController(request(employeeId, {}), response().res)).rejects.toMatchObject(blocked);
      await expect(cancelSubscriptionController(request(employeeId, {}), response().res)).rejects.toMatchObject(blocked);
      expect(await count()).toBe(before);
      expect((await org()).plan).toBe("BUSINESS");
    });

    it("yönetici koltuk alır: koltuk ve fatura paket sahibinindir, onay ve alan kişi yöneticidir", async () => {
      const seatsBefore = (await team()).seatGrants.length;
      const invoicesBefore = invoices.length;
      const { checkout, form } = await start(seatBody, managerId);
      expect(checkout).toMatchObject({ userId, purchasedByUserId: managerId, contractVersion: "yonetici-onayi" });
      expect(form.email).toBe("musteri@example.test");
      await processPaytrNotification(notification(form));
      expect((await team()).seatGrants).toHaveLength(seatsBefore + 1);
      expect(await prisma.team.findUnique({ where: { ownerId: managerId } })).toBeNull();
      await invoiceCount(invoicesBefore + 1);
      expect((await prisma.invoice.findUniqueOrThrow({ where: { checkoutId: checkout.id } })).userId).toBe(userId);
    });

    it("yöneticinin aldığı kredi paket sahibinin ortak bakiyesine yazılır", async () => {
      const credits = async (id: string) => (await prisma.user.findUniqueOrThrow({ where: { id } })).bonusAiCredits;
      const ownerBefore = await credits(userId);
      const reply = response();
      await createTopupCheckoutController(request(managerId, { packId: TOPUP_PACKS[0]!.id, consent: CONSENT }), reply.res);
      expect(reply.status()).toBe(200);
      await processPaytrNotification(notification(paytrForms.at(-1)!));
      expect(await credits(userId)).toBe(ownerBefore + TOPUP_PACKS[0]!.credits);
      expect(await credits(managerId)).toBe(0);
    });

    it("yönetici başka bir paket ve CV geçişi alamaz", async () => {
      await expect(
        initializePaymentsController(request(managerId, { planId: "PRO", currency: "TRY", billingCycle: "MONTHLY" }), response().res),
      ).rejects.toMatchObject({ statusCode: 403 });
      await expect(createCvPassCheckoutController(request(managerId, {}), response().res)).rejects.toMatchObject({ statusCode: 403 });
    });

    it("yönetici iptal edince işlem paket sahibinin ödemesine uygulanır", async () => {
      // Önceki testlerde sahibe iade yapıldı; "30 günde bir iade" koruması bu testin konusu değil.
      await prisma.user.update({ where: { id: userId }, data: { totalRefunds: 0, lastRefundedAt: null } });
      const reply = response();
      const refundsBefore = refunds.length;
      await cancelSubscriptionController(request(managerId, {}), reply.res);
      expect(reply.json()).toMatchObject({ ok: true });
      expect(refunds.length).toBe(refundsBefore + 1);
    });
  });

  describe("koltuk iadesi yok; iptal yalnız paket ödemesini, kredi paketi iade edilmez", () => {
    const pack = () => TOPUP_PACKS[0]!;
    const owner = () => prisma.user.findUniqueOrThrow({ where: { id: userId } });
    const row = (conversationId: string) => prisma.paymentCheckout.findUniqueOrThrow({ where: { conversationId } });

    async function buyPack() {
      const reply = response();
      await createTopupCheckoutController(request(userId, { packId: pack().id, consent: CONSENT }), reply.res);
      const form = paytrForms.at(-1)!;
      await processPaytrNotification(notification(form));
      return prisma.paymentCheckout.findFirstOrThrow({
        where: { userId, bonusAiCredits: pack().credits, status: "completed" },
        orderBy: { completedAt: "desc" },
      });
    }

    async function runningBusiness(extraSeats: number, daysLeft: number) {
      await prisma.teamSeatGrant.deleteMany({});
      await prisma.team.update({ where: { ownerId: userId }, data: { extraSeats } });
      await prisma.user.update({ where: { id: userId }, data: { plan: "BUSINESS", totalRefunds: 0, lastRefundedAt: null } });
      await prisma.organization.update({
        where: { id: orgId },
        data: { plan: "BUSINESS", subscriptionStatus: "active", subscriptionExpiry: new Date(Date.now() + daysLeft * DAY), overrideExpiresAt: null },
      });
    }

    it("daha az koltukla erken yenilemede ödenmiş koltuklar eski bitişe kadar kalır; yenileme iade edilirse geri döner", async () => {
      // Eski dönemin ödemesi gerçek bir paket satın almasıdır.
      await runningBusiness(0, 5);
      const base = await start({ planId: "BUSINESS" });
      await processPaytrNotification(notification(base.form));
      await runningBusiness(3, 5);
      const oldEnd = (await org()).subscriptionExpiry!.getTime();
      const { checkout, form } = await start({ planId: "BUSINESS", extraSeats: 1 });
      await processPaytrNotification(notification(form));
      let t = await team();
      expect(t.extraSeats).toBe(1);
      expect(t.seatGrants).toHaveLength(1);
      expect(t.seatGrants[0]).toMatchObject({ seats: 2 });
      expect(t.seatGrants[0]!.endsAt.getTime()).toBe(oldEnd);

      await executeAdminRefund(checkout.conversationId, "deneme", false);
      t = await team();
      expect(t.extraSeats).toBe(3);
      expect(t.seatGrants).toHaveLength(0);
    });

    it("iptal düğmesi son ödeme koltuk ya da kredi olsa da PAKET ödemesini iade eder; önceki ödenmiş süre sürerken koltuk ve kredi kalır", async () => {
      await runningBusiness(0, 5);
      const plan = await start({ planId: "BUSINESS" });
      await processPaytrNotification(notification(plan.form));
      const seat = await start({ planId: "BUSINESS", seatsOnly: true, extraSeats: 1, seatTerm: "PERIOD" });
      await processPaytrNotification(notification(seat.form));
      const credits = await buyPack();
      const creditsBefore = (await owner()).bonusAiCredits;

      await cancelSubscriptionController(request(userId, {}), response().res);
      expect(refunds.at(-1)!.return_amount).toBe(plan.checkout.priceTry);
      expect((await row(plan.checkout.conversationId)).status).toBe("refunded");
      expect((await row(seat.checkout.conversationId)).status).toBe("completed");
      expect((await row(credits.conversationId)).status).toBe("completed");
      expect((await team()).extraSeats).toBe(1);
      expect((await owner()).bonusAiCredits).toBe(creditsBefore);
    });

    it("plan iadesi kurum kaydını da kapatır — kurum alanı boş olan eski ödeme kaydında bile", async () => {
      await runningBusiness(0, 0);
      await prisma.organization.update({ where: { id: orgId }, data: { plan: "FREE", subscriptionExpiry: null } });
      await prisma.paymentCheckout.updateMany({ where: { userId, status: "completed" }, data: { status: "refunded", refundedAt: new Date() } });
      const only = await start({ planId: "BUSINESS" });
      expect(only.checkout.organizationId).toBe(orgId);
      await processPaytrNotification(notification(only.form));
      await prisma.paymentCheckout.update({ where: { id: only.checkout.id }, data: { organizationId: null } });
      await executeAdminRefund(only.checkout.conversationId, "deneme", true);
      expect(await org()).toMatchObject({ plan: "FREE", subscriptionStatus: "canceled", subscriptionExpiry: null });
      expect((await owner()).plan).toBe("FREE");
    });

    /** Önceden ödenmiş süresi OLMAYAN hesap: paket + sonradan iki ayrı koltuk ödemesi. */
    async function packageThenSeats() {
      await runningBusiness(0, 0);
      await prisma.organization.update({ where: { id: orgId }, data: { plan: "FREE", subscriptionExpiry: null } });
      await prisma.paymentCheckout.updateMany({ where: { userId, status: "completed" }, data: { status: "refunded", refundedAt: new Date() } });
      const buy = async (body: Record<string, unknown>) => {
        const s = await start(body);
        await processPaytrNotification(notification(s.form));
        return row(s.checkout.conversationId);
      };
      const plan = await buy({ planId: "BUSINESS" });
      const first = await buy({ planId: "BUSINESS", seatsOnly: true, extraSeats: 1, seatTerm: "PERIOD" });
      const second = await buy({ planId: "BUSINESS", seatsOnly: true, extraSeats: 2, seatTerm: "PERIOD" });
      expect((await team()).extraSeats).toBe(3);
      return { plan, first, second };
    }

    it("paket 7 gün içinde iptal edilirse sonradan alınan koltuklar da iade edilir; iade sayacı bir kez artar", async () => {
      const { plan, first, second } = await packageThenSeats();
      const before = refunds.length;
      const reply = response();
      await cancelSubscriptionController(request(userId, {}), reply.res);
      expect(refunds.slice(before).map((r) => r.return_amount)).toEqual([plan.priceTry, first.priceTry, second.priceTry]);
      for (const c of [plan, first, second]) expect((await row(c.conversationId)).status).toBe("refunded");
      expect((await team()).extraSeats).toBe(0);
      expect(await owner()).toMatchObject({ plan: "FREE", totalRefunds: 1 });
      expect(String(reply.json().message)).toMatch(/ek koltukların ücreti de iade edildi/);
    });

    it("bir koltuk iadesi takılırsa kayıt açık kalır, yöneticiye bildirilir ve sonra yeniden denenebilir", async () => {
      const { plan, first, second } = await packageThenSeats();
      failRefundOid = first.iyzicoPaymentId!.replace("paytr:", "");
      let done;
      try {
        done = await executeAdminRefund(plan.conversationId, "deneme", false);
      } finally {
        failRefundOid = "";
      }
      expect(done.seatRefunds).toMatchObject({ refunded: 1, failed: [first.conversationId] });
      expect((await row(first.conversationId)).status).toBe("completed");
      expect((await row(second.conversationId)).status).toBe("refunded");
      expect(subjects()).toContain("Ek koltuk iadesi: elle işlem gerekiyor");
      await executeAdminRefund(first.conversationId, "yeniden", false);
      expect((await row(first.conversationId)).status).toBe("refunded");
      expect((await team()).extraSeats).toBe(0);
    });

    it("süre geçtikten sonra yöneticinin zorladığı paket iadesi koltukları kendiliğinden iade etmez", async () => {
      const { plan, first } = await packageThenSeats();
      await prisma.paymentCheckout.update({ where: { id: plan.id }, data: { completedAt: new Date(Date.now() - 20 * DAY) } });
      const before = refunds.length;
      const done = await executeAdminRefund(plan.conversationId, "takdir", true);
      expect(refunds.length).toBe(before + 1);
      expect(done.seatRefunds).toMatchObject({ refunded: 0 });
      expect((await row(first.conversationId)).status).toBe("completed");
    });

    it("onay işaretlenmeden kredi satılmaz; verilen onay ödeme kaydına yazılır", async () => {
      const forms = paytrForms.length;
      for (const consent of [undefined, { ...CONSENT, noRefundAccepted: false }, { ...CONSENT, termsAccepted: false }, { ...CONSENT, documentVersion: "" }]) {
        await expect(
          createTopupCheckoutController(request(userId, { packId: pack().id, consent }), response().res),
        ).rejects.toMatchObject({ statusCode: 403 });
      }
      expect(paytrForms.length).toBe(forms);
      await prisma.user.update({ where: { id: userId }, data: { bonusAiCredits: 0 } });
      const bought = await buyPack();
      expect(bought.contractVersion).toBe("2026-12-01");
      expect(bought.withdrawalWaivedAt).toBeInstanceOf(Date);
      expect(bought.distanceSalesConsentedAt).toBeInstanceOf(Date);
      expect(bought.guardianDeclaredAt).toBeInstanceOf(Date);
    });

    it("kredi paketi hiç kullanılmamış olsa da iade edilmez; bizden kaynaklı hata için zorla iadede krediler silinir", async () => {
      await prisma.user.update({ where: { id: userId }, data: { bonusAiCredits: 0 } });
      const bought = await buyPack();
      const before = refunds.length;
      await expect(executeAdminRefund(bought.conversationId, "deneme", false)).rejects.toMatchObject({ statusCode: 422 });
      expect(refunds.length).toBe(before);
      expect((await row(bought.conversationId)).status).toBe("completed");
      expect((await owner()).bonusAiCredits).toBe(pack().credits);

      await executeAdminRefund(bought.conversationId, "çift çekim", true);
      expect((await row(bought.conversationId)).status).toBe("refunded");
      expect((await owner()).bonusAiCredits).toBe(0);
    });

    it("bir kısmı harcanmış pakette zorla iade kalan krediyi siler", async () => {
      await prisma.user.update({ where: { id: userId }, data: { bonusAiCredits: 0 } });
      const bought = await buyPack();
      await prisma.user.update({ where: { id: userId }, data: { bonusAiCredits: pack().credits - 1 } });
      await executeAdminRefund(bought.conversationId, "çift çekim", true);
      expect((await owner()).bonusAiCredits).toBe(0);
    });

    it("ödeme kuruluşu iadeyi reddederse krediler hesapta kalır", async () => {
      await prisma.user.update({ where: { id: userId }, data: { bonusAiCredits: 0 } });
      const bought = await buyPack();
      failRefund = true;
      try {
        await expect(executeAdminRefund(bought.conversationId, "deneme", true)).rejects.toMatchObject({ statusCode: 502 });
      } finally {
        failRefund = false;
      }
      expect((await row(bought.conversationId)).status).toBe("completed");
      expect((await owner()).bonusAiCredits).toBe(pack().credits);
    });

    describe("ilk 7 gün yapay zekâ sınırı", () => {
      const quota = () => getAiQuota(userId, "BUSINESS", "USER");
      const spend = (units: number) => reserveAiQuota(userId, "BUSINESS", "USER", "summarize", units);

      async function freshPackage(usedBefore = 0) {
        await runningBusiness(0, 0);
        await prisma.organization.update({ where: { id: orgId }, data: { plan: "FREE", subscriptionExpiry: null } });
        await prisma.paymentCheckout.updateMany({ where: { userId, status: "completed" }, data: { status: "refunded", refundedAt: new Date() } });
        await prisma.user.update({ where: { id: userId }, data: { bonusAiCredits: 0 } });
        await prisma.aiUsage.deleteMany({ where: { userId } });
        if (usedBefore > 0) await prisma.aiUsage.create({ data: { userId, yearMonth: currentYearMonth(), count: usedBefore } });
        const s = await start({ planId: "BUSINESS" });
        await processPaytrNotification(notification(s.form));
        return row(s.checkout.conversationId);
      }

      it("sınır süresi iade süresiyle aynıdır", () => {
        expect(AI_HOLD_DAYS).toBe(REFUND_WINDOW_DAYS);
      });

      it("ilk 7 gün 200 hakkın 40'ı açıktır, 8. gün tamamı açılır; satın alınan kredi her zaman kullanılır", async () => {
        const plan = await freshPackage();
        expect(await quota()).toMatchObject({ limit: 200, monthlyRemaining: 40, hold: { openUnits: 40, lockedUnits: 160 } });
        expect(await spend(40)).toBeTruthy();
        expect(await spend(1)).toBe(false);
        await prisma.user.update({ where: { id: userId }, data: { bonusAiCredits: 2 } });
        expect(await spend(1)).toBeTruthy();

        await prisma.paymentCheckout.update({ where: { id: plan.id }, data: { completedAt: new Date(Date.now() - 7 * DAY - 60_000) } });
        expect(await quota()).toMatchObject({ monthlyRemaining: 160, hold: null });
        expect(await spend(100)).toBeTruthy();
      });

      it("yenilemede ödemeden önce harcanan hak, açık 40'ı yemez", async () => {
        await freshPackage(150);
        expect(await quota()).toMatchObject({ used: 150, monthlyRemaining: 40, hold: { lockedUnits: 10 } });
      });

      it("süre iki aya yayılınca açık hak ikiye katlanmaz", async () => {
        const plan = await freshPackage();
        const earlier = new Date();
        earlier.setUTCDate(0);
        const previousMonth = currentYearMonth(earlier);
        await prisma.paymentCheckout.update({ where: { id: plan.id }, data: { aiUsedBefore: 5, aiUsedBeforeMonth: previousMonth } });
        await prisma.aiUsage.create({ data: { userId, yearMonth: previousMonth, count: 35 } });
        expect(await quota()).toMatchObject({ monthlyRemaining: 10 });
      });

      it("kuraldan önceki ödemede sınır uygulanmaz", async () => {
        const plan = await freshPackage();
        await prisma.paymentCheckout.update({ where: { id: plan.id }, data: { aiUsedBefore: null, aiUsedBeforeMonth: null } });
        expect(await quota()).toMatchObject({ monthlyRemaining: 200, hold: null });
      });

      it("onaysız açılmaz; açılınca iade garantisi biter: iptal para göndermez, yönetici ancak zorlayarak iade eder", async () => {
        const plan = await freshPackage();
        await expect(unlockAiHoldController(request(userId, {}), response().res)).rejects.toMatchObject({ statusCode: 400 });
        expect((await quota()).monthlyRemaining).toBe(40);

        await unlockAiHoldController(request(userId, { accept: true }), response().res);
        expect(await quota()).toMatchObject({ monthlyRemaining: 200, hold: null });
        const marked = await row(plan.conversationId);
        expect(marked.aiFullAccessAt).toBeInstanceOf(Date);
        expect(marked.aiFullAccessByUserId).toBe(userId);

        const before = refunds.length;
        await expect(executeAdminRefund(plan.conversationId, "deneme", false)).rejects.toMatchObject({ statusCode: 422 });
        const reply = response();
        await cancelSubscriptionController(request(userId, {}), reply.res);
        expect(reply.json().action).not.toBe("refunded");
        expect(refunds.length).toBe(before);
        expect((await row(plan.conversationId)).status).toBe("completed");
        expect((await owner()).plan).toBe("BUSINESS");

        await executeAdminRefund(plan.conversationId, "yönetici takdiri", true);
        expect((await row(plan.conversationId)).status).toBe("refunded");
        expect(refunds.length).toBe(before + 1);
      });

      it("koltuk ve kredi ödemeleri yeni sınır başlatmaz", async () => {
        const plan = await freshPackage();
        await prisma.paymentCheckout.update({ where: { id: plan.id }, data: { completedAt: new Date(Date.now() - 10 * DAY) } });
        const seat = await start({ planId: "BUSINESS", seatsOnly: true, extraSeats: 1, seatTerm: "PERIOD" });
        await processPaytrNotification(notification(seat.form));
        await buyPack();
        expect((await quota()).hold).toBeNull();
      });
    });
  });
});
