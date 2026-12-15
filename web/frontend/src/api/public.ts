import { getSaasApiBase } from "./saasBase";
import type { PlanDefinition } from "./subscription";

export type SystemNotificationsPayload = {
  enabled: boolean;
  variant: string;
  messageEn: string;
  messageTr: string;
  linkUrl: string;
  linkLabelEn: string;
  linkLabelTr: string;
};

export type PublicSiteConfig = {
  analyticsEnabled: boolean;
  theme: string;
  defaultLanguage: string;
  freeDailyLimitDisplay?: number;
  maintenanceMode?: boolean;
  betaFeatures?: Record<string, boolean>;
  featureFlags?: Record<string, boolean>;
  notifications?: SystemNotificationsPayload;
  /** Sosyal medya profil URL'leri — Organization JSON-LD sameAs + footer. */
  socialLinks?: string[];
};

export async function fetchPublicCms(): Promise<{ content: Record<string, unknown> }> {
  const base = getSaasApiBase().replace(/\/$/, "");
  const r = await fetch(`${base}/api/public/cms`, { credentials: "include" });
  if (!r.ok) {
    throw new Error(await r.text());
  }
  return r.json() as Promise<{ content: Record<string, unknown> }>;
}

export async function fetchPublicSiteConfig(): Promise<PublicSiteConfig> {
  const base = getSaasApiBase().replace(/\/$/, "");
  const r = await fetch(`${base}/api/public/site-config`, { credentials: "include" });
  if (!r.ok) {
    throw new Error(await r.text());
  }
  return r.json() as Promise<PublicSiteConfig>;
}

export type PublicTOOLSPublicSlice = {
  disabledFeatures: string[];
  adminOnlyFeatures?: string[];
  displayFreeDailyLimit: number | null;
};

export type PublicPricingPayload = {
  pricingRegion: "TR" | "INTL";
  detectedCountry: string | null;
  checkoutCurrency: "TRY";
  tryPrices: { businessMonthly: string; proMonthly: string; proAnnual: string };
  usdDisplay: { basicMonthly: string; proMonthly: string; proAnnual: string };
  /** Tüm ücretli planların güncel fiyatları (yönetim panelinden; TL KDV dahil, USD). */
  planPrices?: Partial<Record<"STARTER" | "PLUS" | "PRO" | "BUSINESS", { tryGrossMonthly: string; tryGrossYearly: string; usdMonthly: string; usdYearly: string }>>;
  extraSeat?: { tryGrossMonthly: string; usdMonthly: string };
  /** 7 Günlük Geçiş: plan, gün, TL fiyat (KDV dahil). Fiyatın tek kaynağı sunucudur; ekranlarda elle yazılmaz. */
  shortPass?: { plan: string; days: number; tryGross: string };
  annualSavePercent: number;
  internationalCheckoutNote: { en: string; tr: string };
};

/** Fiyat kartı pazarlama görünümü (gerçek erişimden bağımsız). */
export type PublicPlanCard = {
  nameTr?: string; nameEn?: string;
  taglineTr?: string; taglineEn?: string;
  featuresTr?: string[]; featuresEn?: string[];
};

export type PublicCardsConfig = {
  /** Başlangıç kartında listelenecek araçların feature key'leri. */
  starterTools: string[];
  /** PDF Düzenle günlük hakları (panelden yönetilir). */
  editorLimits?: { guest: number; free: number; starter: number };
  /** Plan başına iki-dilli kart metni (admin panelinden). Boşsa kod varsayılanı kullanılır. */
  planCards?: Record<string, PublicPlanCard>;
};

export type PublicRuntimePayload = {
  cms: Record<string, unknown>;
  site: PublicSiteConfig;
  plans: PlanDefinition[];
  TOOLSPublic: PublicTOOLSPublicSlice;
  pricing: PublicPricingPayload;
  cards: PublicCardsConfig;
  flags: {
    maintenanceMode: boolean;
    betaFeatures: Record<string, boolean>;
    featureFlags: Record<string, boolean>;
  };
  notifications: SystemNotificationsPayload;
};

export async function fetchPublicRuntime(): Promise<PublicRuntimePayload> {
  const base = getSaasApiBase().replace(/\/$/, "");
  /** Bypass intermediary caches (CDN / SW) so maintenance toggles apply immediately after notifyRuntimeRefresh. */
  const cacheBust = `_=${Date.now()}`;
  // Özel başlık (Cache-Control/Pragma) YOK: bunlar CORS "ön izin" (preflight) isteğini tetikleyip açılışı ~250 ms
  // geciktiriyordu. Önbellek atlama zaten `cache: "no-store"` + zaman damgalı adresle sağlanır.
  const r = await fetch(`${base}/api/public/runtime?${cacheBust}`, {
    credentials: "include",
    cache: "no-store",
  });
  const text = await r.text();
  let data: PublicRuntimePayload;
  try {
    data = JSON.parse(text) as PublicRuntimePayload;
  } catch {
    throw new Error(text || "Runtime config failed");
  }
  /** Maintenance returns 503 + JSON so crawlers see Service Unavailable while the SPA still parses flags. */
  if (!r.ok && r.status !== 503) {
    throw new Error(text || "Runtime config failed");
  }
  return data;
}

/** Ana sayfa vitrin duyurusu (panelden yazılır); kapalıysa null. */
export type PublicPromo = {
  badgeTr: string; badgeEn: string;
  titleTr: string; titleEn: string;
  textTr: string; textEn: string;
  buttonTr: string; buttonEn: string;
  /** "tool:x" | "page:x" | "path:/x" | "url:https://x" */
  target: string;
};

export async function fetchPublicPromo(): Promise<PublicPromo | null> {
  const base = getSaasApiBase().replace(/\/$/, "");
  const r = await fetch(`${base}/api/public/promo`, { credentials: "omit" });
  if (!r.ok) return null;
  return ((await r.json()) as { promo: PublicPromo | null }).promo;
}
