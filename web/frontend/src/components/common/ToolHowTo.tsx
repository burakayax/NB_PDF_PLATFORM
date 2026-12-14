import { useState } from "react";
import { ChevronDown, Lightbulb } from "lucide-react";
import type { Language } from "../../i18n/landing";
import { howToForTool, tipForTool } from "./toolHowToSteps";

/**
 * "NASIL ÇALIŞIR?" KARTI — her aracın başında duran, numaralı adım listesi.
 *
 * Amaç: bilgisayarla arası olmayan birinin de araca bakıp ne yapacağını
 * anlaması. Bu yüzden adımlar teknik terim içermez, kullanıcının EKRANDA NE
 * GÖRECEĞİNİ ve NEREYE BASACAĞINI söyler. Metinler tek yerde (toolHowToSteps)
 * tutulur; yeni araç eklerken oraya bir kayıt eklemek yeterlidir.
 */

export function ToolHowTo({
  slug,
  language,
  className = "",
  compact = false,
}: {
  /** SEO araç slug'ı (ör. "merge-pdf"). Karşılığı yoksa kart gösterilmez. */
  slug: string;
  language: Language;
  className?: string;
  /** Dar kolonlarda (yan panel) daha küçük tipografi. */
  compact?: boolean;
}) {
  const steps = howToForTool(slug, language);
  const tip = tipForTool(slug, language);
  // Mobilde kapalı başlar: yükleme alanı ilk ekranda görünsün diye adımlar açılır menüde.
  const [open, setOpen] = useState(false);
  if (!steps || steps.length === 0) return null;
  const tr = language === "tr";

  return (
    <section
      aria-label={tr ? "Nasıl çalışır" : "How it works"}
      data-howto
      className={`rounded-2xl border border-cyan-400/20 bg-gradient-to-b from-cyan-500/[0.09] to-transparent ${compact ? "p-3.5" : "p-4 sm:p-5"} ${className}`}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`flex min-h-[44px] w-full items-center gap-2 text-left sm:pointer-events-none sm:mb-3 sm:min-h-0 ${open ? "mb-3" : ""}`}
      >
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-400/25">
          <Lightbulb className="h-4 w-4" />
        </span>
        <p className={`font-bold text-white ${compact ? "text-[12px]" : "text-[14px]"}`}>
          {tr ? "Nasıl çalışır?" : "How it works"}
        </p>
        <ChevronDown className={`ml-auto h-4 w-4 text-cyan-300 transition-transform sm:hidden ${open ? "rotate-180" : ""}`} />
      </button>
      <ol className={`${compact ? "space-y-2" : "grid gap-2.5 sm:grid-cols-3"} ${open ? "" : compact ? "hidden sm:block" : "hidden sm:grid"}`}>
        {steps.map((step, i) => (
          <li key={i} className={compact ? "flex gap-2.5" : "flex gap-2.5 rounded-xl bg-white/[0.02] p-2.5"}>
            <span
              className={`mt-px flex shrink-0 items-center justify-center rounded-full bg-cyan-500/20 font-bold text-cyan-200 ${
                compact ? "h-4 w-4 text-[11px]" : "h-5 w-5 text-[12px]"
              }`}
            >
              {i + 1}
            </span>
            <span className="min-w-0">
              <span className={`block font-semibold text-slate-100 ${compact ? "text-[12px]" : "text-[13px]"}`}>
                {step.title}
              </span>
              <span className={`block leading-relaxed text-slate-400 ${compact ? "text-[12px]" : "text-[12px]"}`}>
                {step.detail}
              </span>
            </span>
          </li>
        ))}
      </ol>
      {tip && (
        <p
          className={`mt-3 rounded-xl border border-amber-400/25 bg-amber-400/[0.07] px-3.5 py-2.5 text-[12px] leading-relaxed text-amber-100/90 ${open ? "" : "hidden sm:block"}`}
        >
          <span className="font-bold text-amber-300">{tr ? "İpucu: " : "Tip: "}</span>
          {tip}
        </p>
      )}
    </section>
  );
}
