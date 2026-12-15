/**
 * Ödeme listesi hızlı tarih aralıkları — TÜRKİYE takvim gününe (Europe/Istanbul, sabit UTC+3) göre.
 *
 * Neden: "Bu ay" 1'inde 00:00 Türkiye'de başlar. Tarayıcının/sunucunun UTC günü kullanılırsa gece 00:00–03:00
 * arası yapılan satışlar bir önceki güne/aya kayar. Burada yalnız "YYYY-MM-DD" üretilir; sunucu bu günleri
 * aynı Türkiye saatiyle okur (web/api/src/lib/istanbul-day.ts).
 */
export type RangePreset = "today" | "yesterday" | "last7" | "last30" | "thisMonth" | "lastMonth" | "thisYear";

export const RANGE_PRESET_LABEL: Record<RangePreset, string> = {
  today: "Bugün",
  yesterday: "Dün",
  last7: "Son 7 gün",
  last30: "Son 30 gün",
  thisMonth: "Bu ay",
  lastMonth: "Geçen ay",
  thisYear: "Bu yıl",
};
export const RANGE_PRESET_ORDER: RangePreset[] = ["today", "yesterday", "last7", "last30", "thisMonth", "lastMonth", "thisYear"];

const OFFSET_MS = 3 * 60 * 60 * 1000;

/** Verilen anın Türkiye takvimindeki günü: [yıl, ay(1-12), gün]. */
function istanbulParts(now: Date): [number, number, number] {
  const d = new Date(now.getTime() + OFFSET_MS);
  return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()];
}

function ymd(y: number, m: number, d: number): string {
  // Date.UTC ay/gün taşmasını (0. gün = önceki ayın son günü) doğru çözer.
  const t = new Date(Date.UTC(y, m - 1, d));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, "0")}-${String(t.getUTCDate()).padStart(2, "0")}`;
}

export function rangeForPreset(preset: RangePreset, now: Date = new Date()): { from: string; to: string } {
  const [y, m, d] = istanbulParts(now);
  switch (preset) {
    case "today":
      return { from: ymd(y, m, d), to: ymd(y, m, d) };
    case "yesterday":
      return { from: ymd(y, m, d - 1), to: ymd(y, m, d - 1) };
    case "last7":
      return { from: ymd(y, m, d - 6), to: ymd(y, m, d) };
    case "last30":
      return { from: ymd(y, m, d - 29), to: ymd(y, m, d) };
    case "thisMonth":
      return { from: ymd(y, m, 1), to: ymd(y, m, d) };
    case "lastMonth":
      return { from: ymd(y, m - 1, 1), to: ymd(y, m, 0) };
    case "thisYear":
      return { from: ymd(y, 1, 1), to: ymd(y, m, d) };
  }
}

/** Seçili aralık hangi hızlı seçenekle birebir aynı? (düğmeyi vurgulamak için) */
export function activePreset(from: string, to: string, now: Date = new Date()): RangePreset | null {
  if (!from || !to) return null;
  return RANGE_PRESET_ORDER.find((p) => {
    const r = rangeForPreset(p, now);
    return r.from === from && r.to === to;
  }) ?? null;
}
