import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Minus, Plus, RotateCw, ScanLine, Square } from "lucide-react";
import { warpPerspective, type Pt } from "../../lib/imageOps";

type Rect = { x: number; y: number; w: number; h: number };
type Handle = "move" | "tl" | "tr" | "bl" | "br" | number;
type Rot = 0 | 90 | 180 | 270;

const MIN_W = 60; // doğal piksel
/** Fotoğrafın oranı belge oranına bu kadar yakınsa «belge zaten çerçevelenmiş» sayılır. */
const FRAMED_TOLERANCE = 0.08;

/**
 * Pencere açıldığındaki kutu (doğal piksel, fotoğrafın ortasında).
 * Fotoğraf belge oranındaysa kutu fotoğrafın TAMAMINI içine alır: kullanıcı hiçbir şeye dokunmadan «Tamam»
 * derse kenarlardaki yazılar kesilmez. Değilse (masada çekilmiş vb.) en büyük kutunun %90'ı.
 */
export function initialCropRect(w: number, h: number, aspect: number | null): { x: number; y: number; w: number; h: number } {
  const framed = aspect !== null && Math.abs(w / h / aspect - 1) <= FRAMED_TOLERANCE;
  const rw = framed ? Math.max(w, h * aspect) : (aspect ? Math.min(w, h * aspect) : w) * 0.9;
  const rh = aspect ? rw / aspect : h * 0.9;
  return { x: (w - rw) / 2, y: (h - rh) / 2, w: rw, h: rh };
}
const MIN_ZOOM = 0.4;
const MAX_ZOOM = 6;
/** Köşe tutamaçları kesilmesin diye çalışma alanının kenarında bırakılan pay (ekran px). */
const PAD = 14;
/** Köşe büyütecinin ekrandakine göre büyütmesi. */
const LOUPE_ZOOM = 3;

/** Fotoğrafın ekrandaki yeri: yakınlık (1 = alana sığmış) ve sol üst köşesi. */
type View = { z: number; ox: number; oy: number };

/** Köşeler: sol üst, sağ üst, sağ alt, sol alt. */
type Quad = [Pt, Pt, Pt, Pt];
const cornersOf = (r: Rect): Quad => [{ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y }, { x: r.x + r.w, y: r.y + r.h }, { x: r.x, y: r.y + r.h }];
/** Köşeler birbirini geçmişse (içbükey/çapraz dörtgen) düzeltme anlamsız olur. */
const isConvex = (q: Quad) =>
  q.every((a, i) => {
    const b = q[(i + 1) % 4]!;
    const c = q[(i + 2) % 4]!;
    return (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) > 0;
  });

/**
 * Küçük kırpma penceresi: kullanıcı kimliğin sınırlarını elle çizer, «Tamam» deyince
 * kırptığı hali döner. Kırpma kutusu belge oranına (en/boy) kilitlidir → görüntü bozulmaz.
 * Fotoğraf Alt + tekerlek, − / + düğmeleri ya da iki parmakla yakınlaştırılır; kutu ekranda sabit kalır.
 * Uzaklaştırınca kutunun fotoğraf dışında kalan yeri çıktıda beyaz olur.
 * Yan çekilen fotoğraf için «Kenarları elle işaretle»: dört köşe ayrı ayrı taşınır, belge düzleştirilir.
 * Her şey cihazda olur; fotoğraf sunucuya gitmez.
 */
export function IdCropDialog({
  file,
  aspect,
  tr,
  onCancel,
  onDone,
  onUnreadable,
}: {
  file: File;
  /** Genişlik / yükseklik (ör. 85,6 / 54); null = oran serbest, kenarları kullanıcı seçer. */
  aspect: number | null;
  tr: boolean;
  onCancel: () => void;
  /** `ratio`: çıkan görüntünün genişlik / yükseklik oranı. */
  onDone: (blob: Blob, ratio: number) => void;
  /** Fotoğraf tarayıcıda açılamadı (bozuk ya da desteklenmeyen tür, örn. iPhone HEIC). */
  onUnreadable?: () => void;
}) {
  const [bmp, setBmp] = useState<ImageBitmap | null>(null);
  const [rot, setRot] = useState<Rot>(0);
  const [src, setSrc] = useState<{ url: string; w: number; h: number } | null>(null);
  const [rect, setRect] = useState<Rect | null>(null);
  const [stage, setStage] = useState({ w: 0, h: 0 });
  const [view, setView] = useState<View>({ z: 1, ox: 0, oy: 0 });
  const [busy, setBusy] = useState(false);
  const [freeCorners, setFreeCorners] = useState(false);
  /** Elle taşınan köşeler; null = kutunun köşeleri. */
  const [quad, setQuad] = useState<Quad | null>(null);
  /** Büyüteçte gösterilen köşe: en son dokunulan. */
  const [active, setActive] = useState(0);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const drag = useRef<{ h: Handle | "pan"; px: number; py: number; start: Rect; view: View; quad: Quad } | null>(null);
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef(0);

  useEffect(() => {
    let dead = false;
    createImageBitmap(file).then(
      (b) => !dead && setBmp(b),
      () => !dead && onUnreadable?.(),
    );
    return () => {
      dead = true;
    };
  }, [file]);

  // Döndürülmüş kaynak (kırpma, döndürülmüş görüntü üzerinde yapılır).
  useEffect(() => {
    if (!bmp) return;
    const q = rot === 90 || rot === 270;
    const w = q ? bmp.height : bmp.width;
    const h = q ? bmp.width : bmp.height;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d")!;
    g.translate(w / 2, h / 2);
    g.rotate((rot * Math.PI) / 180);
    g.drawImage(bmp, -bmp.width / 2, -bmp.height / 2);
    let url = "";
    let dead = false;
    c.toBlob((b) => {
      if (!b || dead) return;
      url = URL.createObjectURL(b);
      setSrc({ url, w, h });
    }, "image/jpeg", 0.95);
    return () => {
      dead = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [bmp, rot]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => setStage((p) => (p.w === el.clientWidth && p.h === el.clientHeight ? p : { w: el.clientWidth, h: el.clientHeight }));
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  /** Ekran px / doğal px, yakınlık 1 iken: fotoğrafın tamamı alana sığar. */
  const base = src && stage.w ? Math.min((stage.w - PAD * 2) / src.w, (stage.h - PAD * 2) / src.h) : 0;
  const scale = base * view.z;

  // Fotoğraf, belge oranı ya da pencere değişince: fotoğraf ortada, kutu başlangıç yerinde.
  useEffect(() => {
    if (!src || !base) return;
    const box = initialCropRect(src.w, src.h, aspect);
    // Kutu fotoğraftan taşıyorsa köşe tutamaçları alan içinde kalsın diye biraz uzaktan başlanır.
    const z = Math.min(1, (stage.w - PAD * 2) / (box.w * base), (stage.h - PAD * 2) / (box.h * base));
    setView({ z, ox: (stage.w - src.w * base * z) / 2, oy: (stage.h - src.h * base * z) / 2 });
    setRect(box);
    setQuad(null);
  }, [src, aspect, base, stage.w, stage.h]);

  /** Fotoğrafı kutunun merkezine göre büyütür/küçültür; kutu ekranda aynı yerde ve aynı boyda kalır. */
  const zoomBy = useCallback(
    (factor: number) => {
      if (!rect || !base) return;
      if (freeCorners) {
        // Köşeler fotoğrafa bağlıdır; son tutulan köşe yerinde kalır, gerisi onun çevresinde büyür.
        const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, view.z * factor));
        const f = z / view.z;
        const p = (quad ?? cornersOf(rect))[active]!;
        const px = view.ox + p.x * base * view.z;
        const py = view.oy + p.y * base * view.z;
        setView({ z, ox: px - (px - view.ox) * f, oy: py - (py - view.oy) * f });
        return;
      }
      const z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, view.z * factor));
      const f = z / view.z;
      if (f === 1 || rect.w / f < MIN_W) return;
      const cx = view.ox + (rect.x + rect.w / 2) * base * view.z;
      const cy = view.oy + (rect.y + rect.h / 2) * base * view.z;
      const next = { z, ox: cx - (cx - view.ox) * f, oy: cy - (cy - view.oy) * f };
      const bx = view.ox + rect.x * base * view.z;
      const by = view.oy + rect.y * base * view.z;
      setView(next);
      setRect({ x: (bx - next.ox) / (base * z), y: (by - next.oy) / (base * z), w: rect.w / f, h: rect.h / f });
    },
    [rect, view, base, freeCorners, quad, active],
  );

  // Alt + tekerlek (dokunmatik yüzeyde iki parmak: ctrlKey). Tarayıcının kendi davranışını durdurmak için passive: false.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (!e.altKey && !e.ctrlKey) return;
      e.preventDefault();
      // Bazı sistemlerde Alt/Shift ile tekerlek yatay sayılır.
      const d = e.deltaY || e.deltaX;
      if (d) zoomBy(d < 0 ? 1.08 : 1 / 1.08);
    };
    // Windows'ta Alt bırakılınca tarayıcı menüsü odaklanmasın.
    const altUp = (e: KeyboardEvent) => e.key === "Alt" && e.preventDefault();
    el.addEventListener("wheel", wheel, { passive: false });
    window.addEventListener("keyup", altUp);
    return () => {
      el.removeEventListener("wheel", wheel);
      window.removeEventListener("keyup", altUp);
    };
  }, [zoomBy]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onCancel]);

  const begin = (h: Handle | "pan") => (e: React.PointerEvent) => {
    if (!rect) return;
    e.preventDefault();
    e.stopPropagation();
    stageRef.current?.setPointerCapture(e.pointerId);
    touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    pinch.current = 0;
    drag.current = { h, px: e.clientX, py: e.clientY, start: rect, view, quad: quad ?? cornersOf(rect) };
  };

  const move = (e: React.PointerEvent) => {
    if (touches.current.has(e.pointerId)) touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.current.size === 2) {
      const [a, b] = [...touches.current.values()];
      const dist = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      drag.current = null;
      if (pinch.current) zoomBy(dist / pinch.current);
      pinch.current = dist;
      return;
    }
    const d = drag.current;
    if (!d || !src || !scale) return;
    const dx = (e.clientX - d.px) / scale;
    const dy = (e.clientY - d.py) / scale;
    const s = d.start;
    // Boş alan yalnız iki parmakla yakınlaştırma içindir; sürüklemek hiçbir şeyi oynatmaz.
    if (d.h === "pan") return;
    // Çalışma alanının sınırları (doğal piksel).
    const minX = (PAD - view.ox) / scale;
    const maxX = (stage.w - PAD - view.ox) / scale;
    const minY = (PAD - view.oy) / scale;
    const maxY = (stage.h - PAD - view.oy) / scale;
    if (typeof d.h === "number") {
      const next = [...d.quad] as Quad;
      const p = next[d.h]!;
      next[d.h] = { x: Math.min(Math.max(minX, p.x + dx), maxX), y: Math.min(Math.max(minY, p.y + dy), maxY) };
      setQuad(next);
      return;
    }
    if (d.h === "move") {
      setRect({
        ...s,
        x: Math.min(Math.max(minX, s.x + dx), maxX - s.w),
        y: Math.min(Math.max(minY, s.y + dy), maxY - s.h),
      });
      return;
    }
    // Karşı köşe sabit; kutu oran kilitli büyür/küçülür.
    const left = d.h === "tl" || d.h === "bl";
    const top = d.h === "tl" || d.h === "tr";
    const ox = left ? s.x + s.w : s.x;
    const oy = top ? s.y + s.h : s.y;
    const roomW = left ? ox - minX : maxX - ox;
    const roomH = top ? oy - minY : maxY - oy;
    const maxW = aspect ? Math.min(roomW, roomH * aspect) : roomW;
    const rawW = left ? s.w - dx : s.w + dx;
    const w = Math.min(Math.max(rawW, MIN_W), Math.max(maxW, MIN_W));
    const rawH = top ? s.h - dy : s.h + dy;
    const h = aspect ? w / aspect : Math.min(Math.max(rawH, MIN_W / 2), Math.max(roomH, MIN_W / 2));
    setRect({ x: left ? ox - w : ox, y: top ? oy - h : oy, w, h });
  };
  const end = (e: React.PointerEvent) => {
    touches.current.delete(e.pointerId);
    pinch.current = 0;
    drag.current = null;
  };

  const confirm = async () => {
    if (!bmp || !src || !rect) return;
    setBusy(true);
    try {
      const q = rot === 90 || rot === 270;
      const w = q ? bmp.height : bmp.width;
      const h = q ? bmp.width : bmp.height;
      const full = document.createElement("canvas");
      full.width = w;
      full.height = h;
      const g = full.getContext("2d")!;
      g.translate(w / 2, h / 2);
      g.rotate((rot * Math.PI) / 180);
      g.drawImage(bmp, -bmp.width / 2, -bmp.height / 2);
      if (freeCorners) {
        const q4 = quad ?? cornersOf(rect);
        const edge = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
        const ow = Math.round(Math.min(Math.max(edge(q4[0], q4[1]), edge(q4[3], q4[2])), 2400));
        const ratio = aspect ?? (edge(q4[0], q4[1]) + edge(q4[3], q4[2])) / (edge(q4[0], q4[3]) + edge(q4[1], q4[2]));
        const flat = warpPerspective(full, q4, ow, Math.round(ow / ratio));
        const fixed: Blob = await new Promise((res, rej) => flat.toBlob((b) => (b ? res(b) : rej(new Error("crop"))), "image/jpeg", 0.95));
        onDone(fixed, ratio);
        return;
      }
      const outW = Math.round(Math.min(rect.w, 2400));
      const ratio = aspect ?? rect.w / rect.h;
      const outH = Math.round(outW / ratio);
      const out = document.createElement("canvas");
      out.width = outW;
      out.height = outH;
      const o = out.getContext("2d")!;
      // Kutu fotoğrafın dışına taşabilir (uzaklaştırınca): taşan yer beyaz kalır.
      o.fillStyle = "#fff";
      o.fillRect(0, 0, outW, outH);
      const k = outW / rect.w;
      o.drawImage(full, -rect.x * k, -rect.y * k, w * k, h * k);
      const blob: Blob = await new Promise((res, rej) => out.toBlob((b) => (b ? res(b) : rej(new Error("crop"))), "image/jpeg", 0.95));
      onDone(blob, ratio);
    } finally {
      setBusy(false);
    }
  };

  const corner = (h: Handle, cls: string) => (
    <span
      onPointerDown={begin(h)}
      className={`absolute h-7 w-7 touch-none rounded-full border-2 border-white bg-cyan-500 shadow ${cls}`}
      style={{ cursor: h === "tl" || h === "br" ? "nwse-resize" : "nesw-resize" }}
    />
  );

  const pts = rect ? (quad ?? cornersOf(rect)) : null;
  const crossed = freeCorners && !!pts && !isConvex(pts);
  const screen = pts?.map((p) => ({ x: view.ox + p.x * scale, y: view.oy + p.y * scale }));
  const toggleCorners = () => {
    // Moda her girişte köşeler o anki kutudan başlar.
    setQuad(null);
    setFreeCorners((v) => !v);
  };

  // Yan panel (telefonda üstte): fotoğrafın üzerini hiçbir şey kapatmaz.
  const side = typeof window !== "undefined" && window.innerWidth >= 640 ? 220 : 130;
  const mid = side / 2;
  const corner0 = screen?.[active];
  const shape = aspect ?? (rect ? rect.w / rect.h : 1);
  const resultW = shape >= 1 ? side : side * shape;
  const k = rect ? resultW / rect.w : 0;

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-3" role="dialog" aria-modal="true" aria-label={tr ? "Belgeyi kırp" : "Crop the document"}>
      <div className="flex max-h-full w-full max-w-5xl flex-col gap-3 overflow-y-auto rounded-2xl border border-white/10 bg-slate-900 p-4 shadow-2xl">
        <div className="space-y-2">
          <p className="text-[15px] font-bold text-white">{tr ? "Belgeyi kırpın" : "Crop the document"}</p>
          <p className="text-[12px] text-slate-400">
            {freeCorners
              ? tr
                ? "Dört noktayı belgenin dört köşesine sürükleyin. Yan ya da eğik çekilmiş belge düzleştirilir."
                : "Drag the four points onto the four corners of the document. A tilted photo is straightened."
              : tr
              ? "Kutuyu sürükleyip köşelerinden büyütün; sadece belge kutunun içinde kalsın. Fotoğraf yan duruyorsa döndürün."
              : "Drag the box and resize it from the corners so only the document stays inside. Rotate if the photo is sideways."}
          </p>
          <p className="rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-[12px] font-semibold leading-snug text-amber-200">
            {tr
              ? "Belgenin kenarları kutunun kenarlarına değsin; etrafında masa kalırsa belge küçük basılır. Yakınlaştırma: telefonda iki parmak ya da − / +, bilgisayarda Alt + fare tekerleği."
              : "The document edges should touch the box; any table left around makes it print smaller. Zoom: two fingers or − / + on a phone, Alt + mouse wheel on a computer."}
          </p>
        </div>

        <div className="flex shrink-0 flex-col gap-3 sm:flex-row">
        <div
          ref={stageRef}
          className="relative order-2 h-[40vh] min-h-[220px] sm:h-[48vh] min-w-0 shrink-0 sm:order-1 sm:flex-1 select-none overflow-hidden rounded-xl bg-black/40"
          style={{ touchAction: "none" }}
          onPointerDown={begin("pan")}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
        >
          {src && rect && scale ? (
            <>
              <img
                src={src.url}
                alt=""
                draggable={false}
                className="pointer-events-none absolute max-w-none"
                style={{ left: view.ox, top: view.oy, width: src.w * scale, height: src.h * scale }}
              />
              {freeCorners && screen ? (
                <>
                  <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
                    <path
                      d={`M0 0H${stage.w}V${stage.h}H0Z M${screen.map((p) => `${p.x} ${p.y}`).join(" L")}Z`}
                      fill="rgba(0,0,0,0.55)"
                      fillRule="evenodd"
                    />
                    <polygon points={screen.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke="#22d3ee" strokeWidth={2} />
                  </svg>
                  {screen.map((p, i) => (
                    <span
                      key={i}
                      data-testid="id-corner"
                      onPointerDown={(e) => {
                        setActive(i);
                        begin(i)(e);
                      }}
                      className="absolute h-8 w-8 -translate-x-1/2 -translate-y-1/2 cursor-move touch-none rounded-full border-2 border-white bg-cyan-500/40 shadow"
                      style={{ left: p.x, top: p.y }}
                    >
                      <span className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white" />
                    </span>
                  ))}
                </>
              ) : (
              <div
                onPointerDown={begin("move")}
                className="absolute cursor-move touch-none border-2 border-cyan-400"
                style={{
                  left: view.ox + rect.x * scale,
                  top: view.oy + rect.y * scale,
                  width: rect.w * scale,
                  height: rect.h * scale,
                  boxShadow: "0 0 0 9999px rgba(0,0,0,0.55)",
                }}
              >
                {corner("tl", "-left-3.5 -top-3.5")}
                {corner("tr", "-right-3.5 -top-3.5")}
                {corner("bl", "-bottom-3.5 -left-3.5")}
                {corner("br", "-bottom-3.5 -right-3.5")}
              </div>
              )}
            </>
          ) : (
            <p className="absolute inset-0 flex items-center justify-center text-[13px] text-slate-400">{tr ? "Fotoğraf hazırlanıyor…" : "Preparing the photo…"}</p>
          )}
        </div>

        <div className="order-1 flex flex-col items-center gap-1.5 sm:order-2" style={{ width: side > 130 ? side : undefined }}>
          <p className="text-[12px] font-semibold text-slate-300">
            {freeCorners ? (tr ? "Köşe yakın görünümü" : "Corner close-up") : tr ? "Sonuç böyle olacak" : "Result preview"}
          </p>
          {src && rect && freeCorners && screen && corner0 ? (
            <div data-testid="id-loupe" aria-hidden className="relative overflow-hidden rounded-xl border-2 border-cyan-400 bg-slate-950" style={{ width: side, height: side }}>
              <img
                src={src.url}
                alt=""
                draggable={false}
                className="absolute max-w-none"
                style={{
                  left: mid - (corner0.x - view.ox) * LOUPE_ZOOM,
                  top: mid - (corner0.y - view.oy) * LOUPE_ZOOM,
                  width: src.w * scale * LOUPE_ZOOM,
                  height: src.h * scale * LOUPE_ZOOM,
                }}
              />
              <svg className="absolute inset-0 h-full w-full">
                {/* Komşu köşelere giden çizgiler: kenarı belgenin kenarına oturtmak için. */}
                {[screen[(active + 1) % 4]!, screen[(active + 3) % 4]!].map((n, j) => (
                  <line key={j} x1={mid} y1={mid} x2={mid + (n.x - corner0.x) * LOUPE_ZOOM} y2={mid + (n.y - corner0.y) * LOUPE_ZOOM} stroke="#22d3ee" strokeWidth={1.5} />
                ))}
                <circle cx={mid} cy={mid} r={8} fill="none" stroke="#fff" strokeWidth={1.5} />
                <circle cx={mid} cy={mid} r={1.5} fill="#ef4444" />
              </svg>
            </div>
          ) : src && rect ? (
            <div aria-hidden className="relative overflow-hidden rounded-lg border border-white/20 bg-white" style={{ width: resultW, height: resultW / shape }}>
              <img src={src.url} alt="" draggable={false} className="absolute max-w-none" style={{ left: -rect.x * k, top: -rect.y * k, width: src.w * k, height: src.h * k }} />
            </div>
          ) : null}
        </div>
        </div>

        {crossed && (
          <p className="text-[12px] font-semibold text-amber-300" role="alert">
            {tr ? "Noktalar birbirini geçti. Her noktayı belgenin kendi köşesine götürün." : "The points cross each other. Put each point on its own corner."}
          </p>
        )}

        {/* Telefonda pencere kayar; «Tamam» hep görünsün diye düğme satırı altta sabit. */}
        <div className="sticky -bottom-4 z-10 -mx-4 -mb-4 flex flex-wrap items-center gap-2 border-t border-white/10 bg-slate-900 px-4 py-3">
          <button
            type="button"
            onClick={() => setRot((r) => (((r + 90) % 360) as Rot))}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-4 text-[13px] font-semibold text-slate-200 hover:border-white/25"
          >
            <RotateCw className="h-4 w-4" />
            {tr ? "Döndür" : "Rotate"}
          </button>
          <div className="flex gap-1 rounded-xl border border-white/10 bg-white/[0.04] p-1" role="radiogroup" aria-label={tr ? "Kırpma şekli" : "Crop mode"}>
            {([false, true] as const).map((free) => {
              const on = freeCorners === free;
              const Icon = free ? ScanLine : Square;
              return (
                <button
                  key={String(free)}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={!rect}
                  onClick={() => !on && toggleCorners()}
                  className={`inline-flex min-h-[36px] cursor-pointer items-center gap-2 rounded-lg px-3 text-[13px] font-semibold ${on ? "bg-cyan-500 text-slate-950" : "text-slate-300 hover:bg-white/10"}`}
                >
                  <Icon className="h-4 w-4" />
                  {free ? (tr ? "Köşeleri işaretle" : "Mark corners") : tr ? "Düz kırpma" : "Straight crop"}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-1" role="group" aria-label={tr ? "Yakınlaştırma" : "Zoom"}>
            <button type="button" onClick={() => zoomBy(1 / 1.15)} disabled={!rect} aria-label={tr ? "Uzaklaştır" : "Zoom out"} className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-200 hover:border-white/25">
              <Minus className="h-4 w-4" />
            </button>
            <span className="w-12 text-center text-[12px] font-semibold tabular-nums text-slate-300">%{Math.round(view.z * 100)}</span>
            <button type="button" onClick={() => zoomBy(1.15)} disabled={!rect} aria-label={tr ? "Yakınlaştır" : "Zoom in"} className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-200 hover:border-white/25">
              <Plus className="h-4 w-4" />
            </button>
          </div>
          <div className="ml-auto flex gap-2">
            <button type="button" onClick={onCancel} className="min-h-[44px] rounded-xl border border-white/10 px-4 text-[13px] font-semibold text-slate-300 hover:bg-white/5">
              {tr ? "Vazgeç" : "Cancel"}
            </button>
            <button
              type="button"
              onClick={() => void confirm()}
              disabled={busy || !rect || crossed}
              className="min-h-[44px] rounded-xl bg-cyan-500 px-6 text-[13px] font-bold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
            >
              {tr ? "Tamam" : "Done"}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
