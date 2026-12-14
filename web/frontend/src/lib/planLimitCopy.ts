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

/**
 * Belge sayfa sınırı cümlesi (OCR ve yapay zekâ belge araçları). Rakamlar tablodan (kademe defteri) gelir.
 * `done` false → işlem ÖNCESİ bilgi ("Belge 80 sayfa; ... ilk 30 sayfa işlenir"),
 * `done` true  → işlem SONRASI bilgi ("Belgenin ilk 30 sayfası işlendi").
 */
export function pageCapSentence(o: {
  table: Record<TierId, number>;
  tier: TierId;
  language: "tr" | "en";
  /** Belgedeki toplam sayfa (bilinmiyorsa 0). */
  total: number;
  done: boolean;
}): string {
  const cap = o.table[o.tier];
  const tr = o.language === "tr";
  const next = higherTiersText(o.table, o.tier, o.language, " sayfa", " pages");
  const who = planDisplayName(o.tier, o.language);
  const tail = next ? ` ${next}.` : "";
  if (o.done) {
    return tr ? `Belgenin ilk ${cap} sayfası işlendi.${tail}` : `The first ${cap} pages of the document were processed.${tail}`;
  }
  if (tr) return `${o.total > 0 ? `Belge ${o.total} sayfa; ` : ""}${who} pakette ilk ${cap} sayfa işlenir.${tail}`;
  return `${o.total > 0 ? `The document has ${o.total} pages; ` : ""}on the ${who} plan the first ${cap} pages are processed.${tail}`;
}

/** Dakika → "5 dakika" / "2 saat". */
export function minutesText(min: number, language: "tr" | "en"): string {
  if (min >= 60 && min % 60 === 0) {
    const h = min / 60;
    return language === "tr" ? `${h} saat` : `${h} hour${h === 1 ? "" : "s"}`;
  }
  return language === "tr" ? `${min} dakika` : `${min} min`;
}

type DurRow = { maxMinutes: number | null; maxHeightPx: number | null };

/** Bir sonraki daha yüksek paketlerin süre değerleri: "Başlangıç 1 saat, Plus 2 saat, Pro sınırsız". */
export function higherDurationText(table: Record<TierId, DurRow>, tier: TierId, language: "tr" | "en"): string {
  const out: string[] = [];
  let last = table[tier].maxMinutes;
  for (const t of TIER_ORDER.slice(TIER_ORDER.indexOf(tier) + 1)) {
    if (t === "GUEST" || t === "FREE") continue;
    const m = table[t].maxMinutes;
    const better = last !== null && (m === null || m > last);
    if (better) {
      out.push(`${planDisplayName(t, language)} ${m === null ? (language === "tr" ? "sınırsız" : "unlimited") : minutesText(m, language)}`);
      last = m;
    }
    if (out.length === 3 || last === null) break;
  }
  return out.join(", ");
}

/**
 * "Başlangıç pakette video en çok 1 saat işlenir; bu dosya 75 dakika. Plus 2 saat, Pro sınırsız."
 * (işlem ÖNCESİ bilgi; sınır içindeyse null.)
 */
export function durationOverSentence(o: {
  table: Record<TierId, DurRow>;
  tier: TierId;
  language: "tr" | "en";
  kind: "video" | "audio";
  /** Dosyanın süresi (dakika). */
  minutes: number;
}): string | null {
  const cap = o.table[o.tier].maxMinutes;
  if (cap === null || o.minutes <= cap) return null;
  const tr = o.language === "tr";
  const who = planDisplayName(o.tier, o.language);
  const next = higherDurationText(o.table, o.tier, o.language);
  const mins = Math.max(1, Math.round(o.minutes));
  const tail = next ? ` ${next}.` : "";
  if (tr) return `${who} pakette ${o.kind === "video" ? "video" : "ses"} en çok ${minutesText(cap, "tr")} işlenir; bu dosya ${mins} dakika.${tail}`;
  return `On the ${who} plan ${o.kind === "video" ? "videos" : "audio"} up to ${minutesText(cap, "en")} can be processed; this file is ${mins} min.${tail}`;
}

export function heightLabel(px: number): string {
  return px >= 2160 ? "4K" : `${px}p`;
}

/** "Üyelik pakette çıktı en çok 1080p olur; bu video 2160p olduğu için çıktı 1080p'ye indirilecek. Plus 4K." (sınır içindeyse null) */
export function resolutionCapSentence(o: { table: Record<TierId, DurRow>; tier: TierId; language: "tr" | "en"; sourceHeight: number }): string | null {
  const cap = o.table[o.tier].maxHeightPx;
  if (cap === null || o.sourceHeight <= cap) return null;
  const tr = o.language === "tr";
  const who = planDisplayName(o.tier, o.language);
  const out: string[] = [];
  let last = cap;
  for (const t of TIER_ORDER.slice(TIER_ORDER.indexOf(o.tier) + 1)) {
    if (t === "GUEST" || t === "FREE") continue;
    const h = o.table[t].maxHeightPx;
    if (h === null || h > last) {
      out.push(`${planDisplayName(t, o.language)} ${h === null ? (tr ? "özgün" : "original") : heightLabel(h)}`);
      if (h !== null) last = h;
    }
    if (out.length === 3 || h === null) break;
  }
  const tail = out.length ? ` ${out.join(", ")}.` : "";
  return tr
    ? `${who} pakette çıktı en çok ${heightLabel(cap)} olur; bu video ${o.sourceHeight}p olduğu için çıktı ${heightLabel(cap)}'ye indirilecek.${tail}`
    : `On the ${who} plan output is at most ${heightLabel(cap)}; this video is ${o.sourceHeight}p, so the output will be scaled down to ${heightLabel(cap)}.${tail}`;
}
