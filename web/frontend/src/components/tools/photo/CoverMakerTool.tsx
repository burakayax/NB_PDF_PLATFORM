import { useState } from "react";
import { MonitorSmartphone } from "lucide-react";
import type { Language } from "../../../i18n/landing";
import { canvasToBlob, drawFit, drawTextOverlay, fileToCanvas, makeCanvas, type TextOverlay } from "../../../lib/imageOps";
import { PhotoToolShell } from "./PhotoToolShell";
import { PhotoPreview } from "./photoStage";
import { Chips, ColorField, LiveCanvas, ShapeIcon, Slider } from "./fields";

const COVERS = [
  { id: "yt", tr: "YouTube küçük resmi", en: "YouTube thumbnail", w: 3840, h: 2160 },
  { id: "ig", tr: "Instagram kare", en: "Instagram square", w: 1080, h: 1080 },
  { id: "ig45", tr: "Instagram dikey 4:5", en: "Instagram portrait 4:5", w: 1080, h: 1350 },
  { id: "story", tr: "Hikâye / Reels", en: "Story / Reels", w: 1080, h: 1920 },
  { id: "pin", tr: "Pinterest", en: "Pinterest", w: 1000, h: 1500 },
  { id: "fb", tr: "Facebook / blog paylaşımı", en: "Facebook / blog share", w: 1200, h: 630 },
  { id: "x", tr: "X başlık", en: "X header", w: 1500, h: 500 },
  { id: "li", tr: "LinkedIn profil kapağı", en: "LinkedIn profile cover", w: 1584, h: 396 },
] as const;

/** KAPAK / KÜÇÜK RESİM HAZIRLA — hazır platform ölçülerinde başlıklı kapak. Arka plan fotoğrafı isteğe bağlı. */
export function CoverMakerTool({ language }: { language: Language }) {
  const tr = language === "tr";
  const [size, setSize] = useState<string>("yt");
  const [cpw, setCpw] = useState(1200);
  const [cph, setCph] = useState(630);
  const [title, setTitle] = useState("");
  const [sub, setSub] = useState("");
  const [bg, setBg] = useState("#1e293b");
  const [dark, setDark] = useState(35);
  const [color, setColor] = useState("#ffffff");
  const clampPx = (n: number) => Math.min(6000, Math.max(50, Math.round(n) || 50));
  const cov = size === "custom" ? { id: "custom", tr: "", en: "", w: clampPx(cpw), h: clampPx(cph) } : COVERS.find((c) => c.id === size)!;

  const paint = (ctx: CanvasRenderingContext2D, w: number, h: number, img?: CanvasImageSource, iw = 0, ih = 0) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    if (img) drawFit(ctx, img, iw, ih, 0, 0, w, h, "cover");
    if (dark) { ctx.fillStyle = `rgba(0,0,0,${dark / 100})`; ctx.fillRect(0, 0, w, h); }
    const base: TextOverlay = { text: title, fx: 0.5, fy: sub ? 0.45 : 0.5, sizePct: h > w ? 8 : 12, color, stroke: "#000000", strokeOn: true, box: null, font: "impact", bold: true };
    drawTextOverlay(ctx, w, h, base);
    if (sub) drawTextOverlay(ctx, w, h, { ...base, text: sub, fy: 0.68, sizePct: h > w ? 4.5 : 6.5, font: "sans", strokeOn: false });
  };

  return (
    <PhotoToolShell
      toolId="youtube-kucuk-resim-yapma"
      language={language}
      hidePreview
      optionalFile
      runLabel={{ tr: "Kapağı oluştur", en: "Create cover" }}
      busyLabel={{ tr: "Oluşturuluyor…", en: "Creating…" }}
      run={async (_f, ctx) => {
        if (!title.trim()) throw new Error(tr ? "user:Önce bir başlık yazın." : "user:Type a title first.");
        const { c, ctx: g } = makeCanvas(cov.w, cov.h);
        const photo = ctx.file ? await fileToCanvas(ctx.file, 3840) : null;
        paint(g, cov.w, cov.h, photo ?? undefined, photo?.width, photo?.height);
        return { blob: await canvasToBlob(c, "image/jpeg", 0.93, bg), filename: `kapak-${cov.id}.jpg`, note: `${cov.w} × ${cov.h} px` };
      }}
    >
      {(ctx) => (
        <>
          <Chips icon={MonitorSmartphone}
            label={tr ? "Kapağı nerede kullanacaksınız?" : "Where will you use the cover?"}
            value={size}
            onChange={setSize}
            options={[...COVERS.map((c) => ({ id: c.id as string, text: tr ? c.tr : c.en, hint: `${c.w} × ${c.h}`, visual: <ShapeIcon w={c.w} h={c.h} /> })), { id: "custom", text: tr ? "Başka bir ölçü" : "Another size", hint: tr ? "En ve boyu siz yazın" : "Type width and height" }]}
            hint={tr ? `Seçili ölçü: ${cov.w} × ${cov.h} piksel` : `Selected size: ${cov.w} × ${cov.h} pixels`}
          />
          {size === "custom" && (
            <div className="field--full grid gap-4 sm:grid-cols-2">
              <label className="field"><span>{tr ? "Genişlik (piksel)" : "Width (pixels)"}</span><input type="number" min={50} max={6000} value={cpw} onChange={(e) => setCpw(Number(e.target.value))} /></label>
              <label className="field"><span>{tr ? "Yükseklik (piksel)" : "Height (pixels)"}</span><input type="number" min={50} max={6000} value={cph} onChange={(e) => setCph(Number(e.target.value))} /></label>
            </div>
          )}
          <label className="field field--full"><span>{tr ? "Başlık" : "Title"}</span><input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} /></label>
          <label className="field field--full"><span>{tr ? "Alt yazı (isteğe bağlı)" : "Subtitle (optional)"}</span><input value={sub} maxLength={100} onChange={(e) => setSub(e.target.value)} /></label>
          <div className="field--full grid gap-4 sm:grid-cols-3">
            <ColorField label={tr ? "Zemin rengi" : "Background colour"} value={bg} onChange={setBg} />
            <ColorField label={tr ? "Yazı rengi" : "Text colour"} value={color} onChange={setColor} />
            <Slider label={tr ? "Arkayı koyulaştır (yazı okunsun)" : "Darken the back (so text reads)"} value={dark} min={0} max={80} unit="%" onChange={setDark} />
          </div>
          <PhotoPreview>
          <div className="field field--full">
            <span>{tr ? "Önizleme" : "Preview"}</span>
            {ctx.previewUrl ? (
              <LiveCanvas url={ctx.previewUrl} maxSide={640} draw={(c, _w, _h, img) => {
                const k = 640 / Math.max(cov.w, cov.h);
                c.canvas.width = Math.round(cov.w * k); c.canvas.height = Math.round(cov.h * k);
                paint(c, c.canvas.width, c.canvas.height, img, img.naturalWidth, img.naturalHeight);
              }} />
            ) : (
              <canvas className="mx-auto block max-h-[320px] max-w-full rounded-lg border border-white/10" style={{ aspectRatio: `${cov.w}/${cov.h}` }}
                ref={(c) => { if (c) { const k = 640 / Math.max(cov.w, cov.h); c.width = Math.round(cov.w * k); c.height = Math.round(cov.h * k); paint(c.getContext("2d")!, c.width, c.height); } }} />
            )}
          </div>
          </PhotoPreview>
        </>
      )}
    </PhotoToolShell>
  );
}
