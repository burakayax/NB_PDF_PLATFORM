import { AUTH_ACCESS_TOKEN_STORAGE_KEY } from "./auth";
import { getSaasApiBase } from "./saasBase";
import { saasAuthorizedFetch } from "./subscription";
import { emitAdminToast, readAdminErrorMessage } from "../admin/lib/adminToast";
import { readAccessToken } from "../lib/accessTokenStore";

function readLatestAccessToken(fallback: string): string {
  if (typeof window === "undefined") {
    return fallback;
  }
  return readAccessToken() ?? fallback;
}

/** Mutasyon (kaydet/sil/oluştur) isteklerinin sonucunu panel geneli toast olarak bildirir. */
async function notifyMutation(method: string, res: Response): Promise<void> {
  const m = method.toUpperCase();
  if (m === "GET" || m === "HEAD") {
    return;
  }
  if (res.ok) {
    emitAdminToast({ type: "success", message: m === "DELETE" ? "Silindi" : "Kaydedildi" });
    return;
  }
  let detail = "";
  try {
    detail = readAdminErrorMessage(await res.clone().text());
  } catch {
    /* ignore */
  }
  emitAdminToast({
    type: "error",
    message: detail ? `İşlem başarısız: ${detail}` : "İşlem başarısız",
  });
}

export { adminFetch as adminRequest };

async function adminFetch(accessToken: string, path: string, init?: RequestInit): Promise<Response> {
  const token = readLatestAccessToken(accessToken);
  const method = (init?.method ?? "GET").toUpperCase();
  try {
    const res = await saasAuthorizedFetch(token, (t) =>
      fetch(`${getSaasApiBase()}/api/admin${path}`, {
        ...init,
        headers: {
          Authorization: `Bearer ${t}`,
          ...(init?.body ? { "Content-Type": "application/json" } : {}),
          ...init?.headers,
        },
        credentials: "include",
      }),
    );
    await notifyMutation(method, res);
    return res;
  } catch (e) {
    if (method !== "GET" && method !== "HEAD") {
      emitAdminToast({ type: "error", message: e instanceof Error ? e.message : "Ağ hatası" });
    }
    throw e;
  }
}

export type AdminOverview = {
  generatedAt: string;
  usageDateUtc: string;
  totalUsers: number;
  /** Bugün en az bir sunucu işlemi yapan ÜYE sayısı (misafiri kapsamaz). */
  activeUsersToday: number;
  /** Bugünkü ÜYE işlem sayısı (misafiri kapsamaz, bkz. `guestToolUsage`). */
  todayTotalOperations: number;
  freeUsers: number;
  paidUsers: number;
  usersByPlan: { FREE: number; PRO: number; BUSINESS: number };
  /** Son 30 günde ÜYE işlemleri, araca göre. */
  mostUsedTOOLS: Array<{ featureKey: string; userDayRows: number; operationsAttributed: number }>;
  /** MİSAFİR araç kullanımı — ayrı kaynak (Kullanıcı Yolculuğu), asla mostUsedTOOLS ile toplanmaz. */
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
  conversionFunnel: {
    totalUsers: number;
    /** En az bir gerçek işlem yapmış kullanıcı (değeri yaşamış olan). */
    activatedUsers: number;
    freeTierEverHitLimit: number;
    usersWithCompletedCheckout: number;
    rates: {
      signupToActivation: number;
      activationToWall: number;
      wallToPaid: number;
      signupToPaid: number;
    };
  };
  presenceWindowMinutes: number;
  distinctSessionsActiveNow: number;
  registeredUsersActiveNow: number;
  anonymousSessionsActiveNow: number;
  mostUsedTOOLSAllTimeFallback: boolean;
  geo: {
    usersWithCountry: number;
    usersWithCity: number;
    topCountries: Array<{ country: string; count: number }>;
    topCities: Array<{ city: string; country: string | null; count: number }>;
  };
  registrationsByDay: Array<{ date: string; count: number }>;
  subscriptionSalesByDay: Array<{ date: string; plan: string; count: number }>;
};

export type AdminUserRow = {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  name: string | null;
  plan: string;
  role: string;
  isVerified: boolean;
  authProvider: string;
  subscriptionExpiry: string | null;
  preferredLanguage: string;
  createdAt: string;
  freeLimitFirstExceededAt: string | null;
  _count: { dailyUsages: number };
  creditBalance: number;
  country: string | null;
  city: string | null;
  isTeamMember: boolean;
  teamOwnerId: string | null;
  /** Son 10 dakikada giriş yapmış hâlde sitede bir sayfa açtıysa true. */
  onlineNow?: boolean;
  /** Süreli (geçici) plan bitiş tarihi (ISO) — yoksa null. */
  overrideExpiresAt: string | null;
  /** Geçici plan bitince dönülecek plan — yoksa null. */
  basePlan: string | null;
  usageToday: {
    operationsCount: number;
    postLimitExtraOps: number;
    lastFeatureKey: string | null;
  } | null;
};

export async function fetchAdminOverview(accessToken: string): Promise<AdminOverview> {
  const r = await adminFetch(accessToken, "/overview");
  if (!r.ok) {
    throw new Error(await r.text());
  }
  return r.json() as Promise<AdminOverview>;
}

export async function fetchAdminUsers(
  accessToken: string,
  params: {
    q?: string;
    page?: number;
    pageSize?: number;
    sort?: string;
    dir?: string;
    plan?: "FREE" | "STARTER" | "PLUS" | "PRO" | "BUSINESS" | "all";
    verified?: "all" | "yes" | "no";
  },
): Promise<{ total: number; page: number; pageSize: number; items: AdminUserRow[] }> {
  const sp = new URLSearchParams();
  if (params.q) sp.set("q", params.q);
  if (params.page) sp.set("page", String(params.page));
  if (params.pageSize) sp.set("pageSize", String(params.pageSize));
  if (params.sort) sp.set("sort", params.sort);
  if (params.dir) sp.set("dir", params.dir);
  if (params.plan && params.plan !== "all") sp.set("plan", params.plan);
  if (params.verified && params.verified !== "all") sp.set("verified", params.verified);
  const r = await adminFetch(accessToken, `/users?${sp.toString()}`);
  if (!r.ok) {
    throw new Error(await r.text());
  }
  return r.json() as Promise<{ total: number; page: number; pageSize: number; items: AdminUserRow[] }>;
}

export type AdminUserDetail = {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  plan: string;
  role: string;
  createdAt: string;
  credit_balance: number;
  toolUsageCounts: Record<string, number>;
  /** Araç kullanımı — gerçek işlem kaydından, son kullanım tarihiyle. */
  toolUsageDetails?: { toolId: string; count: number; sonKullanim: string | null }[];
  /** Tarih sıralı araç kullanımı: sunucuda işlenen (hak düşer), cihazda işlenen (hak düşmez), yapay zekâ. */
  toolUsageEvents?: AdminToolUsageEvent[];
  creditTransactions: {
    id: string;
    type: string;
    amount: number;
    toolId: string | null;
    createdAt: string;
  }[];
  paymentCheckouts: {
    id: string;
    plan: string;
    status: string;
    priceTry: string;
    paymentCurrency: string;
    createdAt: string;
    completedAt: string | null;
  }[];
  creditPackCheckouts: {
    id: string;
    product: string;
    credits: number;
    finalPriceTry: string;
    paymentCurrency: string;
    status: string;
    createdAt: string;
    completedAt: string | null;
  }[];
  /**
   * Hesap paylaşımı görünürlüğü: son 30 günde kaç farklı cihaz/ağ görüldü.
   * Yalnız BİLGİ amaçlıdır; hiçbir otomatik kısıtlama uygulanmaz.
   */
  paylasim?: {
    pencereGun: number;
    cihazSayisi: number;
    agSayisi: number;
    acikOturum: number;
    risk: "normal" | "izlenmeli" | "yuksek";
    aciklama: string;
  } | null;
  /** Günlük kullanım hakkı özeti (efektif = (özel ?? plan) + bugünkü bonus). */
  usage?: {
    planDailyLimit: number | null;
    customDailyLimit: number | null;
    bonusDailyOperations: number;
    currentDayOperations: number;
    effectiveDailyLimit: number | null;
  } | null;
};

export async function fetchAdminUserDetail(accessToken: string, userId: string): Promise<AdminUserDetail> {
  const r = await adminFetch(accessToken, `/users/${encodeURIComponent(userId)}/detail`);
  if (!r.ok) {
    throw new Error(await r.text());
  }
  return r.json() as Promise<AdminUserDetail>;
}

export async function patchAdminUser(
  accessToken: string,
  userId: string,
  body: Record<string, unknown>,
): Promise<void> {
  const r = await adminFetch(accessToken, `/users/${encodeURIComponent(userId)}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
  if (!r.ok) {
    throw new Error(await r.text());
  }
}

/** Kullanıcıya süreli (geçici) plan tanımlar; N gün sonra önceki planına döner. */
export async function grantAdminTempPlan(
  accessToken: string,
  userId: string,
  plan: "STARTER" | "PLUS" | "PRO" | "BUSINESS",
  days: number,
): Promise<{ plan: string; days: number; basePlan: string; overrideExpiresAt: string }> {
  const r = await adminFetch(accessToken, `/users/${encodeURIComponent(userId)}/temp-plan`, {
    method: "POST",
    body: JSON.stringify({ plan, days }),
  });
  if (!r.ok) {
    throw new Error(await r.text());
  }
  return r.json();
}

/** Business ekip sahibine ek koltuk sayısı tanımlar (verilen sayı mevcudun YERİNE geçer). */
export async function setAdminTeamSeats(
  accessToken: string,
  userId: string,
  extraSeats: number,
): Promise<{ extraSeats: number; totalPeople: number }> {
  const r = await adminFetch(accessToken, `/users/${encodeURIComponent(userId)}/team-seats`, {
    method: "POST",
    body: JSON.stringify({ extraSeats }),
  });
  if (!r.ok) {
    throw new Error(await r.text());
  }
  return r.json();
}

export async function deleteAdminUser(accessToken: string, userId: string, blockEmail: boolean): Promise<void> {
  const q = blockEmail ? "?blockEmail=true" : "";
  const r = await adminFetch(accessToken, `/users/${encodeURIComponent(userId)}${q}`, { method: "DELETE" });
  if (!r.ok) {
    throw new Error(await r.text());
  }
}

export type BlockedEmailRow = { email: string; reason: string | null; createdAt: string };

export async function fetchAdminBlockedEmails(accessToken: string): Promise<BlockedEmailRow[]> {
  const r = await adminFetch(accessToken, "/blocked-emails");
  if (!r.ok) {
    throw new Error(await r.text());
  }
  const j = (await r.json()) as { items: BlockedEmailRow[] };
  return j.items;
}

export async function postAdminBlockedEmail(accessToken: string, body: { email: string; reason?: string }): Promise<void> {
  const r = await adminFetch(accessToken, "/blocked-emails", {
    method: "POST",
    body: JSON.stringify(body),
  });
  if (!r.ok) {
    throw new Error(await r.text());
  }
}

export async function deleteAdminBlockedEmail(accessToken: string, email: string): Promise<void> {
  const q = new URLSearchParams({ email });
  const r = await adminFetch(accessToken, `/blocked-emails?${q}`, { method: "DELETE" });
  if (!r.ok) {
    throw new Error(await r.text());
  }
}

export type AdminPriceRow = { tryGrossMonthly: string; tryGrossYearly: string; usdMonthly: string; usdYearly: string };

/** Fiyat defteri: tüm ücretli planların TL (KDV dahil) + USD fiyatı ve ek koltuk. */
export async function putAdminPlanPricing(
  accessToken: string,
  prices: {
    plans?: Partial<Record<"STARTER" | "PLUS" | "PRO" | "BUSINESS", Partial<AdminPriceRow>>>;
    extraSeat?: Partial<{ tryGrossMonthly: string; usdMonthly: string }>;
  },
): Promise<void> {
  const r = await adminFetch(accessToken, "/plans/pricing", {
    method: "PUT",
    body: JSON.stringify(prices),
  });
  if (!r.ok) {
    throw new Error(await r.text());
  }
}

export type AdminLimitRow = {
  dailyOperationLimit: number | null;
  monthlyOperationLimit: number;
  fileSizeLimitMB: number;
  batchLimit: number;
  aiMonthlyCredits: number;
};

/** Plan başına sunucu işlemi / dosya boyutu / toplu işlem / yapay zekâ limitlerini kaydeder (gönderilmeyen plan korunur). */
export async function putAdminPlanLimits(
  accessToken: string,
  limits: Partial<Record<"FREE" | "STARTER" | "PLUS" | "PRO" | "BUSINESS", Partial<AdminLimitRow>>>,
): Promise<void> {
  const r = await adminFetch(accessToken, "/plans/limits", {
    method: "PUT",
    body: JSON.stringify({ limits }),
  });
  if (!r.ok) {
    throw new Error(await r.text());
  }
}

/** Plan merdiveni defterini (dosya sayısı, sayfa, süre, deneme araçları…) kaydeder; yalnız gönderilen alanlar değişir. */
export async function putAdminTierBook(accessToken: string, tierBook: Record<string, unknown>): Promise<void> {
  const r = await adminFetch(accessToken, "/plans/tiers", { method: "PUT", body: JSON.stringify({ tierBook }) });
  if (!r.ok) {
    throw new Error(await r.text());
  }
}

export async function createAdminUser(
  accessToken: string,
  body: {
    email: string;
    password: string;
    firstName?: string;
    lastName?: string;
    plan?: string;
    skipEmailVerification?: boolean;
  },
): Promise<void> {
  const r = await adminFetch(accessToken, "/users", {
    method: "POST",
    body: JSON.stringify(body),
  });
  if (!r.ok) {
    throw new Error(await r.text());
  }
}

export async function fetchAdminSettings(accessToken: string): Promise<Record<string, unknown>> {
  const r = await adminFetch(accessToken, "/settings");
  if (!r.ok) {
    throw new Error(await r.text());
  }
  const j = (await r.json()) as { settings: Record<string, unknown> };
  return j.settings;
}

export async function putAdminSettingsPatches(accessToken: string, patches: Record<string, unknown>): Promise<void> {
  const r = await adminFetch(accessToken, "/settings", {
    method: "PUT",
    body: JSON.stringify({ patches }),
  });
  if (!r.ok) {
    throw new Error(await r.text());
  }
}

export async function fetchAdminCms(accessToken: string): Promise<Record<string, unknown>> {
  const r = await adminFetch(accessToken, "/cms");
  if (!r.ok) {
    throw new Error(await r.text());
  }
  const j = (await r.json()) as { content: Record<string, unknown> };
  return j.content;
}

export async function putAdminCms(accessToken: string, content: unknown): Promise<void> {
  const r = await adminFetch(accessToken, "/cms", {
    method: "PUT",
    body: JSON.stringify({ content }),
  });
  if (!r.ok) {
    throw new Error(await r.text());
  }
}

export async function fetchAdminPlans(accessToken: string): Promise<unknown> {
  const r = await adminFetch(accessToken, "/plans");
  if (!r.ok) {
    throw new Error(await r.text());
  }
  return r.json();
}

export async function putAdminPackagesMarketing(accessToken: string, marketing: unknown): Promise<void> {
  const r = await adminFetch(accessToken, "/packages/marketing", {
    method: "PUT",
    body: JSON.stringify({ marketing }),
  });
  if (!r.ok) {
    throw new Error(await r.text());
  }
}

export async function fetchAdminTOOLS(accessToken: string): Promise<unknown> {
  const r = await adminFetch(accessToken, "/TOOLS");
  if (!r.ok) {
    throw new Error(await r.text());
  }
  return r.json();
}

export async function putAdminTOOLSConfig(accessToken: string, config: unknown): Promise<void> {
  const r = await adminFetch(accessToken, "/TOOLS/config", {
    method: "PUT",
    body: JSON.stringify({ config }),
  });
  if (!r.ok) {
    throw new Error(await r.text());
  }
}

export async function fetchAdminUsageSeries(accessToken: string, days: number): Promise<{ series: { date: string; totalOperations: number }[] }> {
  const r = await adminFetch(accessToken, `/reports/usage-series?days=${days}`);
  if (!r.ok) {
    throw new Error(await r.text());
  }
  return r.json() as Promise<{ series: { date: string; totalOperations: number }[] }>;
}

export function buildAdminUsageExportUrl(from: string, to: string): string {
  const base = getSaasApiBase();
  const q = new URLSearchParams({ from, to }).toString();
  return `${base}/api/admin/reports/usage-export?${q}`;
}

export async function putAdminPlansOverride(accessToken: string, override: unknown): Promise<void> {
  const r = await adminFetch(accessToken, "/plans/override", {
    method: "PUT",
    body: JSON.stringify({ override }),
  });
  if (!r.ok) {
    throw new Error(await r.text());
  }
}

export type AdminMediaItem = {
  id: string;
  storageKey: string;
  originalName: string;
  mimeType: string;
  byteSize: number;
  createdAt: string;
  url: string;
};

export async function fetchAdminMediaList(accessToken: string): Promise<{ items: AdminMediaItem[] }> {
  const r = await adminFetch(accessToken, "/media");
  if (!r.ok) {
    throw new Error(await r.text());
  }
  return r.json() as Promise<{ items: AdminMediaItem[] }>;
}

export async function uploadAdminMedia(accessToken: string, file: File): Promise<AdminMediaItem> {
  const token = readLatestAccessToken(accessToken);
  const fd = new FormData();
  fd.set("file", file);
  let r: Response;
  try {
    r = await saasAuthorizedFetch(token, (t) =>
      fetch(`${getSaasApiBase()}/api/admin/media`, {
        method: "POST",
        headers: { Authorization: `Bearer ${t}` },
        body: fd,
        credentials: "include",
      }),
    );
  } catch (e) {
    emitAdminToast({ type: "error", message: e instanceof Error ? e.message : "Ağ hatası" });
    throw e;
  }
  if (!r.ok) {
    const text = await r.text();
    const detail = readAdminErrorMessage(text);
    emitAdminToast({ type: "error", message: detail ? `İşlem başarısız: ${detail}` : "Yükleme başarısız" });
    throw new Error(text);
  }
  emitAdminToast({ type: "success", message: "Yüklendi" });
  return r.json() as Promise<AdminMediaItem>;
}

export type AdminControlMeta = {
  featureFlagCatalog: readonly { key: string; label: string; description: string }[];
  betaFlagCatalog: readonly { key: string; label: string; description: string }[];
  /** Tek tek açılıp kapatılabilen yapay zekâ araçları. */
  aiToolCatalog?: readonly { id: string; label: string; description: string; defaultOpen: boolean }[];
  resettableScopes: readonly string[];
};

export async function fetchAdminControlMeta(accessToken: string): Promise<AdminControlMeta> {
  const r = await adminFetch(accessToken, "/control/meta");
  if (!r.ok) {
    throw new Error(await r.text());
  }
  return r.json() as Promise<AdminControlMeta>;
}

export type AdminAuditRow = {
  id: string;
  createdAt: string;
  userId: string | null;
  userEmail: string;
  action: string;
  targetKey: string | null;
  summary: string;
  meta: unknown;
};

export async function fetchAdminAuditLog(accessToken: string, limit = 120): Promise<{ items: AdminAuditRow[] }> {
  const r = await adminFetch(accessToken, `/audit-log?limit=${limit}`);
  if (!r.ok) {
    throw new Error(await r.text());
  }
  return r.json() as Promise<{ items: AdminAuditRow[] }>;
}

export type AdminRevisionRow = {
  id: string;
  createdAt: string;
  scope: string;
  userEmail: string;
  summary: string | null;
};

export async function fetchAdminRevisions(
  accessToken: string,
  scope: string,
  limit = 40,
): Promise<{ items: AdminRevisionRow[] }> {
  const q = new URLSearchParams({ scope, limit: String(limit) });
  const r = await adminFetch(accessToken, `/revisions?${q}`);
  if (!r.ok) {
    throw new Error(await r.text());
  }
  return r.json() as Promise<{ items: AdminRevisionRow[] }>;
}

export async function postAdminRollbackRevision(accessToken: string, revisionId: string): Promise<{ ok: boolean; scope: string }> {
  const r = await adminFetch(accessToken, "/revisions/rollback", {
    method: "POST",
    body: JSON.stringify({ revisionId }),
  });
  if (!r.ok) {
    throw new Error(await r.text());
  }
  return r.json() as Promise<{ ok: boolean; scope: string }>;
}

export async function postAdminSystemReset(accessToken: string, scopes: string[]): Promise<{ ok: boolean; scopes: string[] }> {
  const r = await adminFetch(accessToken, "/system/reset", {
    method: "POST",
    body: JSON.stringify({ scopes, confirm: "RESET" as const }),
  });
  if (!r.ok) {
    throw new Error(await r.text());
  }
  return r.json() as Promise<{ ok: boolean; scopes: string[] }>;
}

export type ToolRegistryRow = {
  id: string;
  toolId: string;
  strategy: string;
  creditCost: number;
  isVisible: boolean;
  isMaintenanceMode: boolean;
  updatedAt: string;
};

export async function fetchAdminToolRegistry(accessToken: string): Promise<ToolRegistryRow[]> {
  const r = await adminFetch(accessToken, "/tool-registry");
  if (!r.ok) {
    throw new Error(await r.text());
  }
  const j = (await r.json()) as { items: ToolRegistryRow[] };
  return j.items;
}

export async function putAdminToolRegistry(
  accessToken: string,
  toolId: string,
  body: { cost?: number; isVisible?: boolean; isMaintenanceMode?: boolean },
): Promise<ToolRegistryRow> {
  const r = await adminFetch(accessToken, `/tool-registry/${encodeURIComponent(toolId)}`, {
    method: "PUT",
    body: JSON.stringify(body),
  });
  if (!r.ok) {
    throw new Error(await r.text());
  }
  return r.json() as Promise<ToolRegistryRow>;
}

export type AppSettingsPayload = {
  id: number;
  siteName: string;
  logoUrl: string | null;
  /** Admin tek-tık bakım modu (DB). Public runtime bunu okur — redeploy gerekmez. */
  globalMaintenanceMode: boolean;
  /** `MAINTENANCE_MODE` env acil override'ı açıksa true; bu kapatılsa bile site bakımda kalır. */
  maintenanceForcedByEnv?: boolean;
  seoTitle: string | null;
  seoDescription: string | null;
  seoKeywords: string | null;
  updatedAt: string;
};

export async function fetchAdminAppSettings(accessToken: string): Promise<AppSettingsPayload> {
  const r = await adminFetch(accessToken, "/app-settings");
  if (!r.ok) {
    throw new Error(await r.text());
  }
  return r.json() as Promise<AppSettingsPayload>;
}

export async function putAdminAppSettings(
  accessToken: string,
  body: Partial<{
    siteName: string;
    logoUrl: string | null;
    globalMaintenanceMode: boolean;
    seoTitle: string | null;
    seoDescription: string | null;
    seoKeywords: string | null;
  }>,
): Promise<AppSettingsPayload> {
  const r = await adminFetch(accessToken, "/app-settings", {
    method: "PUT",
    body: JSON.stringify(body),
  });
  if (!r.ok) {
    throw new Error(await r.text());
  }
  return r.json() as Promise<AppSettingsPayload>;
}

/** Kullanıcıya YALNIZCA BUGÜN için +N işlem hakkı verir (günlük limit üstüne bonus). */
export async function postAdminGrantBonusOpsToday(
  accessToken: string,
  userId: string,
  amount: number,
  reason: string,
): Promise<{
  ok: boolean;
  bonusBefore: number;
  bonusAfter: number;
  usedToday: number;
  effectiveDailyLimit: number | null;
}> {
  const r = await adminFetch(accessToken, "/usage/grant-today", {
    method: "POST",
    body: JSON.stringify({ userId, amount, reason }),
  });
  if (!r.ok) {
    throw new Error(await r.text());
  }
  return r.json();
}

/** Kullanıcıya özel KALICI günlük limit atar; `dailyLimit: null` → özel limiti kaldırır. */
export async function postAdminSetCustomDailyLimit(
  accessToken: string,
  userId: string,
  dailyLimit: number | null,
  reason: string,
): Promise<{
  ok: boolean;
  customDailyLimit: number | null;
  planDailyLimit: number | null;
  effectiveDailyLimit: number | null;
  usedToday: number;
}> {
  const r = await adminFetch(accessToken, "/usage/custom-daily-limit", {
    method: "POST",
    body: JSON.stringify({ userId, dailyLimit, reason }),
  });
  if (!r.ok) {
    throw new Error(await r.text());
  }
  return r.json();
}

export async function postAdminAdjustCredits(
  accessToken: string,
  userId: string,
  amount: number,
  reason: string,
): Promise<{
  ok: boolean;
  creditsBefore: number;
  creditsAfter: number;
  transactionId: string | null;
}> {
  const r = await adminFetch(accessToken, "/credits/adjust", {
    method: "POST",
    body: JSON.stringify({ userId, amount, reason }),
  });
  if (!r.ok) {
    throw new Error(await r.text());
  }
  return r.json() as Promise<{
    ok: boolean;
    creditsBefore: number;
    creditsAfter: number;
    transactionId: string | null;
  }>;
}

export type EmailAutomationConfig = {
  welcomeEnabled: boolean;
  lifecycleEnabled: boolean;
  upgradeCtaUrl: string;
  winbackCouponCode: string;
  planUpsellEnabled: boolean;
  paidWinbackEnabled: boolean;
  reengageEnabled: boolean;
};

export async function fetchAdminMarketing(
  accessToken: string,
): Promise<{ automation: EmailAutomationConfig }> {
  const r = await adminFetch(accessToken, "/marketing");
  if (!r.ok) {
    throw new Error(await r.text());
  }
  return r.json() as Promise<{ automation: EmailAutomationConfig }>;
}

export async function putAdminEmailAutomation(
  accessToken: string,
  body: Partial<EmailAutomationConfig>,
): Promise<{ ok: boolean; automation: EmailAutomationConfig }> {
  const r = await adminFetch(accessToken, "/marketing/automation", { method: "PUT", body: JSON.stringify(body) });
  if (!r.ok) {
    throw new Error(await r.text());
  }
  return r.json() as Promise<{ ok: boolean; automation: EmailAutomationConfig }>;
}

export async function postAdminMarketingBroadcast(
  accessToken: string,
  body: { subject: string; html: string; batchSize?: number },
): Promise<{ ok: boolean; sent: number; failedCount: number; skippedNoConsent?: number; failedSample: string[] }> {
  const r = await adminFetch(accessToken, "/marketing/broadcast", { method: "POST", body: JSON.stringify(body) });
  if (!r.ok) {
    throw new Error(await r.text());
  }
  return r.json() as Promise<{ ok: boolean; sent: number; failedCount: number; skippedNoConsent?: number; failedSample: string[] }>;
}

export type AdminCouponRow = {
  id: string;
  code: string;
  discountPercent: number;
  isActive: boolean;
  usageLimitPerUser: number;
  /** Toplam kontenjan (tüm kullanıcılar); null = sınırsız. */
  usageLimitTotal?: number | null;
  expiresAt?: string | null;
  totalUses: number;
  createdAt: string;
};

export async function fetchAdminCoupons(accessToken: string): Promise<{ items: AdminCouponRow[] }> {
  const r = await adminFetch(accessToken, "/coupons");
  if (!r.ok) {
    throw new Error(await r.text());
  }
  return r.json() as Promise<{ items: AdminCouponRow[] }>;
}

export async function postAdminCoupon(
  accessToken: string,
  body: {
    code: string;
    discountPercent: number;
    isActive?: boolean;
    usageLimitPerUser?: number;
    usageLimitTotal?: number | null;
    expiresAt?: string | null;
  },
): Promise<AdminCouponRow> {
  const r = await adminFetch(accessToken, "/coupons", { method: "POST", body: JSON.stringify(body) });
  if (!r.ok) {
    throw new Error(await r.text());
  }
  return r.json() as Promise<AdminCouponRow>;
}

export async function patchAdminCoupon(
  accessToken: string,
  id: string,
  body: Partial<Pick<AdminCouponRow, "isActive" | "discountPercent" | "usageLimitPerUser" | "usageLimitTotal" | "expiresAt">>,
): Promise<AdminCouponRow> {
  const r = await adminFetch(accessToken, `/coupons/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
  if (!r.ok) {
    throw new Error(await r.text());
  }
  return r.json() as Promise<AdminCouponRow>;
}

// ─── Pazarlama e-posta kampanyaları ──────────────────────────────────────────
export type AdminCampaignRow = {
  id: string;
  name: string;
  enabled: boolean;
  triggerDays: number;
  subjectTr: string; subjectEn: string;
  eyebrowTr: string; eyebrowEn: string;
  titleTr: string; titleEn: string;
  introTr: string; introEn: string;
  bodyTr: string; bodyEn: string;
  ctaLabelTr: string; ctaLabelEn: string;
  ctaUrl: string;
  couponCode: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AdminCampaignInput = Omit<AdminCampaignRow, "id" | "createdAt" | "updatedAt">;

export async function fetchAdminCampaigns(accessToken: string): Promise<{ items: AdminCampaignRow[] }> {
  const r = await adminFetch(accessToken, "/email-campaigns");
  if (!r.ok) throw new Error(await r.text());
  return r.json() as Promise<{ items: AdminCampaignRow[] }>;
}

export async function createAdminCampaign(accessToken: string, body: Partial<AdminCampaignInput>): Promise<AdminCampaignRow> {
  const r = await adminFetch(accessToken, "/email-campaigns", { method: "POST", body: JSON.stringify(body) });
  if (!r.ok) throw new Error(await r.text());
  return r.json() as Promise<AdminCampaignRow>;
}

export async function updateAdminCampaign(accessToken: string, id: string, body: Partial<AdminCampaignInput>): Promise<AdminCampaignRow> {
  const r = await adminFetch(accessToken, `/email-campaigns/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(body) });
  if (!r.ok) throw new Error(await r.text());
  return r.json() as Promise<AdminCampaignRow>;
}

export async function deleteAdminCampaign(accessToken: string, id: string): Promise<void> {
  const r = await adminFetch(accessToken, `/email-campaigns/${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!r.ok) throw new Error(await r.text());
}

export async function testAdminCampaign(accessToken: string, id: string, locale: "tr" | "en"): Promise<{ sentTo: string }> {
  const r = await adminFetch(accessToken, `/email-campaigns/${encodeURIComponent(id)}/test`, { method: "POST", body: JSON.stringify({ locale }) });
  if (!r.ok) throw new Error(await r.text());
  return r.json() as Promise<{ sentTo: string }>;
}

export type AdminDownloadLogRow = {
  id: string;
  userId: string;
  userEmail: string;
  resultId: string | null;
  toolId: string;
  clientIp: string | null;
  userAgent: string | null;
  status: "PENDING" | "SUCCESS" | "FAILED";
  ackedAt: string | null;
  createdAt: string;
};

export async function fetchAdminDownloadLogs(accessToken: string, limit = 200): Promise<{ items: AdminDownloadLogRow[] }> {
  const r = await adminFetch(accessToken, `/download-logs?limit=${encodeURIComponent(String(limit))}`);
  if (!r.ok) {
    throw new Error(await r.text());
  }
  return r.json() as Promise<{ items: AdminDownloadLogRow[] }>;
}

// ─── Sözleşme Denetçisi: kayıt defteri, delil çıktısı, PDF doğrulama ───────────
export type AdminContractReviewRow = {
  id: string;
  userId: string;
  userEmail: string;
  mode: "quick" | "full";
  units: number;
  chargeSource: string;
  status: "RUNNING" | "DONE" | "FAILED";
  failReason: string | null;
  refundedAt: string | null;
  consentVersion: string;
  consentAt: string;
  clientIp: string | null;
  createdAt: string;
  finishedAt: string | null;
  downloads: Array<{ kind: string; at: string }>;
};

export async function fetchAdminContractReviews(accessToken: string, limit = 100): Promise<{ total: number; items: AdminContractReviewRow[] }> {
  const r = await adminFetch(accessToken, `/contract-reviews?limit=${encodeURIComponent(String(limit))}`);
  if (!r.ok) throw new Error(await r.text());
  return r.json() as Promise<{ total: number; items: AdminContractReviewRow[] }>;
}

export async function downloadAdminContractReviewProof(accessToken: string, id: string): Promise<void> {
  const r = await adminFetch(accessToken, `/contract-reviews/${encodeURIComponent(id)}/proof`);
  if (!r.ok) throw new Error(await r.text());
  const url = URL.createObjectURL(await r.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = `sozlesme-denetcisi-kayit-${id}.txt`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export type AdminContractVerifyResult = {
  verified: boolean;
  found: boolean;
  reason?: string;
  checks?: Array<{ name: string; ok: boolean }>;
  log?: {
    id: string;
    userEmail: string;
    mode: string;
    units: number;
    createdAt: string;
    consentAt: string;
    status: string;
    refundedAt: string | null;
    downloads: Array<{ kind: string; at: string }>;
  } | null;
  issuedAt?: string;
  original?: {
    headline: string | null;
    riskLevel: string | null;
    summary: string | null;
    findings: Array<{ severity: string; title: string; clause: string; page: number | null }>;
  };
  note?: string;
};

/** Kullanıcının elindeki PDF'i yükler; dosyaya gömülü imzalı kaydı sınar. */
export async function verifyAdminContractReviewPdf(accessToken: string, file: File): Promise<AdminContractVerifyResult> {
  const r = await adminFetch(accessToken, "/contract-reviews/verify", {
    method: "POST",
    body: await file.arrayBuffer(),
    headers: { "Content-Type": "application/pdf" },
  });
  if (!r.ok) throw new Error(await r.text());
  return r.json() as Promise<AdminContractVerifyResult>;
}

export async function downloadAdminDownloadLogProof(accessToken: string, id: string): Promise<void> {
  const r = await adminFetch(accessToken, `/download-logs/${encodeURIComponent(id)}/proof`);
  if (!r.ok) {
    throw new Error(await r.text());
  }
  const blob = await r.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `download-proof-${id}.txt`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function adminResetUserRateLimit(
  accessToken: string,
  userId: string,
): Promise<{
  success: boolean;
  message: string;
  note?: string;
  helpText?: string;
}> {
  const r = await adminFetch(accessToken, `/rate-limit/reset/${userId}`, {
    method: "POST",
  });
  if (!r.ok) {
    const err = await r.json().catch(() => ({ message: "Failed to reset rate limit" }));
    throw new Error(err.message ?? "Failed to reset rate limit");
  }
  return r.json();
}

// ─── Sosyal medya otomasyonu ─────────────────────────────────────────────────

export type SocialPlatformId = "X" | "LINKEDIN" | "FACEBOOK" | "INSTAGRAM" | "PINTEREST" | "YOUTUBE" | "TIKTOK";

export type SocialConfig = {
  enabled: boolean;
  hour: number;
  minute: number;
  timeZone: string;
  recycleOldPosts: boolean;
  /** Paylaşım temposu: her gün / gün aşırı / haftada üç. */
  cadence: "daily" | "alternate" | "thrice";
  /** Gönderiler yayın saatinden kaç dakika önce hazırlanıp panelde görünsün. */
  prepareLeadMinutes: number;
  /** Türkçe üstte, İngilizce altta çift dilli gönderi. */
  bilingual: boolean;
  /** Çift dil sığmayan ağlarda (X) kullanılacak dil — varsayılan Türkçe. */
  singleLang: "tr" | "en";
  /** Etiketler için canlı internet araştırması (ücretli). */
  researchKeywords: boolean;
  /** Reels videoları onaysız, saati gelince kendiliğinden yayınlansın (varsayılan: onaylı). */
  reelsAutoPublish: boolean;
  /** Araç tanıtım videosu kaç günde bir sıraya katılsın (0 = kapalı). */
  toolReelEveryDays: number;
  /** TikTok videoları herkese açık mı? Kapalıyken (varsayılan) her zaman “yalnız ben”. */
  tiktokPublic: boolean;
  /** TikTok’ta “kendi markamızı tanıtıyor” işareti. */
  tiktokBrandOrganic: boolean;
  /** TikTok araç videoları onay beklemeden doğrudan paylaşılsın mı? Kapalıyken taslak olarak bekler. */
  tiktokAutoPublish: boolean;
  /** Pinterest video pinleri için aynısı (Pinterest hesabı onaylanınca açılır). */
  pinterestAutoPublish: boolean;
  /** Pinterest istekleri kum havuzuna mı gitsin? Trial’da açık, Standard onayında kapatılır. */
  pinterestSandbox: boolean;
};

export type SocialAccountRow = {
  platform: SocialPlatformId;
  label: string;
  connected: boolean;
  enabled: boolean;
  displayName: string;
  filledFields: string[];
  tokenExpiresAt: string | null;
  lastError: string | null;
  updatedAt: string | null;
};

export type SocialPlatformSpec = {
  platform: SocialPlatformId;
  label: string;
  maxChars: number;
  imageRequired: boolean;
  imageFormat: "wide" | "square" | "tall";
  fields: { key: string; label: string; help: string }[];
};

export type SocialPostRow = {
  id: string;
  platform: SocialPlatformId;
  title: string;
  linkUrl: string;
  body: string;
  imageUrl: string | null;
  status: "DRAFT" | "QUEUED" | "PUBLISHING" | "PUBLISHED" | "FAILED" | "SKIPPED" | "MANUAL";
  scheduledAt: string;
  publishedAt: string | null;
  externalUrl: string | null;
  attempts: number;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
  /** Pinterest: seçilen pano anahtarı ve nedeni ("araç eşleştirmesi: compress"). Diğer ağlarda boş. */
  boardKey?: string | null;
  boardReason?: string | null;
  /**
   * Kaydırmalı (carousel) gönderinin slaytları — Instagram'da gerçekte gidecek/giden hâl.
   * Boşsa tek görsel (ya da video) paylaşılır.
   */
  carouselSlides?: string[];
};

export type SocialStats = {
  draft: number;
  /** Hesabı bağlı olmayan ağlar için hazırlanmış, elle paylaşılacak gönderiler. */
  manual: number;
  queued: number;
  published: number;
  failed: number;
  lastPublishedAt: string | null;
};

export type SocialOverview = {
  config: SocialConfig;
  accounts: SocialAccountRow[];
  platforms: SocialPlatformSpec[];
  stats: SocialStats;
  /** Bir sonraki otomatik paylaşım anı (ISO) — otomasyon kapalıysa null. */
  nextRunAt: string | null;
  /** Gönderilerin panelde görüneceği an (ISO) — düzeltme penceresinin başı. */
  nextPrepareAt: string | null;
  feedUrl: string;
  /**
   * Anahtar kelimelerin beslendiği kaynaklar. Eksik ayar otomasyonu DURDURMAZ,
   * sessizce zayıflatır — bu yüzden panelde görünür olmalı.
   */
  keywordSources: {
    suggest: boolean;
    gsc: boolean;
    /** Search Console mülk kimliği; www'lu/www'suz karışıklığı burada görülür. */
    gscSite: string | null;
    research: boolean;
  };
};

export async function fetchSocialOverview(accessToken: string): Promise<SocialOverview> {
  const r = await adminFetch(accessToken, "/social/overview");
  if (!r.ok) throw new Error(await r.text());
  return r.json() as Promise<SocialOverview>;
}

export async function saveSocialConfig(
  accessToken: string,
  patch: Partial<SocialConfig>,
): Promise<{ config: SocialConfig }> {
  const r = await adminFetch(accessToken, "/social/config", { method: "PUT", body: JSON.stringify(patch) });
  if (!r.ok) throw new Error(await r.text());
  return r.json() as Promise<{ config: SocialConfig }>;
}

export async function saveSocialAccount(
  accessToken: string,
  body: { platform: SocialPlatformId; displayName?: string; enabled?: boolean; secrets: Record<string, string> },
): Promise<{ accounts: SocialAccountRow[] }> {
  const r = await adminFetch(accessToken, "/social/accounts", { method: "PUT", body: JSON.stringify(body) });
  if (!r.ok) throw new Error(await r.text());
  return r.json() as Promise<{ accounts: SocialAccountRow[] }>;
}

export async function disconnectSocialAccount(
  accessToken: string,
  platform: SocialPlatformId,
): Promise<{ accounts: SocialAccountRow[] }> {
  const r = await adminFetch(accessToken, `/social/accounts/${platform}`, { method: "DELETE" });
  if (!r.ok) throw new Error(await r.text());
  return r.json() as Promise<{ accounts: SocialAccountRow[] }>;
}

/** Kayıtlı anahtarları ağa sorar — "bağlı" rozeti yalnızca alanların dolu olduğunu söyler. */
export async function testSocialAccount(
  accessToken: string,
  platform: SocialPlatformId,
): Promise<{ ok: boolean; message: string; accounts: SocialAccountRow[] }> {
  const r = await adminFetch(accessToken, `/social/accounts/${platform}/test`, { method: "POST" });
  if (!r.ok) throw new Error(await r.text());
  return r.json() as Promise<{ ok: boolean; message: string; accounts: SocialAccountRow[] }>;
}

/** Sunucunun JSON hata gövdesinden okunur mesajı çıkarır. */
async function errorMessageOf(r: Response, fallback: string): Promise<string> {
  const text = await r.text();
  try {
    const parsed = JSON.parse(text) as { message?: string; error?: string };
    return parsed.message ?? parsed.error ?? fallback;
  } catch {
    return text || fallback;
  }
}

export type TiktokCreator = {
  nickname: string;
  avatarUrl: string;
  privacyOptions: string[];
  commentDisabled: boolean;
  duetDisabled: boolean;
  stitchDisabled: boolean;
  maxVideoSeconds: number;
};

/** Paylaşım ekranı için: bağlı TikTok hesabı + TikTok’un izin verdiği gizlilik seçenekleri. */
export async function fetchTiktokCreator(
  accessToken: string,
): Promise<{ creator: TiktokCreator; brandOrganic: boolean; publicAllowed: boolean }> {
  const r = await adminFetch(accessToken, "/social/tiktok/creator");
  if (!r.ok) throw new Error(await errorMessageOf(r, "TikTok hesabı okunamadı."));
  return r.json() as Promise<{ creator: TiktokCreator; brandOrganic: boolean; publicAllowed: boolean }>;
}

export type TiktokShareBody = {
  videoUrl: string;
  title: string;
  privacy: string;
  brandOrganic: boolean;
  brandContent?: boolean;
  allowComment: boolean;
  allowDuet: boolean;
  allowStitch: boolean;
};

/** Videoyu kullanıcının seçtikleriyle TikTok’a gönderir (yüklenip işlenene kadar ~1 dk sürebilir). */
export async function shareToTiktok(
  accessToken: string,
  body: TiktokShareBody,
): Promise<{ publishId: string; postId: string | null; status: string; privacy: string; warning: string | null }> {
  const r = await adminFetch(accessToken, "/social/tiktok/share", { method: "POST", body: JSON.stringify(body) });
  if (!r.ok) throw new Error(await errorMessageOf(r, "TikTok paylaşımı başarısız."));
  return r.json() as Promise<{ publishId: string; postId: string | null; status: string; privacy: string; warning: string | null }>;
}

/** Paylaşılan videonun TikTok'taki işlenme durumu (PUBLISH_COMPLETE / FAILED / işleniyor). */
export async function fetchTiktokPublishStatus(
  accessToken: string,
  publishId: string,
): Promise<{ status: string; postId: string | null; reason: string; message: string | null }> {
  const r = await adminFetch(accessToken, `/social/tiktok/status?publishId=${encodeURIComponent(publishId)}`);
  if (!r.ok) throw new Error(await errorMessageOf(r, "TikTok durumu okunamadı."));
  return r.json() as Promise<{ status: string; postId: string | null; reason: string; message: string | null }>;
}

/** TikTok geliştirici sayfasına yazılacak geri dönüş adresi (sunucunun gerçekten kullandığı). */
export async function fetchTiktokRedirectUri(accessToken: string): Promise<string> {
  const r = await adminFetch(accessToken, "/social/tiktok/redirect-uri");
  if (!r.ok) throw new Error(await r.text());
  return ((await r.json()) as { redirectUri: string }).redirectUri;
}

/** "TikTok ile bağlan": TikTok izin ekranının adresini verir (Client Key kayıtlı olmalı). */
export async function fetchTiktokConnectUrl(accessToken: string): Promise<string> {
  const r = await adminFetch(accessToken, "/social/tiktok/connect");
  if (!r.ok) {
    let message = "TikTok bağlantısı başlatılamadı.";
    try {
      message = ((await r.json()) as { message?: string; error?: string }).message ?? message;
    } catch {
      /* yanıt JSON değil */
    }
    throw new Error(message);
  }
  return ((await r.json()) as { url: string }).url;
}

async function jsonOrThrow<T>(r: Response, fallback: string): Promise<T> {
  if (!r.ok) throw new Error(await errorMessageOf(r, fallback));
  return (await r.json()) as T;
}

/** Pinterest geliştirici sayfasına yazılacak geri dönüş adresi. */
export async function fetchPinterestRedirectUri(accessToken: string): Promise<string> {
  const r = await adminFetch(accessToken, "/social/pinterest/redirect-uri");
  return (await jsonOrThrow<{ redirectUri: string }>(r, "Adres okunamadı.")).redirectUri;
}

/** "Pinterest ile bağlan": izin ekranı adresi (App ID kayıtlı olmalı). */
export async function fetchPinterestConnectUrl(accessToken: string): Promise<string> {
  const r = await adminFetch(accessToken, "/social/pinterest/connect");
  return (await jsonOrThrow<{ url: string }>(r, "Pinterest bağlantısı başlatılamadı.")).url;
}

export type PinterestBoard = { id: string; name: string; privacy: string };
export type PinterestOverview = {
  username: string;
  boards: PinterestBoard[];
  boardId: string;
  sandbox: boolean;
  /** Kum havuzu kutusu değişti (ya da eski kayıt): anahtar yeni ortamda geçmez, yeniden bağlanılmalı. */
  needsReconnect: boolean;
};

export async function fetchPinterestOverview(accessToken: string): Promise<PinterestOverview> {
  const r = await adminFetch(accessToken, "/social/pinterest/overview");
  return jsonOrThrow<PinterestOverview>(r, "Pinterest hesabı okunamadı.");
}

export async function selectPinterestBoard(accessToken: string, boardId: string): Promise<void> {
  const r = await adminFetch(accessToken, "/social/pinterest/board", { method: "PUT", body: JSON.stringify({ boardId }) });
  await jsonOrThrow<{ ok: boolean }>(r, "Pano seçilemedi.");
}

export async function createPinterestBoard(accessToken: string, name: string): Promise<PinterestBoard> {
  const r = await adminFetch(accessToken, "/social/pinterest/boards", { method: "POST", body: JSON.stringify({ name }) });
  return (await jsonOrThrow<{ board: PinterestBoard }>(r, "Pano oluşturulamadı.")).board;
}

export type PinterestPinBody = {
  /** Görsel pin için görsel; video pinde verilmez. */
  imageUrl?: string;
  /** Video pin: araç videosunun adresi (yalnız kendi sunucumuz). */
  videoUrl?: string;
  /** Video pinin kapağı için araç kimliği. */
  toolId?: string;
  title: string;
  description: string;
  link: string;
  altText?: string;
  /** Bağlantının kampanya adı: araç sayfası ("arac") ya da blog ("blog"). */
  kind?: "arac" | "blog";
  /** Elle seçilen pano anahtarı; yoksa araçtan/başlıktan otomatik seçilir. */
  boardKey?: string;
};

export type PinterestKeywords = { main: string; extra: string[] };
export type PinterestToolKeywords = { id: string; title: string; saved: PinterestKeywords | null; suggested: PinterestKeywords | null };
export type PinterestBoardChoice = { key: string; name: string; reason: string };
export type PinterestPreview = { title: string; description: string; altText: string; link: string; board: PinterestBoardChoice };

export type PinterestBoardRow = {
  key: string;
  name: string;
  description: string;
  boardId: string | null;
  source: "kayıtlı" | "adla bulundu" | "eksik";
};
export type PinterestBoardSetup = {
  sandbox: boolean;
  /** Eşleşme başka ortamda yapılmış (kutu değişti): yeniden eşleştirilmeli. */
  envMismatch: boolean;
  rows: PinterestBoardRow[];
  missingCount: number;
  /** Yalnız "eşleştir" yanıtında: bu çağrıda oluşturulan pano anahtarları. */
  created?: string[];
};
export type PinterestBoardRules = {
  boards: Record<string, { name: string; description: string }>;
  defaultBoard: string;
  tools: { slug: string; board: string }[];
  categoryRules: { board: string; terms: string[] }[];
  keywordRules: { board: string; terms: string[] }[];
};

export async function fetchPinterestBoardSetup(accessToken: string): Promise<PinterestBoardSetup> {
  const r = await adminFetch(accessToken, "/social/pinterest/board-setup");
  return jsonOrThrow<PinterestBoardSetup>(r, "Pano durumu okunamadı.");
}

/** `createMissing: false` yalnız adla bulunan panoları bağlar; `true` eksikleri de herkese açık oluşturur. */
export async function syncPinterestBoards(accessToken: string, createMissing: boolean): Promise<PinterestBoardSetup> {
  const r = await adminFetch(accessToken, "/social/pinterest/board-setup/sync", { method: "POST", body: JSON.stringify({ createMissing }) });
  return jsonOrThrow<PinterestBoardSetup>(r, "Panolar eşleştirilemedi.");
}

export async function setPinterestBoardMap(accessToken: string, key: string, boardId: string): Promise<void> {
  const r = await adminFetch(accessToken, "/social/pinterest/board-map", { method: "PUT", body: JSON.stringify({ key, boardId }) });
  await jsonOrThrow<{ ok: boolean }>(r, "Pano değiştirilemedi.");
}

export type MissingReelCover = { id: string; title: string; hasVideo: boolean; file: string };

/** Kapak dosyası (reel-covers/<araç>.jpg) sitede bulunamayan araçlar. */
export async function fetchMissingReelCovers(accessToken: string): Promise<{ missing: MissingReelCover[]; checked: number }> {
  const r = await adminFetch(accessToken, "/social/pinterest/missing-covers");
  return jsonOrThrow<{ missing: MissingReelCover[]; checked: number }>(r, "Kapak durumu okunamadı.");
}

export async function fetchPinterestBoardRules(accessToken: string): Promise<PinterestBoardRules> {
  const r = await adminFetch(accessToken, "/social/pinterest/board-rules");
  return jsonOrThrow<PinterestBoardRules>(r, "Eşleştirme kuralları okunamadı.");
}

/** Bekleyen bir Pinterest gönderisinin panosunu elle değiştirir. */
export async function setPostPinterestBoard(accessToken: string, postId: string, boardKey: string): Promise<void> {
  const r = await adminFetch(accessToken, `/social/posts/${encodeURIComponent(postId)}/pinterest-board`, {
    method: "PUT",
    body: JSON.stringify({ boardKey }),
  });
  await jsonOrThrow<{ ok: boolean }>(r, "Pano değiştirilemedi.");
}

export async function fetchPinterestKeywords(accessToken: string): Promise<PinterestToolKeywords[]> {
  const r = await adminFetch(accessToken, "/social/pinterest/keywords");
  return (await jsonOrThrow<{ tools: PinterestToolKeywords[] }>(r, "Anahtar kelimeler okunamadı.")).tools;
}

/** `main` boş gönderilirse kayıt silinir (otomatik öneriye dönülür). */
export async function savePinterestKeywords(accessToken: string, key: string, main: string, extra: string[]): Promise<void> {
  const r = await adminFetch(accessToken, "/social/pinterest/keywords", { method: "PUT", body: JSON.stringify({ key, main, extra }) });
  await jsonOrThrow<{ ok: boolean }>(r, "Anahtar kelimeler kaydedilemedi.");
}

export async function fetchPinterestPreview(accessToken: string, toolId: string): Promise<PinterestPreview> {
  const r = await adminFetch(accessToken, `/social/pinterest/preview/${encodeURIComponent(toolId)}`);
  return jsonOrThrow<PinterestPreview>(r, "Pin önizlemesi okunamadı.");
}
export type PinterestPinResult = {
  id: string | null;
  url: string | null;
  sandbox: boolean;
  warning: string | null;
  /** Pinin gittiği pano ve seçilme nedeni. */
  board?: { key: string; name: string; reason: string; matched: boolean };
};

export async function createPinterestPin(accessToken: string, body: PinterestPinBody): Promise<PinterestPinResult> {
  const r = await adminFetch(accessToken, "/social/pinterest/pin", { method: "POST", body: JSON.stringify(body) });
  return jsonOrThrow<PinterestPinResult>(r, "Pin gönderilemedi.");
}

export type SocialPostsResponse = {
  posts: SocialPostRow[];
  /** Her ağın son paylaşımları (en fazla 5), ağ başına ayrı. */
  recent?: Partial<Record<SocialPlatformId, SocialPostRow[]>>;
};

export async function fetchSocialPosts(accessToken: string): Promise<SocialPostsResponse> {
  const r = await adminFetch(accessToken, "/social/posts");
  if (!r.ok) throw new Error(await r.text());
  return r.json() as Promise<SocialPostsResponse>;
}

/**
 * Geçmişi temizler (paylaşılmış + atlanmış kayıtlar). Ağlardaki gerçek gönderilere dokunmaz.
 * `resetRotation` false: panelden gizler, paylaşım sırası korunur. true: kayıtları siler,
 * sıra başa döner (aynı yazılar yeniden paylaşılabilir).
 */
export async function clearSocialHistory(
  accessToken: string,
  resetRotation: boolean,
): Promise<{ cleared: number; resetRotation: boolean }> {
  const r = await adminFetch(accessToken, `/social/posts-history${resetRotation ? "?reset=1" : ""}`, {
    method: "DELETE",
  });
  if (!r.ok) throw new Error(await r.text());
  return r.json() as Promise<{ cleared: number; resetRotation: boolean }>;
}

export async function checkSocialFeed(accessToken: string): Promise<{
  count: number;
  latest: { title: string; link: string; publishedAt: number; images: Record<string, string> }[];
}> {
  const r = await adminFetch(accessToken, "/social/feed-check");
  if (!r.ok) throw new Error(await r.text());
  return r.json() as Promise<{
    count: number;
    latest: { title: string; link: string; publishedAt: number; images: Record<string, string> }[];
  }>;
}

export type SocialQueueResult = {
  queued: { platform: SocialPlatformId; title: string; manual?: boolean }[];
  /** platform null → tüm platformları ilgilendiren sebep. */
  skipped: { platform: SocialPlatformId | null; reason: string }[];
};

export async function queueSocialPosts(accessToken: string): Promise<SocialQueueResult> {
  const r = await adminFetch(accessToken, "/social/queue", { method: "POST", body: JSON.stringify({}) });
  if (!r.ok) throw new Error(await r.text());
  return r.json() as Promise<SocialQueueResult>;
}

export type SocialToolReel = {
  id: string;
  guid: string;
  /** Hazır video; yoksa null (paylaşım zamanı yaklaşınca kendiliğinden üretilir, paylaşılınca silinir). */
  video: { id: string; url: string; seconds: number; createdAt: string } | null;
  /** YouTube sürümü (son karede "Bağlantı açıklamada"); yoksa null. */
  captionVideo?: { id: string; url: string; seconds: number; createdAt: string } | null;
  /** Facebook sürümü (son karede "Bağlantı yorumlarda"); yoksa null. */
  commentVideo?: { id: string; url: string; seconds: number; createdAt: string } | null;
  tr: { title: string; summary: string; link: string };
  en: { title: string; summary: string; link: string };
  /** Bu videonun gönderiye çevrildiği kayıtlar (en yeni önce). */
  posts: { platform: SocialPlatformId; status: string; createdAt: string }[];
};

export async function fetchSocialToolReels(accessToken: string): Promise<{ reels: SocialToolReel[] }> {
  const r = await adminFetch(accessToken, "/social/tool-reels");
  if (!r.ok) throw new Error(await r.text());
  return r.json() as Promise<{ reels: SocialToolReel[] }>;
}

/** Sırası gelen, videosu hazır aracın Reels taslağını hazırlar. */
export async function queueNextSocialToolReel(accessToken: string): Promise<SocialQueueResult> {
  const r = await adminFetch(accessToken, "/social/tool-reels/queue-next", { method: "POST", body: JSON.stringify({}) });
  if (!r.ok) throw new Error(await r.text());
  return r.json() as Promise<SocialQueueResult>;
}

export async function queueSocialToolReel(
  accessToken: string,
  id: string,
  platforms?: SocialPlatformId[],
): Promise<SocialQueueResult> {
  const r = await adminFetch(accessToken, `/social/tool-reels/${encodeURIComponent(id)}/queue`, {
    method: "POST",
    ...(platforms?.length ? { body: JSON.stringify({ platforms }) } : {}),
  });
  if (!r.ok) throw new Error(await r.text());
  return r.json() as Promise<SocialQueueResult>;
}

/** Beğenilmeyen araç videosunu kaldırır (iki sürümü); bağlı taslaklar silinir, araç paylaşıldı sayılmaz. */
export async function discardSocialToolReel(accessToken: string, id: string): Promise<{ videos: number; removedPosts: number }> {
  const r = await adminFetch(accessToken, `/social/tool-reels/${encodeURIComponent(id)}/video`, { method: "DELETE" });
  if (!r.ok) throw new Error(await r.text());
  return r.json() as Promise<{ videos: number; removedPosts: number }>;
}

export async function publishSocialPost(accessToken: string, id: string): Promise<void> {
  const r = await adminFetch(accessToken, `/social/posts/${encodeURIComponent(id)}/publish`, { method: "POST" });
  if (!r.ok) throw new Error(await r.text());
}

/** Elle paylaşılan gönderiyi "paylaşıldı" olarak işaretler. */
export async function markSocialPostShared(accessToken: string, id: string): Promise<void> {
  const r = await adminFetch(accessToken, `/social/posts/${encodeURIComponent(id)}/shared`, { method: "POST" });
  if (!r.ok) throw new Error(await r.text());
}

export async function updateSocialPostBody(accessToken: string, id: string, body: string): Promise<void> {
  const r = await adminFetch(accessToken, `/social/posts/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ body }),
  });
  if (!r.ok) throw new Error(await r.text());
}

/** Geçmiş kaydı "paylaşılmadı" sayar: yazı bu ağda yeniden paylaşım sırasına girer. */
export async function unshareSocialPost(accessToken: string, id: string): Promise<void> {
  const r = await adminFetch(accessToken, `/social/posts/${encodeURIComponent(id)}/unshare`, { method: "POST" });
  if (!r.ok) throw new Error(await r.text());
}

export async function deleteSocialPost(accessToken: string, id: string): Promise<void> {
  const r = await adminFetch(accessToken, `/social/posts/${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!r.ok) throw new Error(await r.text());
}

/** "Bir daha önerme" listesindeki içerik (silinen yine gelebilir; bu gelmez). */
export type SocialExclusion = {
  guid: string;
  kind: "blog" | "tool-reel";
  title: string;
  linkUrl: string;
  createdAt: string;
};

/** İçeriği kalıcı dışlar: bekleyen gönderileri (ve araç videosunu) kaldırır, sıra bir daha seçmez. Yayınlanana dokunmaz. */
export async function excludeSocialPost(
  accessToken: string,
  id: string,
): Promise<{ guid: string; title: string; removedPosts: number; videos: number }> {
  const r = await adminFetch(accessToken, `/social/posts/${encodeURIComponent(id)}/exclude`, { method: "POST" });
  if (!r.ok) throw new Error(await r.text());
  return r.json() as Promise<{ guid: string; title: string; removedPosts: number; videos: number }>;
}

/** Araç videosunu doğrudan "bir daha önerme" listesine alır. */
export async function excludeSocialToolReel(accessToken: string, id: string): Promise<{ removedPosts: number; videos: number }> {
  const r = await adminFetch(accessToken, `/social/tool-reels/${encodeURIComponent(id)}/exclude`, { method: "POST" });
  if (!r.ok) throw new Error(await r.text());
  return r.json() as Promise<{ removedPosts: number; videos: number }>;
}

export async function fetchSocialExclusions(accessToken: string): Promise<SocialExclusion[]> {
  const r = await adminFetch(accessToken, "/social/exclusions");
  if (!r.ok) throw new Error(await r.text());
  return ((await r.json()) as { exclusions: SocialExclusion[] }).exclusions;
}

/** Geri al: içerik yeniden paylaşım sırasına girer. */
export async function restoreSocialExclusion(accessToken: string, guid: string): Promise<void> {
  const r = await adminFetch(accessToken, "/social/exclusions/restore", { method: "POST", body: JSON.stringify({ guid }) });
  if (!r.ok) throw new Error(await r.text());
}


// ─── İtiraz / anlaşmazlık dosyası ve çıktı dosyası doğrulama ───────────────────
export type AdminOutputVerifyResult = {
  sha256: string;
  sizeBytes: number;
  matched: boolean;
  records: Array<{ userId: string; userEmail: string; tool: string; resultId: string; producedAt: string; planAtTime: string | null }>;
  explanation: string;
};

/** Müşterinin elindeki dosyayı yükler; parmak izi sunucudan çıkan bir çıktıyla eşleşiyor mu? */
export async function verifyAdminOutputFile(accessToken: string, file: File): Promise<AdminOutputVerifyResult> {
  const r = await adminFetch(accessToken, "/output-records/verify", {
    method: "POST",
    body: await file.arrayBuffer(),
    headers: { "Content-Type": "application/octet-stream" },
  });
  if (!r.ok) throw new Error(await r.text());
  return r.json() as Promise<AdminOutputVerifyResult>;
}

/** Kullanıcı numarası veya e-postası ile itiraz dosyasını (düz metin) indirir. */
export async function downloadAdminDisputeFile(accessToken: string, userIdOrEmail: string): Promise<void> {
  const r = await adminFetch(accessToken, `/users/${encodeURIComponent(userIdOrEmail.trim())}/dispute-file`);
  if (!r.ok) throw new Error(r.status === 404 ? "Kullanıcı bulunamadı." : await r.text());
  const blob = await r.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "itiraz-dosyasi.txt";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** Seçilen yılın ödeme + fatura kayıtlarını (silinmiş hesap arşivi dahil) CSV olarak indirir. */
export async function downloadAdminFinancialExport(accessToken: string, year: number): Promise<void> {
  const r = await adminFetch(accessToken, `/financial-export?year=${encodeURIComponent(String(year))}&format=csv`);
  if (!r.ok) throw new Error(await r.text());
  const blob = await r.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `muhasebe-${year}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

// ─── Misafir PDF Sıkıştır hakkı (yönetim paneli) ────────────────────────────────────────────────
// Ayar veritabanında tutulur; PDF servisi ~30 sn içinde alır (Render'da ortam değişkeni gerekmez).

export type GuestCompressSettings = {
  /** Ana anahtar: kapalıysa misafir sıkıştıramaz (acil kapatma). */
  enabled: boolean;
  /** Kişi başı günlük hak. */
  dailyLimit: number;
  /** Tüm misafirlerin toplam günlük üst sınırı. */
  globalDailyLimit: number;
  /** Misafir için en büyük PDF (MB). */
  maxMB: number;
};

export type GuestCompressAdminState = {
  config: GuestCompressSettings;
  defaults: GuestCompressSettings;
  bounds: Record<"dailyLimit" | "globalDailyLimit" | "maxMB", { min: number; max: number }>;
  /** Kapı fiilen kapalı mı (ana anahtar kapalı ya da bir sınır 0). */
  closed: boolean;
  today: { operations: number; visitors: number };
  /** Ücretsiz üyenin günlük hakkı — misafir hakkı bundan küçük kalmalı. */
  memberDailyLimit: number | null;
  bridge: { secretConfigured: boolean; lastContactAt: string | null };
};

export async function fetchGuestCompressSettings(accessToken: string): Promise<GuestCompressAdminState> {
  const r = await adminFetch(accessToken, "/guest-compress");
  if (!r.ok) throw new Error(await r.text());
  return r.json() as Promise<GuestCompressAdminState>;
}

export async function saveGuestCompressSettings(
  accessToken: string,
  patch: Partial<GuestCompressSettings>,
): Promise<GuestCompressAdminState> {
  const r = await adminFetch(accessToken, "/guest-compress", { method: "PUT", body: JSON.stringify(patch) });
  if (!r.ok) throw new Error(await r.text());
  return r.json() as Promise<GuestCompressAdminState>;
}

// ─── Hata izleme ────────────────────────────────────────────────────────────

export type AutoHealSeverity = "low" | "medium" | "high" | "critical";

export type AutoHealConfig = {
  enabled: boolean;
  emailMinSeverity: AutoHealSeverity;
};

export type AutoHealIncident = {
  id: string;
  message: string;
  source: string | null;
  url: string | null;
  stack: string | null;
  server: boolean;
  severity: AutoHealSeverity;
  count: number;
  visitors: number;
  firstSeenAt: string;
  lastSeenAt: string;
  status: "open" | "ignored" | "resolved";
  notifiedSeverity: AutoHealSeverity | null;
  notifiedAt: string | null;
  hidden?: boolean;
};

export type AutoHealAdminState = {
  config: AutoHealConfig;
  defaults: AutoHealConfig;
  lastRunAt: string | null;
  noise: Record<"extension" | "injected-script" | "bot" | "browser-noise" | "cross-origin-script", number>;
  noiseSince: string | null;
  incidents: AutoHealIncident[];
};

async function autoHealCall(accessToken: string, path: string, init?: RequestInit): Promise<AutoHealAdminState> {
  const r = await adminFetch(accessToken, `/autoheal${path}`, init);
  if (!r.ok) throw new Error(await r.text());
  return r.json() as Promise<AutoHealAdminState>;
}

export const fetchAutoHeal = (t: string) => autoHealCall(t, "");
export const saveAutoHeal = (t: string, patch: unknown) =>
  autoHealCall(t, "", { method: "PUT", body: JSON.stringify(patch) });
export const setAutoHealIncidentStatus = (t: string, id: string, status: AutoHealIncident["status"]) =>
  autoHealCall(t, `/incidents/${encodeURIComponent(id)}/status`, { method: "POST", body: JSON.stringify({ status }) });
export const runAutoHealNow = (t: string) => autoHealCall(t, "/run", { method: "POST", body: "{}" });

// ─── PDF Düzenle günlük hakları (yönetim paneli) ─────────────────────────────────────────────────
// Plus ve üzeri sınırsızdır; burada yalnız sınırlı gruplar. 0 = o grup için düzenleme kapalı.

export type EditorLimitsSettings = { guest: number; free: number; starter: number };

export type EditorLimitsAdminState = {
  config: EditorLimitsSettings;
  defaults: EditorLimitsSettings;
  bounds: { min: number; max: number };
};

export async function fetchEditorLimits(accessToken: string): Promise<EditorLimitsAdminState> {
  const r = await adminFetch(accessToken, "/editor-limits");
  if (!r.ok) throw new Error(await r.text());
  return r.json() as Promise<EditorLimitsAdminState>;
}

export async function saveEditorLimits(
  accessToken: string,
  patch: Partial<EditorLimitsSettings>,
): Promise<EditorLimitsAdminState> {
  const r = await adminFetch(accessToken, "/editor-limits", { method: "PUT", body: JSON.stringify(patch) });
  if (!r.ok) throw new Error(await r.text());
  return r.json() as Promise<EditorLimitsAdminState>;
}

/* ───────────── Ödeme listesi + iade ───────────── */

export type AdminToolUsageEvent = {
  at: string;
  toolId: string;
  kind: "server" | "device" | "ai";
  units: number;
  fileCount?: number;
  batch?: boolean;
  aiStatus?: string;
};

export type AdminPaymentRow = {
  conversationId: string;
  createdAt: string;
  completedAt: string | null;
  refundedAt: string | null;
  refundReason: string | null;
  status: string;
  kind: "plan" | "topup" | "cvpass" | "seats";
  plan: string;
  billingCycle: string;
  amount: number;
  currency: string;
  netAmount: string | null;
  kdvAmount: string | null;
  kdvRate: number | null;
  discountPercent: number | null;
  provider: "paytr" | "diger";
  invoiceStatus: string | null;
  invoiceNo: string | null;
  /** Kurumsal iade faturası akışı: requested | received | refunded | cancel_needed. */
  returnStatus?: string | null;
  returnInvoiceNo?: string | null;
  /** Ertelenmiş fatura: otomatik kesim zamanı (ISO). */
  invoiceDueAt?: string | null;
  /** Yönetici kararı: null = otomatik, "VAT" = KDV'li kes, "CANCEL" = kesme. */
  invoiceAction?: string | null;
  /** Kayıtlı kart ülkesi: "TR", "DE"…, "??" = belirlenemedi, null = kayıt yok. */
  cardCountry?: string | null;
  user: { id: string; email: string; name: string };
  refundable: boolean;
  withinRefundWindow: boolean;
  /** Müşteri yapay zekâ hakkının tamamını açıp 7 günlük iade garantisinden vazgeçtiyse o an. */
  aiFullAccessAt?: string | null;
  /** Yönetici bu kaydı listeden gizledi (kayıt silinmez). */
  archived?: boolean;
};

export type AdminPaymentsPage = {
  rows: AdminPaymentRow[];
  total: number;
  offset: number;
  limit: number;
  truncated: boolean;
  /** Süzgece uyan arşivlenmiş kayıt sayısı (liste dışı). */
  archivedCount?: number;
  /** Arşivlenmemiş başarısız + süresi dolan kayıt sayısı (toplu arşiv kısayolu). */
  archivableFailedCount?: number;
  refundWindowDays: number;
  totals: { completedCount: number; completedAmount: number; refundedCount: number; refundedAmount: number };
};

export async function fetchAdminPayments(accessToken: string, params: Record<string, string>): Promise<AdminPaymentsPage> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== "" && v !== "all") qs.set(k, v);
  }
  const res = await adminFetch(accessToken, `/payments?${qs.toString()}`);
  if (!res.ok) throw new Error(readAdminErrorMessage(await res.text()) || "Ödemeler yüklenemedi.");
  return (await res.json()) as AdminPaymentsPage;
}

export async function archiveAdminPayments(
  accessToken: string,
  body: { conversationIds: string[]; acknowledgePaid?: boolean } | { bulk: "failed" },
): Promise<{ ok: true; archived: number; alreadyArchived: number }> {
  const res = await adminFetch(accessToken, "/payments/archive", { method: "POST", body: JSON.stringify(body) });
  if (!res.ok) throw new Error(readAdminErrorMessage(await res.text()) || "Arşivlenemedi.");
  return (await res.json()) as { ok: true; archived: number; alreadyArchived: number };
}

export async function unarchiveAdminPayments(accessToken: string, conversationIds: string[]): Promise<{ ok: true; restored: number }> {
  const res = await adminFetch(accessToken, "/payments/unarchive", { method: "POST", body: JSON.stringify({ conversationIds }) });
  if (!res.ok) throw new Error(readAdminErrorMessage(await res.text()) || "Geri alınamadı.");
  return (await res.json()) as { ok: true; restored: number };
}

/** PayTR Durum Sorgu cevabı (salt okunur). ok=false: PayTR siparişi bulamadı / hata verdi. */
export type AdminPaytrStatus =
  | {
      ok: true;
      merchantOid: string;
      testMode: boolean;
      fields: Record<string, unknown>;
      /** Şifreli saklanan kart kanıtı (istek anında çözülür); kayıt yoksa null. */
      savedEvidence?: { bin: string | null; country: string | null; verdict: "TR" | "FOREIGN" | "UNKNOWN" } | null;
    }
  | { ok: false; merchantOid: string; errNo: string; errMsg: string };

export async function fetchAdminPaytrStatus(accessToken: string, conversationId: string): Promise<AdminPaytrStatus> {
  const res = await adminFetch(accessToken, `/payments/${encodeURIComponent(conversationId)}/paytr-status`);
  if (!res.ok) throw new Error(readAdminErrorMessage(await res.text()) || "PayTR durumu sorgulanamadı.");
  return (await res.json()) as AdminPaytrStatus;
}

export type AdminCardListStatus = {
  entries: number;
  generatedAt: string | null;
  ageDays: number | null;
  stale: boolean;
  total30d: number;
  unknown30d: number;
  exemptionOpen: boolean;
};

export async function fetchAdminCardListStatus(accessToken: string): Promise<AdminCardListStatus> {
  const res = await adminFetch(accessToken, "/payments/card-list-status");
  if (!res.ok) throw new Error(readAdminErrorMessage(await res.text()) || "BIN listesi durumu okunamadı.");
  return (await res.json()) as AdminCardListStatus;
}


export type AdminSummaryGroup = "day" | "month" | "year";
export type AdminSummaryRow = {
  period: string;
  paidCount: number;
  paidTotal: number;
  refundedCount: number;
  refundedTotal: number;
  netTotal: number;
  kdvIssued: number;
  kdvCredited: number;
  kdvNet: number;
  pendingKdvEstimate: number;
  pendingCount: number;
  pendingTotal: number;
  foreignCount: number;
};
export type AdminPaymentsSummary = {
  group: AdminSummaryGroup;
  from: string;
  to: string;
  rows: AdminSummaryRow[];
  totals: AdminSummaryRow;
  currentMonth: { period: string; kdvNet: number };
  truncated: boolean;
};

export async function fetchAdminPaymentsSummary(
  accessToken: string,
  params: { from: string; to: string; group: AdminSummaryGroup },
): Promise<AdminPaymentsSummary> {
  const qs = new URLSearchParams({ from: params.from, to: params.to, group: params.group });
  const res = await adminFetch(accessToken, `/payments/summary?${qs.toString()}`);
  if (!res.ok) throw new Error(readAdminErrorMessage(await res.text()) || "Özet tablosu okunamadı.");
  return (await res.json()) as AdminPaymentsSummary;
}

export type AdminInvoiceAction = "AUTO" | "VAT" | "CANCEL" | "NOW" | "NOW_VAT";

export async function postAdminInvoiceAction(
  accessToken: string,
  conversationId: string,
  action: AdminInvoiceAction,
): Promise<{ ok: true; invoiceStatus: string | null; invoiceAction: string | null; outcome?: string }> {
  const res = await adminFetch(accessToken, `/payments/${encodeURIComponent(conversationId)}/invoice-action`, {
    method: "POST",
    body: JSON.stringify({ action }),
  });
  if (!res.ok) throw new Error(readAdminErrorMessage(await res.text()) || "Fatura kararı kaydedilemedi.");
  return (await res.json()) as { ok: true; invoiceStatus: string | null; invoiceAction: string | null; outcome?: string };
}

export type AdminRefundResult = {
  ok: true;
  conversationId: string;
  planAfter: string;
  refundedAt: string;
  /** true: para PayTR üzerinden otomatik iade edildi. false: iade elle yapılmalı. */
  providerRefunded: boolean;
  /** true: alıcı kurumsal; para HENÜZ iade edilmedi, müşteriden iade faturası istendi. */
  awaitingReturnInvoice?: boolean;
};

export async function refundAdminPayment(
  accessToken: string,
  conversationId: string,
  reason: string,
  forceOverrideWindow: boolean,
): Promise<AdminRefundResult> {
  const res = await adminFetch(accessToken, `/payments/${encodeURIComponent(conversationId)}/refund`, {
    method: "POST",
    body: JSON.stringify({ reason, forceOverrideWindow }),
  });
  if (!res.ok) throw new Error(readAdminErrorMessage(await res.text()) || "İade yapılamadı.");
  return (await res.json()) as AdminRefundResult;
}

/* ───────────── Bugün ekranı özeti (salt okunur) ───────────── */

export type AdminToday = {
  days: number;
  visitors: { current: number; previous: number };
  newUsers: { current: number; previous: number };
  pending: { invoices: number; socialDrafts: number; unansweredFeedback: number; checkouts: number };
};

export async function fetchAdminToday(accessToken: string, days: 1 | 7 | 30): Promise<AdminToday> {
  const res = await adminFetch(accessToken, `/today?days=${days}`);
  if (!res.ok) throw new Error(readAdminErrorMessage(await res.text()) || "Bugün özeti okunamadı.");
  return (await res.json()) as AdminToday;
}

export type AdminMarketingStats = { members: number; consented: number; unsubscribed30d: number; couponUses30d: number; activeCoupons: number };

export async function fetchAdminMarketingStats(accessToken: string): Promise<AdminMarketingStats> {
  const res = await adminFetch(accessToken, "/marketing-stats");
  if (!res.ok) throw new Error(readAdminErrorMessage(await res.text()) || "Pazarlama özeti okunamadı.");
  return (await res.json()) as AdminMarketingStats;
}

/** Toplu duyuru öncesi alıcı özeti (hiçbir şey göndermez). */
export type BroadcastAudience = {
  totalUsers: number;
  recipients: number;
  excluded: number;
  unsubscribed: number;
  missingIdentity: string[];
};

export async function fetchBroadcastAudience(accessToken: string): Promise<BroadcastAudience> {
  const r = await adminFetch(accessToken, "/marketing/audience");
  if (!r.ok) throw new Error(await r.text());
  return r.json() as Promise<BroadcastAudience>;
}

/** Ana sayfa vitrin duyurusu (yeni araç kartı + düğme). Hedef: "tool:x" | "page:x" | "path:/x" | "url:https://x". */
export type PromoConfig = {
  enabled: boolean;
  badgeTr: string;
  badgeEn: string;
  titleTr: string;
  titleEn: string;
  textTr: string;
  textEn: string;
  buttonTr: string;
  buttonEn: string;
  target: string;
};

export async function fetchAdminPromo(accessToken: string): Promise<PromoConfig> {
  const r = await adminFetch(accessToken, "/promo");
  if (!r.ok) throw new Error(await r.text());
  return ((await r.json()) as { promo: PromoConfig }).promo;
}

export async function saveAdminPromo(accessToken: string, promo: PromoConfig): Promise<PromoConfig> {
  const r = await adminFetch(accessToken, "/promo", { method: "PUT", body: JSON.stringify(promo) });
  if (!r.ok) {
    const body = (await r.json().catch(() => null)) as { message?: string } | null;
    throw new Error(body?.message ?? "Kaydedilemedi.");
  }
  return ((await r.json()) as { promo: PromoConfig }).promo;
}
