import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Globe, Link2, Search, Wrench } from "lucide-react";
import { describeTarget, isKnownTarget, pageTargetOptions, toolTargetOptions } from "../../lib/linkTargets";

/**
 * HEDEF SEÇİCİ (panel) — "bu düğmeye basınca nereye gitsin?"
 * Aramalı açılır liste: önce site sayfaları, sonra tüm araçlar (araç kayıtlarından otomatik gelir),
 * en altta özel adres. Değer "tool:…", "page:…", "path:/…" ya da "url:https://…" biçimindedir.
 */
export function TargetPicker({
  value,
  onChange,
  allowExternal = true,
  placeholder = "Gideceği yeri seçin",
}: {
  value: string;
  onChange: (v: string) => void;
  /** false ise dış bağlantı (https://…) girişi gizlenir. */
  allowExternal?: boolean;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [custom, setCustom] = useState("");
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDoc);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const pages = useMemo(() => pageTargetOptions(), []);
  const tools = useMemo(() => toolTargetOptions(), []);
  const q = query.trim().toLocaleLowerCase("tr-TR");
  const shownPages = pages.filter((p) => p.label.toLocaleLowerCase("tr-TR").includes(q));
  const shownTools = tools.filter((t) => t.label.toLocaleLowerCase("tr-TR").includes(q));

  const pick = (v: string) => {
    onChange(v);
    setOpen(false);
    setQuery("");
  };

  const applyCustom = () => {
    const t = custom.trim();
    if (!t) return;
    if (/^https:\/\//i.test(t)) {
      if (allowExternal) pick(`url:${t}`);
    } else if (t.startsWith("/")) {
      pick(`path:${t}`);
    }
  };

  const known = value !== "" && isKnownTarget(value);
  const customInvalid = custom.trim() !== "" && !(custom.trim().startsWith("/") || (allowExternal && /^https:\/\//i.test(custom.trim())));

  return (
    <div ref={boxRef} className="relative min-w-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`flex w-full items-center justify-between gap-2 rounded-xl border bg-[var(--pv-yuzey2)] px-3 py-2.5 text-left text-[13px] focus:outline-none focus:border-[var(--pv-ana)] ${
          value && !known ? "border-[var(--pv-sari-c)]" : "border-[var(--pv-cizgi)]"
        }`}
      >
        <span className={`min-w-0 break-words ${value ? "font-semibold text-[var(--pv-yazi)]" : "text-[var(--pv-soluk)]"}`}>
          {value ? describeTarget(value) : placeholder}
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-[var(--pv-soluk)] transition ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {value && !known ? (
        <p className="mt-1 text-[11.5px] text-[var(--pv-sari)]">Bu hedef artık yok (araç kaldırılmış olabilir). Yeniden seçin.</p>
      ) : null}

      {open ? (
        <div className="absolute left-0 right-0 z-30 mt-1.5 overflow-hidden rounded-xl border border-[var(--pv-cizgi)] bg-slate-900 shadow-2xl [color-scheme:dark]">
          <div className="flex items-center gap-2 border-b border-[var(--pv-cizgi)] px-3 py-2">
            <Search className="h-4 w-4 shrink-0 text-[var(--pv-soluk)]" aria-hidden />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Araç ya da sayfa ara…"
              aria-label="Araç ya da sayfa ara"
              className="min-w-0 flex-1 bg-transparent text-[13px] text-[var(--pv-yazi)] placeholder:text-[var(--pv-soluk)] focus:outline-none"
            />
          </div>
          <div role="listbox" className="max-h-72 overflow-y-auto overscroll-contain py-1">
            {shownPages.length > 0 ? (
              <>
                <p className="flex items-center gap-1.5 px-3 pb-1 pt-2 text-[10.5px] font-bold uppercase tracking-wider text-[var(--pv-soluk)]">
                  <Globe className="h-3 w-3" aria-hidden /> Site sayfaları
                </p>
                {shownPages.map((p) => (
                  <Option key={p.value} label={p.label} active={value === p.value} onPick={() => pick(p.value)} />
                ))}
              </>
            ) : null}
            {shownTools.length > 0 ? (
              <>
                <p className="flex items-center gap-1.5 px-3 pb-1 pt-3 text-[10.5px] font-bold uppercase tracking-wider text-[var(--pv-soluk)]">
                  <Wrench className="h-3 w-3" aria-hidden /> Araçlar ({shownTools.length})
                </p>
                {shownTools.map((t) => (
                  <Option key={t.value} label={t.label} active={value === t.value} onPick={() => pick(t.value)} />
                ))}
              </>
            ) : null}
            {shownPages.length === 0 && shownTools.length === 0 ? (
              <p className="px-3 py-3 text-[12.5px] text-[var(--pv-soluk)]">“{query}” ile eşleşen araç ya da sayfa yok.</p>
            ) : null}
          </div>
          <div className="border-t border-[var(--pv-cizgi)] p-2.5">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--pv-soluk)]">
              <Link2 className="h-3 w-3" aria-hidden /> Listede yoksa özel adres
            </p>
            <div className="mt-1.5 flex gap-2">
              <input
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), applyCustom())}
                placeholder={allowExternal ? "/blog/yazi-adi  ya da  https://…" : "/blog/yazi-adi"}
                aria-label="Özel adres"
                className="min-w-0 flex-1 rounded-lg border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] px-2.5 py-1.5 text-[12.5px] text-[var(--pv-yazi)] focus:border-[var(--pv-ana)] focus:outline-none"
              />
              <button
                type="button"
                disabled={custom.trim() === "" || customInvalid}
                onClick={applyCustom}
                className="shrink-0 rounded-lg bg-[var(--pv-dugme)] px-3 py-1.5 text-[12px] font-semibold text-white disabled:opacity-40"
              >
                Kullan
              </button>
            </div>
            {customInvalid ? (
              <p className="mt-1 text-[11px] text-[var(--pv-sari)]">
                {allowExternal ? "Adres “/” ile ya da “https://” ile başlamalı." : "Adres “/” ile başlamalı."}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Option({ label, active, onPick }: { label: string; active: boolean; onPick: () => void }) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={active}
      onClick={onPick}
      className={`block w-full px-3 py-2 text-left text-[13px] hover:bg-white/[0.06] ${
        active ? "bg-[var(--pv-ana-z)] font-bold text-[var(--pv-ana)]" : "text-[var(--pv-yazi)]"
      }`}
    >
      {label}
    </button>
  );
}
