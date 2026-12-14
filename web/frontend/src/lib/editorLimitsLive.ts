/** PDF Düzenle günlük hakları — yönetim panelindeki değerler; ulaşılamazsa kod varsayılanları. */
export type EditorLimits = { guest: number; free: number; starter: number };
export const DEFAULT_EDITOR_LIMITS: EditorLimits = { guest: 1, free: 2, starter: 5 };

/** Çalışma anında geçerli değer (React dışındaki metin üreticileri için); SettingsContext her yüklemede günceller. */
let liveEditorLimits: EditorLimits = DEFAULT_EDITOR_LIMITS;
export function setLiveEditorLimits(raw: unknown): void {
  const l = raw as Partial<EditorLimits> | null | undefined;
  const pick = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : d);
  liveEditorLimits = l ? { guest: pick(l.guest, DEFAULT_EDITOR_LIMITS.guest), free: pick(l.free, DEFAULT_EDITOR_LIMITS.free), starter: pick(l.starter, DEFAULT_EDITOR_LIMITS.starter) } : DEFAULT_EDITOR_LIMITS;
}
export const getLiveEditorLimits = (): EditorLimits => liveEditorLimits;
