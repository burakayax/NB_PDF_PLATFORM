import { useState } from "react";
import { Grid3x3, RectangleVertical } from "lucide-react";
import { zipSync } from "fflate";
import type { Language } from "../../../i18n/landing";
import { baseName } from "../../../lib/imageEdit";
import { canvasToBlob, drawFit, fileToCanvas, makeCanvas } from "../../../lib/imageOps";
import { PhotoToolShell } from "./PhotoToolShell";
import { PhotoPreview } from "./photoStage";
import { Chips, LiveCanvas, ShapeIcon } from "./fields";

const PIECE = [
  { id: "1:1", w: 1080, h: 1080 },
  { id: "4:5", w: 1080, h: 1350 },
  { id: "3:4", w: 1080, h: 1440 },
] as const;

/** PANORAMA BÖLÜCÜ — geniş fotoğrafı Instagram kaydırmalı gönderi için eşit parçalara böler (ZIP). */
export function PanoramaSplitTool({ language }: { language: Language }) {
  const tr = language === "tr";
  const [parts, setParts] = useState(3);
  const [piece, setPiece] = useState<(typeof PIECE)[number]["id"]>("4:5");
  const p = PIECE.find((x) => x.id === piece)!;

  return (
    <PhotoToolShell
      toolId="instagram-fotograf-bolme"
      language={language}
      hidePreview
      runLabel={{ tr: "Parçalara böl", en: "Split into pieces" }}
      busyLabel={{ tr: "Bölünüyor…", en: "Splitting…" }}
      run={async (file) => {
        const src = await fileToCanvas(file!, 8000);
        const W = p.w * parts, H = p.h;
        const { c: full, ctx } = makeCanvas(W, H);
        drawFit(ctx, src, src.width, src.height, 0, 0, W, H, "cover");
        const entries: Record<string, Uint8Array> = {};
        for (let i = 0; i < parts; i++) {
          const { c, ctx: g } = makeCanvas(p.w, p.h);
          g.drawImage(full, i * p.w, 0, p.w, p.h, 0, 0, p.w, p.h);
          const blob = await canvasToBlob(c, "image/jpeg", 0.93);
          entries[`${baseName(file!.name)}-${i + 1}.jpg`] = new Uint8Array(await blob.arrayBuffer());
        }
        return { blob: new Blob([zipSync(entries, { level: 0 }) as BlobPart], { type: "application/zip" }), filename: `${baseName(file!.name)}-parcalar.zip`, note: tr ? `${parts} parça · ${p.w}×${p.h}` : `${parts} pieces · ${p.w}×${p.h}` };
      }}
    >
      {(ctx) => (
        <>
          <Chips icon={Grid3x3} label={tr ? "Fotoğraf kaç parçaya bölünsün?" : "How many pieces?"} value={parts} onChange={setParts} options={[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => ({ id: n, text: tr ? `${n} parça` : `${n} pieces` }))} hint={tr ? "Her parça, kaydırınca görünen bir sayfa olur." : "Each piece is one swipe."} />
          <Chips icon={RectangleVertical} label={tr ? "Her parça hangi şekilde olsun?" : "What shape is each piece?"} value={piece} onChange={setPiece} options={PIECE.map((x) => ({ id: x.id, text: x.w === x.h ? (tr ? "Kare" : "Square") : tr ? `Dikey ${x.id}` : `Portrait ${x.id}`, hint: `${x.w} × ${x.h}`, visual: <ShapeIcon w={x.w} h={x.h} /> }))} hint={tr ? "Telefonda en büyük 4:5 görünür." : "4:5 looks biggest on phones."} />
          {ctx.previewUrl && (
            <PhotoPreview>
            <div className="field field--full">
              <span>{tr ? "Kesim çizgileri" : "Cut lines"}</span>
              <LiveCanvas url={ctx.previewUrl} maxSide={720} draw={(c, w, h, img) => {
                const W = (p.w * parts) / p.h, k = Math.min(720 / W, 360);
                c.canvas.width = Math.round(k * W); c.canvas.height = Math.round(k);
                void w; void h;
                drawFit(c, img, img.naturalWidth, img.naturalHeight, 0, 0, c.canvas.width, c.canvas.height, "cover");
                c.strokeStyle = "rgba(34,211,238,.95)"; c.lineWidth = 2; c.setLineDash([6, 4]);
                for (let i = 1; i < parts; i++) { const x = (c.canvas.width * i) / parts; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, c.canvas.height); c.stroke(); }
              }} />
              <span className="field-hint">{tr ? "Fotoğraf parçalara tam sığsın diye kenarlarından bir miktar kesilebilir." : "A little of the edges may be cut so the pieces fit."}</span>
            </div>
            </PhotoPreview>
          )}
        </>
      )}
    </PhotoToolShell>
  );
}
