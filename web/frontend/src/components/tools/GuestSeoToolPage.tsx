import { ToolPlanGate } from "./ToolPlanGate";
import { ToolLangLink } from "../common/ToolLangLink";
import { ThemeToggle } from "../common/ThemeToggle";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Lock, ShieldCheck, Sparkles, Zap } from "lucide-react";
import type { Language } from "../../i18n/landing";
import {
  getToolSeo,
  getRelatedToolLinks,
  getGuideSlugsForTool,
  getToolGuide,
  useToolSeoReady,
} from "../../seo/toolSeoRuntime";
import { ToolHowTo } from "../common/ToolHowTo";
import { ToolScore } from "../common/ToolScore";
import { SiteFooter } from "../common/SiteFooter";

type Props = {
  slug: string;
  language: Language;
  onLogin: () => void;
  onRegister: () => void;
  children: ReactNode;
  /** Geniş çalışma alanı isteyen araçlar (ör. kesit alma) için daha geniş kolon. */
  wide?: boolean;
  /** Oturum açıksa header giriş/üye-ol yerine "Panele git" gösterir (yanıltıcı olmasın). */
  isAuthenticated?: boolean;
  /** Oturum açık kullanıcıyı workspace'e (panele) götür. */
  onOpenApp?: () => void;
  /** Üst barda "Merhaba <ad>" göstermek için kullanıcının adı. */
  userName?: string | null;
  /** Sayfa üstünde gösterilecek modal/overlay (ör. dosya aktarım onayı). */
  overlay?: ReactNode;
};

/**
 * Genel misafir araç sayfası (SEO + tam sayfa) — herhangi bir aracı (AiPdfTool,
 * PdfEditor…) SEO içeriğiyle (H1 + açıklama + SSS) sarar. Prerender ile aynı içerik.
 */
/**
 * Cihazda işlenen araçların listesi `lib/onDeviceTools.ts` dosyasına taşındı;
 * yükleme paneli de aynı listeyi okuyor. Buradan yeniden dışa veriliyor ki
 * mevcut içe aktarmalar (ve denetim testi) çalışmaya devam etsin.
 */
import { ON_DEVICE_SEO_TOOLS } from "../../lib/onDeviceTools";
import { ToolPageContext } from "../common/toolPageContext";
import { AI_MEMBER_SEO_TOOLS } from "../../lib/aiMemberTools";
export { ON_DEVICE_SEO_TOOLS };

/** Kayıt araçlarında seçenekler ve Başlat kaydırmadan görünsün diye açıklama alta iner. */
const RECORDERS = new Set(["ekran-kaydi", "kamera-kaydi", "ses-kaydi"]);
export function GuestSeoToolPage({ slug, language, onLogin, onRegister, children, wide, isAuthenticated, onOpenApp, userName, overlay }: Props) {
  const tr = language === "tr";
  useToolSeoReady(); // araç metinleri geç yüklenirse yeniden çiz
  const seo = getToolSeo(slug, language);
  const guide = getToolGuide(slug, language) as {
    steps: Array<{ title: string; x: string }>;
    useCases: Array<{ title: string; x: string }>;
  } | null;
  const onDevice = ON_DEVICE_SEO_TOOLS.has(slug);
  const relatedTools = getRelatedToolLinks(slug, language) as Array<{ slug: string; label: string }>;

  // "İlgili Rehberler" başlıkları — ağır blogContent.mjs'i (tüm yazı gövdeleri) ANA
  // PAKETE sokmamak için dinamik import ile lazy çekilir. Bu bölüm sayfa altında ve
  // kritik değil; prerender SEO'su generate-seo-files.mjs tarafından ayrıca üretilir.
  const [guides, setGuides] = useState<Array<{ slug: string; title: string }>>([]);
  useEffect(() => {
    const guideSlugs = getGuideSlugsForTool(slug) as string[];
    if (guideSlugs.length === 0) {
      setGuides([]);
      return;
    }
    let alive = true;
    void import("../../blog/blogContent.mjs").then((m) => {
      if (!alive) return;
      setGuides(
        guideSlugs
          .map((g) => {
            const p = m.getBlogPost(g);
            const c = p ? (p[language] ?? p.tr) : null;
            return c ? { slug: g, title: c.title as string } : null;
          })
          .filter((x): x is { slug: string; title: string } => x !== null),
      );
    });
    return () => {
      alive = false;
    };
  }, [slug, language]);

  return (
    <div className="min-h-dvh bg-[radial-gradient(125%_125%_at_50%_-10%,#16213e_0%,#0b1020_42%,#070b14_100%)] text-white">
      <header className="sticky top-0 z-20 border-b border-white/[0.06] bg-[#0b1020]/70 backdrop-blur-xl">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-4 py-3 sm:px-5">
          <a href={tr ? "/" : "/en"} className="flex items-center gap-2">
            <img src="/emblem.png" alt="" className="h-8 w-8 object-contain" />
            <span className="whitespace-nowrap text-sm font-bold tracking-tight max-[479px]:sr-only">PDF Platform</span>
          </a>
          {isAuthenticated ? (
            <div className="flex items-center gap-2">
              <ThemeToggle tr={tr} />
              <span className="hidden items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-2.5 py-1 text-[12px] font-semibold text-emerald-300 sm:inline-flex">
                <ShieldCheck className="h-3.5 w-3.5" />
                {userName
                  ? tr ? `Merhaba, ${userName}` : `Hi, ${userName}`
                  : tr ? "Oturum açık" : "Signed in"}
              </span>
              <button type="button" onClick={onOpenApp}
                className="inline-flex h-9 items-center rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 px-5 text-sm font-semibold text-white shadow-[0_8px_22px_-8px_rgba(6,182,212,0.65)] ring-1 ring-white/10 transition duration-200 hover:brightness-110 hover:shadow-[0_10px_26px_-8px_rgba(6,182,212,0.8)] active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300">
                {tr ? "Panele git" : "Go to app"}
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 sm:gap-2">
              <ThemeToggle tr={tr} />
              <ToolLangLink slug={slug} language={language} />
              <button type="button" data-auth-cta onClick={onLogin}
                className="inline-flex h-9 items-center whitespace-nowrap rounded-full border border-white/15 bg-white/[0.03] px-3 text-[13px] sm:px-5 sm:text-sm font-semibold text-slate-200 transition duration-200 hover:border-white/30 hover:bg-white/[0.08] hover:text-white active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300">
                {tr ? "Giriş yap" : "Log in"}
              </button>
              <button type="button" data-auth-cta onClick={onRegister}
                className="inline-flex h-9 items-center whitespace-nowrap rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 px-3 text-[13px] sm:px-5 sm:text-sm font-semibold text-white shadow-[0_8px_22px_-8px_rgba(6,182,212,0.65)] ring-1 ring-white/10 transition duration-200 hover:brightness-110 hover:shadow-[0_10px_26px_-8px_rgba(6,182,212,0.8)] active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300">
                {tr ? "Üye Ol" : "Sign up"}
              </button>
            </div>
          )}
        </div>
      </header>

      <main data-tool-main className={`mx-auto ${wide ? "max-w-6xl" : "max-w-4xl"} px-5 pb-24 ${RECORDERS.has(slug) ? "pt-5" : "pt-10 sm:pt-14"}`}>
        <div className="text-center" data-tool-hero>
          <span className="nbs-hide inline-flex items-center gap-1.5 rounded-full border border-cyan-400/20 bg-cyan-400/10 px-3 py-1 text-[12px] font-semibold text-cyan-300">
            <Sparkles className="h-3.5 w-3.5" />
            {AI_MEMBER_SEO_TOOLS.has(slug)
              ? tr ? "Yapay zekâ · Üyelik gerekir · Kurulum yok" : "AI · Membership required · No install"
              : onDevice
              ? tr ? "Ücretsiz · Gizli · Kurulum yok" : "Free · Private · No install"
              : tr ? "Ücretsiz · Güvenli · Kurulum yok" : "Free · Secure · No install"}
          </span>
          <h1 className="mt-4 bg-gradient-to-b from-white to-slate-300 bg-clip-text text-3xl font-extrabold leading-tight tracking-tight text-transparent sm:text-4xl md:text-5xl">
            {seo?.h1 ?? slug}
          </h1>
          {seo?.intro && (
            <p className="nbs-hide mx-auto mt-4 max-w-xl text-[15px] leading-relaxed text-slate-400">
              {seo.intro}
            </p>
          )}
          {/* Puan satırı: hem oyunu değiştirmek isteyenin geri dönebileceği yer,
              hem de yıldızların sayfada GÖRÜNÜR olması (arama sonucunda yıldız
              çıkarmanın ön koşulu). */}
          <ToolScore slug={slug} language={language} className="nbs-hide mt-5 justify-center" />
        </div>

        {/* Aracın kendisi — sayfa zaten aracı anlattığı için içindeki yükleme
            paneli fayda kutularını tekrar çizmez (bkz. toolPageContext). */}
        <ToolPageContext.Provider value={{ describesTool: true }}>
          <div className="mt-6" data-tool-slot><ToolPlanGate slug={slug} language={language}>{children}</ToolPlanGate></div>
        </ToolPageContext.Provider>
        {RECORDERS.has(slug) ? <ToolHowTo slug={slug} language={language} className="mt-6" /> : null}

        {/* Adımlar aracın ALTINDA: yükleme alanını ve ana düğmeyi aşağı itmesin. Sayfada ayrıca "nasıl yapılır" varsa tekrar edilmez. */}
        {!guide?.steps.length && <ToolHowTo slug={slug} language={language} className="mt-6" />}

        <div className="mt-7 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {(onDevice
            ? [
                { icon: <ShieldCheck className="h-4 w-4" />, t: tr ? "Dosyan cihazından çıkmaz" : "Files never leave your device" },
                { icon: <Zap className="h-4 w-4" />, t: tr ? "Anında işlem" : "Instant processing" },
                { icon: <Lock className="h-4 w-4" />, t: tr ? "Sınırsız & ücretsiz" : "Unlimited & free" },
              ]
            : [
                { icon: <ShieldCheck className="h-4 w-4" />, t: tr ? "İşlem sonrası dosyan silinir" : "Files deleted after processing" },
                { icon: <Zap className="h-4 w-4" />, t: tr ? "Hızlı, güvenli işleme" : "Fast, secure processing" },
                { icon: <Lock className="h-4 w-4" />, t: tr ? "Şifreli aktarım" : "Encrypted transfer" },
              ]
          ).map((b, i) => (
            <div key={i} className="flex items-center gap-2.5 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5 text-[12px] text-slate-300">
              <span className="text-cyan-300">{b.icon}</span>
              {b.t}
            </div>
          ))}
        </div>

        {guide && (
          <>
            <section className="mt-16">
              <h2 className="mb-4 text-center text-lg font-bold text-slate-200">
                {tr ? `${seo?.h1 ?? ""} nasıl yapılır?` : `How to use: ${seo?.h1 ?? ""}`}
              </h2>
              <ol className="space-y-3">
                {guide.steps.map((st, i) => (
                  <li key={i} className="flex gap-3 rounded-xl border border-white/[0.08] bg-white/[0.025] px-4 py-3.5">
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-cyan-500/20 text-[12px] font-bold text-cyan-200">
                      {i + 1}
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-slate-200">{st.title}</p>
                      <p className="mt-1 text-[13px] leading-relaxed text-slate-400">{st.x}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
            {guide.useCases.length > 0 && (
            <section className="mt-14">
              <h2 className="mb-4 text-center text-lg font-bold text-slate-200">
                {tr ? "Ne zaman işe yarar?" : "When is it useful?"}
              </h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {guide.useCases.map((u, i) => (
                  <div key={i} className="rounded-xl border border-white/[0.08] bg-white/[0.025] px-4 py-3.5">
                    <p className="text-sm font-semibold text-slate-200">{u.title}</p>
                    <p className="mt-1 text-[13px] leading-relaxed text-slate-400">{u.x}</p>
                  </div>
                ))}
              </div>
            </section>
            )}
          </>
        )}

        {seo?.faq && seo.faq.length > 0 && (
          <section className="mt-16">
            <h2 className="mb-4 text-center text-lg font-bold text-slate-200">
              {tr ? "Sık Sorulan Sorular" : "Frequently Asked Questions"}
            </h2>
            <div className="space-y-3">
              {seo.faq.map((item, i) => (
                <details key={i}
                  className="group rounded-xl border border-white/[0.08] bg-white/[0.025] px-5 py-4 [&_summary::-webkit-details-marker]:hidden">
                  <summary className="flex cursor-pointer items-center justify-between gap-4 text-sm font-semibold text-slate-200">
                    {item.q}
                    <span className="text-slate-400 transition group-open:rotate-45">+</span>
                  </summary>
                  <p className="mt-3 text-[13px] leading-relaxed text-slate-400">{item.a}</p>
                </details>
              ))}
            </div>
          </section>
        )}

        {relatedTools.length > 0 && (
          <section className="mt-14">
            <h2 className="mb-4 text-center text-lg font-bold text-slate-200">
              {tr ? "İlgili Araçlar" : "Related Tools"}
            </h2>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {relatedTools.map((r) => (
                <a
                  key={r.slug}
                  href={`/tools/${r.slug}`}
                  className="rounded-xl border border-white/[0.08] bg-white/[0.025] px-4 py-3 text-center text-[13px] font-semibold text-slate-200 transition hover:border-cyan-400/30 hover:bg-white/[0.05] hover:text-white"
                >
                  {r.label}
                </a>
              ))}
            </div>
          </section>
        )}

        {/* SAYFA SONU DAVETİ — sayfayı sonuna kadar okuyan ziyaretçi (SSS'yi açan,
            rehbere bakan) en ilgili kitledir; buraya kadar gelip hiçbir davet
            görmeden çıkıyordu. Üst bardaki "Üye Ol" düğmesi ekranın çok yukarısında
            kalıyor. Yalnızca misafire çıkar. */}
        {!isAuthenticated && (
          <section className="mt-16">
            <div className="mx-auto max-w-2xl rounded-2xl border border-cyan-400/20 bg-gradient-to-br from-cyan-500/[0.10] via-blue-500/[0.06] to-indigo-500/[0.08] px-6 py-7 text-center">
              <h2 className="text-[17px] font-bold text-white">
                {tr ? "Ücretsiz hesapla daha fazlası" : "More with a free account"}
              </h2>
              <p className="mx-auto mt-2 max-w-md text-[13px] leading-relaxed text-slate-300">
                {tr
                  ? "PDF sıkıştırma, şifre kaldırma, taranmış belgeyi aranabilir yapma (OCR) ve PDF'i düzenlenebilir metne çevirme ücretsiz hesapla açılır."
                  : "Compressing PDFs, removing passwords, making scans searchable (OCR) and turning a PDF into editable text all come with a free account."}
              </p>
              <button
                type="button"
                data-auth-cta onClick={onRegister}
                className="mt-5 inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 px-6 py-3 text-[14px] font-bold text-white shadow-[0_14px_36px_-12px_rgba(6,182,212,0.7)] ring-1 ring-white/10 transition hover:brightness-110"
              >
                {tr ? "Ücretsiz hesap aç" : "Create a free account"}
              </button>
              <p className="mt-2.5 text-[12px] text-slate-400">
                {tr ? "Kart gerekmez · 30 saniyede" : "No card · 30 seconds"}
              </p>
            </div>
          </section>
        )}

        {guides.length > 0 && (
          <section className="mt-10">
            <h2 className="mb-4 text-center text-lg font-bold text-slate-200">
              {tr ? "İlgili Rehberler" : "Related Guides"}
            </h2>
            <ul className="mx-auto max-w-2xl space-y-2">
              {guides.map((g) => (
                <li key={g.slug}>
                  <a
                    href={`/blog/${g.slug}`}
                    className="flex items-center gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-3 text-[13px] font-medium text-slate-300 transition hover:border-amber-400/25 hover:bg-white/[0.05] hover:text-white"
                  >
                    <span className="text-amber-300">📄</span>
                    {g.title}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
      <SiteFooter language={language} />
      {overlay}
    </div>
  );
}
