import { useState } from "react";
import { Scaling } from "lucide-react";
import type { Language } from "../../../i18n/landing";
import { baseName } from "../../../lib/imageEdit";
import { canvasToBlob, fileToCanvas, makeCanvas } from "../../../lib/imageOps";
import { PhotoToolShell } from "./PhotoToolShell";
import { PhotoPreview } from "./photoStage";
import { Chips, ColorField, LiveCanvas, Slider } from "./fields";

function paintCircle(ctx: CanvasRenderingContext2D, size: number, src: CanvasImageSource, sw: number, sh: number, zoom: number, px: number, py: number, ring: number, ringColor: string) {
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
  ctx.clip();
  const k = (Math.max(size / sw, size / sh)) * zoom;
  const w = sw * k, h = sh * k;
  const x = (size - w) * (0.5 + px / 200), y = (size - h) * (0.5 + py / 200);
  ctx.drawImage(src, x, y, w, h);
  ctx.restore();
  if (ring) {
    ctx.lineWidth = ring;
    ctx.strokeStyle = ringColor;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, size / 2 - ring / 2, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/** PROFİL FOTOĞRAFI YUVARLAK KIRP — yakınlaştır, kaydır, şeffaf zeminli yuvarlak PNG al. */
export function ProfileCircleTool({ language }: { language: Language }) {
  const tr = language === "tr";
  const [zoom, setZoom] = useState(1);
  const [px, setPx] = useState(0);
  const [py, setPy] = useState(0);
  const [size, setSize] = useState(800);
  const [ring, setRing] = useState(0);
  const [ringColor, setRingColor] = useState("#ffffff");

  return (
    <PhotoToolShell
      toolId="fotografi-yuvarlak-yapma"
      language={language}
      hidePreview
      runLabel={{ tr: "Yuvarlak kırp", en: "Crop to circle" }}
      busyLabel={{ tr: "Hazırlanıyor…", en: "Preparing…" }}
      run={async (file) => {
        const src = await fileToCanvas(file!, 4000);
        const { c, ctx } = makeCanvas(size, size);
        paintCircle(ctx, size, src, src.width, src.height, zoom, px, py, (ring / 100) * size, ringColor);
        return { blob: await canvasToBlob(c, "image/png", 1), filename: `${baseName(file!.name)}-profil.png`, note: `${size} × ${size} px · ${tr ? "şeffaf zemin" : "transparent"}` };
      }}
    >
      {(ctx) => (
        <>
          {ctx.previewUrl && (
            <PhotoPreview>
            <div className="field field--full">
              <span>{tr ? "Önizleme" : "Preview"}</span>
              <LiveCanvas url={ctx.previewUrl} maxSide={360} draw={(c, _w, _h, img) => {
                c.canvas.width = 360; c.canvas.height = 360;
                paintCircle(c, 360, img, img.naturalWidth, img.naturalHeight, zoom, px, py, (ring / 100) * 360, ringColor);
              }} />
            </div>
            </PhotoPreview>
          )}
          <div className="field--full grid gap-4 sm:grid-cols-2">
            <Slider label={tr ? "Yakınlaştır" : "Zoom"} value={zoom} min={1} max={4} step={0.05} onChange={setZoom} unit="×" />
            <Slider label={tr ? "Sağa–sola kaydır" : "Move left–right"} value={px} min={-100} max={100} onChange={setPx} />
            <Slider label={tr ? "Yukarı–aşağı kaydır" : "Move up–down"} value={py} min={-100} max={100} onChange={setPy} />
            <Slider label={tr ? "Dairenin etrafına renkli halka (0 = halka yok)" : "Coloured ring (0 = none)"} value={ring} min={0} max={8} unit="%" onChange={setRing} />
            {ring > 0 && <ColorField label={tr ? "Halka rengi" : "Ring colour"} value={ringColor} onChange={setRingColor} />}
          </div>
          <Chips icon={Scaling} label={tr ? "Profil resmi ne büyüklükte olsun?" : "How big should it be?"} value={size} onChange={setSize} options={[{ id: 400, text: tr ? "Küçük" : "Small", hint: "400 × 400" }, { id: 800, text: tr ? "Orta" : "Medium", hint: tr ? "800 × 800 · çoğu site için yeter" : "800 × 800 · enough for most sites" }, { id: 1200, text: tr ? "Büyük" : "Large", hint: "1200 × 1200" }]} />
        </>
      )}
    </PhotoToolShell>
  );
}
