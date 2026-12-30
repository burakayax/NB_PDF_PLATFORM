import { assertValidCmsContent } from "./content-admin.js";
import { REAL_USERS } from "../demo/demo.stats.js";
import { createOrganizationForUser } from "../organization/organization.service.js";
import { loadDemoContext } from "../demo/demo.state.js";
import { archiveFinancialRecordsBeforeDelete } from "../../lib/financial-archive.js";
import { purgeUserDataBeforeDelete } from "../../lib/account-purge.js";
import type { Plan, Prisma, UserRole } from "@prisma/client";
import { listBlockedEmails, removeBlockedEmail, upsertBlockedEmail } from "../../lib/blocked-email.js";
import { env } from "../../config/env.js";
import { normalizeEmailForStorage } from "../../lib/email-identity-normalize.js";
import { HttpError } from "../../lib/http-error.js";
import { hashPassword } from "../../lib/password.js";
import { prisma } from "../../lib/prisma.js";
import { effectiveOrgPlan, syncTeamSafely, totalExtraSeats } from "../../lib/team-entitlement.js";
import { createTeamForOwner } from "../team/team.service.js";
import { getResolvedPackagesConfig, type LimitRow } from "../../lib/packages-config.service.js";
import { defaultTierBook, TierBookValidationError, validateTrialTools } from "../../lib/tier-book.js";
import { applyTemporaryPlan } from "../organization/organization.service.js";
import { getSetting, setSetting } from "../../lib/site-config.service.js";
import { SITE_SETTING_KEYS } from "../../lib/site-setting-keys.js";
import type { AdminActor } from "./admin-audit.service.js";
import { auditedPackagesPartial, auditedPatchSetting, logAdminAudit } from "./admin-audit.service.js";
import { isAdminEmail, resolveRoleFromEmail } from "../../lib/role-policy.js";
import { getPaymentPricesTry, getPriceBook } from "../payment/payment-pricing.js";
import { featureCatalog } from "../subscription/subscription.config.js";
import {
  AI_MONTHLY_CREDITS,
  BUSINESS_TEAM,
  EXTRA_SEAT_PRICE,
  KDV_RATE,
  PHOTO_STUDIO_TOOL_ID,
  PLAN_LIMITS,
  PLAN_PRICES,
  YEARLY_BILLING_PLANS,
} from "../../lib/plan-catalogue.js";
import { GUEST_LIMIT_BOUNDS, getGuestClosedTools, getGuestLimits, getPlanDefinitionsResolved, invalidatePlanRuntimeCache } from "../subscription/plan-runtime.js";
import { updatePlanConfigAndPropagate } from "../organization/organization.service.js";
import { getJourneyFunnelSummary } from "./journey/journey.service.js";
import { neutralizeFormula } from "../../lib/csv.js";

function todayKeyUtc() {
  return new Date().toISOString().slice(0, 10);
}

function startOfTodayUtc(): Date {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0, 0, 0));
}

export type AdminOverview = {
  generatedAt: string;
  usageDateUtc: string;
  totalUsers: number;
  /** Bugün en az bir sunucu işlemi yapan ÜYE sayısı (misafiri kapsamaz). */
  activeUsersToday: number;
  /** Bugünkü ÜYE işlem sayısı — `OperationLog`'dan (misafiri kapsamaz, bkz. `guestToolUsage`). */
  todayTotalOperations: number;
  freeUsers: number;
  paidUsers: number;
  usersByPlan: Record<string, number>;
  /** Son 30 günde ÜYE işlemleri, araca göre — misafirin cihazda çalışan araçlarını kapsamaz. */
  mostUsedTOOLS: Array<{
    featureKey: string;
    userDayRows: number;
    operationsAttributed: number;
  }>;
  /**
   * MİSAFİR araç kullanımı — `UserJourneyEvent`'ten (`sign_up_cta_shown`,
   * yani bir misafirin cihazda bir aracı BAŞARIYLA bitirip üye-ol kartını
   * gördüğü an). `mostUsedTOOLS`'un (üye/OperationLog) TAMAMEN AYRI kaynağı;
   * ikisi asla toplanmaz — biri diğerini kapsamaz.
   */
  guestToolUsage: {
    days: number;
    todayToolSuccessCount: number;
    byTool: Array<{ toolId: string; count: number }>;
  };
  usagePerPackage: Array<{ plan: string; userCount: number }>;
  anonymousSessionsToday: number;
  registeredSessionsToday: number;
  anonymousPageViewsToday: number;
  checkoutsCompleted: number;
  checkoutsPending: number;
  usageByDay: Array<{ date: string; totalOperations: number }>;
  pageViewsByDay: Array<{ date: string; count: number }>;
  pageViewsTodayByHourUtc: Array<{ hour: number; count: number }>;
  /**
   * DÖNÜŞÜM HUNİSİ — sırayla: kayıt → aktivasyon → kota duvarı → ödeme.
   *
   * "Aktivasyon" adımı sonradan eklendi çünkü eksikti: huninin en altı (ödeme)
   * ölçülüyor ama en kritik basamağı — kullanıcının üründen İLK KEZ gerçek
   * sonuç alması — ölçülmüyordu. Değeri hiç görmemiş kullanıcı zaten ödemez;
   * dönüşüm düşükse önce burada mı kaybediyoruz yoksa fiyatta mı, ancak bu
   * adım görünürse anlaşılır.
   */
  conversionFunnel: {
    totalUsers: number;
    /** En az bir gerçek işlem yapmış kullanıcı (değeri yaşamış olan). */
    activatedUsers: number;
    freeTierEverHitLimit: number;
    usersWithCompletedCheckout: number;
    /** Basamaklar arası geçiş oranları (yüzde, 1 ondalık). */
    rates: {
      signupToActivation: number;
      activationToWall: number;
      wallToPaid: number;
      signupToPaid: number;
    };
  };
  /** Son N dakikada en az bir sayfa görüntülemesi olan benzersiz tarayıcı oturumu. */
  presenceWindowMinutes: number;
  distinctSessionsActiveNow: number;
  /** Son N dakikada sayfa görüntüleyen farklı kayıtlı kullanıcı (userId dolu). */
  registeredUsersActiveNow: number;
  /** Son N dakikada sayfa görüntüleyen anonim oturum sayısı (sessionId, userId yok). */
  anonymousSessionsActiveNow: number;
  /** Araç sıralaması son 30 günde veri yoksa tüm zamanlara düşüldü. */
  mostUsedTOOLSAllTimeFallback: boolean;
  /** Geo fields on `User` (optional; filled over time for CRM / analytics). */
  geo: {
    usersWithCountry: number;
    usersWithCity: number;
    topCountries: Array<{ country: string; count: number }>;
    topCities: Array<{ city: string; country: string | null; count: number }>;
  };
  /** Daily new user registrations — last 30 days. */
  registrationsByDay: Array<{ date: string; count: number }>;
  /** Completed subscription checkouts by plan and day — last 30 days. */
  subscriptionSalesByDay: Array<{ date: string; plan: string; count: number }>;
};

export async function getAdminOverview(): Promise<AdminOverview> {
  const today = todayKeyUtc();
  const dayStart = startOfTodayUtc();
  const presenceWindowMinutes = 5;
  const activePresenceSince = new Date(Date.now() - presenceWindowMinutes * 60 * 1000);

  const thirtyDaysAgo = new Date(Date.now() - 30 * 86400000);

  // Yöneticinin tarayıcı oturumları "canlı oturum" sayısından çıkarılır. Sayfa görüntüsü kaydı, giriş belirteci henüz
  // yenilenmemişken kimliksiz (misafir) gidebildiği için yalnız userId'ye bakmak yetmiyordu: yönetici kimlikli bir kayıt
  // bırakan her oturum (son 6 saat) tümüyle dışlanır.
  const adminSessionRows = await prisma.pageView.findMany({
    where: { createdAt: { gte: new Date(Date.now() - 6 * 3600000) }, user: { role: "ADMIN" } },
    select: { sessionId: true },
    distinct: ["sessionId"],
  });
  const adminSessionIds = adminSessionRows.map((r) => r.sessionId);

  const [
    totalUsers,
    planGroups,
    anonSessions,
    regSessions,
    anonPv,
    checkoutDone,
    checkoutPending,
    opsLast30d,
    pageViewsRecent,
    pvsToday,
    freeTierEverHitLimit,
    activatedUserRows,
    checkoutUsersDistinct,
    pvsLastPresenceWindow,
  ] = await Promise.all([
    prisma.user.count({ where: REAL_USERS }),
    prisma.user.groupBy({
      where: REAL_USERS,
      by: ["plan"],
      _count: { _all: true },
    }),
    prisma.pageView.groupBy({
      by: ["sessionId"],
      where: { userId: null, createdAt: { gte: dayStart } },
    }),
    prisma.pageView.groupBy({
      by: ["sessionId"],
      where: { userId: { not: null }, createdAt: { gte: dayStart } },
    }),
    prisma.pageView.count({
      where: { userId: null, createdAt: { gte: dayStart } },
    }),
    prisma.paymentCheckout.count({ where: { status: "completed" } }),
    prisma.paymentCheckout.count({ where: { status: "pending" } }),
    /**
     * ÜYE İŞLEM HACMİ — `DailyUsage` DEĞİL. `DailyUsage.operationsCount`/
     * `lastFeatureKey`'i güncelleyen tek fonksiyon (`recordUsage`, subscription
     * servisinde) hiçbir yerden çağrılmıyor — ölü kod, tablo hep boş/sıfır
     * kalıyordu (admin panelinde "çalışmıyor" görünmesinin sebebi buydu).
     * Gerçek işlemler indirme onaylandığında (`POST /entitlement/download-log/:id/ack`
     * → `checkAndIncrementQuota`) `OperationLog`'a yazılır. Tek sorguda 30
     * günlük ham satırları çekip "bugün" + "günlük seri" + "en çok araç" ı
     * burada JS'te türetiyoruz (Prisma'nın tarih-kırpma groupBy'ı yok; aynı
     * desen bu dosyada `pageViewsByDay`/`registrationsByDay` için de kullanılıyor).
     *
     * SINIR: `OperationLog.userId` zorunlu — yalnızca GİRİŞ YAPMIŞ ÜYELERİN
     * sunucuya uğrayan işlemleri burada. Misafirin (ve üyenin) TAMAMEN cihazda
     * çalışan araçları (birleştir/böl/döndür/sil/sırala/görsel→PDF) sunucuya
     * hiç gitmez — bu sayılar onları kapsamaz, aşağıda `guestToolUsage` ayrı
     * tutulur (karıştırılmaz).
     */
    prisma.operationLog.findMany({
      where: { status: "SUCCESS", createdAt: { gte: thirtyDaysAgo }, user: REAL_USERS },
      select: { createdAt: true, toolType: true, userId: true },
    }),
    prisma.pageView.findMany({
      where: { createdAt: { gte: thirtyDaysAgo } },
      select: { createdAt: true },
    }),
    prisma.pageView.findMany({
      where: { createdAt: { gte: dayStart } },
      select: { createdAt: true },
    }),
    prisma.user.count({ where: { ...REAL_USERS, freeLimitFirstExceededAt: { not: null } } }),
    // Aktivasyon: en az bir işlem kaydı olan farklı kullanıcı sayısı.
    prisma.operationLog.findMany({ where: { user: REAL_USERS }, select: { userId: true }, distinct: ["userId"] }),
    prisma.paymentCheckout.findMany({
      where: { status: "completed" },
      select: { userId: true },
      distinct: ["userId"],
    }),
    prisma.pageView.findMany({
      // Yönetici kendi gezintisiyle "canlı oturum" sayısını şişirmesin: misafirler (userId yok) ve yönetici
      // OLMAYAN üyeler sayılır. (NOT: ... yerine OR kullanıldı; NULL userId satırlarını SQL'de düşürmemek için.)
      where: {
        createdAt: { gte: activePresenceSince },
        OR: [{ userId: null }, { user: { role: { not: "ADMIN" } } }],
        // Yönetici oturumları ve yönetim paneli sayfaları sayılmaz.
        sessionId: { notIn: adminSessionIds },
        NOT: [{ path: { startsWith: "/admin" } }, { path: { startsWith: "/nbadmin" } }, { path: { startsWith: "/en/admin" } }, { path: { startsWith: "/en/nbadmin" } }],
      },
      select: { userId: true, sessionId: true },
    }),
  ]);

  const registeredUsersActiveNow = new Set(
    pvsLastPresenceWindow.map((p) => p.userId).filter((id): id is string => id != null && id.length > 0),
  ).size;
  const distinctSessionsActiveNow = new Set(pvsLastPresenceWindow.map((p) => p.sessionId)).size;
  const anonymousSessionsActiveNow = new Set(
    pvsLastPresenceWindow.filter((p) => p.userId == null).map((p) => p.sessionId),
  ).size;

  // ── Günlük işlem serisi + bugünkü toplam + bugün aktif üye — tek geçişte ──
  const opsByDayMap = new Map<string, number>();
  const activeUserIdsToday = new Set<string>();
  const toolStats30d = new Map<string, { ops: number; users: Set<string> }>();
  for (const op of opsLast30d) {
    const dateKey = op.createdAt.toISOString().slice(0, 10);
    opsByDayMap.set(dateKey, (opsByDayMap.get(dateKey) ?? 0) + 1);
    if (dateKey === today) activeUserIdsToday.add(op.userId);
    const t = toolStats30d.get(op.toolType) ?? { ops: 0, users: new Set<string>() };
    t.ops += 1;
    t.users.add(op.userId);
    toolStats30d.set(op.toolType, t);
  }
  const todayTotalOperations = opsByDayMap.get(today) ?? 0;
  const activeUsersToday = activeUserIdsToday.size;

  const mostUsedTOOLSAllTimeFallback = toolStats30d.size === 0;
  let toolGroups: Array<{ featureKey: string; userDayRows: number; operationsAttributed: number }>;
  if (!mostUsedTOOLSAllTimeFallback) {
    toolGroups = [...toolStats30d.entries()].map(([toolType, s]) => ({
      featureKey: toolType,
      userDayRows: s.users.size,
      operationsAttributed: s.ops,
    }));
  } else {
    // Son 30 günde hiç üye işlemi yoksa (yeni site / düşük hacim), tüm zamana düş.
    const allTimeGroups = await prisma.operationLog.groupBy({
      by: ["toolType"],
      where: { status: "SUCCESS", user: REAL_USERS },
      _count: { _all: true },
    });
    toolGroups = allTimeGroups.map((g) => ({
      featureKey: g.toolType,
      userDayRows: g._count._all,
      operationsAttributed: g._count._all,
    }));
  }

  // ── Misafir araç kullanımı — Kullanıcı Yolculuğu event'lerinden (üye
  // tarafındaki OperationLog'un TAMAMEN dışında; asla bu ikisi toplanmaz). ──
  const [guestFunnel30d, guestFunnelToday] = await Promise.all([
    getJourneyFunnelSummary(30),
    getJourneyFunnelSummary(1),
  ]);
  const guestToolUsage = {
    days: 30,
    todayToolSuccessCount: guestFunnelToday.toolSuccessByTool.reduce((s, t) => s + t.count, 0),
    byTool: guestFunnel30d.toolSuccessByTool,
  };

  const usersByPlan: Record<string, number> = { FREE: 0, PLUS: 0, PRO: 0, BUSINESS: 0 };
  for (const row of planGroups) {
    usersByPlan[row.plan] = row._count._all;
  }

  const paidUsers = (usersByPlan.PLUS ?? 0) + (usersByPlan.PRO ?? 0) + (usersByPlan.BUSINESS ?? 0);
  const freeUsers = usersByPlan.FREE ?? 0;

  const mostUsedTOOLS = [...toolGroups]
    .sort((a, b) => b.operationsAttributed - a.operationsAttributed)
    .slice(0, 15);

  const usageByDay = [...opsByDayMap.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, totalOperations]) => ({ date, totalOperations }));

  const pvByDayMap = new Map<string, number>();
  for (const p of pageViewsRecent) {
    const k = p.createdAt.toISOString().slice(0, 10);
    pvByDayMap.set(k, (pvByDayMap.get(k) ?? 0) + 1);
  }
  const pageViewsByDay = [...pvByDayMap.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, count]) => ({ date, count }));

  const hourCounts = new Array(24).fill(0) as number[];
  for (const p of pvsToday) {
    hourCounts[p.createdAt.getUTCHours()] += 1;
  }
  const pageViewsTodayByHourUtc = hourCounts.map((count, hour) => ({ hour, count }));

  const [usersWithCountry, usersWithCity, countryGroupRows, cityGroupRows, recentRegistrations, recentCheckouts] = await Promise.all([
    prisma.user.count({
      where: { ...REAL_USERS, AND: [{ country: { not: null } }, { country: { not: "" } }] },
    }),
    prisma.user.count({
      where: { ...REAL_USERS, AND: [{ city: { not: null } }, { city: { not: "" } }] },
    }),
    // groupBy YERİNE findMany: eski kayıtlarda `country` sabit "Turkey" metni,
    // yeni kayıtlarda ISO kodu ("TR") — DB seviyesinde groupBy ikisini AYRI
    // gruplar sayardı (yanlış/bölünmüş dağılım). JS'te normalize edip topluyoruz.
    prisma.user.findMany({
      where: { ...REAL_USERS, AND: [{ country: { not: null } }, { country: { not: "" } }] },
      select: { country: true },
    }),
    prisma.user.findMany({
      where: { ...REAL_USERS, AND: [{ city: { not: null } }, { city: { not: "" } }] },
      select: { city: true, country: true },
    }),
    prisma.user.findMany({
      where: { ...REAL_USERS, createdAt: { gte: thirtyDaysAgo } },
      select: { createdAt: true },
    }),
    prisma.paymentCheckout.findMany({
      where: { status: "completed", createdAt: { gte: thirtyDaysAgo } },
      select: { createdAt: true, plan: true },
    }),
  ]);
  // Kayıt akışı Eylül 2026'ya kadar şehir girilince ülkeyi koşulsuz "Turkey"
  // yazıyordu (gerçek IP verisi değildi); artık ISO kodu ("TR") yazılıyor.
  // Eski satırlar hâlâ tam adla duruyor — aynı ülkeyi tek grupta tutmak için normalize et.
  const LEGACY_COUNTRY_NAME_TO_CODE: Record<string, string> = { Turkey: "TR" };
  const countryCountMap = new Map<string, number>();
  for (const r of countryGroupRows) {
    if (!r.country) continue;
    const code = LEGACY_COUNTRY_NAME_TO_CODE[r.country] ?? r.country;
    countryCountMap.set(code, (countryCountMap.get(code) ?? 0) + 1);
  }
  const topCountries = [...countryCountMap.entries()]
    .map(([country, count]) => ({ country, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const cityCountMap = new Map<string, { city: string; country: string | null; count: number }>();
  for (const r of cityGroupRows) {
    if (!r.city) continue;
    const key = `${r.city}|${r.country ?? ""}`;
    const existing = cityCountMap.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      cityCountMap.set(key, { city: r.city, country: r.country ?? null, count: 1 });
    }
  }
  const topCities = [...cityCountMap.values()].sort((a, b) => b.count - a.count).slice(0, 8);

  const regByDayMap = new Map<string, number>();
  for (const u of recentRegistrations) {
    const k = u.createdAt.toISOString().slice(0, 10);
    regByDayMap.set(k, (regByDayMap.get(k) ?? 0) + 1);
  }
  const registrationsByDay = [...regByDayMap.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, count]) => ({ date, count }));

  const salesByDayPlanMap = new Map<string, number>();
  for (const c of recentCheckouts) {
    const k = `${c.createdAt.toISOString().slice(0, 10)}|${c.plan ?? "UNKNOWN"}`;
    salesByDayPlanMap.set(k, (salesByDayPlanMap.get(k) ?? 0) + 1);
  }
  const subscriptionSalesByDay = [...salesByDayPlanMap.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([key, count]) => {
      const [date, plan] = key.split("|");
      return { date: date!, plan: plan!, count };
    });

  return {
    generatedAt: new Date().toISOString(),
    usageDateUtc: today,
    totalUsers,
    activeUsersToday,
    todayTotalOperations,
    freeUsers,
    paidUsers,
    usersByPlan: usersByPlan as Record<string, number>,
    mostUsedTOOLS,
    guestToolUsage,
    usagePerPackage: [
      { plan: "FREE", userCount: usersByPlan["FREE"] ?? 0 },
      { plan: "STARTER", userCount: usersByPlan["STARTER"] ?? 0 },
      { plan: "PLUS", userCount: usersByPlan["PLUS"] ?? 0 },
      { plan: "PRO", userCount: usersByPlan["PRO"] ?? 0 },
      { plan: "BUSINESS", userCount: usersByPlan["BUSINESS"] ?? 0 },
    ],
    anonymousSessionsToday: anonSessions.length,
    registeredSessionsToday: regSessions.length,
    anonymousPageViewsToday: anonPv,
    checkoutsCompleted: checkoutDone,
    checkoutsPending: checkoutPending,
    usageByDay,
    pageViewsByDay,
    pageViewsTodayByHourUtc,
    conversionFunnel: (() => {
      const activatedUsers = activatedUserRows.length;
      const paid = checkoutUsersDistinct.length;
      // Payda sıfırken oran anlamsızdır; "0" yazmak "kötü gidiyor" izlenimi
      // verir, bu yüzden sıfır döndürülür ve arayüz "—" gösterir.
      const oran = (ust: number, alt: number) =>
        alt > 0 ? Math.round((ust / alt) * 1000) / 10 : 0;
      return {
        totalUsers,
        activatedUsers,
        freeTierEverHitLimit,
        usersWithCompletedCheckout: paid,
        rates: {
          signupToActivation: oran(activatedUsers, totalUsers),
          activationToWall: oran(freeTierEverHitLimit, activatedUsers),
          wallToPaid: oran(paid, freeTierEverHitLimit),
          signupToPaid: oran(paid, totalUsers),
        },
      };
    })(),
    presenceWindowMinutes,
    distinctSessionsActiveNow,
    registeredUsersActiveNow,
    anonymousSessionsActiveNow,
    mostUsedTOOLSAllTimeFallback,
    geo: {
      usersWithCountry,
      usersWithCity,
      topCountries,
      topCities,
    },
    registrationsByDay,
    subscriptionSalesByDay,
  };
}

export async function listUsersForAdmin(params: {
  q?: string;
  page: number;
  pageSize: number;
  sort: "createdAt" | "email" | "plan";
  dir: "asc" | "desc";
  plan?: "FREE" | "STARTER" | "PLUS" | "PRO" | "BUSINESS" | "all";
  verified?: "all" | "yes" | "no";
}) {
  const { q, page, pageSize, sort, dir, plan: planFilter, verified: verifiedFilter } = params;
  const skip = (page - 1) * pageSize;

  const parts: Prisma.UserWhereInput[] = [];
  // Never show ADMIN accounts in the user list (prevent accidental deletion)
  parts.push({ role: { not: "ADMIN" } });
  if (q?.trim()) {
    parts.push({
      OR: [
        { email: { contains: q.trim() } },
        { firstName: { contains: q.trim() } },
        { lastName: { contains: q.trim() } },
        { name: { contains: q.trim() } },
      ],
    });
  }
  if (planFilter && planFilter !== "all") {
    parts.push({ plan: planFilter });
  }
  if (verifiedFilter === "yes") {
    parts.push({ isVerified: true });
  } else if (verifiedFilter === "no") {
    parts.push({ isVerified: false });
  }
  const where: Prisma.UserWhereInput = { AND: parts };

  const orderBy: Prisma.UserOrderByWithRelationInput =
    sort === "email"
      ? { email: dir }
      : sort === "plan"
        ? { plan: dir }
        : { createdAt: dir };

  // Tek sorguda kullanıcılar + bugünkü kullanım: N+1 yok.
  const [total, rows] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      orderBy,
      skip,
      take: pageSize,
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        name: true,
        plan: true,
        role: true,
        isVerified: true,
        authProvider: true,
        preferredLanguage: true,
        createdAt: true,
        freeLimitFirstExceededAt: true,
        country: true,
        city: true,
        isTeamMember: true,
        teamOwnerId: true,
        organization: { select: { overrideExpiresAt: true, basePlan: true } },
        _count: { select: { dailyUsages: true } },
      },
    }),
  ]);

  /**
   * BUGÜNKÜ İŞLEM — `DailyUsage` yerine `OperationLog`'dan (bkz. getAdminOverview
   * içindeki aynı düzeltmenin gerekçesi: `DailyUsage`'ı güncelleyen tek yol olan
   * `recordUsage()` hiçbir yerden çağrılmıyor, ölü kod). Gerçek işlemler indirme
   * onaylandığında (`/entitlement/download-log/:id/ack`) `OperationLog`'a yazılır.
   * `orderBy: desc` sayesinde her kullanıcının İLK satırı en güncel aracı verir.
   */
  const userIds = rows.map((r) => r.id);
  const todaysOps = userIds.length
    ? await prisma.operationLog.findMany({
        where: { userId: { in: userIds }, createdAt: { gte: startOfTodayUtc() }, status: "SUCCESS" },
        orderBy: { createdAt: "desc" },
        select: { userId: true, toolType: true },
      })
    : [];
  const todayByUser = new Map<string, { operationsCount: number; lastFeatureKey: string | null }>();
  for (const op of todaysOps) {
    const cur = todayByUser.get(op.userId);
    if (cur) {
      cur.operationsCount += 1;
    } else {
      todayByUser.set(op.userId, { operationsCount: 1, lastFeatureKey: op.toolType });
    }
  }

  /**
   * "SİTEDE" = son 10 dakikada giriş yapmış hâlde bir sayfa açmış. Sayfa açılışı
   * `PageView` kaydına kullanıcı kimliğiyle yazılır; ayrı bir canlılık sinyali yoktur.
   */
  const onlineSince = new Date(Date.now() - 10 * 60 * 1000);
  const recentViews = userIds.length
    ? await prisma.pageView.findMany({
        where: { userId: { in: userIds }, createdAt: { gte: onlineSince } },
        distinct: ["userId"],
        select: { userId: true },
      })
    : [];
  const onlineIds = new Set(recentViews.map((v) => v.userId));

  const items = rows.map((u) => {
    const d = todayByUser.get(u.id);
    return {
      id: u.id,
      onlineNow: onlineIds.has(u.id),
      email: u.email,
      firstName: u.firstName,
      lastName: u.lastName,
      name: u.name,
      plan: u.plan,
      role: u.role,
      isVerified: u.isVerified,
      authProvider: u.authProvider,
      preferredLanguage: u.preferredLanguage,
      createdAt: u.createdAt.toISOString(),
      freeLimitFirstExceededAt: u.freeLimitFirstExceededAt?.toISOString() ?? null,
      country: u.country,
      city: u.city,
      isTeamMember: u.isTeamMember,
      teamOwnerId: u.teamOwnerId,
      // Süreli (geçici) plan: bitiş tarihi + dönülecek plan (yoksa null).
      overrideExpiresAt: u.organization?.overrideExpiresAt?.toISOString() ?? null,
      basePlan: u.organization?.basePlan ?? null,
      _count: u._count,
      usageToday: d
        ? {
            operationsCount: d.operationsCount,
            // Ölü DailyUsage alanı; OperationLog'ta karşılığı yok, geriye dönük
            // uyumluluk için 0 döner (frontend tipi bunu bekliyor, göstermiyor).
            postLimitExtraOps: 0,
            lastFeatureKey: d.lastFeatureKey,
          }
        : null,
    };
  });

  return { total, page, pageSize, items };
}

export async function updateUserForAdmin(
  userId: string,
  data: {
    firstName?: string | null;
    lastName?: string | null;
    plan?: Plan;
    role?: UserRole;
    isVerified?: boolean;
    subscriptionExpiry?: string | null;
  },
  actor: AdminActor,
) {
  if (userId === actor.userId && data.role === "USER") {
    throw new HttpError(400, "You cannot remove your own admin role from this panel.");
  }

  const existing = await prisma.user.findUnique({ where: { id: userId } });
  if (!existing) {
    throw new HttpError(404, "User not found.");
  }

  const displayName =
    data.firstName !== undefined || data.lastName !== undefined
      ? `${(data.firstName ?? existing.firstName ?? "").trim()} ${(data.lastName ?? existing.lastName ?? "").trim()}`.trim() ||
        null
      : existing.name;

  if (data.plan !== undefined && (await loadDemoContext(userId))) {
    throw new HttpError(400, "Bu bir demo hesabı. Paketi “Demo Hesapları” ekranından değiştirin.");
  }

  // Paket kaydı (organizasyon) olmayan hesapta paket değişikliği haklara yansımıyordu: önce kayıt açılır.
  let organizationId = existing.organizationId;
  if (data.plan !== undefined && !organizationId) {
    organizationId = (await createOrganizationForUser(userId, existing.name ?? existing.email, "FREE")).id;
  }

  const updated = await prisma.user.update({
    where: { id: userId },
    data: {
      ...(data.firstName !== undefined ? { firstName: data.firstName } : {}),
      ...(data.lastName !== undefined ? { lastName: data.lastName } : {}),
      ...(data.plan !== undefined ? { plan: data.plan } : {}),
      ...(data.role !== undefined ? { role: data.role } : {}),
      ...(data.isVerified !== undefined ? { isVerified: data.isVerified } : {}),
      ...(data.firstName !== undefined || data.lastName !== undefined ? { name: displayName } : {}),
    },
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      name: true,
      plan: true,
      role: true,
      isVerified: true,
    },
  });

  // Plan değiştiyse ORGANİZASYONU da güncelle. Entitlement/navbar/gerçek kotalar ve
  // AI erişimi org.plan'dan (getQuotaSummary) okunur; yalnız user.plan güncellenirse
  // profil "Pro" görünürken navbar "Ücretsiz" kalır ve kullanıcı Pro haklarını alamaz.
  // Ekip üyelerinde plan ekip aboneliğinden gelir → onların org'unu değiştirme.
  if (data.plan !== undefined && organizationId && !existing.isTeamMember) {
    const planConfig = await prisma.planConfig.findUnique({ where: { plan: data.plan } });
    if (planConfig) {
      const isFree = data.plan === "FREE";
      await prisma.organization.update({
        where: { id: organizationId },
        data: {
          plan: data.plan,
          // null = günlük sınır yok; undefined yazılırsa eski plandan kalan limit silinmez.
          dailyOperationLimit: planConfig.dailyOperationLimit ?? null,
          monthlyOperationLimit: planConfig.monthlyOperationLimit ?? undefined,
          fileSizeLimitMB: planConfig.fileSizeLimitMB ?? undefined,
          batchLimit: planConfig.batchLimit,
          watermarkEnabled: planConfig.watermarkEnabled,
          queuePriority: planConfig.queuePriority,
          maxSeats: planConfig.maxSeats,
          subscriptionStatus: isFree ? "none" : "active",
          // Admin hediyesi: uzak bir bitiş tarihi (otomatik düşürme/iyzico yenilemesi yok).
          subscriptionExpiry: isFree
            ? null
            : new Date(Date.now() + 100 * 365 * 24 * 60 * 60 * 1000),
          // Kalıcı plan değişimi varsa geçici (süreli) plan tanımını temizle.
          basePlan: null,
          overrideExpiresAt: null,
        },
      });
    }
  }

  // Ekip sahibinin planı değiştiyse üyeleri de aynı anda güncellenir.
  if (data.plan !== undefined) await syncTeamSafely(userId);

  await logAdminAudit(actor, "user.update", userId, `Kullanıcı güncellendi: ${existing.email}`, {
    fields: Object.keys(data),
  });
  return updated;
}

/**
 * Kullanıcıya SÜRELİ (geçici) plan tanımlar — ör. 3 günlük Pro. Süre bitince
 * cron/lazy revert ile önceki planına döner; mevcut aboneliğinin süresi bu
 * süreçte DURMAZ. Ekip üyelerine uygulanmaz (plan ekip aboneliğinden gelir).
 */
export async function grantTemporaryPlanForAdmin(
  userId: string,
  plan: Plan,
  days: number,
  actor: AdminActor,
) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw new HttpError(404, "User not found.");
  }
  if (user.isTeamMember) {
    throw new HttpError(400, "Ekip üyelerine süreli plan tanımlanamaz; plan ekip aboneliğinden gelir.");
  }
  if (await loadDemoContext(userId)) {
    throw new HttpError(400, "Bu bir demo hesabı. Süre ve paketi “Demo Hesapları” ekranından değiştirin.");
  }
  if (!user.organizationId) {
    throw new HttpError(400, "Kullanıcının organizasyonu yok.");
  }
  const { basePlan, overrideExpiresAt } = await applyTemporaryPlan(user.organizationId, plan, days);
  await prisma.user.update({ where: { id: userId }, data: { plan } });
  await syncTeamSafely(userId);
  await logAdminAudit(
    actor,
    "user.update",
    userId,
    `Süreli plan tanımlandı: ${plan} (${days} gün) — bitince ${basePlan} planına döner`,
    { plan, days, basePlan, overrideExpiresAt: overrideExpiresAt.toISOString() },
  );
  return {
    plan,
    days,
    basePlan,
    overrideExpiresAt: overrideExpiresAt.toISOString(),
  };
}

/**
 * Business ekibine yönetim panelinden ek koltuk tanımlar (havale/teklif ile yapılan satışlar).
 * Koltuklar paket süresiyle birlikte biter. Ödeme almaz.
 */
export async function setTeamExtraSeatsForAdmin(userId: string, extraSeats: number, actor: AdminActor) {
  const user = await prisma.user.findUnique({ where: { id: userId }, include: { organization: true } });
  if (!user) {
    throw new HttpError(404, "User not found.");
  }
  if (!Number.isInteger(extraSeats) || extraSeats < 0 || extraSeats > BUSINESS_TEAM.maxExtraSeats) {
    throw new HttpError(400, `Ek koltuk 0 ile ${BUSINESS_TEAM.maxExtraSeats} arasında olmalı.`);
  }
  if (user.isTeamMember || effectiveOrgPlan(user.organization) !== "BUSINESS") {
    throw new HttpError(400, "Ek koltuk yalnız İşletme paketi geçerli olan ekip sahibine tanımlanabilir. Önce planı verin.");
  }
  const team = await createTeamForOwner(
    userId,
    [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email.split("@")[0] || "İşletme",
  );
  await prisma.team.update({ where: { id: team.id }, data: { extraSeats } });
  await syncTeamSafely(userId);
  await logAdminAudit(actor, "user.update", userId, `Ekip ek koltuk sayısı: ${team.extraSeats} → ${extraSeats} (${user.email})`, {
    extraSeats,
  });
  const seatGrants = await prisma.teamSeatGrant.findMany({ where: { teamId: team.id } });
  return { extraSeats, totalPeople: team.maxSeats + totalExtraSeats({ extraSeats, seatGrants }) };
}

export async function createUserForAdmin(
  input: {
    email: string;
    password: string;
    firstName: string;
    lastName: string;
    plan: Plan;
    skipEmailVerification: boolean;
  },
  actor: AdminActor,
) {
  let email: string;
  try {
    email = normalizeEmailForStorage(input.email);
  } catch {
    throw new HttpError(400, "Invalid email address.");
  }

  if (await prisma.blockedEmail.findUnique({ where: { email } })) {
    throw new HttpError(403, "This email address is blocked from registration.");
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    throw new HttpError(409, "An account with this email already exists.");
  }

  const passwordHash = await hashPassword(input.password);
  const displayName = `${input.firstName} ${input.lastName}`.trim() || null;

  const user = await prisma.user.create({
    data: {
      email,
      firstName: input.firstName || null,
      lastName: input.lastName || null,
      name: displayName,
      passwordHash,
      authProvider: "local",
      role: resolveRoleFromEmail(email),
      isVerified: input.skipEmailVerification,
      verifiedAt: input.skipEmailVerification ? new Date() : null,
      plan: "FREE",
      preferredLanguage: "en",
    },
    select: {
      id: true,
      email: true,
      firstName: true,
      lastName: true,
      plan: true,
      role: true,
      isVerified: true,
    },
  });

  // Paket kaydı hesapla birlikte açılır; ücretli paket seçildiyse haklar da aynı anda tanımlanır.
  await createOrganizationForUser(user.id, displayName ?? email, "FREE");
  if (input.plan !== "FREE") {
    await updateUserForAdmin(user.id, { plan: input.plan }, actor);
  }

  return { ...user, plan: input.plan };
}

export async function deleteUserForAdmin(userId: string, actor: AdminActor, blockEmail: boolean) {
  if (userId === actor.userId) {
    throw new HttpError(400, "You cannot delete your own account from the admin panel.");
  }

  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target) {
    throw new HttpError(404, "User not found.");
  }

  if (isAdminEmail(target.email)) {
    throw new HttpError(400, "Policy administrator accounts cannot be deleted from this panel.");
  }

  if (blockEmail) {
    await upsertBlockedEmail(target.email, "admin_delete_user");
  }

  await archiveFinancialRecordsBeforeDelete(userId, "admin_deleted");
  await purgeUserDataBeforeDelete(userId);
  await prisma.user.delete({ where: { id: userId } });
  await logAdminAudit(actor, "user.delete", userId, `Kullanıcı silindi: ${target.email}`, { blockEmail });
}

export async function adminListBlockedEmails() {
  const rows = await listBlockedEmails();
  return rows.map((r) => ({
    email: r.email,
    reason: r.reason,
    createdAt: r.createdAt.toISOString(),
  }));
}

export async function adminAddBlockedEmailRaw(email: string, reason?: string | null) {
  let normalized: string;
  try {
    normalized = normalizeEmailForStorage(email);
  } catch {
    throw new HttpError(400, "Invalid email address.");
  }
  await upsertBlockedEmail(normalized, reason ?? null);
}

export async function adminRemoveBlockedEmailRaw(email: string) {
  let normalized: string;
  try {
    normalized = normalizeEmailForStorage(email);
  } catch {
    throw new HttpError(400, "Invalid email address.");
  }
  const ok = await removeBlockedEmail(normalized);
  if (!ok) {
    throw new HttpError(404, "Email is not on the block list.");
  }
}

export async function adminPutPaymentPrices(
  body: {
    plans?: Partial<Record<"STARTER" | "PLUS" | "PRO" | "BUSINESS", Partial<Record<"tryGrossMonthly" | "tryGrossYearly" | "usdMonthly" | "usdYearly", string>>>>;
    extraSeat?: Partial<Record<"tryGrossMonthly" | "usdMonthly", string>>;
  },
  actor: AdminActor,
) {
  try {
    await auditedPackagesPartial({ priceBook: body }, actor, "plans.pricing", "Ödeme fiyatları güncellendi");
  } catch {
    throw new HttpError(400, "Invalid price values. Use positive numbers (e.g. 199.99).");
  }
}

export async function adminPutTierBook(body: { tierBook: Record<string, unknown> }, actor: AdminActor) {
  try {
    // Deneme listesi: yalnız ücretsiz üyede kapalı + Başlangıç'ta açık araçlar (plan tanımlarından okunur).
    const trial = (body.tierBook as { monthlyTrialTools?: unknown } | undefined)?.monthlyTrialTools;
    if (Array.isArray(trial)) {
      const defs = await getPlanDefinitionsResolved();
      const bad = validateTrialTools(trial.filter((x): x is string => typeof x === "string"), {
        freeFeatures: defs.FREE.allowedFeatures,
        starterFeatures: defs.STARTER.allowedFeatures,
        extraAllowed: [PHOTO_STUDIO_TOOL_ID],
      });
      if (bad.length) throw new TierBookValidationError(bad.join(" "));
    }
    await auditedPackagesPartial({ tierBook: body.tierBook }, actor, "plans.tiers", "Plan merdiveni (dosya sayısı, sayfa, süre, deneme) güncellendi");
  } catch (e) {
    if (e instanceof TierBookValidationError) throw new HttpError(400, e.message);
    throw new HttpError(400, "Invalid tier values.");
  }
}

export async function adminPutPlanLimits(
  body: { limits: Partial<Record<"FREE" | "STARTER" | "PLUS" | "PRO" | "BUSINESS", Partial<LimitRow>>> },
  actor: AdminActor,
) {
  try {
    await auditedPackagesPartial({ limitBook: body.limits }, actor, "plans.limits", "Paket limitleri güncellendi");
  } catch {
    throw new HttpError(400, "Invalid limit values.");
  }
}

export async function getAllSiteSettings(): Promise<Record<string, unknown>> {
  const rows = await prisma.siteSetting.findMany();
  const out: Record<string, unknown> = {};
  for (const r of rows) {
    try {
      out[r.key] = JSON.parse(r.value) as unknown;
    } catch {
      out[r.key] = r.value;
    }
  }
  return out;
}

/** Strips deprecated `maintenanceMode` from `global.flags` in admin GET responses — maintenance is env-only. */
export function sanitizeGlobalFlagsForAdminResponse(settings: Record<string, unknown>): void {
  const raw = settings[SITE_SETTING_KEYS.GLOBAL_FLAGS];
  if (raw != null && typeof raw === "object" && !Array.isArray(raw)) {
    const { maintenanceMode: _omit, ...rest } = raw as Record<string, unknown>;
    settings[SITE_SETTING_KEYS.GLOBAL_FLAGS] = rest;
  }
}

export async function patchSiteSettings(patches: Record<string, unknown>, actor: AdminActor) {
  for (const [key, value] of Object.entries(patches)) {
    let next = value;
    if (
      key === SITE_SETTING_KEYS.GLOBAL_FLAGS &&
      value != null &&
      typeof value === "object" &&
      !Array.isArray(value)
    ) {
      const { maintenanceMode: _omit, ...rest } = value as Record<string, unknown>;
      next = rest;
    }
    await auditedPatchSetting(key, next, actor, "settings.patch", `Güncellendi: ${key}`);
  }
}

export async function putPlansOverride(override: unknown, actor: AdminActor) {
  await auditedPackagesPartial({ plansOverride: override }, actor, "plans.override", "Plan override kaydedildi");

  // Propagate dailyLimit changes to PlanConfig + all Organization records
  const PLANS: Plan[] = ["FREE", "STARTER", "PLUS", "PRO", "BUSINESS"];
  if (override && typeof override === "object" && !Array.isArray(override)) {
    const ov = override as Record<string, unknown>;
    for (const plan of PLANS) {
      const patch = ov[plan];
      if (!patch || typeof patch !== "object") continue;
      const p = patch as Record<string, unknown>;
      if ("dailyLimit" in p) {
        const dl = p.dailyLimit === null ? null : typeof p.dailyLimit === "number" ? p.dailyLimit : undefined;
        if (dl !== undefined) {
          await updatePlanConfigAndPropagate(plan, { dailyOperationLimit: dl });
        }
      }
    }
  }
}

const DEFAULT_CMS = {
  homepage: {
    heroTitle: "",
    heroSubtitle: "",
    primaryCta: "",
    secondaryCta: "",
  },
  TOOLSStrip: { headline: "" },
  banner: { text: "", enabled: false },
  modals: { upgradeTeaser: "" },
  /** Shallow merge into `landingTranslations` per language (navbar, hero, footer, finalCta). */
  landing: {
    en: {} as Record<string, unknown>,
    tr: {} as Record<string, unknown>,
  },
  workspace: { bannerEnabled: false, bannerText: "" },
  assets: { heroImageUrl: "", logoUrl: "", screenshot1Url: "", screenshot2Url: "" },
};

function mergeCmsDefaults(parsed: Record<string, unknown>): Record<string, unknown> {
  const landingRaw = (parsed.landing as { en?: Record<string, unknown>; tr?: Record<string, unknown> }) ?? {};
  const defLand = DEFAULT_CMS.landing as { en: Record<string, unknown>; tr: Record<string, unknown> };
  const ws = typeof parsed.workspace === "object" && parsed.workspace !== null ? (parsed.workspace as Record<string, unknown>) : {};
  const ast = typeof parsed.assets === "object" && parsed.assets !== null ? (parsed.assets as Record<string, unknown>) : {};
  return {
    ...DEFAULT_CMS,
    ...parsed,
    landing: {
      en: { ...defLand.en, ...landingRaw.en },
      tr: { ...defLand.tr, ...landingRaw.tr },
    },
    workspace: { ...DEFAULT_CMS.workspace, ...ws },
    assets: { ...DEFAULT_CMS.assets, ...ast },
  };
}

export async function getCmsContent(): Promise<Record<string, unknown>> {
  const parsed = await getSetting(SITE_SETTING_KEYS.CMS_CONTENT);
  if (parsed == null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ...DEFAULT_CMS };
  }
  try {
    return mergeCmsDefaults(parsed as Record<string, unknown>);
  } catch {
    return { ...DEFAULT_CMS };
  }
}

export async function putCmsContent(content: unknown, actor: AdminActor) {
  assertValidCmsContent(content);
  await auditedPatchSetting(SITE_SETTING_KEYS.CMS_CONTENT, content, actor, "cms.put", "CMS içeriği kaydedildi");
}

export async function getPlansAdminPayload() {
  const defs = await getPlanDefinitionsResolved();
  const plans = Object.values(defs).map((p) => ({
    name: p.name,
    displayName: p.displayName,
    description: p.description,
    dailyLimit: p.dailyLimit,
    allowedFeatures: p.allowedFeatures,
    closedDeviceTools: p.closedDeviceTools,
    multiUser: p.multiUser,
  }));

  const pkg = await getResolvedPackagesConfig();
  const plansOverride = pkg.plansOverride;

  const byPlan = await prisma.paymentCheckout.groupBy({
    by: ["plan", "status"],
    _count: { _all: true },
  });

  const checkoutStats: Record<string, { completed: number; pending: number }> = {};
  for (const p of ["FREE", "STARTER", "PLUS", "PRO", "BUSINESS"] as const) {
    checkoutStats[p] = { completed: 0, pending: 0 };
  }
  for (const row of byPlan) {
    const key = row.plan;
    if (!checkoutStats[key]) {
      checkoutStats[key] = { completed: 0, pending: 0 };
    }
    if (row.status === "completed") {
      checkoutStats[key].completed += row._count._all;
    } else if (row.status === "pending") {
      checkoutStats[key].pending += row._count._all;
    }
  }

  const marketingParsed = pkg.marketing;

  const paymentPrices = await getPaymentPricesTry();
  const priceBook = await getPriceBook();

  // Kodda tanımlı (varsayılan) fiyat ve limitler — yönetim ekranı bunları "şu an kayıtlı olan" ile karşılaştırıp
  // sapmayı gösterir ve tek tuşla katalog değerine döndürür. Salt okunur.
  const catalogue = {
    prices: PLAN_PRICES,
    limits: PLAN_LIMITS,
    aiMonthlyCredits: AI_MONTHLY_CREDITS,
    extraSeat: EXTRA_SEAT_PRICE,
    team: BUSINESS_TEAM,
    yearlyPlans: YEARLY_BILLING_PLANS,
    vatRate: KDV_RATE,
  };

  return {
    plans,
    checkoutStats,
    marketing: marketingParsed,
    plansOverride,
    paymentPrices,
    priceBook,
    limitBook: pkg.limitBook,
    savedLimits: pkg.savedLimits,
    tierBook: pkg.tierBook,
    savedTierBook: pkg.savedTierBook,
    defaultTierBook: defaultTierBook(),
    catalogue,
    featureCatalog: [...featureCatalog],
    guestClosedTools: await getGuestClosedTools(),
    guestLimits: await getGuestLimits(),
    guestLimitBounds: GUEST_LIMIT_BOUNDS,
  };
}

export async function putPackagesMarketing(marketing: unknown, actor: AdminActor) {
  await auditedPackagesPartial({ marketing }, actor, "packages.marketing", "Paket pazarlama metni güncellendi");
}

/**
 * ARAÇ KULLANIM İSTATİSTİĞİ — `DailyUsage` DEĞİL, `OperationLog`. Aynı kök
 * neden burada da geçerliydi: `DailyUsage.operationsCount`/`lastFeatureKey`'i
 * güncelleyen tek fonksiyon (`recordUsage`) hiçbir yerden çağrılmıyor — ölü
 * kod, bu yüzden "Araç kullanım özeti" hep sıfır görünüyordu. Gerçek işlemler
 * indirme onaylandığında (`/entitlement/download-log/:id/ack` →
 * `checkAndIncrementQuota`) `OperationLog`'a yazılır (bkz. `getAdminOverview`
 * içindeki aynı düzeltme).
 *
 * SINIR: yalnızca GİRİŞ YAPMIŞ ÜYELERİN sunucuya uğrayan işlemleri — misafirin
 * cihazda çalışan araçları (birleştir/böl/döndür/sil/sırala/görsel→PDF) burada
 * yoktur, hiç sunucuya gitmez.
 *
 * Bugün/bu hafta/tüm-zaman filtrelerini FRONTEND'in kendisi hesaplayabilsin
 * diye üç ayrı toplamı burada tek geçişte çıkarıyoruz (tek sorgu + JS).
 */
async function getToolUsageStats(): Promise<
  Record<string, { today: number; week: number; allTime: number; distinctUsers90d: number }>
> {
  const today = todayKeyUtc();
  const weekAgo = new Date(Date.now() - 7 * 86400000);
  const ninetyDaysAgo = new Date(Date.now() - 90 * 86400000);

  const [allTimeGroups, recentRows] = await Promise.all([
    prisma.operationLog.groupBy({
      by: ["toolType"],
      where: { status: "SUCCESS", user: REAL_USERS },
      _count: { _all: true },
    }),
    prisma.operationLog.findMany({
      where: { status: "SUCCESS", createdAt: { gte: ninetyDaysAgo }, user: REAL_USERS },
      select: { toolType: true, createdAt: true, userId: true },
    }),
  ]);

  type ToolStat = { today: number; week: number; distinctUsers: Set<string> };
  const stats = new Map<string, ToolStat>();
  const ensure = (fk: string): ToolStat => {
    let s = stats.get(fk);
    if (!s) {
      s = { today: 0, week: 0, distinctUsers: new Set() };
      stats.set(fk, s);
    }
    return s;
  };
  for (const row of recentRows) {
    const s = ensure(row.toolType);
    s.distinctUsers.add(row.userId);
    if (row.createdAt.toISOString().slice(0, 10) === today) s.today += 1;
    if (row.createdAt >= weekAgo) s.week += 1;
  }
  const allTimeByTool = new Map(allTimeGroups.map((g) => [g.toolType, g._count._all]));

  return Object.fromEntries(
    featureCatalog.map((fk) => {
      const s = stats.get(fk);
      return [
        fk,
        {
          today: s?.today ?? 0,
          week: s?.week ?? 0,
          allTime: allTimeByTool.get(fk) ?? 0,
          distinctUsers90d: s ? s.distinctUsers.size : 0,
        },
      ];
    }),
  );
}

export async function getTOOLSAdminPayload() {
  const defs = await getPlanDefinitionsResolved();
  const overrides = await getSetting(SITE_SETTING_KEYS.TOOLS_CONFIG);
  const usageByTool = await getToolUsageStats();

  return {
    catalog: featureCatalog,
    planDefinitions: Object.values(defs).map((p) => ({
      plan: p.name,
      dailyLimit: p.dailyLimit,
      allowedFeatures: p.allowedFeatures,
    })),
    overrides,
    usageByTool,
  };
}

export async function putTOOLSConfig(config: unknown, actor: AdminActor) {
  await auditedPatchSetting(SITE_SETTING_KEYS.TOOLS_CONFIG, config, actor, "TOOLS.config", "Araç yapılandırması kaydedildi");
}

export async function getUsageSeries(days: number) {
  const rows = await prisma.dailyUsage.groupBy({
    by: ["usageDate"],
    _sum: { operationsCount: true },
    orderBy: { usageDate: "desc" },
    take: days,
  });
  return [...rows].reverse().map((r) => ({
    date: r.usageDate,
    totalOperations: r._sum.operationsCount ?? 0,
  }));
}

export async function buildUsageExportCsv(from: string, to: string): Promise<string> {
  const rows = await prisma.dailyUsage.findMany({
    where: {
      usageDate: { gte: from, lte: to },
    },
    include: {
      user: { select: { email: true } },
    },
    orderBy: [{ usageDate: "asc" }, { userId: "asc" }],
  });

  const header = ["usageDate", "userId", "email", "operationsCount", "postLimitExtraOps", "postLimitThrottleCount", "lastFeatureKey"];
  const lines = [header.join(",")];
  for (const r of rows) {
    const cells = [
      r.usageDate,
      r.userId,
      r.user.email,
      String(r.operationsCount),
      String(r.postLimitExtraOps),
      String(r.postLimitThrottleCount),
      r.lastFeatureKey ?? "",
    ].map((c) => `"${neutralizeFormula(String(c)).replace(/"/g, '""')}"`);
    lines.push(cells.join(","));
  }
  return lines.join("\n");
}

const APP_SETTINGS_SINGLETON_ID = 1;

export async function listToolRegistryForAdmin() {
  const rows = await prisma.toolRegistry.findMany({ orderBy: { id: "asc" } });
  return rows.map((r) => ({
    id: r.id,
    toolId: r.id,
    strategy: r.strategy,
    creditCost: 0,
    cost: 0,
    isVisible: r.isVisible,
    isMaintenanceMode: r.isMaintenanceMode,
    updatedAt: r.updatedAt.toISOString(),
  }));
}

export async function updateToolRegistryForAdmin(
  id: string,
  data: { cost?: number; isVisible?: boolean; isMaintenanceMode?: boolean },
  actor: AdminActor,
) {
  const row = await prisma.toolRegistry.findUnique({ where: { id } });
  if (!row) {
    throw new HttpError(404, "Tool not found.");
  }
  const next = await prisma.toolRegistry.update({
    where: { id },
    data: {
      ...(data.isVisible !== undefined ? { isVisible: data.isVisible } : {}),
      ...(data.isMaintenanceMode !== undefined ? { isMaintenanceMode: data.isMaintenanceMode } : {}),
    },
  });
  await logAdminAudit(actor, "tool_registry.update", id, `Tool ${id} configuration updated.`, { ...data });
  return {
    id: next.id,
    toolId: next.id,
    strategy: next.strategy,
    creditCost: 0,
    isVisible: next.isVisible,
    isMaintenanceMode: next.isMaintenanceMode,
    updatedAt: next.updatedAt.toISOString(),
  };
}

export async function getAppSettingsForAdmin() {
  const row = await prisma.appSettings.upsert({
    where: { id: APP_SETTINGS_SINGLETON_ID },
    create: { id: APP_SETTINGS_SINGLETON_ID },
    update: {},
  });
  return {
    id: row.id,
    siteName: row.siteName,
    logoUrl: row.logoUrl,
    // DB değeri = admin'in tek-tıkla yönettiği bakım modu.
    globalMaintenanceMode: row.globalMaintenanceMode,
    // env override aktifse admin kapatsa bile site bakımda kalır; UI bunu uyarır.
    maintenanceForcedByEnv: env.maintenanceModeEnabled,
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
    seoKeywords: row.seoKeywords,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function updateAppSettingsForAdmin(
  data: {
    siteName?: string;
    logoUrl?: string | null;
    /** Tek-tıkla bakım modu — DB'de saklanır, public runtime bunu okur (redeploy gerekmez). */
    globalMaintenanceMode?: boolean;
    seoTitle?: string | null;
    seoDescription?: string | null;
    seoKeywords?: string | null;
  },
  actor: AdminActor,
) {
  const next = await prisma.appSettings.upsert({
    where: { id: APP_SETTINGS_SINGLETON_ID },
    create: {
      id: APP_SETTINGS_SINGLETON_ID,
      ...(data.siteName !== undefined ? { siteName: data.siteName } : {}),
      ...(data.logoUrl !== undefined ? { logoUrl: data.logoUrl } : {}),
      ...(data.globalMaintenanceMode !== undefined ? { globalMaintenanceMode: data.globalMaintenanceMode } : {}),
      ...(data.seoTitle !== undefined ? { seoTitle: data.seoTitle } : {}),
      ...(data.seoDescription !== undefined ? { seoDescription: data.seoDescription } : {}),
      ...(data.seoKeywords !== undefined ? { seoKeywords: data.seoKeywords } : {}),
    },
    update: {
      ...(data.siteName !== undefined ? { siteName: data.siteName } : {}),
      ...(data.logoUrl !== undefined ? { logoUrl: data.logoUrl } : {}),
      ...(data.globalMaintenanceMode !== undefined ? { globalMaintenanceMode: data.globalMaintenanceMode } : {}),
      ...(data.seoTitle !== undefined ? { seoTitle: data.seoTitle } : {}),
      ...(data.seoDescription !== undefined ? { seoDescription: data.seoDescription } : {}),
      ...(data.seoKeywords !== undefined ? { seoKeywords: data.seoKeywords } : {}),
    },
  });
  await logAdminAudit(actor, "app_settings.update", "app_settings", "AppSettings singleton updated.", {
    fields: Object.keys(data),
  });
  return {
    id: next.id,
    siteName: next.siteName,
    logoUrl: next.logoUrl,
    globalMaintenanceMode: next.globalMaintenanceMode,
    maintenanceForcedByEnv: env.maintenanceModeEnabled,
    seoTitle: next.seoTitle,
    seoDescription: next.seoDescription,
    seoKeywords: next.seoKeywords,
    updatedAt: next.updatedAt.toISOString(),
  };
}

/** @deprecated use getAdminOverview */
export async function getAdminDashboardStats() {
  return getAdminOverview();
}
