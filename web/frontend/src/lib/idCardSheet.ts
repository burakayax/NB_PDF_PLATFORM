/**
 * Kimlik / ehliyet / pasaport ön–arka yüzünü TEK A4 sayfaya yerleştirir. Tamamen cihazda.
 * Kimlik belgesi görüntüsü sunucuya GİTMEZ (bu araçta gizlilik zorunluluktur).
 *
 * Yerleşim saf hesaptır (`layoutSheet`) ve test edilir; çizim tarayıcı canvas'ı + pdf-lib ile yapılır.
 */

export type CardSize = { w: number; h: number };
/** Standart boy ya da kullanıcının cetvelle ölçüp girdiği boy (mm). */
export type CardKind = "id1" | "id2" | "id3" | CardSize;
/** İki yüz alt alta mı, tek yüz mü. */
export type SheetMode = "two" | "one";

/** Gerçek belge ölçüleri (mm, ISO/IEC 7810): ID-1 = kimlik kartı/ehliyet, ID-2 = büyük kart, ID-3 = pasaport. */
export const CARD_MM: Record<"id1" | "id2" | "id3", CardSize> = {
  id1: { w: 85.6, h: 54 },
  id2: { w: 105, h: 74 },
  id3: { w: 125, h: 88 },
};

export const A4_MM = { w: 210, h: 297 };
/** Girilebilecek ölçü sınırları (mm): bu aralıkta iki yüz A4'e alt alta her zaman sığar. */
export const CUSTOM_LIMITS = { min: 20, maxW: 180, maxH: 125 };
export const sizeOf = (kind: CardKind): CardSize => (typeof kind === "string" ? CARD_MM[kind] : kind);
const MM_TO_PT = 72 / 25.4;
const GAP_MM = 12;
/** Sayfa kenarından bırakılan boşluk (mm). */
const MARGIN_MM = 15;
/** Çakışma sayılmayan en küçük boşluk (mm). */
const MIN_SEP_MM = 3;

/** Sayfadaki yatay / dikey hizalama. Varsayılan: üstte, yatayda ortalı. */
export type AlignH = "left" | "center" | "right";
export type AlignV = "top" | "middle" | "bottom";
export type SheetAlign = { h: AlignH; v: AlignV };
/** Ön ve arka yüz ayrı ayrı konumlanır. */
export type SheetAligns = { front: SheetAlign; back: SheetAlign };
export const DEFAULT_ALIGN: SheetAlign = { h: "center", v: "top" };
export const DEFAULT_ALIGNS: SheetAligns = { front: DEFAULT_ALIGN, back: DEFAULT_ALIGN };

/** Arayüzdeki seçilebilir konumlar: 3 sütun × 3 satır. */
export const UI_COLS: AlignH[] = ["left", "center", "right"];
export const UI_ROWS: AlignV[] = ["top", "middle", "bottom"];

/** Hazır düzen 1: ortada, ön yüz üstte arka yüz hemen altında (tek blok; aynı konum = birlikte). */
export function stackedAligns(_kind: CardKind): SheetAligns {
  return { front: DEFAULT_ALIGN, back: DEFAULT_ALIGN };
}

/** Hazır düzen 2: yan yana (sol üst + sağ üst). Belge sığmıyorsa (pasaport) null. */
export function sideBySideAligns(kind: CardKind): SheetAligns | null {
  const front: SheetAlign = { h: "left", v: "top" };
  const back: SheetAlign = { h: "right", v: "top" };
  return alignmentsConflict(kind, front, back) ? null : { front, back };
}

/** Başlangıç düzeni = ortada alt alta. */
export const defaultAligns = stackedAligns;

export type Rect = { x: number; y: number; w: number; h: number };

export const sameAlign = (a: SheetAlign, b: SheetAlign) => a.h === b.h && a.v === b.v;

/** Bir kartın (mm) verilen hizalamadaki sol-üst köşesi; `blockH` = hizalanan bloğun yüksekliği. */
function originMm(kind: CardKind, align: SheetAlign, blockH: number): { x: number; y: number } {
  const c = sizeOf(kind);
  const x = align.h === "left" ? MARGIN_MM : align.h === "right" ? A4_MM.w - MARGIN_MM - c.w : (A4_MM.w - c.w) / 2;
  const y = align.v === "top" ? MARGIN_MM : align.v === "bottom" ? A4_MM.h - MARGIN_MM - blockH : (A4_MM.h - blockH) / 2;
  return { x, y };
}

/** Tek kartın (mm) verilen hizalamadaki dikdörtgeni. */
function cardMm(kind: CardKind, align: SheetAlign) {
  const c = sizeOf(kind);
  const o = originMm(kind, align, c.h);
  return { x: o.x, y: o.y, w: c.w, h: c.h };
}

/** İki hizalamadaki kartlar aynı yerde mi, üst üste mi ya da birbirine çok yakın mı? */
export function alignmentsConflict(kind: CardKind, a: SheetAlign, b: SheetAlign): boolean {
  if (sameAlign(a, b)) return true;
  const r1 = cardMm(kind, a);
  const r2 = cardMm(kind, b);
  return (
    r1.x < r2.x + r2.w + MIN_SEP_MM && r2.x < r1.x + r1.w + MIN_SEP_MM && r1.y < r2.y + r2.h + MIN_SEP_MM && r2.y < r1.y + r1.h + MIN_SEP_MM
  );
}

/**
 * Sayfa (pt, sol-üst başlangıç) üzerindeki kart dikdörtgenleri. Gerçek boyut.
 * Ön ve arka yüz ayrı konumlanır. İkisi AYNI konumu seçerse tek blok olarak konur: arka yüz ön yüzün hemen altına gelir ("alt alta").
 */
export function layoutSheet(
  kind: CardKind,
  mode: SheetMode,
  aligns: SheetAligns = DEFAULT_ALIGNS,
): { page: { w: number; h: number }; cards: Rect[] } {
  const c = sizeOf(kind);
  const page = { w: A4_MM.w * MM_TO_PT, h: A4_MM.h * MM_TO_PT };
  const pt = (r: { x: number; y: number; w: number; h: number }): Rect => ({ x: r.x * MM_TO_PT, y: r.y * MM_TO_PT, w: r.w * MM_TO_PT, h: r.h * MM_TO_PT });
  if (mode === "one") return { page, cards: [pt(cardMm(kind, aligns.front))] };
  if (sameAlign(aligns.front, aligns.back)) {
    const o = originMm(kind, aligns.front, c.h * 2 + GAP_MM);
    return { page, cards: [pt({ x: o.x, y: o.y, w: c.w, h: c.h }), pt({ x: o.x, y: o.y + c.h + GAP_MM, w: c.w, h: c.h })] };
  }
  return { page, cards: [pt(cardMm(kind, aligns.front)), pt(cardMm(kind, aligns.back))] };
}

export type Rotation = 0 | 90 | 180 | 270;

export type WatermarkOpts = { text: string; opacity?: number };

/** Çıktının görünümü: renkli ya da fotokopi makinesinden çıkmış gibi (gri, zemini ağarmış). */
export type CardLook = "color" | "copy";

/**
 * Tek yandan gelen ışığı düzler (yerinde). Işık, yüzey boyunca doğrusal değişir kabul edilir: her karodaki
 * zemin parlaklığına bir düzlem uydurulur, zeminden belirgin koyu karolar (vesikalık, şerit) dışarıda kalır.
 * Yerel pencereyle bölme KULLANILMAZ (`ocrPrep.flattenBackground` yazı sayfası içindir, vesikalığı ağartır).
 */
function evenLight(gray: Uint8Array, w: number, h: number): void {
  const COLS = 6;
  const ROWS = 4;
  if (w < COLS || h < ROWS) return;
  let tiles: [number, number, number][] = [];
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const vals: number[] = [];
      for (let y = Math.floor((r * h) / ROWS); y < Math.floor(((r + 1) * h) / ROWS); y += 2)
        for (let x = Math.floor((c * w) / COLS); x < Math.floor(((c + 1) * w) / COLS); x += 2) vals.push(gray[y * w + x]!);
      vals.sort((a, b) => a - b);
      tiles.push([(c + 0.5) / COLS, (r + 0.5) / ROWS, vals[Math.floor(vals.length * 0.9)] ?? 255]);
    }
  }
  /** En küçük kareler: v = a + b·x + c·y */
  const fit = (pts: [number, number, number][]) => {
    const n = pts.length;
    const mx = pts.reduce((s, p) => s + p[0], 0) / n;
    const my = pts.reduce((s, p) => s + p[1], 0) / n;
    const mv = pts.reduce((s, p) => s + p[2], 0) / n;
    let xx = 0, yy = 0, xy = 0, xv = 0, yv = 0;
    for (const [x, y, v] of pts) {
      xx += (x - mx) ** 2;
      yy += (y - my) ** 2;
      xy += (x - mx) * (y - my);
      xv += (x - mx) * (v - mv);
      yv += (y - my) * (v - mv);
    }
    const det = xx * yy - xy * xy;
    const b = det > 1e-9 ? (xv * yy - yv * xy) / det : 0;
    const c = det > 1e-9 ? (yv * xx - xv * xy) / det : 0;
    return (x: number, y: number) => mv + b * (x - mx) + c * (y - my);
  };
  let plane = fit(tiles);
  for (let pass = 0; pass < 3; pass++) {
    const kept = tiles.filter(([x, y, v]) => v >= plane(x, y) - 10);
    if (kept.length < 6) break;
    tiles = kept;
    plane = fit(tiles);
  }
  const top = Math.max(plane(0, 0), plane(1, 0), plane(0, 1), plane(1, 1));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const gain = Math.min(1.8, Math.max(1, top / Math.max(plane(x / w, y / h), 1)));
      gray[y * w + x] = Math.min(255, Math.round(gray[y * w + x]! * gain));
    }
  }
}

/**
 * Fotokopi görünümü (RGBA pikseller, yerinde). Griye çevirir, ışığı düzler, en koyu %1'i siyaha ve en açık
 * %10'u beyaza çeker. Tam siyah-beyaz eşik KULLANILMAZ: kimlikteki vesikalık tanınmaz hale gelir.
 */
export function photocopyPixels(d: Uint8ClampedArray, w: number, h: number): void {
  const gray = new Uint8Array(w * h);
  for (let i = 0; i < gray.length; i++) gray[i] = Math.round(0.299 * d[i * 4]! + 0.587 * d[i * 4 + 1]! + 0.114 * d[i * 4 + 2]!);
  evenLight(gray, w, h);
  const hist = new Uint32Array(256);
  for (let i = 0; i < gray.length; i++) hist[gray[i]!]!++;
  const level = (share: number) => {
    let seen = 0;
    for (let v = 0; v < 256; v++) {
      seen += hist[v]!;
      if (seen >= gray.length * share) return v;
    }
    return 255;
  };
  const black = level(0.01);
  // Neredeyse tek tonlu görüntüde aralık aşırı gerilip leke üretmesin.
  const white = Math.max(level(0.9), black + 96);
  for (let i = 0; i < gray.length; i++) {
    const v = ((gray[i]! - black) * 255) / (white - black);
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v;
  }
}

/** Tuvaldeki belgeyi seçilen görünüme getirir; filigrandan ÖNCE çağrılır (filigran renkli kalır). */
export function applyLook(ctx: CanvasRenderingContext2D, W: number, H: number, look: CardLook): void {
  if (look === "color") return;
  const img = ctx.getImageData(0, 0, W, H);
  photocopyPixels(img.data, W, H);
  ctx.putImageData(img, 0, 0);
}

/** Filigranı kart yüzüne basar. Ekrandaki canlı görünüm de PDF de bunu kullanır: ikisi aynı çıkar. */
export function drawWatermark(ctx: CanvasRenderingContext2D, W: number, H: number, watermark?: WatermarkOpts): void {
  if (watermark?.text.trim()) {
    ctx.save();
    ctx.globalAlpha = watermark.opacity ?? 0.3;
    ctx.fillStyle = "#b91c1c";
    const size = Math.round(H / 7);
    ctx.font = `bold ${size}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.translate(W / 2, H / 2);
    ctx.rotate(-Math.PI / 8);
    const step = size * 2.2;
    for (let yy = -H; yy <= H; yy += step) {
      for (let xx = -W; xx <= W; xx += ctx.measureText(watermark.text).width + size) {
        ctx.fillText(watermark.text, xx, yy);
      }
    }
    ctx.restore();
  }
}

/** Kaynak görseli kart oranlı tuvale sığdırır (kırpmaz), isteğe bağlı döndürür ve filigran basar. */
export async function renderCardJpeg(
  file: Blob,
  kind: CardKind,
  rotation: Rotation,
  watermark?: WatermarkOpts,
  look: CardLook = "color",
): Promise<Uint8Array> {
  const dpi = 300;
  const c = sizeOf(kind);
  const W = Math.round((c.w / 25.4) * dpi);
  const H = Math.round((c.h / 25.4) * dpi);
  const bmp = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, W, H);
  const quarter = rotation === 90 || rotation === 270;
  const sw = quarter ? bmp.height : bmp.width;
  const sh = quarter ? bmp.width : bmp.height;
  const k = Math.min(W / sw, H / sh);
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.drawImage(bmp, (-bmp.width * k) / 2, (-bmp.height * k) / 2, bmp.width * k, bmp.height * k);
  ctx.restore();
  applyLook(ctx, W, H, look);
  drawWatermark(ctx, W, H, watermark);
  const blob: Blob = await new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("jpeg"))), "image/jpeg", 0.92));
  return new Uint8Array(await blob.arrayBuffer());
}

export type SheetInput = { file: Blob; rotation: Rotation };

/** Tek A4 PDF üretir. `inputs` uzunluğu mode ile uyumlu olmalı (two → 2, one → 1). */
export async function buildIdSheetPdf(
  kind: CardKind,
  mode: SheetMode,
  inputs: SheetInput[],
  watermark?: WatermarkOpts,
  aligns: SheetAligns = DEFAULT_ALIGNS,
  look: CardLook = "color",
): Promise<Uint8Array> {
  const { PDFDocument, PrintScaling, rgb } = await import("pdf-lib");
  const { page, cards } = layoutSheet(kind, mode, aligns);
  const pdf = await PDFDocument.create();
  // Yazdırma penceresi «sayfaya sığdır» yapıp belgeyi küçültmesin.
  pdf.catalog.getOrCreateViewerPreferences().setPrintScaling(PrintScaling.None);
  const pg = pdf.addPage([page.w, page.h]);
  for (let i = 0; i < cards.length; i++) {
    const inp = inputs[i];
    if (!inp) continue;
    const jpg = await pdf.embedJpg(await renderCardJpeg(inp.file, kind, inp.rotation, watermark, look));
    const r = cards[i]!;
    pg.drawImage(jpg, { x: r.x, y: page.h - r.y - r.h, width: r.w, height: r.h });
    pg.drawRectangle({ x: r.x, y: page.h - r.y - r.h, width: r.w, height: r.h, borderColor: rgb(0.6, 0.6, 0.6), borderWidth: 0.5 });
  }
  return pdf.save();
}
