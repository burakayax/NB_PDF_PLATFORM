/**
 * GÖRSEL DÜZENLEME ÇEKİRDEĞİ — çevir, kırp, döndür, filigran. Tamamen cihazda.
 *
 * Ortak kural: HEIC/HEIF (iPhone) `lib/heic.ts` ile açılır. Çıktı biçimi
 * tarayıcı tarafından kodlanamıyorsa sessizce başka biçime düşülmez, hata verilir.
 */
import { heicToJpeg, isHeic } from "./heic";
import { decodeImage, extForFormat, type OutputFormat } from "./imageCompress";
import { isTiffFile, tiffToPngPages } from "./tiffPages";

export type { OutputFormat };
export { isHeic };

export const MAX_INPUT_BYTES = 80 * 1024 * 1024;

export function baseName(name: string): string {
  return (name || "gorsel").replace(/\.[^.]+$/, "") || "gorsel";
}

export function isSvg(file: File): boolean {
  return (file.type || "").toLowerCase() === "image/svg+xml" || /\.svg$/i.test(file.name || "");
}

/** Görsel dosyası mı? (HEIC/TIFF/SVG/AVIF/ICO/JFIF bazı sistemlerde boş MIME ile gelir) */
export function isImageFile(file: File): boolean {
  return file.type.startsWith("image/") || isHeic(file) || isTiffFile(file) || /\.(svg|avif|ico|bmp|gif|jfif)$/i.test(file.name || "");
}

/** SVG'yi (boyutu yazılı ya da viewBox'lı) PNG'ye çizer; kenarlar net olsun diye uzun kenar en az 1024 px. */
async function svgToPng(file: File): Promise<File> {
  const text = await file.text();
  const url = URL.createObjectURL(new Blob([text], { type: "image/svg+xml" }));
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("svg decode failed"));
      el.src = url;
    });
    let w = img.naturalWidth || 0;
    let h = img.naturalHeight || 0;
    if (!w || !h) {
      const vb = /viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(text);
      w = vb ? parseFloat(vb[1]!) : 1024;
      h = vb ? parseFloat(vb[2]!) : 1024;
    }
    const k = Math.max(1, 1024 / Math.max(w, h));
    const cw = Math.min(8192, Math.round(w * k)), ch = Math.min(8192, Math.round(h * k));
    const c = document.createElement("canvas");
    c.width = cw; c.height = ch;
    c.getContext("2d")!.drawImage(img, 0, 0, cw, ch);
    const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("svg png yok"))), "image/png"));
    return new File([blob], `${baseName(file.name)}.png`, { type: "image/png" });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** HEIC → JPEG, TIFF → PNG, SVG → PNG; diğerlerini olduğu gibi verir. */
export async function normalizeInput(file: File): Promise<File> {
  if (isSvg(file)) return svgToPng(file);
  if (isTiffFile(file)) {
    const pages = await tiffToPngPages(await file.arrayBuffer());
    return new File([pages[0]!], `${baseName(file.name)}.png`, { type: "image/png" });
  }
  if (!isHeic(file)) return file;
  const blob = await heicToJpeg(file);
  return new File([blob], `${baseName(file.name)}.jpg`, { type: "image/jpeg" });
}

export async function decodeAny(file: File) {
  return decodeImage(await normalizeInput(file));
}

export function encodeCanvas(canvas: HTMLCanvasElement, format: OutputFormat, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b && b.type === format) resolve(b);
        else reject(new Error(`encode-unsupported:${format}`));
      },
      format,
      format === "image/png" ? undefined : quality,
    );
  });
}

function newCanvas(w: number, h: number): { c: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("canvas 2d yok");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  return { c, ctx };
}

/** JPEG şeffaflığı desteklemez: şeffaf pikseller siyah olmasın diye zemin rengiyle doldurulur. */
function fillIfOpaqueFormat(ctx: CanvasRenderingContext2D, w: number, h: number, format: OutputFormat, bg: string) {
  if (format === "image/jpeg") {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
  }
}

// ───────────────────────── ÇEVİR (biçim değiştir) ─────────────────────────

export type ConvertResult = { blob: Blob; width: number; height: number; ext: string };

export async function convertImage(
  file: File,
  opts: { format: OutputFormat; quality: number; background: string },
): Promise<ConvertResult> {
  const dec = await decodeAny(file);
  try {
    const { c, ctx } = newCanvas(dec.width, dec.height);
    fillIfOpaqueFormat(ctx, c.width, c.height, opts.format, opts.background);
    ctx.drawImage(dec.source, 0, 0, c.width, c.height);
    const blob = await encodeCanvas(c, opts.format, opts.quality);
    return { blob, width: c.width, height: c.height, ext: extForFormat(opts.format) };
  } finally {
    dec.release();
  }
}

// ───────────────────────── KIRP ─────────────────────────

export type Rect = { x: number; y: number; w: number; h: number };

/** Oran tuşu: "free" serbest, "orig" görselin kendi oranı, diğerleri w:h. */
export type AspectId = "free" | "orig" | "1:1" | "4:3" | "3:4" | "3:2" | "2:3" | "16:9" | "9:16" | "4:5" | "5:7" | "custom";

export function aspectValue(id: AspectId, srcW: number, srcH: number): number | null {
  if (id === "free") return null;
  if (id === "orig") return srcW / srcH;
  if (id === "custom") return null; // oran çağıran tarafta (kendi ölçü alanlarından) verilir
  const [a, b] = id.split(":").map(Number);
  return a! / b!;
}

/** Kırpma dikdörtgenini görsel sınırları içinde tutar (en az 1 piksel). */
export function clampRect(r: Rect, srcW: number, srcH: number): Rect {
  const w = Math.min(Math.max(1, r.w), srcW);
  const h = Math.min(Math.max(1, r.h), srcH);
  const x = Math.min(Math.max(0, r.x), srcW - w);
  const y = Math.min(Math.max(0, r.y), srcH - h);
  return { x, y, w, h };
}

/** Belirli oranda, görsele sığan en büyük ortalanmış kırpma dikdörtgeni. */
export function fitAspectRect(aspect: number | null, srcW: number, srcH: number): Rect {
  if (aspect === null) return { x: 0, y: 0, w: srcW, h: srcH };
  let w = srcW;
  let h = w / aspect;
  if (h > srcH) {
    h = srcH;
    w = h * aspect;
  }
  return { x: (srcW - w) / 2, y: (srcH - h) / 2, w, h };
}

export async function cropImage(
  file: File,
  rect: Rect,
  opts: { format: OutputFormat; quality: number; background: string },
): Promise<ConvertResult> {
  const dec = await decodeAny(file);
  try {
    const r = clampRect(
      { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.w), h: Math.round(rect.h) },
      dec.width,
      dec.height,
    );
    const { c, ctx } = newCanvas(r.w, r.h);
    fillIfOpaqueFormat(ctx, c.width, c.height, opts.format, opts.background);
    ctx.drawImage(dec.source, r.x, r.y, r.w, r.h, 0, 0, c.width, c.height);
    const blob = await encodeCanvas(c, opts.format, opts.quality);
    return { blob, width: c.width, height: c.height, ext: extForFormat(opts.format) };
  } finally {
    dec.release();
  }
}

// ───────────────────────── DÖNDÜR / ÇEVİR ─────────────────────────

export type Turn = 0 | 90 | 180 | 270;

export type TransformOptions = {
  turn: Turn;
  flipH: boolean;
  flipV: boolean;
  format: OutputFormat;
  quality: number;
  background: string;
};

/** 90/270 derecede genişlik-yükseklik yer değiştirir. */
export function turnedSize(w: number, h: number, turn: Turn): { w: number; h: number } {
  return turn === 90 || turn === 270 ? { w: h, h: w } : { w, h };
}

export function nextTurn(t: Turn, dir: 1 | -1): Turn {
  return ((((t + dir * 90) % 360) + 360) % 360) as Turn;
}

export async function transformImage(file: File, opts: TransformOptions): Promise<ConvertResult> {
  const dec = await decodeAny(file);
  try {
    const { w, h } = turnedSize(dec.width, dec.height, opts.turn);
    const { c, ctx } = newCanvas(w, h);
    fillIfOpaqueFormat(ctx, w, h, opts.format, opts.background);
    ctx.translate(w / 2, h / 2);
    ctx.rotate((opts.turn * Math.PI) / 180);
    ctx.scale(opts.flipH ? -1 : 1, opts.flipV ? -1 : 1);
    ctx.drawImage(dec.source, -dec.width / 2, -dec.height / 2, dec.width, dec.height);
    const blob = await encodeCanvas(c, opts.format, opts.quality);
    return { blob, width: c.width, height: c.height, ext: extForFormat(opts.format) };
  } finally {
    dec.release();
  }
}

// ───────────────────────── FİLİGRAN ─────────────────────────

export type WmPosition = "tl" | "tc" | "tr" | "ml" | "mc" | "mr" | "bl" | "bc" | "br" | "tile";

export type WatermarkOptions = {
  text: string;
  color: string;
  /** 0.05–1 */
  opacity: number;
  /** Yazı yüksekliği, görselin kısa kenarının yüzdesi (2–30). */
  sizePct: number;
  /** -90..90 derece */
  angle: number;
  position: WmPosition;
  format: OutputFormat;
  quality: number;
  background: string;
  /** Yazı yerine logo: yüklenmiş görsel. Verilirse `text` yok sayılır. */
  logo?: LogoSource | null;
  /** Logo genişliği, görsel genişliğinin yüzdesi (3–60). */
  logoPct?: number;
};

/** Logo olarak çizilebilen kaynak (yüklenmiş görsel ya da tuval). */
export type LogoSource = CanvasImageSource & { width: number; height: number };

/** Logo dosyasını (PNG/JPG/WebP/SVG/HEIC) çizilebilir görsele çevirir. */
export async function loadLogo(file: File): Promise<HTMLImageElement> {
  const norm = await normalizeInput(file);
  const url = URL.createObjectURL(norm);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    // decode bitince bellekten bırakılabilir; çizim için görsel nesnesi yeterli.
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}

/** Konum tuşunun (0..1, 0..1) karşılığı; "tile" için kullanılmaz. */
export function positionFraction(p: Exclude<WmPosition, "tile">): { fx: number; fy: number } {
  const col = p[1] === "l" ? 0 : p[1] === "c" ? 0.5 : 1;
  const row = p[0] === "t" ? 0 : p[0] === "m" ? 0.5 : 1;
  return { fx: col, fy: row };
}

/**
 * Döndürülmüş filigranın (genişlik × yükseklik) fotoğrafın İÇİNDE kalacağı merkez ve küçültme oranı.
 * NEDEN: yer, yazı yatıkken de düz duruyormuş gibi hesaplanınca büyük/dik yazı kadrajın dışında kalıyordu.
 */
export function placeRotated(w: number, h: number, itemW: number, itemH: number, rad: number, fx: number, fy: number, mx: number, my: number) {
  const cos = Math.abs(Math.cos(rad));
  const sin = Math.abs(Math.sin(rad));
  const rw = itemW * cos + itemH * sin;
  const rh = itemW * sin + itemH * cos;
  const k = Math.min(1, (w * 0.96) / (rw || 1), (h * 0.96) / (rh || 1));
  const bw = rw * k;
  const bh = rh * k;
  const at = (f: number, size: number, box: number, margin: number) => {
    const c = f === 0 ? margin + box / 2 : f === 1 ? size - margin - box / 2 : size / 2;
    return Math.min(size - box / 2, Math.max(box / 2, c));
  };
  return { k, cx: at(fx, w, bw, mx), cy: at(fy, h, bh, my), bw, bh };
}

/** Filigranı verilen tuvale çizer (önizleme ve çıktı aynı kodu kullanır). */
export function drawWatermark(ctx: CanvasRenderingContext2D, w: number, h: number, o: Pick<WatermarkOptions, "text" | "color" | "opacity" | "sizePct" | "angle" | "position"> & { logo?: LogoSource | null; logoPct?: number }) {
  if (o.logo) {
    drawLogo(ctx, w, h, o as typeof o & { logo: LogoSource });
    return;
  }
  const text = o.text.trim();
  if (!text) return;
  const fontPx = Math.max(8, (Math.min(w, h) * o.sizePct) / 100);
  ctx.save();
  ctx.globalAlpha = Math.min(1, Math.max(0.05, o.opacity));
  ctx.fillStyle = o.color;
  ctx.font = `700 ${fontPx}px "Segoe UI", Arial, Helvetica, sans-serif`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  // Açık/koyu her zeminde okunsun diye ince karşı renkli gölge.
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = Math.max(1, fontPx / 14);
  const rad = (o.angle * Math.PI) / 180;
  const tw = ctx.measureText(text).width;

  if (o.position === "tile") {
    const stepX = tw + fontPx * 2.2;
    const stepY = fontPx * 3.2;
    ctx.translate(w / 2, h / 2);
    ctx.rotate(rad);
    const reach = Math.hypot(w, h);
    let row = 0;
    for (let y = -reach; y <= reach; y += stepY, row++) {
      const shift = row % 2 ? stepX / 2 : 0;
      for (let x = -reach + shift; x <= reach; x += stepX) ctx.fillText(text, x, y);
    }
  } else {
    const { fx, fy } = positionFraction(o.position);
    const box = placeRotated(w, h, tw, fontPx, rad, fx, fy, fontPx * 0.8, fontPx * 0.5);
    ctx.font = `700 ${fontPx * box.k}px "Segoe UI", Arial, Helvetica, sans-serif`;
    ctx.translate(box.cx, box.cy);
    ctx.rotate(rad);
    ctx.fillText(text, 0, 0);
  }
  ctx.restore();
}

function drawLogo(ctx: CanvasRenderingContext2D, w: number, h: number, o: { logo: LogoSource; logoPct?: number; opacity: number; angle: number; position: WmPosition }) {
  const lw0 = o.logo.width || 1;
  const lh0 = o.logo.height || 1;
  const lw = Math.max(8, (w * Math.min(60, Math.max(3, o.logoPct ?? 18))) / 100);
  const lh = (lw * lh0) / lw0;
  ctx.save();
  ctx.globalAlpha = Math.min(1, Math.max(0.05, o.opacity));
  const rad = (o.angle * Math.PI) / 180;
  if (o.position === "tile") {
    const stepX = lw * 1.9;
    const stepY = lh * 2.4;
    ctx.translate(w / 2, h / 2);
    ctx.rotate(rad);
    const reach = Math.hypot(w, h);
    let row = 0;
    for (let y = -reach; y <= reach; y += stepY, row++) {
      const shift = row % 2 ? stepX / 2 : 0;
      for (let x = -reach + shift; x <= reach; x += stepX) ctx.drawImage(o.logo, x - lw / 2, y - lh / 2, lw, lh);
    }
  } else {
    const { fx, fy } = positionFraction(o.position);
    const pad = Math.min(w, h) * 0.03;
    const box = placeRotated(w, h, lw, lh, rad, fx, fy, pad, pad);
    ctx.translate(box.cx, box.cy);
    ctx.rotate(rad);
    ctx.drawImage(o.logo, (-lw * box.k) / 2, (-lh * box.k) / 2, lw * box.k, lh * box.k);
  }
  ctx.restore();
}

export async function watermarkImage(file: File, opts: WatermarkOptions): Promise<ConvertResult> {
  const dec = await decodeAny(file);
  try {
    const { c, ctx } = newCanvas(dec.width, dec.height);
    fillIfOpaqueFormat(ctx, c.width, c.height, opts.format, opts.background);
    ctx.drawImage(dec.source, 0, 0, c.width, c.height);
    drawWatermark(ctx, c.width, c.height, opts);
    const blob = await encodeCanvas(c, opts.format, opts.quality);
    return { blob, width: c.width, height: c.height, ext: extForFormat(opts.format) };
  } finally {
    dec.release();
  }
}

/** Çıktı biçimi: "auto" yüklenenle aynı tür (HEIC → JPG). */
export function resolveOutFormat(chosen: OutputFormat | "auto", file: File): OutputFormat {
  if (chosen !== "auto") return chosen;
  const t = (file.type || "").toLowerCase();
  if (t === "image/webp") return "image/webp";
  if (t === "image/png" || t === "image/gif") return "image/png";
  return "image/jpeg";
}

export function humanSize(b: number): string {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`;
  return `${(b / 1024 / 1024).toFixed(1)} MB`;
}
