/**
 * AYDA 1 DENEME — ücretsiz üyenin kilitli Başlangıç araçlarını ayda bir kez çalıştırıp indirmesi.
 *
 * ŞEMASIZ ÇÖZÜM: Yeni tablo/sütun YOK. Kullanım, zaten tutulan `OperationLog` kayıtlarından okunur
 * (kullanıcı + araç + başarılı + bu ayın başından beri). Böylece deneme, ortak günlük/aylık haktan da
 * normal işlem gibi DÜŞER (aynı işlem kaydı o sayaçları da besler) ve ayrı bir sayaç tutmaya gerek kalmaz.
 * Hangi araçların deneme alacağı panelden değişir (kademe defteri `monthlyTrialTools`).
 * Ay başı kullanıcının saat dilimine göredir.
 */
import type { PrismaClient } from "@prisma/client";
import { MONTHLY_TRIAL_PER_TOOL } from "./plan-catalogue.js";

type Db = Pick<PrismaClient, "operationLog">;

function zonedParts(ms: number, timeZone: string): { y: number; m: number } {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit" }).formatToParts(new Date(ms));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return { y: get("year"), m: get("month") };
}

/** Verilen zaman diliminde, `nowMs`'in içinde bulunduğu ayın ilk anı (UTC milisaniye). */
export function monthStartMs(nowMs: number, timeZone: string): number {
  let tz = timeZone;
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: tz });
  } catch {
    tz = "Europe/Istanbul";
  }
  const { y, m } = zonedParts(nowMs, tz);
  const guess = Date.UTC(y, m - 1, 1);
  // Saat dilimi farkını (ms) yerel duvar saatinden bul: guess anında dilimdeki saat.
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(guess));
  const g = (t: string) => Number(f.find((p) => p.type === t)?.value);
  const wall = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"));
  return guess - (wall - guess);
}

export function isTrialToolFor(tools: readonly string[], toolType: string): boolean {
  return tools.includes(toolType.replace(/^batch-/, ""));
}

/** Bu ay bu araçta kaç başarılı işlem var? */
export async function trialUsesThisMonth(db: Db, userId: string, toolType: string, timeZone: string, nowMs = Date.now()): Promise<number> {
  return db.operationLog.count({
    where: { userId, toolType, status: "SUCCESS", createdAt: { gte: new Date(monthStartMs(nowMs, timeZone)) } },
  });
}

export type TrialDecision = { allowed: true; trial: true } | { allowed: false; reason: "tool_not_allowed_on_plan"; message: string };

/**
 * Plan kilidine takılan ücretsiz üye için karar. `starterPriceLabel` panelden çözümlenen Başlangıç fiyatıdır
 * (ör. "₺129"); metne elle yazılmaz.
 */
export async function decideMonthlyTrial(o: {
  db: Db;
  userId: string;
  toolType: string;
  trialTools: readonly string[];
  timeZone: string;
  starterPriceLabel: string;
  nowMs?: number;
}): Promise<TrialDecision | null> {
  if (!isTrialToolFor(o.trialTools, o.toolType)) return null;
  const used = await trialUsesThisMonth(o.db, o.userId, o.toolType, o.timeZone, o.nowMs);
  if (used < MONTHLY_TRIAL_PER_TOOL) return { allowed: true, trial: true };
  return {
    allowed: false,
    reason: "tool_not_allowed_on_plan",
    message: `Bu ay deneme hakkın bitti. Bu araç Başlangıç paketinde açık (${o.starterPriceLabel}).`,
  };
}
