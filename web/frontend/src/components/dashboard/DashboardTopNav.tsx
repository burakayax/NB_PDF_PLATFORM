import type { AuthUser } from "../../api/auth";
import type { PlanName } from "../../api/entitlement";
import { AI_QUOTA_CHANGED_EVENT, fetchAiQuota, type AiQuota } from "../../api/ai";
import { AiCreditHelp, creditBalance as aiCreditBalance, monthlyLeft } from "../tools/AiCreditBadge";
import { getSaasApiBase } from "../../api/saasBase";
import { useSettings } from "../../hooks/useSettings";
import type { Language } from "../../i18n/landing";
import { resolveCmsAssetUrl } from "../../lib/landingCmsMerge";
import { ws } from "../../i18n/workspace";
import { Coins, ChevronDown, Download, Sparkles, Zap } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from "react";
import { UserMenu } from "./UserMenu";
import { DailyPoolChip, type DailyPool } from "./DailyPoolChip";
import { TopUpModal } from "../tools/TopUpModal";
import { ThemeToggle } from "../common/ThemeToggle";
import { usePwaInstall } from "../../pwa/usePwaInstall";
import { MiniFlag } from "../common/MiniFlag";

// Emoji bayraklar Windows'ta harf olarak görünür → gerçek SVG bayraklar kullanılır.

/** Küçük, yuvarlatılmış SVG bayrak (react-phone-number-input flag seti). */
function FlagGlyph({ country, title }: { country: string; title?: string }) {
  return (
    <span className="flex h-3.5 w-5 shrink-0 items-center overflow-hidden rounded-[2px] ring-1 ring-white/10">
      <MiniFlag country={country} title={title} />
    </span>
  );
}

/**
 * Header'da kalıcı "Uygulamayı Yükle" butonu — sadık kullanıcılar için en yüksek
 * dönüşümlü PWA kurulum kalıbı (web.dev). Banner kapatılsa da görünür kalır
 * (`canInstall` dismiss'ten bağımsız); yüklenince/standalone'da gizlenir. iOS'ta
 * native prompt yok → talimat banner'ını yeniden açar.
 */
function HeaderInstallButton({ tr }: { tr: boolean }) {
  const { canInstall, iosManual, promptInstall, reopen } = usePwaInstall();
  if (!canInstall) {
    return null;
  }
  const label = tr ? "Uygulamayı yükle" : "Install app";
  return (
    <button
      type="button"
      onClick={() => (iosManual ? reopen() : void promptInstall())}
      title={label}
      aria-label={label}
      className="nb-transition inline-flex shrink-0 items-center gap-1.5 rounded-full border border-cyan-400/40 bg-cyan-500/12 px-2 py-1 text-[11px] font-bold text-cyan-100 hover:border-cyan-300/55 hover:bg-cyan-500/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-nb-primary/40 sm:px-3 sm:py-1.5 sm:text-xs"
    >
      <Download className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}

const LANG_OPTIONS: { code: Language; country: string; label: string }[] = [
  { code: "tr", country: "TR", label: "Türkçe" },
  { code: "en", country: "GB", label: "English" },
];

function LanguageDropdown({
  language,
  onLanguageChange,
}: {
  language: Language;
  onLanguageChange: (language: Language) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("mouseup", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mouseup", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  const current =
    LANG_OPTIONS.find((o) => o.code === language) ?? LANG_OPTIONS[0];

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="listbox"
        className="nb-transition inline-flex items-center gap-1 sm:gap-1.5 rounded-xl border border-white/[0.1] bg-nb-bg-soft/90 min-h-[40px] max-[429px]:min-h-9 px-2.5 max-[429px]:px-2 py-0.5 sm:min-h-0 sm:px-2.5 sm:py-1.5 text-[12px] sm:text-xs font-semibold text-nb-text shadow-sm hover:border-white/[0.16] hover:bg-white/[0.06] focus:outline-none focus-visible:ring-2 focus-visible:ring-nb-primary/40"
      >
        <span className="max-[429px]:hidden"><FlagGlyph country={current.country} title={current.label} /></span>
        <span className="font-bold tracking-wide">
          {current.code.toUpperCase()}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-nb-muted transition-transform max-[429px]:hidden ${open ? "rotate-180" : ""}`}
          aria-hidden
        />
      </button>
      {open ? (
        <ul
          role="listbox"
          className="absolute right-0 top-[calc(100%+6px)] z-[60] min-w-[11rem] overflow-hidden rounded-xl border border-white/[0.1] bg-nb-bg-elevated py-1 shadow-[0_12px_40px_-8px_rgba(0,0,0,0.55)] backdrop-blur-md"
        >
          {LANG_OPTIONS.map((opt) => (
            <li
              key={opt.code}
              role="option"
              aria-selected={language === opt.code}
            >
              <button
                type="button"
                className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm font-medium transition-colors ${
                  language === opt.code
                    ? "bg-nb-primary/15 text-nb-accent"
                    : "text-nb-text hover:bg-white/[0.06]"
                }`}
                onMouseDown={() => {
                  onLanguageChange(opt.code);
                  setOpen(false);
                }}
              >
                <FlagGlyph country={opt.country} title={opt.label} />
                <span>{opt.label}</span>
                <span className="ml-auto text-[11px] font-bold uppercase tracking-wider text-nb-muted">
                  {opt.code}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

type DashboardTopNavProps = {
  user: AuthUser;
  language: Language;
  onLanguageChange: (language: Language) => void;
  /** Current plan name from entitlement balance. */
  plan?: PlanName | null;
  /** JWT — AI kotası (navbar rozeti) için gerekir. */
  accessToken?: string | null;
  /** Remaining ops / credit balance for the chip. */
  creditBalance?: number | null;
  creditBalanceLoading?: boolean;
  /** Bakiye alınamadı (429/ağ) — rozet kaybolmak yerine "alınamadı" gösterir. */
  creditBalanceFailed?: boolean;
  onRetryBalance?: () => void;
  /** Günlük hak havuzu (sunucuda işlenen araçların ortak sayacı) — limit yoksa rozet çizilmez. */
  dailyPool?: DailyPool | null;
  /** Aylık sunucu işlem sayacı — günlük sınırı olmayan planlarda rozet bunu gösterir. */
  monthlyPool?: { used: number; limit: number | null } | null;
  hasActiveSubscription?: boolean;
  /** Limitsiz Pro (active PRO subscription) — infinity UI, hide upgrade, special copy. */
  limitsizProActive?: boolean;
  onLogoClick: () => void;
  onProfile: () => void;
  onPassword: () => void;
  onApi?: () => void;
  onLogout: () => void;
  onUpgradeClick?: () => void;
  /** Opens credits / subscription panel (workspace). */
  onOpenCreditsPanel?: () => void;
  showAdminEntry?: boolean;
  onOpenAdmin?: () => void;
  isTeamMember?: boolean;
  /** Demo hesabı bilgisi; verilirse yükseltme düğmesi her pakette görünür. */
  demoChip?: ReactNode;
};

export function DashboardTopNav({
  user,
  language,
  onLanguageChange,
  plan,
  accessToken,
  creditBalance,
  creditBalanceLoading,
  creditBalanceFailed,
  onRetryBalance,
  dailyPool,
  monthlyPool,
  hasActiveSubscription,
  limitsizProActive,
  onLogoClick,
  onProfile,
  onPassword,
  onApi,
  onLogout,
  onUpgradeClick,
  onOpenCreditsPanel,
  showAdminEntry,
  onOpenAdmin,
  isTeamMember,
  demoChip,
}: DashboardTopNavProps) {
  const W = ws(language);
  const tr = language === "tr";
  const { cms } = useSettings();
  const dashboardLogoSrc = useMemo(() => {
    const assets = cms?.assets as { logoUrl?: string } | undefined;
    return resolveCmsAssetUrl(assets?.logoUrl, getSaasApiBase()) ?? null;
  }, [cms]);
  // Yönetim panelinde logoya yazılan alt metin (görme engelli ziyaretçi için); boşsa marka adı.
  const dashboardLogoAlt = useMemo(() => {
    const alt = (cms?.assets as { logoAlt?: string } | undefined)?.logoAlt;
    return typeof alt === "string" && alt.trim() ? alt.trim() : "PDF PLATFORM";
  }, [cms]);
  const showCreditsCenter =
    !isTeamMember &&
    user.role !== "ADMIN" &&
    (creditBalanceLoading || creditBalanceFailed || typeof creditBalance === "number" || plan != null);
  const upgradeVisible = Boolean(
    onUpgradeClick &&
    (demoChip ||
      (showCreditsCenter &&
        !limitsizProActive &&
        !creditBalanceFailed &&
        plan !== "PRO" &&
        plan !== "BUSINESS")),
  );
  const creditsPanelVisible = Boolean(
    onOpenCreditsPanel && user.role !== "ADMIN",
  );

  // AI erişimi olan planlar (temel PDF araçları herkeste sınırsız; navbar rozeti
  // artık FREE'de "günlük limit" DEĞİL, AI erişimi olanlarda AI işlem hakkını gösterir).
  const AI_ACCESS_PLANS: PlanName[] = ["STARTER", "PLUS", "PRO", "BUSINESS"];
  const hasAiAccess = !isTeamMember && !!plan && AI_ACCESS_PLANS.includes(plan);

  const [aiQuota, setAiQuota] = useState<AiQuota | null>(null);
  const [topUpOpen, setTopUpOpen] = useState(false);

  // Bakiye (aylık hak + kredi) FREE dahil herkese gösterilir; ekip üyesi hariç.
  const showAiBalance = !isTeamMember;

  const reloadAiQuota = useCallback(async () => {
    if (!showAiBalance) {
      setAiQuota(null);
      return;
    }
    const q = await fetchAiQuota(accessToken ?? null);
    // Geçici hata (429/ağ) son iyi değeri silmesin.
    if (q) setAiQuota(q);
  }, [showAiBalance, accessToken]);

  useEffect(() => {
    if (!showAiBalance) {
      setAiQuota(null);
      return;
    }
    let alive = true;
    const load = () =>
      fetchAiQuota(accessToken ?? null).then((q) => {
        if (alive && q) setAiQuota(q);
      });
    void load();
    const id = window.setInterval(() => void load(), 60_000);
    const onChanged = () => void load();
    window.addEventListener(AI_QUOTA_CHANGED_EVENT, onChanged);
    return () => {
      alive = false;
      window.clearInterval(id);
      window.removeEventListener(AI_QUOTA_CHANGED_EVENT, onChanged);
    };
  }, [showAiBalance, accessToken]);

  const aiExhausted =
    hasAiAccess && !!aiQuota && !aiQuota.unlimited && (aiQuota.remaining ?? 0) <= 0;
  // "Az kaldı": kalan ≤ limitin %15'i ya da ≤ 5 (bitmiş de dahil) → Ek AI butonu çıkar.
  const aiLow =
    hasAiAccess &&
    !!aiQuota &&
    !aiQuota.unlimited &&
    aiQuota.limit !== null &&
    (aiQuota.remaining ?? 0) <= Math.max(5, Math.ceil((aiQuota.limit ?? 0) * 0.15));
  // FREE günlük-limit kırmızısı kaldırıldı; kırmızı yalnız AI hakkı bitince.
  const isLimitExhausted = aiExhausted;

  const planLabel = () => {
    if (plan === "BUSINESS") return tr ? "İşletme Planı" : "Business Plan";
    if (plan === "PRO") return tr ? "Pro Planı" : "Pro Plan";
    if (plan === "PLUS") return tr ? "Plus Planı" : "Plus Plan";
    if (plan === "STARTER") return tr ? "Başlangıç Planı" : "Starter Plan";
    return tr ? "Ücretsiz" : "Free";
  };

  const centerLabel = () => {
    if (creditBalanceLoading) return "…";
    if (creditBalanceFailed) return tr ? "Hak bilgisi alınamadı · Tekrar dene" : "Usage unavailable · Retry";
    // AI erişimi olan HERKES (PRO/limitsiz dahil): AI işlem hakkını göster.
    if (hasAiAccess) {
      if (!aiQuota) return planLabel();
      if (aiQuota.unlimited) return tr ? "AI · Sınırsız" : "AI · Unlimited";
      if (aiExhausted) return tr ? "AI hakkın ve kredin bitti" : "AI allowance & credits used up";
      const credit = aiCreditBalance(aiQuota);
      return `AI · ${monthlyLeft(aiQuota)}/${aiQuota.limit}${credit > 0 ? ` + ${credit} ${tr ? "kredi" : "credits"}` : ""}`;
    }
    if (limitsizProActive) return W.unlimitedAccessActive;
    if (hasActiveSubscription) return W.usageUnlimited;
    // AI erişimi olmayan (FREE): temel araçlar sınırsız → günlük limit SAYISI gösterme.
    return tr ? "Ücretsiz" : "Free";
  };

  // Aylık hak + kredi ayrı iki rozet (her birinin kendi "?" açıklaması var). Aylık rozeti yalnız
  // planından aylık hak gelenlerde görünür; kredi rozeti herkeste, bakiye 0 ise "Kredi: 0".
  const aiChips = showCreditsCenter && !creditBalanceLoading && !!aiQuota && !aiQuota.unlimited;
  const chipBase = "items-center gap-1.5 rounded-full border py-1 pl-3.5 pr-1.5 text-[13px] font-semibold tabular-nums shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] ring-1 ring-black/20";

  // AI erişimi olanlarda AI rozeti (Sparkles), diğerlerinde kredi (Coins).
  const PillIcon = hasAiAccess ? Sparkles : Coins;

  return (
    <header className="fixed left-0 right-0 top-0 z-50 flex h-14 items-center justify-between gap-4 max-[429px]:gap-2 border-b border-white/[0.1] bg-gradient-to-r from-nb-bg/90 via-nb-bg-elevated/92 to-nb-bg/90 px-3 shadow-[0_4px_28px_-6px_rgba(0,0,0,0.5)] backdrop-blur-xl backdrop-saturate-150 max-[359px]:px-2 md:px-6">
      <button
        type="button"
        onClick={onLogoClick}
        aria-label="PDF Platform"
        className="nb-transition flex shrink-0 items-center rounded-2xl px-1 py-1 hover:scale-[1.01] hover:opacity-90 focus:outline-none focus-visible:ring-2 focus-visible:ring-nb-primary/45"
      >
        {/* Telefon + tablet: sadece amblem (kare ikon) — uzun logo dar ekrana sığmıyor */}
        <img
          src="/emblem.png"
          alt="PDF Platform"
          className="h-9 w-9 object-contain lg:hidden"
        />
        {/* Masaüstü: tam uzun logo (CMS'ten override edilebilir) */}
        {dashboardLogoSrc ? (
          <img
            src={dashboardLogoSrc}
            alt={dashboardLogoAlt}
            className="hidden h-12 w-auto object-contain lg:block"
          />
        ) : (
          // Yazı görsel değil metin: koyu ve açık temada da okunur.
          <span className="hidden items-center gap-2.5 lg:flex" aria-hidden="true">
            <img src="/emblem.png" alt="" className="h-11 w-11 object-contain" />
            <span className="whitespace-nowrap text-lg font-extrabold tracking-tight text-nb-heading">PDF Platform</span>
          </span>
        )}
      </button>

      {demoChip}

      <div className="ml-auto flex min-w-0 items-center justify-end gap-1 max-[419px]:gap-0.5 sm:gap-2 md:gap-3 lg:gap-4">
        {/* Demo hesabında aylık hak / kredi rozeti yok: hakları demo rozeti gösterir. */}
        {showCreditsCenter && !demoChip ? (
          <>
            {aiChips && aiQuota ? (
              <span className="hidden lg:inline-flex items-center gap-2">
                {(aiQuota.limit ?? 0) > 0 ? (
                  <span
                    className={`inline-flex ${chipBase} ${
                      monthlyLeft(aiQuota) <= 0 ? "border-red-500/50 bg-red-950/80 text-red-200" : "border-white/[0.06] bg-slate-800/95 text-slate-100"
                    }`}
                  >
                    <Sparkles className={`h-4 w-4 shrink-0 ${monthlyLeft(aiQuota) <= 0 ? "text-red-400" : "text-amber-300/90"}`} strokeWidth={2.25} aria-hidden />
                    <button type="button" onClick={() => onOpenCreditsPanel?.()} className="focus:outline-none">
                      {tr ? "Aylık AI" : "Monthly AI"} {monthlyLeft(aiQuota)}/{aiQuota.limit}
                    </button>
                    <AiCreditHelp language={language} quota={aiQuota} topic="monthly" align="right" />
                  </span>
                ) : null}
                <span
                  className={`inline-flex ${chipBase} ${
                    aiCreditBalance(aiQuota) > 0 ? "border-emerald-400/30 bg-emerald-950/60 text-emerald-100" : "border-white/[0.06] bg-slate-800/95 text-slate-300"
                  }`}
                >
                  <Coins className={`h-4 w-4 shrink-0 ${aiCreditBalance(aiQuota) > 0 ? "text-emerald-300" : "text-amber-300/90"}`} strokeWidth={2.25} aria-hidden />
                  <button
                    type="button"
                    onClick={() => setTopUpOpen(true)}
                    title={tr ? "Kredi yükle" : "Add credits"}
                    className="focus:outline-none"
                  >
                    {tr ? "Kredi" : "Credits"} {aiCreditBalance(aiQuota)}
                  </button>
                  <AiCreditHelp language={language} quota={aiQuota} onTopUp={() => setTopUpOpen(true)} topic="credit" align="right" />
                  <button
                    type="button"
                    onClick={() => setTopUpOpen(true)}
                    aria-label={tr ? "Kredi yükle" : "Add credits"}
                    className="nb-transition inline-flex items-center gap-1 rounded-full border border-fuchsia-400/40 bg-fuchsia-500/20 px-2 py-0.5 text-[12px] font-bold text-fuchsia-100 hover:bg-fuchsia-500/35 focus:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-400/45"
                  >
                    <Zap className="h-3 w-3" aria-hidden />
                    {tr ? "Yükle" : "Add"}
                  </button>
                </span>
              </span>
            ) : creditsPanelVisible ? (
              <button
                type="button"
                onClick={() => (creditBalanceFailed ? onRetryBalance?.() : onOpenCreditsPanel?.())}
                className={`hidden lg:inline-flex max-w-[min(100vw-12rem,14rem)] md:max-w-[min(100vw-14rem,18rem)] lg:max-w-[22rem] items-center gap-2 truncate rounded-full px-3.5 py-1.5 text-left text-[13px] font-semibold tabular-nums tracking-tight shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] ring-1 ring-black/20 transition focus:outline-none focus-visible:ring-2 ${
                  isLimitExhausted
                    ? "border border-red-500/50 bg-red-950/80 text-red-200 hover:bg-red-900/80 focus-visible:ring-red-500/35"
                    : "border border-white/[0.06] bg-slate-800/95 text-slate-100 hover:bg-slate-700/95 focus-visible:ring-cyan-500/35"
                }`}
                aria-label={
                  tr
                    ? `${W.navbarCreditsLabel}: ${centerLabel()}`
                    : `Credits: ${centerLabel()}`
                }
              >
                <PillIcon
                  className={`h-4 w-4 shrink-0 ${isLimitExhausted ? "text-red-400" : "text-amber-300/90"}`}
                  strokeWidth={2.25}
                  aria-hidden
                />
                <span className="min-w-0 truncate">{centerLabel()}</span>
              </button>
            ) : (
              <span className={`hidden lg:inline-flex max-w-[min(100vw-12rem,18rem)] items-center gap-2 truncate rounded-full px-3.5 py-1.5 text-[13px] font-semibold tabular-nums ring-1 ring-black/20 sm:max-w-[22rem] ${
                isLimitExhausted
                  ? "border border-red-500/50 bg-red-950/80 text-red-200"
                  : "border border-white/[0.06] bg-slate-800/95 text-slate-100"
              }`}>
                <PillIcon
                  className={`h-4 w-4 shrink-0 ${isLimitExhausted ? "text-red-400" : "text-amber-300/90"}`}
                  strokeWidth={2.25}
                  aria-hidden
                />
                <span className="min-w-0 truncate">{centerLabel()}</span>
              </span>
            )}
            {hasAiAccess && aiQuota && !aiChips ? (
              <span className="hidden lg:inline-flex">
                <AiCreditHelp language={language} quota={aiQuota} onTopUp={() => setTopUpOpen(true)} align="right" />
              </span>
            ) : null}
            {aiLow ? (
              <button
                type="button"
                onClick={() => setTopUpOpen(true)}
                title={tr ? "Ek AI kredisi al" : "Buy extra AI credits"}
                aria-label={tr ? "Ek AI kredisi al" : "Buy extra AI credits"}
                className="nb-transition hidden lg:inline-flex shrink-0 items-center gap-1 rounded-full border border-fuchsia-400/45 bg-gradient-to-r from-fuchsia-500/25 to-indigo-500/25 px-2.5 py-1 md:px-3 md:py-1.5 text-[11px] md:text-[11px] lg:text-[12px] font-bold uppercase tracking-[0.06em] text-fuchsia-50 shadow-[0_0_22px_-8px_rgba(217,70,239,0.55)] hover:border-fuchsia-300/60 hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-400/45"
              >
                <Zap className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5" aria-hidden />
                {tr ? "Ek AI" : "Add AI"}
              </button>
            ) : null}
          </>
        ) : null}

        {/* Yükselt rozet bloğunun dışında: demo hesabında rozetler gizlenir ama Yükselt hep durur. */}
        {upgradeVisible ? (
          <button
            type="button"
            data-tour="plan"
            onClick={onUpgradeClick}
            aria-label={W.navbarUpgrade}
            className="nb-transition inline-flex shrink-0 items-center gap-1 rounded-full border border-cyan-400/45 bg-gradient-to-r from-cyan-500/28 to-indigo-500/25 min-h-[40px] px-2 sm:px-3 py-0.5 sm:min-h-0 sm:px-2.5 sm:py-1 md:px-3 md:py-1.5 text-[12px] sm:text-[11px] md:text-[11px] lg:text-[12px] font-bold uppercase tracking-[0.06em] text-cyan-50 shadow-[0_0_22px_-8px_rgba(34,211,238,0.5)] hover:border-cyan-300/55 hover:from-cyan-500/38 hover:to-indigo-500/35"
          >
            <Sparkles
              className="h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5"
              aria-hidden
            />
            <span className="hidden sm:inline">{W.navbarUpgrade}</span>
          </button>
        ) : null}

        {!demoChip && !isTeamMember && user.role !== "ADMIN" ? (
          <DailyPoolChip language={language} daily={dailyPool} monthly={monthlyPool} onUpgrade={upgradeVisible ? onUpgradeClick : undefined} />
        ) : null}

        <div data-assistant-slot className="shrink-0 empty:hidden lg:hidden" />

        <ThemeToggle tr={tr} className="shrink-0 max-[479px]:hidden" />

        <HeaderInstallButton tr={tr} />

        <LanguageDropdown
          language={language}
          onLanguageChange={onLanguageChange}
        />

        {showAdminEntry && onOpenAdmin ? (
          <button
            type="button"
            onClick={onOpenAdmin}
            className="nb-transition shrink-0 rounded-full border border-violet-400/40 bg-violet-500/15 px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-[0.08em] text-violet-100 hover:bg-violet-500/25 sm:px-3 sm:py-1 sm:text-[12px]"
          >
            {tr ? "Yönetim" : "Admin"}
          </button>
        ) : null}

        <UserMenu
          user={user}
          language={language}
          onProfile={onProfile}
          onPassword={onPassword}
          onApi={onApi}
          onLogout={onLogout}
          creditsLabel={
            showCreditsCenter && !demoChip && showAiBalance && aiQuota && !aiQuota.unlimited
              ? `${(aiQuota.limit ?? 0) > 0 ? `${tr ? "Aylık AI" : "Monthly AI"}: ${monthlyLeft(aiQuota)}/${aiQuota.limit} · ` : ""}${tr ? "Kredi" : "Credits"}: ${aiCreditBalance(aiQuota)}`
              : undefined
          }
          onTopUp={() => setTopUpOpen(true)}
        />
      </div>

      {topUpOpen ? (
        <TopUpModal
          language={language}
          accessToken={accessToken ?? null}
          isAdmin={user.role === "ADMIN"}
          bonus={aiQuota?.bonus}
          onClose={() => setTopUpOpen(false)}
          onGranted={() => void reloadAiQuota()}
        />
      ) : null}
    </header>
  );
}
