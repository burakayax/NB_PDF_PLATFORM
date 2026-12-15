// ────────────────────────────────────────────────────────────────────────────
// İADE KAPSAMI — TEK GERÇEK KAYNAK (2026-12-15 Patron kararı)
// 7 günlük iade garantisi Plus, Pro ve İşletme aboneliklerindedir.
// Başlangıç paketi (bu tarihten sonra alınanlar), 7 Günlük Geçiş, AI kredi paketi, CV Geçişi ve
// tek başına ek koltuk iade edilmez. Fiyat sayfası, SSS, SEO metinleri ve yasal metinler bu dosyadan beslenir;
// elle tekrar yazılmaz. (Sunucu kuralı: web/api PLAN_CHECKOUT_WHERE + PaymentCheckout.noRefund.)
// ────────────────────────────────────────────────────────────────────────────
export const REFUND_SCOPE = {
  tr: {
    /** Garantinin kapsadığı planlar (cümle içinde). */
    plans: "Plus, Pro ve İşletme",
    /** Kısa rozet/başlık eki. */
    badgeSuffix: "(Plus, Pro, İşletme)",
    /** Garanti dışındakileri söyleyen tek cümle. */
    excluded:
      "7 günlük iade garantisi yalnızca Plus, Pro ve İşletme abonelikleri içindir; Başlangıç paketi, 7 Günlük Geçiş, yapay zekâ kredi paketi, CV Geçişi ve tek başına ek koltuk iade edilmez.",
    /** "İptal edersem?" SSS cümlesinin iade kısmı (cümle içinde, "X, sonrasında ..." biçiminde). */
    cancelRefund: "Plus, Pro ve İşletme aboneliklerinde ilk 7 gün içinde tam iade (Başlangıç paketi ve 7 Günlük Geçiş iade edilmez)",
    /** Tek kullanımlık/anında yüklenen ürünler (yasal metinde tek yerde). */
    singleUse:
      "Tek kullanımlık veya ödeme anında hesaba yüklenen ürünler (yapay zekâ kredi paketi, CV Geçişi, 7 Günlük Geçiş ve tek başına ek koltuk) iade edilmez; Başlangıç paketi de iade garantisi dışındadır. Bu ürünlerde hizmetin ifasına onayınızla ödeme anında başlanır ve cayma hakkı sona erer. Hizmetin hatalı olması veya sunulamaması (ör. çift çekim, kredinin yüklenmemesi) ile yasal zorunlu haller saklıdır.",
  },
  en: {
    plans: "Plus, Pro and Business",
    cancelRefund: "a full refund within the first 7 days on Plus, Pro and Business subscriptions (the Starter plan and the 7-Day Pass are not refundable)",
    badgeSuffix: "(Plus, Pro, Business)",
    excluded:
      "The 7-day refund guarantee applies to Plus, Pro and Business subscriptions only; the Starter plan, the 7-Day Pass, AI credit packs, the CV Pass and extra seats on their own are not refundable.",
    singleUse:
      "One-time products or products loaded to your account at the moment of payment (AI credit packs, the CV Pass, the 7-Day Pass and extra seats on their own) are not refundable; the Starter plan is also outside the refund guarantee. For these products performance starts at payment with your consent and the right of withdrawal ends. Cases where the service is faulty or cannot be provided (for example a double charge or credits not being added) and mandatory legal cases are reserved.",
  },
};
