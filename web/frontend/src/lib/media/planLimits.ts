/**
 * Video/ses araçlarında paket sınırı. Plan, oturumdaki kullanıcıdan (sunucunun bildirdiği plan;
 * yönetici = İşletme, ekip üyesi = İşletme) okunur. Cihazın kendi sınırı AYRIDIR (limits.ts).
 */
import { getCurrentPlan, useCurrentPlan } from "../currentPlan";
import { MEDIA_PLAN_LIMITS } from "../planConfig";

export type MediaPlanId = keyof typeof MEDIA_PLAN_LIMITS;

export function mediaPlanId(s = getCurrentPlan()): MediaPlanId {
  if (s.teamMember) return "BUSINESS";
  const p = (s.plan ?? "").toUpperCase();
  if (!p) return "GUEST";
  return p in MEDIA_PLAN_LIMITS ? (p as MediaPlanId) : "FREE";
}

export function mediaPlan(s = getCurrentPlan()) {
  const id = mediaPlanId(s);
  const l = MEDIA_PLAN_LIMITS[id];
  return { id, maxBytes: l.fileSizeLimitMB * 1024 * 1024, batch: l.batchLimit };
}

export function useMediaPlan() {
  return mediaPlan(useCurrentPlan());
}
