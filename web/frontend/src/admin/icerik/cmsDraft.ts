/**
 * Ana sayfa yazıları için saf yardımcılar (ekransız, test edilebilir).
 * Kayıt biçimi DEĞİŞMEDİ: aynı içerik kaydı (landing.[dil].…, workspace.…, assets.…) okunur ve yazılır.
 */

export type Cms = Record<string, unknown>;
export type Lang = "tr" | "en";

export function cloneCms<T>(x: T): T {
  return JSON.parse(JSON.stringify(x)) as T;
}

function isObj(x: unknown): x is Record<string, unknown> {
  return x !== null && typeof x === "object" && !Array.isArray(x);
}

export function getAt(root: Cms | null | undefined, path: readonly string[]): unknown {
  let cur: unknown = root;
  for (const k of path) {
    if (!isObj(cur)) return undefined;
    cur = cur[k];
  }
  return cur;
}

export function getStr(root: Cms | null | undefined, path: readonly string[]): string {
  const v = getAt(root, path);
  return typeof v === "string" ? v : "";
}

/** Yolu yoksa oluşturarak değeri yazar; yeni bir kopya döner (eskisi bozulmaz). */
export function setAt(root: Cms, path: readonly string[], value: unknown): Cms {
  const next = cloneCms(root);
  let cur = next as Record<string, unknown>;
  path.forEach((k, i) => {
    if (i === path.length - 1) {
      cur[k] = value;
      return;
    }
    if (!isObj(cur[k])) cur[k] = {};
    cur = cur[k] as Record<string, unknown>;
  });
  return next;
}

/** Yolun sonundaki anahtarı siler (varsayılana döner). */
export function unsetAt(root: Cms, path: readonly string[]): Cms {
  const next = cloneCms(root);
  let cur: unknown = next;
  for (let i = 0; i < path.length - 1; i++) {
    if (!isObj(cur)) return next;
    cur = cur[path[i]];
  }
  if (isObj(cur)) delete cur[path[path.length - 1]];
  return next;
}

/** Ekranda gösterilen okunur adlar ↔ metindeki gerçek yer tutucular. Patron `{…}` kod görmez. */
const TOKENS: Array<[string, string]> = [
  ["{toolCount}", "[ARAÇ SAYISI]"],
  ["{freeCount}", "[ÜYELİKSİZ ARAÇ SAYISI]"],
];
export const TOKEN_BUTTONS = TOKENS.map(([raw, shown]) => ({ raw, shown }));

export function tokensToDisplay(text: string): string {
  return TOKENS.reduce((acc, [raw, shown]) => acc.split(raw).join(shown), text);
}
export function tokensFromDisplay(text: string): string {
  return TOKENS.reduce((acc, [raw, shown]) => acc.split(shown).join(raw), text);
}

/**
 * Eski kayıtlarda bazı yazılar dilden bağımsız tek alanda duruyordu (homepage.heroTitle vb.).
 * Site bunları iki dile de uyguluyordu; yeni ekran dile özel alan kullanır. Sonuç AYNI kalacak biçimde
 * eski değeri iki dile de taşır ve eski alanı temizler. Kaydedilmedikçe sunucudaki kayıt değişmez.
 */
export function migrateLegacy(input: Cms): Cms {
  let cms = cloneCms(input);
  const move = (legacyPath: string[], target: string[]) => {
    const v = getStr(cms, legacyPath).trim();
    if (!v) return;
    for (const lang of ["tr", "en"] as const) {
      const path = ["landing", lang, ...target];
      if (!getStr(cms, path).trim()) cms = setAt(cms, path, v);
    }
    cms = setAt(cms, legacyPath, "");
  };
  move(["homepage", "heroTitle"], ["hero", "headline"]);
  move(["homepage", "heroSubtitle"], ["hero", "description"]);
  move(["homepage", "productName"], ["navbar", "productLabel"]);
  move(["TOOLSStrip", "headline"], ["features", "title"]);
  return cms;
}

export function isSame(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Boşluk/satır sonu farkı "değişiklik" sayılmasın. */
export function normalizeText(s: string): string {
  return s.replace(/\r\n/g, "\n").trim();
}

export type ListRow = Record<string, string>;

/** Liste (özellik kartları, sık sorulan sorular): kayıtlı varsa onu, yoksa varsayılanı verir. */
export function readList(cms: Cms, path: string[], fallback: ListRow[]): ListRow[] {
  const v = getAt(cms, path);
  if (Array.isArray(v) && v.length > 0) {
    return v.map((r) => (isObj(r) ? { ...(r as ListRow) } : {}));
  }
  return fallback.map((r) => ({ ...r }));
}

export function customizedCount(cms: Cms, paths: string[][]): number {
  return paths.filter((p) => {
    const v = getAt(cms, p);
    return Array.isArray(v) ? v.length > 0 : typeof v === "string" ? v.trim() !== "" : v != null;
  }).length;
}

/** İki kayıt arasında hangi yolların farklı olduğunu sayar (sürüm karşılaştırması için). */
export function diffCount(a: Cms, b: Cms, paths: string[][]): number {
  return paths.filter((p) => !isSame(getAt(a, p) ?? "", getAt(b, p) ?? "")).length;
}

/** Çalışma alanı araç kartı yazısı (dilden bağımsız). */
export type ToolField = "title" | "description" | "button";
export function getToolField(cms: Cms, toolId: string, field: ToolField): string {
  const own = getStr(cms, ["workspace", "TOOLS", toolId, field]);
  // Eski kayıtlarda düğme yazısı "buttonText" adıyla durabilir; site ikisini de okur.
  return own || (field === "button" ? getStr(cms, ["workspace", "TOOLS", toolId, "buttonText"]) : "");
}
export function setToolField(cms: Cms, toolId: string, field: ToolField, value: string): Cms {
  const next = setAt(cms, ["workspace", "TOOLS", toolId, field], value);
  return field === "button" ? unsetAt(next, ["workspace", "TOOLS", toolId, "buttonText"]) : next;
}
export function toolsWithOverrides(cms: Cms): string[] {
  const t = getAt(cms, ["workspace", "TOOLS"]);
  if (!isObj(t)) return [];
  return Object.keys(t).filter((id) => {
    const o = t[id];
    return isObj(o) && ["title", "description", "button", "buttonText"].some((f) => typeof o[f] === "string" && (o[f] as string).trim() !== "");
  });
}
