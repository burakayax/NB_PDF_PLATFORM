import { demoAllowedFeatures } from "../demo/demo.view.js";
import { loadDemoContext } from "../demo/demo.state.js";
import type { Plan, User } from "@prisma/client";
import { HttpError } from "../../lib/http-error.js";
import { prisma } from "../../lib/prisma.js";
import { planOrgFields } from "../../lib/org-plan-limits.js";
import { revertExpiredOverride } from "../organization/organization.service.js";
import { ownerGrantsBusiness, syncTeamSafely } from "../../lib/team-entitlement.js";
import { isAdminUser } from "../../lib/user-role.js";
import {
  computePostLimitThrottle,
  formatFreeUsageLine,
  type PostLimitThrottle,
} from "./post-limit-throttle.js";
import { buildRecordPastLimitCopy, buildSummaryUpgradeHint } from "./conversion-upgrade.js";
import { getResolvedTOOLSBusinessConfig } from "./tools-config-runtime.js";
import { computeUsageSoftWarnings, mergeUsageSoftWarnings } from "./usage-soft-warnings.js";
import { featureCatalog, type FeatureKey } from "./subscription.config.js";
import { getPriceBook } from "../payment/payment-pricing.js";
import { isFeatureAdminOnly, isFeatureGloballyDisabled } from "../../lib/tools-feature-policy.js";
import { getPlanDefinitionsResolved } from "./plan-runtime.js";
import {
  computeBehaviorStressMultiplier,
  getTopTOOLSFromCounts,
  incrementUserLifetimeOperation,
  parseToolUsageCountsJson,
} from "./user-behavior.service.js";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Sunucu saatiyle abonelik süresi dolmuşsa planı FREE yapar (JWT eski kalsa bile DB doğru olur).
 * Geri sayım ve yetkilendirme bu fonksiyonla tutarlı kalır; istemci tarihi kullanılmaz.
 */
export async function ensurePaidSubscriptionActiveOrDowngrade(userId: string): Promise<{ user: User; downgraded: boolean }> {
  const now = new Date();
  const userBefore = await prisma.user.findUnique({
    where: { id: userId },
  });

  if (!userBefore) {
    throw new HttpError(404, "User account could not be found.");
  }

  if (isAdminUser(userBefore)) {
    return { user: userBefore, downgraded: false };
  }

  // Ekip üyesinin hakkı kendi paketine değil ekip sahibinin paketine bağlıdır.
  if (userBefore.isTeamMember && userBefore.teamOwnerId) {
    const owner = await prisma.user.findUnique({
      where: { id: userBefore.teamOwnerId },
      include: { organization: true },
    });
    if (ownerGrantsBusiness(owner) && userBefore.plan === "BUSINESS") {
      return { user: userBefore, downgraded: false };
    }
    await syncTeamSafely(userBefore.teamOwnerId);
    const synced = await prisma.user.findUnique({ where: { id: userId } });
    if (synced) {
      return { user: synced, downgraded: synced.plan !== userBefore.plan && synced.plan === "FREE" };
    }
  }

  const paid = userBefore.plan === "STARTER" || userBefore.plan === "PLUS" || userBefore.plan === "PRO" || userBefore.plan === "BUSINESS";
  if (paid && userBefore.organizationId) {
    const org = await prisma.organization.findUnique({
      where: { id: userBefore.organizationId },
    });
    // Süreli hediye paket: eski aboneliğin geçmiş bitiş tarihi hediyeyi iptal etmez; hediye bitince asıl pakete dönülür.
    if (org?.overrideExpiresAt) {
      if (org.overrideExpiresAt.getTime() > now.getTime()) return { user: userBefore, downgraded: false };
      await revertExpiredOverride(org);
      const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
      return { user, downgraded: user.plan === "FREE" };
    }
    if (org?.subscriptionExpiry != null && org.subscriptionExpiry.getTime() <= now.getTime()) {
      const user = await prisma.user.update({
        where: { id: userId },
        data: { plan: "FREE" },
      });
      await prisma.organization.update({
        where: { id: org.id },
        data: { plan: "FREE", ...(await planOrgFields(prisma, "FREE")), subscriptionStatus: "canceled" },
      });
      await syncTeamSafely(userId);
      return { user, downgraded: true };
    }
  }

  // Ücretli planı olan ama organizasyonu bulunmayan kullanıcı: tutarsız durum, FREE'ye düşür
  if (paid && !userBefore.organizationId) {
    const user = await prisma.user.update({
      where: { id: userId },
      data: { plan: "FREE" },
    });
    return { user, downgraded: true };
  }

  return { user: userBefore, downgraded: false };
}

export type SubscriptionStatusPayload = {
  plan: Plan;
  remaining_days: number | null;
  plan_downgraded?: boolean;
  /** Kept for API compatibility; no longer differentiated — full-speed queue for all. */
  processingTier: "premium" | "standard";
  priorityProcessing: boolean;
};

export async function getSubscriptionStatus(userId: string): Promise<SubscriptionStatusPayload> {
  const now = new Date();
  const { user, downgraded } = await ensurePaidSubscriptionActiveOrDowngrade(userId);
  const base = downgraded ? { plan_downgraded: true as const } : {};

  const lane = {
    processingTier: "premium" as const,
    priorityProcessing: true,
  };

  if (isAdminUser(user)) {
    return { plan: "PRO", remaining_days: null, ...base, ...lane };
  }

  if (user.plan === "FREE") {
    return { plan: "FREE", remaining_days: null, ...base, ...lane };
  }

  // Subscription expiry lives on Organization
  let subscriptionExpiry: Date | null = null;
  if (user.organizationId) {
    const org = await prisma.organization.findUnique({
      where: { id: user.organizationId },
      select: { subscriptionExpiry: true },
    });
    subscriptionExpiry = org?.subscriptionExpiry ?? null;
  }

  if (!subscriptionExpiry) {
    return { plan: user.plan, remaining_days: null, ...lane };
  }

  const remaining_days = Math.max(
    0,
    Math.ceil((subscriptionExpiry.getTime() - now.getTime()) / MS_PER_DAY),
  );

  return { plan: user.plan, remaining_days, ...lane };
}

async function serializePlanCatalog() {
  const defs = await getPlanDefinitionsResolved();
  const book = await getPriceBook();
  return Object.values(defs).map((plan) => ({
    ...plan,
    monthlyPriceTry: plan.name === "FREE" ? null : book.plans[plan.name as "STARTER" | "PLUS" | "PRO" | "BUSINESS"].tryGrossMonthly,
    annualPriceTry: plan.name === "FREE" ? null : book.plans[plan.name as "STARTER" | "PLUS" | "PRO" | "BUSINESS"].tryGrossYearly,
  }));
}

export async function getSubscriptionSummary(userId: string) {
  const { user } = await ensurePaidSubscriptionActiveOrDowngrade(userId);
  // Paket ve araç ayarları birlikte istenir: ayar okumaları tek sorguda toplanır.
  const [defs, TOOLSCfg] = await Promise.all([getPlanDefinitionsResolved(), getResolvedTOOLSBusinessConfig()]);

  const usageDate = todayKey();
  const usage = await prisma.dailyUsage.findUnique({
    where: {
      userId_usageDate: {
        userId,
        usageDate,
      },
    },
  });

  const usedToday = usage?.operationsCount ?? 0;

  if (isAdminUser(user)) {
    // Admin: panel ayarından bağımsız, TÜM araçlar + en üst düzey (Business) özellikler.
    const adminPlan = { ...defs.BUSINESS, allowedFeatures: [...featureCatalog] };
    return {
      currentPlan: {
        ...adminPlan,
      },
      usage: {
        ...mergeUsageSoftWarnings(
          {
            date: usageDate,
            usedToday,
            remainingToday: null,
            dailyLimit: null,
            lastFeatureKey: usage?.lastFeatureKey ?? null,
            postLimitExtraOps: usage?.postLimitExtraOps ?? 0,
            postLimitThrottleEventsToday: usage?.postLimitThrottleCount ?? 0,
          },
          { approachingCapRatio: TOOLSCfg.usageSoftWarningRatio },
        ),
        processingTier: "premium" as const,
        priorityProcessing: true,
        serverThrottleApplies: false,
      },
      allowedFeatures: adminPlan.allowedFeatures,
    };
  }

  const plan = defs[user.plan];
  const remainingToday = plan.dailyLimit === null ? null : Math.max(plan.dailyLimit - usedToday, 0);
  const throttleEvents = usage?.postLimitThrottleCount ?? 0;
  const softFrictionAfterOps =
    user.plan === "FREE" && plan.dailyLimit === null ? TOOLSCfg.postLimitThrottle.freeOpsBeforeThrottle : null;
  const usagePayload = mergeUsageSoftWarnings(
    {
      date: usageDate,
      usedToday,
      remainingToday,
      dailyLimit: plan.dailyLimit,
      softFrictionAfterOps,
      lastFeatureKey: usage?.lastFeatureKey ?? null,
      postLimitExtraOps: usage?.postLimitExtraOps ?? 0,
      postLimitThrottleEventsToday: throttleEvents,
    },
    { approachingCapRatio: TOOLSCfg.usageSoftWarningRatio },
  );
  const ctaOv = user.plan === "FREE" ? TOOLSCfg.conversion : undefined;
  const hint =
    user.plan === "FREE"
      ? buildSummaryUpgradeHint(
          {
            usedToday,
            dailyLimit: plan.dailyLimit,
            postLimitExtraOps: usage?.postLimitExtraOps ?? 0,
            postLimitThrottleEventsToday: throttleEvents,
            freeOpsBeforeThrottle: plan.dailyLimit === null ? TOOLSCfg.postLimitThrottle.freeOpsBeforeThrottle : null,
          },
          ctaOv,
        )
      : null;

  // Demo hesabında araç listesini paket değil demo ayarı belirler.
  const demo = await loadDemoContext(userId);
  const demoFeatures = demo ? await demoAllowedFeatures(demo) : null;

  const freeBefore = TOOLSCfg.postLimitThrottle.freeOpsBeforeThrottle;
  const conversionTrackingFree =
    user.plan === "FREE"
      ? plan.dailyLimit !== null
        ? {
            freeLimitExceeded: usedToday >= plan.dailyLimit || (usage?.postLimitExtraOps ?? 0) > 0,
            operationsToday: usedToday,
            dailyLimit: plan.dailyLimit,
            softFrictionAfterOps: freeBefore,
            postLimitExtraOps: usage?.postLimitExtraOps ?? 0,
            postLimitThrottleEventsToday: throttleEvents,
            freeLimitFirstExceededAt: user.freeLimitFirstExceededAt?.toISOString() ?? null,
          }
        : {
            freeLimitExceeded:
              usedToday >= freeBefore || (usage?.postLimitExtraOps ?? 0) > 0 || throttleEvents > 0,
            operationsToday: usedToday,
            dailyLimit: null as number | null,
            softFrictionAfterOps: freeBefore,
            postLimitExtraOps: usage?.postLimitExtraOps ?? 0,
            postLimitThrottleEventsToday: throttleEvents,
            freeLimitFirstExceededAt: user.freeLimitFirstExceededAt?.toISOString() ?? null,
          }
      : null;

  const behaviorMonetization =
    user.plan === "FREE"
      ? {
          totalOperationsLifetime: user.totalOperationsCount,
          totalThrottleEventsLifetime: user.totalThrottleEventsCount,
          totalUpgradeCtaImpressionsLifetime: user.totalUpgradeCtaImpressionsCount,
          toolUsageTop: getTopTOOLSFromCounts(parseToolUsageCountsJson(user.toolUsageCountsJson), 8),
        }
      : null;

  return {
    currentPlan: {
      ...plan,
    },
    usage: {
      ...usagePayload,
      ...(hint
        ? {
            upgradeCta: hint.upgradeCta,
            conversionSummary: hint.conversionSummary,
          }
        : {}),
      conversionTracking: conversionTrackingFree,
      behaviorMonetization,
      processingTier: "premium" as const,
      priorityProcessing: true,
      serverThrottleApplies: false,
    },
    allowedFeatures: demoFeatures ?? plan.allowedFeatures,
  };
}

export async function listPlans() {
  return serializePlanCatalog();
}

/** Validates plan, feature entitlement, and daily quota without incrementing usage. Call before expensive work. */
export async function assertSubscriptionAllowsOperation(userId: string, featureKey: FeatureKey) {
  const { user } = await ensurePaidSubscriptionActiveOrDowngrade(userId);

  if (isAdminUser(user)) {
    return;
  }

  if (await isFeatureGloballyDisabled(featureKey)) {
    throw new HttpError(503, "This tool is temporarily unavailable.");
  }
  if (await isFeatureAdminOnly(featureKey)) {
    throw new HttpError(403, "This tool is not available to the public yet.");
  }

  const defs = await getPlanDefinitionsResolved();
  const plan = defs[user.plan];
  if (!plan.allowedFeatures.includes(featureKey)) {
    throw new HttpError(403, "Your current plan does not include this feature.");
  }

  /* Daily quota: free users past the limit are not blocked; assert-feature applies a progressive delay. */
}

/** After quota checks pass, returns throttle info for FREE users past the delay-free op count (caller applies delay). */
export async function getPostLimitThrottleForUser(
  userId: string,
  featureKey: FeatureKey,
  options: { totalSizeBytes?: number } = {},
): Promise<PostLimitThrottle | null> {
  const { user } = await ensurePaidSubscriptionActiveOrDowngrade(userId);

  if (isAdminUser(user)) {
    return null;
  }

  const defs = await getPlanDefinitionsResolved();
  const TOOLSCfg = await getResolvedTOOLSBusinessConfig();
  const plan = defs[user.plan];
  const usageDate = todayKey();
  const [currentUsage, behUser] = await Promise.all([
    prisma.dailyUsage.findUnique({
      where: {
        userId_usageDate: {
          userId,
          usageDate,
        },
      },
    }),
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        totalOperationsCount: true,
        totalThrottleEventsCount: true,
        toolUsageCountsJson: true,
      },
    }),
  ]);

  const usedToday = currentUsage?.operationsCount ?? 0;
  const priorThrottle = currentUsage?.postLimitThrottleCount ?? 0;
  const toolCounts = parseToolUsageCountsJson(behUser?.toolUsageCountsJson);
  const lifetimeThrottle = behUser?.totalThrottleEventsCount ?? 0;
  const lifetimeOps = behUser?.totalOperationsCount ?? 0;
  const behaviorStressMultiplier = computeBehaviorStressMultiplier({
    lifetimeThrottleEvents: lifetimeThrottle,
    lifetimeTotalOps: lifetimeOps,
    toolCounts,
    featureKey,
  });

  return computePostLimitThrottle({
    userPlan: user.plan,
    usedToday,
    dailyLimit: plan.dailyLimit,
    featureKey,
    totalSizeBytes: options.totalSizeBytes,
    postLimitExtraOps: currentUsage?.postLimitExtraOps ?? 0,
    throttleOpNumber: priorThrottle + 1,
    behaviorStressMultiplier,
    lifetimeThrottleEvents: lifetimeThrottle,
    lifetimeTotalOps: lifetimeOps,
    conversionCtaOverrides: TOOLSCfg.conversion,
    throttleRuntime: TOOLSCfg.postLimitThrottle,
    conversionMessaging: TOOLSCfg.conversionMessaging,
  });
}

/** Counts each post-limit delayed assert/authorize for conversion analytics. */
export async function incrementPostLimitThrottleCount(userId: string): Promise<number> {
  const usageDate = todayKey();
  const row = await prisma.$transaction(async (tx) => {
    const u = await tx.dailyUsage.upsert({
      where: {
        userId_usageDate: {
          userId,
          usageDate,
        },
      },
      update: {
        postLimitThrottleCount: { increment: 1 },
      },
      create: {
        userId,
        usageDate,
        operationsCount: 0,
        postLimitExtraOps: 0,
        postLimitThrottleCount: 1,
      },
      select: { postLimitThrottleCount: true },
    });
    await tx.user.updateMany({
      where: { id: userId },
      data: {
        totalThrottleEventsCount: { increment: 1 },
        totalUpgradeCtaImpressionsCount: { increment: 1 },
      },
    });
    return u;
  });
  return row.postLimitThrottleCount;
}

export async function recordUsage(userId: string, featureKey: FeatureKey) {
  await assertSubscriptionAllowsOperation(userId, featureKey);

  const user = await prisma.user.findUnique({
    where: { id: userId },
  });

  if (!user) {
    throw new HttpError(404, "User account could not be found.");
  }

  if (isAdminUser(user)) {
    const TOOLSCfg = await getResolvedTOOLSBusinessConfig();
    const usageDate = todayKey();
    const currentUsage = await prisma.dailyUsage.findUnique({
      where: {
        userId_usageDate: {
          userId,
          usageDate,
        },
      },
    });
    const ops = currentUsage?.operationsCount ?? 0;
    const extra = currentUsage?.postLimitExtraOps ?? 0;
    return {
      usageDate,
      operationsCount: ops,
      remainingToday: null,
      postLimitExtraOps: extra,
      ...computeUsageSoftWarnings({
        dailyLimit: null,
        usedToday: ops,
        postLimitExtraOps: extra,
        approachingCapRatio: TOOLSCfg.usageSoftWarningRatio,
      }),
      usageSummary: null,
      conversionMessage: null,
      reducedOutputQuality: false,
      priorityProcessing: true,
      postLimitMessage: null,
      upgradeCta: null,
      conversionTracking: null,
    };
  }

  const defs = await getPlanDefinitionsResolved();
  const TOOLSCfg = await getResolvedTOOLSBusinessConfig();
  const plan = defs[user.plan];
  const usageDate = todayKey();

  const existingRow = await prisma.dailyUsage.findUnique({
    where: {
      userId_usageDate: {
        userId,
        usageDate,
      },
    },
  });
  const usedBefore = existingRow?.operationsCount ?? 0;
  const freeBefore = TOOLSCfg.postLimitThrottle.freeOpsBeforeThrottle;
  const extraInc =
    plan.dailyLimit !== null && usedBefore >= plan.dailyLimit
      ? 1
      : user.plan === "FREE" && plan.dailyLimit === null && usedBefore >= freeBefore
        ? 1
        : 0;

  const nextUsage = await prisma.dailyUsage.upsert({
    where: {
      userId_usageDate: {
        userId,
        usageDate,
      },
    },
    update: {
      operationsCount: { increment: 1 },
      lastFeatureKey: featureKey,
      ...(extraInc ? { postLimitExtraOps: { increment: extraInc } } : {}),
    },
    create: {
      userId,
      usageDate,
      operationsCount: 1,
      lastFeatureKey: featureKey,
      postLimitExtraOps: 0,
    },
  });

  if (extraInc) {
    await prisma.user.updateMany({
      where: { id: userId, freeLimitFirstExceededAt: null },
      data: { freeLimitFirstExceededAt: new Date() },
    });
  }

  await incrementUserLifetimeOperation(userId, featureKey);

  const refreshedUser = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      freeLimitFirstExceededAt: true,
      totalOperationsCount: true,
      totalThrottleEventsCount: true,
      totalUpgradeCtaImpressionsCount: true,
    },
  });

  const dailyLimit = plan.dailyLimit;
  const pastFreeAllowance =
    (dailyLimit !== null && nextUsage.operationsCount > dailyLimit) ||
    (user.plan === "FREE" && dailyLimit === null && nextUsage.operationsCount > freeBefore);

  const softWarnings = computeUsageSoftWarnings({
    dailyLimit,
    usedToday: nextUsage.operationsCount,
    postLimitExtraOps: nextUsage.postLimitExtraOps,
    approachingCapRatio: TOOLSCfg.usageSoftWarningRatio,
    softFrictionAfterOps: user.plan === "FREE" && dailyLimit === null ? freeBefore : null,
  });

  let conversionMessage: string | null = null;
  let postLimitMessage: string | null = null;
  let upgradeCta: ReturnType<typeof buildRecordPastLimitCopy>["upgradeCta"] | null = null;

  if (pastFreeAllowance && user.plan === "FREE") {
    const built = buildRecordPastLimitCopy(
      {
        operationsCount: nextUsage.operationsCount,
        dailyLimit,
        freeOpsBeforeThrottle: freeBefore,
        postLimitExtraOps: nextUsage.postLimitExtraOps,
        postLimitThrottleEventsToday: nextUsage.postLimitThrottleCount,
        lifetimeThrottleEvents: refreshedUser?.totalThrottleEventsCount ?? 0,
        lifetimeTotalOps: refreshedUser?.totalOperationsCount ?? 0,
      },
      TOOLSCfg.conversion,
      TOOLSCfg.conversionMessaging,
    );
    conversionMessage = built.conversionMessage;
    postLimitMessage = built.postLimitMessage;
    upgradeCta = built.upgradeCta;
    await prisma.user.updateMany({
      where: { id: userId },
      data: { totalUpgradeCtaImpressionsCount: { increment: 1 } },
    });
  }

  const priorityProcessing = user.plan === "PRO" || user.plan === "BUSINESS";
  const delaysLifetime = refreshedUser?.totalThrottleEventsCount ?? 0;
  const ctaImpressionsLifetime =
    (refreshedUser?.totalUpgradeCtaImpressionsCount ?? 0) + (upgradeCta ? 1 : 0);

  return {
    usageDate,
    operationsCount: nextUsage.operationsCount,
    remainingToday: dailyLimit === null ? null : Math.max(dailyLimit - nextUsage.operationsCount, 0),
    postLimitExtraOps: nextUsage.postLimitExtraOps,
    ...softWarnings,
    usageSummary:
      dailyLimit !== null
        ? formatFreeUsageLine(nextUsage.operationsCount, dailyLimit)
        : `${nextUsage.operationsCount} operations today`,
    conversionMessage,
    reducedOutputQuality: pastFreeAllowance,
    priorityProcessing,
    postLimitMessage,
    upgradeCta,
    conversionTracking:
      user.plan === "FREE"
        ? dailyLimit !== null
          ? {
              freeLimitExceeded: nextUsage.operationsCount > dailyLimit || nextUsage.postLimitExtraOps > 0,
              operationsToday: nextUsage.operationsCount,
              dailyLimit,
              softFrictionAfterOps: freeBefore,
              postLimitExtraOps: nextUsage.postLimitExtraOps,
              postLimitThrottleEventsToday: nextUsage.postLimitThrottleCount,
              freeLimitFirstExceededAt: refreshedUser?.freeLimitFirstExceededAt?.toISOString() ?? null,
              lifetimeDelaysExperienced: delaysLifetime,
              lifetimeUpgradeCtaImpressions: ctaImpressionsLifetime,
            }
          : {
              freeLimitExceeded:
                nextUsage.operationsCount > freeBefore || nextUsage.postLimitExtraOps > 0,
              operationsToday: nextUsage.operationsCount,
              dailyLimit: null,
              softFrictionAfterOps: freeBefore,
              postLimitExtraOps: nextUsage.postLimitExtraOps,
              postLimitThrottleEventsToday: nextUsage.postLimitThrottleCount,
              freeLimitFirstExceededAt: refreshedUser?.freeLimitFirstExceededAt?.toISOString() ?? null,
              lifetimeDelaysExperienced: delaysLifetime,
              lifetimeUpgradeCtaImpressions: ctaImpressionsLifetime,
            }
        : null,
  };
}
