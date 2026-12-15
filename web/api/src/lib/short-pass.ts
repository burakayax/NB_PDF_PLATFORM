/**
 * 7 GÜNLÜK GEÇİŞ — kim alabilir, ne zaman engellenir.
 *
 * Kurallar (Patron kararı 2026-12-15):
 *  - Yalnız ÜCRETSİZ kullanıcı ya da zaten Plus olan kullanıcı alabilir.
 *  - Başlangıç / Pro / İşletme aktifken ALINAMAZ. Başlangıç neden engelli: bilet planı "Plus" yapar ve
 *    mevcut bitiş tarihini yalnız AYNI plan için uzatır; Başlangıç'tan geçişte Başlangıç'ın ödenmiş kalan
 *    günleri 7 gün sonunda kaybolurdu. En güvenli seçenek engellemektir (müşteri parasını yitirmez).
 *  - Ekip üyesi (paketi ekipten gelen) alamaz.
 *  - Kupon ve çıkış indirimi uygulanmaz; yalnız TL ve Türkiye faturası.
 *  - Satın alırken açık onay zorunludur (cayma hakkından feragat + yenilenmez/iade edilmez).
 */
import { effectiveOrgPlan } from "./team-entitlement.js";

type OrgState = Parameters<typeof effectiveOrgPlan>[0];

const PLAN_NAMES_TR: Record<string, string> = {
  STARTER: "Başlangıç",
  PRO: "Pro",
  BUSINESS: "İşletme",
};

/** Alıma engel varsa kullanıcıya gösterilecek açık Türkçe neden; engel yoksa null. */
export function shortPassBlockReason(input: {
  userPlan: string | null | undefined;
  organization: OrgState;
  isTeamMember: boolean;
  couponCode?: string | null;
  applyExitIntentDiscount?: boolean;
  currency: string;
  billingCountryCode?: string | null;
  now?: number;
}): string | null {
  if (input.isTeamMember) {
    return "Paketiniz ekip üzerinden geldiği için 7 Günlük Geçiş satın alınamaz.";
  }
  if (input.couponCode?.trim() || input.applyExitIntentDiscount) {
    return "7 Günlük Geçiş'te kupon ve indirim uygulanmaz. Lütfen kupon kodunu kaldırıp tekrar deneyin.";
  }
  if (input.currency !== "TRY") {
    return "7 Günlük Geçiş yalnızca Türk Lirası (TL) ile satın alınabilir.";
  }
  const country = (input.billingCountryCode ?? "").toUpperCase().trim();
  if (country !== "" && country !== "TR") {
    return "7 Günlük Geçiş şimdilik yalnızca Türkiye fatura adresli hesaplara satılıyor.";
  }
  // Geçerli plan: kurumun süresi bitmemiş planı; kurum yoksa kullanıcı kaydındaki plan.
  const effective = input.organization ? effectiveOrgPlan(input.organization, input.now) : (input.userPlan ?? "FREE");
  if (effective === "PLUS" && input.organization) {
    // Panelden verilen geçici/süresiz Plus: satın alma bitişi "bugün + 7 gün"e çekerdi (mevcut süre kısalırdı ve
    // panel geçici planı kapanırdı). En güvenlisi bu hesaplarda hiç satmamak.
    const org = input.organization as { overrideExpiresAt?: Date | null; subscriptionExpiry?: Date | null; subscriptionStatus?: string | null };
    const now = input.now ?? Date.now();
    const exp = org.subscriptionExpiry?.getTime() ?? null;
    if (org.overrideExpiresAt || exp == null) {
      return "Plus paketiniz panelden tanımlanmış (süresiz/geçici) olduğu için 7 Günlük Geçiş satın alınamaz; mevcut süreniz kısalırdı.";
    }
    if (exp - now > 400 * 24 * 60 * 60 * 1000 || org.subscriptionStatus !== "active") {
      return "Mevcut Plus paketinizin süresi bitince 7 Günlük Geçiş alabilirsiniz; şimdi alırsanız kalan süreniz kısalırdı.";
    }
  }
  if (effective === "FREE" || effective === "PLUS") return null;
  const name = PLAN_NAMES_TR[effective] ?? effective;
  return `Şu an aktif ${name} paketiniz var. 7 Günlük Geçiş yalnızca Ücretsiz plandaki veya Plus paketi olan hesaplar içindir; kalan sürenizi kaybetmemeniz için bu paketle birlikte alınamaz.`;
}

/**
 * İade garantisi OLMAYAN ürünlerde (7 Günlük Geçiş: "-bilet", Başlangıç paketi: "-iadesiz") ödeme ekranındaki
 * açık onayın sunucu tarafı denetimi (ekran atlatılabildiği için sunucuda da aranır). Sürüm etiketi
 * hangi metnin kabul edildiğini gösterir ve ödeme kaydına yazılır.
 */
/** Onay metinlerinin güncel sürüm tarihi. Eski/uydurma sürüm reddedilir (frontend legalVersion.ts ile aynı olmalı; test denetler). */
export const NO_REFUND_DOCS_DATE = "2026-12-15";

export function noRefundConsentOk(consent: unknown, suffix: "bilet" | "iadesiz"): { ok: true; documentVersion: string } | { ok: false } {
  const c = (consent ?? {}) as { termsAccepted?: unknown; noRefundAccepted?: unknown; documentVersion?: unknown };
  const documentVersion = typeof c.documentVersion === "string" ? c.documentVersion : "";
  if (c.termsAccepted !== true || c.noRefundAccepted !== true || documentVersion !== `${NO_REFUND_DOCS_DATE}-${suffix}`) {
    return { ok: false };
  }
  return { ok: true, documentVersion };
}

/** 7 Günlük Geçiş onayı. */
export function shortPassConsentOk(consent: unknown) {
  return noRefundConsentOk(consent, "bilet");
}
