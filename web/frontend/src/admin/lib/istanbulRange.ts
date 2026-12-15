/**
 * Panel tarih hızlı seçicileri — gün sınırları Europe/Istanbul'a göre (Türkiye yıl boyu UTC+3).
 * Çıktı: sunucuya gidecek ISO aralığı (`from` dahil, `to` hariç).
 */
export type RangePreset = "all" | "today" | "last7" | "last30" | "thisMonth" | "lastMonth" | "custom";

const TR_OFFSET_MS = 3 * 3600_000;
const DAY_MS = 86_400_000;

export const PRESET_LABEL: Record<RangePreset, string> = {
  all: "Tümü",
  today: "Bugün",
  last7: "Son 7 gün",
  last30: "Son 30 gün",
  thisMonth: "Bu ay",
  lastMonth: "Geçen ay",
  custom: "Özel aralık",
};

/** İstanbul'daki takvim gününün başlangıcı (UTC ms). */
function startOfTrDay(ms: number): number {
  const shifted = ms + TR_OFFSET_MS;
  return shifted - (((shifted % DAY_MS) + DAY_MS) % DAY_MS) - TR_OFFSET_MS;
}

/** "2026-12-15" gibi bir İstanbul gününün başlangıcı (UTC ms). */
export function trDayStart(ymd: string): number {
  const [y, m, d] = ymd.split("-").map(Number);
  return Date.UTC(y!, (m ?? 1) - 1, d ?? 1) - TR_OFFSET_MS;
}

/** İstanbul'a göre "YYYY-MM-DD". */
export function trYmd(ms: number): string {
  return new Date(ms + TR_OFFSET_MS).toISOString().slice(0, 10);
}

function monthStart(ms: number, shift = 0): number {
  const t = new Date(ms + TR_OFFSET_MS);
  return Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + shift, 1) - TR_OFFSET_MS;
}

export function rangeFor(
  preset: RangePreset,
  now: Date = new Date(),
  custom?: { fromYmd?: string; toYmd?: string },
): { from: string | null; to: string | null } {
  const n = now.getTime();
  const today = startOfTrDay(n);
  const iso = (ms: number) => new Date(ms).toISOString();
  switch (preset) {
    case "today":
      return { from: iso(today), to: iso(today + DAY_MS) };
    case "last7":
      return { from: iso(today - 6 * DAY_MS), to: iso(today + DAY_MS) };
    case "last30":
      return { from: iso(today - 29 * DAY_MS), to: iso(today + DAY_MS) };
    case "thisMonth":
      return { from: iso(monthStart(n)), to: iso(monthStart(n, 1)) };
    case "lastMonth":
      return { from: iso(monthStart(n, -1)), to: iso(monthStart(n)) };
    case "custom": {
      const from = custom?.fromYmd ? trDayStart(custom.fromYmd) : null;
      // Bitiş günü DAHİL: ertesi günün başına kadar.
      const to = custom?.toYmd ? trDayStart(custom.toYmd) + DAY_MS : null;
      return { from: from === null ? null : iso(from), to: to === null ? null : iso(to) };
    }
    default:
      return { from: null, to: null };
  }
}

/** Günlük listesi başlığı: "Bugün", "Dün" ya da "12 Aralık 2026 Cumartesi" (İstanbul günü). */
export function dayHeading(iso: string, now: Date = new Date()): { key: string; label: string } {
  const key = trYmd(new Date(iso).getTime());
  const diff = Math.round((startOfTrDay(now.getTime()) - trDayStart(key)) / DAY_MS);
  if (diff === 0) return { key, label: "Bugün" };
  if (diff === 1) return { key, label: "Dün" };
  const label = new Date(iso).toLocaleDateString("tr-TR", {
    timeZone: "Europe/Istanbul", day: "numeric", month: "long", year: "numeric", weekday: "long",
  });
  return { key, label };
}
