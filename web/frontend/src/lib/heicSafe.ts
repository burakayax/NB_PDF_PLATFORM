/**
 * HEIC çıktısı kontrolü. HEIC kütüphanesinin ürettiği JPEG ana sitede doğrudan kullanılmaz; eve girmeden
 * üç kontrolden geçer: JPEG imzası, boyut/piksel sınırı, tuvale yeniden çizip yeniden kodlama (gömülü her şey düşer).
 */
const MAX_CIKTI_BAYT = 60 * 1024 * 1024;
const MAX_PIKSEL = 120_000_000;

/** JPEG imzası (FF D8 FF) var mı? */
function jpegMi(b: ArrayBuffer): boolean {
  const u = new Uint8Array(b, 0, Math.min(3, b.byteLength));
  return u.length === 3 && u[0] === 0xff && u[1] === 0xd8 && u[2] === 0xff;
}

/** Kütüphaneden gelen baytları eve almadan önce: imza + boyut + tuvale yeniden çizip yeniden kodla. */
export async function guvenliJpeg(buf: ArrayBuffer, quality: number): Promise<Blob> {
  if (buf.byteLength === 0 || buf.byteLength > MAX_CIKTI_BAYT) throw new Error("HEIC_CIKTI_BOYUT");
  if (!jpegMi(buf)) throw new Error("HEIC_CIKTI_TUR");
  const bmp = await createImageBitmap(new Blob([buf], { type: "image/jpeg" }));
  try {
    if (bmp.width < 1 || bmp.height < 1 || bmp.width * bmp.height > MAX_PIKSEL) throw new Error("HEIC_CIKTI_PIKSEL");
    const c = document.createElement("canvas");
    c.width = bmp.width;
    c.height = bmp.height;
    const ctx = c.getContext("2d");
    if (!ctx) throw new Error("HEIC_TUVAL");
    ctx.drawImage(bmp, 0, 0);
    const out = await new Promise<Blob | null>((res) => c.toBlob((b) => res(b), "image/jpeg", quality));
    if (!out) throw new Error("HEIC_TUVAL");
    return out;
  } finally {
    bmp.close();
  }
}
