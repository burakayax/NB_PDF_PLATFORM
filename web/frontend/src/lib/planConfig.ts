import type { FeatureKey } from "../api/subscription";
import { MEDIA_PLAN_LIMITS as MEDIA, formatMediaSize as mediaSize } from "./mediaPlanLimits.mjs";
import { AI_DOC_PAGE_LIMITS, DEVICE_BATCH_LIMITS, DEVICE_FILE_SIZE_MB, OCR_PAGE_LIMITS } from "./planTiers";

export type PlanId = "FREE" | "STARTER" | "PLUS" | "PRO" | "BUSINESS";
export type Currency = "TRY" | "USD";
export type BillingCycle = "MONTHLY" | "YEARLY";

/**
 * Ücretsiz planda (üye girişiyle) açık olan araçlar. Backend kaynağı:
 * `web/api/src/modules/subscription/subscription.config.ts` → FREE_TOOLS.
 * Araç kartlarındaki "Ücretsiz üyelik" rozeti buradan türetilir.
 */
export const FREE_PLAN_TOOL_IDS: FeatureKey[] = [
  "split",
  "merge",
  "compress",
  "word-to-pdf",
  "pdf-to-word",
  "pdf-to-image",
  "delete-pages",
  "rotate-pdf",
  "organize-pdf",
  "unlock-pdf",
  "pdf-to-text",
  "image-to-pdf",
  "sayfa-duzeni",
  "form-doldur",
  "ustveri-temizle",
  "imza-iste",
];

/**
 * Starter planında erişilebilen araçlar. Backend kaynağı:
 * `web/api/src/modules/subscription/subscription.config.ts` → STARTER_TOOLS.
 * Pazarlama kartındaki araç sayısı ve "araçları gör" modalı bu listeden türetilir;
 * iki taraf değişirse ikisi birlikte güncellenmelidir.
 */
export const STARTER_TOOL_IDS: FeatureKey[] = [
  "split",
  "merge",
  "compress",
  "delete-pages",
  "rotate-pdf",
  "organize-pdf",
  "unlock-pdf",
  "pdf-to-text",
  "encrypt",
  "pdf-to-image",
  "image-to-pdf",
  "word-to-pdf",
  "pdf-to-word",
  "sayfa-duzeni",
  "form-doldur",
  "ustveri-temizle",
  "imza-iste",
  "page-numbers",
  "watermark",
  "extract-images",
  "grayscale-pdf",
  "resize-pdf",
  "flip-pdf",
  "alternate-mix-pdf",
  "deskew-pdf",
  "pdf-yatay-yap",
  "pdf-tablo-buyut",
  "flatten-pdf",
  "excel-to-pdf",
  "pdf-to-excel",
];

/**
 * Plana göre kilitlenen araçların toplamı (Plus ve üzeri hepsini içerir) — sunucudaki
 * `featureCatalog` (subscription.config.ts) uzunluğuyla AYNI (33). Sitenin toplam araç
 * sayısı (cihazda çalışanlar ve yapay zekâ araçları dahil) bundan ayrıdır ve sayfa
 * metinlerinde otomatik sayaçtan gelir.
 */
export const TOTAL_TOOL_COUNT = 33;

export interface PlanDefinition {
  id: PlanId;
  nameTr: string;
  nameEn: string;
  /** Kart adının altındaki kısa açıklama — admin Plan Kartı CMS'inden override edilir. */
  taglineTr?: string;
  taglineEn?: string;
  badge?: { textTr: string; textEn: string; color: string };
  pricing: {
    monthly: { TRY: number; USD: number };
    yearly: { TRY: number; USD: number };
  };
  yearlyOnlyBilling?: boolean;
  monthlyOnlyBilling?: boolean;
  displayMonthlyEquivalent?: boolean;
  featuresTr: string[];
  featuresEn: string[];
  dailyOpsLimit: number | null;
  monthlyOpsLimit: number | null;
  fileSizeMB: number | null;
  batchLimit: number;
  watermark: boolean;
  seats: number | string;
}

/** Video/ses araçları: dosya başına MB ve tek seferde dosya sayısı (api plan-catalogue.ts ile AYNI). */
export { MEDIA_PLAN_LIMITS } from "./mediaPlanLimits.mjs";

export const PLANS: PlanDefinition[] = [
  {
    id: "FREE",
    nameTr: "Ücretsiz",
    nameEn: "Free",
    pricing: {
      monthly: { TRY: 0, USD: 0 },
      yearly: { TRY: 0, USD: 0 },
    },
    monthlyOnlyBilling: true,
    featuresTr: [
      "Birleştir, böl, döndür, sil, sırala, görsel→PDF: üyeliksiz ve sınırsız — dosyan cihazından çıkmaz",
      "Ücretsiz üyelikle sunucu araçlarında günde 3 işlem (ayda 30): sıkıştır, Word ↔ PDF, PDF→JPG…",
      "✏️ PDF Düzenle: günde {editorFree} düzenleme (yazıyı silin, değiştirin, görsel/imza ekleyin)",
      "✨ Hoş geldin hediyesi: 3 ücretsiz yapay zekâ hakkı",
      "Filigransız, reklamsız temiz çıktı — her planda",
      `PDF dosya boyutu ≤ ${DEVICE_FILE_SIZE_MB.FREE} MB`,
      `Taranmış belgeyi yazıya çevir: belge başına ${OCR_PAGE_LIMITS.FREE} sayfaya kadar`,
      "Başlangıç araçlarını (şifrele, filigran, Excel…) ayda 1 kez dene",
      `Video ve ses araçları: üyelikle dosya başına ${mediaSize(MEDIA.FREE.fileSizeLimitMB)} (üyeliksiz ${mediaSize(MEDIA.GUEST.fileSizeLimitMB)})`,
    ],
    featuresEn: [
      "Merge, split, rotate, delete, reorder, image→PDF: no account, unlimited — your file never leaves your device",
      "With a free account, 3 operations a day (30 a month) on server tools: compress, Word ↔ PDF, PDF→JPG…",
      "✏️ Edit PDF: {editorFree} edits a day (delete or change text, add images/signatures)",
      "✨ Welcome gift: 3 free AI credits",
      "Clean output — no watermark, no ads (every plan)",
      `PDF files up to ${DEVICE_FILE_SIZE_MB.FREE} MB`,
      `Scanned documents to text: up to ${OCR_PAGE_LIMITS.FREE} pages per document`,
      "Try each Starter tool (encrypt, watermark, Excel…) once a month",
      `Video and audio tools: ${mediaSize(MEDIA.FREE.fileSizeLimitMB)} per file with an account (${mediaSize(MEDIA.GUEST.fileSizeLimitMB)} without)`,
    ],
    dailyOpsLimit: 3,
    monthlyOpsLimit: 30,
    fileSizeMB: DEVICE_FILE_SIZE_MB.FREE,
    batchLimit: DEVICE_BATCH_LIMITS.FREE,
    watermark: false,
    seats: 1,
  },
  {
    id: "STARTER",
    nameTr: "Başlangıç",
    nameEn: "Starter",
    taglineTr: "Ara sıra dönüştürme yapanlar için.",
    taglineEn: "For occasional converters.",
    pricing: {
      monthly: { TRY: 12900, USD: 499 },
      yearly: { TRY: 129000, USD: 4992 },
    },
    displayMonthlyEquivalent: true,
    featuresTr: [
      "Ücretsiz'deki her şey + PDF şifreleme, filigran, sayfa numarası, Excel çevirme ve basit sayfa işlemleri",
      "Tüm CV şablonları ve AI Fotoğraf Stüdyosu açık",
      "✏️ PDF Düzenle: günde {editorStarter} düzenleme (Ücretsiz'de {editorFree})",
      "✨ Aylık 5 yapay zekâ hakkı (özetle, veri çıkar…); Sözleşme Denetçisi ek krediyle",
      "Günde 25, ayda en fazla 250 sunucu işlemi (dönüştür/sıkıştır)",
      `PDF dosya boyutu ≤ ${DEVICE_FILE_SIZE_MB.STARTER} MB`,
      `Taranmış belgeyi yazıya çevir: belge başına ${OCR_PAGE_LIMITS.STARTER} sayfaya kadar; sıkıştırmada tam istediğin boyut (örn. 200 KB)`,
      `Video ve ses: dosya başına ${mediaSize(MEDIA.STARTER.fileSizeLimitMB)}`,
      "E-posta destek",
    ],
    featuresEn: [
      "Everything in Free + PDF encryption, watermark, page numbers, Excel conversion and simple page tools",
      "All CV templates and the AI Photo Studio unlocked",
      "✏️ Edit PDF: {editorStarter} edits a day ({editorFree} on Free)",
      "✨ 5 AI credits/month (summarize, extract…); Contract Auditor with extra credits",
      "25 server operations a day (250 a month): convert/compress",
      `PDF files up to ${DEVICE_FILE_SIZE_MB.STARTER} MB`,
      `Scanned documents to text: up to ${OCR_PAGE_LIMITS.STARTER} pages per document; compress to an exact size (e.g. 200 KB)`,
      `Video and audio: ${mediaSize(MEDIA.STARTER.fileSizeLimitMB)} per file`,
      "Email support",
    ],
    dailyOpsLimit: 25,
    monthlyOpsLimit: 250,
    fileSizeMB: DEVICE_FILE_SIZE_MB.STARTER,
    batchLimit: DEVICE_BATCH_LIMITS.STARTER,
    watermark: false,
    seats: 1,
  },
  {
    id: "PLUS",
    nameTr: "Plus",
    nameEn: "Plus",
    taglineTr: "Düzenli PDF işi olanlar için.",
    taglineEn: "For regular PDF work.",
    badge: {
      textTr: "En Popüler",
      textEn: "Most Popular",
      color: "blue",
    },
    pricing: {
      monthly: { TRY: 27900, USD: 799 },
      yearly: { TRY: 240000, USD: 7200 },
    },
    displayMonthlyEquivalent: true,
    featuresTr: [
      "Başlangıç'taki her şey + PowerPoint ve HTML dönüşümleri, PDF/A ve PDF onarma",
      "✏️ PDF Düzenle sınırsız + taranmış belgelerde otomatik yazı tanıma (OCR)",
      "✨ Aylık 15 yapay zekâ hakkı; Sözleşme Denetçisi ek krediyle",
      "Günlük limit yok — ayda 600 sunucu işlemi",
      `Dosya boyutu ≤ ${DEVICE_FILE_SIZE_MB.PLUS} MB`,
      `Aynı anda ${DEVICE_BATCH_LIMITS.PLUS} dosya (toplu işlem); taranmış belgede ${OCR_PAGE_LIMITS.PLUS} sayfaya kadar`,
      "Ayda 10 imza isteği",
      "E-posta destek",
      `Video ve ses: dosya başına ${mediaSize(MEDIA.PLUS.fileSizeLimitMB)}, tek seferde ${MEDIA.PLUS.batchLimit} dosya`,
    ],
    featuresEn: [
      "Everything in Starter + PowerPoint and HTML conversions, PDF/A and PDF repair",
      "✏️ Unlimited Edit PDF + automatic text recognition (OCR) for scanned documents",
      "✨ 15 AI credits/month; Contract Auditor with extra credits",
      "No daily cap — 600 server operations a month",
      `Files up to ${DEVICE_FILE_SIZE_MB.PLUS} MB`,
      `${DEVICE_BATCH_LIMITS.PLUS} files at once (batch); scanned documents up to ${OCR_PAGE_LIMITS.PLUS} pages`,
      "10 signature requests a month",
      "Email support",
      `Video and audio: ${mediaSize(MEDIA.PLUS.fileSizeLimitMB)} per file, ${MEDIA.PLUS.batchLimit} files at once`,
    ],
    dailyOpsLimit: null,
    monthlyOpsLimit: 600,
    fileSizeMB: DEVICE_FILE_SIZE_MB.PLUS,
    batchLimit: DEVICE_BATCH_LIMITS.PLUS,
    watermark: false,
    seats: 1,
  },
  {
    id: "PRO",
    nameTr: "Pro",
    nameEn: "Pro",
    taglineTr: "Yapay zekâ ve API isteyenler için.",
    taglineEn: "For AI tools and API access.",
    badge: {
      textTr: "Ayda 1.000 sunucu işlemi",
      textEn: "1,000 server operations / month",
      color: "amber",
    },
    pricing: {
      monthly: { TRY: 44900, USD: 1299 },
      yearly: { TRY: 360000, USD: 10800 },
    },
    displayMonthlyEquivalent: true,
    featuresTr: [
      "Plus'taki her şey",
      "✨ Aylık 40 yapay zekâ hakkı (Plus'ta 15); Sözleşme Denetçisi ek krediyle",
      `Toplu işlem: tek seferde ${DEVICE_BATCH_LIMITS.PRO} dosya (her dosya 1 işlem sayılır)`,
      "Geliştirici API erişimi (AI uçları)",
      "Günlük limit yok — ayda 1.000 sunucu işlemi (Plus'ta 600)",
      `Dosya boyutu ≤ ${DEVICE_FILE_SIZE_MB.PRO} MB (Plus'ta ${DEVICE_FILE_SIZE_MB.PLUS})`,
      "Ayda 20 imza isteği",
      "Öncelikli destek: e-postan öne alınır",
      `Video ve ses: dosya başına ${mediaSize(MEDIA.PRO.fileSizeLimitMB)}, tek seferde ${MEDIA.PRO.batchLimit} dosya (toplu)`,
    ],
    featuresEn: [
      "Everything in Plus",
      "✨ 40 AI credits/month (Plus: 15); Contract Auditor with extra credits",
      `Batch processing: ${DEVICE_BATCH_LIMITS.PRO} files at once (each file counts as 1 operation)`,
      "Developer API access (AI endpoints)",
      "No daily cap — 1,000 server operations a month (Plus: 600)",
      `Files up to ${DEVICE_FILE_SIZE_MB.PRO} MB (Plus: ${DEVICE_FILE_SIZE_MB.PLUS})`,
      "20 signature requests a month",
      "Priority support: your emails are answered first",
      `Video and audio: ${mediaSize(MEDIA.PRO.fileSizeLimitMB)} per file, up to ${MEDIA.PRO.batchLimit} files at once`,
    ],
    dailyOpsLimit: null,
    monthlyOpsLimit: 1000,
    fileSizeMB: DEVICE_FILE_SIZE_MB.PRO,
    batchLimit: DEVICE_BATCH_LIMITS.PRO,
    watermark: false,
    seats: 1,
  },
  {
    id: "BUSINESS",
    nameTr: "İşletme",
    nameEn: "Business",
    taglineTr: "Ekipler ve kurumlar için.",
    taglineEn: "For teams and organizations.",
    badge: {
      textTr: "Ekipler İçin",
      textEn: "For Teams",
      color: "violet",
    },
    pricing: {
      monthly: { TRY: 149900, USD: 4999 },
      yearly: { TRY: 1500000, USD: 50400 },
    },
    featuresTr: [
      "Pro'daki her şey — ekip için ortak aylık 200 yapay zekâ hakkı (ek koltukla artmaz); Sözleşme Denetçisi ek krediyle",
      "Ekip yönetimi: siz dahil 5 kişi, ek kişiyle en çok 50 kişi",
      "Ekip paneli: kişi başı sunucu ve yapay zekâ kullanım raporu, tek fatura",
      "Ekip havuzu: ayda 5.000 sunucu işlemi (ek kişi başına +500)",
      `Toplu işlem: tek seferde ${DEVICE_BATCH_LIMITS.BUSINESS} dosya (her dosya 1 işlem sayılır)`,
      "Ekip havuzu: ayda 300 imza isteği (ek kişi başına +20)",
      "Dosya boyutu ≤ 1 GB (bazı araçlarda sınır daha düşük)",
      "Cihazında çalışan araçlar (birleştir, böl, döndür…) sınırsız",
      "Öncelikli destek: e-postan öne alınır",
      `Video ve ses: dosya başına ${mediaSize(MEDIA.BUSINESS.fileSizeLimitMB)}, tek seferde ${MEDIA.BUSINESS.batchLimit} dosya (toplu)`,
    ],
    featuresEn: [
      "Everything in Pro — a shared team pool of 200 AI credits a month (extra seats do not add AI credits); Contract Auditor with extra credits",
      "Team management: 5 people including you, up to 50 with extra seats",
      "Team panel: per-member report of server and AI usage, one invoice",
      "Team pool: 5,000 server operations a month (+500 per extra seat)",
      `Batch processing: ${DEVICE_BATCH_LIMITS.BUSINESS} files at once (each file counts as 1 operation)`,
      "Team pool: 300 signature requests a month (+20 per extra seat)",
      "Files up to 1 GB (some tools have a lower limit)",
      "Tools that run on your device (merge, split, rotate…) are unlimited",
      "Priority support: your emails are answered first",
      `Video and audio: ${mediaSize(MEDIA.BUSINESS.fileSizeLimitMB)} per file, up to ${MEDIA.BUSINESS.batchLimit} files at once`,
    ],
    dailyOpsLimit: null,
    monthlyOpsLimit: 5000,
    fileSizeMB: DEVICE_FILE_SIZE_MB.BUSINESS,
    batchLimit: DEVICE_BATCH_LIMITS.BUSINESS,
    watermark: false,
    seats: "5-50",
  },
];

/**
 * Prices are stored in minor units (kuruş for TRY, cents for USD). Always divide by 100.
 *
 * TL TUTARLARI KDV DAHİLDİR — müşteri ne görüyorsa onu öder.
 * BU DEĞERLER `web/api/src/lib/plan-catalogue.ts` İLE BİREBİR AYNI OLMAK
 * ZORUNDADIR; `plan-catalogue.test.ts` ayrışmayı derlemede yakalar. Burada
 * tutulmalarının tek sebebi sunucuya ulaşılamadığında ekranın boş kalmaması.
 */
export function formatPrice(
  plan: PlanDefinition,
  currency: Currency,
  cycle: BillingCycle,
): string {
  const raw =
    cycle === "YEARLY"
      ? plan.pricing.yearly[currency]
      : plan.pricing.monthly[currency];
  const faceValue = raw / 100;
  if (faceValue === 0) return currency === "TRY" ? "₺0" : "$0";
  if (currency === "USD") return `$${faceValue.toFixed(2)}`;
  return `₺${Math.round(faceValue).toLocaleString("tr-TR")}`;
}

export function getMonthlyEquivalent(
  plan: PlanDefinition,
  currency: Currency,
): string {
  const monthly = plan.pricing.yearly[currency] / 100 / 12;
  if (currency === "USD") return `$${monthly.toFixed(2)}/mo`;
  return `₺${Math.round(monthly).toLocaleString("tr-TR")}/ay`;
}

export function getYearlySavings(
  plan: PlanDefinition,
  currency: Currency,
): string {
  const monthly = plan.pricing.monthly[currency] / 100;
  const actual = plan.pricing.yearly[currency] / 100;
  const savings = monthly * 12 - actual;
  if (savings <= 0) return "";
  if (currency === "USD") return `$${savings.toFixed(0)}`;
  return `₺${Math.round(savings).toLocaleString("tr-TR")}`;
}
