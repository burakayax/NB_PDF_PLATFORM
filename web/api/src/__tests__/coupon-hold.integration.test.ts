/** Kupon ayırma: açık ödeme sayfası hakkı tutar, terk edilen bırakır, parası alınmış ödeme reddedilmez. */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("nodemailer", () => ({ default: { createTransport: () => ({ sendMail: async () => ({}), verify: async () => true }) } }));
vi.mock("../lib/feature-switches.js", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  invoicingPaused: vi.fn(async () => true),
  exportExemptionOpen: vi.fn(async () => false),
  foreignPaymentsOpen: vi.fn(async () => false),
}));

const apiRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const dbDir = mkdtempSync(join(tmpdir(), "nbpdf-coupon-"));
Object.assign(process.env, {
  DATABASE_URL: `file:${join(dbDir, "c.db").split(sep).join("/")}`,
  PAYMENTS_PROVIDER: "paytr",
  PAYTR_MERCHANT_ID: "100000",
  PAYTR_MERCHANT_KEY: "test-key",
  PAYTR_MERCHANT_SALT: "test-salt",
  PAYTR_TEST_MODE: "true",
  BILLING_ENCRYPTION_KEY: process.env.BILLING_ENCRYPTION_KEY || "a".repeat(64),
});
execFileSync(process.execPath, [join(apiRoot, "node_modules", "prisma", "build", "index.js"), "db", "push"], {
  cwd: apiRoot,
  env: process.env,
  stdio: "pipe",
});
vi.stubGlobal("fetch", async () => ({ ok: true, status: 200, json: async () => ({ status: "success", token: "tkn" }) }));

const { prisma } = await import("../lib/prisma.js");
const { createPaymentCheckoutSession, fulfillPaidCheckout, isSuccessRedirect } = await import("../modules/payment/payment.service.js");
const { validateCouponForUser, COUPON_HOLD_MINUTES } = await import("../modules/coupon/coupon.service.js");

afterAll(async () => {
  await prisma.$disconnect();
  vi.unstubAllGlobals();
  rmSync(dbDir, { recursive: true, force: true });
});

let n = 0;
const newUser = () =>
  prisma.user.create({
    data: {
      email: `k${++n}@example.test`,
      passwordHash: "x",
      isVerified: true,
      billingAddressLine: "Deneme Sokak 1",
      billingDistrict: "Kadıköy",
      city: "İstanbul",
      billingCountryCode: "TR",
    },
  });
const newCoupon = (code: string, usageLimitTotal: number | null = null) =>
  prisma.coupon.create({ data: { code, discountPercent: 20, usageLimitPerUser: 1, usageLimitTotal } });
const start = (userId: string, couponId: string) =>
  createPaymentCheckoutSession({ userId, plan: "PRO", clientIp: "203.0.113.1", couponId, discountPercent: 20 });
const pay = async (conversationId: string) => {
  const row = await prisma.paymentCheckout.findUniqueOrThrow({ where: { conversationId } });
  return fulfillPaidCheckout(conversationId, { status: "success", paymentStatus: "SUCCESS", paidPrice: row.priceTry, conversationId });
};

describe("kupon ayırma", () => {
  it("kişi başı 1: ikinci ödeme açılmaz, ödeme tamamlanınca da açılmaz", async () => {
    const user = await newUser();
    const coupon = await newCoupon("BIRKEZ");
    const first = await start(user.id, coupon.id);
    await expect(start(user.id, coupon.id)).rejects.toThrow(/açık bir ödeme sayfasında/);
    expect(await validateCouponForUser("BIRKEZ", user.id)).toEqual({ ok: false, reason: "held" });
    expect(isSuccessRedirect(await pay(first.conversationId))).toBe(true);
    expect(await validateCouponForUser("BIRKEZ", user.id)).toEqual({ ok: false, reason: "limit" });
    expect(await prisma.couponUse.count({ where: { couponId: coupon.id } })).toBe(1);
  });

  it("toplam 1: başka kullanıcı da açamaz; terk edilen ödeme süre dolunca hakkı bırakır", async () => {
    const [a, b] = [await newUser(), await newUser()];
    const coupon = await newCoupon("TEKHAK", 1);
    const abandoned = await start(a.id, coupon.id);
    await expect(start(b.id, coupon.id)).rejects.toThrow(/açık bir ödeme sayfasında/);
    await prisma.paymentCheckout.update({
      where: { conversationId: abandoned.conversationId },
      data: { createdAt: new Date(Date.now() - (COUPON_HOLD_MINUTES + 1) * 60_000) },
    });
    const second = await start(b.id, coupon.id);
    expect(isSuccessRedirect(await pay(second.conversationId))).toBe(true);
    // Süresi geçmiş ayırmanın parası yine de gelirse ödeme reddedilmez, paket açılır.
    expect(isSuccessRedirect(await pay(abandoned.conversationId))).toBe(true);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: a.id } })).plan).toBe("PRO");
  });

  it("başarısız ödeme hakkı hemen bırakır", async () => {
    const user = await newUser();
    const coupon = await newCoupon("BASARISIZ", 1);
    const first = await start(user.id, coupon.id);
    await prisma.paymentCheckout.update({ where: { conversationId: first.conversationId }, data: { status: "failed" } });
    await expect(start(user.id, coupon.id)).resolves.toBeTruthy();
  });

  it("aynı anda başlayan iki ödemeden ikisi birden açılamaz", async () => {
    const [a, b] = [await newUser(), await newUser()];
    const coupon = await newCoupon("YARIS", 1);
    const results = await Promise.allSettled([start(a.id, coupon.id), start(b.id, coupon.id)]);
    expect(results.filter((r) => r.status === "fulfilled").length).toBeLessThanOrEqual(1);
  });
});
