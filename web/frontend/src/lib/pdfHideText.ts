/**
 * PDF Düzenle önizlemesi: sayfayı, düzenlenen satırların HARFLERİ OLMADAN çizer.
 *
 * İndirilen PDF'te yalnız harfler silinir; önizleme de aynısını yapsın (düz renkli kapak tablo
 * çizgilerini ve altı çizgileri kapatıp "silinmiş" gibi gösteriyordu). pdf.js harfleri `fillText`
 * ile çizer; hedef satırın taban çizgisine denk gelen çağrılar atlanır.
 */
import type { PDFPageProxy } from "pdfjs-dist";

export type HiddenLine = {
  id: string;
  /** Yerel düzlemde (yazının yatay olduğu) kutu kenarları ve taban çizgisi, punto. */
  x0: number; x1: number; by: number; size: number;
  angle?: number;
};

/** Dönüş: harfleri gerçekten atlanan satırlar (atlanamayanlarda eski kapak kullanılır). */
export async function renderHidingText(
  page: PDFPageProxy,
  canvas: HTMLCanvasElement,
  scale: number,
  rotation: number,
  lines: HiddenLine[],
): Promise<Set<string>> {
  const viewport = page.getViewport({ scale, rotation });
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext("2d");
  const hidden = new Set<string>();
  if (!ctx) return hidden;
  if (lines.length) {
    const cx = viewport.width / scale / 2, cy = viewport.height / scale / 2;
    const hit = (x: number, y: number): boolean => {
      const p = ctx.getTransform().transformPoint({ x, y });
      const px = p.x / scale, py = p.y / scale;
      for (const l of lines) {
        const r = (-(l.angle ?? 0) * Math.PI) / 180;
        const lx = l.angle ? cx + (px - cx) * Math.cos(r) - (py - cy) * Math.sin(r) : px;
        const ly = l.angle ? cy + (px - cx) * Math.sin(r) + (py - cy) * Math.cos(r) : py;
        if (Math.abs(ly - l.by) <= 0.25 * l.size && lx >= l.x0 - 1 && lx < l.x1 - 0.3) {
          hidden.add(l.id);
          return true;
        }
      }
      return false;
    };
    const fill = ctx.fillText.bind(ctx), stroke = ctx.strokeText.bind(ctx);
    ctx.fillText = (t: string, x: number, y: number, w?: number) => { if (!hit(x, y)) fill(t, x, y, w); };
    ctx.strokeText = (t: string, x: number, y: number, w?: number) => { if (!hit(x, y)) stroke(t, x, y, w); };
  }
  await page.render({ canvasContext: ctx, viewport }).promise;
  return hidden;
}
