/** İşlem günlüğü görünümü için saf yardımcılar (test edilir). */
import { dayHeading } from "../lib/istanbulRange";

export type DiffRow = { label: string; before: string; after: string };

const PAIRS: Array<[string, string]> = [["before", "after"], ["old", "new"], ["from", "to"], ["previous", "next"], ["oldValue", "newValue"]];

function str(v: unknown): string {
  if (v === null || v === undefined) return "—";
  if (typeof v === "string") return v === "" ? "(boş)" : v;
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

/**
 * Ek bilgiden "eski → yeni" farkını çıkarır. before/after (veya old/new, from/to) çiftleri yoksa boş döner;
 * nesne olarak verilmişlerse alan alan karşılaştırılır, yalnız değişenler gösterilir.
 */
export function extractDiff(meta: unknown): DiffRow[] {
  if (!meta || typeof meta !== "object" || Array.isArray(meta)) return [];
  const m = meta as Record<string, unknown>;
  for (const [a, b] of PAIRS) {
    if (!(a in m) || !(b in m)) continue;
    const before = m[a];
    const after = m[b];
    const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
    if (isObj(before) && isObj(after)) {
      const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
      return keys
        .filter((k) => str(before[k]) !== str(after[k]))
        .map((k) => ({ label: k, before: str(before[k]), after: str(after[k]) }));
    }
    return [{ label: "Değer", before: str(before), after: str(after) }];
  }
  return [];
}

/** Fark dışındaki ek bilgiler: "anahtar: değer" satırları. */
export function extractDetails(meta: unknown): Array<[string, string]> {
  if (!meta || typeof meta !== "object" || Array.isArray(meta)) return [];
  const skip = new Set(PAIRS.flat());
  return Object.entries(meta as Record<string, unknown>)
    .filter(([k]) => !skip.has(k))
    .map(([k, v]) => [k, str(v)] as [string, string]);
}

export type DayGroup<T> = { key: string; label: string; items: T[] };

/** Kayıtları İstanbul gününe göre gruplar (sıra korunur: yeni → eski). */
export function groupByDay<T extends { createdAt: string }>(rows: T[], now: Date = new Date()): DayGroup<T>[] {
  const out: DayGroup<T>[] = [];
  for (const r of rows) {
    const { key, label } = dayHeading(r.createdAt, now);
    const last = out[out.length - 1];
    if (last && last.key === key) last.items.push(r);
    else out.push({ key, label, items: [r] });
  }
  return out;
}
