/**
 * Production SEO assets (TR birincil, EN ikincil — /en/ alt dizini):
 * - robots.txt
 * - sitemap.xml (lastmod + çift yönlü hreflang dahil)
 * - prerendered static HTML snapshots (gerçek görünür gövde + zengin JSON-LD)
 *   TR (öneksiz) + EN (/en/ önekli) sürümler.
 *
 * Tüm metin/şema içeriği TEK kaynaktan gelir: src/seo/seoContent.mjs
 * Böylece Google'ın gördüğü statik HTML, tarayıcıda enjekte edilen runtime
 * meta verileriyle hiçbir zaman ayrışmaz.
 *
 * Çok dilli model: her mantıksal sayfa iki URL'de yayınlanır —
 *   TR: https://site/tools/merge-pdf     (canonical=kendisi)
 *   EN: https://site/en/tools/merge-pdf  (canonical=kendisi)
 * İkisi de karşılıklı hreflang (tr <-> en) + x-default=TR taşır.
 */
import { REFUND_SCOPE } from "../src/content/refundScope.mjs";
import { existsSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { legalDocuments } from "../src/content/legalContent.mjs";
import { aboutCopy } from "../src/content/aboutContent.mjs";
import { PHOTO_TOOL_SLUGS } from "../src/seo/photoTools.mjs";
import { VIDEO_TOOL_SLUGS } from "../src/seo/videoTools.mjs";
import {
  ABOUT_SEO,
  BRAND,
  SITE_ALTERNATE_NAMES,
  DEFAULT_OG_IMAGE,
  DEFAULT_OG_IMAGE_WIDTH,
  DEFAULT_OG_IMAGE_HEIGHT,
  TOOL_SLUGS,
  TOOL_SEO,
  LANDING_SEO,
  PHOTO_HOME_SEO,
  VIDEO_HOME_SEO,
  PRICING_SEO,
  LEGAL_SEO,
  SOFTWARE_FEATURE_LIST,
  RELATED_TOOLS as TOOL_RELATED_TOOLS,
  BLOG_RELATED_TOOLS,
  getToolGuide,
} from "../src/seo/seoContent.mjs";
import { BLOG_POSTS, getBlogPostsSorted } from "../src/blog/blogContent.mjs";
import { localizedPath } from "../src/seo/enSlugs.mjs";
import { AUDIENCE_TAGS, audiencePath } from "../src/content/audienceTags.mjs";
import { BRAND_SOCIAL_LINKS } from "../src/seo/brandSocialLinks.mjs";
import { relatedBlogPosts } from "../src/seo/relatedPosts.mjs";
import { PUBLIC_RATINGS_ENABLED } from "../src/seo/ratingsPublic.mjs";
import { RATING_BEST, RATING_WORST, TOOL_RATINGS } from "../src/seo/toolRatings.mjs";
import { writeRssFeeds, rssDiscoveryLink } from "./generate-rss.mjs";
import { writeBlogCovers } from "./generate-covers.mjs";
import { writeSocialKeywords } from "./generate-social-keywords.mjs";
import { writeCarousels } from "./generate-carousels.mjs";
import { writeSocialX } from "./generate-social-x.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const frontendRoot = join(__dirname, "..");
const publicDir = join(frontendRoot, "public");

/** Statik prerender birincil dili. Hedef pazar Türkiye → "tr". */
const PRIMARY_LANG = "tr";
/** Desteklenen diller (öneksiz TR + /en/ önekli EN). */
const LANGS = ["tr", "en"];

// ─── Dile göre URL öneki / yol yardımcıları ──────────────────────────────────
/** EN sayfaları /en/ altında; TR öneksiz. */
function langPrefix(lang) {
  return lang === "en" ? "/en" : "";
}
/** routePath ("/", "/tools/x", ...) → o dildeki tam URL (canonical).
 *  EN'de yalnızca /en öneki değil, SLUG DA İngilizceye çevrilir (enSlugs.mjs). */
function urlForRoute(baseUrl, routePath, lang) {
  const path = localizedPath(routePath, lang);
  return `${baseUrl}${path === "/" ? "" : path}` || baseUrl;
}
/** routePath → o dildeki public/ çıktı dosya yolu (EN slug'ıyla). */
function outFileForRoute(routePath, lang) {
  const rel = localizedPath(routePath, lang).replace(/^\//, "");
  return join(publicDir, rel, "index.html");
}
/** Görünür gövde/iç link öneki (EN sayfalarda linkler /en/ altında kalsın). */
function linkBase(lang) {
  return langPrefix(lang);
}
/** Gövde içi iç bağlantı: dil öneki + o dilin slug'ı. */
function href(routePath, lang) {
  return localizedPath(routePath, lang);
}
/** Dile göre OG paylaşım görseli (EN sayfalar İngilizce tagline'lı görsel kullanır). */
function ogImageForLang(lang) {
  return lang === "en" ? "/og-image-en.png" : DEFAULT_OG_IMAGE;
}

// ─── Dile bağlı sabit arayüz metinleri (görünür gövde + şema) ─────────────────
const UI = {
  tr: {
    relatedTools: "İlgili Araçlar",
    relatedGuides: "İlgili Rehberler",
    toolsForTask: "Bu İşi Yapan PDF Araçları",
    allTools: "Tüm PDF Araçları",
    allPosts: "Tüm Yazılar",
    faqHeading: "Sık Sorulan Sorular",
    ariaRelatedTools: "İlgili araçlar",
    ariaToolsForTask: "İlgili PDF araçları",
    ariaRelatedGuides: "İlgili rehberler",
    ariaBlogPosts: "Blog yazıları",
    ariaAllTools: "PDF araçları",
    ariaFaq: "Sık sorulan sorular",
    ariaSiteNav: "Site bölümleri",
    siteNavHeading: "Site Haritası",
    siteNav: [
      ["/", "Ana Sayfa — Tüm PDF Araçları"],
      ["/fotograf", "Fotoğraf Araçları"],
      ["/video", "Video ve Ses Araçları"],
      ["/blog", "Blog — PDF Rehberleri"],
      ["/pricing", "Fiyatlandırma ve Planlar"],
      ["/about", "Hakkımızda"],
      ["/terms", "Hizmet Şartları"],
      ["/privacy", "Gizlilik Politikası"],
      ["/kvkk", "KVKK Aydınlatma Metni"],
      ["/legal/on-bilgilendirme", "Ön Bilgilendirme"],
      ["/legal/mesafeli-satis", "Mesafeli Satış"],
      ["/legal/iptal-iade", "İptal ve İade"],
      ["/legal/cerez-politikasi", "Çerez Politikası"],
    ],
    pricingCta: (base) =>
      `<p><a href="${base}/register">Ücretsiz başlayın</a> veya <a href="${base || "/"}">tüm PDF araçlarını</a> inceleyin.</p>`,
    blogIndex: {
      title: `Blog — Rehberler & İpuçları | ${BRAND}`,
      description:
        "PDF işlerini hızlandıran pratik rehberler: birleştirme, veri çıkarma, çeviri ve yapay zekâ araçlarıyla iş akışınızı kolaylaştırın.",
      h1: "PDF Platform Blog",
      intro:
        "PDF birleştirme, faturadan veri çıkarma, çeviri ve yapay zekâ araçlarıyla iş akışınızı kolaylaştıran pratik rehberler.",
    },
    genericToolDesc: (label) =>
      `${label} işlemini güvenli, profesyonel bir PDF platformunda gerçekleştirin.`,
    genericToolIntro: (label) =>
      `${label} aracını kullanın; dosyanızı yükleyin, işleyin ve sonucu indirin.`,
    orgDescription:
      "Profesyonel PDF birleştirme, dönüştürme, sıkıştırma ve düzenleme platformu — iş süreçleri için tasarlandı.",
    softwareOfferDesc:
      "Ücretsiz plan mevcut. Ücretsiz paket ve aylık abonelik seçenekleri sunulmaktadır.",
    pricingOfferName: "PDF Platform — Abonelik Planları",
    pricingOfferDesc:
      "Ücretsiz plan dahil aylık abonelik seçenekleri. 7 gün koşulsuz para iade garantisi " + REFUND_SCOPE.tr.badgeSuffix + ".",
    returnPolicyName: "7 Gün Para İade Garantisi",
    returnPolicyDesc:
      "Plus, Pro ve İşletme aboneliklerinde satın alma tarihinden itibaren 7 gün içinde tam iade. Gerekçe belirtmenize gerek yoktur. " + REFUND_SCOPE.tr.excluded,
    inLanguageTag: "tr-TR",
    ogLocale: "tr_TR",
    ogLocaleAlt: "en_US",
    priceCurrency: "TRY",
  },
  en: {
    relatedTools: "Related Tools",
    relatedGuides: "Related Guides",
    toolsForTask: "PDF Tools for This Task",
    allTools: "All PDF Tools",
    allPosts: "All Posts",
    faqHeading: "Frequently Asked Questions",
    ariaRelatedTools: "Related tools",
    ariaToolsForTask: "Related PDF tools",
    ariaRelatedGuides: "Related guides",
    ariaBlogPosts: "Blog posts",
    ariaAllTools: "PDF tools",
    ariaFaq: "Frequently asked questions",
    ariaSiteNav: "Site sections",
    siteNavHeading: "Site Map",
    siteNav: [
      ["/", "Home — All PDF Tools"],
      ["/fotograf", "Photo Tools"],
      ["/video", "Video and Audio Tools"],
      ["/blog", "Blog — PDF Guides"],
      ["/pricing", "Pricing and Plans"],
      ["/about", "About"],
      ["/terms", "Terms of Service"],
      ["/privacy", "Privacy Policy"],
      ["/kvkk", "KVKK Notice"],
    ],
    pricingCta: (base) =>
      `<p><a href="${base}/register">Start for free</a> or explore <a href="${base || "/"}">all PDF tools</a>.</p>`,
    blogIndex: {
      title: `Blog — Guides & Tips | ${BRAND}`,
      description:
        "Practical guides that speed up your PDF work: merging, data extraction, translation, and AI tools to streamline your workflow.",
      h1: "PDF Platform Blog",
      intro:
        "Practical guides on PDF merging, invoice data extraction, translation, and AI tools to streamline your workflow.",
    },
    genericToolDesc: (label) =>
      `Perform ${label} on a secure, professional PDF platform.`,
    genericToolIntro: (label) =>
      `Use the ${label} tool: upload your file, process it, and download the result.`,
    orgDescription:
      "Professional PDF merge, convert, compress, and edit platform — built for business document workflows.",
    softwareOfferDesc:
      "Free plan available. Free packs and monthly subscription plans offered.",
    pricingOfferName: "PDF Platform — Subscription Plans",
    pricingOfferDesc:
      "Monthly subscription plans including a free tier. 7-day no-questions-asked money-back guarantee " + REFUND_SCOPE.en.badgeSuffix + ".",
    returnPolicyName: "7-Day Money-Back Guarantee",
    returnPolicyDesc:
      "Full refund within 7 days of purchase on Plus, Pro and Business. No questions asked. " + REFUND_SCOPE.en.excluded,
    inLanguageTag: "en-US",
    ogLocale: "en_US",
    ogLocaleAlt: "tr_TR",
    priceCurrency: "USD",
  },
};

function readEnvBaseUrl() {
  let base =
    String(
      process.env.VITE_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_SITE_URL || "",
    ).trim() || "";
  const envFile = join(frontendRoot, ".env");
  if (!base && existsSync(envFile)) {
    const raw = readFileSync(envFile, "utf8");
    for (const line of raw.split("\n")) {
      const m = line.match(
        /^\s*(?:VITE_PUBLIC_SITE_URL|NEXT_PUBLIC_SITE_URL)\s*=\s*(.+?)\s*$/,
      );
      if (m?.[1]) {
        base = m[1].replace(/^["']|["']$/g, "").trim();
        break;
      }
    }
  }
  if (!base) {
    base = "https://www.pdfplatform.app";
  }
  return base.replace(/\/$/, "");
}

/** Yerel / önizleme: Google vb. indekslemesin diye `true` (`.env` içinde). */
function readBlockSearchIndexing() {
  const direct = String(process.env.VITE_BLOCK_SEARCH_INDEXING ?? "")
    .trim()
    .toLowerCase();
  if (direct === "true" || direct === "1") return true;
  if (direct === "false" || direct === "0") return false;
  const envFile = join(frontendRoot, ".env");
  if (!existsSync(envFile)) {
    return false;
  }
  const raw = readFileSync(envFile, "utf8");
  for (const line of raw.split("\n")) {
    const m = line.match(/^\s*VITE_BLOCK_SEARCH_INDEXING\s*=\s*(.+?)\s*$/);
    if (m?.[1]) {
      const v = m[1]
        .replace(/^["']|["']$/g, "")
        .trim()
        .toLowerCase();
      return v === "true" || v === "1";
    }
  }
  return false;
}

function escapeXml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** HTML metin içeriği için kaçış (görünür gövde + attribute). */
function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Yasal metin paragraflarını HTML'e çevirir: "| a | b |" ile başlayan ardışık satırlar gerçek
 * <table> olur (araç bazında işleme tablosu), diğerleri <p> kalır. React tarafıyla (LegalPage) aynı kural.
 */
function yasalBloklar(paragraflar) {
  let html = "";
  let satirlar = [];
  const tabloyuKapat = () => {
    if (!satirlar.length) return;
    const [baslik, ...govde] = satirlar;
    html +=
      `<table><thead><tr>${baslik.map((h) => `<th scope="col">${escapeHtml(h)}</th>`).join("")}</tr></thead>` +
      `<tbody>${govde
        .map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join("")}</tr>`)
        .join("")}</tbody></table>`;
    satirlar = [];
  };
  for (const p of paragraflar) {
    if (p.startsWith("|") && p.endsWith("|")) {
      satirlar.push(p.slice(1, -1).split("|").map((c) => c.trim()));
    } else {
      tabloyuKapat();
      html += `<p>${escapeHtml(p)}</p>`;
    }
  }
  tabloyuKapat();
  return html;
}

const todayIso = new Date().toISOString().slice(0, 10);

/** Bir routePath'in belirtilen dilde içeriği var mı? (EN'de eksik blog atlanır) */
function routeHasLang(routePath, lang) {
  if (lang === PRIMARY_LANG) return true;
  if (routePath.startsWith("/blog/")) {
    const slug = routePath.slice("/blog/".length);
    const p = BLOG_POSTS.find((x) => x.slug === slug);
    return Boolean(p && p[lang] && p[lang].title);
  }
  if (routePath.startsWith("/tools/")) {
    const slug = routePath.slice("/tools/".length);
    // Eşlenmemiş araç jenerik içerikle her dilde üretilebilir.
    return Boolean(!TOOL_SEO[slug] || TOOL_SEO[slug]?.[lang]);
  }
  return true;
}

// ─── Route → SEO meta ────────────────────────────────────────────────────────
function pageMetaForRoute(routePath, lang) {
  if (routePath === "/") {
    const c = LANDING_SEO[lang];
    return {
      ...c,
      kind: "landing",
      index: true,
      follow: true,
      includeSoftware: true,
      includeFaq: true,
    };
  }

  // /fotograf: PDF ana sayfasının kardeşi; fotoğraf araçlarının girişi (içerik seoLight.mjs PHOTO_HOME_SEO).
  if (routePath === "/fotograf") {
    return { ...PHOTO_HOME_SEO[lang], kind: "photohome", index: true, follow: true, includeFaq: true };
  }

  if (routePath === "/video") {
    return { ...VIDEO_HOME_SEO[lang], kind: "videohome", index: true, follow: true, includeFaq: true };
  }

  if (routePath.startsWith("/tools/")) {
    const slug = routePath.slice("/tools/".length);
    const c = TOOL_SEO[slug]?.[lang];
    if (c) {
      return {
        ...c,
        kind: "tool",
        slug,
        index: true,
        follow: true,
        includeSoftware: true,
        includeFaq: true,
        breadcrumb: true,
      };
    }
    // Eşlenmemiş araç — jenerik
    const label = slug.replace(/-/g, " ");
    return {
      title: `${label} | ${BRAND}`,
      description: UI[lang].genericToolDesc(label),
      h1: label,
      intro: UI[lang].genericToolIntro(label),
      keywords: [],
      faq: [],
      kind: "tool",
      slug,
      index: true,
      follow: true,
      includeSoftware: true,
    };
  }

  if (routePath === "/pricing") {
    const c = PRICING_SEO[lang];
    return { ...c, kind: "pricing", index: true, follow: true, includePricing: true, includeFaq: true };
  }

  if (routePath === "/about") {
    return { ...ABOUT_SEO[lang], kind: "about", index: true, follow: true };
  }

  // Geliştirici API sayfaları (/pdf-api, /pdf-api/docs) KAPALI (2026-12-24): ön-render yok, sitemap'te yok.
  // Metinler seoLight.mjs'te (API_SEO, API_DOCS_SEO) duruyor; geri açarken bu rotaları buraya ekle.

  if (routePath === "/blog") {
    const c = UI[lang].blogIndex;
    return {
      title: c.title,
      description: c.description,
      h1: c.h1,
      intro: c.intro,
      keywords: [],
      faq: [],
      kind: "blogindex",
      index: true,
      follow: true,
    };
  }

  if (routePath.startsWith("/blog/")) {
    const slug = routePath.slice("/blog/".length);
    const p = BLOG_POSTS.find((x) => x.slug === slug);
    if (p && p[lang]) {
      const c = p[lang];
      return {
        // Blog başlığına marka eki EKLENMEZ: yazı başlıkları zaten uzun, marka
        // eklenince 145 sayfanın başlığı Google'ın ~60 karakterlik sınırını aşıp
        // kesiliyordu (denetimle ölçüldü). Marka adı og:site_name ve yapısal
        // veride zaten var; arama sonucunda alan adı da görünüyor.
        title: c.title,
        description: c.description,
        h1: c.title,
        intro: c.excerpt,
        keywords: (p.tags && p.tags[lang]) || [],
        faq: c.faq || [],
        kind: "blogpost",
        post: p,
        blocks: c.blocks,
        index: true,
        follow: true,
        includeFaq: true,
      };
    }
  }

  for (const key of YASAL_ANAHTARLAR) {
    if (routePath === `/${key}`) {
      const c = LEGAL_SEO[key][lang];
      // legalKey: gövdeyi üretirken tam metni okumak için (aşağıda renderVisibleBody)
      return { ...c, kind: "legal", legalKey: key.replace(/^legal\//, ""), index: true, follow: true };
    }
  }

  return {
    title: BRAND,
    description: lang === "tr" ? "Profesyonel PDF platformu." : "Professional PDF platform.",
    h1: BRAND,
    intro: lang === "tr" ? "Profesyonel PDF araçları." : "Professional PDF tools.",
    keywords: [],
    faq: [],
    kind: "other",
    index: false,
    follow: false,
  };
}

// ─── JSON-LD ──────────────────────────────────────────────────────────────────
function renderStructuredData(baseUrl, routePath, meta, lang) {
  const t = UI[lang];
  const canonicalUrl = urlForRoute(baseUrl, routePath, lang);
  const orgId = `${baseUrl}/#organization`;
  const nodes = [];

  nodes.push({
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${baseUrl}/#website`,
    // Google site adını önce buradan okur; "PDF Platform" genel bir ifade olduğu için emin olamayıp
    // alan adını gösteriyordu. Yedek adlar ve asıl adresle birebir aynı url bu adı destekler.
    name: BRAND,
    alternateName: [...SITE_ALTERNATE_NAMES],
    url: `${baseUrl}/`,
    inLanguage: t.inLanguageTag,
    description: LANDING_SEO[lang].description,
    publisher: { "@id": orgId },
  });

  nodes.push({
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": orgId,
    name: BRAND,
    url: baseUrl,
    logo: {
      "@type": "ImageObject",
      url: `${baseUrl}/icons/icon-512.png`,
      width: 512,
      height: 512,
    },
    description: t.orgDescription,
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "customer support",
      availableLanguage: ["Turkish", "English"],
    },
    sameAs: [...BRAND_SOCIAL_LINKS],
  });

  if (meta.includeSoftware) {
    nodes.push({
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: meta.h1 || BRAND,
      url: canonicalUrl,
      description: meta.description,
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web Browser",
      browserRequirements:
        "Requires JavaScript. Works in Chrome, Firefox, Edge, Safari.",
      inLanguage: [
        { "@type": "Language", name: "Turkish" },
        { "@type": "Language", name: "English" },
      ],
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: t.priceCurrency,
        availability: "https://schema.org/InStock",
        description: t.softwareOfferDesc,
      },
      brand: { "@type": "Brand", name: BRAND },
      publisher: { "@id": orgId },
      featureList: SOFTWARE_FEATURE_LIST[lang],
      // Yıldızlar — YALNIZCA eşiği geçmiş gerçek oylar. Uydurma ortalama yok:
      // kayıt yoksa alan hiç eklenmez. Uygulama tarafı (src/seo/jsonLd.ts) aynı
      // dosyayı okur; ikisi ayrışırsa sayfa açılınca yıldızlar kaybolurdu.
      ...(PUBLIC_RATINGS_ENABLED && meta.slug && TOOL_RATINGS[meta.slug]
        ? {
            aggregateRating: {
              "@type": "AggregateRating",
              ratingValue: TOOL_RATINGS[meta.slug].ratingValue,
              ratingCount: TOOL_RATINGS[meta.slug].ratingCount,
              bestRating: RATING_BEST,
              worstRating: RATING_WORST,
            },
          }
        : {}),
    });
  }

  // YOL İZİ — arama sonucunda çıplak adres yerine "PDF Platform > Blog > yazı"
  // görünmesini sağlar. Önceden YALNIZCA araç sayfalarında vardı; blog yazıları,
  // fiyatlandırma, API ve yasal sayfalar (128 sayfa) bundan yararlanmıyordu.
  const yolIzi = breadcrumbTrail(meta, lang);
  if (yolIzi.length > 1) {
    nodes.push({
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: yolIzi.map((adim, i) => ({
        "@type": "ListItem",
        position: i + 1,
        name: adim.name,
        item: adim.url === null ? canonicalUrl : urlForRoute(baseUrl, adim.url, lang),
      })),
    });
  }

  if (meta.includePricing) {
    nodes.push({
      "@context": "https://schema.org",
      "@type": "Offer",
      name: t.pricingOfferName,
      description: t.pricingOfferDesc,
      url: canonicalUrl,
      priceCurrency: t.priceCurrency,
      availability: "https://schema.org/InStock",
      seller: { "@id": orgId },
      hasMerchantReturnPolicy: {
        "@type": "MerchantReturnPolicy",
        name: t.returnPolicyName,
        description: t.returnPolicyDesc,
        returnPolicyCategory:
          "https://schema.org/MerchantReturnFiniteReturnWindow",
        merchantReturnDays: 7,
        refundType: "https://schema.org/FullRefund",
        returnFees: "https://schema.org/FreeReturn",
      },
    });
  }

  // BlogPosting — blog yazıları için makale şeması.
  if (meta.kind === "blogpost" && meta.post) {
    nodes.push({
      "@context": "https://schema.org",
      "@type": "BlogPosting",
      headline: meta.title,
      description: meta.description,
      datePublished: meta.post.date,
      dateModified: meta.post.updated,
      inLanguage: lang,
      mainEntityOfPage: canonicalUrl,
      author: { "@type": "Organization", name: BRAND, "@id": orgId },
      publisher: { "@id": orgId },
      image: `${baseUrl}${shareImageForRoute(meta, lang)}`,
    });

    const stepsBlock = Array.isArray(meta.blocks)
      ? meta.blocks.find((b) => b.t === "steps" && Array.isArray(b.items) && b.items.length)
      : null;
    if (stepsBlock) {
      nodes.push({
        "@context": "https://schema.org",
        "@type": "HowTo",
        name: meta.h1,
        description: meta.description,
        inLanguage: lang,
        step: stepsBlock.items.map((s, i) => ({
          "@type": "HowToStep",
          position: i + 1,
          name: s.title,
          text: s.x,
        })),
      });
    }
  }

  // HowTo — rehber içeriği olan araç sayfaları için adım adım şema.
  if (meta.kind === "tool" && meta.slug) {
    const guide = getToolGuide(meta.slug, lang);
    if (guide && guide.steps.length) {
      nodes.push({
        "@context": "https://schema.org",
        "@type": "HowTo",
        name: lang === "tr" ? `${meta.h1} nasıl yapılır?` : `How to use: ${meta.h1}`,
        description: meta.description,
        inLanguage: lang,
        step: guide.steps.map((st, i) => ({
          "@type": "HowToStep",
          position: i + 1,
          name: st.title,
          text: st.x,
        })),
      });
    }
  }

  if (meta.includeFaq && Array.isArray(meta.faq) && meta.faq.length > 0) {
    nodes.push({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: meta.faq.map((item) => ({
        "@type": "Question",
        name: item.q,
        acceptedAnswer: { "@type": "Answer", text: item.a },
      })),
    });
  }

  return nodes
    .map(
      (node) =>
        `<script type="application/ld+json">${JSON.stringify(node)}</script>`,
    )
    .join("\n    ");
}

// ─── Görünür gövde (crawler + AI motorları + ilk boya içeriği) ────────────────
function renderBlogBlocksHtml(blocks, lang) {
  // CTA hedefleri dil önekli olmalı: EN yazı TR araç sayfasına link verirse hem
  // kullanıcı yanlış dile düşer hem de Google'a "asıl sürüm TR" sinyali gider.
  const localize = (target) =>
    lang === PRIMARY_LANG || !String(target).startsWith("/")
      ? target
      : localizedPath(String(target), lang);
  return blocks
    .map((b) => {
      if (b.t === "lead") return `<p class="seo-lead">${escapeHtml(b.x)}</p>`;
      if (b.t === "p" || b.t === "tip") return `<p>${escapeHtml(b.x)}</p>`;
      if (b.t === "h2") return `<h2>${escapeHtml(b.x)}</h2>`;
      if (b.t === "h3") return `<h3>${escapeHtml(b.x)}</h3>`;
      if (b.t === "ul") return `<ul>${b.items.map((i) => `<li>${escapeHtml(i)}</li>`).join("")}</ul>`;
      if (b.t === "ol") return `<ol${b.start && b.start > 1 ? ` start="${b.start}"` : ""}>${b.items.map((i) => `<li>${escapeHtml(i)}</li>`).join("")}</ol>`;
      if (b.t === "steps") return `<ol>${b.items.map((s) => `<li><strong>${escapeHtml(s.title)}:</strong> ${escapeHtml(s.x)}</li>`).join("")}</ol>`;
      if (b.t === "cta") return `<p><a href="${escapeHtml(localize(b.tool))}"><strong>${escapeHtml(b.title)}</strong> — ${escapeHtml(b.x)}</a></p>`;
      return "";
    })
    .join("");
}

// Araç kısa etiketi — SEO title'ın "—" öncesi kısmı (ör. "PDF Birleştir").
function toolShortLabel(slug, lang) {
  const t = TOOL_SEO[slug]?.[lang]?.title || "";
  return (t.split(/[—–|]/)[0] || "").trim() || slug.replace(/-/g, " ");
}
function toolLi(slug, lang) {
  return `<li><a href="${href(`/tools/${slug}`, lang)}">${escapeHtml(toolShortLabel(slug, lang))}</a></li>`;
}
function blogTitleFor(slug, lang) {
  const p = BLOG_POSTS.find((x) => x.slug === slug);
  if (!p) return slug.replace(/-/g, " ");
  return (p[lang] || p[PRIMARY_LANG]).title;
}
// Bu aracı ilgili gösteren blog yazıları (ters harita).
function guidesForTool(toolSlug) {
  return Object.keys(BLOG_RELATED_TOOLS).filter((b) => BLOG_RELATED_TOOLS[b].includes(toolSlug));
}

/**
 * Sayfanın yol izi adımları: [{name, url}] — son adım url:null (sayfanın kendisi).
 * Ara adım yoksa tek adım döner ve yol izi basılmaz.
 */
function breadcrumbTrail(meta, lang) {
  const t = UI[lang];
  const kok = { name: BRAND, url: "/" };
  const blogAdi = lang === "tr" ? "Blog" : "Blog";
  const araclarAdi = lang === "tr" ? "PDF Araçları" : "PDF Tools";
  const yasalAdi = lang === "tr" ? "Yasal" : "Legal";

  switch (meta.kind) {
    case "tool":
      return [kok, { name: araclarAdi, url: "/" }, { name: meta.h1, url: null }];
    case "blogpost":
      return [kok, { name: blogAdi, url: "/blog" }, { name: meta.h1, url: null }];
    case "blogindex":
      return [kok, { name: blogAdi, url: null }];
    case "pricing":
    case "about":
      return [kok, { name: meta.h1, url: null }];
    case "legal":
      return [kok, { name: yasalAdi, url: "/terms" }, { name: meta.h1, url: null }];
    default:
      return [kok];
  }
}

/** Gezinme listesinde sayfanın kendisini gizlemek için mantıksal yolu. */
function routePathOf(meta) {
  return meta.routePath || "";
}

function renderVisibleBody(baseUrl, meta, lang) {
  const t = UI[lang];
  const base = linkBase(lang);
  const parts = [];
  parts.push(`<h1>${escapeHtml(meta.h1)}</h1>`);
  parts.push(`<p class="seo-intro">${escapeHtml(meta.intro)}</p>`);

  // Yayınlanmış (≥10 gerçek oy) araç puanı: JSON-LD'deki aggregateRating'in sayfada GÖRÜNÜR karşılığı.
  // Google yalnızca ziyaretçiye görünen puanın işaretlenmesine izin veriyor. Puan yoksa hiçbir şey basılmaz.
  if (PUBLIC_RATINGS_ENABLED && meta.kind === "tool" && meta.slug && TOOL_RATINGS[meta.slug]) {
    const r = TOOL_RATINGS[meta.slug];
    const sayi = String(r.ratingValue).replace(".", lang === "tr" ? "," : ".");
    parts.push(
      `<p class="seo-rating">${lang === "tr" ? `Kullanıcı puanı: ${sayi} / ${RATING_BEST} (${r.ratingCount} değerlendirme)` : `User rating: ${sayi} / ${RATING_BEST} (${r.ratingCount} ratings)`}</p>`,
    );
  }

  // Blog yazısının KAPAK GÖRSELİ — gövdede de görünsün.
  // Kapaklar üretiliyordu ama yalnızca paylaşım etiketinde kullanılıyordu;
  // yazının kendi sayfasında hiç görsel yoktu. Bu, görsel aramasında hiç
  // görünmemek ve 56 yazıda alt metin fırsatını kullanmamak demekti.
  if (meta.kind === "blogpost" && meta.post && coverMap) {
    const kapak = coverMap.get(`${lang}:${meta.post.slug}`);
    if (kapak) {
      parts.push(
        `<figure class="seo-cover"><img src="${escapeHtml(kapak)}" width="1200" height="630" loading="lazy" decoding="async" alt="${escapeHtml(meta.h1)}" /></figure>`,
      );
    }
  }

  // Blog yazısı — tam makale gövdesi (crawler görünür metin)
  if (meta.kind === "blogpost" && Array.isArray(meta.blocks)) {
    parts.push(`<article class="seo-article">${renderBlogBlocksHtml(meta.blocks, lang)}</article>`);
    const rel = (meta.post && BLOG_RELATED_TOOLS[meta.post.slug]) || [];
    if (rel.length) {
      parts.push(
        `<nav aria-label="${t.ariaToolsForTask}" class="seo-related-tools"><h2>${t.toolsForTask}</h2><ul>${rel.map((s) => toolLi(s, lang)).join("")}</ul></nav>`,
      );
    }
    // Konuca yakın diğer rehberler (React sayfasıyla aynı sıralama).
    if (meta.post) {
      const sib = relatedBlogPosts(meta.post.slug, 3, (p) => routeHasLang(`/blog/${p.slug}`, lang));
      if (sib.length) {
        const gl = sib
          .map((p) => `<li><a href="${href(`/blog/${p.slug}`, lang)}">${escapeHtml((p[lang] || p[PRIMARY_LANG]).title)}</a></li>`)
          .join("");
        parts.push(
          `<nav aria-label="${t.ariaRelatedGuides}" class="seo-related-guides"><h2>${t.relatedGuides}</h2><ul>${gl}</ul></nav>`,
        );
      }
    }
  }

  // Araç sayfası — adım adım anlatım + kullanım senaryoları (en çok aranan araçlar)
  if (meta.kind === "tool" && meta.slug) {
    const guide = getToolGuide(meta.slug, lang);
    if (guide) {
      const adimBaslik = lang === "tr" ? `${meta.h1} nasıl yapılır?` : `How to use: ${meta.h1}`;
      const senaryoBaslik = lang === "tr" ? "Ne zaman işe yarar?" : "When is it useful?";
      parts.push(
        `<section class="seo-howto"><h2>${escapeHtml(adimBaslik)}</h2><ol>${guide.steps
          .map((st) => `<li><strong>${escapeHtml(st.title)}:</strong> ${escapeHtml(st.x)}</li>`)
          .join("")}</ol></section>`,
      );
      if (guide.useCases.length) {
        parts.push(
          `<section class="seo-usecases"><h2>${senaryoBaslik}</h2><ul>${guide.useCases
            .map((u) => `<li><strong>${escapeHtml(u.title)}:</strong> ${escapeHtml(u.x)}</li>`)
            .join("")}</ul></section>`,
        );
      }
    }
  }

  // Araç sayfası — tematik ilgili araçlar + ilgili rehberler
  if (meta.kind === "tool" && meta.slug) {
    const rel = TOOL_RELATED_TOOLS[meta.slug] || [];
    if (rel.length) {
      parts.push(
        `<nav aria-label="${t.ariaRelatedTools}" class="seo-related-tools"><h2>${t.relatedTools}</h2><ul>${rel.map((s) => toolLi(s, lang)).join("")}</ul></nav>`,
      );
    }
    const guides = guidesForTool(meta.slug).filter((s) => routeHasLang(`/blog/${s}`, lang));
    if (guides.length) {
      const gl = guides
        .map((s) => `<li><a href="${href(`/blog/${s}`, lang)}">${escapeHtml(blogTitleFor(s, lang))}</a></li>`)
        .join("");
      parts.push(
        `<nav aria-label="${t.ariaRelatedGuides}" class="seo-related-guides"><h2>${t.relatedGuides}</h2><ul>${gl}</ul></nav>`,
      );
    }
  }

  // Blog index — yazı kartlarına iç bağlantı
  if (meta.kind === "blogindex") {
    const links = getBlogPostsSorted()
      .filter((p) => routeHasLang(`/blog/${p.slug}`, lang))
      .map((p) => {
        const c = p[lang] || p[PRIMARY_LANG];
        return `<li><a href="${href(`/blog/${p.slug}`, lang)}"><strong>${escapeHtml(c.title)}</strong></a><span> — ${escapeHtml(c.excerpt)}</span></li>`;
      })
      .join("");
    parts.push(`<nav aria-label="${t.ariaBlogPosts}" class="seo-posts"><h2>${t.allPosts}</h2><ul>${links}</ul></nav>`);
  }

  // Ana sayfa — hedef kitle şeridi. React şeridiyle aynı kaynak ve aynı bağlantılar (audienceTags.mjs).
  if (routePathOf(meta) === "/") {
    const kitle = AUDIENCE_TAGS[lang]
      .map((e) =>
        (e.blog || e.tool) && routeHasLang(audiencePath(e), lang)
          ? `<li><a href="${href(audiencePath(e), lang)}">${escapeHtml(e.label)}</a></li>`
          : `<li>${escapeHtml(e.label)}</li>`,
      )
      .join("");
    parts.push(`<ul class="seo-audience">${kitle}</ul>`);
  }

  // Fotoğraf ana sayfası: yalnız fotoğraf araçlarına iç bağlantı (basvuru-fotografi-hazirla + kayıt dosyasındakiler)
  if (meta.kind === "photohome") {
    const slugs = ["basvuru-fotografi-hazirla", "gorsel-sikistir", "gorsel-boyutlandir", ...PHOTO_TOOL_SLUGS];
    const links = [...new Set(slugs)].map((slug) => {
      const c = TOOL_SEO[slug]?.[lang];
      const label = c ? c.h1 : slug.replace(/-/g, " ");
      return `<li><a href="${href(`/tools/${slug}`, lang)}">${escapeHtml(label)}</a>${c ? `<span> — ${escapeHtml(c.description)}</span>` : ""}</li>`;
    }).join("");
    parts.push(
      `<nav aria-label="${lang === "tr" ? "Fotoğraf araçları" : "Photo tools"}" class="seo-tools"><h2>${lang === "tr" ? "Fotoğraf Araçları" : "Photo Tools"}</h2><ul>${links}</ul></nav>`,
    );
  }

  if (meta.kind === "videohome") {
    const links = VIDEO_TOOL_SLUGS.map((slug) => {
      const c = TOOL_SEO[slug]?.[lang];
      return `<li><a href="${href(`/tools/${slug}`, lang)}">${escapeHtml(c ? c.h1 : slug)}</a>${c ? `<span> — ${escapeHtml(c.description)}</span>` : ""}</li>`;
    }).join("");
    parts.push(
      `<nav aria-label="${lang === "tr" ? "Video araçları" : "Video tools"}" class="seo-tools"><h2>${lang === "tr" ? "Video ve Ses Araçları" : "Video and Audio Tools"}</h2><ul>${links}</ul></nav>`,
    );
  }

  // Araç ve landing sayfalarında tüm araçlara iç bağlantı
  if (meta.kind === "tool" || meta.kind === "landing") {
    // Sayfanın kendisi listeden çıkarılır; kendine bağlantı bir sinyal taşımaz,
    // yalnızca listeyi uzatır ve gerçek bağlantıları seyreltir.
    const links = TOOL_SLUGS.filter((slug) => slug !== meta.slug).map((slug) => {
      const c = TOOL_SEO[slug]?.[lang];
      const label = c ? c.h1 : slug.replace(/-/g, " ");
      return `<li><a href="${href(`/tools/${slug}`, lang)}">${escapeHtml(label)}</a></li>`;
    }).join("");
    parts.push(
      `<nav aria-label="${t.ariaAllTools}" class="seo-tools"><h2>${t.allTools}</h2><ul>${links}</ul></nav>`,
    );
  }

  if (meta.kind === "pricing") {
    parts.push(t.pricingCta(base));
  }

  // Yasal sayfalar — TAM metin. Önceden yalnızca başlık + tek cümle üretiliyordu;
  // arama motoru şartlar/gizlilik/KVKK sayfalarını 15-20 kelimelik boş sayfa
  // olarak görüyordu. Metin React tarafıyla aynı kaynaktan gelir (legalContent.mjs).
  if (meta.kind === "legal" && meta.legalKey) {
    const belge = legalDocuments[lang] && legalDocuments[lang][meta.legalKey];
    if (belge) {
      const bolumler = belge.sections
        .map(
          (b) =>
            `<section><h2>${escapeHtml(b.title)}</h2>${yasalBloklar(b.paragraphs)}</section>`,
        )
        .join("");
      parts.push(
        `<article class="seo-legal"><p>${escapeHtml(belge.summary)}</p>` +
          `<p><strong>${escapeHtml(belge.effectiveDateLabel)}:</strong> ${escapeHtml(belge.effectiveDate)}</p>` +
          `${bolumler}</article>`,
      );
    }
  }

  // Hakkımızda — TAM metin (React sayfasıyla aynı kaynak: aboutContent.mjs).
  if (meta.kind === "about") {
    const a = aboutCopy[lang];
    const liste = (ogeler) =>
      `<ul>${ogeler.map((o) => `<li><strong>${escapeHtml(o.name || o.label)}</strong> ${escapeHtml(o.description || o.text)}</li>`).join("")}</ul>`;
    parts.push(
      `<article class="seo-about">` +
        `<section><h2>${escapeHtml(a.story.title)}</h2>${a.story.paragraphs.map((x) => `<p>${escapeHtml(x)}</p>`).join("")}</section>` +
        `<section><h2>${escapeHtml(a.purpose.title)}</h2>${liste(a.purpose.items)}</section>` +
        `<section><h2>${escapeHtml(a.principles.title)}</h2>${liste(a.principles.items)}</section>` +
        `<section><h2>${escapeHtml(a.offer.title)}</h2>${liste(a.offer.items)}</section>` +
        `<section><h2>${escapeHtml(a.contact.title)}</h2><p>${escapeHtml(a.contact.description)} ${escapeHtml(a.contact.email)}</p>` +
        `<p>${escapeHtml(a.contact.legalLead)} ${a.contact.links.map((l) => `<a href="${href(l.href, lang)}">${escapeHtml(l.label)}</a>`).join(" · ")}</p></section>` +
        `</article>`,
    );
  }

  // SSS bölümü (görünür) — FAQPage schema ile birebir aynı metin
  if (Array.isArray(meta.faq) && meta.faq.length > 0) {
    const items = meta.faq
      .map(
        (f) =>
          `<div class="seo-faq-item"><h3>${escapeHtml(f.q)}</h3><p>${escapeHtml(f.a)}</p></div>`,
      )
      .join("");
    parts.push(
      `<section aria-label="${t.ariaFaq}" class="seo-faq"><h2>${t.faqHeading}</h2>${items}</section>`,
    );
  }

  // SİTE GEZİNMESİ — her sayfanın altında.
  // Altbilgi yalnızca JavaScript çalıştıktan sonra oluşuyordu; arama motorunun
  // ilk gördüğü HTML'de blog, fiyatlandırma, API ve yasal sayfalara giden
  // HİÇBİR bağlantı yoktu (denetimde 14 sayfa "öksüz" çıktı). İç bağlantı,
  // "bu sayfa önemli mi" kararındaki en güçlü sinyallerden biridir.
  const gezinme = t.siteNav
    .filter(([p]) => p !== routePathOf(meta))
    .map(([p, ad]) => `<li><a href="${href(p, lang)}">${escapeHtml(ad)}</a></li>`)
    .join("");
  parts.push(
    `<nav aria-label="${t.ariaSiteNav}" class="seo-sitenav"><h2>${t.siteNavHeading}</h2><ul>${gezinme}</ul></nav>`,
  );

  return `<div id="root"><main class="seo-prerender">${parts.join("")}</main></div>`;
}

// ─── hreflang blokları (HTML <link> + sitemap <xhtml:link>) ───────────────────
/** Bir mantıksal route için tüm dil alternatiflerinin URL haritası. */
function altUrlsForRoute(baseUrl, routePath) {
  const map = {};
  for (const lang of LANGS) {
    if (routeHasLang(routePath, lang)) {
      map[lang] = urlForRoute(baseUrl, routePath, lang);
    }
  }
  return map;
}
function renderHreflangLinks(baseUrl, routePath) {
  const alts = altUrlsForRoute(baseUrl, routePath);
  const lines = [];
  for (const lang of LANGS) {
    if (alts[lang]) {
      lines.push(`<link rel="alternate" hreflang="${lang}" href="${alts[lang]}" />`);
    }
  }
  // x-default → birincil (TR) sürüm
  if (alts[PRIMARY_LANG]) {
    lines.push(`<link rel="alternate" hreflang="x-default" href="${alts[PRIMARY_LANG]}" />`);
  }
  return lines.join("\n    ");
}
function renderSitemapHreflang(baseUrl, routePath) {
  const alts = altUrlsForRoute(baseUrl, routePath);
  const lines = [];
  for (const lang of LANGS) {
    if (alts[lang]) {
      lines.push(`    <xhtml:link rel="alternate" hreflang="${lang}" href="${escapeXml(alts[lang])}"/>`);
    }
  }
  if (alts[PRIMARY_LANG]) {
    lines.push(`    <xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(alts[PRIMARY_LANG])}"/>`);
  }
  return lines.join("\n");
}

// ─── Tam HTML ─────────────────────────────────────────────────────────────────
function renderPrerenderHtml(baseUrl, routePath, lang) {
  const t = UI[lang];
  // routePath: gövdedeki site gezinmesinin sayfanın kendisini gizlemesi için.
  const meta = { ...pageMetaForRoute(routePath, lang), routePath };
  const canonicalUrl = urlForRoute(baseUrl, routePath, lang);
  const robots = meta.index
    ? meta.follow
      ? "index, follow, max-image-preview:large"
      : "index, nofollow"
    : "noindex, nofollow";
  const title = escapeHtml(meta.title);
  const description = escapeHtml(meta.description);
  const ogImage = `${baseUrl}${shareImageForRoute(meta, lang)}`;

  return `<!doctype html>
<html lang="${lang}">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="theme-color" content="#0f172a" />
    <!-- Pinterest site doğrulama (claim). Tüm prerender sayfalarda; Pinterest ana sayfayı okur. -->
    <meta name="p:domain_verify" content="4d2ff89418f6e0e09f7856f276c42ad3" />
    <script>
      // Bakım modu ipucu (localStorage, 5dk TTL) varsa prerender içeriğini GÖRSEL gizle.
      // React mount edip MaintenancePage gösterene kadar "landing bir an görünüp kaybolma"
      // (flicker) olmasın. İçerik DOM'da kalır (yalnızca visibility:hidden) → SEO/crawler etkilenmez.
      try {
        var h = JSON.parse(localStorage.getItem("nb-maintenance-mode-hint") || "null");
        if (h && h.active === true && typeof h.ts === "number" && Date.now() - h.ts < 300000) {
          document.documentElement.className += " nb-maint";
        }
      } catch (e) {}
    </script>
    <link rel="icon" type="image/png" sizes="32x32" href="/icons/favicon-32.png" />
    <link rel="icon" type="image/png" sizes="192x192" href="/icons/icon-192.png" />
    <!-- Yönetim paneli (/nbadmin) AYRI uygulama olarak yüklenir: kendi manifest'i ve simgesi (index.html ile aynı mantık). -->
    <script>
      (function () {
        var p = location.pathname;
        var admin = p === "/nbadmin" || p.indexOf("/nbadmin/") === 0;
        var l = document.createElement("link");
        l.rel = "manifest";
        l.href = admin ? "/admin.webmanifest" : "/manifest.webmanifest";
        document.head.appendChild(l);
        window.__nbAdminPwa = admin;
      })();
    </script>
    <meta name="application-name" content="${BRAND}" />
    <meta name="mobile-web-app-capable" content="yes" />
    <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
    <script>
      if (window.__nbAdminPwa) {
        var a = document.querySelector('link[rel="apple-touch-icon"]');
        if (a) a.setAttribute("href", "/icons/admin-apple-touch-icon.png");
      }
    </script>
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
    <meta name="apple-mobile-web-app-title" content="${BRAND}" />
    <meta name="msapplication-TileColor" content="#0f172a" />
    <title>${title}</title>
    <meta name="description" content="${description}" />
    <meta name="robots" content="${robots}" />
    <meta name="googlebot" content="${robots}" />
    <link rel="canonical" href="${canonicalUrl}" />
    <!-- Blog beslemesi: okuyucular ve otomasyon araçları bu satırdan bulur. -->
    ${rssDiscoveryLink(baseUrl, lang)}
    <!-- Çok dilli: TR (öneksiz) + EN (/en/) karşılıklı hreflang; x-default = TR. -->
    ${renderHreflangLinks(baseUrl, routePath)}
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="${BRAND}" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:image" content="${ogImage}" />
    <meta property="og:image:width" content="${DEFAULT_OG_IMAGE_WIDTH}" />
    <meta property="og:image:height" content="${DEFAULT_OG_IMAGE_HEIGHT}" />
    <meta property="og:image:alt" content="${title}" />
    <meta property="og:url" content="${canonicalUrl}" />
    <meta property="og:locale" content="${t.ogLocale}" />
    <meta property="og:locale:alternate" content="${t.ogLocaleAlt}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:site" content="@nbglobalstudio" />
    <meta name="twitter:creator" content="@nbglobalstudio" />
    <meta name="twitter:title" content="${title}" />
    <meta name="twitter:description" content="${description}" />
    <meta name="twitter:image" content="${ogImage}" />
    <meta name="twitter:image:alt" content="${title}" />
    <!-- Yazı tipleri sitenin kendi sunucusundan gelir (üçüncü tarafa IP gitmez). Yalnızca ilk ekranda görünen Inter önceden yüklenir. -->
    <link rel="preload" as="font" type="font/woff2" href="/fonts/inter-latin-wght-normal.woff2" crossorigin />
    <link rel="stylesheet" href="/fonts/fonts.css" />
    <style>
      /* Anlık koyu zemin: React yüklenene dek beyaz "flash" olmaz (uygulama bg ile aynı). */
      html,body{margin:0;background:#0f172a}
      /* Prerender içeriği YALNIZCA arama motorları / JS'siz botlar için DOM'da durur;
         kullanıcıya görsel olarak GÖSTERİLMEZ (flash/FOUC önlenir). React hidrasyonunda
         zaten gerçek arayüzle değiştirilir. SEO KAYBI YOK: metin DOM'da + erişilebilirlik
         ağacında kalır; Google JS render edince gerçek sayfayı görür (sr-only/clip tekniği). */
      .seo-prerender{position:absolute!important;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap;border:0}
    </style>
    ${renderStructuredData(baseUrl, routePath, meta, lang)}
  </head>
  <body>
    ${renderVisibleBody(baseUrl, meta, lang)}
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>`;
}

// ─── robots.txt & sitemap.xml ─────────────────────────────────────────────────
const blockIndexing = readBlockSearchIndexing();
const base = readEnvBaseUrl();
mkdirSync(publicDir, { recursive: true });

let robots;
if (blockIndexing) {
  robots = `User-agent: *
Disallow: /
`;
} else {
  robots = `User-agent: *
Disallow: /api/

Sitemap: ${base}/sitemap.xml
`;
}

// Mantıksal route listesi (dil-öneksiz). Her biri sitemap'te TR + EN olarak çıkar.
/**
 * Alt dizindeki yasal sayfalar (/legal/...). Önceden prerender EDİLMİYORDU: sunucu bu adreslere ana sayfanın
 * kopyasını (aynı başlık + canonical=ana sayfa) döndürüyor, Google da bunları ana sayfa kopyası olarak
 * dizine alıyordu. Anahtar = LEGAL_SEO anahtarı = URL yolu; metin legalContent.mjs'teki aynı adlı belgeden gelir.
 */
const YASAL_ALT_SAYFALAR = ["legal/on-bilgilendirme", "legal/mesafeli-satis", "legal/iptal-iade", "legal/cerez-politikasi"];
const YASAL_ANAHTARLAR = ["terms", "privacy", "kvkk", ...YASAL_ALT_SAYFALAR];

const LOGICAL_ROUTES = [
  { path: "/", changefreq: "weekly", priority: "1.0" },
  { path: "/fotograf", changefreq: "weekly", priority: "0.8" },
  { path: "/video", changefreq: "weekly", priority: "0.8" },
  { path: "/pricing", changefreq: "weekly", priority: "0.8" },
  { path: "/about", changefreq: "monthly", priority: "0.5" },
  { path: "/terms", changefreq: "monthly", priority: "0.4" },
  { path: "/privacy", changefreq: "monthly", priority: "0.4" },
  { path: "/kvkk", changefreq: "monthly", priority: "0.4" },
  ...YASAL_ALT_SAYFALAR.map((k) => ({ path: `/${k}`, changefreq: "monthly", priority: "0.3" })),
  ...TOOL_SLUGS.map((slug) => ({ path: `/tools/${slug}`, changefreq: "weekly", priority: "0.9" })),
  { path: "/blog", changefreq: "weekly", priority: "0.7" },
  ...BLOG_POSTS.map((p) => ({ path: `/blog/${p.slug}`, changefreq: "monthly", priority: "0.7" })),
];
// Yalnızca sitemap'e giren, prerender edilmeyen ek rotalar.
// BOŞ: /login ve /register buradaydı ama prerender edilmedikleri için SPA
// fallback'e düşüyor, React de oturum durumuna göre yönlendiriyordu. Google
// bunları "Yönlendirmeli sayfa" diye raporluyor (/en/register dahil) ve
// sitemap'te hata olarak birikiyordu. Kimlik doğrulama sayfalarının arama
// sonucunda işi yok — sitemap'ten çıkarıldılar.
const SITEMAP_EXTRA_ROUTES = [];

// Önceki sitemap'teki lastmod değerleri: içeriği DEĞİŞMEYEN sayfalar eski
// tarihini korur. Her build'de tüm site "bugün güncellendi" demek Google'ın
// lastmod sinyaline olan güvenini yitirmesine ve taramanın seyrelmesine yol açar.
const previousLastmod = new Map();
try {
  const prev = readFileSync(join(publicDir, "sitemap.xml"), "utf8");
  const re = /<loc>([^<]+)<\/loc>[\s\S]*?<lastmod>([^<]+)<\/lastmod>/g;
  let m;
  while ((m = re.exec(prev)) !== null) previousLastmod.set(m[1], m[2]);
} catch {
  /* ilk üretim — önceki sitemap yok */
}
/**
 * Sayfanın OKUYUCU İÇİN anlamlı olmayan işaretlemesini karşılaştırma dışında
 * bırakır. Yalnızca lastmod kararında kullanılır; yazılan dosya tam haliyle
 * kaydedilir.
 */
function stripNonContentMarkup(html) {
  if (html == null) return null;
  return html
    // Satir sonlarini esitle: dosya diskten CRLF ile okunmus olabilir, uretilen
    // metin ise LF. Esitlenmezse HER satir farkli gorunur ve tum sayfalar
    // "degisti" sayilir.
    .replace(new RegExp(String.fromCharCode(13,10),"g"), String.fromCharCode(10))
    .replace(/^\s*<!-- Blog beslemesi:[^\n]*\n/gm, "")
    .replace(/^\s*<link rel="alternate" type="application\/rss\+xml"[^\n]*\n/gm, "");
}

/** Prerender sırasında içeriği gerçekten değişen route'lar (dil fark etmeksizin). */
const changedRoutes = new Set();

writeFileSync(join(publicDir, "robots.txt"), robots, "utf8");

// ─── Prerendered HTML snapshots (TR + EN) ─────────────────────────────────────
const prerenderRoutes = [
  "/",
  "/fotograf",
  "/video",
  "/pricing",
  "/about",
  "/terms",
  "/privacy",
  "/kvkk",
  ...YASAL_ALT_SAYFALAR.map((k) => `/${k}`),
  ...TOOL_SLUGS.map((slug) => `/tools/${slug}`),
  "/blog",
  ...BLOG_POSTS.map((p) => `/blog/${p.slug}`),
];

// ─── Blog kapak görselleri ────────────────────────────────────────────────────
// Her yazı için markalı 1200x630 kapak. Hem beslemede duyurulur hem de yazının
// KENDİ og:image'i olur — paylaşımda her yazı kendi görseliyle çıksın diye
// prerender HTML'lerinden ÖNCE üretilir.
let coverMap;
if (blockIndexing) {
  console.log("[seo] kapak görselleri atlandı (indeksleme kapalı ortam)");
} else {
  const covers = await writeBlogCovers({ frontendRoot, publicDir, baseUrl: base });
  coverMap = covers.map;
  console.log(
    `[seo] kapak görselleri: ${covers.written.length} üretildi, ${covers.skipped} değişmedi`,
  );
}

/** Bu sayfanın paylaşım görseli: blog yazısında kendi kapağı, diğerlerinde genel görsel. */
function shareImageForRoute(meta, lang) {
  if (meta.kind === "blogpost" && meta.post && coverMap) {
    const rel = coverMap.get(`${lang}:${meta.post.slug}`);
    if (rel) return rel;
  }
  return ogImageForLang(lang);
}

let pageCount = 0;
/** Bu build'de üretilen prerender dosyaları — yetim temizliği için. */
const writtenFiles = new Set();
for (const lang of LANGS) {
  for (const routePath of prerenderRoutes) {
    if (!routeHasLang(routePath, lang)) continue;
    const outPath = outFileForRoute(routePath, lang);
    writtenFiles.add(outPath);
    const html = renderPrerenderHtml(base, routePath, lang);
    let previousHtml = null;
    try {
      previousHtml = readFileSync(outPath, "utf8");
    } catch {
      /* yeni sayfa */
    }
    // "İçerik değişti mi" karşılaştırması ÖNCE teknik satırlardan arındırılır.
    // Aksi halde <head>'e eklenen tek bir satır (ör. besleme duyurusu) TÜM
    // sayfaları "bugün güncellendi" yapar; sitemap'teki tarih sinyali anlamını
    // yitirir ve Google tarama sıklığını düşürür (bkz. previousLastmod notu).
    if (stripNonContentMarkup(previousHtml) !== stripNonContentMarkup(html)) {
      changedRoutes.add(routePath);
    }
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, html, "utf8");
    pageCount++;
  }
}

// ─── Yetim prerender dosyalarını sil ─────────────────────────────────────────
// Bir slug değiştiğinde (ör. /en/blog/pdf-word-donusturme → /en/blog/convert-pdf-to-word)
// eski dizin public/ içinde kalırsa Render onu GERÇEK DOSYA olarak servis eder ve
// render.yaml'daki 301 kuralı hiç çalışmaz → Google iki kopya görür. Bu yüzden bu
// build'de üretilmeyen her prerender index.html'i kaldırıyoruz.
function pruneOrphanPrerenders(dir) {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    const full = join(dir, e.name);
    if (e.isDirectory()) {
      pruneOrphanPrerenders(full);
    } else if (e.name === "index.html" && !writtenFiles.has(full)) {
      rmSync(full);
      console.log("[seo] yetim prerender silindi:", full.replace(publicDir, ""));
    }
  }
}
for (const sub of ["en", "blog", "tools", "pricing", "about", "terms", "privacy", "kvkk", "legal", "pdf-api"]) {
  pruneOrphanPrerenders(join(publicDir, sub));
}

// Sitemap EN SON üretilir: lastmod, prerender sırasında gerçekten değişen
// sayfalara göre belirlenir (değişmeyenler eski tarihini korur).
let sitemap;
if (blockIndexing) {
  sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
</urlset>
`;
} else {
  // Her mantıksal route için mevcut her dilde bir <url> (çift yönlü hreflang ile).
  const urlEntries = [];
  for (const route of [...LOGICAL_ROUTES, ...SITEMAP_EXTRA_ROUTES]) {
    for (const lang of LANGS) {
      if (!routeHasLang(route.path, lang)) continue;
      urlEntries.push({
        loc: urlForRoute(base, route.path, lang),
        routePath: route.path,
        changefreq: route.changefreq,
        priority: route.priority,
      });
    }
  }

  const lastmodFor = (u) => {
    const previous = previousLastmod.get(u.loc);
    if (!previous) return todayIso; // yeni URL
    return changedRoutes.has(u.routePath) ? todayIso : previous;
  };

  sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urlEntries
  .map(
    (u) => `  <url>
    <loc>${escapeXml(u.loc)}</loc>
${renderSitemapHreflang(base, u.routePath)}
    <lastmod>${lastmodFor(u)}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`,
  )
  .join("\n")}
</urlset>
`;
}

writeFileSync(join(publicDir, "sitemap.xml"), sitemap, "utf8");

// ─── RSS beslemeleri ──────────────────────────────────────────────────────────
// Sitemap'ten SONRA üretilir; yetim prerender temizliği yalnızca index.html
// dosyalarına dokunduğu için beslemeler silinmez.
const rss = writeRssFeeds({ publicDir, baseUrl: base, blockIndexing, coverMap });
if (rss.skipped) {
  console.log("[seo] RSS beslemesi atlandı (indeksleme kapalı ortam)");
} else {
  console.log("[seo] RSS beslemeleri üretildi:", rss.written.join(", "));
}

// ─── Sosyal medya anahtar kelime bankası ──────────────────────────────────────
// Otomasyon etiketleri buradan alır; sitenin hedef arama terimleriyle aynı.
const social = writeSocialKeywords({ publicDir, baseUrl: base });
console.log(`[seo] sosyal medya anahtar kelimeleri: ${social.count} yazı → ${social.path}`);

// ─── Instagram carousel slaytları ─────────────────────────────────────────────
// Yazının adımlarından 4:5 kaydırmalı görseller; dosyalar gitignore'da, her yayında
// üretilir. Üretilemezse otomasyon tek görselle devam eder (yayın bloke olmaz).
try {
  const carousel = await writeCarousels({ frontendRoot, publicDir, baseUrl: base });
  console.log(
    `[seo] carousel: ${carousel.posts} yazı, ${carousel.written} slayt yazıldı, ${carousel.skipped} değişmedi → ${carousel.path}`,
  );
} catch (err) {
  console.warn(`[seo] carousel üretilemedi (otomasyon tek görselle sürer): ${err instanceof Error ? err.message : err}`);
}

// ─── X (Twitter) içerik kaynağı + görseller ──────────────────────────────────
// İpuçları yazıların kendi başlıklarından alınır; görseller gitignore'da. Üretilemezse otomasyon X'i atlar (yayın bloke olmaz).
try {
  const x = await writeSocialX({ publicDir, baseUrl: base });
  console.log(`[seo] X içeriği: ${x.posts} yazı, ${x.products} ürün; ${x.written} görsel yazıldı, ${x.skipped} değişmedi → ${x.path}`);
} catch (err) {
  console.warn(`[seo] X içeriği üretilemedi (otomasyon X'i atlar): ${err instanceof Error ? err.message : err}`);
}

console.log(
  "[seo] robots + sitemap + prerendered HTML generated:",
  blockIndexing ? "(block indexing)" : base,
  `| ${pageCount} pages, langs=${LANGS.join("+")}`,
);
