import { useEffect } from "react";
import { createPortal } from "react-dom";
import type { Language } from "../../i18n/landing";
import { PLANS, type PlanId } from "../../lib/planConfig";
import { fillPlanTokens, fmtSize, useTierVersion } from "../../lib/planCopy";
import {
  AUDIO_DURATION_LIMITS, COLLAGE_LAYOUT_LIMITS, PLAN_OPS, STUDIO_TRIAL_MAX_SIDE_PX, UPSCALE_MAX_FACTOR, VIDEO_DURATION_LIMITS,
  canUseQrHighRes, canUseTargetSize, isMonthlyTrialTool, type MediaDurationLimit,
} from "../../lib/planTiers";
import { usePlanDefinitions } from "../../lib/deviceToolAccess";
import type { PlanDefinition } from "../../api/subscription";
import { planOpensEverything, planToolIds, unlockedToolPerks } from "../../lib/planPerkTools";
import { AI_MONTHLY_CREDITS_BY_PLAN } from "../../lib/aiCredits";
import { langAsset } from "../../lib/langAsset";
import { useEditorLimits, type EditorLimits } from "../../lib/editorLimits";

type Perk = { label: string; detail: string };
type PerkCategory = { icon: string; title: string; perks: Perk[] };

/**
 * Plan ayrıcalıklarının kategorize, açıklamalı dökümü. Sayılar planConfig'ten
 * (tek gerçek kaynak) türetilir → asla uydurma/tutarsız olmaz. Yalnızca ücretli
 * üst planlar (PLUS/PRO/BUSINESS) için çağrılır.
 */
/** 90 → "90 dk", 120 → "2 saat", null → "süre sınırı yok". */
function durationText(l: MediaDurationLimit, tr: boolean): string {
  if (l.maxMinutes == null) return tr ? "süre sınırı yok" : "no length limit";
  const m = l.maxMinutes;
  if (m >= 60 && m % 60 === 0) return tr ? `en çok ${m / 60} saat` : `up to ${m / 60} h`;
  return tr ? `en çok ${m} dk` : `up to ${m} min`;
}

/** 2160 → "4K (2160p)", 1080 → "1080p". */
function heightText(px: number | null, tr: boolean): string {
  if (px == null) return tr ? "çözünürlük sınırı yok" : "no resolution limit";
  return px >= 2160 ? "4K (2160p)" : `${px}p`;
}

export function getPerks(planId: PlanId, language: Language, el: EditorLimits, plans: PlanDefinition[] | null = null): PerkCategory[] {
  const tr = language === "tr";
  const plan = PLANS.find((p) => p.id === planId);
  if (!plan) return [];

  const isBiz = planId === "BUSINESS";
  const monthly =
    plan.monthlyOpsLimit == null
      ? tr
        ? "Sınırsız işlem"
        : "Unlimited operations"
      : isBiz
        ? tr
          ? `Ekip havuzu: ayda ${plan.monthlyOpsLimit.toLocaleString("tr-TR")} sunucu işlemi (+${fillPlanTokens("{team.extraOps}", "tr")} / ek koltuk)`
          : `Team pool: ${plan.monthlyOpsLimit.toLocaleString("en-US")} server operations / month (+${fillPlanTokens("{team.extraOps}", "en")} per extra seat)`
      : tr
        ? `Ayda ${plan.monthlyOpsLimit.toLocaleString("tr-TR")} işlem`
        : `${plan.monthlyOpsLimit.toLocaleString("en-US")} operations / month`;
  const fileSize =
    plan.fileSizeMB == null
      ? tr
        ? "Çok yüksek dosya boyutu sınırı"
        : "Very high file size limit"
      : tr
        ? `${fmtSize(plan.fileSizeMB)}'a kadar dosya`
        : `Files up to ${fmtSize(plan.fileSizeMB)}`;
  const batch =
    plan.batchLimit <= 1
      ? tr
        ? fillPlanTokens("Tek dosya işleme (toplu işlem Plus'ta {batch.PLUS}, Pro'da {batch.PRO} dosya)", "tr")
        : fillPlanTokens("Single-file processing (batch: {batch.PLUS} files on Plus, {batch.PRO} on Pro)", "en")
      : plan.batchLimit >= 999
      ? tr
        ? "Sınırsız toplu işlem"
        : "Unlimited batch processing"
      : tr
        ? `Aynı anda ${plan.batchLimit} dosya (toplu işlem)`
        : `${plan.batchLimit} files at once (batch)`;

  const allTools = planOpensEverything(plans, planId);
  const toolCount = planToolIds(plans, planId).length;

  const categories: PerkCategory[] = [
    {
      icon: "📊",
      title: tr ? "Kapasite & Limitler" : "Capacity & Limits",
      perks: [
        {
          label: monthly,
          detail: tr
            ? "Sunucuda çalışan her dönüştürme veya sıkıştırma 1 işlem sayılır (bazı ağır dönüşümler daha çok). Cihazında çalışan birleştir, böl, döndür gibi araçlar bu sayıma girmez."
            : "Each server-side conversion or compression counts as 1 operation (a few heavy ones count more). Tools that run on your device, like merge, split and rotate, are not counted.",
        },
        plan.dailyOpsLimit != null
          ? {
              label: tr ? `Günde ${plan.dailyOpsLimit} işlem` : `${plan.dailyOpsLimit} operations a day`,
              detail: tr
                ? "Günlük hakkın her gün yenilenir; aylık kotanla birlikte geçerlidir."
                : "Your daily allowance renews every day and applies alongside the monthly quota.",
            }
          : {
              label: plan.monthlyOpsLimit == null ? (tr ? "Sınırsız günlük kullanım" : "Unlimited daily usage") : (tr ? "Günlük sınır yok" : "No daily cap"),
              detail:
                plan.monthlyOpsLimit == null
                  ? tr
                    ? "Ne günlük ne aylık işlem limiti yok — dilediğin kadar kullan."
                    : "No daily or monthly cap — use it as much as you want."
                  : tr
                    ? "Gün içinde işlem sayısı kısıtı yok; yalnızca aylık kotan geçerli."
                    : "No daily cap; only your monthly quota applies.",
            },
        {
          label: fileSize,
          detail: tr
            ? "Büyük taranmış belgeler ve yüksek çözünürlüklü PDF'ler sorunsuz."
            : "Large scanned documents and high-resolution PDFs handled smoothly.",
        },
        {
          label: batch,
          detail:
            plan.batchLimit <= 1
              ? tr
                ? fillPlanTokens("Her dosyayı tek tek işlersin. Birden fazla dosyayı tek seferde işlemek Plus ({batch.PLUS} dosya), Pro ({batch.PRO}) ve İşletme ({batch.BUSINESS}) paketlerindedir.", "tr")
                : fillPlanTokens("You process files one at a time. Handling several files in one run is on Plus ({batch.PLUS} files), Pro ({batch.PRO}) and Business ({batch.BUSINESS}).", "en")
              : tr
                ? "Birden fazla dosyayı tek seferde yükleyip topluca işle."
                : "Upload and process multiple files in a single run.",
        },
        {
          label: tr
            ? `PDF Birleştir: tek seferde ${`{merge.${planId}}`} dosya; Görselden PDF: ${`{img.${planId}}`} görsel`
            : `Merge PDF: ${`{merge.${planId}}`} files at once; Image to PDF: ${`{img.${planId}}`} images`,
          detail: tr
            ? "Bu iki araç cihazında çalışır; sınır her paketin kendi değeridir."
            : "Both tools run on your device; the limit is your plan's own.",
        },
        {
          label: tr
            ? `OCR (taranmış belgeyi okuma): belge başına ${`{ocr.${planId}}`} sayfa`
            : `OCR (reading scanned documents): ${`{ocr.${planId}}`} pages per document`,
          detail: tr
            ? `Aranabilir PDF, Resimden Yazı ve PDF Düzenle'deki otomatik okuma için geçerlidir. Yapay zekâ araçlarında belge başına ${`{aidoc.${planId}}`} sayfaya kadar.`
            : `Applies to Searchable PDF, Image to Text and automatic reading in Edit PDF. AI tools take up to ${`{aidoc.${planId}}`} pages per document.`,
        },
      ],
    },
    {
      icon: "🛠️",
      title: tr ? "Araçlar & Çıktı" : "Tools & Output",
      perks: [
        {
          label: allTools
            ? planId === "BUSINESS"
              ? tr
                ? "Tüm araçlar, ekibinizle birlikte"
                : "All tools, shared with your team"
              : tr
                ? "Tüm PDF araçları"
                : "All PDF tools"
            : tr
              ? `${toolCount} PDF aracı`
              : `${toolCount} PDF tools`,
          detail: allTools
            ? tr
              ? "Birleştir, böl, dönüştür, sıkıştır, şifrele, filigran ve daha fazlası."
              : "Merge, split, convert, compress, encrypt, watermark and more."
            : tr
              ? "Üstteki araçlara ek olarak daha üst paketlerde açılan araçlar da vardır; ücretsiz üyede kapalı olanların bir kısmı ayda 1 deneme olarak açıktır."
              : "Higher plans open more tools on top of these; some tools locked on Free can be tried once a month.",
        },
        ...unlockedToolPerks(plans, planId, tr),
        {
          label: tr ? "Temiz, filigransız çıktı" : "Clean, watermark-free output",
          detail: tr
            ? "Tüm çıktılarında PDF Platform filigranı yok — her planda temiz ve profesyonel."
            : "No PDF Platform watermark on any output — clean and professional on every plan.",
        },
      ],
    },
  ];

  // PDF Düzenle ve belge araçları: planlar arası en belirgin farklar burada.
  const signatureQuota = PLAN_OPS[planId as "STARTER" | "PLUS" | "PRO" | "BUSINESS"]?.signatures ?? 1;
  categories.push({
    icon: "✏️",
    title: tr ? "PDF Düzenle & Belge Araçları" : "Edit PDF & Document Tools",
    perks: [
      planId === "STARTER"
        ? {
            label: tr ? `PDF Düzenle: günde ${el.starter} düzenleme` : `Edit PDF: ${el.starter} edits a day`,
            detail: tr
              ? `Yazıyı silin ya da değiştirin, görsel ve imza ekleyin. Ücretsiz üyede günde ${el.free}, Başlangıç'ta günde ${el.starter}; Plus ve üzerinde sınırsız.`
              : `Delete or change text, add images and signatures. ${el.free}/day on Free, ${el.starter}/day on Starter; unlimited on Plus and above.`,
          }
        : {
            label: tr ? "PDF Düzenle: sınırsız düzenleme" : "Edit PDF: unlimited edits",
            detail: tr
              ? `Günlük düzenleme sınırı yok (ücretsizde günde ${el.free}, Başlangıç'ta günde ${el.starter}).`
              : `No daily edit cap (${el.free}/day on Free, ${el.starter}/day on Starter).`,
          },
      ...(planId === "STARTER"
        ? []
        : [
            {
              label: tr ? "Taranmış belgelerde otomatik OCR" : "Automatic OCR for scanned documents",
              detail: tr
                ? "Taranmış (resim) PDF yüklediğinizde yazılar otomatik okunur ve her satır tıklanıp değiştirilebilir hâle gelir."
                : "Upload a scanned (image) PDF and its text is read automatically, so every line becomes clickable and editable.",
            },
          ]),
      {
        label:
          signatureQuota === null
            ? tr ? "Sınırsız imza isteği" : "Unlimited signature requests"
            : planId === "BUSINESS"
              ? tr ? fillPlanTokens("Ekip havuzu: ayda {team.sigBase} imza isteği (+{team.extraSig} / ek koltuk)", "tr") : fillPlanTokens("Team pool: {team.sigBase} signature requests a month (+{team.extraSig} per extra seat)", "en")
              : tr ? `Ayda ${signatureQuota} imza isteği` : `${signatureQuota} signature requests a month`,
        detail: tr
          ? "Başkalarından PDF üzerinde imza isteyin. Ücretsiz üyede ayda {sig.FREE} istek."
          : "Request signatures on a PDF from other people. Free members get {sig.FREE} request(s) a month.",
      },
      {
        label: tr ? "CV Oluştur: 30 şablonun tamamı" : "CV Maker: all 30 templates",
        detail: tr
          ? "Ücretsiz üyede 4 şablon açıktır; ücretli planlarda kalan 26 şablon da kullanılır."
          : "Free members get 4 templates; any paid plan unlocks the other 26.",
      },
      {
        label: tr ? "Hassas veriyi yapay zekâyla tespit" : "AI detection of sensitive data",
        detail: tr
          ? "Kimlik, IBAN ve isimleri yapay zekâ bulsun, siz onaylayıp geri alınamaz şekilde karartın."
          : "Let AI find IDs, account numbers and names, then approve and black them out for good.",
      },
    ],
  });

  // Video ve ses araçları: cihazda çalışır; paketler boyut, süre, çözünürlük ve toplu işlemde ayrışır.
  const vid = VIDEO_DURATION_LIMITS[planId];
  const aud = AUDIO_DURATION_LIMITS[planId];
  categories.push({
    icon: "🎬",
    title: tr ? "Video & Ses Araçları" : "Video & Audio Tools",
    perks: [
      {
        label: tr ? `Video ve ses: dosya başına ${`{media.${planId}}`}` : `Video and audio: ${`{media.${planId}}`} per file`,
        detail: tr
          ? `Dosyan cihazından ayrılmaz. Tek seferde ${`{mediaBatch.${planId}}`} dosya işlenir.`
          : `Your file never leaves your device. ${`{mediaBatch.${planId}}`} file(s) can be processed in one run.`,
      },
      {
        label: tr
          ? `Video: ${durationText(vid, true)}, çıktı ${heightText(vid.maxHeightPx, true)}`
          : `Video: ${durationText(vid, false)}, output ${heightText(vid.maxHeightPx, false)}`,
        detail: tr
          ? "Sıkıştırma, biçim dönüştürme ve kesme gibi video işlemleri için. Çözünürlük sınırını aşan çıktı oranı bozulmadan küçültülür."
          : "For video compression, conversion and trimming. Output above the resolution limit is scaled down, keeping the aspect ratio.",
      },
      {
        label: tr ? `Ses: ${durationText(aud, true)}` : `Audio: ${durationText(aud, false)}`,
        detail: tr ? "Ses dönüştürme, kesme ve sıkıştırma işlemleri için." : "For audio conversion, trimming and compression.",
      },
    ],
  });

  // Fotoğraf araçları: sınırlar tablodan; cihazda çalışır.
  const upscale = UPSCALE_MAX_FACTOR[planId];
  const collage = COLLAGE_LAYOUT_LIMITS[planId];
  const photoPerks: Perk[] = [
    {
      label: tr ? `Resim Büyütme: en çok ${upscale}x` : `Image Upscale: up to ${upscale}x`,
      detail: tr ? "Fotoğrafı bu katsayıya kadar netliğini koruyarak büyütür." : "Enlarges a photo up to this factor while keeping it sharp.",
    },
    {
      label: collage >= 99 ? (tr ? "Kolaj: tüm yerleşimler" : "Collage: every layout") : tr ? `Kolaj: ${collage} yerleşim` : `Collage: ${collage} layouts`,
      detail: tr ? "Fotoğraf sayısına göre sunulan kolaj şablonları." : "Collage templates offered for each photo count.",
    },
  ];
  if (canUseTargetSize(planId)) {
    photoPerks.push({
      label: tr ? "Hedef boyuta sıkıştırma (örn. 200 KB)" : "Compress to a target size (e.g. 200 KB)",
      detail: tr ? "Dosyayı tam istediğin boyuta indirir; başvuru ve form yüklemeleri için." : "Brings the file down to the exact size you need, for applications and form uploads.",
    });
  }
  if (canUseQrHighRes(planId)) {
    photoPerks.push({
      label: tr ? "QR kod: yüksek çözünürlük ve vektör indirme" : "QR code: high-resolution and vector download",
      detail: tr ? "Baskıya uygun, bulanıklaşmayan QR kod." : "A print-ready QR code that stays sharp.",
    });
  }
  photoPerks.push({
    label: tr ? "AI Fotoğraf Stüdyosu" : "AI Photo Studio",
    detail: tr
      ? `Vesikalık, biyometrik, CV ve LinkedIn fotoğrafınızı hazırlar, arka planı değiştirir; fotoğraf cihazınızdan çıkmaz. ${
          planId === "FREE" && isMonthlyTrialTool("ai-photo-studio")
            ? `Ücretsiz üyede ayda 1 deneme (en uzun kenar ${STUDIO_TRIAL_MAX_SIDE_PX} px).`
            : "Ücretli planlara özeldir."
        }`
      : `Prepares ID, biometric, CV and LinkedIn photos and swaps the background; the photo never leaves your device. ${
          planId === "FREE" && isMonthlyTrialTool("ai-photo-studio")
            ? `Free members get 1 trial a month (longest side ${STUDIO_TRIAL_MAX_SIDE_PX} px).`
            : "Paid plans only."
        }`,
  });
  categories.push({ icon: "🖼️", title: tr ? "Fotoğraf Araçları" : "Photo Tools", perks: photoPerks });

  // Yapay zekâ araçları: tüm ücretli planlar kullanır, fark aylık hak sayısındadır.
  if (planId === "STARTER" || planId === "PLUS" || planId === "PRO" || planId === "BUSINESS") {
    const aiMonthly = AI_MONTHLY_CREDITS_BY_PLAN[planId];
    categories.push({
      icon: "✨",
      title: tr ? "Yapay Zekâ Araçları" : "AI Tools",
      perks: [
        {
          label:
            planId === "BUSINESS"
              ? tr ? `Ekip havuzu: ayda ${aiMonthly} yapay zekâ hakkı (ek koltukla artmaz); uzun belgede her 60 bin karakter 1 hak` : `Team pool: ${aiMonthly} AI credits a month (extra seats add none); long documents use 1 credit per 60,000 characters`
              : tr ? `Ayda ${aiMonthly} yapay zekâ hakkı; uzun belgede her 60 bin karakter 1 hak` : `${aiMonthly} AI credits a month; long documents use 1 per 60,000 characters`,
          detail: tr
            ? "Her ay yenilenir. Bitince ek kredi paketiyle devam edersiniz; detaylı Sözleşme Denetçisi yalnız ek krediyle çalışır."
            : "Renews every month. When it runs out, continue with an extra credit pack; the detailed Contract Auditor works only with extra credits.",
        },
        { label: tr ? "PDF Özetle" : "Summarize PDF", detail: tr ? "Uzun sözleşme ve raporları saniyeler içinde özetler." : "Summarizes long contracts and reports in seconds." },
        { label: tr ? "Veri Çıkar (fatura → Excel)" : "Extract Data (invoice → Excel)", detail: tr ? "Fatura ve tablolardan Excel'e hazır, düzenli tablo." : "Structured data from invoices and tables, ready for Excel." },
        { label: tr ? "Çeviri & Karşılaştırma" : "Translate & Compare", detail: tr ? "Belgeleri çevir; iki sürüm arasındaki farkı bul." : "Translate documents; diff two versions." },
        { label: tr ? "Hassas Veri Gizle + AI Toplu İşlem" : "Redact + AI Batch", detail: tr ? "Kişisel verileri otomatik gizle; onlarca belgeyi toplu işle." : "Auto-redact personal data; process dozens of documents in bulk." },
      ],
    });
  }

  // Business: ekip & yönetim
  if (planId === "BUSINESS") {
    categories.push({
      icon: "👥",
      title: tr ? "Ekip & Yönetim Paneli" : "Team & Admin Panel",
      perks: [
        {
          label: tr ? fillPlanTokens("Siz dahil {team.seats}-{team.maxSeats} kişi, koltuk yönetimi", "tr") : fillPlanTokens("{team.seats}-{team.maxSeats} people including you, seat management", "en"),
          detail: tr
            ? "Ekip üyelerini davet et, koltuk ekle/çıkar, tek faturada yönet."
            : "Invite team members, add/remove seats, manage under one invoice.",
        },
        {
          label: tr ? "Ekip kullanım raporu" : "Team usage report",
          detail: tr
            ? "Her ekip üyesinin sunucu ve yapay zekâ işlem sayısı, en çok kullandığı araç, indirilen çıktıların boyutu ve (PDF'lerde) sayfa sayısı, son etkinliği. Cihazda çalışan araçlar rapora girmez."
            : "Each member's server and AI operations, most-used tool, size and (for PDFs) page count of downloaded results, and last activity. Tools that run on the device are not included.",
        },
        {
          label: tr ? "Ekip yönetim paneli" : "Team admin panel",
          detail: tr
            ? "Üye davet etme ve çıkarma, koltuk yönetimi ve ekip kullanım raporu tek ekranda."
            : "Invite and remove members, manage seats and see the team usage report in one place.",
        },
      ],
    });
  }

  // Destek (her plan)
  categories.push({
    icon: "🎧",
    title: tr ? "Destek" : "Support",
    perks: [
      {
        label:
          planId === "PLUS" || planId === "STARTER"
            ? tr
              ? "E-posta desteği"
              : "Email support"
            : planId === "PRO"
              ? tr
                ? "Öncelikli e-posta desteği"
                : "Priority email support"
              : tr
                ? "Öncelikli destek"
                : "Priority support",
        detail:
          planId === "PLUS" || planId === "STARTER"
            ? tr
              ? "Sorularına e-posta ile gerçek bir insandan yanıt."
              : "Real-human answers to your questions by email."
            : planId === "PRO"
              ? tr
                ? "Mesajların bize “Öncelikli” etiketiyle ulaşır ve diğerlerinden önce yanıtlanır."
                : "Your messages reach us tagged “Priority” and are answered before others."
              : tr
                ? "Mesajların bize “Öncelikli” etiketiyle ulaşır ve diğerlerinden önce yanıtlanır."
                : "Your messages reach us tagged “Priority” and are answered before others.",
      },
    ],
  });

  return categories;
}

export interface PlanPerksModalProps {
  open: boolean;
  planId: PlanId | null;
  language: Language;
  onClose: () => void;
  /** Başlangıç için: dahil araç sayısı ve listeyi açan işlev. */
  starterToolCount?: number;
  onShowStarterTools?: () => void;
}

export function PlanPerksModal({
  open,
  planId,
  language,
  onClose,
  starterToolCount,
  onShowStarterTools,
}: PlanPerksModalProps) {
  const tr = language === "tr";
  const editorLimits = useEditorLimits();
  const livePlans = usePlanDefinitions();
  useTierVersion(); // plan sayıları panelden değişince yeniden çizilir

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open || !planId) return null;
  const plan = PLANS.find((p) => p.id === planId);
  if (!plan) return null;
  const planName = tr ? plan.nameTr : plan.nameEn;
  const categories = getPerks(planId, language, editorLimits, livePlans);

  // Portal: üst öğede backdrop-blur (PlanUpgradeModal) varken `fixed` o öğeye göre konumlanıp
  // ekran dışında kalıyordu; body'ye taşıyınca her zaman görünür pencerede açılır.
  return createPortal(
    <div
      className="fixed inset-0 z-[600] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="relative flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-white/[0.08] bg-gradient-to-b from-[#0d1120] to-[#060910] shadow-[0_48px_120px_-40px_rgba(0,0,0,0.85)]"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="shrink-0 border-b border-white/[0.07] px-6 py-5">
          <button
            type="button"
            aria-label={tr ? "Kapat" : "Close"}
            className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full border border-white/10 bg-white/[0.05] text-lg text-slate-400 transition hover:bg-white/[0.1] hover:text-slate-200"
            onClick={onClose}
          >
            ×
          </button>
          <p className="text-[12px] font-semibold uppercase tracking-[0.18em] text-blue-300/80">
            {tr ? "Paket ayrıcalıkları" : "Plan perks"}
          </p>
          <h2 className="mt-1 text-2xl font-black tracking-tight text-white">
            {planName} {tr ? "ile neler alıyorsun?" : "— what you get"}
          </h2>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-5">
          {/* Business: yönetim paneli görseli */}
          {planId === "BUSINESS" && (
            <div className="overflow-hidden rounded-2xl border border-violet-500/25 bg-violet-500/[0.05]">
              <img
                src={langAsset("/admin-preview.png", language)}
                alt={tr ? "Yönetim paneli önizleme" : "Admin panel preview"}
                className="w-full object-cover"
                onError={(e) => {
                  const img = e.currentTarget;
                  // 1) EN görsel yoksa Türkçesine düş.
                  if (img.dataset.langFallback !== "1") {
                    img.dataset.langFallback = "1";
                    img.src = "/admin-preview.png";
                    return;
                  }
                  // 2) Türkçe de yoksa kapsayıcıyı gizle.
                  const box = (img.parentElement as HTMLElement) ?? null;
                  if (box) box.style.display = "none";
                }}
              />
              <p className="px-4 py-2 text-center text-[12px] text-violet-200/90">
                {tr
                  ? "Kurumsal müşterilere özel yönetim paneli"
                  : "Admin panel exclusive to enterprise customers"}
              </p>
            </div>
          )}

          {planId === "STARTER" && onShowStarterTools && !!starterToolCount && (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3">
              <p className="text-sm font-semibold text-slate-100">
                {tr ? `Dahil araçlar: ${starterToolCount} seçili araç` : `Included tools: ${starterToolCount} selected tools`}
              </p>
              <button type="button" onClick={onShowStarterTools} className="shrink-0 text-sm font-semibold text-sky-300 underline underline-offset-2 hover:text-sky-200">
                {tr ? "Listeyi gör" : "See list"}
              </button>
            </div>
          )}

          {categories.map((cat) => (
            <section key={cat.title}>
              <h3 className="mb-2.5 flex items-center gap-2 text-sm font-bold text-white">
                <span aria-hidden>{cat.icon}</span>
                {cat.title}
              </h3>
              <ul className="space-y-2.5">
                {cat.perks.map((perk) => (
                  <li key={fillPlanTokens(perk.label, language)} className="flex gap-3">
                    <span
                      className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-[12px] text-emerald-400"
                      aria-hidden
                    >
                      ✓
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-slate-100">
                        {fillPlanTokens(perk.label, language)}
                      </p>
                      <p className="text-[12px] leading-relaxed text-slate-400">
                        {fillPlanTokens(perk.detail, language)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        {/* Footer */}
        <div className="shrink-0 border-t border-white/[0.07] bg-gradient-to-t from-[#060910]/95 to-[#0d1120]/90 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-2xl border border-white/15 px-6 py-3 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.06]"
          >
            {tr ? "Kapat" : "Close"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
