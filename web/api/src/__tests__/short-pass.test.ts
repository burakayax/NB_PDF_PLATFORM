/**
 * 7 GÜNLÜK GEÇİŞ — birim testleri (veritabanı yok): kim alabilir, iade filtresi, bitiş tarihi, fatura adı.
 */
import { describe, expect, it } from "vitest";
import { SHORT_PASS, PLAN_PRICES, netFromGrossTry } from "../lib/plan-catalogue.js";
import { shortPassBlockReason, shortPassConsentOk, NO_REFUND_DOCS_DATE } from "../lib/short-pass.js";
import { isShortPassCheckout, nextSubscriptionExpiry, PLAN_CHECKOUT_WHERE } from "../modules/payment/subscription-period.js";
import { subscriptionInvoiceName } from "../modules/payment/invoice-labels.js";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse("2026-12-15T12:00:00Z");
const org = (plan: string, expiryDays: number | null, extra: Record<string, unknown> = {}) =>
  ({ plan, subscriptionExpiry: expiryDays == null ? null : new Date(NOW + expiryDays * DAY), overrideExpiresAt: null, basePlan: null, subscriptionStatus: "active", ...extra }) as never;
const base = { userPlan: "FREE", organization: null, isTeamMember: false, currency: "TRY", billingCountryCode: "TR", now: NOW };

describe("7 Günlük Geçiş — katalog", () => {
  it("149 TL, 7 gün, Plus (KDV dahil; net 124,17)", () => {
    expect(SHORT_PASS).toEqual({ plan: "PLUS", days: 7, tryGross: "149.00" });
    expect(netFromGrossTry(SHORT_PASS.tryGross)).toBe("124.17");
  });
  it("Plus aylık fiyatından ucuz (bilet, abonelik gibi satılmaz)", () => {
    expect(Number(SHORT_PASS.tryGross)).toBeLessThan(Number(PLAN_PRICES.PLUS.tryGrossMonthly));
  });
});

describe("7 Günlük Geçiş — kim alabilir", () => {
  it("Ücretsiz hesap alabilir", () => {
    expect(shortPassBlockReason({ ...base, organization: org("FREE", null) })).toBeNull();
  });
  it("Plus (süresi süren) alabilir", () => {
    expect(shortPassBlockReason({ ...base, userPlan: "PLUS", organization: org("PLUS", 10) })).toBeNull();
  });
  it.each(["STARTER", "PRO", "BUSINESS"])("aktif %s paketi olan ENGELLENİR ve nedeni söylenir", (plan) => {
    const why = shortPassBlockReason({ ...base, userPlan: plan, organization: org(plan, 10) });
    expect(why).toMatch(/aktif/i);
    expect(why).toMatch(/kalan süre/i);
  });
  it("süresi BİTMİŞ Pro artık Ücretsiz sayılır → alabilir", () => {
    expect(shortPassBlockReason({ ...base, userPlan: "PRO", organization: org("PRO", -2) })).toBeNull();
  });
  it("süren geçici (panelden) Pro → engellenir", () => {
    const o = org("PRO", null, { overrideExpiresAt: new Date(NOW + 2 * DAY), basePlan: "FREE" });
    expect(shortPassBlockReason({ ...base, userPlan: "PRO", organization: o })).not.toBeNull();
  });
  it("kurumu olmayan kullanıcıda kullanıcı kaydındaki plan geçerli", () => {
    expect(shortPassBlockReason({ ...base, userPlan: "PRO", organization: null })).not.toBeNull();
    expect(shortPassBlockReason({ ...base, userPlan: "FREE", organization: null })).toBeNull();
  });
  it("ekip üyesi alamaz", () => {
    expect(shortPassBlockReason({ ...base, isTeamMember: true })).toMatch(/ekip/);
  });
  it("kupon ve çıkış indirimi uygulanmaz → istek reddedilir", () => {
    expect(shortPassBlockReason({ ...base, couponCode: "INDIRIM10" })).toMatch(/kupon/i);
    expect(shortPassBlockReason({ ...base, applyExitIntentDiscount: true })).toMatch(/indirim/i);
    expect(shortPassBlockReason({ ...base, couponCode: "   " })).toBeNull();
  });
  it("yalnız TL ve Türkiye fatura adresi", () => {
    expect(shortPassBlockReason({ ...base, currency: "USD" })).toMatch(/TL/);
    expect(shortPassBlockReason({ ...base, billingCountryCode: "DE" })).toMatch(/Türkiye/);
    expect(shortPassBlockReason({ ...base, billingCountryCode: null })).toBeNull();
  });
});

describe("7 Günlük Geçiş — açık onay", () => {
  it("üç alan da tam olmadan geçmez", () => {
    expect(shortPassConsentOk(undefined).ok).toBe(false);
    expect(shortPassConsentOk({}).ok).toBe(false);
    expect(shortPassConsentOk({ termsAccepted: true, documentVersion: "2026-12-15-bilet" }).ok).toBe(false);
    expect(shortPassConsentOk({ termsAccepted: true, noRefundAccepted: false, documentVersion: "2026-12-15-bilet" }).ok).toBe(false);
    expect(shortPassConsentOk({ termsAccepted: true, noRefundAccepted: true, documentVersion: "bugün" }).ok).toBe(false);
    expect(shortPassConsentOk({ termsAccepted: true, noRefundAccepted: true, documentVersion: "2026-12-15" }).ok).toBe(false); // bilet etiketi şart
    expect(shortPassConsentOk({ termsAccepted: "true", noRefundAccepted: true, documentVersion: "2026-12-15-bilet" }).ok).toBe(false);
  });
  it("tam onay geçer ve sürümü döndürür", () => {
    expect(shortPassConsentOk({ termsAccepted: true, noRefundAccepted: true, documentVersion: "2026-12-15-bilet" })).toEqual({ ok: true, documentVersion: "2026-12-15-bilet" });
  });
});

describe("7 Günlük Geçiş — iade dışı", () => {
  it("iade filtresi 7 günlük süreyi dışlar (Prisma koşulu)", () => {
    expect(PLAN_CHECKOUT_WHERE.noRefund).toBe(false);
    expect(PLAN_CHECKOUT_WHERE.seatsOnly).toBe(false);
  });
  it("yalnız Plus + 7 gün + koltuk/kredi/CV değil olan ödeme bilet sayılır", () => {
    const pass = { plan: "PLUS", subscriptionDays: 7, seatsOnly: false, cvPassHours: null, bonusAiCredits: null };
    expect(isShortPassCheckout(pass)).toBe(true);
    expect(isShortPassCheckout({ ...pass, plan: "PRO" })).toBe(false);
    expect(isShortPassCheckout({ ...pass, subscriptionDays: 30 })).toBe(false);
    expect(isShortPassCheckout({ ...pass, seatsOnly: true })).toBe(false);
    expect(isShortPassCheckout({ ...pass, bonusAiCredits: 50 })).toBe(false);
    expect(isShortPassCheckout({ ...pass, cvPassHours: 24 })).toBe(false);
  });
});

describe("7 Günlük Geçiş — süre bitişi", () => {
  it("Ücretsiz hesapta bitiş tam 7 gün sonradır (mevcut abonelik bitiş mekanizması okur ve FREE'ye düşürür)", () => {
    const end = nextSubscriptionExpiry({ plan: "FREE", subscriptionStatus: null, subscriptionExpiry: null, overrideExpiresAt: null }, "PLUS", 7, NOW);
    expect(end.getTime()).toBe(NOW + 7 * DAY);
  });
  it("süren Plus'ın ÜSTÜNE eklenir (Plus sahibi gününü kaybetmez)", () => {
    const cur = new Date(NOW + 10 * DAY);
    const end = nextSubscriptionExpiry({ plan: "PLUS", subscriptionStatus: "active", subscriptionExpiry: cur, overrideExpiresAt: null }, "PLUS", 7, NOW);
    expect(end.getTime()).toBe(cur.getTime() + 7 * DAY);
  });
});

describe("7 Günlük Geçiş — fatura adı", () => {
  it("faturada ayrı ve açık adlandırılır", () => {
    expect(subscriptionInvoiceName({ plan: "PLUS", billingCycle: "MONTHLY", subscriptionDays: 7 })).toBe("Plus 7 Günlük Geçiş (7 Gün)");
  });
  it("normal Plus aylık adı değişmez", () => {
    expect(subscriptionInvoiceName({ plan: "PLUS", billingCycle: "MONTHLY", subscriptionDays: 30 })).toBe("Plus Abonelik (1 Aylık)");
  });
});

describe("7 Günlük Geçiş — ödeme e-postası", () => {
  it("bileti adlandırır ve yenilenmez/iade edilmez der; normal paket e-postası değişmez", async () => {
    const { createPaymentSuccessEmailTemplate } = await import("../modules/subscription/subscription.email.js");
    const pass = createPaymentSuccessEmailTemplate({ planName: "PLUS", amount: "149.00", currency: "TRY", periodEnd: "22 Aralık 2026", lang: "tr", shortPass: true });
    expect(pass.subject).toMatch(/Plus 7 Günlük Geçiş/);
    expect(pass.html).toMatch(/iade edilmez/);
    expect(pass.html).toMatch(/Ücretsiz plana döner/);
    const normal = createPaymentSuccessEmailTemplate({ planName: "PLUS", amount: "279.00", currency: "TRY", periodEnd: "x", lang: "tr" });
    expect(normal.subject).not.toMatch(/Geçiş/);
    expect(normal.html).not.toMatch(/7 Günlük Geçiş/);
  });
});

describe("7 Günlük Geçiş — panelden verilen Plus ve eski onay sürümü", () => {
  it("süresiz, geçici (panel) veya aktif olmayan Plus'a satılmaz; normal Plus'a satılır", () => {
    expect(shortPassBlockReason({ ...base, userPlan: "PLUS", organization: org("PLUS", 10) })).toBeNull();
    expect(shortPassBlockReason({ ...base, userPlan: "PLUS", organization: org("PLUS", null) })).toMatch(/panelden/);
    expect(shortPassBlockReason({ ...base, userPlan: "PLUS", organization: org("PLUS", 900) })).toMatch(/süresi bitince/);
    expect(shortPassBlockReason({ ...base, userPlan: "PLUS", organization: org("PLUS", 10, { overrideExpiresAt: new Date(NOW + 2 * DAY), basePlan: "FREE" }) })).toMatch(/panelden/);
    expect(shortPassBlockReason({ ...base, userPlan: "PLUS", organization: org("PLUS", 10, { subscriptionStatus: "canceled" }) })).toMatch(/süresi bitince/);
    expect(shortPassBlockReason({ ...base, userPlan: "PLUS", organization: org("PLUS", 10, { subscriptionStatus: "canceled" }) })).not.toMatch(/panelden/);
  });
  it("onay sürümü güncel sürümle birebir eşleşmeli (eski/uydurma tarih reddedilir) ve ön yüzdeki sürümle aynıdır", async () => {
    const ok = { termsAccepted: true, noRefundAccepted: true };
    expect(shortPassConsentOk({ ...ok, documentVersion: "2026-12-01-bilet" }).ok).toBe(false);
    expect(shortPassConsentOk({ ...ok, documentVersion: "2099-01-01-bilet" }).ok).toBe(false);
    const { readFileSync } = await import("node:fs");
    const fe = readFileSync(new URL("../../../frontend/src/content/legalVersion.ts", import.meta.url), "utf8");
    expect(fe).toContain(`DISTANCE_SALES_DOCS_VERSION = "${NO_REFUND_DOCS_DATE}"`);
  });
});
