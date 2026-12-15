import { REFUND_SCOPE } from "../content/refundScope.mjs";
// Fiyatlandırma SSS soruları — ana sayfadaki tek SSS bölümünde ("Ödeme ve planlar" grubu) gösterilir
// ve FAQPage şemasına landing.ts üzerinden birleşik listeyle girer.
export type PricingFaqItem = { question: string; answer: string };

export const PRICING_FAQ_TR: PricingFaqItem[] = [
  {
    question: "7 günlük para iade garantisi nasıl çalışır?",
    answer: "İlk ödemenizden itibaren 7 gün içinde, herhangi bir neden göstermeksizin tam iade talep edebilirsiniz. İade talebinizi destek ekibimize iletmeniz yeterli — işlem 3–5 iş günü içinde tamamlanır. 7 günü geçtikten sonra iptal ederseniz mevcut abonelik döneminizin sonuna kadar tüm özelliklere erişiminiz kesintisiz devam eder; paranız boşa gitmez. Paket bu süre içinde iade edilirse sonradan aldığınız ek koltukların ücreti de iade edilir; sonradan alınan koltuk tek başına iade edilmez. Yapay zekâ kredi paketi hemen yüklendiği için iade edilmez (bizden kaynaklanan hatalar hariç). Pro ve İşletme paketlerinde, paket ödemesinden sonraki ilk 7 gün aylık yapay zekâ hakkının bir kısmı açıktır (Pro: 10, İşletme: 40); kalanı 8. gün açılır. Dilerseniz tamamını hemen açabilirsiniz; bu durumda o ödeme için 7 günlük iade garantisinden vazgeçmiş olursunuz. " + REFUND_SCOPE.tr.excluded,
  },
  {
    question: "Aboneliğim kendiliğinden yenilenir mi?",
    answer: "Hayır. Aboneliğiniz satın aldığınız dönemle sınırlıdır ve kendiliğinden yenilenmez; kartınızdan izniniz olmadan çekim yapılmaz. Bitmeden size e-posta ile hatırlatırız. Devam etmek isterseniz yenilemeyi hesabınızdan onaylarsınız; istemezseniz hiçbir şey yapmanız gerekmez, hesabınız Ücretsiz plana geçer ve verileriniz silinmez. Dönem içinde iptal ederseniz " + REFUND_SCOPE.tr.cancelRefund + "; sonrasında dönem sonuna kadar kullanım devam eder.",
  },
  {
    question: "Ücretsiz planda kredi kartı gerekli mi?",
    answer: "Hayır. Ücretsiz plan için herhangi bir ödeme bilgisi istenmez. Hesap oluşturarak hemen başlayabilirsiniz.",
  },
  {
    question: "Başlangıç planı yıllık seçenek sunuyor mu?",
    answer: "Hayır. Başlangıç planı yalnızca aylık olarak faturalandırılır; istediğiniz ay iptal edebilirsiniz. Plus, Pro ve İşletme için aylık/yıllık seçeneği mevcuttur.",
  },
  {
    question: "Pro ve İşletme arasındaki fark nedir?",
    answer: "Pro bireysel güç kullanıcıları için optimize edilmiştir. İşletme ise çok kullanıcılı ekipler içindir: {team.seats} kişi dahildir (ek koltukla en çok {team.maxSeats} kişi), ekip ayda {monthly.BUSINESS} sunucu işlemi ve {team.sigBase} imza isteğini ortak havuzdan kullanır (ek koltuk başına +{team.extraOps} işlem, +{team.extraSig} imza isteği), yapay zekâda ekip ortak aylık {ai.BUSINESS} hak kullanır (ek koltuk yapay zekâ hakkı eklemez; ekip sahibinin satın aldığı ek kredi de ortaktır; kısa belgede bir işlem 1 hak, uzun belgede her 60 bin karakter 1 hak, çeviride her 20 bin karakter 1 hak), tek seferde {batch.BUSINESS} dosya (her dosya 1 işlem) ve {file.BUSINESS}'a kadar dosya işlenir (bazı araçlarda sınır daha düşüktür). {team.seats} kişiye siz de dahilsiniz. Ek koltuğu 1 aylık ya da paketiniz bitene kadar alabilirsiniz. Cihazında çalışan araçlar sayılmaz.",
  },
  {
    question: "Yıllık plana geçince hemen mi uygulanır?",
    answer: "Evet. Yıllık plana geçiş anında aktif olur ve yıllık toplam ücret tek seferinde tahsil edilir.",
  },
  {
    question: "İşlenen dosyalarım ne kadar süre saklanıyor?",
    answer: "Web uygulamasında sunucuda işlenen dosyalar işlem biter bitmez silinir; çıktı dosyası indirebilmeniz için en fazla 24 saat saklanır. Yakında çıkacak Windows masaüstü uygulamasında dosyalar hiç sunucuya gönderilmeyecek — tüm işlem cihazınızda gerçekleşecek.",
  },
];

export const PRICING_FAQ_EN: PricingFaqItem[] = [
  {
    question: "How does the 7-day money-back guarantee work?",
    answer: "Within 7 days of your first payment, you can request a full refund for any reason. Just contact our support team — refunds are processed within 3–5 business days. If you cancel after 7 days, you keep full access until your current billing period ends, so your money never goes to waste. If the plan is refunded in this window, extra seats you bought later are refunded too; a later seat is not refunded on its own. AI credit packs are added immediately and are not refundable (except for errors on our side). On Pro and Business, only part of the monthly AI allowance is open during the first 7 days after a plan payment (Pro: 10, Business: 40); the rest opens on day 8. You may open all of it immediately, in which case you give up the 7-day refund guarantee for that payment. " + REFUND_SCOPE.en.excluded,
  },
  {
    question: "Does my subscription renew automatically?",
    answer: "No. Your subscription is limited to the period you bought and never renews on its own; your card is not charged without your confirmation. We email you a reminder before it ends. If you want to continue, you confirm the renewal from your account; if not, do nothing — your account returns to the Free plan and your data is never deleted. If you cancel during the period, you get " + REFUND_SCOPE.en.cancelRefund + "; access then continues until the period ends.",
  },
  {
    question: "Do I need a credit card for the free plan?",
    answer: "No. No payment information is required for the Free plan. Simply create an account and start immediately.",
  },
  {
    question: "Does the Starter plan offer a yearly option?",
    answer: "No. Starter is billed monthly only and can be cancelled any month. Plus, Pro and Business offer both monthly and yearly billing.",
  },
  {
    question: "What's the difference between Pro and Business?",
    answer: "Pro is optimized for individual power users. Business is built for teams: {team.seats} seats are included (up to {team.maxSeats} with extra seats), and the team shares a pool of {monthly.BUSINESS} server operations and {team.sigBase} signature requests a month (+{team.extraOps} operations and +{team.extraSig} requests per extra seat), plus a shared pool of {ai.BUSINESS} AI credits a month (extra seats add no AI credits; credits bought by the team owner are shared too; a short document uses 1 credit per operation, long documents 1 per 60,000 characters, translation 1 per 20,000 characters), {batch.BUSINESS} files per batch (each file counts as 1 operation) and files up to {file.BUSINESS} (some tools have a lower limit). The {team.seats} seats include you. Extra seats can be bought for 1 month or until your plan period ends. Tools that run on your device are not counted.",
  },
  {
    question: "Does switching to yearly take effect immediately?",
    answer: "Yes. Switching to yearly is instant and the annual total is charged in one payment.",
  },
  {
    question: "How long are my processed files stored?",
    answer: "Files processed on our server are deleted as soon as processing ends; the output file is kept for up to 24 hours so you can download it. With the upcoming Windows desktop app, files will never leave your device — all processing happens locally.",
  },
];
