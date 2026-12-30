import type { Plan, Prisma, QueuePriority } from "@prisma/client";
import { BUSINESS_TEAM, PLAN_LIMITS } from "./plan-catalogue.js";

/** Panel satırı yokken paketin sıra önceliği. */
const PLAN_PRIORITY: Record<Plan, QueuePriority> = { FREE: "LOW", STARTER: "LOW", PLUS: "MEDIUM", PRO: "HIGH", BUSINESS: "HIGHEST" };

/**
 * Organizasyon satırına yazılacak plan sınırları (panel satırı > katalog). Plan DEĞİŞEN her yerde plan ile
 * birlikte yazılmalı: yalnız `plan: "FREE"` yazılırsa eski ücretli paketin sınırları satırda kalır.
 */
export async function planOrgFields(db: Pick<Prisma.TransactionClient, "planConfig">, plan: Plan) {
  const row = await db.planConfig.findUnique({ where: { plan } });
  const limits = PLAN_LIMITS[plan];
  return {
    dailyOperationLimit: row ? row.dailyOperationLimit : limits.dailyOperationLimit,
    monthlyOperationLimit: row?.monthlyOperationLimit ?? limits.monthlyOperationLimit,
    fileSizeLimitMB: row?.fileSizeLimitMB ?? limits.fileSizeLimitMB,
    batchLimit: row?.batchLimit ?? limits.batchLimit,
    maxSeats: row?.maxSeats ?? (plan === "BUSINESS" ? BUSINESS_TEAM.maxTotalSeats : 1),
    watermarkEnabled: row?.watermarkEnabled ?? false,
    queuePriority: row?.queuePriority ?? PLAN_PRIORITY[plan],
  };
}
