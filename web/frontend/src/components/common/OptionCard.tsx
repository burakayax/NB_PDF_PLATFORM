import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, X } from "lucide-react";
import { OptionButton } from "../ui/optionButton";

/**
 * Seçenek düğmesi: seçili olanın küçük resmi ve adı; kartın tamamı kabarık bir düğmedir. Basınca seçenekler küçük bir pencerede açılır;
 * sayfadaki hiçbir şey yerinden oynamaz. Pencere dışına basmak, çarpı ya da Esc kapatır.
 */
export function OptionCard({ standard, id, visual, title, summary, open, onToggle, onClose, closeLabel, children }: { standard?: boolean; id?: string; visual: ReactNode; title: string; summary: string; open: boolean; onToggle: () => void; onClose: () => void; closeLabel: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  return (
    <>
      {standard ? (
        <OptionButton id={id} className="nbs-option--art" visual={visual} title={title} summary={summary} aria-expanded={open} onClick={onToggle} />
      ) : (
      <button
        id={id}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={onToggle}
        className="group mb-1 flex w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-2xl border-2 border-cyan-500/60 bg-cyan-500/10 p-2 text-left shadow-[0_4px_0_0_#0e7490] transition hover:-translate-y-0.5 hover:border-cyan-400 hover:bg-cyan-500/20 hover:shadow-[0_6px_0_0_#0e7490] active:translate-y-1 active:shadow-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300"
      >
        <span className="flex h-[70px] w-[60px] shrink-0 items-center justify-center rounded-xl border border-white/10 bg-slate-900 text-cyan-300" aria-hidden>
          {visual}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[12px] font-semibold text-slate-400">{title}</span>
          <span className="block text-[14px] font-bold leading-snug text-white">{summary}</span>
        </span>
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-cyan-500 text-slate-950 group-hover:bg-cyan-400" aria-hidden>
          <ChevronDown className="h-4 w-4" strokeWidth={3} />
        </span>
      </button>
      )}
      {open && createPortal(
        <div className="photo-skin fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-3" onClick={onClose}>
          <div role="dialog" aria-modal="true" aria-label={title} className="flex max-h-[90vh] w-full max-w-lg flex-col gap-3 overflow-y-auto rounded-2xl border border-white/10 bg-slate-900 p-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between gap-3">
              <p className="text-[15px] font-bold text-white">{title}</p>
              <button type="button" autoFocus onClick={onClose} aria-label={closeLabel} className="cursor-pointer rounded-md p-1.5 text-slate-300 hover:bg-white/10">
                <X className="h-5 w-5" />
              </button>
            </div>
            {children}
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
