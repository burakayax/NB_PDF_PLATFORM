/**
 * PLAN MERDİVENİ (2026-12-14) — ön yüz kopyası. Tek kaynak: web/api/src/lib/plan-catalogue.ts.
 * `plan-limits-sync.test.ts` iki dosyayı değer değer karşılaştırır; biri değişirse test kırılır.
 * Bu dosyada İÇE AKTARMA YOKTUR (testte doğrudan okunur).
 *
 * İlke: engelleme yok. Sınır aşılınca ilk N dosya/sayfa işlenir, yanında sade bir "Paketleri gör" bilgisi çıkar.
 */

export type CataloguePlanId = "FREE" | "STARTER" | "PLUS" | "PRO" | "BUSINESS";
export type TierId = "GUEST" | CataloguePlanId;
export const TIER_ORDER: readonly TierId[] = ["GUEST", "FREE", "STARTER", "PLUS", "PRO", "BUSINESS"];

/** Cihaz araçlarında (PDF + fotoğraf) tek seferde işlenecek dosya sayısı. Ücretsiz/Başlangıç 1, Plus 5, Pro 25, İşletme 50. */
export const DEVICE_BATCH_LIMITS: Record<TierId, number> = { GUEST: 1, FREE: 1, STARTER: 1, PLUS: 5, PRO: 25, BUSINESS: 50 };
/** Cihaz araçlarında dosya başına boyut (MB). Misafir 50 (2026-12-14: 80→50). */
export const DEVICE_FILE_SIZE_MB: Record<TierId, number> = { GUEST: 50, FREE: 80, STARTER: 150, PLUS: 250, PRO: 500, BUSINESS: 1000 };

export const MERGE_FILE_LIMITS: Record<TierId, number> = { GUEST: 10, FREE: 25, STARTER: 50, PLUS: 100, PRO: 250, BUSINESS: 500 };
export const IMAGE_TO_PDF_LIMITS: Record<TierId, number> = { GUEST: 20, FREE: 50, STARTER: 100, PLUS: 200, PRO: 500, BUSINESS: 500 };
export const OCR_PAGE_LIMITS: Record<TierId, number> = { GUEST: 0, FREE: 10, STARTER: 30, PLUS: 100, PRO: 300, BUSINESS: 300 };
export const AI_DOC_PAGE_LIMITS: Record<TierId, number> = { GUEST: 0, FREE: 20, STARTER: 50, PLUS: 150, PRO: 400, BUSINESS: 400 };
export const UPSCALE_MAX_FACTOR: Record<TierId, number> = { GUEST: 2, FREE: 2, STARTER: 4, PLUS: 8, PRO: 8, BUSINESS: 8 };
export const COLLAGE_LAYOUT_LIMITS: Record<TierId, number> = { GUEST: 2, FREE: 2, STARTER: 99, PLUS: 99, PRO: 99, BUSINESS: 99 };

/**
 * Sunucu işlemi ve yapay zekâ/imza hakları (günlük, aylık). Varsayılan = kod kataloğu (plan-catalogue.ts); çalışma anında
 * `/api/subscription/plans` içindeki `planLimits` (panel geçersiz kılması dahil) bunları günceller. Plan kartı, SSS,
 * uyarı ve yükseltme metinleri sayıyı BURADAN okur; elle yazılmaz.
 */
export type PlanOps = { daily: number | null; monthly: number; aiCredits: number; signatures: number };
export const PLAN_OPS: Record<CataloguePlanId, PlanOps> = {
  FREE: { daily: 3, monthly: 30, aiCredits: 0, signatures: 1 },
  STARTER: { daily: 25, monthly: 250, aiCredits: 5, signatures: 3 },
  PLUS: { daily: null, monthly: 600, aiCredits: 15, signatures: 10 },
  PRO: { daily: null, monthly: 1000, aiCredits: 40, signatures: 20 },
  BUSINESS: { daily: null, monthly: 5000, aiCredits: 200, signatures: 300 },
};
/** İşletme ekip sayıları (koltuk, havuz). */
export const TEAM_FACTS = { includedSeats: 5, maxTotalSeats: 50, extraSeatMonthlyOps: 500, signatureRequestsBase: 300, extraSeatSignatureRequests: 20 };

export const TARGET_SIZE_MIN_PLAN: CataloguePlanId = "STARTER";
export const QR_HIGHRES_MIN_PLAN: CataloguePlanId = "STARTER";
/** AI Fotoğraf Stüdyosu denemesinde çıktının en uzun kenarı (px): küçük çözünürlük, filigran YOK. Sunucu kopyası: plan-catalogue.ts. */
export const STUDIO_TRIAL_MAX_SIDE_PX = 800;
/** Çalışma anında panelden değişebilen en düşük paketler (varsayılan = yukarıdaki sabitler). */
const minPlans: { target: CataloguePlanId; qr: CataloguePlanId } = { target: TARGET_SIZE_MIN_PLAN, qr: QR_HIGHRES_MIN_PLAN };

export type MediaDurationLimit = { maxMinutes: number | null; maxHeightPx: number | null };
export const VIDEO_DURATION_LIMITS: Record<TierId, MediaDurationLimit> = {
  GUEST: { maxMinutes: 5, maxHeightPx: 720 },
  FREE: { maxMinutes: 15, maxHeightPx: 1080 },
  STARTER: { maxMinutes: 60, maxHeightPx: 1080 },
  PLUS: { maxMinutes: 120, maxHeightPx: 2160 },
  PRO: { maxMinutes: null, maxHeightPx: 2160 },
  BUSINESS: { maxMinutes: null, maxHeightPx: 2160 },
};
export const AUDIO_DURATION_LIMITS: Record<TierId, MediaDurationLimit> = {
  GUEST: { maxMinutes: 10, maxHeightPx: null },
  FREE: { maxMinutes: 30, maxHeightPx: null },
  STARTER: { maxMinutes: 120, maxHeightPx: null },
  PLUS: { maxMinutes: null, maxHeightPx: null },
  PRO: { maxMinutes: null, maxHeightPx: null },
  BUSINESS: { maxMinutes: null, maxHeightPx: null },
};

/** Ayda 1 deneme verilen kilitli araçlar (sunucu araç kimlikleri; "ai-photo-studio" = AI Fotoğraf Stüdyosu). Varsayılan liste. */
export const MONTHLY_TRIAL_TOOLS = [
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
  "encrypt",
  "page-numbers",
  "watermark",
  "extract-images",
  "ai-photo-studio",
] as const;
/** Çalışma anındaki (panel geçersiz kılmalı) deneme listesi. */
export const MONTHLY_TRIAL_TOOLS_LIVE: string[] = [...MONTHLY_TRIAL_TOOLS];
export const isMonthlyTrialTool = (toolId: string): boolean => MONTHLY_TRIAL_TOOLS_LIVE.includes(toolId);

/**
 * Çalışma anı geçersiz kılma: sunucu "çözümlenmiş plan merdiveni"ni (kod varsayılanı + panel kaydı) herkese açık
 * plan uç noktasında yollar; tarayıcı tabloları BURADA yerinde günceller. Yardımcı fonksiyonlar tabloları her çağrıda
 * okuduğu için ekranlar kendiliğinden yeni değeri kullanır. Bilinmeyen/bozuk alan yok sayılır.
 */
export type TierBookPayload = Partial<{
  mergeFileLimits: Record<TierId, number>;
  imageToPdfLimits: Record<TierId, number>;
  ocrPageLimits: Record<TierId, number>;
  aiDocPageLimits: Record<TierId, number>;
  upscaleMaxFactor: Record<TierId, number>;
  collageLayoutLimits: Record<TierId, number>;
  videoDuration: Record<TierId, MediaDurationLimit>;
  audioDuration: Record<TierId, MediaDurationLimit>;
  monthlyTrialTools: string[];
  targetSizeMinPlan: CataloguePlanId;
  qrHighResMinPlan: CataloguePlanId;
}>;

let tierVersion = 0;
const tierListeners = new Set<() => void>();
export const getTierVersion = (): number => tierVersion;
export function subscribeTiers(cb: () => void): () => void {
  tierListeners.add(cb);
  return () => tierListeners.delete(cb);
}
function bumpTiers(): void {
  tierVersion += 1;
  for (const l of tierListeners) l();
}

export function applyTierBook(book: TierBookPayload | null | undefined): void {
  if (!book || typeof book !== "object") return;
  const nums: Array<[keyof TierBookPayload, Record<TierId, number>]> = [
    ["mergeFileLimits", MERGE_FILE_LIMITS],
    ["imageToPdfLimits", IMAGE_TO_PDF_LIMITS],
    ["ocrPageLimits", OCR_PAGE_LIMITS],
    ["aiDocPageLimits", AI_DOC_PAGE_LIMITS],
    ["upscaleMaxFactor", UPSCALE_MAX_FACTOR],
    ["collageLayoutLimits", COLLAGE_LAYOUT_LIMITS],
  ];
  for (const [key, table] of nums) {
    const row = book[key] as Record<string, unknown> | undefined;
    if (!row || typeof row !== "object") continue;
    for (const t of TIER_ORDER) if (typeof row[t] === "number" && Number.isFinite(row[t])) table[t] = row[t] as number;
  }
  for (const [key, table] of [["videoDuration", VIDEO_DURATION_LIMITS], ["audioDuration", AUDIO_DURATION_LIMITS]] as const) {
    const row = book[key] as Record<string, MediaDurationLimit> | undefined;
    if (!row || typeof row !== "object") continue;
    for (const t of TIER_ORDER) if (row[t] && typeof row[t] === "object") table[t] = { maxMinutes: row[t].maxMinutes ?? null, maxHeightPx: row[t].maxHeightPx ?? null };
  }
  if (Array.isArray(book.monthlyTrialTools)) MONTHLY_TRIAL_TOOLS_LIVE.splice(0, MONTHLY_TRIAL_TOOLS_LIVE.length, ...book.monthlyTrialTools.filter((x) => typeof x === "string"));
  if (book.targetSizeMinPlan) minPlans.target = book.targetSizeMinPlan;
  if (book.qrHighResMinPlan) minPlans.qr = book.qrHighResMinPlan;
  bumpTiers();
}

/** Plan limit defterinden (dosya boyutu, toplu işlem, işlem/yapay zekâ/imza hakları) tabloları günceller. */
export type PublicPlanLimitsPayload = Partial<Record<CataloguePlanId, { fileSizeLimitMB?: number; batchLimit?: number; dailyOperationLimit?: number | null; monthlyOperationLimit?: number; aiMonthlyCredits?: number; signatureRequests?: number }>>;
export function applyPlanLimits(limits: PublicPlanLimitsPayload | null | undefined, team?: Partial<typeof TEAM_FACTS> | null): void {
  if (limits && typeof limits === "object") {
    for (const id of ["FREE", "STARTER", "PLUS", "PRO", "BUSINESS"] as const) {
      const l = limits[id];
      if (!l) continue;
      if (typeof l.fileSizeLimitMB === "number" && l.fileSizeLimitMB >= 1) DEVICE_FILE_SIZE_MB[id] = l.fileSizeLimitMB;
      if (typeof l.batchLimit === "number" && l.batchLimit >= 0) DEVICE_BATCH_LIMITS[id] = Math.max(1, l.batchLimit);
      if (l.dailyOperationLimit === null || (typeof l.dailyOperationLimit === "number" && l.dailyOperationLimit >= 0)) PLAN_OPS[id].daily = l.dailyOperationLimit;
      // 999999 = "sınırsız" (veritabanı yerine büyük sayı tutulur)
      if (typeof l.monthlyOperationLimit === "number" && l.monthlyOperationLimit >= 0) PLAN_OPS[id].monthly = l.monthlyOperationLimit;
      if (typeof l.aiMonthlyCredits === "number" && l.aiMonthlyCredits >= 0) PLAN_OPS[id].aiCredits = l.aiMonthlyCredits;
      if (typeof l.signatureRequests === "number" && l.signatureRequests >= 0) PLAN_OPS[id].signatures = l.signatureRequests;
    }
  }
  if (team && typeof team === "object") {
    for (const k of Object.keys(TEAM_FACTS) as Array<keyof typeof TEAM_FACTS>) {
      const v = team[k];
      if (typeof v === "number" && Number.isFinite(v) && v >= 0) TEAM_FACTS[k] = v;
    }
  }
  bumpTiers();
}

/** Paket kimliğini (boş = ziyaretçi) kademeye çevirir. Bilinmeyen değer ücretsiz üye sayılır. */
export function tierOf(plan: string | null | undefined, teamMember = false): TierId {
  if (teamMember) return "BUSINESS";
  const p = (plan ?? "").toUpperCase();
  if (!p) return "GUEST";
  return (TIER_ORDER as readonly string[]).includes(p) ? (p as TierId) : "FREE";
}

export const deviceBatchLimit = (plan: string | null | undefined, teamMember = false): number => DEVICE_BATCH_LIMITS[tierOf(plan, teamMember)];
export const deviceFileSizeMB = (plan: string | null | undefined, teamMember = false): number => DEVICE_FILE_SIZE_MB[tierOf(plan, teamMember)];
export const mergeFileLimit = (plan: string | null | undefined, teamMember = false): number => MERGE_FILE_LIMITS[tierOf(plan, teamMember)];
export const imageToPdfLimit = (plan: string | null | undefined, teamMember = false): number => IMAGE_TO_PDF_LIMITS[tierOf(plan, teamMember)];
/** OCR belge sayfa sınırı; 0 = üyelik ister. */
export const ocrPageLimit = (plan: string | null | undefined, teamMember = false): number => OCR_PAGE_LIMITS[tierOf(plan, teamMember)];
/** Yapay zekâ belge sayfa sınırı; 0 = üyelik ister. */
export const aiDocPageLimit = (plan: string | null | undefined, teamMember = false): number => AI_DOC_PAGE_LIMITS[tierOf(plan, teamMember)];
export const upscaleMaxFactor = (plan: string | null | undefined, teamMember = false): number => UPSCALE_MAX_FACTOR[tierOf(plan, teamMember)];
export const collageLayoutLimit = (plan: string | null | undefined, teamMember = false): number => COLLAGE_LAYOUT_LIMITS[tierOf(plan, teamMember)];
export const videoDurationLimit = (plan: string | null | undefined, teamMember = false): MediaDurationLimit => VIDEO_DURATION_LIMITS[tierOf(plan, teamMember)];
export const audioDurationLimit = (plan: string | null | undefined, teamMember = false): MediaDurationLimit => AUDIO_DURATION_LIMITS[tierOf(plan, teamMember)];

/** Paket, en düşük gereken pakete ulaşıyor mu? (ziyaretçi hiçbirine ulaşmaz) */
export function planAtLeast(plan: string | null | undefined, min: CataloguePlanId, teamMember = false): boolean {
  const t = tierOf(plan, teamMember);
  return t !== "GUEST" && TIER_ORDER.indexOf(t) >= TIER_ORDER.indexOf(min);
}
/** Sıkıştırmada hedef boyut (örn. 200 KB): Başlangıç ve üstü. Hazır 3 seviye herkese açıktır. */
/** Hedef boyutun açıldığı en düşük paket (panelden değişebilir). */
export const targetSizeMinPlan = (): CataloguePlanId => minPlans.target;
export const canUseTargetSize = (plan: string | null | undefined, teamMember = false): boolean => planAtLeast(plan, minPlans.target, teamMember);
/** QR yüksek çözünürlük / vektör indirme: Başlangıç ve üstü. */
export const canUseQrHighRes = (plan: string | null | undefined, teamMember = false): boolean => planAtLeast(plan, minPlans.qr, teamMember);
