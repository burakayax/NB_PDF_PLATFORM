import { ExternalLink } from "lucide-react";
import type { Language } from "../../i18n/landing";
import { localizedPath } from "../../seo/enSlugs.mjs";
import { trackGAEvent, trackUpgradeClick } from "../../lib/analytics";

/**
 * PLAN SINIRI BİLGİSİ — sarı, tek cümle, "Paketleri gör" yeni sekmede açılır.
 * ENGELLEMEZ: sınır aşıldığında ilk N dosya/sayfa işlenir, kullanıcı baştan bilgilendirilir.
 */
export function PlanLimitNotice({ language, text, source, className = "" }: { language: Language; text: string | null; source: string; className?: string }) {
  if (!text) return null;
  const tr = language === "tr";
  return (
    <p role="status" data-plan-limit-notice className={`rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-2.5 text-[13px] text-amber-200 ${className}`}>
      {text}{" "}
      <a
        href={localizedPath("/pricing", tr ? "tr" : "en")}
        target="_blank"
        rel="noopener"
        onClick={() => { trackGAEvent("plan_limit_notice_click", { source }); trackUpgradeClick(`limit_notice:${source}`); }}
        className="inline-flex items-center gap-1 font-semibold text-amber-100 underline underline-offset-2 hover:text-white"
      >
        {tr ? "Paketleri gör" : "See plans"}
        <ExternalLink className="h-3.5 w-3.5" aria-hidden />
      </a>
    </p>
  );
}
