import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  fetchPublicRuntime,
  type PublicPricingPayload,
  type PublicRuntimePayload,
  type SystemNotificationsPayload,
} from "../api/public";
import { isCmsPreviewActive, listenForAdminPreview, readCmsPreviewDraft } from "../lib/cmsPreview";
import { persistMaintenanceHint } from "../lib/maintenanceHint";
import { RUNTIME_REFRESH_BROADCAST, RUNTIME_REFRESH_EVENT } from "../lib/runtimeRefreshEvents";
import { STARTER_TOOL_IDS } from "../lib/planConfig";
import { setLiveEditorLimits } from "../lib/editorLimitsLive";
import { applyPricesHiddenFlag } from "../lib/priceVisibility";
import { BRAND_SOCIAL_LINKS, resolveSocialLinks } from "../lib/socialLinks";

const defaultNotifications: SystemNotificationsPayload = {
  enabled: false,
  variant: "info",
  messageEn: "",
  messageTr: "",
  linkUrl: "",
  linkLabelEn: "",
  linkLabelTr: "",
};

const defaultPricing: PublicPricingPayload = {
  pricingRegion: "INTL",
  detectedCountry: null,
  checkoutCurrency: "TRY",
  // Katalogla aynı (web/api/src/lib/plan-catalogue.ts) — sunucuya ulaşılamazsa
  // ekranda hiçbir yerde olmayan eski bir rakam görünmesin.
  tryPrices: { businessMonthly: "1499.00", proMonthly: "449.00", proAnnual: "3600.00" },
  usdDisplay: { basicMonthly: "49.99", proMonthly: "12.99", proAnnual: "108.00" },
  annualSavePercent: 17,
  internationalCheckoutNote: {
    en: "Checkout is processed in Turkish Lira (TRY) via our payment partner; your bank may show an equivalent in your currency.",
    tr: "Ödeme, ödeme ortağımız üzerinden Türk Lirası (TRY) ile tahsil edilir; bankanız kendi para biriminizde bir karşılık gösterebilir.",
  },
};

const defaultPayload: PublicRuntimePayload = {
  cms: {},
  site: {
    analyticsEnabled: true,
    theme: "dark",
    defaultLanguage: "en",
    freeDailyLimitDisplay: 5,
    maintenanceMode: false,
    betaFeatures: {},
    featureFlags: {},
    notifications: defaultNotifications,
    socialLinks: [...BRAND_SOCIAL_LINKS],
  },
  plans: [],
  TOOLSPublic: { disabledFeatures: [], adminOnlyFeatures: [], displayFreeDailyLimit: null },
  pricing: defaultPricing,
  cards: { starterTools: [...STARTER_TOOL_IDS] },
  flags: { maintenanceMode: false, betaFeatures: {}, featureFlags: {} },
  notifications: defaultNotifications,
};

type SettingsContextValue = PublicRuntimePayload & {
  loading: boolean;
  error: string | null;
  revision: number;
  refresh: () => Promise<void>;
  /** First successful fetchPublicRuntime completion (any revision). Until true, maintenance flag is not authoritative for UI gating. */
  runtimeHydrated: boolean;
};

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [payload, setPayload] = useState<PublicRuntimePayload>(defaultPayload);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [runtimeHydrated, setRuntimeHydrated] = useState(false);
  const initialFetchCompletedRef = useRef(false);
  /** Yönetim paneli önizlemesinde: panelden anında gelen taslak (sıradan ziyaretçide hep null). */
  const [liveDraft, setLiveDraft] = useState<Record<string, unknown> | null>(null);

  useEffect(() => listenForAdminPreview(setLiveDraft), []);

  const load = useCallback(async () => {
    const showBlockingSpinner = !initialFetchCompletedRef.current;
    if (showBlockingSpinner) {
      setLoading(true);
    }
    setError(null);
    try {
      const raw = await fetchPublicRuntime();
      const viteMaintenance = import.meta.env.VITE_MAINTENANCE_MODE === "true";
      const data: PublicRuntimePayload = {
        ...raw,
        site: {
          ...raw.site,
          maintenanceMode: viteMaintenance || raw.site.maintenanceMode === true,
          socialLinks: resolveSocialLinks(raw.site.socialLinks),
        },
        flags: {
          ...raw.flags,
          maintenanceMode: viteMaintenance || raw.flags.maintenanceMode === true,
        },
      };
      applyPricesHiddenFlag(data.flags.featureFlags);
      setLiveEditorLimits(data.cards?.editorLimits);
      setPayload(data);
      persistMaintenanceHint(data.flags.maintenanceMode === true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Runtime config failed");
      setPayload(defaultPayload);
    } finally {
      setRuntimeHydrated(true);
      if (showBlockingSpinner) {
        setLoading(false);
        initialFetchCompletedRef.current = true;
      }
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, revision]);

  useEffect(() => {
    const bumpRevision = () => setRevision((r) => r + 1);

    window.addEventListener(RUNTIME_REFRESH_EVENT, bumpRevision);

    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel(RUNTIME_REFRESH_BROADCAST);
      bc.onmessage = bumpRevision;
    } catch {
      /* unsupported */
    }

    let visibilityTimer: number | undefined;
    const onVisibility = () => {
      if (document.visibilityState !== "visible") {
        return;
      }
      window.clearTimeout(visibilityTimer);
      visibilityTimer = window.setTimeout(() => bumpRevision(), 750);
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.removeEventListener(RUNTIME_REFRESH_EVENT, bumpRevision);
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearTimeout(visibilityTimer);
      bc?.close();
    };
  }, []);

  const refresh = useCallback(async () => {
    setRevision((r) => r + 1);
  }, []);

  const value = useMemo<SettingsContextValue>(() => {
    let cms = payload.cms;
    if (isCmsPreviewActive()) {
      const draft = liveDraft ?? readCmsPreviewDraft();
      if (draft) {
        cms = draft;
      }
    }
    return {
      ...payload,
      cms,
      loading,
      error,
      revision,
      refresh,
      runtimeHydrated,
    };
  }, [payload, loading, error, revision, refresh, runtimeHydrated, liveDraft]);

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

/** Sağlayıcı yoksa null döner (izole test/önizleme); `useSettings` ise hata fırlatır. */
export function useOptionalSettings(): SettingsContextValue | null {
  return useContext(SettingsContext);
}

export function useSettings(): SettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) {
    throw new Error("useSettings must be used within SettingsProvider");
  }
  return ctx;
}
