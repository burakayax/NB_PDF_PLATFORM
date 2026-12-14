/** Kare üzerine çizim yardımcıları (ön izleme ve dışa aktarma AYNI kodu kullanır). */
export type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export type Source = CanvasImageSource;

let small: OffscreenCanvas | HTMLCanvasElement | null = null;
const scratch = (w: number, h: number) => {
  small ??= typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(w, h) : document.createElement("canvas");
  small.width = w;
  small.height = h;
  return small.getContext("2d") as Ctx;
};

/**
 * Bölgeyi bulanıklaştırır ya da mozaikler. `ctx.filter` her tarayıcıda olmadığı için küçültüp
 * büyütme kullanılır (Safari dahil çalışır).
 */
export function obscure(ctx: Ctx, canvas: Source, x: number, y: number, w: number, h: number, mode: "blur" | "pixel" | "black", strength = 3) {
  if (w < 1 || h < 1) return;
  if (mode === "black") {
    ctx.fillStyle = "#000";
    ctx.fillRect(x, y, w, h);
    return;
  }
  const cell = Math.max(4, Math.round((Math.min(w, h) / 24) * strength));
  const sw = Math.max(1, Math.round(w / cell));
  const sh = Math.max(1, Math.round(h / cell));
  const s = scratch(sw, sh);
  s.imageSmoothingEnabled = true;
  s.drawImage(canvas, x, y, w, h, 0, 0, sw, sh);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.imageSmoothingEnabled = mode === "blur";
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(small!, 0, 0, sw, sh, x, y, w, h);
  if (mode === "blur") {
    // İkinci geçiş: kare basamakları yumuşatır.
    for (const [dx, dy] of [[cell / 3, 0], [-cell / 3, 0], [0, cell / 3], [0, -cell / 3]] as const) {
      ctx.globalAlpha = 0.25;
      ctx.drawImage(small!, 0, 0, sw, sh, x + dx, y + dy, w, h);
    }
  }
  ctx.restore();
}

export type TextStyle = { at?: { x: number; y: number } | null; size: number; color: string; box: boolean; bold?: boolean };

export function wrapLines(ctx: Ctx, text: string, maxWidth: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > maxWidth) {
        out.push(line);
        line = word;
      } else line = next;
    }
    out.push(line);
  }
  return out;
}

/** Yazıyı konumuna göre çizer (koyu kontur ya da arka kutu ile her zeminde okunur). */
export function drawText(ctx: Ctx, text: string, W: number, H: number, pos: string, style: TextStyle) {
  if (!text.trim()) return;
  const size = Math.max(10, Math.round(style.size));
  ctx.save();
  ctx.font = `${style.bold === false ? 500 : 700} ${size}px system-ui, "Segoe UI", Roboto, Arial, sans-serif`;
  ctx.textBaseline = "middle";
  const pad = Math.round(Math.min(W, H) * 0.04);
  const lines = wrapLines(ctx, text.trim(), W - pad * 2);
  const lh = size * 1.25;
  const total = lh * lines.length;
  // `at` verilirse yazı o noktaya ortalanır (önizlemede sürükleyerek konum).
  const at = style.at;
  const widest = Math.max(...lines.map((l) => ctx.measureText(l).width)) + size * 0.7;
  const clampTo = (v: number, half: number, max: number) => Math.min(Math.max(v, half), Math.max(half, max - half));
  const top = at ? clampTo(at.y * H, total / 2, H) - total / 2 : pos[0] === "t" ? pad : pos[0] === "b" ? H - total - pad : (H - total) / 2;
  const align = at ? "center" : pos[1] === "l" ? "left" : pos[1] === "r" ? "right" : "center";
  ctx.textAlign = align;
  const x = at ? clampTo(at.x * W, widest / 2, W) : align === "left" ? pad : align === "right" ? W - pad : W / 2;
  lines.forEach((line, i) => {
    const cy = top + lh * i + lh / 2;
    if (style.box) {
      const w = ctx.measureText(line).width + size * 0.7;
      const bx = align === "left" ? x - size * 0.35 : align === "right" ? x - w + size * 0.35 : x - w / 2;
      ctx.fillStyle = "rgba(0,0,0,0.62)";
      ctx.fillRect(bx, cy - lh / 2, w, lh);
    } else {
      ctx.lineJoin = "round";
      ctx.lineWidth = Math.max(2, size * 0.14);
      ctx.strokeStyle = "rgba(0,0,0,0.75)";
      ctx.strokeText(line, x, cy);
    }
    ctx.fillStyle = style.color;
    ctx.fillText(line, x, cy);
  });
  ctx.restore();
}

export type Look = { brightness: number; contrast: number; saturation: number; preset: "none" | "bw" | "sepia" | "warm" | "cool" | "vivid" };

const PRESET_FILTER: Record<Look["preset"], string> = {
  none: "",
  bw: "grayscale(1)",
  sepia: "sepia(0.85)",
  warm: "sepia(0.25) saturate(1.15)",
  cool: "hue-rotate(12deg) saturate(0.92)",
  vivid: "saturate(1.45) contrast(1.1)",
};

export const lookFilter = (l: Look) => `brightness(${l.brightness}%) contrast(${l.contrast}%) saturate(${l.saturation}%) ${PRESET_FILTER[l.preset]}`.trim();

export const canFilter = () => {
  const c = typeof CanvasRenderingContext2D !== "undefined" ? CanvasRenderingContext2D.prototype : null;
  return !!c && "filter" in c;
};

/** `ctx.filter` olmayan tarayıcılar (Safari) için piksel piksel aynı ayar. */
export function applyLookPixels(ctx: Ctx, W: number, H: number, l: Look) {
  const img = ctx.getImageData(0, 0, W, H);
  const d = img.data;
  const b = l.brightness / 100;
  const k = l.contrast / 100;
  let s = l.saturation / 100;
  if (l.preset === "vivid") s *= 1.45;
  if (l.preset === "bw") s = 0;
  const sep = l.preset === "sepia" ? 0.85 : l.preset === "warm" ? 0.25 : 0;
  for (let i = 0; i < d.length; i += 4) {
    let r = (d[i]! * b - 127.5) * k + 127.5;
    let g = (d[i + 1]! * b - 127.5) * k + 127.5;
    let bl = (d[i + 2]! * b - 127.5) * k + 127.5;
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * bl;
    r = y + (r - y) * s;
    g = y + (g - y) * s;
    bl = y + (bl - y) * s;
    if (sep) {
      r += (0.393 * r + 0.769 * g + 0.189 * bl - r) * sep;
      g += (0.349 * r + 0.686 * g + 0.168 * bl - g) * sep;
      bl += (0.272 * r + 0.534 * g + 0.131 * bl - bl) * sep;
    }
    if (l.preset === "cool") bl *= 1.08;
    d[i] = r;
    d[i + 1] = g;
    d[i + 2] = bl;
  }
  ctx.putImageData(img, 0, 0);
}
