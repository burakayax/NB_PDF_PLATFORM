import { fillPlanTokens } from "./planCopy";
import type { PlanId } from "./planConfig";

/**
 * ÖNE ÇIKAN PLANLAR — fiyat kartlarında büyük/parlak çerçeve + "Önerilen" rozeti alan planlar.
 * Patron kararı: öncelik Pro. Değiştirmek için yalnız bu listeyi düzenleyin.
 */
export const FEATURED_PLANS: readonly PlanId[] = ["PRO"];

/** Bir üst planın hangisi olduğu: yükseltme ipuçları hep bu zincirle ilerler. */
export const PREVIOUS_PLAN: Partial<Record<PlanId, PlanId>> = { STARTER: "FREE", PLUS: "STARTER", PRO: "PLUS", BUSINESS: "PRO" };

/**
 * "Bir önceki plana göre +…" satırları. Sayılar YAZILMAZ: {anahtar.PLAN} yer tutucularıyla
 * plan tablolarından (planTiers.ts) çözülür; panelden değişen limit kartlara kendiliğinden yansır.
 * Metinler planConfig'deki gerçek plan maddelerinden türetilmiştir.
 */
const GAINS: Partial<Record<PlanId, { tr: string[]; en: string[] }>> = {
  STARTER: {
    tr: [
      "Şifreleme, filigran, sayfa numarası, Excel çevirme",
      "Günde {daily.STARTER} sunucu işlemi (Ücretsiz: {daily.FREE})",
      "Dosya boyutu {file.STARTER} (Ücretsiz: {file.FREE})",
      "Aylık {ai.STARTER} yapay zekâ hakkı",
    ],
    en: [
      "Encryption, watermark, page numbers, Excel conversion",
      "{daily.STARTER} server operations a day (Free: {daily.FREE})",
      "Files up to {file.STARTER} (Free: {file.FREE})",
      "{ai.STARTER} AI credits a month",
    ],
  },
  PLUS: {
    tr: [
      "Günlük limit yok, ayda {monthly.PLUS} işlem",
      "Aynı anda {batch.PLUS} dosya (toplu işlem)",
      "PowerPoint, HTML, PDF/A, taranmışta OCR",
      "Aylık {ai.PLUS} yapay zekâ hakkı (Başlangıç: {ai.STARTER})",
    ],
    en: [
      "No daily cap, {monthly.PLUS} operations a month",
      "{batch.PLUS} files at once (batch)",
      "PowerPoint, HTML, PDF/A, OCR for scans",
      "{ai.PLUS} AI credits a month (Starter: {ai.STARTER})",
    ],
  },
  PRO: {
    tr: [
      "Aylık {ai.PRO} yapay zekâ hakkı (Plus: {ai.PLUS})",
      "Toplu işlem: {batch.PRO} dosya (Plus: {batch.PLUS})",
      "Ayda {monthly.PRO} işlem (Plus: {monthly.PLUS})",
      "Dosya boyutu {file.PRO} (Plus: {file.PLUS})",
      "Öncelikli destek",
    ],
    en: [
      "{ai.PRO} AI credits a month (Plus: {ai.PLUS})",
      "Batch: {batch.PRO} files (Plus: {batch.PLUS})",
      "{monthly.PRO} operations a month (Plus: {monthly.PLUS})",
      "Files up to {file.PRO} (Plus: {file.PLUS})",
      "Priority support",
    ],
  },
  BUSINESS: {
    tr: [
      "Ekip: siz dahil {team.seats} kişi, tek fatura",
      "Ekip havuzu: ayda {monthly.BUSINESS} işlem",
      "Ortak aylık {ai.BUSINESS} yapay zekâ hakkı",
      "Kişi başı kullanım raporu",
    ],
    en: [
      "Team: {team.seats} people incl. you, one invoice",
      "Team pool: {monthly.BUSINESS} operations a month",
      "Shared {ai.BUSINESS} AI credits a month",
      "Per-member usage report",
    ],
  },
};

export function planGains(id: PlanId, lang: "tr" | "en"): string[] {
  const g = GAINS[id];
  return g ? g[lang].map((t) => fillPlanTokens(t, lang)) : [];
}

/** Pro'ya yönlendiren kısa ipucu (Plus/Başlangıç kartında). Sayı plan tablosundan gelir. */
export function proNudge(lang: "tr" | "en"): string {
  return fillPlanTokens(
    lang === "tr"
      ? "Pro'ya geç: {ai.PRO} yapay zekâ hakkı ve {batch.PRO} dosyalık toplu işlem"
      : "Go Pro: {ai.PRO} AI credits and {batch.PRO}-file batches",
    lang,
  );
}
