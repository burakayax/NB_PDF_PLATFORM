import { REFUND_SCOPE } from "../../content/refundScope.mjs";
import { softenGiftLines, useAiNotOpen } from "../../lib/aiAvailability";
import { useMemo, useState } from "react";
import { useToolCount } from "../../lib/useToolCount";
import { motion, AnimatePresence } from "framer-motion";
import NumberFlow from "@number-flow/react";
import { useWowLayer } from "../common/motionBits";
import type { Language } from "../../i18n/landing";
import { pricingSectionCopy } from "../../i18n/pricingSection";
import { PLANS, STARTER_TOOL_IDS, TOTAL_TOOL_COUNT } from "../../lib/planConfig";
import { fillEditorTokens, useEditorLimits } from "../../lib/editorLimits";
import { fillPlanTokens, useTierVersion } from "../../lib/planCopy";
import { usePlanDefinitions } from "../../lib/deviceToolAccess";
import type { Currency, BillingCycle, PlanDefinition, PlanId } from "../../lib/planConfig";
import { PlanPerksModal } from "../pricing/PlanPerksModal";
import { sidebarToolLabel } from "../../i18n/workspace";
import type { FeatureKey } from "../../api/subscription";
import { useCheckoutCurrency } from "../../contexts/CheckoutCurrencyContext";
import { useSettings } from "../../contexts/SettingsContext";
import { applyPriceBook, applyTryPriceOverrides, seatUnitFrom } from "../../lib/checkoutQuote";
import { POPULAR_BADGE_HIDDEN, PRICES_HIDDEN, priceComingSoonLabel } from "../../lib/priceVisibility";
import { PaytrBadge } from "../common/PaytrBadge";
import { ShortPassCard } from "../pricing/ShortPassCard";
import { shortPassSaleOpen } from "../../lib/shortPass";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function faceValue(raw: number): number {
  return raw / 100;
}

function monthlyEquivPrice(plan: PlanDefinition, currency: Currency, cycle: BillingCycle): number {
  if (cycle === "YEARLY") return faceValue(plan.pricing.yearly[currency]) / 12;
  return faceValue(plan.pricing.monthly[currency]);
}

function fmt(value: number, currency: Currency): string {
  if (currency === "USD") return `$${value.toFixed(2)}`;
  return `₺${Math.round(value).toLocaleString("tr-TR")}`;
}

function yearlySavingsPct(plan: PlanDefinition, currency: Currency): number {
  const monthly = faceValue(plan.pricing.monthly[currency]);
  const yearlyMonthlyEq = faceValue(plan.pricing.yearly[currency]) / 12;
  if (monthly === 0) return 0;
  return Math.floor((1 - yearlyMonthlyEq / monthly) * 100);
}

// ─── Per-card Billing Toggle ──────────────────────────────────────────────────

function CardBillingToggle({
  cycle,
  onChange,
  lang,
  savePct,
  cardId,
}: {
  cycle: BillingCycle;
  onChange: (c: BillingCycle) => void;
  lang: Language;
  savePct: number;
  cardId: string;
}) {
  const tr = lang === "tr";
  return (
    <div className="flex items-center gap-1 p-1 rounded-xl bg-white/5 border border-white/10 text-xs shadow-inner mb-4">
      {(["MONTHLY", "YEARLY"] as BillingCycle[]).map((c) => (
        <button
          key={c}
          type="button"
          onClick={() => onChange(c)}
          className={`relative flex-1 px-3 py-1.5 rounded-lg font-semibold transition-colors ${
            cycle === c ? "text-white" : "text-gray-400 hover:text-gray-300"
          }`}
        >
          {cycle === c && (
            <motion.span
              layoutId={`billing-pill-${cardId}`}
              className="absolute inset-0 rounded-lg bg-white/15"
              transition={{ type: "spring", stiffness: 500, damping: 30 }}
            />
          )}
          <span className="relative flex items-center justify-center gap-1.5">
            {c === "MONTHLY" ? (tr ? "Aylık" : "Monthly") : (tr ? "Yıllık" : "Yearly")}
            {c === "YEARLY" && savePct > 0 && (
              <span className="text-[11px] font-bold text-emerald-400 bg-emerald-500/15 px-1.5 py-0.5 rounded-full">
                -{savePct}%
              </span>
            )}
          </span>
        </button>
      ))}
    </div>
  );
}

// ─── Feature Check Row ────────────────────────────────────────────────────────

function Feature({
  text,
  highlight,
  action,
}: {
  text: string;
  highlight: boolean;
  action?: React.ReactNode;
}) {
  return (
    <li className="flex items-start gap-2.5 text-sm">
      <div
        className={`mt-0.5 w-4 h-4 rounded-full flex items-center justify-center flex-shrink-0 ${
          highlight ? "bg-blue-500/25" : "bg-white/8"
        }`}
      >
        <span className={`text-[11px] font-bold ${highlight ? "text-blue-300" : "text-gray-400"}`}>
          ✓
        </span>
      </div>
      <span className={`flex flex-wrap items-center gap-1.5 ${highlight ? "text-gray-200" : "text-gray-400"}`}>
        {text}
        {action}
      </span>
    </li>
  );
}

// ─── Starter Tools Modal ──────────────────────────────────────────────────────

/** Starter planındaki araçların listesini gösteren modal. */
function StarterToolsModal({
  lang,
  tools,
  onClose,
}: {
  lang: Language;
  tools: FeatureKey[];
  onClose: () => void;
}) {
  const tr = lang === "tr";
  // Toplam kilitli araç sayısı en üst paketin (Pro) canlı araç listesinden gelir; plan listesi gelmediyse koddaki sayı.
  const livePlans = usePlanDefinitions();
  const total = livePlans?.find((p) => String(p.name) === "PRO")?.allowedFeatures?.length ?? TOTAL_TOOL_COUNT;
  const remaining = Math.max(0, total - tools.length);
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      className="fixed inset-0 z-[120] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 12 }}
        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
        className="relative w-full max-w-md rounded-2xl border border-white/10 bg-slate-950 p-6 shadow-2xl"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={tr ? "Kapat" : "Close"}
          className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full border border-white/10 text-gray-400 hover:bg-white/10 hover:text-white transition-colors"
        >
          ✕
        </button>

        <div className="mb-1 flex items-center gap-2">
          <span className="text-xl">⚡</span>
          <h3 className="text-lg font-bold text-white">
            {tr ? "Başlangıç planındaki araçlar" : "Tools in the Starter plan"}
          </h3>
        </div>
        <p className="mb-5 text-sm text-gray-400">
          {tr
            ? `Başlangıç planı şu ${tools.length} araca erişim sağlar:`
            : `The Starter plan gives access to these ${tools.length} tools:`}
        </p>

        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {tools.map((id) => (
            <li key={id} className="flex items-center gap-2 text-sm text-gray-300">
              <span className="flex h-4 w-4 flex-shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-[11px] font-bold text-emerald-300">
                ✓
              </span>
              {sidebarToolLabel(id, lang)}
            </li>
          ))}
        </ul>

        {remaining > 0 && (
          <p className="mt-5 rounded-xl border border-blue-500/20 bg-blue-500/[0.06] px-4 py-3 text-xs text-blue-300/80">
            {tr
              ? `${remaining} araç daha (PDF to Word, Excel, PowerPoint dönüşümleri ve fazlası) Plus ve üzeri planlarda mevcuttur.`
              : `${remaining} more tools (PDF to Word, Excel, PowerPoint conversions and more) are available on Plus and higher plans.`}
          </p>
        )}
      </motion.div>
    </motion.div>
  );
}

/** "13 araç" / "13 tools" gibi araç sayısı satırını yakalar. */
function isToolCountFeature(text: string): boolean {
  return /^\d+\s*(araç|tools)\b/i.test(text.trim());
}

// ─── Plan Cards ───────────────────────────────────────────────────────────────

function FreeCard({
  plan,
  lang,
  currency,
  displaySymbol,
  onCta,
  isCurrent,
}: {
  plan: PlanDefinition;
  lang: Language;
  currency: Currency;
  displaySymbol?: string;
  onCta: () => void;
  isCurrent?: boolean;
}) {
  const tr = lang === "tr";
  const features = softenGiftLines(tr ? plan.featuresTr : plan.featuresEn, tr, useAiNotOpen());
  const sym = displaySymbol ?? (currency === "TRY" ? "₺" : "$");
  const freeLabel = `${sym}0`;
  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px 240px 0px" }}
      transition={{ duration: 0.45, delay: 0 }}
      className="nb-plan-card relative rounded-2xl border border-white/10 bg-white/[0.03] p-5 lg:p-7 flex flex-col h-full hover:border-white/20 hover:bg-white/[0.05] transition-all duration-300"
    >
      <div className="text-2xl mb-3">🆓</div>
      <h3 className="text-xl font-bold text-white mb-1">{tr ? plan.nameTr : plan.nameEn}</h3>
      <p className="text-gray-400 text-sm mb-5">{(tr ? plan.taglineTr : plan.taglineEn) || (tr ? "Başla, kart gerekmez." : "Get started, no card required.")}</p>
      <div className="mb-6 flex items-baseline gap-1.5">
        <span className="text-4xl lg:text-5xl font-black text-white">{freeLabel}</span>
        <span className="text-gray-400 text-sm">{tr ? "/ ay" : "/ mo"}</span>
      </div>
      <ul className="space-y-2.5 flex-1 mb-7">
        {features.map((f) => <Feature key={f} text={f} highlight={false} />)}
      </ul>
      {isCurrent ? (
        <button
          type="button"
          disabled
          aria-disabled="true"
          className="w-full cursor-default rounded-xl border border-emerald-400/30 bg-emerald-500/10 py-3 text-sm font-semibold text-emerald-300"
        >
          {tr ? "Mevcut planın" : "Your current plan"}
        </button>
      ) : (
        <button
          onClick={onCta}
          className="w-full py-3 rounded-xl border border-white/20 text-white text-sm font-semibold hover:bg-white/8 transition-all"
        >
          {tr ? "Ücretsiz Başla" : "Start for Free"}
        </button>
      )}
      {isCurrent ? null : (
        <p className="mt-3 text-center text-[12px] text-gray-400">
          {tr ? "Kart bilgisi istenmez · 30 saniyede hazır" : "No card required · ready in 30 seconds"}
        </p>
      )}
    </motion.div>
  );
}

function MonthlyOnlyCard({
  plan,
  currency,
  lang,
  delay,
  displaySymbol,
  onCta,
  comingSoon = false,
  onNotify,
  onShowPerks,
  starterTools = [],
  adminPrices = false,
}: {
  plan: PlanDefinition;
  currency: Currency;
  lang: Language;
  delay: number;
  displaySymbol?: string;
  onCta: () => void;
  comingSoon?: boolean;
  /** Ödemeler kapalıyken "Haber ver" düğmesi — plan açılınca bilgi istemek için. */
  onNotify?: () => void;
  onShowPerks?: () => void;
  starterTools?: FeatureKey[];
  adminPrices?: boolean;
}) {
  const pricesHidden = PRICES_HIDDEN && !adminPrices;
  const tr = lang === "tr";
  const features = softenGiftLines(tr ? plan.featuresTr : plan.featuresEn, tr, useAiNotOpen());
  const price = faceValue(plan.pricing.monthly[currency]);
  const sym = displaySymbol ?? (currency === "TRY" ? "₺" : "$");
  const isPlus = plan.id === "PLUS";
  const isStarter = plan.id === "STARTER";
  const [showTools, setShowTools] = useState(false);

  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px 240px 0px" }}
      transition={{ duration: 0.45, delay }}
      style={isPlus ? { scale: 1.02 } : undefined}
      className={`nb-plan-card ${isPlus ? "nb-plan-card--hot" : ""} relative rounded-2xl p-5 lg:p-7 flex flex-col h-full transition-all duration-300 ${
        isPlus
          ? "border border-blue-500/50 bg-gradient-to-b from-blue-950/60 to-slate-950/60 shadow-2xl shadow-blue-500/15 ring-1 ring-blue-500/20"
          : "border border-white/10 bg-white/[0.03] hover:border-white/20 hover:bg-white/[0.05]"
      }`}
    >
      {isPlus && (
        <>
          <div className="absolute inset-0 rounded-2xl overflow-hidden pointer-events-none">
            <div
              className="absolute inset-0 opacity-30"
              style={{
                animation: "lp-ping-slow 3s ease-in-out infinite",
                background: "radial-gradient(ellipse at 50% 0%, rgba(59,130,246,0.3), transparent 70%)",
              }}
            />
          </div>
          {POPULAR_BADGE_HIDDEN ? null : (
          <div className="absolute -top-3.5 inset-x-0 flex justify-center">
            <span className="bg-gradient-to-r from-blue-600 to-indigo-600 text-white text-xs font-bold px-4 py-1.5 rounded-full shadow-lg shadow-blue-500/30">
              ⭐ {tr ? "En Popüler" : "Most Popular"}
            </span>
          </div>
          )}
        </>
      )}
      {/* Tek öne çıkan plan: yalnızca Plus "En Popüler" rozeti taşır (Başlangıç rozeti kaldırıldı). */}
      {comingSoon && (
        <span className="absolute right-3 top-3 rounded-full border border-amber-400/30 bg-amber-400/10 px-2.5 py-0.5 text-[12px] font-semibold text-amber-200">
          {tr ? "Çok yakında" : "Coming very soon"}
        </span>
      )}

      <div className="text-2xl mb-3 mt-2">{isPlus ? "🚀" : "⚡"}</div>
      <h3 className="text-xl font-bold text-white mb-1">{tr ? plan.nameTr : plan.nameEn}</h3>
      <p className={`text-sm mb-5 ${isPlus ? "text-blue-300/90" : "text-gray-400"}`}>
        {(tr ? plan.taglineTr : plan.taglineEn) || (isPlus
          ? (tr ? "Bireyler için akıllı seçim." : "The smart choice for individuals.")
          : (tr ? "PDF işine yeni başlayanlar için." : "Perfect for getting started."))}
      </p>

      {pricesHidden ? (
        <div className="mb-6 flex items-baseline gap-1.5">
          <span className="text-3xl lg:text-4xl font-black text-white">{priceComingSoonLabel(tr)}</span>
        </div>
      ) : (
      <div className="mb-6 flex items-baseline gap-1.5">
        <span className="text-gray-400 text-lg font-semibold">{sym}</span>
        <NumberFlow
          value={price}
          format={{ maximumFractionDigits: currency === "USD" ? 2 : 0 }}
          className="text-4xl lg:text-5xl font-black text-white tabular-nums"
          spinTiming={{ duration: 450, easing: "cubic-bezier(0.4, 0, 0.2, 1)" }}
          transformTiming={{ duration: 450, easing: "cubic-bezier(0.4, 0, 0.2, 1)" }}
        />
        <span className="text-gray-400 text-sm">{tr ? "/ ay" : "/ mo"}</span>
      </div>
      )}

      <ul className="space-y-2.5 flex-1 mb-7">
        {features.map((f) =>
          isStarter && isToolCountFeature(f) ? (
            <Feature
              key={f}
              text={
                starterTools.length > 0
                  ? `${starterTools.length} ${tr ? "araç" : "tools"}`
                  : f
              }
              highlight={isPlus}
              action={
                <button
                  type="button"
                  onClick={() => setShowTools(true)}
                  className="inline-flex items-center gap-1 rounded-full border border-blue-500/40 bg-blue-500/10 px-2 py-0.5 text-[12px] font-semibold text-blue-300 hover:bg-blue-500/20 transition-colors"
                >
                  {tr ? "Hangileri?" : "Which?"}
                </button>
              }
            />
          ) : (
            <Feature key={f} text={f} highlight={isPlus} />
          ),
        )}
      </ul>

      <AnimatePresence>
        {showTools && (
          <StarterToolsModal
            lang={lang}
            tools={starterTools}
            onClose={() => setShowTools(false)}
          />
        )}
      </AnimatePresence>

      <button
        onClick={comingSoon ? onNotify : onCta}
        disabled={comingSoon && !onNotify}
        className={`nb-plan-cta w-full py-3 rounded-xl text-sm font-bold transition-all ${
          comingSoon
            ? "border border-white/25 text-gray-100 hover:bg-white/10"
            : isPlus
              ? "bg-gradient-to-r from-blue-600 to-indigo-600 text-white hover:from-blue-500 hover:to-indigo-500 shadow-lg shadow-blue-500/30 py-3.5"
              : "border border-white/20 text-white hover:bg-white/8"
        }`}
      >
        {comingSoon
          ? (tr ? "Haber ver" : "Notify me")
          : isPlus ? (tr ? "Plus'ı Başlat" : "Start Plus") : (tr ? "Başlangıç'ı Başlat" : "Start Starter")}
      </button>
      {onShowPerks && (
        <button
          type="button"
          onClick={onShowPerks}
          className="relative z-10 mt-2 w-full cursor-pointer touch-manipulation rounded-lg py-2 text-center text-[13px] font-semibold text-blue-300/90 underline underline-offset-2 transition hover:bg-white/[0.04] hover:text-blue-200"
        >
          {tr ? "Tüm ayrıcalıkları gör →" : "See all perks →"}
        </button>
      )}
    </motion.div>
  );
}

/** Pro and Business each manage their own billing cycle toggle internally. */
/** Ekip en fazla 50 kişi: 5 dahil + 45 ek (sunucudaki BUSINESS_TEAM ile AYNI). */
const MAX_EXTRA_SEATS = 45;

function CycleAwareCard({
  plan,
  currency,
  lang,
  delay,
  displaySymbol,
  onCta,
  comingSoon = false,
  onNotify,
  onShowPerks,
  adminPrices = false,
}: {
  plan: PlanDefinition;
  currency: Currency;
  lang: Language;
  delay: number;
  displaySymbol?: string;
  onCta: (cycle: BillingCycle, extraSeats: number) => void;
  comingSoon?: boolean;
  onNotify?: () => void;
  onShowPerks?: () => void;
  adminPrices?: boolean;
}) {
  const pricesHidden = PRICES_HIDDEN && !adminPrices;
  /**
   * VARSAYILAN YILLIK.
   *
   * Ölçülmüş bulgu: aylık fiyat önce gösterildiğinde ziyaretçi o rakama
   * demirliyor ve yıllığa geçtiğinde toplam tutar "pahalı" hissettiriyor;
   * yıllık varsayılan olduğunda ise kişi başı gelir belirgin artıyor ve yıllık
   * müşteri daha az ayrılıyor. Aylık seçenek kaldırılmıyor — yalnız sıra değişti.
   */
  const [cycle, setCycle] = useState<BillingCycle>("YEARLY");
  const [extraSeats, setExtraSeats] = useState(0);
  const tr = lang === "tr";
  const features = softenGiftLines(tr ? plan.featuresTr : plan.featuresEn, tr, useAiNotOpen());
  const isPro = plan.id === "PRO";
  const isPlus = plan.id === "PLUS";
  const isBusiness = plan.id === "BUSINESS";
  const sym = displaySymbol ?? (currency === "TRY" ? "₺" : "$");

  const baseMonthlyPrice = monthlyEquivPrice(plan, currency, cycle);
  const { pricing: serverPricing } = useSettings();
  const seatUnits = seatUnitFrom(serverPricing); // ek koltuk: yönetim panelindeki fiyat defteri
  const extraSeatUnitPrice = faceValue(currency === "TRY" ? Math.round(seatUnits.TRY * 100) : Math.round(seatUnits.USD * 100));
  // Koltukta indirim yok (sunucudaki payments.controller ile AYNI).
  const extraSeatTotal = isBusiness ? extraSeats * extraSeatUnitPrice : 0;
  const displayPrice = baseMonthlyPrice + extraSeatTotal;
  const isYearly = cycle === "YEARLY";
  const baseYearlyTotal = faceValue(plan.pricing.yearly[currency]);
  const yearlyTotal = isBusiness
    ? baseYearlyTotal + extraSeats * extraSeatUnitPrice * 12
    : baseYearlyTotal;
  const savePct = yearlySavingsPct(plan, currency);

  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px 240px 0px" }}
      transition={{ duration: 0.45, delay }}
      className={`nb-plan-card ${isPlus ? "nb-plan-card--hot" : ""} relative rounded-2xl p-5 lg:p-7 flex flex-col h-full transition-all duration-300 ${
        isPlus
          ? "border border-blue-500/50 bg-gradient-to-b from-blue-950/60 to-slate-950/60 shadow-2xl shadow-blue-500/15 ring-1 ring-blue-500/20"
          : isPro
          ? "nb-pro-pulse border border-amber-500/50 bg-white/[0.04] hover:bg-white/[0.06]"
          : "border border-violet-500/25 bg-white/[0.03] hover:border-violet-500/40 hover:bg-white/[0.05]"
      }`}
    >
      {comingSoon && (
        <span className="absolute right-3 top-3 rounded-full border border-amber-400/30 bg-amber-400/10 px-2.5 py-0.5 text-[12px] font-semibold text-amber-200">
          {tr ? "Çok yakında" : "Coming very soon"}
        </span>
      )}
      {/* Badge */}
      <div className="absolute -top-3.5 inset-x-0 flex justify-center">
        {isPlus ? (
          POPULAR_BADGE_HIDDEN ? null : (
          <span className="bg-gradient-to-r from-blue-600 to-indigo-600 text-white text-xs font-bold px-4 py-1.5 rounded-full shadow-lg shadow-blue-500/30">
            ⭐ {tr ? "En Popüler" : "Most Popular"}
          </span>
          )
        ) : isPro ? (
          <span className="relative overflow-hidden bg-gradient-to-r from-amber-700 to-orange-700 text-white text-xs font-bold px-4 py-1.5 rounded-full">
            <span
              className="absolute inset-0 -skew-x-12 bg-gradient-to-r from-transparent via-white/25 to-transparent"
              style={{ animation: "shimmer 2.5s ease-in-out infinite" }}
            />
            <span className="relative">⚡ {tr ? (plan.badge?.textTr ?? fillPlanTokens("Ayda {monthly.PRO} işlem", "tr")) : (plan.badge?.textEn ?? fillPlanTokens("{monthly.PRO} ops / month", "en"))}</span>
          </span>
        ) : (
          <span className="bg-violet-600 text-white text-xs font-bold px-4 py-1.5 rounded-full">
            🏢 {tr ? "Kurumsal" : "Enterprise"}
          </span>
        )}
      </div>

      <div className="text-2xl mb-3 mt-2">{isPlus ? "🚀" : isPro ? "💎" : "🏢"}</div>
      <h3 className="text-xl font-bold text-white mb-1">{tr ? plan.nameTr : plan.nameEn}</h3>
      <p className="text-gray-400 text-sm mb-3">
        {(tr ? plan.taglineTr : plan.taglineEn) || (isPlus || isPro
          ? (tr ? "Düzenli kullananlar için en iyi seçim." : "For power users who stay.")
          : (tr ? "Kurumsal ekipler ve organizasyonlar için." : "Built for enterprise teams and organizations."))}
      </p>

      {/* Per-card billing toggle — sadece yıllık seçeneği olan planlarda (Business aylık) */}
      {!pricesHidden && !plan.monthlyOnlyBilling && (
        <CardBillingToggle
          cycle={cycle}
          onChange={setCycle}
          lang={lang}
          savePct={savePct}
          cardId={plan.id}
        />
      )}

      {/* Extra seats stepper — Business only */}
      {isBusiness && (
        <div className="mb-4 rounded-xl border border-violet-500/20 bg-violet-500/5 px-3 py-2.5">
          <p className="text-center text-xs font-semibold text-slate-200">
            {tr ? "Ekstra Kişi" : "Extra Seats"}{" "}
            <span className="text-violet-300">
              {tr ? `(siz dahil 5 +${extraSeats} · en çok 50 kişi)` : `(5 incl. you +${extraSeats} · up to 50)`}
            </span>
          </p>
          {!pricesHidden && (
            <p className="mt-0.5 text-center text-[11px] text-slate-400">
              {tr
                ? `+${currency === "TRY" ? `₺${seatUnits.TRY}` : `$${seatUnits.USD}`}/kişi/ay · havuza +500 işlem`
                : `+${currency === "TRY" ? `₺${seatUnits.TRY}` : `$${seatUnits.USD}`}/seat/mo · +500 operations to the pool`}
            </p>
          )}
          <div className="mt-2 flex items-center justify-center gap-3">
            <button
              type="button"
              aria-label={tr ? "Ekstra kişiyi azalt" : "Remove one seat"}
              onClick={() => setExtraSeats((n) => Math.max(0, n - 1))}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
            >
              −
            </button>
            <span className="w-8 text-center text-sm font-bold text-white tabular-nums">{extraSeats}</span>
            <button
              type="button"
              aria-label={tr ? "Ekstra kişiyi artır" : "Add one seat"}
              onClick={() => setExtraSeats((n) => Math.min(MAX_EXTRA_SEATS, n + 1))}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-violet-500/30 bg-violet-500/10 text-violet-300 hover:bg-violet-500/20"
            >
              +
            </button>
          </div>
          {!pricesHidden && extraSeats > 0 && (
            <p className="mt-1.5 text-[11px] text-violet-400">
              {tr
                ? `${5 + extraSeats} kişi · ${fmt(extraSeatTotal, currency)}/ay ekstra`
                : `${5 + extraSeats} seats · ${fmt(extraSeatTotal, currency)}/mo extra`}
            </p>
          )}
        </div>
      )}

      {/* Yearly savings badge */}
      <AnimatePresence>
        {!pricesHidden && isYearly && savePct > 0 && (
          <motion.div
            key="save-badge"
            initial={{ opacity: 0, height: 0, marginBottom: 0 }}
            animate={{ opacity: 1, height: "auto", marginBottom: 8 }}
            exit={{ opacity: 0, height: 0, marginBottom: 0 }}
            transition={{ duration: 0.25 }}
          >
            <span className="text-xs font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full">
              {tr ? `%${savePct} Tasarruf` : `Save ${savePct}%`}
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      {pricesHidden ? (
        <div className="mb-6 flex items-baseline gap-1.5">
          <span className="text-3xl lg:text-4xl font-black text-white">{priceComingSoonLabel(tr)}</span>
        </div>
      ) : (
      <>
      {/* Price — counter-style animation */}
      <div className="mb-1 flex items-baseline gap-1.5">
        <span className="text-gray-400 text-lg font-semibold">{sym}</span>
        <NumberFlow
          value={displayPrice}
          // Yıllık tutarlar 12'ye tam bölünür (₺2.400 / 12 = ₺200); küsuratlı bir fiyat girilirse kuruşlu gösterilir,
          // yuvarlanıp yanlış toplam gösterilmez.
          format={{
            minimumFractionDigits: currency === "TRY" && !Number.isInteger(displayPrice) ? 2 : 0,
            maximumFractionDigits: currency === "USD" || !Number.isInteger(displayPrice) ? 2 : 0,
          }}
          className="text-4xl lg:text-5xl font-black text-white tabular-nums"
          spinTiming={{ duration: 500, easing: "cubic-bezier(0.4, 0, 0.2, 1)" }}
          transformTiming={{ duration: 500, easing: "cubic-bezier(0.4, 0, 0.2, 1)" }}
        />
        <span className="text-gray-400 text-sm">{tr ? "/ ay" : "/ mo"}</span>
      </div>

      {/* Billing note */}
      <div className="mb-5 h-5">
        <AnimatePresence mode="wait">
          {isYearly ? (
            <motion.p
              key="yearly-note"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.2 }}
              className="text-gray-400 text-xs"
            >
              {tr
                ? `Tek seferde ${fmt(yearlyTotal, currency)} yıllık faturalandırılır`
                : `${fmt(yearlyTotal, currency)} billed once a year`}
            </motion.p>
          ) : (
            <motion.p
              key="monthly-note"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.2 }}
              className="text-gray-400 text-xs"
            >
              {tr ? "Aylık faturalandırılır" : "Billed monthly"}
            </motion.p>
          )}
        </AnimatePresence>
      </div>
      </>
      )}

      <ul className="space-y-2.5 flex-1 mb-7">
        {features.map((f) => <Feature key={f} text={f} highlight={false} />)}
      </ul>

      <p className={`text-gray-400 text-xs mb-3 text-center ${pricesHidden ? "hidden" : ""}`}>
        {isPlus || isPro
          ? (tr ? "Yıllık taahhüt en iyi fiyat-değer dengesini sunar" : "Yearly commitment offers the best value")
          : (tr ? "Kurumsal lisanslama · organizasyonunuzla ölçeklenir" : "Enterprise licensing built to scale with your organization")}
      </p>

      <button
        onClick={comingSoon ? onNotify : () => onCta(cycle, isBusiness ? extraSeats : 0)}
        disabled={comingSoon && !onNotify}
        className={`w-full py-3 rounded-xl text-sm font-semibold transition-all ${
          comingSoon
            ? "border border-white/25 text-gray-100 hover:bg-white/10"
            : isPlus
              ? "bg-gradient-to-r from-blue-600 to-indigo-600 text-white hover:from-blue-500 hover:to-indigo-500"
              : isPro
              ? "border border-amber-500/40 text-amber-300 hover:bg-amber-500/10"
              : "border border-violet-500/40 text-violet-300 hover:bg-violet-500/10"
        }`}
      >
        {comingSoon
          ? (tr ? "Haber ver" : "Notify me")
          : isPlus
          ? (tr ? "Plus'ı Başlat" : "Start Plus")
          : isPro
          ? (tr ? "Pro'ya Geç" : "Go Pro")
          : (tr
              ? `İşletme paketini başlat${extraSeats > 0 ? ` · ${5 + extraSeats} Kişi` : ""}`
              : `Start Business${extraSeats > 0 ? ` · ${5 + extraSeats} Seats` : ""}`)}
      </button>
      {!comingSoon && <GuvenSatiri language={lang} />}
      {onShowPerks && (
        <button
          type="button"
          onClick={onShowPerks}
          className={`relative z-10 mt-2 w-full cursor-pointer touch-manipulation rounded-lg py-2 text-center text-[13px] font-semibold underline underline-offset-2 transition hover:bg-white/[0.04] ${
            isPlus ? "text-blue-300/90 hover:text-blue-200" : isPro ? "text-amber-300/90 hover:text-amber-200" : "text-violet-300/90 hover:text-violet-200"
          }`}
        >
          {tr ? "Tüm ayrıcalıkları gör →" : "See all perks →"}
        </button>
      )}
    </motion.div>
  );
}

/**
 * GÜVEN SATIRI — ödeme düğmesinin HEMEN ALTINDA.
 *
 * Ölçülmüş bulgu: güven işaretleri (iade, iptal, ödeme güvenliği) düğmenin
 * görsel yakınında durduğunda dönüşüm belirgin yükseliyor; aşağıdaki SSS'te
 * durduklarında ise kullanıcı onları görmeden karar veriyor. Fiyatı gördüğü an
 * kaygının en yüksek olduğu andır — cevap orada verilmeli.
 */
function GuvenSatiri({ language }: { language: Language }) {
  const tr = language === "tr";
  const maddeler = tr
    ? ["7 gün iade garantisi " + REFUND_SCOPE.tr.badgeSuffix, "Otomatik yenileme yok", "Güvenli ödeme (PayTR)", "Kart bilgileriniz bizde saklanmaz"]
    : ["7-day money-back " + REFUND_SCOPE.en.badgeSuffix, "No auto-renewal", "Secure payment (PayTR)", "Your card details are never stored by us"];
  return (
    <ul className="mt-3 space-y-1">
      {maddeler.map((m) => (
        <li key={m} className="flex items-center justify-center gap-1.5 text-[12px] text-gray-400">
          <span className="text-emerald-400">✓</span>
          {m}
        </li>
      ))}
    </ul>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

interface PricingSectionProps {
  language: Language;
  onUseWebApp: () => void;
  /** Ödemeler kapalıyken kartlardaki "Haber ver" düğmesi (iletişim penceresini açar). */
  onNotify?: () => void;
  onSelectPlan?: (planId: "STARTER" | "PLUS" | "PRO" | "BUSINESS", billingCycle: BillingCycle, extraSeats?: number) => void;
  /** Giriş yapmış kullanıcının planı: FREE ise ücretsiz kartı "Mevcut planın" (tıklanamaz) olur. */
  currentPlan?: string | null;
  /** Yönetici oturumu: ödemeler kullanıcılara kapalıyken de satın alma düğmeleri çalışır (canlı deneme için). */
  adminTestCheckout?: boolean;
  /** 7 Günlük Geçiş kartındaki düğme (giriş yapmış kullanıcı). Verilmezse düğme kayıt/giriş akışına gider. */
  onSelectShortPass?: () => void;
}

export default function PricingSection({ language, onUseWebApp, onSelectPlan, onSelectShortPass, onNotify, currentPlan, adminTestCheckout = false }: PricingSectionProps) {
  useWowLayer();
  const tr = language === "tr";
  const pricesHidden = PRICES_HIDDEN && !adminTestCheckout;
  const copy = pricingSectionCopy(language);
  const { cards, flags, pricing } = useSettings();
  const toolCount = useToolCount();
  const editorLimits = useEditorLimits();
  const tierVersion = useTierVersion();
  // "Ödemeleri kapat" kill-switch'i (varsayılan açık) → ücretli planlar "Yakında".
  // Yalnızca admin anahtarı açıkça KAPATINCA (paymentsDisabled === false) satın alma açılır.
  // İhracat istisnası yalnız admin anahtarı AÇIKÇA kapatılınca (=false) açıktır; varsayılan: herkese KDV'li.
  const exportExemption = flags?.featureFlags?.exportExemptionDisabled === false;
  const comingSoon = !adminTestCheckout && (PRICES_HIDDEN || flags?.featureFlags?.paymentsDisabled !== false);
  // "Tüm ayrıcalıkları gör" popup'ı — hangi planın detayı açık.
  const [perksPlan, setPerksPlan] = useState<PlanId | null>(null);
  const starterTools: FeatureKey[] = (
    cards?.starterTools?.length ? cards.starterTools : STARTER_TOOL_IDS
  ) as FeatureKey[];
  const { currency: checkoutCurrency, loading } = useCheckoutCurrency();
  // EUR kullanıcıya gösterim için, ödeme USD bandıyla işlenir.
  // "USD" fiyatlar gösterildiğinde simge "$" yerine "€" gösterilir.
  const isEurDisplay = checkoutCurrency === "EUR";
  const currency: Currency = checkoutCurrency === "TRY" ? "TRY" : "USD";
  const currencySymbol = checkoutCurrency === "TRY" ? "₺" : checkoutCurrency === "EUR" ? "€" : "$";

  // ADMIN FİYATINA BAĞLAMA (sadece TRY, PRO/BUSINESS): ana sayfada GÖRÜLEN fiyat,
  // admin paneline girilen ödeme (checkout) tutarıyla AYNI olsun. Aksi halde müşteri
  // bir fiyat görüp başka ödenir. USD/EUR statik kalır (admin yalnız TRY yönetir).
  const plansAdjusted = useMemo<PlanDefinition[]>(() => {
    const pc = cards?.planCards;
    // Admin plan kartı metni varsa varsayılanın üzerine yaz (boş alan = varsayılan).
    const withCard = (p: PlanDefinition): PlanDefinition => {
      const c = pc?.[p.id];
      if (!c) return p;
      return {
        ...p,
        nameTr: c.nameTr || p.nameTr,
        nameEn: c.nameEn || p.nameEn,
        taglineTr: c.taglineTr || p.taglineTr,
        taglineEn: c.taglineEn || p.taglineEn,
        featuresTr: c.featuresTr?.length ? c.featuresTr : p.featuresTr,
        featuresEn: c.featuresEn?.length ? c.featuresEn : p.featuresEn,
      };
    };
    // Fiyat bağlama ödeme özetiyle ve sunucuyla AYNI kuraldır (lib/checkoutQuote.ts):
    // Business yıllığı sabit tutardır (15.000); 12 ile çarpılırsa
    // ekranda indirimsiz tutar görünür ama ödemede indirimli tutar çekilir.
    // {editorFree} gibi yer tutucular yönetim panelindeki PDF Düzenle haklarıyla doldurulur.
    const fill = (p: PlanDefinition): PlanDefinition => ({
      ...p,
      featuresTr: p.featuresTr.map((f) => fillPlanTokens(fillEditorTokens(f, editorLimits), "tr")),
      featuresEn: p.featuresEn.map((f) => fillPlanTokens(fillEditorTokens(f, editorLimits), "en")),
      taglineTr: p.taglineTr ? fillPlanTokens(p.taglineTr, "tr") : p.taglineTr,
      taglineEn: p.taglineEn ? fillPlanTokens(p.taglineEn, "en") : p.taglineEn,
      badge: p.badge ? { ...p.badge, textTr: fillPlanTokens(p.badge.textTr, "tr"), textEn: fillPlanTokens(p.badge.textEn, "en") } : p.badge,
    });
    const filled = PLANS.map(withCard).map(fill);
    return pricing?.planPrices ? applyPriceBook(filled, pricing) : applyTryPriceOverrides(filled, pricing?.tryPrices);
  }, [pricing, cards, editorLimits, tierVersion]);
  const [free, starter, plus, pro, business] = plansAdjusted;

  return (
    <section id="pricing" className="relative py-12 md:py-20 overflow-hidden">
      {/* Glow background */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(59,130,246,0.07)_0%,transparent_70%)]" />

      <style>{`
        @keyframes nb-pro-pulse {
          0%,100% { box-shadow: 0 0 0 0 rgba(245,158,11,0.0), 0 0 14px 0 rgba(245,158,11,0.12); border-color: rgba(245,158,11,0.35); }
          50% { box-shadow: 0 0 0 3px rgba(245,158,11,0.18), 0 0 34px 4px rgba(245,158,11,0.35); border-color: rgba(251,191,36,0.9); }
        }
        .nb-pro-pulse { animation: nb-pro-pulse 2.4s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) { .nb-pro-pulse { animation: none; } }
        @keyframes shimmer {
          0%,100% { transform: translateX(-150%) skewX(-12deg); }
          50% { transform: translateX(250%) skewX(-12deg); }
        }
      `}</style>

      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8" aria-busy={loading}>
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "0px 0px 240px 0px" }}
          className="text-center mb-10"
        >
          <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-300 text-sm font-medium mb-6">
            ✦ {tr ? "Fiyatlandırma" : "Pricing"}
          </span>
          <h2
            className="text-3xl sm:text-4xl md:text-5xl font-extrabold text-white mb-4"
            style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
          >
            {tr ? "Her Ölçeğe Uygun Plan" : "Plans for Every Scale"}
          </h2>
          <p className="text-gray-400 text-base sm:text-lg max-w-xl mx-auto mb-6">
            {tr
              ? "Ücretsiz başla, büyüdükçe yükselt. Otomatik yenileme yok, gizli ücret yok."
              : "Start free, upgrade as you grow. No auto-renewal, no hidden charges."}
          </p>

          {/* 7-Day Money-Back Guarantee Banner */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "0px 0px 240px 0px" }}
            transition={{ duration: 0.4, delay: 0.15 }}
            className="inline-flex items-center gap-3 px-4 sm:px-5 py-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 mb-8"
          >
            <span className="text-xl">💰</span>
            <div className="text-left">
              <p className="text-emerald-300 font-bold text-sm">{copy.refundHeading}</p>
              <p className="text-emerald-400 text-xs mt-0.5 max-w-xs">{copy.refundBody}</p>
            </div>
          </motion.div>
        </motion.div>

        {/* Fiyat kartları: mobilde alt alta, tablette 2'li, masaüstünde 3/5'li ızgara (yatay kaydırma yok) */}
        <div className="grid grid-cols-1 items-stretch gap-4 pt-5 sm:grid-cols-2 lg:grid-cols-3 lg:gap-5 xl:grid-cols-5">
          <FreeCard
            plan={free}
            lang={language}
            currency={currency}
            displaySymbol={currencySymbol}
            onCta={onUseWebApp}
            isCurrent={currentPlan === "FREE"}
          />
          <MonthlyOnlyCard
            plan={starter}
            currency={currency}
            lang={language}
            delay={0.04}
            displaySymbol={currencySymbol}
            starterTools={starterTools}
            comingSoon={comingSoon}
            adminPrices={adminTestCheckout}
            onNotify={onNotify}
            onShowPerks={() => setPerksPlan("STARTER")}
            onCta={onSelectPlan ? () => onSelectPlan("STARTER", "MONTHLY") : onUseWebApp}
          />
          <CycleAwareCard
            plan={plus}
            currency={currency}
            lang={language}
            delay={0.08}
            displaySymbol={currencySymbol}
            comingSoon={comingSoon}
            adminPrices={adminTestCheckout}
            onNotify={onNotify}
            onShowPerks={() => setPerksPlan("PLUS")}
            onCta={onSelectPlan ? (cycle) => onSelectPlan("PLUS", cycle, 0) : () => onUseWebApp()}
          />
          <CycleAwareCard
            plan={pro}
            currency={currency}
            lang={language}
            delay={0.12}
            displaySymbol={currencySymbol}
            comingSoon={comingSoon}
            adminPrices={adminTestCheckout}
            onNotify={onNotify}
            onShowPerks={() => setPerksPlan("PRO")}
            onCta={onSelectPlan ? (cycle) => onSelectPlan("PRO", cycle, 0) : () => onUseWebApp()}
          />
          <CycleAwareCard
            plan={business}
            currency={currency}
            lang={language}
            delay={0.16}
            displaySymbol={currencySymbol}
            comingSoon={comingSoon}
            adminPrices={adminTestCheckout}
            onNotify={onNotify}
            onShowPerks={() => setPerksPlan("BUSINESS")}
            onCta={onSelectPlan ? (cycle, extraSeats) => onSelectPlan("BUSINESS", cycle, extraSeats) : () => onUseWebApp()}
          />
        </div>

        {/* 7 Günlük Geçiş: yalnız panelde satış açıksa (yönetici denemesi için her zaman), yalnız TL, fiyat sunucudan */}
        {pricing?.shortPass && currency === "TRY" && !pricesHidden && (adminTestCheckout || (shortPassSaleOpen(flags) && !comingSoon)) ? (
          <ShortPassCard
            language={language}
            info={pricing.shortPass}
            currentPlan={currentPlan}
            onSelect={onSelectShortPass ?? onUseWebApp}
          />
        ) : null}

        {/* VAT info note — kullanıcıya yalnız KENDİ durumu gösterilir (TL = Türkiye, KDV dahil; döviz = yurt dışı, KDV yok) */}
        {pricesHidden ? null : (
        <p className="text-center text-gray-400 text-xs mt-4">
          {currency === "TRY"
            ? tr
              ? "Gösterilen tüm fiyatlara %20 KDV dahildir."
              : "All prices shown include 20% VAT."
            : exportExemption
              ? tr
                ? "Yurt dışında yaşayıp yurt dışı kartla ödeyenlere KDV uygulanmaz (ihracat istisnası); kart yurt içi çıkarsa KDV’li faturalandırılır."
                : "No VAT for customers abroad paying with a card issued abroad (export exemption); a domestic card is invoiced with VAT."
              : tr
                ? "Gösterilen fiyatlara %20 KDV ödeme ekranında eklenir."
                : "20% VAT is added to the prices shown at checkout."}
        </p>
        )}

        {/* Trust line */}
        <p className="text-center text-gray-400 text-sm mt-3">
          {tr
            ? "SSL şifreli · Otomatik yenileme yok"
            : "SSL encryption · No auto-renewal"}
          <span className="block mt-2 font-semibold">
            <span className="inline-flex items-center gap-2">
              🔒 {tr ? "Güvenli ödeme:" : "Secure payments:"}
              <PaytrBadge height={18} tr={tr} />
            </span>
          </span>
          {!pricesHidden && isEurDisplay && (
            <span className="block mt-1 text-xs text-amber-400/80">
              {tr
                ? "EUR fiyatlar gösterim amaçlıdır; ödeme USD bant fiyatıyla işlenir."
                : "EUR prices are for display. Payment is processed at the equivalent USD rate."}
            </span>
          )}
        </p>

        {/*
          KARTLARIN HEMEN ALTI — kaygının en yüksek olduğu nokta.
          Ölçülmüş bulgu: güven içeriğinin en çok işe yaradığı yer, fiyat
          kartlarıyla karşılaştırma tablosu arasıdır; kişi fiyatı görmüş,
          "değer mi?" diye soruyordur.

          NOT: Burada uydurma kullanıcı sayısı ya da sahte yorum YOK. Elimizde
          gerçek bir sosyal kanıt verisi (doğrulanmış kullanıcı sayısı, yorum)
          olmadığı için doğrulanabilir ÜRÜN GERÇEKLERİ yazıldı. Sahte rakam
          kısa vadede tıklama getirir, yakalandığında güveni tamamen bitirir.
        */}
        <div className="mt-10 grid max-w-3xl mx-auto grid-cols-1 gap-3 sm:grid-cols-3">
          {(language === "tr"
            ? [
                { b: `${toolCount} araç`, a: "Tek abonelikle hepsi — ayrı ayrı ürün satın almana gerek yok." },
                { b: "Dosyan sende kalır", a: "Birleştirme, imzalama, kırpma gibi araçlar tarayıcında çalışır; dosya sunucuya gitmez." },
                { b: "Otomatik yenileme yok", a: "Dönem bitince hesabın Ücretsiz plana döner; kartından senin onayın olmadan çekim yapılmaz." },
              ]
            : [
                { b: `${toolCount} tools`, a: "All included in one subscription — no separate products to buy." },
                { b: "Your file stays with you", a: "Merging, signing and cropping run in your browser; the file is never uploaded." },
                { b: "No auto-renewal", a: "When the period ends your account returns to Free; your card is never charged without your confirmation." },
              ]
          ).map((x) => (
            <div
              key={x.b}
              className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4 text-center"
            >
              <p className="text-sm font-bold text-white">{x.b}</p>
              <p className="mt-1 text-[12px] leading-relaxed text-gray-400">{x.a}</p>
            </div>
          ))}
        </div>

      </div>

      <PlanPerksModal
        open={perksPlan !== null}
        planId={perksPlan}
        language={language}
        onClose={() => setPerksPlan(null)}
      />
    </section>
  );
}

/**
 * Yönetim paneli önizlemesi: ana sayfadaki fiyat kartının AYNISI (aynı bileşenler), yalnız yazılar panelde
 * düzenlenen taslaktan gelir. Düğmeler bir şey yapmaz; "Tüm ayrıcalıkları gör" gerçek pencereyi açar.
 */
export function PlanCardPreview({
  planId,
  language,
  card,
}: {
  planId: PlanId;
  language: Language;
  card: { nameTr: string; nameEn: string; taglineTr: string; taglineEn: string; featuresTr: string; featuresEn: string };
}) {
  const { pricing } = useSettings();
  const editorLimits = useEditorLimits();
  const tierVersion = useTierVersion();
  const { currency: checkoutCurrency } = useCheckoutCurrency();
  const currency: Currency = checkoutCurrency === "TRY" ? "TRY" : "USD";
  const symbol = checkoutCurrency === "TRY" ? "₺" : checkoutCurrency === "EUR" ? "€" : "$";
  const [perks, setPerks] = useState(false);
  const lines = (t: string) => t.split("\n").map((x) => x.trim()).filter(Boolean);

  const plan = useMemo<PlanDefinition | null>(() => {
    const base = PLANS.find((p) => p.id === planId);
    if (!base) return null;
    const ftr = lines(card.featuresTr);
    const fen = lines(card.featuresEn);
    const merged: PlanDefinition = {
      ...base,
      nameTr: card.nameTr || base.nameTr,
      nameEn: card.nameEn || base.nameEn,
      taglineTr: card.taglineTr || base.taglineTr,
      taglineEn: card.taglineEn || base.taglineEn,
      featuresTr: (ftr.length ? ftr : base.featuresTr).map((f) => fillPlanTokens(fillEditorTokens(f, editorLimits), "tr")),
      featuresEn: (fen.length ? fen : base.featuresEn).map((f) => fillPlanTokens(fillEditorTokens(f, editorLimits), "en")),
    };
    const [out] = pricing?.planPrices ? applyPriceBook([merged], pricing) : applyTryPriceOverrides([merged], pricing?.tryPrices);
    return out ?? merged;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [planId, card, pricing, editorLimits, tierVersion]);

  if (!plan) return null;
  const noop = () => undefined;
  return (
    <div className="pointer-events-auto text-left" aria-label="Kart önizlemesi">
      {planId === "FREE" ? (
        <FreeCard plan={plan} lang={language} currency={currency} displaySymbol={symbol} onCta={noop} />
      ) : planId === "STARTER" ? (
        <MonthlyOnlyCard plan={plan} currency={currency} lang={language} delay={0} displaySymbol={symbol} onCta={noop} adminPrices onShowPerks={() => setPerks(true)} starterTools={STARTER_TOOL_IDS as FeatureKey[]} />
      ) : (
        <CycleAwareCard plan={plan} currency={currency} lang={language} delay={0} displaySymbol={symbol} onCta={noop} adminPrices onShowPerks={() => setPerks(true)} />
      )}
      <PlanPerksModal open={perks} planId={planId} language={language} onClose={() => setPerks(false)} />
    </div>
  );
}
