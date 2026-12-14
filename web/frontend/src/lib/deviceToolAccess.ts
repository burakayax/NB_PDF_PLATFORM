/**
 * CİHAZDA ÇALIŞAN ARAÇLARIN PAKET KİLİDİ (istemci tarafı).
 *
 * Panel > Paketler > "Hangi araç hangi pakette açık?" tablosunda, sunucu kataloğunda OLMAYAN
 * araçlar (PDF Düzenle, PDF İmzala, fotoğraf, video, ses, CV…) için bir paket kapatılabilir.
 * Kapatılanlar `closedDeviceTools` listesinde gelir. KURALLAR:
 *  • Varsayılan liste boş: Patron hiçbir şeyi değiştirmedikçe hiçbir aracın erişimi değişmez.
 *  • Liste yalnız KAPATIR; bir aracı listede olmadığı için açmak/gevşetmek diye bir yol yoktur.
 *  • Dosya sunucuya gitmediği için sunucu zorlaması yoktur: kilit TARAYICIDA uygulanır.
 *  • Misafirin (üyeliksiz) kendi listesi vardır (panelde "Misafir" sütunu); ekip üyesi İşletme kuralına tabidir.
 *  • Paket listesi alınamadıysa araç kapatılmaz (bugünkü davranış korunur).
 */
import { useEffect, useState } from "react";
import { fetchPlansWithGuest, type PlanDefinition } from "../api/subscription";
import { useCurrentPlan } from "./currentPlan";
import { applyGuestFileLimit } from "./uploadLimits";
import { applyGuestMediaLimits } from "./media/planLimits";
import { useOptionalSettings } from "../contexts/SettingsContext";
import { FREE_PLAN_TOOL_IDS, STARTER_TOOL_IDS } from "./planConfig";

const PLAN_IDS = ["FREE", "STARTER", "PLUS", "PRO", "BUSINESS"] as const;

/** Oturumdaki kullanıcının kural paketi: giriş yok → GUEST, ekip üyesi → BUSINESS. */
export function gatePlanKey(plan: string | null, teamMember: boolean): string {
  if (teamMember) return "BUSINESS";
  const p = (plan ?? "").toUpperCase();
  if (!p) return "GUEST";
  return (PLAN_IDS as readonly string[]).includes(p) ? p : "FREE";
}

/** Saf karar: araç bu paket (ya da GUEST) için kapatılmış mı? */
export function isDeviceToolClosed(plans: PlanDefinition[] | null, planKey: string, slug: string, guestClosed: readonly string[] = []): boolean {
  if (planKey === "GUEST") return guestClosed.includes(slug);
  if (!plans) return false;
  const def = plans.find((p) => String(p.name) === planKey);
  return Boolean(def?.closedDeviceTools?.includes(slug));
}

const TTL_MS = 60_000;
let cache: { at: number; plans: PlanDefinition[] | null; guest: string[] } = { at: 0, plans: null, guest: [] };
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();

function load(): void {
  if (inflight || Date.now() - cache.at < TTL_MS) return;
  inflight = fetchPlansWithGuest()
    .then(({ plans, guestClosed, guestLimits }) => {
      cache = { at: Date.now(), plans, guest: guestClosed };
      if (guestLimits) {
        applyGuestFileLimit(guestLimits.pdfFileSizeMB);
        applyGuestMediaLimits({ fileSizeLimitMB: guestLimits.mediaFileSizeMB, batchLimit: guestLimits.mediaBatchLimit });
      }
    })
    .catch(() => {
      cache = { at: Date.now() - TTL_MS + 5_000, plans: cache.plans, guest: cache.guest };
    })
    .finally(() => {
      inflight = null;
      for (const l of listeners) l();
    });
}

/** Plan merdiveni (ve cihaz araç kilitleri) çalışma anı değerlerini yükler: uygulama açılışında bir kez çağrılır. */
export function preloadPlanRuntime(): void {
  load();
}

/** Testler için önbelleği sıfırlar/doldurur. */
export function __setDeviceToolPlans(plans: PlanDefinition[] | null, guest: string[] = []): void {
  cache = { at: Date.now(), plans, guest };
  for (const l of listeners) l();
}

/**
 * Ücretsiz üyeye açık sunucu araçları: ÇALIŞMA ANINDAKİ plan tanımından (panel "Araç erişimi" dahil);
 * plan listesi henüz gelmediyse koddaki varsayılan. "Pro" rozeti ve benzeri etiketler buradan türetilir.
 */
export function freePlanToolSet(plans: PlanDefinition[] | null = cache.plans): ReadonlySet<string> {
  const free = plans?.find((p) => String(p.name) === "FREE");
  return new Set<string>(free?.allowedFeatures?.length ? free.allowedFeatures : FREE_PLAN_TOOL_IDS);
}

/** Başlangıç pakette açık sunucu araçları: ÇALIŞMA ANINDAKİ plan tanımından (panel "Araç erişimi" dahil); yoksa koddaki varsayılan. */
export function starterPlanToolSet(plans: PlanDefinition[] | null = cache.plans): ReadonlySet<string> {
  const s = plans?.find((p) => String(p.name) === "STARTER");
  return new Set<string>(s?.allowedFeatures?.length ? s.allowedFeatures : STARTER_TOOL_IDS);
}

/** Çalışma anındaki plan tanımları (panel "Araç erişimi" dahil); henüz gelmediyse null. Gelince bileşen yenilenir. */
export function usePlanDefinitions(): PlanDefinition[] | null {
  const [, tick] = useState(0);
  useEffect(() => {
    const l = () => tick((n) => n + 1);
    listeners.add(l);
    load();
    return () => {
      listeners.delete(l);
    };
  }, []);
  return cache.plans;
}

export function useFreePlanToolSet(): ReadonlySet<string> {
  const [, tick] = useState(0);
  useEffect(() => {
    const l = () => tick((n) => n + 1);
    listeners.add(l);
    load();
    return () => {
      listeners.delete(l);
    };
  }, []);
  return freePlanToolSet();
}

export type ToolBlock = null | "plan" | "maintenance" | "adminOnly";

/**
 * Aracın bu kullanıcı için neden kapalı olduğu. Sıra: bakım (herkese kapat) → yalnız yönetici → paket/misafir kuralı.
 * Bakım ve yalnız-yönetici ayarları "Araç kapatma ve bakım" ekranından gelir; yönetici bunlara takılmaz.
 */
export function useToolBlock(slug: string): ToolBlock {
  const cur = useCurrentPlan();
  const settings = useOptionalSettings();
  const [, tick] = useState(0);
  useEffect(() => {
    const l = () => tick((n) => n + 1);
    listeners.add(l);
    load();
    return () => {
      listeners.delete(l);
    };
  }, []);
  if (!cur.isAdmin) {
    if (settings?.TOOLSPublic.disabledFeatures.includes(slug)) return "maintenance";
    if (settings?.TOOLSPublic.adminOnlyFeatures?.includes(slug)) return "adminOnly";
  }
  if (cur.gateExempt) return null;
  return isDeviceToolClosed(cache.plans, gatePlanKey(cur.plan, cur.teamMember), slug, cache.guest) ? "plan" : null;
}

export function useDeviceToolClosed(slug: string): boolean {
  return useToolBlock(slug) === "plan";
}
