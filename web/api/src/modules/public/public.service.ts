import { readEditorLimits } from "../editor-limits/editor-limits.config.js";
import type { Request } from "express";
import { env } from "../../config/env.js";
import { prisma } from "../../lib/prisma.js";
import { inferPricingRegionFromRequest } from "../../lib/pricing-region.js";
import { getSetting } from "../../lib/site-config.service.js";
import { SITE_SETTING_KEYS } from "../../lib/site-setting-keys.js";
import { DEFAULT_GLOBAL_NOTIFICATIONS } from "../admin/admin-system-defaults.js";
import { getCmsContent } from "../admin/admin.service.js";
import { getPriceBook, type PriceBook } from "../payment/payment-pricing.js";
import { SHORT_PASS } from "../../lib/plan-catalogue.js";
import { getPlanDefinitionsResolved } from "../subscription/plan-runtime.js";
import { getResolvedPackagesConfig } from "../../lib/packages-config.service.js";
import { planDefinitions, isFeatureKey } from "../subscription/subscription.config.js";

const FALLBACK_SITE_SETTINGS = {
  analyticsEnabled: true,
  theme: "dark",
  defaultLanguage: "en",
  freeDailyLimitDisplay: env.DEFAULT_FREE_DAILY_LIMIT,
} as const;

export async function getPublicSiteConfig() {
  const siteRaw = await getSetting(SITE_SETTING_KEYS.SITE_SETTINGS);
  const flagsRaw = await getSetting(SITE_SETTING_KEYS.GLOBAL_FLAGS);

  const site =
    siteRaw != null && typeof siteRaw === "object" && !Array.isArray(siteRaw)
      ? (siteRaw as Record<string, unknown>)
      : {};
  const flags =
    flagsRaw != null && typeof flagsRaw === "object" && !Array.isArray(flagsRaw)
      ? (flagsRaw as Record<string, unknown>)
      : {};

  const analyticsEnabled =
    typeof site.analyticsEnabled === "boolean" ? site.analyticsEnabled : FALLBACK_SITE_SETTINGS.analyticsEnabled;
  const theme = typeof site.theme === "string" ? site.theme : FALLBACK_SITE_SETTINGS.theme;
  const defaultLanguage =
    typeof site.defaultLanguage === "string" ? site.defaultLanguage : FALLBACK_SITE_SETTINGS.defaultLanguage;
  const freeDailyLimitDisplay =
    typeof site.freeDailyLimitDisplay === "number" && Number.isFinite(site.freeDailyLimitDisplay)
      ? site.freeDailyLimitDisplay
      : typeof flags.freeDailyLimitDisplay === "number" && Number.isFinite(flags.freeDailyLimitDisplay)
        ? flags.freeDailyLimitDisplay
        : FALLBACK_SITE_SETTINGS.freeDailyLimitDisplay;

  // Bakım modu kaynağı:
  //  - DB (AppSettings.globalMaintenanceMode): admin panelinden tek-tıkla aç/kapat (asıl kontrol).
  //  - env (MAINTENANCE_MODE=true): acil override — admin paneli erişilemezse zorla bakım.
  // env normalde false/boş bırakılır; site bakımı admin'den yönetilir.
  const appSettingsRow = await prisma.appSettings
    .findUnique({ where: { id: 1 }, select: { globalMaintenanceMode: true } })
    .catch(() => null);
  const maintenanceMode =
    env.maintenanceModeEnabled || appSettingsRow?.globalMaintenanceMode === true;
  const betaFeatures =
    (flags.betaFeatures as Record<string, boolean> | undefined) ??
    (site.betaFeatures as Record<string, boolean> | undefined) ??
    {};
  const featureFlags: Record<string, boolean> = {};
  if (flags.featureFlags != null && typeof flags.featureFlags === "object" && !Array.isArray(flags.featureFlags)) {
    for (const [k, v] of Object.entries(flags.featureFlags as Record<string, unknown>)) {
      if (typeof v === "boolean") {
        featureFlags[k] = v;
      }
    }
  }

  const notifRaw = await getSetting(SITE_SETTING_KEYS.GLOBAL_NOTIFICATIONS);
  const notifications = mergePublicNotifications(notifRaw);

  const socialLinks = sanitizeSocialLinks(site.socialLinks);

  return {
    analyticsEnabled,
    theme,
    defaultLanguage,
    freeDailyLimitDisplay,
    maintenanceMode,
    betaFeatures,
    featureFlags,
    notifications,
    socialLinks,
  };
}

/**
 * Sosyal medya profil URL'leri (Organization JSON-LD `sameAs` + footer).
 * Admin panelinden `site.settings.socialLinks` olarak yönetilir. Yalnızca
 * geçerli http(s) URL'ler kabul edilir; en fazla 12 adet.
 */
function sanitizeSocialLinks(raw: unknown): string[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") {
      continue;
    }
    const url = item.trim();
    if (!url) {
      continue;
    }
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        continue;
      }
      if (!out.includes(url)) {
        out.push(url);
      }
    } catch {
      /* geçersiz URL — atla */
    }
    if (out.length >= 12) {
      break;
    }
  }
  return out;
}

function mergePublicNotifications(raw: unknown) {
  const base = { ...DEFAULT_GLOBAL_NOTIFICATIONS };
  if (raw == null || typeof raw !== "object" || Array.isArray(raw)) {
    return base;
  }
  const o = raw as Record<string, unknown>;
  return {
    enabled: o.enabled === true,
    variant: typeof o.variant === "string" && o.variant.trim() ? o.variant.trim() : base.variant,
    messageEn: typeof o.messageEn === "string" ? o.messageEn : "",
    messageTr: typeof o.messageTr === "string" ? o.messageTr : "",
    linkUrl: typeof o.linkUrl === "string" ? o.linkUrl : "",
    linkLabelEn: typeof o.linkLabelEn === "string" ? o.linkLabelEn : "",
    linkLabelTr: typeof o.linkLabelTr === "string" ? o.linkLabelTr : "",
  };
}

export async function getPublicCmsPayload() {
  const content = await getCmsContent();
  return { content };
}

export async function getPublicPlansPayload() {
  const defs = await getPlanDefinitionsResolved();
  const book = await getPriceBook();
  const plans = Object.values(defs).map((p) => ({
    ...p,
    monthlyPriceTry: p.name === "FREE" ? null : book.plans[p.name as keyof PriceBook["plans"]].tryGrossMonthly,
    annualPriceTry: p.name === "FREE" ? null : book.plans[p.name as keyof PriceBook["plans"]].tryGrossYearly,
  }));
  return { plans };
}

function annualSavingsPercent(monthly: number, annualPrice: number): number {
  const yearAtMonthly = monthly * 12;
  if (!Number.isFinite(yearAtMonthly) || yearAtMonthly <= 0) {
    return 0;
  }
  return Math.max(0, Math.min(95, Math.round((1 - annualPrice / yearAtMonthly) * 100)));
}

export type PublicPricingPayload = {
  pricingRegion: "TR" | "INTL";
  detectedCountry: string | null;
  checkoutCurrency: "TRY";
  tryPrices: { businessMonthly: string; proMonthly: string; proAnnual: string };
  usdDisplay: { basicMonthly: string; proMonthly: string; proAnnual: string };
  /** Tüm ücretli planların güncel fiyatları (TL KDV dahil, USD) + ek koltuk. Ekranlar bunu kullanır. */
  planPrices: PriceBook["plans"];
  extraSeat: PriceBook["extraSeat"];
  /** 7 Günlük Geçiş: plan, gün ve TL fiyat (KDV dahil). Satış açık/kapalı anahtarı `flags.featureFlags.shortPassDisabled`. */
  shortPass: { plan: string; days: number; tryGross: string };
  annualSavePercent: number;
  internationalCheckoutNote: { en: string; tr: string };
};

export function buildPublicPricingPayload(book: PriceBook, request: Request): PublicPricingPayload {
  const { pricingRegion, country } = inferPricingRegionFromRequest(request);
  const saveTry = annualSavingsPercent(Number.parseFloat(book.plans.PRO.tryGrossMonthly), Number.parseFloat(book.plans.PRO.tryGrossYearly));
  const saveUsd = annualSavingsPercent(Number.parseFloat(book.plans.PRO.usdMonthly), Number.parseFloat(book.plans.PRO.usdYearly));
  return {
    pricingRegion,
    detectedCountry: country,
    checkoutCurrency: "TRY",
    tryPrices: {
      businessMonthly: book.plans.BUSINESS.tryGrossMonthly,
      proMonthly: book.plans.PRO.tryGrossMonthly,
      proAnnual: book.plans.PRO.tryGrossYearly,
    },
    // `basicMonthly` alan adı Business planını taşır (tarihsel ad; TL'deki `businessMonthly` ile eşleşir).
    usdDisplay: {
      basicMonthly: book.plans.BUSINESS.usdMonthly,
      proMonthly: book.plans.PRO.usdMonthly,
      proAnnual: book.plans.PRO.usdYearly,
    },
    planPrices: book.plans,
    extraSeat: book.extraSeat,
    shortPass: { plan: SHORT_PASS.plan, days: SHORT_PASS.days, tryGross: SHORT_PASS.tryGross },
    annualSavePercent: pricingRegion === "TR" ? saveTry : saveUsd,
    internationalCheckoutNote: {
      en: "Checkout is processed in Turkish Lira (TRY) via our payment partner; your bank may show an equivalent in your currency.",
      tr: "Ödeme, ödeme ortağımız üzerinden Türk Lirası (TRY) ile tahsil edilir; bankanız kendi para biriminizde bir karşılık gösterebilir.",
    },
  };
}

export type PublicTOOLSSlice = {
  disabledFeatures: string[];
  /** Yalnız yöneticinin gördüğü araçlar; arayüz yönetici olmayanlara bunları gizler. */
  adminOnlyFeatures: string[];
  displayFreeDailyLimit: number | null;
};

export async function getPublicTOOLSSlice(): Promise<PublicTOOLSSlice> {
  const raw = await getSetting(SITE_SETTING_KEYS.TOOLS_CONFIG);
  const disabled: string[] = [];
  const adminOnly: string[] = [];
  let displayFreeDailyLimit: number | null = null;
  if (raw != null && typeof raw === "object" && !Array.isArray(raw)) {
    const o = raw as Record<string, unknown>;
    if (Array.isArray(o.disabledFeatures)) {
      for (const x of o.disabledFeatures) {
        if (typeof x === "string" && x.trim()) {
          disabled.push(x.trim());
        }
      }
    }
    if (Array.isArray(o.adminOnlyFeatures)) {
      for (const x of o.adminOnlyFeatures) {
        if (typeof x === "string" && x.trim()) {
          adminOnly.push(x.trim());
        }
      }
    }
    if (typeof o.displayFreeDailyLimit === "number" && Number.isFinite(o.displayFreeDailyLimit)) {
      displayFreeDailyLimit = o.displayFreeDailyLimit;
    }
  }
  return { disabledFeatures: disabled, adminOnlyFeatures: adminOnly, displayFreeDailyLimit };
}

/**
 * Fiyat kartlarının pazarlama görünümü — gerçek erişimden (plansOverride) bağımsızdır.
 * `packages.config.marketing.cards.starterTools` admin panelinden yönetilir; geçersiz
 * veya boşsa kod varsayılanı (STARTER planının yerleşik araç listesi) döner.
 */
/** Plan kartı metni (iki-dilli) — admin panelinden yönetilir; landing varsayılana fallback yapar. */
export type PublicPlanCard = {
  nameTr?: string; nameEn?: string;
  taglineTr?: string; taglineEn?: string;
  featuresTr?: string[]; featuresEn?: string[];
};

export type PublicCardsConfig = {
  starterTools: string[];
  /** PDF Düzenle günlük hakları (panelden) — kart ve uyarı metinleri bunu gösterir. */
  editorLimits?: { guest: number; free: number; starter: number };
  planCards?: Record<string, PublicPlanCard>;
};

/** marketing.cards.planCards → yalnız string/string[] alanları güvenle süz. */
function sanitizePlanCards(raw: unknown): Record<string, PublicPlanCard> | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: Record<string, PublicPlanCard> = {};
  const strArr = (v: unknown) => Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : undefined;
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
  for (const [id, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!val || typeof val !== "object") continue;
    const c = val as Record<string, unknown>;
    out[id] = {
      nameTr: str(c.nameTr), nameEn: str(c.nameEn),
      taglineTr: str(c.taglineTr), taglineEn: str(c.taglineEn),
      featuresTr: strArr(c.featuresTr), featuresEn: strArr(c.featuresEn),
    };
  }
  return Object.keys(out).length ? out : undefined;
}

export async function getPublicCardsConfig(): Promise<PublicCardsConfig> {
  const [base, editorLimits] = await Promise.all([getPublicCardsConfigBase(), readEditorLimits()]);
  return { ...base, editorLimits };
}

async function getPublicCardsConfigBase(): Promise<PublicCardsConfig> {
  // "Hangileri?" listesi artık elle tutulmaz: Başlangıç planının GERÇEK araç erişiminden (panel "Araç erişimi") gelir.
  let starterTools = [...planDefinitions.STARTER.allowedFeatures] as string[];
  try {
    const defs = await getPlanDefinitionsResolved();
    if (defs.STARTER.allowedFeatures.length) starterTools = [...defs.STARTER.allowedFeatures] as string[];
  } catch {
    /* varsayılan liste */
  }
  try {
    const { marketing } = await getResolvedPackagesConfig();
    if (marketing && typeof marketing === "object" && !Array.isArray(marketing)) {
      const cards = (marketing as Record<string, unknown>).cards;
      if (cards && typeof cards === "object" && !Array.isArray(cards)) {
        const planCards = sanitizePlanCards((cards as Record<string, unknown>).planCards);
        return { starterTools, planCards };
      }
    }
  } catch {
    /* fall through to default */
  }
  return { starterTools };
}

export async function getPublicRuntimePayload(request: Request) {
  const [cms, site, plansPayload, TOOLSPublic, tryPrices, cards] = await Promise.all([
    getCmsContent(),
    getPublicSiteConfig(),
    getPublicPlansPayload(),
    getPublicTOOLSSlice(),
    getPriceBook(),
    getPublicCardsConfig(),
  ]);
  const pricing = buildPublicPricingPayload(tryPrices, request);
  return {
    cms,
    site,
    plans: plansPayload.plans,
    TOOLSPublic,
    pricing,
    cards,
    flags: {
      maintenanceMode: site.maintenanceMode === true,
      betaFeatures: site.betaFeatures ?? {},
      featureFlags: site.featureFlags ?? {},
    },
    notifications: site.notifications,
  };
}
