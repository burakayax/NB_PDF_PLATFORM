import { useRef, useState } from "react";
import { Type } from "lucide-react";
import type { Language } from "../../../i18n/landing";
import { baseName, resolveOutFormat } from "../../../lib/imageEdit";
import { canvasToBlob, drawTextOverlay, fileToCanvas, type TextOverlay } from "../../../lib/imageOps";
import { extForFormat } from "../../../lib/imageCompress";
import { PhotoToolShell } from "./PhotoToolShell";
import { PhotoPreview } from "./photoStage";
import { Chips, ColorField, LiveCanvas, Slider } from "./fields";

const EMOJI = ["😀", "😍", "🔥", "⭐", "❤️", "👍", "🎉", "✅", "📍", "💯"];

/** YAZI / EMOJİ EKLE — metni fotoğrafın üstünde sürükleyerek konumlandırın (meme, afiş, etiket). */
export function ImageTextTool({ language }: { language: Language }) {
  const tr = language === "tr";
  const [t, setT] = useState<TextOverlay>({
    text: "", fx: 0.5, fy: 0.85, sizePct: 9, color: "#ffffff", stroke: "#000000", strokeOn: true, box: null, font: "impact", bold: true,
  });
  const [boxOn, setBoxOn] = useState(false);
  const [boxColor, setBoxColor] = useState("#000000");
  const drag = useRef(false);
  const eff: TextOverlay = { ...t, box: boxOn ? boxColor + "b3" : null };
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setT((o) => ({ ...o, fx: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), fy: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }));
  };

  return (
    <PhotoToolShell
      toolId="resme-yazi-ekleme"
      language={language}
      hidePreview
      runLabel={{ tr: "Yazıyı ekle ve kaydet", en: "Add text and save" }}
      busyLabel={{ tr: "Ekleniyor…", en: "Adding…" }}
      run={async (file) => {
        if (!t.text.trim()) throw new Error(tr ? "user:Önce bir yazı girin." : "user:Type some text first.");
        const c = await fileToCanvas(file!);
        drawTextOverlay(c.getContext("2d")!, c.width, c.height, eff);
        const fmt = resolveOutFormat("auto", file!);
        return { blob: await canvasToBlob(c, fmt, 0.95), filename: `${baseName(file!.name)}-yazili.${extForFormat(fmt)}`, note: `${c.width} × ${c.height} px` };
      }}
    >
      {(ctx) => (
        <>
          <label className="field field--full">
            <span>{tr ? "Yazı (birden çok satır yazabilirsiniz)" : "Text (multiple lines allowed)"}</span>
            <textarea rows={2} value={t.text} maxLength={200} onChange={(e) => setT({ ...t, text: e.target.value })} placeholder={tr ? "Örn. Yaz tatili 2026" : "e.g. Summer 2026"} />
            <div className="flex flex-wrap gap-1.5 pt-1">
              {EMOJI.map((e) => (
                <button key={e} type="button" onClick={() => setT((o) => ({ ...o, text: o.text + e }))} className="ph-btn !min-h-[40px] !px-3 !text-[16px]">{e}</button>
              ))}
            </div>
          </label>
          {ctx.previewUrl && (
            <PhotoPreview>
            <div className="field field--full">
              <span>{tr ? "Yazıyı sürükleyerek yerleştirin" : "Drag to place the text"}</span>
              <LiveCanvas url={ctx.previewUrl} maxSide={640} draw={(c, w, h, img) => { c.drawImage(img, 0, 0, w, h); drawTextOverlay(c, w, h, eff); }}>
                <div
                  className="absolute inset-0 cursor-move touch-none"
                  onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = true; move(e); }}
                  onPointerMove={(e) => { if (drag.current) move(e); }}
                  onPointerUp={() => { drag.current = false; }}
                />
              </LiveCanvas>
            </div>
            </PhotoPreview>
          )}
          <Chips icon={Type}
            label={tr ? "Yazı tipi" : "Font"}
            value={t.font}
            onChange={(v) => setT({ ...t, font: v })}
            options={[
              { id: "impact", text: tr ? "Kalın ve iri" : "Bold and big", hint: tr ? "Komik paylaşımlardaki yazı tipi" : "For meme-style posts", visual: <span style={{ fontFamily: "Impact, sans-serif", fontSize: 22 }}>Aa</span> },
              { id: "sans", text: tr ? "Sade" : "Plain", visual: <span style={{ fontFamily: "Arial, sans-serif", fontSize: 20 }}>Aa</span> },
              { id: "serif", text: tr ? "Klasik" : "Classic", visual: <span style={{ fontFamily: "Georgia, serif", fontSize: 20 }}>Aa</span> },
              { id: "mono", text: tr ? "Daktilo" : "Typewriter", visual: <span style={{ fontFamily: "Courier New, monospace", fontSize: 19 }}>Aa</span> },
              { id: "hand", text: tr ? "El yazısı" : "Handwriting", visual: <span style={{ fontFamily: "Segoe Script, cursive", fontSize: 18 }}>Aa</span> },
            ]}
          />
          <div className="field--full grid gap-4 sm:grid-cols-2">
            <Slider label={tr ? "Yazı boyutu" : "Size"} value={t.sizePct} min={3} max={30} unit="%" onChange={(v) => setT({ ...t, sizePct: v })} />
            <ColorField label={tr ? "Yazı rengi" : "Text colour"} value={t.color} onChange={(c) => setT({ ...t, color: c })} />
            <label className="field">
              <span>{tr ? "Harflerin etrafına çizgi" : "Line around letters"}</span>
              <label className="flex items-center gap-2 text-[13px] text-nb-muted"><input type="checkbox" checked={t.strokeOn} onChange={(e) => setT({ ...t, strokeOn: e.target.checked })} style={{ width: "1rem" }} />{tr ? "Okunaklı olsun" : "Make it readable"}</label>
            </label>
            <label className="field">
              <span>{tr ? "Yazının arkasına renkli kutu" : "Coloured box behind text"}</span>
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2 text-[13px] text-nb-muted"><input type="checkbox" checked={boxOn} onChange={(e) => setBoxOn(e.target.checked)} style={{ width: "1rem" }} />{tr ? "Ekle" : "Add"}</label>
                {boxOn && <input type="color" value={boxColor} onChange={(e) => setBoxColor(e.target.value)} className="h-8 w-12 cursor-pointer p-0.5" />}
              </div>
            </label>
          </div>
        </>
      )}
    </PhotoToolShell>
  );
}
