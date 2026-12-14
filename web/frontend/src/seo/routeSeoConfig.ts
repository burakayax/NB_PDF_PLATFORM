import { ACCOUNT_PANEL_PATHS, ACCOUNT_PANEL_TITLES, accountPanelFromPath } from "../lib/accountPaths";
import type { Language } from "../i18n/landing";
import { getPublicSiteOrigin } from "../lib/siteOrigin";
import { toolSlugForFeature } from "../lib/toolRoutes";
import type { FeatureKey } from "../api/subscription";
// Tek gerçek SEO içerik kaynağı — statik prerender (generate-seo-files.mjs) ile
// runtime'ın aynı metni kullanmasını garanti eder.
import { LANDING_SEO, LEGAL_SEO, PHOTO_HOME_SEO, PRICING_SEO, VIDEO_HOME_SEO } from "./seoLight.mjs";
import { getToolSeo } from "./toolSeoRuntime";
import { toolSlugToTr } from "./enSlugs.mjs";

// ─── Types ────────────────────────────────────────────────────────────────────
type SeoRouteConfig = {
  title: string;
  description: string;
  canonicalPath: string;
  index: boolean;
  follow: boolean;
  ogImage?: string;
  /** Pass to SEO component for og:locale */
  ogLocale?: string;
  /** Pass to SEO component for og:locale:alternate */
  ogLocaleAlternate?: string;
};

export type SeoRouteContext = {
  pathname: string;
  view: string;
  language: Language;
  selectedFeatureId?: FeatureKey | null;
  isAuthenticated?: boolean;
};

// ─── Constants ────────────────────────────────────────────────────────────────
const BRAND = "PDF Platform";

const LOCALE: Record<Language, string> = {
  tr: "tr_TR",
  en: "en_US",
};
const LOCALE_ALT: Record<Language, string> = {
  tr: "en_US",
  en: "tr_TR",
};

// ─── Helpers ─────────────────────────────────────────────────────────────────
function normalizePath(pathname: string): string {
  if (!pathname || pathname === "/") return "/";
  return pathname.replace(/\/+$/, "") || "/";
}

/**
 * Per-tool SEO copy. Each entry targets the keyword users type when searching
 * for that specific PDF operation.
 *
 * title: ≤60 chars (primary keyword first)
 * description: ≤155 chars (include primary + secondary keyword)
 */
function toolSeo(
  slug: string,
  language: Language,
): Pick<SeoRouteConfig, "title" | "description"> {
  // Paylaşılan tek kaynaktan (seoContent.mjs) — statik prerender ile birebir aynı.
  const shared = getToolSeo(slug, language);
  if (shared) {
    return { title: shared.title, description: shared.description };
  }

  // Eşlenmemiş araç slug'ı için jenerik yedek
  const label = slug.replace(/-/g, " ");
  return language === "tr"
    ? {
        title: `${label} — PDF aracı | ${BRAND}`,
        description: `${label} işlemini güvenli şekilde gerçekleştirin, dosyanızı hızlıca işleyin ve sonuçları indirin.`,
      }
    : {
        title: `${label} — PDF tool | ${BRAND}`,
        description: `Run the ${label} tool securely, process your file quickly, and download results instantly.`,
      };
}

// ─── Landing / home SEO ───────────────────────────────────────────────────────
function landingSeo(
  language: Language,
): Pick<SeoRouteConfig, "title" | "description"> {
  // Paylaşılan tek kaynaktan — statik prerender ile birebir aynı metin.
  const shared = LANDING_SEO[language];
  return { title: shared.title, description: shared.description };
}

/**
 * Adres yolundan araç slug'ı: "/tools/pdf-ozetle" → "pdf-ozetle".
 * İngilizce sürümde yol "/en/tools/<slug>" olur; önek atılır ve slug Türkçe
 * karşılığına çevrilir ki SEO metni tek kaynaktan gelmeye devam etsin.
 */
function toolSlugFromPath(pathname: string): string | null {
  const m = /^(?:\/en)?\/tools\/([^/]+)$/.exec(pathname);
  if (!m) return null;
  const slug = m[1];
  if (!slug) return null;
  return toolSlugToTr(slug);
}

// ─── Public resolver ─────────────────────────────────────────────────────────
export function resolveRouteSeo(context: SeoRouteContext): SeoRouteConfig {
  const pathname = normalizePath(context.pathname);
  const locale = LOCALE[context.language];
  const localeAlt = LOCALE_ALT[context.language];

  // ── Tool page ──────────────────────────────────────────────────────────────
  //
  // BAŞLIK ÖNCE ADRESTEN TÜRETİLİR.
  //
  // NEDEN: Kendi sayfası olan araçlar (PDF Özetle, Çevir, Kırp, İmzala, Kesit
  // Al, Hassas Veri Gizle, Taranmış OCR…) çalışma alanının seçili aracını
  // değiştirmiyor. Eskiden başlık yalnızca seçili araçtan üretildiği için bu
  // sayfaların hepsi sekmede "PDF Ayırma" adıyla görünüyordu: sunucunun
  // gönderdiği doğru başlık, site açılır açılmaz yanlışıyla eziliyordu.
  // Adres yolundaki slug her zaman doğru araca işaret eder; o yüzden önce ona
  // bakılır, yol bir araç sayfası değilse eski davranışa düşülür.
  const yoldakiSlug = toolSlugFromPath(pathname);
  if (yoldakiSlug) {
    const copy = toolSeo(yoldakiSlug, context.language);
    return {
      ...copy,
      canonicalPath: `/tools/${yoldakiSlug}`,
      index: true,
      follow: true,
      ogImage: "/og-image.png",
      ogLocale: locale,
      ogLocaleAlternate: localeAlt,
    };
  }

  // Hesap ekranları (profil, taramalar, API, abonelik): başlık ekranın adını taşır, dizine alınmaz.
  const hesapEkrani = accountPanelFromPath(pathname);
  if (hesapEkrani) {
    const ad = ACCOUNT_PANEL_TITLES[hesapEkrani][context.language === "tr" ? "tr" : "en"];
    return {
      title: `${ad} | ${BRAND}`,
      description: context.language === "tr" ? "Hesabınıza ait ekran." : "Your account screen.",
      canonicalPath: ACCOUNT_PANEL_PATHS[hesapEkrani],
      index: false,
      follow: false,
      ogLocale: locale,
      ogLocaleAlternate: localeAlt,
    };
  }

  if (context.view === "web" && context.selectedFeatureId) {
    const slug = toolSlugForFeature(context.selectedFeatureId);
    const copy = toolSeo(slug, context.language);
    return {
      ...copy,
      canonicalPath: `/tools/${slug}`,
      index: true,
      follow: true,
      ogImage: "/og-image.png",
      ogLocale: locale,
      ogLocaleAlternate: localeAlt,
    };
  }

  // Alt dizindeki yasal sayfalar: kuralı olmadığı için JS sonrası canonical ana sayfayı gösteriyor,
  // Google bunları ana sayfanın kopyası sayıyordu.
  const yasalAlt = /^(?:\/en)?\/(legal\/[a-z-]+)\/?$/.exec(pathname)?.[1];
  const yasalSeo = yasalAlt ? (LEGAL_SEO as Record<string, Record<Language, { title: string; description: string }>>)[yasalAlt] : undefined;
  if (yasalSeo) {
    return {
      title: yasalSeo[context.language].title,
      description: yasalSeo[context.language].description,
      canonicalPath: `/${yasalAlt}`,
      index: true,
      follow: true,
      ogImage: "/og-image.png",
      ogLocale: locale,
      ogLocaleAlternate: localeAlt,
    };
  }

  // /pricing, uygulamada "landing" görünümüyle (fiyat bölümüne kaydırılarak) açılır.
  // Landing dalı yola bakmadan önce yakalarsa, sayfa açıldıktan sonra canonical "/"
  // olur ve Google /pricing'i ana sayfanın kopyası sayar (tarayıcıda ölçüldü).
  // Araç sayfalarındaki "başlık önce adresten" kuralının aynısı.
  const isPricingPath = pathname === "/pricing" || pathname === "/en/pricing";

  // ── Landing / home ─────────────────────────────────────────────────────────
  if (!isPricingPath && (context.view === "landing" || pathname === "/")) {
    return {
      ...landingSeo(context.language),
      canonicalPath: "/",
      index: true,
      follow: true,
      ogImage: "/og-image.png",
      ogLocale: locale,
      ogLocaleAlternate: localeAlt,
    };
  }

  // ── Fotoğraf / Video ana sayfaları ─────────────────────────────────────────
  // Video sayfası "yakında" içeriği taşıdığı için dizine alınmaz (ince içerik).
  if (context.view === "photo-home" || pathname === "/fotograf" || pathname === "/en/fotograf") {
    return {
      // Başlık/açıklama prerender ile AYNI kaynaktan (seoLight.mjs PHOTO_HOME_SEO)
      title: PHOTO_HOME_SEO[context.language].title,
      description: PHOTO_HOME_SEO[context.language].description,
      canonicalPath: "/fotograf",
      index: true,
      follow: true,
      ogImage: "/og-image.png",
      ogLocale: locale,
      ogLocaleAlternate: localeAlt,
    };
  }
  if (context.view === "video-home" || pathname === "/video" || pathname === "/en/video") {
    return {
      title: VIDEO_HOME_SEO[context.language].title,
      description: VIDEO_HOME_SEO[context.language].description,
      canonicalPath: "/video",
      index: true,
      follow: true,
      ogImage: "/og-image.png",
      ogLocale: locale,
      ogLocaleAlternate: localeAlt,
    };
  }

  // ── About ──────────────────────────────────────────────────────────────────
  if (context.view === "about" || pathname === "/about") {
    return {
      title:
        context.language === "tr"
          ? `Hakkımızda | ${BRAND}`
          : `About | ${BRAND}`,
      description:
        context.language === "tr"
          ? "PDF Platform hakkında, vizyon, misyon ve değerlerimiz."
          : "Learn about PDF Platform, our vision, mission and values.",
      canonicalPath: "/about",
      index: true,
      follow: true,
      ogImage: "/og-image.png",
      ogLocale: locale,
      ogLocaleAlternate: localeAlt,
    };
  }

  // ── Pricing ────────────────────────────────────────────────────────────────
  if (context.view === "pricing" || isPricingPath) {
    return {
      // Başlık/açıklama statik prerender ile AYNI kaynaktan (seoContent.mjs).
      title: PRICING_SEO[context.language].title,
      description: PRICING_SEO[context.language].description,
      canonicalPath: "/pricing",
      index: true,
      follow: true,
      ogImage: "/og-image.png",
      ogLocale: locale,
      ogLocaleAlternate: localeAlt,
    };
  }

  // ── Terms ──────────────────────────────────────────────────────────────────
  if (context.view === "terms") {
    return {
      title: LEGAL_SEO.terms[context.language].title,
      description: LEGAL_SEO.terms[context.language].description,
      canonicalPath: "/terms",
      index: true,
      follow: true,
      ogImage: "/og-image.png",
      ogLocale: locale,
      ogLocaleAlternate: localeAlt,
    };
  }

  // ── Privacy ────────────────────────────────────────────────────────────────
  if (context.view === "privacy") {
    return {
      title: LEGAL_SEO.privacy[context.language].title,
      description: LEGAL_SEO.privacy[context.language].description,
      canonicalPath: "/privacy",
      index: true,
      follow: true,
      ogImage: "/og-image.png",
      ogLocale: locale,
      ogLocaleAlternate: localeAlt,
    };
  }

  // ── KVKK ──────────────────────────────────────────────────────────────────
  if (context.view === "kvkk") {
    return {
      title: LEGAL_SEO.kvkk[context.language].title,
      description: LEGAL_SEO.kvkk[context.language].description,
      canonicalPath: "/kvkk",
      index: true,
      follow: true,
      ogImage: "/og-image.png",
      ogLocale: locale,
      ogLocaleAlternate: localeAlt,
    };
  }

  // ── Auth / admin — noindex ────────────────────────────────────────────────
  //
  // CANONICAL KENDİNİ GÖSTERİR, ANA SAYFAYI DEĞİL.
  //
  // Eskiden bu sayfalar hem "noindex" diyor hem de canonical ile ana sayfayı
  // gösteriyordu. Bu iki sinyal BİRBİRİYLE ÇELİŞİR: canonical "asıl sayfa şu,
  // onu dizine al" derken noindex "hiçbirini dizine alma" der. Google'ın
  // yönlendirmesi de bu ikisinin birlikte kullanılmamasıdır; karıştırıldığında
  // hangisinin kazanacağı belirsizdir ve Search Console tuhaf durumlar
  // bildirir (canlıda /en/register bu yüzden "yönlendirmeli sayfa" göründü).
  //
  // Doğrusu tek net sinyal vermektir: sayfa noindex kalır, canonical kendini
  // gösterir — yönetici girişinde zaten böyle yapılıyordu.
  if (
    context.view === "login" ||
    context.view === "register" ||
    context.view === "forgot_password"
  ) {
    return {
      title: `${BRAND} — ${context.language === "tr" ? "Hesap Erişimi" : "Account Access"}`,
      description:
        context.language === "tr"
          ? "PDF çalışma alanınıza erişmek için giriş yapın veya hesap oluşturun."
          : "Sign in or create an account to access your PDF workspace.",
      canonicalPath: pathname.replace(/^\/en(?=\/|$)/, "") || "/",
      index: false,
      follow: false,
      ogLocale: locale,
      ogLocaleAlternate: localeAlt,
    };
  }

  if (pathname === "/nbadmin" || context.view === "admin_login") {
    return {
      title: `Admin login | ${BRAND}`,
      description: "Administrator sign-in for PDF Platform operations.",
      canonicalPath: "/nbadmin",
      index: false,
      follow: false,
    };
  }

  // ── Fallback ──────────────────────────────────────────────────────────────
  return {
    ...landingSeo(context.language),
    canonicalPath: "/",
    index: true,
    follow: true,
    ogImage: "/og-image.png",
    ogLocale: locale,
    ogLocaleAlternate: localeAlt,
  };
}

// ─── URL helper ───────────────────────────────────────────────────────────────
export function toAbsoluteUrl(pathOrUrl: string): string {
  const originBase = getPublicSiteOrigin();
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  const path = pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`;
  return `${originBase}${path}`;
}
