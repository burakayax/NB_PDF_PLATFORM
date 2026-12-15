import { PRESET_LABEL, type RangePreset } from "./istanbulRange";

export type DateRangeValue = { preset: RangePreset; fromYmd: string; toYmd: string };

export const EMPTY_RANGE: DateRangeValue = { preset: "all", fromYmd: "", toYmd: "" };

const PRESETS: RangePreset[] = ["all", "today", "last7", "last30", "thisMonth", "lastMonth", "custom"];

const chip = (on: boolean) =>
  `rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
    on
      ? "border-[var(--pv-ana)] bg-[var(--pv-ana-z)] text-[var(--pv-ana)]"
      : "border-[var(--pv-cizgi)] text-[var(--pv-yazi)] hover:bg-[var(--pv-yuzey2)]"
  }`;

/** Tarih hızlı seçici: Tümü / Bugün / Son 7 gün / ... / Özel aralık (İstanbul günleri). */
export function DateRangeChips({ value, onChange }: { value: DateRangeValue; onChange: (v: DateRangeValue) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Tarih aralığı">
      {PRESETS.map((p) => (
        <button key={p} type="button" aria-pressed={value.preset === p} className={chip(value.preset === p)} onClick={() => onChange({ ...value, preset: p })}>
          {PRESET_LABEL[p]}
        </button>
      ))}
      {value.preset === "custom" ? (
        <span className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--pv-soluk)]">
          <input
            type="date"
            aria-label="Başlangıç günü"
            value={value.fromYmd}
            onChange={(e) => onChange({ ...value, fromYmd: e.target.value })}
            className="rounded-lg border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] px-2 py-1 text-xs text-[var(--pv-yazi)] [color-scheme:dark]"
          />
          –
          <input
            type="date"
            aria-label="Bitiş günü"
            value={value.toYmd}
            onChange={(e) => onChange({ ...value, toYmd: e.target.value })}
            className="rounded-lg border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] px-2 py-1 text-xs text-[var(--pv-yazi)] [color-scheme:dark]"
          />
        </span>
      ) : null}
    </div>
  );
}
