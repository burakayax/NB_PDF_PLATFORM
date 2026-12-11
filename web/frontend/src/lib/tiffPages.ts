/**
 * Çok sayfalı TIFF'i cihazda sayfa sayfa PNG'ye açar (Görselden PDF'e için).
 *
 * Tarayıcılar TIFF'i göstermez/çizemez ve PDF'e gömülemez; bu yüzden dosya, küçük bir çözücüyle (utif2,
 * yalnızca TIFF seçilince yüklenir) sayfalarına ayrılır. Her sayfa PNG olur, sırası korunur. Dosya sunucuya gitmez.
 */

import { heicToJpeg, isHeic } from "./heic";

/** Dosya TIFF mi? (Bazı sistemlerde `type` boş gelir; uzantıya da bakılır.) */
export function isTiffFile(file: { name: string; type: string }): boolean {
  return /^image\/tiff?$/i.test(file.type) || /\.tiff?$/i.test(file.name);
}

async function rgbaToPng(rgba: Uint8Array, width: number, height: number): Promise<ArrayBuffer> {
  const clamped = new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.byteLength);
  const data = new ImageData(clamped as Uint8ClampedArray<ArrayBuffer>, width, height);
  if (typeof OffscreenCanvas !== "undefined") {
    const c = new OffscreenCanvas(width, height);
    c.getContext("2d")!.putImageData(data, 0, 0);
    return (await c.convertToBlob({ type: "image/png" })).arrayBuffer();
  }
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  c.getContext("2d")!.putImageData(data, 0, 0);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
  if (!blob) throw new Error("TIFF sayfası görsele çevrilemedi.");
  return blob.arrayBuffer();
}

/** JPG/PNG dışındaki (ör. WebP) bir görseli tarayıcıyla çözüp PNG'ye çevirir; PDF'e gömülebilen biçimler yalnız JPG ve PNG'dir. */
async function imageToPng(file: Blob): Promise<ArrayBuffer> {
  const bmp = await createImageBitmap(file);
  try {
    const c = document.createElement("canvas");
    c.width = bmp.width;
    c.height = bmp.height;
    c.getContext("2d")!.drawImage(bmp, 0, 0);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
    if (!blob) throw new Error("Görsel PNG'ye çevrilemedi.");
    return blob.arrayBuffer();
  } finally {
    bmp.close();
  }
}

/**
 * Görselden PDF'e için dosyaları PDF'e gömülebilir hale getirir, dosya sırası korunur:
 * JPG/PNG olduğu gibi, çok sayfalı TIFF sayfa sayfa PNG, WebP vb. PNG olarak.
 * Hem ziyaretçi kutusu hem çalışma alanı bunu kullanır (ikisi ayrışmasın diye tek yer).
 */
export async function filesToImageInputs(files: File[]): Promise<{ bytes: ArrayBuffer; mime: string; dpi?: number }[]> {
  const out: { bytes: ArrayBuffer; mime: string; dpi?: number }[] = [];
  for (const f of files) {
    if (isTiffFile(f)) {
      for (const page of await tiffToPages(await f.arrayBuffer())) out.push({ bytes: page.png, mime: "image/png", dpi: page.dpi });
    } else if (isHeic(f)) {
      out.push({ bytes: await (await heicToJpeg(f, 0.92)).arrayBuffer(), mime: "image/jpeg" });
    } else if (/^image\/(png|jpe?g)$/i.test(f.type)) {
      out.push({ bytes: await f.arrayBuffer(), mime: f.type });
    } else {
      out.push({ bytes: await imageToPng(f), mime: "image/png" });
    }
  }
  return out;
}

/** Sayfanın şerit/karo verilerinin hepsi dosyanın içinde mi? (kesik dosyayı yakalar) */
export function pageDataComplete(ifdLike: object, fileLength: number): boolean {
  const ifd = ifdLike as { t273?: number[]; t279?: number[]; t324?: number[]; t325?: number[] };
  const check = (offs?: number[], counts?: number[]) => {
    if (!offs || !counts) return true;
    for (let i = 0; i < offs.length; i++) {
      if ((offs[i] ?? 0) + (counts[i] ?? 0) > fileLength) return false;
    }
    return true;
  };
  return check(ifd.t273, ifd.t279) && check(ifd.t324, ifd.t325);
}

type Rational = number | [number, number] | undefined;
const rat = (v: Rational | Rational[]): number | undefined => {
  const x = Array.isArray(v) && Array.isArray(v[0]) ? (v[0] as [number, number]) : Array.isArray(v) ? (v[0] as Rational) : v;
  if (Array.isArray(x)) return x[1] ? x[0] / x[1] : undefined;
  return typeof x === "number" ? x : undefined;
};

/**
 * Sayfanın çözünürlüğü (inç başına nokta). Taranmış belgede (ör. 300 dpi A4) PDF sayfasının gerçek
 * kâğıt ölçüsünde çıkması için gerekir; yoksa ya da anlamsızsa `undefined` döner.
 */
export function tiffDpi(ifd: Record<string, unknown>): number | undefined {
  const x = rat(ifd.t282 as Rational[]);
  const y = rat(ifd.t283 as Rational[]);
  const unitRaw = (ifd.t296 as number[] | undefined)?.[0];
  const unit = unitRaw ?? 2; // 1 = birimsiz, 2 = inç (varsayılan), 3 = santimetre
  if (unit === 1) return undefined;
  const v = x && y ? Math.min(x, y) : (x ?? y);
  if (!v || !isFinite(v)) return undefined;
  const dpi = unit === 3 ? v * 2.54 : v;
  return dpi >= 50 && dpi <= 1200 ? dpi : undefined;
}

/** TIFF dosyasının tüm sayfalarını sırayla PNG olarak döndürür. */
export async function tiffToPngPages(bytes: ArrayBuffer): Promise<ArrayBuffer[]> {
  return (await tiffToPages(bytes)).map((p) => p.png);
}

/** Sayfalar PNG + (varsa) çözünürlük bilgisiyle. */
export async function tiffToPages(bytes: ArrayBuffer): Promise<{ png: ArrayBuffer; dpi?: number }[]> {
  const UTIF = (await import("utif2")).default ?? (await import("utif2"));
  const ifds = UTIF.decode(bytes);
  const pages: { png: ArrayBuffer; dpi?: number }[] = [];
  for (const ifd of ifds) {
    // Küçük resim/alt görüntü kayıtlarında boyut yoktur; yalnız gerçek sayfalar alınır.
    UTIF.decodeImage(bytes, ifd);
    if (!ifd.width || !ifd.height) continue;
    // Yarım inmiş dosya: çözücü eksik verileri sıfır sayıp SİYAH sayfa üretir ve hata vermez.
    if (!pageDataComplete(ifd, bytes.byteLength)) throw new Error("TIFF dosyası eksik ya da bozuk.");
    pages.push({ png: await rgbaToPng(UTIF.toRGBA8(ifd), ifd.width, ifd.height), dpi: tiffDpi(ifd) });
  }
  if (pages.length === 0) throw new Error("TIFF dosyasında okunabilir sayfa yok.");
  return pages;
}
