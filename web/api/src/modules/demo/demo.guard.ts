import type { Prisma } from "@prisma/client";
import { HttpError } from "../../lib/http-error.js";
import { prisma } from "../../lib/prisma.js";
import { isFeatureAdminOnly, isFeatureGloballyDisabled } from "../../lib/tools-feature-policy.js";
import { AI_TOOL_CATALOG, type AiToolId } from "../ai/ai-tool-switch.js";
import { isFeatureKey, type FeatureKey } from "../subscription/subscription.config.js";
import { isServerGatedTool, type DemoConfig } from "./demo.config.js";
import { DEMO_CONSENT_REQUIRED_MESSAGE } from "./demo.consent.js";
import { addToCounter, COUNTER, giveBackToCounter, readCounters, takeFromCounter } from "./demo.counters.js";
import { demoStatusMessage, loadDemoContext, type DemoContext } from "./demo.state.js";

type Db = Prisma.TransactionClient | typeof prisma;

export const DEMO_PASSWORD_CHANGE_MESSAGE = "Devam etmeden önce size verilen şifreyi değiştirin.";
export const DEMO_TOOL_CLOSED_MESSAGE = "Bu araç demo hesabınızda kapalı.";

/** Herkese kapatılmış (ya da yalnız yöneticiye açık) araç, demo ayarında açık görünse de AÇILMAZ. */
export async function isClosedForEveryone(featureKey: FeatureKey): Promise<boolean> {
  return (await isFeatureGloballyDisabled(featureKey)) || (await isFeatureAdminOnly(featureKey));
}

export function baseToolId(toolType: string): string {
  return toolType.replace(/^batch-/, "");
}

export async function isDemoToolOpen(config: DemoConfig, toolType: string): Promise<boolean> {
  const tool = baseToolId(toolType);
  if (isFeatureKey(tool) && (await isClosedForEveryone(tool))) return false;
  return !isServerGatedTool(tool) || config.tools.open.includes(tool);
}

export type DemoDenial = {
  reason:
    | "demo_not_active"
    | "demo_suspended"
    | "demo_not_started"
    | "demo_consent_required"
    | "demo_password_change_required"
    | "demo_tool_limit_reached"
    | "demo_total_limit_reached"
    | "tool_not_allowed_on_plan"
    | "file_size_exceeded"
    | "batch_not_allowed_on_plan"
    | "batch_limit_exceeded"
    | "daily_limit_reached";
};

/** Kullanıcıya gösterilecek ret cümlesi (PDF sunucusu bunu aynen iletir). */
export function demoDenialMessage(reason: DemoDenial["reason"], ctx: DemoContext): string {
  switch (reason) {
    case "demo_not_active":
    case "demo_suspended":
    case "demo_not_started":
      return demoStatusMessage(ctx.status, ctx.account);
    case "demo_consent_required":
      return DEMO_CONSENT_REQUIRED_MESSAGE;
    case "demo_password_change_required":
      return DEMO_PASSWORD_CHANGE_MESSAGE;
    case "tool_not_allowed_on_plan":
      return ctx.config.tools.lockedMessage || DEMO_TOOL_CLOSED_MESSAGE;
    case "demo_tool_limit_reached":
      return "Bu araç için demo hakkınız bitti.";
    case "demo_total_limit_reached":
      return "Demo işlem hakkınız bitti. Devam etmek için paket satın alabilir ya da bizimle iletişime geçebilirsiniz.";
    case "daily_limit_reached":
      return "Bugünkü demo işlem hakkınız bitti. Yarın yeniden deneyebilirsiniz.";
    case "file_size_exceeded":
      return `Demo hesabınızda dosya sınırı ${ctx.config.fileSizeLimitMB} MB.`;
    case "batch_not_allowed_on_plan":
      return "Demo hesabınızda toplu işlem kapalı.";
    case "batch_limit_exceeded":
      return `Demo hesabınızda tek seferde en çok ${ctx.config.batchLimit} dosya işlenebilir.`;
  }
}

export function demoStateDenial(ctx: DemoContext): DemoDenial | null {
  if (ctx.status === "SUSPENDED") return { reason: "demo_suspended" };
  if (ctx.status === "SCHEDULED" || ctx.status === "AWAITING_LOGIN") return { reason: "demo_not_started" };
  if (ctx.status !== "ACTIVE") return { reason: "demo_not_active" };
  if (!ctx.account.consentAcceptedAt) return { reason: "demo_consent_required" };
  if (ctx.account.mustChangePassword) return { reason: "demo_password_change_required" };
  return null;
}

export type DemoOperation = {
  toolType: string;
  fileCount: number;
  totalSizeMB: number;
  /** İşlemin hak ağırlığı (ağır dönüşümler 1'den fazla). */
  weight: number;
  /** Bugün kullanılan işlem (gün sıfırlaması yapılmış). */
  dayUsed: number;
};

/** Salt okuma kararı: işlem başlayabilir mi? */
export async function decideDemoOperation(ctx: DemoContext, op: DemoOperation, db: Db = prisma): Promise<DemoDenial | null> {
  const state = demoStateDenial(ctx);
  if (state) return state;
  const { config } = ctx;
  if (!(await isDemoToolOpen(config, op.toolType))) return { reason: "tool_not_allowed_on_plan" };
  if (op.totalSizeMB > config.fileSizeLimitMB) return { reason: "file_size_exceeded" };
  if (op.fileCount > 1) {
    if (config.batchLimit <= 1) return { reason: "batch_not_allowed_on_plan" };
    if (op.fileCount > config.batchLimit) return { reason: "batch_limit_exceeded" };
  }
  const counters = await readCounters(ctx.account.id, db);
  // Kural (normal hesapla aynı): en az 1 hak kaldıysa tek işlem başlar; toplu işlemde tamamına hak gerekir.
  const needed = op.fileCount > 1 ? op.fileCount * op.weight : 1;
  const used = counters[COUNTER.ops] ?? 0;
  if (config.ops.total !== null && used + needed > config.ops.total) return { reason: "demo_total_limit_reached" };
  const tool = baseToolId(op.toolType);
  const toolLimit = config.tools.perToolLimits[tool];
  if (toolLimit !== undefined && (counters[COUNTER.tool(tool)] ?? 0) + needed > toolLimit) {
    return { reason: "demo_tool_limit_reached" };
  }
  if (config.ops.daily !== null && op.dayUsed >= config.ops.daily) return { reason: "daily_limit_reached" };
  return null;
}

export class DemoLimitRace extends Error {
  constructor(readonly denial: DemoDenial) {
    super(denial.reason);
  }
}

/**
 * Sayaçları düşer. Bir `$transaction` İÇİNDE çağrılır: biri sığmazsa `DemoLimitRace` atılır ve
 * önceki düşümler geri alınır.
 */
export async function chargeDemoOperation(ctx: DemoContext, toolType: string, weight: number, db: Db): Promise<void> {
  const { config, account } = ctx;
  const tool = baseToolId(toolType);
  // "En az 1 hak kaldıysa ağır işlem de çalışır" → tavan ağırlık-1 kadar esner.
  const ceiling = (limit: number | null) => (limit === null ? null : limit + weight - 1);
  if (!(await takeFromCounter(account.id, COUNTER.ops, weight, ceiling(config.ops.total), db))) {
    throw new DemoLimitRace({ reason: "demo_total_limit_reached" });
  }
  const toolLimit = config.tools.perToolLimits[tool] ?? null;
  if (!(await takeFromCounter(account.id, COUNTER.tool(tool), weight, ceiling(toolLimit), db))) {
    throw new DemoLimitRace({ reason: "demo_tool_limit_reached" });
  }
}

/** Panelde "kapalı araca erişmeye çalıştı" raporu. Hata işi bozmaz. */
export async function noteBlockedAttempt(demoAccountId: string, toolType: string): Promise<void> {
  try {
    await addToCounter(demoAccountId, COUNTER.blocked(baseToolId(toolType).slice(0, 64)), 1);
  } catch {
    /* rapor sayacı */
  }
}

// ─── Yapay zekâ ──────────────────────────────────────────────────────────────

export function aiToolForOp(op: string): AiToolId | null {
  if (op.startsWith("cv-")) return "cv-olustur";
  const map: Record<string, AiToolId> = {
    summarize: "pdf-ozetle",
    chat: "pdf-sohbet",
    translate: "pdf-ceviri",
    compare: "pdf-karsilastir",
    extract: "pdf-veri-cikar",
    redact: "hassas-veri-gizle",
    quiz: "pdf-sinav-olustur",
    "contract-quick": "sozlesme-denetci",
    "contract-review": "sozlesme-denetci",
  };
  return map[op] ?? null;
}

export function aiToolLabel(id: AiToolId): string {
  return AI_TOOL_CATALOG.find((t) => t.id === id)?.label ?? id;
}

function forbid(message: string): never {
  throw new HttpError(403, message);
}

/** Demo bu yapay zekâ işlemini yapamıyorsa açıklayıcı 403 atar. */
export async function assertDemoAiAllowed(ctx: DemoContext, op: string): Promise<AiToolId> {
  if (ctx.status !== "ACTIVE") forbid(demoStatusMessage(ctx.status, ctx.account));
  if (!ctx.account.consentAcceptedAt) forbid(DEMO_CONSENT_REQUIRED_MESSAGE);
  if (ctx.account.mustChangePassword) forbid(DEMO_PASSWORD_CHANGE_MESSAGE);
  const tool = aiToolForOp(op);
  const { ai } = ctx.config;
  const modeClosed = (op === "contract-quick" && !ai.contractQuick) || (op === "contract-review" && !ai.contractDeep);
  if (!tool || !ai.enabled || !ai.tools.includes(tool) || modeClosed) {
    if (tool) await noteBlockedAttempt(ctx.account.id, tool);
    forbid("Bu yapay zekâ aracı demo hesabınızda kapalı.");
  }
  return tool;
}

/** Demo hakkından düşülen miktar; iş hata verirse aynı sayaçlara geri verilir. */
export type DemoAiCharge = { demoAccountId: string; keys: string[]; units: number };

/** Demonun kendi yapay zekâ hakkından düşer. Yetmiyorsa null (satın alınmış kredi denenebilir). */
export async function takeDemoAi(
  ctx: DemoContext,
  tool: AiToolId,
  op: string,
  units: number,
): Promise<DemoAiCharge | null> {
  const { account, config } = ctx;
  const deep = op === "contract-review";
  const mainKey = deep ? COUNTER.deep : COUNTER.ai;
  const mainLimit = deep ? config.ai.deepCredits : config.ai.totalCredits;
  if (!(await takeFromCounter(account.id, mainKey, units, mainLimit))) return null;
  const toolKey = COUNTER.aiTool(tool);
  const toolLimit = config.ai.perToolLimits[tool] ?? null;
  if (!(await takeFromCounter(account.id, toolKey, units, toolLimit))) {
    await giveBackToCounter(account.id, mainKey, units);
    return null;
  }
  return { demoAccountId: account.id, keys: [mainKey, toolKey], units };
}

export async function giveBackDemoAi(charge: DemoAiCharge, units: number): Promise<void> {
  const back = Math.min(charge.units, units);
  if (back <= 0) return;
  for (const key of charge.keys) await giveBackToCounter(charge.demoAccountId, key, back);
  charge.units -= back;
}

// ─── Güvenlik ayarları ───────────────────────────────────────────────────────

export type DemoSecurityFlag = "canChangePassword" | "canDeleteAccount" | "canSignatureRequest" | "canApiKeys" | "teamInvite";

const SECURITY_MESSAGES: Record<DemoSecurityFlag, string> = {
  canChangePassword: "Demo hesabında şifre değiştirme kapalı.",
  canDeleteAccount: "Demo hesabı buradan silinemez. Bizimle iletişime geçin.",
  canSignatureRequest: "Demo hesabında imza isteği gönderme kapalı.",
  canApiKeys: "Demo hesabında API anahtarı oluşturma kapalı.",
  teamInvite: "Demo hesabında ekip daveti kapalı.",
};

/** Demo ayarı bu hareketi kapattıysa 403 atar. Demo olmayan kullanıcıda hiçbir şey yapmaz. */
export async function assertDemoMay(userId: string, flag: DemoSecurityFlag): Promise<void> {
  const ctx = await loadDemoContext(userId);
  if (!ctx) return;
  // Zorunlu ilk şifre değişikliği her zaman serbesttir.
  if (flag === "canChangePassword" && ctx.account.mustChangePassword) return;
  if (flag !== "canChangePassword" && flag !== "canDeleteAccount" && ctx.status !== "ACTIVE") {
    forbid(demoStatusMessage(ctx.status, ctx.account));
  }
  if (flag === "teamInvite" || !ctx.config.security[flag]) forbid(SECURITY_MESSAGES[flag]);
}
