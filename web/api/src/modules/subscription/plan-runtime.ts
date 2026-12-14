import type { Plan } from "@prisma/client";
import { MEDIA_PLAN_LIMITS } from "../../lib/plan-catalogue.js";
import { getResolvedPackagesConfig, invalidateResolvedPackagesConfig } from "../../lib/packages-config.service.js";
import {
  planDefinitions,
  type FeatureKey,
  type PlanDefinition,
  isFeatureKey,
  isDeviceToolSlug,
} from "./subscription.config.js";

const PLANS: Plan[] = ["FREE", "STARTER", "PLUS", "PRO", "BUSINESS"];

function cloneBase(): Record<Plan, PlanDefinition> {
  return {
    FREE: { ...planDefinitions.FREE, allowedFeatures: [...planDefinitions.FREE.allowedFeatures], closedDeviceTools: [...planDefinitions.FREE.closedDeviceTools] },
    STARTER: { ...planDefinitions.STARTER, allowedFeatures: [...planDefinitions.STARTER.allowedFeatures], closedDeviceTools: [...planDefinitions.STARTER.closedDeviceTools] },
    PLUS: { ...planDefinitions.PLUS, allowedFeatures: [...planDefinitions.PLUS.allowedFeatures], closedDeviceTools: [...planDefinitions.PLUS.closedDeviceTools] },
    PRO: { ...planDefinitions.PRO, allowedFeatures: [...planDefinitions.PRO.allowedFeatures], closedDeviceTools: [...planDefinitions.PRO.closedDeviceTools] },
    BUSINESS: { ...planDefinitions.BUSINESS, allowedFeatures: [...planDefinitions.BUSINESS.allowedFeatures], closedDeviceTools: [...planDefinitions.BUSINESS.closedDeviceTools] },
  };
}

function mergeFeatures(patch: unknown, base: FeatureKey[]): FeatureKey[] {
  if (!Array.isArray(patch)) {
    return base;
  }
  const next = patch.filter((x): x is FeatureKey => typeof x === "string" && isFeatureKey(x));
  return next.length ? next : base;
}

function mergeClosedDeviceTools(patch: unknown, base: string[]): string[] {
  if (!Array.isArray(patch)) return base;
  const out = new Set<string>();
  for (const x of patch) {
    if (typeof x === "string" && isDeviceToolSlug(x)) out.add(x);
    if (out.size >= 400) break;
  }
  return [...out];
}

function mergePlan(base: PlanDefinition, patch: unknown): PlanDefinition {
  if (!patch || typeof patch !== "object") {
    return { ...base, allowedFeatures: [...base.allowedFeatures], closedDeviceTools: [...base.closedDeviceTools] };
  }
  const p = patch as Record<string, unknown>;
  const dl =
    "dailyLimit" in p && (typeof p.dailyLimit === "number" || p.dailyLimit === null)
      ? (p.dailyLimit as number | null)
      : base.dailyLimit;
  return {
    name: base.name,
    displayName: typeof p.displayName === "string" ? p.displayName : base.displayName,
    description: typeof p.description === "string" ? p.description : base.description,
    dailyLimit: dl,
    allowedFeatures: mergeFeatures(p.allowedFeatures, base.allowedFeatures),
    closedDeviceTools: mergeClosedDeviceTools(p.closedDeviceTools, base.closedDeviceTools),
    multiUser: typeof p.multiUser === "boolean" ? p.multiUser : base.multiUser,
  };
}

export async function getPlanDefinitionsResolved(): Promise<Record<Plan, PlanDefinition>> {
  const out = cloneBase();
  const { plansOverride: parsed } = await getResolvedPackagesConfig();
  try {
    const partial = parsed as Partial<Record<Plan, unknown>>;
    for (const plan of PLANS) {
      if (partial[plan] !== undefined) {
        out[plan] = mergePlan(planDefinitions[plan], partial[plan]);
      }
    }
  } catch {
    /* ignore invalid shape */
  }
  return out;
}

/**
 * MİSAFİR (üyeliksiz ziyaretçi) için panelden KAPATILAN araçlar. Varsayılan boş = bugünkü davranış.
 * Plan kayıtlarından ayrı tutulur: `plansOverride.GUEST.closedDeviceTools`. Yalnız KAPATIR; tarayıcıda uygulanır.
 */
export async function getGuestClosedTools(): Promise<string[]> {
  const { plansOverride } = await getResolvedPackagesConfig();
  const g = (plansOverride as Record<string, unknown> | null | undefined)?.GUEST;
  if (!g || typeof g !== "object") return [];
  const raw = (g as Record<string, unknown>).closedDeviceTools;
  if (!Array.isArray(raw)) return [];
  const out = new Set<string>();
  for (const x of raw) {
    if (typeof x === "string" && /^[a-z0-9][a-z0-9-]{1,63}$/.test(x)) out.add(x);
    if (out.size >= 400) break;
  }
  return [...out];
}

/** Misafir (üyeliksiz) sınırları: panelden değiştirilebilir; kayıt yoksa bugünkü sabit değerler. Tarayıcıda uygulanır. */
export type GuestLimits = { pdfFileSizeMB: number; mediaFileSizeMB: number; mediaBatchLimit: number };
export const GUEST_LIMIT_DEFAULTS: GuestLimits = { pdfFileSizeMB: 50, mediaFileSizeMB: MEDIA_PLAN_LIMITS.GUEST.fileSizeLimitMB, mediaBatchLimit: MEDIA_PLAN_LIMITS.GUEST.batchLimit };
/** Aşırı/geçersiz değerler kaydedilmez: dışına çıkan sayı en yakın sınıra çekilir, sayı olmayan varsayılana döner. */
export const GUEST_LIMIT_BOUNDS = { pdfFileSizeMB: [10, 200], mediaFileSizeMB: [10, 500], mediaBatchLimit: [1, 10] } as const;

export function sanitizeGuestLimits(raw: unknown): GuestLimits {
  const out: GuestLimits = { ...GUEST_LIMIT_DEFAULTS };
  if (!raw || typeof raw !== "object") return out;
  const r = raw as Record<string, unknown>;
  for (const k of Object.keys(GUEST_LIMIT_BOUNDS) as Array<keyof GuestLimits>) {
    const v = r[k];
    if (typeof v === "number" && Number.isFinite(v)) {
      const [lo, hi] = GUEST_LIMIT_BOUNDS[k];
      out[k] = Math.min(hi, Math.max(lo, Math.round(v)));
    }
  }
  return out;
}

export async function getGuestLimits(): Promise<GuestLimits> {
  const { plansOverride } = await getResolvedPackagesConfig();
  const g = (plansOverride as Record<string, unknown> | null | undefined)?.GUEST;
  return sanitizeGuestLimits(g && typeof g === "object" ? (g as Record<string, unknown>).limits : null);
}

export function invalidatePlanRuntimeCache() {
  invalidateResolvedPackagesConfig();
}
