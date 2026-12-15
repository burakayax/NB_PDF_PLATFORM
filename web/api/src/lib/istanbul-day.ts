/**
 * Türkiye takvim günü (Europe/Istanbul) sınırları.
 *
 * Türkiye 2016'dan beri yaz/kış saati uygulamaz; sabit UTC+3'tür. Yönetici panelinde "Bu ay", "Dün" gibi
 * aralıklar Türkiye saatine göre okunur: 1 Aralık 00:00 Türkiye = 30 Kasım 21:00 UTC. Gün sınırı UTC
 * alınırsa gece 00:00–03:00 arası yapılan satışlar bir önceki güne/aya kayar.
 */
export const ISTANBUL_OFFSET_HOURS = 3;
const HOUR_MS = 60 * 60 * 1000;
export const DAY_MS = 24 * HOUR_MS;

/** "YYYY-MM-DD" Türkiye gününün başlangıcı (00:00 +03) = UTC anı. */
export function istanbulDayStart(ymd: string): Date {
  const [y, m, d] = ymd.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d) - ISTANBUL_OFFSET_HOURS * HOUR_MS);
}

/** "YYYY-MM-DD" Türkiye gününün BİTİŞİ (ertesi gün 00:00 +03, dahil değil). */
export function istanbulDayEnd(ymd: string): Date {
  return new Date(istanbulDayStart(ymd).getTime() + DAY_MS);
}

/** Bir anın Türkiye takvimindeki günü "YYYY-MM-DD". */
export function istanbulYmd(at: Date): string {
  return new Date(at.getTime() + ISTANBUL_OFFSET_HOURS * HOUR_MS).toISOString().slice(0, 10);
}
