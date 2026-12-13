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

/** Panelden değiştirilebilen misafir değerleri (kayıt yoksa bugünkü sabitler). */
let guestMedia: { fileSizeLimitMB: number; batchLimit: number } = { ...MEDIA_PLAN_LIMITS.GUEST };
export function applyGuestMediaLimits(l: { fileSizeLimitMB: number; batchLimit: number }): void {
  if (Number.isFinite(l.fileSizeLimitMB) && l.fileSizeLimitMB >= 1 && Number.isFinite(l.batchLimit) && l.batchLimit >= 1) guestMedia = { ...l };
}

export function mediaPlan(s = getCurrentPlan()) {
  const id = mediaPlanId(s);
  const l: { fileSizeLimitMB: number; batchLimit: number } = id === "GUEST" ? guestMedia : MEDIA_PLAN_LIMITS[id];
  return { id, maxBytes: l.fileSizeLimitMB * 1024 * 1024, batch: l.batchLimit };
}

export function useMediaPlan() {
  return mediaPlan(useCurrentPlan());
}
