import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, type LucideIcon } from "lucide-react";
import { OptionCard } from "../../common/OptionCard";

const RANGE_STYLE = { padding: 0, border: 0, background: "transparent" } as const;

/** Etiketli kaydırıcı: dolu iz + değer etiketi. */
export function Slider({
  label, value, min, max, step = 1, onChange, unit = "", hint, disabled, format,
}: {
  label: string; value: number; min: number; max: number; step?: number;
  onChange: (v: number) => void; unit?: string; hint?: ReactNode; disabled?: boolean;
  /** Sayıyı sade göstermek için (ör. 600 ms yerine "0,6 saniye"). */
  format?: (v: number) => string;
}) {
  const pct = max > min ? ((value - min) / (max - min)) * 100 : 0;
  return (
    <label className="field ph-slider">
      <span className="ph-slider__head">
        <span>{label}</span>
        <span className="ph-chip ph-chip--accent">{format ? format(value) : `${value}${unit}`}</span>
      </span>
      <input
        type="range" min={min} max={max} step={step} value={value} disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        className="ph-range" style={{ ...RANGE_STYLE, ["--pct" as string]: `${pct}%` }}
      />
      {hint ? <span className="field-hint">{hint}</span> : null}
    </label>
  );
}

export type MenuOption<T extends string | number> = { id: T; text: string; hint?: string; visual?: ReactNode };

/** Uzun listede ilk açılışta gösterilen seçenek sayısı. */
const FIRST_SHOWN = 6;

/**
 * SEÇİM KARTLARI — bütün seçenekler açıkta durur; her kart ne işe yaradığını altında söyler,
 * seçili olan işaretlenir. Kullanıcı "bir yere basınca ne çıkacak" diye tahmin etmez.
 * (Adı eski açılır menüden kaldı.) 8'den uzun listede ilk altısı + "Tümünü göster".
 */
export function DropMenu<T extends string | number>({
  value, options, onChange, disabled, label, narrow,
}: {
  value: T; options: MenuOption<T>[]; onChange: (v: T) => void; disabled?: boolean; label?: string;
  /** Dar yan panelde kartlar alt alta durur. */
  narrow?: boolean;
}) {
  const [all, setAll] = useState(false);
  const lang = typeof document !== "undefined" ? document.documentElement.lang : "tr";
  const tr = !lang.startsWith("en");
  const long = options.length > 8;
  const first = options.slice(0, FIRST_SHOWN);
  // Seçili seçenek gizli kalmasın.
  const picked = options.find((o) => o.id === value);
  // "Magnet 6×9 cm (buzdolabı magneti)" gibi uzun adlar: ad üstte, parantez içi altında açıklama olur.
  const split = (o: MenuOption<T>): MenuOption<T> => {
    const m = !o.hint ? /^(.{3,}?) \((.{6,})\)$/.exec(o.text) : null;
    return m ? { ...o, text: m[1]!, hint: m[2]! } : o;
  };
  const shown = !long || all ? options : picked && !first.includes(picked) ? [...first.slice(0, FIRST_SHOWN - 1), picked] : first;
  const longest = Math.max(...options.map((o) => Math.max(o.text.length, (o.hint?.length ?? 0) / 2)));
  const grid = narrow ? "grid-cols-1" : longest <= 14 && options.every((o) => !o.hint || o.hint.length <= 28) ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-1 sm:grid-cols-2";
  return (
    <div>
      <div role="radiogroup" aria-label={label} className={`grid gap-2 ${grid}`}>
        {shown.map(split).map((o) => {
          const on = o.id === value;
          return (
            <button key={String(o.id)} type="button" role="radio" aria-checked={on} disabled={disabled} onClick={() => onChange(o.id)} className="ph-opt" data-on={on ? "true" : undefined}>
              {o.visual ? <span className="ph-opt__visual" aria-hidden>{o.visual}</span> : null}
              <span className="min-w-0 flex-1">
                <span className="ph-opt__text">{o.text}</span>
                {o.hint ? <span className="ph-opt__hint">{o.hint}</span> : null}
              </span>
              <span className="ph-opt__tick" aria-hidden>{on ? <Check className="h-3 w-3" strokeWidth={3.5} /> : null}</span>
            </button>
          );
        })}
      </div>
      {long ? (
        <button type="button" onClick={() => setAll((v) => !v)} className="ph-opt__more">
          {all ? (tr ? "Daha az göster" : "Show fewer") : tr ? `Tümünü göster (${options.length})` : `Show all (${options.length})`}
        </button>
      ) : null}
    </div>
  );
}

/** Seçenek kartında şekli gösteren küçük çerçeve (en × boy oranında). */
export function ShapeIcon({ w, h }: { w: number; h: number }) {
  const s = 34 / Math.max(w, h);
  return <span className="block rounded-[3px] border-2 border-current bg-current/10" style={{ width: Math.max(9, w * s), height: Math.max(9, h * s) }} />;
}

/** Seçenek kartında "satırda kaç tane" gösteren ızgara. */
export function GridIcon({ cols, rows = cols }: { cols: number; rows?: number }) {
  return (
    <span className="grid h-[34px] w-[34px] gap-[2px]" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)`, gridTemplateRows: `repeat(${rows}, 1fr)` }}>
      {Array.from({ length: cols * rows }, (_, i) => <span key={i} className="rounded-[1px] bg-current opacity-70" />)}
    </span>
  );
}

/** Seçenek kartında "yazı/logo nerede duracak" gösteren minik resim. */
export function PosIcon({ pos }: { pos: string }) {
  const spots: Record<string, string> = { tl: "left-1 top-1", tc: "left-1/2 top-1 -translate-x-1/2", tr: "right-1 top-1", ml: "left-1 top-1/2 -translate-y-1/2", mc: "left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2", mr: "right-1 top-1/2 -translate-y-1/2", bl: "left-1 bottom-1", bc: "left-1/2 bottom-1 -translate-x-1/2", br: "right-1 bottom-1" };
  return (
    <span className="relative block h-[28px] w-[38px] rounded-[4px] border-2 border-current">
      {pos === "tile"
        ? ["left-1 top-1", "right-1 top-1", "left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2", "left-1 bottom-1", "right-1 bottom-1"].map((c) => <span key={c} className={`absolute h-[4px] w-[7px] bg-current ${c}`} />)
        : <span className={`absolute h-[6px] w-[11px] rounded-[1px] bg-current ${spots[pos] ?? spots.mc}`} />}
    </span>
  );
}

/**
 * Seçenek alanı (tek seçim): seçili olanı gösteren kabarık düğme; basınca seçenekler küçük pencerede açılır.
 * Alanlar yan yana durur, sayfa uzamaz ve oynamaz.
 */
export function Chips<T extends string | number>({
  label, value, options, onChange, hint, icon: Icon,
}: {
  label: string; value: T; options: MenuOption<T>[]; onChange: (v: T) => void; hint?: string;
  /** Seçeneğin kendi küçük resmi yoksa düğmede görünen, alanı anlatan simge. */
  icon: LucideIcon;
}) {
  const [open, setOpen] = useState(false);
  const tr = typeof document === "undefined" || !document.documentElement.lang.startsWith("en");
  const picked = options.find((o) => o.id === value);
  return (
    <div className="field ph-pickfield">
      <OptionCard
        visual={picked?.visual ?? <Icon className="h-7 w-7" />}
        title={label}
        summary={picked?.text ?? (tr ? "Seçin" : "Choose")}
        open={open}
        onToggle={() => setOpen((v) => !v)}
        onClose={() => setOpen(false)}
        closeLabel={tr ? "Kapat" : "Close"}
      >
        <DropMenu label={label} value={value} options={options} onChange={(v) => { onChange(v); setOpen(false); }} />
      </OptionCard>
      {hint ? <span className="field-hint">{hint}</span> : null}
    </div>
  );
}

export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (c: string) => void }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="h-[46px] cursor-pointer p-1" />
    </label>
  );
}

/** Küçük, hızlı önizleme tuvali: görseli yükler, her render'da `draw` ile üzerine çizer. */
export function LiveCanvas({
  url, draw, maxSide = 720, bg, children,
}: {
  url: string;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number, img: HTMLImageElement) => void;
  maxSide?: number;
  bg?: string;
  children?: ReactNode;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const drawRef = useRef(draw);
  drawRef.current = draw;
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const img = new Image();
    img.onload = () => { imgRef.current = img; setTick((n) => n + 1); };
    img.src = url;
  }, [url]);
  useEffect(() => {
    const c = ref.current;
    const img = imgRef.current;
    if (!c || !img) return;
    const s = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    c.width = Math.max(1, Math.round(img.naturalWidth * s));
    c.height = Math.max(1, Math.round(img.naturalHeight * s));
    const ctx = c.getContext("2d")!;
    if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, c.width, c.height); }
    drawRef.current(ctx, c.width, c.height, img);
  });
  void tick;
  return (
    <div className="rounded-xl border border-white/[0.08] bg-[#0b0f1a] p-3">
      <div className="relative mx-auto inline-block max-w-full">
        <canvas ref={ref} className="mx-auto block max-h-[360px] max-w-full rounded-lg" />
        {children}
      </div>
    </div>
  );
}

/** UYARI KUTUSU — sitede uyarı/dikkat/ipucu her yerde belirgin SARI (amber) kutudur. */
export function Warn({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <p role="note" className={`field--full flex items-start gap-2.5 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3.5 py-2.5 text-[13px] font-semibold leading-snug text-amber-200 ${className}`}>
      <span className="flex h-5 w-5 shrink-0 animate-pulse items-center justify-center rounded-full bg-amber-400 text-[13px] font-black text-slate-950 motion-reduce:animate-none" aria-hidden>!</span>
      <span>{children}</span>
    </p>
  );
}

/**
 * KENDİ ÖLÇÜM — genişlik × yükseklik; cm ya da mm girilir (virgül ya da nokta olur). Değerler mm olarak saklanır.
 * Yazarken ara değerler ("15,") bozulmaz; geçerli sayı oluşunca üst bileşene bildirilir.
 */
export function SizeInput({
  wMm, hMm, onChange, tr, maxMm = 2000, label,
}: {
  wMm: number; hMm: number; onChange: (w: number, h: number) => void; tr: boolean; maxMm?: number; label?: string;
}) {
  const [unit, setUnit] = useState<"cm" | "mm">("cm");
  const f = unit === "cm" ? 10 : 1;
  const show = (mm: number) => String(Math.round((mm / f) * 100) / 100).replace(".", ",");
  const [dw, setDw] = useState(show(wMm));
  const [dh, setDh] = useState(show(hMm));
  const parse = (t: string) => {
    const n = Number(t.replace(",", "."));
    return Number.isFinite(n) && n > 0 ? Math.min(maxMm, Math.max(5, Math.round(n * f * 10) / 10)) : null;
  };
  const commit = (a: string, b: string) => {
    const w = parse(a), h = parse(b);
    if (w && h) onChange(w, h);
  };
  const switchUnit = (u: "cm" | "mm") => {
    const nf = u === "cm" ? 10 : 1;
    setUnit(u);
    setDw(String(Math.round((wMm / nf) * 100) / 100).replace(".", ","));
    setDh(String(Math.round((hMm / nf) * 100) / 100).replace(".", ","));
  };
  const bad = !parse(dw) || !parse(dh);
  return (
    <div className="field field--full">
      <span>{label ?? (tr ? "Kendi ölçünüz" : "Your own size")}</span>
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-[110px] flex-1">
          <span className="mb-1 block text-[12px] text-slate-400">{tr ? "Genişlik" : "Width"} ({unit})</span>
          <input inputMode="decimal" value={dw} onChange={(e) => { setDw(e.target.value); commit(e.target.value, dh); }} />
        </label>
        <span className="pb-3 text-slate-400" aria-hidden>×</span>
        <label className="min-w-[110px] flex-1">
          <span className="mb-1 block text-[12px] text-slate-400">{tr ? "Yükseklik" : "Height"} ({unit})</span>
          <input inputMode="decimal" value={dh} onChange={(e) => { setDh(e.target.value); commit(dw, e.target.value); }} />
        </label>
        <div className="flex gap-1 pb-0.5" role="group" aria-label={tr ? "Birim" : "Unit"}>
          {(["cm", "mm"] as const).map((u) => (
            <button key={u} type="button" onClick={() => switchUnit(u)} className={`ph-btn ${unit === u ? "ph-btn--on" : ""}`}>{u}</button>
          ))}
        </div>
      </div>
      {bad ? <span className="field-hint ph-warn-text">{tr ? "Geçerli bir sayı yazın (örn. 15,5)." : "Enter a valid number (e.g. 15.5)."}</span> : <span className="field-hint">{wMm / 10} × {hMm / 10} cm</span>}
    </div>
  );
}
