/**
 * PLAN METİNLERİ İÇİN YER TUTUCULAR — plan sayısı hiçbir metinde elle yazılmaz.
 *
 * Metin (kod, yönetim panelindeki kart yazısı, SSS...) `{daily.STARTER}` gibi yer tutucular taşır; GÖSTERİLİRKEN çalışma
 * anında çözümlenmiş plan verisiyle (kod kataloğu + panel geçersiz kılması: planTiers.ts) doldurulur. Panelden bir sayı
 * değişince metin kendiliğinden güncellenir.
 *
 * Kimlikler: GUEST FREE STARTER PLUS PRO BUSINESS. Yer tutucular:
 *  {daily.X}      günlük sunucu işlemi ("sınırsız" = günlük sınır yok)      {monthly.X}  aylık sunucu işlemi
 *  {ai.X}         aylık yapay zekâ hakkı                                      {sig.X}      aylık imza isteği
 *  {file.X}       cihaz araçlarında dosya boyutu ("250 MB", "1 GB")           {batch.X}    tek seferde dosya (toplu işlem)
 *  {ocr.X}        OCR sayfa sınırı                                            {aidoc.X}    yapay zekâ belge sayfa sınırı
 *  {merge.X}      birleştirmede en çok dosya                                  {img.X}      görselden PDF'te en çok görsel
 *  {media.X}      video/ses dosya boyutu                                      {mediaBatch.X} video/ses tek seferde dosya
 *  {team.seats} {team.maxSeats} {team.extraOps} {team.sigBase} {team.extraSig}   işletme ekip sayıları
 *  {name.X}       planın görünen adı                                          {nextAfter.X} bir üst planın adı
 */
import { useSyncExternalStore } from "react";
import {
  getTierVersion, subscribeTiers,
  AI_DOC_PAGE_LIMITS, DEVICE_BATCH_LIMITS, DEVICE_FILE_SIZE_MB, IMAGE_TO_PDF_LIMITS, MERGE_FILE_LIMITS, OCR_PAGE_LIMITS,
  PLAN_OPS, TEAM_FACTS, TIER_ORDER, type CataloguePlanId, type TierId,
} from "./planTiers";
import { MEDIA_PLAN_LIMITS, formatMediaSize } from "./mediaPlanLimits.mjs";

export const UNLIMITED_OPS_THRESHOLD = 999999;

type Lang = "tr" | "en";

export function fmtNum(n: number, lang: Lang): string {
  return n.toLocaleString(lang === "tr" ? "tr-TR" : "en-US");
}

/** 80 → "80 MB", 1000 → "1 GB", 1024 → "1 GB". */
export function fmtSize(mb: number): string {
  if (mb >= 1000 && mb % 1000 === 0) return `${mb / 1000} GB`;
  return formatMediaSize(mb);
}

const NAMES: Record<TierId, { tr: string; en: string }> = {
  GUEST: { tr: "Misafir", en: "Guest" },
  FREE: { tr: "Ücretsiz", en: "Free" },
  STARTER: { tr: "Başlangıç", en: "Starter" },
  PLUS: { tr: "Plus", en: "Plus" },
  PRO: { tr: "Pro", en: "Pro" },
  BUSINESS: { tr: "İşletme", en: "Business" },
};

const isCatalogueKey = (k: string): k is CataloguePlanId => ["FREE", "STARTER", "PLUS", "PRO", "BUSINESS"].includes(k);

function resolveToken(key: string, id: string, lang: Lang): string | null {
  const tier = id as TierId;
  const known = (TIER_ORDER as readonly string[]).includes(id);
  if (key === "team") {
    const t = TEAM_FACTS;
    switch (id) {
      case "seats": return String(t.includedSeats);
      case "maxSeats": return String(t.maxTotalSeats);
      case "extraOps": return fmtNum(t.extraSeatMonthlyOps, lang);
      case "sigBase": return fmtNum(t.signatureRequestsBase, lang);
      case "extraSig": return String(t.extraSeatSignatureRequests);
      default: return null;
    }
  }
  if (!known) return null;
  switch (key) {
    case "name": return NAMES[tier][lang];
    case "nextAfter": {
      const i = TIER_ORDER.indexOf(tier);
      return NAMES[TIER_ORDER[Math.min(TIER_ORDER.length - 1, i + 1)]][lang];
    }
    case "file": return fmtSize(DEVICE_FILE_SIZE_MB[tier]);
    case "batch": return String(DEVICE_BATCH_LIMITS[tier]);
    case "merge": return String(MERGE_FILE_LIMITS[tier]);
    case "img": return String(IMAGE_TO_PDF_LIMITS[tier]);
    case "ocr": return String(OCR_PAGE_LIMITS[tier]);
    case "aidoc": return String(AI_DOC_PAGE_LIMITS[tier]);
    case "media": return formatMediaSize(MEDIA_PLAN_LIMITS[tier].fileSizeLimitMB);
    case "mediaBatch": return String(MEDIA_PLAN_LIMITS[tier].batchLimit);
  }
  if (!isCatalogueKey(id)) return null;
  const o = PLAN_OPS[id];
  switch (key) {
    case "daily": return o.daily === null || o.daily >= UNLIMITED_OPS_THRESHOLD ? (lang === "tr" ? "sınırsız" : "unlimited") : fmtNum(o.daily, lang);
    case "monthly": return o.monthly >= UNLIMITED_OPS_THRESHOLD ? (lang === "tr" ? "sınırsız" : "unlimited") : fmtNum(o.monthly, lang);
    case "ai": return String(o.aiCredits);
    case "sig": return String(o.signatures);
  }
  return null;
}

/** Metindeki `{anahtar.KİMLİK}` yer tutucularını canlı plan verisiyle doldurur. Bilinmeyen yer tutucuya dokunulmaz. */
export function fillPlanTokens(text: string, language: Lang): string {
  if (!text.includes("{")) return text;
  return text.replace(/\{([a-zA-Z]+)\.([A-Za-z]+)\}/g, (m, key: string, id: string) => resolveToken(key, id, language) ?? m);
}

/** Yönetim panelindeki yardım için örnek yer tutucular. */
export const PLAN_TOKEN_HELP = ["{daily.STARTER}", "{monthly.PLUS}", "{ai.PRO}", "{sig.PLUS}", "{file.BUSINESS}", "{batch.PRO}", "{ocr.STARTER}", "{media.PLUS}", "{team.seats}"] as const;

/** Plan verisi sunucudan (panel geçersiz kılması) yenilenince bu hook'u kullanan bileşen yeniden çizilir. */
export function useTierVersion(): number {
  return useSyncExternalStore(subscribeTiers, getTierVersion, () => 0);
}

/** "Plus'ta" / "on Plus" — kimlikten yerel biçim. */
export function inPlan(id: TierId, language: Lang): string {
  if (language === "en") return id === "FREE" ? "on the Free plan" : id === "GUEST" ? "without an account" : `on ${NAMES[id].en}`;
  const suffix: Record<TierId, string> = { GUEST: "", FREE: "", STARTER: "'ta", PLUS: "'ta", PRO: "'da", BUSINESS: "'de" };
  if (id === "FREE") return "Ücretsiz planda";
  if (id === "GUEST") return "Üyeliksiz";
  return `${NAMES[id].tr}${suffix[id]}`;
}

/** Günlük sunucu işlem sınırı OLMAYAN en düşük ücretli paket (yoksa null). Hak bitince ikinci adım olarak bu önerilir. */
export function firstNoDailyCapPlan(): CataloguePlanId | null {
  for (const id of ["STARTER", "PLUS", "PRO", "BUSINESS"] as const) if (PLAN_OPS[id].daily === null || PLAN_OPS[id].daily >= UNLIMITED_OPS_THRESHOLD) return id;
  return null;
}

/** Tek seferde birden çok dosya (toplu işlem) açan en düşük paket (yoksa null). */
export function firstBatchPlan(): CataloguePlanId | null {
  for (const id of ["STARTER", "PLUS", "PRO", "BUSINESS"] as const) if (DEVICE_BATCH_LIMITS[id] > 1) return id;
  return null;
}

export function planName(id: TierId, language: Lang): string {
  return NAMES[id][language];
}
