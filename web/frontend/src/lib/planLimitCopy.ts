/**
 * Plan sınırı aşıldığında gösterilen SADE bilgi cümlesi (engelleme yok: ilk N dosya/sayfa işlenir).
 * Tek cümle, sarı, yanında "Paketleri gör" bağlantısı (PlanLimitNotice). Kopya burada, test edilebilir.
 */
import { DEVICE_FILE_SIZE_MB, TIER_ORDER, type TierId } from "./planTiers";
import { fmtSize } from "./planCopy";

const PLAN_NAME: Record<TierId, { tr: string; en: string }> = {
  GUEST: { tr: "Misafir", en: "Guest" },
  FREE: { tr: "Ücretsiz", en: "Free" },
  STARTER: { tr: "Başlangıç", en: "Starter" },
  PLUS: { tr: "Plus", en: "Plus" },
  PRO: { tr: "Pro", en: "Pro" },
  BUSINESS: { tr: "İşletme", en: "Business" },
};

export function planDisplayName(tier: TierId, language: "tr" | "en"): string {
  return PLAN_NAME[tier][language];
}

/** Bir sonraki (en çok 3) daha yüksek paketin değerleri: "Başlangıç 50, Plus 100, Pro 250". Değer artmayan kademeler atlanır. */
export function higherTiersText(table: Record<TierId, number>, tier: TierId, language: "tr" | "en", unitTr = "", unitEn = ""): string {
  const out: string[] = [];
  let last = table[tier];
  for (const t of TIER_ORDER.slice(TIER_ORDER.indexOf(tier) + 1)) {
    if (t === "GUEST" || t === "FREE") continue;
    if (table[t] > last) {
      out.push(`${PLAN_NAME[t][language]} ${table[t]}${language === "tr" ? unitTr : unitEn}`);
      last = table[t];
    }
    if (out.length === 3) break;
  }
  return out.join(", ");
}

/** Dosya boyutu sınırını aşan biri için bir sonraki paketler: "Başlangıç 150 MB, Plus 250 MB, Pro 500 MB" (en çok 3). */
export function higherSizeText(limitMB: number, language: "tr" | "en"): string {
  const out: string[] = [];
  let last = limitMB;
  for (const t of TIER_ORDER) {
    if (t === "GUEST" || t === "FREE") continue;
    if (DEVICE_FILE_SIZE_MB[t] > last) {
      out.push(`${PLAN_NAME[t][language]} ${fmtSize(DEVICE_FILE_SIZE_MB[t])}`);
      last = DEVICE_FILE_SIZE_MB[t];
    }
    if (out.length === 3) break;
  }
  return out.join(", ");
}

export type OverLimitKind = { tr: string; en: string; trAction: string; enAction: string };

/**
 * "Bu pakette tek seferde en çok 25 dosya birleşir; ilk 25 dosya işlenecek. Başlangıç 50, Plus 100, Pro 250 dosya."
 * `noun`: "dosya" / "görsel" / "sayfa" gibi sayılan şey; `action`: "birleştirilir" gibi yüklem (çoğul, geniş zaman).
 */
export function overLimitSentence(o: {
  table: Record<TierId, number>;
  tier: TierId;
  language: "tr" | "en";
  nounTr: string;
  nounEn: string;
  /** "birleştirilir" / "çevrilir" */
  verbTr: string;
  /** "merged" / "converted" */
  verbEn: string;
}): string {
  const cap = o.table[o.tier];
  const tr = o.language === "tr";
  const next = higherTiersText(o.table, o.tier, o.language, ` ${o.nounTr}`, ` ${o.nounEn}`);
  const who = planDisplayName(o.tier, o.language);
  if (tr) {
    return `${who} pakette tek seferde en çok ${cap} ${o.nounTr} ${o.verbTr}; ilk ${cap} ${o.nounTr} işlenecek.${next ? ` ${next}.` : ""}`;
  }
  return `On the ${who} plan up to ${cap} ${o.nounEn} are ${o.verbEn} at once; the first ${cap} will be processed.${next ? ` ${next}.` : ""}`;
}
