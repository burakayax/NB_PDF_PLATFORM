import type { ReactNode } from "react";
import { Lock } from "lucide-react";
import { useToolBlock } from "../../lib/deviceToolAccess";
import type { Language } from "../../i18n/landing";

/**
 * Cihazda çalışan araçlar için paket kilidi çerçevesi. Araç, panelden bu paket için kapatılmışsa
 * içerik yerine bilgi kartı gösterilir. Kapatılmamışsa (varsayılan) çocukları aynen çizer.
 */
export function ToolPlanGate({ slug, language, children }: { slug: string; language: Language; children: ReactNode }) {
  const block = useToolBlock(slug);
  if (!block) return <>{children}</>;
  const tr = language === "tr";
  return (
    <section data-testid="tool-plan-closed" role="alert" className="mx-auto my-6 w-full max-w-xl rounded-3xl border border-white/10 bg-slate-900/80 p-6 text-center sm:p-8">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-400/35 bg-amber-500/12 text-amber-300">
        <Lock className="h-7 w-7" aria-hidden />
      </div>
      <p className="mt-4 text-base font-semibold text-amber-200">
        {block === "maintenance"
          ? tr ? "Bu araç bakım nedeniyle geçici olarak kapalı." : "This tool is temporarily unavailable for maintenance."
          : block === "adminOnly"
            ? tr ? "Bu araç henüz herkese açılmadı." : "This tool is not available to the public yet."
            : tr ? "Bu araç mevcut paketinizde kapalı." : "This tool is not included in your current plan."}
      </p>
      <p className="mt-2 text-sm leading-relaxed text-slate-300">
        {block !== "plan"
          ? tr ? "Lütfen daha sonra tekrar deneyin." : "Please try again later."
          : tr ? "Paketler sayfasından daha üst bir pakete geçerek kullanabilirsiniz." : "You can use it by moving to a higher plan on the pricing page."}
      </p>
      {block !== "plan" ? null : <a href={tr ? "/pricing" : "/en/pricing"} className="mt-5 inline-flex rounded-xl bg-white/10 px-4 py-2 text-sm font-semibold text-white ring-1 ring-white/15 hover:bg-white/15">
        {tr ? "Paketleri gör" : "See plans"}
      </a>}
    </section>
  );
}
