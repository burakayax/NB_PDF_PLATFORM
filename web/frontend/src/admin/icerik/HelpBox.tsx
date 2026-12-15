import { HelpCircle, X } from "lucide-react";
import { useState } from "react";

/** Ekranın üstündeki 3 adımlık sade "Nasıl kullanılır" kutusu; kapatılabilir, kapatılınca üstte küçük bir "?" kalır. */
export function HelpBox({ storageKey, steps }: { storageKey: string; steps: [string, string, string] }) {
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(storageKey) !== "closed";
    } catch {
      return true;
    }
  });
  const set = (v: boolean) => {
    setOpen(v);
    try {
      localStorage.setItem(storageKey, v ? "open" : "closed");
    } catch {
      /* özel mod */
    }
  };
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => set(true)}
        className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-[var(--pv-cizgi)] px-3 text-sm font-semibold text-[var(--pv-soluk)] hover:text-[var(--pv-yazi)]"
      >
        <HelpCircle className="h-4 w-4" aria-hidden /> Nasıl kullanılır?
      </button>
    );
  }
  return (
    <section aria-label="Nasıl kullanılır" className="rounded-2xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] p-4">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-bold text-[var(--pv-yazi)]">Nasıl kullanılır?</p>
        <button type="button" onClick={() => set(false)} aria-label="Kutuyu kapat" className="rounded-lg p-1 text-[var(--pv-soluk)] hover:text-[var(--pv-yazi)]">
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>
      <ol className="mt-3 grid gap-3 sm:grid-cols-3">
        {steps.map((s, i) => (
          <li key={i} className="flex items-start gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--pv-ana-z)] text-sm font-bold text-[var(--pv-ana)]">{i + 1}</span>
            <span className="text-sm text-[var(--pv-yazi)]">{s}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
