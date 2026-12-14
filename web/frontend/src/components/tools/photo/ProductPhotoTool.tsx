import { ToolText } from "../../common/ToolName";
import { RectangleHorizontal, Scaling } from "lucide-react";
import { useState } from "react";
import type { Language } from "../../../i18n/landing";
import { baseName } from "../../../lib/imageEdit";
import { canvasToBlob, drawFit, fileToCanvas, makeCanvas } from "../../../lib/imageOps";
import { PhotoToolShell } from "./PhotoToolShell";
import { Chips, ColorField, Slider, Warn } from "./fields";

/**
 * Kenardan başlayarak, kenar rengine yakın pikselleri `bg` yapar (düz/stüdyo zeminler için).
 * Karmaşık zeminde (kenar renkleri çok değişkense) güvenli çıkış: değişiklik yapmaz → false döner.
 */
export function whitenFlatBackground(c: HTMLCanvasElement, tol: number, bg: [number, number, number]): boolean {
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  const w = c.width, h = c.height;
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const edge: number[] = [];
  for (let x = 0; x < w; x += Math.max(1, Math.floor(w / 60))) { edge.push(x, (h - 1) * w + x); }
  for (let y = 0; y < h; y += Math.max(1, Math.floor(h / 60))) { edge.push(y * w, y * w + w - 1); }
  let r = 0, g = 0, b = 0;
  for (const p of edge) { r += d[p * 4]!; g += d[p * 4 + 1]!; b += d[p * 4 + 2]!; }
  r /= edge.length; g /= edge.length; b /= edge.length;
  let spread = 0;
  for (const p of edge) spread += Math.abs(d[p * 4]! - r) + Math.abs(d[p * 4 + 1]! - g) + Math.abs(d[p * 4 + 2]! - b);
  if (spread / edge.length > 90) return false; // zemin düz değil
  const lim = tol * tol * 3;
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  const near = (p: number) => { const dr = d[p * 4]! - r, dg = d[p * 4 + 1]! - g, db = d[p * 4 + 2]! - b; return dr * dr + dg * dg + db * db <= lim; };
  const push = (p: number) => { if (!seen[p] && near(p)) { seen[p] = 1; stack.push(p); } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (stack.length) {
    const p = stack.pop()!;
    const x = p % w, y = (p / w) | 0;
    if (x > 0) push(p - 1); if (x < w - 1) push(p + 1); if (y > 0) push(p - w); if (y < h - 1) push(p + w);
  }
  for (let p = 0; p < seen.length; p++) {
    if (seen[p]) { d[p * 4] = bg[0]; d[p * 4 + 1] = bg[1]; d[p * 4 + 2] = bg[2]; }
  }
  // Kenar yumuşatma: dolgunun hemen yanındaki pikselleri zemine biraz yaklaştır.
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const p = y * w + x;
    if (seen[p]) continue;
    if (seen[p - 1] || seen[p + 1] || seen[p - w] || seen[p + w]) {
      for (let k = 0; k < 3; k++) d[p * 4 + k] = Math.round(d[p * 4 + k]! * 0.6 + [r, g, b][k]! * 0 + bg[k]! * 0.4);
    }
  }
  ctx.putImageData(img, 0, 0);
  return true;
}

const hexToRgb = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

/** ÜRÜN FOTOĞRAFI HAZIRLA — düz zemini beyaz yapar, ürünü kare tuvale ortalar. Toplu çalışır (ZIP). */
export function ProductPhotoTool({ language }: { language: Language }) {
  const tr = language === "tr";
  const [side, setSide] = useState(1500);
  const [customSide, setCustomSide] = useState(1800);
  const [margin, setMargin] = useState(8);
  const [clean, setClean] = useState(true);
  const [tol, setTol] = useState(28);
  const [bg, setBg] = useState("#ffffff");
  const [square, setSquare] = useState(true);

  return (
    <PhotoToolShell
      toolId="urun-fotografi-hazirlama"
      language={language}
      multiple
      hidePreview
      note={{ tr: "Düz (stüdyo/kâğıt) zeminli ürün fotoğrafları · çok sayıda ekleyebilirsiniz", en: "Product photos on a plain (studio/paper) background · add many" }}
      runLabel={{ tr: "Ürün fotoğrafı hazırla", en: "Prepare product photo" }}
      busyLabel={{ tr: "Hazırlanıyor…", en: "Preparing…" }}
      run={async (file) => {
        const src = await fileToCanvas(file!, 4000);
        let ok = true;
        if (clean) ok = whitenFlatBackground(src, tol, hexToRgb(bg));
        const sd = side === 0 ? Math.min(6000, Math.max(200, Math.round(customSide) || 200)) : side;
        const W = square ? sd : src.width, H = square ? sd : src.height;
        const { c, ctx } = makeCanvas(W, H);
        ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
        const m = (Math.min(W, H) * margin) / 100;
        drawFit(ctx, src, src.width, src.height, m, m, W - 2 * m, H - 2 * m, "contain");
        return { blob: await canvasToBlob(c, "image/jpeg", 0.93, bg), filename: `${baseName(file!.name)}-urun.jpg`, note: ok ? `${W} × ${H} px` : tr ? `${W} × ${H} px · zemin düz olmadığı için temizlenmedi` : `${W} × ${H} px · background not plain, left as is` };
      }}
    >
      {() => (
        <>
          <Chips icon={RectangleHorizontal} label={tr ? "Ürün fotoğrafı hangi şekilde olsun?" : "What shape should it be?"} value={square ? "sq" : "orig"} onChange={(v) => setSquare(v === "sq")} options={[{ id: "sq", text: tr ? "Kare" : "Square", hint: tr ? "Satış sitelerinin çoğu bunu ister" : "Most marketplaces ask for this" }, { id: "orig", text: tr ? "Olduğu gibi" : "As it is", hint: tr ? "Fotoğrafın kendi şekli kalır" : "Keeps the photo shape" }]} />
          {square && <Chips icon={Scaling} label={tr ? "Kare ne büyüklükte olsun?" : "How big should the square be?"} value={side} onChange={setSide} options={[...[1000, 1200, 1500, 2000].map((n) => ({ id: n, text: `${n} × ${n}` })), { id: 0, text: tr ? "Başka bir ölçü" : "Another size" }]} />}
          {square && side === 0 && <label className="field field--full"><span>{tr ? "Kare kenarı (piksel)" : "Square side (pixels)"}</span><input type="number" min={200} max={6000} value={customSide} onChange={(e) => setCustomSide(Number(e.target.value))} /></label>}
          {square && <Warn>{tr ? "Pazaryerleri farklı ölçü ister; bu rakamlar yaygın kullanıma dayanır. Satış yaptığınız sitenin güncel şartını kontrol edin." : "Marketplaces differ; these numbers reflect common use. Check your sales site's current requirement."}</Warn>}
          <div className="field--full grid gap-4 sm:grid-cols-2">
            <Slider label={tr ? "Ürünün etrafında ne kadar boşluk kalsın?" : "Space around the product?"} value={margin} min={0} max={25} unit="%" onChange={setMargin} />
            <ColorField label={tr ? "Zemin rengi" : "Background colour"} value={bg} onChange={setBg} />
          </div>
          <div className="field--full">
            <label className="flex items-center gap-2 text-[13px] text-nb-muted"><input type="checkbox" checked={clean} onChange={(e) => setClean(e.target.checked)} style={{ width: "1rem" }} />{tr ? "Düz arka planı sil (tek renk duvar ya da kâğıt önünde çekildiyse)" : "Remove a plain background (single-colour wall or paper)"}</label>
            {clean && <div className="mt-3"><Slider label={tr ? "Silme ne kadar güçlü olsun?" : "How strong should removal be?"} value={tol} min={8} max={70} onChange={setTol} hint={<ToolText text={tr ? "Ürünün bir kısmı da siliniyorsa azaltın, arka plan kalıyorsa artırın. Desenli arka planlarda «AI Fotoğraf Stüdyosu» daha iyi sonuç verir." : "Lower it if the product is eaten, raise it if background stays. For busy backgrounds the «AI Photo Studio» is better."} />} /></div>}
          </div>
        </>
      )}
    </PhotoToolShell>
  );
}
