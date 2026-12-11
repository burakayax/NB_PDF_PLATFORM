/**
 * VİDEO / SES ARAÇLARI ORTAK PARÇALARI.
 *
 * Seçim düzeni: her ayar panelde açıkça görünür (düğme grubu, sürgü). Hiçbir ayar pencere,
 * karartma ya da bulanıklıkla açılmaz; önizleme hep görünür kalır.
 */
import { type ReactNode } from "react";
import { AlertTriangle, ChevronRight } from "lucide-react";

export type Lang = "tr" | "en";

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

/**
 * Seçenekler panelde AÇIK durur: pencere, karartma ya da bulanıklık yok; kullanıcı ayarı
 * değiştirirken önizlemeyi görür.
 */
export function Pick<T extends string | number>({
  label, icon, value, options, onChange, valueText,
}: {
  label: string; icon: ReactNode; value: T; options: Opt<T>[]; onChange: (v: T) => void; lang?: Lang; valueText?: string;
}) {
  const cur = options.find((o) => o.id === value);
  return (
    <div className="vt-set" data-setting={label}>
      <p className="vt-set__label">
        <span aria-hidden className="vt-set__icon">{icon}</span>
        {label}
        {valueText ? <b>{valueText}</b> : null}
      </p>
      <div role="radiogroup" aria-label={label} className="vt-chips">
        {options.map((o) => (
          <button key={String(o.id)} type="button" role="radio" aria-checked={o.id === value} data-opt={String(o.id)} title={o.hint} className="vt-chip-btn" onClick={() => onChange(o.id)}>
            {o.visual ? <span className="vt-chip-btn__visual" aria-hidden>{o.visual}</span> : null}
            <span>{o.text}</span>
          </button>
        ))}
      </div>
      {cur?.hint ? <p className="vt-set__hint">{cur.hint}</p> : null}
    </div>
  );
}

/** Başlıklı ayar grubu (sürgüler, onay kutusu); her zaman açık. */
export function Panel({
  label, icon, children,
}: {
  label: string; icon: ReactNode; value?: ReactNode; children: ReactNode; lang?: Lang;
}) {
  return (
    <div className="vt-set" data-setting={label}>
      <p className="vt-set__label"><span aria-hidden className="vt-set__icon">{icon}</span>{label}</p>
      <div className="vt-form">{children}</div>
    </div>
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

/** "Yalnız bir aralıkta": iki kutu, saniye olarak. */
export function SecondsRange({ start, end, duration, onChange, lang }: { start: number; end: number; duration: number; onChange: (start: number, end: number) => void; lang: Lang }) {
  const tr = lang === "tr";
  const max = Math.round(duration * 10) / 10;
  const box = (label: string, value: number, set: (v: number) => void) => (
    <label>
      {label}
      <input type="number" inputMode="decimal" min={0} max={max} step={0.5} defaultValue={Math.round(value * 10) / 10}
        onChange={(e) => { const v = Number(e.target.value.replace(",", ".")); if (e.target.value !== "" && Number.isFinite(v)) set(Math.min(max, Math.max(0, v))); }} />
    </label>
  );
  return (
    <div className="vt-seconds" data-setting="seconds">
      {box(tr ? "Başlangıç (saniye)" : "Start (seconds)", start, (v) => onChange(v, end))}
      {box(tr ? "Bitiş (saniye)" : "End (seconds)", end || duration, (v) => onChange(start, v))}
    </div>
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

export function PositionPick({ value, onChange, lang }: { value: Position | null; onChange: (p: Position) => void; lang: Lang }) {
  const label = lang === "tr" ? "Yeri" : "Position";
  return (
    <div className="vt-set" data-setting={label}>
      <p className="vt-set__label">
        {label}
        <b>{value ? POS_NAMES[lang][value] : lang === "tr" ? "Elle" : "Custom"}</b>
      </p>
      <div className="vt-posgrid" role="radiogroup" aria-label={label}>
        {POSITIONS.map((p) => (
          <button key={p} type="button" role="radio" aria-checked={p === value} data-opt={p} aria-label={POS_NAMES[lang][p]} title={POS_NAMES[lang][p]} onClick={() => onChange(p)}>
            <PosDot pos={p} />
          </button>
        ))}
      </div>
      <p className="vt-set__hint">{lang === "tr" ? "Ya da önizlemede sürükleyin." : "Or drag it on the preview."}</p>
    </div>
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
