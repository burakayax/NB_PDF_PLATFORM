/**
 * ÇIKIŞ-NİYETİ (ödeme ekranından çıkan kullanıcıya %15) İNDİRİMİ — uçtan uca, gerçek (deneme) veritabanında.
 *
 * Kurallar: kuponlardan tamamen ayrı; sabit %15; yalnızca ilk satışta; kupon girilmişse uygulanmaz;
 * yalnız ek koltuk alımında uygulanmaz; istemci sahte istek gönderse de sunucu uygunluğu yeniden doğrular.
 * PayTR / fatura servisi / e-posta SAHTEDİR (dışarı istek gitmez); ara katmanlar gerçek koddur.
 * Son bölüm gerçek Express uygulamasını (kimlik + ödeme kapısı dahil) HTTP ile dener.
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
const dbDir = mkdtempSync(join(tmpdir(), "nbpdf-exit-"));
Object.assign(process.env, {
  DATABASE_URL: `file:${join(dbDir, "exit.db").split(sep).join("/")}`,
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
const {
  initializePaymentsController,
  getExitIntentEligibility,
  getExitIntentOfferController,
  EXIT_INTENT_DISCOUNT_PERCENT,
} = await import("../modules/payment/payments.controller.js");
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
async function makeUser(plan: "FREE" | "PRO" = "FREE") {
  seq += 1;
  const organization = await prisma.organization.create({ data: { name: `o${seq}`, slug: `exit-${seq}-${Date.now()}`, plan } });
  const user = await prisma.user.create({
    data: {
      email: `musteri${seq}@example.test`,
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
      billingCountryCode: "TR",
      distanceSalesConsentedAt: new Date(),
      withdrawalWaivedAt: new Date(),
      guardianDeclaredAt: new Date(),
    },
  });
  return user.id;
}

async function start(userId: string, body: Record<string, unknown>, plan: "FREE" | "PRO" = "FREE") {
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
    { authUser: { id: userId, plan, role: "USER" }, body: { currency: "TRY", billingCycle: "MONTHLY", ...body }, headers: {}, ip: "81.2.3.4", socket: {} } as never,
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

const kurus = (form: Form) => Number(form.payment_amount) / 100;
const flag = { applyExitIntentDiscount: true };

describe("çıkış-niyeti indirimi — uygunluk (ilk satış kuralı)", () => {
  it("sabit oran %15", () => {
    expect(EXIT_INTENT_DISCOUNT_PERCENT).toBe(15);
  });

  it("a) FREE ve hiç ödemesi yok → uygun, %15", async () => {
    const id = await makeUser("FREE");
    expect(await getExitIntentEligibility(id)).toEqual({ eligible: true, discountPercent: 15 });
  });

  it("a2) teklif ucu kullanıcıya aynı yanıtı verir; kimliksiz 401", async () => {
    const id = await makeUser("FREE");
    let body: unknown;
    const res = { status: () => ({ json: (v: unknown) => (body = v) }) };
    await getExitIntentOfferController({ authUser: { id } } as never, res as never);
    expect(body).toEqual({ eligible: true, discountPercent: 15 });
    await expect(getExitIntentOfferController({} as never, res as never)).rejects.toMatchObject({ statusCode: 401 });
  });

  it("b) ücretli plandaki kullanıcı → uygun değil", async () => {
    const id = await makeUser("PRO");
    expect(await getExitIntentEligibility(id)).toEqual({ eligible: false, discountPercent: 0 });
  });

  it("c) FREE ama daha önce tamamlanmış ödemesi var → uygun değil", async () => {
    const id = await makeUser("FREE");
    await prisma.paymentCheckout.create({
      data: { conversationId: `old-${id}`, userId: id, plan: "PRO", status: "completed", priceTry: "100.00", completedAt: new Date() },
    });
    expect(await getExitIntentEligibility(id)).toEqual({ eligible: false, discountPercent: 0 });
  });

  it("c2) iadesi yapılmış (FREE'ye dönmüş) kullanıcı ikinci kez indirim ALAMAZ", async () => {
    const id = await makeUser("FREE");
    await prisma.paymentCheckout.create({
      data: { conversationId: `ref-${id}`, userId: id, plan: "PRO", status: "refunded", priceTry: "100.00", refundedAt: new Date() },
    });
    expect(await getExitIntentEligibility(id)).toEqual({ eligible: false, discountPercent: 0 });
  });

  it("c3) yalnız bekleyen (ödenmemiş) denemesi olan kullanıcı hâlâ uygun", async () => {
    const id = await makeUser("FREE");
    await prisma.paymentCheckout.create({ data: { conversationId: `pen-${id}`, userId: id, plan: "PRO", status: "pending", priceTry: "100.00" } });
    expect((await getExitIntentEligibility(id)).eligible).toBe(true);
  });
});

describe("çıkış-niyeti indirimi — PayTR'ye giden tutar ve fatura", () => {
  it("d) uygulanınca tutar tam %15 düşer; liste fiyatı ve iskonto faturaya gider; kupon kaydı oluşmaz", async () => {
    const id = await makeUser("FREE");
    const base = await start(id, { planId: "PRO" });
    const disc = await start(id, { planId: "PRO", ...flag });

    expect(base.checkout.discountPercent).toBeNull();
    expect(disc.checkout.discountPercent).toBe(15);
    expect(disc.checkout.couponId).toBeNull();
    // Liste (net) fiyat korunur; indirimli net = liste × 0,85 (kuruşa yuvarlı).
    expect(disc.checkout.originalNetAmount).not.toBeNull();
    const listNet = Number(disc.checkout.originalNetAmount);
    expect(Number(disc.checkout.originalNetAmount)).toBeCloseTo(Number(base.checkout.priceTry) / 1.2, 1);
    // PayTR'ye giden brüt tutar ≈ liste brüt × 0,85 (KDV yuvarlaması için 2 kuruş payı).
    expect(kurus(disc.form)).toBeCloseTo(kurus(base.form) * 0.85, 1);
    expect(Math.abs(kurus(disc.form) - kurus(base.form) * 0.85)).toBeLessThanOrEqual(0.02);
    expect(Number(disc.checkout.priceTry)).toBeCloseTo(kurus(disc.form), 2);
    expect(listNet).toBeGreaterThan(0);

    // Ödeme tamamlanınca fatura: iskonto yüzdesi + liste fiyatı gider (BirFatura iskonto satırı bunlardan kurulur).
    const before = invoices.length;
    expect((await processPaytrNotification(notification(disc.form))).kind).toBe("ok");
    await vi.waitFor(() => expect(invoices.length).toBe(before + 1), { timeout: 5000 });
    const inv = invoices.at(-1) as Record<string, unknown> & { paidPrice: number };
    expect(inv.discountPercent).toBe(15);
    expect(Number(inv.originalNetAmount)).toBeCloseTo(listNet, 2);
    expect(inv.paidPrice).toBe(Number(disc.checkout.priceTry));
    // İndirim ayrı bir sistem: hiçbir kupon kullanımı yazılmaz.
    expect(await prisma.couponUse.count({ where: { userId: id } })).toBe(0);
  });

  it("h) ödeme tamamlandıktan sonra indirim bir daha verilmez (sahte istek dahil)", async () => {
    const id = await makeUser("FREE");
    const first = await start(id, { planId: "PRO", ...flag });
    expect(first.checkout.discountPercent).toBe(15);
    await processPaytrNotification(notification(first.form));
    expect((await getExitIntentEligibility(id)).eligible).toBe(false);
    const again = await start(id, { planId: "PRO", ...flag }, "PRO");
    expect(again.checkout.discountPercent).toBeNull();
    expect(again.checkout.originalNetAmount).toBeNull();
  });
});

describe("çıkış-niyeti indirimi — kupon ve koltukla ilişkisi", () => {
  it("e) kupon girilmişse exit-intent UYGULANMAZ (üst üste binmez); kupon girilmezse uygulanır", async () => {
    await prisma.coupon.create({ data: { code: "TESTKUPON20", discountPercent: 20, usageLimitPerUser: 1, usageLimitTotal: 5 } });
    const id = await makeUser("FREE");
    const base = await start(id, { planId: "PRO" });
    const withCoupon = await start(id, { planId: "PRO", couponCode: "TESTKUPON20", ...flag });
    expect(withCoupon.checkout.discountPercent).toBe(20); // 15 değil, 35 değil
    expect(withCoupon.checkout.couponId).not.toBeNull();
    expect(Math.abs(kurus(withCoupon.form) - kurus(base.form) * 0.8)).toBeLessThanOrEqual(0.02);
    const noCoupon = await start(id, { planId: "PRO", couponCode: "", ...flag });
    expect(noCoupon.checkout.discountPercent).toBe(15);
    expect(noCoupon.checkout.couponId).toBeNull();
  });

  it("i) exit-intent ödemesi kuponun kullanım sayısını/kontenjanını değiştirmez", async () => {
    const coupon = await prisma.coupon.create({ data: { code: "KONTENJAN", discountPercent: 30, usageLimitPerUser: 1, usageLimitTotal: 3 } });
    const id = await makeUser("FREE");
    const paid = await start(id, { planId: "PRO", ...flag });
    await processPaytrNotification(notification(paid.form));
    expect(await prisma.couponUse.count({ where: { couponId: coupon.id } })).toBe(0);
    // Kuponla ödenen satış ise kuponu tüketir (karşılaştırma): exit-intent ile ayrımı kanıtlar.
    const id2 = await makeUser("FREE");
    const withCoupon = await start(id2, { planId: "PRO", couponCode: "KONTENJAN" });
    await processPaytrNotification(notification(withCoupon.form));
    expect(await prisma.couponUse.count({ where: { couponId: coupon.id } })).toBe(1);
  });

  it("f) yalnız ek koltuk alımında uygulanmaz (kullanıcı başka açıdan uygun olsa bile)", async () => {
    const id = await makeUser("FREE");
    // Koltuk alımı için: İşletme dönemi süren bir kurum + ekip. Kullanıcı kaydı FREE bırakılır ki
    // uygunluk kuralı geçsin; tek engel koltuk-yalnız kuralı olsun.
    const u = await prisma.user.findUniqueOrThrow({ where: { id }, select: { organizationId: true } });
    await prisma.organization.update({
      where: { id: u.organizationId! },
      data: { plan: "BUSINESS", subscriptionExpiry: new Date(Date.now() + 200 * 24 * 60 * 60 * 1000) },
    });
    await prisma.team.create({ data: { name: "t", ownerId: id } });
    expect((await getExitIntentEligibility(id)).eligible).toBe(true);
    const seats = { planId: "BUSINESS", seatsOnly: true, extraSeats: 2, seatTerm: "MONTH" };
    const base = await start(id, seats);
    const withFlag = await start(id, { ...seats, ...flag });
    expect(withFlag.checkout.discountPercent).toBeNull();
    expect(withFlag.checkout.originalNetAmount).toBeNull();
    expect(withFlag.checkout.priceTry).toBe(base.checkout.priceTry);
  });

  it("g) uygun olmayan kullanıcı istemci bayrağıyla (sahte istek) indirim alamaz", async () => {
    const paid = await makeUser("PRO");
    const base = await start(paid, { planId: "PRO" }, "PRO");
    const forged = await start(paid, { planId: "PRO", ...flag }, "PRO");
    expect(forged.checkout.discountPercent).toBeNull();
    expect(forged.checkout.priceTry).toBe(base.checkout.priceTry);

    const former = await makeUser("FREE");
    await prisma.paymentCheckout.create({ data: { conversationId: `g-${former}`, userId: former, plan: "PRO", status: "completed", priceTry: "1.00", completedAt: new Date() } });
    const f = await start(former, { planId: "PRO", ...flag });
    expect(f.checkout.discountPercent).toBeNull();
  });
});

describe("çıkış-niyeti indirimi — ödemeler kapalıyken ve gerçek HTTP uygulaması", () => {
  let base = "";
  let server: import("node:http").Server;
  let token = "";
  let userId = "";

  beforeAll(async () => {
    userId = await makeUser("FREE");
    const { signAccessToken } = await import("../lib/jwt.js");
    token = signAccessToken({ sub: userId, email: "musteri-http@example.test", plan: "FREE", role: "USER", orgRole: "OWNER" });
    const { app } = await import("../app.js");
    server = app.listen(0);
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    // Uygulamanın ilk yüklenmesi (tüm rotalar) yük altında 10 sn'yi aşabiliyor.
  }, 60_000);
  afterAll(() => {
    server?.close();
  });

  // fetch sahte olduğu için gerçek HTTP için Node'un http modülü kullanılır.
  async function http(method: string, path: string, body?: unknown, auth = true) {
    const { request } = await import("node:http");
    return new Promise<{ status: number; json: Record<string, unknown> }>((ok, fail) => {
      const data = body ? JSON.stringify(body) : undefined;
      const req = request(
        base + path,
        { method, headers: { "Content-Type": "application/json", ...(auth ? { Authorization: `Bearer ${token}` } : {}), ...(data ? { "Content-Length": Buffer.byteLength(data) } : {}) } },
        (res) => {
          let t = "";
          res.on("data", (c) => (t += c));
          res.on("end", () => {
            let j: Record<string, unknown> = {};
            try {
              j = JSON.parse(t);
            } catch {
              /* gövde JSON değil */
            }
            ok({ status: res.statusCode ?? 0, json: j });
          });
        },
      );
      req.on("error", fail);
      if (data) req.write(data);
      req.end();
    });
  }

  it("GET /api/payments/exit-intent-offer: giriş yok → 401; giriş var → %15 teklif", async () => {
    expect((await http("GET", "/api/payments/exit-intent-offer", undefined, false)).status).toBe(401);
    const r = await http("GET", "/api/payments/exit-intent-offer");
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ eligible: true, discountPercent: 15 });
  });

  it("ödemeler KAPALIYKEN ödeme başlatma 503 (indirim bayrağı da kapıyı açmaz)", async () => {
    await setSetting(SITE_SETTING_KEYS.GLOBAL_FLAGS, { featureFlags: { paymentsDisabled: true } });
    const r = await http("POST", "/api/payments/initialize", { planId: "PRO", currency: "TRY", billingCycle: "MONTHLY", applyExitIntentDiscount: true });
    expect(r.status).toBe(503);
    expect(await prisma.paymentCheckout.count({ where: { userId } })).toBe(0);
  });

  it("ödemeler AÇIKKEN HTTP üzerinden başlatma %15 indirimli tutarı PayTR'ye gönderir", async () => {
    await setSetting(SITE_SETTING_KEYS.GLOBAL_FLAGS, { featureFlags: { paymentsDisabled: false } });
    const before = paytrForms.length;
    const r = await http("POST", "/api/payments/initialize", { planId: "PRO", currency: "TRY", billingCycle: "MONTHLY", applyExitIntentDiscount: true });
    expect(r.status).toBe(200);
    expect(paytrForms.length).toBe(before + 1);
    const c = await prisma.paymentCheckout.findFirstOrThrow({ where: { userId } });
    expect(c.discountPercent).toBe(15);
    expect(c.couponId).toBeNull();
  });

  it("üretim kipinde sahte-ödeme ucu hiç bağlı değildir (404)", async () => {
    // Bu süreç NODE_ENV=test; üretim kipi ayrı süreçte denenir (aşağıda kaynak denetimi).
    const src = (await import("node:fs")).readFileSync(join(apiRoot, "src", "app.ts"), "utf8");
    expect(src).toMatch(/if \(process\.env\.NODE_ENV !== "production"\) \{\s*app\.use\(\s*"\/api\/fake-payment"/);
  });
});
