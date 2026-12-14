/**
 * Foto araçlarında TOPLU İŞLEM kuralı. Tek dosya herkese ücretsiz; çok dosyayı tek seferde (ZIP) işlemek
 * plana bağlı: ücretsiz/Başlangıç 1, Plus 5, Pro 25, İşletme 50 (2026-12-14 plan merdiveni; eskiden yalnız Pro). İstisna yok
 * (HEIC'teki 5 dosyalık ücretsiz hak 2026-12-07'de Patron kararıyla kaldırıldı).
 * Dosyaları BİRLİKTE tek çıktıya çeviren araçlar (kolaj, birleştir, GIF, kontak sayfası, yazı okuma) toplu
 * işlem sayılmaz.
 * Dönen `process` = ücretsizde işlenecek dosya sayısı. Engellemez: ücretsizde ilk dosya yine işlenir.
 */
export function batchAllowance(o: { toolId: string; files: File[]; /** Tek seferde işlenecek dosya sayısı (plan merdiveni: 1 / 1 / 5 / 25 / 50). */ cap: number; multiple?: boolean; combine?: boolean }): { process: number; limited: boolean } {
  const n = o.files.length;
  const cap = Math.max(1, Math.floor(o.cap));
  if (!o.multiple || o.combine || n <= cap || n < 2) return { process: n, limited: false };
  return { process: cap, limited: true };
}
