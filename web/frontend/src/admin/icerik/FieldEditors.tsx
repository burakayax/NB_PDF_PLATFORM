import { ArrowDown, ArrowUp, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useId } from "react";
import { fillToolCount, useGuestToolCount, useToolCount } from "../../lib/useToolCount";
import { Pill, PvBtn } from "../shell/ui";
import {
  TOKEN_BUTTONS,
  getStr,
  isSame,
  normalizeText,
  readList,
  setAt,
  tokensFromDisplay,
  tokensToDisplay,
  unsetAt,
  type Cms,
  type Lang,
  type ListRow,
} from "./cmsDraft";
import type { SectionDef, TextField } from "./homeSections";

const BOX =
  "w-full rounded-[10px] border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] px-3 text-sm text-[var(--pv-yazi)] outline-none placeholder:text-[var(--pv-soluk)] focus:border-[var(--pv-ana)]";

function useResolved() {
  const n = useToolCount();
  const f = useGuestToolCount();
  return (raw: string) => fillToolCount(raw, n, f);
}

/** Uzunluk sayacı: önerilen sınırı aşınca amber uyarı (kırmızı değil; yazılabilir, sitede taşabilir). */
function Counter({ len, soft, hard }: { len: number; soft: number; hard: number }) {
  const over = len > soft;
  return (
    <span className={`text-xs tabular-nums ${over ? "font-semibold text-[var(--pv-sari)]" : "text-[var(--pv-soluk)]"}`}>
      {len} / {soft} önerilen{over ? ` — uzun; sitede taşabilir ya da kırpılabilir (en çok ${hard})` : ""}
    </span>
  );
}

function TextBox({
  id,
  value,
  multiline,
  hard,
  placeholder,
  onChange,
  onFocus,
  onBlur,
  label,
}: {
  id: string;
  value: string;
  multiline?: boolean;
  hard: number;
  placeholder?: string;
  onChange: (v: string) => void;
  onFocus?: () => void;
  onBlur?: () => void;
  label: string;
}) {
  const common = {
    id,
    value,
    maxLength: hard + 40,
    placeholder,
    "aria-label": label,
    onFocus,
    onBlur,
    onChange: (e: { target: { value: string } }) => onChange(e.target.value),
  };
  return multiline ? <textarea {...common} rows={3} className={`${BOX} min-h-[84px] resize-y py-2`} /> : <input {...common} className={`${BOX} h-10`} />;
}

export function TextRow({ field, lang, cms, onSet, onFocusLang }: { field: TextField; lang: Lang; cms: Cms; onSet: (next: Cms) => void; onFocusLang?: () => void }) {
  const uid = useId();
  const resolve = useResolved();
  const path = field.path(lang);
  const stored = getStr(cms, path);
  const def = field.getDefault(lang);
  const custom = stored.trim() !== "" && normalizeText(stored) !== normalizeText(def);
  const shownRaw = stored.trim() ? stored : def;
  const shown = tokensToDisplay(shownRaw);
  const hasToken = /\{(toolCount|freeCount)\}/.test(shownRaw) || field.tokens;
  const len = resolve(shownRaw).length;
  const set = (raw: string) => onSet(setAt(cms, path, raw));

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={uid} className="text-sm font-semibold text-[var(--pv-yazi)]">
          {field.label}
        </label>
        {custom ? <Pill tone="blue">Değiştirildi</Pill> : <Pill tone="gray">Varsayılan</Pill>}
        {hasToken && /\{(toolCount|freeCount)\}/.test(shownRaw) ? <Pill tone="green" dot={false}>Otomatik sayı içerir</Pill> : null}
      </div>
      <p className="text-xs text-[var(--pv-soluk)]">{field.where}</p>
      <TextBox
        id={uid}
        label={field.label}
        value={shown}
        multiline={field.multiline}
        hard={field.hard}
        onFocus={() => {
          onFocusLang?.();
          if (!stored.trim()) set(def);
        }}
        onBlur={() => {
          if (!stored.trim() || normalizeText(stored) === normalizeText(def)) onSet(setAt(cms, path, ""));
        }}
        onChange={(v) => set(tokensFromDisplay(v))}
      />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Counter len={len} soft={field.soft} hard={field.hard} />
        {field.tokens
          ? TOKEN_BUTTONS.map((t) => (
              <button
                key={t.raw}
                type="button"
                onClick={() => set(`${stored.trim() ? stored : def}${t.raw}`)}
                className="rounded-md border border-[var(--pv-cizgi)] px-2 py-0.5 text-xs font-semibold text-[var(--pv-ana)] hover:bg-[var(--pv-ana-z)]"
                title="Bu sayı sitede kendiliğinden hesaplanır; buradan değişmez"
              >
                + {t.shown.replace(/[[\]]/g, "").toLocaleLowerCase("tr")}
              </button>
            ))
          : null}
        {custom ? (
          <button type="button" onClick={() => onSet(unsetAt(cms, path))} className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--pv-soluk)] hover:text-[var(--pv-yazi)]">
            <RotateCcw className="h-3 w-3" aria-hidden /> Varsayılana dön
          </button>
        ) : null}
      </div>
      {/\{(toolCount|freeCount)\}/.test(shownRaw) ? (
        <p className="text-xs text-[var(--pv-soluk)]">
          Sitede şöyle görünür: <span className="text-[var(--pv-yazi)]">{resolve(shownRaw)}</span>
        </p>
      ) : null}
    </div>
  );
}

export function ListEditor({ section, lang, cms, onSet, onFocusLang }: { section: SectionDef; lang: Lang; cms: Cms; onSet: (next: Cms) => void; onFocusLang?: () => void }) {
  const list = section.list!;
  const path = list.path(lang);
  const fallback = list.fallback(lang);
  const rows = readList(cms, path, fallback);
  const custom = !isSame(rows, fallback);
  const write = (next: ListRow[]) => onSet(setAt(cms, path, next));
  const setCell = (i: number, key: string, v: string) => write(rows.map((r, j) => (j === i ? { ...r, [key]: v } : r)));
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= rows.length) return;
    const next = [...rows];
    [next[i], next[j]] = [next[j], next[i]];
    write(next);
  };
  const emptyRow = (): ListRow => Object.fromEntries(list.rowFields.map((f) => [f.key, ""]));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-semibold text-[var(--pv-yazi)]">
          {list.noun} listesi ({rows.length})
        </p>
        {custom ? <Pill tone="blue">Değiştirildi</Pill> : <Pill tone="gray">Varsayılan</Pill>}
        {custom ? (
          <button type="button" onClick={() => onSet(unsetAt(cms, path))} className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--pv-soluk)] hover:text-[var(--pv-yazi)]">
            <RotateCcw className="h-3 w-3" aria-hidden /> Listeyi varsayılana döndür
          </button>
        ) : null}
      </div>
      {rows.map((row, i) => (
        <div key={i} className="rounded-xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wide text-[var(--pv-soluk)]">
              {list.noun} {i + 1}
            </p>
            {list.canAddRemove ? (
              <div className="flex items-center gap-1">
                <PvBtn aria-label="Yukarı taşı" disabled={i === 0} onClick={() => move(i, -1)} className="h-8 w-8 px-0">
                  <ArrowUp className="h-4 w-4" aria-hidden />
                </PvBtn>
                <PvBtn aria-label="Aşağı taşı" disabled={i === rows.length - 1} onClick={() => move(i, 1)} className="h-8 w-8 px-0">
                  <ArrowDown className="h-4 w-4" aria-hidden />
                </PvBtn>
                <PvBtn aria-label={`${list.noun} ${i + 1} sil`} tone="danger" onClick={() => write(rows.filter((_, j) => j !== i))} className="h-8 w-8 px-0">
                  <Trash2 className="h-4 w-4" aria-hidden />
                </PvBtn>
              </div>
            ) : null}
          </div>
          <div className="space-y-3">
            {list.rowFields.map((f) => {
              const v = row[f.key] ?? "";
              return (
                <div key={f.key} className="space-y-1">
                  <label className="text-xs font-semibold text-[var(--pv-yazi)]" htmlFor={`${section.id}-${lang}-${i}-${f.key}`}>
                    {f.label}
                  </label>
                  <TextBox id={`${section.id}-${lang}-${i}-${f.key}`} label={`${list.noun} ${i + 1} ${f.label}`} value={v} multiline={f.multiline} hard={f.hard} onFocus={onFocusLang} onChange={(x) => setCell(i, f.key, x)} />
                  <Counter len={v.length} soft={f.soft} hard={f.hard} />
                </div>
              );
            })}
          </div>
        </div>
      ))}
      {list.canAddRemove ? (
        <PvBtn onClick={() => rows.length < 30 && write([...rows, emptyRow()])} disabled={rows.length >= 30}>
          <Plus className="h-4 w-4" aria-hidden /> {list.noun} ekle
        </PvBtn>
      ) : (
        <p className="text-xs text-[var(--pv-soluk)]">Kartların simgeleri ve sırası sabittir; yalnız yazıları değişir.</p>
      )}
      {list.canAddRemove && rows.some((r) => list.rowFields.some((f) => !(r[f.key] ?? "").trim())) ? (
        <p className="rounded-lg border border-[var(--pv-sari-c)] bg-[var(--pv-sari-z)] px-3 py-2 text-xs text-[var(--pv-sari)]">Soru ve cevap birlikte dolu olmalı; boş satırlar kaydedilmez. Doldurun ya da satırı silin.</p>
      ) : null}
    </div>
  );
}
