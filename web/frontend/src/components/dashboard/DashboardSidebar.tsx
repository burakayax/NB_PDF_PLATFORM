import { ACCOUNT_PANEL_TITLES } from "../../lib/accountPaths";
import { FlowsButton } from "../chain/ChainBar";
import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import type { MouseEvent as ReactMouseEvent } from "react";
import { ChevronLeft, ChevronRight, Crop, Eraser, FilePen, FileSearch, FileType2, FileUser, Hash, Highlighter, ImageDown, LayoutGrid, ListTree, Pencil, PenLine, QrCode, Scale, Scaling, ScanFace, ScanLine, Scissors, Search, Send, Sparkles, TextCursorInput, X, IdCard } from "lucide-react";
import type { FeatureKey } from "../../api/subscription";
import type { UserBalance } from "../../api/entitlement";
import type { Language } from "../../i18n/landing";
import {
  SIDEBAR_TOOL_ORDER,
  groupToolsByCategory,
  sidebarToolLabel,
  toolCategoryLabel,
  ws,
  type ToolCategoryId,
} from "../../i18n/workspace";
import { SidebarToolGlyph } from "./sidebarToolLucide";
import { useFavoriteTools } from "../../hooks/useFavoriteTools";
import { matchesSearch, normalizeSearch } from "../../lib/toolSearch";
import { TOOLS as TOOL_CATALOG } from "../../lib/toolCatalog";
import { MediaSwitch, PhotoToolsNav, type WorkspaceMedia } from "./WorkspaceMediaNav";

/** Araç satırının sağındaki favori (yıldız) düğmesi. Buton-içinde-buton olmaması için span. */
export function FavoriteStar({
  active,
  label,
  onToggle,
  alwaysVisible = false,
}: {
  active: boolean;
  label: string;
  onToggle: () => void;
  /** Mobilde hover olmadığı için yıldız her zaman görünür olmalı. */
  alwaysVisible?: boolean;
}) {
  return (
    <span
      role="button"
      tabIndex={0}
      aria-label={active ? `${label} favorilerden çıkar` : `${label} favorilere ekle`}
      aria-pressed={active}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          onToggle();
        }
      }}
      className={`nb-transition flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${
        active
          ? "text-amber-300 hover:text-amber-200"
          : alwaysVisible
            ? "text-slate-400/80 hover:text-amber-300"
            : "text-nb-muted/50 opacity-0 hover:text-amber-300 group-hover:opacity-100"
      }`}
    >
      <svg className="h-4 w-4" viewBox="0 0 24 24" fill={active ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.75} aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" d="M11.48 3.5a.56.56 0 011.04 0l2.06 4.18 4.61.67c.46.07.64.63.31.95l-3.34 3.25.79 4.59c.08.45-.4.8-.81.59L12 16.35l-4.13 2.17c-.41.21-.89-.14-.81-.59l.79-4.59-3.34-3.25c-.33-.32-.15-.88.31-.95l4.61-.67L11.48 3.5z" />
      </svg>
    </span>
  );
}

/** Kategori başına vurgu paleti — mobil araç gezgini bölüm başlıklarında kullanılır. */
const CATEGORY_ACCENT: Record<
  ToolCategoryId | "other" | "favorites" | "ai",
  { dot: string; text: string; ring: string; glow: string }
> = {
  ai: {
    dot: "bg-fuchsia-400",
    text: "text-fuchsia-300",
    ring: "ring-fuchsia-400/30",
    glow: "shadow-[0_0_18px_-6px_rgba(232,121,249,0.6)]",
  },
  favorites: {
    dot: "bg-amber-400",
    text: "text-amber-300",
    ring: "ring-amber-400/30",
    glow: "shadow-[0_0_18px_-6px_rgba(251,191,36,0.55)]",
  },
  organize: {
    dot: "bg-sky-400",
    text: "text-sky-300",
    ring: "ring-sky-400/30",
    glow: "shadow-[0_0_18px_-6px_rgba(56,189,248,0.55)]",
  },
  convert: {
    dot: "bg-violet-400",
    text: "text-violet-300",
    ring: "ring-violet-400/30",
    glow: "shadow-[0_0_18px_-6px_rgba(167,139,250,0.55)]",
  },
  optimize: {
    dot: "bg-emerald-400",
    text: "text-emerald-300",
    ring: "ring-emerald-400/30",
    glow: "shadow-[0_0_18px_-6px_rgba(52,211,153,0.55)]",
  },
  annotate: {
    dot: "bg-amber-400",
    text: "text-amber-300",
    ring: "ring-amber-400/30",
    glow: "shadow-[0_0_18px_-6px_rgba(251,191,36,0.55)]",
  },
  secure: {
    dot: "bg-rose-400",
    text: "text-rose-300",
    ring: "ring-rose-400/30",
    glow: "shadow-[0_0_18px_-6px_rgba(251,113,133,0.55)]",
  },
  other: {
    dot: "bg-slate-400",
    text: "text-slate-300",
    ring: "ring-slate-400/30",
    glow: "shadow-[0_0_18px_-6px_rgba(148,163,184,0.5)]",
  },
};

/** AI araç modları — FeatureKey DEĞİL; kendi modal'ını açar (onOpenAi). */
export type AiToolMode = "summarize" | "chat" | "extract" | "translate" | "batch" | "compare" | "redact" | "contract" | "photo" | "quiz";
const AI_TOOLS: { mode: AiToolMode; tr: string; en: string }[] = [
  { mode: "summarize", tr: "PDF Özetle", en: "Summarize PDF" },
  { mode: "chat", tr: "PDF ile Sohbet", en: "Chat with PDF" },
  { mode: "extract", tr: "PDF Veri Çıkar", en: "Extract Data" },
  { mode: "translate", tr: "PDF Çeviri", en: "Translate PDF" },
  { mode: "quiz", tr: "Soru / Test Oluştur", en: "Quiz Maker" },
  { mode: "compare", tr: "PDF Karşılaştır", en: "Compare PDFs" },
  { mode: "contract", tr: "Sözleşme Denetçisi", en: "Contract Auditor" },
  { mode: "photo", tr: "AI Fotoğraf Stüdyosu", en: "AI Photo Studio" },
  { mode: "redact", tr: "Hassas Veri Gizle", en: "Redact PDF" },
  { mode: "batch", tr: "AI Toplu İşlem", en: "AI Batch" },
];

/** PDF Düzenle (cihazda editör) favorilerde bu sabit id ile tutulur — FeatureKey değil. */
const EDITOR_FAV_ID = "edit-pdf";
/** PDF İmzala (cihazda imza) favorilerde bu sabit id ile tutulur — FeatureKey değil. */
const SIGN_FAV_ID = "sign-pdf";
/** PDF Yorumla (cihazda işaretleme) favorilerde bu sabit id ile tutulur — FeatureKey değil. */
const ANNOTATE_FAV_ID = "annotate-pdf";
/** Belge Tara favorilerde bu sabit id ile tutulur — FeatureKey değil. */
const SCAN_FAV_ID = "scan-doc";
/** AI araçları favorilerde `ai:<mode>` id'siyle tutulur — FeatureKey değil. */
const aiFavId = (mode: AiToolMode) => `ai:${mode}`;

/** FeatureKey olmayan, kendi paneliyle açılan araçlar — favori yıldızı + kategori yerleşimi tek yerden. */
type CustomToolKey = "docwriter" | "snip" | "compress-image" | "resize-image" | "application-photo-maker" | "cv" | "udf" | "idcard" | "tts" | "headerfooter" | "tiff" | "docconv" | "searchable" | "formfill" | "metadata" | "layout" | "signrequest" | "qr" | "toc";
const CUSTOM_TOOLS: {
  key: CustomToolKey;
  favId: string;
  group: ToolCategoryId;
  tr: string;
  en: string;
  Icon: typeof Scissors;
  iconClass: string;
}[] = [
  { key: "snip", favId: "snip-pdf", group: "convert", tr: "PDF'ten Kesit Al", en: "Snip to Image", Icon: Scissors, iconClass: "text-cyan-300" },
  { key: "udf", favId: "udf-pdf", group: "convert", tr: "UDF / UYAP Araçları", en: "UDF / UYAP Tools", Icon: Scale, iconClass: "text-cyan-300" },
  { key: "idcard", favId: "idcard-sheet", group: "organize", tr: "Kimlik Ön–Arka Tek Sayfa", en: "ID Front+Back on One Page", Icon: IdCard, iconClass: "text-cyan-300" },
  { key: "docconv", favId: "doc-convert", group: "convert", tr: "Ek Dönüştürmeler (TXT, EPUB, Markdown…)", en: "More Conversions (TXT, EPUB, Markdown…)", Icon: FileType2, iconClass: "text-cyan-300" },
  { key: "tiff", favId: "tiff-to-pdf", group: "convert", tr: "TIFF'ten PDF'e", en: "TIFF to PDF", Icon: FileType2, iconClass: "text-cyan-300" },
  { key: "headerfooter", favId: "pdf-ust-alt-bilgi", group: "organize", tr: "Üst / Alt Bilgi Ekle", en: "Add Header / Footer", Icon: Hash, iconClass: "text-cyan-300" },
  { key: "tts", favId: "pdf-sesli-oku", group: "convert", tr: "Sesli Okuma", en: "Read Aloud", Icon: Scale, iconClass: "text-cyan-300" },
  { key: "compress-image", favId: "compress-image", group: "optimize", tr: "Fotoğraf Sıkıştır", en: "Compress Photo", Icon: ImageDown, iconClass: "text-cyan-300" },
  { key: "resize-image", favId: "resize-image", group: "optimize", tr: "Fotoğraf Boyutlandır", en: "Resize Photo", Icon: Scaling, iconClass: "text-cyan-300" },
  { key: "application-photo-maker", favId: "application-photo-maker", group: "optimize", tr: "Başvuru Fotoğrafı Hazırla", en: "Application Photo Maker", Icon: ScanFace, iconClass: "text-teal-300" },
  { key: "searchable", favId: "searchable-pdf", group: "convert", tr: "Aranabilir PDF", en: "Searchable PDF", Icon: FileSearch, iconClass: "text-cyan-300" },
  { key: "docwriter", favId: "yazi-editoru", group: "organize", tr: "PDF Oluştur", en: "Create PDF", Icon: FilePen, iconClass: "text-violet-300" },
  { key: "cv", favId: "cv-maker", group: "organize", tr: "CV Oluştur", en: "CV Maker", Icon: FileUser, iconClass: "text-sky-300" },
  { key: "layout", favId: "page-layout", group: "organize", tr: "Sayfa Düzeni", en: "Page Layout", Icon: LayoutGrid, iconClass: "text-cyan-300" },
  { key: "formfill", favId: "form-fill", group: "annotate", tr: "Form Doldur", en: "Fill Form", Icon: TextCursorInput, iconClass: "text-cyan-300" },
  { key: "signrequest", favId: "sign-request", group: "annotate", tr: "İmza İste", en: "Request Signature", Icon: Send, iconClass: "text-cyan-300" },
  { key: "metadata", favId: "metadata-clean", group: "secure", tr: "Gizli Bilgi Temizle", en: "Clean Metadata", Icon: Eraser, iconClass: "text-cyan-300" },
  { key: "qr", favId: "pdf-qr-ekle", group: "annotate", tr: "PDF'ye QR Kod Ekle", en: "Add QR Code to PDF", Icon: QrCode, iconClass: "text-cyan-300" },
  { key: "toc", favId: "pdf-birlestir-icindekiler", group: "organize", tr: "Birleştir + İçindekiler", en: "Merge + Table of Contents", Icon: ListTree, iconClass: "text-cyan-300" },
];

export type SidebarToolId = FeatureKey | "subscription";

type DashboardSidebarProps = {
  active: SidebarToolId;
  onSelect: (id: SidebarToolId) => void;
  language: Language;
  lockedFeatures: Set<FeatureKey>;
  /** Credit balance from `/api/entitlement/balance`. */
  userBalance?: UserBalance | null;
  userRole?: string;
  enabledToolIds?: FeatureKey[];
  resolveToolLabel?: (id: FeatureKey) => string;
  /** Limitsiz Pro — bottom badge only; no purchase chrome in sidebar. */
  limitsizProActive?: boolean;
  onAdminClick?: () => void;
  accessToken?: string | null;
  onUpgrade?: () => void;
  currentPlan?: string;
  isTeamMember?: boolean;
  isManagerMember?: boolean;
  onTeamClick?: () => void;
  /** AI aracı aç (Özetle / Sohbet / Veri Çıkar / Çeviri / Toplu İşlem). */
  onOpenAi?: (mode: AiToolMode) => void;
  /** Demo hesabında "gizle" denen yapay zekâ araçları. */
  hiddenAiModes?: string[];
  /** PDF Düzenle aracını aç (cihazda editör). */
  onOpenEditor?: () => void;
  /** PDF İmzala aracını aç (cihazda imza). */
  onOpenSign?: () => void;
  /** PDF Yorumla aracını aç (cihazda işaretleme). */
  onOpenAnnotate?: () => void;
  /** PDF'ten Kesit Al aracını aç (alan seçip görsel çıkarma). */
  onOpenSnip?: () => void;
  onOpenCompressImage?: () => void;
  /** Fotoğraf Boyutlandır aracını aç (cihazda ölçekleme). */
  onOpenResizeImage?: () => void;
  onOpenApplicationPhoto?: () => void;
  onOpenUdf?: () => void;
  onOpenIdcard?: () => void;
  onOpenTts?: () => void;
  onOpenHeaderFooter?: () => void;
  onOpenTiff?: () => void;
  onOpenCv?: () => void;
  /** Aranabilir PDF (OCR) aracını aç. */
  onOpenSearchable?: () => void;
  /** Kendi paneliyle açılan sayfa araçları (Sayfa Düzeni, Form Doldur, İmza İste, Gizli Bilgi Temizle). */
  onOpenLayout?: () => void;
  onOpenFormFill?: () => void;
  onOpenSignRequest?: () => void;
  onOpenMetadata?: () => void;
  onOpenQr?: () => void;
  onOpenToc?: () => void;
  onOpenDocWriter?: () => void;
  onOpenDocConv?: () => void;
  /** Belge Tara aracını aç (kamerayla tarama — cihazda). */
  onOpenScan?: () => void;
  /** Taramalarım panelini aç (buluta kaydedilen taramalar). Sadece oturum açıkken. */
  onScansClick?: () => void;
  /** Aktif içerik paneli — mobil launcher başlığı FeatureKey olmayan araçları da
   * (Düzenle/İmzala/İşaretle/AI) doğru göstersin diye. */
  contentPanel?: string;
  /** Aktif AI aracı modu (contentPanel === "ai" iken). */
  aiMode?: AiToolMode | null;
  /** Dar pencere (ör. Windows yan yana yerleştirme): sidebar yer kaplamasın,
   *  içeriğin ÜSTÜNDE açılır-kapanır bir panel olsun. */
  overlay?: boolean;
  /** Overlay modda panel açık mı. */
  overlayOpen?: boolean;
  /** Overlay panelin açık/kapalı durumunu değiştirir. */
  onOverlayOpenChange?: (open: boolean) => void;
  /** Masaüstü (sabit) modda araç çubuğu gizli mi — gizliyken içerik tüm genişliği kullanır. */
  collapsed?: boolean;
  /** Masaüstü modda araç çubuğunu gizler/açar. */
  onCollapsedChange?: (collapsed: boolean) => void;
  /** Çalışma alanı türü: PDF / Fotoğraflar / Video — soldaki araç listesi buna göre değişir. */
  media?: WorkspaceMedia;
  onMediaChange?: (m: WorkspaceMedia) => void;
  /** Fotoğraf aracını aç (slug). */
  onOpenPhoto?: (slug: string) => void;
  /** Açık fotoğraf aracının slug'ı (yoksa null). */
  photoActiveSlug?: string | null;
};

/**
 * Desktop workspace rail: PDF tools only (+ optional VIP strip). Nav, language, and account live in `DashboardTopNav`.
 */
export function DashboardSidebar({
  active,
  onSelect,
  language,
  lockedFeatures,
  userBalance,
  userRole,
  enabledToolIds,
  resolveToolLabel,
  limitsizProActive,
  onAdminClick,
  accessToken,
  onUpgrade,
  currentPlan,
  isTeamMember,
  isManagerMember,
  onTeamClick,
  onOpenAi,
  hiddenAiModes,
  onOpenEditor,
  onOpenSign,
  onOpenAnnotate,
  onOpenScan,
  onScansClick,
  onOpenSnip,
  onOpenCompressImage,
  onOpenResizeImage,
  onOpenApplicationPhoto,
  onOpenUdf,
  onOpenIdcard,
  onOpenTts,
  onOpenHeaderFooter,
  onOpenTiff,
  onOpenCv,
  onOpenSearchable,
  onOpenLayout,
  onOpenFormFill,
  onOpenSignRequest,
  onOpenMetadata,
  onOpenQr,
  onOpenToc,
  onOpenDocWriter,
  onOpenDocConv,
  contentPanel,
  overlay = false,
  overlayOpen = false,
  onOverlayOpenChange,
  collapsed = false,
  onCollapsedChange,
  media = "pdf",
  onMediaChange,
  onOpenPhoto,
  photoActiveSlug = null,
}: DashboardSidebarProps) {
  const L = ws(language);
  const toolOrder = enabledToolIds?.length
    ? enabledToolIds
    : SIDEBAR_TOOL_ORDER;
  const labelForTool =
    resolveToolLabel ?? ((id: FeatureKey) => sidebarToolLabel(id, language));
  const { favorites, isFavorite, toggleFavorite } = useFavoriteTools();
  const tr = language === "tr";
  // FeatureKey olmayan araçlar (Düzenle/İmzala/İşaretle/Kırp/Fotoğraf Sıkıştır/AI)
  // kendi panelinde açılır; o sırada listedeki araç seçili GÖRÜNMEMELİ.
  const panelId = contentPanel && contentPanel !== "tool" ? contentPanel : null;
  const ACTIVE_ROW_CLASS =
    "border border-nb-primary/45 bg-nb-primary/14 text-nb-accent shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_0_28px_-8px_rgba(59,130,246,0.45)]";
  const IDLE_ROW_CLASS =
    "border border-transparent text-nb-muted hover:scale-[1.02] hover:bg-white/[0.06] hover:text-nb-text hover:shadow-md";
  const rowClass = (isActive: boolean) => (isActive ? ACTIVE_ROW_CLASS : IDLE_ROW_CLASS);
  // Masaüstü sidebar: araçlar kategori bölümlerine ayrılır (Düzenle / Dönüştür /
  // İyileştir / İşaretle / Güvenlik) — mobil launcher ile aynı gruplama.
  // PDF Düzenle de favori olabilir (FeatureKey olmadığı için ayrı bayrak).
  const editorFavorited = !!onOpenEditor && isFavorite(EDITOR_FAV_ID);
  const signFavorited = !!onOpenSign && isFavorite(SIGN_FAV_ID);
  const annotateFavorited = !!onOpenAnnotate && isFavorite(ANNOTATE_FAV_ID);
  const scanFavorited = !!onOpenScan && isFavorite(SCAN_FAV_ID);
  const visibleAiTools = AI_TOOLS.filter((t) => !hiddenAiModes?.includes(t.mode));
  const favAiTools = onOpenAi ? visibleAiTools.filter((t) => isFavorite(aiFavId(t.mode))) : [];
  const customHandlers: Record<CustomToolKey, (() => void) | undefined> = {
    snip: onOpenSnip,
    "compress-image": onOpenCompressImage,
    "resize-image": onOpenResizeImage,
    "application-photo-maker": onOpenApplicationPhoto,
    cv: onOpenCv,
    udf: onOpenUdf,
    idcard: onOpenIdcard,
    tts: onOpenTts,
    headerfooter: onOpenHeaderFooter,
    tiff: onOpenTiff,
    searchable: onOpenSearchable,
    layout: onOpenLayout,
    formfill: onOpenFormFill,
    signrequest: onOpenSignRequest,
    metadata: onOpenMetadata,
    qr: onOpenQr,
    toc: onOpenToc,
    docwriter: onOpenDocWriter,
    docconv: onOpenDocConv,
  };
  const favCustomTools = CUSTOM_TOOLS.filter((t) => customHandlers[t.key] && isFavorite(t.favId));
  const sidebarGroups = useMemo(() => {
    const base = groupToolsByCategory(toolOrder) as Array<{
      id: ToolCategoryId | "other" | "favorites";
      tools: FeatureKey[];
    }>;
    const fav = toolOrder.filter((id) => isFavorite(id));
    // Favoriler bölümü: en az bir araç VEYA özel araç (editör/imza/yorum/tara/AI/panel araçları) favorilenmişse görünür.
    return fav.length > 0 || editorFavorited || signFavorited || annotateFavorited || scanFavorited || favAiTools.length > 0 || favCustomTools.length > 0
      ? [{ id: "favorites" as const, tools: fav }, ...base]
      : base;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toolOrder, favorites, editorFavorited, signFavorited, annotateFavorited, scanFavorited, favAiTools.length, favCustomTools.length]);
  // Accordion: varsayılan olarak TÜM kategoriler kapalı; yalnızca kullanıcının
  // favorisi varsa "Favoriler" açık gelir. Diğerleri başlığa tıklayınca açılır.
  const [openCats, setOpenCats] = useState<Set<string>>(
    () => new Set(favorites.length > 0 ? ["favorites"] : []),
  );
  const toggleCat = (id: string) =>
    setOpenCats((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const showVipStrip =
    userRole !== "ADMIN" && Boolean(limitsizProActive && userBalance);

  // ── Arama ────────────────────────────────────────────────────────────────
  // Büyük/küçük harf ve aksan duyarsız. Arama varken kategori başlıkları
  // gösterilmez: yalnızca eşleşen araçlar, ikonlu düz bir liste olarak çıkar.
  // Önce adı eşleşenler, sonra adı eşleşen kategorinin diğer araçları gelir.
  const [query, setQuery] = useState("");
  const searching = query.trim().length > 0;
  const catalogNames = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const t of TOOL_CATALOG) m.set(t.id, [t.tr.name, t.en.name]);
    return m;
  }, []);
  const groupLabelOf = (id: string) =>
    id === "other" ? (tr ? "Diğer" : "Other") : toolCategoryLabel(id as ToolCategoryId, language);

  type SearchHit = {
    key: string;
    label: string;
    icon: ReactNode;
    onClick: () => void;
    active: boolean;
    locked?: boolean;
    pro?: boolean;
    rank: number;
  };
  const buildSearchHits = (): SearchHit[] => {
    const q = normalizeSearch(query);
    const hits: SearchHit[] = [];
    const rankOf = (labels: string[], catMatch: boolean): number | null => {
      const norm = labels.map(normalizeSearch);
      if (norm.some((l) => l.startsWith(q))) return 0;
      if (norm.some((l) => l.includes(q))) return 1;
      return catMatch ? 2 : null;
    };
    const catMatchOf = (gid: string) => matchesSearch(query, groupLabelOf(gid));
    for (const g of groupToolsByCategory(toolOrder) as Array<{ id: string; tools: FeatureKey[] }>) {
      const cat = catMatchOf(g.id);
      for (const id of g.tools) {
        const label = labelForTool(id);
        const rank = rankOf([label, ...(catalogNames.get(id) ?? [])], cat);
        if (rank === null) continue;
        const isActive = active === id && !panelId;
        hits.push({
          key: `f-${id}`,
          label,
          rank,
          active: isActive,
          locked: lockedFeatures.has(id),
          onClick: () => onSelect(id),
          icon: <SidebarToolGlyph id={id} className="h-5 w-5" active={isActive} />,
        });
      }
    }
    const special: Array<{ key: string; gid: string; tr: string; en: string; panel: string; fn?: () => void; icon: ReactNode }> = [
      { key: "scan", gid: "organize", tr: "Belge Tara", en: "Scan document", panel: "scan", fn: onOpenScan, icon: <ScanLine className="h-5 w-5 text-emerald-300" aria-hidden /> },
      { key: "editor", gid: "organize", tr: "PDF Düzenle", en: "Edit PDF", panel: "editor", fn: onOpenEditor, icon: <Pencil className="h-5 w-5 text-cyan-300" aria-hidden /> },
      { key: "sign", gid: "annotate", tr: "PDF İmzala", en: "Sign PDF", panel: "sign", fn: onOpenSign, icon: <PenLine className="h-5 w-5 text-amber-300" aria-hidden /> },
      { key: "annotate", gid: "annotate", tr: "PDF İşaretle", en: "Markup PDF", panel: "annotate", fn: onOpenAnnotate, icon: <Highlighter className="h-5 w-5 text-orange-300" aria-hidden /> },
    ];
    for (const sp of special) {
      if (!sp.fn) continue;
      const rank = rankOf([sp.tr, sp.en], catMatchOf(sp.gid));
      if (rank === null) continue;
      hits.push({ key: `s-${sp.key}`, label: tr ? sp.tr : sp.en, rank, active: panelId === sp.panel, onClick: sp.fn, icon: sp.icon });
    }
    for (const t of CUSTOM_TOOLS) {
      const fn = customHandlers[t.key];
      if (!fn) continue;
      const rank = rankOf([t.tr, t.en], catMatchOf(t.group));
      if (rank === null) continue;
      hits.push({
        key: `c-${t.key}`,
        label: tr ? t.tr : t.en,
        rank,
        active: panelId === t.key,
        onClick: fn,
        icon: <t.Icon className={`h-5 w-5 ${t.iconClass}`} aria-hidden />,
      });
    }
    if (onOpenAi) {
      for (const t of visibleAiTools) {
        const rank = rankOf([t.tr, t.en], false);
        if (rank === null) continue;
        hits.push({
          key: `ai-${t.mode}`,
          label: tr ? t.tr : t.en,
          rank,
          active: false,
          pro: true,
          onClick: () => onOpenAi(t.mode),
          icon: <Sparkles className="h-5 w-5 text-fuchsia-300" aria-hidden />,
        });
      }
    }
    return hits.sort((a, b) => a.rank - b.rank);
  };
  /** Eşleşen kısmı vurgular (aksan/harf farkını yok sayarak). */
  const highlight = (label: string): ReactNode => {
    const q = normalizeSearch(query);
    const n = normalizeSearch(label);
    if (n.length !== label.length) return label;
    const i = n.indexOf(q);
    if (i < 0 || !q) return label;
    return (
      <>
        {label.slice(0, i)}
        <mark className="rounded bg-nb-primary/25 px-0.5 text-nb-text">{label.slice(i, i + q.length)}</mark>
        {label.slice(i + q.length)}
      </>
    );
  };
  const searchHits = searching ? buildSearchHits() : [];

  const renderTool = (id: FeatureKey, keyPrefix = "") => {
    const isActive = active === id && !panelId;
    const locked = lockedFeatures.has(id);
    const label = labelForTool(id);
    return (
      <button
        key={`${keyPrefix}${id}`}
        type="button"
        onClick={() => onSelect(id)}
        title={locked ? L.lockedFeatureTooltip : undefined}
        aria-label={locked ? `${label}. ${L.lockedFeatureTooltip}` : undefined}
        className={`group nb-transition flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm font-medium ${
          isActive
            ? "border border-nb-primary/45 bg-nb-primary/14 text-nb-accent shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_0_28px_-8px_rgba(59,130,246,0.45)]"
            : "border border-transparent text-nb-muted hover:scale-[1.02] hover:bg-white/[0.06] hover:text-nb-text hover:shadow-md"
        } ${
          locked
            ? "ring-1 ring-amber-400/35 shadow-[0_0_28px_-10px_rgba(245,158,11,0.55),inset_0_1px_0_rgba(255,255,255,0.04)] hover:ring-amber-400/50 hover:shadow-[0_0_36px_-8px_rgba(245,158,11,0.6)]"
            : ""
        }`}
      >
        <span className={isActive ? "text-nb-primary-mid" : "text-nb-muted"}>
          {locked ? (
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.75} aria-hidden>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
            </svg>
          ) : (
            <SidebarToolGlyph id={id} className="h-5 w-5" active={isActive} />
          )}
        </span>
        <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
          <span className="min-w-0 leading-snug">{label}</span>
          <span className="flex shrink-0 items-center gap-1.5">
            {locked ? (
              <span
                className="shrink-0 rounded-md border border-amber-400/35 bg-amber-500/10 px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-amber-300/95 shadow-[0_0_12px_-4px_rgba(251,191,36,0.45)]"
                aria-hidden
              >
                {L.featureLockedBadge}
              </span>
            ) : null}
            <FavoriteStar alwaysVisible active={isFavorite(id)} label={label} onToggle={() => toggleFavorite(id)} />
          </span>
        </span>
      </button>
    );
  };

  // PDF Düzenle satırı — favori yıldızlı, hem Favoriler hem Düzenle grubunda kullanılır.
  const renderEditorRow = (keyPrefix = "") => {
    if (!onOpenEditor) return null;
    const label = tr ? "PDF Düzenle" : "Edit PDF";
    return (
      <button
        key={`${keyPrefix}editor`}
        type="button"
        onClick={onOpenEditor}
        className={`group nb-transition flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm font-medium ${rowClass(panelId === "editor")}`}
      >
        <span className="text-base text-cyan-400" aria-hidden>✏️</span>
        <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
          <span className="min-w-0 leading-snug">{label}</span>
          <FavoriteStar
            alwaysVisible
            active={isFavorite(EDITOR_FAV_ID)}
            label={label}
            onToggle={() => toggleFavorite(EDITOR_FAV_ID)}
          />
        </span>
      </button>
    );
  };

  // PDF İmzala satırı — favori yıldızlı, hem Favoriler hem İşaretle grubunda kullanılır.
  const renderSignRow = (keyPrefix = "") => {
    if (!onOpenSign) return null;
    const label = tr ? "PDF İmzala" : "Sign PDF";
    return (
      <button
        key={`${keyPrefix}sign`}
        type="button"
        onClick={onOpenSign}
        className={`group nb-transition flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm font-medium ${rowClass(panelId === "sign")}`}
      >
        <span className="text-base text-amber-300" aria-hidden>✍️</span>
        <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
          <span className="min-w-0 leading-snug">{label}</span>
          <FavoriteStar
            alwaysVisible
            active={isFavorite(SIGN_FAV_ID)}
            label={label}
            onToggle={() => toggleFavorite(SIGN_FAV_ID)}
          />
        </span>
      </button>
    );
  };

  // Belge Tara satırı — kamerayla tarama (cihazda). Diğer araçlarla AYNI nötr stil + favori yıldızı.
  const renderScanRow = (keyPrefix = "") => {
    if (!onOpenScan) return null;
    const label = tr ? "Belge Tara" : "Scan document";
    return (
      <button
        key={`${keyPrefix}scan`}
        type="button"
        onClick={onOpenScan}
        className="group nb-transition flex w-full items-center gap-3 rounded-2xl border border-transparent px-3 py-2.5 text-left text-sm font-medium text-nb-muted hover:scale-[1.02] hover:bg-white/[0.06] hover:text-nb-text hover:shadow-md"
      >
        <span className="text-base" aria-hidden>📸</span>
        <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
          <span className="min-w-0 leading-snug">{label}</span>
          <FavoriteStar alwaysVisible active={isFavorite(SCAN_FAV_ID)} label={label} onToggle={() => toggleFavorite(SCAN_FAV_ID)} />
        </span>
      </button>
    );
  };

  // AI aracı satırı — favori yıldızlı; AI kategorisinde ve Favoriler'de kullanılır.
  const renderAiRow = (t: { mode: AiToolMode; tr: string; en: string }, keyPrefix = "") => {
    if (!onOpenAi) return null;
    const label = tr ? t.tr : t.en;
    return (
      <button
        key={`${keyPrefix}ai-${t.mode}`}
        type="button"
        onClick={() => onOpenAi(t.mode)}
        className="group nb-transition flex w-full items-center gap-3 rounded-2xl border border-fuchsia-400/20 bg-fuchsia-500/[0.05] px-3 py-2.5 text-left text-sm font-medium text-nb-muted hover:scale-[1.02] hover:border-fuchsia-400/40 hover:bg-fuchsia-500/[0.12] hover:text-nb-text hover:shadow-[0_0_22px_-8px_rgba(232,121,249,0.6)]"
      >
        <span className="text-base text-fuchsia-300" aria-hidden>✨</span>
        <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
          <span className="min-w-0 leading-snug">{label}</span>
          <span className="flex shrink-0 items-center gap-1.5">
            <span className="shrink-0 rounded-md border border-fuchsia-400/35 bg-fuchsia-500/10 px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-fuchsia-300">Pro</span>
            <FavoriteStar alwaysVisible active={isFavorite(aiFavId(t.mode))} label={label} onToggle={() => toggleFavorite(aiFavId(t.mode))} />
          </span>
        </span>
      </button>
    );
  };

  // PDF Yorumla satırı — favori yıldızlı, hem Favoriler hem İşaretle grubunda kullanılır.
  const renderAnnotateRow = (keyPrefix = "") => {
    if (!onOpenAnnotate) return null;
    const label = tr ? "PDF İşaretle" : "Markup PDF";
    return (
      <button
        key={`${keyPrefix}annotate`}
        type="button"
        onClick={onOpenAnnotate}
        className={`group nb-transition flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm font-medium ${rowClass(panelId === "annotate")}`}
      >
        <span className="text-base text-orange-300" aria-hidden>🖍️</span>
        <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
          <span className="min-w-0 leading-snug">{label}</span>
          <FavoriteStar
            alwaysVisible
            active={isFavorite(ANNOTATE_FAV_ID)}
            label={label}
            onToggle={() => toggleFavorite(ANNOTATE_FAV_ID)}
          />
        </span>
      </button>
    );
  };

  // Kendi paneliyle açılan araçlar (Kesit Al / Fotoğraf Sıkıştır / Fotoğraf Boyutlandır / CV / UDF) —
  // favori yıldızlı; kategorisinde ve Favoriler'de kullanılır.
  const renderCustomRow = (t: (typeof CUSTOM_TOOLS)[number], keyPrefix = "") => {
    const onClick = customHandlers[t.key];
    if (!onClick) return null;
    const label = tr ? t.tr : t.en;
    return (
      <button
        key={`${keyPrefix}${t.key}`}
        type="button"
        onClick={onClick}
        className={`group nb-transition flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm font-medium ${rowClass(panelId === t.key)}`}
      >
        <t.Icon className={`h-5 w-5 ${t.iconClass}`} aria-hidden />
        <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
          <span className="min-w-0 leading-snug">{label}</span>
          <FavoriteStar alwaysVisible active={isFavorite(t.favId)} label={label} onToggle={() => toggleFavorite(t.favId)} />
        </span>
      </button>
    );
  };

  // Overlay modda: araç seçilince panel kendiliğinden kapanır; kategori başlıkları
  // (accordion) paneli kapatmaz — kullanıcı kategoriyi açıp aracı seçebilsin.
  const handleAsideClick = (e: ReactMouseEvent<HTMLElement>) => {
    if (!overlay || !overlayOpen) return;
    const el = e.target as HTMLElement | null;
    if (!el || el.closest("[data-nb-keep-sidebar]")) return;
    if (el.closest("button,[role='button'],a")) onOverlayOpenChange?.(false);
  };

  // Overlay panel açıkken ESC ile kapansın.
  useEffect(() => {
    if (!overlay || !overlayOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onOverlayOpenChange?.(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [overlay, overlayOpen, onOverlayOpenChange]);

  const asideVisuals =
    "w-72 flex-col border-r border-white/[0.08] bg-gradient-to-b from-nb-bg-elevated/92 via-[#0c1424]/95 to-nb-bg-elevated/92 shadow-[4px_0_32px_-6px_rgba(0,0,0,0.55)] backdrop-blur-xl backdrop-saturate-150";

  return (
    <>
      {/* Dar pencere: kapalıyken sol kenarda ince "Araçlar" sekmesi, açıkken karartma. */}
      {overlay && !overlayOpen ? (
        <button
          type="button"
          onClick={() => onOverlayOpenChange?.(true)}
          data-tour="tools"
          aria-label={tr ? "Araçlar menüsünü aç" : "Open tools menu"}
          title={tr ? "Araçlar" : "Tools"}
          className="fixed left-0 top-1/2 z-40 flex -translate-y-1/2 flex-col items-center gap-2 rounded-r-2xl border border-l-0 border-white/[0.1] bg-nb-bg-elevated/95 py-4 pl-1.5 pr-2 text-nb-muted shadow-[6px_0_24px_-10px_rgba(0,0,0,0.7)] backdrop-blur-md transition hover:text-nb-text"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
          <span className="text-[11px] font-bold uppercase tracking-wider [writing-mode:vertical-rl]">
            {tr ? "Araçlar" : "Tools"}
          </span>
        </button>
      ) : null}
      {/* Masaüstü: kenarın tam ortasında gizle/aç oku (araç çubuğunun yanında ya da ekranın sol kenarında) */}
      {!overlay && onCollapsedChange ? (
        <button
          type="button"
          onClick={() => onCollapsedChange(!collapsed)}
          data-tour={collapsed ? "tools" : undefined}
          aria-label={collapsed ? (tr ? "Araç çubuğunu aç" : "Show tools panel") : (tr ? "Araç çubuğunu gizle" : "Hide tools panel")}
          title={collapsed ? (tr ? "Araçları göster" : "Show tools") : (tr ? "Araçları gizle" : "Hide tools")}
          className={`fixed top-1/2 z-50 hidden h-14 w-5 -translate-y-1/2 items-center justify-center rounded-r-xl border border-l-0 border-white/[0.12] bg-nb-bg-elevated/95 text-nb-muted shadow-[4px_0_16px_-6px_rgba(0,0,0,0.6)] transition-[left,color,background-color] duration-200 ease-out hover:bg-white/10 hover:text-nb-text lg:flex ${collapsed ? "left-0" : "left-72"}`}
        >
          {collapsed ? <ChevronRight className="h-4 w-4" aria-hidden /> : <ChevronLeft className="h-4 w-4" aria-hidden />}
        </button>
      ) : null}
      {overlay && overlayOpen ? (
        <button
          type="button"
          aria-label={tr ? "Kapat" : "Close"}
          tabIndex={-1}
          onClick={() => onOverlayOpenChange?.(false)}
          className="fixed inset-x-0 bottom-0 top-14 z-40 cursor-default bg-black/50 backdrop-blur-[2px]"
        />
      ) : null}
    <aside
      data-tour={overlay ? undefined : "tools"}
      onClick={handleAsideClick}
      className={
        overlay
          ? `fixed bottom-0 left-0 top-14 z-50 flex ${asideVisuals} transition-transform duration-200 ease-out ${overlayOpen ? "translate-x-0" : "-translate-x-full"}`
          : `fixed bottom-0 left-0 top-14 z-40 hidden ${asideVisuals} transition-[transform,visibility] duration-200 ease-out lg:flex ${collapsed ? "invisible -translate-x-full" : "visible translate-x-0"}`
      }
      aria-hidden={!overlay && collapsed ? true : undefined}
    >
      {onMediaChange ? (
        <div className="px-3 pt-3" data-nb-keep-sidebar>
          <MediaSwitch media={media} onChange={onMediaChange} language={language} />
        </div>
      ) : null}
      {/* Araç arama — en üstte sabit; büyük/küçük harf ve aksan fark etmez ("donu" → Dönüştür) */}
      <div className="px-3 pt-3" data-nb-keep-sidebar>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-nb-muted/80" aria-hidden />
          <input
            type="text"
            inputMode="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape" && query) {
                e.stopPropagation();
                setQuery("");
              }
            }}
            placeholder={tr ? "Araç ara…" : "Search tools…"}
            aria-label={tr ? "Araç ara" : "Search tools"}
            autoComplete="off"
            spellCheck={false}
            className="nb-transition w-full rounded-2xl border border-white/[0.1] bg-white/[0.04] py-2.5 pl-9 pr-9 text-sm text-nb-text shadow-[inset_0_1px_0_rgba(255,255,255,0.05)] placeholder:text-nb-muted/70 hover:bg-white/[0.06] focus:border-nb-primary/50 focus:bg-white/[0.07] focus:outline-none focus:ring-2 focus:ring-nb-primary/25"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label={tr ? "Aramayı temizle" : "Clear search"}
              data-nb-keep-sidebar
              className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-lg text-nb-muted hover:bg-white/[0.08] hover:text-nb-text"
            >
              <X className="h-3.5 w-3.5" aria-hidden />
            </button>
          ) : null}
        </div>
      </div>
      <nav
        className="flex flex-1 flex-col gap-3 overflow-y-auto px-3 py-4"
        aria-label="TOOLS"
      >
        {media === "photo" ? (
          <PhotoToolsNav fav={{ isFavorite, toggle: toggleFavorite, Star: FavoriteStar }} language={language} query={query} activeSlug={photoActiveSlug} onOpen={(slug) => onOpenPhoto?.(slug)} onOpenAi={onOpenAi ? () => onOpenAi("photo") : undefined} />
        ) : media === "video" ? (
          <PhotoToolsNav video fav={{ isFavorite, toggle: toggleFavorite, Star: FavoriteStar }} language={language} query={query} activeSlug={photoActiveSlug} onOpen={(slug) => onOpenPhoto?.(slug)} />
        ) : null}
        {media !== "pdf" ? null : searching ? (
          searchHits.length > 0 ? (
            <div className="flex flex-col gap-1.5" role="list">
              {searchHits.map((h) => (
                <button
                  key={h.key}
                  type="button"
                  role="listitem"
                  onClick={h.onClick}
                  className={`group nb-transition flex w-full items-center gap-3 rounded-2xl p-2 text-left text-sm font-medium ${
                    h.active
                      ? "border border-nb-primary/45 bg-nb-primary/14 text-nb-accent"
                      : "border border-white/[0.06] bg-white/[0.025] text-nb-text/90 hover:border-nb-primary/30 hover:bg-white/[0.07] hover:text-nb-text"
                  }`}
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.06] ring-1 ring-white/[0.08] transition group-hover:bg-nb-primary/15 group-hover:ring-nb-primary/30">
                    {h.icon}
                  </span>
                  <span className="min-w-0 flex-1 leading-snug">{highlight(h.label)}</span>
                  {h.locked ? (
                    <span className="shrink-0 rounded-md border border-amber-400/35 bg-amber-500/10 px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-amber-300/95" aria-hidden>
                      {L.featureLockedBadge}
                    </span>
                  ) : null}
                  {h.pro ? (
                    <span className="shrink-0 rounded-md border border-fuchsia-400/35 bg-fuchsia-500/10 px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-fuchsia-300" aria-hidden>Pro</span>
                  ) : null}
                  <ChevronRight className="h-4 w-4 shrink-0 text-nb-muted/50 transition group-hover:translate-x-0.5 group-hover:text-nb-text" aria-hidden />
                </button>
              ))}
            </div>
          ) : (
            <p className="px-2 py-6 text-center text-[13px] text-nb-muted">
              {tr ? `“${query.trim()}” için araç bulunamadı.` : `No tools found for “${query.trim()}”.`}
            </p>
          )
        ) : null}
        {/* ── Ayrı AI kategorisi (Özetle + Sohbet) — kendi modal'ını açar ── */}
        {onOpenAi && !searching && media === "pdf" && visibleAiTools.length > 0 ? (
          <section>
            <button
              type="button"
              onClick={() => toggleCat("ai")}
              aria-expanded={openCats.has("ai")}
              data-nb-keep-sidebar
              className="mb-1.5 flex w-full items-center gap-2 px-2"
            >
              <span
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${CATEGORY_ACCENT.ai.dot} ${CATEGORY_ACCENT.ai.glow}`}
                aria-hidden
              />
              <h3 className={`text-[11px] font-bold uppercase tracking-wider ${CATEGORY_ACCENT.ai.text}`}>
                {tr ? "✨ Yapay Zekâ" : "✨ AI"}
              </h3>
              <span className="ml-1 h-px flex-1 bg-gradient-to-r from-white/[0.08] to-transparent" />
              <svg
                className={`h-3.5 w-3.5 shrink-0 text-nb-muted/70 transition-transform ${openCats.has("ai") ? "rotate-180" : ""}`}
                fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5} aria-hidden
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
              </svg>
            </button>
            {openCats.has("ai") ? (
              <div className="flex flex-col gap-1">
                {visibleAiTools.map((t) => renderAiRow(t, "ai-"))}
              </div>
            ) : null}
          </section>
        ) : null}

        {searching || media !== "pdf" ? null : sidebarGroups.map((group) => {
          const accent = CATEGORY_ACCENT[group.id];
          const open = openCats.has(group.id);
          const heading =
            group.id === "favorites"
              ? tr ? "★ Favoriler" : "★ Favorites"
              : group.id === "other"
                ? tr ? "Diğer" : "Other"
                : toolCategoryLabel(group.id as ToolCategoryId, language);
          return (
            <section key={group.id}>
              {/* Kategori başlığı — tıklayınca açılır/kapanır (accordion) */}
              <button
                type="button"
                onClick={() => toggleCat(group.id)}
                aria-expanded={open}
                data-nb-keep-sidebar
                className="mb-1.5 flex w-full items-center gap-2 px-2"
              >
                <span
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${accent.dot} ${accent.glow}`}
                  aria-hidden
                />
                <h3 className={`text-[11px] font-bold uppercase tracking-wider ${accent.text}`}>
                  {heading}
                </h3>
                <span className="ml-1 h-px flex-1 bg-gradient-to-r from-white/[0.08] to-transparent" />
                <svg
                  className={`h-3.5 w-3.5 shrink-0 text-nb-muted/70 transition-transform ${open ? "rotate-180" : ""}`}
                  fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5} aria-hidden
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                </svg>
              </button>
              {open ? (
                <div className="flex flex-col gap-1">
                  {/* Belge Tara — kamerayla tarama, Düzenle grubunun başında */}
                  {group.id === "organize" ? renderScanRow("organize-") : null}
                  {/* PDF Düzenle — Düzenle grubunda her zaman ilk; Favoriler'de favoriyse */}
                  {group.id === "organize" ? renderEditorRow("organize-") : null}
                  {/* Panel araçları (Kesit Al, Fotoğraf Sıkıştır/Boyutlandır, CV, UDF) — kendi kategorisinde */}
                  {CUSTOM_TOOLS.filter((t) => t.group === group.id).map((t) => renderCustomRow(t, `${group.id}-`))}
                  {group.id === "favorites" && editorFavorited ? renderEditorRow("fav-") : null}
                  {/* PDF İmzala + Yorumla — İşaretle grubunda önde; Favoriler'de favoriyse */}
                  {group.id === "annotate" ? renderSignRow("annotate-") : null}
                  {group.id === "annotate" ? renderAnnotateRow("annotate-") : null}
                  {group.id === "favorites" && signFavorited ? renderSignRow("fav-") : null}
                  {group.id === "favorites" && annotateFavorited ? renderAnnotateRow("fav-") : null}
                  {group.id === "favorites" && scanFavorited ? renderScanRow("fav-") : null}
                  {group.id === "favorites" ? favAiTools.map((t) => renderAiRow(t, "fav-")) : null}
                  {group.id === "favorites" ? favCustomTools.map((t) => renderCustomRow(t, "fav-")) : null}
                  {group.tools.map((id) => renderTool(id, `${group.id}-`))}
                </div>
              ) : null}
            </section>
          );
        })}
      </nav>

      {showVipStrip ? (
        <div className="border-t border-white/[0.06] px-3 py-3">
          <div className="rounded-2xl border border-amber-400/35 bg-gradient-to-br from-amber-500/14 via-emerald-600/12 to-nb-panel/55 px-3 py-3 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
            <p className="text-lg font-black tracking-tight text-amber-200">
              {L.unlimitedSidebarBadge}
            </p>
            <p className="mt-1 text-[12px] font-medium leading-snug text-emerald-100/90">
              {L.unlimitedAccessActive}
            </p>
          </div>
        </div>
      ) : null}

      <div className="border-t border-white/[0.06] px-3 py-3">
        <FlowsButton
          language={language}
          className="nb-transition flex w-full items-center gap-2.5 rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.06] px-3 py-2.5 text-left text-sm font-semibold text-emerald-200 hover:bg-emerald-500/14"
        />
      </div>

      {onScansClick ? (
        <div className="border-t border-white/[0.06] px-3 py-3">
          <button
            type="button"
            onClick={onScansClick}
            aria-current={contentPanel === "scans" ? "page" : undefined}
            className={`nb-transition flex w-full items-center gap-2.5 rounded-2xl border px-3 py-2.5 text-left text-sm font-semibold ${
              contentPanel === "scans"
                ? "border-cyan-400/45 bg-cyan-500/16 text-cyan-100 shadow-[0_0_20px_-6px_rgba(6,182,212,0.5)]"
                : "border-cyan-500/25 bg-cyan-500/[0.06] text-cyan-200/90 hover:bg-cyan-500/14 hover:text-cyan-100 hover:shadow-[0_0_20px_-6px_rgba(6,182,212,0.4)]"
            }`}
          >
            <span className="text-lg" aria-hidden>☁️</span>
            <span>{language === "tr" ? "Taramalarım" : "My scans"}</span>
          </button>
        </div>
      ) : null}

      {currentPlan === "BUSINESS" && (!isTeamMember || isManagerMember) && onTeamClick ? (
        <div className="border-t border-white/[0.06] px-3 py-3">
          <button
            type="button"
            onClick={onTeamClick}
            className="nb-transition flex w-full items-center gap-2.5 rounded-2xl border border-cyan-500/30 bg-cyan-500/8 px-3 py-2.5 text-left text-sm font-semibold text-cyan-200 hover:bg-cyan-500/16 hover:text-cyan-100 hover:shadow-[0_0_20px_-6px_rgba(6,182,212,0.4)]"
          >
            <span className="text-lg">👥</span>
            <span>{tr ? "Ekip Yönetimi" : "Team management"}</span>
          </button>
        </div>
      ) : null}

      {userRole === "ADMIN" && onAdminClick ? (
        <div className="border-t border-white/[0.06] px-3 py-3">
          <button
            type="button"
            onClick={onAdminClick}
            className="nb-transition flex w-full items-center gap-2.5 rounded-2xl border border-violet-500/35 bg-violet-500/10 px-3 py-2.5 text-left text-sm font-semibold text-violet-200 hover:bg-violet-500/20 hover:text-violet-100 hover:shadow-[0_0_20px_-6px_rgba(139,92,246,0.5)]"
          >
            <svg
              className="h-5 w-5 shrink-0 text-violet-400"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={1.75}
              aria-hidden
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.955 11.955 0 003 11.943c0 6.001 4.448 10.956 10.22 11.944C19.122 22.899 23.57 17.944 23.57 11.943a11.955 11.955 0 00-.598-5.943A11.959 11.959 0 0112 2.714z"
              />
            </svg>
            <span>{tr ? "Admin Paneli" : "Admin panel"}</span>
          </button>
        </div>
      ) : null}
    </aside>
    </>
  );
}

/**
 * Telefon + tablet (lg altı) araç gezgini: araçlar kategori bölümlerine ayrılmış
 * bir Launchpad ızgarasında sunulur. Hamburger'a basılınca açılır; üstte hızlı
 * arama, altında "Düzenle / Dönüştür / İyileştir / İşaretle / Güvenlik" başlıklı
 * bölümler bulunur. Bir araç seçilince kapanır.
 */
export function DashboardSidebarMobileLauncher({
  active,
  onSelect,
  language,
  lockedFeatures,
  enabledToolIds,
  resolveToolLabel,
  onOpenAi,
  hiddenAiModes,
  onOpenEditor,
  onOpenSign,
  onOpenAnnotate,
  onOpenScan,
  onScansClick,
  onOpenSnip,
  onOpenCompressImage,
  onOpenResizeImage,
  onOpenApplicationPhoto,
  onOpenUdf,
  onOpenIdcard,
  onOpenTts,
  onOpenHeaderFooter,
  onOpenTiff,
  onOpenCv,
  onOpenSearchable,
  onOpenLayout,
  onOpenFormFill,
  onOpenSignRequest,
  onOpenMetadata,
  onOpenQr,
  onOpenToc,
  onOpenDocWriter,
  onOpenDocConv,
  contentPanel,
  aiMode,
  media = "pdf",
  onMediaChange,
  onOpenPhoto,
  photoActiveSlug = null,
}: DashboardSidebarProps) {
  const L = ws(language);
  const tr = language === "tr";
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const toolOrder = enabledToolIds?.length
    ? enabledToolIds
    : SIDEBAR_TOOL_ORDER;
  const labelForTool =
    resolveToolLabel ?? ((id: FeatureKey) => sidebarToolLabel(id, language));

  // FeatureKey OLMAYAN aktif panelleri de başlıkta göster (activeSidebar bunlarda
  // güncellenmiyor). Öncelik: aktif özel/AI panel → normal araç → "Menü".
  const panelLabel =
    contentPanel === "profile" || contentPanel === "scans" || contentPanel === "api" || contentPanel === "subscription" || contentPanel === "team"
      ? ACCOUNT_PANEL_TITLES[contentPanel][tr ? "tr" : "en"]
      : contentPanel === "photo-tool"
      ? (() => {
          const hit = photoActiveSlug ? TOOL_CATALOG.find((t) => t.id === photoActiveSlug) : null;
          return hit ? (tr ? hit.tr.name : hit.en.name) : tr ? "Fotoğraf aracı" : "Photo tool";
        })()
      : contentPanel === "scanner"
      ? tr ? "Belge Tara" : "Document Scanner"
      : contentPanel === "layout"
      ? tr ? "Sayfa Düzeni" : "Page Layout"
      : contentPanel === "formfill"
      ? tr ? "Form Doldur" : "Fill Form"
      : contentPanel === "signrequest"
      ? tr ? "İmza İste" : "Request Signature"
      : contentPanel === "docwriter"
      ? tr ? "PDF Oluştur" : "Create PDF"
      : contentPanel === "qr"
      ? tr ? "PDF'ye QR Kod Ekle" : "Add QR Code to PDF"
      : contentPanel === "docconv"
      ? tr ? "Ek Dönüştürmeler" : "More Conversions"
      : contentPanel === "toc"
      ? tr ? "Birleştir + İçindekiler" : "Merge + Table of Contents"
      : contentPanel === "metadata"
      ? tr ? "Gizli Bilgi Temizle" : "Clean Metadata"
      : contentPanel === "editor"
      ? tr ? "PDF Düzenle" : "Edit PDF"
      : contentPanel === "sign"
        ? tr ? "PDF İmzala" : "Sign PDF"
        : contentPanel === "annotate"
          ? tr ? "PDF İşaretle" : "Markup PDF"
          : contentPanel === "compress-image"
          ? tr ? "Fotoğraf Sıkıştır" : "Compress Photo"
          : contentPanel === "resize-image"
          ? tr ? "Fotoğraf Boyutlandır" : "Resize Photo"
          : contentPanel === "application-photo-maker"
          ? tr ? "Başvuru Fotoğrafı Hazırla" : "Application Photo Maker"
          : contentPanel === "snip"
          ? tr ? "PDF'ten Kesit Al" : "Snip to Image"
          : contentPanel === "tiff"
          ? tr ? "TIFF'ten PDF'e" : "TIFF to PDF"
          : contentPanel === "headerfooter"
          ? tr ? "Üst / Alt Bilgi Ekle" : "Add Header / Footer"
          : contentPanel === "tts"
          ? tr ? "Sesli Okuma" : "Read Aloud"
          : contentPanel === "idcard"
          ? tr ? "Kimlik Ön–Arka Tek Sayfa" : "ID Front+Back on One Page"
          : contentPanel === "udf"
          ? tr ? "UDF / UYAP Araçları" : "UDF / UYAP Tools"
          : contentPanel === "searchable"
          ? tr ? "Aranabilir PDF" : "Searchable PDF"
          : contentPanel === "cv"
          ? tr ? "CV Oluştur" : "CV Maker"
          : contentPanel === "ai" && aiMode
            ? (() => {
                const t = AI_TOOLS.find((x) => x.mode === aiMode);
                return t ? (tr ? t.tr : t.en) : tr ? "Yapay Zekâ" : "AI";
              })()
            : null;
  const activeIsTool = toolOrder.includes(active as FeatureKey);
  const activeLabel =
    panelLabel ??
    (activeIsTool ? labelForTool(active as FeatureKey) : tr ? "Menü" : "Menu");

  const { favorites, isFavorite, toggleFavorite } = useFavoriteTools();
  const editorFavorited = !!onOpenEditor && isFavorite(EDITOR_FAV_ID);
  const signFavorited = !!onOpenSign && isFavorite(SIGN_FAV_ID);
  const annotateFavorited = !!onOpenAnnotate && isFavorite(ANNOTATE_FAV_ID);
  const scanFavorited = !!onOpenScan && isFavorite(SCAN_FAV_ID);
  const visibleAiTools = AI_TOOLS.filter((t) => !hiddenAiModes?.includes(t.mode));
  const favAiTools = onOpenAi ? visibleAiTools.filter((t) => isFavorite(aiFavId(t.mode))) : [];
  const customHandlers: Record<CustomToolKey, (() => void) | undefined> = {
    snip: onOpenSnip,
    "compress-image": onOpenCompressImage,
    "resize-image": onOpenResizeImage,
    "application-photo-maker": onOpenApplicationPhoto,
    cv: onOpenCv,
    udf: onOpenUdf,
    idcard: onOpenIdcard,
    tts: onOpenTts,
    headerfooter: onOpenHeaderFooter,
    tiff: onOpenTiff,
    searchable: onOpenSearchable,
    layout: onOpenLayout,
    formfill: onOpenFormFill,
    signrequest: onOpenSignRequest,
    metadata: onOpenMetadata,
    qr: onOpenQr,
    toc: onOpenToc,
    docwriter: onOpenDocWriter,
    docconv: onOpenDocConv,
  };
  const favCustomTools = CUSTOM_TOOLS.filter((t) => customHandlers[t.key] && isFavorite(t.favId));
  const groups = useMemo(() => {
    const base = groupToolsByCategory(toolOrder) as Array<{
      id: ToolCategoryId | "other" | "favorites";
      tools: FeatureKey[];
    }>;
    const fav = toolOrder.filter((id) => isFavorite(id));
    return fav.length > 0 || editorFavorited || signFavorited || annotateFavorited || scanFavorited || favAiTools.length > 0 || favCustomTools.length > 0
      ? [{ id: "favorites" as const, tools: fav }, ...base]
      : base;
    // favorites listesi değişince yeniden grupla
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toolOrder, favorites, editorFavorited, signFavorited, annotateFavorited, scanFavorited, favAiTools.length, favCustomTools.length]);

  // Arama: araç adına göre filtrele; eşleşme olmayan kategoriler gizlenir.
  const filteredGroups = useMemo(() => {
    const q = query.trim().toLocaleLowerCase(tr ? "tr" : "en");
    if (!q) {
      return groups;
    }
    return groups
      .map((g) => ({
        ...g,
        tools: g.tools.filter((id) =>
          labelForTool(id).toLocaleLowerCase(tr ? "tr" : "en").includes(q),
        ),
      }))
      .filter((g) => g.tools.length > 0);
    // labelForTool kararlı (prop/dil); query + groups değiştiğinde yeniden hesapla
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups, query, tr]);

  const hasResults = filteredGroups.length > 0;

  // ESC ile kapat
  useEffect(() => {
    if (!open) {
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  // Launchpad açıkken arka plan (çalışma sayfası) scroll'unu KİLİTLE.
  // iOS Safari `overflow:hidden`'ı yok sayar → body position:fixle sabitlenir;
  // mevcut scroll konumu korunup kapanınca geri yüklenir. Aksi halde launchpad
  // listesinin sonuna gelince kaydırma arka plana zincirleniyordu.
  useEffect(() => {
    if (!open) return;
    const scrollY = window.scrollY;
    const body = document.body;
    const prev = {
      position: body.style.position,
      top: body.style.top,
      width: body.style.width,
      overflow: body.style.overflow,
    };
    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.width = "100%";
    body.style.overflow = "hidden";
    return () => {
      body.style.position = prev.position;
      body.style.top = prev.top;
      body.style.width = prev.width;
      body.style.overflow = prev.overflow;
      window.scrollTo(0, scrollY);
    };
  }, [open]);

  // Menü kapanınca aramayı sıfırla
  useEffect(() => {
    if (!open) {
      setQuery("");
    }
  }, [open]);

  const handlePick = (id: SidebarToolId) => {
    onSelect(id);
    setOpen(false);
  };

  return (
    <div data-tour="tools-mobile" className={`sticky top-14 ${open ? "z-[55]" : "z-30"} border-b border-white/[0.06] bg-nb-bg/95 backdrop-blur-md lg:hidden`}>
      {/* Tetikleyici: hamburger + aktif araç adı */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="nb-transition flex w-full items-center gap-3 px-3 py-2.5 text-left sm:px-4"
      >
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border text-nb-text transition-colors ${
            open
              ? "border-nb-primary/45 bg-nb-primary/14 text-nb-accent"
              : "border-white/[0.1] bg-nb-panel/70"
          }`}
        >
          <svg
            className="h-5 w-5"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            {open ? (
              <path d="M18 6 6 18M6 6l12 12" />
            ) : (
              <path d="M4 7h16M4 12h16M4 17h16" />
            )}
          </svg>
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-nb-muted">
            {tr ? "Araçlar" : "Tools"}
          </span>
          <span className="truncate text-sm font-bold text-nb-text">
            {activeLabel}
          </span>
        </span>
        <svg
          className={`ml-auto h-4 w-4 shrink-0 text-nb-muted transition-transform duration-200 ${open ? "rotate-180" : ""}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
          aria-hidden
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {/* Açılır, kategorili Launchpad */}
      {open ? (
        <div className="absolute inset-x-0 top-full">
          <button
            type="button"
            aria-label={tr ? "Kapat" : "Close"}
            tabIndex={-1}
            className="fixed inset-x-0 bottom-0 top-14 -z-10 cursor-default bg-black/45 backdrop-blur-[2px]"
            onClick={() => setOpen(false)}
          />
          <div
            role="menu"
            aria-label={tr ? "Araçlar" : "Tools"}
            className="max-h-[78vh] overflow-y-auto overscroll-contain border-b border-white/[0.08] bg-nb-bg-elevated/98 shadow-[0_28px_56px_-12px_rgba(0,0,0,0.65)] backdrop-blur-md"
          >
            {onMediaChange ? (
              <div className="px-3 pt-3 sm:px-4">
                <MediaSwitch media={media} onChange={onMediaChange} language={language} />
              </div>
            ) : null}
            {/* Yapışkan arama çubuğu */}
            <div className="sticky top-0 z-10 border-b border-white/[0.06] bg-nb-bg-elevated/95 px-3 py-3 backdrop-blur-md sm:px-4">
              <div className="relative">
                <svg
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-nb-muted"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={2}
                  aria-hidden
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M21 21l-4.35-4.35M11 18a7 7 0 100-14 7 7 0 000 14z"
                  />
                </svg>
                <input
                  type="text"
                  inputMode="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={tr ? "Araç ara…" : "Search tools…"}
                  aria-label={tr ? "Araç ara" : "Search tools"}
                  className="nb-transition w-full rounded-xl border border-white/[0.1] bg-nb-panel/60 py-2.5 pl-9 pr-9 text-sm text-nb-text placeholder:text-nb-muted/70 focus:border-nb-primary/45 focus:outline-none focus:ring-2 focus:ring-nb-primary/20"
                />
                {query ? (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    aria-label={tr ? "Temizle" : "Clear"}
                    className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-lg text-nb-muted hover:bg-white/[0.08] hover:text-nb-text"
                  >
                    <svg
                      className="h-4 w-4"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden
                    >
                      <path d="M18 6 6 18M6 6l12 12" />
                    </svg>
                  </button>
                ) : null}
              </div>
            </div>

            {media === "photo" ? (
              <div className="px-3 py-3 sm:px-4">
                <PhotoToolsNav fav={{ isFavorite, toggle: toggleFavorite, Star: FavoriteStar }} language={language} query={query} activeSlug={photoActiveSlug} bigRows onOpen={(slug) => { onOpenPhoto?.(slug); setOpen(false); }} onOpenAi={onOpenAi ? () => { onOpenAi("photo"); setOpen(false); } : undefined} />
              </div>
            ) : media === "video" ? (
              <div className="px-3 py-3 sm:px-4">
                <PhotoToolsNav video fav={{ isFavorite, toggle: toggleFavorite, Star: FavoriteStar }} language={language} query={query} activeSlug={photoActiveSlug} bigRows onOpen={(slug) => { onOpenPhoto?.(slug); setOpen(false); }} />
              </div>
            ) : null}
            <div className={media === "pdf" ? "px-3 py-3 sm:px-4" : "hidden"}>
              {hasResults ? (
                <div className="flex flex-col gap-5">
                  {/* AI kategorisi (arama boşken) */}
                  {onOpenAi && !query.trim() && visibleAiTools.length > 0 ? (
                    <section>
                      <div className="mb-2.5 flex items-center gap-2 px-0.5">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${CATEGORY_ACCENT.ai.dot} ${CATEGORY_ACCENT.ai.glow}`}
                          aria-hidden
                        />
                        <h3 className={`text-[12px] font-bold uppercase tracking-wider ${CATEGORY_ACCENT.ai.text}`}>
                          {tr ? "✨ Yapay Zekâ" : "✨ AI"}
                        </h3>
                        <span className="ml-1 h-px flex-1 bg-gradient-to-r from-white/[0.08] to-transparent" />
                      </div>
                      <div className="grid grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))] gap-2 sm:grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] sm:gap-3">
                        {visibleAiTools.map((t) => (
                          <button
                            key={t.mode}
                            type="button"
                            onClick={() => {
                              onOpenAi(t.mode);
                              setOpen(false);
                            }}
                            className="nb-transition group relative flex aspect-square flex-col items-center justify-center gap-1.5 rounded-2xl border border-fuchsia-400/25 bg-fuchsia-500/[0.06] p-2 text-center hover:border-fuchsia-400/45 hover:bg-fuchsia-500/[0.12] active:scale-[0.97]"
                          >
                            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-fuchsia-500/10 text-lg" aria-hidden>
                              ✨
                            </span>
                            <span className="line-clamp-2 text-[11px] font-bold leading-tight text-fuchsia-100">
                              {tr ? t.tr : t.en}
                            </span>
                            <span className="absolute right-1 top-1 rounded-md border border-fuchsia-400/35 bg-fuchsia-500/10 px-1 py-0.5 text-[11px] font-bold uppercase text-fuchsia-300">
                              Pro
                            </span>
                            <span className="absolute left-1 top-1">
                              <FavoriteStar
                                alwaysVisible
                                active={isFavorite(aiFavId(t.mode))}
                                label={tr ? t.tr : t.en}
                                onToggle={() => toggleFavorite(aiFavId(t.mode))}
                              />
                            </span>
                          </button>
                        ))}
                      </div>
                    </section>
                  ) : null}
                  {filteredGroups.map((group) => {
                    const accent = CATEGORY_ACCENT[group.id];
                    const heading =
                      group.id === "favorites"
                        ? tr
                          ? "★ Favoriler"
                          : "★ Favorites"
                        : group.id === "other"
                          ? tr
                            ? "Diğer"
                            : "Other"
                          : toolCategoryLabel(group.id as ToolCategoryId, language);
                    return (
                      <section key={group.id}>
                        {/* Kategori başlığı */}
                        <div className="mb-2.5 flex items-center gap-2 px-0.5">
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${accent.dot} ${accent.glow}`}
                            aria-hidden
                          />
                          <h3
                            className={`text-[12px] font-bold uppercase tracking-wider ${accent.text}`}
                          >
                            {heading}
                          </h3>
                          <span className="text-[11px] font-semibold text-nb-muted/70">
                            {group.tools.length}
                          </span>
                          <span className="ml-1 h-px flex-1 bg-gradient-to-r from-white/[0.08] to-transparent" />
                        </div>

                        {/* Araç kartları — telefona otomatik uyum (auto-fill) */}
                        <div className="grid grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))] gap-2 sm:grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] sm:gap-3">
                          {/* Belge Tara kartı — diğer araçlarla aynı nötr stil + favori yıldızı */}
                          {onOpenScan && !query.trim() &&
                          (group.id === "organize" || (group.id === "favorites" && scanFavorited)) ? (
                            <button
                              type="button"
                              onClick={() => {
                                onOpenScan();
                                setOpen(false);
                              }}
                              className="nb-transition group relative flex aspect-square flex-col items-center justify-center gap-1.5 rounded-2xl border border-white/[0.08] bg-nb-panel/55 p-2 text-center hover:border-cyan-400/25 hover:bg-white/[0.06] active:scale-[0.97]"
                            >
                              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.04] text-lg" aria-hidden>📸</span>
                              <span className="line-clamp-2 text-[11px] font-bold leading-tight text-nb-text/90">
                                {tr ? "Belge Tara" : "Scan document"}
                              </span>
                              <span className="absolute left-1 top-1">
                                <FavoriteStar
                                  alwaysVisible
                                  active={isFavorite(SCAN_FAV_ID)}
                                  label={tr ? "Belge Tara" : "Scan document"}
                                  onToggle={() => toggleFavorite(SCAN_FAV_ID)}
                                />
                              </span>
                            </button>
                          ) : null}
                          {/* Taramalarım kartı — buluta kayıtlı taramalar; Belge Tara'nın yanında */}
                          {onScansClick && !query.trim() && group.id === "organize" ? (
                            <button
                              type="button"
                              onClick={() => {
                                onScansClick();
                                setOpen(false);
                              }}
                              className="nb-transition group relative flex aspect-square flex-col items-center justify-center gap-1.5 rounded-2xl border border-cyan-400/25 bg-cyan-500/[0.06] p-2 text-center hover:border-cyan-400/45 hover:bg-cyan-500/[0.12] active:scale-[0.97]"
                            >
                              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/10 text-lg" aria-hidden>☁️</span>
                              <span className="line-clamp-2 text-[11px] font-bold leading-tight text-cyan-100">
                                {tr ? "Taramalarım" : "My scans"}
                              </span>
                            </button>
                          ) : null}
                          {/* PDF Düzenle kartı — Düzenle grubunda her zaman, Favoriler'de favoriyse */}
                          {onOpenEditor && !query.trim() &&
                          (group.id === "organize" || (group.id === "favorites" && editorFavorited)) ? (
                            <button
                              type="button"
                              onClick={() => {
                                onOpenEditor();
                                setOpen(false);
                              }}
                              className="nb-transition group relative flex aspect-square flex-col items-center justify-center gap-1.5 rounded-2xl border border-white/[0.08] bg-nb-panel/55 p-2 text-center hover:border-cyan-400/25 hover:bg-white/[0.06] active:scale-[0.97]"
                            >
                              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.04] text-lg" aria-hidden>✏️</span>
                              <span className="line-clamp-2 text-[11px] font-bold leading-tight text-nb-text/90">
                                {tr ? "PDF Düzenle" : "Edit PDF"}
                              </span>
                              <span className="absolute left-1 top-1">
                                <FavoriteStar
                                  alwaysVisible
                                  active={isFavorite(EDITOR_FAV_ID)}
                                  label={tr ? "PDF Düzenle" : "Edit PDF"}
                                  onToggle={() => toggleFavorite(EDITOR_FAV_ID)}
                                />
                              </span>
                            </button>
                          ) : null}
                          {/* PDF İmzala kartı — İşaretle grubunda her zaman, Favoriler'de favoriyse */}
                          {onOpenSign && !query.trim() &&
                          (group.id === "annotate" || (group.id === "favorites" && signFavorited)) ? (
                            <button
                              type="button"
                              onClick={() => {
                                onOpenSign();
                                setOpen(false);
                              }}
                              className="nb-transition group relative flex aspect-square flex-col items-center justify-center gap-1.5 rounded-2xl border border-white/[0.08] bg-nb-panel/55 p-2 text-center hover:border-amber-400/25 hover:bg-white/[0.06] active:scale-[0.97]"
                            >
                              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.04] text-lg" aria-hidden>✍️</span>
                              <span className="line-clamp-2 text-[11px] font-bold leading-tight text-nb-text/90">
                                {tr ? "PDF İmzala" : "Sign PDF"}
                              </span>
                              <span className="absolute left-1 top-1">
                                <FavoriteStar
                                  alwaysVisible
                                  active={isFavorite(SIGN_FAV_ID)}
                                  label={tr ? "PDF İmzala" : "Sign PDF"}
                                  onToggle={() => toggleFavorite(SIGN_FAV_ID)}
                                />
                              </span>
                            </button>
                          ) : null}
                          {/* PDF Yorumla kartı — İşaretle grubunda her zaman, Favoriler'de favoriyse */}
                          {onOpenAnnotate && !query.trim() &&
                          (group.id === "annotate" || (group.id === "favorites" && annotateFavorited)) ? (
                            <button
                              type="button"
                              onClick={() => {
                                onOpenAnnotate();
                                setOpen(false);
                              }}
                              className="nb-transition group relative flex aspect-square flex-col items-center justify-center gap-1.5 rounded-2xl border border-white/[0.08] bg-nb-panel/55 p-2 text-center hover:border-orange-400/25 hover:bg-white/[0.06] active:scale-[0.97]"
                            >
                              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.04] text-lg" aria-hidden>🖍️</span>
                              <span className="line-clamp-2 text-[11px] font-bold leading-tight text-nb-text/90">
                                {tr ? "PDF İşaretle" : "Markup PDF"}
                              </span>
                              <span className="absolute left-1 top-1">
                                <FavoriteStar
                                  alwaysVisible
                                  active={isFavorite(ANNOTATE_FAV_ID)}
                                  label={tr ? "PDF İşaretle" : "Markup PDF"}
                                  onToggle={() => toggleFavorite(ANNOTATE_FAV_ID)}
                                />
                              </span>
                            </button>
                          ) : null}
                          {/* Favorilenen AI araçları — Favoriler grubunda göster */}
                          {group.id === "favorites" && onOpenAi
                            ? favAiTools.map((t) => (
                                <button
                                  key={`fav-ai-${t.mode}`}
                                  type="button"
                                  onClick={() => {
                                    onOpenAi(t.mode);
                                    setOpen(false);
                                  }}
                                  className="nb-transition group relative flex aspect-square flex-col items-center justify-center gap-1.5 rounded-2xl border border-fuchsia-400/25 bg-fuchsia-500/[0.06] p-2 text-center hover:border-fuchsia-400/45 hover:bg-fuchsia-500/[0.12] active:scale-[0.97]"
                                >
                                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-fuchsia-500/10 text-lg" aria-hidden>✨</span>
                                  <span className="line-clamp-2 text-[11px] font-bold leading-tight text-fuchsia-100">
                                    {tr ? t.tr : t.en}
                                  </span>
                                  <span className="absolute right-1 top-1 rounded-md border border-fuchsia-400/35 bg-fuchsia-500/10 px-1 py-0.5 text-[11px] font-bold uppercase text-fuchsia-300">
                                    Pro
                                  </span>
                                  <span className="absolute left-1 top-1">
                                    <FavoriteStar
                                      alwaysVisible
                                      active={isFavorite(aiFavId(t.mode))}
                                      label={tr ? t.tr : t.en}
                                      onToggle={() => toggleFavorite(aiFavId(t.mode))}
                                    />
                                  </span>
                                </button>
                              ))
                            : null}
                          {/* Panel araçları (Kesit Al, Fotoğraf Sıkıştır/Boyutlandır, CV, UDF) — kategorisinde + Favoriler'de */}
                          {!query.trim()
                            ? CUSTOM_TOOLS.filter(
                                (t) =>
                                  customHandlers[t.key] &&
                                  (t.group === group.id || (group.id === "favorites" && isFavorite(t.favId))),
                              ).map((t) => {
                                const label = tr ? t.tr : t.en;
                                return (
                                  <button
                                    key={`${group.id}-custom-${t.key}`}
                                    type="button"
                                    onClick={() => {
                                      customHandlers[t.key]?.();
                                      setOpen(false);
                                    }}
                                    className="nb-transition group relative flex aspect-square flex-col items-center justify-center gap-1.5 rounded-2xl border border-white/[0.08] bg-nb-panel/55 p-2 text-center hover:border-cyan-400/25 hover:bg-white/[0.06] active:scale-[0.97]"
                                  >
                                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.04]" aria-hidden>
                                      <t.Icon className={`h-5 w-5 ${t.iconClass}`} />
                                    </span>
                                    <span className="line-clamp-2 text-[11px] font-bold leading-tight text-nb-text/90">{label}</span>
                                    <span className="absolute left-1 top-1">
                                      <FavoriteStar
                                        alwaysVisible
                                        active={isFavorite(t.favId)}
                                        label={label}
                                        onToggle={() => toggleFavorite(t.favId)}
                                      />
                                    </span>
                                  </button>
                                );
                              })
                            : null}
                          {group.tools.map((id) => {
                            const isActive = active === id && !panelLabel;
                            const locked = lockedFeatures.has(id);
                            const label = labelForTool(id);
                            return (
                              <button
                                key={`${group.id}-${id}`}
                                type="button"
                                role="menuitem"
                                onClick={() => handlePick(id)}
                                title={
                                  locked ? L.lockedFeatureTooltip : undefined
                                }
                                aria-label={
                                  locked
                                    ? `${label}. ${L.lockedFeatureTooltip}`
                                    : label
                                }
                                className={`nb-transition group relative flex aspect-square flex-col items-center justify-center gap-1.5 rounded-2xl border p-2 text-center active:scale-[0.97] ${
                                  isActive
                                    ? "border-nb-primary/45 bg-nb-primary/14 shadow-[0_0_24px_-8px_rgba(59,130,246,0.45)]"
                                    : "border-white/[0.08] bg-nb-panel/55 hover:border-nb-primary/25 hover:bg-white/[0.06]"
                                } ${locked ? `ring-1 ${accent.ring}` : ""}`}
                              >
                                <span
                                  className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                                    isActive
                                      ? "bg-nb-primary/15"
                                      : "bg-white/[0.04] group-hover:bg-white/[0.07]"
                                  }`}
                                >
                                  {locked ? (
                                    <svg
                                      className="h-5 w-5 text-amber-300/90"
                                      fill="none"
                                      viewBox="0 0 24 24"
                                      stroke="currentColor"
                                      strokeWidth={1.75}
                                      aria-hidden
                                    >
                                      <path
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                                      />
                                    </svg>
                                  ) : (
                                    <SidebarToolGlyph
                                      id={id}
                                      className="h-5 w-5"
                                      active={isActive}
                                    />
                                  )}
                                </span>
                                <span
                                  className={`line-clamp-2 text-[11px] font-bold leading-tight ${
                                    isActive ? "text-nb-accent" : "text-nb-text/90"
                                  }`}
                                >
                                  {label}
                                </span>
                                {locked ? (
                                  <span
                                    className="absolute right-1 top-1 rounded-md border border-amber-400/35 bg-amber-500/10 px-1 py-0.5 text-[11px] font-bold uppercase tracking-wide text-amber-300/95"
                                    aria-hidden
                                  >
                                    {L.featureLockedBadge}
                                  </span>
                                ) : null}
                                <span className="absolute left-1 top-1">
                                  <FavoriteStar
                                    alwaysVisible
                                    active={isFavorite(id)}
                                    label={label}
                                    onToggle={() => toggleFavorite(id)}
                                  />
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </section>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
                  <svg
                    className="h-8 w-8 text-nb-muted/60"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={1.75}
                    aria-hidden
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M21 21l-4.35-4.35M11 18a7 7 0 100-14 7 7 0 000 14z"
                    />
                  </svg>
                  <p className="text-sm font-medium text-nb-muted">
                    {tr
                      ? `"${query}" için araç bulunamadı`
                      : `No tools found for "${query}"`}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
