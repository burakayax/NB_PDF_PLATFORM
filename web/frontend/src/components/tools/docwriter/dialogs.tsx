/** Yazı editörü — pencereler: grafik verisi, simge seçici. */
import { useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { CHART_PALETTE, CHART_TYPES, DEFAULT_CHART, renderChartSvg, sanitizeChart, type ChartSpec, type ChartType } from "./chartModel";

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-3" onMouseDown={(e) => e.target === e.currentTarget && onClose()} role="dialog" aria-modal="true" aria-label={title}>
      <div className={`flex max-h-[92vh] w-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-slate-900 shadow-2xl ${wide ? "max-w-5xl" : "max-w-xl"}`}>
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
          <h3 className="text-sm font-semibold text-white">{title}</h3>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10" aria-label="Kapat" data-tip="Kapat"><X className="h-4 w-4" /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto p-4">{children}</div>
      </div>
    </div>
  );
}

const inp = "w-full rounded-md border border-white/10 bg-slate-800 px-2.5 py-2 text-sm text-white outline-none focus:border-violet-400";

// ── Grafik ──────────────────────────────────────────────────────────────────

export function ChartDialog({ initial, onSave, onClose }: { initial?: ChartSpec; onSave: (s: ChartSpec) => void; onClose: () => void }) {
  const [spec, setSpec] = useState<ChartSpec>(() => sanitizeChart(initial ?? DEFAULT_CHART));
  const pie = spec.type === "pie" || spec.type === "donut";
  const cats = spec.categories;
  const set = (p: Partial<ChartSpec>) => setSpec((s) => ({ ...s, ...p }));
  const setCell = (si: number, ci: number, v: string) =>
    setSpec((s) => ({ ...s, series: s.series.map((se, i) => (i === si ? { ...se, values: se.values.map((x, j) => (j === ci ? (v === "" || v === "-" ? 0 : Number(v.replace(",", "."))) || 0 : x)) } : se)) }));

  const paste = (e: React.ClipboardEvent) => {
    const text = e.clipboardData.getData("text/plain");
    if (!text.includes("\t") && !text.includes("\n")) return;
    e.preventDefault();
    const rows = text.trim().split(/\r?\n/).map((r) => r.split("\t"));
    if (rows.length < 2 || rows[0]!.length < 2) return;
    const head = rows[0]!;
    const body = rows.slice(1);
    setSpec((s) =>
      sanitizeChart({
        ...s,
        categories: body.map((r) => r[0] ?? ""),
        series: head.slice(1, 9).map((name, si) => ({ name, values: body.map((r) => Number(String(r[si + 1] ?? "").replace(/\./g, "").replace(",", ".")) || 0) })),
      }),
    );
  };

  return (
    <Modal title="Grafik ekle / düzenle" onClose={onClose} wide>
      <div className="grid gap-4 md:grid-cols-[1fr_340px]">
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {CHART_TYPES.map((t) => (
              <button key={t.id} type="button" onClick={() => set({ type: t.id as ChartType })} className={`rounded-md px-3 py-2 text-sm ${spec.type === t.id ? "bg-violet-600 text-white" : "bg-white/10 text-slate-200 hover:bg-white/15"}`}>{t.tr}</button>
            ))}
          </div>
          <label className="block text-xs text-slate-300">Başlık<input className={`${inp} mt-1`} value={spec.title} onChange={(e) => set({ title: e.target.value })} /></label>
          <div className="flex gap-4 text-xs text-slate-200">
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={spec.showLegend} onChange={(e) => set({ showLegend: e.target.checked })} />Gösterge</label>
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={spec.showValues} onChange={(e) => set({ showValues: e.target.checked })} />Değerleri yaz</label>
          </div>
          <p className="text-xs text-slate-300">Excel'den kopyalayıp tablonun üstüne yapıştırabilirsiniz (ilk satır seri adları, ilk sütun kategoriler).</p>
          <div className="overflow-auto rounded-lg border border-white/10" onPaste={paste}>
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="bg-slate-800">
                  <th className="w-28 p-1 text-left font-medium text-slate-400">Kategori</th>
                  {(pie ? spec.series.slice(0, 1) : spec.series).map((s, si) => (
                    <th key={si} className="min-w-[90px] p-1">
                      <div className="flex items-center gap-1">
                        <input type="color" value={s.color || CHART_PALETTE[si % CHART_PALETTE.length]} onChange={(e) => setSpec((p) => ({ ...p, series: p.series.map((x, i) => (i === si ? { ...x, color: e.target.value } : x)) }))} className="h-5 w-5 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0" aria-label="Seri rengi" data-tip="Seri rengi" />
                        <input className={inp} value={s.name} onChange={(e) => setSpec((p) => ({ ...p, series: p.series.map((x, i) => (i === si ? { ...x, name: e.target.value } : x)) }))} />
                        {!pie && spec.series.length > 1 && <button type="button" className="text-slate-400 hover:text-red-300" onClick={() => setSpec((p) => ({ ...p, series: p.series.filter((_, i) => i !== si) }))} aria-label="Seriyi sil"><X className="h-3 w-3" /></button>}
                      </div>
                    </th>
                  ))}
                  <th className="w-8" />
                </tr>
              </thead>
              <tbody>
                {cats.map((c, ci) => (
                  <tr key={ci} className="border-t border-white/5">
                    <td className="p-1"><input className={inp} value={c} onChange={(e) => setSpec((p) => ({ ...p, categories: p.categories.map((x, i) => (i === ci ? e.target.value : x)) }))} /></td>
                    {(pie ? spec.series.slice(0, 1) : spec.series).map((s, si) => (
                      <td key={si} className="p-1"><input className={inp} inputMode="decimal" value={String(s.values[ci] ?? 0)} onChange={(e) => setCell(si, ci, e.target.value)} /></td>
                    ))}
                    <td className="p-1 text-center">{cats.length > 1 && <button type="button" className="text-slate-400 hover:text-red-300" onClick={() => setSpec((p) => ({ ...p, categories: p.categories.filter((_, i) => i !== ci), series: p.series.map((x) => ({ ...x, values: x.values.filter((_, i) => i !== ci) })) }))} aria-label="Satırı sil"><X className="h-3 w-3" /></button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex gap-2">
            <button type="button" disabled={cats.length >= 30} onClick={() => setSpec((p) => sanitizeChart({ ...p, categories: [...p.categories, `Kategori ${p.categories.length + 1}`], series: p.series.map((x) => ({ ...x, values: [...x.values, 0] })) }))} className="rounded-md bg-white/10 px-2.5 py-1.5 text-xs text-slate-100 hover:bg-white/15 disabled:opacity-40">+ Satır</button>
            {!pie && <button type="button" disabled={spec.series.length >= 8} onClick={() => setSpec((p) => ({ ...p, series: [...p.series, { name: `Seri ${p.series.length + 1}`, values: p.categories.map(() => 0) }] }))} className="rounded-md bg-white/10 px-2.5 py-1.5 text-xs text-slate-100 hover:bg-white/15 disabled:opacity-40">+ Seri</button>}
          </div>
        </div>
        <div>
          <div className="rounded-xl bg-white p-2" dangerouslySetInnerHTML={{ __html: renderChartSvg(sanitizeChart(spec), 520, 300).replace(/width="520" height="300"/, 'width="100%" height="auto"') }} />
          <button type="button" onClick={() => onSave(sanitizeChart(spec))} className="mt-3 w-full rounded-lg bg-violet-600 py-2 text-sm font-semibold text-white hover:bg-violet-500">Kaydet</button>
        </div>
      </div>
    </Modal>
  );
}

// ── Simgeler ────────────────────────────────────────────────────────────────

const chars = (s: string) => Array.from(s.replace(/\s+/g, ""));
export const SYMBOL_GROUPS: { name: string; items: string[] }[] = [
  { name: "Sık kullanılan", items: chars("© ® ™ § ¶ † ‡ • ◦ ‣ … – — ‘ ’ “ ” « » ‹ › ° ± × ÷ ≠ ≈ ≤ ≥ ∞ ✓ ✗ ✔ ✘ ★ ☆ ♥ ♦ ♣ ♠ ☎ ✉ ☑ ☐ ☒") },
  { name: "Matematik", items: chars("+ − × ÷ = ≠ ≈ ≡ < > ≤ ≥ ± ∓ √ ∛ ∑ ∏ ∫ ∬ ∂ ∆ ∇ ∞ ∝ ∈ ∉ ⊂ ⊃ ⊆ ⊇ ∪ ∩ ∅ ∀ ∃ ∧ ∨ ¬ ⇒ ⇔ ∴ ∵ ‰ ′ ″ ½ ⅓ ⅔ ¼ ¾ ⅛ ⅜ ⅝ ⅞ ² ³ ¹ ⁰ ⁴ ⁵ ⁶ ⁷ ⁸ ⁹ ₀ ₁ ₂ ₃ ₄ ₅ ₆ ₇ ₈ ₉ π") },
  { name: "Oklar", items: chars("← ↑ → ↓ ↔ ↕ ↖ ↗ ↘ ↙ ⇐ ⇑ ⇒ ⇓ ⇔ ⇕ ➔ ➜ ➝ ➞ ➤ ➢ ▲ ▼ ◀ ▶ ◄ ► ↩ ↪ ↺ ↻ ⟵ ⟶ ⟷") },
  { name: "Para birimleri", items: chars("₺ $ € £ ¥ ¢ ₹ ₽ ₩ ₪ ₫ ₴ ₦ ฿ ₡ ₱ ₲ ₵ ₸ ₿ ¤") },
  { name: "Yunan harfleri", items: chars("Α Β Γ Δ Ε Ζ Η Θ Ι Κ Λ Μ Ν Ξ Ο Π Ρ Σ Τ Υ Φ Χ Ψ Ω α β γ δ ε ζ η θ ι κ λ μ ν ξ ο π ρ σ ς τ υ φ χ ψ ω") },
  { name: "Şekiller", items: chars("■ □ ▪ ▫ ▬ ▭ ▲ △ ▼ ▽ ◆ ◇ ○ ● ◎ ◉ ◐ ◑ ★ ☆ ✦ ✧ ✪ ✩ ❖ ❤ ♡ ♥ ♦ ♣ ♠ ☀ ☁ ☂ ☃ ☘ ☯ ☮ ☺ ☻ ♀ ♂ ♪ ♫ ✂ ✈ ✎ ✏ ✐ ✿ ❀ ❁ ❂") },
  { name: "İşaretler", items: chars("✓ ✔ ✗ ✘ ✕ ✖ ✚ ✛ ✜ ❌ ❎ ☑ ☐ ☒ ⚠ ⚡ ⚑ ⚐ ☎ ☏ ✆ ✉ ⌂ ⌚ ⌛ ☕ ⚙ ⚖ ⚓ ⚽ ♻ ♿ ☢ ☣ ☠ ⏰") },
  { name: "Harfler (Latin)", items: chars("Ç ç Ğ ğ İ ı Ö ö Ş ş Ü ü Â â Î î Û û À Á Ä È É Ê Ë Ì Í Ï Ò Ó Ô Ù Ú Ñ ñ ß Æ æ Ø ø Å å Œ œ Ł ł Ž ž Š š Č č Ć ć Đ đ Ő ő Ű ű ª º") },
  { name: "Çizgi / kutu", items: chars("─ │ ┌ ┐ └ ┘ ├ ┤ ┬ ┴ ┼ ═ ║ ╔ ╗ ╚ ╝ ╠ ╣ ╦ ╩ ╬ ░ ▒ ▓ █ ▀ ▄ ▌ ▐") },
];

export function SymbolDialog({ onPick, onClose }: { onPick: (c: string) => void; onClose: () => void }) {
  const [g, setG] = useState(0);
  const [hex, setHex] = useState("");
  const [recent, setRecent] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem("docwriter:recent") ?? "[]") as string[]; } catch { return []; }
  });
  const pick = (c: string) => {
    onPick(c);
    const r = [c, ...recent.filter((x) => x !== c)].slice(0, 16);
    setRecent(r);
    try { localStorage.setItem("docwriter:recent", JSON.stringify(r)); } catch { /* yok say */ }
  };
  const fromHex = () => {
    const n = parseInt(hex.replace(/^u\+?|^0x/i, ""), 16);
    if (Number.isFinite(n) && n > 31 && n < 0x110000) { pick(String.fromCodePoint(n)); setHex(""); }
  };
  return (
    <Modal title="Simge ve özel karakter ekle" onClose={onClose}>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {SYMBOL_GROUPS.map((x, i) => (
          <button key={x.name} type="button" onClick={() => setG(i)} className={`rounded-md px-3 py-1.5 text-sm ${g === i ? "bg-violet-600 text-white" : "bg-white/10 text-slate-200 hover:bg-white/15"}`}>{x.name}</button>
        ))}
      </div>
      <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-8">
        {SYMBOL_GROUPS[g]!.items.map((c) => (
          <button key={c} type="button" onClick={() => pick(c)} className="flex h-12 items-center justify-center rounded-lg bg-slate-800 text-2xl text-white hover:bg-violet-600" title={`U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}`}>{c}</button>
        ))}
      </div>
      {recent.length > 0 && (
        <div className="mt-4">
          <p className="mb-1 text-xs text-slate-300">Son kullanılan</p>
          <div className="flex flex-wrap gap-1">{recent.map((c) => <button key={c} type="button" onClick={() => pick(c)} className="h-10 w-10 rounded-md bg-slate-800 text-xl text-white hover:bg-violet-600">{c}</button>)}</div>
        </div>
      )}
      <div className="mt-4 flex items-center gap-2 text-sm text-slate-200">
        Unicode kodu (ör. 20BA)
        <input className={`${inp} w-28`} value={hex} onChange={(e) => setHex(e.target.value)} onKeyDown={(e) => e.key === "Enter" && fromHex()} />
        <button type="button" onClick={fromHex} className="rounded-md bg-white/10 px-2.5 py-1.5 hover:bg-white/15">Ekle</button>
      </div>
      <p className="mt-3 text-xs text-slate-400">Renkli emoji PDF'te desteklenmez; yukarıdaki simgeler PDF'e doğru basılır.</p>
    </Modal>
  );
}
