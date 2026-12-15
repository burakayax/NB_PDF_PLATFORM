import type { Request, Response } from "express";
import { env } from "../../config/env.js";
import { prisma } from "../../lib/prisma.js";
import { loadServiceStatus } from "../../lib/service-health.js";
import { arePaymentsEnabled } from "../payment/payments-gate.middleware.js";
import { readAutoHealConfig } from "./autoheal.config.js";
import { readAutoHealState } from "./autoheal.service.js";
import { adviceFor, buildOverview, visibleIncidents } from "./system-overview.js";

const WINDOW_MIN = 30;

/** GET /api/admin/system-overview — "Her şey yolunda mı?" kartları + dikkat gerektiren olaylar. */
export async function adminSystemOverviewController(_req: Request, res: Response): Promise<void> {
  const now = new Date();
  let dbOk = true;
  let dbLatencyMs: number | null = null;
  const t0 = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    dbLatencyMs = Date.now() - t0;
  } catch {
    dbOk = false;
  }

  const from = new Date(now.getTime() - WINDOW_MIN * 60_000);
  const [status, paymentsEnabled, cfg, state, paymentErrors24h] = await Promise.all([
    loadServiceStatus(from, now),
    arePaymentsEnabled(),
    readAutoHealConfig(),
    readAutoHealState(),
    prisma.clientErrorLog.count({
      where: {
        createdAt: { gte: new Date(now.getTime() - 24 * 3600_000) },
        source: { startsWith: "server:" },
        OR: [{ url: { contains: "/payment" } }, { url: { contains: "paytr" } }, { url: { contains: "checkout" } }],
      },
    }),
  ]);

  const overview = buildOverview({
    windowMinutes: WINDOW_MIN,
    dbOk,
    dbLatencyMs,
    api: status.components.api,
    pdf: status.components.pdf,
    paymentsEnabled,
    paymentErrors24h,
    emailConfigured: Boolean(env.SMTP_USER && env.SMTP_PASS),
    autoHealEnabled: cfg.enabled,
    lastRunAt: state.lastRunAt,
    incidents: state.incidents,
    now,
  });

  res.json({
    ...overview,
    checkedAt: now.toISOString(),
    advice: Object.fromEntries(visibleIncidents(state.incidents).map((i) => [i.id, adviceFor(i)])),
  });
}
