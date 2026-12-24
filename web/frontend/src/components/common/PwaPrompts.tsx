import { useEffect, useRef, useState } from "react";
import {
  Download,
  RefreshCw,
  Share,
  X,
} from "lucide-react";
import { usePwaInstall } from "../../pwa/usePwaInstall";
import { usePwaUpdate } from "../../pwa/usePwaUpdate";
import {
  COOKIE_CONSENT_CHANGED_EVENT,
  isCookieConsentDecided,
} from "../../hooks/useCookieConsent";

/**
 * Yükleme banner'ı yalnızca kullanıcı çerez tercihini verdikten SONRA çıkmalı:
 * aksi halde çerez bildirimi (App, alt-orta) ile aynı anda görünüp çakışıyordu.
 * Çerez kararı verilince kısa bir gecikmeyle hazır olur (iki banner'ın aynı karede
 * görünmesini önler). Geri dönen ziyaretçide karar kalıcı olduğundan hemen hazırdır.
 */
function useInstallBannerGate(): boolean {
  const [decided, setDecided] = useState<boolean>(() =>
    isCookieConsentDecided(),
  );
  const [ready, setReady] = useState<boolean>(false);

  useEffect(() => {
    if (decided) {
      return;
    }
    const sync = () => {
      if (isCookieConsentDecided()) {
        setDecided(true);
      }
    };
    window.addEventListener(COOKIE_CONSENT_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(COOKIE_CONSENT_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, [decided]);

  useEffect(() => {
    if (!decided) {
      setReady(false);
      return;
    }
    const id = window.setTimeout(() => setReady(true), 600);
    return () => window.clearTimeout(id);
  }, [decided]);

  return ready;
}

// Global bileşenler (BackToTopButton gibi) Router/context dışında render edildiğinden
// dili i18n context yerine <html lang> üzerinden okur ve değişimini izler.
function useHtmlLang(): "tr" | "en" {
  const [lang, setLang] = useState<"tr" | "en">(() =>
    typeof document !== "undefined" && document.documentElement.lang === "en"
      ? "en"
      : "tr",
  );
  useEffect(() => {
    const el = document.documentElement;
    const sync = () => setLang(el.lang === "en" ? "en" : "tr");
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(el, { attributes: true, attributeFilter: ["lang"] });
    return () => observer.disconnect();
  }, []);
  return lang;
}

const COPY = {
  tr: {
    installTitle: "Uygulamayı yükle",
    installBody: "Tek dokunuşla açılır.",
    install: "Yükle",
    iosTitle: "Ana ekrana ekle",
    iosBody: "iPhone/iPad'de birkaç saniyede ana ekranına ekle:",
    iosStep1: "Safari'nin altındaki Paylaş simgesine dokun",
    iosStep2: "Menüde “Ana Ekrana Ekle”yi seç",
    iosStep3: "Sağ üstten “Ekle”ye dokun",
    close: "Kapat",
    updateTitle: "Yeni sürüm hazır",
    updateBody: "Bu güncellemede:",
    refresh: "Güncelle",
  },
  en: {
    installTitle: "Install the app",
    installBody: "Opens in one tap.",
    install: "Install",
    iosTitle: "Add to Home Screen",
    iosBody: "Add it to your iPhone/iPad home screen in a few seconds:",
    iosStep1: "Tap the Share icon at the bottom of Safari",
    iosStep2: "Choose “Add to Home Screen” in the menu",
    iosStep3: "Tap “Add” in the top-right",
    close: "Close",
    updateTitle: "New version available",
    updateBody: "In this update:",
    refresh: "Update",
  },
} as const;

function InstallBanner({ lang }: { lang: "tr" | "en" }) {
  const { canShow, iosManual, promptInstall, dismiss } = usePwaInstall();
  const consentReady = useInstallBannerGate();
  const t = COPY[lang];
  // Yönetim paneli (/nbadmin) ayrı bir uygulama olarak yüklenir: metin ona göre.
  const adminApp = typeof window !== "undefined" && window.__nbAdminPwa === true;
  const bannerRef = useRef<HTMLDivElement | null>(null);
  const visible = canShow && consentReady;
  // Şerit sabit konumda olduğundan sayfanın en altındaki içeriği (ör. "Böl" düğmesi)
  // örter: şerit yüksekliği kadar alt boşluk bırak (yalnız dar ekran; geniş ekranda sol alt köşede küçük).
  useEffect(() => {
    if (!visible) return;
    const el = bannerRef.current;
    if (!el) return;
    const body = document.body;
    const prev = body.style.paddingBottom;
    const apply = () => {
      const narrow = window.matchMedia("(max-width: 639px)").matches;
      body.style.paddingBottom = narrow ? `${el.offsetHeight + 24}px` : prev;
      // Alta yapışan düğmeler (ör. «PDF'i Böl») şeridin üstünde dursun.
      document.documentElement.style.setProperty("--pwa-banner-h", narrow ? `${el.offsetHeight + 12}px` : "0px");
    };
    apply();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(apply) : null;
    ro?.observe(el);
    window.addEventListener("resize", apply);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", apply);
      body.style.paddingBottom = prev;
      document.documentElement.style.removeProperty("--pwa-banner-h");
    };
  }, [visible]);
  // Çerez onayı verilene (ve kısa gecikme geçene) kadar gösterme — çakışmayı önler.
  if (!visible) {
    return null;
  }
  return (
    <div
      ref={bannerRef}
      role="dialog"
      aria-label={adminApp ? "Yönetim uygulamasını yükle" : iosManual ? t.iosTitle : t.installTitle}
      // Sol alt: sağ alt köşe araç asistanı ile "yukarı çık" düğmesinindir.
      className="pwa-install-banner fixed [@media(max-height:480px)]:hidden inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-[60] sm:inset-x-auto sm:bottom-6 sm:left-6 sm:w-[340px]"
    >
      <div className="relative overflow-hidden rounded-2xl border border-nb-primary/25 bg-nb-panel p-2.5 shadow-[0_18px_44px_-14px_rgba(0,0,0,0.6)] sm:p-3">
        <span className="absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-cyan-400 via-indigo-500 to-purple-500" aria-hidden />
        <div className="flex items-center gap-3">
          <img src={adminApp ? "/icons/admin-icon-192.png" : "/emblem.png"} alt="" className="h-9 w-9 shrink-0 object-contain" />
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-bold leading-tight text-white">
              {adminApp ? (lang === "en" ? "Install the admin app" : "Yönetim uygulamasını yükle") : iosManual ? t.iosTitle : t.installTitle}
            </p>
            <p className={`mt-0.5 text-[12px] leading-snug text-nb-muted ${iosManual ? "max-sm:hidden" : ""}`}>
              {iosManual ? t.iosBody : t.installBody}
            </p>
          </div>
          {iosManual ? null : (
            <button
              type="button"
              onClick={() => void promptInstall()}
              className="nb-transition inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full bg-gradient-to-b from-nb-primary to-nb-primary-hover px-3.5 text-[13px] font-bold text-[#0b1220] hover:brightness-105 focus:outline-none focus-visible:ring-2 focus-visible:ring-nb-primary/50"
            >
              <Download className="h-4 w-4" aria-hidden /> {t.install}
            </button>
          )}
          <button
            type="button"
            onClick={dismiss}
            aria-label={t.close}
            className="nb-transition -mr-1 flex h-11 w-9 shrink-0 items-center justify-center rounded-lg text-nb-muted hover:bg-white/[0.06] hover:text-nb-text"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        </div>

        {iosManual ? (
          /* iOS Safari programatik kurulumu desteklemez → net, adım adım yönerge.
             (Sahte "buton" yerine ne yapılacağını açıkça gösterir.) */
          <details className="group mt-2">
          <summary className="flex min-h-[40px] cursor-pointer list-none items-center gap-1.5 text-[12.5px] font-semibold text-nb-accent [&::-webkit-details-marker]:hidden">
            {lang === "en" ? "How to add?" : "Nasıl eklenir?"}
          </summary>
          <ol className="mt-1 space-y-1.5">
            {[t.iosStep1, t.iosStep2, t.iosStep3].map((label, i) => (
              <li key={label} className="flex items-center gap-2.5">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-nb-primary/15 text-[12px] font-bold text-nb-accent">
                  {i + 1}
                </span>
                <span className="flex items-center gap-1.5 text-[12.5px] leading-snug text-nb-text">
                  {label}
                  {i === 0 ? <Share className="h-3.5 w-3.5 shrink-0 text-nb-primary" aria-hidden /> : null}
                </span>
              </li>
            ))}
          </ol>
          </details>
        ) : null}
      </div>
    </div>
  );
}

function UpdateToast({ lang }: { lang: "tr" | "en" }) {
  const { updateReady, applyUpdate } = usePwaUpdate();
  const [hidden, setHidden] = useState(false);
  const [notes, setNotes] = useState<string[]>([]);
  const t = COPY[lang];

  // Yeni sürüm hazır olunca "neler değişti"yi version.json'dan çek (taze, cache'siz).
  useEffect(() => {
    if (!updateReady) return;
    let alive = true;
    fetch(`/version.json?cb=${Date.now()}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { notes?: Record<string, string[]> } | null) => {
        const list = data?.notes?.[lang];
        if (alive && Array.isArray(list)) setNotes(list);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [updateReady, lang]);

  if (!updateReady || hidden) {
    return null;
  }
  return (
    <div
      role="status"
      className="pwa-update-toast fixed inset-x-3 top-[max(1rem,env(safe-area-inset-top))] z-[70] mx-auto max-w-sm rounded-2xl border border-nb-primary/30 bg-gradient-to-br from-nb-panel/95 to-nb-bg/95 p-4 shadow-[0_18px_44px_-10px_rgba(34,211,238,0.35)] backdrop-blur-xl sm:inset-x-auto sm:right-6"
    >
      <div className="flex items-start gap-3">
        <RefreshCw className="mt-0.5 h-5 w-5 shrink-0 text-nb-primary" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-white">{t.updateTitle}</p>
          {notes.length > 0 && (
            <>
              <p className="mt-0.5 text-[12px] text-nb-muted">{t.updateBody}</p>
              <ul className="mt-1.5 space-y-1">
                {notes.map((n, i) => (
                  <li key={i} className="flex gap-1.5 text-[12px] leading-snug text-slate-300">
                    <span className="mt-[6px] h-1 w-1 shrink-0 rounded-full bg-nb-primary" aria-hidden />
                    <span>{n}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <button
          type="button"
          onClick={() => setHidden(true)}
          aria-label={t.close}
          className="nb-transition -mr-1 -mt-1 shrink-0 rounded-lg p-1 text-nb-muted hover:bg-white/[0.06] hover:text-nb-text"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>
      <button
        type="button"
        onClick={applyUpdate}
        className="nb-transition mt-3 w-full rounded-xl bg-nb-primary px-4 py-2.5 text-sm font-bold text-[#0b1220] hover:bg-nb-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-nb-primary/50"
      >
        {t.refresh}
      </button>
    </div>
  );
}

/** PWA yükleme banner'ı + güncelleme bildirimi. main.tsx'te tek kez render edilir. */
export function PwaPrompts() {
  const lang = useHtmlLang();
  return (
    <>
      <InstallBanner lang={lang} />
      <UpdateToast lang={lang} />
    </>
  );
}
