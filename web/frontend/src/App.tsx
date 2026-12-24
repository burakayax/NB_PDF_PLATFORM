// Web uygulamasının kök bileşeni: karşılama, kimlik, yasal sayfalar ve PDF araçları görünümlerini tek state ile yönetir.
// Oturum, abonelik ve dosya yükleme durumunun modüller arasında paylaşılması için tek React ağacında toplanır.
// Bu bileşen parçalanırsa üst düzey hook ve görünüm geçişleri yeniden kablolanmak zorunda kalır.
import { withAiMemberGate } from "./components/tools/withAiMemberGate";
import { ScannedWordNote } from "./components/tools/ScannedWordNote";
import { ScannedExcelNote } from "./components/tools/ScannedExcelNote";
import { applyTheme, isLightReady, setLightReady, useThemePreference } from "./lib/theme";
import { ACCOUNT_PANEL_PATHS, accountPanelFromPath } from "./lib/accountPaths";
import {
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { CSSProperties } from "react";
import { createPortal } from "react-dom";
import { lazyWithRetry } from "./lib/lazyWithRetry";
import { PhotoToolHost, isPhotoHostSlug } from "./components/tools/photo/photoToolHost";
import { VideoToolHost, isVideoHostSlug } from "./components/tools/video/videoToolHost";
import { OPEN_PHOTO_TOOL_EVENT } from "./lib/photoNext";
import { loadLastPhotoTool, loadLastVideoTool, loadWorkspaceMedia, saveLastPhotoTool, saveLastVideoTool, saveWorkspaceMedia, type WorkspaceMedia } from "./components/dashboard/WorkspaceMediaNav";
import {
  ModalSkeleton,
  PageSkeleton,
} from "./components/common/PageSkeleton";
import {
  createMergeJob,
  downloadFromApi,
  downloadMergeJob,
  downloadResult,
  EntitlementPaymentRequiredError,
  fetchMergeJob,
  fetchMergeJobBlob,
  fetchResultBlob,
  fetchMergeJobHeroPreviewBlobUrl,
  fetchResultThumbnailBlobUrl,
  inspectPdf,
  MergeJobNotFoundError,
  postToolToResult,
  startToolJob,
  waitForToolJob,
  requestMergeJobCancel,
  showSavePickerTypesFor,
  type MergeJobStatus,
} from "./api";
import { AUTH_ACCESS_TOKEN_STORAGE_KEY, type AuthUser } from "./api/auth";
import { submitContactForm } from "./api/contact";
import { ApiKeysPanel } from "./components/dashboard/ApiKeysPanel";
import { API_PRODUCT_VISIBLE } from "./lib/apiProduct";
import { AppToast, AUTO_DISMISS_MS } from "./components/common/AppToast";
import { SESSION_CLOSED_NOTICE_KEY } from "./api/auth";
import { ShareResultDialog } from "./components/common/ShareResultDialog";
import { ToolResultPanel } from "./components/common/ToolResultPanel";
import { ToolScore } from "./components/common/ToolScore";
import {
  canShareFile,
  shareFileWithPromo,
} from "./lib/shareFile";
import {
  MaintenancePage,
  MaintenanceTabTitle,
} from "./components/common/MaintenancePage";
import { RuntimeBootstrapSplash } from "./components/common/RuntimeBootstrapSplash";
import { PdfApiOfflineBanner } from "./components/common/PdfApiOfflineBanner";
import type { PdfPageVisualMode } from "./components/split/PdfPageVisualGrid";
const SplitPagePickerModal = lazyWithRetry(() =>
  import("./components/split/SplitPagePickerModal").then((module) => ({
    default: module.SplitPagePickerModal,
  })),
);
// framer-motion'u (ağır) başlangıç paketinden çıkarır; yalnızca modal açılınca yüklenir.
const GatedResultPreviewModal = lazyWithRetry(() =>
  import("./components/GatedResultPreviewModal").then((module) => ({
    default: module.GatedResultPreviewModal,
  })),
);
import { PromoStrip } from "./components/landing/PromoStrip";
import { SystemNotificationBanner } from "./components/common/SystemNotificationBanner";
import type { SaaSGating } from "./lib/saasGating";
import {
  DashboardSidebar,
  DashboardSidebarMobileLauncher,
  type SidebarToolId,
} from "./components/dashboard/DashboardSidebar";
import { DashboardTopNav } from "./components/dashboard/DashboardTopNav";
import { ProductTour, type TourStep } from "./components/onboarding/ProductTour";
import { useResponsive } from "./components/dashboard/hooks/useResponsive";
import { QuotaWidget } from "./components/dashboard/QuotaWidget";
import { AiUsageBreakdown } from "./components/dashboard/AiUsageBreakdown";
import { DashboardLifecycleNudge } from "./components/dashboard/DashboardLifecycleNudge";
import { BatchFileUpload } from "./components/ui/batch-file-upload";
import { ChangePasswordModal } from "./components/dashboard/ChangePasswordModal";
import { CheckoutCurrencyProvider } from "./contexts/CheckoutCurrencyContext";
import { UserProfilePanel } from "./components/dashboard/UserProfilePanel";
// PDF okuyucu + OCR motorunu çeken ağır bileşenler: ana sayfa açılışında yüklenmesin (yalnızca kullanılınca gelir).
const ToolAssistant = lazyWithRetry(() =>
  import("./components/assistant/ToolAssistant").then((m) => ({ default: m.ToolAssistant })),
);
const DashboardScannedDocs = lazyWithRetry(() =>
  import("./components/dashboard/DashboardScannedDocs").then((module) => ({
    default: module.DashboardScannedDocs,
  })),
);
import { PaymentSuccessModal } from "./components/dashboard/PaymentSuccessModal";
import { userGreetingLine } from "./components/dashboard/userDisplayName";
import { isFeatureLockedByPlan } from "./lib/planGate";
import { useDemoAccount } from "./hooks/useDemoAccount";
import { markDemoNoticeSeen, submitDemoConsent } from "./api/demo";
import {
  blockedDemoTool,
  hiddenDemoAiModes,
  demoGate,
  isDemoFinishedStatus,
  isDemoToolAllowed,
  isDemoToolHidden,
} from "./lib/demoAccess";
import {
  DemoConsentScreen,
  DemoContactDialog,
  DemoNavChip,
  DemoPasswordScreen,
  DemoStatusScreen,
  DemoLockFrame,
  DemoToolLocked,
} from "./components/demo/DemoScreens";
import { TOOLS as DEMO_TOOL_CATALOG } from "./lib/toolCatalog";
import { DropMenu, PosIcon, ShapeIcon } from "./components/tools/photo/fields";
import { SeoRouteManager } from "./components/seo/SeoRouteManager";
import {
  fetchSubscriptionStatus,
  fetchSubscriptionSummary,
  type FeatureKey,
  type SubscriptionSummary,
} from "./api/subscription";
import {
  ackDownloadLog,
  createDownloadLog,
  fetchUserBalance,
  type UserBalance,
} from "./api/entitlement";
import {
  confirmFakeCheckout,
} from "./api/fakePayment";
import { trackFunnelEvent } from "./lib/analytics";
import { ToolPublicLanding } from "./components/tools/ToolPublicLanding";
import { GuestPdfTool, type GuestToolId } from "./components/tools/GuestPdfTool";
import { GuestSeoToolPage } from "./components/tools/GuestSeoToolPage";
import { ToolUploadPanel } from "./components/common/ToolUploadPanel";
import { Button, IconButton } from "./components/ui/button";
import { FilePickButton, useToolStage } from "./components/ui/toolStage";
import { ArrowDown as StageDown, ArrowRight as StageArrow, ArrowUp as StageUp, Combine as StageCombine, FilePlus2 as StageAdd, Trash2 as StageTrash } from "lucide-react";
const ToolFilePreview = lazyWithRetry(() =>
  import("./components/common/ToolFilePreview").then((m) => ({ default: m.ToolFilePreview })),
);
import { GuestPageTool, type PageToolId } from "./components/tools/GuestPageTool";
import { DocumentScannerLaunch } from "./components/tools/DocumentScannerLaunch";
const PdfHub = lazyWithRetry(() =>
  import("./components/tools/PdfHub").then((module) => ({
    default: module.PdfHub,
  })),
);
import { WorkspaceFooter } from "./components/common/WorkspaceFooter";
import { clearAllScans, clearScannedPdf, peekScannedPdf, purgeExpiredScans, saveScannedPdf, takeScanForAccount } from "./lib/pendingScan";
import { uploadScanToLibrary } from "./api/scans";
import { getToolSeo, useToolSeoReady } from "./seo/toolSeoRuntime";
import {
  PdfEncryptedError,
} from "./lib/clientPdfWorker";
import {
  isClientCapableTool,
  isGuestPageTool,
  isWorkspaceClientTool,
  CLIENT_PDF_MAX_BYTES,
} from "./lib/clientPdfFlag";
import { teamPurchaseRole } from "./lib/teamPurchase";
import {
  buildResumeDownloadUrl,
  canResumeAfterPayment,
  clearNbResumeProcess,
  isNbResumeStale,
  readNbResumeProcess,
  saveNbResumeProcess,
  type NbResumeProcessV1,
} from "./lib/nbResumeProcess";
import { translateAuthApiMessage } from "./i18n/auth";
import {
  featureCopy,
  sidebarToolLabel,
  validatePagesFormat,
  validatePagesMax,
  ws,
  expandPagesString,
  PDF_DELETE_LEAVE_AT_LEAST_ONE_MSG,
} from "./i18n/workspace";
import { getCmsWorkspaceBanner } from "./lib/landingCmsMerge";
import {
  buildWorkspaceFeaturesFromCms,
  isResultStoreTool,
  type WorkspaceFeatureUi,
} from "./lib/workspaceFeatures";
import { useAnalyticsTracking } from "./hooks/useAnalyticsTracking";
import { useGAPageTracking } from "./hooks/useGAPageTracking";
import { useAuthSession } from "./hooks/useAuthSession";
import { useSettings } from "./hooks/useSettings";
import {
  friendlyOperationFailedMessage,
  toolFailureNotice,
} from "./lib/userFacingErrors";
import { useCookieConsent } from "./hooks/useCookieConsent";
import { initSentry } from "./lib/sentry";
import { useErrorLogging } from "./hooks/useErrorLogging";
import {
  usePreferredLanguage,
  resolveLanguageAfterLogin,
  isEnglishPath,
  stripLangPrefix,
  withLangPrefix,
} from "./hooks/usePreferredLanguage";
import {
  allowedExtensionsFromAccept,
  allowedExtensionsLabel,
  fileExtension,
  partitionByAllowedExtensions,
} from "./lib/fileTypes";
import { isLimitsizProUnlimited } from "./lib/workspaceEntitlements";
import { PLANS } from "./lib/planConfig";
import {
  SESSION_POST_OAUTH_ADMIN_VALUE,
  SESSION_POST_OAUTH_REDIRECT_KEY,
} from "./lib/oauthRedirect";
import { readMaintenanceHint } from "./lib/maintenanceHint";
import { parseWorkspaceToolPath, toolSlugForFeature } from "./lib/toolRoutes";
import { registerChainHost } from "./lib/chain/navigate";
import { resetChain } from "./lib/chain/store";
import { cancelDelivery } from "./lib/chain/deliver";
import { setCurrentPlan, useCurrentTier } from "./lib/currentPlan";
import { preloadPlanRuntime } from "./lib/deviceToolAccess";
import { IMAGE_TO_PDF_LIMITS, MERGE_FILE_LIMITS, OCR_PAGE_LIMITS } from "./lib/planTiers";
import { overLimitSentence, pageCapSentence } from "./lib/planLimitCopy";
import { PlanLimitNotice } from "./components/common/PlanLimitNotice";
import { consumePendingPlan, rememberPendingPlan, type PendingPlanId } from "./lib/pendingPlan";
import { QuotaMeter } from "./components/workspace/QuotaMeter";
import { ToolHowTo } from "./components/common/ToolHowTo";
import {
  persistWorkspaceTool,
  readInitialWorkspaceToolSelection,
  clearPersistedWorkspaceTool,
  clearPdfWorkspaceSplitDraftsFromLocalStorage,
  clearWorkspaceSessionStoragePrefixes,
} from "./lib/workspaceToolSelection";
import {
  BACKGROUND_JOB_TOOLS,
} from "./lib/toolChaining";
import {
  workspacePathForFeature,
  MERGE_JOB_PENDING_ID,
  MERGE_WATCHDOG_MS,
  PDF_INSPECT_TIMEOUT_MS,
  TOOL_PIPELINE_WATCHDOG_MS,
  withPdfInspectTimeout,
  getTrackedViewName,
  getTrackedPath,
  getInitialViewFromLocation,
  isFullPageSeoToolPath,
  SPECIAL_TOOL_PANELS,
  panelToolSlug,
  AI_MODE_TO_TOOL_SLUG,
  AI_TOOL_MODES,
  hasInAppPanelForSeoSlug,
  currentToolSlugFromUrl,
  savePendingTool,
  readPendingToolAndClear,
  clearPendingTool,
} from "./lib/appNavigation";
import { isDocToolSlug } from "./lib/docToolSlugs";
import type { DocMode } from "./components/tools/DocConvertTool";
import type { UdfHubMode } from "./components/tools/UdfHub";
import type {
  AppView,
  ContentPanel,
  LegalView,
  NonLegalView,
  ToastType,
} from "./lib/appViews";
import {
  formatFileSize,
  compressGainPercentRange,
  COMPRESS_TEXT_HEAVY_RATIO,
} from "./components/workspace/toolProgressUi";
import {
  createUploadItems,
  isUserAbortError,
  mergePointerYToIndex,
  getReorderPreviewOffset,
} from "./lib/workspaceHelpers";
import {
  EmptyState,
} from "./components/workspace/EmptyState";
import { GenericToolProgressBar } from "./components/workspace/GenericToolProgressBar";
import { MergeProgressBar } from "./components/workspace/MergeProgressBar";
import {
  ToolSuccessBar,
  type ToolProgressSuccessState,
} from "./components/workspace/ToolSuccessBar";
import { SlowInspectHint } from "./components/workspace/SlowInspectHint";
import { inspectUploadItems } from "./lib/uploadInspection";
import { uploadLimitMessage, planFileLimitMB, sizeLimitMessage, totalSizeLimitMessage, setFileLimitMB, GUEST_FILE_LIMIT_MB } from "./lib/uploadLimits";
import { TotalSizeWarning } from "./components/common/TotalSizeWarning";
import { DEFAULT_MINI_OPTIONS, type MiniToolOptions,
  buildToolFormData,
  buildBatchFormData,
} from "./lib/toolFormData";
import {
  COMPRESS_TARGET_PRESETS_KB,
  compressTargetOutcome,
  formatTargetKb,
} from "./lib/compressTarget";
import { runClientPdfTool } from "./lib/clientToolRun";
import {
  checkToolSubmission,
  splitNeedsPages,
  watermarkMissingContent,
} from "./lib/toolSubmissionCheck";
import { readAccessToken } from "./lib/accessTokenStore";
import { WorkspaceToolShell, ToolHeadline } from "./components/common/WorkspaceToolShell";
import { ToolPageContext } from "./components/common/toolPageContext";
import { AdminTwoFactorGate } from "./admin/AdminTwoFactorGate";

/** Geçici GA testi: çerez bildirimi ve consent beklemeden gtag/sunucu analitiği çalışır (bakım sayfası dahil). Doğrulama sonrası false yapın. */
const GA_TEST_BYPASS_COOKIE_CONSENT = false;


const AdminPanel = lazyWithRetry(() =>
  import("./admin/AdminPanel").then((module) => ({
    default: module.AdminPanel,
  })),
);
const AuthPage = lazyWithRetry(() =>
  import("./components/auth/AuthPage").then((module) => ({
    default: module.AuthPage,
  })),
);
const ForgotPasswordPage = lazyWithRetry(() =>
  import("./components/auth/ForgotPasswordPage").then((module) => ({
    default: module.ForgotPasswordPage,
  })),
);
const LoginSuccessPage = lazyWithRetry(() =>
  import("./components/auth/LoginSuccessPage").then((module) => ({
    default: module.LoginSuccessPage,
  })),
);
const LandingPage = lazyWithRetry(() =>
  import("./components/landing/LandingPage").then((module) => ({
    default: module.LandingPage,
  })),
);
const AboutPage = lazyWithRetry(() =>
  import("./components/landing/AboutPage").then((module) => ({
    default: module.AboutPage,
  })),
);
const LegalPage = lazyWithRetry(() =>
  import("./components/legal/LegalPage").then((module) => ({
    default: module.LegalPage,
  })),
);
const PlanUpgradeModal = lazyWithRetry(() =>
  import("./components/dashboard/PlanUpgradeModal").then((module) => ({
    default: module.PlanUpgradeModal,
  })),
);

const TeamDashboardLazy = lazyWithRetry(() =>
  import("./components/team/TeamDashboard").then((m) => ({
    default: m.TeamDashboard,
  })),
);

const TeamInviteAcceptPageLazy = lazyWithRetry(() =>
  import("./components/team/TeamInviteAcceptPage").then((m) => ({
    default: m.TeamInviteAcceptPage,
  })),
);

// Rota-izole ağır bileşenler — ana bundle'dan çıkarıldı (landing/blog ziyaretçisine
// inmez; yalnız ilgili rota/panelde talep üzerine yüklenir). pdf-lib/fontkit/pdf
// metin çıkarma gibi ağır bağımlılıklar bu chunk'lara taşınır.
const AiPdfTool = lazyWithRetry(() =>
  import("./components/tools/AiPdfTool").then((m) => ({ default: withAiMemberGate(m.AiPdfTool) })),
);
const AiBatchTool = lazyWithRetry(() =>
  import("./components/tools/AiBatchTool").then((m) => ({ default: withAiMemberGate(m.AiBatchTool) })),
);
const AiCompareTool = lazyWithRetry(() =>
  import("./components/tools/AiCompareTool").then((m) => ({ default: withAiMemberGate(m.AiCompareTool) })),
);
const PhotoStudioTool = lazyWithRetry(() =>
  import("./components/tools/PhotoStudioTool").then((m) => ({ default: m.PhotoStudioTool })),
);
const CvMakerTool = lazyWithRetry(() =>
  import("./components/tools/cv/CvMakerTool").then((m) => ({ default: m.CvMakerTool })),
);
const ContractReviewTool = lazyWithRetry(() =>
  import("./components/tools/ContractReviewTool").then((m) => ({ default: withAiMemberGate(m.ContractReviewTool, { checkRight: false }) })),
);
const AiRedactTool = lazyWithRetry(() =>
  import("./components/tools/AiRedactTool").then((m) => ({ default: withAiMemberGate(m.AiRedactTool) })),
);
const PdfEditor = lazyWithRetry(() =>
  import("./components/tools/PdfEditor").then((m) => ({ default: m.PdfEditor })),
);
const PdfFormFill = lazyWithRetry(() =>
  import("./components/tools/PdfFormFill").then((m) => ({ default: m.PdfFormFill })),
);
const PdfMergeTocTool = lazyWithRetry(() =>
  import("./components/tools/PdfMergeTocTool").then((m) => ({ default: m.PdfMergeTocTool })),
);
const DocWriterTool = lazyWithRetry(() =>
  import("./components/tools/docwriter/DocWriterTool").then((m) => ({ default: m.DocWriterTool })),
);
const PdfQrTool = lazyWithRetry(() =>
  import("./components/tools/PdfQrTool").then((m) => ({ default: m.PdfQrTool })),
);
const PdfMetadataTool = lazyWithRetry(() =>
  import("./components/tools/PdfMetadataTool").then((m) => ({ default: m.PdfMetadataTool })),
);
const PdfLayoutTool = lazyWithRetry(() =>
  import("./components/tools/PdfLayoutTool").then((m) => ({ default: m.PdfLayoutTool })),
);
const SignatureRequestTool = lazyWithRetry(() =>
  import("./components/tools/SignatureRequestTool").then((m) => ({ default: m.SignatureRequestTool })),
);
const PdfSign = lazyWithRetry(() =>
  import("./components/tools/PdfSign").then((m) => ({ default: m.PdfSign })),
);
const PdfAnnotate = lazyWithRetry(() =>
  import("./components/tools/PdfAnnotate").then((m) => ({ default: m.PdfAnnotate })),
);
// Ağır cihaz-içi araçlar (pdf-lib/tesseract/opencv) — lazy: pdf-lib ana paketten çıkar.
const SearchablePdfTool = lazyWithRetry(() =>
  import("./components/tools/SearchablePdfTool").then((m) => ({ default: m.SearchablePdfTool })),
);
const DocumentScanner = lazyWithRetry(() =>
  import("./components/tools/DocumentScanner").then((m) => ({ default: m.DocumentScanner })),
);
const PdfSnipTool = lazyWithRetry(() =>
  import("./components/tools/PdfSnipTool").then((m) => ({ default: m.PdfSnipTool })),
);
const ImageResizeTool = lazyWithRetry(() =>
  import("./components/tools/ImageResizeTool").then((m) => ({ default: m.ImageResizeTool })),
);
const ApplicationPhotoTool = lazyWithRetry(() =>
  import("./components/tools/ApplicationPhotoTool").then((m) => ({ default: m.ApplicationPhotoTool })),
);
const ImageCompressTool = lazyWithRetry(() =>
  import("./components/tools/ImageCompressTool").then((m) => ({ default: m.ImageCompressTool })),
);
const GuestCompressTool = lazyWithRetry(() =>
  import("./components/tools/GuestCompressTool").then((m) => ({ default: m.GuestCompressTool })),
);
const UdfToPdfTool = lazyWithRetry(() =>
  import("./components/tools/UdfToPdfTool").then((m) => ({ default: m.UdfToPdfTool })),
);
const TtsReadTool = lazyWithRetry(() =>
  import("./components/tools/TtsReadTool").then((m) => ({ default: m.TtsReadTool })),
);
const TiffToPdfTool = lazyWithRetry(() =>
  import("./components/tools/TiffToPdfTool").then((m) => ({ default: m.TiffToPdfTool })),
);
const PdfHeaderFooterTool = lazyWithRetry(() =>
  import("./components/tools/PdfHeaderFooterTool").then((m) => ({ default: m.PdfHeaderFooterTool })),
);
const IdCardSheetTool = lazyWithRetry(() =>
  import("./components/tools/IdCardSheetTool").then((m) => ({ default: m.IdCardSheetTool })),
);
const DocHub = lazyWithRetry(() =>
  import("./components/tools/DocHub").then((m) => ({ default: m.DocHub })),
);
const DocModeTool = lazyWithRetry(() =>
  import("./components/tools/DocHub").then((m) => ({ default: m.DocModeTool })),
);
const UdfHub = lazyWithRetry(() =>
  import("./components/tools/UdfHub").then((m) => ({ default: m.UdfHub })),
);
const UdfModeTool = lazyWithRetry(() =>
  import("./components/tools/UdfHub").then((m) => ({ default: m.UdfModeTool })),
);
const BlogIndexPage = lazyWithRetry(() =>
  import("./components/blog/BlogPage").then((m) => ({ default: m.BlogIndexPage })),
);
const BlogPostPage = lazyWithRetry(() =>
  import("./components/blog/BlogPage").then((m) => ({ default: m.BlogPostPage })),
);
const DeveloperApiPage = lazyWithRetry(() =>
  import("./components/DeveloperApiPage").then((m) => ({ default: m.DeveloperApiPage })),
);
const ApiDocsPage = lazyWithRetry(() =>
  import("./components/ApiDocsPage").then((m) => ({ default: m.ApiDocsPage })),
);


type ToastState = {
  /** Artan kimlik: her showToast'ta değişir → AppToast remount olup ilerleme çizgisi sıfırlanır. */
  id: number;
  type: ToastType;
  title: string;
  detail: string;
};

type UploadItem = {
  id: string;
  file: File;
  encrypted: boolean;
  inspecting: boolean;
  password: string;
  pageCount: number | null;
  /** Dosyanın görüntü olan oranı (0-1); sıkıştırma beklentisi buradan hesaplanır. */
  imageRatio: number | null;
  /** Birleştirme: şifreli dosyada parola sunucuda doğrulandı mı */
  mergePasswordVerified: boolean;
  /** Dosya bozuk, boş veya geçerli bir PDF değil */
  corrupt: boolean;
  /** Sunucunun bildirdiği araç başına sayfa sınırları (yüklenirken uyarı için). */
  pageLimits: Record<string, number> | null;
  /** Plan boyut sınırı aşıldı (dosya sunucuya gönderilmez). */
  sizeError: string | null;
  /** Sunucunun dosyayı reddetme gerekçesi; yalnız sunucu yolunda engeller. */
  serverError?: string | null;
  /** Ön kontrol sonuç vermedi (ağ/zaman aşımı); dosya "Hazır" gösterilmez. */
  inspectFailed?: boolean;
};

type Feature = WorkspaceFeatureUi;
type FeatureId = FeatureKey;

// PDF ön incelemesi (şifreli mi) gerektiren modül kimlikleri; inspect isteği bu listeye göre tetiklenir.
// Parola alanlarının görünürlüğü modül bazında olduğundan hangi işlemlerin inceleme istediği açıkça seçilmelidir.
// Liste backend veya UI ile senkron bozulursa şifreli dosyada parola alanı çıkmaz veya gereksiz istek atılır.
function isPathAllowedDuringMaintenance(pathname: string): boolean {
  if (pathname === "/login-success" || pathname === "/login-error") {
    return true;
  }
  if (pathname === "/nbadmin") {
    return true;
  }
  if (pathname.startsWith("/fake-payment")) {
    return true;
  }
  return false;
}

// PDF'i başka biçime çeviren araçlar: tek PDF seçilince alta sayfa önizlemesi konmaz.
const CONVERSION_FEATURES_WITHOUT_PREVIEW = new Set<string>([
  "pdf-to-word",
  "pdf-to-excel",
  "pdf-to-ppt",
  "pdf-to-image",
  "pdf-to-text",
  "pdf-to-pdfa",
]);

const pdfInspectionFeatures: FeatureId[] = [
  "split",
  "merge",
  "pdf-to-word",
  "pdf-to-excel",
  "compress",
  "encrypt",
  "delete-pages",
  "rotate-pdf",
  "organize-pdf",
  "unlock-pdf",
  "watermark",
  "page-numbers",
  "repair-pdf",
  "pdf-to-ppt",
  "pdf-to-image",
  "pdf-to-text",
  "flatten-pdf",
  "grayscale-pdf",
  "resize-pdf",
  "flip-pdf",
  "pdf-yatay-yap",
  "pdf-tablo-buyut",
  "alternate-mix-pdf",
  "deskew-pdf",
  "pdf-to-pdfa",
  "extract-images",
];






/** Fotoğraf bölümüne ait araç adresi mi (ortak foto kabuğu + kendi paneli olanlar). */
/** Aracın sol listede durduğu bölüm. */
const sectionOfSlug = (slug: string): "photo" | "video" => (isVideoHostSlug(slug) ? "video" : "photo");
const loadLastMediaTool = (m: WorkspaceMedia) => (m === "video" ? loadLastVideoTool() : loadLastPhotoTool());
const saveLastMediaTool = (slug: string) => (isVideoHostSlug(slug) ? saveLastVideoTool(slug) : saveLastPhotoTool(slug));

/** Fotoğraf YA DA video bölümünün aracı. */
function isPhotoSectionSlug(slug: string): boolean {
  return isVideoHostSlug(slug) || isPhotoHostSlug(slug) || slug === "gorsel-sikistir" || slug === "gorsel-boyutlandir" || slug === "basvuru-fotografi-hazirla";
}

function App() {
  useToolSeoReady(); // araç SEO metinleri ana sayfada geç indirilir; gelince yeniden çiz
  const { language, setLanguage, setLanguageAuto, detectInitialLanguage } =
    usePreferredLanguage();
  const {
    user,
    accessToken,
    isAuthenticated,
    isRestoring,
    logout,
    login,
    register,
    updatePreferredLanguage,
    updateProfile,
    changePassword,
    setInitialPassword,
    completeOAuthLogin,
    clearSession,
    refreshSession,
  } = useAuthSession();
  // Uzun arka plan işlerinde (15 dk'yı aşabilir) en güncel erişim anahtarı için; render kapanışlarındaki eski değer 401 veriyordu.
  const accessTokenLiveRef = useRef<string | null>(accessToken ?? null);
  accessTokenLiveRef.current = accessToken ?? null;

  // Oturum (e-posta, Google, geri yükleme) kurulunca dil kuralı: elle seçim > tarayıcı dili > hesap.
  // Hesaptaki kayıt (çoğu hesapta varsayılan "en") sayfa dilini ezmez; aksine hesap bu dile eşitlenir.
  const languageSyncedForUser = useRef<string | null>(null);
  // Gizlilik: giriş yönlendirmesi için geçici saklanıp teslim edilmeyen/süresi dolan dosyalar uygulama açılırken silinir.
  useEffect(() => {
    void purgeExpiredScans();
  }, []);

  useEffect(() => {
    if (!isAuthenticated || !user || !accessToken) return;
    if (languageSyncedForUser.current === user.id) return;
    languageSyncedForUser.current = user.id;
    if (isEnglishPath(window.location.pathname)) return;
    const target = resolveLanguageAfterLogin(user.preferredLanguage);
    if (target !== language) setLanguageAuto(target);
    if (target !== user.preferredLanguage) {
      void updatePreferredLanguage(target).catch(() => undefined);
    }
  }, [isAuthenticated, user, accessToken, language, setLanguageAuto, updatePreferredLanguage]);

  const {
    isReady: isCookieConsentReady,
    prefs: cookiePrefs,
    savePreferences: saveCookiePreferences,
  } = useCookieConsent();
  const { cms, site, TOOLSPublic, flags, runtimeHydrated } = useSettings();
  const [view, setView] = useState<AppView>(getInitialViewFromLocation);
  // Açık/koyu tema: tercih yalnız açık temanın hazır olduğu ekranlarda uygulanır (bkz. lib/theme.ts).
  const [themePref] = useThemePreference();
  useEffect(() => {
    const ready = isLightReady(view, window.location.pathname);
    setLightReady(ready);
    applyTheme(themePref === "light" && ready ? "light" : "dark");
  });
  // Oturum açık kullanıcıyı ilk açılışta landing yerine dashboard'a yönlendirme guard'ı
  // (yalnız bir kez; oturum içi ana sayfaya dönüşü bozmaz).
  const didBootRedirectRef = useRef(false);
  const [legalBackView, setLegalBackView] = useState<NonLegalView>("landing");
  const [selectedFeatureId, setSelectedFeatureId] = useState<FeatureId>(() =>
    typeof window !== "undefined"
      ? readInitialWorkspaceToolSelection(window.location.pathname)
      : "split",
  );
  // Sekmeli bölümlerde (UDF, belge dönüştürme) açık sekmenin adı; başlık onu gösterir.
  const [udfTab, setUdfTab] = useState<string>("udf-to-pdf");
  const [docTab, setDocTab] = useState<string>("txt-to-pdf");
  /** Metin ve UDF ailesi tek panelde sekmeli: hangi araca gidildiyse o sekme açılsın. */
  const selectFamilyTab = useCallback((slug: string) => {
    if (SPECIAL_TOOL_PANELS[slug] === "docconv") setDocTab(slug);
    else if (SPECIAL_TOOL_PANELS[slug] === "udf") setUdfTab(slug);
  }, []);
  const openFamilyTab = (slug: string) => {
    selectFamilyTab(slug);
    window.history.replaceState({}, "", withLangPrefix(`/tools/${slug}`, language));
  };
  const [contentPanel, setContentPanel] = useState<ContentPanel>(() =>
    typeof window !== "undefined" ? (accountPanelFromPath(window.location.pathname) ?? "tool") : "tool",
  );
  // Çalışma alanı türü (PDF / Fotoğraflar / Video) — soldaki araç listesini belirler.
  const [workspaceMedia, setWorkspaceMedia] = useState<WorkspaceMedia>(() => loadWorkspaceMedia());
  const [photoSlug, setPhotoSlug] = useState<string>("resim-donusturucu");
  const openPhotoTool = (slug: string) => {
    setMergeShareReady(null);
    setMergeShare(null);
    const own: Record<string, ContentPanel> = {
      "gorsel-sikistir": "compress-image",
      "gorsel-boyutlandir": "resize-image",
      "basvuru-fotografi-hazirla": "application-photo-maker",
      "kimlik-karti-tek-sayfa": "idcard",
    };
    if (own[slug]) {
      setContentPanel(own[slug]);
    } else {
      setPhotoSlug(slug);
      setContentPanel("photo-tool");
    }
  };
  // Fotoğraf aracından başka bir fotoğraf aracına geçince de içerik en üste dönsün.
  useEffect(() => {
    dashboardScrollRef.current?.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, [photoSlug]);
  const photoActiveSlug: string | null =
    contentPanel === "photo-tool" ? photoSlug
    : contentPanel === "compress-image" ? "gorsel-sikistir"
    : contentPanel === "resize-image" ? "gorsel-boyutlandir"
    : contentPanel === "application-photo-maker" ? "basvuru-fotografi-hazirla"
    : contentPanel === "idcard" ? "kimlik-karti-tek-sayfa"
    : null;
  const changeWorkspaceMedia = (m: WorkspaceMedia) => {
    setWorkspaceMedia(m);
    saveWorkspaceMedia(m);
    if (m !== "pdf" && (!photoActiveSlug || sectionOfSlug(photoActiveSlug) !== m)) openPhotoFromMenu(loadLastMediaTool(m));
    if (m === "pdf" && photoActiveSlug) {
      pushToolPath(toolSlugForFeature(selectedFeatureId));
      setContentPanel("tool");
    }
  };
  const rememberSection = (m: WorkspaceMedia) => {
    setWorkspaceMedia(m);
    saveWorkspaceMedia(m);
  };
  /** Kullanıcı fotoğraf tarafından geldiyse çalışma alanını son kullandığı fotoğraf aracıyla açar. */
  const reopenPhotoSection = (pendingTool?: string | null): boolean => {
    const fromTool = pendingTool && isPhotoSectionSlug(pendingTool) ? pendingTool : null;
    const media = loadWorkspaceMedia();
    if (!fromTool && (pendingTool || media === "pdf")) return false;
    const slug = fromTool ?? loadLastMediaTool(media);
    rememberSection(sectionOfSlug(slug));
    openPhotoTool(slug);
    window.history.replaceState({}, "", withLangPrefix(`/tools/${slug}`, language));
    return true;
  };
  useEffect(() => {
    if (photoActiveSlug && photoActiveSlug !== "kimlik-karti-tek-sayfa") saveLastMediaTool(photoActiveSlug);
  }, [photoActiveSlug]);
  // Dashboard içerik bölgesi kaydırma kabı (sayfa değil, bu bölge kayar).
  const dashboardScrollRef = useRef<HTMLDivElement>(null);
  // Yasal sayfa / Hakkımızda'ya gitmeden önceki kaydırma konumu (geri dönüşte geri yüklenir).
  const savedScrollRef = useRef<{ page: number; shell: number } | null>(null);
  const [activeSidebar, setActiveSidebar] = useState<SidebarToolId>(() =>
    typeof window !== "undefined"
      ? readInitialWorkspaceToolSelection(window.location.pathname)
      : "split",
  );
  // Araç/panel değişince içerik bölgesini en üste al (sayfa artık kaymadığı için
  // window.scrollTo yetmez; kaydırma .app-shell__scroll bölgesinde oluyor).
  useEffect(() => {
    dashboardScrollRef.current?.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, [contentPanel, activeSidebar]);
  const [submitting, setSubmitting] = useState(false);
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState("");
  const [registrationSuccessBanner, setRegistrationSuccessBanner] = useState<
    string | null
  >(null);
  const [subscriptionSummary, setSubscriptionSummary] =
    useState<SubscriptionSummary | null>(null);
  const [subscriptionLoading, setSubscriptionLoading] = useState(false);
  // Plan bilgisi alınamadı (429/500/ağ): kilitli araçlar AÇIK görünmemeli (güvenli taraf).
  const [subscriptionFailed, setSubscriptionFailed] = useState(false);
  const retrySubscriptionRef = useRef<(() => void) | null>(null);
  const [paymentSuccessModal, setPaymentSuccessModal] = useState<{
    planName: string | null;
    addedSeats?: number;
  } | null>(null);
  const [userBalance, setUserBalance] = useState<UserBalance | null>(null);
  const [balanceLoading, setBalanceLoading] = useState(false);
  // Bakiye/kota alınamadı (429/ağ): üst çubuk kaybolmasın, "alınamadı" + yeniden dene göstersin.
  const [balanceFailed, setBalanceFailed] = useState(false);
  const [balanceRetryNonce, setBalanceRetryNonce] = useState(0);
  const [workspaceSlateNonce, setWorkspaceSlateNonce] = useState(0);
  const [uploadsAll, setUploads] = useState<UploadItem[]>([]);
  // Plan merdiveni: birleştirme ve görselden PDF'te dosya sayısı pakete bağlıdır. ENGELLEMEZ: ilk N dosya işlenir,
  // fazlası listede görünmez ve yanında "Paketleri gör" bilgisi çıkar (PlanLimitNotice).
  const planTier = useCurrentTier();
  const uploadCountTable = selectedFeatureId === "merge" ? MERGE_FILE_LIMITS : selectedFeatureId === "image-to-pdf" ? IMAGE_TO_PDF_LIMITS : null;
  const uploadCountCap = uploadCountTable ? uploadCountTable[planTier] : Infinity;
  const uploads = useMemo(() => (uploadsAll.length > uploadCountCap ? uploadsAll.slice(0, uploadCountCap) : uploadsAll), [uploadsAll, uploadCountCap]);
  const uploadCountNotice =
    uploadCountTable && uploadsAll.length > uploadCountCap
      ? overLimitSentence({ table: uploadCountTable, tier: planTier, language, nounTr: selectedFeatureId === "merge" ? "dosya" : "görsel", nounEn: selectedFeatureId === "merge" ? "files" : "images", verbTr: selectedFeatureId === "merge" ? "birleştirilir" : "PDF'e konur", verbEn: selectedFeatureId === "merge" ? "merged" : "put into one PDF" })
      : null;
  const [batchFiles, setBatchFiles] = useState<File[]>([]);
  const [password, setPassword] = useState("");
  const [inputPassword, setInputPassword] = useState("");
  const [pagesText, setPagesText] = useState("");
  const [pagesError, setPagesError] = useState("");
  const [splitMode, setSplitMode] = useState("single");
  const splitDraftStorageKey = useMemo(() => {
    const f = uploads[0]?.file;
    if (!f) {
      return null;
    }
    return `nb_pdf_workspace_split::${f.name}::${f.size}`;
  }, [uploads[0]?.file.name, uploads[0]?.file.size]);

  useEffect(() => {
    if (selectedFeatureId !== "split" || !splitDraftStorageKey) {
      return;
    }
    try {
      const raw = localStorage.getItem(splitDraftStorageKey);
      if (!raw) {
        return;
      }
      const p = JSON.parse(raw) as { pagesText?: string; splitMode?: string };
      if (typeof p.pagesText === "string") {
        setPagesText(p.pagesText);
      }
      if (p.splitMode === "single" || p.splitMode === "separate") {
        setSplitMode(p.splitMode);
      }
    } catch {
      /* ignore */
    }
  }, [selectedFeatureId, splitDraftStorageKey]);

  useEffect(() => {
    if (selectedFeatureId !== "split" || !splitDraftStorageKey) {
      return;
    }
    try {
      localStorage.setItem(
        splitDraftStorageKey,
        JSON.stringify({ pagesText, splitMode, v: 1 }),
      );
    } catch {
      /* ignore */
    }
  }, [pagesText, splitMode, selectedFeatureId, splitDraftStorageKey]);

  const [outputPassword, setOutputPassword] = useState("");
  const [deletePagesText, setDeletePagesText] = useState("");
  const [deletePagesError, setDeletePagesError] = useState("");
  const [rotateDeg, setRotateDeg] = useState("90");
  const [rotatePagesOnly, setRotatePagesOnly] = useState("");
  const [unlockOpenPassword, setUnlockOpenPassword] = useState("");
  const [watermarkPhrase, setWatermarkPhrase] = useState("TASLAK");
  const [watermarkColor, setWatermarkColor] = useState("#8C8C8C");
  const [watermarkFont, setWatermarkFont] = useState("helv");
  const [watermarkOpacity, setWatermarkOpacity] = useState("0.15");
  const [watermarkRotation, setWatermarkRotation] = useState("45");
  const [watermarkImage, setWatermarkImage] = useState<File | null>(null);
  const [watermarkPosition, setWatermarkPosition] = useState("center");
  const [watermarkSize, setWatermarkSize] = useState("70");
  const [watermarkFrom, setWatermarkFrom] = useState("1");
  const [watermarkTo, setWatermarkTo] = useState("");
  const [pageNumStart, setPageNumStart] = useState("1");
  const [pageNumPos, setPageNumPos] = useState<string>("footer");
  const [pageNumFmt, setPageNumFmt] = useState<
    "plain" | "page" | "of" | "page-of" | "none"
  >("plain");
  const [pageNumSize, setPageNumSize] = useState("9");
  const [pageNumColor, setPageNumColor] = useState("#666666");
  const [pageNumFrom, setPageNumFrom] = useState("1");
  const [pageNumTo, setPageNumTo] = useState("");
  const [headerFooterTexts, setHeaderFooterTexts] = useState<Record<string, string>>({});
  const [miniOptions, setMiniOptions] = useState<MiniToolOptions>(DEFAULT_MINI_OPTIONS);
  const [splitEveryN, setSplitEveryN] = useState("2");
  const [splitMaxMb, setSplitMaxMb] = useState("5");
  const [compressQuality, setCompressQuality] = useState<
    "auto" | "low" | "medium" | "high"
  >("auto");
  /** PDF sıkıştırma hedef boyutu (KB); 0 = hedef yok, kalite menüsü geçerli. */
  const [compressTargetKb, setCompressTargetKb] = useState(0);
  /** Hedefe inilemezse sayfaları görüntüye çevirmeye izin (yazı seçilemez olur). */
  const [compressAllowRaster, setCompressAllowRaster] = useState(false);
  const lastRunCompressTargetKbRef = useRef(0);
  const lastRunCompressRasterRef = useRef(false);
  /** Son işte plan sayfa sınırı yüzünden taranmış sayfaların bir kısmı okunmadı mı (PDF'ten Excel). */
  const lastRunOcrCapRef = useRef(false);
  const [pdfToImgFmt, setPdfToImgFmt] = useState("jpg");
  const [pdfToImgPages, setPdfToImgPages] = useState("");
  /** PDF/A uyumluluk düzeyi — 2b çoğu kurumun istediği düzey. */
  const [pdfaVersion, setPdfaVersion] = useState("2b");
  // Görsel kalitesi: uzun belgelerde sunucu çözünürlüğü kendiliğinden düşürüyor;
  // bu seçim kullanıcının baskı kalitesi isteyebilmesi (ya da hız için düşürmesi)
  // için var.
  const [pdfToImgQuality, setPdfToImgQuality] = useState("normal");
  const [htmlToPdfMode, setHtmlToPdfMode] = useState<"url" | "html">("url");
  const [htmlToPdfUrl, setHtmlToPdfUrl] = useState("");
  const [htmlToPdfRaw, setHtmlToPdfRaw] = useState(
    "<html><body><p>Merhaba</p></body></html>",
  );
  const [mergeJob, setMergeJob] = useState<MergeJobStatus | null>(null);
  /** Birleştirme dışı araçlarda ETA / süre göstergesi için başlangıç zamanı ve dosya boyutu. */
  const [toolRunStartedAt, setToolRunStartedAt] = useState<number | null>(null);
  /**
   * Son çalıştırmanın GİRDİ boyutu. İşlem bitince sonuç ekranında "şu kadardan
   * bu kadara indi" diyebilmek için tutulur; `toolRunFileBytes` state'i işlem
   * biter bitmez sıfırlandığı için indirme tamamlandığında elde kalmıyor.
   */
  const lastRunInputBytesRef = useRef(0);
  const [toolRunFileBytes, setToolRunFileBytes] = useState(0);
  const [toolRunClock, setToolRunClock] = useState(0);
  const [toolProgressSuccess, setToolProgressSuccess] =
    useState<ToolProgressSuccessState | null>(null);
  const toolProgressSuccessRef = useRef(toolProgressSuccess);
  /** When true, the next `selectedFeatureId` change skips `disposeToolProgressSuccess` (payment resume navigation). */
  const suppressDisposeSuccessOnFeatureChangeRef = useRef(false);
  const lastRestoredResumeTsRef = useRef(0);
  const toolProgressDisposeRef = useRef<(() => void) | null>(null);
  const toolRunAbortRef = useRef<AbortController | null>(null);
  /** Watchdog: POST/GET fetch zaman aşımı — `AbortError` ile kullanıcı iptalini ayırt etmek için. */
  const genericToolStalemateTriggeredRef = useRef(false);
  const mergeFlowAbortRef = useRef<AbortController | null>(null);
  const [mergePointerDraggingId, setMergePointerDraggingId] = useState<
    string | null
  >(null);
  const [mergeDragOverIndex, setMergeDragOverIndex] = useState<number | null>(
    null,
  );
  const [mergeDragSlotPx, setMergeDragSlotPx] = useState(140);
  const mergePointerActiveRef = useRef<{
    sourceIndex: number;
    itemId: string;
    pointerId: number;
    offsetX: number;
    offsetY: number;
    ghost: HTMLElement;
    cardEl: HTMLDivElement;
  } | null>(null);
  const mergeDragHoverIndexRef = useRef<number | null>(null);
  const mergePollHandledRef = useRef(false);
  /** Poll effect yeniden işlendiğinde (dil vb.) `handled` sıfırı tekrarlama — aynı `job_id` ise koru (çift başarı bildirimi). */
  const mergePollingActiveJobIdRef = useRef<string | null>(null);
  /** Bu oturuma göre yükleme zaman aşımı (yüklenmezse çıkış). */
  const mergePollingStartedMsRef = useRef(0);
  const mergeJobLatestRef = useRef<MergeJobStatus | null>(null);
  const mergePollInFlightRef = useRef(false);
  const mergeListScrollRef = useRef<HTMLDivElement | null>(null);
  /** `createMergeJob` SaaS preview payload — shown on gated merge download bar. */
  const mergeSaasGatingRef = useRef<SaaSGating | null>(null);
  const [mergeVerifyingId, setMergeVerifyingId] = useState<string | null>(null);
  const [mergeSnapId, setMergeSnapId] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  // Ekran okuyucu duyuruları için kalıcı aria-live bölgeleri (DOM'da her zaman var olmalı).
  useEffect(() => {
    const ensure = (id: string, politeness: "polite" | "assertive") => {
      if (document.getElementById(id)) return;
      const el = document.createElement("div");
      el.id = id;
      el.setAttribute("aria-live", politeness);
      el.setAttribute("aria-atomic", "true");
      // Görsel olarak gizle ama ekran okuyuculardan saklamak için display:none KULLANMA.
      el.style.cssText = "position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0;";
      document.body.appendChild(el);
    };
    ensure("nb-toast-polite", "polite");
    ensure("nb-toast-assertive", "assertive");
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = toast.type === "error" ? "nb-toast-assertive" : "nb-toast-polite";
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = `${toast.title}. ${toast.detail}`;
    const timer = setTimeout(() => { el.textContent = ""; }, 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  // /contact adresiyle gelen ziyaretçide iletişim penceresi doğrudan açılır.
  const [contactModalOpen, setContactModalOpen] = useState(
    () => typeof window !== "undefined" && /^(\/en)?\/contact\/?$/.test(window.location.pathname),
  );
  const [changePasswordModalOpen, setChangePasswordModalOpen] = useState(false);
  const isTeamMember = Boolean(user?.isTeamMember);
  // DEMO HESABI (demo değilse null). Paket değişince / ödeme sonrası hemen yeniden okunur.
  const { demo, reload: reloadDemo } = useDemoAccount(
    isAuthenticated ? (accessToken ?? null) : null,
    user?.id ?? null,
    `${user?.plan}|${userBalance?.plan}|${userBalance?.subscriptionExpiry ?? ""}|${paymentSuccessModal?.planName ?? ""}`,
  );
  const demoActive = demo?.status === "ACTIVE";
  /** İlk giriş onayı, durum bilgisi ya da ilk şifre değişikliği bekliyorsa çalışma alanı kapalıdır. */
  const demoGateScreen = demoGate(demo);
  // Plan bilgisini uygulama geneline duyur — sonuç ekranındaki üyelik daveti
  // ücretli aboneye çıkmasın (araçların çoğu kimlik bilgisini prop almıyor).
  useEffect(() => {
    // Admin her zaman en üst düzey (Business) özelliklerle çalışır.
    setCurrentPlan(user?.role === "ADMIN" ? "BUSINESS" : (user?.plan ?? null), Boolean(user?.isTeamMember), user?.cvPassUntil ?? null, user?.role === "ADMIN" || demoActive, user?.role === "ADMIN");
  }, [user?.plan, user?.role, user?.isTeamMember, user?.cvPassUntil, demoActive]);
  // Plan merdiveni çalışma anı değerleri (panel geçersiz kılma dahil) açılışta bir kez yüklenir.
  useEffect(() => {
    preloadPlanRuntime();
  }, []);
  // Boyut sınırını da duyur: kendi yükleme alanını çizen araçlar plana göre sınır göstersin.
  useEffect(() => {
    setFileLimitMB(isAuthenticated ? currentFileLimitMB() : GUEST_FILE_LIMIT_MB, !isAuthenticated);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- currentFileLimitMB aşağıdaki değerlerden hesaplanır
  }, [isAuthenticated, user?.role, userBalance?.fileSizeLimitMB, subscriptionSummary?.currentPlan.name]);
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  // Fiyat sayfasında seçilip kayıt/girişten sonra ödeme adımına dönülecek paket (lib/pendingPlan.ts).
  const [pendingPlanId, setPendingPlanId] = useState<PendingPlanId | null>(null);
  // Yükseltme modalını hangi aracın (payment_required) açtığı — modalda o araca özgü
  // bağlam banner'ı gösterip dönüşümü artırmak için. Modal kapanınca temizlenir.
  const [upgradeReasonTool, setUpgradeReasonTool] = useState<string | null>(null);
  // 402'nin sebebi: günlük/aylık hak dolduysa modal "araç ücretli" demesin, hakkın bittiğini söylesin.
  const [upgradeReasonKind, setUpgradeReasonKind] = useState<"daily" | "monthly" | null>(null);
  // E-posta indirim kuponu (?coupon=…) — ödeme özetinde otomatik uygulanır. sessionStorage
  // ile login'den sağ çıkar (girişsiz kullanıcı önce giriş yapar).
  const [pendingCoupon, setPendingCoupon] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem("nb_pending_coupon");
    } catch {
      return null;
    }
  });
  // E-posta CTA deep-link'i: ?upgrade=1 → fiyatlandırma/upgrade panelini aç. Checkout
  // recovery + upgrade e-postalarının butonları buraya iner. Girişli değilse
  // nb_pending_upgrade set edilir → giriş sonrası mevcut akış paneli açar (login'den sağ çıkar).
  const upgradeDeepLinkHandledRef = useRef(false);
  useEffect(() => {
    if (upgradeDeepLinkHandledRef.current || isRestoring) return;
    let wantsUpgrade = false;
    let coupon: string | null = null;
    try {
      const params = new URLSearchParams(window.location.search);
      wantsUpgrade = params.get("upgrade") === "1";
      const c = params.get("coupon");
      coupon = c && c.trim() ? c.trim() : null;
    } catch {
      /* yoksay */
    }
    if (!wantsUpgrade && !coupon) return;
    upgradeDeepLinkHandledRef.current = true;
    // Kuponu sakla (login'den sağ çıkması için) + otomatik uygulama için state'e al.
    if (coupon) {
      setPendingCoupon(coupon);
      try {
        sessionStorage.setItem("nb_pending_coupon", coupon);
      } catch {
        /* private mode */
      }
    }
    // URL'den ?upgrade ve ?coupon parametrelerini temizle (yenilemede tekrar tetiklenmesin).
    try {
      const u = new URL(window.location.href);
      u.searchParams.delete("upgrade");
      u.searchParams.delete("coupon");
      window.history.replaceState({}, "", `${u.pathname}${u.search}${u.hash}`);
    } catch {
      /* yoksay */
    }
    if (!wantsUpgrade) return;
    if (isAuthenticated) {
      setView("web");
      setActiveSidebar("subscription");
      setContentPanel("subscription");
      setUpgradeModalOpen(true);
    } else {
      // Giriş yoksa: bayrağı bırak — giriş sonrası post-login akışı (nb_pending_upgrade)
      // abonelik panelini açar. Kullanıcı normal giriş/kayıt UI'ından devam eder.
      try {
        sessionStorage.setItem("nb_pending_upgrade", "1");
      } catch {
        /* private mode */
      }
    }
  }, [isRestoring, isAuthenticated]);

  // Oturum AÇIK kullanıcı siteyi/PWA'yı açtığında ana sayfa (landing) yerine DOĞRUDAN
  // çalışma alanına gitsin — amaç iş yapmak, landing'in anlamı yok. Yalnız İLK AÇILIŞTA
  // bir kez çalışır (guard) → oturum içinde logoya tıklayıp ana sayfaya dönmeyi BOZMAZ.
  // Misafirde landing korunur. `?home=1` ile bu davranış atlanır (ana sayfayı görmek isteyen).
  useEffect(() => {
    if (didBootRedirectRef.current) return;
    if (isRestoring) return; // oturum geri yüklenene kadar bekle
    didBootRedirectRef.current = true; // yalnız ilk çözümde bir kez tüket
    if (!isAuthenticated || view !== "landing") return;
    // /pricing paylaşılabilir bir sayfa: giriş yapmış kullanıcı da fiyatları görebilsin (çalışma alanına atma).
    if (stripLangPrefix(window.location.pathname.replace(/\/+$/, "")) === "/pricing") return;
    try {
      if (new URLSearchParams(window.location.search).get("home") === "1") return;
    } catch {
      /* yoksay */
    }
    setView("web");
    // Hesap ekranı adresiyle açıldıysa (ör. /hesap/profil) o ekranı aç; adresi /workspace'e çevirme.
    const hesapEkrani = accountPanelFromPath(window.location.pathname);
    if (hesapEkrani) {
      setContentPanel(hesapEkrani);
      if (hesapEkrani === "subscription") setActiveSidebar("subscription");
      return;
    }
    try {
      window.history.replaceState({}, "", "/workspace");
    } catch {
      /* yoksay */
    }
     
    if (!hesapEkrani) reopenPhotoSection();
  }, [isRestoring, isAuthenticated, view]);

  // ── İlk giren kullanıcıya ürün turu (spotlight onboarding) ──────────────────
  // İlk kez çalışma alanına giren kayıtlı kullanıcıya arayüzü adım adım tanıtır.
  // localStorage ile bir kez; `?tour=1` ile her zaman yeniden başlatılabilir (replay).
  const [tourOpen, setTourOpen] = useState(false);
  const tourStartedRef = useRef(false);
  const { isMobileOrTablet } = useResponsive();

  // Dar masaüstü penceresi (768–1279px) — ör. Windows'ta uygulamayı ekranın yarısına
  // yerleştirmek. Bu aralıkta 240px'lik sabit araç çubuğu içeriği (PDF önizleme)
  // eziyordu; artık sidebar içeriğin ÜSTÜNDE açılıp kapanan bir panele dönüşür.
  const [narrowShell, setNarrowShell] = useState(
    () => typeof window !== "undefined" && window.innerWidth >= 768 && window.innerWidth < 1280,
  );
  const [toolsPanelOpen, setToolsPanelOpen] = useState(false);
  // Masaüstünde araç çubuğunu gizleyip içeriği genişletme (yalnızca arayüz tercihi; sayfa yenilenince korunur, site kapatılıp açılınca varsayılan olarak açık gelir).
  const [toolsCollapsed, setToolsCollapsed] = useState<boolean>(() => {
    try { return sessionStorage.getItem("nb_tools_collapsed") === "1"; } catch { return false; }
  });
  const changeToolsCollapsed = (v: boolean) => {
    setToolsCollapsed(v);
    try { sessionStorage.setItem("nb_tools_collapsed", v ? "1" : "0"); } catch { /* kapalı olabilir */ }
  };
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px) and (max-width: 1279.98px)");
    const onChange = (e: MediaQueryListEvent) => setNarrowShell(e.matches);
    setNarrowShell(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  useEffect(() => {
    // Pencere genişleyince/daralınca panel açık kalmasın (dar modda varsayılan kapalı).
    if (!narrowShell) setToolsPanelOpen(false);
  }, [narrowShell]);

  const tourSteps: TourStep[] = useMemo(() => {
    const t = language === "tr";
    const m = isMobileOrTablet; // mobil/tablet → menü-tabanlı, telefona özel metin
    return [
      {
        // Desktop sidebar (lg) gizliyse mobil araç-menüsü çubuğuna düşer.
        selector: ['[data-tour="tools"]', '[data-tour="tools-mobile"]'],
        placement: "auto",
        title: t ? "Araçların burada" : "Your tools live here",
        body: t
          ? m
            ? "Üstteki menüye dokun ve ihtiyacın olan aracı seç — birleştir, dönüştür, sıkıştır ve daha fazlası."
            : "İhtiyacın olan aracı buradan seç — birleştir, dönüştür, sıkıştır, imzala ve daha fazlası."
          : m
            ? "Tap the menu at the top and pick the tool you need — merge, convert, compress and more."
            : "Pick the tool you need here — merge, convert, compress, sign and more.",
      },
      {
        selector: "#nb-workspace-tool-form",
        placement: "auto",
        title: t ? "Dosyanı ekle" : "Add your file",
        body: t
          ? m
            ? "Dosyanı buraya yükle; gerekli ayarlar hemen altında görünür."
            : "Dosyanı buraya sürükle ya da tıklayıp yükle; gerekli ayarları da burada yaparsın."
          : m
            ? "Upload your file here; the options appear right below."
            : "Drag your file here or click to upload; set any options right here.",
      },
      {
        selector: '[data-tour="process"]',
        placement: "top",
        title: t ? "İşle ve indir" : "Process & download",
        body: t
          ? "Hazır olunca bu butona bas — sonucun birkaç saniyede hazırlanıp indirilir."
          : "When ready, hit this button — your result is prepared and downloaded in seconds.",
      },
      {
        selector: '[data-tour="plan"]',
        placement: "bottom",
        title: t ? "Daha fazlası için yükselt" : "Upgrade for more",
        body: t
          ? "Yapay zekâ araçları, daha büyük dosyalar ve günlük sınırsız kullanım için planını buradan yükseltebilirsin."
          : "Unlock AI tools, larger files and no daily limit by upgrading here.",
      },
    ];
  }, [language, isMobileOrTablet]);
  const handleTourClose = useCallback(
    ({ completed, shown, dontShowAgain }: { completed: boolean; shown: boolean; dontShowAgain: boolean }) => {
      setTourOpen(false);
      if (dontShowAgain || completed) {
        // "Bir daha gösterme" ya da turu sonuna kadar izledi → kalıcı gizle.
        // Tamamlayan kullanıcıya turu bir daha açmak, öğrettiğimiz şeyi geri
        // almak gibi: her girişte aynı pencereyle karşılaşıyordu.
        try {
          localStorage.setItem("nb_tour_optout_v1", "1");
        } catch {
          /* private mode */
        }
      } else if (!shown) {
        // Hedefler hazır değildi → koşullar tekrar sağlanınca yeniden denensin.
        tourStartedRef.current = false;
      }
      // Gösterildi ama tamamlanmadı (atlandı): bu OTURUMDA bir daha açılmaz;
      // işaret `tourStartedRef` değil sessionStorage'dadır, çünkü ref sayfa
      // yenilenince sıfırlanıyor ve tur her yenilemede geri geliyordu.
    },
    [],
  );
  useEffect(() => {
    if (tourStartedRef.current || isRestoring) return;
    let forced = false;
    try {
      forced = new URLSearchParams(window.location.search).get("tour") === "1";
    } catch {
      /* yoksay */
    }
    if (forced) {
      try {
        const u = new URL(window.location.href);
        u.searchParams.delete("tour");
        window.history.replaceState({}, "", `${u.pathname}${u.search}${u.hash}`);
      } catch {
        /* yoksay */
      }
    }
    if (!isAuthenticated || view !== "web") return;
    // Admin'e OTOMATİK tur gösterilmez; ama ?tour=1 ile önizleme/replay admin'de de çalışır.
    if (!forced && user?.role === "ADMIN") return;
    // Kullanıcı "bir daha gösterme" demediyse tur HER GİRİŞTE gösterilir (opt-out mantığı).
    let optedOut = false;
    try {
      optedOut = localStorage.getItem("nb_tour_optout_v1") === "1";
    } catch {
      /* yoksay */
    }
    if (optedOut && !forced) return;
    // BU OTURUMDA zaten gösterildi mi? Eskiden tek engel `tourStartedRef`'ti;
    // o bir ref olduğu için sayfa her yenilendiğinde sıfırlanıyor ve tur tekrar
    // tekrar açılıyordu (canlıda görüldü: Pro kullanıcıda her yenilemede geldi,
    // üstelik pencere altındaki araca tıklamayı da engelliyordu).
    let gosterildiBuOturumda = false;
    try {
      gosterildiBuOturumda = sessionStorage.getItem("nb_tour_shown_session") === "1";
    } catch {
      /* private mode */
    }
    if (gosterildiBuOturumda && !forced) return;
    // Kendi tam ekran ekranı olan araçlarda (PDF Düzenle, İmzala, İşaretle…)
    // turu hiç başlatma: adımların hedefleri orada yok, tur "1/1"e düşüyor ve
    // üstteki katman aracın kendisine tıklamayı engelliyor.
    if (contentPanel !== "tool" && !forced) return;
    tourStartedRef.current = true;
    try {
      sessionStorage.setItem("nb_tour_shown_session", "1");
    } catch {
      /* private mode */
    }
    // Layout (sidebar/form) otursun diye kısa gecikme sonra başlat.
    const timer = window.setTimeout(() => setTourOpen(true), 900);
    return () => window.clearTimeout(timer);
  }, [isAuthenticated, isRestoring, view, user?.role, contentPanel]);

  // Masaüstü/telefon ayrımı (isMobileOrTablet yukarıda, tur adımlarından önce tanımlı).
  // Tarayıcı "Pro'ya Geç" (misafir) → tam sayfaya gitmeden ÜSTTE açılan giriş/kayıt.
  // Böylece tarama kaybolmaz; "Geri" ile taramaya dönülür, giriş sonrası abonelik açılır.
  const [scannerAuthMode, setScannerAuthMode] = useState<"login" | "register" | null>(null);
  /**
   * Tarayıcıdan açılan giriş ekranının AMACI: "upgrade" → giriş sonrası abonelik
   * paneli açılır; "save" → kullanıcı taramasını hesabına kaydetmek istiyor, bu
   * yüzden panele YÖNLENDİRİLMEZ; aynı sonuç ekranında kalır ve kayıt tamamlanır.
   */
  const scannerAuthIntentRef = useRef<"upgrade" | "save">("upgrade");
  // Belge Tarayıcı (giriş yapmış kullanıcı — workspace'te de erişilebilir).
  const [scannerOpen, setScannerOpen] = useState(false);
  // PDF Merkezi — PWA "PDF ile aç" (file_handlers) ile gelen PDF burada açılır.
  const [pdfHubFile, setPdfHubFile] = useState<File | null>(null);
  // Bir araca aktarılmayı bekleyen taranan/açılan PDF (IndexedDB'den bir kez yüklenir).
  const [pendingToolFile, setPendingToolFile] = useState<File | null>(null);
  /** Aynı dosyanın iki effect koşusunda birden teslim edilmesini önler. */
  const deliveringRef = useRef(false);
  /**
   * Taramalarım/Belge Tarayıcı → araç aktarımı: dosya, kullanıcı onay penceresinde
   * "Tamam"a basana kadar burada bekler (araç açılır ama dosya yüklenmez).
   */
  const [scanTransfer, setScanTransfer] = useState<
    { file: File; toolId: string; mode: "form" | "panel" } | null
  >(null);
  const scanTransferRef = useRef(scanTransfer);
  scanTransferRef.current = scanTransfer;
  /** Onaylanan aktarım sayacı — takeScannedPdf effect'i teslim edilmiş dosyayı silmesin. */
  const scanDeliveryCountRef = useRef(0);
  /**
   * Bekleyen dosyanın HANGİ araca teslim edildiği. Teslim effect'i tam sayfa
   * yüklemede birkaç kez koşuyor; ilk koşu dosyayı verdikten sonra sıradaki koşu
   * IndexedDB'yi boş bulup aynı dosyayı siliyordu. Aynı araçtaysak silmeyi atlıyoruz.
   */
  const deliveredForRef = useRef<{ slug: string; file: File } | null>(null);
  const [aiModal, setAiModal] = useState<"summarize" | "chat" | "extract" | "translate" | "batch" | "compare" | "redact" | "contract" | "photo" | "quiz" | null>(null);
  const [upgradeNudgeLoadingHidden, setUpgradeNudgeLoadingHidden] =
    useState(false);
  const [upgradeNudgePostSuccessHidden, setUpgradeNudgePostSuccessHidden] =
    useState(false);
  const subscriptionSummaryRef = useRef<SubscriptionSummary | null>(null);
  const userRef = useRef(user);
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactMessage, setContactMessage] = useState("");
  const [contactWebsite, setContactWebsite] = useState("");
  const [contactError, setContactError] = useState("");
  const [contactSubmitting, setContactSubmitting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const inspectRunRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);
  const toastIdRef = useRef(0);
  const contactSubmitInFlightRef = useRef(false);
  /** Ensures `/fake-payment/success` confirm runs once per navigation to that path. */
  const fakePaymentSuccessHandledRef = useRef(false);
  /** Skips one `persistWorkspaceTool` effect run so a post-download atomic reset isn't overwritten by stale tool id. */
  const persistWorkspaceSkipRef = useRef(false);
  /** One-shot: user acknowledged PDF→Excel table-structure warning. */
  const excelConfirmRef = useRef(false);
  const [excelDialogOpen, setExcelDialogOpen] = useState(false);
  const scannedWordConfirmRef = useRef(false);
  const [scannedDialogOpen, setScannedDialogOpen] = useState(false);
  const [pageVisualModalOpen, setPageVisualModalOpen] = useState(false);
  // İşlemi başlatan ana buton — görsel seçici «Tamam» ile kapanınca odağı buraya
  // kaydır (misafir araçlarındaki davranışın aynısı).
  const primaryActionRef = useRef<HTMLButtonElement | null>(null);
  const closePageVisualAndFocus = useCallback(() => {
    setPageVisualModalOpen(false);
    setTimeout(() => {
      const btn = primaryActionRef.current;
      if (btn && !btn.disabled) {
        btn.scrollIntoView({ behavior: "smooth", block: "center" });
        btn.focus({ preventScroll: true });
      }
    }, 140);
  }, []);
  const [pageVisualMode, setPageVisualMode] =
    useState<PdfPageVisualMode>("split");
  const [rotatePageRotations, setRotatePageRotations] = useState<
    Record<number, number>
  >({});
  const [organizePageOrder, setOrganizePageOrder] = useState<number[]>([]);
  const splitVisualAutoOpenedForUploadId = useRef<string | null>(null);
  const deleteVisualAutoOpenedForUploadId = useRef<string | null>(null);
  const rotateVisualAutoOpenedForUploadId = useRef<string | null>(null);
  const organizeVisualAutoOpenedForUploadId = useRef<string | null>(null);
  /** Blocks duplicate `/download` akışları (aynı iş için paralel GET). */
  const gatedDownloadInFlightKeysRef = useRef<Set<string>>(new Set());
  /**
   * Merge "Paylaş" dialog: filename + source of the bytes to share. `blob` is
   * set when we already fetched the file (post-download bar) → no re-fetch /
   * no extra entitlement charge; otherwise `jobId` is fetched on demand.
   */
  const [mergeShare, setMergeShare] = useState<{
    jobId?: string;
    /** Result-store tool source (every non-merge tool) — fetched on demand for the gated-preview "Paylaş". */
    resultId?: string;
    defaultName: string;
    blob?: Blob;
  } | null>(null);
  const [mergeShareBusy, setMergeShareBusy] = useState(false);
  /** Post-download "Dosyan indirildi — Paylaş?" bar; holds the already-downloaded bytes. */
  /** Arka plan işinin GERÇEK ilerlemesi (sayfa sayacı). Tahmini çubuğun yerine geçer. */
  const [toolJobProgress, setToolJobProgress] = useState<MergeJobStatus | null>(null);
  /** Dosya sunucuya yüklenirken yüzde (0-100); yükleme bitince null. */
  const [toolUploadPct, setToolUploadPct] = useState<number | null>(null);
  const [mergeShareReady, setMergeShareReady] = useState<{
    blob: Blob;
    filename: string;
    toolId?: FeatureId;
    /** Cihazda mı işlendi (sonuç panelindeki gizlilik cümlesi için). */
    onDevice?: boolean;
    /** İşleme giren dosyanın boyutu — sıkıştırmada kazancı göstermek için. */
    sourceBytes?: number;
    /** Sıkıştırmada istenen hedef boyut (KB); yoksa hedef kullanılmadı. */
    compressTargetKb?: number;
    /** Hedef boyutta görüntüye çevirmeye izin verilmiş miydi. */
    compressRasterAllowed?: boolean;
    /** Plan sayfa sınırı yüzünden taranmış sayfaların yalnız ilk N tanesi okundu. */
    ocrCapped?: boolean;
  } | null>(null);
  const prevSelectedFeatureIdRef = useRef<FeatureId | null>(null);
  const chainPendingRef = useRef<{ files: File[]; toolId: FeatureId } | null>(null);
  const [gatedHeroModalOpen, setGatedHeroModalOpen] = useState(false);
  const [gatedHeroResultId, setGatedHeroResultId] = useState<string | null>(
    null,
  );
  const [gatedHeroMergeJobId, setGatedHeroMergeJobId] = useState<string | null>(
    null,
  );

  useEffect(() => {
    const id = uploads[0]?.id;
    const n = uploads[0]?.pageCount;
    if (selectedFeatureId !== "split" || !id || !n) {
      return;
    }
    if (splitVisualAutoOpenedForUploadId.current === id) {
      return;
    }
    splitVisualAutoOpenedForUploadId.current = id;
    setPageVisualMode("split");
    setPageVisualModalOpen(true);
  }, [selectedFeatureId, uploads[0]?.id, uploads[0]?.pageCount]);

  useEffect(() => {
    const id = uploads[0]?.id;
    const n = uploads[0]?.pageCount;
    if (selectedFeatureId !== "delete-pages" || !id || !n) {
      return;
    }
    if (deleteVisualAutoOpenedForUploadId.current === id) {
      return;
    }
    deleteVisualAutoOpenedForUploadId.current = id;
    setPageVisualMode("delete");
    setPageVisualModalOpen(true);
  }, [selectedFeatureId, uploads[0]?.id, uploads[0]?.pageCount]);

  useEffect(() => {
    setRotatePageRotations({});
    rotateVisualAutoOpenedForUploadId.current = null;
    organizeVisualAutoOpenedForUploadId.current = null;
  }, [uploads[0]?.id]);

  useEffect(() => {
    const id = uploads[0]?.id;
    const n = uploads[0]?.pageCount;
    if (selectedFeatureId !== "rotate-pdf" || !id || !n) return;
    if (rotateVisualAutoOpenedForUploadId.current === id) return;
    rotateVisualAutoOpenedForUploadId.current = id;
    setPageVisualMode("rotate");
    setPageVisualModalOpen(true);
  }, [selectedFeatureId, uploads[0]?.id, uploads[0]?.pageCount]);

  useEffect(() => {
    const id = uploads[0]?.id;
    const n = uploads[0]?.pageCount;
    if (selectedFeatureId !== "organize-pdf" || !id || !n) return;
    if (organizeVisualAutoOpenedForUploadId.current === id) return;
    organizeVisualAutoOpenedForUploadId.current = id;
    setOrganizePageOrder((prev) => {
      if (prev.length === n && new Set(prev).size === n) return prev;
      return Array.from({ length: n }, (_, i) => i + 1);
    });
    setPageVisualMode("organize");
    setPageVisualModalOpen(true);
  }, [selectedFeatureId, uploads[0]?.id, uploads[0]?.pageCount]);

  useEffect(() => {
    const prev = prevSelectedFeatureIdRef.current;
    prevSelectedFeatureIdRef.current = selectedFeatureId;
    if (prev === null || prev === selectedFeatureId) {
      return;
    }
    setPageVisualModalOpen(false);
    if (selectedFeatureId !== "split") {
      splitVisualAutoOpenedForUploadId.current = null;
    }
    if (selectedFeatureId !== "delete-pages") {
      deleteVisualAutoOpenedForUploadId.current = null;
    }
    if (selectedFeatureId === "split") {
      setPageVisualMode("split");
    } else if (selectedFeatureId === "delete-pages") {
      setPageVisualMode("delete");
    } else if (selectedFeatureId === "rotate-pdf") {
      setPageVisualMode("rotate");
    } else if (selectedFeatureId === "organize-pdf") {
      setPageVisualMode("organize");
    } else {
      setPageVisualMode("split");
    }
  }, [selectedFeatureId]);

  const resetVisualPagePicker = useCallback(() => {
    const n = uploads[0]?.pageCount ?? 0;
    switch (pageVisualMode) {
      case "split":
        setPagesText("");
        setPagesError("");
        break;
      case "delete":
        setDeletePagesText("");
        setDeletePagesError("");
        break;
      case "rotate":
        setRotatePageRotations({});
        break;
      case "organize":
        if (n > 0) {
          const order = Array.from({ length: n }, (_, i) => i + 1);
          setOrganizePageOrder(order);
        }
        break;
      default:
        break;
    }
  }, [pageVisualMode, uploads[0]?.pageCount]);

  const workspaceFeatures = useMemo(
    () =>
      buildWorkspaceFeaturesFromCms(
        language,
        cms,
        // Yalnız yönetici görsün: yönetici olmayanlara bu araçlar listeden tamamen gizlenir.
        user?.role === "ADMIN"
          ? TOOLSPublic.disabledFeatures
          : [...TOOLSPublic.disabledFeatures, ...(TOOLSPublic.adminOnlyFeatures ?? [])],
      ).filter((f) => !isDemoToolHidden(demo, f.id)),
    [language, cms, TOOLSPublic.disabledFeatures, TOOLSPublic.adminOnlyFeatures, user?.role, demo],
  );

  const selectedFeature = useMemo((): Feature => {
    const hit =
      workspaceFeatures.find((feature) => feature.id === selectedFeatureId) ??
      workspaceFeatures[0];
    if (hit) {
      return hit;
    }
    const fb = featureCopy(selectedFeatureId, language);
    return {
      id: selectedFeatureId,
      title: fb.title,
      icon: "📄",
      description: fb.description,
      endpoint: selectedFeatureId,
      buttonText: fb.button,
      accept: ".pdf,application/pdf",
      requiresUpload: true,
      fallbackFilename: "çıktı.pdf",
    };
  }, [workspaceFeatures, selectedFeatureId, language]);

  const lockedFeatures = useMemo(() => {
    const next = new Set<FeatureKey>();
    const gate = {
      isAuthenticated,
      allowedFeatures: subscriptionSummary?.allowedFeatures ?? null,
      loading: subscriptionLoading,
      failed: subscriptionFailed,
    };
    if (user?.role === "ADMIN") return next; // admin: hiçbir araç kilitli olmaz
    for (const f of workspaceFeatures) {
      // Demo hesabında kilidi paket değil demo ayarı belirler.
      const locked = demoActive && demo ? !isDemoToolAllowed(demo, f.id) : isFeatureLockedByPlan(f.id, gate);
      if (locked) next.add(f.id);
    }
    return next;
  }, [
    demo,
    demoActive,
    user?.role,
    isAuthenticated,
    subscriptionSummary,
    subscriptionLoading,
    subscriptionFailed,
    workspaceFeatures,
  ]);

  const enabledToolIds = useMemo(
    () => workspaceFeatures.map((f) => f.id),
    [workspaceFeatures],
  );
  const resolveToolLabel = useCallback(
    (id: FeatureKey) =>
      workspaceFeatures.find((f) => f.id === id)?.title ??
      sidebarToolLabel(id, language),
    [workspaceFeatures, language],
  );

  const primaryUpload = uploads[0] ?? null;
  const currentPdfIsEncrypted = Boolean(primaryUpload?.encrypted);
  const shouldInspectCurrentFeature =
    pdfInspectionFeatures.includes(selectedFeatureId);
  /** Demoda kapalı araç açık: ekranı kilit çerçevesi örter; plan kilidi katmanı ayrıca çıkmaz. */
  const demoLockShown = Boolean(demo && blockedDemoTool(demo, contentPanel, aiModal, selectedFeatureId));
  const selectedFeatureAllowed = useMemo(
    () =>
      user?.role === "ADMIN" ||
      (demoActive && demo
        ? isDemoToolAllowed(demo, selectedFeatureId)
        : !isFeatureLockedByPlan(selectedFeatureId, {
            isAuthenticated,
            allowedFeatures: subscriptionSummary?.allowedFeatures ?? null,
            loading: subscriptionLoading,
            failed: subscriptionFailed,
          })),
    [
      demo,
      demoActive,
      user?.role,
      isAuthenticated,
      subscriptionFailed,
      subscriptionLoading,
      subscriptionSummary,
      selectedFeatureId,
    ],
  );
  const trackedView = getTrackedViewName(view);
  const workspaceBanner = useMemo(() => getCmsWorkspaceBanner(cms), [cms]);
  const serverAnalyticsEnabled = site.analyticsEnabled !== false;

  // Sentry — yalnızca errorMonitoring onayı verilmişse başlat (GDPR Madde 7).
  // Boşa-düşme (idle) anına ertelenir: onay verilse bile ağır Sentry paketi (~493 KiB)
  // + replay/tracing ilk boyama (FCP/LCP/TBT) ile yarışmaz; sayfa interaktif olduktan sonra yüklenir.
  useEffect(() => {
    if (!isCookieConsentReady || !cookiePrefs.errorMonitoring) {
      return;
    }
    const w = window as typeof window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (handle: number) => void;
    };
    if (typeof w.requestIdleCallback === "function") {
      const id = w.requestIdleCallback(() => void initSentry(true), { timeout: 5000 });
      return () => w.cancelIdleCallback?.(id);
    }
    const t = window.setTimeout(() => void initSentry(true), 3000);
    return () => window.clearTimeout(t);
  }, [isCookieConsentReady, cookiePrefs.errorMonitoring]);

  const gaEnabled = GA_TEST_BYPASS_COOKIE_CONSENT || (isCookieConsentReady && cookiePrefs.analytics);

  useGAPageTracking({ enabled: gaEnabled });

  useEffect(() => {
    if (workspaceFeatures.length === 0) {
      return;
    }
    if (!workspaceFeatures.some((f) => f.id === selectedFeatureId)) {
      const first = workspaceFeatures[0]!.id;
      setSelectedFeatureId(first);
      setActiveSidebar(first);
    }
  }, [workspaceFeatures, selectedFeatureId]);

  useEffect(() => {
    if (persistWorkspaceSkipRef.current) {
      persistWorkspaceSkipRef.current = false;
      return;
    }
    if (view !== "web" || contentPanel !== "tool") {
      return;
    }
    persistWorkspaceTool(selectedFeatureId);
  }, [view, contentPanel, selectedFeatureId]);

  useAnalyticsTracking({
    enabled: gaEnabled,
    serverAnalyticsEnabled,
    view: trackedView,
    language,
    accessToken,
  });

  useErrorLogging({
    language,
    accessToken,
    guestConsent: isCookieConsentReady && cookiePrefs.errorMonitoring,
  });

  function showToast(type: ToastType, title: string, detail: string) {
    // Global toast ile mesajı viewport'ta sabit katmanda gösterir; scroll konumundan bağımsızdır.
    // Uzun işlemlerde yükleme, başarı ve hata geri bildiriminin tek giriş noktasıdır.
    // Otomatik kapanma süresi veya temizleme eksik kalırsa kullanıcı eski uyarıda takılı kalabilir.
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastIdRef.current += 1;
    setToast({ id: toastIdRef.current, type, title, detail });
    if (type !== "loading") {
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
      }, AUTO_DISMISS_MS);
    }
  }

  function clearToast() {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }

  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;

  // Oturum, çalıntı şüphesiyle sunucuda kapatıldıysa kullanıcıya nedenini söyle.
  useEffect(() => {
    if (isRestoring) return;
    try {
      // Giriş yapılınca not silinir; çıkışlı kaldıkça (sayfa değişse de) hatırlatılır,
      // yoksa toast'u tek seferde kaçıran kullanıcı nedenini hiç göremez.
      if (isAuthenticated) {
        window.sessionStorage.removeItem(SESSION_CLOSED_NOTICE_KEY);
        return;
      }
      if (window.sessionStorage.getItem(SESSION_CLOSED_NOTICE_KEY) !== "security") return;
    } catch {
      return;
    }
    const tr = language === "tr";
    showToastRef.current(
      "info",
      tr ? "Oturumunuz güvenlik nedeniyle kapandı" : "Your session was closed for security",
      tr
        ? "Hesabınızın oturum anahtarı beklenmedik şekilde tekrar kullanıldı. Lütfen yeniden giriş yapın."
        : "Your session key was unexpectedly reused. Please sign in again.",
    );
  }, [isRestoring, isAuthenticated, language]);

  const navigateToDashboardAfterOAuth = useCallback(
    async (loggedInUser: AuthUser) => {
      const raw =
        typeof sessionStorage !== "undefined"
          ? sessionStorage.getItem(SESSION_POST_OAUTH_REDIRECT_KEY)
          : null;
      if (typeof sessionStorage !== "undefined") {
        sessionStorage.removeItem(SESSION_POST_OAUTH_REDIRECT_KEY);
      }

      const url = new URL(window.location.href);
      url.searchParams.delete("token");
      const qs = url.searchParams.toString();

      if (
        raw === SESSION_POST_OAUTH_ADMIN_VALUE &&
        loggedInUser.role === "ADMIN"
      ) {
        url.pathname = "/admin";
        window.history.replaceState(
          {},
          "",
          `${url.pathname}${qs ? `?${qs}` : ""}${url.hash}`,
        );
        setView("admin");
        return;
      }

      if (
        raw === SESSION_POST_OAUTH_ADMIN_VALUE &&
        loggedInUser.role !== "ADMIN"
      ) {
        await logout();
        url.pathname = "/";
        window.history.replaceState(
          {},
          "",
          `${url.pathname}${qs ? `?${qs}` : ""}${url.hash}`,
        );
        setSelectedFeatureId("split");
        setActiveSidebar("split");
        setContentPanel("tool");
        setView("landing");
        return;
      }

      // Belge Tarayıcı "Hesabıma kaydet" (Google ile) → dönüşte panele DEĞİL, tarama
      // sayfasına dön (kullanıcı kaldığı yerden tarayıp sonuç ekranından kaydeder).
      let pendingScanSave = false;
      try {
        pendingScanSave = sessionStorage.getItem("nb_scan_return") === "1";
      } catch {
        /* yoksay */
      }
      if (pendingScanSave) {
        // Dil önekini + o dilin slug'ını koru: EN kullanıcı /en/tools/scan-document'e döner.
        url.pathname = withLangPrefix("/tools/belge-tara", language);
        url.searchParams.set("scan", "1");
        const scanQs = url.searchParams.toString();
        window.history.replaceState(
          {},
          "",
          `${url.pathname}${scanQs ? `?${scanQs}` : ""}${url.hash}`,
        );
        setView("landing");
        return;
      }

      // Belge Tarayıcı "Pro'ya Geç" (Google ile) → dönüşte abonelik sayfasını aç.
      let pendingUpgrade = false;
      try {
        pendingUpgrade = sessionStorage.getItem("nb_pending_upgrade") === "1";
        if (pendingUpgrade) sessionStorage.removeItem("nb_pending_upgrade");
      } catch {
        /* yoksay */
      }
      if (pendingUpgrade) {
        url.pathname = "/workspace";
        window.history.replaceState(
          {},
          "",
          `${url.pathname}${qs ? `?${qs}` : ""}${url.hash}`,
        );
        setSelectedFeatureId("split");
        setActiveSidebar("subscription");
        setContentPanel("subscription");
        setView("web");
        setUpgradeModalOpen(true);
        return;
      }

      // Giriş öncesi bir araca yönlendirildiyse (PWA kısayolu / deep-link) o araca dön.
      const pendingTool = readPendingToolAndClear();
      url.pathname = pendingTool
        ? workspacePathForFeature(pendingTool)
        : "/workspace";
      window.history.replaceState(
        {},
        "",
        `${url.pathname}${qs ? `?${qs}` : ""}${url.hash}`,
      );
      setSelectedFeatureId(pendingTool ?? "split");
      setActiveSidebar(pendingTool ?? "split");
      setContentPanel("tool");
      setView("web");
      reopenPhotoSection(pendingTool);
    },
    [logout],
  );

  /**
   * Belge Tarayıcı → "Hesabıma kaydet" → giriş akışı tamamlandı. Google ile giriş
   * TAM SAYFA yönlendirdiği için tarayıcı bileşeni (ve belge) bellekten silinir;
   * belge IndexedDB'de beklediğinden burada otomatik yüklenir ve kullanıcıya
   * "Hesabınıza kaydedildi" bildirimi gösterilir. (Aynı sayfada giriş yapıldıysa
   * yükleme zaten tarayıcı içinde tamamlanır; bayrak temizlendiği için burası
   * ikinci kez çalışmaz.)
   */
  const pendingScanSaveHandledRef = useRef(false);
  useEffect(() => {
    if (!isAuthenticated || !accessToken || isRestoring) return;
    if (pendingScanSaveHandledRef.current) return;
    let wants = false;
    try {
      wants = sessionStorage.getItem("nb_scan_return") === "1";
    } catch {
      /* yoksay */
    }
    if (!wants) return;
    pendingScanSaveHandledRef.current = true;
    try {
      sessionStorage.removeItem("nb_scan_return");
    } catch {
      /* yoksay */
    }
    void (async () => {
      const file = await takeScanForAccount();
      if (!file) return;
      try {
        await uploadScanToLibrary(accessToken, file, file.name);
        showToastRef.current(
          "success",
          language === "tr" ? "Hesabınıza kaydedildi" : "Saved to your account",
          language === "tr"
            ? `«${file.name}» taraman hesabına kaydedildi — «Taramalarım»dan indirebilir, paylaşabilir veya bir araçta açabilirsin.`
            : `Your scan «${file.name}» was saved to your account — open «My scans» to download, share or use it in a tool.`,
        );
      } catch {
        showToastRef.current(
          "error",
          language === "tr" ? "Kaydedilemedi" : "Could not save",
          language === "tr"
            ? "Taraman hesabına kaydedilemedi. Tarama ekranından tekrar deneyebilirsin."
            : "Your scan could not be saved. Please try again from the scan screen.",
        );
      }
    })();
  }, [isAuthenticated, accessToken, isRestoring, language]);

  useEffect(() => {
    if (view !== "web" || !isAuthenticated) {
      return;
    }
    const IDLE_MS = 30 * 60 * 1000;
    let timeoutId = 0;
    const arm = () => {
      window.clearTimeout(timeoutId);
      timeoutId = window.setTimeout(() => {
        clearNbResumeProcess();
        clearSession();
        setView("landing");
        window.history.replaceState({}, "", "/");
        showToastRef.current(
          "info",
          language === "tr" ? "Oturum sonlandı" : "Session ended",
          language === "tr"
            ? "Uzun süre işlem yapılmadığı için güvenlik nedeniyle çıkış yapıldı."
            : "You were signed out after a period of inactivity.",
        );
      }, IDLE_MS);
    };
    arm();
    const events = [
      "pointerdown",
      "keydown",
      "scroll",
      "click",
      "touchstart",
    ] as const;
    const opts: AddEventListenerOptions = { passive: true };
    for (const e of events) {
      window.addEventListener(e, arm, opts);
    }
    return () => {
      window.clearTimeout(timeoutId);
      for (const e of events) {
        window.removeEventListener(e, arm);
      }
    };
  }, [view, isAuthenticated, clearSession, language]);

  const disposeToolProgressSuccess = useCallback(() => {
    toolProgressDisposeRef.current?.();
    toolProgressDisposeRef.current = null;
    setToolProgressSuccess(null);
  }, []);

  const dismissToolSuccessBar = useCallback(() => {
    clearNbResumeProcess();
    disposeToolProgressSuccess();
  }, [disposeToolProgressSuccess]);

  useEffect(() => {
    toolProgressSuccessRef.current = toolProgressSuccess;
  }, [toolProgressSuccess]);

  const persistNbResumeSnapshot = useCallback(() => {
    if (!user?.id) {
      return;
    }
    const s = toolProgressSuccessRef.current;
    const gd = s?.gatedDownload;
    if (!gd || (!gd.resultId && !gd.mergeJobId)) {
      return;
    }
    const requiredCredits = 1;
    const payload: NbResumeProcessV1 = {
      v: 1,
      userId: user.id,
      toolId: gd.toolId,
      fileName: s.filename,
      featureTitle: s.featureTitle,
      fallbackName: gd.fallbackName,
      resultId: gd.resultId,
      mergeJobId: gd.mergeJobId,
      requiredCredits,
      downloadUrl: buildResumeDownloadUrl(
        gd.toolId,
        gd.resultId,
        gd.mergeJobId,
      ),
      timestamp: Date.now(),
    };
    saveNbResumeProcess(payload);
  }, [user?.id]);

  const resetForm = useCallback((clearInputValue: boolean) => {
    // Modül değişimi veya işlem sonrası dosya listesi, parola ve sayfa metnini tek yerden sıfırlar.
    // Önceki seçimlerin yeni modüle sızmasını önlemek için merkezi sıfırlama gerekir.
    // Alanlar eksik temizlenirse kullanıcı yanlış modülde eski dosya ile gönderim deneyebilir.
    setUploads([]);
    setBatchFiles([]);
    setPassword("");
    setInputPassword("");
    setPagesText("");
    setPagesError("");
    setDeletePagesText("");
    setDeletePagesError("");
    setRotateDeg("90");
    setRotatePagesOnly("");
    setOrganizePageOrder([]);
    setRotatePageRotations({});
    setPageVisualModalOpen(false);
    splitVisualAutoOpenedForUploadId.current = null;
    setUnlockOpenPassword("");
    setWatermarkPhrase("TASLAK");
    setWatermarkOpacity("0.15");
    setPageNumStart("1");
    setPageNumPos("footer");
    setPageNumFmt("plain");
    setCompressQuality("auto");
    setPdfToImgFmt("jpg");
    setHtmlToPdfMode("url");
    setHtmlToPdfUrl("https://");
    setHtmlToPdfRaw("<html><body><p>Merhaba</p></body></html>");
    setSplitMode("single");
    setOutputPassword("");
    setMergePointerDraggingId(null);
    setMergeDragOverIndex(null);
    mergeDragHoverIndexRef.current = null;
    const pst = mergePointerActiveRef.current;
    if (pst?.ghost.parentNode) {
      pst.ghost.parentNode.removeChild(pst.ghost);
    }
    mergePointerActiveRef.current = null;
    if (clearInputValue && fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }, []);

  // Dosya(ları) tekrar yükleme OLMADAN başka bir araca taşır. Hem araç zincirleme
  // (bir aracın çıktısı) hem de sidebar'dan araç değiştirme (açık dosyalar) bunu kullanır.
  const carryFilesToTool = useCallback(
    (targetId: FeatureId, files: File[]) => {
      // Kilitli araç → dosyayı geçirme, yükseltme akışını aç (toast durur).
      if (lockedFeatures.has(targetId)) {
        setUpgradeModalOpen(true);
        return;
      }
      chainPendingRef.current = { files, toolId: targetId };
      setMergeShareReady(null);
      setMergeShare(null);
      resetForm(true); // temiz başla (araç değişmez)
      setContentPanel("tool");
      setActiveSidebar(targetId);
      setSelectedFeatureId(targetId);
    },
    [resetForm, lockedFeatures],
  );

  // Bekleyen zincir dosyası, hedef araca geçildikten SONRA (temiz state ile) yüklenir.
  // ÖNEMLİ: araç değişince çalışan reset effect'i (aşağıda, `resetForm(true)`)
  // aynı commit'te uploads'ı boşaltıyor ve bu effect'ten SONRA koştuğu için
  // dosyayı hemen silerdi. Bu yüzden yüklemeyi bir sonraki frame'e erteliyoruz;
  // böylece tüm senkron reset effect'leri bittikten sonra dosya kalıcı eklenir.
  useEffect(() => {
    const pend = chainPendingRef.current;
    if (!pend || pend.toolId !== selectedFeatureId) {
      return;
    }
    chainPendingRef.current = null;
    const raf = requestAnimationFrame(() => {
      // Dosyayı ekle, ardından "taşındı" bilgisini göster ki kullanıcı sıfırdan
      // yeni bir işleme yönlendirildiğini sanmasın — dosya zaten burada.
      void handleNewFiles(pend.files).then(() => {
        const trLang = language === "tr";
        const label =
          pend.files.length === 1
            ? `“${pend.files[0]!.name}”`
            : trLang
              ? `${pend.files.length} dosya`
              : `${pend.files.length} files`;
        showToast(
          "success",
          trLang ? "Dosya taşındı" : "File carried over",
          trLang
            ? `${label} bu araca aktarıldı — tekrar yüklemene gerek yok.`
            : `${label} brought here — no need to upload again.`,
        );
      });
    });
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- handleNewFiles güncel closure'dan alınır; yalnız araç değişince tetiklenmeli
  }, [selectedFeatureId]);

  function setUploadPassword(targetId: string, value: string) {
    setUploads((current) =>
      current.map((item) =>
        item.id === targetId
          ? { ...item, password: value, mergePasswordVerified: false }
          : item,
      ),
    );
  }

  async function verifyMergeFilePassword(itemId: string) {
    const item = uploads.find((u) => u.id === itemId);
    if (!item?.encrypted) {
      return;
    }
    const pwd = item.password.trim();
    const L = ws(language);
    if (!pwd) {
      showToast(
        "error",
        language === "tr" ? "Parola gerekli" : "Password required",
        language === "tr"
          ? "Önce bu dosya için parolayı girin."
          : "Enter the password for this file first.",
      );
      return;
    }
    setMergeVerifyingId(itemId);
    try {
      const result = await withPdfInspectTimeout(
        inspectPdf(item.file, pwd, accessToken),
        PDF_INSPECT_TIMEOUT_MS,
      );
      const errRaw = (result.inspect_error ?? "").trim();
      const looksLikePasswordIssue =
        item.encrypted &&
        errRaw.length > 0 &&
        /password|parola|şifre|incorrect|wrong|authenticate|decrypt|aes|crypt/i.test(
          errRaw,
        );
      const ok =
        typeof result.page_count === "number" &&
        result.page_count > 0 &&
        !errRaw;

      setUploads((cur) =>
        cur.map((u) =>
          u.id === itemId ? { ...u, mergePasswordVerified: ok } : u,
        ),
      );

      if (ok) {
        return;
      }

      const serverUnreachableDetail =
        language === "tr"
          ? "Sunucudan geçerli yanıt alınamadı. Bağlantıyı kontrol edip yeniden deneyin."
          : "No valid response from the server. Check your connection and try again.";
      const detail = looksLikePasswordIssue
        ? errRaw.length > 280
          ? `${errRaw.slice(0, 280)}…`
          : errRaw
        : errRaw || serverUnreachableDetail;

      showToast(
        "error",
        looksLikePasswordIssue
          ? language === "tr"
            ? "Parola doğrulanamadı"
            : "Invalid password"
          : language === "tr"
            ? "PDF denetimi başarısız"
            : "PDF check failed",
        looksLikePasswordIssue ? L.mergePasswordWrong : detail,
      );
    } catch (err) {
      setUploads((cur) =>
        cur.map((u) =>
          u.id === itemId ? { ...u, mergePasswordVerified: false } : u,
        ),
      );
      if (err instanceof Error && err.message === "pdf_inspect_timeout") {
        showToast(
          "error",
          language === "tr"
            ? "PDF denetimi zaman aşımı"
            : "PDF check timed out",
          language === "tr"
            ? "PDF denetimi uzun sürdü veya yanıt kesildi. Bağlantıyı kontrol edin veya dosyayı yeniden deneyin."
            : "PDF check took too long or stalled. Check your connection or try the file again.",
        );
      } else {
        showToast(
          "error",
          language === "tr" ? "PDF denetimi başarısız" : "PDF check failed",
          friendlyOperationFailedMessage(language),
        );
      }
    } finally {
      setMergeVerifyingId(null);
    }
  }

  function removeUpload(targetId: string) {
    setUploads((current) => current.filter((item) => item.id !== targetId));
    setPagesError("");
  }

  function clearAllUploads() {
    setUploads([]);
    setPagesError("");
    setMergePointerDraggingId(null);
    setMergeDragOverIndex(null);
    mergeDragHoverIndexRef.current = null;
    const st = mergePointerActiveRef.current;
    if (st?.ghost.parentNode) {
      st.ghost.parentNode.removeChild(st.ghost);
    }
    mergePointerActiveRef.current = null;
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  function moveUploadUp(index: number) {
    if (index <= 0) {
      return;
    }
    const id = uploads[index]?.id;
    moveUpload(index, index - 1);
    if (id) {
      setMergeSnapId(id);
      window.setTimeout(() => setMergeSnapId(null), 420);
    }
  }

  function moveUploadDown(index: number) {
    if (index < 0 || index >= uploads.length - 1) {
      return;
    }
    const id = uploads[index]?.id;
    moveUpload(index, index + 1);
    if (id) {
      setMergeSnapId(id);
      window.setTimeout(() => setMergeSnapId(null), 420);
    }
  }

  function moveUpload(fromIndex: number, toIndex: number) {
    // Birleştirme modunda dosya sırasını yeniden düzenler; API'ye giden sıra bu diziyle aynıdır.
    // Yanlış sıra yanlış PDF birleşimine yol açtığından mutasyon tek yardımcıda toplanır.
    // İndeks kontrolleri kaldırılırsa boş dizide splice hatası veya öğe kaybı oluşabilir.
    if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) {
      return;
    }
    setUploads((current) => {
      const next = [...current];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      return next;
    });
  }

  function handleMergeRowPointerDown(
    event: React.PointerEvent<HTMLDivElement>,
    index: number,
    itemId: string,
  ) {
    if (selectedFeature.id !== "merge") {
      return;
    }
    // Sürükle-bırak yer değiştirme yalnızca fare (PC) ile aktif. Telefon/tablette
    // dokunmatikte iptal — liste normal kaydırılır, sıralama ↑/↓ butonlarıyla yapılır.
    if (event.pointerType !== "mouse") {
      return;
    }
    const el = event.target as HTMLElement;
    if (el.closest("button, input, textarea, a, select")) {
      return;
    }
    event.preventDefault();
    const card = event.currentTarget;
    const rect = card.getBoundingClientRect();
    setMergeDragSlotPx(Math.round(rect.height + 12));
    const offsetX = event.clientX - rect.left;
    const offsetY = event.clientY - rect.top;
    const ghost = card.cloneNode(true) as HTMLElement;
    ghost.style.boxSizing = "border-box";
    ghost.style.position = "fixed";
    ghost.style.left = `${event.clientX - offsetX}px`;
    ghost.style.top = `${event.clientY - offsetY}px`;
    ghost.style.width = `${rect.width}px`;
    ghost.style.zIndex = "10000";
    ghost.style.pointerEvents = "none";
    ghost.style.opacity = "0.96";
    ghost.style.boxShadow = "0 22px 56px rgba(0, 0, 0, 0.52)";
    ghost.querySelectorAll("button, input").forEach((node) => {
      (node as HTMLElement).style.visibility = "hidden";
    });
    document.body.appendChild(ghost);
    mergePointerActiveRef.current = {
      sourceIndex: index,
      itemId,
      pointerId: event.pointerId,
      offsetX,
      offsetY,
      ghost,
      cardEl: card as HTMLDivElement,
    };
    mergeDragHoverIndexRef.current = index;
    setMergeDragOverIndex(index);
    setMergePointerDraggingId(itemId);
    try {
      (card as HTMLDivElement).setPointerCapture(event.pointerId);
    } catch {
      /* ignore */
    }

    const onMove = (ev: PointerEvent) => {
      const st = mergePointerActiveRef.current;
      if (!st || ev.pointerId !== st.pointerId) {
        return;
      }
      ev.preventDefault();
      st.ghost.style.left = `${ev.clientX - st.offsetX}px`;
      st.ghost.style.top = `${ev.clientY - st.offsetY}px`;
      const listEl = mergeListScrollRef.current;
      if (listEl) {
        const r = listEl.getBoundingClientRect();
        const margin = 56;
        if (ev.clientY < r.top + margin) {
          listEl.scrollTop = Math.max(0, listEl.scrollTop - 16);
        } else if (ev.clientY > r.bottom - margin) {
          listEl.scrollTop = Math.min(
            listEl.scrollHeight - listEl.clientHeight,
            listEl.scrollTop + 16,
          );
        }
      }
      const hover = mergePointerYToIndex(
        ev.clientY,
        mergeListScrollRef.current,
      );
      mergeDragHoverIndexRef.current = hover;
      setMergeDragOverIndex(hover);
    };

    const onUp = (ev: PointerEvent) => {
      const st = mergePointerActiveRef.current;
      if (!st || ev.pointerId !== st.pointerId) {
        return;
      }
      try {
        st.cardEl.releasePointerCapture(ev.pointerId);
      } catch {
        /* ignore */
      }
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      if (st.ghost.parentNode) {
        st.ghost.parentNode.removeChild(st.ghost);
      }
      mergePointerActiveRef.current = null;
      const to = mergeDragHoverIndexRef.current ?? st.sourceIndex;
      mergeDragHoverIndexRef.current = null;
      setMergeDragOverIndex(null);
      setMergePointerDraggingId(null);
      if (to !== st.sourceIndex && to >= 0) {
        moveUpload(st.sourceIndex, to);
        setMergeSnapId(st.itemId);
        window.setTimeout(() => setMergeSnapId(null), 420);
      }
    };

    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }

  // Oturum doğrulaması bitince "yükleniyor" görünümünü (giriş/kayıt düğmeleri) kaldır.
  useEffect(() => {
    if (!isRestoring) {
      document.documentElement.removeAttribute("data-auth-pending");
      document.documentElement.removeAttribute("data-auth-hide");
    }
  }, [isRestoring]);

  const refreshSubscriptionState = useCallback(async () => {
    if (!accessToken || !isAuthenticated || !user) {
      return;
    }

    const ctx = {
      userId: user.id,
      role: user.role === "ADMIN" ? ("ADMIN" as const) : ("USER" as const),
    };
    const [summary, balance] = await Promise.all([
      fetchSubscriptionSummary(accessToken),
      fetchUserBalance(accessToken, ctx),
    ]);
    setSubscriptionSummary(summary);
    setUserBalance(balance);
  }, [accessToken, isAuthenticated, user]);

  // Demo süresi dolunca hesap sunucuda ücretsize döner: ekrandaki paket bilgisi hemen yenilenir.
  const demoJustFinished = !!demo && isDemoFinishedStatus(demo.status);
  useEffect(() => {
    if (!demoJustFinished) return;
    void refreshSession()
      .catch(() => null)
      .then(() => refreshSubscriptionState());
    // Yalnız "bitti" durumuna geçişte bir kez çalışır.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demoJustFinished]);

  useEffect(() => {
    if (!isAuthenticated || !accessToken || !user) {
      setUserBalance(null);
      setBalanceFailed(false);
      return;
    }
    let cancelled = false;
    let retryTimer: number | undefined;
    setBalanceLoading(true);
    fetchUserBalance(accessToken, {
      userId: user.id,
      role: user.role === "ADMIN" ? "ADMIN" : "USER",
    })
      .then((b) => {
        if (!cancelled) {
          setUserBalance(b);
          setBalanceFailed(false);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setBalanceFailed(true);
        // Geçici hata (ör. 429): kısa bekleyip yeniden dene; eski bakiye varsa korunur.
        retryTimer = window.setTimeout(() => setBalanceRetryNonce((n) => n + 1), 6_000);
      })
      .finally(() => {
        if (!cancelled) setBalanceLoading(false);
      });
    return () => {
      cancelled = true;
      window.clearTimeout(retryTimer);
    };
  }, [isAuthenticated, accessToken, user?.id, user?.role, balanceRetryNonce]);

  /** After blob download + audited server ACK — clear drafts/uploads; keep user on the active tool (no jump to Split/home). */
  const applyWorkspaceCleanSlateAfterDownload = useCallback(
    (keepToolId: FeatureKey) => {
      clearNbResumeProcess();
      disposeToolProgressSuccess();
      persistWorkspaceSkipRef.current = true;
      clearPersistedWorkspaceTool();
      clearPdfWorkspaceSplitDraftsFromLocalStorage();
      clearWorkspaceSessionStoragePrefixes();
      setSelectedFeatureId(keepToolId);
      setActiveSidebar(keepToolId);
      setContentPanel("tool");
      try {
        const u = new URL(window.location.href);
        u.pathname =
          workspacePathForFeature(keepToolId).replace(/\/$/, "") || "/";
        window.history.replaceState(
          {},
          "",
          `${u.pathname}${u.search ? `?${u.searchParams.toString()}` : ""}${u.hash}`,
        );
      } catch {
        /* ignore */
      }
      resetForm(true);
      setMergeJob(null);
      setSubmitting(false);
      persistWorkspaceTool(keepToolId);
      setWorkspaceSlateNonce((n) => n + 1);
    },
    [disposeToolProgressSuccess, resetForm],
  );

  /**
   * Gated indirme: ``GET /api/pdf/result/{id}/download`` sunucuda ``entitlement_consume`` sonrası blob akışı.
   * ``download_logs`` satırı gövde okunmadan hemen önce PENDING; teslimattan sonra ACK.
   */
  const runGatedDownloadWithFilename = useCallback(
    async (
      resultId: string,
      serverFallbackName: string,
      clientFileName: string,
      toolId: FeatureKey,
      pageCount?: number,
    ) => {
      const flightKey = `r:${resultId}`;
      if (gatedDownloadInFlightKeysRef.current.has(flightKey)) {
        return;
      }
      gatedDownloadInFlightKeysRef.current.add(flightKey);
      try {
        // Uzun işlem sonrası token expire olmuş olabilir — indirmeden önce yenile
        let currentToken = accessToken;
        try {
          const refreshed = await refreshSession();
          if (refreshed?.accessToken) currentToken = refreshed.accessToken;
        } catch {
          /* token hâlâ geçerliyse devam */
        }

        let pendingLogId: string | null = null;
        const outcome = await downloadResult(
          resultId,
          serverFallbackName,
          currentToken,
          {
            clientDownloadName: clientFileName,
            // Diske YAZMA: sonuç ekranda gösterilir, kaydetme yeri kullanıcı
            // "İndir"e bastığında sorulur.
            deliver: false,
            onBeforeReadBody: currentToken
              ? async () => {
                  try {
                    const row = await createDownloadLog(currentToken!, {
                      resultId,
                      toolId,
                    });
                    pendingLogId = row.id;
                  } catch {
                    /* attribution optional */
                  }
                }
              : undefined,
          },
        );
        if (outcome.status === "payment_required") {
          setUpgradeReasonTool(toolId);
          const gateReason = String(outcome.saasGating?.reason ?? "");
          setUpgradeReasonKind(
            gateReason === "daily_limit_reached" ? "daily" : gateReason === "monthly_limit_reached" ? "monthly" : null,
          );
          setUpgradeModalOpen(true);
          return;
        }
        if (outcome.status === "forbidden") {
          window.alert(
            language === "tr"
              ? "Bu dosyaya erişim yetkiniz yok."
              : "You don't have access to this file.",
          );
          return;
        }
        if (currentToken && pendingLogId) {
          try {
            await ackDownloadLog(currentToken, pendingLogId);
          } catch {
            /* optional */
          }
        }
        applyWorkspaceCleanSlateAfterDownload(toolId);
        // Dosya belleğe alındı ama HENÜZ diske yazılmadı: sonuç ekranı çizilir,
        // kaydetme yeri kullanıcı "İndir"e bastığında sorulur. Aynı baytlar
        // Aç/Paylaş için de kullanılır (ikinci istek/ücret yok).
        const shareBlob = outcome.download.blob ?? null;
        if (shareBlob) {
          setMergeShareReady({
            blob: shareBlob,
            filename: outcome.download.filename ?? clientFileName,
            toolId,
            sourceBytes: lastRunInputBytesRef.current || undefined,
            compressTargetKb: lastRunCompressTargetKbRef.current || undefined,
            compressRasterAllowed: lastRunCompressRasterRef.current,
            ocrCapped: lastRunOcrCapRef.current,
          });
        } else {
          showToast(
            "success",
            language === "tr" ? "Dosyan hazır" : "Your file is ready",
            clientFileName,
          );
        }
        outcome.download.dispose?.();
        void refreshSubscriptionState();
      } catch (e: unknown) {
        if (isUserAbortError(e)) {
          return;
        }
        showToast(
          "error",
          language === "tr" ? "İndirme başarısız" : "Download failed",
          friendlyOperationFailedMessage(language),
        );
      } finally {
        gatedDownloadInFlightKeysRef.current.delete(flightKey);
      }
    },
    [
      accessToken,
      isTeamMember,
      applyWorkspaceCleanSlateAfterDownload,
      language,
      refreshSession,
      refreshSubscriptionState,
      showToast,
    ],
  );

  const queueGatedDownload = useCallback(
    async (resultId: string, fallbackName: string, toolId: FeatureKey) => {
      // Kaydetme yeri burada sorulmaz: dosya getirilir, sonuç ekranı açılır ve
      // soru oradaki "İndir" düğmesinde sorulur.
      await runGatedDownloadWithFilename(resultId, fallbackName, fallbackName, toolId);
    },
    [runGatedDownloadWithFilename],
  );

  /** Merge indirmesi: GET başında sunucu ``entitlement_consume`` (merge maliyeti). */
  const runMergeJobGatedDownloadWithFilename = useCallback(
    async (
      jobId: string,
      serverFallbackName: string,
      clientFileName: string,
    ) => {
      const flightKey = `m:${jobId}`;
      if (gatedDownloadInFlightKeysRef.current.has(flightKey)) {
        return;
      }
      gatedDownloadInFlightKeysRef.current.add(flightKey);
      try {
        let pendingLogId: string | null = null;
        const dl = await downloadMergeJob(
          jobId,
          serverFallbackName,
          accessToken,
          {
            // Diske YAZMA: sonuç ekranda gösterilir, kaydetme yeri kullanıcı
            // "İndir"e bastığında sorulur.
            deliver: false,
            onBeforeReadBody: accessToken
              ? async () => {
                  try {
                    const row = await createDownloadLog(accessToken, {
                      resultId: jobId,
                      toolId: "merge",
                    });
                    pendingLogId = row.id;
                  } catch {
                    /* noop */
                  }
                }
              : undefined,
          },
        );
        if (accessToken && pendingLogId) {
          try {
            await ackDownloadLog(accessToken, pendingLogId);
          } catch {
            /* noop */
          }
        }
        applyWorkspaceCleanSlateAfterDownload("merge");
        // Keep the already-downloaded bytes so the user can re-open/share them
        // without a second fetch/charge. The post-download bar shows whenever we
        // have the bytes — Aç/Kapat work everywhere; Paylaş only when Web Share
        // is available.
        const showShareBar = !!dl.blob;
        if (dl.blob) {
          setMergeShareReady({ blob: dl.blob, filename: dl.filename ?? clientFileName, toolId: "merge" });
        }
        // Sonuç ekranı açılıyorsa ayrıca bildirim gösterme; açılamıyorsa
        // (baytlar elimizde değilse) kullanıcı en azından bilgilendirilsin.
        if (!showShareBar) {
          showToast(
            "success",
            language === "tr" ? "Dosyan hazır" : "Your file is ready",
            clientFileName,
          );
        }
        void refreshSubscriptionState();
        if (accessToken && user) {
          const balanceCtx = {
            userId: user.id,
            role:
              user.role === "ADMIN" ? ("ADMIN" as const) : ("USER" as const),
          };
        }
        dl.dispose?.();
        toolProgressDisposeRef.current = null;
      } catch (e: unknown) {
        if (isUserAbortError(e)) {
          return;
        }
        if (e instanceof EntitlementPaymentRequiredError) {
          setUpgradeModalOpen(true);
          return;
        }
        showToast(
          "error",
          language === "tr" ? "İndirme başarısız" : "Download failed",
          friendlyOperationFailedMessage(language),
        );
      } finally {
        gatedDownloadInFlightKeysRef.current.delete(flightKey);
      }
    },
    [
      accessToken,
      isTeamMember,
      applyWorkspaceCleanSlateAfterDownload,
      language,
      refreshSubscriptionState,
      showToast,
    ],
  );

  const queueMergeGatedDownload = useCallback(
    async (jobId: string, fallbackName: string) => {
      // Kaydetme yeri sorusu sonuç ekranındaki "İndir" düğmesinde sorulur.
      await runMergeJobGatedDownloadWithFilename(jobId, fallbackName, fallbackName);
    },
    [runMergeJobGatedDownloadWithFilename],
  );

  /**
   * Merge "Paylaş": wrap the result bytes in a File named by the user and hand
   * it to the OS share sheet with the promo text. Bytes come from the
   * pre-fetched `blob` (post-download bar → no extra charge) or, failing that,
   * a fresh gated GET via `jobId`. When the browser can't share files (Firefox
   * / older desktops) we fall back to a plain download so the user still gets
   * the file.
   */
  const runMergeShare = useCallback(
    async (filename: string) => {
      const src = mergeShare;
      if (!src) {
        return;
      }
      setMergeShareBusy(true);
      try {
        let blob = src.blob ?? null;
        const alreadyDownloaded = !!src.blob;
        if (!blob) {
          if (src.jobId) {
            const fetched = await fetchMergeJobBlob(
              src.jobId,
              filename,
              accessToken,
            );
            blob = fetched.blob;
          } else if (src.resultId) {
            const fetched = await fetchResultBlob(
              src.resultId,
              filename,
              accessToken,
            );
            blob = fetched.blob;
          } else {
            return;
          }
        }
        const file = new File([blob], filename, {
          type: blob.type || "application/pdf",
        });

        if (canShareFile(file)) {
          const outcome = await shareFileWithPromo(file, filename);
          if (outcome === "cancelled") {
            return; // keep dialog/bar so the user can retry
          }
          if (outcome === "error") {
            showToast(
              "error",
              language === "tr" ? "Paylaşım başarısız" : "Share failed",
              friendlyOperationFailedMessage(language),
            );
            return;
          }
          // "shared"
          setMergeShare(null);
          setMergeShareReady(null);
          showToast(
            "success",
            language === "tr" ? "Paylaşıldı" : "Shared",
            filename,
          );
          void refreshSubscriptionState();
          return;
        }

        // Browser can't share files. If the file was already downloaded (post-
        // download bar) just inform; otherwise save the freshly-fetched blob.
        if (!alreadyDownloaded) {
          const url = URL.createObjectURL(blob);
          const anchor = document.createElement("a");
          anchor.href = url;
          anchor.download = filename;
          anchor.rel = "noopener";
          document.body.appendChild(anchor);
          anchor.click();
          anchor.remove();
          URL.revokeObjectURL(url);
        }
        setMergeShare(null);
        setMergeShareReady(null);
        showToast(
          "info",
          language === "tr" ? "Paylaşım desteklenmiyor" : "Sharing unavailable",
          language === "tr"
            ? "Bu tarayıcı dosya paylaşımını desteklemiyor; dosya indirildi."
            : "This browser can't share files; the file was downloaded instead.",
        );
        void refreshSubscriptionState();
      } catch (e: unknown) {
        if (isUserAbortError(e)) {
          return;
        }
        if (e instanceof EntitlementPaymentRequiredError) {
          setUpgradeModalOpen(true);
          return;
        }
        showToast(
          "error",
          language === "tr" ? "Paylaşım başarısız" : "Share failed",
          friendlyOperationFailedMessage(language),
        );
      } finally {
        setMergeShareBusy(false);
      }
    },
    [mergeShare, accessToken, language, refreshSubscriptionState, showToast],
  );

  const openConversionUpgradeModalManual = useCallback(() => {
    setUpgradeModalOpen(true);
  }, []);

  useEffect(() => {
    const rawPath = window.location.pathname.replace(/\/$/, "") || "/";
    // Rota eşleştirmesi /en önekinden bağımsız; ama URL karşılaştırması ham yola göre.
    const path = stripLangPrefix(rawPath);
    if (path === "/login-error") {
      return;
    }
    /** Fake PSP return URL: confirm flow runs in a dedicated effect; do not strip `sessionId` early. */
    if (path === "/fake-payment/success") {
      return;
    }
    if (path === "/login-success") {
      return;
    }
    // Hesap ekranı (profil/taramalar/API/abonelik) kendi adresinde açıksa adresi ezme.
    if (view === "web" && contentPanel !== "tool" && accountPanelFromPath(path)) {
      return;
    }
    // Fotoğraf aracı açıkken adres o aracındır (aşağıdaki etki yazar).
    if (view === "web" && photoActiveSlug) {
      return;
    }
    // Public tam-sayfa rotaları (workspace aracı DEĞİL) — giriş yapılmış olsa da
    // URL'i /workspace'e YENİDEN YAZMA. Aksi halde oturum açık kullanıcı /pdf-api,
    // /pdf-api/docs, /blog VEYA özel SEO araç sayfalarına (belge-tara, pdf-duzenle…)
    // gittiğinde sayfa açılıp hemen dashboard'a atılıyordu.
    if (
      (API_PRODUCT_VISIBLE && (path === "/pdf-api" || path.startsWith("/pdf-api/"))) ||
      path === "/blog" ||
      path.startsWith("/blog/") ||
      path === "/pricing" ||
      isFullPageSeoToolPath(path)
    ) {
      return;
    }
    if (view === "web" && (!isAuthenticated || isRestoring)) {
      return;
    }
    if (
      view === "admin" &&
      (!isAuthenticated || isRestoring || user?.role !== "ADMIN")
    ) {
      return;
    }
    if (view === "admin_login" && isAuthenticated && !isRestoring) {
      return;
    }
    let next: string;
    if (view === "admin") {
      next = "/admin";
    } else if (view === "web") {
      // Araç yolu aktif dile göre /en önekli (EN) veya öneksiz (TR) olur.
      next = withLangPrefix(workspacePathForFeature(selectedFeatureId), language);
    } else if (view === "admin_login") {
      next = "/nbadmin";
    } else {
      // ÖNEMLİ: dil öneki KORUNMALI. Aksi hâlde /en/register açan ziyaretçinin
      // (ve Googlebot'un) URL'i replaceState ile /register'a çekiliyordu; Search
      // Console bunu "Yönlendirmeli sayfa" sayıp EN sayfalarını dizine almıyordu.
      // /en yolunda `language` zaten "en" (detectInitialLanguage yol önekini zorlar).
      next = withLangPrefix(getTrackedPath(view), language);
    }
    const current = rawPath;
    const normalizedNext = next.replace(/\/$/, "") || "/";
    if (current !== normalizedNext) {
      const sp = new URLSearchParams(window.location.search);
      const keep = new URLSearchParams();
      for (const key of [
        "payment",
        "oauth_error",
        "email_verified",
        "token",
        "email",
      ] as const) {
        const v = sp.get(key);
        if (v !== null) {
          keep.set(key, v);
        }
      }
      const qs = keep.toString();
      window.history.replaceState(
        {},
        "",
        `${next}${qs ? `?${qs}` : ""}${window.location.hash}`,
      );
    }
  }, [view, isAuthenticated, isRestoring, user?.role, selectedFeatureId, language, contentPanel, photoActiveSlug]);

  // Hesap ekranlarının KENDİ adresi: panel açılınca adres /hesap/profil, /taramalarim… olur;
  // araca dönülünce araç adresine geri döner. Yenileme ve bağlantı paylaşımı doğru ekrana gider.
  useEffect(() => {
    if (view !== "web" || !isAuthenticated || isRestoring) return;
    const mevcut = window.location.pathname;
    if (contentPanel === "profile" || contentPanel === "scans" || contentPanel === "api" || contentPanel === "subscription" || contentPanel === "team") {
      const hedef = withLangPrefix(ACCOUNT_PANEL_PATHS[contentPanel], language);
      if (mevcut.replace(/\/+$/, "") !== hedef) {
        window.history.pushState({}, "", hedef);
      }
    } else if (contentPanel === "tool" && accountPanelFromPath(mevcut)) {
      window.history.replaceState({}, "", withLangPrefix(workspacePathForFeature(selectedFeatureId), language));
    }
  }, [view, contentPanel, isAuthenticated, isRestoring, language, selectedFeatureId]);

  // Fotoğraf aracının KENDİ adresi: yoksa yenileme en son PDF aracına (ör. PDF Böl) düşüyordu.
  // Çıkışta yalnız "az önce foto aracındaydık" ise yazılır; ilk açılışta adres ezilmez.
  const prevPhotoSlugRef = useRef<string | null>(null);
  useEffect(() => {
    const prev = prevPhotoSlugRef.current;
    prevPhotoSlugRef.current = photoActiveSlug;
    if (view !== "web" || !isAuthenticated || isRestoring) return;
    const current = window.location.pathname.replace(/\/+$/, "");
    const target = photoActiveSlug
      ? withLangPrefix(`/tools/${photoActiveSlug}`, language)
      : prev && contentPanel === "tool"
        ? withLangPrefix(workspacePathForFeature(selectedFeatureId), language)
        : null;
    if (target && current !== target) window.history.replaceState({}, "", target);
  }, [view, photoActiveSlug, contentPanel, isAuthenticated, isRestoring, language, selectedFeatureId]);

  useEffect(() => {
    if (view === "photo-home" || view === "video-home") {
      rememberSection(view === "video-home" ? "video" : "photo");
      return;
    }
    if (view !== "web") return;
    const slug = currentToolSlugFromUrl();
    if (!slug) return;
    if (isPhotoSectionSlug(slug)) {
      rememberSection(sectionOfSlug(slug));
      saveLastMediaTool(slug);
    } else if (!isAuthenticated && !isRestoring) {
      rememberSection("pdf");
    }
  }, [view, selectedFeatureId, isAuthenticated, isRestoring]);

  // Oturumu olmayan biri /admin açınca ekran sonsuza dek "Oturum bilgileri yükleniyor…"da kalıyordu.
  useEffect(() => {
    if (view !== "admin" || isRestoring || isAuthenticated) {
      return;
    }
    window.history.replaceState({}, "", "/nbadmin");
    setView("admin_login");
  }, [view, isRestoring, isAuthenticated]);

  useEffect(() => {
    if (view !== "admin" || isRestoring || !isAuthenticated) {
      return;
    }
    if (user?.role !== "ADMIN") {
      setView("web");
      window.history.replaceState(
        {},
        "",
        workspacePathForFeature(selectedFeatureId),
      );
    }
  }, [view, isRestoring, isAuthenticated, user?.role, selectedFeatureId]);

  useEffect(() => {
    if (!isAuthenticated || isRestoring || !accessToken) {
      return;
    }
    const url = new URL(window.location.href);
    const payment = url.searchParams.get("payment");
    const plan = url.searchParams.get("plan");
    if (!payment) {
      return;
    }
    url.searchParams.delete("payment");
    url.searchParams.delete("plan");
    window.history.replaceState(
      {},
      "",
      url.pathname +
        (url.search ? `?${url.searchParams.toString()}` : "") +
        url.hash,
    );

    if (payment === "success" && url.searchParams.get("cvpass")) {
      // CV Geçişi: plan değişmedi → "Pro'ya geçtiniz" penceresi değil, kısa bir bildirim.
      const hours = Number(url.searchParams.get("cvpass")) || 0;
      url.searchParams.delete("cvpass");
      window.history.replaceState({}, "", url.pathname + (url.search ? `?${url.searchParams.toString()}` : "") + url.hash);
      trackFunnelEvent("purchase", { plan: "cv-pass" });
      void refreshSession().then(() => {
        showToast(
          "success",
          language === "tr" ? "CV Geçişi açıldı" : "CV pass unlocked",
          language === "tr"
            ? `Tüm CV şablonları ${hours >= 168 ? "7 gün" : `${hours} saat`} boyunca açık.`
            : `All CV templates are unlocked for ${hours >= 168 ? "7 days" : `${hours} hours`}.`,
        );
      });
      return;
    }

    if (payment === "success") {
      // Huni son adım: gerçek iyzico ödemesi başarıyla tamamlandı.
      trackFunnelEvent("purchase", { plan: plan ?? undefined });
      const seats = url.searchParams.get("seats");
      url.searchParams.delete("seats");
      window.history.replaceState(
        {},
        "",
        url.pathname +
          (url.search ? `?${url.searchParams.toString()}` : "") +
          url.hash,
      );
      void (async () => {
        await refreshSession();
        await refreshSubscriptionState();
        const planObj = plan ? PLANS.find((p) => p.id === plan) : null;
        const planName = planObj
          ? language === "tr"
            ? planObj.nameTr
            : planObj.nameEn
          : null;
        const addedSeats = seats ? parseInt(seats, 10) : undefined;
        setPaymentSuccessModal({
          planName: addedSeats ? null : planName,
          addedSeats,
        });
      })();
      return;
    }

    if (payment === "failed") {
      // İyzico'dan iptal/başarısız dönüş — "ödeme iptal / son anda vazgeçti".
      trackFunnelEvent("checkout_abandoned", { step: "payment_failed", plan: plan ?? undefined });
      showToast(
        "error",
        language === "tr" ? "Ödeme başarısız" : "Payment failed",
        language === "tr"
          ? "İşlem tamamlanamadı veya iptal edildi."
          : "The transaction could not be completed or was cancelled.",
      );
    }
  }, [
    isAuthenticated,
    isRestoring,
    accessToken,
    refreshSession,
    refreshSubscriptionState,
    language,
    user,
  ]);

  useEffect(() => {
    if (view === "register") {
      setRegistrationSuccessBanner(null);
    }
  }, [view]);

  useEffect(() => {
    toolRunAbortRef.current?.abort();
    toolRunAbortRef.current = null;
    mergeFlowAbortRef.current?.abort();
    mergeFlowAbortRef.current = null;
    resetForm(true);
    setMergeJob(null);
    setSubmitting(false);
    setToolRunStartedAt(null);
    setToolRunFileBytes(0);
    clearToast();
    if (suppressDisposeSuccessOnFeatureChangeRef.current) {
      suppressDisposeSuccessOnFeatureChangeRef.current = false;
    } else {
      disposeToolProgressSuccess();
    }
  }, [selectedFeatureId, disposeToolProgressSuccess]);

  useEffect(() => {
    subscriptionSummaryRef.current = subscriptionSummary;
  }, [subscriptionSummary]);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  /** PSP / pricing redirect sonrası: kredi yeterliyse kayıtlı çıktıyı geri yükle ve ilgili araca yönlendir. */
  useEffect(() => {
    if (
      view !== "web" ||
      !isAuthenticated ||
      !user?.id ||
      !accessToken?.trim()
    ) {
      return;
    }

    const payload = readNbResumeProcess();
    if (!payload) {
      return;
    }
    if (payload.userId !== user.id) {
      clearNbResumeProcess();
      return;
    }
    if (isNbResumeStale(payload)) {
      clearNbResumeProcess();
      return;
    }
    if (!canResumeAfterPayment(payload, null)) {
      return;
    }
    if (lastRestoredResumeTsRef.current === payload.timestamp) {
      return;
    }

    let cancelled = false;

    void (async () => {
      disposeToolProgressSuccess();

      let thumbnailBlobUrl: string | null = null;
      try {
        if (payload.mergeJobId) {
          thumbnailBlobUrl = await fetchMergeJobHeroPreviewBlobUrl(
            payload.mergeJobId,
            accessToken,
          );
        } else if (payload.resultId) {
          thumbnailBlobUrl = await fetchResultThumbnailBlobUrl(
            payload.resultId,
            accessToken,
          );
        }
      } catch {
        thumbnailBlobUrl = null;
      }

      if (cancelled) {
        if (thumbnailBlobUrl) {
          URL.revokeObjectURL(thumbnailBlobUrl);
        }
        return;
      }

      if (selectedFeatureId !== payload.toolId) {
        suppressDisposeSuccessOnFeatureChangeRef.current = true;
        setSelectedFeatureId(payload.toolId);
      }
      setActiveSidebar(payload.toolId);
      setContentPanel("tool");

      try {
        const u = new URL(window.location.href);
        u.pathname =
          workspacePathForFeature(payload.toolId).replace(/\/$/, "") || "/";
        window.history.replaceState(
          {},
          "",
          `${u.pathname}${u.search ? `?${u.searchParams.toString()}` : ""}${u.hash}`,
        );
      } catch {
        /* ignore */
      }

      toolProgressDisposeRef.current?.();
      toolProgressDisposeRef.current = thumbnailBlobUrl
        ? () => URL.revokeObjectURL(thumbnailBlobUrl as string)
        : null;

      setToolProgressSuccess({
        filename: payload.fileName,
        featureTitle: payload.featureTitle,
        gatedDownload: {
          toolId: payload.toolId,
          resultId: payload.resultId,
          mergeJobId: payload.mergeJobId,
          fallbackName: payload.fallbackName,
          thumbnailBlobUrl,
          saasGating: null,
        },
      });

      lastRestoredResumeTsRef.current = payload.timestamp;

      showToastRef.current(
        "success",
        language === "tr"
          ? "Ödemeniz sonrası indirmeye devam edebilirsiniz"
          : "Your download is ready — continue below",
        language === "tr"
          ? "Dosyanız hazır; aşağıdan indirebilirsiniz."
          : "Your file is ready to download.",
      );
    })();

    return () => {
      cancelled = true;
    };
  }, [
    view,
    isAuthenticated,
    user?.id,
    accessToken,
    language,
    disposeToolProgressSuccess,
    selectedFeatureId,
  ]);

  const offerPostRunMonetizationHintAfterSuccess = useCallback(
    (_gating?: SaaSGating | null) => {
      // No-op: credit popup removed
    },
    [],
  );

  useEffect(() => {
    mergeJobLatestRef.current = mergeJob;
  }, [mergeJob]);

  useEffect(() => {
    if (
      selectedFeatureId !== "merge" ||
      !mergeJob?.id ||
      mergeJob.id === MERGE_JOB_PENDING_ID
    ) {
      return;
    }

    const jobId = mergeJob.id;

    if (mergePollingActiveJobIdRef.current !== jobId) {
      mergePollingActiveJobIdRef.current = jobId;
      mergePollHandledRef.current = false;
      mergePollingStartedMsRef.current = Date.now();
    }

    let active = true;
    const fallbackName = selectedFeature.fallbackFilename;

    const tick = async () => {
      if (
        !active ||
        mergePollHandledRef.current ||
        mergePollInFlightRef.current
      ) {
        return;
      }

      const M = ws(language);
      const pollSignal = mergeFlowAbortRef.current?.signal;
      mergePollInFlightRef.current = true;
      try {
        const mjSnap = mergeJobLatestRef.current;
        if (
          mjSnap &&
          mjSnap.id === jobId &&
          !mergePollHandledRef.current &&
          (mjSnap.status === "queued" || mjSnap.status === "running") &&
          Date.now() - mergePollingStartedMsRef.current > MERGE_WATCHDOG_MS
        ) {
          mergePollHandledRef.current = true;
          showToast(
            "error",
            language === "tr" ? "İşlem zaman aşımı" : "Operation timed out",
            language === "tr"
              ? "Birleştirme çok uzun sürdü veya yanıt kesildi. Bağlantıyı kontrol edin veya daha sonra yeniden deneyin."
              : "The merge took too long or the connection stalled. Check your connection or try again.",
          );
          setSubmitting(false);
          setMergeJob(null);
          mergePollInFlightRef.current = false;
          return;
        }
        const nextStatus = await fetchMergeJob(jobId, accessToken, {
          signal: pollSignal,
        });
        if (!active || mergePollHandledRef.current) {
          return;
        }

        setMergeJob(nextStatus);

        if (nextStatus.status === "failed") {
          const serverDetail =
            typeof nextStatus.error === "string" ? nextStatus.error.trim() : "";
          showToast(
            "error",
            M.mergeToastFailedTitle,
            serverDetail ||
              (language === "tr"
                ? "Birleştirme tamamlanamadı."
                : "The merge could not be completed."),
          );
          setSubmitting(false);
          mergePollHandledRef.current = true;
          return;
        }

        if (nextStatus.status === "cancelled") {
          mergePollHandledRef.current = true;
          setMergeJob(null);
          setSubmitting(false);
          showToast("info", M.toolRunCancel, M.toolRunCancelledInfo);
          return;
        }

        if (nextStatus.status === "completed") {
          mergePollHandledRef.current = true;
          if (!active) {
            return;
          }
          disposeToolProgressSuccess();
          toolProgressDisposeRef.current = null;
          resetForm(true);
          setMergeJob(null);
          setSubmitting(false);
          void refreshSubscriptionState();
          void runMergeJobGatedDownloadWithFilename(
            jobId,
            fallbackName,
            fallbackName,
          );
        }
      } catch (error) {
        if (!active) {
          return;
        }
        if (isUserAbortError(error)) {
          setSubmitting(false);
          mergePollHandledRef.current = true;
          setMergeJob(null);
          return;
        }
        if (error instanceof MergeJobNotFoundError) {
          setSubmitting(false);
          mergePollHandledRef.current = true;
          setMergeJob(null);
          showToast(
            "info",
            M.mergeJobSessionLostTitle,
            M.mergeJobSessionLostDetail,
          );
          return;
        }
        const pollFailDetail =
          error instanceof Error && error.message.trim()
            ? error.message.trim()
            : M.mergeToastPollErrorDetail;
        showToast("error", M.mergeToastPollErrorTitle, pollFailDetail);
        setSubmitting(false);
        mergePollHandledRef.current = true;
      } finally {
        mergePollInFlightRef.current = false;
      }
    };

    void tick();
    const timer = window.setInterval(() => {
      void tick();
    }, 700);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [
    mergeJob?.id,
    selectedFeatureId,
    selectedFeature.fallbackFilename,
    selectedFeature.title,
    language,
    disposeToolProgressSuccess,
    resetForm,
    showToast,
    offerPostRunMonetizationHintAfterSuccess,
    refreshSubscriptionState,
    accessToken,
    runMergeJobGatedDownloadWithFilename,
  ]);

  useEffect(() => {
    if (selectedFeatureId !== "split") {
      return;
    }
    const primary = uploads[0];
    if (!primary?.file || !primary.encrypted) {
      return;
    }
    const pwd = password.trim();
    if (!pwd) {
      setUploads((cur) => {
        if (!cur[0]) {
          return cur;
        }
        if (cur[0].pageCount === null) {
          return cur;
        }
        return cur.map((u, i) => (i === 0 ? { ...u, pageCount: null } : u));
      });
      return;
    }
    const timer = window.setTimeout(() => {
      void withPdfInspectTimeout(
        inspectPdf(primary.file, pwd, accessToken),
        PDF_INSPECT_TIMEOUT_MS,
      )
        .then((result) => {
          setUploads((cur) =>
            cur.map((u, i) =>
              i === 0 ? { ...u, pageCount: result.page_count ?? null } : u,
            ),
          );
        })
        .catch(() => {
          /* Parola denemesi / zaman aşımı; sessiz kal — kullanıcı yeni şifre girsin */
        });
    }, 450);
    return () => window.clearTimeout(timer);
  }, [
    password,
    selectedFeatureId,
    uploads[0]?.id,
    uploads[0]?.encrypted,
    language,
    accessToken,
  ]);

  useEffect(() => {
    return () => {
      clearToast();
    };
  }, []);

  useEffect(() => {
    if (!isRestoring && view === "web" && !isAuthenticated) {
      // Yeni SEO araç sayfaları (AI/Editör/OCR) — FeatureKey değil ama misafir
      // kullanabilir; login'e ATMA (üstteki özel handler tam sayfa render eder).
      const p =
        typeof window !== "undefined"
          ? stripLangPrefix(window.location.pathname.replace(/\/+$/, ""))
          : "";
      if (
        p === "/tools/pdf-ozetle" ||
        p === "/tools/pdf-sohbet" ||
        p === "/tools/pdf-duzenle" ||
        p === "/tools/pdf-imzala" ||
        p === "/tools/form-doldur" ||
        p === "/tools/ustveri-temizle" ||
        p === "/tools/pdf-qr-ekle" ||
        p === "/tools/yazi-editoru" ||
        p === "/tools/pdf-birlestir-icindekiler" ||
        p === "/tools/sayfa-duzeni" ||
        p === "/tools/imza-iste" ||
        p === "/tools/pdf-yorumla" ||
        p === "/tools/taranmis-pdf-ocr" ||
        p === "/tools/pdf-veri-cikar" ||
        p === "/tools/pdf-ceviri" ||
        p === "/tools/pdf-sinav-olustur" ||
        p === "/tools/ai-toplu-islem" ||
        p === "/tools/pdf-karsilastir" ||
        p === "/tools/hassas-veri-gizle" ||
        p === "/tools/sozlesme-denetci" ||
        p === "/tools/ai-fotograf-studyosu" ||
        p === "/tools/cv-olustur" ||
        p === "/tools/belge-tara" ||
        p === "/tools/aranabilir-pdf" ||
        p === "/tools/udf-to-pdf" ||
        p === "/tools/pdf-to-udf" ||
        p === "/tools/word-to-udf" ||
        p === "/tools/udf-to-word" ||
        p === "/tools/udf-viewer" ||
        p === "/tools/image-to-udf" ||
        p === "/tools/e-basvuru-uyumluluk" ||
        p === "/tools/dilekce-sablonlari" ||
        p === "/tools/kimlik-karti-tek-sayfa" ||
        p === "/tools/pdf-sesli-oku" ||
        p === "/tools/pdf-ust-alt-bilgi" ||
        p === "/tools/tiff-to-pdf" ||
        isDocToolSlug(p.replace("/tools/", "")) ||
        (API_PRODUCT_VISIBLE && (p === "/pdf-api" || p.startsWith("/pdf-api/"))) ||
        p === "/blog" ||
        p.startsWith("/blog/")
      ) {
        return;
      }
      // Deep-link edilen aracı (ör. PWA kısayolu /tools/x) sakla; giriş sonrası ona dönülür.
      // Çıplak /workspace (e-postadaki "Çalışma alanını aç" bağlantısı) bir araç sayfası DEĞİL:
      // parseWorkspaceToolPath bunu "split"e çevirir ve tanıtım içeriği var diye misafir giriş
      // yerine sonsuz "Oturum bilgileri yükleniyor…" ekranında kalıyordu → giriş ekranına git.
      const isBareWorkspace =
        typeof window !== "undefined" &&
        stripLangPrefix(window.location.pathname.replace(/\/+$/, "")) === "/workspace";
      const toolFromUrl =
        typeof window !== "undefined" && !isBareWorkspace
          ? parseWorkspaceToolPath(window.location.pathname)
          : null;
      // Madde 1: araç deep-link'i + tanıtım içeriği varsa LOGIN'e atma — public
      // tanıtım sayfası gösterilir (aşağıdaki erken-return). Yalnızca tanıtımı
      // olmayan deep-link veya çıplak /workspace login'e yönlendirilir.
      if (toolFromUrl && getToolSeo(toolSlugForFeature(toolFromUrl), language)) {
        return;
      }
      if (toolFromUrl) {
        savePendingTool(toolFromUrl);
      }
      setView("login");
    }
  }, [isAuthenticated, isRestoring, view, language]);

  /**
   * E-postadaki «araca git» bağlantısı: `/tools/<araç>?giris=1`. Oturum açıksa
   * araç normal açılır; açık değilse doğrudan giriş ekranı gelir ve giriş
   * bittiğinde kullanıcı aynı araca döner (bekleyen araç kaydıyla).
   */
  const girisIstegiIslendiRef = useRef(false);
  useEffect(() => {
    if (isRestoring || isAuthenticated || girisIstegiIslendiRef.current) return;
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("giris") !== "1") return;
    const arac = parseWorkspaceToolPath(window.location.pathname);
    if (!arac) return;
    girisIstegiIslendiRef.current = true;
    savePendingTool(arac);
    window.history.replaceState({}, "", withLangPrefix("/login", language));
    setAuthError("");
    setView("login");
  }, [isRestoring, isAuthenticated, language]);

  /**
   * Giriş yapmış kullanıcı `/tools/pdf-duzenle` gibi (FeatureKey olmayan) bir araç
   * URL'ine geldiğinde — doğrudan link, PWA kısayolu, geri/ileri — doğru panel açılsın.
   * Bu olmadan workspace varsayılan "tool" panelinde kalır ve yanlış araç görünür.
   */
  const syncPanelFromSeoToolPath = useCallback(() => {
    if (typeof window === "undefined") return false;
    const p = stripLangPrefix(window.location.pathname.replace(/\/+$/, "")) || "/";
    const slug = p.startsWith("/tools/") ? p.slice("/tools/".length) : "";
    // Fotoğraf araçları (ortak foto kabuğu): yenileyince aynı araç, aynı sol liste.
    if (slug && (isPhotoHostSlug(slug) || isVideoHostSlug(slug))) {
      setPhotoSlug(slug);
      setContentPanel("photo-tool");
      setWorkspaceMedia(sectionOfSlug(slug));
      saveWorkspaceMedia(sectionOfSlug(slug));
      setView("web");
      return true;
    }
    if (!slug || !hasInAppPanelForSeoSlug(slug)) return false;
    // Kendi paneli olan fotoğraf araçlarında da sol liste Fotoğraf olsun; PDF panellerinde PDF
    // (geri tuşuyla fotoğraf aracından dönüşte). Kimlik aracı iki listede de var: dokunma.
    if (slug === "gorsel-sikistir" || slug === "gorsel-boyutlandir" || slug === "basvuru-fotografi-hazirla") {
      setWorkspaceMedia("photo");
      saveWorkspaceMedia("photo");
    } else if (slug !== "kimlik-karti-tek-sayfa") {
      setWorkspaceMedia("pdf");
      saveWorkspaceMedia("pdf");
    }
    const aiMode = AI_TOOL_MODES[slug];
    selectFamilyTab(slug);
    setSelectedFeatureId(slug as FeatureId);
    setActiveSidebar(slug as unknown as SidebarToolId);
    if (aiMode) {
      setAiModal(aiMode);
      setContentPanel("ai");
    } else {
      setContentPanel(SPECIAL_TOOL_PANELS[slug]!);
    }
    setView("web");
    return true;
  }, [selectFamilyTab]);

  // useLayoutEffect: geçiş ekran BOYANMADAN yapılır. useEffect ile üyeye bir an varsayılan araç
  // (PDF Böl) görünüyordu; o anda seçilen/sürüklenen dosya yanlış araca gidip kayboluyordu.
  useLayoutEffect(() => {
    if (!isAuthenticated || isRestoring) return;
    syncPanelFromSeoToolPath();
  }, [isAuthenticated, isRestoring, syncPanelFromSeoToolPath]);

  /**
   * Completes redirect-based fake checkout: user lands on
   * `/fake-payment/success?sessionId=...`, we confirm server-side, refresh
   * balance, then normalize the URL to `/tools/…`.
   */
  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const path = window.location.pathname.replace(/\/$/, "") || "/";
    if (path !== "/fake-payment/success") {
      fakePaymentSuccessHandledRef.current = false;
      return;
    }
    if (!isAuthenticated || !accessToken || isRestoring || !user) {
      return;
    }
    if (fakePaymentSuccessHandledRef.current) {
      return;
    }
    const sessionId = new URLSearchParams(window.location.search).get(
      "sessionId",
    );
    if (!sessionId) {
      fakePaymentSuccessHandledRef.current = true;
      showToast(
        "error",
        language === "tr" ? "Oturum bilgisi eksik" : "Missing session",
        language === "tr"
          ? "Geçersiz ödeme dönüş adresi."
          : "Invalid payment return URL.",
      );
      window.history.replaceState({}, "", workspacePathForFeature("split"));
      return;
    }
    fakePaymentSuccessHandledRef.current = true;
    void (async () => {
      try {
        const result = await confirmFakeCheckout(accessToken, sessionId);
        if (
          "creditsGranted" in result &&
          (result.product === "PRO" || result.product === "BUSINESS")
        ) {
          await refreshSession().catch(() => null);
          await refreshSubscriptionState();
        }
        if ("alreadyConfirmed" in result && result.alreadyConfirmed) {
          showToast(
            "success",
            language === "tr" ? "Zaten onaylandı" : "Already confirmed",
            language === "tr"
              ? "Bu ödeme daha önce tamamlandı."
              : "This payment was already completed.",
          );
        } else {
          showToast(
            "success",
            language === "tr" ? "Ödeme tamamlandı" : "Payment complete",
            language === "tr"
              ? "Hesabınız güncellendi."
              : "Your account has been updated.",
          );
        }
      } catch (error) {
        showToast(
          "error",
          language === "tr" ? "Onay başarısız" : "Confirm failed",
          error instanceof Error ? error.message : "",
        );
      } finally {
        window.history.replaceState({}, "", workspacePathForFeature("split"));
      }
    })();
  }, [
    isAuthenticated,
    accessToken,
    isRestoring,
    language,
    refreshSession,
    refreshSubscriptionState,
    user,
  ]);

  // Dil artık /en yol önekinden gelir; eski ?lang query'sinden kalıntı varsa temizle.
  useEffect(() => {
    if (view !== "web") {
      return;
    }
    try {
      const u = new URL(window.location.href);
      if (u.searchParams.has("lang")) {
        u.searchParams.delete("lang");
        window.history.replaceState(
          {},
          "",
          `${u.pathname}${u.search ? `?${u.searchParams.toString()}` : ""}${u.hash}`,
        );
      }
    } catch {
      /* ignore */
    }
  }, [view, selectedFeatureId]);

  useEffect(() => {
    if (view !== "admin_login" || isRestoring || !isAuthenticated || !user) {
      return;
    }
    if (user.role === "ADMIN") {
      setView("admin");
      window.history.replaceState({}, "", "/admin");
      return;
    }
    let cancelled = false;
    void (async () => {
      await logout();
      if (cancelled) {
        return;
      }
      setView("landing");
      window.history.replaceState({}, "", "/");
    })();
    return () => {
      cancelled = true;
    };
  }, [view, isRestoring, isAuthenticated, user, logout]);

  useEffect(() => {
    const onPopState = () => {
      if (typeof window === "undefined") {
        return;
      }
      // PDF / Fotoğraf / Video ana sayfaları arasında geri-ileri tuşu.
      const mediaPath = stripLangPrefix(window.location.pathname.replace(/\/+$/, "")) || "/";
      if (mediaPath === "/" || mediaPath === "/fotograf" || mediaPath === "/video") {
        const target: AppView = mediaPath === "/fotograf" ? "photo-home" : mediaPath === "/video" ? "video-home" : "landing";
        setView((v) => (v === "landing" || v === "photo-home" || v === "video-home" ? target : v));
        if (mediaPath !== "/") return;
      }
      // Hesap ekranları (profil, taramalarım…) kendi adresine sahip.
      const account = accountPanelFromPath(window.location.pathname);
      if (isAuthenticated && account) {
        setContentPanel(account);
        setView("web");
        return;
      }
      // Panel araçları (editör/imza/yorum/kırp/AI) FeatureKey değil → önce onları dene.
      if (isAuthenticated && syncPanelFromSeoToolPath()) {
        return;
      }
      const next = parseWorkspaceToolPath(window.location.pathname);
      if (next) {
        rememberSection(isPhotoSectionSlug(next) ? sectionOfSlug(next) : "pdf");
        setSelectedFeatureId(next);
        setActiveSidebar(next);
        setContentPanel("tool");
        setView("web");
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [isAuthenticated, syncPanelFromSeoToolPath]);

  useEffect(() => {
    if (!isAuthenticated || !user || !accessToken) {
      setSubscriptionSummary(null);
      setSubscriptionFailed(false);
      return;
    }

    const authToken = accessToken;
    const authUser = user;

    let cancelled = false;
    let retryTimer: number | undefined;
    let failStreak = 0;

    async function loadSubscriptionBlock() {
      window.clearTimeout(retryTimer);
      setSubscriptionLoading(true);
      try {
        const [summary, status] = await Promise.all([
          fetchSubscriptionSummary(authToken),
          fetchSubscriptionStatus(authToken),
        ]);
        if (cancelled) {
          return;
        }
        setSubscriptionSummary(summary);
        setSubscriptionFailed(false);
        failStreak = 0;

        const adminProNavbar =
          authUser.role === "ADMIN" && status.plan === "PRO";
        const needsJwtRefresh =
          Boolean(status.plan_downgraded) ||
          (!adminProNavbar && status.plan !== authUser.plan);
        if (needsJwtRefresh) {
          const refreshed = await refreshSession();
          if (cancelled || !refreshed) {
            return;
          }
          const [nextSummary] = await Promise.all([
            fetchSubscriptionSummary(refreshed.accessToken),
          ]);
          if (!cancelled) {
            setSubscriptionSummary(nextSummary);
          }
        }
      } catch (error) {
        if (!cancelled) {
          setSubscriptionFailed(true);
          // 429/geçici hata: kısa bekleyip yeniden dene (4s, 8s, 16s, en çok 30s).
          failStreak += 1;
          retryTimer = window.setTimeout(
            () => void loadSubscriptionBlock(),
            Math.min(30_000, 2_000 * 2 ** failStreak),
          );
          if (import.meta.env.DEV) {
            console.warn(
              "[subscription] load failed (will retry on next poll)",
              error,
            );
          }
        }
      } finally {
        if (!cancelled) {
          setSubscriptionLoading(false);
        }
      }
    }

    retrySubscriptionRef.current = () => void loadSubscriptionBlock();
    void loadSubscriptionBlock();
    const intervalId = window.setInterval(() => {
      void loadSubscriptionBlock();
    }, 60_000);

    return () => {
      cancelled = true;
      retrySubscriptionRef.current = null;
      window.clearTimeout(retryTimer);
      window.clearInterval(intervalId);
    };
  }, [accessToken, isAuthenticated, refreshSession, user?.id]);

  /*
   * The usage-warning toast (`usageWarningCode` / `strongUsageWarning` /
   * `softUsageWarning`) was driven by a retired quota system.
   * Credit state is surfaced via the balance chip instead; denial is
   * surfaced by the entitlement engine's 402 response on the next run.
   */

  const W = ws(language);
  const splitModeDescription =
    splitMode === "every"
      ? language === "tr"
        ? `Belgeyi eşit parçalara böler. Her dosyada kaç sayfa olsun, siz yazın. Örnek: 10 sayfalık PDF için ${Math.max(1, Number(splitEveryN) || 1)} yazarsanız ${Math.max(1, Number(splitEveryN) || 1)} sayfalık dosyalar çıkar; kalan sayfalar daha kısa son bir dosya olur. Hepsi tek ZIP olarak iner, sayfa seçmeniz gerekmez.`
        : `Cuts the document into equal parts. Type how many pages each file should have. Example: for a 10-page PDF, ${Math.max(1, Number(splitEveryN) || 1)} gives files of ${Math.max(1, Number(splitEveryN) || 1)} pages; the leftover pages make a shorter last file. Everything downloads as one ZIP, no page selection needed.`
      : splitMode === "size"
        ? language === "tr"
          ? "Her parça verdiğiniz boyutu (MB) aşmayacak şekilde bölünür; gerçek dosya boyutuna göre hesaplanır. Tek sayfası bile sınırı aşıyorsa o sayfa kendi başına bir dosya olur."
          : "Each part stays under the size (MB) you give, measured on the real file size. A single page that is already over the limit becomes its own file."
        : splitMode === "outline"
          ? language === "tr"
            ? "Belgenin en üst düzey yer imlerinde (bookmark) bölünür; her parça yer imi başlığını dosya adı olarak alır."
            : "Splits at the document's top-level bookmarks; each part is named after its bookmark title."
          : splitMode === "single"
    ? language === "tr"
        ? "Seçtiğiniz sayfalar tek bir PDF dosyası içinde birleştirilecek."
        : "Selected pages are merged into one PDF file."
      : language === "tr"
        ? "Seçtiğiniz sayfalar ayrı PDF dosyaları olarak hazırlanıp ZIP ile indirilir."
        : "Selected pages are saved as separate PDFs inside a ZIP download.";

  const splitPasswordToolIds = [
    "grayscale-pdf",
    "resize-pdf",
    "flip-pdf",
    "pdf-yatay-yap",
    "pdf-tablo-buyut",
    "deskew-pdf",
    "split",
    "pdf-to-word",
    "pdf-to-excel",
    "compress",
    "delete-pages",
    "rotate-pdf",
    "organize-pdf",
    "watermark",
    "page-numbers",
    "repair-pdf",
    "pdf-to-ppt",
    "pdf-to-image",
    "pdf-to-text",
    "flatten-pdf",
    "grayscale-pdf",
    "resize-pdf",
    "flip-pdf",
    "pdf-yatay-yap",
    "pdf-tablo-buyut",
    "alternate-mix-pdf",
    "deskew-pdf",
    "pdf-to-pdfa",
    "extract-images",
  ];
  const anyUploadEncrypted =
    uploads.length > 0 && uploads.some((u) => u.encrypted);
  const showSplitPasswordField =
    splitPasswordToolIds.includes(selectedFeature.id) && anyUploadEncrypted;
  const showEncryptedFileWarning =
    splitPasswordToolIds.includes(selectedFeature.id) &&
    anyUploadEncrypted &&
    !password.trim();
  const showUnlockPasswordField =
    selectedFeature.id === "unlock-pdf" && uploads.length > 0;
  const showEncryptSourcePasswordField =
    selectedFeature.id === "encrypt" && anyUploadEncrypted;
  const mergeHasMissingPasswords =
    selectedFeature.id === "merge" &&
    uploads.some(
      (item) =>
        item.encrypted &&
        (!item.password.trim() || !item.mergePasswordVerified),
    );
  function currentFileLimitMB(): number {
    const planId = subscriptionSummary?.currentPlan.name;
    return planFileLimitMB(
      userBalance?.fileSizeLimitMB,
      PLANS.find((p) => p.id === planId)?.fileSizeMB,
      user?.role === "ADMIN",
    );
  }
  /**
   * Dosya satırındaki engelleyici hata. Boyut sınırı her zaman geçerlidir. Sunucunun reddi
   * (ör. sayfa sayısı) yalnız iş sunucuda yapılacaksa: cihazda işlenen küçük dosyalarda
   * sunucunun sayfa sınırı uygulanmaz.
   */
  function rowError(item: UploadItem): string | null {
    if (item.sizeError) return item.sizeError;
    if (!item.serverError) return null;
    const onDevice =
      isWorkspaceClientTool(selectedFeature.id) &&
      uploads.reduce((sum, u) => sum + u.file.size, 0) <= CLIENT_PDF_MAX_BYTES &&
      !uploads.some((u) => u.password.trim().length > 0);
    return onDevice ? null : item.serverError;
  }
  const toolFilesStillInspecting =
    uploads.length > 0 &&
    uploads.some((u) => u.inspecting) &&
    pdfInspectionFeatures.includes(selectedFeatureId);
  const limitsizProActive = useMemo(
    () => isLimitsizProUnlimited(userBalance),
    [userBalance],
  );
  const canUseBatch = Boolean(
    isAuthenticated &&
    ((userBalance?.isAdmin ?? false) || (userBalance?.batchLimit ?? 0) > 1),
  );
  const batchMaxFiles = userBalance?.isAdmin
    ? 50
    : (userBalance?.batchLimit ?? 5);
  const BATCHABLE_TOOLS = new Set([
    "compress",
    "pdf-to-word",
    "pdf-to-excel",
    "word-to-pdf",
    "excel-to-pdf",
    "encrypt",
    "pdf-to-text",
    "repair-pdf",
    "page-numbers",
    "watermark",
    "pdf-to-image",
    "ppt-to-pdf",
    "pdf-to-ppt",
  ]);
  const premiumProcessingLane = Boolean(
    user?.role === "ADMIN" ||
    (subscriptionSummary &&
      (subscriptionSummary.currentPlan.name === "PRO" ||
        subscriptionSummary.currentPlan.name === "BUSINESS")),
  );

  const mergeProgressActive = Boolean(
    mergeJob &&
    selectedFeatureId === "merge" &&
    mergeJob.status !== "completed" &&
    mergeJob.status !== "cancelled",
  );
  const genericToolProgressActive =
    submitting &&
    selectedFeatureId !== "merge" &&
    view === "web" &&
    contentPanel === "tool";
  const showToolCancelButton = Boolean(
    view === "web" &&
    contentPanel === "tool" &&
    ((mergeProgressActive && mergeJob && mergeJob.status !== "failed") ||
      genericToolProgressActive),
  );
  const TOOLSuccessBarActive = Boolean(
    toolProgressSuccess && view === "web" && contentPanel === "tool",
  );
  const bottomToolProgressActive =
    mergeProgressActive || genericToolProgressActive || TOOLSuccessBarActive;
  const mergeProgressIndeterminate = Boolean(
    mergeJob &&
    (mergeJob.id === MERGE_JOB_PENDING_ID ||
      mergeJob.status === "queued" ||
      (mergeJob.status === "running" && mergeJob.percent < 1)),
  );
  const mergeEtaSeconds =
    mergeJob &&
    mergeJob.status === "running" &&
    mergeJob.percent >= 3 &&
    mergeJob.elapsed_seconds >= 2
      ? Math.round(
          (mergeJob.elapsed_seconds / mergeJob.percent) *
            (100 - mergeJob.percent),
        )
      : null;

  useEffect(() => {
    if (!genericToolProgressActive || toolRunStartedAt == null) {
      return;
    }
    const id = window.setInterval(() => setToolRunClock((c) => c + 1), 1000);
    return () => clearInterval(id);
  }, [genericToolProgressActive, toolRunStartedAt]);

  const genericToolElapsedSec = useMemo(() => {
    if (toolRunStartedAt == null) {
      return 0;
    }
    return Math.floor((Date.now() - toolRunStartedAt) / 1000);
  }, [toolRunStartedAt, toolRunClock]);

  const genericToolEstimateSec = useMemo(() => {
    if (toolRunFileBytes <= 0) {
      return 90;
    }
    const mb = toolRunFileBytes / (1024 * 1024);
    const k =
      selectedFeatureId === "compress"
        ? 5.2
        : selectedFeatureId === "pdf-to-word" ||
            selectedFeatureId === "pdf-to-excel"
          ? 4.0
          : selectedFeatureId === "split"
            ? 2.4
            : selectedFeatureId === "encrypt"
              ? 3.2
              : 3.0;
    const estimateBase = Math.max(40, Math.min(1800, Math.round(mb * k + 22)));
    if (premiumProcessingLane) {
      return Math.max(35, Math.round(estimateBase * 0.85));
    }
    return estimateBase;
  }, [toolRunFileBytes, selectedFeatureId, premiumProcessingLane]);

  // PDF'ten Word'e: yüklenen dosya taranmış (görüntü) ise önceden bilgi verilir.
  // Kontrol cihazda yapılır; dosya bu iş için sunucuya gönderilmez.
  const [scannedWordWarn, setScannedWordWarn] = useState(false);
  const [scannedWordPages, setScannedWordPages] = useState(0);
  const wordWarnFile =
    selectedFeatureId === "pdf-to-word" || selectedFeatureId === "pdf-to-excel"
      ? uploads[0]?.file ?? null
      : null;
  const wordWarnEncrypted = uploads[0]?.encrypted ?? false;
  useEffect(() => {
    setScannedWordWarn(false);
    setScannedWordPages(0);
    if (!wordWarnFile || wordWarnEncrypted) {
      return;
    }
    let cancelled = false;
    void import("./lib/pdfText")
      .then((m) => m.extractPdfText(wordWarnFile))
      .then((r) => {
        if (!cancelled && r.likelyScanned) {
          setScannedWordWarn(true);
          setScannedWordPages(r.pageCount);
        }
      })
      .catch(() => {
        /* okunamayan dosyada uyarı gösterilmez */
      });
    return () => {
      cancelled = true;
    };
  }, [wordWarnFile, wordWarnEncrypted]);

  const genericToolFileMb = toolRunFileBytes / (1024 * 1024);
  const genericToolRemainingSecEstimated = Math.max(
    0,
    genericToolEstimateSec - genericToolElapsedSec,
  );
  // Arka planda çalışan araçlarda sunucu GERÇEK sayfa ilerlemesini bildirir;
  // o varsa süre tahminine dayalı çubuk kullanılmaz. Tahmini çubuk, işlem
  // tahminden uzun sürdüğünde %99'da donup "takıldı" izlenimi veriyordu.
  const genericToolPercent = toolUploadPct !== null
    ? Math.min(99, Math.max(1, toolUploadPct))
    : toolJobProgress
    ? Math.min(99, Math.max(2, toolJobProgress.percent))
    : Math.min(
        99,
        Math.max(
          2,
          Math.round(
            (genericToolElapsedSec / Math.max(genericToolEstimateSec, 1)) * 100,
          ),
        ),
      );
  // Kalan süre: yüklemede bilinmez (gizlenir); iş ilerlemesi varsa GERÇEK hıza göre,
  // yoksa tahmine göre. Tahmin dolduysa yanlış süre göstermek yerine gizlenir.
  const genericToolRemainingSec =
    toolUploadPct !== null
      ? 0
      : toolJobProgress && toolJobProgress.percent >= 5
        ? Math.round(
            (genericToolElapsedSec * (100 - toolJobProgress.percent)) /
              toolJobProgress.percent,
          )
        : genericToolRemainingSecEstimated;
  const genericProgressIndeterminate =
    !toolJobProgress &&
    toolUploadPct === null &&
    genericToolProgressActive &&
    (premiumProcessingLane
      ? genericToolElapsedSec < 4 || genericToolPercent < 5
      : genericToolElapsedSec < 5 || genericToolPercent < 6);

  useEffect(() => {
    if (submitting) {
      setUpgradeNudgeLoadingHidden(false);
    }
  }, [submitting]);

  useEffect(() => {
    if (toolProgressSuccess) {
      setUpgradeNudgePostSuccessHidden(false);
    }
  }, [toolProgressSuccess]);

  const deleteWouldRemoveEveryPage = useMemo(() => {
    if (selectedFeature.id !== "delete-pages") {
      return false;
    }
    const maxP = uploads[0]?.pageCount ?? null;
    const raw = deletePagesText.trim();
    if (!maxP || !raw) {
      return false;
    }
    if (validatePagesFormat(deletePagesText, language)) {
      return false;
    }
    if (validatePagesMax(deletePagesText, maxP, language)) {
      return false;
    }
    const exp = expandPagesString(deletePagesText, maxP, language);
    return exp !== null && exp.length >= maxP;
  }, [selectedFeature.id, deletePagesText, uploads, language]);

  const splitInputDisabled = uploads.length === 0;
  const toolNeedsUpload = selectedFeature.requiresUpload !== false;

  // İşlem bitince gösterilecek "sıradaki adım" önerileri: yalnız PDF çıktısı olan
  // araçlar için, ilgili (ters/anlamsız olmayan) ve o an GÖRÜNÜR araçlardan 3 tanesi.
  /** Sonuç paneli açık mı (paylaşım diyaloğu öndeyken gizlenir). */
  const resultReady = mergeShareReady && !mergeShare ? mergeShareReady : null;
  /**
   * Sıkıştırma sonucunda GERÇEKTE ne kazanıldığı. Kullanıcı sonuç ekranında
   * yalnızca "hazır" görüyordu; kazancı görmeden aracın işe yarayıp
   * yaramadığını anlayamıyordu. Yalnızca sıkıştırmada ve girdi boyutu
   * biliniyorsa gösterilir.
   */
  const compressResultSubtitle = useMemo(() => {
    if (resultReady?.toolId === "deskew-pdf") return W.deskewResultNote;
    if (resultReady?.toolId === "repair-pdf") return W.repairResultNote;
    if (!resultReady || resultReady.toolId !== "compress") {
      return undefined;
    }
    const from = resultReady.sourceBytes ?? 0;
    const to = resultReady.blob.size;
    if (from <= 0 || to <= 0) {
      return undefined;
    }
    // Hedef boyut kullanıldıysa sonucu HEDEFE göre ve dürüstçe yorumla.
    if (resultReady.compressTargetKb) {
      const targetKb = resultReady.compressTargetKb;
      const o = compressTargetOutcome({
        sourceBytes: from,
        resultBytes: to,
        targetKb,
        filename: resultReady.filename,
      });
      const tgt = formatTargetKb(targetKb);
      if (o.kind === "already") {
        return W.compressTargetAlready(formatFileSize(from), tgt);
      }
      const base =
        o.kind === "reached"
          ? W.compressTargetReached(formatFileSize(from), formatFileSize(to), tgt)
          : W.compressTargetMissed(formatFileSize(to), tgt, !!resultReady.compressRasterAllowed);
      const withRaster = o.rasterized ? `${base} ${W.compressRasterNote}` : base;
      return `${withRaster} ${W.compressSignatureNote}`;
    }
    const pct = Math.round((1 - to / from) * 100);
    if (pct <= 0) {
      return W.compressResultNoGain;
    }
    return `${W.compressResultGain(formatFileSize(from), formatFileSize(to), pct)}. ${W.compressSignatureNote}`;
  }, [resultReady, W]);
  // Çok dosyalı araçlarda plan sınırı dosyaların TOPLAMI içindir.
  const totalSizeError =
    selectedFeature.multiple && toolNeedsUpload
      ? totalSizeLimitMessage(
          uploads.map((u) => u.file),
          currentFileLimitMB(),
          language,
        )
      : null;
  /* PDF Birleştir: dosya eklenince çalışma sahnesi (ortak düğmeler, başlık küçülür). */
  const mergeStaged = contentPanel === "tool" && (uploads.length > 0 || selectedFeatureId === "html-to-pdf");
  const mergeStageRef = useToolStage<HTMLElement>(mergeStaged);

  const submitDisabled =
    submitting ||
    totalSizeError !== null ||
    (toolNeedsUpload && uploads.length === 0) ||
    !selectedFeatureAllowed ||
    (selectedFeature.id === "split" &&
      splitNeedsPages(splitMode) &&
      (!!pagesError || !pagesText.trim())) ||
    (selectedFeature.id === "delete-pages" &&
      (!!deletePagesError || !deletePagesText.trim())) ||
    (selectedFeature.id === "organize-pdf" && organizePageOrder.length === 0) ||
    (showUnlockPasswordField && !unlockOpenPassword.trim()) ||
    (selectedFeature.id === "watermark" &&
      watermarkMissingContent(watermarkPhrase, watermarkImage !== null)) ||
    (selectedFeature.id === "html-to-pdf" &&
      htmlToPdfMode === "url" &&
      !htmlToPdfUrl.trim()) ||
    (selectedFeature.id === "html-to-pdf" &&
      htmlToPdfMode === "html" &&
      !htmlToPdfRaw.trim()) ||
    (showSplitPasswordField && !password.trim()) ||
    (showEncryptSourcePasswordField && !inputPassword.trim()) ||
    (selectedFeature.id === "encrypt" &&
      (!outputPassword.trim() || uploads.length === 0)) ||
    mergeHasMissingPasswords ||
    (selectedFeature.id === "merge" && uploads.length < 2) ||
    (selectedFeature.id === "merge" &&
      uploads.some((u) => u.pageCount === 0)) ||
    toolFilesStillInspecting ||
    uploads.some((u) => rowError(u) !== null) ||
    uploads.some(
      (u) => uploadLimitMessage(u, selectedFeatureId, language) !== null,
    ) ||
    deleteWouldRemoveEveryPage;

  /**
   * Seçilen dosyanın sayfa önizlemesi gösterilsin mi?
   *
   * Araçların çoğunda dosya seçilince ekranda yalnızca adı ve boyutu yazıyordu;
   * kullanıcı doğru belgeyi yüklediğini ancak işlemi çalıştırdıktan sonra
   * anlıyordu. Sayfa Sırala'daki kart görünümü artık burada da gösteriliyor.
   *
   * Yalnızca TEK PDF için: birden çok dosyada (birleştir gibi) sıralanabilir
   * liste daha yararlıdır. Sayfa sayısı koşul DEĞİLDİR — o bilgi sunucudaki ön
   * kontrolden gelir ve gecikebilir ya da hiç gelmeyebilir; ızgara sayfaları
   * tarayıcıda kendisi sayar.
   *
   * PDF Sıkıştır HARİÇ: orada işlem tüm sayfalara uygulanır ve sayfa seçimi yoktur;
   * kullanıcıya sayfaları göstermek bir şey katmıyor, üstelik sade dosya kartında
   * "Beklenen küçülme" bilgisi görünüyor (önizleme kartında görünmüyordu).
   */
  const previewItem = uploads.length === 1 ? uploads[0] : undefined;
  const showToolFilePreview =
    !!previewItem &&
    previewItem.file.type === "application/pdf" &&
    !previewItem.inspecting &&
    // Bozuk / şifreli / okunamayan PDF'te dosya kartı (uyarı etiketiyle) görünür kalır.
    !previewItem.corrupt &&
    !previewItem.inspectFailed &&
    !(previewItem.encrypted && !password) &&
    selectedFeature.id !== "compress" &&
    // Birleştirmede sayfa önizlemesi gereksiz: sıralanabilir dosya listesi yeterli.
    selectedFeature.id !== "merge" &&
    // Dönüştürme araçlarında işlem tüm belgeye uygulanır; sayfaları göstermek bir şey katmıyor.
    !CONVERSION_FEATURES_WITHOUT_PREVIEW.has(selectedFeature.id);

  /**
   * Yasal sayfa / Hakkımızda: açılırken en üstten başlar; "Geri dön"de kullanıcı ayrıldığı noktaya
   * (ör. alt bilgideki bağlantı) döner. Tarayıcı geri tuşunun varsayılan davranışıyla aynı.
   */
  function rememberScrollPosition() {
    savedScrollRef.current = {
      page: window.scrollY,
      shell: dashboardScrollRef.current?.scrollTop ?? 0,
    };
  }

  function restoreScrollPosition() {
    const saved = savedScrollRef.current;
    savedScrollRef.current = null;
    if (!saved || (!saved.page && !saved.shell)) return;
    // Sayfa tembel yüklenir (Suspense); yükseklik oluşana kadar kısa aralıklarla tekrar dene.
    let tries = 0;
    const apply = () => {
      const shellEl = dashboardScrollRef.current;
      if (saved.page) window.scrollTo({ top: saved.page, behavior: "instant" });
      if (saved.shell && shellEl) shellEl.scrollTo({ top: saved.shell, behavior: "instant" });
      tries += 1;
      const pageOk = !saved.page || Math.abs(window.scrollY - saved.page) < 2;
      const shellOk = !saved.shell || (shellEl !== null && Math.abs(shellEl.scrollTop - saved.shell) < 2);
      if (!(pageOk && shellOk) && tries < 20) window.setTimeout(apply, 50);
    };
    window.requestAnimationFrame(apply);
  }

  function openLegalPage(target: LegalView) {
    if (
      view === "landing" ||
      view === "login" ||
      view === "register" ||
      view === "admin_login" ||
      view === "forgot_password" ||
      view === "web"
    ) {
      setLegalBackView(view);
      rememberScrollPosition();
    }
    setView(target);
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function openContactModal() {
    setContactError("");
    setContactModalOpen(true);
  }

  function closeContactModal() {
    setContactModalOpen(false);
  }

  function openCreditsWorkspaceFromNav() {
    setActiveSidebar("subscription");
    setContentPanel("subscription");
  }

  async function handleContactModalSubmit(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    if (contactSubmitInFlightRef.current) {
      return;
    }

    setContactError("");

    const tr = language === "tr";
    if (!contactName.trim()) {
      setContactError(tr ? "Ad soyad gerekli." : "Name is required.");
      return;
    }
    if (contactName.trim().length < 2) {
      setContactError(
        tr
          ? "Ad soyad en az 2 karakter olmalı."
          : "Name must be at least 2 characters.",
      );
      return;
    }
    if (!contactEmail.trim()) {
      setContactError(tr ? "E-posta gerekli." : "Email is required.");
      return;
    }
    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailPattern.test(contactEmail.trim())) {
      setContactError(
        tr ? "Geçerli bir e-posta girin." : "Enter a valid email address.",
      );
      return;
    }
    if (!contactMessage.trim()) {
      setContactError(tr ? "Mesaj gerekli." : "Message is required.");
      return;
    }
    if (contactMessage.trim().length < 10) {
      setContactError(
        tr
          ? "Mesaj en az 10 karakter olmalı."
          : "Message must be at least 10 characters.",
      );
      return;
    }

    contactSubmitInFlightRef.current = true;
    setContactSubmitting(true);
    try {
      await submitContactForm({
        name: contactName.trim(),
        email: contactEmail.trim(),
        message: contactMessage.trim(),
        website: contactWebsite.trim(),
      });
      setContactName("");
      setContactEmail("");
      setContactMessage("");
      setContactWebsite("");
      setContactError("");
      closeContactModal();
      showToast(
        "success",
        tr ? "İletişim" : "Contact",
        tr
          ? "Mesajınız başarıyla gönderildi"
          : "Your message has been sent successfully",
      );
    } catch (error) {
      setContactError(
        error instanceof Error
          ? error.message
          : tr
            ? "Gönderilemedi."
            : "Could not send.",
      );
    } finally {
      contactSubmitInFlightRef.current = false;
      setContactSubmitting(false);
    }
  }

  function closeLegalPage() {
    setView(legalBackView);
    restoreScrollPosition();
  }

  function openWorkspace() {
    setSelectedFeatureId("split");
    setActiveSidebar("split");
    setContentPanel("tool");
    setAuthError("");
    setView(isAuthenticated ? "web" : "login");
    if (isAuthenticated) reopenPhotoSection();
  }

  // "Panele git" (SEO/blog sayfalarının üst barı): bu sayfalar pathname'e göre
  // erken-return ile render edilir → sadece setView demek görünümü DEĞİŞTİRMEZ
  // (buton çalışmıyor görünür). URL'i de workspace'e taşımalıyız.
  function goToWorkspaceApp() {
    if (typeof window !== "undefined") {
      window.history.pushState({}, "", workspacePathForFeature("split"));
    }
    openWorkspace();
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }

  // MİSAFİR-ÖNCELİKLİ: Bir araca DOĞRUDAN git → /tools/<slug> URL'i + "web"
  // görünümü. Giriş YAPMAMIŞSA login'e ATILMAZ; guest-block devreye girer
  // (client-capable araçta GuestPdfTool, diğerinde tanıtım). Giriş yapmışsa
  // workspace'te o araç açılır.
  // Bazı araçlar workspace "tool" formu DEĞİL, kendi cihaz-içi panelinde açılır.
  // Bu araçlara aktarılan PDF `pendingToolFile` üzerinden ilgili panele yüklenir
  // (takeScannedPdf effect'i contentPanel !== "tool" iken setPendingToolFile yapar).
  const SPECIAL_TOOL_PANEL = SPECIAL_TOOL_PANELS;
  // AI araçları "ai" panelinde açılır (aiModal moduyla). Aktarılan PDF pendingToolFile
  // üzerinden ilgili AI aracına yüklenir.
  const AI_TOOL_MODE = AI_TOOL_MODES;

  function navigateToTool(featureId: FeatureId) {
    const photoSection = isPhotoSectionSlug(featureId as string);
    rememberSection(photoSection ? sectionOfSlug(featureId as string) : "pdf");
    if (isPhotoHostSlug(featureId as string) || isVideoHostSlug(featureId as string)) {
      openPhotoTool(featureId as string);
      setAuthError("");
      pushToolPath(featureId as string);
      setView("web");
      window.scrollTo({ top: 0, behavior: "instant" });
      return;
    }
    const special = SPECIAL_TOOL_PANEL[featureId as string];
    const aiMode = AI_TOOL_MODE[featureId as string];
    selectFamilyTab(featureId as string);
    setSelectedFeatureId(featureId);
    setActiveSidebar(featureId as unknown as SidebarToolId);
    if (aiMode) {
      setAiModal(aiMode);
      setContentPanel("ai");
    } else {
      setContentPanel(special ?? "tool");
    }
    setAuthError("");
    pushToolPath(toolSlugForFeature(featureId));
    setView("web");
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  // Fotoğraf aracının bitiş ekranından sıradaki araca geçiş (dosya bellekte bekler, hedef araç alır).
  const openNextPhotoToolRef = useRef<(slug: string, count: number) => void>(() => {});
  const [, setPhotoNavTick] = useState(0);
  openNextPhotoToolRef.current = (slug, count) => {
    navigateToTool(slug as FeatureId);
    window.history.replaceState({}, "", withLangPrefix(`/tools/${slug}`, language));
    setPhotoNavTick((n) => n + 1);
    const media = isVideoHostSlug(slug);
    showToast(
      "success",
      media ? (language === "tr" ? "Dosya taşındı" : "File carried over") : language === "tr" ? "Fotoğraf taşındı" : "Photo carried over",
      language === "tr"
        ? `${media ? (count === 1 ? "Dosyanız" : `${count} dosya`) : count === 1 ? "Fotoğrafınız" : `${count} fotoğraf`} bu araca aktarıldı.`
        : media
          ? `${count === 1 ? "Your file is" : `${count} files are`} now in this tool.`
          : `${count === 1 ? "Your photo is" : `${count} photos are`} now in this tool.`,
    );
  };
  // Zincirleme işlem: sonuç ekranlarındaki "Sıradaki işlem" araca buradan gider; dosyayı
  // lib/chain/deliver.ts hedef aracın kendi yükleme alanına bırakır.
  registerChainHost({
    locked: (slug) => lockedFeatures.has(slug as FeatureId),
    needsAccount: () => !isAuthenticated,
    open: (slug) => {
      if (lockedFeatures.has(slug as FeatureId)) {
        setUpgradeModalOpen(true);
        return false;
      }
      setMergeShareReady(null);
      setMergeShare(null);
      setPendingToolFile(null);
      setScanTransfer(null);
      resetForm(true);
      navigateToTool(slug as FeatureId);
      window.history.replaceState({}, "", withLangPrefix(`/tools/${toolSlugForFeature(slug as FeatureId)}`, language));
      setPhotoNavTick((n) => n + 1);
      return true;
    },
  });
  useEffect(() => {
    const onOpen = (e: Event) => {
      const d = (e as CustomEvent<{ slug: string; count: number }>).detail;
      openNextPhotoToolRef.current(d.slug, d.count);
    };
    window.addEventListener(OPEN_PHOTO_TOOL_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_PHOTO_TOOL_EVENT, onOpen);
  }, []);

  // PDF Merkezi'nde bir araç seçilince: PDF'i koru (IndexedDB) + o araca git.
  async function handlePickFromHub(toolId: string) {
    if (!pdfHubFile) return;
    try {
      await saveScannedPdf(pdfHubFile);
    } catch {
      /* IndexedDB yoksa yoksay */
    }
    setPdfHubFile(null);
    navigateToTool(toolId as FeatureId);
  }

  /**
   * Sidebar'daki ÖZEL paneller (Editör / İmza / İşaretle / Kırp) ve AI araçları
   * `handleSidebarSelect` yolundan GEÇMEZ; kendi `onOpen*` callback'leriyle
   * yalnızca `setContentPanel(...)` çağırıyorlardı. Bu yüzden o an açık olan PDF
   * araca aktarılmıyor, araç boş açılıyordu ("araç açılıyor ama dosya gelmiyor").
   * Normal araçlar aynı durumda `carryFilesToTool` ile dosyayı taşıyor.
   *
   * Bu paneller dosyayı `initialFile` (= `pendingToolFile`) prop'u ile alır.
   *
   * DOSYAYI DOĞRUDAN `setPendingToolFile` İLE VERME: `contentPanel` değişince
   * koşan teslim effect'i IndexedDB'de bekleyen dosya bulamayınca
   * `pendingToolFile`'ı null'lar ve tam da verdiğimiz dosyayı siler.
   * `scanDeliveryCountRef` artırmak da İŞE YARAMAZ — effect sayacı KENDİ
   * koşusunun başında okuyor, artış zaten olmuş oluyor, koşul hep eşit çıkıyor.
   *
   * Bunun yerine `handlePickFromHub`'ın kanıtlanmış yolu: dosyayı IndexedDB'ye
   * yaz, teslimi effect'in KENDİSİ yapsın (`contentPanel !== "tool"` dalında
   * `setPendingToolFile(f)`). Böylece silme/verme yarışı tamamen ortadan kalkar.
   * Bu yüzden çağıranlar paneli değiştirmeden ÖNCE bunu `await` etmeli.
   *
   * Yalnızca form aracından (`contentPanel === "tool"`) geçişte taşır: başka bir
   * panelden gelirken `uploads` kullanıcının GÖRMEDİĞİ eski bir dosyayı tutuyor
   * olabilir, onu sürüklemek şaşırtıcı olurdu.
   */
  async function carryOpenPdfToPanel(): Promise<boolean> {
    if (contentPanel !== "tool") return false;
    const pdf = uploads
      .filter((u) => !u.corrupt)
      .map((u) => u.file)
      .find((f) => fileExtension(f.name) === "pdf");
    if (!pdf) return false;
    try {
      await saveScannedPdf(pdf);
    } catch {
      return false; // IndexedDB yoksa sessizce vazgeç — araç boş açılır (eski davranış)
    }
    const trLang = language === "tr";
    showToast(
      "success",
      trLang ? "Dosya taşındı" : "File carried over",
      trLang
        ? `“${pdf.name}” bu araca aktarıldı — tekrar yüklemene gerek yok.`
        : `“${pdf.name}” brought here — no need to upload again.`,
    );
    return true;
  }

  /** Özel panele geç — açık PDF varsa beraberinde taşı. */
  /**
   * KENAR ÇUBUĞUNDAN ARAÇ DEĞİŞTİRİNCE ÖNCEKİ BELGE PEŞİNDEN GELMEMELİ.
   *
   * Bir araca belge aktardıktan sonra kenar çubuğundan başka bir araca geçen
   * kullanıcıya hep aynı dosya açılıyordu ("takılıyor"). İki ayrı sebep vardı:
   *
   * 1. Bu fonksiyon paneli değiştiriyor ama ADRESİ değiştirmiyordu. Teslim
   *    effect'i hedefi adresten okuduğu için (tam sayfa yüklemede state henüz
   *    oturmadığından böyle yapılmıştı) adres eski araçta kalınca effect
   *    "hedef panel açılmadı" deyip erken çıkıyor, bekleyen dosyayı temizleme
   *    adımına hiç varamıyordu.
   * 2. `pendingToolFile` state'te duruyordu; yeni panel onu `initialFile` diye
   *    alıp önceki belgeyi açıyordu.
   *
   * Çözüm: adresi de yeni araca taşı ve taşınacak bir belge YOKSA bekleyeni
   * temizle. Taşıma varsa (`carryOpenPdfToPanel` true döndüyse) dosya bilerek
   * götürülüyordur — ona dokunma.
   */
  function pushToolPath(slug: string | undefined) {
    if (!slug) return;
    selectFamilyTab(slug);
    const target = withLangPrefix(`/tools/${slug}`, language);
    if (window.location.pathname !== target) {
      window.history.pushState({}, "", target);
    }
  }

  /**
   * Menüden panel açmanın TEK yolu: önce adres, sonra panel. Adres eski araçta kalırsa
   * sekme başlığı da yanlış olur, yenileme başka araca düşer, geri tuşu şaşar.
   */
  function openMenuPanel(panel: ContentPanel) {
    setMergeShareReady(null);
    setMergeShare(null);
    pushToolPath(panelToolSlug(panel, { docTab, udfTab }));
    setContentPanel(panel);
  }

  /** Menüden fotoğraf aracı: `openPhotoTool` açılışta da koştuğu için adresi burada yazarız. */
  function openPhotoFromMenu(slug: string) {
    pushToolPath(slug);
    openPhotoTool(slug);
  }

  async function openPanelWithOpenPdf(panel: ContentPanel) {
    const carried = await carryOpenPdfToPanel();
    // Açık "PDF hazır" ekranı geride kalmasın — forma dönünce tekrar karşılamasın.
    setMergeShareReady(null);
    setMergeShare(null);
    if (!carried) setPendingToolFile(null);
    pushToolPath(panelToolSlug(panel, { docTab, udfTab }));
    setContentPanel(panel);
  }

  /** AI aracına geç — açık PDF varsa beraberinde taşı (batch/compare çok dosyalı, taşınmaz). */
  async function openAiWithOpenPdf(
    mode: "summarize" | "chat" | "extract" | "translate" | "batch" | "compare" | "redact" | "contract" | "photo" | "quiz",
  ) {
    const carried =
      mode !== "batch" && mode !== "compare" && mode !== "contract" && mode !== "photo" ? await carryOpenPdfToPanel() : false;
    setMergeShareReady(null);
    setMergeShare(null);
    if (!carried) setPendingToolFile(null);
    pushToolPath(AI_MODE_TO_TOOL_SLUG[mode]);
    setAiModal(mode);
    setContentPanel("ai");
  }

  // Belge Tarayıcı / Taramalarım'da "Araçlarda aç" → seçilen araca PDF'i aktar.
  // AKIŞ: önce hedef araca GİDİLİR (dosya YÜKLENMEDEN), sonra "aktarıldı" onay
  // penceresi çıkar. Dosya ancak kullanıcı "Tamam"a bastığında araca yüklenir —
  // böylece görsel sayfa seçici (ve diğer otomatik adımlar) onaydan önce açılmaz.
  // Bu yüzden burada ne chainToTool (sağ alt "Dosya taşındı" bildirimi) ne de
  // IndexedDB (pendingScan) kullanılır; dosya onaya kadar state'te bekletilir.
  async function handleScannerPick(file: File, toolId: string) {
    const isSpecialPanel = !!SPECIAL_TOOL_PANEL[toolId] || !!AI_TOOL_MODE[toolId];
    const isWorkspaceFormTool = workspaceFeatures.some((f) => f.id === toolId);
    // Kullanıcının planında olmayan (workspace listesinde bulunmayan) normal araç:
    // yönlendirsek "en baştaki araca" geri düşer ve dosya kaybolur → yükseltmeyi aç.
    if (isAuthenticated && !isSpecialPanel && !isWorkspaceFormTool) {
      setUpgradeModalOpen(true);
      return;
    }
    if (isAuthenticated && !isSpecialPanel && isWorkspaceFormTool) {
      window.history.pushState({}, "", workspacePathForFeature(toolId as FeatureKey));
      setView("web");
      // Araca temiz state ile geç (dosya onaydan sonra handleNewFiles ile eklenir).
      setMergeShareReady(null);
      setMergeShare(null);
      resetForm(true);
      setContentPanel("tool");
      setActiveSidebar(toolId as SidebarToolId);
      setSelectedFeatureId(toolId as FeatureId);
      setScanTransfer({ file, toolId, mode: "form" });
      window.scrollTo({ top: 0, behavior: "instant" });
      return;
    }
    navigateToTool(toolId as FeatureId);
    setScanTransfer({ file, toolId, mode: "panel" });
  }

  /** Onay penceresindeki "Tamam" → dosya gerçekten araca yüklenir. */
  function confirmScanTransfer() {
    const pending = scanTransfer;
    if (!pending) return;
    setScanTransfer(null);
    scanDeliveryCountRef.current += 1;
    if (pending.mode === "form") {
      void handleNewFiles([pending.file]);
    } else {
      // Editör / imza / yorum / kırp / AI panelleri ve misafir araç sayfaları
      // dosyayı `initialFile` (pendingToolFile) üzerinden alır.
      setPendingToolFile(pending.file);
    }
  }

  /**
   * PWA dosya açma: "PDF ile aç → PDF Platform" seçildiğinde dosya launchQueue
   * ile gelir.
   *
   * PENCERE DAVRANIŞI manifest'te belirlenir, burada değil: `launch_handler`
   * ayarı `navigate-new` olduğu için her dosya YENİ bir pencerede açılır.
   * Önceki değer (`navigate-existing`) açık olan pencereyi dosyanın adresine
   * TAŞIYORDU; kullanıcı bir belge üzerinde çalışırken başka bir PDF açtığında
   * üzerinde çalıştığı iş ekrandan siliniyordu (kullanıcı bildirdi).
   *
   * Birden çok dosya tek pencereye düşerse (Windows dışı) yalnızca ilki açılır;
   * Windows'ta işletim sistemi zaten dosya başına bir pencere başlatır.
   */
  useEffect(() => {
    const w = window as unknown as {
      launchQueue?: {
        setConsumer: (cb: (p: { files?: Array<{ getFile: () => Promise<File> }> }) => void) => void;
      };
    };
    if (!w.launchQueue?.setConsumer) return;
    w.launchQueue.setConsumer(async (params) => {
      if (!params.files?.length) return;
      try {
        const file = await params.files[0]!.getFile();
        const tool = new URLSearchParams(window.location.search).get("open") || "hub";
        if (tool === "hub") {
          setPdfHubFile(file);
        } else {
          try {
            await saveScannedPdf(file);
          } catch {
            /* yoksay */
          }
          navigateToTool(tool as FeatureId);
        }
      } catch {
        /* yoksay */
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Bir araç sayfası açıldığında bekleyen (taranan/açılan) PDF varsa bir kez yükle.
  useEffect(() => {
    if (view !== "web" || !selectedFeatureId || isRestoring) return;
    // ── Durum URL ile OTURMADAN dosyaya dokunma ────────────────────────────────
    // Tam sayfa yüklemede (PWA "PDF ile aç" akışı dahil) `selectedFeatureId`,
    // `contentPanel` ve `aiModal` sırayla oturuyor; bu effect ise aradaki her
    // commit'te koşuyor. Erken koşan bir tur IndexedDB kaydını TÜKETİP dosyayı
    // yanlış hedefe (ör. AI aracı yerine forma) verince dosya kayboluyordu.
    // Çözüm: hedef URL'den okunur ve ilgili panel gerçekten açılana kadar BEKLENİR.
    // Beklerken dosya IndexedDB'de durur — hiçbir koşulda kaybolmaz.
    const urlSlug = currentToolSlugFromUrl();
    if (urlSlug) {
      const wantAi = AI_TOOL_MODES[urlSlug];
      const wantPanel = SPECIAL_TOOL_PANELS[urlSlug];
      if (wantAi) {
        if (contentPanel !== "ai" || aiModal !== wantAi) return;
      } else if (wantPanel) {
        if (contentPanel !== wantPanel) return;
      } else if (isAuthenticated) {
        // Normal workspace form aracı: doğru araç seçili ve form paneli açık olmalı.
        if (contentPanel !== "tool" || toolSlugForFeature(selectedFeatureId) !== urlSlug) {
          return;
        }
      }
    }
    let cancelled = false;
    const deliveryCountAtStart = scanDeliveryCountRef.current;
    (async () => {
      try {
        // ÖNCE OKU, TESLİM ET, SONRA SİL. Eskiden `takeScannedPdf` okurken
        // siliyordu; bu effect iptal edilirse dosya ne IndexedDB'de ne araçta
        // kalıyor, geçici bir ref'te mahsur kalıp sessizce kayboluyordu
        // (tarayıcıda doğrulandı). Peek/clear ile kayıp penceresi yok: teslim
        // olmadan kayıt silinmiyor, iptal olan koşudan sonra bir sonraki koşu
        // dosyayı hâlâ IndexedDB'de buluyor.
        const f = await peekScannedPdf();
        if (cancelled) return;
        if (!f) {
          // Az önce teslim ettiğimiz dosya HÂLÂ kendi aracındaysa silme. Tam sayfa
          // yüklemede bu effect birkaç kez koşuyor (view → selectedFeatureId →
          // contentPanel sırayla oturuyor); ilk koşu dosyayı teslim ediyor, sonraki
          // koşu IndexedDB'yi boş bulup tam da o dosyayı siliyordu.
          if (deliveredForRef.current?.slug === currentToolSlugFromUrl()) {
            return;
          }
          deliveredForRef.current = null;
          // Onay bekleyen bir aktarım varsa (kullanıcı "Tamam"a yeni basmış olabilir)
          // yeni yüklenen dosyayı silme.
          if (
            !scanTransferRef.current &&
            scanDeliveryCountRef.current === deliveryCountAtStart
          ) {
            setPendingToolFile(null);
          }
          return;
        }
        // Hedefi `contentPanel`in O ANKİ değerine göre seçmek YANLIŞ: tam sayfa
        // yüklemede (PWA "PDF ile aç" akışı dahil) bu effect, panel henüz
        // varsayılan "tool" iken koşuyor. `syncPanelFromSeoToolPath` paneli
        // "ai"/"editor" yapmadan ÖNCE dosya `handleNewFiles` ile FORMA veriliyor,
        // panel değişince de form sıfırlandığı için dosya kayboluyordu
        // (tarayıcıda doğrulandı: IndexedDB kaydı tüketiliyor ama araç boş açılıyor).
        // Hedefi URL'DEN belirle. `selectedFeatureId` de `contentPanel` gibi tam
        // sayfa yüklemede henüz oturmamış olabiliyor (ikisi de varsayılan "split"/
        // "tool" iken bu effect koşuyor) — bu yüzden state'e bakmak yetmiyordu.
        // URL ise ilk andan itibaren doğru: /tools/hassas-veri-gizle.
        const slug = currentToolSlugFromUrl();
        const opensInOwnPanel = !!SPECIAL_TOOL_PANELS[slug] || !!AI_TOOL_MODES[slug];
        // Aynı dosyayı iki koşu birden teslim etmesin (peek silmediği için mümkün).
        if (deliveringRef.current) return;
        deliveringRef.current = true;
        try {
          if (isAuthenticated && !opensInOwnPanel && contentPanel === "tool") {
            // Giriş yapmış kullanıcı → workspace SERVER form aracı: dosyayı forma yükle.
            await handleNewFiles([f]);
          } else {
            // Misafir guest araç / editör / AI paneli → initialFile ile yükle.
            deliveredForRef.current = { slug, file: f };
            setPendingToolFile(f);
          }
          // Teslim BAŞARILI → ancak şimdi sil.
          await clearScannedPdf();
        } finally {
          deliveringRef.current = false;
        }
      } catch {
        /* yoksay */
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, selectedFeatureId, isAuthenticated, contentPanel, aiModal, isRestoring]);

  function handleSidebarSelect(id: SidebarToolId) {
    setActiveSidebar(id);
    if (id !== "subscription" && lockedFeatures.has(id)) {
      setUpgradeModalOpen(true);
    }
    if (id === "subscription") {
      setContentPanel("subscription");
      return;
    }
    // Adres de seçilen araca geçer (yenileme ve geri tuşu bunu okur).
    pushToolPath(toolSlugForFeature(id as FeatureKey));
    // Açık dosya(lar) varken başka bir araca geçiliyorsa dosyayı YENİDEN YÜKLETME:
    // hedef araç bu türü kabul ediyorsa olduğu gibi taşı (araç değişince koşan
    // reset effect'i dosyayı silmesin diye carryFilesToTool/rAF yolunu kullanır).
    if (contentPanel === "tool" && id !== selectedFeatureId && !lockedFeatures.has(id)) {
      const carry = uploads.filter((u) => !u.corrupt).map((u) => u.file);
      const target = workspaceFeatures.find((f) => f.id === id);
      // `requiresUpload: false` araçlar (html-to-pdf) dosya almaz; accept'leri de
      // boş olduğu için filtre her şeyi "kabul" ediyor ve dosya taşınmış gibi
      // bildirim çıkıyordu. Bu araçlara taşımayı hiç deneme.
      if (carry.length > 0 && target && target.requiresUpload !== false) {
        const allowed = allowedExtensionsFromAccept(target.accept);
        const { rejected } = partitionByAllowedExtensions(carry, allowed);
        // Tür uyuşmuyorsa (ör. PDF'ten Word'e'den PDF'e) taşımayı dene bile deme.
        if (rejected.length === 0) {
          carryFilesToTool(id as FeatureId, carry);
          return;
        }
      }
    }
    // "PDF hazır" ekranı açıkken başka bir araca geçilebilmeli: sonucu kapat ve
    // hedef aracın formuyla temiz başla (kullanıcı «Kapat»a basmak zorunda kalmasın).
    if (id !== selectedFeatureId) {
      setMergeShareReady(null);
      setMergeShare(null);
    }
    // Özel bir panelden (editör/imza/AI) form aracına dönerken önceki belge
    // bekletilmeye devam etmesin; kullanıcı yeni bir işe başlıyor.
    setPendingToolFile(null);
    setContentPanel("tool");
    setSelectedFeatureId(id);
  }

  function handleDashboardLogoClick() {
    setView("landing");
    window.history.replaceState({}, "", "/");
  }

  function handleNavScans() {
    setContentPanel("scans");
  }

  function handleNavProfile() {
    setContentPanel("profile");
  }

  function handleNavPassword() {
    setChangePasswordModalOpen(true);
  }

  async function handleAuthSubmit(payload: {
    email: string;
    password: string;
    firstName?: string;
    lastName?: string;
    phone?: string;
    city?: string;
    marketingConsent?: boolean;
    termsAccepted?: boolean;
    privacyNoticeRead?: boolean;
    rememberMe?: boolean;
  }) {
    try {
      setAuthSubmitting(true);
      setAuthError("");

      if (view === "register") {
        const firstName = payload.firstName?.trim() ?? "";
        const lastName = payload.lastName?.trim() ?? "";
        if (!firstName || !lastName) {
          const msg =
            language === "tr"
              ? "Ad ve soyad gereklidir."
              : "First and last name are required.";
          setAuthError(msg);
          throw new Error(msg);
        }
        const registerResult = await register({
          firstName,
          lastName,
          email: payload.email.trim().toLowerCase(),
          password: payload.password,
          preferredLanguage: language,
          phone: payload.phone?.trim() || undefined,
          city: payload.city?.trim() || undefined,
          marketingConsent: payload.marketingConsent === true,
          termsAccepted: payload.termsAccepted === true ? true : (undefined as unknown as true),
          privacyNoticeRead: payload.privacyNoticeRead === true ? true : (undefined as unknown as true),
        });
        setRegistrationSuccessBanner(
          language === "tr"
            ? "Güvenliğiniz için bir doğrulama e-postası gönderdik. Hesabınızı kullanmaya başlamak için lütfen e-posta adresinizi onaylayın."
            : registerResult.message,
        );
        setView("login");
        return;
      }

      const loggedInUser = await login(payload.email, payload.password, view === "admin_login", payload.rememberMe);
      // Dil: elle seçim > tarayıcı dili > hesap (ayrıntı: oturum kurulunca çalışan dil eşitleme etkisi).
      const nextLoginLanguage = resolveLanguageAfterLogin(loggedInUser.preferredLanguage);
      if (nextLoginLanguage !== language) {
        setLanguageAuto(nextLoginLanguage);
      }

      if (view === "admin_login") {
        if (loggedInUser.role === "ADMIN") {
          setSelectedFeatureId("split");
          setActiveSidebar("split");
          setContentPanel("tool");
          setView("admin");
          window.history.replaceState({}, "", "/admin");
          return;
        }
        await logout();
        setView("landing");
        window.history.replaceState({}, "", "/");
        return;
      }

      // Giriş öncesi bir araca yönlendirildiyse (PWA kısayolu / deep-link) o araca dön.
      const pendingTool = readPendingToolAndClear();
      const targetTool = pendingTool ?? "split";
      setSelectedFeatureId(targetTool);
      setActiveSidebar(targetTool);
      setContentPanel("tool");
      setView("web");
      window.history.replaceState(
        {},
        "",
        pendingTool ? workspacePathForFeature(pendingTool) : "/workspace",
      );
      // FeatureKey olmayan panel araçları (CV Oluştur, PDF Düzenle…) için doğru paneli aç.
      if (pendingTool) syncPanelFromSeoToolPath();
      reopenPhotoSection(pendingTool);

      const pendingPlan = consumePendingPlan();
      if (pendingPlan) {
        setPendingPlanId(pendingPlan);
        setUpgradeModalOpen(true);
      }

      // E-postadaki "Paketi yenile" gibi ?upgrade=1 bağlantıları: girişten sonra paketleri aç.
      let pendingUpgrade = false;
      try {
        pendingUpgrade = sessionStorage.getItem("nb_pending_upgrade") === "1";
        if (pendingUpgrade) sessionStorage.removeItem("nb_pending_upgrade");
      } catch {
        /* yoksay */
      }
      if (pendingUpgrade) {
        setActiveSidebar("subscription");
        setContentPanel("subscription");
        setUpgradeModalOpen(true);
      }
    } catch (error) {
      const fallback =
        language === "tr"
          ? "Kimlik doğrulama işlemi başarısız oldu."
          : "Authentication failed.";
      const raw = error instanceof Error ? error.message : fallback;
      setAuthError(translateAuthApiMessage(raw, language));
      throw error;
    } finally {
      setAuthSubmitting(false);
    }
  }

  // Misafir tarayıcıda "Pro'ya Geç" → tam sayfa yerine ÜSTTE açılan giriş/kayıt.
  // Tarama modalı mount kalır (kaybolmaz); "Geri" ile taramaya dönülür. Giriş
  // başarılıysa overlay kapanır ve doğrudan abonelik paneli + yükseltme modalı açılır.
  const openScannerUpgradeAuth = useCallback(() => {
    setAuthError("");
    setRegistrationSuccessBanner(null);
    // Google OAuth tam sayfa yönlendirir → dönüşte abonelik sayfasına gitmek için işaret.
    try {
      sessionStorage.setItem("nb_pending_upgrade", "1");
    } catch {
      /* sessionStorage yoksa yoksay */
    }
    scannerAuthIntentRef.current = "upgrade";
    setScannerAuthMode("register");
  }, []);

  // Misafir tarayıcıda "Hesabıma kaydet" → üstte giriş ekranı (tarama mount kalır,
  // giriş sonrası aynı sonuç ekranında buton aktifleşir; "nb_pending_upgrade" YOK).
  const openScannerLoginAuth = useCallback(() => {
    setAuthError("");
    setRegistrationSuccessBanner(null);
    try {
      sessionStorage.removeItem("nb_pending_upgrade");
    } catch {
      /* sessionStorage yoksa yoksay */
    }
    scannerAuthIntentRef.current = "save";
    setScannerAuthMode("login");
  }, []);

  async function handleScannerAuthSubmit(payload: {
    email: string;
    password: string;
    firstName?: string;
    lastName?: string;
    phone?: string;
    city?: string;
    marketingConsent?: boolean;
    termsAccepted?: boolean;
    privacyNoticeRead?: boolean;
    rememberMe?: boolean;
  }) {
    try {
      setAuthSubmitting(true);
      setAuthError("");

      if (scannerAuthMode === "register") {
        const firstName = payload.firstName?.trim() ?? "";
        const lastName = payload.lastName?.trim() ?? "";
        if (!firstName || !lastName) {
          const msg =
            language === "tr"
              ? "Ad ve soyad gereklidir."
              : "First and last name are required.";
          setAuthError(msg);
          throw new Error(msg);
        }
        const registerResult = await register({
          firstName,
          lastName,
          email: payload.email.trim().toLowerCase(),
          password: payload.password,
          preferredLanguage: language,
          phone: payload.phone?.trim() || undefined,
          city: payload.city?.trim() || undefined,
          marketingConsent: payload.marketingConsent === true,
          termsAccepted: payload.termsAccepted === true ? true : (undefined as unknown as true),
          privacyNoticeRead: payload.privacyNoticeRead === true ? true : (undefined as unknown as true),
        });
        setRegistrationSuccessBanner(
          language === "tr"
            ? "Güvenliğiniz için bir doğrulama e-postası gönderdik. Hesabınızı kullanmaya başlamak için lütfen e-posta adresinizi onaylayın."
            : registerResult.message,
        );
        // Overlay içinde giriş sekmesine geç (kullanıcı taramadan ayrılmadan devam eder).
        setScannerAuthMode("login");
        return;
      }

      const loggedInUser = await login(payload.email, payload.password, false, payload.rememberMe);
      const nextLoginLanguage = resolveLanguageAfterLogin(loggedInUser.preferredLanguage);
      if (nextLoginLanguage !== language) {
        setLanguageAuto(nextLoginLanguage);
      }

      // Giriş başarılı → overlay + tarayıcıyı kapat, doğrudan abonelik sayfasına götür.
      try {
        sessionStorage.removeItem("nb_pending_upgrade");
      } catch {
        /* yoksay */
      }
      // Amaç "hesabıma kaydet" ise: panele GÖTÜRME. Yalnız giriş ekranını kapat →
      // tarayıcı arkada mount kaldığı için kullanıcı sonuç ekranına (PDF kaydet /
      // araçlarda aç / paylaş) döner ve kaydetme orada otomatik tamamlanır.
      if (scannerAuthIntentRef.current === "save") {
        // Tarayıcı hâlâ ekranda (belge bellekte) → yüklemeyi O yapacak. Bekleyen
        // IndexedDB kopyasını ve bayrağı şimdi temizle ki App'in "giriş sonrası
        // otomatik yükle" effect'i devreye girip aynı belgeyi İKİNCİ kez yüklemesin.
        pendingScanSaveHandledRef.current = true;
        try {
          sessionStorage.removeItem("nb_scan_return");
        } catch {
          /* yoksay */
        }
        void takeScanForAccount();
        setScannerAuthMode(null);
        setRegistrationSuccessBanner(null);
        return;
      }
      setScannerAuthMode(null);
      setRegistrationSuccessBanner(null);
      setScannerOpen(false);
      setSelectedFeatureId("split");
      setActiveSidebar("subscription");
      setContentPanel("subscription");
      setView("web");
      window.history.replaceState({}, "", "/workspace");
      const pendingPlanAfterRegister = consumePendingPlan();
      if (pendingPlanAfterRegister) setPendingPlanId(pendingPlanAfterRegister);
      setUpgradeModalOpen(true);
    } catch (error) {
      const fallback =
        language === "tr"
          ? "Kimlik doğrulama işlemi başarısız oldu."
          : "Authentication failed.";
      const raw = error instanceof Error ? error.message : fallback;
      setAuthError(translateAuthApiMessage(raw, language));
      throw error;
    } finally {
      setAuthSubmitting(false);
    }
  }

  function handleGoToAdmin() {
    setView("admin");
    window.history.pushState({}, "", "/admin");
  }

  async function handleLogout() {
    rememberSection("pdf");
    clearNbResumeProcess();
    clearPendingTool();
    void clearAllScans(); // gizlilik: çıkışta cihazda bekleyen dosya kalmasın
    resetChain();
    cancelDelivery();
    await logout();
    setAuthError("");
    const nextLanguage = detectInitialLanguage();
    setLanguageAuto(nextLanguage);
    // Özel tam-sayfa araç adresleri (CV Oluştur, Belge Tara, PDF Düzenle…) URL'i otomatik
    // ana sayfaya çevirmez; çıkışta adresi açıkça ana sayfaya al, aksi halde kullanıcı aynı araçta kalır.
    try {
      window.history.replaceState({}, "", withLangPrefix("/", nextLanguage));
    } catch {
      /* yoksay */
    }
    setSelectedFeatureId("split");
    setActiveSidebar("split");
    setContentPanel("tool");
    setView("landing");
    showToast(
      "success",
      "Oturum kapatıldı",
      "Hesabınızdan güvenli şekilde çıkış yapıldı.",
    );
  }

  /**
   * Hesap kalıcı silindikten sonra: yerel oturumu temizle ve giriş ekranına götür.
   * Sunucudaki kullanıcı zaten silindiği için /logout çağrılmaz; yalnızca yerel
   * token/state temizlenir. Silme başarı bildirimi panelde gösterilir, burada
   * çakışan bir toast eklenmez.
   */
  function handleAccountDeleted() {
    clearNbResumeProcess();
    clearSession();
    setSelectedFeatureId("split");
    setActiveSidebar("split");
    setContentPanel("tool");
    setAuthError("");
    setView("login");
    if (typeof window !== "undefined") {
      window.history.replaceState({}, "", "/login");
    }
  }

  /**
   * Misafir SEO ziyaretçisi dil değiştirince URL'i de eşle: EN → /en/..., TR →
   * öneksiz. Böylece canonical/hreflang aktif dile uyar ve URL paylaşılabilir olur.
   * (Giriş yapmış kullanıcılar uygulama içindedir; /en yalnızca pazarlama/SEO
   * sayfaları içindir, o yüzden onların URL'i değiştirilmez.)
   */
  function syncLanguageUrl(nextLanguage: "tr" | "en") {
    if (typeof window === "undefined") return;
    const current = window.location.pathname.replace(/\/$/, "") || "/";
    const target = withLangPrefix(current, nextLanguage);
    if (target !== current) {
      window.history.replaceState(
        {},
        "",
        `${target}${window.location.search}${window.location.hash}`,
      );
    }
  }

  async function handleLanguageChange(nextLanguage: "tr" | "en") {
    if (!isAuthenticated) {
      setLanguage(nextLanguage);
      syncLanguageUrl(nextLanguage);
      return;
    }

    const previous = language;
    setLanguage(nextLanguage);
    try {
      await updatePreferredLanguage(nextLanguage);
    } catch (error) {
      setLanguage(previous);
      const title =
        previous === "tr"
          ? "Dil tercihi kaydedilemedi"
          : "Could not save language";
      const detail =
        error instanceof Error
          ? error.message
          : previous === "tr"
            ? "Sunucuya bağlanılamadı veya oturum süresi doldu."
            : "Network error or session expired.";
      showToast("error", title, detail);
    }
  }

  function goToLandingFromDashboard() {
    setView("landing");
    window.history.replaceState({}, "", "/");
  }

  function goSubscriptionFromTool() {
    setContentPanel("subscription");
    setActiveSidebar("subscription");
  }

  function handleCancelCurrentOperation() {
    const M = ws(language);
    if (selectedFeatureId === "merge" && mergeJob) {
      const id = mergeJob.id;
      if (id && id !== MERGE_JOB_PENDING_ID) {
        void requestMergeJobCancel(id, accessToken, {}).catch(() => {});
      }
      mergeFlowAbortRef.current?.abort();
      setMergeJob(null);
      setSubmitting(false);
      showToast("info", M.toolRunCancel, M.toolRunCancelledInfo);
      return;
    }
    if (selectedFeatureId !== "merge" && submitting) {
      toolRunAbortRef.current?.abort();
      showToast("info", M.toolRunCancel, M.toolRunCancelledInfo);
    }
  }

  async function submitCurrentFeature(event: React.FormEvent<HTMLFormElement>) {
    // Seçili PDF özelliği için gönderimi işler; istemci doğrulaması, kota ve doğru API çağrısını birleştirir.
    // Tüm modüllerin tek submit boru hattı olması bakım ve hata ayıklamayı sadeleştirir.
    // Bu akış bölünürse kota veya dosya kontrolü atlanırsa sunucu hataları veya tutarsız UX oluşur.
    event.preventDefault();

    // TEK PAROLA, İKİ KUTU.
    //
    // Şifre kaldırma ekranında parola iki yerde isteniyor: üstteki "Mevcut PDF
    // parolası" ve dosya satırının yanındaki kutu. Kullanıcı dosyanın yanındaki
    // kutuyu doldurup gönderdiğinde işlem SESSİZCE başlamıyordu (üstteki boş
    // olduğu için). Hangi kutu doldurulduysa o geçerli sayılır.
    const etkinAcmaParolasi =
      unlockOpenPassword.trim() || (uploads[0]?.password ?? "").trim();
    if (
      selectedFeature.id === "unlock-pdf" &&
      !unlockOpenPassword.trim() &&
      etkinAcmaParolasi
    ) {
      setUnlockOpenPassword(etkinAcmaParolasi);
    }

    const check = checkToolSubmission({
      featureId: selectedFeature.id,
      splitMode,
      uploads: uploads.map((u) => ({
        pageCount: u.pageCount,
        encrypted: u.encrypted,
      })),
      pagesText,
      deletePagesText,
      password,
      unlockOpenPassword: etkinAcmaParolasi,
      inputPassword,
      outputPassword,
      showSplitPasswordField,
      showEncryptSourcePasswordField,
      showUnlockPasswordField,
      mergeHasMissingPasswords,
      hasAccessToken: Boolean(accessToken),
      excelConfirmed: excelConfirmRef.current,
      language,
    });
    if (check.pagesError !== undefined) {
      setPagesError(check.pagesError);
    }
    if (check.deletePagesError !== undefined) {
      setDeletePagesError(check.deletePagesError);
    }
    if (check.askExcelConfirm) {
      setExcelDialogOpen(true);
      return;
    }
    // Taranmış PDF'ten Word'e: dönüştürmeden önce bir kez bilgilendir.
    if (
      selectedFeature.id === "pdf-to-word" &&
      scannedWordWarn &&
      !scannedWordConfirmRef.current
    ) {
      setScannedDialogOpen(true);
      return;
    }
    scannedWordConfirmRef.current = false;
    if (!check.ok) {
      if (check.toast) {
        showToast("error", check.toast.title, check.toast.detail);
      }
      return;
    }
    if (selectedFeature.id === "pdf-to-excel") {
      excelConfirmRef.current = false;
    }

    let toolStalemateWatchdogId: number | undefined;

    try {
      clearNbResumeProcess();
      disposeToolProgressSuccess();
      clearToast();

      // ── Client-side (tarayıcı) işleme — YAPISAL araçlar SUNUCUYA GİTMEDEN cihazda.
      // Anında + gizli + SIFIR maliyet → günlük limite SAYMAZ (yapısal araçlar
      // herkese sınırsız: birleştir/görsel→PDF/döndür/sil/düzenle). Şifreli / çok
      // büyük / seçim yok → sunucu akışına düşülür.
      if (isWorkspaceClientTool(selectedFeature.id)) {
        const totalBytes = uploads.reduce((s, u) => s + u.file.size, 0);
        const anyPassword = uploads.some((u) => u.password.trim().length > 0);
        if (totalBytes <= CLIENT_PDF_MAX_BYTES && !anyPassword) {
          try {
            setSubmitting(true);
            const cid = selectedFeature.id;
            // NOT: Burada "nereye kaydedilsin?" SORULMAZ. İşlem biter bitmez
            // kaydetme penceresi açmak, kullanıcı daha sonucu görmeden onu bir
            // sistem diyaloguyla karşılaştırıyordu. Dosya bellekte hazırlanır,
            // sonuç ekranı çizilir; kaydetme yeri yalnızca "İndir"e basınca
            // sorulur (ToolResultPanel).
            const produced = await runClientPdfTool({
              toolId: cid,
              files: uploads.map((u) => u.file),
              pageCountHint: uploads[0]?.pageCount ?? null,
              rotatePageRotations,
              deletePagesText,
              organizePageOrder,
              pagesText,
              splitMode,
              splitEveryN,
              splitMaxMb,
              language,
              fallbackFilename: selectedFeature.fallbackFilename,
              expandPages: expandPagesString,
            });
            if (produced) {
              setMergeShareReady({
                blob: produced.blob,
                filename: produced.filename,
                toolId: cid,
                onDevice: true,
              });
              applyWorkspaceCleanSlateAfterDownload(selectedFeature.id);
              setSubmitting(false);
              return;
            }
            setSubmitting(false);
          } catch (err) {
            setSubmitting(false);
            // Şifreli/işlenemez — sessizce sunucu akışına düşülür (aşağıda devam eder).
            if (!(err instanceof PdfEncryptedError)) {
              console.warn("[clientpdf] sunucuya düşülüyor:", err);
            }
          }
        }
      }

      if (selectedFeature.id === "merge") {
        // NOT: "Ücretsiz planda en fazla 2 dosya" kuralı kaldırıldı. Birleştirme
        // kullanıcının cihazında çalışıyor, sunucuya dosya gitmiyor ve maliyeti
        // yok; kural pratikte hiç devreye girmiyor, yalnızca yanıltıyordu.
        // NOT: Kaydetme yeri burada SORULMAZ; sonuç ekranındaki "İndir"e
        // basıldığında sorulur.

        mergeFlowAbortRef.current?.abort();
        mergeFlowAbortRef.current = new AbortController();
        const mergeSignal = mergeFlowAbortRef.current.signal;

        const formData = new FormData();
        const passwordList: string[] = [];
        uploads.forEach((item) => {
          formData.append("files", item.file);
          passwordList.push(item.password.trim());
        });
        formData.append("passwords_json", JSON.stringify(passwordList));

        setSubmitting(true);
        setMergeJob({
          id: MERGE_JOB_PENDING_ID,
          status: "queued",
          message: "",
          where: "",
          current: 0,
          total: 1,
          percent: 0,
          elapsed_seconds: 0,
          error: null,
          ready: false,
        });
        try {
          const mergeRes = await createMergeJob(formData, accessToken, {
            signal: mergeSignal,
          });
          const { job_id } = mergeRes;
          mergeSaasGatingRef.current = mergeRes.saasGating ?? null;
          setMergeJob((prev) =>
            prev && prev.id === MERGE_JOB_PENDING_ID
              ? { ...prev, id: job_id, message: "Sıraya alındı." }
              : prev,
          );
        } catch (error) {
          setMergeJob(null);
          setSubmitting(false);
          if (isUserAbortError(error)) {
            return;
          }
          showToast(
            "error",
            language === "tr"
              ? "Birleştirme başlatılamadı"
              : "Could not start merge",
            error instanceof Error
              ? error.message
              : language === "tr"
                ? "İstek gönderilemedi."
                : "Request failed.",
          );
        }
        return;
      }

      // NOT: Kaydetme yeri burada SORULMAZ. Eskiden, uzun HTTP çağrısı kullanıcı
      // etkileşimini "tüketmeden" önce pencere açılsın diye işin EN BAŞINDA
      // soruluyordu; sonuç da biter bitmez diske yazılıyordu. Kullanıcı bunu
      // beklemiyor. Artık sonuç ekranda gösterilir ve kaydetme yeri yalnızca
      // "İndir"e basınca (taze tıklama) sorulur.

      toolRunAbortRef.current?.abort();
      toolRunAbortRef.current = new AbortController();
      const toolSignal = toolRunAbortRef.current.signal;

      setSubmitting(true);
      setToolRunStartedAt(Date.now());
      const runBytes =
        selectedFeature.id === "html-to-pdf"
          ? 0
          : selectedFeature.id === "image-to-pdf" ||
              (uploads.length > 1 && BATCHABLE_TOOLS.has(selectedFeature.id))
            ? uploads.reduce((a, u) => a + u.file.size, 0)
            : (uploads[0]?.file.size ?? 0);
      setToolRunFileBytes(runBytes);
      lastRunInputBytesRef.current = runBytes;
      // Hedef boyut yalnızca tek dosyada çalışır (toplu sıkıştırma kalite menüsünü kullanır).
      lastRunCompressTargetKbRef.current =
        selectedFeature.id === "compress" && uploads.length <= 1 ? compressTargetKb : 0;
      lastRunCompressRasterRef.current = compressAllowRaster;
      lastRunOcrCapRef.current = false;
      setToolRunClock(0);

      genericToolStalemateTriggeredRef.current = false;
      toolStalemateWatchdogId = window.setTimeout(() => {
        genericToolStalemateTriggeredRef.current = true;
        toolRunAbortRef.current?.abort();
      }, TOOL_PIPELINE_WATCHDOG_MS);

      const fid = selectedFeature.id;
      // Araç ayarlarının tek paketi: hem tek dosyalık hem toplu gövde bundan üretilir.
      const formState = {
        files: uploads.map((u) => u.file),
        password,
        htmlToPdfMode,
        htmlToPdfUrl,
        htmlToPdfRaw,
        pagesText,
        splitMode,
        compressQuality,
        compressTargetKb: uploads.length <= 1 ? compressTargetKb : 0,
        compressAllowRaster,
        deletePagesText,
        rotatePageRotations,
        organizePageOrder,
        unlockOpenPassword: etkinAcmaParolasi,
        watermarkPhrase,
        watermarkColor,
        watermarkFont,
        watermarkOpacity,
        watermarkRotation,
        watermarkImage,
        watermarkPosition,
        watermarkSize,
        watermarkFrom,
        watermarkTo,
        pageNumStart,
        pageNumPos,
        pageNumFmt,
        pageNumSize,
        pageNumColor,
        pageNumFrom,
        pageNumTo,
        headerFooterTexts,
        miniOptions,
        splitEveryN,
        splitMaxMb,
        pdfToImgFmt,
        pdfToImgPages,
        pdfToImgQuality,
        pdfaVersion,
        inputPassword,
        outputPassword,
      };
      const formData = buildToolFormData(fid, formState);

      const batchSourceFiles =
        uploads.length > 1 && BATCHABLE_TOOLS.has(fid)
          ? uploads.map((u) => u.file)
          : batchFiles;

      if (batchSourceFiles.length > 1 && BATCHABLE_TOOLS.has(fid)) {
        const batchForm = buildBatchFormData(fid, batchSourceFiles, {
          ...formState,
          files: batchSourceFiles,
        });

        const res = await postToolToResult("batch", batchForm, accessToken, {
          signal: toolSignal,
          errorMessage:
            language === "tr"
              ? "Toplu işlem başarısız oldu."
              : "Batch processing failed.",
        });

        // Dosyalar burada silinmez: sonuç ekranı hazır olana kadar çalışma alanı ve
        // ilerleme çubuğu görünür kalır (aksi halde boş "yükle" ekranı yanıp söner).
        // Başarıda applyWorkspaceCleanSlateAfterDownload zaten temizler.
        await runGatedDownloadWithFilename(
          res.result_id,
          res.filename || "toplu_sonuc.zip",
          res.filename || "toplu_sonuc.zip",
          fid,
        );
        return;
      }

      if (isResultStoreTool(fid)) {
        const uploadPageCount = uploads[0]?.pageCount ?? undefined;
        // ARKA PLANDA ÇALIŞAN ARAÇLAR: dönüşüm dakikalar sürebildiği için istek
        // cevabı beklemez. Sunucu işi sıraya alır, biz gerçek sayfa ilerlemesini
        // okuruz. Bağlantı koparsa iş sunucuda devam eder.
        const res = BACKGROUND_JOB_TOOLS.has(fid)
          ? await (async () => {
              const started = await startToolJob(
                `${selectedFeature.endpoint}/start`,
                formData,
                accessToken,
                {
                  signal: toolSignal,
                  errorMessage:
                    language === "tr"
                      ? "İşlem başlatılamadı."
                      : "Could not start the operation.",
                  onUploadProgress: (loaded, total) =>
                    setToolUploadPct(
                      total > 0 ? Math.round((loaded / total) * 100) : null,
                    ),
                },
              );
              setToolUploadPct(null);
              const done = await waitForToolJob(started.job_id, accessToken, {
                signal: toolSignal,
                getAccessToken: () => accessTokenLiveRef.current,
                onProgress: (st) => setToolJobProgress(st),
              });
              const ocrX = done.extra;
              lastRunOcrCapRef.current = !!ocrX && typeof ocrX.ocr_sayfa_toplam === "number" && typeof ocrX.ocr_sayfa_islenen === "number" && ocrX.ocr_sayfa_islenen < ocrX.ocr_sayfa_toplam;
              // toolJobProgress burada SIFIRLANMAZ: sonuç indirilirken çubuk geri
              // sarıp sahte yüzde göstermesin; işlem bitince aşağıda temizlenir.
              return {
                result_id: done.result_id ?? "",
                filename: done.filename ?? "",
                mime: done.mime ?? "",
                size_bytes: done.size_bytes ?? 0,
                has_thumbnail: false,
                saasGating: started.saasGating,
              };
            })()
          : await postToolToResult(
              selectedFeature.endpoint,
              formData,
              accessToken,
              {
                signal: toolSignal,
                errorMessage:
                  language === "tr"
                    ? "İşlem başarısız oldu."
                    : "The operation failed.",
              },
            );

        // Form burada sıfırlanmaz: dosya çekilirken boş "yükle" ekranı görünmesin.
        // Başarıda applyWorkspaceCleanSlateAfterDownload temizler.
        void refreshSubscriptionState();
        await runGatedDownloadWithFilename(
          res.result_id,
          res.filename || selectedFeature.fallbackFilename,
          res.filename || selectedFeature.fallbackFilename,
          fid,
          uploadPageCount,
        );
        return;
      }

      let pendingLogId: string | null = null;
      const directDownloadPageCount = uploads[0]?.pageCount ?? undefined;
      const dl = await downloadFromApi(
        selectedFeature.endpoint,
        formData,
        selectedFeature.fallbackFilename,
        accessToken,
        {
          signal: toolSignal,
          // Diske YAZMA: sonuç ekranda gösterilir, kaydetme yeri kullanıcı
          // "İndir"e bastığında sorulur.
          deliver: false,
          onBeforeReadBody: accessToken
            ? async () => {
                try {
                  const row = await createDownloadLog(accessToken, {
                    resultId: null,
                    toolId: selectedFeature.id,
                  });
                  pendingLogId = row.id;
                } catch {
                  /* noop */
                }
              }
            : undefined,
        },
      );
      if (accessToken && pendingLogId) {
        try {
          await ackDownloadLog(accessToken, pendingLogId);
        } catch {
          /* noop */
        }
      }
      // Sonuç ekranda gösterilir (ortak ToolResultPanel); dosya henüz diske
      // yazılmadı — kullanıcı "İndir"e basınca kaydetme yeri sorulacak.
      if (dl.blob) {
        setMergeShareReady({
          blob: dl.blob,
          filename: dl.filename ?? selectedFeature.fallbackFilename,
          toolId: selectedFeature.id,
          sourceBytes: lastRunInputBytesRef.current || undefined,
          compressTargetKb: lastRunCompressTargetKbRef.current || undefined,
          compressRasterAllowed: lastRunCompressRasterRef.current,
        });
        applyWorkspaceCleanSlateAfterDownload(selectedFeature.id);
      } else {
        // Blob elimizde değil (tarayıcının kendi indirme yolu kullanıldı):
        // dosya zaten indi, eski bildirim akışı geçerli.
        setToolProgressSuccess({
          filename: selectedFeature.fallbackFilename,
          featureTitle: selectedFeature.title,
          replay: dl.replay,
          toolId: selectedFeature.id,
        });
        applyWorkspaceCleanSlateAfterDownload(selectedFeature.id);
        showToast(
          "success",
          "İşlem tamamlandı",
          "Çıktı dosyası başarıyla indirildi.",
        );
      }
      toolProgressDisposeRef.current = null;
      offerPostRunMonetizationHintAfterSuccess(dl.saasGating ?? null);
      void refreshSubscriptionState();
    } catch (error) {
      if (isUserAbortError(error)) {
        if (genericToolStalemateTriggeredRef.current) {
          genericToolStalemateTriggeredRef.current = false;
          showToast(
            "error",
            language === "tr" ? "İşlem zaman aşımı" : "Operation timed out",
            language === "tr"
              ? "Sunucudan uzun süre yanıt gelmedi; bağlantıyı kontrol edin veya daha sonra yeniden deneyin."
              : "No server response for a long time. Check your connection or try again later.",
          );
        }
        return;
      }
      if (error instanceof EntitlementPaymentRequiredError) {
        setUpgradeModalOpen(true);
        return;
      }
      // Sunucunun söylediğini kullanıcıya aktar: "parola hatalı" gibi somut bir
      // sebep varken "dosyanızı kontrol edin" demek kullanıcıyı yanlış yere
      // bakmaya itiyordu.
      const notice = toolFailureNotice(error, language);
      showToast("error", notice.title, notice.detail);
    } finally {
      if (toolStalemateWatchdogId !== undefined) {
        window.clearTimeout(toolStalemateWatchdogId);
        toolStalemateWatchdogId = undefined;
      }
      setToolJobProgress(null);
      setToolUploadPct(null);
      if (selectedFeature.id !== "merge") {
        setSubmitting(false);
        setToolRunStartedAt(null);
        setToolRunFileBytes(0);
      }
    }
  }

  function fileIdentityKey(file: File) {
    return `${file.name}::${file.size}`;
  }

  async function handleNewFiles(fileList: File[]) {
    const rawFiles = Array.from(fileList);
    const L = ws(language);

    // Uzantı doğrulaması: aracın kabul ettiği tür dışındaki dosyaları reddet
    // (ör. PPT→PDF aracına JPEG eklenmesini engelle). `accept` HTML ipucu sürükle-bırak
    // veya "tüm dosyalar" seçiminde aşılabildiği için sunucuya gitmeden burada kesilir.
    const allowedExts = allowedExtensionsFromAccept(selectedFeature.accept);
    const { accepted: typeOkFiles, rejected: typeRejected } =
      partitionByAllowedExtensions(rawFiles, allowedExts);
    if (typeRejected.length > 0) {
      const names = typeRejected.map((f) => f.name).join(", ");
      const label = allowedExtensionsLabel(allowedExts);
      showToast(
        "error",
        language === "tr" ? "Geçersiz dosya türü" : "Invalid file type",
        language === "tr"
          ? `Bu araç yalnızca ${label} dosyalarını kabul eder. Eklenmeyen: ${names}`
          : `This tool only accepts ${label} files. Not added: ${names}`,
      );
      if (typeOkFiles.length === 0) {
        return;
      }
    }

    const fileSizeLimitMB = currentFileLimitMB();
    const MAX_FILE_BYTES =
      fileSizeLimitMB >= 999999 ? Infinity : fileSizeLimitMB * 1024 * 1024;
    // Çok dosyalı araçlar (misafir aracıyla aynı): büyük dosya listeye eklenir, satırında
    // sınır yazılır, sunucuya hiç gönderilmez ve toplam uyarısı düğmeyi kapatır.
    // Tek dosyalı araçlar eskisi gibi listeye almaz.
    const showSizeInRow = Boolean(selectedFeature.multiple);
    const oversized =
      MAX_FILE_BYTES === Infinity || showSizeInRow
        ? []
        : typeOkFiles.filter((f) => f.size > MAX_FILE_BYTES);
    // Boyutu aşan dosyaları sisteme hiç ekleme; uygun olanları eklemeye devam et.
    const sizeOkFiles =
      oversized.length === 0
        ? typeOkFiles
        : typeOkFiles.filter((f) => f.size <= MAX_FILE_BYTES);
    if (oversized.length > 0) {
      const names = oversized.map((f) => f.name).join(", ");
      showToast(
        "error",
        language === "tr" ? "Dosya çok büyük" : "File too large",
        language === "tr"
          ? `Planınızda dosya başına en fazla ${fileSizeLimitMB} MB yüklenebilir. Eklenmeyen dosya(lar): ${names}`
          : `Your plan allows files of up to ${fileSizeLimitMB} MB each. Not added: ${names}`,
      );
      // Uygun dosya da yoksa burada dur.
      if (sizeOkFiles.length === 0) {
        return;
      }
    }

    const existingKeys = new Set(uploads.map((u) => fileIdentityKey(u.file)));
    const duplicates = sizeOkFiles.filter((f) =>
      existingKeys.has(fileIdentityKey(f)),
    );
    const freshFiles = sizeOkFiles.filter(
      (f) => !existingKeys.has(fileIdentityKey(f)),
    );

    if (selectedFeature.multiple && duplicates.length > 0) {
      showToast("info", L.mergeDuplicateFileTitle, L.mergeDuplicateFileDetail);
    }

    if (freshFiles.length === 0) {
      return;
    }

    const incomingItems = createUploadItems(freshFiles).map((item) => ({
      ...item,
      sizeError: sizeLimitMessage(item.file.size, fileSizeLimitMB, language),
    }));
    const nextItems = selectedFeature.multiple
      ? [...uploads, ...incomingItems]
      : incomingItems;
    setUploads(nextItems);
    setPagesError("");
    clearToast();

    if (incomingItems.length === 0) {
      return;
    }

    // Sınırı aşan dosya ön kontrole (sunucuya yükleme) gönderilmez.
    const toInspect = incomingItems.filter((item) => !item.sizeError);
    if (!shouldInspectCurrentFeature || toInspect.length === 0) {
      return;
    }

    const token = inspectRunRef.current + 1;
    inspectRunRef.current = token;
    const withLoading = nextItems.map((item) =>
      toInspect.some((incoming) => incoming.id === item.id)
        ? { ...item, inspecting: true }
        : item,
    );
    setUploads(withLoading);

    const inspectedNewItems = await inspectUploadItems(toInspect, {
      accessToken,
      language,
      showToast,
    });

    if (inspectRunRef.current !== token) {
      // Yeni bir inspection round başladı; bu round'un sonuçları geçersiz sayılır ama
      // incelediğimiz dosyaların inspecting=true flag'ini temizlemeliyiz; yoksa buton
      // kalıcı olarak devre dışı kalır (toolFilesStillInspecting hiç false olmaz).
      const staleIds = new Set(inspectedNewItems.map((i) => i.id));
      setUploads((cur) =>
        cur.map((item) =>
          staleIds.has(item.id) ? { ...item, inspecting: false } : item,
        ),
      );
      return;
    }

    setUploads((current) => {
      const mapped = current.map(
        (item) =>
          inspectedNewItems.find((inspected) => inspected.id === item.id) ??
          item,
      );
      if (selectedFeature.id === "merge") {
        // pageCount === null → inspect başarısız (415 veya hata); dosyayı listede tut,
        // merge sırasında sunucu tekrar okuyacak.
        // pageCount === 0 → sunucu 0 döndürdü; yine de listede tut ve uyar.
        const corruptItems = inspectedNewItems.filter((i) => i.corrupt);
        const zeroPageItems = inspectedNewItems.filter(
          (i) => i.pageCount === 0 && !i.corrupt,
        );
        const inspectFailedItems = inspectedNewItems.filter(
          (i) => i.pageCount === null && !i.corrupt && !i.serverError,
        );
        if (corruptItems.length > 0) {
          showToast(
            "error",
            language === "tr" ? "Geçersiz PDF dosyası" : "Invalid PDF file",
            language === "tr"
              ? `${corruptItems.map((i) => i.file.name).join(", ")} — bozuk veya boş PDF. Listeden kaldırın.`
              : `${corruptItems.map((i) => i.file.name).join(", ")} — corrupt or empty PDF. Remove it from the list.`,
          );
        }
        if (zeroPageItems.length > 0) {
          showToast(
            "info",
            language === "tr" ? "Sayfa okunamadı" : "Page count unreadable",
            language === "tr"
              ? `${zeroPageItems.map((i) => i.file.name).join(", ")} — sayfa sayısı alınamadı, yine de birleştirmeye dahil edildi.`
              : `${zeroPageItems.map((i) => i.file.name).join(", ")} — could not read page count, included in merge anyway.`,
          );
        }
        if (inspectFailedItems.length > 0) {
          showToast(
            "info",
            language === "tr" ? "PDF denetimi başarısız" : "PDF check failed",
            language === "tr"
              ? `${inspectFailedItems.map((i) => i.file.name).join(", ")} — dosya kontrol edilemedi, birleştirmeye dahil edildi.`
              : `${inspectFailedItems.map((i) => i.file.name).join(", ")} — file could not be checked, included in merge anyway.`,
          );
        }
      }
      return mapped;
    });
  }

  const pathname =
    typeof window !== "undefined"
      ? stripLangPrefix(window.location.pathname.replace(/\/$/, "")) || "/"
      : "/";

  // API sayfalarından gezinme: /pdf-api erken-return'ü setView'i bastırdığı için
  // URL'i de DEĞİŞTİRMELİYİZ (pushState) ki pathname değişip doğru görünüm render olsun.
  const apiPageGoRegister = () => {
    window.history.pushState({}, "", "/register");
    setView("register");
  };
  const apiPageGoLogin = () => {
    window.history.pushState({}, "", "/login");
    setView("login");
  };
  // Oturum açık kullanıcıyı doğrudan panel → API anahtarı bölümüne götür.
  const apiPageOpenKeys = () => {
    window.history.pushState({}, "", "/workspace");
    setSelectedFeatureId("split");
    setActiveSidebar("split");
    setContentPanel("api");
    setView("web");
  };

  // AI erişim/gösterim — landing ile AYNI kural (tutarlılık). Ödemeler kapalıyken
  // yetkili olmayan kullanıcı (ADMIN/PRO/BUSINESS değil) AI araçlarında "Çok Yakında"
  // görür; yetkili kullanıcı gerçek aracı kullanır. Admin, ödeme açmadan erişir.
  const aiAllowed =
    demo
      ? demoActive && demo.ai.enabled && demo.ai.tools.length > 0
      : user?.role === "ADMIN" ||
        userBalance?.isAdmin === true ||
        ["STARTER", "PLUS", "PRO", "BUSINESS"].includes(userBalance?.plan ?? "") ||
        // Hoş geldin hediyesi (ya da satın alınmış kredi) olan ücretsiz üye AI araçlarını açık görür;
        // kredi bitince yine kapanır. Gerçek yetki/düşüm sunucuda (requireAiAccess + reserveAiQuota).
        (userBalance?.aiBonusCredits ?? 0) > 0;
  const aiComingSoon =
    !demo && flags?.featureFlags?.paymentsDisabled !== false && !aiAllowed;
  const aiIsAdmin = user?.role === "ADMIN" || userBalance?.isAdmin === true;

  // Tarayıcı-üstü giriş/kayıt overlay'i (misafir "Pro'ya Geç"). Portal + z-[120]
  // ile tarama modalının (z-100) ÜSTÜNDE açılır; tarama mount kaldığından foto
  // kaybolmaz. "Geri" taramaya döner, giriş başarılı olunca abonelik sayfası açılır.
  /** Aktarım onay penceresinde gösterilecek araç adı. */
  function scanTransferToolName(toolId: string): string {
    const wf = workspaceFeatures.find((f) => f.id === toolId);
    if (wf) return wf.title;
    const seo = getToolSeo(toolId, language) as { h1?: string } | null;
    return seo?.h1 ?? toolId;
  }

  /**
   * Taramalarım/Belge Tarayıcı → araç aktarımı onayı. Sağ alttaki geçici bildirim
   * yerine, kullanıcı dosya adını görüp "Tamam" diyene kadar hiçbir şey yüklenmez
   * (görsel sayfa seçici de bu yüzden onaydan önce açılmaz).
   */
  const scanTransferModal = scanTransfer
    ? createPortal(
        <div className="fixed inset-0 z-[130] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md overflow-hidden rounded-2xl border border-white/10 bg-[#0b1020] p-5 shadow-2xl"
          >
            <div className="flex items-start gap-3">
              <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-lg text-emerald-300">
                📄
              </span>
              <div className="min-w-0">
                <h2 className="text-base font-bold text-white">
                  {language === "tr" ? "Dosya araca aktarıldı" : "File sent to the tool"}
                </h2>
                <p className="mt-1.5 text-[13px] leading-relaxed text-slate-300">
                  {language === "tr" ? (
                    <>
                      <span className="font-semibold text-white">“{scanTransfer.file.name}”</span>{" "}
                      dosyası{" "}
                      <span className="font-semibold text-white">
                        {scanTransferToolName(scanTransfer.toolId)}
                      </span>{" "}
                      aracına aktarıldı. “Tamam”a bastığında dosya açılacak ve işlem
                      yapabileceksin.
                    </>
                  ) : (
                    <>
                      <span className="font-semibold text-white">“{scanTransfer.file.name}”</span>{" "}
                      was sent to{" "}
                      <span className="font-semibold text-white">
                        {scanTransferToolName(scanTransfer.toolId)}
                      </span>
                      . Press “OK” to open it and start working.
                    </>
                  )}
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setScanTransfer(null)}
                className="rounded-lg px-3.5 py-2 text-sm font-semibold text-slate-300 transition hover:bg-white/[0.06] hover:text-white"
              >
                {language === "tr" ? "Vazgeç" : "Cancel"}
              </button>
              <button
                type="button"
                autoFocus
                onClick={confirmScanTransfer}
                className="rounded-lg bg-cyan-500/20 px-4 py-2 text-sm font-bold text-cyan-200 ring-1 ring-cyan-400/30 transition hover:bg-cyan-500/30"
              >
                {language === "tr" ? "Tamam" : "OK"}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )
    : null;

  const scannerAuthOverlay = scannerAuthMode
    ? createPortal(
        <div className="fixed inset-0 z-[120] overflow-y-auto">
          <Suspense fallback={<PageSkeleton />}>
            <AuthPage
              mode={scannerAuthMode}
              language={language}
              submitting={authSubmitting || isRestoring}
              serverError={authError}
              registrationSuccessBanner={registrationSuccessBanner}
              onDismissRegistrationSuccess={() => setRegistrationSuccessBanner(null)}
              onBack={() => {
                setAuthError("");
                setRegistrationSuccessBanner(null);
                setScannerAuthMode(null);
              }}
              backLabel={language === "tr" ? "Taramaya dön" : "Back to scan"}
              onModeChange={(nextMode) => {
                setAuthError("");
                setScannerAuthMode(nextMode);
              }}
              onSubmit={handleScannerAuthSubmit}
              onForgotPassword={() => {
                setAuthError("");
                setScannerAuthMode(null);
                setView("forgot_password");
              }}
              onOpenTerms={() => openLegalPage("terms")}
              onOpenPrivacy={() => openLegalPage("privacy")}
              onOpenKvkk={() => openLegalPage("kvkk")}
            />
          </Suspense>
        </div>,
        document.body,
      )
    : null;

  // Geliştirici API dokümantasyonu (detaylı kullanım kılavuzu).
  if (API_PRODUCT_VISIBLE && pathname === "/pdf-api/docs") {
    return (
      <Suspense fallback={<PageSkeleton />}>
        <ApiDocsPage
          language={language}
          isAuthenticated={isAuthenticated}
          onLogin={apiPageGoLogin}
          onRegister={apiPageGoRegister}
          onOpenApiKeys={apiPageOpenKeys}
        />
      </Suspense>
    );
  }

  // Geliştirici API landing (SEO).
  if (API_PRODUCT_VISIBLE && pathname === "/pdf-api") {
    return (
      <Suspense fallback={<PageSkeleton />}>
        <DeveloperApiPage
          language={language}
          isAuthenticated={isAuthenticated}
          onLogin={apiPageGoLogin}
          onRegister={apiPageGoRegister}
          onOpenApiKeys={apiPageOpenKeys}
          onOpenPricing={() => { window.location.href = "/#pricing"; }}
        />
      </Suspense>
    );
  }

  // PDF Merkezi — PWA "PDF ile aç" (file_handlers) ile gelen PDF; state varken her şeyden önce.
  if (pdfHubFile) {
    return (
      <Suspense fallback={<PageSkeleton />}>
      <PdfHub
        file={pdfHubFile}
        language={language}
        isPro={aiAllowed}
        lockedFeatures={lockedFeatures}
        onClose={() => setPdfHubFile(null)}
        onPickTool={(toolId) => void handlePickFromHub(toolId)}
        onUpgrade={() => {
          setPdfHubFile(null);
          openWorkspace();
          setUpgradeModalOpen(true);
        }}
      />
      </Suspense>
    );
  }

  // Blog — tam sayfa SEO içerik (index + yazı).
  if (pathname === "/blog" || pathname.startsWith("/blog/")) {
    // NOT: Blog erken-return'ü pathname'e göre çalışır; sadece setView demek
    // görünümü değiştirmez (pathname hâlâ /blog olduğu için yine blog render olur).
    // Bu yüzden URL'i de /login|/register'a taşıyan pushState'li sürümleri kullan.
    const goLogin = apiPageGoLogin;
    const goRegister = apiPageGoRegister;
    // Blog dil değiştirici: URL'i HER ZAMAN /en'e senkronla (handleLanguageChange'in
    // auth dalı workspace'i bozmamak için URL senkronlamaz; blog public sayfa olduğundan
    // burada açıkça senkronlarız → giriş yapmış kullanıcıda da /blog/x ↔ /en/blog/x çalışır).
    const switchBlogLanguage = (lang: "tr" | "en") => {
      syncLanguageUrl(lang);
      void handleLanguageChange(lang);
    };
    const blogSlug = pathname === "/blog" ? "" : pathname.split("/blog/")[1] ?? "";
    return (
      <Suspense fallback={<PageSkeleton />}>
        {blogSlug ? (
          <BlogPostPage slug={blogSlug} language={language} onLogin={goLogin} onRegister={goRegister} isAuthenticated={isAuthenticated} onOpenApp={goToWorkspaceApp} onSwitchLanguage={switchBlogLanguage} />
        ) : (
          <BlogIndexPage language={language} onLogin={goLogin} onRegister={goRegister} isAuthenticated={isAuthenticated} onOpenApp={goToWorkspaceApp} onSwitchLanguage={switchBlogLanguage} />
        )}
      </Suspense>
    );
  }

  // Yeni SEO araç sayfaları (AI/Editör/OCR) — FeatureKey değil; tam sayfa + SEO.
  // EN ÜSTTE: view/redirect mantığından ÖNCE yakalanır (misafir + giriş yapan).
  // ÖNEMLİ: Giriş YAPMIŞ kullanıcıda, workspace'te karşılığı olan araçlar (editör/imza/
  // yorum/kırp/AI) burada YAKALANMAZ → aşağıdaki workspace render'ı çalışır ve araç
  // panelin içinde, sidebar + "Merhaba <ad>" üst barıyla açılır (harici SEO sayfası değil).
  if (
    pathname.startsWith("/tools/") &&
    !(isAuthenticated && (hasInAppPanelForSeoSlug(pathname.split("/tools/")[1] ?? "") || isPhotoHostSlug(pathname.split("/tools/")[1] ?? "") || isVideoHostSlug(pathname.split("/tools/")[1] ?? "")))
  ) {
    const seoSlug = pathname.split("/tools/")[1] ?? "";
    // Adres /tools/<araç> kaldığı sürece bu tam-sayfa blok yeniden çizilir ve giriş/kayıt ekranı
    // hiç görünmezdi → gerçekten /login /register adresine git; girişten sonra aynı araca dön.
    const goAuthFromTool = (mode: "login" | "register") => {
      if (seoSlug) savePendingTool(seoSlug as FeatureId);
      window.history.pushState({}, "", withLangPrefix(`/${mode}`, language));
      setAuthError("");
      setView(mode);
    };
    const goLogin = () => goAuthFromTool("login");
    const goRegister = () => goAuthFromTool("register");
    if (seoSlug === "belge-tara") {
      return (
        <>
          <GuestSeoToolPage slug="belge-tara" language={language} onLogin={goLogin} onRegister={goRegister} isAuthenticated={isAuthenticated} onOpenApp={goToWorkspaceApp} userName={user?.name ?? null} overlay={scanTransferModal}>
            <DocumentScannerLaunch
              language={language}
              isPro={aiAllowed}
              isDesktop={!isMobileOrTablet}
              onUpgrade={isAuthenticated ? goRegister : openScannerUpgradeAuth}
              onUseInTools={(file, toolId) => void handleScannerPick(file, toolId)}
              accessToken={accessToken}
              onLogin={isAuthenticated ? undefined : openScannerLoginAuth}
            />
          </GuestSeoToolPage>
          {scannerAuthOverlay}
        </>
      );
    }
    if (seoSlug === "aranabilir-pdf") {
      return (
        <GuestSeoToolPage slug="aranabilir-pdf" language={language} onLogin={goLogin} onRegister={goRegister} isAuthenticated={isAuthenticated} onOpenApp={goToWorkspaceApp} userName={user?.name ?? null} overlay={scanTransferModal}>
          <Suspense fallback={<PageSkeleton />}>
            <SearchablePdfTool language={language} isSignedIn={isAuthenticated} onUpgrade={goRegister} onLogin={goLogin} initialFile={pendingToolFile} />
          </Suspense>
        </GuestSeoToolPage>
      );
    }
    // PDF Sıkıştır — ÜYE OLMAYAN ziyaretçiye günde 1 ücretsiz hak (üye 3, paket planı dahilinde).
    // Giriş yapmış kullanıcı bu bloğa GİRMEZ (aşağıda workspace açılır).
    if (seoSlug === "compress" && !isAuthenticated) {
      return (
        <GuestSeoToolPage slug="compress" language={language} onLogin={goLogin} onRegister={goRegister} isAuthenticated={isAuthenticated} onOpenApp={goToWorkspaceApp} userName={user?.name ?? null} overlay={scanTransferModal}>
          <Suspense fallback={<PageSkeleton />}>
            <GuestCompressTool language={language} onRegister={goRegister} onLogin={goLogin} />
          </Suspense>
        </GuestSeoToolPage>
      );
    }
    // Yeni fotoğraf araçları (seo/photoTools.mjs): ortak sayfa kabuğu + slug'a göre bileşen.
    if (isPhotoHostSlug(seoSlug)) {
      return (
        <GuestSeoToolPage slug={seoSlug} language={language} onLogin={goLogin} onRegister={goRegister} isAuthenticated={isAuthenticated} onOpenApp={goToWorkspaceApp} userName={user?.name ?? null} overlay={scanTransferModal}>
          <PhotoToolHost slug={seoSlug} language={language} fallback={<PageSkeleton />} />
        </GuestSeoToolPage>
      );
    }
    // Video ve ses araçları (seo/videoTools.mjs): aynı sayfa kabuğu.
    if (isVideoHostSlug(seoSlug)) {
      return (
        <GuestSeoToolPage slug={seoSlug} language={language} onLogin={goLogin} onRegister={goRegister} isAuthenticated={isAuthenticated} onOpenApp={goToWorkspaceApp} userName={user?.name ?? null} overlay={scanTransferModal}>
          <VideoToolHost slug={seoSlug} language={language} fallback={<PageSkeleton />} />
        </GuestSeoToolPage>
      );
    }
    if (seoSlug === "gorsel-sikistir") {
      return (
        <GuestSeoToolPage slug="gorsel-sikistir" language={language} onLogin={goLogin} onRegister={goRegister} isAuthenticated={isAuthenticated} onOpenApp={goToWorkspaceApp} userName={user?.name ?? null} overlay={scanTransferModal}>
          <Suspense fallback={<PageSkeleton />}>
            <ImageCompressTool language={language} />
          </Suspense>
        </GuestSeoToolPage>
      );
    }
    if (["pdf-to-udf", "word-to-udf", "udf-to-word", "udf-viewer", "image-to-udf", "e-basvuru-uyumluluk", "dilekce-sablonlari"].includes(seoSlug)) {
      return (
        <GuestSeoToolPage slug={seoSlug} language={language} onLogin={goLogin} onRegister={goRegister} isAuthenticated={isAuthenticated} onOpenApp={goToWorkspaceApp} userName={user?.name ?? null} overlay={scanTransferModal}>
          <Suspense fallback={<PageSkeleton />}>
            <UdfModeTool language={language} mode={seoSlug as "pdf-to-udf" | "word-to-udf" | "udf-to-word" | "udf-viewer" | "image-to-udf" | "e-basvuru-uyumluluk" | "dilekce-sablonlari"} />
          </Suspense>
        </GuestSeoToolPage>
      );
    }
    if (isDocToolSlug(seoSlug)) {
      return (
        <GuestSeoToolPage slug={seoSlug} language={language} onLogin={goLogin} onRegister={goRegister} isAuthenticated={isAuthenticated} onOpenApp={goToWorkspaceApp} userName={user?.name ?? null} overlay={scanTransferModal}>
          <Suspense fallback={<PageSkeleton />}>
            <DocModeTool language={language} mode={seoSlug} />
          </Suspense>
        </GuestSeoToolPage>
      );
    }
    if (seoSlug === "tiff-to-pdf") {
      return (
        <GuestSeoToolPage slug="tiff-to-pdf" language={language} onLogin={goLogin} onRegister={goRegister} isAuthenticated={isAuthenticated} onOpenApp={goToWorkspaceApp} userName={user?.name ?? null} overlay={scanTransferModal}>
          <Suspense fallback={<PageSkeleton />}>
            <TiffToPdfTool language={language} />
          </Suspense>
        </GuestSeoToolPage>
      );
    }
    if (seoSlug === "pdf-ust-alt-bilgi") {
      return (
        <GuestSeoToolPage slug="pdf-ust-alt-bilgi" language={language} onLogin={goLogin} onRegister={goRegister} isAuthenticated={isAuthenticated} onOpenApp={goToWorkspaceApp} userName={user?.name ?? null} overlay={scanTransferModal}>
          <Suspense fallback={<PageSkeleton />}>
            <PdfHeaderFooterTool language={language} />
          </Suspense>
        </GuestSeoToolPage>
      );
    }
    if (seoSlug === "pdf-sesli-oku") {
      return (
        <GuestSeoToolPage slug="pdf-sesli-oku" language={language} onLogin={goLogin} onRegister={goRegister} isAuthenticated={isAuthenticated} onOpenApp={goToWorkspaceApp} userName={user?.name ?? null} overlay={scanTransferModal}>
          <Suspense fallback={<PageSkeleton />}>
            <TtsReadTool language={language} />
          </Suspense>
        </GuestSeoToolPage>
      );
    }
    if (seoSlug === "kimlik-karti-tek-sayfa") {
      return (
        <GuestSeoToolPage slug="kimlik-karti-tek-sayfa" language={language} onLogin={goLogin} onRegister={goRegister} isAuthenticated={isAuthenticated} onOpenApp={goToWorkspaceApp} userName={user?.name ?? null} overlay={scanTransferModal}>
          <Suspense fallback={<PageSkeleton />}>
            <IdCardSheetTool language={language} />
          </Suspense>
        </GuestSeoToolPage>
      );
    }
    if (seoSlug === "udf-to-pdf") {
      return (
        <GuestSeoToolPage slug="udf-to-pdf" language={language} onLogin={goLogin} onRegister={goRegister} isAuthenticated={isAuthenticated} onOpenApp={goToWorkspaceApp} userName={user?.name ?? null} overlay={scanTransferModal}>
          <Suspense fallback={<PageSkeleton />}>
            <UdfToPdfTool language={language} />
          </Suspense>
        </GuestSeoToolPage>
      );
    }
    if (seoSlug === "pdf-kesit-al") {
      return (
        <GuestSeoToolPage slug="pdf-kesit-al" wide language={language} onLogin={goLogin} onRegister={goRegister} isAuthenticated={isAuthenticated} onOpenApp={goToWorkspaceApp} userName={user?.name ?? null} overlay={scanTransferModal}>
          <Suspense fallback={<PageSkeleton />}>
            <PdfSnipTool language={language} initialFile={pendingToolFile} />
          </Suspense>
        </GuestSeoToolPage>
      );
    }
    if (seoSlug === "gorsel-boyutlandir") {
      return (
        <GuestSeoToolPage slug="gorsel-boyutlandir" language={language} onLogin={goLogin} onRegister={goRegister} isAuthenticated={isAuthenticated} onOpenApp={goToWorkspaceApp} userName={user?.name ?? null} overlay={scanTransferModal}>
          <Suspense fallback={<PageSkeleton />}>
            <ImageResizeTool language={language} />
          </Suspense>
        </GuestSeoToolPage>
      );
    }
    if (seoSlug === "basvuru-fotografi-hazirla") {
      return (
        <GuestSeoToolPage slug="basvuru-fotografi-hazirla" language={language} onLogin={goLogin} onRegister={goRegister} isAuthenticated={isAuthenticated} onOpenApp={goToWorkspaceApp} userName={user?.name ?? null} overlay={scanTransferModal}>
          <Suspense fallback={<PageSkeleton />}>
            <ApplicationPhotoTool language={language} />
          </Suspense>
        </GuestSeoToolPage>
      );
    }
    if (seoSlug === "pdf-duzenle") {
      return (
        <GuestSeoToolPage slug="pdf-duzenle" language={language} onLogin={goLogin} onRegister={goRegister} isAuthenticated={isAuthenticated} onOpenApp={goToWorkspaceApp} userName={user?.name ?? null} overlay={scanTransferModal}>
          <Suspense fallback={<PageSkeleton />}>
            <PdfEditor language={language} accessToken={accessToken} initialFile={pendingToolFile} />
          </Suspense>
        </GuestSeoToolPage>
      );
    }
    if (seoSlug === "imza-iste") {
      return (
        <GuestSeoToolPage slug="imza-iste" language={language} onLogin={goLogin} onRegister={goRegister} isAuthenticated={isAuthenticated} onOpenApp={goToWorkspaceApp} userName={user?.name ?? null} overlay={scanTransferModal}>
          <Suspense fallback={<PageSkeleton />}>
            <SignatureRequestTool language={language} accessToken={accessToken} initialFile={pendingToolFile} />
          </Suspense>
        </GuestSeoToolPage>
      );
    }
    if (seoSlug === "sayfa-duzeni") {
      return (
        <GuestSeoToolPage slug="sayfa-duzeni" language={language} onLogin={goLogin} onRegister={goRegister} isAuthenticated={isAuthenticated} onOpenApp={goToWorkspaceApp} userName={user?.name ?? null} overlay={scanTransferModal}>
          <Suspense fallback={<PageSkeleton />}>
            <PdfLayoutTool language={language} accessToken={accessToken} initialFile={pendingToolFile} />
          </Suspense>
        </GuestSeoToolPage>
      );
    }
    if (seoSlug === "pdf-birlestir-icindekiler") {
      return (
        <GuestSeoToolPage slug="pdf-birlestir-icindekiler" language={language} onLogin={goLogin} onRegister={goRegister} isAuthenticated={isAuthenticated} onOpenApp={goToWorkspaceApp} userName={user?.name ?? null} overlay={scanTransferModal}>
          <Suspense fallback={<PageSkeleton />}>
            <PdfMergeTocTool language={language} accessToken={accessToken} initialFile={pendingToolFile} isSignedIn={isAuthenticated} onLogin={goRegister} />
          </Suspense>
        </GuestSeoToolPage>
      );
    }
    if (seoSlug === "yazi-editoru") {
      return (
        <GuestSeoToolPage slug="yazi-editoru" language={language} onLogin={goLogin} onRegister={goRegister} isAuthenticated={isAuthenticated} onOpenApp={goToWorkspaceApp} userName={user?.name ?? null} overlay={scanTransferModal}>
          <Suspense fallback={<PageSkeleton />}>
            <DocWriterTool language={language} accessToken={accessToken} isSignedIn={isAuthenticated} onLogin={goRegister} />
          </Suspense>
        </GuestSeoToolPage>
      );
    }
    if (seoSlug === "pdf-qr-ekle") {
      return (
        <GuestSeoToolPage slug="pdf-qr-ekle" language={language} onLogin={goLogin} onRegister={goRegister} isAuthenticated={isAuthenticated} onOpenApp={goToWorkspaceApp} userName={user?.name ?? null} overlay={scanTransferModal}>
          <Suspense fallback={<PageSkeleton />}>
            <PdfQrTool language={language} accessToken={accessToken} initialFile={pendingToolFile} isSignedIn={isAuthenticated} onLogin={goRegister} />
          </Suspense>
        </GuestSeoToolPage>
      );
    }
    if (seoSlug === "ustveri-temizle") {
      return (
        <GuestSeoToolPage slug="ustveri-temizle" language={language} onLogin={goLogin} onRegister={goRegister} isAuthenticated={isAuthenticated} onOpenApp={goToWorkspaceApp} userName={user?.name ?? null} overlay={scanTransferModal}>
          <Suspense fallback={<PageSkeleton />}>
            <PdfMetadataTool language={language} accessToken={accessToken} initialFile={pendingToolFile} isSignedIn={isAuthenticated} onLogin={goRegister} />
          </Suspense>
        </GuestSeoToolPage>
      );
    }
    if (seoSlug === "form-doldur") {
      return (
        <GuestSeoToolPage slug="form-doldur" language={language} onLogin={goLogin} onRegister={goRegister} isAuthenticated={isAuthenticated} onOpenApp={goToWorkspaceApp} userName={user?.name ?? null} overlay={scanTransferModal}>
          <Suspense fallback={<PageSkeleton />}>
            <PdfFormFill language={language} accessToken={accessToken} initialFile={pendingToolFile} isSignedIn={isAuthenticated} onLogin={goRegister} />
          </Suspense>
        </GuestSeoToolPage>
      );
    }
    if (seoSlug === "pdf-imzala") {
      return (
        <GuestSeoToolPage slug="pdf-imzala" language={language} onLogin={goLogin} onRegister={goRegister} isAuthenticated={isAuthenticated} onOpenApp={goToWorkspaceApp} userName={user?.name ?? null} overlay={scanTransferModal}>
          <Suspense fallback={<PageSkeleton />}>
            <PdfSign language={language} accessToken={accessToken} initialFile={pendingToolFile} />
          </Suspense>
        </GuestSeoToolPage>
      );
    }
    if (seoSlug === "pdf-yorumla") {
      return (
        <GuestSeoToolPage slug="pdf-yorumla" language={language} onLogin={goLogin} onRegister={goRegister} isAuthenticated={isAuthenticated} onOpenApp={goToWorkspaceApp} userName={user?.name ?? null} overlay={scanTransferModal}>
          <Suspense fallback={<PageSkeleton />}>
            <PdfAnnotate language={language} accessToken={accessToken} initialFile={pendingToolFile} />
          </Suspense>
        </GuestSeoToolPage>
      );
    }
    if (seoSlug === "ai-toplu-islem") {
      return (
        <GuestSeoToolPage slug="ai-toplu-islem" language={language} onLogin={goLogin} onRegister={goRegister} isAuthenticated={isAuthenticated} onOpenApp={goToWorkspaceApp} userName={user?.name ?? null} overlay={scanTransferModal}>
          <Suspense fallback={<PageSkeleton />}>
            <AiBatchTool language={language} accessToken={accessToken} onLogin={goLogin} onUpgrade={goRegister} comingSoon={aiComingSoon} />
          </Suspense>
        </GuestSeoToolPage>
      );
    }
    if (seoSlug === "pdf-karsilastir") {
      return (
        <GuestSeoToolPage slug="pdf-karsilastir" language={language} onLogin={goLogin} onRegister={goRegister} isAuthenticated={isAuthenticated} onOpenApp={goToWorkspaceApp} userName={user?.name ?? null} overlay={scanTransferModal}>
          <Suspense fallback={<PageSkeleton />}>
            <AiCompareTool language={language} accessToken={accessToken} onLogin={goLogin} onUpgrade={goRegister} comingSoon={aiComingSoon} />
          </Suspense>
        </GuestSeoToolPage>
      );
    }
    if (seoSlug === "sozlesme-denetci") {
      return (
        <GuestSeoToolPage slug="sozlesme-denetci" language={language} onLogin={goLogin} onRegister={goRegister} isAuthenticated={isAuthenticated} onOpenApp={goToWorkspaceApp} userName={user?.name ?? null} overlay={scanTransferModal}>
          <Suspense fallback={<PageSkeleton />}>
            <ContractReviewTool language={language} accessToken={accessToken} onLogin={goLogin} onUpgrade={goRegister} comingSoon={aiComingSoon} />
          </Suspense>
        </GuestSeoToolPage>
      );
    }
    if (seoSlug === "ai-fotograf-studyosu") {
      return (
        <GuestSeoToolPage slug="ai-fotograf-studyosu" wide language={language} onLogin={goLogin} onRegister={goRegister} isAuthenticated={isAuthenticated} onOpenApp={goToWorkspaceApp} userName={user?.name ?? null} overlay={scanTransferModal}>
          <Suspense fallback={<PageSkeleton />}>
            <PhotoStudioTool language={language} accessToken={accessToken} onLogin={goLogin} onUpgrade={goRegister} comingSoon={aiComingSoon} isAdmin={aiIsAdmin} />
          </Suspense>
        </GuestSeoToolPage>
      );
    }
    if (seoSlug === "cv-olustur") {
      return (
        <GuestSeoToolPage slug="cv-olustur" wide language={language} onLogin={goLogin} onRegister={goRegister} isAuthenticated={isAuthenticated} onOpenApp={goToWorkspaceApp} userName={user?.name ?? null} overlay={scanTransferModal}>
          <Suspense fallback={<PageSkeleton />}>
            <CvMakerTool language={language} accessToken={accessToken} onLogin={goLogin} onRegister={goRegister} onUpgrade={goRegister} isAdmin={aiIsAdmin} aiComingSoon={aiComingSoon} />
          </Suspense>
        </GuestSeoToolPage>
      );
    }
    if (seoSlug === "hassas-veri-gizle") {
      return (
        <GuestSeoToolPage slug="hassas-veri-gizle" language={language} onLogin={goLogin} onRegister={goRegister} isAuthenticated={isAuthenticated} onOpenApp={goToWorkspaceApp} userName={user?.name ?? null} overlay={scanTransferModal}>
          <Suspense fallback={<PageSkeleton />}>
            <AiRedactTool language={language} accessToken={accessToken} onLogin={goLogin} onUpgrade={goRegister} comingSoon={aiComingSoon} initialFile={pendingToolFile} />
          </Suspense>
        </GuestSeoToolPage>
      );
    }
    // Taranmış PDF'ten Metne (OCR): SEO içeriği "cihazda OCR ile aranabilir/düzenlenebilir
    // metin" vaat ediyor → AI özet yerine gerçek OCR aracı (SearchablePdfTool).
    if (seoSlug === "taranmis-pdf-ocr") {
      return (
        <GuestSeoToolPage slug="taranmis-pdf-ocr" language={language} onLogin={goLogin} onRegister={goRegister} isAuthenticated={isAuthenticated} onOpenApp={goToWorkspaceApp} userName={user?.name ?? null} overlay={scanTransferModal}>
          <Suspense fallback={<PageSkeleton />}>
            <SearchablePdfTool language={language} isSignedIn={isAuthenticated} onUpgrade={goRegister} onLogin={goLogin} initialFile={pendingToolFile} />
          </Suspense>
        </GuestSeoToolPage>
      );
    }
    if (
      seoSlug === "pdf-ozetle" ||
      seoSlug === "pdf-sohbet" ||
      seoSlug === "pdf-veri-cikar" ||
      seoSlug === "pdf-ceviri" ||
      seoSlug === "pdf-sinav-olustur"
    ) {
      const aiMode =
        seoSlug === "pdf-sohbet" ? "chat" :
        seoSlug === "pdf-veri-cikar" ? "extract" :
        seoSlug === "pdf-ceviri" ? "translate" :
        seoSlug === "pdf-sinav-olustur" ? "quiz" : "summarize";
      return (
        <GuestSeoToolPage slug={seoSlug} language={language} onLogin={goLogin} onRegister={goRegister} isAuthenticated={isAuthenticated} onOpenApp={goToWorkspaceApp} userName={user?.name ?? null} overlay={scanTransferModal}>
          <Suspense fallback={<PageSkeleton />}>
            <AiPdfTool
              key={aiMode}
              mode={aiMode}
              language={language}
              accessToken={accessToken}
              onLogin={goLogin}
              onUpgrade={goRegister}
              comingSoon={aiComingSoon}
              isAdmin={aiIsAdmin}
              initialFile={pendingToolFile}
            />
          </Suspense>
        </GuestSeoToolPage>
      );
    }
  }

  const bootstrapFastRoutes =
    pathname === "/login-success" ||
    pathname === "/login-error" ||
    pathname.startsWith("/fake-payment");

  /**
   * Runtime JSON (public/runtime) bilinene kadar landing/workspace mount edilmez —
   * bakım modunda "önce landing görünüp sonra bakım sayfasına atlama" (flicker) bunu önler.
   * Cold-start kaynaklı uzun bekleme, auth-api'nin starter plan'da tutulmasıyla (uyumaz) çözülür;
   * starter ile bu splash tipik olarak <500ms görünür.
   */
  if (!bootstrapFastRoutes && !runtimeHydrated) {
    if (user?.role !== "ADMIN" && readMaintenanceHint() === true) {
      return (
        <>
          <MaintenancePage />
        </>
      );
    }
    return (
      <>
        <RuntimeBootstrapSplash />
      </>
    );
  }

  if (view === "team_invite") {
    return (
      <Suspense fallback={<PageSkeleton />}>
        <TeamInviteAcceptPageLazy />
      </Suspense>
    );
  }

  const isLoginSuccessRoute = pathname === "/login-success";

  if (isLoginSuccessRoute) {
    return (
      <>
        <SeoRouteManager
          pathname={pathname}
          view={view}
          language={language}
          selectedFeatureId={selectedFeatureId}
        />
        <Suspense fallback={<ModalSkeleton />}>
          <LoginSuccessPage
            completeOAuthLogin={completeOAuthLogin}
            clearSession={clearSession}
            onNavigateToDashboard={navigateToDashboardAfterOAuth}
          />
        </Suspense>
      </>
    );
  }

  const maintenanceActive = flags.maintenanceMode === true;
  const maintenanceBypass = user?.role === "ADMIN";

  if (
    !isLoginSuccessRoute &&
    maintenanceActive &&
    !maintenanceBypass &&
    !isPathAllowedDuringMaintenance(pathname)
  ) {
    const tokenPending =
      typeof window !== "undefined"
        ? readAccessToken()
        : null;
    if (isRestoring && tokenPending) {
      return (
        <>
          <SeoRouteManager
            pathname={pathname}
            view={view}
            language={language}
            selectedFeatureId={selectedFeatureId}
          />
          <MaintenanceTabTitle />
          <div className="fixed inset-0 z-[9999] flex min-h-[100dvh] items-center justify-center bg-[#05080f] px-6 py-12 font-sans text-nb-text antialiased">
            <div className="mx-auto flex max-w-md flex-col items-center justify-center rounded-[28px] border border-white/[0.08] bg-nb-panel/55 px-10 py-16 text-center shadow-[0_50px_100px_-24px_rgba(0,0,0,0.6),0_0_0_1px_rgba(255,255,255,0.04)_inset] backdrop-blur-xl">
              <p className="text-sm font-semibold uppercase tracking-[0.3em] text-cyan-300">
                PDF Platform
              </p>
              <h1 className="mt-4 text-3xl font-semibold tracking-tight text-white">
                Oturum doğrulanıyor
              </h1>
              <p className="mt-4 text-base leading-8 text-nb-muted">
                Güvenli erişim bilgileriniz kontrol ediliyor. Lütfen bekleyin.
              </p>
            </div>
          </div>
        </>
      );
    }

    return (
      <>
        <SeoRouteManager
          pathname={pathname}
          view={view}
          language={language}
          selectedFeatureId={selectedFeatureId}
        />
        <MaintenancePage />
      </>
    );
  }

  if (view === "forgot_password") {
    return (
      <>
        <SeoRouteManager
          pathname={pathname}
          view={view}
          language={language}
          selectedFeatureId={selectedFeatureId}
        />
        <SystemNotificationBanner language={language} />
        <Suspense fallback={<PageSkeleton />}>
          <ForgotPasswordPage
            language={language}
            onBackToLogin={() => {
              setAuthError("");
              setView("login");
            }}
            onCompleted={(successMessage) => {
              setAuthError("");
              setView("login");
              showToast(
                "success",
                language === "tr" ? "Şifre sıfırlandı" : "Password reset",
                successMessage,
              );
            }}
          />
        </Suspense>
      </>
    );
  }

  const contactCopy =
    language === "tr"
      ? {
          title: "İletişim",
          name: "Ad soyad",
          email: "E-posta",
          message: "Mesaj",
          submit: "Gönder",
          submitting: "Gönderiliyor…",
          close: "Kapat",
        }
      : {
          title: "Contact",
          name: "Name",
          email: "Email",
          message: "Message",
          submit: "Send",
          submitting: "Sending…",
          close: "Close",
        };


  // MİSAFİR-ÖNCELİKLİ: Giriş yapmamış kullanıcı /tools/<slug>'a geldiğinde login'e
  // ATILMAZ. Client-side çalışabilen araçlarda (birleştir/görsel→PDF) aracı
  // DOĞRUDAN MİSAFİR olarak kullanır (cihazda, login yok); diğer (sunucu) araçlarda
  // tanıtım + üyelik CTA görür. İçerik prerender ile aynı (SEO korunur).
  if (
    view === "web" &&
    !isAuthenticated &&
    !isRestoring &&
    pathname.startsWith("/tools/") &&
    getToolSeo(toolSlugForFeature(selectedFeatureId), language)
  ) {
    const toolSlug = toolSlugForFeature(selectedFeatureId);
    if (isClientCapableTool(selectedFeatureId)) {
      return (
        <GuestPdfTool
          key={toolSlug}
          slug={toolSlug}
          tool={selectedFeatureId as GuestToolId}
          language={language}
          onLogin={() => {
            savePendingTool(selectedFeatureId);
            setView("login");
          }}
          onRegister={() => {
            savePendingTool(selectedFeatureId);
            setView("register");
          }}
        />
      );
    }
    if (isGuestPageTool(selectedFeatureId)) {
      return (
        <GuestPageTool
          key={toolSlug}
          slug={toolSlug}
          tool={selectedFeatureId as PageToolId}
          language={language}
          initialFile={pendingToolFile}
          onLogin={() => {
            savePendingTool(selectedFeatureId);
            setView("login");
          }}
          onRegister={() => {
            savePendingTool(selectedFeatureId);
            setView("register");
          }}
        />
      );
    }
    return (
      <ToolPublicLanding
        slug={toolSlug}
        featureId={selectedFeatureId}
        language={language}
        onUse={() => {
          savePendingTool(selectedFeatureId);
          setView("register");
        }}
        onLogin={() => {
          savePendingTool(selectedFeatureId);
          setView("login");
        }}
      />
    );
  }

  // İletişim penceresi: landing VE çalışma alanı footer'ındaki "İLETİŞİM" düğmesi aynı pencereyi açar.
  const contactModalEl = contactModalOpen ? (
    <div
      className="contact-modal-backdrop"
      role="presentation"
      onClick={closeContactModal}
    >
      <div
        className="contact-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="contact-modal-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="contact-modal__header">
          <h2 id="contact-modal-title">{contactCopy.title}</h2>
          <button
            type="button"
            className="contact-modal__close"
            onClick={closeContactModal}
            aria-label={contactCopy.close}
          >
            ×
          </button>
        </div>
        <p className="px-1 pb-2 text-[13px] text-slate-400">
          {language === "tr" ? "Ya da doğrudan yazın: " : "Or write to us directly: "}
          <a className="underline" href="mailto:info@pdfplatform.app">info@pdfplatform.app</a>
        </p>
        <form
          className="contact-modal__form"
          onSubmit={handleContactModalSubmit}
        >
          <label className="field">
            <span>{contactCopy.name}</span>
            <input
              type="text"
              value={contactName}
              onChange={(event) => setContactName(event.target.value)}
              autoComplete="name"
              disabled={contactSubmitting}
            />
          </label>
          <label className="field">
            <span>{contactCopy.email}</span>
            <input
              type="email"
              value={contactEmail}
              onChange={(event) => setContactEmail(event.target.value)}
              autoComplete="email"
              disabled={contactSubmitting}
            />
          </label>
          <label className="field">
            <span>{contactCopy.message}</span>
            <textarea
              value={contactMessage}
              onChange={(event) => setContactMessage(event.target.value)}
              rows={4}
              disabled={contactSubmitting}
            />
          </label>
          <input
            type="text"
            name="website"
            style={{ display: "none" }}
            tabIndex={-1}
            autoComplete="off"
          />
          <button
            type="submit"
            className="contact-modal__button"
            disabled={contactSubmitting}
          >
            {contactSubmitting ? contactCopy.submitting : contactCopy.submit}
          </button>
          {contactError && (
            <p className="contact-modal__error">{contactError}</p>
          )}
        </form>
      </div>
    </div>
  ) : null;

  if (view === "landing" || view === "photo-home" || view === "video-home") {
    // Oturum açık kullanıcı ilk açılışta dashboard'a yönlendirilecek (yukarıdaki effect) —
    // landing'in bir an yanıp sönmesini önlemek için iskelet göster.
    if (
      !isRestoring &&
      isAuthenticated &&
      !didBootRedirectRef.current &&
      (() => { try { return new URLSearchParams(window.location.search).get("home") !== "1"; } catch { return true; } })()
    ) {
      return <PageSkeleton />;
    }
    return (
      <CheckoutCurrencyProvider>
        <>
          <SeoRouteManager
            pathname={pathname}
            view={view}
            language={language}
            selectedFeatureId={selectedFeatureId}
          />
          <SystemNotificationBanner language={language} />
          <Suspense fallback={<PageSkeleton />}>
            <LandingPage
            media={view === "photo-home" ? "photo" : view === "video-home" ? "video" : "pdf"}
            onMediaChange={(m) => {
              // Sayfa yenilemeden geçiş: adres çubuğu güncellenir, geri tuşu çalışır.
              const bare = m === "photo" ? "/fotograf" : m === "video" ? "/video" : "/";
              window.history.pushState({}, "", withLangPrefix(bare, language));
              rememberSection(m);
              setView(m === "photo" ? "photo-home" : m === "video" ? "video-home" : "landing");
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            language={language}
            onLanguageChange={handleLanguageChange}
            onUseWebApp={openWorkspace}
            onOpenTool={navigateToTool}
            isAuthenticated={isAuthenticated}
            aiAllowed={
              user?.role === "ADMIN" ||
              userBalance?.isAdmin === true ||
              ["STARTER", "PLUS", "PRO", "BUSINESS"].includes(userBalance?.plan ?? "")
            }
            authGreeting={user ? userGreetingLine(user, language) : undefined}
            onLogin={() => {
              setAuthError("");
              setView("login");
              window.scrollTo({ top: 0, behavior: "instant" });
            }}
            onRegister={() => {
              setAuthError("");
              setView("register");
              window.scrollTo({ top: 0, behavior: "instant" });
            }}
            onOpenTerms={() => openLegalPage("terms")}
            onOpenPrivacy={() => openLegalPage("privacy")}
            onOpenKvkk={() => openLegalPage("kvkk")}
            onContactClick={openContactModal}
            accessToken={accessToken}
            onUpgrade={() => {
              if (isAuthenticated) {
                openWorkspace();
                setUpgradeModalOpen(true);
              } else {
                setAuthError("");
                setView("register");
                window.scrollTo({ top: 0, behavior: "instant" });
              }
            }}
            onOpenAbout={() => {
              rememberScrollPosition();
              setView("about");
              window.scrollTo({ top: 0, behavior: "instant" });
            }}
            onSelectPlan={(planId) => {
              if (isAuthenticated) {
                openWorkspace();
                setUpgradeModalOpen(true);
              } else {
                rememberPendingPlan(planId);
                setAuthError("");
                setView("register");
              }
            }}
            onScannerUpgrade={openScannerUpgradeAuth}
            onScannerLogin={openScannerLoginAuth}
            />
          </Suspense>
          {scannerAuthOverlay}
          <Suspense fallback={null}>
            <ToolAssistant
              language={language}
              onOpenTool={navigateToTool}
              onContact={openContactModal}
              onOpenPrivacy={() => openLegalPage("privacy")}
            />
          </Suspense>
          {/* Toast landing'de de gösterilir: logout sonrası kullanıcı buraya döndüğünde
              "Oturum kapatıldı" bildirimi anında görünür (önceden yalnız giriş ekranında çıkıyordu). */}
          {toast ? (
            <AppToast
              key={toast.id}
              toast={toast}
              onClose={clearToast}
              closeLabel={language === "tr" ? "Kapat" : "Close"}
            />
          ) : null}
          {contactModalEl}
        </>
      </CheckoutCurrencyProvider>
    );
  }

  if (view === "about") {
    return (
      <>
        <SeoRouteManager
          pathname={pathname}
          view={view}
          language={language}
          selectedFeatureId={selectedFeatureId}
        />
        <SystemNotificationBanner language={language} />
        <Suspense fallback={<PageSkeleton />}>
          <AboutPage
            language={language}
            onClose={() => {
              setView("landing");
              restoreScrollPosition();
            }}
          />
        </Suspense>
      </>
    );
  }

  if (view === "admin_login") {
    return (
      <>
        <SeoRouteManager
          pathname={pathname}
          view={view}
          language={language}
          selectedFeatureId={selectedFeatureId}
        />
        <SystemNotificationBanner language={language} />
        <Suspense fallback={<PageSkeleton />}>
          <AuthPage
            mode="login"
            purpose="admin"
            language={language}
            submitting={authSubmitting || isRestoring}
            serverError={authError}
            registrationSuccessBanner={null}
            onDismissRegistrationSuccess={undefined}
            onBack={() => {
              setAuthError("");
              setView("landing");
              window.history.replaceState({}, "", "/");
            }}
            onModeChange={() => {}}
            onSubmit={handleAuthSubmit}
            onForgotPassword={() => {
              setAuthError("");
              setView("forgot_password");
            }}
            onOpenTerms={() => openLegalPage("terms")}
            onOpenPrivacy={() => openLegalPage("privacy")}
            onOpenKvkk={() => openLegalPage("kvkk")}
          />
        </Suspense>
        {toast ? (
          <AppToast
            key={toast.id}
            toast={toast}
            onClose={clearToast}
            closeLabel={language === "tr" ? "Kapat" : "Close"}
          />
        ) : null}
      </>
    );
  }

  if (view === "login" || view === "register") {
    return (
      <>
        <SeoRouteManager
          pathname={pathname}
          view={view}
          language={language}
          selectedFeatureId={selectedFeatureId}
        />
        <SystemNotificationBanner language={language} />
        <Suspense fallback={<PageSkeleton />}>
          <AuthPage
            mode={view}
            language={language}
            submitting={authSubmitting || isRestoring}
            serverError={authError}
            registrationSuccessBanner={registrationSuccessBanner}
            onDismissRegistrationSuccess={() =>
              setRegistrationSuccessBanner(null)
            }
            onBack={() => {
              setAuthError("");
              setRegistrationSuccessBanner(null);
              setView("landing");
            }}
            onModeChange={(nextMode) => {
              setAuthError("");
              setView(nextMode);
            }}
            onSubmit={handleAuthSubmit}
            onForgotPassword={() => {
              setAuthError("");
              setView("forgot_password");
            }}
            onOpenTerms={() => openLegalPage("terms")}
            onOpenPrivacy={() => openLegalPage("privacy")}
            onOpenKvkk={() => openLegalPage("kvkk")}
          />
        </Suspense>
        {toast ? (
          <AppToast
            key={toast.id}
            toast={toast}
            onClose={clearToast}
            closeLabel={language === "tr" ? "Kapat" : "Close"}
          />
        ) : null}
      </>
    );
  }

  if (
    view === "terms" ||
    view === "privacy" ||
    view === "kvkk" ||
    view === "on-bilgilendirme" ||
    view === "mesafeli-satis" ||
    view === "iptal-iade" ||
    view === "cerez-politikasi"
  ) {
    return (
      <>
        <SeoRouteManager
          pathname={pathname}
          view={view}
          language={language}
          selectedFeatureId={selectedFeatureId}
        />
        <SystemNotificationBanner language={language} />
        <Suspense fallback={<PageSkeleton />}>
          <LegalPage
            language={language}
            documentKey={view}
            onBack={closeLegalPage}
          />
        </Suspense>
      </>
    );
  }

  if (isRestoring) {
    return (
      <>
        <SeoRouteManager
          pathname={pathname}
          view={view}
          language={language}
          selectedFeatureId={selectedFeatureId}
        />
        <div className="min-h-dvh bg-nb-bg px-6 py-12 font-sans text-nb-text antialiased">
          <div className="mx-auto flex max-w-md flex-col items-center justify-center rounded-[28px] border border-white/[0.08] bg-nb-panel/55 px-10 py-16 text-center shadow-[0_50px_100px_-24px_rgba(0,0,0,0.6),0_0_0_1px_rgba(255,255,255,0.04)_inset] backdrop-blur-xl">
            <p className="text-sm font-semibold uppercase tracking-[0.3em] text-cyan-300">
              PDF Platform
            </p>
            <h1 className="mt-4 text-3xl font-semibold tracking-tight text-white">
              Oturum doğrulanıyor
            </h1>
            <p className="mt-4 text-base leading-8 text-nb-muted">
              Güvenli erişim bilgileriniz kontrol ediliyor. Lütfen bekleyin.
            </p>
          </div>
        </div>
      </>
    );
  }

  if (!user) {
    return (
      <>
        <div className="min-h-dvh bg-nb-bg px-6 py-12 font-sans text-nb-text antialiased">
          <div className="mx-auto flex max-w-md flex-col items-center justify-center rounded-2xl border border-white/[0.08] bg-nb-panel/55 px-10 py-16 text-center shadow-xl backdrop-blur-xl">
            <p className="text-sm font-semibold uppercase tracking-[0.3em] text-cyan-300">
              PDF Platform
            </p>
            <p className="mt-4 text-base text-nb-muted">
              Oturum bilgileri yükleniyor…
            </p>
          </div>
        </div>
      </>
    );
  }

  if (view === "admin") {
    if (user.role !== "ADMIN" || !accessToken) {
      if (!isRestoring) {
        window.history.replaceState({}, "", "/nbadmin");
        setView("admin_login");
      }
      return (
        <div className="flex min-h-dvh items-center justify-center bg-nb-bg">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-nb-primary border-t-transparent" />
        </div>
      );
    }
    return (
      <>
        <SeoRouteManager
          pathname={pathname}
          view={view}
          language={language}
          selectedFeatureId={selectedFeatureId}
        />
        <SystemNotificationBanner language={language} />
        {toast ? (
          <AppToast
            key={toast.id}
            toast={toast}
            onClose={clearToast}
            closeLabel={language === "tr" ? "Kapat" : "Close"}
          />
        ) : null}
        <Suspense fallback={<PageSkeleton />}>
          <AdminTwoFactorGate
            accessToken={accessToken}
            userEmail={user?.email ?? "admin"}
            onLogout={() => void handleLogout()}
          >
            <AdminPanel
              accessToken={accessToken}
              userEmail={user?.email ?? "admin"}
              onExit={() => {
                setView("web");
                window.history.replaceState(
                  {},
                  "",
                  workspacePathForFeature("split"),
                );
              }}
              onLogout={() => void handleLogout()}
            />
          </AdminTwoFactorGate>
        </Suspense>
      </>
    );
  }

  /** Demo ayarı "gizle" ise aracın menü satırı çizilmez (işlev verilmez). */
  const demoMenu = <T,>(slug: string, open: T): T | undefined => (isDemoToolHidden(demo, slug) ? undefined : open);
  const demoHiddenAiModes = hiddenDemoAiModes(demo);
  // Belge Tarayıcı bir pencere olarak açılır; demoda kapalıysa kilit ekranına götürülür.
  const openScannerFromMenu = () => {
    if (demo && demoActive && !isDemoToolAllowed(demo, "belge-tara")) setContentPanel("scanner");
    else setScannerOpen(true);
  };

  return (
    <CheckoutCurrencyProvider>
      <SeoRouteManager
        pathname={pathname}
        view={view}
        language={language}
        selectedFeatureId={selectedFeatureId}
      />
      <div className="app-shell">
        <PdfApiOfflineBanner />
        <SystemNotificationBanner language={language} />

        <ChangePasswordModal
          open={changePasswordModalOpen}
          onClose={() => setChangePasswordModalOpen(false)}
          user={user}
          language={language}
          changePassword={changePassword}
          setInitialPassword={setInitialPassword}
          showToast={showToast}
        />

        <PaymentSuccessModal
          open={paymentSuccessModal !== null}
          planName={paymentSuccessModal?.planName ?? null}
          language={language}
          onClose={() => setPaymentSuccessModal(null)}
          addedSeats={paymentSuccessModal?.addedSeats}
        />

        {demo && !demo.payments.open && upgradeModalOpen ? (
          <DemoContactDialog demo={demo} language={language} onClose={() => setUpgradeModalOpen(false)} />
        ) : null}

        {demo && demoGateScreen === "status" ? (
          <DemoStatusScreen
            demo={demo}
            language={language}
            onUpgrade={() => setUpgradeModalOpen(true)}
            onContinueFree={async () => {
              if (accessToken) await markDemoNoticeSeen(accessToken).catch(() => null);
              await reloadDemo();
            }}
            onLogout={() => void handleLogout()}
          />
        ) : null}
        {demoGateScreen === "consent" ? (
          <DemoConsentScreen
            language={language}
            initialCookies={{
              analytics: cookiePrefs.analytics,
              errorMonitoring: cookiePrefs.errorMonitoring,
              marketing: cookiePrefs.marketing,
            }}
            onSubmit={async (input) => {
              if (!accessToken) return;
              await submitDemoConsent(accessToken, input);
              saveCookiePreferences(input.cookies);
              await reloadDemo();
            }}
            onLogout={() => void handleLogout()}
          />
        ) : null}
        {demoGateScreen === "password" ? (
          <DemoPasswordScreen
            language={language}
            changePassword={changePassword}
            onDone={reloadDemo}
            onLogout={() => void handleLogout()}
          />
        ) : null}

        {!isTeamMember && !(demo && !demo.payments.open) && (
          <Suspense fallback={<ModalSkeleton />}>
            <PlanUpgradeModal
              open={upgradeModalOpen}
              onClose={() => { setUpgradeModalOpen(false); setUpgradeReasonTool(null); setUpgradeReasonKind(null); }}
              language={language}
              accessToken={accessToken ?? undefined}
              // Demo paketi "mevcut paket" sayılmaz: kullanıcı aynı paketi de satın alabilir.
              user={demo && user ? { ...user, plan: "FREE" as const } : user}
              updateProfile={updateProfile}
              showToast={showToast}
              onOpenTerms={() => openLegalPage("terms")}
              onOpenKvkk={() => openLegalPage("kvkk")}
              onBeforeExternalCheckout={persistNbResumeSnapshot}
              reasonToolId={upgradeReasonTool}
              reasonKind={upgradeReasonKind}
              initialCoupon={pendingCoupon}
              initialPlanId={pendingPlanId}
              onInitialPlanUsed={() => setPendingPlanId(null)}
            />
          </Suspense>
        )}

        {uploads[0] &&
        (selectedFeatureId === "split" ||
          selectedFeatureId === "delete-pages" ||
          selectedFeatureId === "rotate-pdf" ||
          selectedFeatureId === "organize-pdf") ? (
          <Suspense fallback={<ModalSkeleton />}>
            <SplitPagePickerModal
              open={pageVisualModalOpen}
              onClose={closePageVisualAndFocus}
              onReset={resetVisualPagePicker}
              file={uploads[0].file}
              password={password}
              maxPage={uploads[0].pageCount}
              language={language}
              mode={pageVisualMode}
              pagesText={
                pageVisualMode === "split"
                  ? pagesText
                  : pageVisualMode === "delete"
                    ? deletePagesText
                    : ""
              }
              onPagesTextChange={
                pageVisualMode === "split"
                  ? setPagesText
                  : pageVisualMode === "delete"
                    ? setDeletePagesText
                    : () => {}
              }
              onPagesErrorClear={
                pageVisualMode === "split"
                  ? () => setPagesError("")
                  : pageVisualMode === "delete"
                    ? () => setDeletePagesError("")
                    : () => {}
              }
              pageRotations={rotatePageRotations}
              onPageRotationsChange={setRotatePageRotations}
              pageOrder={organizePageOrder}
              onPageOrderChange={setOrganizePageOrder}
              strictTurkishForDeleteUi={selectedFeatureId === "delete-pages"}
              onDeleteWouldRemoveWholeDocument={() =>
                showToast("info", "Uyarı", PDF_DELETE_LEAVE_AT_LEAST_ONE_MSG)
              }
            />
          </Suspense>
        ) : null}

        {gatedHeroModalOpen ? (
          <Suspense fallback={null}>
            <GatedResultPreviewModal
              open={gatedHeroModalOpen}
              onClose={() => {
                setGatedHeroModalOpen(false);
                setGatedHeroResultId(null);
                setGatedHeroMergeJobId(null);
              }}
              resultId={gatedHeroResultId}
              mergeJobId={gatedHeroMergeJobId}
              accessToken={accessToken}
              filename={toolProgressSuccess?.filename ?? ""}
              language={language}
            />
          </Suspense>
        ) : null}

        <ShareResultDialog
          open={!!mergeShare}
          defaultName={mergeShare?.defaultName ?? ""}
          language={language}
          busy={mergeShareBusy}
          onCancel={() => {
            if (!mergeShareBusy) setMergeShare(null);
          }}
          onShare={(filename) => {
            void runMergeShare(filename);
          }}
        />


        {excelDialogOpen ? (
          <div
            className="fixed inset-0 z-[11500] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
            role="presentation"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) {
                setExcelDialogOpen(false);
              }
            }}
          >
            <div
              className="w-full max-w-lg rounded-2xl border border-white/10 bg-gradient-to-b from-slate-900/98 to-slate-950/98 p-6 shadow-2xl"
              role="dialog"
              aria-modal="true"
            >
              <div className="flex items-start gap-3.5">
                <span
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/12 text-amber-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]"
                  aria-hidden="true"
                >
                  <svg
                    className="h-5 w-5"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M10.3 3.2 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.2a2 2 0 0 0-3.4 0Z" />
                    <path d="M12 9v4" />
                    <path d="M12 17h.01" />
                  </svg>
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="text-lg font-semibold text-slate-50">
                    {W.pdfExcelWarningTitle}
                  </h2>
                  <p className="mt-2 text-sm leading-relaxed text-slate-300">
                    {W.pdfExcelWarningBody}
                  </p>
                </div>
              </div>
              <div className="mt-5 flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  className="rounded-lg border border-white/12 bg-white/5 px-4 py-2 text-sm text-slate-200 hover:bg-white/10"
                  onClick={() => setExcelDialogOpen(false)}
                >
                  {W.toolProgressDismiss}
                </button>
                <button
                  type="button"
                  className="rounded-lg border border-amber-500/35 bg-amber-500/15 px-4 py-2 text-sm font-semibold text-amber-100 hover:bg-amber-500/25"
                  onClick={() => {
                    excelConfirmRef.current = true;
                    setExcelDialogOpen(false);
                    (
                      document.getElementById(
                        "nb-workspace-tool-form",
                      ) as HTMLFormElement | null
                    )?.requestSubmit();
                  }}
                >
                  {W.pdfExcelWarningConfirm}
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {scannedDialogOpen ? (
          <div
            className="fixed inset-0 z-[11500] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
            role="presentation"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) {
                setScannedDialogOpen(false);
              }
            }}
          >
            <div
              className="w-full max-w-lg rounded-2xl border border-white/10 bg-gradient-to-b from-slate-900/98 to-slate-950/98 p-6 shadow-2xl"
              role="dialog"
              aria-modal="true"
            >
              <h2 className="text-lg font-semibold text-slate-50">
                {language === "tr"
                  ? "Yüklediğiniz PDF taranmış bir belgedir"
                  : "The PDF you uploaded is a scanned document"}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-300">
                {language === "tr"
                  ? "Taranmış belgelerde metin görüntü olarak durduğundan, yazıları tanıyıp düzenlenebilir hâle getiriyoruz. Yazı tipi, boşluk ve düzen gibi bazı ayrıntılarda çıktı ile orijinal arasında farklılıklar oluşabilir. Dönüşümden sonra belgeyi gözden geçirmenizi öneririz."
                  : "In scanned documents the text is stored as an image, so we recognize it and make it editable. Some details such as fonts, spacing and layout may differ between the output and the original. We recommend reviewing the document after conversion."}
              </p>
              <div className="mt-3">
                <ScannedWordNote language={language} pages={scannedWordPages} />
              </div>
              <div className="mt-5 flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  className="rounded-lg border border-white/12 bg-white/5 px-4 py-2 text-sm text-slate-200 hover:bg-white/10"
                  onClick={() => setScannedDialogOpen(false)}
                >
                  {language === "tr" ? "Vazgeç" : "Cancel"}
                </button>
                <button
                  type="button"
                  className="rounded-lg border border-amber-500/35 bg-amber-500/15 px-4 py-2 text-sm font-semibold text-amber-100 hover:bg-amber-500/25"
                  onClick={() => {
                    scannedWordConfirmRef.current = true;
                    setScannedDialogOpen(false);
                    (
                      document.getElementById(
                        "nb-workspace-tool-form",
                      ) as HTMLFormElement | null
                    )?.requestSubmit();
                  }}
                >
                  {language === "tr" ? "Anladım, dönüştür" : "Got it, convert"}
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {toast ? (
          <AppToast
            key={toast.id}
            toast={toast}
            onClose={clearToast}
            closeLabel={language === "tr" ? "Kapat" : "Close"}
          />
        ) : null}

        <ProductTour
          steps={tourSteps}
          open={tourOpen && !demoGateScreen}
          language={language}
          onClose={handleTourClose}
        />

        <DashboardTopNav
          user={user}
          language={language}
          onLanguageChange={(lang) => void handleLanguageChange(lang)}
          plan={
            user?.role !== "ADMIN" ? (userBalance?.plan ?? null) : undefined
          }
          accessToken={accessToken}
          creditBalance={
            user?.role !== "ADMIN"
              ? (userBalance?.creditBalance ?? null)
              : undefined
          }
          creditBalanceLoading={balanceLoading && user?.role !== "ADMIN"}
          creditBalanceFailed={balanceFailed && !userBalance && user?.role !== "ADMIN"}
          onRetryBalance={() => setBalanceRetryNonce((n) => n + 1)}
          dailyPool={user?.role !== "ADMIN" && !isTeamMember ? (userBalance?.daily ?? null) : null}
          monthlyPool={user?.role !== "ADMIN" && !isTeamMember ? (userBalance?.monthly ?? null) : null}
          hasActiveSubscription={userBalance?.hasActiveSubscription}
          limitsizProActive={limitsizProActive}
          onLogoClick={handleDashboardLogoClick}
          onProfile={handleNavProfile}
          onPassword={handleNavPassword}
          onApi={!API_PRODUCT_VISIBLE || (demo && !demo.security.canApiKeys) ? undefined : () => { openWorkspace(); setContentPanel("api"); }}
          onLogout={() => void handleLogout()}
          onUpgradeClick={
            !demo && (isTeamMember || limitsizProActive)
              ? undefined
              : () => setUpgradeModalOpen(true)
          }
          demoChip={
            demo && demoActive ? (
              <DemoNavChip demo={demo} language={language} placement="nav" onUpgrade={() => setUpgradeModalOpen(true)} />
            ) : undefined
          }
          onOpenCreditsPanel={
            user?.role !== "ADMIN" ? openCreditsWorkspaceFromNav : undefined
          }
          showAdminEntry={user?.role === "ADMIN"}
          onOpenAdmin={user?.role === "ADMIN" ? handleGoToAdmin : undefined}
          isTeamMember={isTeamMember}
        />
        {workspaceBanner.enabled ? (
          <div
            className="flex items-center justify-center gap-2.5 border-b border-cyan-500/25 bg-gradient-to-r from-cyan-950/40 via-cyan-900/45 to-cyan-950/40 px-4 py-2.5 text-center text-xs font-medium text-cyan-100/95 md:text-sm"
            role="status"
          >
            <svg
              className="h-4 w-4 shrink-0 text-cyan-300/90"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="9" />
              <path d="M12 11v5" />
              <path d="M12 7.6h.01" />
            </svg>
            <span>{workspaceBanner.text}</span>
          </div>
        ) : null}
        <DashboardSidebar
          active={activeSidebar}
          onSelect={handleSidebarSelect}
          language={language}
          lockedFeatures={lockedFeatures}
          userRole={user?.role}
          enabledToolIds={enabledToolIds}
          resolveToolLabel={resolveToolLabel}
          limitsizProActive={limitsizProActive}
          onAdminClick={user?.role === "ADMIN" ? handleGoToAdmin : undefined}
          accessToken={accessToken}
          onUpgrade={isTeamMember ? undefined : () => setUpgradeModalOpen(true)}
          currentPlan={user?.plan}
          isTeamMember={isTeamMember}
          isManagerMember={user?.teamMemberRole === "MANAGER"}
          onTeamClick={() => setContentPanel("team" as ContentPanel)}
          onOpenAi={(mode) => { void openAiWithOpenPdf(mode); }}
          media={workspaceMedia}
          onMediaChange={changeWorkspaceMedia}
          onOpenPhoto={openPhotoFromMenu}
          photoActiveSlug={photoActiveSlug}
          hiddenAiModes={demoHiddenAiModes}
          onOpenEditor={demoMenu("pdf-duzenle", () => { void openPanelWithOpenPdf("editor"); })}
          onOpenSign={demoMenu("pdf-imzala", () => { void openPanelWithOpenPdf("sign"); })}
          onOpenAnnotate={demoMenu("pdf-yorumla", () => { void openPanelWithOpenPdf("annotate"); })}
          onOpenSnip={demoMenu("pdf-kesit-al", () => { void openPanelWithOpenPdf("snip"); })}
          onOpenCompressImage={demoMenu("gorsel-sikistir", () => openMenuPanel("compress-image"))}
          onOpenResizeImage={demoMenu("gorsel-boyutlandir", () => openMenuPanel("resize-image"))}
          onOpenApplicationPhoto={demoMenu("basvuru-fotografi-hazirla", () => openMenuPanel("application-photo-maker"))}
          onOpenUdf={demoMenu("udf-to-pdf", () => openMenuPanel("udf"))}
          onOpenDocConv={demoMenu("txt-to-pdf", () => openMenuPanel("docconv"))}
          onOpenIdcard={demoMenu("kimlik-karti-tek-sayfa", () => openMenuPanel("idcard"))}
          onOpenTts={demoMenu("pdf-sesli-oku", () => openMenuPanel("tts"))}
          onOpenHeaderFooter={demoMenu("pdf-ust-alt-bilgi", () => openMenuPanel("headerfooter"))}
          onOpenTiff={demoMenu("tiff-to-pdf", () => openMenuPanel("tiff"))}
          onOpenCv={demoMenu("cv-olustur", () => openMenuPanel("cv"))}
          onOpenSearchable={demoMenu("aranabilir-pdf", () => openMenuPanel("searchable"))}
          onOpenLayout={demoMenu("sayfa-duzeni", () => openMenuPanel("layout"))}
          onOpenFormFill={demoMenu("form-doldur", () => openMenuPanel("formfill"))}
          onOpenSignRequest={demoMenu("imza-iste", () => openMenuPanel("signrequest"))}
          onOpenMetadata={demoMenu("ustveri-temizle", () => openMenuPanel("metadata"))}
          onOpenQr={demoMenu("pdf-qr-ekle", () => openMenuPanel("qr"))}
          onOpenDocWriter={demoMenu("yazi-editoru", () => openMenuPanel("docwriter"))}
          onOpenToc={demoMenu("pdf-birlestir-icindekiler", () => openMenuPanel("toc"))}
          onOpenScan={demoMenu("belge-tara", openScannerFromMenu)}
          onScansClick={accessToken ? handleNavScans : undefined}
          contentPanel={contentPanel}
          overlay={narrowShell}
          overlayOpen={toolsPanelOpen}
          onOverlayOpenChange={setToolsPanelOpen}
          collapsed={toolsCollapsed}
          onCollapsedChange={changeToolsCollapsed}
        />
        <div
          className="app-shell__scroll"
          ref={dashboardScrollRef}
          style={{ "--nb-sidebar-offset": narrowShell || toolsCollapsed ? "0px" : "18rem" } as CSSProperties}
        >
        <div
          className={`flex w-full flex-auto shrink-0 flex-col bg-nb-bg pt-14 ${narrowShell ? "" : toolsCollapsed ? "lg:pl-0" : "lg:pl-72"} transition-[padding] duration-200 ease-out pb-2`}
        >
          {/* Duyuru çubuğu: panelden yazılır, kapalıyken hiçbir şey çizilmez */}
          <div className="empty:hidden px-3 pt-3 sm:px-5">
            <PromoStrip language={language} variant="inline" />
          </div>
          {/* Dar pencerede (768–1279px) araç gezgini overlay sidebar'a devredilir —
              iki menü birden görünmesin. */}
          {narrowShell ? null : (
          <DashboardSidebarMobileLauncher
            active={activeSidebar}
            onSelect={handleSidebarSelect}
            language={language}
            lockedFeatures={lockedFeatures}
            userRole={user?.role}
            enabledToolIds={enabledToolIds}
            resolveToolLabel={resolveToolLabel}
            contentPanel={contentPanel}
            aiMode={aiModal}
            onOpenAi={(mode) => { void openAiWithOpenPdf(mode); }}
            media={workspaceMedia}
            onMediaChange={changeWorkspaceMedia}
            onOpenPhoto={openPhotoFromMenu}
            photoActiveSlug={photoActiveSlug}
            hiddenAiModes={demoHiddenAiModes}
          onOpenEditor={demoMenu("pdf-duzenle", () => { void openPanelWithOpenPdf("editor"); })}
          onOpenSign={demoMenu("pdf-imzala", () => { void openPanelWithOpenPdf("sign"); })}
          onOpenAnnotate={demoMenu("pdf-yorumla", () => { void openPanelWithOpenPdf("annotate"); })}
          onOpenSnip={demoMenu("pdf-kesit-al", () => { void openPanelWithOpenPdf("snip"); })}
          onOpenCompressImage={demoMenu("gorsel-sikistir", () => openMenuPanel("compress-image"))}
          onOpenResizeImage={demoMenu("gorsel-boyutlandir", () => openMenuPanel("resize-image"))}
            onOpenApplicationPhoto={demoMenu("basvuru-fotografi-hazirla", () => openMenuPanel("application-photo-maker"))}
          onOpenUdf={demoMenu("udf-to-pdf", () => openMenuPanel("udf"))}
          onOpenDocConv={demoMenu("txt-to-pdf", () => openMenuPanel("docconv"))}
          onOpenIdcard={demoMenu("kimlik-karti-tek-sayfa", () => openMenuPanel("idcard"))}
          onOpenTts={demoMenu("pdf-sesli-oku", () => openMenuPanel("tts"))}
          onOpenHeaderFooter={demoMenu("pdf-ust-alt-bilgi", () => openMenuPanel("headerfooter"))}
          onOpenTiff={demoMenu("tiff-to-pdf", () => openMenuPanel("tiff"))}
          onOpenCv={demoMenu("cv-olustur", () => openMenuPanel("cv"))}
          onOpenSearchable={demoMenu("aranabilir-pdf", () => openMenuPanel("searchable"))}
          onOpenLayout={demoMenu("sayfa-duzeni", () => openMenuPanel("layout"))}
          onOpenFormFill={demoMenu("form-doldur", () => openMenuPanel("formfill"))}
          onOpenSignRequest={demoMenu("imza-iste", () => openMenuPanel("signrequest"))}
          onOpenMetadata={demoMenu("ustveri-temizle", () => openMenuPanel("metadata"))}
          onOpenQr={demoMenu("pdf-qr-ekle", () => openMenuPanel("qr"))}
          onOpenDocWriter={demoMenu("yazi-editoru", () => openMenuPanel("docwriter"))}
          onOpenToc={demoMenu("pdf-birlestir-icindekiler", () => openMenuPanel("toc"))}
          onOpenScan={demoMenu("belge-tara", openScannerFromMenu)}
          onScansClick={accessToken ? handleNavScans : undefined}
          />
          )}
          {/* Belge Tarayıcı — sidebar'dan açılır (her panelde erişilebilir). Lazy:
              chunk yalnız tarayıcı açılınca yüklenir; kapalıyken null render eder. */}
          <Suspense fallback={null}>
            <DocumentScanner
              open={scannerOpen}
              language={language}
              onClose={() => setScannerOpen(false)}
              isPro={aiAllowed}
              isDesktop={!isMobileOrTablet}
              onUpgrade={isTeamMember ? undefined : () => setUpgradeModalOpen(true)}
              onUseInTools={(file, toolId) => void handleScannerPick(file, toolId)}
              accessToken={accessToken}
            />
          </Suspense>
          {demo && demoActive ? (
            <DemoNavChip demo={demo} language={language} placement="bar" onUpgrade={() => setUpgradeModalOpen(true)} />
          ) : null}
          <div className={`mx-auto w-full max-w-5xl px-2 py-2 sm:px-4 sm:py-3 md:px-8 md:py-4 lg:max-w-6xl ${toolsCollapsed && !narrowShell ? "xl:max-w-[1760px]" : contentPanel === "cv" ? "xl:max-w-[1500px] 2xl:max-w-[1700px]" : "xl:max-w-7xl"}`}>
            {demoGateScreen ? null : (<DemoLockFrame
              locked={Boolean(demo && blockedDemoTool(demo, contentPanel, aiModal, selectedFeatureId))}
              overlay={(() => {
                // Demoda kapalı araç: ekranı soluk görünür, üstüne kilit kartı biner (ekranı olmayan araçta tek başına kalır).
                const lockedTool = blockedDemoTool(demo, contentPanel, aiModal, selectedFeatureId);
                if (!demo || !lockedTool) return null;
                const entry = DEMO_TOOL_CATALOG.find((t) => t.id === lockedTool);
                return (
                  <DemoToolLocked
                    overlay
                    demo={demo}
                    language={language}
                    toolName={entry?.[language].name ?? lockedTool}
                    onUpgrade={() => setUpgradeModalOpen(true)}
                  />
                );
              })()}
            >
            {isAuthenticated &&
            contentPanel !== "tool" &&
            contentPanel !== "ai" &&
            !isTeamMember ? (
              <DashboardLifecycleNudge
                language={language}
                accessToken={accessToken}
                isTeamMember={isTeamMember}
                onUpgrade={() => setUpgradeModalOpen(true)}
              />
            ) : null}
            {contentPanel === "ai" && aiModal ? (
              <section className="mx-auto w-full max-w-4xl py-2">
                <Suspense fallback={<PageSkeleton />}>
                  {aiModal === "batch" ? (
                    <AiBatchTool
                      language={language}
                      accessToken={accessToken}
                      onLogin={() => setView("login")}
                      onUpgrade={() => setUpgradeModalOpen(true)}
                      comingSoon={aiComingSoon}
                    />
                  ) : aiModal === "compare" ? (
                    <AiCompareTool
                      language={language}
                      accessToken={accessToken}
                      onLogin={() => setView("login")}
                      onUpgrade={() => setUpgradeModalOpen(true)}
                      comingSoon={aiComingSoon}
                    />
                  ) : aiModal === "contract" ? (
                    <ContractReviewTool
                      language={language}
                      accessToken={accessToken}
                      onLogin={() => setView("login")}
                      onUpgrade={() => setUpgradeModalOpen(true)}
                      comingSoon={aiComingSoon}
                    />
                  ) : aiModal === "photo" ? (
                    <PhotoStudioTool
                      language={language}
                      accessToken={accessToken}
                      onLogin={() => setView("login")}
                      onUpgrade={() => setUpgradeModalOpen(true)}
                      comingSoon={aiComingSoon}
                      isAdmin={aiIsAdmin}
                    />
                  ) : aiModal === "redact" ? (
                    <AiRedactTool
                      language={language}
                      accessToken={accessToken}
                      onLogin={() => setView("login")}
                      onUpgrade={() => setUpgradeModalOpen(true)}
                      comingSoon={aiComingSoon}
                      initialFile={pendingToolFile}
                    />
                  ) : (
                    <AiPdfTool
                      key={aiModal}
                      mode={aiModal}
                      language={language}
                      accessToken={accessToken}
                      onLogin={() => setView("login")}
                      onUpgrade={() => setUpgradeModalOpen(true)}
                      comingSoon={aiComingSoon}
                      isAdmin={aiIsAdmin}
                      initialFile={pendingToolFile}
                    />
                  )}
                </Suspense>
              </section>
            ) : null}

            {contentPanel === "editor" ? (
              <WorkspaceToolShell id="pdf-duzenle" language={language} full>
                <ToolPageContext.Provider value={{ describesTool: true, showBenefitsAnyway: true }}>
                  <Suspense fallback={<PageSkeleton />}>
                    <PdfEditor language={language} accessToken={accessToken} initialFile={pendingToolFile} />
                  </Suspense>
                </ToolPageContext.Provider>
              </WorkspaceToolShell>
            ) : null}

            {contentPanel === "signrequest" ? (
              <WorkspaceToolShell id="imza-iste" language={language}>
                <Suspense fallback={<PageSkeleton />}>
                  <SignatureRequestTool language={language} accessToken={accessToken} initialFile={pendingToolFile} />
                </Suspense>
              </WorkspaceToolShell>
            ) : null}

            {contentPanel === "layout" ? (
              <WorkspaceToolShell id="sayfa-duzeni" language={language}>
                <Suspense fallback={<PageSkeleton />}>
                  <PdfLayoutTool language={language} accessToken={accessToken} initialFile={pendingToolFile} />
                </Suspense>
              </WorkspaceToolShell>
            ) : null}

            {contentPanel === "toc" ? (
              <WorkspaceToolShell id="pdf-birlestir-icindekiler" language={language} full>
                <ToolPageContext.Provider value={{ describesTool: true, showBenefitsAnyway: true }}>
                  <Suspense fallback={<PageSkeleton />}>
                    <PdfMergeTocTool language={language} accessToken={accessToken} initialFile={pendingToolFile} isSignedIn={isAuthenticated} />
                  </Suspense>
                </ToolPageContext.Provider>
              </WorkspaceToolShell>
            ) : null}

            {contentPanel === "docwriter" ? (
              <WorkspaceToolShell id="yazi-editoru" language={language} full>
                <Suspense fallback={<PageSkeleton />}>
                  <DocWriterTool language={language} accessToken={accessToken} isSignedIn={isAuthenticated} />
                </Suspense>
              </WorkspaceToolShell>
            ) : null}

            {contentPanel === "qr" ? (
              <WorkspaceToolShell id="pdf-qr-ekle" language={language} full>
                <Suspense fallback={<PageSkeleton />}>
                  <PdfQrTool language={language} accessToken={accessToken} initialFile={pendingToolFile} isSignedIn={isAuthenticated} />
                </Suspense>
              </WorkspaceToolShell>
            ) : null}

            {contentPanel === "metadata" ? (
              <WorkspaceToolShell id="ustveri-temizle" language={language}>
                <Suspense fallback={<PageSkeleton />}>
                  <PdfMetadataTool language={language} accessToken={accessToken} initialFile={pendingToolFile} isSignedIn={isAuthenticated} />
                </Suspense>
              </WorkspaceToolShell>
            ) : null}

            {contentPanel === "formfill" ? (
              <WorkspaceToolShell id="form-doldur" language={language}>
                <Suspense fallback={<PageSkeleton />}>
                  <PdfFormFill language={language} accessToken={accessToken} initialFile={pendingToolFile} isSignedIn={isAuthenticated} />
                </Suspense>
              </WorkspaceToolShell>
            ) : null}

            {contentPanel === "sign" ? (
              <WorkspaceToolShell id="pdf-imzala" language={language}>
                <Suspense fallback={<PageSkeleton />}>
                  <PdfSign language={language} accessToken={accessToken} initialFile={pendingToolFile} />
                </Suspense>
              </WorkspaceToolShell>
            ) : null}

            {contentPanel === "annotate" ? (
              <WorkspaceToolShell id="pdf-yorumla" language={language}>
                <Suspense fallback={<PageSkeleton />}>
                  <PdfAnnotate language={language} accessToken={accessToken} initialFile={pendingToolFile} />
                </Suspense>
              </WorkspaceToolShell>
            ) : null}

            {contentPanel === "compress-image" ? (
              <WorkspaceToolShell id="gorsel-sikistir" language={language}>
                <Suspense fallback={<PageSkeleton />}>
                  <ImageCompressTool language={language} />
                </Suspense>
              </WorkspaceToolShell>
            ) : null}

            {contentPanel === "snip" ? (
              <WorkspaceToolShell id="pdf-kesit-al" language={language} wide>
                <Suspense fallback={<PageSkeleton />}>
                  <PdfSnipTool language={language} initialFile={pendingToolFile} />
                </Suspense>
              </WorkspaceToolShell>
            ) : null}

            {contentPanel === "resize-image" ? (
              <WorkspaceToolShell id="gorsel-boyutlandir" language={language}>
                <Suspense fallback={<PageSkeleton />}>
                  <ImageResizeTool language={language} />
                </Suspense>
              </WorkspaceToolShell>
            ) : null}

            {contentPanel === "photo-tool" ? (
              <WorkspaceToolShell id={photoSlug} language={language} wide>
                {isVideoHostSlug(photoSlug)
                  ? <VideoToolHost slug={photoSlug} language={language} fallback={<PageSkeleton />} />
                  : <PhotoToolHost slug={photoSlug} language={language} fallback={<PageSkeleton />} />}
              </WorkspaceToolShell>
            ) : null}

            {contentPanel === "application-photo-maker" ? (
              <WorkspaceToolShell id="basvuru-fotografi-hazirla" language={language} wide>
                <Suspense fallback={<PageSkeleton />}>
                  <ApplicationPhotoTool language={language} />
                </Suspense>
              </WorkspaceToolShell>
            ) : null}

            {/* CV Oluştur — canlı önizlemeli CV hazırlayıcı (üyelik ister, cihazda çalışır). */}
            {contentPanel === "cv" ? (
              <section className={`mx-auto w-full py-2 ${toolsCollapsed ? "max-w-[1760px]" : "max-w-[1500px]"}`}>
                <Suspense fallback={<PageSkeleton />}>
                  <CvMakerTool language={language} accessToken={accessToken} onLogin={() => setView("login")} onRegister={() => setView("register")} onUpgrade={() => setUpgradeModalOpen(true)} isAdmin={aiIsAdmin} aiComingSoon={aiComingSoon} />
                </Suspense>
              </section>
            ) : null}

            {/* UDF'den PDF'e — panel içi karşılığı (UYAP belgesi, cihazda çevrilir). */}
            {contentPanel === "tiff" ? (
              <WorkspaceToolShell id="tiff-to-pdf" language={language}>
                <Suspense fallback={<PageSkeleton />}>
                  <TiffToPdfTool language={language} />
                </Suspense>
              </WorkspaceToolShell>
            ) : null}

            {contentPanel === "headerfooter" ? (
              <WorkspaceToolShell id="pdf-ust-alt-bilgi" language={language}>
                <Suspense fallback={<PageSkeleton />}>
                  <PdfHeaderFooterTool language={language} />
                </Suspense>
              </WorkspaceToolShell>
            ) : null}

            {contentPanel === "tts" ? (
              <WorkspaceToolShell id="pdf-sesli-oku" language={language}>
                <Suspense fallback={<PageSkeleton />}>
                  <TtsReadTool language={language} />
                </Suspense>
              </WorkspaceToolShell>
            ) : null}

            {contentPanel === "idcard" ? (
              <WorkspaceToolShell id="kimlik-karti-tek-sayfa" language={language}>
                <Suspense fallback={<PageSkeleton />}>
                  <IdCardSheetTool language={language} />
                </Suspense>
              </WorkspaceToolShell>
            ) : null}

            {contentPanel === "docconv" ? (
              <WorkspaceToolShell id={docTab} language={language}>
                <Suspense fallback={<PageSkeleton />}>
                  <DocHub language={language} mode={docTab as DocMode} onMode={openFamilyTab} />
                </Suspense>
              </WorkspaceToolShell>
            ) : null}

            {contentPanel === "udf" ? (
              <WorkspaceToolShell id={udfTab} language={language}>
                <Suspense fallback={<PageSkeleton />}>
                  <UdfHub language={language} mode={udfTab as UdfHubMode} onMode={openFamilyTab} />
                </Suspense>
              </WorkspaceToolShell>
            ) : null}

            {/* Aranabilir PDF / Taranmış PDF'ten Metne (OCR) — panel içi karşılığı. */}
            {contentPanel === "searchable" ? (
              <WorkspaceToolShell id="aranabilir-pdf" language={language}>
                <Suspense fallback={<PageSkeleton />}>
                  <SearchablePdfTool
                    language={language}
                    isSignedIn={isAuthenticated}
                    onUpgrade={() => setView("register")}
                    onLogin={() => setView("login")}
                    initialFile={pendingToolFile}
                  />
                </Suspense>
              </WorkspaceToolShell>
            ) : null}

            {/* Belge Tarayıcı — panel içi karşılığı (harici SEO sayfası yerine). */}
            {contentPanel === "scanner" ? (
              <section className="mx-auto w-full max-w-4xl py-2">
                <DocumentScannerLaunch
                  language={language}
                  isPro={aiAllowed}
                  isDesktop={!isMobileOrTablet}
                  onUpgrade={() => setUpgradeModalOpen(true)}
                  onUseInTools={(file, toolId) => void handleScannerPick(file, toolId)}
                  accessToken={accessToken}
                />
              </section>
            ) : null}

            {API_PRODUCT_VISIBLE && contentPanel === "api" ? (
              <ApiKeysPanel
                language={language}
                accessToken={accessToken}
                hasApiAccess={
                  user?.role === "ADMIN" ||
                  userBalance?.isAdmin === true ||
                  ["PRO", "BUSINESS"].includes(userBalance?.plan ?? "")
                }
                onUpgrade={
                  isTeamMember ? undefined : () => setUpgradeModalOpen(true)
                }
              />
            ) : null}

            {contentPanel === "subscription" ? (
              <section className="subscription-card space-y-4">
                <h1 className="text-xl font-semibold tracking-tight text-nb-text">
                  {language === "tr" ? "Abonelik ve krediler" : "Subscription & credits"}
                </h1>
                <QuotaWidget
                  language={language}
                  accessToken={accessToken}
                  onUpgrade={
                    isTeamMember ? undefined : () => setUpgradeModalOpen(true)
                  }
                  isTeamMember={isTeamMember}
                />
                {aiAllowed ? (
                  <AiUsageBreakdown language={language} accessToken={accessToken} />
                ) : null}
              </section>
            ) : null}

            {contentPanel === "team" && accessToken ? (
              <Suspense fallback={<PageSkeleton />}>
                <TeamDashboardLazy
                  language={language}
                  accessToken={accessToken}
                  isOwner={!user?.isTeamMember}
                  canPurchase={teamPurchaseRole(user) !== "employee"}
                  currentUserId={user?.id}
                />
              </Suspense>
            ) : null}

            {contentPanel === "pricing" && demo && !demo.payments.open ? (
              <DemoContactDialog demo={demo} language={language} onClose={() => setContentPanel("subscription")} />
            ) : contentPanel === "pricing" &&
            accessToken &&
            user &&
            !isTeamMember ? (
              <Suspense fallback={<ModalSkeleton />}>
                <PlanUpgradeModal
                  open={true}
                  onClose={() => setContentPanel("subscription")}
                  language={language}
                  accessToken={accessToken}
                  user={demo ? { ...user, plan: "FREE" as const } : user}
                  updateProfile={updateProfile}
                  showToast={showToast}
                  onOpenTerms={() => openLegalPage("terms")}
                  onOpenKvkk={() => openLegalPage("kvkk")}
                  onBeforeExternalCheckout={persistNbResumeSnapshot}
                />
              </Suspense>
            ) : null}

            {contentPanel === "profile" ? (
              <UserProfilePanel
                user={user}
                language={language}
                accessToken={accessToken}
                overrideExpiresAt={userBalance?.overrideExpiresAt ?? null}
                basePlan={userBalance?.basePlan ?? null}
                updateProfile={updateProfile}
                showToast={showToast}
                onOpenChangePassword={() => setChangePasswordModalOpen(true)}
                setInitialPassword={setInitialPassword}
                subscriptionExpiry={userBalance?.subscriptionExpiry ?? null}
                subscriptionStartedAt={
                  userBalance?.subscriptionStartedAt ?? null
                }
                onSubscriptionCancelled={() => {
                  void refreshSubscriptionState();
                  void refreshSession();
                }}
                onLogout={handleAccountDeleted}
                onRenew={() => setUpgradeModalOpen(true)}
              />
            ) : null}

            {contentPanel === "scans" ? (
              <section className="mx-auto w-full max-w-3xl">
                <div className="mb-3 sm:mb-4">
                  <h1 className="text-lg font-bold text-nb-heading sm:text-xl">
                    {language === "tr" ? "Taramalarım" : "My scans"}
                  </h1>
                  <p className="mt-1 text-[13px] leading-relaxed text-slate-400">
                    {language === "tr"
                      ? "Telefonda belge tara → «Hesabıma kaydet» → burada indir, paylaş veya bir PDF aracında aç."
                      : "Scan on your phone → «Save to my account» → download, share, or open in a PDF tool here."}
                  </p>
                </div>
                <Suspense fallback={<PageSkeleton />}>
                  <DashboardScannedDocs
                    language={language}
                    accessToken={accessToken}
                    onPickTool={(file, toolId) => void handleScannerPick(file, toolId)}
                    lockedFeatures={lockedFeatures}
                  />
                </Suspense>
              </section>
            ) : null}

            {contentPanel === "tool" ? (
              <>
                {/* İŞ BİTTİ EKRANI — tüm araçlarda ortak (PDF Kırp referans).
                    Yeni araç eklenirse sonuç için yine ToolResultPanel kullanın. */}
                {resultReady ? (
                  <section className="workspace-card relative overflow-x-hidden">
                    <ToolResultPanel
                      blob={resultReady.blob}
                      filename={resultReady.filename}
                      language={language}
                      /* Puanlama, işin bittiği bu anda sorulur. Araç kimliği
                         SEO slug'ıyla aynı olmalı (yıldızlar o sayfada çıkacak). */
                      ratingToolSlug={
                        resultReady.toolId ? toolSlugForFeature(resultReady.toolId) : undefined
                      }
                      processedOnDevice={!!resultReady.onDevice}
                      subtitle={compressResultSubtitle}
                      onClose={() => setMergeShareReady(null)}
                    >
                      {resultReady.ocrCapped ? (
                        <PlanLimitNotice
                          language={language}
                          source="ocr_pages_excel"
                          className="mx-auto mt-4 max-w-xl"
                          text={pageCapSentence({ table: OCR_PAGE_LIMITS, tier: planTier, language, total: 0, done: true })}
                        />
                      ) : null}
                    </ToolResultPanel>
                  </section>
                ) : null}
                <section
                  ref={mergeStageRef}
                  className={`workspace-card relative overflow-x-hidden${resultReady ? " hidden" : ""}${mergeStaged ? " nbs" : ""}`}
                >
                  <div className="workspace-card__header">
                    <div>
                      <ToolHeadline id={selectedFeature.id} title={selectedFeature.title} language={language} />
                      {/* Kalıcı puan satırı — işi biten kişiye bir kez sorulan
                          soruya EK olarak, fikrini değiştirmek isteyenin geri
                          dönebileceği yer. */}
                      <ToolScore
                        slug={toolSlugForFeature(selectedFeature.id)}
                        language={language}
                        className="nbs-hide mt-2.5"
                      />
                      <h2 className="nbs-hide mt-2 text-base font-normal leading-relaxed text-nb-muted md:text-lg">
                        {selectedFeature.description}
                      </h2>
                    </div>
                  </div>

                  {/* Nasıl çalışır? — her araçta aynı yerde, formun hemen üstünde. */}
                  {!/-kaydi$/.test(toolSlugForFeature(selectedFeature.id)) && (
                    <ToolHowTo slug={toolSlugForFeature(selectedFeature.id)} language={language} className="mb-5" />
                  )}

                  <div className="relative min-h-[180px] md:min-h-[220px] xl:min-h-[260px]">
                    <div
                      className={
                        !selectedFeatureAllowed && !demoLockShown
                          ? "pointer-events-none blur-[3px] transition-[filter] duration-200"
                          : undefined
                      }
                    >
                      {/* GÜNLÜK HAK — işe BAŞLAMADAN önce görünür.
                          Kullanıcı hakkının bittiğini işi yarıda kesildiğinde
                          öğreniyordu; sayaç önceden görünürse yükseltmeyi
                          planlayabiliyor. */}
                      {/* Cihazda çalışan araçlar günlük hakka SAYILMAZ (bkz. runClientPdfTool);
                          "0/3 kullanıldı" göstermek yanıltıcıydı ve Fotoğraf Sıkıştır/Boyutlandır
                          ile tutarsızdı. */}
                      {userBalance && !isWorkspaceClientTool(selectedFeature.id) && (
                        <QuotaMeter
                          language={language}
                          used={userBalance.daily?.used ?? 0}
                          limit={userBalance.daily?.limit ?? null}
                          resetAt={userBalance.daily?.resetAt ?? null}
                          monthly={userBalance.monthly ?? null}
                          onUpgrade={() => setContentPanel("pricing")}
                          className={`mb-4${mergeStaged && (userBalance?.daily?.limit == null || (userBalance.daily.limit - userBalance.daily.used) >= 2) ? " nbs-hide" : ""}`}
                        />
                      )}
                      <form
                        key={workspaceSlateNonce}
                        id="nb-workspace-tool-form"
                        className="tool-form"
                        onSubmit={submitCurrentFeature}
                      >
                        {selectedFeature.id === "html-to-pdf" ? (
                          <div className="field field--full">
                            <span>
                              {language === "tr" ? "Ne PDF olacak?" : "What should become a PDF?"}
                            </span>
                            <div className="mb-2">
                              <DropMenu
                                value={htmlToPdfMode}
                                onChange={(v) => setHtmlToPdfMode(v)}
                                options={[
                                  { id: "url", text: language === "tr" ? "Bir web sayfası" : "A web page", hint: language === "tr" ? "Adresini yapıştırırsınız" : "You paste its address" },
                                  { id: "html", text: language === "tr" ? "Sayfa kodu" : "Page code", hint: language === "tr" ? "HTML kodunu yapıştırırsınız" : "You paste HTML code" },
                                ]}
                              />
                            </div>
                            {htmlToPdfMode === "url" ? (
                              <input
                                type="url"
                                className="w-full"
                                value={htmlToPdfUrl}
                                onChange={(e) =>
                                  setHtmlToPdfUrl(e.target.value)
                                }
                                placeholder="https://"
                              />
                            ) : (
                              <textarea
                                className="min-h-[140px] w-full font-mono text-sm"
                                value={htmlToPdfRaw}
                                onChange={(e) =>
                                  setHtmlToPdfRaw(e.target.value)
                                }
                              />
                            )}
                            <span className="field-hint">
                              {language === "tr"
                                ? "Sayfa sunucumuzda açılıp PDF'e çevrilir."
                                : "The page is opened on our server and turned into a PDF."}
                            </span>
                          </div>
                        ) : null}

                        {isAuthenticated &&
                          toolNeedsUpload &&
                          BATCHABLE_TOOLS.has(selectedFeature.id) &&
                          !selectedFeature.multiple && (
                            <div className="field">
                              <span className="text-xs text-gray-400 font-medium">
                                {language === "tr"
                                  ? "Toplu işlem (isteğe bağlı)"
                                  : "Batch processing (optional)"}
                              </span>
                              {canUseBatch ? (
                                <BatchFileUpload
                                  files={batchFiles}
                                  onChange={setBatchFiles}
                                  accept={selectedFeature.accept || "*"}
                                  maxFiles={batchMaxFiles}
                                  language={language}
                                  disabled={submitting}
                                  maxFileBytes={
                                    currentFileLimitMB() >= 999999
                                      ? Infinity
                                      : currentFileLimitMB() * 1024 * 1024
                                  }
                                  onRejectedType={(names) => {
                                    const label = allowedExtensionsLabel(
                                      allowedExtensionsFromAccept(
                                        selectedFeature.accept,
                                      ),
                                    );
                                    showToast(
                                      "error",
                                      language === "tr"
                                        ? "Geçersiz dosya türü"
                                        : "Invalid file type",
                                      language === "tr"
                                        ? `Bu araç yalnızca ${label} dosyalarını kabul eder. Eklenmeyen: ${names.join(", ")}`
                                        : `This tool only accepts ${label} files. Not added: ${names.join(", ")}`,
                                    );
                                  }}
                                  onOversized={(names) => {
                                    const limitMB = currentFileLimitMB();
                                    showToast(
                                      "error",
                                      language === "tr"
                                        ? "Dosya çok büyük"
                                        : "File too large",
                                      language === "tr"
                                        ? `Planınızda dosya başına en fazla ${limitMB} MB yüklenebilir. Eklenmeyen dosya(lar): ${names.join(", ")}`
                                        : `Your plan allows files of up to ${limitMB} MB each. Not added: ${names.join(", ")}`,
                                    );
                                  }}
                                />
                              ) : (
                                <p className="text-xs text-amber-400 rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-2">
                                  {language === "tr"
                                    ? "🔒 Toplu işlem Plus ve üzeri planlarda kullanılabilir."
                                    : "🔒 Batch processing is available on Plus and higher plans."}{" "}
                                  <button
                                    type="button"
                                    className="underline font-medium"
                                    onClick={() => setUpgradeModalOpen(true)}
                                  >
                                    {language === "tr"
                                      ? "Planını Yükselt"
                                      : "Upgrade Plan"}
                                  </button>
                                </p>
                              )}
                            </div>
                          )}

                        {mergeStaged && uploads.length > 0 ? (
                          <div className="field--full nbs-bar nbs-bar--wide">
                            <div className="nbs-bar__text">
                              <p className="nbs-bar__name">{uploads.length === 1 ? uploads[0].file.name : `${uploads.length} ${language === "tr" ? "dosya" : "files"}`}</p>
                              <p className="nbs-bar__meta">
                                {uploads.length === 1 ? "" : language === "tr" ? "Toplam " : "Total "}{formatFileSize(uploads.reduce((sum, u) => sum + u.file.size, 0))}
                              </p>
                            </div>
                            <FilePickButton accept={selectedFeature.accept || "*"} multiple={Boolean(selectedFeature.multiple)} disabled={submitting} onFiles={(picked) => { void handleNewFiles(picked); }} icon={<StageAdd />}>
                              {selectedFeature.multiple ? (language === "tr" ? "Dosya ekle" : "Add files") : (language === "tr" ? "Dosyayı değiştir" : "Change file")}
                            </FilePickButton>
                            <Button variant="danger" size="sm" icon={<StageTrash />} disabled={submitting} onClick={clearAllUploads}>
                              {language === "tr" ? "Tümünü sil" : "Clear all"}
                            </Button>
                          </div>
                        ) : toolNeedsUpload ? (
                          /* Yükleme ekranı artık TÜM araçlarda ortak (ToolUploadPanel): aracın
                             rengi, ikonu, ne yaptığı ve nerede çalıştığı aynı düzende gösterilir.
                             Burada eskiden küçük bir "Dosya Seç" kutusu vardı; ana sayfadaki
                             ücretsiz araçlar ise geniş renkli bir alan çiziyordu — aynı ürün iki
                             ayrı yükleme dili konuşuyordu. */
                          <div className="field field--full">
                            <ToolUploadPanel
                              toolId={selectedFeature.id}
                              language={language}
                              accept={selectedFeature.accept || "*"}
                              multiple={Boolean(selectedFeature.multiple)}
                              limitMB={currentFileLimitMB()}
                              disabled={submitting}
                              busy={submitting}
                              compact={uploads.length > 0}
                              onFiles={(picked: File[]) => { void handleNewFiles(picked); }}
                            />
                          </div>
                        ) : null}

                        {/* Araç ayarları dosya yüklendikten sonra görünür (dosya istemeyen araçlar hariç). */}
                        {!toolNeedsUpload || uploads.length > 0 ? (
                          <>
                        {selectedFeature.id === "split" ? (
                          <>
                            {!["every", "size", "outline"].includes(splitMode) ? (
                              <>
                            {/* Sağ sütun satır 1: Sayfa numaraları */}
                            <label className="field">
                              <span>{W.pagesLabel}</span>
                              <input
                                type="text"
                                value={pagesText}
                                disabled={splitInputDisabled}
                                onKeyDown={(event) => {
                                  const allowedKeys = [
                                    "Backspace",
                                    "Delete",
                                    "ArrowLeft",
                                    "ArrowRight",
                                    "Tab",
                                    ",",
                                    "-",
                                    " ",
                                    "Home",
                                    "End",
                                  ];
                                  if (allowedKeys.includes(event.key)) {
                                    return;
                                  }
                                  if (!/^\d$/.test(event.key)) {
                                    event.preventDefault();
                                  }
                                }}
                                onChange={(event) => {
                                  const sanitized = event.target.value.replace(
                                    /[^\d,\-\s]/g,
                                    "",
                                  );
                                  setPagesText(sanitized);
                                  const fmt = validatePagesFormat(
                                    sanitized,
                                    language,
                                  );
                                  const maxP = uploads[0]?.pageCount ?? null;
                                  let over = validatePagesMax(
                                    sanitized,
                                    maxP,
                                    language,
                                  );
                                  if (
                                    !fmt &&
                                    !over &&
                                    Boolean(uploads[0]?.encrypted) &&
                                    maxP === null &&
                                    sanitized.trim()
                                  ) {
                                    over = W.validationPagesNeedPassword;
                                  }
                                  setPagesError(fmt || over);
                                }}
                                placeholder={W.pagesPlaceholder}
                              />
                              {pagesError ? (
                                <span className="field-error">{pagesError}</span>
                              ) : null}
                            </label>

                            {/* Sol sütun satır 2: görsel seçici (PDF yüklüyse) */}
                            {uploads[0]?.file.type === "application/pdf" &&
                            (uploads[0].pageCount ?? 0) > 0 ? (
                              <div className="field">
                                <button
                                  type="button"
                                  className="primary-action w-full sm:w-auto"
                                  style={{
                                    background: "rgba(255,255,255,0.07)",
                                    boxShadow: "0 0 0 1px rgba(255,255,255,0.12) inset",
                                    filter: "none",
                                    color: "var(--nb-muted)",
                                  }}
                                  onClick={() => {
                                    setPageVisualMode("split");
                                    setPageVisualModalOpen(true);
                                  }}
                                >
                                  {W.splitPickerOpen}
                                </button>
                                <span className="field-hint">
                                  {language === "tr"
                                    ? "Görsel ızgarada sayfa seçin; metin alanı ile eşzamanlıdır."
                                    : "Pick pages in the grid; the text field updates with your selection."}
                                </span>
                              </div>
                            ) : null}

                              </>
                            ) : null}

                            {/* Ayırma modu — diğer araçlar gibi doğal grid akışı.
                                NOT: col-span-2 / col-start KULLANMA — tek sütunlu grid'de
                                bunlar gizli bir 2. sütun yaratıp tüm formu bozuyordu. */}
                            <div className="field">
                              <span>{W.splitModeLabel}</span>
                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  onClick={() => setSplitMode("single")}
                                  aria-pressed={splitMode === "single"}
                                  className={[
                                    "flex items-center justify-center gap-2 rounded-full border px-4 py-2.5 text-[13px] font-semibold transition-all duration-150",
                                    splitMode === "single"
                                      ? "border-nb-primary/70 bg-nb-primary/25 text-white shadow-[0_0_0_1px_rgba(34,211,238,0.32)]"
                                      : "border-white/15 bg-white/[0.05] text-slate-200 hover:border-white/30 hover:bg-white/[0.09] hover:text-white",
                                  ].join(" ")}
                                >
                                  <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                                    <polyline points="14 2 14 8 20 8" />
                                    <line x1="8" y1="13" x2="16" y2="13" />
                                    <line x1="8" y1="17" x2="12" y2="17" />
                                  </svg>
                                  <span className="truncate">{W.splitModeSingle}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setSplitMode("separate")}
                                  aria-pressed={splitMode === "separate"}
                                  className={[
                                    "flex items-center justify-center gap-2 rounded-full border px-4 py-2.5 text-[13px] font-semibold transition-all duration-150",
                                    splitMode === "separate"
                                      ? "border-nb-primary/70 bg-nb-primary/25 text-white shadow-[0_0_0_1px_rgba(34,211,238,0.32)]"
                                      : "border-white/15 bg-white/[0.05] text-slate-200 hover:border-white/30 hover:bg-white/[0.09] hover:text-white",
                                  ].join(" ")}
                                >
                                  <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <rect x="9" y="9" width="13" height="13" rx="2" />
                                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                                  </svg>
                                  <span className="truncate">{W.splitModeSeparate}</span>
                                </button>
                                {(
                                  [
                                    ["every", language === "tr" ? "Eşit parçalara (sayfa sayısıyla)" : "Equal parts (by page count)"],
                                    ["size", language === "tr" ? "Boyuta göre (MB)" : "By size (MB)"],
                                    ["outline", language === "tr" ? "Yer imine göre" : "By bookmarks"],
                                  ] as const
                                ).map(([kip, etiket]) => (
                                  <button
                                    key={kip}
                                    type="button"
                                    onClick={() => setSplitMode(kip)}
                                    aria-pressed={splitMode === kip}
                                    className={[
                                      "flex items-center justify-center gap-2 rounded-full border px-4 py-2.5 text-[13px] font-semibold transition-all duration-150",
                                      splitMode === kip
                                        ? "border-nb-primary/70 bg-nb-primary/25 text-white shadow-[0_0_0_1px_rgba(34,211,238,0.32)]"
                                        : "border-white/15 bg-white/[0.05] text-slate-200 hover:border-white/30 hover:bg-white/[0.09] hover:text-white",
                                    ].join(" ")}
                                  >
                                    <span className="truncate">{etiket}</span>
                                  </button>
                                ))}
                              </div>
                              <span className="field-hint">
                                {splitModeDescription}
                              </span>
                              {splitMode === "every" ? (
                                <label className="field">
                                  <span>{language === "tr" ? "Her dosyada kaç sayfa olsun?" : "How many pages per file?"}</span>
                                  <input
                                    type="number"
                                    min={1}
                                    value={splitEveryN}
                                    onChange={(e) => setSplitEveryN(e.target.value)}
                                  />
                                </label>
                              ) : null}
                              {splitMode === "size" ? (
                                <label className="field">
                                  <span>{language === "tr" ? "En çok kaç MB olsun" : "Maximum size per file (MB)"}</span>
                                  <input
                                    type="number"
                                    min={0.1}
                                    step={0.1}
                                    value={splitMaxMb}
                                    onChange={(e) => setSplitMaxMb(e.target.value)}
                                  />
                                </label>
                              ) : null}
                            </div>
                          </>
                        ) : null}

                        {selectedFeature.id === "delete-pages" ? (
                          <>
                            <label className="field">
                              <span>
                                {language === "tr"
                                  ? "Silinecek sayfalar"
                                  : "Pages to remove"}
                              </span>
                              <input
                                type="text"
                                value={deletePagesText}
                                disabled={splitInputDisabled}
                                onChange={(event) => {
                                  const v = event.target.value.replace(
                                    /[^\d,\-\s]/g,
                                    "",
                                  );
                                  setDeletePagesText(v);
                                  const fmt = validatePagesFormat(v, language);
                                  const maxP = uploads[0]?.pageCount ?? null;
                                  let combined =
                                    fmt || validatePagesMax(v, maxP, language);
                                  if (!combined && maxP && v.trim()) {
                                    const exp = expandPagesString(
                                      v,
                                      maxP,
                                      language,
                                    );
                                    if (exp !== null && exp.length >= maxP) {
                                      combined =
                                        PDF_DELETE_LEAVE_AT_LEAST_ONE_MSG;
                                    }
                                  }
                                  setDeletePagesError(combined);
                                }}
                                placeholder={W.pagesPlaceholder}
                              />
                              {deletePagesError ? (
                                <span className="field-error">
                                  {deletePagesError}
                                </span>
                              ) : null}
                            </label>
                            {uploads[0]?.file.type === "application/pdf" &&
                            (uploads[0].pageCount ?? 0) > 0 ? (
                              <div className="field">
                                <button
                                  type="button"
                                  className="primary-action w-full sm:w-auto"
                                  onClick={() => {
                                    setPageVisualMode("delete");
                                    setPageVisualModalOpen(true);
                                  }}
                                >
                                  {W.splitPickerOpen}
                                </button>
                              </div>
                            ) : null}
                          </>
                        ) : null}

                        {selectedFeature.id === "rotate-pdf" ? (
                          <div className="field">
                            <p className="field-hint mb-3 text-sm text-nb-muted">
                              {language === "tr"
                                ? "PDF'i yükleyin, ardından sayfaları görsel modda döndürün."
                                : "Upload your PDF, then rotate pages in visual mode."}
                            </p>
                            {uploads[0]?.file.type === "application/pdf" &&
                            (uploads[0].pageCount ?? 0) > 0 ? (
                              <button
                                type="button"
                                className="primary-action w-full sm:w-auto"
                                onClick={() => {
                                  setPageVisualMode("rotate");
                                  setPageVisualModalOpen(true);
                                }}
                              >
                                {language === "tr"
                                  ? "Sayfaları Döndür"
                                  : "Rotate Pages"}
                              </button>
                            ) : null}
                            {Object.keys(rotatePageRotations).length > 0 ? (
                              <p className="mt-2 text-xs text-cyan-400">
                                {language === "tr"
                                  ? `${Object.keys(rotatePageRotations).length} sayfa döndürme seçildi`
                                  : `${Object.keys(rotatePageRotations).length} page rotation(s) selected`}
                              </p>
                            ) : null}
                          </div>
                        ) : null}

                        {selectedFeature.id === "organize-pdf" &&
                        uploads[0]?.file.type === "application/pdf" &&
                        (uploads[0]?.pageCount ?? 0) > 0 ? (
                          <div className="field">
                            <button
                              type="button"
                              className="primary-action w-full sm:w-auto"
                              onClick={() => {
                                setPageVisualMode("organize");
                                setPageVisualModalOpen(true);
                              }}
                            >
                              {W.splitPickerOpen}
                            </button>
                            {organizePageOrder.length > 0 ? (
                              <span className="field-hint">
                                {language === "tr"
                                  ? `${organizePageOrder.length} sayfa sıralandı: ${organizePageOrder.slice(0, 8).join(", ")}${organizePageOrder.length > 8 ? "…" : ""}`
                                  : `${organizePageOrder.length} pages ordered: ${organizePageOrder.slice(0, 8).join(", ")}${organizePageOrder.length > 8 ? "…" : ""}`}
                              </span>
                            ) : (
                              <span className="field-hint">
                                {language === "tr"
                                  ? "Sayfaları sürükleyerek yeniden sıralayın."
                                  : "Drag pages to reorder them."}
                              </span>
                            )}
                          </div>
                        ) : null}

                        {showUnlockPasswordField ? (
                          <label className="field">
                            <span>
                              {language === "tr"
                                ? "Mevcut PDF parolası"
                                : "Current PDF password"}
                            </span>
                            <input
                              type="password"
                              value={unlockOpenPassword}
                              onChange={(event) =>
                                setUnlockOpenPassword(event.target.value)
                              }
                              placeholder={
                                language === "tr"
                                  ? "Belgeyi açan parola"
                                  : "Password that opens the file"
                              }
                            />
                          </label>
                        ) : null}

                        {selectedFeature.id === "watermark" ? (
                          <>
                            <div className="field">
                              <span>
                                {language === "tr"
                                  ? "Logo / görsel (isteğe bağlı)"
                                  : "Logo / image (optional)"}
                              </span>
                              {/* Tarayıcının kendi dosya düğmesi sayfa diline uymaz ("Choose File"): gizlenip kendi düğmemiz gösterilir. */}
                              <label className="flex cursor-pointer flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 transition hover:bg-white/[0.06] focus-within:ring-2 focus-within:ring-cyan-400/40">
                                <input
                                  type="file"
                                  accept="image/png,image/jpeg,image/webp"
                                  className="sr-only"
                                  onChange={(e) => {
                                    const f = e.target.files?.[0] ?? null;
                                    setWatermarkImage(
                                      f && f.size <= 5 * 1024 * 1024 ? f : null,
                                    );
                                  }}
                                />
                                <span className="rounded-lg border border-white/15 bg-white/10 px-3 py-1.5">
                                  {language === "tr" ? "Görsel seç" : "Choose image"}
                                </span>
                                <span className="min-w-0 break-all">
                                  {watermarkImage?.name ??
                                    (language === "tr" ? "Seçilmedi" : "None selected")}
                                </span>
                              </label>
                              <span className="field-hint">
                                {language === "tr"
                                  ? "Logonuzu seçerseniz sayfalara yazı yerine logonuz basılır (PNG, JPG veya WebP, en fazla 5 MB). Arkası boş (şeffaf) logolar öyle kalır."
                                  : "If you choose an image, it is used as the watermark instead of the text (PNG, JPG or WebP, up to 5 MB). Transparent PNGs keep their transparency. Angle, size, opacity and page range apply to the image too."}
                              </span>
                              {watermarkImage ? (
                                <>
                                  <DropMenu
                                value={watermarkPosition}
                                onChange={setWatermarkPosition}
                                options={[
                                  { id: "center", text: language === "tr" ? "Tam orta" : "Centre", visual: <PosIcon pos="mc" /> },
                                  { id: "top-left", text: language === "tr" ? "Sol üst köşe" : "Top left", visual: <PosIcon pos="tl" /> },
                                  { id: "top-right", text: language === "tr" ? "Sağ üst köşe" : "Top right", visual: <PosIcon pos="tr" /> },
                                  { id: "bottom-left", text: language === "tr" ? "Sol alt köşe" : "Bottom left", visual: <PosIcon pos="bl" /> },
                                  { id: "bottom-right", text: language === "tr" ? "Sağ alt köşe" : "Bottom right", visual: <PosIcon pos="br" /> },
                                ]}
                              />
                                  <button
                                    type="button"
                                    className="secondary-action"
                                    onClick={() => setWatermarkImage(null)}
                                  >
                                    {language === "tr" ? "Görseli kaldır" : "Remove image"}
                                  </button>
                                </>
                              ) : null}
                            </div>
                            {/* Canlı önizleme */}
                            <div className="field">
                              <span>
                                {language === "tr" ? "Önizleme" : "Preview"}
                              </span>
                              <div className="relative mx-auto flex h-32 w-24 items-center justify-center overflow-hidden rounded-md border border-white/10 bg-white shadow-inner">
                                <span
                                  className="pointer-events-none select-none break-all text-center text-[12px] font-bold leading-tight"
                                  style={{
                                    color: watermarkColor,
                                    opacity: parseFloat(watermarkOpacity),
                                    transform: `rotate(${-(parseFloat(watermarkRotation) || 0)}deg)`,
                                    fontFamily:
                                      watermarkFont === "tiro"
                                        ? "Times New Roman, serif"
                                        : watermarkFont === "cour"
                                          ? "Courier New, monospace"
                                          : "Helvetica, Arial, sans-serif",
                                    maxWidth: "90%",
                                  }}
                                >
                                  {watermarkPhrase ||
                                    (language === "tr"
                                      ? "FİLİGRAN"
                                      : "WATERMARK")}
                                </span>
                              </div>
                            </div>
                            <label className="field">
                              <span>
                                {language === "tr"
                                  ? "Sayfalara basılacak yazı"
                                  : "Watermark text"}
                              </span>
                              <input
                                type="text"
                                value={watermarkPhrase}
                                onChange={(e) =>
                                  setWatermarkPhrase(e.target.value)
                                }
                                maxLength={120}
                                placeholder={
                                  language === "tr"
                                    ? "örn. GİZLİ"
                                    : "e.g. CONFIDENTIAL"
                                }
                              />
                            </label>
                            <div className="field">
                              <span>
                                {language === "tr" ? "Renk" : "Color"}
                              </span>
                              <div className="flex flex-wrap items-center gap-2">
                                {/* Hazır renkler */}
                                {[
                                  "#8C8C8C",
                                  "#CC0000",
                                  "#0057B8",
                                  "#007A33",
                                  "#E6A817",
                                  "#4B0082",
                                  "#000000",
                                ].map((c) => (
                                  <button
                                    key={c}
                                    type="button"
                                    title={c}
                                    onClick={() => setWatermarkColor(c)}
                                    className="h-6 w-6 rounded-full border-2 transition-transform hover:scale-110"
                                    style={{
                                      background: c,
                                      borderColor:
                                        watermarkColor === c
                                          ? "white"
                                          : "transparent",
                                    }}
                                  />
                                ))}
                                <input
                                  type="color"
                                  value={watermarkColor}
                                  onChange={(e) =>
                                    setWatermarkColor(e.target.value)
                                  }
                                  title={
                                    language === "tr"
                                      ? "Özel renk"
                                      : "Custom color"
                                  }
                                  className="h-7 w-7 cursor-pointer rounded-full border border-white/20 bg-transparent p-0"
                                  style={{ padding: 0 }}
                                />
                                <span className="font-mono text-xs text-white/70">
                                  {watermarkColor}
                                </span>
                              </div>
                            </div>
                            <div className="field field--full">
                              <span>
                                {language === "tr" ? "Yazı tipi" : "Font"}
                              </span>
                              <DropMenu
                                value={watermarkFont}
                                onChange={setWatermarkFont}
                                options={[
                                  { id: "helv", text: language === "tr" ? "Sade" : "Plain", hint: language === "tr" ? "Helvetica" : "Helvetica", visual: <span style={{ fontFamily: "Arial, sans-serif", fontSize: 20 }}>Aa</span> },
                                  { id: "tiro", text: language === "tr" ? "Klasik" : "Classic", hint: language === "tr" ? "Times New Roman" : "Times New Roman", visual: <span style={{ fontFamily: "Times New Roman, serif", fontSize: 20 }}>Aa</span> },
                                  { id: "cour", text: language === "tr" ? "Daktilo" : "Typewriter", hint: language === "tr" ? "Courier" : "Courier", visual: <span style={{ fontFamily: "Courier New, monospace", fontSize: 20 }}>Aa</span> },
                                ]}
                              />
                            </div>
                            <label className="field">
                              <span>
                                {language === "tr" ? "Yazı ne kadar belirgin olsun?" : "How visible?"}{" "}
                                <span className="text-white/70">
                                  {Math.round(
                                    parseFloat(watermarkOpacity) * 100,
                                  )}
                                  %
                                </span>
                              </span>
                              <input
                                type="range"
                                min="0.05"
                                max="1"
                                step="0.05"
                                value={watermarkOpacity}
                                onChange={(e) =>
                                  setWatermarkOpacity(e.target.value)
                                }
                                className="w-full accent-cyan-400"
                              />
                            </label>
                            <div className="field field--full">
                              <span>
                                {language === "tr" ? "Yazı nasıl dursun?" : "Which direction?"}
                              </span>
                              <DropMenu
                                value={watermarkRotation}
                                onChange={setWatermarkRotation}
                                options={[
                                  { id: "45", text: language === "tr" ? "Çapraz" : "Diagonal", hint: language === "tr" ? "Sol alttan sağ üste" : "Bottom left to top right", visual: <span className="block h-[3px] w-[30px] -rotate-45 bg-current" /> },
                                  { id: "0", text: language === "tr" ? "Düz" : "Level", hint: language === "tr" ? "Soldan sağa" : "Left to right", visual: <span className="block h-[3px] w-[30px] bg-current" /> },
                                  { id: "90", text: language === "tr" ? "Dik" : "Upright", hint: language === "tr" ? "Aşağıdan yukarı" : "Bottom to top", visual: <span className="block h-[30px] w-[3px] bg-current" /> },
                                  { id: "-45", text: language === "tr" ? "Ters çapraz" : "Reverse diagonal", hint: language === "tr" ? "Sol üstten sağ alta" : "Top left to bottom right", visual: <span className="block h-[3px] w-[30px] rotate-45 bg-current" /> },
                                ]}
                              />
                            </div>
                            <label className="field">
                              <span>
                                {language === "tr" ? "Boyut" : "Size"}{" "}
                                <span className="text-white/70">{watermarkSize}%</span>
                              </span>
                              <input
                                type="range"
                                min="20"
                                max="100"
                                step="5"
                                value={watermarkSize}
                                onChange={(e) => setWatermarkSize(e.target.value)}
                                className="w-full accent-cyan-400"
                              />
                            </label>
                            <label className="field">
                              <span>
                                {language === "tr"
                                  ? "Hangi sayfalara"
                                  : "Pages to watermark"}
                              </span>
                              <div style={{ display: "flex", gap: 8 }}>
                                <input
                                  type="number"
                                  min={1}
                                  value={watermarkFrom}
                                  onChange={(e) => setWatermarkFrom(e.target.value)}
                                  aria-label={language === "tr" ? "İlk sayfa" : "From page"}
                                />
                                <input
                                  type="number"
                                  min={1}
                                  placeholder={language === "tr" ? "son sayfa" : "last"}
                                  value={watermarkTo}
                                  onChange={(e) => setWatermarkTo(e.target.value)}
                                  aria-label={language === "tr" ? "Son sayfa" : "To page"}
                                />
                              </div>
                            </label>
                          </>
                        ) : null}

                        {selectedFeature.id === "page-numbers" ? (
                          <>
                            <label className="field">
                              <span>
                                {language === "tr"
                                  ? "Numara kaçtan başlasın?"
                                  : "Start number"}
                              </span>
                              <input
                                type="number"
                                min={1}
                                value={pageNumStart}
                                onChange={(e) =>
                                  setPageNumStart(e.target.value)
                                }
                              />
                            </label>
                            <div className="field field--full">
                              <span>
                                {language === "tr" ? "Numara sayfanın neresinde olsun?" : "Where on the page?"}
                              </span>
                              <DropMenu
                                value={pageNumPos}
                                onChange={setPageNumPos}
                                options={[
                                  { id: "footer", text: language === "tr" ? "Altta ortada" : "Bottom centre", hint: language === "tr" ? "En sık kullanılan" : "Most common", visual: <PosIcon pos="bc" /> },
                                  { id: "footer-right", text: language === "tr" ? "Altta sağda" : "Bottom right", visual: <PosIcon pos="br" /> },
                                  { id: "footer-left", text: language === "tr" ? "Altta solda" : "Bottom left", visual: <PosIcon pos="bl" /> },
                                  { id: "header", text: language === "tr" ? "Üstte ortada" : "Top centre", visual: <PosIcon pos="tc" /> },
                                  { id: "header-right", text: language === "tr" ? "Üstte sağda" : "Top right", visual: <PosIcon pos="tr" /> },
                                  { id: "header-left", text: language === "tr" ? "Üstte solda" : "Top left", visual: <PosIcon pos="tl" /> },
                                ]}
                              />
                            </div>
                            <div className="field field--full">
                              <span>
                                {language === "tr" ? "Numara nasıl yazılsın?" : "How should it read?"}
                              </span>
                              <DropMenu
                                value={pageNumFmt}
                                onChange={(v) => setPageNumFmt(v as "plain" | "page" | "of" | "page-of" | "none")}
                                options={[
                                  { id: "plain", text: "1, 2, 3", hint: language === "tr" ? "Yalnız numara" : "Number only" },
                                  { id: "page", text: language === "tr" ? "Sayfa 1, Sayfa 2" : "Page 1, Page 2" },
                                  { id: "of", text: "1 / 10, 2 / 10", hint: language === "tr" ? "Toplam sayfa sayısıyla" : "With total pages" },
                                  { id: "page-of", text: language === "tr" ? "Sayfa 1 / 10" : "Page 1 of 10", hint: language === "tr" ? "Yazı ve toplam birlikte" : "Word and total" },
                                  { id: "none", text: language === "tr" ? "Numara olmasın" : "No numbers", hint: language === "tr" ? "Yalnız üst/alt yazı eklenir" : "Header/footer text only" },
                                ]}
                              />
                            </div>
                            <div className="field">
                              <span>
                                {language === "tr"
                                  ? "Üst / alt bilgi metni (isteğe bağlı)"
                                  : "Header / footer text (optional)"}
                              </span>
                              <div
                                style={{
                                  display: "grid",
                                  gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
                                  gap: 8,
                                }}
                              >
                                {(
                                  [
                                    ["header-left", language === "tr" ? "Üst sol" : "Top left"],
                                    ["header-center", language === "tr" ? "Üst orta" : "Top center"],
                                    ["header-right", language === "tr" ? "Üst sağ" : "Top right"],
                                    ["footer-left", language === "tr" ? "Alt sol" : "Bottom left"],
                                    ["footer-center", language === "tr" ? "Alt orta" : "Bottom center"],
                                    ["footer-right", language === "tr" ? "Alt sağ" : "Bottom right"],
                                  ] as const
                                ).map(([konum, etiket]) => (
                                  <input
                                    key={konum}
                                    type="text"
                                    maxLength={200}
                                    placeholder={etiket}
                                    aria-label={etiket}
                                    value={headerFooterTexts[konum] ?? ""}
                                    onChange={(e) =>
                                      setHeaderFooterTexts((m) => ({
                                        ...m,
                                        [konum]: e.target.value,
                                      }))
                                    }
                                  />
                                ))}
                              </div>
                              <span className="field-hint">
                                {language === "tr"
                                  ? "Yazının içine şunları koyarsanız kendiliğinden dolar: {sayfa} sayfa numarası, {toplam} toplam sayfa, {tarih} bugün, {dosya} dosya adı. Örnek: \"{dosya} — Sayfa {sayfa}/{toplam}\". Dava ve ihale dosyalarındaki gibi altı haneli numara (000147) için {sayfa:6} yazın."
                                  : "Placeholders: {sayfa} page number, {toplam} total pages, {tarih} today's date, {dosya} file name. Example: \"{dosya} — Sayfa {sayfa}/{toplam}\". Use {sayfa:6} for zero-padding (000147): \"CASE-{sayfa:6}\" gives Bates numbers. To number several files continuously, set the second file's «Start number» to the first file's last number plus one."}
                              </span>
                            </div>
                            <label className="field">
                              <span>
                                {language === "tr" ? "Yazı boyutu" : "Font size"}
                              </span>
                              <input
                                type="number"
                                min={6}
                                max={48}
                                value={pageNumSize}
                                onChange={(e) => setPageNumSize(e.target.value)}
                              />
                            </label>
                            <label className="field">
                              <span>
                                {language === "tr" ? "Yazı rengi" : "Text color"}
                              </span>
                              <input
                                type="color"
                                value={pageNumColor}
                                onChange={(e) => setPageNumColor(e.target.value)}
                              />
                            </label>
                            <label className="field">
                              <span>
                                {language === "tr"
                                  ? "Hangi sayfalar numaralansın?"
                                  : "Page range to number"}
                              </span>
                              <div style={{ display: "flex", gap: 8 }}>
                                <input
                                  type="number"
                                  min={1}
                                  value={pageNumFrom}
                                  onChange={(e) => setPageNumFrom(e.target.value)}
                                  aria-label={language === "tr" ? "İlk sayfa" : "From page"}
                                />
                                <input
                                  type="number"
                                  min={1}
                                  placeholder={language === "tr" ? "son sayfa" : "last"}
                                  value={pageNumTo}
                                  onChange={(e) => setPageNumTo(e.target.value)}
                                  aria-label={language === "tr" ? "Son sayfa" : "To page"}
                                />
                              </div>
                            </label>
                          </>
                        ) : null}

                        {selectedFeature.id === "deskew-pdf" ? (
                          <div className="field">
                            <span className="field-hint">
                              {language === "tr"
                                ? "Yamuk taranmış sayfalar bulunup düzeltilir; düz olanlara dokunulmaz. Düzeltilen sayfa resim olur, içindeki yazı seçilemez. Yazıyı seçilebilir yapmak için ardından «Aranabilir PDF» aracını kullanın."
                                : "The skew of scanned (image-only) pages is detected and corrected automatically. Pages with a text layer are left alone, and pages that are already straight stay as they are. Corrected pages remain images (text not selectable); you can add a text layer afterwards with «Searchable PDF»."}
                            </span>
                          </div>
                        ) : null}

                        {selectedFeature.id === "grayscale-pdf" ? (
                          <div className="field">
                            <span className="field-hint">
                              {language === "tr"
                                ? "Sayfalardaki bütün renkler griye döner; yazılar yine seçilebilir. Dosya çoğu zaman küçülür. Bazı özel çizimlerde renk kalabilir."
                                : "All colours on the page turn grey; text stays selectable and images become black-and-white. Grayscale usually shrinks the file too. Some pattern or ICC-profile drawings may keep their colour."}
                            </span>
                          </div>
                        ) : null}

                        {selectedFeature.id === "resize-pdf" ? (
                          <>
                            <div className="field field--full">
                              <span>{language === "tr" ? "Sayfalar hangi kâğıt boyunda olsun?" : "Which paper size?"}</span>
                              <DropMenu
                                value={miniOptions.resizeSize}
                                onChange={(v) => setMiniOptions((m) => ({ ...m, resizeSize: v }))}
                                options={[
                                  { id: "a4", text: language === "tr" ? "A4" : "A4", hint: language === "tr" ? "Normal yazıcı kâğıdı · 210 × 297 mm" : "Usual printer paper · 210 × 297 mm", visual: <ShapeIcon w={210} h={297} /> },
                                  { id: "a5", text: language === "tr" ? "A5" : "A5", hint: language === "tr" ? "A4'ün yarısı · 148 × 210 mm" : "Half of A4 · 148 × 210 mm", visual: <ShapeIcon w={148} h={210} /> },
                                  { id: "a3", text: language === "tr" ? "A3" : "A3", hint: language === "tr" ? "A4'ün iki katı · 297 × 420 mm" : "Twice A4 · 297 × 420 mm", visual: <ShapeIcon w={297} h={420} /> },
                                  { id: "a6", text: language === "tr" ? "A6" : "A6", hint: language === "tr" ? "Kartpostal boyu · 105 × 148 mm" : "Postcard · 105 × 148 mm", visual: <ShapeIcon w={105} h={148} /> },
                                  { id: "letter", text: language === "tr" ? "Letter" : "Letter", hint: language === "tr" ? "Amerika'da kullanılan · 216 × 279 mm" : "Used in the US · 216 × 279 mm", visual: <ShapeIcon w={216} h={279} /> },
                                  { id: "legal", text: language === "tr" ? "Legal" : "Legal", hint: language === "tr" ? "Amerika'nın uzun kâğıdı · 216 × 356 mm" : "Long US paper · 216 × 356 mm", visual: <ShapeIcon w={216} h={356} /> },
                                  { id: "custom", text: language === "tr" ? "Başka bir ölçü" : "Another size", hint: language === "tr" ? "En ve boyu siz yazın" : "Type width and height" },
                                ]}
                              />
                            </div>
                            {miniOptions.resizeSize === "custom" ? (
                              <div className="field">
                                <span>{language === "tr" ? "Genişlik × yükseklik (mm)" : "Width × height (mm)"}</span>
                                <div style={{ display: "flex", gap: 8 }}>
                                  <input
                                    type="number"
                                    min={20}
                                    max={2000}
                                    value={miniOptions.resizeW}
                                    onChange={(e) => setMiniOptions((m) => ({ ...m, resizeW: e.target.value }))}
                                    aria-label={language === "tr" ? "Genişlik" : "Width"}
                                  />
                                  <input
                                    type="number"
                                    min={20}
                                    max={2000}
                                    value={miniOptions.resizeH}
                                    onChange={(e) => setMiniOptions((m) => ({ ...m, resizeH: e.target.value }))}
                                    aria-label={language === "tr" ? "Yükseklik" : "Height"}
                                  />
                                </div>
                              </div>
                            ) : null}
                            <div className="field field--full">
                              <span>{language === "tr" ? "Sayfalar nasıl dursun?" : "Which way round?"}</span>
                              <DropMenu
                                value={miniOptions.resizeOrientation}
                                onChange={(v) => setMiniOptions((m) => ({ ...m, resizeOrientation: v as MiniToolOptions["resizeOrientation"] }))}
                                options={[
                                  { id: "auto", text: language === "tr" ? "Olduğu gibi" : "As they are", hint: language === "tr" ? "Dik sayfa dik, yan sayfa yan kalır" : "Each page keeps its direction" },
                                  { id: "portrait", text: language === "tr" ? "Hepsi dik" : "All upright", visual: <ShapeIcon w={2} h={3} /> },
                                  { id: "landscape", text: language === "tr" ? "Hepsi yan" : "All sideways", visual: <ShapeIcon w={3} h={2} /> },
                                ]}
                              />
                            </div>
                            <div className="field field--full">
                              <span>{language === "tr" ? "Sayfa yeni kâğıda tam uymazsa ne olsun?" : "If a page does not fit the new paper?"}</span>
                              <DropMenu
                                value={miniOptions.resizeFit}
                                onChange={(v) => setMiniOptions((m) => ({ ...m, resizeFit: v as MiniToolOptions["resizeFit"] }))}
                                options={[
                                  { id: "fit", text: language === "tr" ? "Tamamı görünsün" : "Show everything", hint: language === "tr" ? "Kenarda boşluk kalabilir" : "Margins may remain" },
                                  { id: "fill", text: language === "tr" ? "Kenarları kes" : "Crop the edges", hint: language === "tr" ? "Boşluk kalmaz, taşan yer gider" : "No gaps, overflow is cut" },
                                  { id: "stretch", text: language === "tr" ? "Esneterek sığdır" : "Stretch to fit", hint: language === "tr" ? "Hiçbir yer kesilmez; görüntünün oranı bozulur" : "Nothing cut; proportions change" },
                                ]}
                              />
                            </div>
                            <label className="field">
                              <span>{language === "tr" ? "Kenar boşluğu (mm)" : "Margin (mm)"}</span>
                              <input
                                type="number"
                                min={0}
                                max={100}
                                value={miniOptions.resizeMargin}
                                onChange={(e) => setMiniOptions((m) => ({ ...m, resizeMargin: e.target.value }))}
                              />
                            </label>
                          </>
                        ) : null}

                        {selectedFeature.id === "pdf-yatay-yap" ? (
                          <div className="field field--full">
                            <span>{language === "tr" ? "İçerik yan kâğıda nasıl yerleşsin?" : "How should the content be placed?"}</span>
                            <DropMenu
                              value={miniOptions.landscapeLayout}
                              onChange={(v) => setMiniOptions((m) => ({ ...m, landscapeLayout: v as MiniToolOptions["landscapeLayout"] }))}
                              options={[
                                { id: "auto", text: language === "tr" ? "Kendisi karar versin" : "Decide for me", hint: language === "tr" ? "Her sayfaya en uygun olanı seçer (önerilen)" : "Picks what suits each page (recommended)" },
                                { id: "split", text: language === "tr" ? "İki sütuna ayır" : "Split into two columns", hint: language === "tr" ? "Sayfanın üst yarısı sola, alt yarısı sağa gelir; yazı büyük kalır" : "Top half goes left, bottom half right; text stays big" },
                                { id: "fit", text: language === "tr" ? "Bütün olarak yerleştir" : "Place as a whole", hint: language === "tr" ? "Sayfa bölünmeden yan kâğıdın ortasına konur" : "The page is centred on the sideways sheet" },
                              ]}
                            />
                            <small>
                              {language === "tr"
                                ? "İçerik yeniden yazılmaz, aynen taşınır. Zaten yatay olan sayfalara dokunulmaz."
                                : "Content is never retyped, only moved. Pages that are already landscape are left untouched."}
                            </small>
                          </div>
                        ) : null}

                        {selectedFeature.id === "pdf-tablo-buyut" ? (
                          <>
                            <div className="field field--full">
                              <span>{language === "tr" ? "Sayfa nasıl olsun?" : "Which page shape?"}</span>
                              <DropMenu
                                value={miniOptions.tableOrientation}
                                onChange={(v) => setMiniOptions((m) => ({ ...m, tableOrientation: v as MiniToolOptions["tableOrientation"] }))}
                                options={[
                                  { id: "portrait", text: language === "tr" ? "Dikey sayfa" : "Portrait page", hint: language === "tr" ? "Yazı büyür, sayfa sayısı az artar (önerilen)" : "Bigger text with only a few more pages (recommended)" },
                                  { id: "landscape", text: language === "tr" ? "Yatay sayfa" : "Landscape page", hint: language === "tr" ? "Yazı en büyük olur, sayfa sayısı daha çok artar" : "Biggest text, noticeably more pages" },
                                ]}
                              />
                            </div>
                            <div className="field field--full">
                              <span>{language === "tr" ? "Sütunlardaki boşluklar" : "Empty space inside columns"}</span>
                              <DropMenu
                                value={miniOptions.tableTighten ? "tight" : "keep"}
                                onChange={(v) => setMiniOptions((m) => ({ ...m, tableTighten: v === "tight" }))}
                                options={[
                                  { id: "tight", text: language === "tr" ? "Daralt" : "Tighten", hint: language === "tr" ? "Yazı daha da büyür (önerilen)" : "Makes the text even bigger (recommended)" },
                                  { id: "keep", text: language === "tr" ? "Olduğu gibi kalsın" : "Keep as is", hint: language === "tr" ? "Tablonun görünüşü değişmez" : "The table keeps its original look" },
                                ]}
                              />
                            </div>
                            <label className="field field--full" style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                              <input
                                type="checkbox"
                                checked={miniOptions.tableRepeatHeader}
                                onChange={(e) => setMiniOptions((m) => ({ ...m, tableRepeatHeader: e.target.checked }))}
                              />
                              <span>{language === "tr" ? "İlk satırı (sütun başlıkları) her sayfada tekrarla" : "Repeat the first row (column headings) on every page"}</span>
                            </label>
                            <small className="field--full">
                              {language === "tr"
                                ? "Satır çizgileri olan tablolarda çalışır, en çok 40 sayfa. Yazılar yeniden yazılmaz."
                                : "Works on tables with row lines, up to 40 pages. Nothing is retyped."}
                            </small>
                          </>
                        ) : null}

                        {selectedFeature.id === "flip-pdf" ? (
                          <>
                            <div className="field field--full">
                              <span>{language === "tr" ? "Sayfa nasıl ters çevrilsin?" : "How to mirror the page?"}</span>
                              <DropMenu
                                value={miniOptions.flipDirection}
                                onChange={(v) => setMiniOptions((m) => ({ ...m, flipDirection: v as MiniToolOptions["flipDirection"] }))}
                                options={[
                                  { id: "horizontal", text: language === "tr" ? "Sağı solu değişsin" : "Swap left and right", hint: language === "tr" ? "Aynaya bakar gibi" : "Like in a mirror", visual: <span style={{ fontSize: 20, fontWeight: 800 }}>↔</span> },
                                  { id: "vertical", text: language === "tr" ? "Altı üstü değişsin" : "Swap top and bottom", hint: language === "tr" ? "Sudaki yansıma gibi" : "Like a reflection in water", visual: <span style={{ fontSize: 20, fontWeight: 800 }}>↕</span> },
                                ]}
                              />
                            </div>
                            <div className="field">
                              <span>{language === "tr" ? "Hangi sayfalar (boşsa hepsi)" : "Which pages (empty = all)"}</span>
                              <div style={{ display: "flex", gap: 8 }}>
                                <input
                                  type="number"
                                  min={1}
                                  value={miniOptions.flipFrom}
                                  onChange={(e) => setMiniOptions((m) => ({ ...m, flipFrom: e.target.value }))}
                                  aria-label={language === "tr" ? "İlk sayfa" : "From page"}
                                />
                                <input
                                  type="number"
                                  min={1}
                                  placeholder={language === "tr" ? "son sayfa" : "last"}
                                  value={miniOptions.flipTo}
                                  onChange={(e) => setMiniOptions((m) => ({ ...m, flipTo: e.target.value }))}
                                  aria-label={language === "tr" ? "Son sayfa" : "To page"}
                                />
                              </div>
                              <span className="field-hint">
                                {language === "tr"
                                  ? "Not: Forma ait alanlar ve notlar çevrilmez; yalnızca sayfa içeriği çevrilir."
                                  : "Note: form fields and notes are not flipped; only the page content is."}
                              </span>
                            </div>
                          </>
                        ) : null}

                        {selectedFeature.id === "alternate-mix-pdf" ? (
                          <div className="field">
                            <span className="field-hint">
                              {language === "tr"
                                ? "Seçtiğiniz PDF'lerin sayfaları sırayla dizilir: birincinin 1. sayfası, ikincinin 1. sayfası, birincinin 2. sayfası… Sırayı yükleme sırası belirler."
                                : "Pages of the PDFs you choose are interleaved: first's page 1, second's page 1, first's page 2… The upload order decides the order."}
                            </span>
                            <label className="field" style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
                              <input
                                type="checkbox"
                                checked={miniOptions.mixReverse}
                                onChange={(e) => setMiniOptions((m) => ({ ...m, mixReverse: e.target.checked }))}
                              />
                              <span>
                                {language === "tr"
                                  ? "İkinci dosyayı sondan başa oku (arka yüzleri ters sırayla taradıysanız işaretleyin)"
                                  : "Read the second in reverse (double-sided scan: fronts first, then backs)"}
                              </span>
                            </label>
                          </div>
                        ) : null}

                        {selectedFeature.id === "pdf-to-pdfa" ? (
                          <div className="field field--full">
                            <span>
                              {language === "tr" ? "Hangi arşiv türü?" : "Which archive type?"}
                            </span>
                            <DropMenu
                                value={pdfaVersion}
                                onChange={setPdfaVersion}
                                options={[
                                  { id: "2b", text: language === "tr" ? "Standart arşiv" : "Standard archive", hint: language === "tr" ? "PDF/A-2b · kurumların çoğu bunu ister (önerilen)" : "PDF/A-2b · what most offices ask for" },
                                  { id: "3b", text: language === "tr" ? "Ek dosyalı arşiv" : "Archive with attachments", hint: language === "tr" ? "PDF/A-3b · içine başka dosya da eklenecekse" : "PDF/A-3b · if other files are embedded" },
                                ]}
                              />
                            {/* PDF/A adı kullanıcıya hiçbir şey anlatmaz; burada
                                ne işe yaradığı bir cümleyle söylenir. */}
                            <span className="field-hint">
                              {language === "tr"
                                ? "PDF/A, belgenin yıllar sonra da aynı görünmesini sağlayan arşiv biçimidir; ihale, e-arşiv, mahkeme ve tez tesliminde istenir. Emin değilseniz «Standart arşiv» seçili kalsın. Dikkat: dijital imzalı bir belgeyi çevirmek imzayı geçersiz kılar."
                                : "PDF/A is the archival format that keeps a document looking the same years from now: the fonts it uses are embedded in the file, so text stays intact even if the font is missing on the other computer. It is asked for in tenders, e-archiving, court filings and thesis submissions. If you are unsure, leave it on PDF/A-2b. On digitally signed documents the conversion invalidates the signature."}
                            </span>
                          </div>
                        ) : null}

                        {selectedFeature.id === "pdf-to-image" ? (
                          <div className="field field--full">
                            <span>
                              {language === "tr"
                                ? "Resimler hangi dosya türünde insin?"
                                : "Which picture type?"}
                            </span>
                            <DropMenu
                                value={pdfToImgFmt}
                                onChange={setPdfToImgFmt}
                                options={[
                                  { id: "jpg", text: language === "tr" ? "JPG" : "JPG", hint: language === "tr" ? "Her yerde açılır; çoğu kişi bunu seçer" : "Opens everywhere; the usual choice" },
                                  { id: "png", text: language === "tr" ? "PNG" : "PNG", hint: language === "tr" ? "Yazılar daha keskin; dosya büyür" : "Sharper text; bigger file" },
                                  { id: "tiff", text: language === "tr" ? "TIFF" : "TIFF", hint: language === "tr" ? "Matbaa ve arşiv için" : "For printers and archives" },
                                ]}
                              />
                          </div>
                        ) : null}

                        {selectedFeature.id === "pdf-to-image" ? (
                          <label className="field">
                            <span>
                              {language === "tr"
                                ? "Hangi sayfalar (boşsa hepsi)"
                                : "Which pages (empty = all)"}
                            </span>
                            <input
                              type="text"
                              value={pdfToImgPages}
                              onChange={(e) => setPdfToImgPages(e.target.value)}
                              placeholder={
                                language === "tr" ? "örn. 1-3, 5" : "e.g. 1-3, 5"
                              }
                            />
                          </label>
                        ) : null}

                        {selectedFeature.id === "pdf-to-image" ? (
                          <div className="field field--full">
                            <span>{language === "tr" ? "Resimler ne kadar net olsun?" : "How sharp?"}</span>
                            <DropMenu
                                value={pdfToImgQuality}
                                onChange={setPdfToImgQuality}
                                options={[
                                  { id: "ekran", text: language === "tr" ? "Küçük dosya" : "Small file", hint: language === "tr" ? "Ekranda bakmak için; hızlı" : "For viewing on screen; fast" },
                                  { id: "normal", text: language === "tr" ? "Normal" : "Normal", hint: language === "tr" ? "Çoğu iş için yeter (önerilen)" : "Enough for most (recommended)" },
                                  { id: "baski", text: language === "tr" ? "En net" : "Sharpest", hint: language === "tr" ? "Bastıracaksanız; dosya büyür" : "For printing; bigger file" },
                                ]}
                              />
                          </div>
                        ) : null}

                        {showSplitPasswordField ? (
                          <label className="field">
                            <span>{W.sourcePassword}</span>
                            <input
                              type="password"
                              value={password}
                              onChange={(event) =>
                                setPassword(event.target.value)
                              }
                              placeholder={
                                language === "tr"
                                  ? "PDF parolası"
                                  : "PDF password"
                              }
                            />
                            <span className="field-hint">
                              {W.sourcePasswordHint}
                            </span>
                          </label>
                        ) : null}

                        {selectedFeature.id === "ppt-to-pdf" ? (
                          <div className="rounded-lg border border-amber-400/20 bg-amber-500/10 px-3 py-2 text-xs text-amber-200/90">
                            {language === "tr"
                              ? "Çok özel yazı tipleri ve efektler PDF'te biraz farklı görünebilir; sonucu kontrol edin."
                              : "Best results on Windows with Microsoft PowerPoint installed. Other environments may not support conversion."}
                          </div>
                        ) : null}

                        {selectedFeature.id === "pdf-to-word" ? (
                          <div className="rounded-lg border border-amber-400/20 bg-amber-500/10 px-3 py-2 text-xs text-amber-200/90">
                            {language === "tr"
                              ? "En iyi sonuç, yazı ağırlıklı belgelerde alınır. Karışık düzen, tablo ve resimler biraz kayabilir."
                              : "Works well for text-based PDFs. Complex layouts, tables, and images may not be fully preserved."}
                          </div>
                        ) : null}

                        {selectedFeature.id === "pdf-to-word" && scannedWordWarn ? (
                          <ScannedWordNote language={language} pages={scannedWordPages} />
                        ) : null}

                        {selectedFeature.id === "pdf-to-excel" && scannedWordWarn ? (
                          <ScannedExcelNote language={language} />
                        ) : null}

                        {selectedFeature.id === "pdf-to-excel" ? (
                          <div className="rounded-lg border border-amber-400/20 bg-amber-500/10 px-3 py-2 text-xs text-amber-200/90">
                            {language === "tr"
                              ? "İçinde tablo olan belgelerde en iyi sonucu verir. Hücreler kayabilir; sonucu gözden geçirin."
                              : "Best for PDFs with tables. Cell structure may not be perfectly preserved; review the result before use."}
                          </div>
                        ) : null}

                        {selectedFeature.id === "pdf-to-ppt" ? (
                          <div className="rounded-lg border border-amber-400/20 bg-amber-500/10 px-3 py-2 text-xs text-amber-200/90">
                            {language === "tr"
                              ? "Her sayfa bir slayt olur. Slaytlara resim olarak konur; yazıları değiştiremezsiniz."
                              : "Each page is converted to one slide. Animations and transitions are not supported; output may contain image-based slides."}
                          </div>
                        ) : null}

                        {selectedFeature.id === "word-to-pdf" ? (
                          <div className="rounded-lg border border-amber-400/20 bg-amber-500/10 px-3 py-2 text-xs text-amber-200/90">
                            {language === "tr"
                              ? "Çok özel yazı tipleri ve karışık biçimler PDF'te biraz farklı görünebilir; sonucu kontrol edin."
                              : "Best results when Microsoft Word is available on the server. Some fonts or complex formatting may not transfer perfectly."}
                          </div>
                        ) : null}

                        {selectedFeature.id === "excel-to-pdf" ? (
                          <div className="rounded-lg border border-amber-400/20 bg-amber-500/10 px-3 py-2 text-xs text-amber-200/90">
                            {language === "tr"
                              ? "Dosyadaki bütün sayfalar PDF olur. Geniş tablolar bölünebilir; Excel'de baskı önizlemesine bakmanız iyi olur."
                              : "All sheets are exported to PDF. Content outside print areas may be clipped; check your page layout first."}
                          </div>
                        ) : null}

                        {selectedFeature.id === "html-to-pdf" ? (
                          <div className="rounded-lg border border-slate-400/20 bg-slate-500/10 px-3 py-2 text-xs text-slate-300/90">
                            {language === "tr"
                              ? "Bazı sayfalardaki resim ve yazı tipleri eksik çıkabilir; sonucu kontrol edin."
                              : "CSS and JavaScript are supported, but external resources (CDN fonts, remote images) may not load on the server."}
                          </div>
                        ) : null}

                        {selectedFeature.id === "compress" ? (
                          <>
                            <div className="field field--full">
                              <span>
                                {language === "tr" ? "Ne kadar küçültülsün?" : "How much to shrink?"}
                              </span>
                              <DropMenu
                                value={compressQuality}
                                onChange={(v) => {
                                  if (v === "high" && userBalance?.plan === "FREE" && !userBalance?.isAdmin) {
                                    setUpgradeModalOpen(true);
                                    return;
                                  }
                                  setCompressQuality(v as "auto" | "low" | "medium" | "high");
                                }}
                                options={[
                                  { id: "auto", text: language === "tr" ? "Otomatik" : "Automatic", hint: language === "tr" ? "Yazı net kalır, resimler ekran için küçülür (önerilen)" : "Text stays sharp, pictures sized for screens (recommended)" },
                                  { id: "low", text: language === "tr" ? "En küçük dosya" : "Smallest file", hint: language === "tr" ? "Resimler en çok burada küçülür, netlik azalır" : "Pictures shrink most; less sharp" },
                                  { id: "medium", text: language === "tr" ? "Dengeli" : "Balanced", hint: language === "tr" ? "Resimler daha az bozulur, dosya biraz büyük kalır" : "Less loss in pictures; a bit larger" },
                                  { id: "high", text: language === "tr" ? "Resimler net kalsın" : "Keep pictures sharp", hint: userBalance?.plan === "FREE" && !userBalance?.isAdmin ? (language === "tr" ? "Ücretli planlarda" : "Paid plans") : language === "tr" ? "En az küçülme" : "Least shrinking" },
                                ]}
                              />
                            </div>
                          </>
                        ) : null}

                        {selectedFeature.id === "encrypt" ? (
                          <>
                            {showEncryptSourcePasswordField ? (
                              <label className="field field--full">
                                <span>{W.sourcePassword}</span>
                                <input
                                  type="password"
                                  value={inputPassword}
                                  onChange={(event) =>
                                    setInputPassword(event.target.value)
                                  }
                                  placeholder={
                                    language === "tr"
                                      ? "Mevcut PDF parolası"
                                      : "Current PDF password"
                                  }
                                />
                                <span className="field-hint">
                                  {W.sourcePasswordHint}
                                </span>
                              </label>
                            ) : null}

                            <label className="field field--full">
                              <span>{W.newPdfPassword}</span>
                              <input
                                type="password"
                                value={outputPassword}
                                disabled={uploads.length === 0}
                                onChange={(event) =>
                                  setOutputPassword(event.target.value)
                                }
                                placeholder={
                                  uploads.length === 0 ? "" : W.newPdfPasswordPh
                                }
                              />
                            </label>
                          </>
                        ) : null}

                          </>
                        ) : null}

                        {toolNeedsUpload ? (
                          <div className="selected-files">
                            {mergeStaged ? null : <div className="selected-files__header">
                              <div className="selected-files__title-row">
                                <p className="flex items-center gap-2.5">
                                  <span
                                    className="selected-files__title-icon"
                                    aria-hidden="true"
                                  >
                                    <svg
                                      width="17"
                                      height="17"
                                      viewBox="0 0 24 24"
                                      fill="none"
                                      stroke="currentColor"
                                      strokeWidth="2"
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                    >
                                      <path d="M15 2H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V6z" />
                                      <path d="M15 2v4h4" />
                                      <path d="M8 22h9a2 2 0 0 0 2-2v-1" />
                                    </svg>
                                  </span>
                                  <span>{W.selectedFiles}</span>
                                  {(selectedFeature.multiple ||
                                    BATCHABLE_TOOLS.has(selectedFeature.id)) &&
                                  uploads.length > 0 ? (
                                    <span
                                      className="selected-files__count"
                                      aria-label={
                                        language === "tr"
                                          ? `${uploads.length} dosya yüklendi`
                                          : `${uploads.length} files added`
                                      }
                                    >
                                      <span className="selected-files__count-num">
                                        {uploads.length}
                                      </span>
                                      {language === "tr"
                                        ? "dosya"
                                        : uploads.length === 1
                                          ? "file"
                                          : "files"}
                                    </span>
                                  ) : null}
                                </p>
                                {uploads.length > 0 ? (
                                  <button
                                    type="button"
                                    className="nb-transition shrink-0 rounded-xl border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-xs font-semibold text-rose-200/95 hover:border-rose-400/55 hover:bg-rose-950/50 sm:text-sm"
                                    onClick={clearAllUploads}
                                  >
                                    {W.mergeClearAll}
                                  </button>
                                ) : null}
                              </div>
                              {selectedFeature.id === "merge" &&
                              uploads.length > 0 ? (
                                <span className="selected-files__info">
                                  {W.mergeReorderHint}
                                </span>
                              ) : null}
                            </div>}
                            {uploads.length === 0 &&
                            selectedFeature.id === "html-to-pdf" ? (
                              <p className="px-1 py-4 text-sm text-nb-muted">
                                {language === "tr"
                                  ? "Dosya gerekmez; yukarıdaki URL veya HTML alanını doldurun."
                                  : "No file needed — fill in the URL or HTML field above."}
                              </p>
                            ) : uploads.length === 0 ? (
                              <EmptyState
                                title={W.emptyStateTitle}
                                hint={W.emptyStateHint}
                              />
                            ) : showToolFilePreview ? (
                              /* Tek PDF seçiliyse belgenin kendisi gösterilir —
                                 Sayfa Sırala'daki sayfa kartlarının aynısı, salt
                                 önizleme kipinde. Dosya adı + boyut satiri tek
                                 basina "dogru dosyayi mi sectim?" sorusunu
                                 cevaplamiyordu. */
                              <Suspense fallback={<PageSkeleton />}>
                                <ToolFilePreview
                                  file={uploads[0]!.file}
                                  password={password}
                                  pageCount={uploads[0]!.pageCount}
                                  language={language}
                                />
                              </Suspense>
                            ) : (
                              <div
                                ref={mergeListScrollRef}
                                className={`selected-files__list${mergeStaged ? " nbs-list" : ""}${mergeStaged && uploads.length === 1 && selectedFeature.id !== "compress" && !uploadLimitMessage(uploads[0], selectedFeatureId, language) ? " nbs-off" : ""}`}
                              >
                                {uploads.map((item, index) => {
                                  const compressEst =
                                    selectedFeature.id === "compress" &&
                                    !item.inspecting
                                      ? compressGainPercentRange(
                                          item.imageRatio,
                                          compressQuality,
                                        )
                                      : null;
                                  const compressTextHeavy =
                                    selectedFeature.id === "compress" &&
                                    typeof item.imageRatio === "number" &&
                                    item.imageRatio < COMPRESS_TEXT_HEAVY_RATIO;
                                  const dragFromIdx =
                                    mergePointerDraggingId !== null
                                      ? uploads.findIndex(
                                          (u) =>
                                            u.id === mergePointerDraggingId,
                                        )
                                      : -1;
                                  const dragToIdx =
                                    mergeDragOverIndex ?? dragFromIdx;
                                  const previewOff =
                                    mergePointerDraggingId && dragFromIdx >= 0
                                      ? getReorderPreviewOffset(
                                          index,
                                          dragFromIdx,
                                          dragToIdx,
                                          mergeDragSlotPx,
                                        )
                                      : 0;
                                  return (
                                    <div
                                      key={item.id}
                                      data-merge-row-index={index}
                                      className={`selected-file-card ${selectedFeature.id === "merge" ? "draggable merge-row-pointer" : ""} ${
                                        mergePointerDraggingId === item.id
                                          ? "selected-file-card--drag-source"
                                          : ""
                                      } ${
                                        mergeDragOverIndex === index &&
                                        mergePointerDraggingId &&
                                        mergePointerDraggingId !== item.id
                                          ? "selected-file-card--drop-target"
                                          : ""
                                      } ${mergeSnapId === item.id ? "selected-file-card--snap" : ""}`}
                                      style={
                                        mergePointerDraggingId &&
                                        dragFromIdx >= 0
                                          ? {
                                              transform: `translateY(${previewOff}px)`,
                                              transition:
                                                index === dragFromIdx
                                                  ? "none"
                                                  : "transform 0.2s cubic-bezier(0.22, 1, 0.36, 1)",
                                            }
                                          : undefined
                                      }
                                      onPointerDown={(e) =>
                                        handleMergeRowPointerDown(
                                          e,
                                          index,
                                          item.id,
                                        )
                                      }
                                    >
                                      <div className="selected-file-card__main">
                                        <div className="selected-file-card__lead">
                                          <div
                                            className="selected-file-card__icon"
                                            aria-hidden
                                          >
                                            <svg
                                              viewBox="0 0 24 24"
                                              fill="none"
                                              className="selected-file-card__icon-svg"
                                            >
                                              <path
                                                d="M14 2H8a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V8l-6-6Z"
                                                stroke="currentColor"
                                                strokeWidth="1.5"
                                                strokeLinejoin="round"
                                              />
                                              <path
                                                d="M14 2v6h6"
                                                stroke="currentColor"
                                                strokeWidth="1.5"
                                                strokeLinejoin="round"
                                              />
                                              <path
                                                d="M8 14h8M8 18h5"
                                                stroke="currentColor"
                                                strokeWidth="1.25"
                                                strokeLinecap="round"
                                              />
                                            </svg>
                                          </div>
                                          <div className="selected-file-card__text">
                                            <strong>{item.file.name}</strong>
                                            <div className="selected-file-card__meta">
                                              <span className="selected-file-card__size">
                                                {formatFileSize(item.file.size)}
                                              </span>
                                              {compressEst && !compressTargetKb ? (
                                                <span
                                                  className="selected-file-card__compress"
                                                  title={
                                                    W.compressEstimateTooltip
                                                  }
                                                >
                                                  {W.compressEstimateLine(
                                                    compressEst.min,
                                                    compressEst.max,
                                                  )}
                                                </span>
                                              ) : null}
                                              {compressTextHeavy ? (
                                                <span className="selected-file-card__compress-note">
                                                  {W.compressTextHeavyNote}
                                                </span>
                                              ) : null}
                                              {item.inspecting ? (
                                                <span className="selected-file-card__inspecting">
                                                  {W.inspecting}
                                                </span>
                                              ) : null}
                                              {item.inspecting ? (
                                                <SlowInspectHint text={W.inspectingSlowHint} />
                                              ) : null}
                                              {!item.inspecting &&
                                              rowError(item) ? (
                                                <span
                                                  role="alert"
                                                  style={{ color: "#f87171", fontWeight: 600 }}
                                                >
                                                  ⚠ {rowError(item)}
                                                </span>
                                              ) : null}
                                              {!item.inspecting &&
                                              item.corrupt ? (
                                                <span style={{ color: "#f87171", fontWeight: 600 }}>
                                                  {language === "tr" ? "⚠ Bozuk PDF" : "⚠ Corrupt PDF"}
                                                </span>
                                              ) : null}
                                              {!item.inspecting &&
                                              !item.corrupt &&
                                              item.encrypted ? (
                                                <span className="warning-text">
                                                  {W.encryptedBadge}
                                                </span>
                                              ) : null}
                                              {!item.inspecting &&
                                              !item.corrupt &&
                                              uploadLimitMessage(
                                                item,
                                                selectedFeatureId,
                                                language,
                                              ) ? (
                                                <span
                                                  role="alert"
                                                  style={{ color: "#f87171", fontWeight: 600 }}
                                                >
                                                  {uploadLimitMessage(
                                                    item,
                                                    selectedFeatureId,
                                                    language,
                                                  )}
                                                </span>
                                              ) : null}
                                              {!item.inspecting &&
                                              !item.corrupt &&
                                              !item.encrypted &&
                                              item.inspectFailed ? (
                                                <span className="warning-text">
                                                  {W.inspectFailedBadge}
                                                </span>
                                              ) : null}
                                              {!item.inspecting &&
                                              !item.corrupt &&
                                              !item.encrypted &&
                                              !item.inspectFailed &&
                                              !rowError(item) &&
                                              !uploadLimitMessage(
                                                item,
                                                selectedFeatureId,
                                                language,
                                              ) ? (
                                                <span>{W.ready}</span>
                                              ) : null}
                                            </div>
                                          </div>
                                        </div>
                                        <div className="selected-file-card__actions flex shrink-0 items-center gap-1">
                                          {selectedFeature.id === "merge" ? (
                                            <>
                                              <IconButton variant="secondary" draggable={false} label={W.up} disabled={index === 0} onClick={() => moveUploadUp(index)}>
                                                <StageUp aria-hidden />
                                              </IconButton>
                                              <IconButton variant="secondary" draggable={false} label={W.down} disabled={index >= uploads.length - 1} onClick={() => moveUploadDown(index)}>
                                                <StageDown aria-hidden />
                                              </IconButton>
                                            </>
                                          ) : null}
                                          {mergeStaged ? (
                                            <IconButton variant="danger" draggable={false} label={`${W.remove}: ${item.file.name}`} onClick={() => removeUpload(item.id)}>
                                              <StageTrash aria-hidden />
                                            </IconButton>
                                          ) : (
                                          <button
                                            type="button"
                                            draggable={false}
                                            className="remove-button"
                                            onClick={() =>
                                              removeUpload(item.id)
                                            }
                                            aria-label={`${W.remove}: ${item.file.name}`}
                                          >
                                            <svg
                                              className="remove-button__glyph"
                                              viewBox="0 0 24 24"
                                              fill="none"
                                              aria-hidden
                                            >
                                              <path
                                                d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"
                                                stroke="currentColor"
                                                strokeWidth="1.5"
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                              />
                                            </svg>
                                            <span>{W.remove}</span>
                                          </button>
                                          )}
                                        </div>
                                      </div>

                                      {item.encrypted ? (
                                        <div className="mt-3 rounded-xl border border-white/[0.1] bg-nb-panel/50 px-4 py-3">
                                          <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-nb-muted">
                                            {language === "tr"
                                              ? "Şifre gerekli"
                                              : "Password required"}
                                          </p>
                                          <p className="mt-1 text-sm leading-snug text-nb-text/90">
                                            {W.mergeEncryptedAlert}
                                          </p>
                                          <div className="mt-3 flex flex-wrap items-center gap-2">
                                            <input
                                              type="password"
                                              className="min-w-[180px] flex-1 rounded-lg border border-white/12 bg-nb-bg/90 px-3 py-2.5 text-sm text-nb-text shadow-sm placeholder:text-nb-muted focus:border-nb-primary/45 focus:outline-none focus:ring-2 focus:ring-nb-primary/25"
                                              value={item.password}
                                              onChange={(event) =>
                                                setUploadPassword(
                                                  item.id,
                                                  event.target.value,
                                                )
                                              }
                                              placeholder={W.perFilePasswordPh}
                                              autoComplete="off"
                                            />
                                            <button
                                              type="button"
                                              className="nb-transition rounded-lg border border-nb-primary/35 bg-nb-primary/15 px-3 py-2.5 text-sm font-semibold text-nb-accent hover:bg-nb-primary/25 disabled:opacity-45"
                                              disabled={
                                                mergeVerifyingId === item.id ||
                                                !item.password.trim()
                                              }
                                              onClick={() =>
                                                void verifyMergeFilePassword(
                                                  item.id,
                                                )
                                              }
                                            >
                                              {mergeVerifyingId === item.id
                                                ? W.mergePasswordVerifying
                                                : W.mergePasswordConfirm}
                                            </button>
                                            {item.mergePasswordVerified ? (
                                              <span
                                                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-cyan-500/45 bg-cyan-950/40 text-cyan-300"
                                                title={W.mergePasswordOk}
                                                aria-label={W.mergePasswordOk}
                                              >
                                                <svg
                                                  className="h-5 w-5"
                                                  fill="none"
                                                  viewBox="0 0 24 24"
                                                  stroke="currentColor"
                                                  strokeWidth={2}
                                                >
                                                  <path
                                                    strokeLinecap="round"
                                                    strokeLinejoin="round"
                                                    d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                                                  />
                                                </svg>
                                              </span>
                                            ) : null}
                                          </div>
                                        </div>
                                      ) : null}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        ) : null}

                        {showEncryptedFileWarning ? (
                          <div className="merge-hint-banner" role="alert">
                            <span
                              className="merge-hint-banner__dot"
                              aria-hidden
                            />
                            <p className="merge-hint-banner__text">
                              {W.encryptedFileWarning}
                            </p>
                          </div>
                        ) : null}

                        {selectedFeature.id === "merge" &&
                        uploads.length > 0 &&
                        (toolFilesStillInspecting ||
                          mergeHasMissingPasswords) ? (
                          <div className="merge-hint-banner" role="note">
                            <span
                              className="merge-hint-banner__dot"
                              aria-hidden
                            />
                            <p className="merge-hint-banner__text">
                              {toolFilesStillInspecting
                                ? W.mergeButtonHintInspecting
                                : W.mergeButtonHintPassword}
                            </p>
                          </div>
                        ) : null}

                        <TotalSizeWarning
                          message={totalSizeError}
                          className="field--full"
                        />
                        <PlanLimitNotice language={language} text={uploadCountNotice} source={`${selectedFeature.id}_count`} />

                        <button
                          ref={primaryActionRef}
                          data-tour="process"
                          className={mergeStaged ? "nbtn nbtn--primary nbtn--lg nbs-run" : "primary-action"}
                          type="submit"
                          disabled={submitDisabled}
                        >
                          {mergeStaged && selectedFeature.id === "merge" ? <span className="nbtn__icon" aria-hidden><StageCombine /></span> : null}
                          {submitting
                            ? premiumProcessingLane
                              ? W.processingPremium
                              : W.processing
                            : selectedFeature.buttonText}
                          {mergeStaged ? <span className="nbtn__icon" aria-hidden><StageArrow /></span> : null}
                        </button>
                      </form>
                      {/-kaydi$/.test(toolSlugForFeature(selectedFeature.id)) && (
                        <ToolHowTo slug={toolSlugForFeature(selectedFeature.id)} language={language} className="mt-5" />
                      )}
                    </div>
                    {!selectedFeatureAllowed && !demoLockShown ? (
                      <div className="absolute inset-0 z-20 flex flex-col items-center bg-nb-bg/70 px-5 text-center backdrop-blur-sm">
                        {/* Alan uzun olduğundan dikey ortalama mesajı ekranın dışına itiyordu; kaydırırken görünür kalsın diye üste yapışık. */}
                        <div className="sticky top-24 mt-12 flex flex-col items-center sm:mt-20">
                          {!subscriptionSummary && subscriptionFailed ? (
                            <>
                              <p className="text-base font-semibold text-nb-text">
                                {language === "tr" ? "Plan bilgisi alınamadı" : "Could not load your plan"}
                              </p>
                              <p className="mt-2 max-w-sm text-sm leading-relaxed text-nb-muted">
                                {language === "tr"
                                  ? "Planınız doğrulanamadığı için bu araç geçici olarak kapalı. Birkaç saniyede kendiliğinden yeniden denenir."
                                  : "This tool is temporarily closed because your plan could not be verified. We retry automatically."}
                              </p>
                              <button
                                type="button"
                                className="primary-action mt-5"
                                onClick={() => retrySubscriptionRef.current?.()}
                              >
                                {language === "tr" ? "Tekrar dene" : "Retry"}
                              </button>
                            </>
                          ) : (
                            <>
                              <p className="text-base font-semibold text-nb-text">
                                {W.proGateTitle}
                              </p>
                              <p className="mt-2 max-w-sm text-sm leading-relaxed text-nb-muted">
                                {W.proGateBody}
                              </p>
                              <button
                                type="button"
                                className="primary-action mt-5"
                                onClick={() => setUpgradeModalOpen(true)}
                              >
                                {W.proGateCta}
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ) : null}
                  </div>
                </section>
              </>
            ) : null}
            </DemoLockFrame>)}
          </div>
          {TOOLSuccessBarActive && toolProgressSuccess ? (
            <ToolSuccessBar
              W={W}
              language={language}
              success={toolProgressSuccess}
              onOpenFullPreview={(target) => {
                if (target.mergeJobId) {
                  setGatedHeroResultId(null);
                  setGatedHeroMergeJobId(target.mergeJobId);
                  setGatedHeroModalOpen(true);
                  return;
                }
                if (target.resultId) {
                  setGatedHeroMergeJobId(null);
                  setGatedHeroResultId(target.resultId);
                  setGatedHeroModalOpen(true);
                }
              }}
              onDownloadResult={queueGatedDownload}
              onDownloadMergeJob={queueMergeGatedDownload}
              onShare={setMergeShare}
              onUpgrade={openConversionUpgradeModalManual}
              onInsufficientCredits={() => setUpgradeModalOpen(true)}
              onDismiss={dismissToolSuccessBar}
            />
          ) : null}
          {TOOLSuccessBarActive ? null : mergeProgressActive && mergeJob ? (
            <MergeProgressBar
              W={W}
              language={language}
              selectedFeature={selectedFeature}
              mergeJob={mergeJob}
              indeterminate={mergeProgressIndeterminate}
              etaSeconds={mergeEtaSeconds}
              premiumLane={premiumProcessingLane}
              showCancel={showToolCancelButton}
              onCancel={handleCancelCurrentOperation}
            />
          ) : null}
          {TOOLSuccessBarActive ? null : genericToolProgressActive ? (
            <GenericToolProgressBar
              W={W}
              selectedFeature={selectedFeature}
              selectedFeatureId={selectedFeatureId}
              toolJobProgress={toolJobProgress}
              percent={genericToolPercent}
              indeterminate={genericProgressIndeterminate}
              elapsedSec={genericToolElapsedSec}
              remainingSec={genericToolRemainingSec}
              uploading={toolUploadPct !== null}
              fileMb={genericToolFileMb}
              premiumLane={premiumProcessingLane}
              showCancel={showToolCancelButton}
              onCancel={handleCancelCurrentOperation}
            />
          ) : null}
        </div>

        {/* Sol araç menüsü açıkken alt bölüm de içerik kadar içeriden başlar; yoksa solu menünün altında kalır. */}
        <div className={`mt-auto flex w-full shrink-0 flex-col transition-[padding] duration-200 ease-out ${narrowShell || toolsCollapsed ? "" : "lg:pl-72"}`}>
          <WorkspaceFooter language={language} onOpenLegal={openLegalPage} onContact={openContactModal} columnClass={`mx-auto w-full max-w-5xl px-2 sm:px-4 md:px-8 lg:max-w-6xl ${toolsCollapsed && !narrowShell ? "xl:max-w-[1760px]" : contentPanel === "cv" ? "xl:max-w-[1500px] 2xl:max-w-[1700px]" : "xl:max-w-7xl"}`} />
          {/* İşlem çubuğu ekranın altında yüzer; altbilgi çubuğun altında kalmasın diye boşluk bırakılır. */}
          {bottomToolProgressActive ? <div aria-hidden="true" className="h-44 shrink-0" /> : null}
        </div>
        </div>

        {contactModalEl}

        {scanTransferModal}
        <Suspense fallback={null}>
          <ToolAssistant language={language} autoOpen={false} onOpenTool={navigateToTool} onContact={openContactModal} onOpenPrivacy={() => openLegalPage("privacy")} />
        </Suspense>
      </div>
    </CheckoutCurrencyProvider>
  );
}

export default App;
