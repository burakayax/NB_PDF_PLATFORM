import { REFUND_SCOPE } from "./refundScope.mjs";
/**
 * Standalone 7-day refund guarantee copy.
 * Consumed by pricing page components and any future refund-policy UI.
 */

export type RefundCopy = {
  /** Short badge shown inline near pricing cards */
  pricingBadge: string;
  /** Larger badge / section heading */
  badge: string;
  /** Main headline for a dedicated guarantee block */
  headline: string;
  /** One-paragraph explanation of the 7-day guarantee */
  subtext: string;
  /** What happens after the 7-day window — reassures late cancellers */
  afterWindowMessage: string;
  /** FAQ question */
  faqQuestion: string;
  /** FAQ answer */
  faqAnswer: string;
};

export const refundPolicyCopy: Record<"tr" | "en", RefundCopy> = {
  tr: {
    pricingBadge: "7 gün para iade garantisi " + REFUND_SCOPE.tr.badgeSuffix + "",
    badge: "💰 7 Gün İade Garantisi " + REFUND_SCOPE.tr.badgeSuffix + "",
    headline: "7 Gün İade Garantisi " + REFUND_SCOPE.tr.badgeSuffix + "",
    subtext:
      "Satın alma tarihinden itibaren 7 gün içinde memnun kalmazsanız ücretin tamamını iade ediyoruz. Gerekçe belirtmenize gerek yok — hesabınızdan tek tıkla talep edebilirsiniz. Tekrarlayan veya kötüye kullanıma dayalı taleplerde makul sınırlar uygulanır.",
    afterWindowMessage:
      "7 günü geçtikten sonra iptal ederseniz mevcut abonelik döneminiz sonuna kadar tüm özelliklere erişiminiz kesintisiz devam eder. Paranız boşa gitmez.",
    faqQuestion: "Para iade politikanız nedir?",
    faqAnswer:
      "Satın alımdan itibaren 7 gün içinde başvurursanız paket ücretinin tamamını, sonradan aldığınız ek koltukların ücretiyle birlikte iade ediyoruz. 7 günü geçtikten sonra aboneliğinizi iptal ederseniz dönem sonuna kadar platforma erişiminiz açık kalır. Pro ve İşletme paketlerinde, paket ödemesinden sonraki ilk 7 gün aylık yapay zekâ hakkının bir kısmı açıktır (Pro: 10, İşletme: 40); kalanı 8. gün açılır. Dilerseniz tamamını hemen açabilirsiniz; bu durumda o ödeme için 7 günlük iade garantisinden vazgeçmiş olursunuz. " + REFUND_SCOPE.tr.excluded,
  },
  en: {
    pricingBadge: "7-day money-back guarantee " + REFUND_SCOPE.en.badgeSuffix + "",
    badge: "💰 7-Day Money-Back Guarantee " + REFUND_SCOPE.en.badgeSuffix + "",
    headline: "7-Day Refund Guarantee " + REFUND_SCOPE.en.badgeSuffix + "",
    subtext:
      "Not satisfied within 7 days of purchase? We'll refund the full amount, no reason needed. Reasonable limits apply to repeated or abusive requests.",
    afterWindowMessage:
      "Cancel after 7 days and you keep full access until your current billing period ends. Your money never goes to waste.",
    faqQuestion: "What is your refund policy?",
    faqAnswer:
      "We offer a full refund of the plan payment, including extra seats you bought later, within 7 days of purchase. After 7 days, you can cancel anytime and retain access until the end of your billing period. On Pro and Business, only part of the monthly AI allowance is open during the first 7 days after a plan payment (Pro: 10, Business: 40); the rest opens on day 8. You may open all of it immediately, in which case you give up the 7-day refund guarantee for that payment. " + REFUND_SCOPE.en.excluded,
  },
};
