import type { OutputFormat } from "./imageCompress";

/**
 * Düzenlenen fotoğrafın yazılacağı kalite. En yüksek kalite (1,0) görünür fark yaratmadan dosyayı
 * 2-5 kat büyütür; JPG'de kaynağın kendi kalitesine uyulur (0,82-0,92 arasında).
 */
const STANDARD_LUMA_SUM = 3688; // JPEG standardı (Annex K) parlaklık nicemleme tablosunun toplamı

/** JPEG'in nicemleme tablosundan tahmini kalite (1-100); JPEG değilse ya da tablo yoksa null. */
export function estimateJpegQuality(bytes: Uint8Array): number | null {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let i = 2;
  while (i + 4 <= bytes.length && bytes[i] === 0xff) {
    const marker = bytes[i + 1]!;
    if (marker === 0xff) { i += 1; continue; }
    if (marker === 0xda) break; // görüntü verisi başladı
    const end = i + 2 + ((bytes[i + 2]! << 8) | bytes[i + 3]!);
    if (marker === 0xdb) {
      for (let p = i + 4; p < end && p < bytes.length; ) {
        const wide = bytes[p]! >> 4 ? 2 : 1;
        if ((bytes[p]! & 15) === 0) {
          let sum = 0;
          for (let k = 0; k < 64; k++) sum += wide === 2 ? (bytes[p + 1 + k * 2]! << 8) | bytes[p + 2 + k * 2]! : bytes[p + 1 + k]!;
          const scale = (sum * 100) / STANDARD_LUMA_SUM;
          return Math.max(1, Math.min(100, Math.round(scale <= 100 ? (200 - scale) / 2 : 5000 / scale)));
        }
        p += 1 + 64 * wide;
      }
    }
    i = end;
  }
  return null;
}

/** `downscaled`: fotoğraf küçültüldüyse piksel azaldığı için yüksek kalite (0,92) kullanılır. */
export async function outputQuality(file: Blob, format: OutputFormat, downscaled = false): Promise<number> {
  if (format === "image/webp") return 0.85; // WebP'de 1,0 kayıpsız yazar ve dosyayı katlar
  if (format !== "image/jpeg" || downscaled) return 0.92;
  const q = estimateJpegQuality(new Uint8Array(await file.arrayBuffer()));
  return q === null ? 0.92 : Math.max(0.82, Math.min(0.92, q / 100));
}
