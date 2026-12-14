import { saasAuthorizedFetch } from "./subscription";
import { getSaasApiBase } from "./saasBase";
import { AUTH_ACCESS_TOKEN_STORAGE_KEY } from "./auth";
import { readAccessToken } from "../lib/accessTokenStore";

export type PlanName = "FREE" | "STARTER" | "PLUS" | "PRO" | "BUSINESS";
export type SubscriptionStatus =
  | "none"
  | "active"
  | "past_due"
  | "canceled"
  | "incomplete";

/** Wire shape from `GET /api/entitlement/balance` */
export type EntitlementBalanceWire = {
  plan: PlanName;
  daily: { used: number; limit: number | null; resetAt: string };
  monthly: { used: number; limit: number | null };
  watermarkEnabled: boolean;
  batchLimit: number;
  fileSizeLimitMB: number;
  isAdmin: boolean;
  subscriptionExpiry?: string | null;
  subscriptionStartedAt?: string | null;
  overrideExpiresAt?: string | null;
  basePlan?: PlanName | null;
  /** Hoş geldin hediyesi / satın alınmış AI kredisi (>0 ise ücretsiz üye AI araçlarını kullanabilir). */
  aiBonusCredits?: number;
};

export type UserBalance = {
  userId: string;
  creditBalance: number;
  plan: PlanName;
  role: "USER" | "ADMIN";
  subscriptionStatus: SubscriptionStatus;
  /** ISO 8601 — abonelik bitiş / yenilenme tarihi, sadece ücretli planlarda döner. */
  subscriptionExpiry: string | null;
  /** ISO 8601 — mevcut dönem başlangıç tarihi (son ödeme tarihi), sadece ücretli planlarda döner. */
  subscriptionStartedAt: string | null;
  hasActiveSubscription: boolean;
  batchLimit: number;
  isAdmin: boolean;
  daily: { used: number; limit: number | null; resetAt: string };
  monthly: { used: number; limit: number | null };
  watermarkEnabled: boolean;
  fileSizeLimitMB: number;
  /** Süreli (geçici) plan bitiş tarihi (ISO) — yoksa null. */
  overrideExpiresAt: string | null;
  /** Geçici plan bitince dönülecek plan — yoksa null. */
  basePlan: PlanName | null;
  /** AI kredisi bakiyesi (hoş geldin hediyesi dahil). Eski sunucuda yok → 0. */
  aiBonusCredits?: number;
};

export function normalizeUserBalance(
  wire: EntitlementBalanceWire,
  ctx: { userId: string; role: "USER" | "ADMIN" },
): UserBalance {
  const isAdmin = wire.isAdmin ?? ctx.role === "ADMIN";
  const hasActiveSubscription = wire.plan !== "FREE" || isAdmin;
  const dailyLimit = wire.daily?.limit ?? null;
  const dailyUsed = wire.daily?.used ?? 0;
  const creditBalance = dailyLimit !== null ? Math.max(0, dailyLimit - dailyUsed) : 0;
  return {
    userId: ctx.userId,
    creditBalance,
    plan: wire.plan,
    role: isAdmin ? "ADMIN" : "USER",
    subscriptionStatus: wire.plan !== "FREE" ? "active" : "none",
    hasActiveSubscription,
    batchLimit: wire.batchLimit ?? 0,
    isAdmin,
    daily: wire.daily ?? { used: 0, limit: null, resetAt: "" },
    monthly: wire.monthly ?? { used: 0, limit: null },
    watermarkEnabled: wire.watermarkEnabled ?? false,
    fileSizeLimitMB: wire.fileSizeLimitMB ?? 999999,
    subscriptionExpiry: wire.subscriptionExpiry ?? null,
    subscriptionStartedAt: wire.subscriptionStartedAt ?? null,
    overrideExpiresAt: wire.overrideExpiresAt ?? null,
    basePlan: wire.basePlan ?? null,
    aiBonusCredits: Math.max(0, wire.aiBonusCredits ?? 0),
  };
}

function readLatestAccessToken(fallback: string): string {
  if (typeof window === "undefined") {
    return fallback;
  }
  return readAccessToken() ?? fallback;
}

export async function fetchUserBalance(
  accessToken: string,
  ctx: { userId: string; role: "USER" | "ADMIN" },
): Promise<UserBalance> {
  const token = readLatestAccessToken(accessToken);
  const response = await saasAuthorizedFetch(token, (t) =>
    fetch(`${getSaasApiBase()}/api/entitlement/balance`, {
      headers: {
        Authorization: `Bearer ${t}`,
      },
      credentials: "include",
    }),
  );
  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || `Balance fetch failed (${response.status}).`);
  }
  const wire = (await response.json()) as EntitlementBalanceWire;
  return normalizeUserBalance(wire, ctx);
}

/** "Ayda 1 deneme" durumu (ücretsiz üye; ekranda işlemden önce gösterilir). */
export type TrialStatus = { applies: boolean; limit?: number; used?: number; remaining?: number; starterPrice?: string; maxSidePx?: number };

export async function fetchTrialStatus(accessToken: string, toolId: string): Promise<TrialStatus> {
  const token = readLatestAccessToken(accessToken);
  const response = await saasAuthorizedFetch(token, (t) =>
    fetch(`${getSaasApiBase()}/api/entitlement/trial-status?toolId=${encodeURIComponent(toolId)}`, {
      headers: { Authorization: `Bearer ${t}` },
      credentials: "include",
    }),
  );
  if (!response.ok) return { applies: false };
  return (await response.json()) as TrialStatus;
}

/** Deneme hakkını kullanır (indirme anında). `ok` false → hak yok; `message` kullanıcıya gösterilir. */
export async function consumeTrial(accessToken: string, toolId: string): Promise<{ ok: boolean; applies?: boolean; message?: string; starterPrice?: string }> {
  const token = readLatestAccessToken(accessToken);
  const response = await saasAuthorizedFetch(token, (t) =>
    fetch(`${getSaasApiBase()}/api/entitlement/trial-use`, {
      method: "POST",
      headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ toolId }),
    }),
  );
  const data = (await response.json().catch(() => ({}))) as { ok?: boolean; applies?: boolean; message?: string; starterPrice?: string };
  return { ok: response.ok && data.ok !== false, applies: data.applies, message: data.message, starterPrice: data.starterPrice };
}

export type CreditTransactionType = "consume" | "bonus" | "admin_add" | "refund";

export type CreditTransaction = {
  id: string;
  type: CreditTransactionType;
  amount: number;
  toolId: string | null;
  createdAt: string;
};

export async function fetchCreditTransactions(
  accessToken: string,
  limit = 10,
): Promise<CreditTransaction[]> {
  const token = readLatestAccessToken(accessToken);
  const response = await saasAuthorizedFetch(token, (t) =>
    fetch(`${getSaasApiBase()}/api/entitlement/transactions?limit=${encodeURIComponent(String(limit))}`, {
      headers: {
        Authorization: `Bearer ${t}`,
      },
      credentials: "include",
    }),
  );
  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || `Transactions fetch failed (${response.status}).`);
  }
  const data = (await response.json()) as unknown;
  return Array.isArray(data) ? (data as CreditTransaction[]) : [];
}

export type DownloadLogCreateBody = { resultId?: string | null; toolId: string };

export async function createDownloadLog(accessToken: string, body: DownloadLogCreateBody): Promise<{ id: string; status: string }> {
  const token = readLatestAccessToken(accessToken);
  const response = await saasAuthorizedFetch(token, (t) =>
    fetch(`${getSaasApiBase()}/api/entitlement/download-log`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${t}`,
        "Content-Type": "application/json",
      },
      credentials: "include",
      body: JSON.stringify({
        resultId: body.resultId?.trim() ? body.resultId.trim() : null,
        toolId: body.toolId,
      }),
    }),
  );
  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || `Download log create failed (${response.status}).`);
  }
  return (await response.json()) as { id: string; status: string };
}

export async function ackDownloadLog(accessToken: string, logId: string): Promise<void> {
  const token = readLatestAccessToken(accessToken);
  const response = await saasAuthorizedFetch(token, (t) =>
    fetch(`${getSaasApiBase()}/api/entitlement/download-log/${encodeURIComponent(logId)}/ack`, {
      method: "POST",
      headers: { Authorization: `Bearer ${t}` },
      credentials: "include",
    }),
  );
  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || `ACK failed (${response.status}).`);
  }
}
