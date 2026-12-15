import { useCallback, useEffect, useState } from "react";
import { X, Lock, ShieldCheck, Zap, RotateCcw } from "lucide-react";
import type { Language } from "../../i18n/landing";
import type { AuthUser, UpdateProfileInput } from "../../api/auth";
import type { PlanId } from "../../lib/planConfig";
import { BillingInfoModal } from "../pricing/BillingInfoModal";
import { PaymentSummaryModal } from "./PaymentSummaryModal";
import PricingSection from "../ui/pricing-section";
import { trackFunnelEvent } from "../../lib/analytics";
import { tierOf } from "../../lib/planTiers";
import { fillPlanTokens, useTierVersion } from "../../lib/planCopy";
import { dailyLimitSentence, lockedToolSentence, lowestPlanWithTool } from "../../lib/upgradeMoments";
import { usePlanPriceText } from "../../lib/usePlanPrice";
import { usePlanDefinitions } from "../../lib/deviceToolAccess";

/**
 * Server-gated araçların insan-okur adları (TR/EN) — modal açıldığında kullanıcının
 * TAM OLARAK hangi aracı kullanmak istediğini soğuk fiyat tablosunun üstünde hatırlatmak
 * için. Böylece yükseltme kararı "planınızı yükseltin" soyutluğu değil, kişinin az önce
 * yapmak istediği somut işe bağlanır → dönüşüm artar. Anahtarlar workspaceFeatures REGISTRY
 * FeatureKey id'leriyle birebir.
 */
const GATED_TOOL_LABELS: Record<string, { tr: string; en: string }> = {
  compress: { tr: "PDF Sıkıştır", en: "Compress PDF" },
  "pdf-to-word": { tr: "PDF'i Word'e Çevir", en: "PDF to Word" },
  "word-to-pdf": { tr: "Word'ü PDF'e Çevir", en: "Word to PDF" },
  "excel-to-pdf": { tr: "Excel'i PDF'e Çevir", en: "Excel to PDF" },
  "pdf-to-excel": { tr: "PDF'i Excel'e Çevir", en: "PDF to Excel" },
  "pdf-to-ppt": { tr: "PDF'i PowerPoint'e Çevir", en: "PDF to PowerPoint" },
  "ppt-to-pdf": { tr: "PowerPoint'i PDF'e Çevir", en: "PowerPoint to PDF" },
  "pdf-to-image": { tr: "PDF'i JPG'ye Çevir", en: "PDF to JPG" },
  "html-to-pdf": { tr: "Web Sayfasını PDF Yap", en: "HTML to PDF" },
  "unlock-pdf": { tr: "PDF Kilidini Aç", en: "Unlock PDF" },
  watermark: { tr: "Filigran Ekle", en: "Add Watermark" },
  "page-numbers": { tr: "Sayfa Numarası Ekle", en: "Add Page Numbers" },
  "repair-pdf": { tr: "PDF Onar", en: "Repair PDF" },
  encrypt: { tr: "PDF Şifrele", en: "Encrypt PDF" },
  "pdf-to-text": { tr: "PDF'i Metne Çevir", en: "PDF to Text" },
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
  "sayfa-duzeni": { tr: "Sayfa Düzeni", en: "Page Layout" },
  "imza-iste": { tr: "İmza İste", en: "Request Signature" },
};

interface PlanUpgradeModalProps {
  open: boolean;
  onClose: () => void;
  language?: Language;
  accessToken?: string;
  user?: AuthUser | null;
  updateProfile?: (input: UpdateProfileInput) => Promise<AuthUser | null>;
  showToast?: (type: "success" | "error" | "loading" | "info", title: string, detail: string) => void;
  onOpenTerms?: () => void;
  onOpenKvkk?: () => void;
  onBeforeExternalCheckout?: () => void;
  /** Modalı açan araç (payment_required ile duvara toslanan). Bilinirse fiyat tablosunun
   *  üstünde o araca özgü bağlam banner'ı gösterilir. */
  reasonToolId?: string | null;
  /** Sebep: günlük/aylık hak doldu (araç kilitli değil). Boşsa araç ücretli plana özel. */
  reasonKind?: "daily" | "monthly" | null;
  /** E-posta CTA'sından gelen kupon (?coupon=…) — ödeme özetinde otomatik uygulanır. */
  initialCoupon?: string | null;
  /** Fiyat sayfasında seçilip üyelikten sonra gelinen paket: açılınca doğrudan o paketin ödeme adımına geçilir. */
  initialPlanId?: "STARTER" | "PLUS" | "PRO" | "BUSINESS" | null;
  onInitialPlanUsed?: () => void;
}

export function PlanUpgradeModal({
  open,
  onClose,
  language = "tr",
  accessToken,
  user,
  showToast,
  onBeforeExternalCheckout,
  reasonToolId,
  reasonKind,
  initialCoupon,
  initialPlanId,
  onInitialPlanUsed,
}: PlanUpgradeModalProps) {
  const tr = language === "tr";
  useTierVersion(); // plan sayıları panelden değişince cümleler yenilenir
  const reasonLabel = reasonToolId ? GATED_TOOL_LABELS[reasonToolId] : undefined;
  const livePlans = usePlanDefinitions();
  const tier = tierOf(user?.plan, user?.isTeamMember === true);
  // Hak bitince ÖNCE en ucuz sonraki adım önerilir (Başlangıç); tek cümle, plan verisinden.
  const dailyNext = dailyLimitSentence({ tier, language, priceText: null });
  const lockedPlan = reasonToolId ? lowestPlanWithTool(livePlans, reasonToolId) : null;
  const lockedPrice = usePlanPriceText(lockedPlan);
  const dailyTarget = tier === "GUEST" || tier === "FREE" ? "STARTER" : "PLUS";
  const dailyPrice = usePlanPriceText(dailyTarget);
  const dailyLine = dailyLimitSentence({ tier, language, priceText: dailyPrice }) ?? dailyNext;
  const lockedLine = reasonToolId ? lockedToolSentence({ toolId: reasonToolId, plan: lockedPlan, language, priceText: lockedPrice }) : null;
  const isFreePlan = !user?.plan || user.plan === "FREE";
  const [selectedPlanId, setSelectedPlanId] = useState<PlanId | null>(null);
  const [billingInfoOpen, setBillingInfoOpen] = useState(false);
  const [billingInfoPlanId, setBillingInfoPlanId] = useState<PlanId | null>(null);
  const [selectedBillingCycle, setSelectedBillingCycle] = useState<"MONTHLY" | "YEARLY">("MONTHLY");
  const [selectedExtraSeats, setSelectedExtraSeats] = useState(0);
  const [summaryOpen, setSummaryOpen] = useState(false);
  // 7 Günlük Geçiş akışı (yalnız Plus; aynı fatura adımı + ayrı onaylı ödeme özeti).
  const [shortPassFlow, setShortPassFlow] = useState(false);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // Huni 1. adım: kullanıcı paketleri/fiyatları görüntüledi. Hangi araçtan geldiğini de
    // iliştir → hangi araçların yükseltmeye ittiğini GA'da ölç.
    trackFunnelEvent("view_pricing", reasonToolId ? { reason_tool: reasonToolId } : undefined);
    return () => { document.body.style.overflow = prev; };
  }, [open, reasonToolId]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const handleSelectPlan = useCallback(
    (planId: "STARTER" | "PLUS" | "PRO" | "BUSINESS", billingCycle: "MONTHLY" | "YEARLY" = "MONTHLY", extraSeats = 0) => {
      if (!accessToken || !user) return;
      if (user.isTeamMember) {
        showToast?.(
          "info",
          language === "tr" ? "Satın alma yetkisi" : "Purchases",
          language === "tr"
            ? "Paketiniz ekip üzerinden geliyor. Satın alma işlemlerini paket sahibi ya da yönetici olarak belirlediği kişi yapar."
            : "Your plan comes from a team. Purchases are handled by the package owner or an appointed manager.",
        );
        return;
      }
      // Huni 2. adım: kullanıcı bir plan seçti (fatura adımına geçiyor).
      trackFunnelEvent("select_plan", { plan: planId, billing_cycle: billingCycle });
      setShortPassFlow(false);
      setBillingInfoPlanId(planId);
      setSelectedBillingCycle(billingCycle);
      setSelectedExtraSeats(extraSeats);
      setBillingInfoOpen(true);
    },
    [accessToken, user, showToast, language],
  );

  const handleSelectShortPass = useCallback(() => {
    if (!accessToken || !user) return;
    if (user.isTeamMember) {
      showToast?.(
        "info",
        language === "tr" ? "Satın alma yetkisi" : "Purchases",
        language === "tr"
          ? "Paketiniz ekip üzerinden geliyor. Satın alma işlemlerini paket sahibi ya da yönetici olarak belirlediği kişi yapar."
          : "Your plan comes from a team. Purchases are handled by the package owner or an appointed manager.",
      );
      return;
    }
    trackFunnelEvent("select_plan", { plan: "PLUS", billing_cycle: "SHORT_PASS" });
    setShortPassFlow(true);
    setBillingInfoPlanId("PLUS");
    setSelectedBillingCycle("MONTHLY");
    setSelectedExtraSeats(0);
    setBillingInfoOpen(true);
  }, [accessToken, user, showToast, language]);

  // Üyelikten önce seçilen paket: modal açılır açılmaz o paketin fatura adımına geç (bir kez).
  useEffect(() => {
    if (!open || !initialPlanId || !accessToken || !user) return;
    handleSelectPlan(initialPlanId, "MONTHLY");
    onInitialPlanUsed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialPlanId, accessToken, user?.id]);

  const handleBillingInfoComplete = useCallback(() => {
    setBillingInfoOpen(false);
    if (billingInfoPlanId) {
      // Huni 3. adım: fatura bilgileri tamamlandı, ödeme özeti açılıyor.
      trackFunnelEvent("add_payment_info", { plan: billingInfoPlanId });
      setSelectedPlanId(billingInfoPlanId);
      setSummaryOpen(true);
    }
  }, [billingInfoPlanId]);

  if (!open) return null;

  return (
    <>
      <div
        className="fixed inset-0 z-[60] overflow-y-auto bg-black/85 backdrop-blur-sm"
        role="presentation"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="relative">
          <button
            type="button"
            onClick={onClose}
            aria-label={tr ? "Kapat" : "Close"}
            className="fixed right-4 top-4 z-[70] flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.1] bg-nb-panel/80 text-nb-muted transition hover:border-white/20 hover:text-nb-text"
          >
            <X className="h-4 w-4" />
          </button>

          {reasonKind && (
            <div className="mx-auto mt-16 mb-2 w-full max-w-2xl px-4 sm:mt-20">
              <div className="overflow-hidden rounded-2xl border border-indigo-400/30 bg-gradient-to-br from-indigo-500/[0.14] via-violet-500/[0.08] to-fuchsia-500/[0.12] p-5 text-center">
                <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-500/20 text-indigo-200 ring-1 ring-indigo-400/30">
                  <Zap className="h-5 w-5" />
                </span>
                <h3 className="mt-3 text-lg font-bold text-white sm:text-xl">
                  {reasonKind === "monthly"
                    ? tr ? "Bu ayki işlem hakkın doldu" : "You've used this month's operations"
                    : tr
                      ? isFreePlan ? "Bugünkü ücretsiz sunucu hakkın doldu" : "Bugünkü sunucu işlem hakkın doldu"
                      : isFreePlan ? "You've used today's free operations" : "You've used today's operations"}
                </h3>
                <p className="mx-auto mt-1.5 max-w-md text-[13.5px] leading-snug text-slate-300">
                  {reasonKind === "monthly"
                    ? tr
                      ? "Hakkın ay başında yenilenir ya da daha yüksek bir plana geçebilirsin."
                      : "Your allowance renews at the start of the month, or you can move to a higher plan."
                    : tr
                      ? `Hakkın gece yarısı yenilenir.${dailyLine ? ` ${dailyLine}` : ""} Cihazında çalışan araçlar (Birleştir, Böl, Döndür…) bu sınıra sayılmaz.`
                      : `Your allowance renews at midnight.${dailyLine ? ` ${dailyLine}` : ""} Tools that run on your device (merge, split, rotate…) are not counted.`}
                </p>
              </div>
            </div>
          )}

          {!reasonKind && reasonLabel && (
            <div className="mx-auto mt-16 mb-2 w-full max-w-2xl px-4 sm:mt-20">
              <div className="overflow-hidden rounded-2xl border border-indigo-400/30 bg-gradient-to-br from-indigo-500/[0.14] via-violet-500/[0.08] to-fuchsia-500/[0.12] p-5 text-center">
                <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-500/20 text-indigo-200 ring-1 ring-indigo-400/30">
                  <Lock className="h-5 w-5" />
                </span>
                <h3 className="mt-3 text-lg font-bold text-white sm:text-xl">
                  {tr
                    ? <>«{reasonLabel.tr}» için bir adım kaldı</>
                    : <>One step away from «{reasonLabel.en}»</>}
                </h3>
                <p className="mx-auto mt-1.5 max-w-md text-[13.5px] leading-snug text-slate-300">
                  {lockedLine
                    ? <>{fillPlanTokens(lockedLine, language)} {tr ? "Yükselt, kilidi anında açılsın ve kaldığın yerden devam et — dosyan hazır bekliyor." : "Upgrade to unlock it instantly and pick up right where you left off — your file is ready."}</>
                    : tr
                      ? "Bu araç ücretli planlarda. Yükselt, kilidi anında açılsın ve kaldığın yerden devam et — dosyan hazır bekliyor."
                      : "This tool is on the paid plans. Upgrade to unlock it instantly and pick up right where you left off — your file is ready."}
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[12px] text-slate-400">
                  <span className="inline-flex items-center gap-1.5"><Zap className="h-3.5 w-3.5 text-fuchsia-300" />{tr ? "Anında erişim" : "Instant access"}</span>
                  <span className="inline-flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5 text-emerald-300" />{tr ? "Güvenli ödeme (PayTR)" : "Secure payment (PayTR)"}</span>
                  <span className="inline-flex items-center gap-1.5"><RotateCcw className="h-3.5 w-3.5 text-sky-300" />{tr ? "Otomatik yenileme yok" : "No auto-renewal"}</span>
                </div>
              </div>
            </div>
          )}

          <PricingSection
            language={language}
            onUseWebApp={onClose}
            onSelectPlan={accessToken && user ? handleSelectPlan : undefined}
            onSelectShortPass={accessToken && user ? handleSelectShortPass : undefined}
            currentPlan={user?.plan ?? null}
            adminTestCheckout={user?.role === "ADMIN"}
          />
        </div>
      </div>

      {billingInfoOpen && billingInfoPlanId && accessToken ? (
        <BillingInfoModal
          open={billingInfoOpen}
          accessToken={accessToken}
          language={language}
          shortPass={shortPassFlow}
          noRefundPlan={!shortPassFlow && billingInfoPlanId === "STARTER"}
          onClose={() => {
            // Fatura adımında vazgeçti (onComplete'i tetiklemeden kapattı).
            trackFunnelEvent("checkout_abandoned", { step: "billing_info", plan: billingInfoPlanId });
            setBillingInfoOpen(false);
            setBillingInfoPlanId(null);
          }}
          onComplete={handleBillingInfoComplete}
        />
      ) : null}

      {selectedPlanId && accessToken ? (
        <PaymentSummaryModal
          open={summaryOpen}
          planId={selectedPlanId}
          billingCycle={selectedBillingCycle}
          extraSeats={selectedExtraSeats}
          shortPass={shortPassFlow}
          accessToken={accessToken}
          language={language}
          initialCoupon={initialCoupon}
          onClose={() => {
            // Ödeme özeti adımında vazgeçti (ödemeyi tamamlamadan kapattı).
            trackFunnelEvent("checkout_abandoned", { step: "payment_summary", plan: selectedPlanId });
            setSummaryOpen(false);
            setSelectedPlanId(null);
          }}
          onPurchaseSuccess={() => {
            // Modal-içi (fake) ödeme başarısı. Gerçek iyzico başarısı App.tsx'te izlenir.
            trackFunnelEvent("purchase", { plan: selectedPlanId, billing_cycle: selectedBillingCycle });
            setSummaryOpen(false);
            setSelectedPlanId(null);
            onClose();
            showToast?.("success", tr ? "Plan güncellendi" : "Plan updated", "");
          }}
          onBeforeExternalCheckout={onBeforeExternalCheckout}
          onEditBilling={() => {
            // Ödeme özetinden geri dön: özeti gizle, fatura bilgileri penceresini aynı plan için yeniden aç.
            setSummaryOpen(false);
            setBillingInfoPlanId(selectedPlanId);
            setBillingInfoOpen(true);
          }}
        />
      ) : null}
    </>
  );
}
