/**
 * UYGULAMA YÖNLENDİRME — adres çubuğu ile ekran arasındaki eşleme.
 *
 * Hangi adres hangi ekranı açar, izlemeye hangi ad gönderilir, araç sayfasından
 * gelen kullanıcı giriş sonrası nereye döner: hepsi burada. Ana uygulama
 * dosyasının içinde durduğunda o dosyayı gereksiz büyütüyor ve bu mantığı
 * bulmayı zorlaştırıyordu.
 */
import { accountPanelFromPath } from "./accountPaths";
import { PHOTO_TOOL_SLUGS } from "../seo/photoTools.mjs";
import { VIDEO_TOOL_SLUGS } from "../seo/videoTools.mjs";
import type { FeatureKey } from "../api/subscription";
import { stripLangPrefix } from "../hooks/usePreferredLanguage";
import { parseWorkspaceToolPath, toolSlugForFeature } from "./toolRoutes";
import type { AppView, ContentPanel } from "./appViews";

export function workspacePathForFeature(featureId: FeatureKey): string {
  return `/tools/${toolSlugForFeature(featureId)}`;
}

/** createMergeJob yanıtı gelene kadar UI'da anında gösterilen yer tutucu iş kimliği. */
export const MERGE_JOB_PENDING_ID = "__merge_pending__";
/** Büyük birleştirmeler (10k+ sayfa) dakikalar sürebilir; 30 sn ile iptal etmeyin. */
export const MERGE_WATCHDOG_MS = 6 * 60 * 60 * 1000;
/** Büyük PDF'lerde /api/inspect-pdf uzun sürebilir; 30 sn ile yükleme iptali yapmayın. */
export const PDF_INSPECT_TIMEOUT_MS = 15 * 60 * 1000;
/** Result-store (Sayfa Sil, Split, …) sunucu işi uzun sürebilir; merge watchdog ile uyumlu üst sınır. */
export const TOOL_PIPELINE_WATCHDOG_MS = 6 * 60 * 60 * 1000;

export function withPdfInspectTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  if (ms <= 0) {
    return promise;
  }
  return new Promise((resolve, reject) => {
    const t = window.setTimeout(() => {
      reject(new Error("pdf_inspect_timeout"));
    }, ms);
    promise.then(
      (v) => {
        window.clearTimeout(t);
        resolve(v);
      },
      (e) => {
        window.clearTimeout(t);
        reject(e);
      },
    );
  });
}

export function getTrackedViewName(view: AppView) {
  switch (view) {
    case "landing":
      return "landing";
    case "photo-home":
      return "photo-home";
    case "video-home":
      return "video-home";
    case "login":
      return "auth-login";
    case "register":
      return "auth-register";
    case "admin_login":
      return "admin-login";
    case "forgot_password":
      return "auth-forgot-password";
    case "terms":
      return "legal-terms";
    case "privacy":
      return "legal-privacy";
    case "kvkk":
      return "legal-kvkk";
    case "on-bilgilendirme":
      return "legal-on-bilgilendirme";
    case "mesafeli-satis":
      return "legal-mesafeli-satis";
    case "iptal-iade":
      return "legal-iptal-iade";
    case "cerez-politikasi":
      return "legal-cerez-politikasi";
    case "web":
      return "workspace";
    case "admin":
      return "admin-panel";
    default:
      return "landing";
  }
}

export function getTrackedPath(view: AppView) {
  switch (view) {
    case "landing":
      return "/";
    case "photo-home":
      return "/fotograf";
    case "video-home":
      return "/video";
    case "login":
      return "/login";
    case "register":
      return "/register";
    case "forgot_password":
      return "/forgot-password";
    case "about":
      return "/about";
    case "terms":
      return "/terms";
    case "privacy":
      return "/privacy";
    case "kvkk":
      return "/kvkk";
    case "on-bilgilendirme":
      return "/legal/on-bilgilendirme";
    case "mesafeli-satis":
      return "/legal/mesafeli-satis";
    case "iptal-iade":
      return "/legal/iptal-iade";
    case "cerez-politikasi":
      return "/legal/cerez-politikasi";
    case "web":
      return "/workspace";
    case "admin_login":
      return "/nbadmin";
    case "admin":
      return "/admin";
    case "team_invite":
      return "/team-invite";
    default:
      return "/";
  }
}

export function getInitialViewFromLocation(): AppView {
  if (typeof window === "undefined") {
    return "landing";
  }
  // /en (İngilizce alt dizin) önekini soy: /en/tools/... → /tools/... olarak
  // eşleştir. Dilin kendisi usePreferredLanguage tarafından /en'den algılanır.
  const rawPath =
    stripLangPrefix(window.location.pathname.replace(/\/$/, "")) || "/";
  if (parseWorkspaceToolPath(rawPath)) {
    return "web";
  }
  // Hesap ekranları (/hesap/profil, /taramalarim…): çalışma alanı görünümü; ekranı App açar.
  if (accountPanelFromPath(rawPath)) {
    return "web";
  }
  // Yeni SEO araç sayfaları (AI/Editör/OCR) — FeatureKey değil ama "web" görünümü
  // (App.tsx'teki özel handler bunları tam sayfa render eder; landing'e reset olmaz).
  if (
    rawPath === "/tools/pdf-ozetle" ||
    rawPath === "/tools/pdf-sohbet" ||
    rawPath === "/tools/pdf-duzenle" ||
    rawPath === "/tools/pdf-imzala" ||
    rawPath === "/tools/pdf-yorumla" ||
    rawPath === "/tools/taranmis-pdf-ocr" ||
    rawPath === "/tools/pdf-veri-cikar" ||
    rawPath === "/tools/pdf-ceviri" ||
    rawPath === "/tools/pdf-sinav-olustur" ||
    rawPath === "/tools/ai-toplu-islem" ||
    rawPath === "/tools/pdf-karsilastir" ||
    rawPath === "/tools/hassas-veri-gizle" ||
    rawPath === "/tools/sozlesme-denetci" ||
    rawPath === "/tools/ai-fotograf-studyosu" ||
    rawPath === "/tools/cv-olustur" ||
    rawPath === "/tools/belge-tara" ||
    rawPath === "/tools/aranabilir-pdf" ||
    PHOTO_TOOL_SLUGS.some((slug) => rawPath === `/tools/${slug}`) ||
    VIDEO_TOOL_SLUGS.some((slug) => rawPath === `/tools/${slug}`) ||
    rawPath === "/tools/gorsel-sikistir" ||
    rawPath === "/tools/gorsel-boyutlandir" ||
    rawPath === "/tools/basvuru-fotografi-hazirla" ||
    rawPath === "/tools/pdf-kesit-al" ||
    rawPath === "/tools/udf-to-pdf" ||
    rawPath === "/tools/pdf-to-udf" ||
    rawPath === "/tools/word-to-udf" ||
    rawPath === "/tools/udf-to-word" ||
    rawPath === "/tools/udf-viewer" ||
    rawPath === "/tools/image-to-udf" ||
    rawPath === "/tools/e-basvuru-uyumluluk" ||
    rawPath === "/tools/dilekce-sablonlari" ||
    rawPath === "/tools/kimlik-karti-tek-sayfa" ||
    rawPath === "/tools/pdf-sesli-oku" ||
    rawPath === "/tools/pdf-ust-alt-bilgi" ||
    rawPath === "/tools/tiff-to-pdf" ||
    rawPath === "/tools/txt-to-pdf" ||
    rawPath === "/tools/markdown-to-pdf" ||
    rawPath === "/tools/rtf-to-pdf" ||
    rawPath === "/tools/odt-to-pdf" ||
    rawPath === "/tools/epub-to-pdf" ||
    rawPath === "/tools/pdf-to-epub" ||
    rawPath === "/tools/pdf-to-markdown" ||
    // Aşağıdaki dördü REGISTRY'de (workspace araç listesi) YOKTUR — kendi
    // panelleri vardır. Bu yüzden parseWorkspaceToolPath onları tanımıyordu ve
    // doğrudan adresle gelen ziyaretçi ana sayfaya atılıyordu (arama sonucundan
    // ya da paylaşılan bağlantıdan gelen herkes).
    rawPath === "/tools/sayfa-duzeni" ||
    rawPath === "/tools/form-doldur" ||
    rawPath === "/tools/ustveri-temizle" ||
    rawPath === "/tools/pdf-qr-ekle" ||
    rawPath === "/tools/yazi-editoru" ||
    rawPath === "/tools/pdf-birlestir-icindekiler" ||
    rawPath === "/tools/imza-iste" ||
    rawPath === "/pdf-api" ||
    rawPath.startsWith("/pdf-api/") ||
    rawPath === "/blog" ||
    rawPath.startsWith("/blog/")
  ) {
    return "web";
  }
  if (rawPath === "/login-success" || rawPath === "/login-error") {
    return "landing";
  }
  switch (rawPath) {
    case "/login":
      return "login";
    case "/register":
      return "register";
    case "/forgot-password":
      return "forgot_password";
    case "/about":
      return "about";
    case "/fotograf":
      return "photo-home";
    case "/video":
      return "video-home";
    case "/terms":
      return "terms";
    case "/privacy":
      return "privacy";
    case "/kvkk":
      return "kvkk";
    case "/legal/on-bilgilendirme":
      return "on-bilgilendirme";
    case "/legal/mesafeli-satis":
      return "mesafeli-satis";
    case "/legal/iptal-iade":
      return "iptal-iade";
    case "/legal/cerez-politikasi":
      return "cerez-politikasi";
    case "/workspace":
      return "web";
    case "/nbadmin":
      return "admin_login";
    case "/team-invite":
      return "team_invite";
    case "/fake-payment/success":
      return "web";
    case "/admin":
    case "/admin/dashboard":
      return "admin";
    default:
      break;
  }
  const requestedView = new URLSearchParams(window.location.search).get("view");
  if (
    requestedView === "login" ||
    requestedView === "register" ||
    requestedView === "forgot_password" ||
    requestedView === "web" ||
    requestedView === "admin" ||
    requestedView === "admin_login" ||
    requestedView === "terms" ||
    requestedView === "privacy" ||
    requestedView === "kvkk" ||
    requestedView === "on-bilgilendirme" ||
    requestedView === "mesafeli-satis" ||
    requestedView === "iptal-iade" ||
    requestedView === "cerez-politikasi"
  ) {
    return requestedView;
  }
  return "landing";
}

/**
 * Uygulamanın tanıdığı adres mi? `false` → genel 404 sayfası gösterilir.
 *
 * TUTUCU: liste yalnızca bilinen yolları kapsar; yeni bir üst düzey sayfa eklenirse
 * buraya da eklenmelidir, yoksa 404 görür. `?view=` parametresi olan adresler ve
 * `/tools/<slug>` (kendi 404 kontrolü var) her zaman geçerli sayılır.
 */
const KNOWN_EXACT_PATHS: ReadonlySet<string> = new Set([
  "/", "/fotograf", "/video", "/login", "/register", "/forgot-password", "/about", "/terms", "/privacy", "/kvkk",
  "/workspace", "/nbadmin", "/admin", "/team-invite", "/pricing", "/contact", "/pdf-api",
  "/blog", "/taramalarim", "/login-success", "/login-error", "/google-signup", "/index.html",
  "/reset-password", "/verify-email",
]);
const KNOWN_PREFIXES = [
  "/legal/", "/admin/", "/invite/", "/fake-payment", "/pdf-api/", "/blog/", "/hesap/",
  "/imzala/", "/tools/", "/api/", "/payment", "/workspace/",
];
export function isKnownAppPath(pathname: string): boolean {
  const p = stripLangPrefix(pathname.replace(/\/+$/, "")) || "/";
  if (KNOWN_EXACT_PATHS.has(p)) return true;
  if (KNOWN_PREFIXES.some((k) => p.startsWith(k))) return true;
  if (accountPanelFromPath(p)) return true;
  return new URLSearchParams(window.location.search).has("view");
}

/**
 * TAM SAYFA render edilen özel SEO araç sayfaları (workspace FeatureKey DEĞİL; App.tsx'teki
 * `seoSlug` dalları render eder). Bu yollarda oturum açık kullanıcıda URL /workspace'e
 * YENİDEN YAZILMAMALI (aksi halde sayfa açılıp hemen ana menüye atılır) ve misafir login'e
 * atılmamalı. getInitialViewFromLocation'daki "web" listesiyle aynı olmalı.
 */
export const FULLPAGE_SEO_TOOL_PATHS: ReadonlySet<string> = new Set([
  "/tools/pdf-ozetle", "/tools/pdf-sohbet", "/tools/pdf-duzenle", "/tools/pdf-imzala",
  "/tools/pdf-yorumla", "/tools/taranmis-pdf-ocr", "/tools/pdf-veri-cikar", "/tools/pdf-ceviri", "/tools/pdf-sinav-olustur",
  "/tools/ai-toplu-islem", "/tools/pdf-karsilastir", "/tools/hassas-veri-gizle", "/tools/sozlesme-denetci", "/tools/ai-fotograf-studyosu", "/tools/cv-olustur",
  "/tools/belge-tara", "/tools/aranabilir-pdf", "/tools/gorsel-sikistir",
  "/tools/gorsel-boyutlandir", "/tools/basvuru-fotografi-hazirla", "/tools/pdf-kesit-al", "/tools/udf-to-pdf",
  "/tools/txt-to-pdf", "/tools/markdown-to-pdf", "/tools/rtf-to-pdf", "/tools/odt-to-pdf", "/tools/epub-to-pdf", "/tools/pdf-to-epub", "/tools/pdf-to-markdown", "/tools/pdf-to-udf", "/tools/word-to-udf", "/tools/udf-to-word", "/tools/udf-viewer", "/tools/image-to-udf", "/tools/e-basvuru-uyumluluk", "/tools/dilekce-sablonlari", "/tools/kimlik-karti-tek-sayfa", "/tools/pdf-sesli-oku", "/tools/pdf-ust-alt-bilgi", "/tools/tiff-to-pdf",
  "/tools/sayfa-duzeni", "/tools/form-doldur", "/tools/ustveri-temizle",
  "/tools/pdf-qr-ekle", "/tools/yazi-editoru", "/tools/pdf-birlestir-icindekiler",
  "/tools/imza-iste",
  // Yeni fotoğraf araçları (seo/photoTools.mjs)
  ...PHOTO_TOOL_SLUGS.map((slug) => `/tools/${slug}`),
  ...VIDEO_TOOL_SLUGS.map((slug) => `/tools/${slug}`),
]);
export function isFullPageSeoToolPath(p: string): boolean {
  return FULLPAGE_SEO_TOOL_PATHS.has(p);
}

/**
 * FeatureKey olmayan SEO araç slug'ları → workspace'teki karşılık gelen panel.
 * Giriş YAPMIŞ kullanıcı bu araçlara gittiğinde (ör. Taramalarım → "Araçlarda aç")
 * harici SEO sayfası değil, panelin İÇİ açılır (sidebar + üst bar korunur).
 */
export const SPECIAL_TOOL_PANELS: Record<string, ContentPanel> = {
  "pdf-duzenle": "editor",
  "pdf-imzala": "sign",
  "form-doldur": "formfill",
  "ustveri-temizle": "metadata",
  "pdf-qr-ekle": "qr",
  "yazi-editoru": "docwriter",
  "pdf-birlestir-icindekiler": "toc",
  "sayfa-duzeni": "layout",
  "imza-iste": "signrequest",
  "pdf-yorumla": "annotate",
  "gorsel-sikistir": "compress-image",
  "gorsel-boyutlandir": "resize-image",
  "basvuru-fotografi-hazirla": "application-photo-maker",
  "pdf-kesit-al": "snip",
  "udf-to-pdf": "udf",
  "pdf-to-udf": "udf",
  "word-to-udf": "udf",
  "udf-to-word": "udf",
  "udf-viewer": "udf",
  "image-to-udf": "udf",
  "e-basvuru-uyumluluk": "udf",
  "dilekce-sablonlari": "udf",
  "kimlik-karti-tek-sayfa": "idcard",
  "pdf-sesli-oku": "tts",
  "pdf-ust-alt-bilgi": "headerfooter",
  "tiff-to-pdf": "tiff",
  "txt-to-pdf": "docconv",
  "markdown-to-pdf": "docconv",
  "rtf-to-pdf": "docconv",
  "odt-to-pdf": "docconv",
  "epub-to-pdf": "docconv",
  "pdf-to-epub": "docconv",
  "pdf-to-markdown": "docconv",
  "cv-olustur": "cv",
  "aranabilir-pdf": "searchable",
  "taranmis-pdf-ocr": "searchable",
  "belge-tara": "scanner",
};
/** AI araç slug'ı → "ai" panelinin modu. */
export const AI_TOOL_MODES: Record<
  string,
  "summarize" | "chat" | "extract" | "translate" | "redact" | "batch" | "compare" | "contract" | "photo" | "quiz"
> = {
  "pdf-ozetle": "summarize",
  "pdf-sohbet": "chat",
  "pdf-veri-cikar": "extract",
  "pdf-ceviri": "translate",
  "pdf-sinav-olustur": "quiz",
  "hassas-veri-gizle": "redact",
  "ai-toplu-islem": "batch",
  "pdf-karsilastir": "compare",
  "sozlesme-denetci": "contract",
  "ai-fotograf-studyosu": "photo",
};
/**
 * Panel → araç slug'ı (SPECIAL_TOOL_PANELS'in tersi).
 *
 * Kenar çubuğundan özel bir panele geçerken ADRES DE değişmeli: adres eski araçta
 * kalınca sayfayı yenileyen ya da bağlantıyı paylaşan kişi başka bir araca düşüyor,
 * ve dosya teslim mantığı adresten okuduğu için bekleyen belge yanlış araca
 * bağlanıyordu (bkz. App.tsx → openPanelWithOpenPdf).
 *
 * Bir panele birden çok slug bağlıysa (aranabilir-pdf / taranmis-pdf-ocr) ilki
 * kanonik sayılır.
 */
export const PANEL_TO_TOOL_SLUG: Partial<Record<ContentPanel, string>> = (() => {
  const out: Partial<Record<ContentPanel, string>> = {};
  for (const [slug, panel] of Object.entries(SPECIAL_TOOL_PANELS)) {
    if (!out[panel]) out[panel] = slug;
  }
  return out;
})();

/** AI modu → araç slug'ı (AI_TOOL_MODES'un tersi). */
export const AI_MODE_TO_TOOL_SLUG: Record<string, string> = (() => {
  const out: Record<string, string> = {};
  for (const [slug, mode] of Object.entries(AI_TOOL_MODES)) {
    if (!out[mode]) out[mode] = slug;
  }
  return out;
})();

/** Slug'ın workspace içinde açılabilir bir karşılığı var mı? */
export function hasInAppPanelForSeoSlug(slug: string): boolean {
  return !!SPECIAL_TOOL_PANELS[slug] || !!AI_TOOL_MODES[slug];
}

/**
 * URL'deki `/tools/<slug>` parçası (yoksa ""). Bekleyen dosyanın hangi araca
 * teslim edileceğini belirlerken React state'i DEĞİL bunu kullanıyoruz:
 * tam sayfa yüklemede `selectedFeatureId`/`contentPanel` henüz varsayılan
 * değerinde olabiliyor, URL ise ilk andan itibaren doğru.
 */
export function currentToolSlugFromUrl(): string {
  if (typeof window === "undefined") return "";
  const p = stripLangPrefix(window.location.pathname.replace(/\/+$/, "")) || "/";
  return p.startsWith("/tools/") ? p.slice("/tools/".length) : "";
}

/**
 * Giriş yapılmamış kullanıcı bir araç deep-link'ine (ör. PWA kısayolu /tools/x) gelip
 * login'e yönlendirildiğinde, giriş sonrası tam o araca dönmek için saklanan hedef.
 * sessionStorage → yalnızca mevcut oturum; tarayıcı kapanınca temizlenir.
 */
export const PENDING_TOOL_STORAGE_KEY = "nb_pending_tool";

export function savePendingTool(id: FeatureKey): void {
  try {
    sessionStorage.setItem(PENDING_TOOL_STORAGE_KEY, id);
  } catch {
    /* yoksay */
  }
}

/** Silmeden bakar — kayıt/giriş EKRANINDA "neden buradayım" bandı göstermek için. */
export function peekPendingTool(): FeatureKey | null {
  try {
    return (sessionStorage.getItem(PENDING_TOOL_STORAGE_KEY) as FeatureKey | null) ?? null;
  } catch {
    return null;
  }
}

export function readPendingToolAndClear(): FeatureKey | null {
  try {
    const v = sessionStorage.getItem(PENDING_TOOL_STORAGE_KEY);
    if (v) {
      sessionStorage.removeItem(PENDING_TOOL_STORAGE_KEY);
      return v as FeatureKey;
    }
  } catch {
    /* yoksay */
  }
  return null;
}

export function clearPendingTool(): void {
  try {
    sessionStorage.removeItem(PENDING_TOOL_STORAGE_KEY);
  } catch {
    /* yoksay */
  }
}
