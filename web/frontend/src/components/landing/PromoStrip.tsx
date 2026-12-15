import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowRight, Sparkles, X } from "lucide-react";
import { fetchPublicPromo, type PublicPromo } from "../../api/public";
import type { Language } from "../../i18n/landing";
import { targetHref } from "../../lib/linkTargets";

/**
 * DUYURU ÇUBUĞU — yönetim panelinde yazılan "yeni araç / duyuru" kaydı, sitenin en üstünde tam genişlikte çıkar.
 * Kapalıysa ya da hedefi artık geçerli değilse (araç silinmiş) hiçbir şey çizilmez. Hedef, panelde seçilen
 * araç/sayfadan her açılışta yeniden hesaplanır. Ziyaretçi X ile kapatırsa AYNI duyuru (başlık+yazı+hedef)
 * bir daha gösterilmez; duyuru değişince yeniden görünür.
 *
 * Yerleşim:
 *  - "fixed"  ana sayfalar: sayfanın en üstüne sabitlenir; yüksekliği --promo-h değişkenine yazılır, böylece
 *             sabit üst menü ve sayfa içeriği çubuğun altına kayar. Sistem duyurusu (Sistem > Duyuru) da açıksa çubuk onun altına dizilir.
 *  - "inline" çalışma alanı (giriş yapmış üye): içerik akışının en üstünde.
 *  - "preview" yönetim paneli önizlemesi: kapatma düğmesi yok, akışta.
 */
const DISMISS_KEY = "nb-promo-dismissed";
let cached: Promise<PublicPromo | null> | null = null;

/** Testler için: yeniden sunucudan okutur. */
export function resetPromoCache() {
  cached = null;
}

export function promoSignature(p: PublicPromo): string {
  const s = [p.titleTr, p.titleEn, p.textTr, p.textEn, p.target].join("\u0001");
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return String(h >>> 0);
}

function isDismissed(p: PublicPromo): boolean {
  try {
    return localStorage.getItem(DISMISS_KEY) === promoSignature(p);
  } catch {
    return false;
  }
}

type Variant = "fixed" | "inline" | "preview";

export function PromoStrip({ language, variant = "fixed" }: { language: Language; variant?: Exclude<Variant, "preview"> }) {
  const [promo, setPromo] = useState<PublicPromo | null>(null);
  useEffect(() => {
    cached ??= fetchPublicPromo().catch(() => null);
    let alive = true;
    void cached.then((p) => alive && setPromo(p && !isDismissed(p) ? p : null));
    return () => {
      alive = false;
    };
  }, []);
  const dismiss = useCallback(() => {
    setPromo((p) => {
      if (p) {
        try {
          localStorage.setItem(DISMISS_KEY, promoSignature(p));
        } catch {
          /* özel gezinti: sadece bu oturum için kapanır */
        }
      }
      return null;
    });
  }, []);
  return promo ? <PromoCard promo={promo} language={language} variant={variant} onDismiss={dismiss} /> : null;
}

/** Sistem duyurusu (üstte yüzen kutu) varsa yüksekliği; çubuk onun altına dizilir. */
function useSystemBannerHeight(enabled: boolean): number {
  const [h, setH] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const find = () =>
      document.querySelector<HTMLElement>('[aria-label="Sistem duyurusu"], [aria-label="System announcement"]');
    const measure = () => {
      const el = find();
      setH(el ? Math.round(el.getBoundingClientRect().height) : 0);
    };
    measure();
    const mo = new MutationObserver(measure);
    mo.observe(document.body, { childList: true, subtree: true });
    window.addEventListener("resize", measure);
    return () => {
      mo.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [enabled]);
  return h;
}

/** Çubuğun kendisi: sitede de, panelin canlı önizlemesinde de aynı bileşen çizilir. */
export function PromoCard({
  promo,
  language,
  variant = "preview",
  onDismiss,
}: {
  promo: PublicPromo;
  language: Language;
  variant?: Variant;
  onDismiss?: () => void;
}) {
  const tr = language === "tr";
  const title = (tr ? promo.titleTr : promo.titleEn) || promo.titleTr;
  const text = (tr ? promo.textTr : promo.textEn) || promo.textTr;
  const button = (tr ? promo.buttonTr : promo.buttonEn) || promo.buttonTr;
  const badge = (tr ? promo.badgeTr : promo.badgeEn) || promo.badgeTr;
  const href = targetHref(promo.target, language);
  const ref = useRef<HTMLDivElement>(null);
  const isFixed = variant === "fixed";
  const sysH = useSystemBannerHeight(isFixed && !!title && !!href);

  // Sabit çubuk: yüksekliği (sistem duyurusu dahil) sayfaya bildir; üst menü ve içerik buna göre kayar.
  useLayoutEffect(() => {
    if (!isFixed || !ref.current) return;
    const el = ref.current;
    const set = () => document.documentElement.style.setProperty("--promo-h", `${sysH + el.offsetHeight}px`);
    set();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(set) : null;
    ro?.observe(el);
    return () => {
      ro?.disconnect();
      document.documentElement.style.removeProperty("--promo-h");
    };
  }, [isFixed, sysH, title, text]);

  if (!title || !href) return null;
  const external = promo.target.startsWith("url:");

  return (
    <div
      ref={ref}
      role="region"
      aria-label={tr ? "Duyuru" : "Announcement"}
      data-promo-bar={variant}
      style={isFixed ? { top: sysH } : undefined}
      className={`nb-promo-bar relative isolate w-full overflow-hidden text-left text-white ${
        isFixed ? "fixed inset-x-0 z-[60]" : variant === "inline" ? "rounded-xl" : "rounded-xl"
      }`}
    >
      <span aria-hidden className="nb-promo-sheen pointer-events-none absolute inset-0" />
      <div className="relative mx-auto flex max-w-7xl items-center gap-2.5 px-3 py-2 sm:gap-4 sm:px-6 sm:py-2.5">
        <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
          {badge ? (
            <span className="hidden shrink-0 items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide ring-1 ring-white/30 min-[420px]:inline-flex">
              <Sparkles className="h-3 w-3" aria-hidden /> {badge}
            </span>
          ) : null}
          <p className="min-w-0 text-[13px] leading-snug sm:text-sm">
            <span className="font-bold [overflow-wrap:anywhere]">{title}</span>
            {text ? <span className="hidden text-white/90 sm:inline"> — {text}</span> : null}
          </p>
        </div>
        <a
          href={href}
          {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
          className="inline-flex min-h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-white px-3.5 py-1.5 text-[13px] font-bold text-blue-700 shadow-md transition hover:bg-blue-50 hover:shadow-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          {button} <ArrowRight className="h-4 w-4" aria-hidden />
        </a>
        {onDismiss ? (
          <button
            type="button"
            onClick={onDismiss}
            aria-label={tr ? "Duyuruyu kapat" : "Dismiss announcement"}
            className="-mr-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/85 transition hover:bg-white/15 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
          >
            <X className="h-4.5 w-4.5" aria-hidden />
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** Ana sayfa üstünde çubuk kadar boşluk bırakır (üst menü ayrıca kayar). */
export function PromoSpacer() {
  return <div aria-hidden className="w-full" style={{ height: "var(--promo-h, 0px)" }} />;
}
