import type { Language } from "../../i18n/landing";
import type { FeatureKey } from "../../api/subscription";
import { resolveRouteSeo, toAbsoluteUrl } from "../../seo/routeSeoConfig";
import { toolSlugForFeature } from "../../lib/toolRoutes";
import { localizedPath } from "../../seo/enSlugs.mjs";
import { getPublicSiteOrigin } from "../../lib/siteOrigin";
import { useLandingCopy } from "../../lib/useLandingCopy";
import { useSettings } from "../../contexts/SettingsContext";
import { SEO } from "./SEO";
import { useToolSeoReady } from "../../seo/toolSeoRuntime";

type SeoRouteManagerProps = {
  pathname: string;
  view: string;
  language: Language;
  selectedFeatureId?: FeatureKey | null;
  /**
   * Site origin e.g. "https://nbpdfplatform.com"
   * Used to generate hreflang alternates and absolute canonical URLs.
   * Boş bırakılırsa getPublicSiteOrigin() (VITE_PUBLIC_SITE_URL veya window.origin) kullanılır.
   */
  siteOrigin?: string;
};

export function SeoRouteManager({
  pathname,
  view,
  language,
  selectedFeatureId,
  siteOrigin: siteOriginProp = "",
}: SeoRouteManagerProps) {
  // Origin verilmediyse merkezi yardımcıdan al — hreflang her zaman üretilebilsin.
  useToolSeoReady(); // araç başlıkları geç yüklenirse meta etiketleri yeniden hesaplansın
  const siteOrigin = siteOriginProp || getPublicSiteOrigin();
  // Admin panelinden yönetilen sosyal medya profilleri → Organization sameAs.
  const { site } = useSettings();
  const landingCopy = useLandingCopy(language);
  const sameAs = site.socialLinks ?? [];
  // ── Resolve route-specific SEO config ─────────────────────────────────────
  const seo = resolveRouteSeo({
    pathname,
    view,
    language,
    selectedFeatureId,
  });

  // ── FAQ for landing page (feeds into FAQPage schema) ────────────────────────
  const faqSchema =
    view === "landing" || pathname === "/"
      ? landingCopy.faq
      : undefined;

  // ── Breadcrumb for tool pages ────────────────────────────────────────────────
  const breadcrumb =
    view === "web" && selectedFeatureId
      ? [
          {
            name: "PDF Platform",
            url: siteOrigin || toAbsoluteUrl("/"),
          },
          {
            name: seo.title.split(" | ")[0] ?? seo.title,
            url: toAbsoluteUrl(seo.canonicalPath),
          },
        ]
      : undefined;

  // ── Çok dilli canonical + hreflang ──────────────────────────────────────────
  // TR öneksiz, EN /en/ alt dizininde yayınlanır (prerender + sitemap ile birebir).
  // Aktif dil "en" ise canonical /en önekli olur; her iki sürüm karşılıklı
  // hreflang taşır, x-default = TR.
  // EN sürümde yalnızca /en öneki değil, SLUG DA İngilizce (enSlugs.mjs) —
  // /en/tools/pdf-duzenle değil /en/tools/edit-pdf.
  const barePath = seo.canonicalPath;
  const enPath = localizedPath(barePath, "en");
  const activePath = language === "en" ? enPath : barePath;
  const trAbsolute = `${siteOrigin}${barePath === "/" ? "" : barePath}` || `${siteOrigin}/`;
  const enAbsolute = `${siteOrigin}${enPath}`;
  const hreflang = siteOrigin
    ? [
        { lang: "tr", href: trAbsolute || `${siteOrigin}/` },
        { lang: "en", href: enAbsolute },
        { lang: "x-default", href: trAbsolute || `${siteOrigin}/` },
      ]
    : undefined;

  // OG görseli: EN sayfalarda İngilizce tagline'lı varyant (statik prerender ile
  // birebir). Yalnızca varsayılan markalı görselde değiştir; özel ogImage'lara dokunma.
  const defaultOgImage = seo.ogImage ?? "/app-preview-main.png";
  const ogImage =
    language === "en" && defaultOgImage === "/og-image.png"
      ? "/og-image-en.png"
      : defaultOgImage;

  return (
    <SEO
      title={seo.title}
      description={seo.description}
      canonical={activePath}
      language={language}
      robots={
        seo.index
          ? seo.follow
            ? "index, follow, max-image-preview:large"
            : "index, nofollow"
          : "noindex, nofollow"
      }
      og={{
        title: seo.title,
        description: seo.description,
        image: ogImage,
        imageWidth: "1280",
        imageHeight: "720",
        url: activePath,
        locale: seo.ogLocale,
        localeAlternate: seo.ogLocaleAlternate,
      }}
      twitter={{
        card: "summary_large_image",
        title: seo.title,
        description: seo.description,
        image: ogImage,
      }}
      includeProductSchema={view === "landing" || view === "web"}
      /* Yıldızlar yalnızca araç sayfalarında; ana sayfada araç kimliği
         yok, dolayısıyla aggregateRating de basılmaz. */
      toolSlug={
        view === "web" && selectedFeatureId
          ? toolSlugForFeature(selectedFeatureId)
          : undefined
      }
      includePricingOfferSchema={view === "pricing"}
      faqSchema={faqSchema}
      breadcrumb={breadcrumb}
      hreflang={hreflang}
      sameAs={sameAs}
    />
  );
}
