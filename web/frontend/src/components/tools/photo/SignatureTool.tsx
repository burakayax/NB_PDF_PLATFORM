import { useState } from "react";
import { PenLine } from "lucide-react";
import type { Language } from "../../../i18n/landing";
import { baseName } from "../../../lib/imageEdit";
import { canvasToBlob, fileToCanvas, makeCanvas } from "../../../lib/imageOps";
import { PhotoToolShell } from "./PhotoToolShell";
import { PhotoPreview } from "./photoStage";
import { Chips, LiveCanvas, Slider } from "./fields";

/** Beyaz kâğıttaki imzayı şeffaf zeminli hâle getirir; mürekkep rengi seçilebilir; kenar boşluğu kırpılır. */
function extractSignature(src: HTMLCanvasElement, threshold: number, ink: "keep" | "black" | "blue"): HTMLCanvasElement {
  const { c, ctx } = makeCanvas(src.width, src.height);
  ctx.drawImage(src, 0, 0);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  let minX = c.width, minY = c.height, maxX = 0, maxY = 0;
  const soft = 40;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
    const i = (y * c.width + x) * 4;
    const lum = 0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!;
    const a = Math.max(0, Math.min(1, (threshold - lum) / soft + 0.5));
    if (ink === "black") { d[i] = d[i + 1] = d[i + 2] = 10; }
    else if (ink === "blue") { d[i] = 10; d[i + 1] = 40; d[i + 2] = 160; }
    d[i + 3] = Math.round(a * 255);
    if (a > 0.3) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
  }
  ctx.putImageData(img, 0, 0);
  if (maxX <= minX || maxY <= minY) return c;
  const pad = Math.round(Math.max(c.width, c.height) * 0.01);
  const x0 = Math.max(0, minX - pad), y0 = Math.max(0, minY - pad), w = Math.min(c.width - x0, maxX - minX + 2 * pad), h = Math.min(c.height - y0, maxY - minY + 2 * pad);
  const { c: out, ctx: o } = makeCanvas(w, h);
  o.drawImage(c, x0, y0, w, h, 0, 0, w, h);
  return out;
}

/** İMZAYI ŞEFFAF YAP — kâğıda atılmış imzanın fotoğrafını, belgelere yerleştirilebilir şeffaf PNG'ye çevirir. */
export function SignatureTool({ language }: { language: Language }) {
  const tr = language === "tr";
  const [thr, setThr] = useState(170);
  const [ink, setInk] = useState<"keep" | "black" | "blue">("keep");

  return (
    <PhotoToolShell
      toolId="seffaf-imza-yapma"
      language={language}
      hidePreview
      note={{ tr: "Beyaz kâğıda, siyah/mavi kalemle atılmış imza fotoğrafı", en: "A photo of a signature on white paper in dark/blue ink" }}
      runLabel={{ tr: "Şeffaf imzayı oluştur", en: "Create transparent signature" }}
      busyLabel={{ tr: "Oluşturuluyor…", en: "Creating…" }}
      run={async (file) => {
        const out = extractSignature(await fileToCanvas(file!, 2400), thr, ink);
        return { blob: await canvasToBlob(out, "image/png", 1), filename: `${baseName(file!.name)}-imza.png`, note: `${out.width} × ${out.height} px · ${tr ? "şeffaf" : "transparent"}` };
      }}
    >
      {(ctx) => (
        <>
          {ctx.previewUrl && (
            <PhotoPreview>
            <div className="field field--full">
              <span>{tr ? "Önizleme (kareli görünen yerler boştur, arkası görünür)" : "Preview (checkered areas are see-through)"}</span>
              <div style={{ backgroundImage: "linear-gradient(45deg,#2a3142 25%,transparent 25%),linear-gradient(-45deg,#2a3142 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#2a3142 75%),linear-gradient(-45deg,transparent 75%,#2a3142 75%)", backgroundSize: "16px 16px", backgroundPosition: "0 0,0 8px,8px -8px,-8px 0", backgroundColor: "#3b4358" }} className="rounded-xl">
                <LiveCanvas url={ctx.previewUrl} maxSide={700} draw={(c, w, h, img) => {
                  const t = document.createElement("canvas"); t.width = w; t.height = h;
                  t.getContext("2d")!.drawImage(img, 0, 0, w, h);
                  const o = extractSignature(t, thr, ink);
                  c.canvas.width = o.width; c.canvas.height = o.height; c.clearRect(0, 0, o.width, o.height); c.drawImage(o, 0, 0);
                }} />
              </div>
            </div>
            </PhotoPreview>
          )}
          <div className="field--full"><Slider label={tr ? "Kâğıt ne kadar güçlü silinsin?" : "How strongly to remove the paper?"} value={thr} min={80} max={235} onChange={setThr} hint={tr ? "İmzanın bir kısmı kayboluyorsa sağa, kâğıdın lekeleri kalıyorsa sola çekin." : "Raise if the signature is faint; lower if paper marks remain."} /></div>
          <Chips icon={PenLine} label={tr ? "Mürekkep rengi" : "Ink colour"} value={ink} onChange={setInk} options={[{ id: "keep", text: tr ? "Kaleminizin rengi" : "Your pen colour" }, { id: "black", text: tr ? "Siyah" : "Black" }, { id: "blue", text: tr ? "Mavi" : "Blue" }]} />
        </>
      )}
    </PhotoToolShell>
  );
}
