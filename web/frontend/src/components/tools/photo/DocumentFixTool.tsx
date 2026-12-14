import { useRef, useState } from "react";
import { Contrast } from "lucide-react";
import type { Language } from "../../../i18n/landing";
import { baseName } from "../../../lib/imageEdit";
import { canvasToBlob, documentLook, fileToCanvas, warpPerspective, type Pt } from "../../../lib/imageOps";
import { PhotoToolShell } from "./PhotoToolShell";
import { PhotoPreview } from "./photoStage";
import { Chips } from "./fields";

const INIT: Pt[] = [{ x: 0.08, y: 0.08 }, { x: 0.92, y: 0.08 }, { x: 0.92, y: 0.92 }, { x: 0.08, y: 0.92 }];

/** BELGE FOTOĞRAFINI DÜZELT — eğri çekilmiş belgenin dört köşesini işaretleyin; düz, dikdörtgen belge elde edin. */
export function DocumentFixTool({ language }: { language: Language }) {
  const tr = language === "tr";
  const [pts, setPts] = useState<Pt[]>(INIT);
  const [look, setLook] = useState<"color" | "gray" | "bw">("color");
  const drag = useRef<number | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const move = (e: React.PointerEvent) => {
    if (drag.current === null || !box.current) return;
    const r = box.current.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    setPts((p) => p.map((q, i) => (i === drag.current ? { x, y } : q)));
  };

  return (
    <PhotoToolShell
      toolId="belge-fotografi-duzeltme"
      language={language}
      hidePreview
      onFileChange={() => setPts(INIT)}
      runLabel={{ tr: "Belgeyi düzelt", en: "Straighten document" }}
      busyLabel={{ tr: "Düzeltiliyor…", en: "Straightening…" }}
      run={async (file) => {
        const src = await fileToCanvas(file!, 3200);
        const q = pts.map((p) => ({ x: p.x * src.width, y: p.y * src.height })) as [Pt, Pt, Pt, Pt];
        const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
        let W = Math.round((dist(q[0], q[1]) + dist(q[3], q[2])) / 2), H = Math.round((dist(q[0], q[3]) + dist(q[1], q[2])) / 2);
        const k = Math.min(1, 2400 / Math.max(W, H));
        W = Math.max(50, Math.round(W * k)); H = Math.max(50, Math.round(H * k));
        const out = warpPerspective(src, q, W, H);
        documentLook(out, look);
        return { blob: await canvasToBlob(out, "image/jpeg", 0.93), filename: `${baseName(file!.name)}-duzeltilmis.jpg`, note: `${W} × ${H} px` };
      }}
    >
      {(ctx) => (
        <>
          <PhotoPreview>
          <div className="field field--full">
            <span>{tr ? "Belgenin dört köşesini sürükleyin" : "Drag the four corners onto the document"}</span>
            {ctx.previewUrl && (
              <div className="flex justify-center rounded-xl border border-white/[0.08] bg-[#0b0f1a] p-3">
                <div ref={box} className="relative inline-block max-w-full touch-none select-none" onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
                  <img src={ctx.previewUrl} alt="" draggable={false} className="block max-h-[420px] max-w-full" />
                  <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 1 1" preserveAspectRatio="none">
                    <polygon points={pts.map((p) => `${p.x},${p.y}`).join(" ")} fill="rgba(34,211,238,0.12)" stroke="rgb(34,211,238)" strokeWidth={0.004} vectorEffect="non-scaling-stroke" />
                  </svg>
                  {pts.map((p, i) => (
                    <span key={i} onPointerDown={(e) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); drag.current = i; }}
                      className="absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 cursor-grab rounded-full border-2 border-white bg-cyan-500 shadow"
                      style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }} />
                  ))}
                </div>
              </div>
            )}
          </div>
          </PhotoPreview>
          <Chips icon={Contrast} label={tr ? "Sonuç nasıl görünsün?" : "How should the result look?"} value={look} onChange={setLook} options={[{ id: "color", text: tr ? "Renkli" : "Colour", hint: tr ? "Belgenin renkleri kalır" : "Colours stay" }, { id: "gray", text: tr ? "Gri" : "Grey", hint: tr ? "Renkler gider, yazı daha rahat okunur" : "No colour, easier to read" }, { id: "bw", text: tr ? "Siyah-beyaz" : "Black and white", hint: tr ? "Fotokopi gibi: siyah yazı, beyaz kâğıt" : "Like a photocopy" }]} />
        </>
      )}
    </PhotoToolShell>
  );
}
