import type { Language } from "../../i18n/landing";
import { useLandingCopy } from "../../lib/useLandingCopy";
import { useSettings } from "../../hooks/useSettings";
import { TOOLS } from "../../lib/toolCatalog";
import { localizedPath } from "../../seo/enSlugs.mjs";
import { CrawlableLink } from "../seo/CrawlableLink";
import { ThemeToggle } from "./ThemeToggle";
import { PaytrBadge } from "./PaytrBadge";
import { API_PRODUCT_VISIBLE } from "../../lib/apiProduct";
import { SocialIcon, socialLabelFromUrl, socialPlatformFromUrl } from "./socialIcons";

/**
 * Sitenin ortak alt bilgisi. İki boy vardır:
 *  - SiteFooter (ana sayfa, araç sayfaları, blog): solda zeminli marka paneli, yanında üç sütun, altta şerit.
 *    Panel, sütunlar ve şerit AYNI kapsayıcıyı kullanır: logonun sol kenarı telif satırıyla aynı hizada,
 *    son sütunun sağ kenarı şeridin sağ kenarıyla aynı hizadadır.
 *  - SiteFooter `workspace` (giriş yapmış üye): yalnız yasal bağlantılar, iletişim ve satıcı bilgisi.
 * Her bağlantı gerçek bir <a href> (arama motorları görür). `on…` verilirse tıklamada sayfa yenilenmeden
 * uygulama içi işlem çalışır. Bağlantılar dile göre çevrilir (`localizedPath`): İngilizce sayfalar
 * Türkçe adrese bağlanırsa Google İngilizce sürümü kopya sayıyor.
 */

export type SiteFooterProps = {
  language: Language;
  onUseWebApp?: () => void;
  onOpenAbout?: () => void;
  onContact?: () => void;
  onOpenTerms?: () => void;
  onOpenPrivacy?: () => void;
  onOpenKvkk?: () => void;
  /** Giriş yapmış kullanıcının çalışma alanı: küçük alt bilgi, KVKK İngilizcede de listelenir. */
  workspace?: boolean;
  /** Çalışma alanında sayfa içeriğinin sütun sınıfları: alt bilgi kartlarla aynı hizada durur. */
  columnClass?: string;
  /** Ana sayfa türü: fotoğraf sayfasında araç sütunu fotoğraf araçlarını listeler, video sayfasında araç sütunu yoktur. */
  media?: "pdf" | "photo" | "video";
};

/**
 * En çok işe yarayan altı araç (Search Console'da tıklama getirenler: CV, Word-PDF, UDF; artı en temel iki iş).
 * Diğer araçlar ana sayfadaki araç listesinden ve site haritasından erişilir.
 */
const POPULAR_IDS = ["merge", "compress", "pdf-to-word", "word-to-pdf", "udf-to-pdf", "cv-olustur"];
const PHOTO_POPULAR_IDS = ["basvuru-fotografi-hazirla", "gorsel-sikistir", "gorsel-boyutlandir", "resim-donusturucu", "fotograf-kirpma", "exif-silme", "kimlik-karti-tek-sayfa", "cv-olustur"];

const VIDEO_POPULAR_IDS = ["video-sikistirma", "video-kesme", "videodan-ses-cikarma", "video-donusturucu", "video-birlestirme", "ses-kesme", "videodan-gif-yapma", "ekran-kaydi"];

type FooterLink = { label: string; href: string; action?: () => void };

function FooterAnchor({ link, className }: { link: FooterLink; className: string }) {
  const { action } = link;
  return (
    <a
      href={link.href}
      className={`inline-flex items-center !px-0 underline-offset-4 transition-colors hover:text-white hover:underline ${className}`}
      onClick={
        action
          ? (e) => {
              // Yeni sekmede açma (Ctrl/⌘ tıklama) tarayıcıya bırakılır.
              if (e.metaKey || e.ctrlKey || e.shiftKey) return;
              e.preventDefault();
              action();
            }
          : undefined
      }
    >
      {link.label}
    </a>
  );
}

/** Başlığı çizgili bağlantı sütunu. */
function FooterColumn({ title, links, more, className = "" }: { title: string; links: FooterLink[]; more?: FooterLink; className?: string }) {
  const item = "!min-h-[36px] !text-[14px] md:!min-h-0";
  return (
    <div className={className}>
      <p className="mb-3 border-b-2 border-white/[0.1] pb-3 !text-[15px] font-bold text-white md:mb-4">{title}</p>
      <ul className="flex flex-col items-start md:gap-2.5">
        {links.map((link) => (
          <li key={link.href}>
            <FooterAnchor link={link} className={`${item} text-slate-300`} />
          </li>
        ))}
        {more ? (
          <li>
            <FooterAnchor link={more} className={`${item} font-semibold text-cyan-300`} />
          </li>
        ) : null}
      </ul>
    </div>
  );
}

export function SiteFooter({
  language,
  onUseWebApp,
  onOpenAbout,
  onContact,
  onOpenTerms,
  onOpenPrivacy,
  onOpenKvkk,
  workspace = false,
  media = "pdf",
  columnClass = "mx-auto w-full max-w-5xl px-2 sm:px-4 md:px-8 lg:max-w-6xl xl:max-w-7xl",
}: SiteFooterProps) {
  const tr = language === "tr";
  const copy = useLandingCopy(language);
  const yol = (p: string) => localizedPath(p, language);
  const { site } = useSettings();
  const socialLinks = site.socialLinks ?? [];

  const popular: FooterLink[] = (media === "photo" ? PHOTO_POPULAR_IDS : media === "video" ? VIDEO_POPULAR_IDS : POPULAR_IDS).map((id) => TOOLS.find((t) => t.id === id))
    .filter((t): t is (typeof TOOLS)[number] => Boolean(t))
    .map((t) => ({
      label: tr ? t.tr.name : t.en.name,
      href: yol(`/tools/${t.id === "merge" ? "merge-pdf" : t.id}`),
    }));
  const allTools: FooterLink = {
    label: tr ? "Tüm Araçlar →" : "All Tools →",
    href: yol(onUseWebApp ? "/#tools" : "/"),
    action: onUseWebApp,
  };
  const contact: FooterLink = { label: tr ? "İletişim" : "Contact", href: yol("/contact"), action: onContact };
  const company: FooterLink[] = [
    { label: tr ? "Fiyatlandırma" : "Pricing", href: yol("/pricing") },
    ...(API_PRODUCT_VISIBLE ? [{ label: tr ? "Geliştirici API" : "Developer API", href: yol("/pdf-api") }] : []),
    { label: "Blog", href: yol("/blog") },
    { label: tr ? "Hakkımızda" : "About", href: yol("/about"), action: onOpenAbout },
    contact,
  ];
  const legal: FooterLink[] = [
    { label: copy.footer.termsLabel, href: yol("/terms"), action: onOpenTerms },
    { label: copy.footer.privacyLabel, href: yol("/privacy"), action: onOpenPrivacy },
    ...(tr || workspace
      ? [{ label: tr ? "KVKK Aydınlatma" : "KVKK Disclosure", href: yol("/kvkk"), action: onOpenKvkk }]
      : []),
    ...(tr
      ? [
          { label: "Ön Bilgilendirme", href: yol("/legal/on-bilgilendirme") },
          { label: "Mesafeli Satış", href: yol("/legal/mesafeli-satis") },
          { label: "İptal ve İade", href: yol("/legal/iptal-iade") },
          { label: "Çerez Politikası", href: yol("/legal/cerez-politikasi") },
        ]
      : []),
    { label: tr ? "Açık Kaynak Lisansları" : "Open Source Licenses", href: tr ? "/licenses.html" : "/en/licenses.html" },
  ];

  const copyright = `© ${new Date().getFullYear()} NB Global Studio. ${tr ? "Tüm hakları saklıdır." : "All rights reserved."}`;
  const inlineLink = "!min-h-0 !px-0 underline-offset-4 transition-colors hover:text-white hover:underline";
  /* Satıcı bilgisi tek paragraf: ekran genişliğine göre kendiliğinden satırlanır. */
  const seller = (
    <>
      Burak KAYA · {tr ? "Hızırbey V.D." : "Hızırbey Tax Office"} 5300847203 · Toklu Mah. Gürpınar Sk. No: 2/26
      Ortahisar/Trabzon · <a href="tel:+905417849889" className={inlineLink}>0541 784 9889</a> ·{" "}
      <a href="mailto:info@pdfplatform.app" className={inlineLink}>info@pdfplatform.app</a> ·{" "}
      {tr ? "KEP" : "Registered e-mail (KEP)"}: burak.kaya.061@hs01.kep.tr
    </>
  );

  /* Telif satırı, altında noktalarla ayrılmış satıcı satırı, yanında PayTR: iki boyda da aynı. */
  const identity = (
    <p className="min-w-0 !text-[12px] leading-relaxed text-slate-400">
      <span className="block font-medium text-slate-200">{copyright}</span>
      <span data-seller>{seller}</span>
    </p>
  );

  if (workspace) {
    return (
      <footer data-cms-section="footer" className="relative w-full border-t border-white/[0.08] bg-white/[0.02] text-left">
        <div className={`${columnClass} pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2`}>
          <ul className="flex flex-wrap items-center gap-x-5 border-b border-white/[0.08] pb-2">
            {[...legal, contact].map((link) => (
              <li key={link.href}>
                <FooterAnchor link={link} className="!min-h-[28px] !text-[12.5px] text-slate-300 md:!min-h-[22px]" />
              </li>
            ))}
          </ul>
          <div className="flex flex-col items-start gap-2 pt-2 md:flex-row md:items-center md:justify-between md:gap-4">
            {identity}
            <PaytrBadge height={15} tr={tr} />
          </div>
        </div>
      </footer>
    );
  }

  const brand = (
    <>
      <img src="/emblem.png" alt="" aria-hidden="true" className="h-11 w-11 object-contain lg:h-[52px] lg:w-[52px]" />
      <span
        className="ml-3.5 text-[23px] font-extrabold tracking-tight text-[#fff] lg:text-[28px]"
        style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
      >
        PDF PLATFORM
      </span>
    </>
  );
  const container = "mx-auto w-full max-w-6xl px-5 sm:px-8";
  /* Marka zemini kapsayıcıdan taşıp ekranın kenarına uzanır (footer taşanı kırpar). Açık temada da lacivert.
     Renk rgb() ile yazılı: theme-light.css sınıf adında "bg-[#1" geçen kutuları açık renge çevirir. */
  const panel =
    "relative before:absolute before:inset-y-0 before:-left-[100vw] before:-right-[100vw] before:-z-10 before:bg-[rgb(19,33,63)] before:content-[''] lg:before:right-0 [[data-theme=light]_&]:before:bg-[rgb(15,31,61)]";

  return (
    <footer data-cms-section="footer" className="relative isolate w-full overflow-hidden border-t border-white/[0.08] text-left">
      <div className={`${container} grid lg:grid-cols-[22rem_minmax(0,1fr)]`}>
        <div className={`${panel} py-9 lg:py-14 lg:pr-10`}>
          {onUseWebApp ? (
            <button type="button" onClick={onUseWebApp} aria-label={copy.navbar.productLabel} className="inline-flex items-center !px-0">
              {brand}
            </button>
          ) : (
            <CrawlableLink href={yol("/")} className="inline-flex items-center !px-0">
              {brand}
            </CrawlableLink>
          )}
          <p className="mt-5 max-w-md !text-[15px] leading-relaxed text-[#cbd5e1] lg:mt-6 lg:!text-[17px]">
            {copy.footer.description}
          </p>
          {socialLinks.length > 0 ? (
            <nav aria-label={tr ? "Sosyal medya" : "Social media"} className="mt-6 flex flex-wrap items-center gap-1.5 lg:mt-7">
              {socialLinks.map((url) => {
                const label = socialLabelFromUrl(url);
                return (
                  <a
                    key={url}
                    href={url}
                    target="_blank"
                    rel="me noopener noreferrer"
                    aria-label={label}
                    title={label}
                    className="flex h-11 w-10 items-center justify-center rounded-lg border border-[#ffffff2e] !px-0 text-[#cbd5e1] transition-colors hover:border-[#22d3ee80] hover:text-[#fff] md:h-9 md:w-9"
                  >
                    <SocialIcon platform={socialPlatformFromUrl(url)} className="h-4 w-4" />
                  </a>
                );
              })}
            </nav>
          ) : null}
        </div>

        <div className="grid grid-cols-2 content-start gap-x-6 gap-y-8 py-9 sm:grid-cols-3 sm:gap-x-8 lg:py-14 lg:pl-12">
          <FooterColumn title={media === "photo" ? (tr ? "Fotoğraf araçları" : "Photo tools") : media === "video" ? (tr ? "Video araçları" : "Video tools") : tr ? "Araçlar" : "Tools"} links={popular} more={allTools} />
          <FooterColumn title={tr ? "Şirket" : "Company"} links={company} />
          <FooterColumn title={tr ? "Yasal" : "Legal"} links={legal} className="col-span-2 sm:col-span-1" />
        </div>
      </div>

      {/* Alt şerit. lg..xl arası alttaki boşluk: sağ alttaki "yukarı çık" düğmesi logoları kapatmasın. */}
      <div className="border-t border-white/[0.08] bg-white/[0.04]">
        <div className={`${container} flex flex-col items-start gap-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-5 lg:flex-row lg:items-center lg:justify-between lg:gap-5 lg:max-xl:pb-20`}>
          {identity}
          <div className="flex shrink-0 items-center gap-4">
            <PaytrBadge height={18} tr={tr} />
            <ThemeToggle tr={tr} className="justify-center !px-0 max-md:!h-11 max-md:!w-11" />
          </div>
        </div>
      </div>
    </footer>
  );
}
