/**
 * KADEME DEFTERİ — plan merdiveninin yeni sınırları (birleştirilecek dosya sayısı, OCR/yapay zekâ sayfa sınırı,
 * resim büyütme katsayısı, video/ses süresi, "ayda 1 deneme" araç listesi, hedef boyut/QR kapısı).
 *
 * "Varsayılan kodda, geçersiz kılma panelde": varsayılanlar `plan-catalogue.ts`'tir; yönetim panelinde kaydedilen
 * (`packages.config` → `tierBook`) alanlar çalışma anında geçerlidir. Bu dosya SAFTIR (veritabanı yok): doğrulama,
 * birleştirme ve yama burada, `packages-config.service.ts` yalnız okur/yazar. Sunucu ve tarayıcı AYNI çözümlenmiş
 * defteri kullanır (herkese açık plan uç noktası `tierBook` döndürür; tarayıcı `applyTierBook` ile uygular).
 */
import {
  AI_DOC_PAGE_LIMITS,
  AUDIO_DURATION_LIMITS,
  COLLAGE_LAYOUT_LIMITS,
  IMAGE_TO_PDF_LIMITS,
  MERGE_FILE_LIMITS,
  MONTHLY_TRIAL_TOOLS,
  OCR_PAGE_LIMITS,
  QR_HIGHRES_MIN_PLAN,
  TARGET_SIZE_MIN_PLAN,
  TIER_ORDER,
  UPSCALE_MAX_FACTOR,
  VIDEO_DURATION_LIMITS,
  type CataloguePlanId,
  type MediaDurationLimit,
  type TierId,
} from "./plan-catalogue.js";

export type TierTable = Record<TierId, number>;
export type DurationTable = Record<TierId, MediaDurationLimit>;

export type TierBook = {
  mergeFileLimits: TierTable;
  imageToPdfLimits: TierTable;
  ocrPageLimits: TierTable;
  aiDocPageLimits: TierTable;
  upscaleMaxFactor: TierTable;
  collageLayoutLimits: TierTable;
  videoDuration: DurationTable;
  audioDuration: DurationTable;
  /** "Ayda 1 deneme" verilen araçlar (sunucu araç kimlikleri). */
  monthlyTrialTools: string[];
  targetSizeMinPlan: CataloguePlanId;
  qrHighResMinPlan: CataloguePlanId;
};

/** Sayı tablolarının geçerli aralığı (min, max). */
export const TIER_TABLE_BOUNDS: Record<keyof Pick<TierBook, "mergeFileLimits" | "imageToPdfLimits" | "ocrPageLimits" | "aiDocPageLimits" | "upscaleMaxFactor" | "collageLayoutLimits">, [number, number]> = {
  mergeFileLimits: [1, 5000],
  imageToPdfLimits: [1, 5000],
  ocrPageLimits: [0, 5000],
  aiDocPageLimits: [0, 5000],
  upscaleMaxFactor: [1, 16],
  collageLayoutLimits: [1, 99],
};
/**
 * OCR ve yapay zekâ sayfa sınırında 0 yalnız MİSAFİRDE geçerlidir ve "üyelik ister" demektir.
 * Ücretsiz üye ve üstünde 0 kabul edilmez (aracı sessizce kapatır; kapatmak için araç kilidi kullanılır).
 */
const ZERO_MEANS_LOGIN_ONLY: ReadonlyArray<keyof typeof TIER_TABLE_BOUNDS> = ["ocrPageLimits", "aiDocPageLimits"];
export const TIER_TABLE_KEYS = Object.keys(TIER_TABLE_BOUNDS) as Array<keyof typeof TIER_TABLE_BOUNDS>;
const PAID: CataloguePlanId[] = ["FREE", "STARTER", "PLUS", "PRO", "BUSINESS"];
const TRIAL_ID = /^[a-z0-9][a-z0-9-]{1,63}$/;

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export function defaultTierBook(): TierBook {
  return clone({
    mergeFileLimits: MERGE_FILE_LIMITS,
    imageToPdfLimits: IMAGE_TO_PDF_LIMITS,
    ocrPageLimits: OCR_PAGE_LIMITS,
    aiDocPageLimits: AI_DOC_PAGE_LIMITS,
    upscaleMaxFactor: UPSCALE_MAX_FACTOR,
    collageLayoutLimits: COLLAGE_LAYOUT_LIMITS,
    videoDuration: VIDEO_DURATION_LIMITS,
    audioDuration: AUDIO_DURATION_LIMITS,
    monthlyTrialTools: [...MONTHLY_TRIAL_TOOLS],
    targetSizeMinPlan: TARGET_SIZE_MIN_PLAN,
    qrHighResMinPlan: QR_HIGHRES_MIN_PLAN,
  });
}

/** Panelde kaydedilebilen kısmi defter (yalnız değiştirilen alanlar). */
export type SavedTierBook = {
  [K in keyof TierBook]?: K extends "monthlyTrialTools" | "targetSizeMinPlan" | "qrHighResMinPlan"
    ? TierBook[K]
    : Partial<TierBook[K]>;
};

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const isInt = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi;

function cleanDuration(v: unknown): MediaDurationLimit | undefined {
  if (!isRecord(v)) return undefined;
  const m = v.maxMinutes;
  const h = v.maxHeightPx;
  const okM = m === null || isInt(m, 1, 1440);
  const okH = h === null || isInt(h, 144, 4320);
  if (!okM || !okH) return undefined;
  return { maxMinutes: m as number | null, maxHeightPx: h as number | null };
}

/**
 * Ham kayıttan yalnız GEÇERLİ alanları süzer (bozuk kayıt yok sayılır, çalışma anı asla çökmez).
 * `strict` true ise (panel kaydı) geçersiz alan hata fırlatır.
 */
export function sanitizeSavedTierBook(raw: unknown, strict = false): SavedTierBook {
  const out: Record<string, unknown> = {};
  if (!isRecord(raw)) return out as SavedTierBook;
  const bad = (what: string): void => {
    if (strict) throw new Error(`Invalid tier value: ${what}`);
  };
  for (const key of TIER_TABLE_KEYS) {
    const row = raw[key];
    if (row === undefined) continue;
    if (!isRecord(row)) { bad(key); continue; }
    const [lo0, hi] = TIER_TABLE_BOUNDS[key];
    const clean: Record<string, number> = {};
    for (const t of TIER_ORDER) {
      if (!(t in row)) continue;
      const lo = t !== "GUEST" && ZERO_MEANS_LOGIN_ONLY.includes(key) ? Math.max(1, lo0) : lo0;
      if (isInt(row[t], lo, hi)) clean[t] = row[t] as number;
      else bad(`${key}.${t}`);
    }
    if (Object.keys(clean).length) out[key] = clean;
  }
  for (const key of ["videoDuration", "audioDuration"] as const) {
    const row = raw[key];
    if (row === undefined) continue;
    if (!isRecord(row)) { bad(key); continue; }
    const clean: Record<string, MediaDurationLimit> = {};
    for (const t of TIER_ORDER) {
      if (!(t in row)) continue;
      const d = cleanDuration(row[t]);
      if (d) clean[t] = d;
      else bad(`${key}.${t}`);
    }
    if (Object.keys(clean).length) out[key] = clean;
  }
  if (raw.monthlyTrialTools !== undefined) {
    const list = raw.monthlyTrialTools;
    if (Array.isArray(list) && list.length <= 200 && list.every((x) => typeof x === "string" && TRIAL_ID.test(x))) {
      out.monthlyTrialTools = [...new Set(list as string[])];
    } else bad("monthlyTrialTools");
  }
  for (const key of ["targetSizeMinPlan", "qrHighResMinPlan"] as const) {
    const v = raw[key];
    if (v === undefined) continue;
    if (typeof v === "string" && (PAID as string[]).includes(v) && v !== "FREE") out[key] = v;
    else bad(key);
  }
  return out as SavedTierBook;
}

/** Panel kaydı kuralı ihlal ediyor (mesaj yöneticiye aynen gösterilir; sade Türkçe). */
export class TierBookValidationError extends Error {}

const TIER_LABEL_TR: Record<TierId, string> = { GUEST: "Misafir", FREE: "Ücretsiz üye", STARTER: "Başlangıç", PLUS: "Plus", PRO: "Pro", BUSINESS: "İşletme" };
const TABLE_LABEL_TR: Record<string, string> = {
  mergeFileLimits: "PDF Birleştir dosya sayısı",
  imageToPdfLimits: "Görselden PDF görsel sayısı",
  ocrPageLimits: "Taranmış belge (OCR) sayfa sınırı",
  aiDocPageLimits: "Yapay zekâ sayfa sınırı",
  upscaleMaxFactor: "Resim Büyütme katsayısı",
  collageLayoutLimits: "Kolaj yerleşim sayısı",
  videoDuration: "Video süresi",
  audioDuration: "Ses süresi",
};

/**
 * Paket sırası: Misafir ≤ Ücretsiz ≤ Başlangıç ≤ Plus ≤ Pro ≤ İşletme. Alttaki paketin sınırı üsttekinden büyük olamaz
 * (eşitlik serbest). Süre/çözünürlükte boş (sınırsız) en üsttür. Boş liste = kural sağlanıyor.
 */
export function validateTierHierarchy(book: TierBook): string[] {
  const errors: string[] = [];
  for (const key of TIER_TABLE_KEYS) {
    const vals = book[key];
    for (let i = 1; i < TIER_ORDER.length; i++) {
      const lo = TIER_ORDER[i - 1];
      const hi = TIER_ORDER[i];
      if (vals[lo] > vals[hi]) {
        errors.push(`${TABLE_LABEL_TR[key]}: ${TIER_LABEL_TR[lo]} (${vals[lo]}) değeri ${TIER_LABEL_TR[hi]} (${vals[hi]}) değerinden büyük olamaz.`);
      }
    }
  }
  for (const key of ["videoDuration", "audioDuration"] as const) {
    for (const field of ["maxMinutes", "maxHeightPx"] as const) {
      const num = (t: TierId) => book[key][t][field] ?? Number.POSITIVE_INFINITY;
      for (let i = 1; i < TIER_ORDER.length; i++) {
        const lo = TIER_ORDER[i - 1];
        const hi = TIER_ORDER[i];
        if (num(lo) > num(hi)) {
          errors.push(`${TABLE_LABEL_TR[key]}${field === "maxHeightPx" ? " (çözünürlük)" : ""}: ${TIER_LABEL_TR[lo]} değeri ${TIER_LABEL_TR[hi]} değerinden büyük olamaz.`);
        }
      }
    }
  }
  return errors;
}

/**
 * "Ayda 1 deneme" listesi: yalnız ücretsiz üyede KAPALI ve Başlangıç'ta AÇIK araçlar girebilir (Plus/Pro'ya özel bir araç
 * ücretsiz üyeye deneme olarak açılamaz). Sunucu aracı olmayan tek istisna AI Fotoğraf Stüdyosu'dur (extraAllowed).
 */
export function validateTrialTools(tools: readonly string[], ctx: { freeFeatures: readonly string[]; starterFeatures: readonly string[]; extraAllowed?: readonly string[] }): string[] {
  const errors: string[] = [];
  for (const id of tools) {
    if (ctx.extraAllowed?.includes(id)) continue;
    if (ctx.freeFeatures.includes(id)) errors.push(`"${id}" ücretsiz üyede zaten açık; deneme listesine konamaz.`);
    else if (!ctx.starterFeatures.includes(id)) errors.push(`"${id}" Başlangıç paketinde açık değil (ya da tanınmıyor); deneme listesine konamaz.`);
  }
  return errors;
}

/** Varsayılan + kayıtlı geçersiz kılmalar = çalışma anında geçerli defter. */
export function resolveTierBook(saved: SavedTierBook | null | undefined): TierBook {
  const out = defaultTierBook();
  if (!saved) return out;
  for (const key of TIER_TABLE_KEYS) Object.assign(out[key], saved[key] ?? {});
  for (const key of ["videoDuration", "audioDuration"] as const) Object.assign(out[key], saved[key] ?? {});
  if (saved.monthlyTrialTools) out.monthlyTrialTools = [...saved.monthlyTrialTools];
  if (saved.targetSizeMinPlan) out.targetSizeMinPlan = saved.targetSizeMinPlan;
  if (saved.qrHighResMinPlan) out.qrHighResMinPlan = saved.qrHighResMinPlan;
  return out;
}

/** Kayıtlı defterin üstüne panel yamasını bindirir (yama katı doğrulanır). Sonuç kaydedilecek kısmi defterdir. */
export function patchSavedTierBook(current: unknown, patch: unknown): SavedTierBook {
  const cur = sanitizeSavedTierBook(current) as Record<string, unknown>;
  const p = sanitizeSavedTierBook(patch, true) as Record<string, unknown>;
  for (const [k, v] of Object.entries(p)) {
    if (Array.isArray(v) || typeof v === "string") cur[k] = v;
    else cur[k] = { ...((cur[k] as object | undefined) ?? {}), ...(v as object) };
  }
  return cur as SavedTierBook;
}

/** Kademe, en düşük gereken pakete ulaşıyor mu? (ziyaretçi hiçbirine ulaşmaz) */
export function tierReaches(tier: TierId, min: CataloguePlanId): boolean {
  return tier !== "GUEST" && TIER_ORDER.indexOf(tier) >= TIER_ORDER.indexOf(min);
}
