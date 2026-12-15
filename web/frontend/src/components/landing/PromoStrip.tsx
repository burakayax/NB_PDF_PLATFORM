import { useEffect, useState } from "react";
import { ArrowRight, Sparkles } from "lucide-react";
import { fetchPublicPromo, type PublicPromo } from "../../api/public";
import type { Language } from "../../i18n/landing";
import { targetHref } from "../../lib/linkTargets";

/**
 * VİTRİN DUYURUSU — yönetim panelinde yazılan "yeni araç / duyuru" kartı. Kapalıysa ya da hedefi
 * artık geçerli değilse (araç silinmiş) hiçbir şey çizilmez. Düğme sade bir bağlantıdır; hedef,
 * panelde seçilen araç/sayfadan her açılışta yeniden hesaplanır.
 */
let cached: Promise<PublicPromo | null> | null = null;

export function PromoStrip({ language }: { language: Language }) {
  const [promo, setPromo] = useState<PublicPromo | null>(null);
  useEffect(() => {
    cached ??= fetchPublicPromo().catch(() => null);
    let alive = true;
    void cached.then((p) => alive && setPromo(p));
    return () => {
      alive = false;
    };
  }, []);
  return promo ? <PromoCard promo={promo} language={language} /> : null;
}

/** Kartın kendisi: sitede de, panelin canlı önizlemesinde de aynı bileşen çizilir. */
export function PromoCard({ promo, language }: { promo: PublicPromo; language: Language }) {
  const tr = language === "tr";
  const title = (tr ? promo.titleTr : promo.titleEn) || promo.titleTr;
  const text = (tr ? promo.textTr : promo.textEn) || promo.textTr;
  const button = (tr ? promo.buttonTr : promo.buttonEn) || promo.buttonTr;
  const badge = (tr ? promo.badgeTr : promo.badgeEn) || promo.badgeTr;
  const href = targetHref(promo.target, language);
  if (!title || !href) return null;
  const external = promo.target.startsWith("url:");

  return (
    <div className="mx-auto mt-6 flex w-full max-w-3xl flex-col items-stretch gap-3 rounded-2xl border border-cyan-400/25 bg-gradient-to-r from-cyan-500/10 via-blue-500/10 to-violet-500/10 p-4 text-left shadow-[0_10px_40px_-20px_rgba(34,211,238,0.5)] sm:flex-row sm:items-center sm:gap-4">
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2">
          {badge ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-cyan-400/20 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-cyan-200">
              <Sparkles className="h-3 w-3" aria-hidden /> {badge}
            </span>
          ) : null}
          <span className="text-[15px] font-bold leading-snug text-white">{title}</span>
        </p>
        {text ? <p className="mt-1 text-[13px] leading-snug text-slate-300">{text}</p> : null}
      </div>
      <a
        href={href}
        {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
        className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-4 py-2.5 text-[13.5px] font-bold text-white transition hover:brightness-110"
      >
        {button} <ArrowRight className="h-4 w-4" aria-hidden />
      </a>
    </div>
  );
}
