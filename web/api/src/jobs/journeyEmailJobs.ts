import cron from "node-cron";
import { prisma } from "../lib/prisma.js";
import { logError } from "../lib/app-logger.js";
import { logger } from "../lib/file-log.js";
import { commercialRecipientWhere, CommercialConsentError } from "../lib/commercial-email-gate.js";
import { readEmailAutomationConfig, resolveUpgradeUrl } from "../modules/marketing/email-automation.js";
import { arePaymentsEnabled } from "../modules/payment/payments-gate.middleware.js";
import {
  missingSenderIdentityFields,
  refreshSenderIdentity,
  SenderIdentityError,
} from "../modules/email/sender-identity.service.js";
import { unsubscribeUrlFor } from "../modules/email/email-unsubscribe.service.js";
import {
  buildPaidWinbackEmail,
  buildPlanUpsellEmail,
  buildReengageEmail,
  sendJourneyEmail,
  withinWeeklyMarketingCap,
  type JourneyKind,
} from "../modules/marketing/journey-emails.js";
import type { Locale } from "../lib/email-i18n.js";

/**
 * Kullanıcı yolculuğu e-postaları (plan yükseltme, ücretli geri kazanım, geri çağırma).
 *
 * HEPSİ panelde varsayılan KAPALIDIR (planUpsellEnabled / paidWinbackEnabled / reengageEnabled);
 * Patron açana kadar kimseye gitmez. Her biri: gönderen kimliği tam + izin kapısı + haftalık
 * en çok 2 pazarlama sınırı + tek seferlik mükerrer koruması (denetim kaydı) ile çalışır.
 */

function safeRun(name: string, fn: () => Promise<void>) {
  fn().catch((err) => {
    logError({
      category: "unhandled",
      message: `[cron/${name}] ${err instanceof Error ? err.message : String(err)}`,
      status: 500,
      method: "CRON",
      path: `/${name}`,
    });
  });
}

const DAY = 24 * 60 * 60 * 1000;
const PLAN_LABELS: Record<string, { tr: string; en: string }> = {
  STARTER: { tr: "Başlangıç", en: "Starter" },
  PLUS: { tr: "Plus", en: "Plus" },
  PRO: { tr: "Pro", en: "Pro" },
  BUSINESS: { tr: "İşletme", en: "Business" },
};

type Recipient = {
  id: string;
  email: string;
  firstName: string | null;
  name: string | null;
  preferredLanguage: string;
};

const recipientSelect = { id: true, email: true, firstName: true, name: true, preferredLanguage: true } as const;
const nameOf = (u: Recipient) => (u.firstName || u.name || "").trim();
const localeOf = (u: Recipient): Locale => (u.preferredLanguage === "tr" ? "tr" : "en");

async function identityReady(tag: string): Promise<boolean> {
  await refreshSenderIdentity();
  const missing = missingSenderIdentityFields();
  if (missing.length > 0) {
    logger.warn(tag, `otomasyon atlandı — gönderen kimlik bilgileri eksik: ${missing.join(", ")}`);
    return false;
  }
  return true;
}

async function alreadySent(kind: JourneyKind, userId: string, dedupKey: string | null): Promise<boolean> {
  const action = dedupKey ? `email.journey.${kind}.${dedupKey}` : { startsWith: `email.journey.${kind}.` };
  const hit = await prisma.adminAuditLog.findFirst({ where: { action, targetKey: userId }, select: { id: true } });
  return hit != null;
}

/** Ortak gönderim döngüsü: sınır + mükerrer kontrolü, hata yutma, SMTP'yi boğmama. */
async function deliver(
  kind: JourneyKind,
  u: Recipient,
  dedupKey: string,
  build: (unsubscribeUrl: string) => ReturnType<typeof buildReengageEmail>,
): Promise<boolean> {
  if (!u.email) return false;
  if (await alreadySent(kind, u.id, kind === "plan_upsell" ? dedupKey : null)) return false;
  if (!(await withinWeeklyMarketingCap(u.id))) return false;
  try {
    await sendJourneyEmail(kind, u.id, u.email, build(unsubscribeUrlFor(u.id)), dedupKey);
    await new Promise((r) => setTimeout(r, 400));
    return true;
  } catch (err) {
    if (err instanceof CommercialConsentError) return false;
    if (err instanceof SenderIdentityError) throw err;
    logger.error("journey", `${kind} e-postası gönderilemedi (kritik değil)`, { detail: String(err) });
    return false;
  }
}

/** Başlangıç planında, bu ayki işlem hakkının %80'ine ulaşanlar (ayda bir kez). */
async function runPlanUpsell(): Promise<void> {
  const cfg = await readEmailAutomationConfig();
  if (!cfg.planUpsellEnabled) return;
  if (!(await identityReady("journey-upsell"))) return;
  if (!(await arePaymentsEnabled())) return;

  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const period = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const orgs = await prisma.organization.findMany({
    where: {
      plan: "STARTER",
      subscriptionStatus: "active",
      lastMonthlyReset: { gte: startOfMonth },
    },
    select: {
      monthlyOperationLimit: true,
      currentMonthOperations: true,
      members: {
        where: { role: "USER", orgRole: "OWNER", teamMembership: { is: null }, ...commercialRecipientWhere() },
        select: recipientSelect,
        take: 1,
      },
    },
  });
  let sent = 0;
  try {
    for (const org of orgs) {
      const total = org.monthlyOperationLimit;
      if (total <= 0 || org.currentMonthOperations < Math.ceil(total * 0.8)) continue;
      const u = org.members[0];
      if (!u) continue;
      const ok = await deliver("plan_upsell", u, period, (unsub) =>
        buildPlanUpsellEmail({
          name: nameOf(u),
          locale: localeOf(u),
          used: Math.min(org.currentMonthOperations, total),
          upgradeUrl: resolveUpgradeUrl(cfg),
          total,
          unsubscribeUrl: unsub,
        }),
      );
      if (ok) sent += 1;
    }
  } catch (err) {
    if (!(err instanceof SenderIdentityError)) throw err;
  }
  if (sent > 0) logger.info("journey-upsell", `gönderildi: ${sent}`);
}

/** Ücretli planı 7 gün önce bitip hâlâ ücretsiz planda olanlar (kişi başına bir kez). */
async function runPaidWinback(): Promise<void> {
  const cfg = await readEmailAutomationConfig();
  if (!cfg.paidWinbackEnabled) return;
  if (!(await identityReady("journey-winback"))) return;
  if (!(await arePaymentsEnabled())) return;

  const now = Date.now();
  const rows = await prisma.paymentCheckout.findMany({
    where: {
      status: "completed",
      completedAt: { gte: new Date(now - 400 * DAY) },
      bonusAiCredits: null,
      cvPassHours: null,
      seatsOnly: false,
      user: {
        plan: "FREE",
        role: "USER",
        teamMembership: { is: null },
        ...commercialRecipientWhere(),
      },
    },
    orderBy: { completedAt: "desc" },
    select: { userId: true, plan: true, subscriptionDays: true, completedAt: true, user: { select: recipientSelect } },
  });
  const seen = new Set<string>();
  let sent = 0;
  try {
    for (const r of rows) {
      if (seen.has(r.userId)) continue; // en yeni ödeme, kullanıcı başına
      seen.add(r.userId);
      if (!r.completedAt) continue;
      const endedAt = r.completedAt.getTime() + r.subscriptionDays * DAY;
      const sinceEnd = (now - endedAt) / DAY;
      if (sinceEnd < 7 || sinceEnd >= 9) continue; // yedinci günün penceresi (iş günlük çalışır)
      const u = r.user as Recipient | null;
      if (!u) continue;
      const label = PLAN_LABELS[r.plan] ?? { tr: r.plan, en: r.plan };
      const ok = await deliver("paid_winback", u, "once", (unsub) =>
        buildPaidWinbackEmail({
          name: nameOf(u),
          locale: localeOf(u),
          planLabel: localeOf(u) === "tr" ? label.tr : label.en,
          couponCode: cfg.winbackCouponCode || undefined,
          unsubscribeUrl: unsub,
        }),
      );
      if (ok) sent += 1;
    }
  } catch (err) {
    if (!(err instanceof SenderIdentityError)) throw err;
  }
  if (sent > 0) logger.info("journey-winback", `gönderildi: ${sent}`);
}

/** 45 gün önce son kez giriş yapanlar (kişi başına bir kez). */
async function runReengage(): Promise<void> {
  const cfg = await readEmailAutomationConfig();
  if (!cfg.reengageEnabled) return;
  if (!(await identityReady("journey-reengage"))) return;

  const now = Date.now();
  const users = await prisma.user.findMany({
    where: {
      role: "USER",
      plan: "FREE",
      teamMembership: { is: null },
      lastLoginAt: { gte: new Date(now - 47 * DAY), lt: new Date(now - 45 * DAY) },
      ...commercialRecipientWhere(),
    },
    select: recipientSelect,
  });
  let sent = 0;
  try {
    for (const u of users) {
      const ok = await deliver("reengage", u, "once", (unsub) =>
        buildReengageEmail({ name: nameOf(u), locale: localeOf(u), unsubscribeUrl: unsub }),
      );
      if (ok) sent += 1;
    }
  } catch (err) {
    if (!(err instanceof SenderIdentityError)) throw err;
  }
  if (sent > 0) logger.info("journey-reengage", `gönderildi: ${sent}`);
}

export function registerJourneyEmailJobs() {
  // Öğleden sonra, diğer pazarlama işlerinden (10:00 / 11:00) ayrı saatlerde.
  cron.schedule("0 14 * * *", () => safeRun("runPlanUpsell", runPlanUpsell));
  cron.schedule("10 14 * * *", () => safeRun("runPaidWinback", runPaidWinback));
  cron.schedule("20 14 * * *", () => safeRun("runReengage", runReengage));
}
