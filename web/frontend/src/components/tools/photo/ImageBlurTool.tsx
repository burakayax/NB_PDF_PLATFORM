import { useRef, useState } from "react";
import { Undo2, EyeOff } from "lucide-react";
import type { Language } from "../../../i18n/landing";
import { baseName, resolveOutFormat } from "../../../lib/imageEdit";
import { canvasToBlob, fileToCanvas, obscureRegion, type ObscureMode, type Region } from "../../../lib/imageOps";
import { extForFormat } from "../../../lib/imageCompress";
import { PhotoToolShell } from "./PhotoToolShell";
import { PhotoPreview } from "./photoStage";
import { Chips, LiveCanvas, Slider } from "./fields";

/** BULANIKLAŞTIR / SANSÜRLE — fotoğrafın üstünde dikdörtgen çizin; yüz, plaka, kimlik no gizlensin. */
export function ImageBlurTool({ language }: { language: Language }) {
  const tr = language === "tr";
  const [regions, setRegions] = useState<Region[]>([]); // kaynak piksel koordinatı
  const [mode, setMode] = useState<ObscureMode>("pixelate");
  const [strength, setStrength] = useState(18);
  const [src, setSrc] = useState<{ w: number; h: number } | null>(null);
  const [draft, setDraft] = useState<Region | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);

  const toSrc = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.min(src!.w, Math.max(0, ((e.clientX - r.left) / r.width) * src!.w)),
      y: Math.min(src!.h, Math.max(0, ((e.clientY - r.top) / r.height) * src!.h)),
    };
  };
  const norm = (a: { x: number; y: number }, b: { x: number; y: number }): Region => ({
    x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y),
  });

  return (
    <PhotoToolShell
      toolId="fotograf-bulaniklastirma"
      language={language}
      hidePreview
      onFileChange={(_f, d) => { setSrc(d); setRegions([]); }}
      runLabel={{ tr: "Gizle ve kaydet", en: "Hide and save" }}
      busyLabel={{ tr: "İşleniyor…", en: "Processing…" }}
      run={async (file) => {
        if (!regions.length) throw new Error(tr ? "user:Önce fotoğraf üzerinde gizlenecek bir alan çizin." : "user:Draw at least one area to hide first.");
        const c = await fileToCanvas(file!);
        const k = Math.max(1, Math.min(c.width, c.height) / 720);
        for (const r of regions) obscureRegion(c.getContext("2d")!, r, mode, strength * k);
        const fmt = resolveOutFormat("auto", file!);
        const blob = await canvasToBlob(c, fmt, 0.95);
        return { blob, filename: `${baseName(file!.name)}-gizli.${extForFormat(fmt)}`, note: tr ? `${regions.length} alan gizlendi` : `${regions.length} area(s) hidden` };
      }}
    >
      {(ctx) => (
        <>
          <Chips icon={EyeOff}
            label={tr ? "Nasıl gizlensin?" : "How to hide?"}
            value={mode}
            onChange={setMode}
            options={[
              { id: "pixelate", text: tr ? "Mozaik" : "Pixelate", hint: tr ? "İri karelere böler" : "Breaks into big squares" },
              { id: "blur", text: tr ? "Bulanık" : "Blur", hint: tr ? "Buzlu cam gibi görünür" : "Looks like frosted glass" },
              { id: "box", text: tr ? "Siyah kutu" : "Black box", hint: tr ? "Tamamen kapatır; en güvenlisi" : "Covers fully; the safest" },
            ]}
            hint={tr ? "Plaka, kimlik numarası ve yüz için siyah kutu ya da iri mozaik önerilir." : "For plates, ID numbers and faces, a black box or coarse mosaic is recommended."}
          />
          {mode !== "box" && <div className="field--full"><Slider label={tr ? "Ne kadar kapansın?" : "How strongly?"} value={strength} min={8} max={48} onChange={setStrength} /></div>}
          <PhotoPreview>
          <div className="field field--full">
            <span>{tr ? "Gizlenecek yerleri fotoğraf üzerinde sürükleyerek çizin" : "Drag on the photo to draw the areas to hide"}</span>
            {ctx.previewUrl && src && (
              <LiveCanvas
                url={ctx.previewUrl}
                draw={(c, w, h, img) => {
                  c.drawImage(img, 0, 0, w, h);
                  const s = w / src.w;
                  const k = Math.max(1, Math.min(w, h) / 720);
                  const all = draft ? [...regions, draft] : regions;
                  for (const r of all) obscureRegion(c, { x: r.x * s, y: r.y * s, w: r.w * s, h: r.h * s }, mode, strength * k);
                  c.strokeStyle = "rgba(34,211,238,.9)";
                  c.lineWidth = 1.5;
                  for (const r of all) c.strokeRect(r.x * s, r.y * s, r.w * s, r.h * s);
                }}
              >
                <div
                  className="absolute inset-0 cursor-crosshair touch-none"
                  onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); start.current = toSrc(e); }}
                  onPointerMove={(e) => { if (start.current) setDraft(norm(start.current, toSrc(e))); }}
                  onPointerUp={(e) => {
                    if (start.current) {
                      const r = norm(start.current, toSrc(e));
                      if (r.w > 4 && r.h > 4) setRegions((a) => [...a, r]);
                    }
                    start.current = null; setDraft(null);
                  }}
                />
              </LiveCanvas>
            )}
            <div className="flex items-center gap-3">
              <button type="button" disabled={!regions.length} onClick={() => setRegions((a) => a.slice(0, -1))} className="ph-btn disabled:opacity-40">
                <Undo2 className="h-3.5 w-3.5" /> {tr ? "Sonuncuyu geri al" : "Undo last"}
              </button>
              <span className="field-hint">{tr ? `${regions.length} alan` : `${regions.length} area(s)`}</span>
            </div>
          </div>
          </PhotoPreview>
        </>
      )}
    </PhotoToolShell>
  );
}
