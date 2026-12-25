/*
  ÜRÜN GÖRSELLERİ: public/screenshots/app-*.png (1600×900).
  Her ekranın Türkçesi ve İngilizcesi ayrı dosyadır; İngilizce sürüm dosya adının
  sonuna "-en" alır ve dile göre otomatik seçilir (bkz. lib/langAsset.ts).
  Galeri bileşeni: components/landing/ProductGallery.tsx
*/
import { PromoStrip, PromoSpacer } from "./PromoStrip";
import { useWowLayer } from "../common/motionBits";
import { withAiMemberGate } from "../tools/withAiMemberGate";
import { fillPlanTokens } from "../../lib/planCopy";
import { isDocToolSlug } from "../../lib/docToolSlugs";
import { useCallback, useEffect, useRef, useState, Suspense, Fragment } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import NumberFlow from "@number-flow/react";
import type { Language } from "../../i18n/landing";
import { useHeroHeadlineOverride, useLandingCopy } from "../../lib/useLandingCopy";
import type { FeatureKey } from "../../api/subscription";
import { getWindowsDownloadUrlFromCms } from "../../lib/landingCmsMerge";
import { useSettings } from "../../hooks/useSettings";
import { CrawlableLink } from "../seo/CrawlableLink";
import PdfToolsSection from "../ui/pdf-tools-section";
import PricingSection from "../ui/pricing-section";
import { GuestToolCore, type Picked as GuestPickedFile } from "../tools/GuestToolCore";
import { GuestPageToolCore, type PageToolId } from "../tools/GuestPageTool";

import { lazyWithRetry } from "../../lib/lazyWithRetry";

import { saveScannedPdf } from "../../lib/pendingScan";
import { useResponsive } from "../dashboard/hooks/useResponsive";
import { toolVisual } from "../common/ToolUploadPanel";
import { TOOLS } from "../../lib/toolCatalog";
import { fillToolCount, useGuestToolCount, usePdfToolCount, useToolCount, useToolGroupCounts } from "../../lib/useToolCount";
import { ToolPageContext } from "../common/toolPageContext";
import { PhotoToolHost, isPhotoHostSlug } from "../tools/photo/photoToolHost";
import { PHOTO_TOOL_META } from "../../seo/photoTools.mjs";
import { VIDEO_GROUPS, VIDEO_TOOL_META } from "../../seo/videoTools.mjs";
import { VIDEO_ICONS } from "../../lib/videoToolIcons";
import { VideoToolHost, isVideoHostSlug } from "../tools/video/videoToolHost";
import {
  ArrowDown,
  ArrowRightLeft,
  Camera,
  Eraser,
  Languages,
  Lock,
  MessageSquareText,
  Pencil,
  Sparkles,
  Table2,
  FileStack,
  Infinity as InfinityIcon,
  Loader2,
  ShieldCheck,
  Zap,
  type LucideIcon,
  Gavel,
  UserRound,
  ScanFace,
  Video,
  Minimize2,
  Maximize2,
  Scale,
  FileUser,
} from "lucide-react";

/** Ana sayfada yerinde (login'siz) çalışabilen ücretsiz araçlar. */
export type FreeToolId = "merge" | "image-to-pdf" | "gorsel-sikistir" | PageToolId;
const PAGE_TOOL_IDS = new Set<string>(["rotate-pdf", "delete-pages", "organize-pdf", "split"]);
const isPageToolId = (id: string): id is PageToolId => PAGE_TOOL_IDS.has(id);
export const isFreeToolId = (id: string): id is FreeToolId =>
  id === "merge" ||
  id === "image-to-pdf" ||
  id === "gorsel-sikistir" ||
  PAGE_TOOL_IDS.has(id);
/**
 * HERO ARAÇ KONSOLU — seçili aracın başlık şeridinde gösterilen kısa tanıtım.
 * Kullanıcı aracı seçer seçmez ne yapacağını okur; boş bir yükleme kutusuyla
 * baş başa kalmaz.
 */
type AiToolId =
  | "summarize" | "chat" | "extract" | "translate" | "batch" | "compare" | "redact" | "contract" | "photo";

type HeroMeta = { Icon: LucideIcon; tr: string; en: string; trDesc: string; enDesc: string };

const AI_TOOLS: { id: AiToolId; meta: HeroMeta }[] = [
  { id: "summarize", meta: { Icon: Sparkles, tr: "PDF Özetle", en: "Summarize PDF",
    trDesc: "Uzun belgenin ana fikrini çıkarır.", enDesc: "Pulls out the key points of a long document." } },
  { id: "chat", meta: { Icon: MessageSquareText, tr: "PDF ile Sohbet", en: "Chat with PDF",
    trDesc: "Belgeye soru sorun, cevabı kaynağıyla alın.", enDesc: "Ask the document questions, get sourced answers." } },
  { id: "extract", meta: { Icon: Table2, tr: "PDF Veri Çıkar", en: "Extract Data",
    trDesc: "Fatura ve formlardaki bilgileri tabloya döker.", enDesc: "Turns invoice and form fields into a table." } },
  { id: "translate", meta: { Icon: Languages, tr: "PDF Çeviri", en: "Translate PDF",
    trDesc: "Düzeni bozmadan başka dile çevirir.", enDesc: "Translates while keeping the layout." } },
  { id: "batch", meta: { Icon: FileStack, tr: "AI Toplu İşlem", en: "AI Batch",
    trDesc: "Onlarca belgeyi tek seferde işler.", enDesc: "Handles dozens of documents at once." } },
  { id: "compare", meta: { Icon: ArrowRightLeft, tr: "PDF Karşılaştır", en: "Compare PDFs",
    trDesc: "İki sürüm arasındaki farkları gösterir.", enDesc: "Shows what changed between two versions." } },
  { id: "redact", meta: { Icon: Eraser, tr: "Hassas Veri Gizle", en: "Redact PDF",
    trDesc: "Kimlik ve IBAN gibi bilgileri karartır.", enDesc: "Blacks out IDs and account numbers." } },
  { id: "contract", meta: { Icon: Gavel, tr: "Sözleşme Denetçisi", en: "Contract Auditor",
    trDesc: "Riskli maddeleri bulur, belgede boyar. Hızlı tarama ya da mevzuatlı detaylı denetim.", enDesc: "Finds and highlights risky clauses. Quick scan or a detailed audit with a current-law check." } },
  { id: "photo", meta: { Icon: UserRound, tr: "AI Fotoğraf Stüdyosu", en: "AI Photo Studio",
    trDesc: "Vesikalık, CV ve LinkedIn fotoğrafınızı hazırlar; arka planı değiştirir. Fotoğraf cihazdan çıkmaz.", enDesc: "Prepares ID, CV and LinkedIn photos and swaps the background. The photo never leaves your device." } },
];

const EDITOR_META: HeroMeta = {
  Icon: Pencil, tr: "PDF Düzenle", en: "Edit PDF",
  trDesc: "Mevcut yazıyı silip yerine yenisini yazın.",
  enDesc: "Delete existing text and type new text in its place.",
};

/**
 * ÜYE OLUNCA AÇILAN ÜCRETSİZ ARAÇLAR — misafire somut bir kayıt sebebi verir.
 * Buradaki araçların hepsi ÜCRETSİZ planda gerçekten açıktır; abartılı vaat yok.
 * Kaynak: web/api/src/modules/subscription/subscription.config.ts → FREE_TOOLS
 * ve cihazda çalışan OCR araçları (üye girişi ister).
 */

const FREE_TOOL_DESC: Record<FreeToolId, { tr: string; en: string }> = {
  merge: { tr: "Birden çok dosyayı sıralayıp tek PDF yapın.", en: "Order several files into one PDF." },
  split: { tr: "İstediğiniz sayfaları ayrı dosya olarak alın.", en: "Pull the pages you choose into a separate file." },
  "image-to-pdf": { tr: "Fotoğrafları sıralayıp tek PDF'te toplayın.", en: "Order photos and collect them in one PDF." },
  "gorsel-sikistir": { tr: "Fotoğrafları kaliteyi koruyarak küçültün.", en: "Make photos smaller while keeping them sharp." },
  "rotate-pdf": { tr: "Yanlış yönde duran sayfaları doğru yöne çevirin.", en: "Turn sideways pages the right way up." },
  "delete-pages": { tr: "İstemediğiniz sayfaları çıkarın.", en: "Remove the pages you don't want." },
  "organize-pdf": { tr: "Sayfaların sırasını sürükleyerek değiştirin.", en: "Drag pages into the order you want." },
};

const FREE_TOOLS: { id: FreeToolId; tr: string; en: string }[] = [
  { id: "merge", tr: "PDF Birleştir", en: "Merge PDF" },
  { id: "split", tr: "PDF Böl", en: "Split PDF" },
  { id: "image-to-pdf", tr: "Görselden PDF'e", en: "Image to PDF" },
  { id: "gorsel-sikistir", tr: "Fotoğraf Sıkıştır", en: "Compress Photo" },
  { id: "rotate-pdf", tr: "PDF Döndür", en: "Rotate PDF" },
  { id: "delete-pages", tr: "Sayfa Sil", en: "Delete Pages" },
  { id: "organize-pdf", tr: "Sayfa Sırala", en: "Reorder Pages" },
];

import { HERO_CATS, PDF_CATS, PHOTO_CATS, VIDEO_CATS, VIDEO_DEFAULT_SLUG, PHOTO_DEFAULT_SLUG, catOfFreeTool, firstRunnable, type HeroCatId, type HeroMedia } from "./heroToolCatalog";
import { localizedPath } from "../../seo/enSlugs.mjs";
import { LandingIcon } from "./LandingIcon";
import { HeroBackground } from "./HeroBackground";
import { AudienceMarquee } from "./AudienceMarquee";
import { ThemeToggle } from "../common/ThemeToggle";
import { RunsWhereBadge } from "../common/RunsWhereBadge";
import { ProductGallery } from "./ProductGallery";
import { SiteFooter } from "../common/SiteFooter";
import { langAsset, langAssetFallback } from "../../lib/langAsset";
import { usePwaInstall } from "../../pwa/usePwaInstall";

// Belge tarayıcı ağır bir bileşendir (kamera + görüntü işleme). Doğrudan içe
// aktarılırsa ana pakete girer ve açılış sayfasının ilk yüklenmesini yavaşlatır.
// Yalnızca tarayıcı penceresi açıldığında indirilir.
// Ağır araçlar (pdf-lib/pdfjs/OCR çeker): ana sayfa açılışında değil, araç seçilince yüklenir.
const AiPdfTool = lazyWithRetry(() =>
  import("../tools/AiPdfTool").then((module) => ({
    default: withAiMemberGate(module.AiPdfTool),
  })),
);
const AiBatchTool = lazyWithRetry(() =>
  import("../tools/AiBatchTool").then((module) => ({
    default: withAiMemberGate(module.AiBatchTool),
  })),
);
const AiCompareTool = lazyWithRetry(() =>
  import("../tools/AiCompareTool").then((module) => ({
    default: withAiMemberGate(module.AiCompareTool),
  })),
);
const ContractReviewTool = lazyWithRetry(() =>
  import("../tools/ContractReviewTool").then((module) => ({
    default: withAiMemberGate(module.ContractReviewTool, { checkRight: false }),
  })),
);
const AiRedactTool = lazyWithRetry(() =>
  import("../tools/AiRedactTool").then((module) => ({
    default: withAiMemberGate(module.AiRedactTool),
  })),
);
const PdfEditor = lazyWithRetry(() =>
  import("../tools/PdfEditor").then((module) => ({
    default: module.PdfEditor,
  })),
);
const ImageCompressTool = lazyWithRetry(() =>
  import("../tools/ImageCompressTool").then((module) => ({
    default: module.ImageCompressTool,
  })),
);
const DocumentScanner = lazyWithRetry(() =>
  import("../tools/DocumentScanner").then((m) => ({ default: m.DocumentScanner })),
);

// Hero'da "kendi sayfasında açılır" (page) türündeki araçlar — önceden /tools/<slug>'a
// tam sayfa yönlendiriyordu; artık Birleştir/Böl gibi YERİNDE açılıyor. Ana pakete
// girmesinler diye (yalnızca seçilince indirilsin) lazy.
const PdfLayoutTool = lazyWithRetry(() =>
  import("../tools/PdfLayoutTool").then((m) => ({ default: m.PdfLayoutTool })),
);
const PdfSnipTool = lazyWithRetry(() =>
  import("../tools/PdfSnipTool").then((m) => ({ default: m.PdfSnipTool })),
);
const PdfSign = lazyWithRetry(() =>
  import("../tools/PdfSign").then((m) => ({ default: m.PdfSign })),
);
const PdfAnnotate = lazyWithRetry(() =>
  import("../tools/PdfAnnotate").then((m) => ({ default: m.PdfAnnotate })),
);
const PhotoStudioTool = lazyWithRetry(() =>
  import("../tools/PhotoStudioTool").then((m) => ({ default: m.PhotoStudioTool })),
);
const TiffToPdfTool = lazyWithRetry(() =>
  import("../tools/TiffToPdfTool").then((m) => ({ default: m.TiffToPdfTool })),
);
const PdfHeaderFooterTool = lazyWithRetry(() =>
  import("../tools/PdfHeaderFooterTool").then((m) => ({ default: m.PdfHeaderFooterTool })),
);
const TtsReadTool = lazyWithRetry(() =>
  import("../tools/TtsReadTool").then((m) => ({ default: m.TtsReadTool })),
);
const IdCardSheetTool = lazyWithRetry(() =>
  import("../tools/IdCardSheetTool").then((m) => ({ default: m.IdCardSheetTool })),
);
const DocModeTool = lazyWithRetry(() =>
  import("../tools/DocHub").then((m) => ({ default: m.DocModeTool })),
);
const UdfModeTool = lazyWithRetry(() =>
  import("../tools/UdfHub").then((m) => ({ default: m.UdfModeTool })),
);
// "gorsel-boyutlandir" de heroToolCatalog'da "page" türü ama ilk turda atlanmıştı
// (6 değil 7 araç varmış) — kullanıcı geri bildirimiyle fark edildi.
const ImageResizeTool = lazyWithRetry(() =>
  import("../tools/ImageResizeTool").then((m) => ({ default: m.ImageResizeTool })),
);
const ApplicationPhotoTool = lazyWithRetry(() =>
  import("../tools/ApplicationPhotoTool").then((m) => ({ default: m.ApplicationPhotoTool })),
);

/** Yukarıdaki 6 aracın lazy chunk'ı inerken Hero'nun araç alanında gösterilen yer tutucu. */
function HeroToolSkeleton() {
  return (
    <div className="flex min-h-[220px] items-center justify-center rounded-3xl border border-white/10 bg-white/[0.02]">
      <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
    </div>
  );
}

/**
 * Landing navbar'da kalıcı "Uygulamayı Yükle" butonu — sm+ (tablet/masaüstü)
 * gösterilir; telefonda alttaki kurulum banner'ı devreye girer. Yüklenince
 * gizlenir; iOS'ta talimat banner'ını açar.
 */
function LandingInstallButton({ tr }: { tr: boolean }) {
  const { canInstall, iosManual, promptInstall, reopen } = usePwaInstall();
  if (!canInstall) {
    return null;
  }
  return (
    <button
      type="button"
      onClick={() => (iosManual ? reopen() : void promptInstall())}
      title={tr ? "Uygulamayı yükle" : "Install the app"}
      className="hidden sm:inline-flex h-8 items-center gap-1.5 rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-3 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/20 transition-all"
    >
      <svg
        className="h-3.5 w-3.5 shrink-0"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M12 3v12" />
        <path d="m7 10 5 5 5-5" />
        <path d="M5 21h14" />
      </svg>
      {tr ? "Uygulamayı yükle" : "Install app"}
    </button>
  );
}

// ─── Types ────────────────────────────────────────────────────────────────────

type LandingPageProps = {
  /** Hangi ana sayfa: "pdf" (/), "photo" (/fotograf), "video" (/video). Varsayılan: pdf. */
  media?: HeroMedia;
  /** Sayfa türü değiştirici (PDF/Fotoğraf/Video): sayfa yenilemeden geçiş. */
  onMediaChange?: (m: HeroMedia) => void;
  language: Language;
  onLanguageChange: (language: Language) => void;
  onUseWebApp: () => void;
  onOpenTool: (id: FeatureKey) => void;
  isAuthenticated: boolean;
  authGreeting?: string;
  onLogin: () => void;
  onRegister: () => void;
  onOpenTerms: () => void;
  onOpenPrivacy: () => void;
  onOpenKvkk: () => void;
  onContactClick: () => void;
  onOpenAbout: () => void;
  canonicalBaseUrl?: string;
  organizationName?: string;
  onSelectPlan?: (planId: "STARTER" | "PLUS" | "PRO" | "BUSINESS") => void;
  /** AI araçları için (giriş yapan kullanıcı token'ı + yükseltme tetikleyici). */
  accessToken?: string | null;
  onUpgrade?: () => void;
  /** Belge Tarayıcı "Pro'ya Geç" → tarama kaybolmadan ÜSTTE giriş/kayıt açar. */
  onScannerUpgrade?: () => void;
  /** Belge Tarayıcı "Hesabıma kaydet" (misafir) → ÜSTTE giriş ekranı açar. */
  onScannerLogin?: () => void;
  /** Kullanıcı zaten AI'a yetkili mi (ADMIN / PRO / BUSINESS) → ödemeler kapalı olsa
   *  bile AI "Yakında" gösterme, gerçek araçları aç. */
  aiAllowed?: boolean;
};


// ─── Helpers ──────────────────────────────────────────────────────────────────

function useScrolled(threshold = 20) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > threshold);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [threshold]);
  return scrolled;
}

function useInViewOnce(ref: React.RefObject<Element | null>) {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setInView(true);
          obs.disconnect();
        }
      },
      { threshold: 0, rootMargin: "0px 0px 240px 0px" },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [ref]);
  return inView;
}


// ─── Navbar ───────────────────────────────────────────────────────────────────

function Navbar({
  language,
  onLanguageChange,
  isAuthenticated,
  authGreeting,
  onLogin,
  onRegister,
  onUseWebApp,
  windowsDownloadUrl,
}: {
  language: Language;
  onLanguageChange: (l: Language) => void;
  isAuthenticated: boolean;
  authGreeting?: string;
  onLogin: () => void;
  onRegister: () => void;
  onUseWebApp: () => void;
  windowsDownloadUrl: string;
}) {
  const scrolled = useScrolled();
  const tr = language === "tr";
  const copy = useLandingCopy(language);
  const [langOpen, setLangOpen] = useState(false);
  const langRef = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const navLinks: [string, string][] = [
    ["#showcase", tr ? "Önizleme" : "Preview"],
    ["#tools", tr ? "Araçlar" : "Tools"],
    ["#pricing", tr ? "Fiyat" : "Pricing"],
    // İngilizce sayfada İngilizce adrese bağlanır; aksi hâlde site
    // kendi İngilizce sürümüne hiç bağlanmamış oluyor ve arama motoru
    // Türkçe sürümü asıl kabul edip diğerini kopya sayıyor (ölçüldü).
    [localizedPath("/blog", language), "Blog"],
    ["#faq", tr ? "SSS" : "FAQ"],
  ];

  // Mobil menü: ESC ile ve menü dışına tıklayınca kapanır.
  useEffect(() => {
    if (!menuOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    }
    function onDown(e: MouseEvent | TouchEvent) {
      const t = e.target as Node;
      if (menuRef.current?.contains(t) || menuButtonRef.current?.contains(t)) return;
      setMenuOpen(false);
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
    };
  }, [menuOpen]);

  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (langRef.current && !langRef.current.contains(e.target as Node)) {
        setLangOpen(false);
      }
    }
    if (langOpen) {
      document.addEventListener("mouseup", onDoc);
    }
    return () => document.removeEventListener("mouseup", onDoc);
  }, [langOpen]);

  return (
    <header data-cms-section="navbar"
      style={{ top: "var(--promo-h, 0px)" }}
      className={`fixed inset-x-0 z-50 transition-all duration-300 ${
        scrolled
          ? "bg-black/55 backdrop-blur-xl border-b border-white/[0.07]"
          : "bg-black/20 backdrop-blur-md"
      }`}
    >
      <div className="max-w-7xl mx-auto px-5 max-[379px]:px-3 sm:px-8 h-16 flex items-center justify-between gap-4 max-[379px]:gap-2">
        {/* Logo */}
        <button
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          aria-label={copy.navbar.productLabel}
          className="flex items-center group shrink-0"
        >
          <img
            src="/emblem.png"
            alt=""
            aria-hidden="true"
            className="h-10 w-10 object-contain"
          />
          {/* Mobilde yalnızca amblem; sm ve üstünde marka adı yanında yazılı. */}
          <span
            className="ml-2.5 hidden text-lg font-extrabold tracking-tight text-white transition-opacity group-hover:opacity-90 sm:inline"
            style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
          >
            PDF Platform
          </span>
        </button>

        {/* Nav links */}
        <nav
          className="hidden lg:flex items-center gap-1"
          aria-label="Ana navigasyon"
        >
          {navLinks.map(([href, label]) => (
            <CrawlableLink
              key={href}
              href={href}
              className="px-3 py-1.5 text-sm text-gray-400 hover:text-white transition-colors rounded-lg hover:bg-white/[0.06]"
            >
              {label}
            </CrawlableLink>
          ))}
        </nav>

        {/* Right */}
        <div className="flex items-center gap-2 max-[379px]:gap-1.5 shrink-0">
          <div data-assistant-slot className="empty:hidden lg:hidden" />
          <button
            ref={menuButtonRef}
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-label={menuOpen ? (tr ? "Menüyü kapat" : "Close menu") : (tr ? "Menüyü aç" : "Open menu")}
            aria-expanded={menuOpen}
            aria-controls="mobil-menu"
            className="lg:hidden flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-gray-200 hover:bg-white/10 transition-colors"
          >
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              {menuOpen ? (
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 6l12 12M18 6L6 18" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 7h16M4 12h16M4 17h16" />
              )}
            </svg>
          </button>
          <ThemeToggle tr={tr} className="hidden lg:inline-flex" />
          {/* Language */}
          <div className="relative hidden lg:block" ref={langRef}>
            <button
              onClick={() => setLangOpen((o) => !o)}
              className="flex items-center gap-1.5 h-8 px-3 rounded-lg border border-white/10 bg-white/5 text-xs font-semibold text-gray-300 hover:bg-white/10 transition-all"
              aria-label={tr ? "Dil seçimi" : "Language"}
            >
              <span className="text-cyan-400 uppercase">{language}</span>
              <svg
                className={`w-3 h-3 text-gray-400 transition-transform ${langOpen ? "rotate-180" : ""}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M19 9l-7 7-7-7"
                />
              </svg>
            </button>
            {langOpen && (
              <div className="absolute right-0 top-full mt-1.5 w-32 rounded-xl border border-white/10 bg-[#0f172a] shadow-2xl overflow-hidden">
                {(["tr", "en"] as Language[]).map((l) => (
                  <button
                    key={l}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onLanguageChange(l);
                      setLangOpen(false);
                    }}
                    className={`w-full px-3 py-2.5 text-xs font-semibold text-left transition-colors ${language === l ? "bg-white/10 text-white" : "text-gray-400 hover:bg-white/5 hover:text-white"}`}
                  >
                    {l === "tr" ? "🇹🇷 Türkçe" : "🇬🇧 English"}
                  </button>
                ))}
              </div>
            )}
          </div>

          {isAuthenticated ? (
            <>
              <span className="hidden sm:block max-w-[140px] truncate text-sm text-gray-300">
                {authGreeting}
              </span>
              <LandingInstallButton tr={tr} />
              <button
                onClick={onUseWebApp}
                className="h-9 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 text-white text-sm font-semibold hover:from-blue-500 hover:to-indigo-500 transition-all"
              >
                {copy.navbar.openWorkspace}
              </button>
            </>
          ) : (
            <>
              <LandingInstallButton tr={tr} />
              {/* Mobil/tablet: tek birleşik Giriş/Kayıt butonu (giriş ekranında
                  kayıt seçeneği de var). sm+ : ayrı Giriş + Kayıt. */}
              <button
                data-auth-cta onClick={onLogin}
                className="sm:hidden h-9 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 text-white text-sm font-semibold hover:from-blue-500 hover:to-indigo-500 shadow-[0_0_24px_rgba(59,130,246,0.4)] transition-all"
              >
                {tr ? "Giriş / Kayıt" : "Sign in / up"}
              </button>
              <button
                data-auth-cta onClick={onLogin}
                className="h-9 px-4 rounded-xl border border-white/10 bg-white/[0.04] text-sm font-medium text-gray-300 hover:bg-white/10 hover:text-white transition-all hidden sm:flex items-center"
              >
                {copy.navbar.login}
              </button>
              <button
                data-auth-cta onClick={onRegister}
                className="hidden sm:inline-flex h-9 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 text-white text-sm font-semibold hover:from-blue-500 hover:to-indigo-500 shadow-[0_0_24px_rgba(59,130,246,0.4)] hover:shadow-[0_0_32px_rgba(99,102,241,0.6)] transition-all items-center"
              >
                {copy.navbar.register}
              </button>
            </>
          )}
        </div>
      </div>

      {menuOpen && (
        <div
          id="mobil-menu"
          ref={menuRef}
          className="lg:hidden border-t border-white/[0.07] bg-[#0a0f1e]/95 backdrop-blur-xl px-5 pb-5 pt-3"
        >
          <nav aria-label={tr ? "Mobil menü" : "Mobile menu"} className="flex flex-col">
            {navLinks.map(([href, label]) => (
              <a
                key={href}
                href={href}
                onClick={() => setMenuOpen(false)}
                className="rounded-lg px-3 py-3 text-base text-gray-200 hover:bg-white/[0.06] hover:text-white transition-colors"
              >
                {label}
              </a>
            ))}
          </nav>
          <div className="mt-3 flex items-center gap-2 border-t border-white/[0.07] pt-4">
            {(["tr", "en"] as Language[]).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => {
                  onLanguageChange(l);
                  setMenuOpen(false);
                }}
                aria-pressed={language === l}
                className={`h-9 flex-1 rounded-lg border text-sm font-semibold transition-colors ${
                  language === l
                    ? "border-cyan-400/40 bg-white/10 text-white"
                    : "border-white/10 text-gray-300 hover:bg-white/[0.06]"
                }`}
              >
                {l === "tr" ? "🇹🇷 Türkçe" : "🇬🇧 English"}
              </button>
            ))}
            <ThemeToggle tr={tr} className="h-9 w-9 shrink-0" />
          </div>
          {isAuthenticated ? (
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onUseWebApp();
              }}
              className="mt-3 h-11 w-full rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 text-sm font-semibold text-white"
            >
              {copy.navbar.openWorkspace}
            </button>
          ) : (
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onLogin();
                }}
                className="h-11 rounded-xl border border-white/10 bg-white/[0.04] text-sm font-medium text-gray-200"
              >
                {copy.navbar.login}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onRegister();
                }}
                className="h-11 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 text-sm font-semibold text-white"
              >
                {copy.navbar.register}
              </button>
            </div>
          )}
        </div>
      )}
    </header>
  );
}

// ─── Hero ─────────────────────────────────────────────────────────────────────

/** Üye kutuları arasında FeatureKey OLMAYAN, kendi /tools/<slug> sayfasında açılanlar. */
const MEMBER_PAGE_SLUGS = new Set<string>(["aranabilir-pdf", "cv-olustur"]);

/** PDF ana sayfasında: fotoğraf ve video araçlarına açılan iki kart. */
function MediaHubStrip({ language, onMediaChange }: { language: Language; onMediaChange?: (m: HeroMedia) => void }) {
  const tr = language === "tr";
  const cards = [
    {
      href: localizedPath("/fotograf", language),
      id: "photo" as HeroMedia,
      Icon: ScanFace,
      title: tr ? "Fotoğraf araçları" : "Photo tools",
      text: tr
        ? "Başvuru fotoğrafını kurala göre kırpın, boyutlandırın, KB sınırına sığdırın. Görsel sıkıştırın, sosyal medya ölçüsüne getirin."
        : "Crop and size application photos to the rules and fit the file limit. Compress images and resize for social media.",
      cta: tr ? "Fotoğraf sayfasına git" : "Go to photo tools",
      soon: false,
    },
    {
      href: localizedPath("/video", language),
      id: "video" as HeroMedia,
      Icon: Video,
      title: tr ? "Video araçları" : "Video tools",
      text: tr
        ? "Videoyu sıkıştırın, kesin, dönüştürün; sesini ayırın, altyazı ekleyin, GIF yapın. Dosyanız cihazınızdan çıkmaz."
        : "Compress, cut and convert video; extract audio, add subtitles, make GIFs. Your file stays on your device.",
      cta: tr ? "Video sayfasına git" : "Go to video tools",
      soon: false,
    },
  ];
  return (
    <section className="relative px-5 py-10 sm:px-8">
      <div className="mx-auto max-w-5xl">
        <h2 className="mb-5 text-center text-2xl font-extrabold text-white sm:text-3xl">
          {tr ? "Yalnızca PDF değil" : "Not only PDF"}
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          {cards.map((c) => (
            <a
              key={c.href}
              href={c.href}
              onClick={(e) => goMedia(e, c.id, onMediaChange)}
              className="group relative flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-6 text-left transition hover:border-cyan-400/40 hover:bg-white/[0.07]"
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500/30 to-indigo-500/20 text-sky-200 ring-1 ring-white/10">
                <c.Icon className="h-5 w-5" />
              </span>
              <span className="flex items-center gap-2 text-lg font-bold text-white">
                {c.title}
                {c.soon && (
                  <span className="rounded-full bg-amber-400/15 px-2 py-0.5 text-[11px] font-bold text-amber-300">
                    {tr ? "Yakında" : "Soon"}
                  </span>
                )}
              </span>
              <span className="text-[14px] leading-relaxed text-slate-400">{c.text}</span>
              <span className="mt-auto text-[13px] font-bold text-cyan-300 transition group-hover:translate-x-0.5">
                {c.cta} →
              </span>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}

/** Fotoğraf ana sayfasının hero altı bölümleri: araçlar, 3 adım, dürüst güven notu. */
const PHOTO_CARD_GRAD: Record<string, string> = {
  "basvuru-fotografi-hazirla": "bg-gradient-to-br from-sky-400 to-indigo-600",
  "gorsel-sikistir": "bg-gradient-to-br from-emerald-400 to-teal-600",
  "gorsel-boyutlandir": "bg-gradient-to-br from-violet-400 to-fuchsia-600",
  "kimlik-karti-tek-sayfa": "bg-gradient-to-br from-amber-400 to-orange-600",
  "cv-olustur": "bg-gradient-to-br from-rose-400 to-pink-600",
};

function PhotoSections({ language }: { language: Language }) {
  const tr = language === "tr";
  const tools = [
    {
      slug: "basvuru-fotografi-hazirla",
      Icon: ScanFace,
      tr: "Başvuru Fotoğrafı Hazırla",
      en: "Application Photo Maker",
      trDesc: "Kuralı seçin; araç kırpar, ölçüyü ayarlar, dosya boyutunu sınıra sığdırır. Sığmazsa dürüstçe söyler.",
      enDesc: "Pick a rule; the tool crops, sizes and fits the file limit. If it cannot, it tells you honestly.",
    },
    {
      slug: "gorsel-sikistir",
      Icon: Minimize2,
      tr: "Fotoğraf Sıkıştır",
      en: "Compress Photo",
      trDesc: "Görsel dosyalarını küçültün; boyutu önizlemede görün.",
      enDesc: "Shrink image files and see the size in the preview.",
    },
    {
      slug: "gorsel-boyutlandir",
      Icon: Maximize2,
      tr: "Fotoğraf Boyutlandır",
      en: "Resize Photo",
      trDesc: "Başvuru, sosyal medya ve web için hazır ölçüler ya da kendi ölçünüz.",
      enDesc: "Presets for applications, social media and the web, or your own size.",
    },
    {
      slug: "kimlik-karti-tek-sayfa",
      Icon: Scale,
      tr: "Kimlik Ön–Arka Tek Sayfa",
      en: "ID Front+Back on One Page",
      trDesc: "Kimliğin ön ve arka yüzünü tek sayfaya dizin.",
      enDesc: "Place both sides of an ID card on a single page.",
    },
    {
      slug: "cv-olustur",
      Icon: FileUser,
      tr: "CV Oluştur",
      en: "CV Maker",
      trDesc: "Fotoğraflı CV hazırlayın; fotoğrafı Başvuru Fotoğrafı aracından doğrudan aktarın.",
      enDesc: "Build a CV with a photo; bring the photo over from the Application Photo Maker.",
    },
  ];
  const steps = tr
    ? [
        ["1", "Kuralı seçin", "Gideceğiniz kurumun ya da formun kuralını seçin."],
        ["2", "Fotoğrafı yükleyin", "Çerçeveyi sürükleyip yakınlaştırarak yüzü hizalayın."],
        ["3", "Kontrol edip indirin", "Ölçü, dosya boyutu ve arka plan kontrolü canlı görünür."],
      ]
    : [
        ["1", "Pick the rule", "Choose the rule of the institution or form."],
        ["2", "Upload the photo", "Drag and zoom the frame to align the face."],
        ["3", "Check and download", "Size, file size and background checks show live."],
      ];
  return (
    <>
      <section id="tools" className="photo-skin relative px-5 py-14 sm:px-8">
        <div className="mx-auto max-w-6xl">
          <h2 className="mb-8 text-center text-3xl font-extrabold text-white sm:text-4xl">
            {tr ? "Fotoğraf araçları" : "Photo tools"}
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {tools.map((t) => (
              <a
                key={t.slug}
                href={localizedPath(`/tools/${t.slug}`, language)}
                className="group flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-6 text-left transition hover:border-cyan-400/40 hover:bg-white/[0.07]"
              >
                <span className={`flex h-11 w-11 items-center justify-center rounded-xl text-white shadow ring-1 ring-white/15 ${PHOTO_CARD_GRAD[t.slug] ?? "bg-gradient-to-br from-sky-400 to-indigo-600"}`}>
                  <t.Icon className="h-5 w-5" />
                </span>
                <span className="text-lg font-bold text-white">{tr ? t.tr : t.en}</span>
                <span className="text-[14px] leading-relaxed text-slate-300">{tr ? t.trDesc : t.enDesc}</span>
              </a>
            ))}
          </div>
        </div>
      </section>
      <section className="relative px-5 py-12 sm:px-8">
        <div className="mx-auto max-w-5xl">
          <h2 className="mb-8 text-center text-3xl font-extrabold text-white">
            {tr ? "Nasıl çalışır?" : "How it works"}
          </h2>
          <div className="grid gap-4 md:grid-cols-3">
            {steps.map(([n, title, text]) => (
              <div key={n} className="rounded-2xl border border-white/10 bg-white/[0.04] p-6 text-left">
                <span className="mb-3 inline-flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-indigo-500 text-sm font-bold text-white">
                  {n}
                </span>
                <p className="text-lg font-bold text-white">{title}</p>
                <p className="mt-1 text-[14px] leading-relaxed text-slate-400">{text}</p>
              </div>
            ))}
          </div>
          <p className="mx-auto mt-8 max-w-2xl text-center text-[13.5px] leading-relaxed text-slate-400">
            {tr
              ? "Fotoğraf araçları tarayıcınızda çalışır; dosyanız sunucuya gönderilmez. Kurum kuralı değişebilir: kurumun ekranındaki şart her zaman esastır."
              : "Photo tools run in your browser; your file is not uploaded. Institution rules can change: the requirement on the institution's own screen always prevails."}
          </p>
        </div>
      </section>
    </>
  );
}

/** Video ana sayfasının hero altı: tüm video ve ses araçları, gruplar hâlinde. */
function VideoSections({ language }: { language: Language }) {
  const tr = language === "tr";
  const bySlug = new Map(VIDEO_TOOL_META.map((m) => [m.slug, m]));
  return (
    <section id="tools" className="photo-skin relative px-5 py-14 sm:px-8">
      <div className="mx-auto max-w-6xl">
        <h2 className="mb-8 text-center text-3xl font-extrabold text-white sm:text-4xl">
          {tr ? "Video ve ses araçları" : "Video and audio tools"}
        </h2>
        {VIDEO_GROUPS.map((g) => (
          <div key={g.id} className="mb-10">
            <h3 className="mb-4 text-left text-lg font-extrabold text-white">{tr ? g.tr : g.en}</h3>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {g.items.map((slug) => {
                const m = bySlug.get(slug);
                if (!m) return null;
                const Icon = VIDEO_ICONS[m.icon]!;
                return (
                  <a key={slug} href={localizedPath(`/tools/${slug}`, language)} className="group flex items-start gap-4 rounded-2xl border border-white/10 bg-white/[0.04] p-5 text-left transition hover:border-cyan-400/40 hover:bg-white/[0.07]">
                    <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow ring-1 ring-white/15 ${m.grad}`}>
                      <Icon className="h-5 w-5" aria-hidden />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[16px] font-bold text-white">{tr ? m.trName : m.enName}</span>
                      <span className="mt-1 block text-[13.5px] leading-relaxed text-slate-300">{tr ? m.trDesc : m.enDesc}</span>
                    </span>
                  </a>
                );
              })}
            </div>
          </div>
        ))}
        <p className="mx-auto mt-4 max-w-2xl text-center text-[13.5px] leading-relaxed text-slate-400">
          {tr
            ? "Video ve ses araçları tarayıcınızda çalışır; dosyanız sunucuya gönderilmez. Hız cihazınıza bağlıdır."
            : "The video and audio tools run in your browser; your file is not uploaded. Speed depends on your device."}
        </p>
      </div>
    </section>
  );
}

/** Değiştirici tıklaması: Ctrl/Cmd/orta tık yeni sekmede açılır; düz tık sayfa yenilemeden geçer. */
function goMedia(e: React.MouseEvent, m: HeroMedia, onMediaChange?: (m: HeroMedia) => void) {
  if (!onMediaChange || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
  e.preventDefault();
  onMediaChange(m);
}

/** PDF / Fotoğraf / Video — üç ana sayfa arasında geçiş. Seçili hap yeni düğmeye kayar, hafifçe parlar.
 *  Bağlantılar gerçek adres taşır (paylaşım, yeni sekme, arama motoru); düz tıkta sayfa yenilenmez. */
function MediaSwitch({
  language,
  active,
  onMediaChange,
}: {
  language: Language;
  active: HeroMedia;
  onMediaChange?: (m: HeroMedia) => void;
}) {
  const tr = language === "tr";
  const items: { id: HeroMedia; path: string; tr: string; en: string }[] = [
    { id: "pdf", path: "/", tr: "PDF", en: "PDF" },
    { id: "photo", path: "/fotograf", tr: "Fotoğraf", en: "Photo" },
    { id: "video", path: "/video", tr: "Video", en: "Video" },
  ];
  const idx = Math.max(0, items.findIndex((m) => m.id === active));
  return (
    <nav
      aria-label={tr ? "Araç türü" : "Tool type"}
      className="relative mx-auto mb-2 grid w-[min(92vw,26rem)] grid-cols-3 rounded-full border border-white/15 bg-black/40 p-1.5 shadow-[0_10px_40px_-12px_rgba(59,130,246,0.55)]"
    >
      {/* Açma/kapama düğmesi gibi: tek bir kaydırıcı, seçime göre sağa-sola kayar. */}
      <motion.span
        aria-hidden="true"
        className="absolute bottom-1.5 left-1.5 top-1.5 rounded-full bg-gradient-to-r from-blue-500 to-indigo-500"
        style={{ width: "calc((100% - 0.75rem) / 3)" }}
        animate={{
          x: `${idx * 100}%`,
          boxShadow: [
            "0 0 0 0 rgba(99,102,241,0.5), 0 0 16px 2px rgba(99,102,241,0.35)",
            "0 0 0 8px rgba(99,102,241,0), 0 0 26px 5px rgba(99,102,241,0.55)",
            "0 0 0 0 rgba(99,102,241,0.5), 0 0 16px 2px rgba(99,102,241,0.35)",
          ],
        }}
        transition={{
          x: { type: "spring", stiffness: 260, damping: 26 },
          boxShadow: { duration: 2.4, repeat: Infinity, ease: "easeInOut" },
        }}
      />
      {items.map((m) => {
        const on = active === m.id;
        return (
          <a
            key={m.id}
            href={localizedPath(m.path, language)}
            aria-current={on ? "page" : undefined}
            onClick={(e) => goMedia(e, m.id, onMediaChange)}
            className={`relative z-10 rounded-full py-2.5 text-center text-[16px] font-extrabold transition-colors duration-300 sm:text-[17px] ${
              on ? "text-white" : "text-slate-400 hover:text-slate-100"
            }`}
          >
            {tr ? m.tr : m.en}
          </a>
        );
      })}
    </nav>
  );
}

function Hero({
  language,
  onOpenTool,
  onRegister,
  onLogin,
  accessToken,
  onUpgrade,
  onScannerUpgrade,
  onScannerLogin,
  aiAllowed,
  media,
  onMediaChange,
  onContactClick,
}: {
  language: Language;
  media: HeroMedia;
  onMediaChange?: (m: HeroMedia) => void;
  onContactClick?: () => void;
  onUseWebApp: () => void;
  onOpenTool: (id: FeatureKey) => void;
  onRegister: () => void;
  onLogin: () => void;
  accessToken: string | null;
  onUpgrade: () => void;
  onScannerUpgrade?: () => void;
  onScannerLogin?: () => void;
  aiAllowed?: boolean;
  windowsDownloadUrl: string;
}) {
  const tr = language === "tr";
  const copy = useLandingCopy(language);
  const headlineOverride = useHeroHeadlineOverride(language);
  const toolCount = useToolCount();
  const freeCount = useGuestToolCount();
  const groups = useToolGroupCounts();

  const stagger = (i: number) => ({
    initial: { opacity: 0, y: 28 },
    animate: {
      opacity: 1,
      y: 0,
      transition: {
        delay: i * 0.1,
        duration: 0.55,
        ease: [0.22, 1, 0.36, 1] as const,
      },
    },
  });

  const [freeTool, setFreeTool] = useState<FreeToolId>("merge");
  const [aiTool, setAiTool] = useState<AiToolId | null>(null);
  const [editorOn, setEditorOn] = useState(false);
  /** Hero'da yerinde açılan "kendi sayfasında" türü araç (sayfa-duzeni, pdf-kesit-al,
   *  pdf-imzala, pdf-yorumla, udf-to-pdf) — seçiliyse aşağıdaki gövde bunu render eder,
   *  artık /tools/<slug>'a yönlendirilmez. "belge-tara" kameralı olduğu için ayrı
   *  (zaten var olan scannerOpen modalını kullanır). */
  const [pageTool, setPageTool] = useState<string | null>(media === "photo" ? PHOTO_DEFAULT_SLUG : media === "video" ? VIDEO_DEFAULT_SLUG : null);
  /** Hero ızgarasında açık olan araç kategorisi (AI sekmesi ayrı: aiTool). */
  const [heroCat, setHeroCat] = useState<HeroCatId>(media === "photo" ? "ph-apply" : media === "video" ? "vd-size" : "pages");
  /** Hangi ana sayfa: PDF (/), Fotoğraf (/fotograf), Video (/video). Her biri ayrı sayfa. */
  const heroMedia = media;
  const photoMode = heroMedia !== "pdf";
  // Fotoğraf sayfasında araç kutuları büyük, renkli amblemli kartlar; PDF'de eski küçük kare.
  const tileBox = "aspect-square w-[calc((100%-1rem)/3)] gap-2 rounded-2xl p-2 sm:w-[112px]";
  const emblemBox = photoMode ? "h-9 w-9 rounded-xl text-white shadow" : "h-9 w-9 rounded-xl";
  const emblemIcon = "h-[18px] w-[18px]";
  const tileLabel = "text-[13px] font-semibold leading-tight";
  const PHOTO_GRAD: Record<string, string> = {
    "basvuru-fotografi-hazirla": "bg-gradient-to-br from-sky-400 to-indigo-600",
    "gorsel-sikistir": "bg-gradient-to-br from-emerald-400 to-teal-600",
    "gorsel-boyutlandir": "bg-gradient-to-br from-violet-400 to-fuchsia-600",
    "kimlik-karti-tek-sayfa": "bg-gradient-to-br from-amber-400 to-orange-600",
    ...Object.fromEntries([...PHOTO_TOOL_META, ...VIDEO_TOOL_META].map((m) => [m.slug, `bg-gradient-to-br ${m.grad}`])),
  };
  // Sayfa türü (PDF/Fotoğraf/Video) değişince araç seçimi o sayfanın başına döner.
  // Efekt yerine render sırasında sıfırlanır: eski seçimle yeni sayfa bir an bile görünmez.
  const [shownMedia, setShownMedia] = useState<HeroMedia>(media);
  if (shownMedia !== media) {
    setShownMedia(media);
    setAiTool(null);
    setEditorOn(false);
    setHeroCat(media === "photo" ? "ph-apply" : media === "video" ? "vd-size" : "pages");
    setPageTool(media === "photo" ? PHOTO_DEFAULT_SLUG : media === "video" ? VIDEO_DEFAULT_SLUG : null);
    setFreeTool("merge");
  }
  // Ödemeler kapalıyken AI araçları "Yakında" (fiyat kartlarıyla aynı sinyal). ANCAK
  // zaten AI'a yetkili kullanıcı (ADMIN / PRO / BUSINESS) — backend erişim veriyor —
  // gerçek araçları görür; ödemeleri açmaya gerek yok.
  const { flags } = useSettings();
  const aiComingSoon = flags?.featureFlags?.paymentsDisabled !== false && !aiAllowed;
  // Yüklenen dosyalar araç başına Hero'da tutulur → kullanıcı yanlışlıkla başka araca
  // geçip geri dönünce dosyaları yerinde kalır (remount'ta kaybolmaz).
  const [toolFiles, setToolFiles] = useState<Record<string, GuestPickedFile[]>>({});

  // Belge Tarayıcı (mobil): kamerayla belge → cihazda PDF. "PDF Araçlarında aç"
  // seçilirse taranan PDF'i sayfa aracına (Düzenle) aktarırız.
  const { isMobileOrTablet } = useResponsive();
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannedFile, setScannedFile] = useState<File | null>(null);
  const handleScannedToTools = useCallback(
    async (file: File, toolId: string) => {
      if (toolId === "pdf-duzenle") {
        // PDF Düzenle editörü (cihazda görünür, misafire açık) → taranan PDF yüklenir.
        setScannedFile(file);
        setAiTool(null);
        setEditorOn(true);
        setPageTool(null);
        setHeroCat("edit");
      } else if (isFreeToolId(toolId)) {
        // Cihazda çalışan araç → taranan PDF doğrudan aktarılır (initialFile).
        setScannedFile(file);
        setAiTool(null);
        setEditorOn(false);
        setPageTool(null);
        setFreeTool(toolId as FreeToolId);
        setHeroCat(catOfFreeTool(toolId as FreeToolId));
      } else {
        // Dönüştürme (sunucu + üyelik) → PDF'i IndexedDB'de KORU, üyelik akışına al.
        // (Faz 2: giriş sonrası ilgili araç sayfası bu PDF'i geri yükler.)
        try {
          await saveScannedPdf(file);
        } catch {
          /* IndexedDB yoksa yoksay */
        }
        onRegister();
      }
    },
    [onRegister],
  );

  return (
    <section data-cms-section="hero" className="relative min-h-dvh flex items-center justify-center pt-20 pb-16 px-5 sm:px-8 text-center overflow-hidden">
      {/* w-full: bölüm flex+items-center olduğu için bu kutu içeriğine göre daralıyor, araç değiştikçe
          alanın genişliği sıçrıyordu (PDF Böl 1238px, Birleştir 881px). Tam genişlik + max-w-7xl: varsayılan
          PDF Böl boyutu, ekran daraldıkça kendiliğinden küçülür. */}
      <div className="relative z-10 w-full max-w-7xl mx-auto">
        {/* Badge */}
        <motion.div
          {...stagger(0)}
          className="mb-8 inline-flex items-center gap-2.5 px-5 py-2 rounded-full border border-blue-500/25 bg-blue-500/10 backdrop-blur-sm"
        >
          <span className="relative flex h-2 w-2" aria-hidden="true">
            <span
              className="absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"
              style={{
                animation: "lp-ping-slow 1.5s cubic-bezier(0,0,0.2,1) infinite",
              }}
            />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-blue-500" />
          </span>
          <span className="text-[12px] font-bold uppercase tracking-[0.25em] text-blue-300">
            {heroMedia === "photo"
              ? tr ? "Fotoğraf Araçları" : "Photo Tools"
              : heroMedia === "video"
                ? tr ? "Video Araçları" : "Video Tools"
                : tr
                  ? "Web PDF Araçları Platformu"
                  : "Web PDF Tools Platform"}
          </span>
        </motion.div>

        {/* Sayfa türü geçişi: PDF / Fotoğraf / Video — her biri ayrı ana sayfa */}
        <div className="flex justify-center">
          <MediaSwitch language={language} active={heroMedia} onMediaChange={onMediaChange} />
        </div>
        <div key={heroMedia}>
        {/* H1 */}
        {heroMedia !== "pdf" ? (
        <motion.h1
          {...stagger(1)}
          initial={false}
          className="mt-8 text-[2.6rem] sm:text-6xl md:text-7xl font-black leading-[1.08] tracking-tight text-white"
          style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
        >
          {heroMedia === "photo" ? (
            tr ? (
              <>
                Fotoğrafınızı
                <br />
                <span className="bg-gradient-to-r from-blue-400 via-indigo-400 to-violet-400 bg-clip-text text-transparent">
                  Başvuruya Hazırlayın
                </span>
              </>
            ) : (
              <>
                Get Your Photo
                <br />
                <span className="bg-gradient-to-r from-blue-400 via-indigo-400 to-violet-400 bg-clip-text text-transparent">
                  Application-Ready
                </span>
              </>
            )
          ) : tr ? (
            <>
              Videonuzu
              <br />
              <span className="bg-gradient-to-r from-blue-400 via-indigo-400 to-violet-400 bg-clip-text text-transparent">
                Cihazınızda Düzenleyin
              </span>
            </>
          ) : (
            <>
              Edit Your Video
              <br />
              <span className="bg-gradient-to-r from-blue-400 via-indigo-400 to-violet-400 bg-clip-text text-transparent">
                On Your Device
              </span>
            </>
          )}
        </motion.h1>
        ) : (
        <motion.h1
          {...stagger(1)}
          initial={false}
          className="text-[2.6rem] sm:text-6xl md:text-7xl font-black leading-[1.08] tracking-tight text-white"
          style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
        >
          {headlineOverride ? (
            headlineOverride
          ) : tr ? (
            <>
              PDF İşlemlerini
              <br />
              <span className="bg-gradient-to-r from-blue-400 via-indigo-400 to-violet-400 bg-clip-text text-transparent">
                Hızla ve Güvenle
              </span>{" "}
              Tamamla
            </>
          ) : (
            <>
              Process PDFs
              <br />
              <span className="bg-gradient-to-r from-blue-400 via-indigo-400 to-violet-400 bg-clip-text text-transparent">
                Faster and Safer
              </span>{" "}
              Than Ever
            </>
          )}
        </motion.h1>
        )}

        {/* Subheading */}
        <motion.p
          {...stagger(2)}
          className="mt-6 text-lg sm:text-xl text-gray-400 max-w-3xl mx-auto leading-relaxed"
          style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
        >
          {heroMedia === "photo"
            ? tr
              ? "Kırpın, ölçüyü ayarlayın, dosya boyutunu kurumun sınırına sığdırın. Fotoğrafınız tarayıcınızdan çıkmaz."
              : "Crop it, set the size and fit the file to the limit. Your photo never leaves your browser."
            : heroMedia === "video"
              ? tr
                ? "Sıkıştırın, kesin, dönüştürün, sesini ayırın. Videonuz tarayıcınızdan çıkmaz."
                : "Compress, cut, convert and extract audio. Your video never leaves your browser."
              : fillToolCount(copy.hero.description, toolCount, freeCount)}
        </motion.p>

        {/* Araçlar gruplarıyla: sayılar araç listesinden gelir, elle yazılmaz. */}
        {heroMedia === "pdf" && (
          <motion.div {...stagger(2)} className="mt-5 flex flex-col items-center gap-3">
            <p className="text-lg font-bold text-white">
              {tr ? `${toolCount} araç, tek sitede` : `${toolCount} tools in one place`}
            </p>
            <ul className="flex flex-wrap justify-center gap-2.5">
              {[
                { href: "#tools", label: "PDF", n: groups.pdf, tone: "border-blue-400/30 bg-blue-500/10 text-blue-200 hover:bg-blue-500/20" },
                { href: localizedPath("/fotograf", language), label: tr ? "Fotoğraf" : "Photo", n: groups.photo, tone: "border-fuchsia-400/30 bg-fuchsia-500/10 text-fuchsia-200 hover:bg-fuchsia-500/20" },
                { href: localizedPath("/video", language), label: tr ? "Video ve Ses" : "Video & Audio", n: groups.video, tone: "border-cyan-400/30 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20" },
              ].map((g) => (
                <li key={g.href}>
                  <a href={g.href} className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-[14px] font-semibold transition ${g.tone}`}>
                    {g.label}
                    <strong className="font-extrabold text-white">{g.n}</strong>
                  </a>
                </li>
              ))}
            </ul>
          </motion.div>
        )}

        {/* Hızlı araç seçici + ÇALIŞAN araç — ANA SAYFADA, login YOK, sayfadan
            AYRILMADAN. Butona bas → araç alanı o araca dönüşür, işlemi orada yap. */}
        <motion.div
          {...stagger(3)}
          className="mt-10 mx-auto w-full max-w-7xl"
        >
          {/* Vitrin notu: araç alanının ÜSTÜNDE, ziyaretçi ilk bunu görsün ("araçlar bu kadar mı?"
              diye düşünmesin). Sayı katalogdan gelir (elle yazılmaz), yeni araç eklenince
              not kendiliğinden güncellenir. */}
          {heroMedia === "pdf" && (
          <a
            href="#tools"
            className="group mb-4 flex w-full flex-wrap items-center gap-3 rounded-2xl sm:flex-nowrap border border-cyan-400/20 bg-cyan-500/[0.06] px-4 py-3 text-left transition hover:border-cyan-400/40 hover:bg-cyan-500/[0.1]"
          >
            <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-400/25">
              <Sparkles className="h-4 w-4" />
            </span>
            <span className="min-w-0 flex-1 text-[13.5px] leading-snug text-slate-300">
              {tr ? (
                <>
                  <strong className="font-bold text-white">Burada yalnızca bir bölümü var.</strong>{" "}
                  Platformda toplam {toolCount} araç bulunuyor; aşağıdakiler üyeliksiz hemen kullanabileceklerin.{" "}
                  Üyelik açarak diğer araçlara da ulaşabilirsiniz.
                </>
              ) : (
                <>
                  <strong className="font-bold text-white">This is only part of it.</strong>{" "}
                  The platform has {toolCount} tools in total; the ones below are those you can use right away without an account.{" "}
                  You can reach the other tools by creating an account.
                </>
              )}
            </span>
            <motion.span
              className="inline-flex w-full flex-shrink-0 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-cyan-700 to-indigo-700 py-2 sm:w-auto pl-4 pr-2 text-[13.5px] font-bold text-white shadow-[0_8px_20px_-12px_rgba(34,211,238,0.5)] ring-1 ring-white/10 transition-transform group-hover:scale-105"
              animate={{ opacity: [1, 0.6, 1] }}
              transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
            >
              {tr ? "Tümünü gör" : "See all"}
              {/* Ok yukarıdan girip aşağıdan çıkar: "devamı aşağıda" yönünü gösterir. */}
              <span className="flex h-7 w-7 items-center justify-center overflow-hidden rounded-full shadow-sm" style={{ backgroundColor: "#e2e8f0" }} aria-hidden="true">
                <motion.span
                  className="flex"
                  animate={{ y: [-18, 0, 0, 18], opacity: [0, 1, 1, 0] }}
                  transition={{ duration: 1.8, times: [0, 0.3, 0.7, 1], repeat: Infinity, ease: "easeInOut" }}
                >
                  <ArrowDown className="h-4 w-4" strokeWidth={2.75} style={{ color: "#4f46e5" }} />
                </motion.span>
              </span>
            </motion.span>
          </a>
          )}

          {/* ARAÇ KONSOLU — tek bir yükseltilmiş panel: üstte grup seçimi ve araç
              çipleri, ortada seçili aracın tanıtım şeridi, altında aracın kendisi.
              Eskiden 16 çip tek bir yığın hâlinde sarılıyor, araç alanı ayrı
              duruyordu; hepsi tek kartta toplandı. */}
          <div className="rounded-3xl border border-white/10 bg-gradient-to-b from-white/[0.07] to-white/[0.02] p-3 shadow-[0_40px_90px_-40px_rgba(2,6,23,0.95)] backdrop-blur-xl sm:p-5">
            <div className={photoMode ? "photo-skin" : undefined}>
            {/* Üst şerit: grup seçimi + (mobil) kamerayla tara */}
            <div className="relative flex flex-wrap items-center justify-center gap-x-3 gap-y-2 px-1 pb-3">
              {/* Kategori sekmeleri — 20 araç tek ızgarada altı satır kaplıyordu.
                  Her sekme geniş ekranda tek satır; dosya bırakma alanı ekranda
                  kalır. Son sekme yapay zekâ araçlarıdır. Fotoğraf sekmesinde
                  alt kategori yoktur (tek liste). */}
              <div className="inline-flex flex-wrap items-center justify-center gap-0.5 rounded-2xl border border-white/10 bg-black/25 p-1">
                {(heroMedia === "photo" ? PHOTO_CATS : heroMedia === "video" ? VIDEO_CATS : PDF_CATS).map((c) => {
                  const active = !aiTool && heroCat === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setAiTool(null);
                        setHeroCat(c.id);
                        const next = firstRunnable(c.id);
                        setPageTool(next.page ?? null);
                        setEditorOn(next.editor);
                        if (next.free) setFreeTool(next.free);
                      }}
                      className={`rounded-xl px-4 py-2 text-[15px] font-bold transition ${
                        active ? "bg-white text-slate-900 shadow-sm" : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {tr ? c.tr : c.en}
                    </button>
                  );
                })}
                {heroMedia === "pdf" && (
                <button
                  type="button"
                  onClick={() => {
                    setAiTool("summarize");
                    setEditorOn(false);
                    setPageTool(null);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-[15px] font-bold transition ${
                    aiTool
                      ? "bg-gradient-to-r from-violet-500 to-fuchsia-500 text-white shadow-sm"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {tr ? "Yapay zekâ" : "AI"}
                </button>
                )}
              </div>

              {isMobileOrTablet && heroMedia === "pdf" ? (
                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/25 bg-cyan-500/10 px-4 py-1.5 text-[13px] font-bold text-cyan-200 transition hover:bg-cyan-500/20"
                >
                  <Camera className="h-3.5 w-3.5" />
                  {tr ? "Kamerayla tara" : "Scan with camera"}
                </button>
              ) : (
                <span className="hidden items-center gap-1.5 text-[12px] font-semibold text-slate-400 lg:inline-flex">
                  <Lock className="h-3.5 w-3.5" />
                  {tr ? `${freeCount} araç üyeliksiz` : `${freeCount} tools need no account`}
                </span>
              )}
            </div>

            {/* Araç kutuları — her araç kendi karesinde; seçili olan renkli çerçeveyle
                öne çıkar. Çip sırası yerine ızgara: göz tek tek araçları tarayabilir.
                Izgarada üç tür kutu var: burada çalışanlar, kendi sayfasında
                açılanlar ve ücretsiz üyelikle açılan kilitli olanlar. */}
            {!accessToken && !aiTool && (
              <div className="mb-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 px-1 text-[12px] font-medium">
                <span className="flex items-center gap-1.5 text-slate-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                  {tr ? "Üyeliksiz kullan" : "Use without an account"}
                </span>
                {/* Kilit açıklaması yalnızca açık sekmede kilitli kutu varsa —
                    yoksa ziyaretçi karşılığı olmayan bir göstergeyi arıyor. */}
                {(HERO_CATS.find((c) => c.id === heroCat) ?? HERO_CATS[0]).items.some(
                  (it) => it.k === "member",
                ) ? (
                  <button
                    type="button"
                    onClick={onRegister}
                    className="flex items-center gap-1.5 text-emerald-300 transition hover:text-emerald-200"
                  >
                    <Lock className="h-3 w-3" />
                    {tr ? "Ücretsiz üyelikle açılır — üye ol" : "Unlocks with a free account — sign up"}
                  </button>
                ) : null}
              </div>
            )}
            <div className="flex flex-wrap justify-center gap-2 px-1 sm:gap-2.5">
              {!aiTool
                ? (HERO_CATS.find((c) => c.id === heroCat) ?? HERO_CATS[0]).items.map((it) => {
                    if (it.k === "free") {
                      const t = FREE_TOOLS.find((x) => x.id === it.id)!;
                      const A = toolVisual(it.id);
                      const Icon = A.Icon;
                      const active = !editorOn && !pageTool && freeTool === it.id;
                      return (
                        <button
                          key={it.id}
                          type="button"
                          onClick={() => {
                            setFreeTool(it.id);
                            setAiTool(null);
                            setEditorOn(false);
                            setPageTool(null);
                          }}
                          className={`group flex flex-col items-center justify-center ${tileBox} text-center transition ${
                            active
                              ? "border-white/50 bg-white/[0.2] shadow-[0_10px_30px_-14px_rgba(255,255,255,0.55)] ring-1 ring-white/25"
                              : "border-white/20 bg-white/[0.08] hover:border-white/40 hover:bg-white/[0.14]"
                          }`}
                        >
                          <span
                            className={`flex ${emblemBox} items-center justify-center ring-1 ${photoMode ? PHOTO_GRAD[it.id] ?? "" : `${A.tile} ${A.icon}`} transition group-hover:scale-105`}
                          >
                            <Icon className={emblemIcon} strokeWidth={2} />
                          </span>
                          <span className={`${tileLabel} ${active ? "text-white" : "text-slate-100"}`}>
                            {tr ? t.tr : t.en}
                          </span>
                        </button>
                      );
                    }

                    if (it.k === "editor") {
                      return (
                        <button
                          key="editor"
                          type="button"
                          onClick={() => {
                            setEditorOn(true);
                            setAiTool(null);
                            setPageTool(null);
                          }}
                          className={`group flex flex-col items-center justify-center ${tileBox} text-center transition ${
                            editorOn
                              ? "border-white/50 bg-white/[0.2] shadow-[0_10px_30px_-14px_rgba(255,255,255,0.55)] ring-1 ring-white/25"
                              : "border-white/20 bg-white/[0.08] hover:border-white/40 hover:bg-white/[0.14]"
                          }`}
                        >
                          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500/25 to-orange-600/25 text-amber-300 ring-1 ring-white/10 transition group-hover:scale-105">
                            <Pencil className="h-[18px] w-[18px]" strokeWidth={2} />
                          </span>
                          <span className={`text-[13px] font-semibold leading-tight ${editorOn ? "text-white" : "text-slate-100"}`}>
                            {tr ? EDITOR_META.tr : EDITOR_META.en}
                          </span>
                        </button>
                      );
                    }

                    if (it.k === "page") {
                      const PageIcon = it.Icon;
                      // "kendi sayfasında açılır" türü — önceden /tools/<slug>'a TAM SAYFA
                      // yönlendiriyordu (misafiri ana sayfadan koparıyordu, geri dönüş
                      // sürtünme yaratıyordu). Artık Birleştir/Böl gibi YERİNDE açılıyor.
                      // "belge-tara" kameralı olduğu için istisna: var olan scannerOpen
                      // modalını açar (mobil dışında zaten "Kamerayla tara" ile aynı akış).
                      const isScan = it.slug === "belge-tara";
                      const active = !editorOn && pageTool === it.slug;
                      return (
                        <button
                          key={it.slug}
                          type="button"
                          onClick={() => {
                            setAiTool(null);
                            setEditorOn(false);
                            if (isScan) {
                              setPageTool(null);
                              setScannerOpen(true);
                            } else {
                              setPageTool(it.slug);
                            }
                          }}
                          className={`group flex flex-col items-center justify-center ${tileBox} text-center transition ${
                            active
                              ? "border-white/50 bg-white/[0.2] shadow-[0_10px_30px_-14px_rgba(255,255,255,0.55)] ring-1 ring-white/25"
                              : "border-white/20 bg-white/[0.08] hover:border-white/40 hover:bg-white/[0.14]"
                          }`}
                        >
                          <span className={`flex ${emblemBox} items-center justify-center ring-1 ring-white/10 transition group-hover:scale-105 ${photoMode ? PHOTO_GRAD[it.slug] ?? "" : `bg-gradient-to-br from-slate-500/25 to-slate-700/25 ${active ? "text-white" : "text-slate-200"}`}`}>
                            <PageIcon className={emblemIcon} strokeWidth={2} />
                          </span>
                          <span className={`${tileLabel} ${active ? "text-white" : "text-slate-100"}`}>
                            {tr ? it.tr : it.en}
                          </span>
                        </button>
                      );
                    }

                    // k === "member" — ücretsiz üyelikle açılır. Girişli kullanıcıda GİZLENMEZ
                    // (eskiden gizleniyordu: misafir Dönüştür'de 5, üye 3 araç görüyordu);
                    // kilit yerine aracın kendisini açar.
                    const MemberIcon = it.Icon;
                    if (accessToken) {
                      return (
                        <button
                          key={it.slug}
                          type="button"
                          onClick={() => {
                            if (MEMBER_PAGE_SLUGS.has(it.slug)) {
                              window.location.assign(`/tools/${it.slug}`);
                            } else {
                              onOpenTool(it.slug as FeatureKey);
                            }
                          }}
                          className="group flex flex-col items-center justify-center gap-2 rounded-2xl border border-white/[0.07] bg-white/[0.02] px-2 py-5 text-center transition hover:border-white/20 hover:bg-white/[0.05]"
                        >
                          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-slate-500/25 to-slate-700/25 text-slate-200 ring-1 ring-white/10 transition group-hover:scale-105">
                            <MemberIcon className="h-[18px] w-[18px]" strokeWidth={2} />
                          </span>
                          <span className="text-[13px] font-semibold leading-tight text-slate-100">
                            {tr ? it.tr : it.en}
                          </span>
                        </button>
                      );
                    }
                    return (
                      <button
                        key={it.slug}
                        type="button"
                        onClick={onRegister}
                        title={tr ? "Ücretsiz üyelikle açılır" : "Unlocks with a free account"}
                        className="group relative flex flex-col items-center justify-center gap-2 rounded-2xl border border-emerald-400/25 bg-emerald-500/[0.06] px-2 py-5 text-center transition hover:border-emerald-400/50 hover:bg-emerald-500/[0.12]"
                      >
                        <span className="absolute right-1.5 top-1.5">
                          <Lock className="h-3 w-3 text-emerald-400/70" />
                        </span>
                        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500/25 to-teal-600/20 text-emerald-200 ring-1 ring-emerald-400/20 transition group-hover:scale-105">
                          <MemberIcon className="h-[18px] w-[18px]" strokeWidth={2} />
                        </span>
                        <span className="text-[13px] font-semibold leading-tight text-emerald-100/90">
                          {tr ? it.tr : it.en}
                        </span>
                      </button>
                    );
                  })
                : AI_TOOLS.map(({ id, meta }) => {
                    const ChipIcon = meta.Icon;
                    const active = aiTool === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          setAiTool(id);
                          setEditorOn(false);
                          setPageTool(null);
                        }}
                        className={`group flex flex-col items-center justify-center ${tileBox} text-center transition ${
                          active
                            ? "border-violet-400/45 bg-violet-500/15 shadow-[0_10px_30px_-16px_rgba(139,92,246,0.7)]"
                            : "border-white/20 bg-white/[0.08] hover:border-violet-400/50 hover:bg-white/[0.14]"
                        }`}
                      >
                        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-fuchsia-500/30 to-violet-500/15 text-fuchsia-200 ring-1 ring-white/10 transition group-hover:scale-105">
                          <ChipIcon className="h-[18px] w-[18px]" strokeWidth={2} />
                        </span>
                        <span className={`text-[13px] font-semibold leading-tight ${active ? "text-white" : "text-slate-100"}`}>
                          {tr ? meta.tr : meta.en}
                        </span>
                      </button>
                    );
                  })}
            </div>

            {/* Seçili aracın tanıtım şeridi */}
            {(() => {
              const freeMeta = (): HeroMeta => {
                const t = FREE_TOOLS.find((x) => x.id === freeTool) ?? FREE_TOOLS[0];
                const A = toolVisual(t.id);
                return {
                  Icon: A.Icon,
                  tr: t.tr,
                  en: t.en,
                  trDesc: FREE_TOOL_DESC[t.id].tr,
                  enDesc: FREE_TOOL_DESC[t.id].en,
                };
              };
              // "Kendi sayfasında açılır" türü artık yerinde açıldığı için (bkz. pageTool),
              // adı/açıklaması katalogdan (TOOLS) okunuyor — FREE_TOOL_DESC yalnızca "free" türü
              // araçları kapsıyordu.
              const pageMeta = (): HeroMeta | null => {
                const t = TOOLS.find((x) => x.id === pageTool);
                if (!t) return null;
                return { Icon: toolVisual(t.id).Icon, tr: t.tr.name, en: t.en.name, trDesc: t.tr.desc, enDesc: t.en.desc };
              };
              const meta: HeroMeta = aiTool
                ? (AI_TOOLS.find((a) => a.id === aiTool)?.meta ?? EDITOR_META)
                : editorOn
                  ? EDITOR_META
                  : pageTool
                    ? (pageMeta() ?? freeMeta())
                    : freeMeta();
              const HeadIcon = meta.Icon;
              const onDevice = !aiTool && !editorOn;
              // Yapay zekâ araçları kendi başlığını çiziyor; iki başlık üst üste
              // binmesin diye bu şeridi yalnızca hızlı araçlarda gösteriyoruz.
              if (aiTool) return null;
              return (
                <div className="mt-3 flex items-center gap-3 rounded-2xl border border-white/[0.07] bg-black/20 px-4 py-3 text-left">
                  <span
                    className={`flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl ring-1 ${
                      aiTool
                        ? "bg-gradient-to-br from-fuchsia-500/30 to-violet-500/10 text-fuchsia-200 ring-fuchsia-400/25"
                        : editorOn
                          ? "bg-gradient-to-br from-amber-500/30 to-amber-500/5 text-amber-200 ring-amber-400/25"
                          : "bg-gradient-to-br from-sky-500/30 to-sky-500/5 text-sky-200 ring-sky-400/25"
                    }`}
                  >
                    <HeadIcon className="h-5 w-5" strokeWidth={2} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[17px] font-bold text-white">{tr ? meta.tr : meta.en}</p>
                    <p className="line-clamp-2 text-[14px] leading-snug text-slate-400 sm:line-clamp-1">{tr ? meta.trDesc : meta.enDesc}</p>
                    {onDevice && <RunsWhereBadge onDevice language={language} className="mt-1.5 sm:!hidden" />}
                  </div>
                  {onDevice && <span className="hidden shrink-0 sm:block"><RunsWhereBadge onDevice language={language} /></span>}
                </div>
              );
            })()}

          {/* Birleştir/Görsel→PDF: yerinde widget. Döndür/Sil/Düzenle: yerinde
              dropzone — dosya yüklenince GuestPageToolCore kendi GENİŞ POPUP'ını açar. */}
            <div className="mt-4 min-h-[320px] text-left lg:min-h-[400px]">
            {editorOn ? (
              // ToolPageContext: yukarıdaki tanıtım şeridi aracı zaten anlattığı için
              // WorkspaceUploadField'ın kendi başlığı TEKRAR çizilmesin (describesTool
              // → hideHeader). GuestToolCore/GuestPageToolCore bunu zaten hardcode
              // ediyor, o yüzden yalnızca WorkspaceUploadField kullanan araçları sarıyoruz.
              <ToolPageContext.Provider value={{ describesTool: true, showBenefitsAnyway: true }}>
                <Suspense fallback={<HeroToolSkeleton />}>
<PdfEditor language={language} accessToken={accessToken} initialFile={editorOn ? scannedFile : null} />
</Suspense>
              </ToolPageContext.Provider>
            ) : pageTool === "sayfa-duzeni" ? (
              <ToolPageContext.Provider value={{ describesTool: true, showBenefitsAnyway: true }}>
                <Suspense fallback={<HeroToolSkeleton />}>
                  <PdfLayoutTool language={language} accessToken={accessToken} initialFile={scannedFile} />
                </Suspense>
              </ToolPageContext.Provider>
            ) : pageTool === "pdf-kesit-al" ? (
              <ToolPageContext.Provider value={{ describesTool: true, showBenefitsAnyway: true }}>
                <Suspense fallback={<HeroToolSkeleton />}>
                  <PdfSnipTool language={language} initialFile={scannedFile} />
                </Suspense>
              </ToolPageContext.Provider>
            ) : pageTool === "pdf-imzala" ? (
              <ToolPageContext.Provider value={{ describesTool: true, showBenefitsAnyway: true }}>
                <Suspense fallback={<HeroToolSkeleton />}>
                  <PdfSign language={language} accessToken={accessToken} initialFile={scannedFile} />
                </Suspense>
              </ToolPageContext.Provider>
            ) : pageTool === "pdf-yorumla" ? (
              <ToolPageContext.Provider value={{ describesTool: true, showBenefitsAnyway: true }}>
                <Suspense fallback={<HeroToolSkeleton />}>
                  <PdfAnnotate language={language} accessToken={accessToken} initialFile={scannedFile} />
                </Suspense>
              </ToolPageContext.Provider>
            ) : pageTool === "udf-to-pdf" || pageTool === "pdf-to-udf" || pageTool === "word-to-udf" || pageTool === "udf-to-word" || pageTool === "udf-viewer" || pageTool === "image-to-udf" || pageTool === "e-basvuru-uyumluluk" || pageTool === "dilekce-sablonlari" ? (
              <ToolPageContext.Provider value={{ describesTool: true, showBenefitsAnyway: true }}>
                <Suspense fallback={<HeroToolSkeleton />}>
                  <UdfModeTool language={language} mode={pageTool} />
                </Suspense>
              </ToolPageContext.Provider>
            ) : isDocToolSlug(pageTool) ? (
              <ToolPageContext.Provider value={{ describesTool: true, showBenefitsAnyway: true }}>
                <Suspense fallback={<HeroToolSkeleton />}>
                  <DocModeTool language={language} mode={pageTool} />
                </Suspense>
              </ToolPageContext.Provider>
            ) : pageTool === "tiff-to-pdf" ? (
              <ToolPageContext.Provider value={{ describesTool: true, showBenefitsAnyway: true }}>
                <Suspense fallback={<HeroToolSkeleton />}>
                  <TiffToPdfTool language={language} />
                </Suspense>
              </ToolPageContext.Provider>
            ) : pageTool === "pdf-ust-alt-bilgi" ? (
              <ToolPageContext.Provider value={{ describesTool: true, showBenefitsAnyway: true }}>
                <Suspense fallback={<HeroToolSkeleton />}>
                  <PdfHeaderFooterTool language={language} />
                </Suspense>
              </ToolPageContext.Provider>
            ) : pageTool === "pdf-sesli-oku" ? (
              <ToolPageContext.Provider value={{ describesTool: true, showBenefitsAnyway: true }}>
                <Suspense fallback={<HeroToolSkeleton />}>
                  <TtsReadTool language={language} />
                </Suspense>
              </ToolPageContext.Provider>
            ) : pageTool === "kimlik-karti-tek-sayfa" ? (
              <ToolPageContext.Provider value={{ describesTool: true, showBenefitsAnyway: true }}>
                <Suspense fallback={<HeroToolSkeleton />}>
                  <IdCardSheetTool language={language} />
                </Suspense>
              </ToolPageContext.Provider>
            ) : pageTool === "gorsel-boyutlandir" ? (
              <ToolPageContext.Provider value={{ describesTool: true, showBenefitsAnyway: true }}>
                <Suspense fallback={<HeroToolSkeleton />}>
                  <ImageResizeTool language={language} />
                </Suspense>
              </ToolPageContext.Provider>
            ) : pageTool === "basvuru-fotografi-hazirla" ? (
              <ToolPageContext.Provider value={{ describesTool: true, showBenefitsAnyway: true }}>
                <Suspense fallback={<HeroToolSkeleton />}>
                  <ApplicationPhotoTool language={language} />
                </Suspense>
              </ToolPageContext.Provider>
            ) : pageTool && isVideoHostSlug(pageTool) ? (
              <VideoToolHost slug={pageTool} language={language} fallback={<HeroToolSkeleton />} />
            ) : pageTool && isPhotoHostSlug(pageTool) ? (
              <ToolPageContext.Provider value={{ describesTool: true, showBenefitsAnyway: true }}>
                <Suspense fallback={<HeroToolSkeleton />}>
                  <PhotoToolHost slug={pageTool} language={language} />
                </Suspense>
              </ToolPageContext.Provider>
            ) : aiTool === "batch" ? (
              <Suspense fallback={<HeroToolSkeleton />}>
<AiBatchTool
                language={language}
                accessToken={accessToken}
                onLogin={onLogin}
                onUpgrade={onUpgrade}
                comingSoon={aiComingSoon}
              />
</Suspense>
            ) : aiTool === "compare" ? (
              <Suspense fallback={<HeroToolSkeleton />}>
<AiCompareTool
                language={language}
                accessToken={accessToken}
                onLogin={onLogin}
                onUpgrade={onUpgrade}
                comingSoon={aiComingSoon}
              />
</Suspense>
            ) : aiTool === "contract" ? (
              <Suspense fallback={<HeroToolSkeleton />}>
<ContractReviewTool
                language={language}
                accessToken={accessToken}
                onLogin={onLogin}
                onUpgrade={onUpgrade}
                comingSoon={aiComingSoon}
              />
</Suspense>
            ) : aiTool === "photo" ? (
              <Suspense fallback={<HeroToolSkeleton />}>
                <PhotoStudioTool
                  language={language}
                  accessToken={accessToken}
                  onLogin={onLogin}
                  onUpgrade={onUpgrade}
                  comingSoon={aiComingSoon}
                />
              </Suspense>
            ) : aiTool === "redact" ? (
              <Suspense fallback={<HeroToolSkeleton />}>
<AiRedactTool
                language={language}
                accessToken={accessToken}
                onLogin={onLogin}
                onUpgrade={onUpgrade}
                comingSoon={aiComingSoon}
              />
</Suspense>
            ) : aiTool ? (
              <Suspense fallback={<HeroToolSkeleton />}>
<AiPdfTool
                key={aiTool}
                mode={aiTool}
                language={language}
                accessToken={accessToken}
                onLogin={onLogin}
                onUpgrade={onUpgrade}
                comingSoon={aiComingSoon}
              />
</Suspense>
            ) : freeTool === "gorsel-sikistir" ? (
              <ToolPageContext.Provider value={{ describesTool: true, showBenefitsAnyway: true }}>
                <Suspense fallback={<HeroToolSkeleton />}>
<ImageCompressTool language={language} />
</Suspense>
              </ToolPageContext.Provider>
            ) : isPageToolId(freeTool) ? (
              <GuestPageToolCore key={freeTool} tool={freeTool} language={language} initialFile={scannedFile} />
            ) : (
              <GuestToolCore
                key={freeTool}
                tool={freeTool}
                language={language}
                onRegister={onRegister}
                filesState={[
                  toolFiles[freeTool] ?? [],
                  (upd) =>
                    setToolFiles((m) => ({
                      ...m,
                      [freeTool]: typeof upd === "function" ? upd(m[freeTool] ?? []) : upd,
                    })),
                ]}
              />
            )}
            </div>

            {/* NOT: "Ücretsiz üyelikle bunlar da açılır" bloğu buradaydı; araç
                çalışma alanının ALTINDA kaldığı için ekranda görünmüyordu.
                Kilitli kutular artık araç ızgarasının İÇİNDE, araçların yanında
                duruyor — kullanıcı onları araçları tararken görüyor. */}
            </div>
          </div>

          {/* Güven şeridi — emoji yerine ikon; iddia araç türüne göre dürüst. */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[12.5px] font-medium text-slate-400">
            {[
              ...(heroMedia === "pdf"
                ? [{ Icon: Lock, tr: `${freeCount} araç üyeliksiz`, en: `${freeCount} tools need no account` }]
                : []),
              { Icon: ShieldCheck, tr: "Filigransız, reklamsız çıktı", en: "No watermark, no ads" },
              { Icon: Zap, tr: "Kurulum yok — tarayıcıda çalışır", en: "No install — runs in your browser" },
            ].map((item) => {
              const TrustIcon = item.Icon;
              return (
                <span key={item.en} className="inline-flex items-center gap-1.5">
                  <TrustIcon className="h-3.5 w-3.5 text-slate-400" />
                  {tr ? item.tr : item.en}
                </span>
              );
            })}
          </div>
        </motion.div>

        {/* Belge Tarayıcı (mobil) — tam ekran, cihazda işlenir */}
        <AnimatePresence>
          {scannerOpen && (
            <Suspense fallback={null}>
              <DocumentScanner
              open={scannerOpen}
              language={language}
              onClose={() => setScannerOpen(false)}
              onUseInTools={handleScannedToTools}
              isPro={aiAllowed}
              onUpgrade={onScannerUpgrade ?? onUpgrade}
              accessToken={accessToken}
              onLogin={accessToken ? undefined : (onScannerLogin ?? onLogin)}
              />
            </Suspense>
          )}
        </AnimatePresence>

        {/* NOT: Buradaki ikinci (emoji) güven şeridi kaldırıldı — araç konsolunun
            altındaki ikonlu şerit aynı şeyleri zaten söylüyordu ve buradaki metin
            koşulsuz "dosyan cihazından çıkmaz" diyerek yapay zekâ/PDF Düzenle
            araçları için yanlış bir söz veriyordu. */}

        </div>

        {/* Hedef kitle şeridi: ekranın tüm genişliğine taşar (bölüm overflow-hidden, yana kaydırma çıkmaz). */}
        <motion.div {...stagger(5)} className="mt-6">
          <div style={{ width: "100vw", marginLeft: "calc(50% - 50vw)" }}>
            <AudienceMarquee tags={heroMedia === "pdf" ? copy.hero.audience : []} language={language} />
          </div>
        </motion.div>
      </div>
    </section>
  );
}

// ─── Stats Bar ────────────────────────────────────────────────────────────────

function StatsBar({ language }: { language: Language }) {
  const tr = language === "tr";
  const toolCount = usePdfToolCount();
  const freeCount = useGuestToolCount();
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInViewOnce(ref as React.RefObject<Element>);

  const stats = [
    // Sayı araç kataloğundan gelir; elle yazılan "20+" araç eklendikçe eskiyordu.
    { value: toolCount, suffix: "", label: tr ? "PDF Aracı" : "PDF Tools" },
    {
      value: 80,
      suffix: " MB",
      label: tr ? "Ücretsiz Dosya" : "Free File Size",
    },
    // "%100 tarayıcıda" yanlıştı: birçok araç sunucuda çalışır. Filigran ise hiçbir planda eklenmiyor.
    {
      value: 0,
      suffix: "",
      label: tr ? "Çıktıda Filigran" : "Watermark on Output",
    },
    // Üyeliksiz araç sayısı katalogdan gelir (elle yazılan "0₺" yanlış anlaşılıyordu).
    {
      value: freeCount,
      suffix: "",
      label: tr ? "Üyeliksiz Araç" : "No-Signup Tools",
    },
  ];

  return (
    <div
      ref={ref}
      className="border-y border-white/[0.06] bg-white/[0.015] backdrop-blur-sm py-12"
    >
      <div className="max-w-5xl mx-auto px-5 sm:px-8 grid grid-cols-2 md:grid-cols-4 gap-8">
        {stats.map((s, i) => (
          <motion.div
            key={s.label}
            initial={{ opacity: 0, y: 16 }}
            animate={inView ? { opacity: 1, y: 0 } : {}}
            transition={{ delay: i * 0.1, duration: 0.5 }}
            className="text-center"
          >
            <div className="flex items-baseline justify-center gap-0.5">
              {inView ? (
                <NumberFlow
                  value={s.value}
                  className="text-4xl sm:text-5xl font-black text-white"
                  style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
                  transformTiming={{ duration: 800, easing: "ease-out" }}
                />
              ) : (
                <span
                  className="text-4xl sm:text-5xl font-black text-white"
                  style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
                >
                  0
                </span>
              )}
              <span className="text-2xl font-black text-blue-400">
                {s.suffix}
              </span>
            </div>
            <p className="mt-1 text-sm text-gray-400">{s.label}</p>
          </motion.div>
        ))}
      </div>
    </div>
  );
}

// ─── Features ─────────────────────────────────────────────────────────────────

const FEAT_COLORS: Record<string, { r: string; iconBg: string; iconText: string }> = {
  merge:    { r: "59,130,246",  iconBg: "bg-blue-500/15",    iconText: "text-blue-300"    },
  split:    { r: "139,92,246",  iconBg: "bg-violet-500/15",  iconText: "text-violet-300"  },
  convert:  { r: "99,102,241",  iconBg: "bg-indigo-500/15",  iconText: "text-indigo-300"  },
  secure:   { r: "16,185,129",  iconBg: "bg-emerald-500/15", iconText: "text-emerald-300" },
  compress: { r: "245,158,11",  iconBg: "bg-amber-500/15",   iconText: "text-amber-300"   },
  excel:    { r: "34,197,94",   iconBg: "bg-green-500/15",   iconText: "text-green-300"   },
  session:  { r: "6,182,212",   iconBg: "bg-cyan-500/15",    iconText: "text-cyan-300"    },
  ai:       { r: "217,70,239",  iconBg: "bg-fuchsia-500/15", iconText: "text-fuchsia-300" },
  ocr:      { r: "245,158,11",  iconBg: "bg-amber-500/15",   iconText: "text-amber-300"   },
  edit:     { r: "6,182,212",   iconBg: "bg-cyan-500/15",    iconText: "text-cyan-300"    },
};

function Features({ language }: { language: Language }) {
  const tr = language === "tr";
  const copy = useLandingCopy(language);

  return (
    <section data-cms-section="features" className="relative py-12 sm:py-20 px-5 sm:px-8 overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_60%_bottom,rgba(99,102,241,0.09)_0%,transparent_60%)]" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_20%_top,rgba(6,182,212,0.06)_0%,transparent_55%)]" />
      <div className="relative z-10 max-w-6xl mx-auto">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "0px 0px 240px 0px" }}
          transition={{ duration: 0.55 }}
          className="text-center mb-8 sm:mb-12"
        >
          <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-violet-500/10 border border-violet-500/20 text-violet-400 text-sm font-medium mb-6">
            ✦ {copy.features.kicker}
          </span>
          <h2
            className="nb-title-accent text-3xl sm:text-4xl md:text-5xl font-extrabold text-white max-w-3xl mx-auto"
            style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
          >
            {copy.features.title}
          </h2>
        </motion.div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-6">
          {copy.features.items.map((item, i) => {
            const col = FEAT_COLORS[item.icon] ?? FEAT_COLORS.merge;
            const isSession = item.icon === "session";
            return (
              <motion.div
                key={item.title}
                initial={{ opacity: 0, y: 28 }}
                whileInView={{ opacity: 1, y: 0 }}
                whileHover={{
                  y: -8,
                  boxShadow: `0 20px 50px rgba(${col.r},0.16), 0 0 0 1px rgba(${col.r},0.22)`,
                  transition: { duration: 0.22, ease: "easeOut" },
                }}
                viewport={{ once: true, margin: "0px 0px 240px 0px" }}
                transition={{ delay: i * 0.07, duration: 0.45 }}
                className="group relative flex flex-row items-start gap-3 p-4 sm:flex-col sm:gap-4 sm:p-6 lg:p-7 rounded-2xl border border-white/[0.07] bg-gradient-to-b from-white/[0.04] to-transparent cursor-default overflow-hidden"
              >
                {/* Top accent line on hover */}
                <div
                  className="absolute inset-x-0 top-0 h-[1.5px] opacity-0 group-hover:opacity-100 transition-opacity duration-300"
                  style={{ background: `linear-gradient(90deg, transparent, rgba(${col.r},0.85), transparent)` }}
                />
                {/* Radial glow from top */}
                <div
                  className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none"
                  style={{ background: `radial-gradient(ellipse at 50% -5%, rgba(${col.r},0.11), transparent 65%)` }}
                />
                {/* Shimmer sweep */}
                <div
                  className="absolute inset-0 -translate-x-full group-hover:translate-x-full transition-transform duration-700 pointer-events-none"
                  style={{ background: "linear-gradient(105deg, transparent 35%, rgba(255,255,255,0.045) 50%, transparent 65%)" }}
                />

                {isSession && (
                  <div className="absolute top-4 right-4 z-10">
                    <span className="text-[11px] font-bold text-cyan-400 bg-cyan-500/10 border border-cyan-500/20 px-2 py-0.5 rounded-full uppercase tracking-wider">
                      {tr ? "Özel" : "Exclusive"}
                    </span>
                  </div>
                )}

                {/* Icon with spring hover */}
                <motion.div
                  className={`relative w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0 ${col.iconBg}`}
                  whileHover={{ scale: 1.15, rotate: 8, transition: { type: "spring", stiffness: 350, damping: 10 } }}
                >
                  <div
                    className="absolute inset-0 rounded-xl opacity-0 group-hover:opacity-100 transition-opacity duration-300"
                    style={{ boxShadow: `0 0 18px rgba(${col.r},0.55)` }}
                  />
                  <LandingIcon kind={item.icon} className={`h-5 w-5 ${col.iconText} relative z-10`} />
                </motion.div>

                <div className="relative z-10">
                  <h3
                    className="text-white font-bold text-base mb-2 leading-snug"
                    style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
                  >
                    {item.title}
                  </h3>
                  <p className="text-gray-400 text-sm leading-relaxed group-hover:text-gray-300 transition-colors duration-300">
                    {item.benefit}
                  </p>
                </div>
              </motion.div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

// ─── How It Works ─────────────────────────────────────────────────────────────

function HowItWorks({ language }: { language: Language }) {
  const tr = language === "tr";
  const toolCount = useToolCount();

  const steps = tr
    ? [
        {
          icon: "⚙️", title: "Aracı Seç",
          desc: `${toolCount} profesyonel araç arasından seç. İşlem saniyeler içinde tamamlanır.`,
          r: "59,130,246", badge: "from-blue-600 to-indigo-600",
          iconGrad: "from-blue-500/20 to-indigo-600/20",
        },
        {
          icon: "⬆️", title: "PDF'ini Yükle",
          desc: "Sürükle-bırak ya da tıkla. Tarayıcıdan anında başla.",
          r: "139,92,246", badge: "from-violet-600 to-purple-600",
          iconGrad: "from-violet-500/20 to-purple-600/20",
        },
        {
          icon: "⬇️", title: "Sonucu İndir",
          desc: "Dosyan hazır. Güvenli, gizli bir şekilde indir.",
          r: "6,182,212", badge: "from-cyan-700 to-blue-700",
          iconGrad: "from-cyan-500/20 to-blue-600/20",
        },
      ]
    : [
        {
          icon: "⬆️", title: "Upload Your PDF",
          desc: "Drag & drop or click to upload. Start instantly from your browser.",
          r: "59,130,246", badge: "from-blue-600 to-indigo-600",
          iconGrad: "from-blue-500/20 to-indigo-600/20",
        },
        {
          icon: "⚙️", title: "Choose Your Tool",
          desc: `Select from ${toolCount} professional tools. Processing completes in seconds.`,
          r: "139,92,246", badge: "from-violet-600 to-purple-600",
          iconGrad: "from-violet-500/20 to-purple-600/20",
        },
        {
          icon: "⬇️", title: "Download Result",
          desc: "Your file is ready instantly. Download it securely and privately.",
          r: "6,182,212", badge: "from-cyan-700 to-blue-700",
          iconGrad: "from-cyan-500/20 to-blue-600/20",
        },
      ];

  return (
    <section className="relative py-12 sm:py-20 px-5 sm:px-8 overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(59,130,246,0.05)_0%,transparent_65%)]" />
      <div className="max-w-5xl mx-auto">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "0px 0px 240px 0px" }}
          transition={{ duration: 0.55 }}
          className="text-center mb-10 sm:mb-12"
        >
          <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 text-sm font-medium mb-6">
            ✦ {tr ? "Nasıl Çalışır?" : "How It Works"}
          </span>
          <h2
            className="nb-title-accent text-3xl sm:text-4xl md:text-5xl font-extrabold text-white"
            style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
          >
            {tr ? "3 Adımda Tamamla" : "As Simple as 1-2-3"}
          </h2>
        </motion.div>

        <div className="grid md:grid-cols-3 gap-6 relative">
          {/* Glowing gradient connector */}
          <div className="hidden md:block absolute top-[52px] left-[calc(33%+20px)] right-[calc(33%+20px)] h-px" aria-hidden="true">
            <div className="h-full bg-gradient-to-r from-blue-500/35 via-violet-500/35 to-cyan-500/35" />
            <div className="absolute inset-0 blur-sm bg-gradient-to-r from-blue-500/30 via-violet-500/30 to-cyan-500/30" />
          </div>

          {steps.map((step, i) => (
            <motion.div
              key={step.title}
              initial={{ opacity: 0, y: 28 }}
              whileInView={{ opacity: 1, y: 0 }}
              whileHover={{
                y: -10,
                boxShadow: `0 24px 60px rgba(${step.r},0.2), 0 0 0 1px rgba(${step.r},0.2)`,
                transition: { duration: 0.22, ease: "easeOut" },
              }}
              viewport={{ once: true, margin: "0px 0px 240px 0px" }}
              transition={{ delay: i * 0.15, duration: 0.5 }}
              className="group relative flex flex-col items-center text-center p-7 pt-16 rounded-2xl border border-white/[0.07] bg-gradient-to-b from-white/[0.05] to-transparent backdrop-blur-sm cursor-default overflow-visible"
            >
              {/* Top accent line */}
              <div
                className="absolute inset-x-0 top-0 h-[2px] opacity-0 group-hover:opacity-100 transition-opacity duration-300"
                style={{ background: `linear-gradient(90deg, transparent, rgba(${step.r},1), transparent)` }}
              />
              {/* Background radial glow */}
              <div
                className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-500 pointer-events-none"
                style={{ background: `radial-gradient(ellipse at 50% 0%, rgba(${step.r},0.13), transparent 60%)` }}
              />
              {/* Shimmer */}
              <div
                className="absolute inset-0 -translate-x-full group-hover:translate-x-full transition-transform duration-700 pointer-events-none"
                style={{ background: "linear-gradient(105deg, transparent 35%, rgba(255,255,255,0.04) 50%, transparent 65%)" }}
              />

              {/* Step number badge */}
              <motion.div
                className={`absolute -top-5 right-4 rounded-full bg-gradient-to-br ${step.badge} flex items-center justify-center text-white font-bold z-10`}
                style={{ width: '40px', height: '40px', fontSize: '16px', lineHeight: '1', boxShadow: `0 0 10px rgba(${step.r},0.35)` }}
                whileHover={{ scale: 1.25, boxShadow: `0 0 20px rgba(${step.r},0.7)`, transition: { type: "spring", stiffness: 400, damping: 10 } }}
              >
                {i + 1}
              </motion.div>

              {/* Icon container */}
              <motion.div
                className={`w-16 h-16 rounded-2xl bg-gradient-to-br ${step.iconGrad} border border-white/10 flex items-center justify-center text-3xl mb-5 relative`}
                whileHover={{ scale: 1.12, rotate: -6, boxShadow: `0 0 28px rgba(${step.r},0.38)`, transition: { type: "spring", stiffness: 300, damping: 12 } }}
              >
                {step.icon}
              </motion.div>

              <h3
                className="text-lg font-bold text-white mb-2 relative z-10"
                style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
              >
                {step.title}
              </h3>
              <p className="text-sm text-gray-400 leading-relaxed relative z-10 group-hover:text-gray-300 transition-colors duration-300">
                {step.desc}
              </p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}

// ─── Testimonials ─────────────────────────────────────────────────────────────

const TESTIMONIALS = (tr: boolean) => [
  {
    name: tr ? "Ahmet Yılmaz" : "Alex Carter",
    role: tr
      ? "İhale Uzmanı, İnşaat A.Ş."
      : "Procurement Specialist, BuildCorp",
    initials: tr ? "AY" : "AC",
    color: "from-blue-600 to-indigo-600",
    quote: tr
      ? "İhale dosyalarını birleştirmek için kullandığımız en hızlı araç. Formatlamayı bozmadan anında PDF oluşturuyor."
      : "The fastest PDF merge tool we've used. Combines tender documents without breaking formatting — instant output.",
  },
  {
    name: tr ? "Neslihan Kaya" : "Sara Mitchell",
    role: tr ? "Muhasebe Müdürü, FinansLtd." : "Finance Manager, FinGroup Ltd.",
    initials: tr ? "FK" : "SM",
    color: "from-violet-600 to-purple-700",
    quote: tr
      ? "Excel tablolarını PDF'e çevirmek artık 10 kat hızlı. Biçimlendirme bozulmadan çalışıyor."
      : "Converting Excel reports to PDF is 10× faster now. Tables stay intact, formatting never breaks.",
    highlight: true,
  },
  {
    name: tr ? "Murat Demir" : "James Liu",
    role: tr
      ? "Operasyon Yöneticisi, LojistikPro"
      : "Operations Manager, LogiFlow",
    initials: tr ? "MD" : "JL",
    color: "from-cyan-600 to-blue-700",
    quote: tr
      ? "Web uygulaması tarayıcıdan anında açılıyor; ekiplerimiz kurulum yapmadan her yerden erişiyor. İş akışımız için çok kritik."
      : "The web app opens instantly in any browser — our teams access it anywhere with zero installation. Critical for our workflow.",
  },
  {
    name: tr ? "Zeynep Şahin" : "Emily Ross",
    role: tr ? "Hukuk Asistanı, Hukuk Bürosu" : "Legal Assistant, LexFirm LLP",
    initials: tr ? "ZŞ" : "ER",
    color: "from-indigo-600 to-violet-600",
    quote: tr
      ? "Toplu PDF sıkıştırma özelliği harika. 200 dosyayı dakikalar içinde işledi, kalite mükemmel."
      : "Batch compression is excellent. Processed 200 court filings in minutes while preserving quality.",
  },
  {
    name: tr ? "Emre Çelik" : "Daniel Park",
    role: tr ? "IT Yöneticisi, TechFirm" : "IT Manager, TechStart Inc.",
    initials: tr ? "EÇ" : "DP",
    color: "from-emerald-600 to-cyan-700",
    quote: tr
      ? "Şifreleme ve filigran özellikleri son derece güvenilir. Kurumsal kullanım için biçilmiş kaftan."
      : "The encryption and watermark features are rock-solid. Perfect for corporate document security workflows.",
    highlight: true,
  },
  {
    name: tr ? "Selin Arslan" : "Olivia Bennett",
    role: tr ? "Proje Koordinatörü, AgencyX" : "Project Coordinator, AgencyX",
    initials: tr ? "SA" : "OB",
    color: "from-rose-600 to-pink-700",
    quote: tr
      ? "Müşteri sunumlarını PDF'e çevirip birleştirmek hiç bu kadar kolay olmamıştı. Kesinlikle tavsiye ederim."
      : "Turning client presentations into polished PDFs has never been easier. Highly recommended.",
  },
];

function Testimonials({ language }: { language: Language }) {
  const tr = language === "tr";
  const testimonials = TESTIMONIALS(tr);

  return (
    <section className="relative py-12 sm:py-20 px-5 sm:px-8 overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,rgba(99,102,241,0.06)_0%,transparent_55%)]" />
      <div className="relative z-10 max-w-6xl mx-auto">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "0px 0px 240px 0px" }}
          className="text-center mb-14"
        >
          <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 text-sm font-medium mb-6">
            ★ {tr ? "Kullanıcı Yorumları" : "Testimonials"}
          </span>
          <h2
            className="nb-title-accent text-3xl sm:text-4xl font-extrabold text-white"
            style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
          >
            {tr
              ? "Gerçek Kullanıcılar, Gerçek Sonuçlar"
              : "Real Users, Real Results"}
          </h2>
        </motion.div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {testimonials.map((t, i) => (
            <motion.div
              key={t.name}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "0px 0px 240px 0px" }}
              transition={{ delay: i * 0.07, duration: 0.45 }}
              className={`flex flex-col p-6 rounded-2xl border transition-all ${
                t.highlight
                  ? "border-blue-500/30 bg-gradient-to-b from-blue-950/40 to-slate-950/40 shadow-lg shadow-blue-500/5"
                  : "border-white/[0.07] bg-white/[0.03] hover:border-white/[0.12] hover:bg-white/[0.05]"
              }`}
            >
              {/* Stars */}
              <div className="flex gap-0.5 mb-4">
                {"★★★★★".split("").map((s, k) => (
                  <span key={k} className="text-amber-400 text-sm">
                    {s}
                  </span>
                ))}
              </div>
              <p className="text-gray-300 text-sm leading-relaxed flex-1 mb-5">
                "{t.quote}"
              </p>
              <div className="flex items-center gap-3">
                <div
                  className={`w-9 h-9 rounded-full bg-gradient-to-br ${t.color} flex items-center justify-center text-xs font-bold text-white shrink-0`}
                >
                  {t.initials}
                </div>
                <div>
                  <p className="text-white text-sm font-semibold">{t.name}</p>
                  <p className="text-gray-400 text-xs">{t.role}</p>
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}

// ─── FAQ ─────────────────────────────────────────────────────────────────────

function Faq({ language }: { language: Language }) {
  const tr = language === "tr";
  const copy = useLandingCopy(language);
  const [open, setOpen] = useState<number | null>(null);

  const items = copy.faq?.length
    ? copy.faq
    : tr
      ? [
          {
            question: "PDF'lerimi yüklediğimde verilerim güvende mi?",
            answer:
              "Evet. Yüklenen dosyalar şifreli bağlantı üzerinden iletilir işlem biter bitmez silinir; çıktı dosyası en fazla 24 saat saklanır. Birleştir, böl, döndür gibi 40'tan fazla araç ise dosyanı hiç yüklemeden tarayıcında çalışır.",
          },
          {
            question: "Masaüstü uygulaması çevrimdışı çalışacak mı?",
            answer:
              "Yakında geliyor. Windows masaüstü uygulaması internet bağlantısı olmadan da tam işlevsellikle çalışacak.",
          },
          {
            question: "Dosyalarım sunucularda ne kadar süre saklanıyor?",
            answer:
              "Sunucuda işlenen dosyalar işlem biter bitmez silinir; çıktı dosyası indirebilmen için en fazla 24 saat saklanır. Cihazda çalışan araçlarda dosya sunucuya hiç gitmez.",
          },
          {
            question: "Planımı istediğim zaman değiştirebilir miyim?",
            answer:
              "Evet. Abonelik kendiliğinden yenilenmez; yenilemeyi siz onaylarsınız. Kredi paketleri tek seferlik alımdır.",
          },
          {
            question: "Dosya boyutu sınırı var mı?",
            answer:
              fillPlanTokens("Web uygulamasında dosya boyutu planına göre {file.FREE} (ücretsiz) ile {file.BUSINESS} (İşletme) arasındadır. Yakında çıkacak masaüstü uygulamasında pratik limit çok daha yüksek olacaktır.", "tr"),
          },
          {
            question: "Ücretsiz deneme sunuyor musunuz?",
            answer:
              "Süreli deneme yok, ama ücretsiz plan var: kayıt olmadan birçok aracı kullanabilir, ücretsiz hesapla günlük işlem hakkı kazanırsınız. Ödeme yapmadan platformu keşfedin.",
          },
        ]
      : [
          {
            question: "Is my data secure when I upload PDFs?",
            answer:
              "Yes. Files are transferred over encrypted connections and deleted as soon as processing ends; output files are kept for 24 hours at most. More than 40 tools, such as merge, split and rotate, run in your browser without uploading your file at all.",
          },
          {
            question: "Will the desktop app work offline?",
            answer:
              "Coming soon. The Windows desktop app will work fully offline with no internet connection required.",
          },
          {
            question: "How long are my files stored on your servers?",
            answer:
              "Files processed on our server are deleted as soon as processing ends; output files are kept for up to 24 hours so you can download them. On-device tools never send your file to a server.",
          },
          {
            question: "Can I switch plans at any time?",
            answer:
              "Yes. Subscriptions do not renew automatically; you confirm each renewal. Credit packs are one-time purchases.",
          },
          {
            question: "Is there a file size limit?",
            answer:
              fillPlanTokens("In the web app the file size limit depends on your plan, from {file.FREE} (free) to {file.BUSINESS} (Business). The upcoming Windows desktop app will handle much larger files locally.", "en"),
          },
          {
            question: "Do you offer a free trial?",
            answer:
              "There is no timed trial, but there is a free plan: use many tools without signing up, and a free account adds a daily operation allowance. Explore the platform before paying anything.",
          },
        ];

  return (
    <section id="faq" data-cms-section="faq" className="relative py-12 sm:py-16 px-5 sm:px-8">
      <div className="max-w-3xl mx-auto">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "0px 0px 240px 0px" }}
          className="text-center mb-12"
        >
          <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/5 border border-white/10 text-gray-400 text-sm font-medium mb-6">
            ? {tr ? "Sık Sorulan Sorular" : "FAQ"}
          </span>
          <h2
            className="nb-title-accent text-3xl sm:text-4xl font-extrabold text-white"
            style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
          >
            {tr ? "Merak Ettikleriniz" : "Common Questions"}
          </h2>
        </motion.div>

        <div className="divide-y divide-white/[0.06]">
          {items.map((item, i) => (
            <Fragment key={i}>
            {(item as { group?: string }).group === "pricing" &&
              (items[i - 1] as { group?: string } | undefined)?.group !== "pricing" && (
                <h3 className="pt-10 pb-2 text-sm font-semibold uppercase tracking-wider text-gray-400">
                  {tr ? "Ödeme ve planlar" : "Billing & plans"}
                </h3>
              )}
            <motion.div
              initial={{ opacity: 0 }}
              whileInView={{ opacity: 1 }}
              viewport={{ once: true, margin: "0px 0px 240px 0px" }}
              transition={{ delay: i * 0.05 }}
            >
              <button
                onClick={() => setOpen(open === i ? null : i)}
                className="w-full flex items-center justify-between gap-4 py-5 text-left group"
                aria-expanded={open === i}
              >
                <span
                  className={`text-sm sm:text-base font-semibold transition-colors ${open === i ? "text-white" : "text-gray-300 group-hover:text-white"}`}
                >
                  {item.question}
                </span>
                <span
                  className={`flex-shrink-0 w-6 h-6 rounded-full border flex items-center justify-center text-sm transition-all ${open === i ? "border-blue-500/40 text-blue-400 rotate-45" : "border-white/15 text-gray-400 group-hover:border-white/25"}`}
                  aria-hidden="true"
                >
                  +
                </span>
              </button>
              <AnimatePresence initial={false}>
                {open === i && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{
                      height: "auto",
                      opacity: 1,
                      transition: {
                        duration: 0.3,
                        ease: [0.22, 1, 0.36, 1] as const,
                      },
                    }}
                    exit={{
                      height: 0,
                      opacity: 0,
                      transition: { duration: 0.22 },
                    }}
                    className="overflow-hidden"
                  >
                    <p className="pb-5 text-sm text-gray-400 leading-relaxed">
                      {item.answer}
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
            </Fragment>
          ))}
        </div>
      </div>
    </section>
  );
}

// ─── Final CTA ────────────────────────────────────────────────────────────────

function FinalCta({
  language,
  onUseWebApp,
  onRegister,
  isAuthenticated,
  windowsDownloadUrl,
  media = "pdf",
}: {
  language: Language;
  onUseWebApp: () => void;
  onRegister: () => void;
  isAuthenticated: boolean;
  windowsDownloadUrl: string;
  media?: HeroMedia;
}) {
  const tr = language === "tr";
  const copy = useLandingCopy(language);
  const toolCount = useToolCount();
  const freeCount = useGuestToolCount();
  // Video sayfası henüz araç taşımıyor; PDF'e özgü çağrı metni orada yanlış olurdu.
  if (media === "video") return null;
  const isPhoto = media === "photo";

  return (
    <section data-cms-section="finalCta" className="relative py-12 sm:py-16 overflow-hidden">
      <div className="absolute inset-0 bg-gradient-to-r from-blue-950/50 via-indigo-950/50 to-violet-950/50 border-y border-white/[0.06]" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(99,102,241,0.12)_0%,transparent_65%)]" />
      <div className="relative z-10 max-w-4xl mx-auto px-5 sm:px-8 text-center">
        <motion.div
          initial={{ opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "0px 0px 240px 0px" }}
          transition={{ duration: 0.55 }}
        >
          <h2
            className="nb-title-accent text-4xl sm:text-5xl font-black text-white mb-4"
            style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
          >
            {isPhoto
              ? tr ? "Fotoğrafınızı şimdi hazırlayın." : "Prepare your photo now."
              : copy.finalCta.title}
          </h2>
          <p className="text-gray-400 text-lg mb-10 max-w-2xl mx-auto">
            {isPhoto
              ? tr
                ? "Kurala göre kırpın, ölçüyü ve dosya boyutunu ayarlayın. Kurulum yok; fotoğrafınız tarayıcınızdan çıkmaz."
                : "Crop to the rule and set the size and file size. No install; your photo stays in your browser."
              : fillToolCount(copy.finalCta.description, toolCount, freeCount)}
          </p>
          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <motion.button
              onClick={isPhoto ? () => window.scrollTo({ top: 0, behavior: "smooth" }) : onUseWebApp}
              whileHover={{ y: -4, boxShadow: "0 20px 55px rgba(59,130,246,0.55), 0 0 0 1px rgba(99,102,241,0.3)" }}
              whileTap={{ scale: 0.97, y: 0 }}
              transition={{ type: "spring", stiffness: 380, damping: 18 }}
              className="px-8 py-4 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-semibold hover:from-blue-500 hover:to-indigo-500 shadow-2xl shadow-blue-500/30 transition-colors"
            >
              {isPhoto ? (tr ? "Fotoğrafımı hazırla" : "Prepare my photo") : copy.finalCta.primaryCta}
            </motion.button>
            {/* Ikinci dugme: eskiden tiklanamayan "Masaustu - Cok Yakinda"
                rozetiydi. Calismayan bir dugme sayfanin sonunda guven kirar;
                yerine gercekten ise yarayan ucretsiz kayit cagrisi kondu. */}
            {!isAuthenticated && (
              <motion.button
                onClick={onRegister}
                whileHover={{ y: -4 }}
                whileTap={{ scale: 0.97, y: 0 }}
                transition={{ type: "spring", stiffness: 380, damping: 18 }}
                className="px-8 py-4 rounded-xl border border-white/20 bg-white/[0.05] text-white font-semibold transition-colors hover:border-white/35 hover:bg-white/[0.09]"
              >
                {copy.finalCta.secondaryCta}
              </motion.button>
            )}
          </div>
        </motion.div>
      </div>
    </section>
  );
}

// ─── LandingPage (main export) ────────────────────────────────────────────────

export function LandingPage({
  media = "pdf",
  onMediaChange,
  language,
  onLanguageChange,
  onUseWebApp,
  onOpenTool,
  isAuthenticated,
  authGreeting,
  onLogin,
  onRegister,
  onOpenTerms,
  onOpenPrivacy,
  onOpenKvkk,
  onOpenAbout,
  onContactClick,
  organizationName = "PDF Platform",
  onSelectPlan,
  accessToken,
  onUpgrade,
  onScannerUpgrade,
  onScannerLogin,
  aiAllowed,
}: LandingPageProps) {
  useWowLayer();
  const { cms: cmsContent } = useSettings();
  const windowsDownloadUrl = getWindowsDownloadUrlFromCms(cmsContent);

  // Google Fonts inject
  useEffect(() => {
  }, []);

  // /pricing (ve /en/pricing) doğrudan açılınca fiyat bölümüne kaydır — aksi halde
  // landing'in tepesi (anasayfa) görünüyordu. Layout otursun diye kısa retry.
  //
  // AYNI SORUN #pricing / #faq / #contact HASH'LERİNDE DE VAR — tarayıcının
  // yerleşik "sayfa yüklenince #id'ye kaydır" davranışı, React içeriği henüz
  // DOM'a yazmadan bir kere denenip vazgeçiyor. Canlıda ölçüldü: pazarlama
  // e-postalarındaki "https://pdfplatform.app/#pricing" gibi bağlantılar bazen
  // çalışıyor bazen kullanıcıyı sayfanın en tepesinde bırakıyordu (yükleme
  // hızına göre şansa bağlıydı). Aynı retry deseni buraya da uygulanıyor.
  // #contact özel: kaydırılacak bir bölüm değil, iletişim FORMUNU açar.
  useEffect(() => {
    const p = window.location.pathname.replace(/\/+$/, "");
    const hash = window.location.hash.replace("#", "");

    if (hash === "contact") {
      let tries = 0;
      const tick = () => {
        if (typeof onContactClick === "function") {
          onContactClick();
          return;
        }
        if (tries++ < 25) window.setTimeout(tick, 120);
      };
      const t = window.setTimeout(tick, 120);
      return () => window.clearTimeout(t);
    }

    const targetId = p === "/pricing" || p === "/en/pricing" ? "pricing" : hash === "pricing" || hash === "faq" ? hash : null;
    if (!targetId) return;
    let tries = 0;
    const tick = () => {
      const el = document.getElementById(targetId);
      if (el) {
        el.scrollIntoView({ behavior: "auto", block: "start" });
        return;
      }
      if (tries++ < 25) window.setTimeout(tick, 120);
    };
    const t = window.setTimeout(tick, 120);
    return () => window.clearTimeout(t);
    // Yalnız ilk yüklemede (mount) çalışsın diye kasıtlı []; onContactClick
    // referansı zaman içinde değişse bile bu efekt yeniden tetiklenmemeli.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <MotionConfig reducedMotion="user">
    <div className="relative isolate min-h-dvh text-white antialiased">
      {/* Aurora katmani sayfanin ust kismina tutturulur; isolate sayesinde -z-10
          icerigin altinda kalir, govdenin arka planiyla oynamak gerekmez. */}
      <HeroBackground />
      <PromoStrip language={language} />
      <PromoSpacer />
      <Navbar
        language={language}
        onLanguageChange={onLanguageChange}
        isAuthenticated={isAuthenticated}
        authGreeting={authGreeting}
        onLogin={onLogin}
        onRegister={onRegister}
        onUseWebApp={onUseWebApp}
        windowsDownloadUrl={windowsDownloadUrl}
      />

      <main>
        <Hero
          language={language}
          media={media}
          onMediaChange={onMediaChange}
          onContactClick={onContactClick}
          onUseWebApp={onUseWebApp}
          onOpenTool={onOpenTool}
          onRegister={onRegister}
          onLogin={onLogin}
          accessToken={accessToken ?? null}
          onUpgrade={onUpgrade ?? onRegister}
          onScannerUpgrade={onScannerUpgrade}
          onScannerLogin={onScannerLogin}
          aiAllowed={aiAllowed}
          windowsDownloadUrl={windowsDownloadUrl}
        />
        <motion.div
          key={media}
          initial={{ opacity: 0, y: 36 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
        >
        {media === "photo" ? (
          <PhotoSections language={language} />
        ) : media === "video" ? (
          <VideoSections language={language} />
        ) : (
          <>
        {/* TOOL-FIRST: araçlar hemen hero'nun altında — ziyaretçi siteyi açar
            açmaz ücretsiz araçlara tıklayıp (login'siz) kullanabilir. */}
        <PdfToolsSection
          language={language}
          onUseWebApp={onUseWebApp}
          onOpenTool={onOpenTool}
          isAuthenticated={isAuthenticated}
          onRegister={onRegister}
        />
        <MediaHubStrip language={language} onMediaChange={onMediaChange} />
        <StatsBar language={language} />
        <ProductGallery language={language} onUseWebApp={onUseWebApp} />
        <Features language={language} />
        <HowItWorks language={language} />
        <PricingSection
          language={language}
          onUseWebApp={onUseWebApp}
          onSelectPlan={onSelectPlan}
          onNotify={onContactClick}
        />
        {/* Testimonials: GERÇEK kullanıcı yorumu olmadığı için gösterilmiyor —
            uydurma referans dürüstlük + yasal (sahte endorsement) + Google E-E-A-T
            açısından riskli. Gerçek yorumlar toplanınca <Testimonials /> geri eklenir. */}
        <Faq language={language} />
          </>
        )}
        </motion.div>
        <FinalCta
          language={language}
          onUseWebApp={onUseWebApp}
          onRegister={onRegister}
          isAuthenticated={isAuthenticated}
          windowsDownloadUrl={windowsDownloadUrl}
          media={media}
        />
      </main>

      <SiteFooter
        language={language}
        onOpenTerms={onOpenTerms}
        onOpenPrivacy={onOpenPrivacy}
        onOpenKvkk={onOpenKvkk}
        onUseWebApp={onUseWebApp}
        onOpenAbout={onOpenAbout}
        onContact={onContactClick}
        media={media}
      />
    </div>
    </MotionConfig>
  );
}
