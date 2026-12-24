/**
 * HEIC/HEIF (iPhone) tarayıcıların çoğunda çözülemez; çeviri gerekirse YALNIZ böyle bir dosya eklenince yapılır. Çıktıda yön uygulanmış haldedir.
 */
export function isHeic(file: { name: string; type: string }): boolean {
  const t = (file.type || "").toLowerCase();
  return t === "image/heic" || t === "image/heif" || /\.(heic|heif)$/i.test(file.name || "");
}

/**
 * Önce tarayıcının KENDİ HEIC çözücüsü denenir (Safari/iPhone/Mac'te var; ek kod yüklenmez).
 * Çözemezse HEIC kütüphanesinin "CSP" derlemesi (`heic-to/csp`) yüklenir: normal derleme "yazıdan kod
 * çalıştır" (new Function) kullanır ve sitenin güvenlik kuralı (unsafe-eval YOK) onu engeller; "csp"
 * derlemesi aynı çözücünün o çağrılardan arındırılmış halidir (kütüphane yazarının önerdiği yol).
 * Çıkan JPEG ana sitede doğrudan kullanılmaz: imza + boyut + piksel sınırı kontrol edilip tuvale
 * yeniden çizilerek yeniden kodlanır (bkz. heicSafe.ts guvenliJpeg). Dosya internete çıkmaz.
 */
async function tarayiciylaJpeg(file: Blob, quality: number): Promise<Blob | null> {
  try {
    if (typeof createImageBitmap !== "function" || typeof document === "undefined") return null;
    const bmp = await createImageBitmap(file); // EXIF yönü varsayılan olarak uygulanır
    try {
      const canvas = document.createElement("canvas");
      canvas.width = bmp.width;
      canvas.height = bmp.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.drawImage(bmp, 0, 0);
      return await new Promise<Blob | null>((res) => canvas.toBlob((b) => res(b), "image/jpeg", quality));
    } finally {
      bmp.close();
    }
  } catch {
    return null;
  }
}

export const HEIC_ACILAMADI_TR =
  "Bu HEIC fotoğraf şu an açılamadı. Safari ile deneyin ya da fotoğrafı önce JPG olarak kaydedin.";

export async function heicToJpeg(file: Blob, quality = 0.95): Promise<Blob> {
  const yerel = await tarayiciylaJpeg(file, quality);
  if (yerel) return yerel;
  try {
    const [{ heicTo }, { guvenliJpeg }] = await Promise.all([import("heic-to/csp"), import("./heicSafe")]);
    const ham = await heicTo({ blob: file, type: "image/jpeg", quality });
    return await guvenliJpeg(await ham.arrayBuffer(), quality);
  } catch {
    throw new Error(HEIC_ACILAMADI_TR);
  }
}

/** Önizleme için tarayıcının gösterebileceği kopya (HEIC değilse dosyanın kendisi). */
export async function normalizeForPreview(file: File): Promise<Blob> {
  return isHeic(file) ? heicToJpeg(file, 0.85) : file;
}
