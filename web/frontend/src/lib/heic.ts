/**
 * HEIC/HEIF (iPhone) tarayıcıların çoğunda çözülemez; `heic-to` (libheif/WASM)
 * YALNIZ böyle bir dosya eklenince yüklenir. Çıktıda yön uygulanmış haldedir.
 */
export function isHeic(file: { name: string; type: string }): boolean {
  const t = (file.type || "").toLowerCase();
  return t === "image/heic" || t === "image/heif" || /\.(heic|heif)$/i.test(file.name || "");
}

export async function heicToJpeg(file: Blob, quality = 0.95): Promise<Blob> {
  const { heicTo } = await import("heic-to");
  return heicTo({ blob: file, type: "image/jpeg", quality });
}

/** Önizleme için tarayıcının gösterebileceği kopya (HEIC değilse dosyanın kendisi). */
export async function normalizeForPreview(file: File): Promise<Blob> {
  return isHeic(file) ? heicToJpeg(file, 0.85) : file;
}
