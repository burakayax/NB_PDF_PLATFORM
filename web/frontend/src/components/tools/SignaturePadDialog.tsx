/** PDF Düzenle → «İmza Çiz»: fare, parmak ya da kalemle çizilen imza, saydam PNG olarak sayfaya eklenir. */
import { useEffect, useRef, useState } from "react";
import { Check, PenLine, RotateCcw, X } from "lucide-react";

const INK = ["#111111", "#0b2447", "#1d4ed8"];

/** Tuvalin boş kenarlarını kırpar (imza kutusu çizgiye tam otursun). Boş tuvalde null. */
function croppedPng(src: HTMLCanvasElement): string | null {
  const ctx = src.getContext("2d");
  if (!ctx) return null;
  const { width, height } = src;
  const d = ctx.getImageData(0, 0, width, height).data;
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (d[(y * width + x) * 4 + 3] > 12) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return null;
  const pad = 6;
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad);
  x1 = Math.min(width - 1, x1 + pad); y1 = Math.min(height - 1, y1 + pad);
  const c = document.createElement("canvas");
  c.width = x1 - x0 + 1;
  c.height = y1 - y0 + 1;
  c.getContext("2d")?.drawImage(src, x0, y0, c.width, c.height, 0, 0, c.width, c.height);
  return c.toDataURL("image/png");
}

export function SignaturePadDialog({ tr, onClose, onDone }: { tr: boolean; onClose: () => void; onDone: (dataUrl: string) => void }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [ink, setInk] = useState(INK[0]);
  const [empty, setEmpty] = useState(true);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const k = window.devicePixelRatio || 1;
    c.width = Math.round(c.clientWidth * k);
    c.height = Math.round(c.clientHeight * k);
    c.getContext("2d")?.scale(k, k);
  }, []);

  // Editörün klavye kısayolları (Delete, Ctrl+Z) pencere açıkken belgeye işlemesin.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const point = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const stroke = (a: { x: number; y: number }, b: { x: number; y: number }) => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  };
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = point(e);
    last.current = p;
    stroke(p, { x: p.x + 0.1, y: p.y });
    setEmpty(false);
  };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!last.current) return;
    const p = point(e);
    stroke(last.current, p);
    last.current = p;
  };
  const up = () => { last.current = null; };
  const clear = () => {
    const c = ref.current;
    c?.getContext("2d")?.clearRect(0, 0, c.width, c.height);
    setEmpty(true);
  };
  const done = () => {
    const url = ref.current ? croppedPng(ref.current) : null;
    if (url) onDone(url);
  };

  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label={tr ? "İmza çiz" : "Draw signature"}>
      <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-slate-900 p-4 shadow-2xl">
        <div className="flex items-center justify-between gap-3">
          <p className="inline-flex items-center gap-2 text-sm font-bold text-white"><PenLine className="h-4 w-4 text-fuchsia-300" />{tr ? "İmzanızı çizin" : "Draw your signature"}</p>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white" title={tr ? "Kapat" : "Close"}><X className="h-4 w-4" /></button>
        </div>
        <canvas ref={ref} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
          className="mt-3 h-52 w-full cursor-crosshair touch-none rounded-xl border border-white/10 bg-white" />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {INK.map((c) => (
              <button key={c} type="button" onClick={() => setInk(c)} title={tr ? "Kalem rengi" : "Pen color"}
                className={`h-6 w-6 rounded-full border-2 ${ink === c ? "border-cyan-300" : "border-white/25"}`} style={{ backgroundColor: c }} />
            ))}
            <button type="button" onClick={clear} className="ml-2 inline-flex items-center gap-1.5 text-[12px] font-semibold text-slate-400 hover:text-slate-200">
              <RotateCcw className="h-3.5 w-3.5" />{tr ? "Temizle" : "Clear"}
            </button>
          </div>
          <button type="button" onClick={done} disabled={empty}
            className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2 text-[13px] font-bold text-white disabled:opacity-40">
            <Check className="h-4 w-4" />{tr ? "İmzayı Ekle" : "Add Signature"}
          </button>
        </div>
      </div>
    </div>
  );
}
