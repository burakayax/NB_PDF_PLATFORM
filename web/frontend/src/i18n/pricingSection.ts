import { REFUND_SCOPE } from "../content/refundScope.mjs";
import type { Language } from "./landing";

/** Landing + shared comparison copy for regional pricing UI. */
export function pricingSectionCopy(lang: Language) {
  const tr = lang === "tr";
  return {
    saveAnnual: (pct: number) =>
      tr ? `Yıllık faturalamada %${pct} tasarruf` : `Save ${pct}% vs paying monthly`,
    mostPopular: tr ? "En popüler" : "Most Popular",
    /** @param amount e.g. "2.63 TRY" or "2.63 ₺" */
    onlyPerDay: (amount: string) =>
      tr ? `Günde yalnızca ${amount}` : `Only ${amount}/day`,
    trustCancel: tr ? "Otomatik yenileme yok" : "No auto-renewal",
    trustSecure: tr ? "Güvenli ödeme" : "Secure payment",
    trustRefund: tr ? `7 gün para iade garantisi ${REFUND_SCOPE.tr.badgeSuffix}` : `7-day money-back guarantee ${REFUND_SCOPE.en.badgeSuffix}`,
    refundBadge: tr ? `💰 7 Gün İade Garantisi ${REFUND_SCOPE.tr.badgeSuffix}` : `💰 7-Day Money-Back Guarantee ${REFUND_SCOPE.en.badgeSuffix}`,
    refundHeading: tr ? `7 Gün İade Garantisi ${REFUND_SCOPE.tr.badgeSuffix}` : `7-Day Refund Guarantee ${REFUND_SCOPE.en.badgeSuffix}`,
    refundBody: tr
      ? `Plus, Pro ve İşletme aboneliklerinde satın alma tarihinden itibaren 7 gün içinde memnun kalmazsanız ücretin tamamını iade ediyoruz. Gerekçe belirtmenize gerek yok. ${REFUND_SCOPE.tr.excluded}`
      : `On Plus, Pro and Business: not satisfied within 7 days of purchase? We'll refund every penny. No questions asked. ${REFUND_SCOPE.en.excluded}`,
    refundAfterBody: tr
      ? "7 günü geçtikten sonra iptal ederseniz mevcut abonelik döneminiz sonuna kadar tüm özelliklere erişiminiz kesintisiz devam eder. Paranız boşa gitmez."
      : "Cancel after 7 days and you keep full access until your current billing period ends. Your money never goes to waste.",
    faqRefundQ: tr ? "Para iade politikanız nedir?" : "What is your refund policy?",
    faqRefundA: tr
      ? `Satın alımdan itibaren 7 gün içinde başvurursanız paket ücretinin tamamını, sonradan aldığınız ek koltukların ücretiyle birlikte iade ediyoruz. 7 günü geçtikten sonra aboneliğinizi iptal ederseniz dönem sonuna kadar platforma erişiminiz açık kalır. Pro ve İşletme paketlerinde, paket ödemesinden sonraki ilk 7 gün aylık yapay zekâ hakkının bir kısmı açıktır (Pro: 10, İşletme: 40); kalanı 8. gün açılır. Dilerseniz tamamını hemen açabilirsiniz; bu durumda o ödeme için 7 günlük iade garantisinden vazgeçmiş olursunuz. ${REFUND_SCOPE.tr.excluded}`
      : `We offer a full refund of the plan payment, including extra seats you bought later, within 7 days of purchase. After 7 days, you can cancel anytime and retain access until the end of your billing period. On Pro and Business, only part of the monthly AI allowance is open during the first 7 days after a plan payment (Pro: 10, Business: 40); the rest opens on day 8. You may open all of it immediately, in which case you give up the 7-day refund guarantee for that payment. ${REFUND_SCOPE.en.excluded}`,
    faqCancelAfterQ: tr ? "7 günden sonra iptal edersem ne olur?" : "What happens if I cancel after 7 days?",
    faqCancelAfterA: tr
      ? "Aboneliğiniz hemen iptal edilir ancak geçerli dönem sona erene kadar platformu kullanmaya devam edersiniz. Bir sonraki dönem için ücret alınmaz."
      : "Your subscription is cancelled immediately but you keep full access until your current period ends. No charges for the next period.",
    regionTry: tr ? "Türkiye fiyatları (TRY)" : "Turkey pricing (TRY)",
    regionIntl: tr ? "Uluslararası fiyatlar (USD)" : "International pricing (USD)",
    checkoutTryNote: tr
      ? "Ödeme TRY üzerinden işlenir."
      : "Checkout is billed in TRY via our payment partner.",
    compareTitle: tr ? "Plan karşılaştırması" : "Compare plans",
    compareColFree: tr ? "Ücretsiz" : "Free",
    compareColBasic: tr ? "Basic" : "Basic",
    compareColPro: tr ? "Pro" : "Pro",
    compareColAnnual: tr ? "Pro Yıllık" : "Pro Annual",
    rowPrice: tr ? "Fiyat" : "Price",
    rowBilling: tr ? "Faturalama" : "Billing",
    rowProcessing: tr ? "İşlem hızı" : "Processing",
    rowQuality: tr ? "Çıktı kalitesi" : "Output quality",
    rowTOOLS: tr ? "PDF araçları" : "PDF TOOLS",
    rowDaily: tr ? "Günlük limit" : "Daily limit",
    valFree: tr ? "Ücretsiz" : "Free",
    valBasic: tr ? "Aylık" : "Monthly",
    valPro: tr ? "Aylık" : "Monthly",
    valAnnual: tr ? "Yıllık" : "Annual",
    valQueue: tr ? "Sıra / gecikme olabilir" : "Queue / delays may apply",
    valInstant: tr ? "Öncelikli, anında" : "Priority, instant",
    valStd: tr ? "Tam" : "Full",
    valFull: tr ? "Tam" : "Full",
    valCore: tr ? "Temel +" : "Core +",
    valAll: tr ? "Tümü" : "All",
    valLimited: tr ? "Günlük kota" : "Daily cap",
    valUnlimited: tr ? "Sınırsız" : "Unlimited",
    freeTitle: tr ? "Ücretsiz" : "Free",
    freeDesc: tr ? "Deneme ve hafif günlük kullanım." : "Try the product and light daily use.",
    basicTitle: tr ? "Basic" : "Basic",
    basicDesc: tr ? "Bireysel kullanıcılar için sınırsız işlem ve tam araç seti." : "Unlimited runs and full toolkit for individuals.",
    proTitle: tr ? "Pro" : "Pro",
    proDesc: tr ? "Tam kalite; günlük üretim kullanımı için ideal." : "Full quality for daily production use.",
    annualTitle: tr ? "Pro — Yıllık" : "Pro — Annual",
    annualDesc: tr ? "Pro’nun tüm avantajları, en iyi değer." : "All Pro benefits with the best value.",
    ctaStart: tr ? "Ücretsiz başla" : "Start free",
    ctaChoose: tr ? "Basic seç" : "Choose Basic",
    ctaPro: tr ? "Pro’ya geç" : "Get Pro",
    ctaAnnual: tr ? "Yıllık Pro" : "Get annual Pro",
    featFree1: tr ? "Günlük sınırlı işlem" : "Limited daily operations",
    featFree2: tr ? "Çekirdek PDF araçları" : "Core PDF TOOLS",
    featFree3: tr ? "Web erişimi" : "Web access",
    featPaid1: tr ? "Yüksek aylık işlem kotası" : "High monthly operation quota",
    featPaid2: tr ? "Tüm premium araçlar" : "All premium TOOLS",
    featPaid3: tr ? "Öncelikli e-posta desteği (Pro)" : "Priority email support (Pro)",
    featBasicNote: tr ? "Standart öncelik" : "Standard priority",
    featTeam: tr ? "Çok kullanıcılı (İşletme planı)" : "Multi-user (Business plan)",
  };
}
