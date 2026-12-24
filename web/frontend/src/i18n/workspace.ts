import type { FeatureKey } from "../api/subscription";
import type { Language } from "./landing";

export const SIDEBAR_TOOL_ORDER: FeatureKey[] = [
  "split",
  "merge",
  "delete-pages",
  "rotate-pdf",
  "organize-pdf",
  "compress",
  "pdf-to-word",
  "word-to-pdf",
  "excel-to-pdf",
  "pdf-to-excel",
  "pdf-to-ppt",
  "ppt-to-pdf",
  "pdf-to-image",
  "image-to-pdf",
  "html-to-pdf",
  "pdf-to-text",
  "flatten-pdf",
  "grayscale-pdf",
  "resize-pdf",
  "flip-pdf",
  "pdf-yatay-yap",
  "pdf-tablo-buyut",
  "alternate-mix-pdf",
  "deskew-pdf",
  "form-doldur",
  "ustveri-temizle",
  "pdf-to-pdfa",
  "sayfa-duzeni",
  "imza-iste",
  "extract-images",
  "unlock-pdf",
  "watermark",
  "page-numbers",
  "repair-pdf",
  "encrypt",
];

/** PDF Sayfa Sil: çıktıda en az bir sayfa zorunludur. */
export const PDF_DELETE_LEAVE_AT_LEAST_ONE_MSG =
  "En az bir sayfa kalmalıdır. Tüm sayfaları silemezsiniz.";

/** Araç kategorileri — mobil/tablet araç gezgini bunları başlıklı bölümlere ayırır. */
export type ToolCategoryId =
  | "organize"
  | "convert"
  | "optimize"
  | "annotate"
  | "secure";

export const TOOL_CATEGORY_LABELS: Record<
  ToolCategoryId,
  { tr: string; en: string }
> = {
  organize: { tr: "Düzenle", en: "Organize" },
  convert: { tr: "Dönüştür", en: "Convert" },
  optimize: { tr: "İyileştir", en: "Optimize" },
  annotate: { tr: "İşaretle", en: "Annotate" },
  secure: { tr: "Güvenlik", en: "Security" },
};

/**
 * Araçların kategori → araç eşlemesi. Sıralama hem kategorilerin hem de
 * kategori içindeki araçların gösterim sırasını belirler.
 */
export const TOOL_CATEGORIES: { id: ToolCategoryId; tools: FeatureKey[] }[] = [
  {
    id: "organize",
    tools: ["merge", "split", "organize-pdf", "delete-pages", "rotate-pdf", "resize-pdf", "flip-pdf", "pdf-yatay-yap", "pdf-tablo-buyut", "alternate-mix-pdf", "sayfa-duzeni"],
  },
  {
    id: "convert",
    tools: [
      "pdf-to-word",
      "word-to-pdf",
      "pdf-to-excel",
      "excel-to-pdf",
      "pdf-to-ppt",
      "ppt-to-pdf",
      "pdf-to-image",
      "image-to-pdf",
      "extract-images",
      "html-to-pdf",
      "pdf-to-text",
      "pdf-to-pdfa",
    ],
  },
  {
    id: "optimize",
    tools: ["compress", "flatten-pdf", "grayscale-pdf", "deskew-pdf", "repair-pdf"],
  },
  {
    id: "annotate",
    tools: ["watermark", "page-numbers", "form-doldur"],
  },
  {
    id: "secure",
    tools: ["encrypt", "unlock-pdf", "ustveri-temizle", "imza-iste"],
  },
];

export function toolCategoryLabel(id: ToolCategoryId, lang: Language): string {
  return TOOL_CATEGORY_LABELS[id][lang];
}

/**
 * Verilen (etkin/görünür) araç listesini kategori bölümlerine ayırır. Yalnızca
 * `toolOrder` içinde bulunan araçlar dahil edilir; hiçbir kategoriye girmeyen
 * araçlar listenin sonunda "other" bölümünde toplanır. Boş kategoriler atlanır.
 */
export function groupToolsByCategory(
  toolOrder: FeatureKey[],
): { id: ToolCategoryId | "other"; tools: FeatureKey[] }[] {
  const visible = new Set(toolOrder);
  const used = new Set<FeatureKey>();
  const groups: { id: ToolCategoryId | "other"; tools: FeatureKey[] }[] = [];

  for (const cat of TOOL_CATEGORIES) {
    const tools = cat.tools.filter((t) => visible.has(t));
    tools.forEach((t) => used.add(t));
    if (tools.length) {
      groups.push({ id: cat.id, tools });
    }
  }

  const leftovers = toolOrder.filter((t) => !used.has(t));
  if (leftovers.length) {
    groups.push({ id: "other", tools: leftovers });
  }

  return groups;
}

const SB: Record<FeatureKey, { tr: string; en: string }> = {
  split: { tr: "PDF Böl", en: "Split PDF" },
  merge: { tr: "PDF Birleştir", en: "Merge PDF" },
  "pdf-to-word": { tr: "PDF'ten Word'e", en: "PDF to Word" },
  "word-to-pdf": { tr: "Word'den PDF'e", en: "Word to PDF" },
  "excel-to-pdf": { tr: "Excel'den PDF'e", en: "Excel to PDF" },
  "pdf-to-excel": { tr: "PDF'ten Excel'e", en: "PDF to Excel" },
  compress: { tr: "PDF Sıkıştır", en: "Compress PDF" },
  encrypt: { tr: "PDF Şifrele", en: "Encrypt PDF" },
  "delete-pages": { tr: "Sayfa Sil", en: "Delete Pages" },
  "rotate-pdf": { tr: "PDF Döndür", en: "Rotate PDF" },
  "organize-pdf": { tr: "Sayfa Sırala", en: "Reorder Pages" },
  "unlock-pdf": { tr: "Şifre Kaldır", en: "Unlock PDF" },
  watermark: { tr: "Filigran Ekle", en: "Add Watermark" },
  "page-numbers": { tr: "Sayfa Numarası", en: "Page Numbers" },
  "repair-pdf": { tr: "PDF Onar", en: "Repair PDF" },
  "pdf-to-ppt": { tr: "PDF'ten PowerPoint'e", en: "PDF to PowerPoint" },
  "ppt-to-pdf": { tr: "PowerPoint'ten PDF'e", en: "PowerPoint to PDF" },
  "pdf-to-image": { tr: "PDF'ten Görsele", en: "PDF to Image" },
  "image-to-pdf": { tr: "Görselden PDF'e", en: "Image to PDF" },
  "html-to-pdf": { tr: "HTML'den PDF'e", en: "HTML to PDF" },
  "pdf-to-text": { tr: "PDF'ten Metne", en: "PDF to Text" },
  "flatten-pdf": { tr: "PDF Düzleştir", en: "Flatten PDF" },
  "grayscale-pdf": { tr: "PDF Siyah-Beyaz Yap", en: "Grayscale PDF" },
  "resize-pdf": { tr: "PDF Sayfa Boyutunu Değiştir", en: "Resize PDF Pages" },
  "flip-pdf": { tr: "PDF Çevir (Ayna)", en: "Flip PDF" },
  "pdf-yatay-yap": { tr: "PDF Yatay Yap", en: "PDF to Landscape" },
  "pdf-tablo-buyut": { tr: "PDF Tablo Büyüt", en: "Enlarge PDF Table" },
  "alternate-mix-pdf": { tr: "PDF Sırayla Birleştir", en: "Alternate & Mix PDF" },
  "deskew-pdf": { tr: "PDF Eğri Taramayı Düzelt", en: "Deskew PDF" },
  "form-doldur": { tr: "PDF Form Doldur", en: "Fill PDF Form" },
  "ustveri-temizle": { tr: "PDF Gizli Bilgi Temizle", en: "Remove PDF Metadata" },
  "pdf-to-pdfa": { tr: "PDF'ten PDF/A'ya (Arşiv)", en: "PDF to PDF/A (Archive)" },
  "sayfa-duzeni": { tr: "PDF Sayfa Düzeni", en: "PDF Page Layout" },
  "imza-iste": { tr: "İmza İste", en: "Request Signature" },
  "extract-images": { tr: "Görselleri Çıkar", en: "Extract Images" },
};

export function sidebarToolLabel(id: FeatureKey, lang: Language): string {
  return SB[id][lang];
}

export function ws(lang: Language) {
  const tr = lang === "tr";
  return {
    homeNav: tr ? "Ana Sayfa" : "Home",
    langSection: tr ? "Dil" : "Language",
    emptyStateTitle: tr ? "Henüz işlem yapılmadı" : "Nothing here yet",
    emptyStateHint: tr
      ? "İşlem başlatmak için yukarıdan dosya seçin. Dosya eklendiğinde burada listelenir."
      : "Choose a file above to start. Selected files appear here.",
    mergeReorderHint: tr
      ? "Dosya satırını sürükleyerek sırayı değiştirin veya okları kullanın. Liste uzunsa sürüklerken kenara yaklaştığınızda liste kayar. Birleştirme bu sıraya göre yapılır."
      : "Drag a file row to reorder, or use the arrows. Near the top or bottom edge of the list, the list scrolls while you drag. Merge follows this order.",
    mergeDragHandle: tr
      ? "Sırayı değiştirmek için sürükleyin"
      : "Drag to reorder",
    featureLockedBadge: tr ? "Kilit" : "Locked",
    /** Limitsiz Pro — navbar / compact surfaces. */
    unlimitedSidebarBadge: tr ? "∞ LİMİTSİZ" : "∞ UNLIMITED",
    unlimitedAccessActive: tr
      ? "Limitsiz Erişim Aktif"
      : "Unlimited access active",
    filePick: tr ? "Dosya Seç" : "Choose file",
    fileAdd: tr ? "Dosya Ekle" : "Add file",
    selectedFiles: tr ? "Seçilen dosyalar" : "Selected files",
    remove: tr ? "Kaldır" : "Remove",
    up: tr ? "Yukarı" : "Up",
    down: tr ? "Aşağı" : "Down",
    pagesLabel: tr ? "Sayfa numaraları" : "Page numbers",
    pagesPlaceholder: tr ? "Örn: 1,2,3 veya 1-4,7" : "e.g. 1,2,3 or 1-4,7",
    splitModeLabel: tr ? "Seçtiğiniz sayfaları nasıl almak istersiniz?" : "How would you like to get your selected pages?",
    splitModeSingle: tr ? "Tek PDF'de birleştir" : "Single merged PDF",
    splitModeSeparate: tr ? "Ayrı ayrı kaydet (ZIP)" : "Separate files (ZIP)",
    splitPickerOpen: tr ? "Düzenle" : "Edit",
    splitPickerWaitHint: tr
      ? "PDF yükleyip sayfa bilgisinin gelmesini bekleyin."
      : "Upload a PDF and wait for page metadata to load.",
    sourcePassword: tr ? "Kaynak PDF şifresi" : "Source PDF password",
    sourcePasswordHint: tr
      ? "PDF şifreliyse açmak için parola gerekir."
      : "Required if the PDF is password-protected.",
    newPdfPassword: tr ? "Yeni PDF şifresi" : "New PDF password",
    newPdfPasswordPh: tr ? "Yeni parola girin" : "Enter new password",
    perFilePassword: tr ? "Bu dosyanın şifresi" : "Password for this file",
    perFilePasswordPh: tr ? "PDF parolasını girin" : "Enter PDF password",
    mergeEncryptedAlert: tr
      ? "Bu dosya şifre korumalı. Lütfen PDF parolasını girin."
      : "This file is password protected. Please enter the PDF password.",
    mergeClearAll: tr ? "Tüm dosyaları temizle" : "Clear all files",
    mergeDuplicateFileTitle: tr ? "Dosya zaten listede" : "File already added",
    mergeDuplicateFileDetail: tr
      ? "Seçtiğiniz PDF bu birleştirme listesinde zaten yer almaktadır; aynı dosya iki kez eklenmez."
      : "This PDF is already in the merge list; duplicate files are not added.",
    mergePasswordConfirm: tr ? "Parolayı doğrula" : "Verify password",
    mergePasswordVerifying: tr ? "Doğrulanıyor…" : "Verifying…",
    mergePasswordWrong: tr
      ? "Girdiğiniz parola bu PDF için geçerli değildir. Lütfen dosya sahibi tarafından tanımlanan parolayı kontrol edin."
      : "The password entered is not valid for this PDF. Please check the document password and try again.",
    mergePasswordOk: tr ? "Parola doğrulandı" : "Password verified",
    usageUnlimited: tr ? "—" : "—",
    usageDailyHeading: tr ? "Kullanım özeti" : "Usage summary",
    creditDashboardKicker: tr ? "HESABINIZ" : "YOUR ACCOUNT",
    creditDashboardPlanLabel: tr ? "Plan" : "Plan",
    creditDashboardSubscriptionLabel: tr ? "Abonelik" : "Subscription",
    creditDashboardSubscriptionActive: tr ? "Aktif" : "Active",
    creditDashboardSubscriptionFree: tr ? "Ücretsiz" : "Free",
    creditDashboardUnlimitedPlanNote: tr ? "" : "",
    creditDashboardRecentHeading: tr
      ? "Son 10 hareket"
      : "Recent activity (last 10)",
    creditDashboardRecentLoading: tr
      ? "Hareketler yükleniyor..."
      : "Loading activity...",
    creditPackBuyCta: tr ? "Satın Al" : "Buy",
    creditDashboardBuyingCredits: tr ? "Satın alınıyor..." : "Purchasing...",
    creditTxTypeConsume: tr ? "Kullanım" : "Use",
    creditTxTypeBonus: tr ? "Bonus" : "Bonus",
    creditTxTypeRefund: tr ? "İade" : "Refund",
    creditTxToolLabel: (toolId: string) =>
      tr ? `Araç: ${toolId}` : `Tool: ${toolId}`,
    usageUsedTodayLine: (used: number, limit: number) =>
      tr ? `İşlem: ${used} / ${limit}` : `Operations: ${used} / ${limit}`,
    usageSoftTierLine: (used: number, fastRuns: number) =>
      tr
        ? `İşlem: ${used} (ilk ${fastRuns} öncelikli)`
        : `Operations: ${used} (first ${fastRuns} prioritized)`,
    usageCountOfLimit: (used: number, limit: number) =>
      tr ? `${used} / ${limit} işlem` : `${used} / ${limit} ops`,
    usageRemainingLine: (n: number) => (tr ? `Kalan: ${n}` : `Remaining: ${n}`),
    usageNoDailyCapLine: tr ? "Kota sınırı yok" : "No quota cap",
    proBenefitQuality: tr
      ? "Küçük paketle başlayıp ihtiyaca göre büyütebilirsiniz."
      : "Start with a small pack and scale up as volume grows.",
    proBenefitTagUnlimited: tr ? "Anında" : "Instant",
    validationPagesNeedPassword: tr
      ? "Sayfa sınırını doğrulamak için önce PDF parolasını girin."
      : "Enter the PDF password first to validate page numbers against the document.",
    inspectFailedTitle: tr ? "PDF ön kontrolü başarısız" : "PDF preview failed",
    inspectFailedDetail: tr
      ? "Sunucuya bağlanılamıyor veya dosya okunamadı. API adresini ve sunucuyu kontrol edin."
      : "Could not reach the server or read the file. Check API URL and that the backend is running.",
    inspecting: tr ? "PDF kontrol ediliyor…" : "Checking PDF…",
    encryptedBadge: tr ? "Şifreli PDF" : "Encrypted PDF",
    ready: tr ? "Hazır" : "Ready",
    compressEstimateLine: (minPct: number, maxPct: number) =>
      tr
        ? `Beklenen küçülme: %${minPct}–${maxPct}`
        : `Expected reduction: ${minPct}–${maxPct}%`,
    compressEstimateTooltip: tr
      ? "Bu dosyanın içeriğine bakılarak hesaplandı; kazanç görsellerden gelir."
      : "Calculated from this file's content; savings come from images.",
    /** Sonuç ekranı: gerçekten ne kazanıldı. */
    compressResultGain: (from: string, to: string, pct: number) =>
      tr
        ? `${from} → ${to} · %${pct} küçüldü`
        : `${from} → ${to} · ${pct}% smaller`,
    // Sonuç ekranı açıklamaları: aracın NE yaptığını ve NE yapmadığını söyler; kullanıcı
    // çıktının girdiyle neden aynı/benzer göründüğünü merak etmesin.
    deskewResultNote: tr
      ? "Eğri taranmış sayfalar düzeltildi. Yazı katmanlı sayfalara ve zaten düz olanlara dokunulmadı. Düzeltilen sayfalar resim olarak kalır (yazı seçilemez); yazı seçilsin istersen «Aranabilir PDF» aracını kullan."
      : "Crooked scanned pages were straightened. Pages with a text layer and pages that were already straight were left untouched. Corrected pages stay images (text not selectable); use «Searchable PDF» if you need selectable text.",
    repairResultNote: tr
      ? "Dosyanın yapısı yeniden kuruldu ve kurtarılabilen içerik korundu. Sayfa sayısını ve içeriği gözle kontrol et; dosya zaten sağlamsa çıktı özgününe çok benzer. Emin olana kadar özgün dosyayı silme."
      : "The file structure was rebuilt and recoverable content was kept. Check the page count and content; if the file was already healthy the result will look almost identical to the original. Keep the original until you are sure.",
    compressResultNoGain: tr
      ? "Bu dosya daha fazla küçültülemedi: içeriği zaten sıkıştırılmış durumdaydı."
      : "This file could not be reduced further: its content was already compressed.",
    compressTargetLabel: tr ? "Hedef boyut" : "Target size",
    compressTargetNone: tr ? "Yok — kaliteyi ben seçerim" : "None — I will pick the quality",
    compressTargetHint: tr
      ? "Sınırın altına inen en yüksek kaliteyi arar. İnemezse bunu açıkça söyler; boyutu tutturmak için sessizce bozmaz."
      : "Finds the highest quality that fits under the limit. If it cannot, it says so; it never quietly degrades the file to hit the number.",
    compressTargetBatchNote: tr
      ? "Hedef boyut tek dosyada çalışır; birden çok dosyada kalite menüsü kullanılır."
      : "Target size works on a single file; with several files the quality menu is used.",
    compressRasterLabel: tr
      ? "Hedefe inemezse sayfaları görüntüye çevir (yazı seçilemez ve aranamaz olur)"
      : "If it cannot reach the target, turn pages into images (text becomes unselectable and unsearchable)",
    compressQualityDisabledByTarget: tr
      ? "Hedef boyut seçiliyken kalite kademesini araç kendisi belirler."
      : "While a target size is set, the tool chooses the quality level itself.",
    compressTargetReached: (from: string, to: string, target: string) =>
      tr
        ? `${from} → ${to} · hedef olan ${target} altına inildi`
        : `${from} → ${to} · got under the ${target} target`,
    compressTargetAlready: (size: string, target: string) =>
      tr
        ? `Dosya zaten ${size}; hedef olan ${target} altında olduğu için değiştirilmedi.`
        : `The file is already ${size}, under the ${target} target, so it was left unchanged.`,
    compressTargetMissed: (to: string, target: string, rasterAllowed: boolean) =>
      tr
        ? `Hedef olan ${target} altına inilemedi. En küçük hâli ${to}. ` +
          (rasterAllowed
            ? "Daha fazla küçültmek sayfaları okunamaz hâle getirirdi. Hedefi yükseltmeyi, gereksiz sayfaları silmeyi ya da belgeyi ikiye bölmeyi deneyin."
            : "Daha fazla küçültmek için «Hedefe inemezse sayfaları görüntüye çevir» kutusunu işaretleyip yeniden deneyebilir, hedefi yükseltebilir ya da gereksiz sayfaları silebilirsiniz.")
        : `Could not get under the ${target} target. The smallest result is ${to}. ` +
          (rasterAllowed
            ? "Going smaller would make the pages unreadable. Try a higher target, delete pages you do not need, or split the document in two."
            : "To go further you can tick \"turn pages into images\" and run again, raise the target, or delete pages you do not need."),
    compressSignatureNote: tr
      ? "Küçülttükten sonra imza, kaşe ve küçük yazıların okunaklı kaldığını kontrol edin."
      : "After shrinking, check that signatures, stamps and small print are still legible.",
    compressRasterNote: tr
      ? "Sayfalar görüntüye çevrildi: yazı artık seçilemez, kopyalanamaz ve aranamaz."
      : "Pages were turned into images: the text can no longer be selected, copied or searched.",
    compressTextHeavyNote: tr
      ? "Bu PDF metin ağırlıklı: içindeki metin zaten sıkıştırılmış geldiği için kazanç sınırlı olur. Kalite kademesi yalnızca görselleri etkiler."
      : "This PDF is text-heavy: its text is already compressed, so savings are limited. The quality level only affects images.",
    notesTitle: tr ? "Web sürümü notları" : "Web edition notes",
    platform: tr ? "Platform" : "Platform",
    tesseract: tr ? "Tesseract" : "Tesseract",
    notConfigured: tr ? "yapılandırılmadı" : "not configured",
    processing: tr ? "İŞLEM SÜRÜYOR…" : "PROCESSING…",
    processingQueued: tr ? "İŞLEM SÜRÜYOR…" : "PROCESSING…",
    processingPremium: tr ? "İŞLEM SÜRÜYOR…" : "PROCESSING…",
    mergeProgressPreparing: tr ? "Dosyalar hazırlanıyor…" : "Preparing files…",
    mergeProgressStarting: tr ? "İstek gönderiliyor…" : "Sending request…",
    mergeProgressQueueFree: tr
      ? "Birleştirme hazırlanıyor…"
      : "Preparing merge…",
    mergeProgressQueuePremium: tr
      ? "Birleştirme hazırlanıyor…"
      : "Preparing merge…",
    toolProgressSub: tr
      ? "Tamamlanınca dosya indirilecek."
      : "The file will download when ready.",
    toolProgressSubQueueFree: tr
      ? "Tamamlanınca dosya indirilecek."
      : "The file will download when ready.",
    toolProgressSubPremium: tr
      ? "Tamamlanınca dosya indirilecek."
      : "The file will download when ready.",
    toolProgressPhaseQueueFree: tr
      ? "İşlem sunucuda başlatılıyor…"
      : "Starting work on the server…",
    toolProgressPhaseHandoff: tr
      ? "İşlem sunucuda başlatılıyor…"
      : "Starting work on the server…",
    toolProgressPhaseUploading: tr
      ? "Dosya yükleniyor…"
      : "Uploading file…",
    inspectingSlowHint: tr
      ? "Dosya büyük olduğu için kontrol uzun sürüyor, lütfen bekleyin."
      : "The file is large, so checking takes a while. Please wait.",
    inspectFailedBadge: tr
      ? "Dosya kontrol edilemedi; yine de deneyebilirsiniz"
      : "File could not be checked; you can still try",
    toolProgressPhaseAnalyzing: tr
      ? "Dosya analiz ediliyor…"
      : "Analyzing file…",
    toolProgressPhaseCompressing: tr
      ? "Sıkıştırma uygulanıyor…"
      : "Applying compression…",
    toolProgressPhaseProcessing: tr ? "İşlem uygulanıyor…" : "Processing…",
    toolProgressPhaseFinishing: tr ? "Son işlemler…" : "Finalizing…",
    toolProgressPhaseMerging: tr ? "PDF'ler birleştiriliyor…" : "Merging PDFs…",
    toolProgressSuccessTitle: tr ? "İşlem tamamlandı" : "Completed",
    toolDownloadAgain: tr ? "Tekrar indir" : "Download again",
    toolProgressDismiss: tr ? "Kapat" : "Dismiss",
    toolProgressLargeFileHint: (mb: number) =>
      tr
        ? `Dosya büyük (~${mb.toFixed(1)} MB); sunucuda işlem uzun sürebilir.`
        : `Large file (~${mb.toFixed(1)} MB); server processing may take longer.`,
    toolProgressElapsed: (sec: number) =>
      tr ? `Geçen süre: ${sec} sn` : `Elapsed: ${sec}s`,
    mergeStatus: tr ? "Durum" : "Status",
    mergeEtaLine: (totalSec: number) => {
      const s = Math.max(0, Math.round(totalSec));
      if (!tr) {
        if (s < 60) {
          return `Est. ~${s}s remaining`;
        }
        return `Est. ~${Math.floor(s / 60)}m ${s % 60}s remaining`;
      }
      if (s < 60) {
        return `Tahmini kalan: ~${s} sn`;
      }
      return `Tahmini kalan: ~${Math.floor(s / 60)} dk ${s % 60} sn`;
    },
    mergeToastFailedTitle: tr ? "Birleştirme başarısız" : "Merge failed",
    mergeToastFailedGeneric: tr
      ? "PDF birleştirme sırasında hata oluştu."
      : "An error occurred while merging PDFs.",
    mergeToastQueued: tr
      ? "Birleştirme sırası oluşturuldu"
      : "Merge job queued",
    mergeToastRunning: tr ? "Birleştirme sürüyor" : "Merging…",
    mergeToastSuccessTitle: tr ? "İşlem tamamlandı" : "Done",
    mergeToastSuccessBody: tr
      ? "Birleştirilen PDF indirildi."
      : "Merged PDF downloaded.",
    mergeToastPollErrorTitle: tr
      ? "İlerleme bilgisi alınamadı"
      : "Could not read progress",
    mergeToastPollErrorDetail: tr
      ? "Birleştirme durumu alınamadı."
      : "Merge status could not be loaded.",
    mergeToastDownloadErrorTitle: tr
      ? "İndirme tamamlanamadı"
      : "Download failed",
    toolRunCancel: tr ? "İptal" : "Cancel",
    toolRunCancelledInfo: tr
      ? "İşlem iptal edildi."
      : "The operation was cancelled.",
    mergeJobSessionLostTitle: tr
      ? "Birleştirme oturumu bulunamadı"
      : "Merge session not found",
    mergeJobSessionLostDetail: tr
      ? "Sunucu yeniden başlamış veya oturum süresi dolmuş olabilir. Lütfen tekrar deneyin."
      : "The server may have restarted or the session may have expired. Please try again.",
    mergeFileProgress: (cur: number, tot: number, name: string) => {
      const a = Math.max(1, cur);
      const b = Math.max(1, tot);
      const n = name.trim();
      if (tr) {
        return n ? `Dosya ${a}/${b}: ${n}` : `Dosya ${a}/${b}`;
      }
      return n ? `File ${a}/${b}: ${n}` : `File ${a}/${b}`;
    },
    resultCreatedUtc: (s: string) =>
      tr ? `Oluşturulma (UTC): ${s}` : `Created (UTC): ${s}`,
    pdfExcelWarningTitle: tr
      ? "Tablo yapısı uyarısı"
      : "Table structure notice",
    pdfExcelWarningBody: tr
      ? "PDF’inizde net bir tablo yapısı yoksa Excel çıktısı dağınık olabilir. Devam etmek istiyor musunuz?"
      : "If your PDF has no clear table structure, the Excel file may be messy. Continue?",
    pdfExcelWarningConfirm: tr ? "Evet, devam" : "Yes, continue",
    mergeButtonHintInspecting: tr
      ? "Ön kontrol tamamlanana kadar birleştirme kapalı — tüm satırlarda Hazır görün."
      : "Merge unlocks after the quick check — every row should show Ready.",
    mergeButtonHintPassword: tr
      ? "Şifreli dosyalarda önce Parolayı doğrula — ardından birleştirme açılır."
      : "For locked files, use Verify password first — then merge enables.",
    encryptedFileWarning: tr
      ? "Listede şifreli PDF var — işleme devam etmek için aşağıdaki şifre alanını doldurun."
      : "Your file list contains a password-protected PDF — fill in the password field below to continue.",
    validationPagesRequired: tr
      ? "Sayfa numaralarını girin."
      : "Enter page numbers.",
    validationPagesInvalid: tr
      ? "Geçerli bir sayfa listesi girin."
      : "Enter a valid page list.",
    validationRangeInvalid: (token: string) =>
      tr ? `Geçersiz aralık: ${token}` : `Invalid range: ${token}`,
    validationRangeOrder: (token: string) =>
      tr
        ? `Başlangıç bitişten büyük olamaz: ${token}`
        : `Start cannot exceed end: ${token}`,
    validationPageInvalid: (token: string) =>
      tr ? `Geçersiz sayfa: ${token}` : `Invalid page: ${token}`,
    validationPageTooHigh: (max: number) =>
      tr
        ? `PDF yalnızca ${max} sayfa içeriyor; girdiğiniz sayfalar bu sınırı aşıyor.`
        : `This PDF has only ${max} page(s); your selection exceeds that.`,
    filePickNoteSingle: tr
      ? "Tek dosya seçerek devam edin."
      : "Select a single file to continue.",
    filePickNoteMulti: tr
      ? "Birden fazla dosya seçebilirsiniz."
      : "You can select multiple files.",
    filePickNoteAppend: tr
      ? "Yeni seçilen dosyalar listenin sonuna eklenir."
      : "New files are appended to the list.",
    upgradeNudgeAria: tr ? "Plan yükseltme önerisi" : "Plan upgrade suggestion",
    upgradeNudgeTierBody: (tier: number) =>
      tr
        ? `Daha fazla işlem için planınızı yükseltin (seviye ${tier}).`
        : `Upgrade your plan for more operations (tier ${tier}).`,
    upgradeNudgeContinueFree: tr ? "Ücretsiz devam et" : "Continue free",
    upgradeNudgeUpgradeInstant: tr ? "Planı Yükselt" : "Upgrade plan",
    proGateTitle: tr
      ? "Bu araç planınızda mevcut değil"
      : "This tool is not available on your plan",
    proGateBody: tr
      ? "Daha üst bir plana geçerek tüm araçlara erişin."
      : "Upgrade to a higher plan to access all tools.",
    proGateCta: tr ? "Planları Gör" : "View Plans",
    toolProgressNativeDownloadHint: tr
      ? "Dosya indirildi. Tarayıcınızın indirme klasörünü kontrol edin."
      : "File downloaded. Check your browser's downloads folder.",
    navbarCreditsLabel: tr ? "İşlemler" : "Operations",
    navbarUpgrade: tr ? "Yükselt" : "Upgrade",
    lockedFeatureTooltip: tr
      ? "Bu araç planınızda mevcut değil. Yükseltmek için tıklayın."
      : "This tool is not available on your plan. Click to upgrade.",
  };
}

export type UpgradeNudgeTierWeb = 0 | 1 | 2 | 3;

/**
 * Legacy export retained for compatibility. Nudges are driven by credit
 * balance in `App.tsx`; this always returns 0.
 */
export function computeUpgradeNudgeTierWeb(_input: {
  planIsFree?: boolean;
  softFrictionAfterOps?: number;
  usedToday?: number;
  throttleEventsToday?: number;
  lifetimeThrottleEvents?: number;
  lifetimeTotalOps?: number;
}): UpgradeNudgeTierWeb {
  void _input;
  return 0;
}

export function featureCopy(
  id: FeatureKey,
  lang: Language,
): { title: string; description: string; button: string } {
  const tr = lang === "tr";
  const map: Record<
    FeatureKey,
    { title: string; description: string; button: string }
  > = {
    split: {
      title: tr ? "PDF Böl" : "Split PDF",
      description: tr
        ? "Uzun bir PDF'ten yalnız ihtiyacınız olan sayfaları alıp ayrı bir dosya yapar."
        : "Takes just the pages you need out of a long PDF and saves them as a new file.",
      button: tr ? "Sayfaları Ayır" : "Split Pages",
    },
    merge: {
      title: tr ? "PDF Birleştir" : "Merge PDF",
      description: tr
        ? "Ayrı ayrı duran PDF dosyalarını sizin dizdiğiniz sırayla tek dosya yapar."
        : "Joins separate PDF files into one, in the order you choose.",
      button: tr ? "PDF'leri Birleştir" : "Merge PDFs",
    },
    "pdf-to-word": {
      title: tr ? "PDF'ten Word'e" : "PDF to Word",
      description: tr
        ? "PDF'i, yazılarını değiştirebileceğiniz bir Word dosyasına çevirir."
        : "Turns a PDF into a Word file whose text you can edit.",
      button: tr ? "Word'e Çevir" : "Convert to Word",
    },
    "word-to-pdf": {
      title: tr ? "Word'den PDF'e" : "Word to PDF",
      description: tr
        ? "Word dosyasını, her cihazda aynı görünen bir PDF yapar."
        : "Turns a Word file into a PDF that looks the same on every device.",
      button: tr ? "PDF'e Çevir" : "Convert to PDF",
    },
    "excel-to-pdf": {
      title: tr ? "Excel'den PDF'e" : "Excel to PDF",
      description: tr
        ? "Excel tablonuzu, gönderince bozulmayan bir PDF yapar."
        : "Turns your spreadsheet into a PDF that keeps its layout when shared.",
      button: tr ? "PDF'e Çevir" : "Convert to PDF",
    },
    "pdf-to-excel": {
      title: tr ? "PDF'ten Excel'e" : "PDF to Excel",
      description: tr
        ? "PDF'teki tabloları, hesap yapabileceğiniz Excel dosyasına aktarır."
        : "Moves tables from a PDF into an Excel file you can calculate with.",
      button: tr ? "Excel'e Çevir" : "Convert to Excel",
    },
    compress: {
      title: tr ? "PDF Sıkıştır" : "Compress PDF",
      description: tr
        ? "PDF dosyasının boyutunu (MB) küçültür; e-postaya ya da başvuru sitesine sığsın diye."
        : "Makes a PDF file smaller in MB so it fits in an email or upload form.",
      button: tr ? "PDF'i Sıkıştır" : "Compress PDF",
    },
    encrypt: {
      title: tr ? "PDF Şifrele" : "Encrypt PDF",
      description: tr
        ? "PDF'e parola koyar; parolayı bilmeyen dosyayı açamaz."
        : "Puts a password on a PDF so only people who know it can open it.",
      button: tr ? "PDF'i Şifrele" : "Encrypt PDF",
    },
    "delete-pages": {
      title: tr ? "Sayfa Sil" : "Delete Pages",
      description: tr
        ? "PDF'teki gereksiz sayfaları atar; kalan sayfalar yeni dosya olarak iner."
        : "Throws away pages you do not need and gives you the rest as a new file.",
      button: tr ? "Sayfaları Sil" : "Delete Pages",
    },
    "rotate-pdf": {
      title: tr ? "PDF Döndür" : "Rotate PDF",
      description: tr
        ? "Yan ya da ters duran sayfaları okunacak şekilde düz çevirir."
        : "Turns sideways or upside-down pages so you can read them.",
      button: tr ? "Sayfaları Döndür" : "Rotate Pages",
    },
    "organize-pdf": {
      title: tr ? "Sayfa Sırala" : "Reorder Pages",
      description: tr
        ? "PDF'in sayfalarının yerini değiştirir. Örneğin sondaki sayfayı en başa alabilirsiniz."
        : "Changes the order of pages, for example moving the last page to the front.",
      button: tr ? "Sayfaları Sırala" : "Reorder Pages",
    },
    "unlock-pdf": {
      title: tr ? "Şifre Kaldır" : "Unlock PDF",
      description: tr
        ? "Parolasını bildiğiniz PDF'in şifresini kaldırır; bir daha sormaz."
        : "Removes the password from a PDF you know the password to.",
      button: tr ? "Kilidi Aç" : "Unlock PDF",
    },
    watermark: {
      title: tr ? "Filigran Ekle" : "Add Watermark",
      description: tr
        ? "Her sayfanın üzerine «GİZLİ», «TASLAK» ya da adınız gibi bir yazı basar."
        : "Stamps text such as CONFIDENTIAL, DRAFT or your name on every page.",
      button: tr ? "Filigran Ekle" : "Add Watermark",
    },
    "page-numbers": {
      title: tr ? "Sayfa Numarası" : "Page Numbers",
      description: tr
        ? "Her sayfanın altına ya da üstüne 1, 2, 3 diye sayfa numarası yazar."
        : "Writes 1, 2, 3 page numbers at the top or bottom of every page.",
      button: tr ? "Sayfa Numarası Ekle" : "Add Page Numbers",
    },
    "repair-pdf": {
      title: tr ? "PDF Onar" : "Repair PDF",
      description: tr
        ? "Açılmayan ya da hata veren PDF dosyasını kurtarmayı dener."
        : "Tries to rescue a PDF that will not open or shows errors.",
      button: tr ? "PDF'i Onar" : "Repair PDF",
    },
    "pdf-to-ppt": {
      title: tr ? "PDF'ten PowerPoint'e" : "PDF to PowerPoint",
      description: tr
        ? "PDF'in her sayfasını bir sunum slaytı yapar. Sayfalar resim olarak konur, yazıları değiştirilemez."
        : "Makes each PDF page a slide. Pages are placed as pictures, so their text cannot be edited.",
      button: tr ? "PowerPoint'e Çevir" : "Convert to PowerPoint",
    },
    "ppt-to-pdf": {
      title: tr ? "PowerPoint'ten PDF'e" : "PowerPoint to PDF",
      description: tr
        ? "PowerPoint sunumunu, her cihazda aynı görünen PDF yapar."
        : "Turns a PowerPoint presentation into a PDF that looks the same everywhere.",
      button: tr ? "PDF'e Çevir" : "Convert to PDF",
    },
    "pdf-to-image": {
      title: tr ? "PDF'ten Görsele" : "PDF to Image",
      description: tr
        ? "PDF'in her sayfasını ayrı bir resim (JPG veya PNG) olarak kaydeder."
        : "Saves every PDF page as a separate JPG or PNG picture.",
      button: tr ? "Görsellere Çevir" : "Convert to Images",
    },
    "image-to-pdf": {
      title: tr ? "Görselden PDF'e" : "Image to PDF",
      description: tr
        ? "Fotoğraflarınızı sırayla dizip tek bir PDF dosyası yapar."
        : "Puts your photos in order into a single PDF file.",
      button: tr ? "PDF'e Çevir" : "Convert to PDF",
    },
    "html-to-pdf": {
      title: tr ? "HTML'den PDF'e" : "HTML to PDF",
      description: tr
        ? "Bir web sayfasının adresini yazarsınız, sayfa PDF olarak iner."
        : "Type a web page address and download the page as a PDF.",
      button: tr ? "PDF Oluştur" : "Create PDF",
    },
    "pdf-to-text": {
      title: tr ? "PDF'ten Metne" : "PDF to Text",
      description: tr
        ? "PDF'teki yazıları, kopyalayıp kullanabileceğiniz düz metin olarak verir."
        : "Gives you the writing in a PDF as plain text you can copy.",
      button: tr ? "Metin Çıkar" : "Extract Text",
    },
    "imza-iste": {
      title: tr ? "İmza İste" : "Request Signature",
      description: tr
        ? "Belgeyi imzalaması için başka birine bağlantı olarak gönderir; imzalanmış hali size gelir."
        : "Sends a document to someone else to sign by link; the signed copy comes back to you.",
      button: tr ? "İmza İste" : "Request Signature",
    },
    "sayfa-duzeni": {
      title: tr ? "PDF Sayfa Düzeni" : "PDF Page Layout",
      description: tr
        ? "Birkaç sayfayı tek kâğıda küçülterek basar (kâğıt tasarrufu) ya da katlanınca kitapçık olacak şekilde dizer."
        : "Prints several pages on one sheet to save paper, or lays them out as a foldable booklet.",
      button: tr ? "Sayfaları Düzenle" : "Apply Layout",
    },
    "pdf-to-pdfa": {
      title: tr ? "PDF'ten PDF/A'ya (Arşiv)" : "PDF to PDF/A (Archive)",
      description: tr
        ? "Resmi kurumların arşiv için istediği PDF/A biçimine çevirir; belge yıllar sonra da aynı görünür."
        : "Converts to the PDF/A archive format offices ask for, so it looks the same years later.",
      button: tr ? "PDF/A'ya Çevir" : "Convert to PDF/A",
    },
    "ustveri-temizle": {
      title: tr ? "PDF Gizli Bilgi Temizle" : "Remove PDF Metadata",
      description: tr
        ? "Dosyanın içinde görünmeden duran yazar adı, tarih ve program bilgilerini siler."
        : "Removes hidden details inside the file such as author name, dates and software.",
      button: tr ? "Üstverileri Temizle" : "Clean Metadata",
    },
    "form-doldur": {
      title: tr ? "PDF Form Doldur" : "Fill PDF Form",
      description: tr
        ? "PDF formundaki boş kutuları ekranda yazarak doldurur; yazıcıya ve kaleme gerek kalmaz."
        : "Fill in the blank boxes of a PDF form on screen, no printer or pen needed.",
      button: tr ? "Form Doldur" : "Fill Form",
    },
    "grayscale-pdf": {
      title: tr ? "PDF Siyah-Beyaz Yap" : "Grayscale PDF",
      description: tr
        ? "Renkli PDF'i siyah-beyaz yapar; yazıcıda renkli mürekkep harcanmaz."
        : "Turns a colour PDF black and white so printing uses no colour ink.",
      button: tr ? "Griye Çevir" : "Convert to Grayscale",
    },
    "resize-pdf": {
      title: tr ? "PDF Sayfa Boyutunu Değiştir" : "Resize PDF Pages",
      description: tr
        ? "Sayfaların kâğıt ölçüsünü değiştirir: örneğin farklı boydaki sayfaları A4 yapar."
        : "Changes the paper size of pages, for example making mixed pages all A4.",
      button: tr ? "Boyutlandır" : "Resize",
    },
    "flip-pdf": {
      title: tr ? "PDF Çevir (Ayna)" : "Flip PDF",
      description: tr
        ? "Sayfaları aynadaki görüntü gibi ters çevirir; transfer baskı gibi işler için."
        : "Mirrors pages, for jobs such as transfer printing.",
      button: tr ? "Sayfaları Çevir" : "Flip Pages",
    },
    "pdf-yatay-yap": {
      title: tr ? "PDF Yatay Yap" : "PDF to Landscape",
      description: tr
        ? "Dik duran sayfaları yan (yatay) kâğıda yerleştirir; yazılar dönmez, düz okunur."
        : "Puts upright pages onto landscape paper; text stays the right way up.",
      button: tr ? "Yatay Yap" : "Make Landscape",
    },
    "pdf-tablo-buyut": {
      title: tr ? "PDF Tablo Büyüt" : "Enlarge PDF Table",
      description: tr
        ? "Küçücük yazılı tabloyu sayfaya büyütür; satırlar bölünmeden sonraki sayfalara akar."
        : "Blows a tiny-print table up to fill the page; rows flow onto new pages without being cut.",
      button: tr ? "Tabloyu Büyüt" : "Enlarge Table",
    },
    "alternate-mix-pdf": {
      title: tr ? "PDF Sırayla Birleştir" : "Alternate & Mix PDF",
      description: tr
        ? "Ön yüzleri ve arka yüzleri ayrı taranmış iki PDF'i doğru sayfa sırasıyla birleştirir."
        : "Combines two PDFs of separately scanned fronts and backs into the correct page order.",
      button: tr ? "Sırayla Birleştir" : "Interleave",
    },
    "deskew-pdf": {
      title: tr ? "PDF Eğri Taramayı Düzelt" : "Deskew PDF",
      description: tr
        ? "Tarayıcıdan yamuk çıkmış sayfaları düzeltir."
        : "Straightens pages that came out crooked from the scanner.",
      button: tr ? "Eğriliği Düzelt" : "Straighten",
    },
    "flatten-pdf": {
      title: tr ? "PDF Düzleştir" : "Flatten PDF",
      description: tr
        ? "Doldurduğunuz formu ve eklediğiniz notları sayfaya yapıştırır; kimse kolayca değiştiremez."
        : "Fixes your filled form and notes onto the page so they cannot easily be changed.",
      button: tr ? "Düzleştir" : "Flatten",
    },
    "extract-images": {
      title: tr ? "Görselleri Çıkar" : "Extract Images",
      description: tr
        ? "PDF'in içindeki fotoğraf ve logoları tek tek dosya olarak çıkarır."
        : "Pulls the photos and logos out of a PDF as separate files.",
      button: tr ? "Görselleri Çıkar" : "Extract Images",
    },
  };
  return map[id];
}

/** Boş veya sadece format; max sayfa sınırı ayrı kontrol edilir. */
/** Selected 1-based page indices → comma / range string (e.g. 1-3,5,7-9). */
export function formatPageSelection(pages: number[]): string {
  const sorted = [...new Set(pages)]
    .filter((n) => n >= 1)
    .sort((a, b) => a - b);
  if (sorted.length === 0) {
    return "";
  }
  const parts: string[] = [];
  let i = 0;
  while (i < sorted.length) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) {
      j += 1;
    }
    if (i === j) {
      parts.push(String(sorted[i]));
    } else {
      parts.push(`${sorted[i]}-${sorted[j]}`);
    }
    i = j + 1;
  }
  return parts.join(",");
}

/**
 * Parse page string into a sorted unique list. Returns null if invalid or out of range.
 */
export function expandPagesString(
  value: string,
  maxPage: number,
  lang: Language,
): number[] | null {
  const raw = value.trim();
  if (!raw) {
    return [];
  }
  if (validatePagesFormat(value, lang)) {
    return null;
  }
  if (validatePagesMax(value, maxPage, lang)) {
    return null;
  }
  const out: number[] = [];
  for (const token of raw
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)) {
    if (token.includes("-")) {
      const [a, b] = token.split("-", 2).map((x) => x.trim());
      const s = Number(a);
      const e = Number(b);
      for (let p = s; p <= e; p++) {
        if (p >= 1 && p <= maxPage) {
          out.push(p);
        }
      }
    } else {
      const p = Number(token);
      if (p >= 1 && p <= maxPage) {
        out.push(p);
      }
    }
  }
  return [...new Set(out)].sort((a, b) => a - b);
}

export function validatePagesFormat(value: string, lang: Language): string {
  const raw = value.trim();
  const L = ws(lang);
  if (!raw) {
    return "";
  }
  const parts = raw
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) {
    return L.validationPagesInvalid;
  }
  for (const token of parts) {
    if (token.includes("-")) {
      const [start, end] = token.split("-", 2).map((x) => x.trim());
      if (!/^\d+$/.test(start) || !/^\d+$/.test(end)) {
        return L.validationRangeInvalid(token);
      }
      if (Number(start) > Number(end)) {
        return L.validationRangeOrder(token);
      }
    } else if (!/^\d+$/.test(token)) {
      return L.validationPageInvalid(token);
    }
  }
  return "";
}

export function maxPageInSelection(value: string): number | null {
  const raw = value.trim();
  if (!raw) {
    return null;
  }
  let maxP = 0;
  const parts = raw
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  for (const token of parts) {
    if (token.includes("-")) {
      const [a, b] = token.split("-", 2).map((x) => x.trim());
      if (!/^\d+$/.test(a) || !/^\d+$/.test(b)) {
        return null;
      }
      maxP = Math.max(maxP, Number(a), Number(b));
    } else if (/^\d+$/.test(token)) {
      maxP = Math.max(maxP, Number(token));
    } else {
      return null;
    }
  }
  return maxP || null;
}

export function validatePagesMax(
  value: string,
  maxPage: number | null,
  lang: Language,
): string {
  if (!maxPage || maxPage < 1) {
    return "";
  }
  const fmt = validatePagesFormat(value, lang);
  if (fmt) {
    return fmt;
  }
  const hi = maxPageInSelection(value);
  if (hi === null) {
    return "";
  }
  if (hi > maxPage) {
    return ws(lang).validationPageTooHigh(maxPage);
  }
  return "";
}
