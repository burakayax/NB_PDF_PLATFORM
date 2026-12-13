import { z } from "zod";

const planEnum = z.enum(["FREE", "STARTER", "PLUS", "PRO", "BUSINESS"]);
const roleEnum = z.enum(["USER", "ADMIN"]);

export const adminListUsersQuerySchema = z.object({
  q: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  sort: z.enum(["createdAt", "email", "plan"]).default("createdAt"),
  dir: z.enum(["asc", "desc"]).default("desc"),
  /** Boş / all = tüm planlar. */
  plan: z.enum(["FREE", "STARTER", "PLUS", "PRO", "BUSINESS", "all"]).optional().default("all"),
  /** E-posta doğrulama filtresi. */
  verified: z.enum(["all", "yes", "no"]).optional().default("all"),
});

export const adminCreateUserSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(200),
  firstName: z.string().max(120).optional().default(""),
  lastName: z.string().max(120).optional().default(""),
  plan: planEnum.default("FREE"),
  skipEmailVerification: z.boolean().default(true),
});

export const adminUpdateUserSchema = z.object({
  firstName: z.string().max(120).nullable().optional(),
  lastName: z.string().max(120).nullable().optional(),
  plan: planEnum.optional(),
  role: roleEnum.optional(),
  isVerified: z.boolean().optional(),
  subscriptionExpiry: z.union([z.string(), z.null()]).optional(),
});

/** Süreli (geçici) plan tanımı: N gün sonra kullanıcı önceki planına döner. */
export const adminGrantTempPlanSchema = z.object({
  plan: z.enum(["STARTER", "PLUS", "PRO", "BUSINESS"]),
  days: z.coerce.number().int().min(1).max(365),
});

export const adminPatchSettingsSchema = z.object({
  patches: z.record(z.string(), z.unknown()),
});

export const adminUsageExportQuerySchema = z.object({
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export const adminUsageSeriesQuerySchema = z.object({
  days: z.coerce.number().int().min(7).max(90).default(30),
});

export const adminDeleteUserQuerySchema = z.object({
  blockEmail: z
    .union([z.literal("true"), z.literal("false"), z.literal("1"), z.literal("0")])
    .optional()
    .transform((v) => v === "true" || v === "1"),
});

const priceStr = z.string().min(1).max(32);
const planPriceSchema = z
  .object({
    tryGrossMonthly: priceStr,
    tryGrossYearly: priceStr,
    usdMonthly: priceStr,
    usdYearly: priceStr,
  })
  .partial();

/** Fiyat defteri: her ücretli planın TL (KDV dahil) + USD fiyatı ve ek koltuk. Gönderilmeyen alan korunur. */
export const adminPaymentPricesBodySchema = z.object({
  plans: z
    .object({
      STARTER: planPriceSchema,
      PLUS: planPriceSchema,
      PRO: planPriceSchema,
      BUSINESS: planPriceSchema,
    })
    .partial()
    .optional(),
  extraSeat: z.object({ tryGrossMonthly: priceStr, usdMonthly: priceStr }).partial().optional(),
});

/** Limit defteri: plan başına günlük/aylık sunucu işlemi, dosya boyutu, toplu işlem, aylık yapay zekâ hakkı. Gönderilmeyen alan korunur. */
const limitRowSchema = z
  .object({
    dailyOperationLimit: z.number().int().min(0).max(100_000).nullable(),
    monthlyOperationLimit: z.number().int().min(1).max(999_999),
    fileSizeLimitMB: z.number().int().min(1).max(10_000),
    batchLimit: z.number().int().min(0).max(1_000),
    aiMonthlyCredits: z.number().int().min(0).max(100_000),
  })
  .partial();
export const adminPlanLimitsBodySchema = z.object({
  limits: z
    .object({
      FREE: limitRowSchema,
      STARTER: limitRowSchema,
      PLUS: limitRowSchema,
      PRO: limitRowSchema,
      BUSINESS: limitRowSchema,
    })
    .partial(),
});

export const adminBlockedEmailBodySchema = z.object({
  email: z.string().email(),
  reason: z.string().max(500).optional(),
});

export const adminBlockedEmailQuerySchema = z.object({
  email: z.string().email(),
});

export const adminAuditQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(500).optional().default(120),
});

export const adminRevisionsQuerySchema = z.object({
  scope: z.string().min(1).max(120),
  limit: z.coerce.number().int().min(1).max(100).optional().default(40),
});

export const adminRollbackBodySchema = z.object({
  revisionId: z.string().min(1),
});

/**
 * `POST /api/admin/credits/grant` body.
 *
 * `amount` is a positive integer of credits to add (the engine rejects
 * non-integer and non-positive values defensively, we mirror that at the
 * edge so the client gets a 400 instead of a 500).
 *
 * `reason` is a short free-text justification the admin types in the UI.
 * It's persisted to `AdminAuditLog` — not to `CreditTransaction`, which
 * only carries the `admin_add` type + amount. Surfaces looking for "why
 * was this granted" join against the audit log by `transactionId`.
 */
export const adminGrantCreditsSchema = z.object({
  userId: z.string().min(1).max(200),
  amount: z.number().int().positive().max(1_000_000),
  reason: z.string().trim().min(1).max(500),
});

/** Yalnızca BUGÜN için kullanıcıya ekstra işlem hakkı (günlük limit üstüne). */
export const adminGrantBonusOpsSchema = z.object({
  userId: z.string().min(1).max(200),
  amount: z.number().int().positive().max(10_000),
  reason: z.string().trim().max(500).optional().default(""),
});

/** Kullanıcıya özel KALICI günlük limit; `null` → özel limiti kaldır (plana dön). */
export const adminSetCustomDailyLimitSchema = z.object({
  userId: z.string().min(1).max(200),
  dailyLimit: z.number().int().min(0).max(100_000).nullable(),
  reason: z.string().trim().max(500).optional().default(""),
});

export const adminResetBodySchema = z.object({
  scopes: z.array(z.string().min(1).max(120)).min(1).max(16),
  confirm: z.literal("RESET"),
});

const optionalUrlOrEmpty = z
  .union([z.string().url().max(2000), z.literal(""), z.null()])
  .optional()
  .transform((v) => (v === "" ? null : v));

export const adminAppSettingsPutSchema = z.object({
  siteName: z.string().min(1).max(200).optional(),
  logoUrl: optionalUrlOrEmpty,
  globalMaintenanceMode: z.boolean().optional(),
  seoTitle: z.union([z.string().max(500), z.literal(""), z.null()]).optional().transform((v) => (v === "" ? null : v)),
  seoDescription: z.union([z.string().max(2000), z.literal(""), z.null()]).optional().transform((v) => (v === "" ? null : v)),
  seoKeywords: z.union([z.string().max(500), z.literal(""), z.null()]).optional().transform((v) => (v === "" ? null : v)),
});

export const adminToolRegistryPutSchema = z
  .object({
    cost: z.number().int().min(0).max(10_000).optional(),
    isVisible: z.boolean().optional(),
    isMaintenanceMode: z.boolean().optional(),
  })
  .refine((d) => d.cost !== undefined || d.isVisible !== undefined || d.isMaintenanceMode !== undefined, {
    message: "At least one of cost, isVisible, isMaintenanceMode is required.",
  });

/**
 * Non-zero credit adjustment: positive = grant (`admin_add`), negative = take (`admin_subtract` up to balance).
 */
export const adminAdjustCreditsBodySchema = z.object({
  userId: z.string().min(1).max(200),
  amount: z
    .number()
    .int()
    .refine((n) => n !== 0, "Amount must be non-zero.")
    .refine((n) => n >= -1_000_000 && n <= 1_000_000, "Amount out of range."),
  reason: z.string().trim().min(1).max(500),
});

/** POST /api/admin/payments/:conversationId/refund */
export const adminRefundBodySchema = z.object({
  reason: z.string().trim().min(1, "Reason is required.").max(500),
  /** true → 7 günlük pencere kontrolünü atla (zorunlu admin override) */
  forceOverrideWindow: z.boolean().optional().default(false),
});

export const emailAutomationBodySchema = z.object({
  welcomeEnabled: z.boolean().optional(),
  lifecycleEnabled: z.boolean().optional(),
  upgradeCtaUrl: z.string().max(2000).optional(),
  winbackCouponCode: z.string().max(64).optional(),
  planUpsellEnabled: z.boolean().optional(),
  paidWinbackEnabled: z.boolean().optional(),
  reengageEnabled: z.boolean().optional(),
});

export const marketingBroadcastBodySchema = z.object({
  subject: z.string().min(1).max(200),
  html: z.string().min(1).max(200_000),
  batchSize: z.coerce.number().int().min(5).max(80).optional().default(40),
});

export const adminCouponCreateSchema = z.object({
  code: z.string().min(2).max(40),
  discountPercent: z.coerce.number().int().min(1).max(100),
  isActive: z.boolean().optional(),
  usageLimitPerUser: z.coerce.number().int().min(1).max(1000).optional(),
  /** Toplam kontenjan (tüm kullanıcılar). Boş/null = sınırsız. */
  usageLimitTotal: z.coerce.number().int().min(1).max(1_000_000).optional().nullable(),
  /** ISO tarih; boş/atlanırsa süresiz. Geçmiş tarih girilirse kupon baştan geçersiz. */
  expiresAt: z.string().datetime().optional().nullable(),
});

export const adminCampaignCreateSchema = z.object({
  name: z.string().min(1).max(120),
  enabled: z.boolean().optional(),
  triggerDays: z.coerce.number().int().min(0).max(365),
  subjectTr: z.string().min(1).max(200),
  subjectEn: z.string().min(1).max(200),
  eyebrowTr: z.string().max(60).optional(),
  eyebrowEn: z.string().max(60).optional(),
  titleTr: z.string().min(1).max(200),
  titleEn: z.string().min(1).max(200),
  introTr: z.string().max(600).optional(),
  introEn: z.string().max(600).optional(),
  bodyTr: z.string().min(1).max(8000),
  bodyEn: z.string().min(1).max(8000),
  ctaLabelTr: z.string().max(60).optional(),
  ctaLabelEn: z.string().max(60).optional(),
  ctaUrl: z.string().max(300).optional(),
  couponCode: z.string().max(40).optional().nullable(),
});
export const adminCampaignPatchSchema = adminCampaignCreateSchema.partial();

export const adminCouponPatchSchema = z.object({
  isActive: z.boolean().optional(),
  discountPercent: z.coerce.number().int().min(1).max(100).optional(),
  usageLimitPerUser: z.coerce.number().int().min(1).max(1000).optional(),
  usageLimitTotal: z.coerce.number().int().min(1).max(1_000_000).optional().nullable(),
  expiresAt: z.string().datetime().optional().nullable(),
});
