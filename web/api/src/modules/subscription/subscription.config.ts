/**
 * Feature key union and built-in plan defaults used when `SiteSetting` / `packages.config`
 * has no overlay. Runtime entitlements resolve via `getPlanDefinitionsResolved()` (DB + fallback).
 */
import type { Plan } from "@prisma/client";
import { PLAN_LIMITS } from "../../lib/plan-catalogue.js";
export const featureCatalog = [
  "split",
  "merge",
  "pdf-to-word",
  "word-to-pdf",
  "excel-to-pdf",
  "pdf-to-excel",
  "compress",
  "encrypt",
  "delete-pages",
  "rotate-pdf",
  "organize-pdf",
  "unlock-pdf",
  "watermark",
  "page-numbers",
  "repair-pdf",
  "pdf-to-ppt",
  "ppt-to-pdf",
  "pdf-to-image",
  "image-to-pdf",
  "html-to-pdf",
  "pdf-to-text",
  "flatten-pdf",
  "grayscale-pdf",
  "resize-pdf",
  "flip-pdf",
  "alternate-mix-pdf",
  "deskew-pdf",
  "pdf-yatay-yap",
  "pdf-tablo-buyut",
  "form-doldur",
  "ustveri-temizle",
  "pdf-to-pdfa",
  "sayfa-duzeni",
  "imza-iste",
  "extract-images",
] as const;

export type FeatureKey = (typeof featureCatalog)[number];

export type PlanDefinition = {
  name: Plan;
  displayName: string;
  description: string;
  dailyLimit: number | null;
  allowedFeatures: FeatureKey[];
  /**
   * CİHAZDA çalışan araçlardan (sunucu kataloğunda olmayanlar) bu pakette KAPALI olanlar.
   * Varsayılan boş = hiçbir cihaz aracı kapalı = bugünkü davranış. Yalnız KAPATMA listesidir:
   * bu listeye girmemek bir aracı asla açmaz/gevşetmez; sunucu araçlarının kilidi yine `allowedFeatures`'tadır.
   * Kilit tarayıcıda uygulanır (dosya sunucuya gitmediği için sunucu zorlaması yoktur).
   */
  closedDeviceTools: string[];
  multiUser: boolean;
};

/** Cihaz aracı kimliği biçimi (adres parçası). Sunucu araç anahtarları buraya KABUL EDİLMEZ. */
export function isDeviceToolSlug(value: string): boolean {
  return /^[a-z0-9][a-z0-9-]{1,63}$/.test(value) && !featureCatalog.includes(value as FeatureKey);
}

/**
 * Temel araçlar — ücretli plan gerektirmez.
 *
 * 2026-10-14: Word→PDF, PDF→Word ve PDF→JPG ücretsiz üyeye AÇILDI. Gerekçe: en çok aranan dönüşümler;
 * rakipler (Smallpdf vb.) ilk dokunuşta bir-iki bedava dönüşüm veriyor, biz kapıda "ücretli" diyorduk.
 * Süreler canlıda ölçüldü (Word→PDF ~7 sn, PDF→Word ~10 sn, PDF→JPG ~41 sn/30 sayfa) → ortak günlük hak
 * havuzundan düşer (PDF→JPG 2 hak). PDF→PowerPoint (~100 sn), Excel/PPT/HTML dönüşümleri ücretli kaldı.
 */
const FREE_TOOLS: FeatureKey[] = [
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
  // Görsel→PDF tamamen kullanıcının cihazında (tarayıcıda) çalışır, sunucuya
  // dosya gitmez. Maliyeti olmadığı için ücretsiz planda da açıktır; misafirde
  // zaten açıktı, üye olan kullanıcının hakkı daralmasın diye buraya alındı.
  "image-to-pdf",
  // Sayfa düzeni, form doldurma ve üstveri temizleme de TAMAMEN cihazda çalışır
  // (sunucuya dosya gitmez). Bize maliyeti olmadığı için ücretsiz planda açıktır;
  // form doldurma ve üstveri temizleme ayrıca üye girişi ister — bu bir ücret
  // kapısı değil, değeri yüksek araçlarda kayıt anıdır (OCR ile aynı mantık).
  "sayfa-duzeni",
  "form-doldur",
  "ustveri-temizle",
  // İmza isteme: plan kapısı yok, tek sınır aylık kontenjan (Ücretsiz 1, Başlangıç 3 …;
  // signature.service.ts → AYLIK_KONTENJAN). Plan listesi bu gerçeği yansıtsın diye buradadır.
  "imza-iste",
];

/**
 * Starter'a ek olarak açılan araçlar.
 *
 * PLAN MERDİVENİ (2026-12-14, PLAN_ARAC_ONERISI.md): daha önce Plus'ta olan 8 basit sayfa işlemi
 * (siyah-beyaz, boyut, ayna, sırayla birleştir, eğri tarama, yatay yap, tablo büyüt, düzleştir) ile Excel
 * çevirmeleri Başlangıç'a indi. Gerekçe: 129 TL ödeyen üye, ücretsiz üyenin yapabildiği Excel'i yapamıyordu.
 * Plus ve üstünde kalanlar: PDF/A, HTML→PDF, PDF onar, PDF↔PowerPoint. Ücretsiz üyeye bu araçlar açılmaz;
 * onlar için "ayda 1 deneme" (MONTHLY_TRIAL_TOOLS) vardır.
 */
const STARTER_TOOLS: FeatureKey[] = [
  ...FREE_TOOLS,
  "encrypt",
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

export const planDefinitions: Record<Plan, PlanDefinition> = {
  FREE: {
    name: "FREE",
    displayName: "Free",
    description: "Full toolkit with usage limits.",
    dailyLimit: PLAN_LIMITS.FREE.dailyOperationLimit,
    allowedFeatures: FREE_TOOLS,
    closedDeviceTools: [],
    multiUser: false,
  },
  STARTER: {
    name: "STARTER",
    displayName: "Starter",
    description: "Great for getting started with 25 daily operations.",
    dailyLimit: PLAN_LIMITS.STARTER.dailyOperationLimit,
    allowedFeatures: STARTER_TOOLS,
    closedDeviceTools: [],
    multiUser: false,
  },
  PLUS: {
    name: "PLUS",
    displayName: "Plus",
    description: "No daily cap, 600 server operations a month.",
    dailyLimit: PLAN_LIMITS.PLUS.dailyOperationLimit,
    allowedFeatures: [...featureCatalog],
    closedDeviceTools: [],
    multiUser: false,
  },
  PRO: {
    name: "PRO",
    displayName: "Pro",
    description: "No daily cap, 1,000 server operations a month, batch processing and priority support.",
    dailyLimit: null,
    allowedFeatures: [...featureCatalog],
    closedDeviceTools: [],
    multiUser: false,
  },
  BUSINESS: {
    name: "BUSINESS",
    displayName: "İşletme",
    description: "For teams: a shared pool of 5,000 server operations a month (+500 per extra seat), 5 seats included.",
    dailyLimit: null,
    allowedFeatures: [...featureCatalog],
    closedDeviceTools: [],
    multiUser: true,
  },
};

export function isFeatureKey(value: string): value is FeatureKey {
  return featureCatalog.includes(value as FeatureKey);
}
