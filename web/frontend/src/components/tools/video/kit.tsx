/**
 * VİDEO / SES ARAÇLARI ORTAK PARÇALARI.
 *
 * Seçim düzeni (Patron'un Kimlik aracı turundaki ölçüleri): her ayar KABARIK bir düğmedir
 * (kalın çerçeve, alt gölge, basınca çöker, sağda dolu ok), üstünde seçili değer yazar.
 * Basınca küçük pencere açılır; sayfa aşağı yukarı oynamaz.
 */
import { useEffect, useId, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Check, ChevronRight, X } from "lucide-react";

export type Lang = "tr" | "en";

export function Popup({
  open, title, onClose, children, closeLabel = "Kapat", wide,
}: {
  open: boolean; title: string; onClose: () => void; children: ReactNode; closeLabel?: string; wide?: boolean;
}) {
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);
  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div className="photo-skin vt-veil" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby={id} className={`vt-pop ${wide ? "vt-pop--wide" : ""}`}>
        <div className="vt-pop__head">
          <h2 id={id}>{title}</h2>
          <button type="button" onClick={onClose} aria-label={closeLabel} className="vt-pop__x">
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>
        <div className="vt-pop__body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

/** Kabarık düğme: solda seçileni anlatan küçük resim, ortada ad + seçili değer, sağda dolu ok. */
export function Key({
  icon, label, value, onClick, disabled,
}: {
  icon: ReactNode; label: string; value?: ReactNode; onClick: () => void; disabled?: boolean;
}) {
  return (
    <button type="button" className="vt-key" onClick={onClick} disabled={disabled} aria-haspopup="dialog">
      <span className="vt-key__icon" aria-hidden>{icon}</span>
      <span className="vt-key__text">
        <span className="vt-key__label">{label}</span>
        {value != null && value !== "" ? <span className="vt-key__value">{value}</span> : null}
      </span>
      <span className="vt-key__arrow" aria-hidden><ChevronRight className="h-4 w-4" strokeWidth={3} /></span>
    </button>
  );
}

/** Düğmeler yan yana (telefonda alt alta). */
export function Keys({ children }: { children: ReactNode }) {
  return <div className="field--full vt-keys">{children}</div>;
}

export type Opt<T> = { id: T; text: string; hint?: string; visual?: ReactNode };

/** Düğme + pencere + seçenek kartları. Seçince pencere kapanır. */
export function Pick<T extends string | number>({
  label, icon, value, options, onChange, lang = "tr", valueText,
}: {
  label: string; icon: ReactNode; value: T; options: Opt<T>[]; onChange: (v: T) => void; lang?: Lang; valueText?: string;
}) {
  const [open, setOpen] = useState(false);
  const cur = options.find((o) => o.id === value);
  return (
    <>
      <Key icon={icon} label={label} value={valueText ?? cur?.text} onClick={() => setOpen(true)} />
      <Popup open={open} title={label} onClose={() => setOpen(false)} closeLabel={lang === "tr" ? "Kapat" : "Close"} wide={options.length > 4}>
        <div role="radiogroup" aria-label={label} className={`vt-cards ${options.length > 4 ? "vt-cards--grid" : ""}`}>
          {options.map((o) => (
            <button
              key={String(o.id)}
              type="button"
              role="radio"
              aria-checked={o.id === value}
              data-opt={String(o.id)}
              className="vt-card"
              onClick={() => {
                onChange(o.id);
                setOpen(false);
              }}
            >
              {o.visual ? <span className="vt-card__visual" aria-hidden>{o.visual}</span> : null}
              <span className="min-w-0 flex-1">
                <span className="vt-card__text">{o.text}</span>
                {o.hint ? <span className="vt-card__hint">{o.hint}</span> : null}
              </span>
              <span className="vt-card__tick" aria-hidden>{o.id === value ? <Check className="h-3.5 w-3.5" strokeWidth={3.5} /> : null}</span>
            </button>
          ))}
        </div>
      </Popup>
    </>
  );
}

/** Düğme + pencere + serbest içerik ("Tamam" ile kapanır). */
export function Panel({
  label, icon, value, children, lang = "tr",
}: {
  label: string; icon: ReactNode; value?: ReactNode; children: ReactNode; lang?: Lang;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Key icon={icon} label={label} value={value} onClick={() => setOpen(true)} />
      <Popup open={open} title={label} onClose={() => setOpen(false)} closeLabel={lang === "tr" ? "Kapat" : "Close"}>
        <div className="vt-form">{children}</div>
        <button type="button" className="vt-done" onClick={() => setOpen(false)}>{lang === "tr" ? "Tamam" : "Done"}</button>
      </Popup>
    </>
  );
}

export function Range({
  label, value, min, max, step = 1, onChange, show,
}: {
  label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; show?: string;
}) {
  return (
    <label className="vt-range">
      <span className="vt-range__head"><span>{label}</span><span className="ph-chip ph-chip--accent">{show ?? value}</span></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

/** Uyarı ve ipucu: her yerde sarı. */
export function Note({ children }: { children: ReactNode }) {
  return (
    <p role="note" className="field--full vt-note">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

/** 9 noktalı konum seçici (yazı, logo). */
export const POSITIONS = ["tl", "tc", "tr", "ml", "mc", "mr", "bl", "bc", "br"] as const;
export type Position = (typeof POSITIONS)[number];

export function positionXY(pos: Position, W: number, H: number, w: number, h: number, pad: number): [number, number] {
  const x = pos[1] === "l" ? pad : pos[1] === "r" ? W - w - pad : (W - w) / 2;
  const y = pos[0] === "t" ? pad : pos[0] === "b" ? H - h - pad : (H - h) / 2;
  return [x, y];
}

const POS_NAMES: Record<Lang, Record<Position, string>> = {
  tr: { tl: "Sol üst", tc: "Üst orta", tr: "Sağ üst", ml: "Sol orta", mc: "Tam orta", mr: "Sağ orta", bl: "Sol alt", bc: "Alt orta", br: "Sağ alt" },
  en: { tl: "Top left", tc: "Top centre", tr: "Top right", ml: "Middle left", mc: "Centre", mr: "Middle right", bl: "Bottom left", bc: "Bottom centre", br: "Bottom right" },
};

export function PosDot({ pos }: { pos: Position }) {
  return (
    <span className="vt-posdot" data-pos={pos}><i /></span>
  );
}

export function PositionPick({ value, onChange, lang }: { value: Position; onChange: (p: Position) => void; lang: Lang }) {
  const [open, setOpen] = useState(false);
  const label = lang === "tr" ? "Yeri" : "Position";
  return (
    <>
      <Key icon={<PosDot pos={value} />} label={label} value={POS_NAMES[lang][value]} onClick={() => setOpen(true)} />
      <Popup open={open} title={label} onClose={() => setOpen(false)} closeLabel={lang === "tr" ? "Kapat" : "Close"}>
        <div className="vt-posgrid" role="radiogroup" aria-label={label}>
          {POSITIONS.map((p) => (
            <button key={p} type="button" role="radio" aria-checked={p === value} aria-label={POS_NAMES[lang][p]} title={POS_NAMES[lang][p]} onClick={() => { onChange(p); setOpen(false); }}>
              <PosDot pos={p} />
            </button>
          ))}
        </div>
      </Popup>
    </>
  );
}

export function fmtTime(t: number, tenths = true): string {
  if (!Number.isFinite(t) || t < 0) t = 0;
  const total = Math.round(t * 10) / 10;
  const h = Math.floor(total / 3600);
  const m = Math.floor(total / 60) % 60;
  const s = total % 60;
  const ss = tenths ? s.toFixed(1).padStart(4, "0") : String(Math.floor(s)).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

export function parseClock(text: string): number | null {
  const parts = text.trim().replace(",", ".").split(":").map(Number);
  if (!parts.length || parts.length > 3 || parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  return parts.reduce((s, n) => s * 60 + n, 0);
}

export function fmtSize(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(bytes < 10 * 1024 * 1024 ? 2 : 1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export const baseName = (name: string) => name.replace(/\.[^.]+$/, "") || "dosya";
