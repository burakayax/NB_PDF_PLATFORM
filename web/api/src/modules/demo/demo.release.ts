import type { DemoAccount, Plan } from "@prisma/client";
import { env } from "../../config/env.js";
import { logger } from "../../lib/file-log.js";
import { planOrgFields } from "../../lib/org-plan-limits.js";
import { prisma } from "../../lib/prisma.js";
import { demoStatus } from "./demo.state.js";

/**
 * DEMO SÜRESİ BİTİNCE hesap SİLİNMEZ, ÜCRETSİZ hesaba döner. Dönüş tamamlanınca `releasedAt`
 * yazılır ve kullanıcı bütün sistemde sıradan bir ücretsiz üye sayılır.
 */

/** Kullanıcının görünen paketi demonun durumuna eşitlenir (süre dolunca Ücretsiz, uzatılınca geri). */
export async function syncDemoPlan(account: DemoAccount): Promise<void> {
  if (!account.userId) return;
  const status = demoStatus(account);
  if (status === "CONVERTED") return;
  const finished = status === "EXPIRED" || status === "ENDED";
  const target: Plan = finished ? "FREE" : account.plan;
  const user = await prisma.user.findUnique({ where: { id: account.userId }, select: { organizationId: true } });
  if (!user) return;
  await prisma.user.update({ where: { id: account.userId }, data: { plan: target } });
  if (!user.organizationId) return;
  await prisma.organization.update({
    where: { id: user.organizationId },
    data: {
      plan: target,
      ...(await planOrgFields(prisma, target)),
      subscriptionStatus: target === "FREE" ? "none" : "active",
      // Demo'nun bitişini DemoAccount belirler; abonelik görevleri demo hesabına dokunmasın.
      subscriptionExpiry: null,
      basePlan: null,
      overrideExpiresAt: null,
      // Ücretsiz hesap temiz başlar: demo döneminin günlük/aylık sayaçları devretmez.
      ...(finished ? { currentDayOperations: 0, currentMonthOperations: 0 } : {}),
    },
  });
}

/**
 * Demodan ücretsize dönene, yeni üyeye verilen hoş geldin hediyesi kadar yapay zekâ hakkı. BİR KEZ:
 * demo uzatılıp yeniden bitse de yinelenmez. Demo sürerken paket alan buraya hiç gelmez.
 * İşaret ve bakiye aynı işlemde yazılır; biri yazılamazsa ikisi de yazılmaz.
 */
async function grantTrialCredits(accountId: string, userId: string, now: Date): Promise<void> {
  const amount = env.AI_TRIAL_CREDITS;
  if (amount <= 0) return;
  await prisma.$transaction(async (tx) => {
    const claimed = await tx.demoAccount.updateMany({
      where: { id: accountId, trialGrantedAt: null },
      data: { trialGrantedAt: now },
    });
    if (claimed.count === 0) return;
    await tx.user.updateMany({ where: { id: userId }, data: { bonusAiCredits: { increment: amount } } });
  });
}

/** Süresi dolan/bitirilen demoyu ücretsiz hesaba çevirir. İkinci çağrı bir şey yapmaz. */
export async function releaseFinishedDemo(account: DemoAccount, now: Date = new Date()): Promise<boolean> {
  if (account.releasedAt || account.convertedAt || !account.userId) return false;
  const status = demoStatus(account, now);
  if (status !== "EXPIRED" && status !== "ENDED") return false;
  try {
    // Önce paket iner, sonra işaretlenir: yarıda kalırsa kilit sürer ve sonraki istek yeniden dener.
    await syncDemoPlan(account);
    await grantTrialCredits(account.id, account.userId, now);
    const done = await prisma.demoAccount.updateMany({
      where: { id: account.id, releasedAt: null },
      data: { releasedAt: now },
    });
    return done.count > 0;
  } catch (e) {
    logger.error("demo", `demo ücretsiz hesaba çevrilemedi (${account.id}): ${e instanceof Error ? e.message : String(e)}`);
    return false;
  }
}

/**
 * Oturum anahtarındaki paket 15 dakikaya kadar eski kalabilir. Demodan ücretsize dönen kullanıcıda
 * paket veritabanından okunur; diğer kullanıcılarda null döner.
 */
export async function releasedDemoPlan(userId: string): Promise<Plan | null> {
  const row = await prisma.demoAccount.findUnique({
    where: { userId },
    select: { releasedAt: true, convertedAt: true, user: { select: { plan: true } } },
  });
  return row?.releasedAt && !row.convertedAt ? (row.user?.plan ?? null) : null;
}
