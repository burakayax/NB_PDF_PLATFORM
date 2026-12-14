import { isDemoUser } from "../demo/demo.state.js";
import type { Request, Response } from "express";
import { z } from "zod";

import { HttpError } from "../../lib/http-error.js";
import { requestHasInternalServiceSecret } from "../../middleware/api-security.middleware.js";
import { prisma } from "../../lib/prisma.js";
import {
  checkQuota,
  incrementQuota,
  checkAndIncrementQuota,
  getQuotaSummary,
  chargeExtraOperations,
  operationWeight,
  starterPriceLabel,
} from "../../lib/quota.js";
import { MAX_SERVER_BATCH, MONTHLY_TRIAL_PER_TOOL, STUDIO_TRIAL_MAX_SIDE_PX } from "../../lib/plan-catalogue.js";
import { decideMonthlyTrial, trialUsesThisMonth } from "../../lib/monthly-trial.js";
import { canExecute } from "./entitlement.engine.js";
import { notePdfHeartbeat, recordHttpFailure } from "../../lib/service-health.js";
import { recordToolCall } from "../../lib/tool-call-log.js";
import { consumeEditorDownload, peekEditorDownload } from "./editor-download.service.js";
import { downloadLogCreateSchema, entitlementBodySchema } from "./entitlement.schema.js";
import { getSpendableBonus } from "../ai/ai.quota.js";
import { getTierBook } from "../../lib/packages-config.service.js";
import { tierReaches } from "../../lib/tier-book.js";
import { tierOf } from "../../lib/plan-catalogue.js";

function clientIpFromRequest(request: Request): string | null {
  const xff = request.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) {
    return xff.split(",")[0]?.trim() ?? null;
  }
  const raw = request.ip || request.socket?.remoteAddress;
  return typeof raw === "string" ? raw : null;
}

/**
 * POST /api/entitlement/check
 *
 * Quota-based check (no credit deduction). Returns { allowed, reason, ... }.
 * Compatible with Python backend's entitlement_check() call.
 */
export async function entitlementCheckController(
  request: Request,
  response: Response,
) {
  const userId = request.authUser?.id;
  if (!userId) {
    throw new HttpError(401, "Authentication is required.");
  }

  const { toolId } = entitlementBodySchema.parse(request.body);
  const fileCount = typeof request.body.fileCount === "number" && request.body.fileCount > 1
    ? request.body.fileCount
    : 1;
  const result = await canExecute(userId, toolId, fileCount, 0);
  // Paket bilgisi HER yanıtta gelir: hak doldu / dosya sınırı aşıldı gibi ret kararlarında `result.plan` boş olabilir;
  // eskiden bu durumda paket "bilinmiyor" sayılıp ücretli üyeye bile "Başlangıç ve üstünde açık" denirdi.
  const plan = result.plan ?? (await getQuotaSummary(userId))?.plan ?? null;

  response.status(200).json({
    allowed: result.allowed,
    reason: result.reason ?? (result.allowed ? "quota_available" : "quota_exceeded"),
    message: result.message ?? null,
    cost: 0,
    creditsBefore: 0,
    creditsAfter: 0,
    dailyUsed: result.dailyUsed,
    dailyLimit: result.dailyLimit,
    monthlyUsed: result.monthlyUsed,
    monthlyLimit: result.monthlyLimit,
    resetAt: result.resetAt?.toISOString() ?? null,
    watermarkEnabled: result.watermarkEnabled ?? false,
    fileSizeLimitMB: result.fileSizeLimitMB ?? 999999,
    plan,
    // Sıkıştırmada "hedef boyut" yalnız panelde belirlenen en düşük pakette ve üstünde (sunucu zorlaması; PDF sunucusu okur).
    targetSizeAllowed: await targetSizeAllowedFor(userId, plan),
    // Belge başına taranmış-sayfa (OCR) sınırı: paket merdiveninden (panelde değişir); PDF sunucusu ilk N sayfayı işler.
    ocrPageLimit: await ocrPageLimitFor(userId, plan),
  });
}

async function ocrPageLimitFor(userId: string, plan: string | null): Promise<number> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
  const book = await getTierBook();
  return book.ocrPageLimits[user?.role === "ADMIN" ? "BUSINESS" : tierOf(plan)];
}

async function targetSizeAllowedFor(userId: string, plan: string | null): Promise<boolean> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
  if (user?.role === "ADMIN") return true;
  const book = await getTierBook();
  return tierReaches(tierOf(plan), book.targetSizeMinPlan);
}

const trialToolSchema = z.string().trim().regex(/^[a-z0-9][a-z0-9-]{1,63}$/);

/**
 * GET /api/entitlement/trial-status?toolId=… — "ayda 1 deneme" durumu (ücretsiz üye).
 * Ekran işlemi başlatmadan ÖNCE kalan hakkı gösterir. `applies` false → bu kullanıcıya deneme kavramı yok
 * (ücretli plan / yönetici) ya da araç deneme listesinde değil.
 */
export async function trialStatusController(request: Request, response: Response) {
  const userId = request.authUser?.id;
  if (!userId) throw new HttpError(401, "Authentication is required.");
  const toolId = trialToolSchema.parse(request.query.toolId);
  const summary = await getQuotaSummary(userId);
  const book = await getTierBook();
  if (!summary || summary.isAdmin || summary.plan !== "FREE" || !book.monthlyTrialTools.includes(toolId)) {
    response.status(200).json({ applies: false });
    return;
  }
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { timezone: true } });
  const used = await trialUsesThisMonth(prisma, userId, toolId, user?.timezone || "Europe/Istanbul");
  const remaining = Math.max(0, MONTHLY_TRIAL_PER_TOOL - used);
  response.status(200).json({
    applies: true,
    limit: MONTHLY_TRIAL_PER_TOOL,
    used,
    remaining,
    starterPrice: await starterPriceLabel(),
    maxSidePx: STUDIO_TRIAL_MAX_SIDE_PX,
  });
}

/**
 * POST /api/entitlement/trial-use { toolId } — deneme hakkını kullanır (indirme anında çağrılır).
 * Ücretsiz üye: hak varsa işlem kaydı yazılır (ortak günlük/aylık haktan da düşer), yoksa 403 + açıklayıcı ileti.
 * Ücretli plan / yönetici: hiçbir şey yapılmaz (deneme kavramı yok).
 */
export async function trialUseController(request: Request, response: Response) {
  const userId = request.authUser?.id;
  if (!userId) throw new HttpError(401, "Authentication is required.");
  const toolId = trialToolSchema.parse((request.body as { toolId?: unknown })?.toolId);
  const summary = await getQuotaSummary(userId);
  if (!summary || summary.isAdmin || summary.plan !== "FREE") {
    response.status(200).json({ ok: true, applies: false });
    return;
  }
  const book = await getTierBook();
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { timezone: true } });
  const label = await starterPriceLabel();
  const decision = book.monthlyTrialTools.includes(toolId)
    ? await decideMonthlyTrial({
        db: prisma,
        userId,
        toolType: toolId,
        trialTools: book.monthlyTrialTools,
        timeZone: user?.timezone || "Europe/Istanbul",
        starterPriceLabel: label,
      })
    : null;
  if (!decision || !decision.allowed) {
    response.status(403).json({
      ok: false,
      reason: "tool_not_allowed_on_plan",
      message: decision && !decision.allowed ? decision.message : `Bu araç Başlangıç paketinde açık (${label}).`,
    });
    return;
  }
  const consumed = await checkAndIncrementQuota(userId, toolId, 1, 0);
  if (!consumed.allowed) {
    response.status(403).json({ ok: false, reason: consumed.reason, message: "Bugünkü ya da bu ayki işlem hakkın dolduğu için deneme şimdi kullanılamıyor." });
    return;
  }
  response.status(200).json({ ok: true, applies: true, remaining: 0, starterPrice: label });
}

/** POST /api/entitlement/charge-extra — toplu işlemin ek dosyaları için hak düşer. */
export async function chargeExtraController(request: Request, response: Response) {
  const userId = request.authUser?.id;
  if (!userId) {
    throw new HttpError(401, "Authentication is required.");
  }
  const { toolId, files } = z
    .object({ toolId: z.string().trim().min(1).max(64), files: z.number().int().min(2).max(MAX_SERVER_BATCH) })
    .parse(request.body);
  const charged = await chargeExtraOperations(userId, (files - 1) * operationWeight(toolId));
  response.status(200).json({ ok: true, charged });
}

/**
 * POST /api/entitlement/consume
 *
 * Records the operation in OperationLog and increments quota counters.
 */
export async function entitlementConsumeController(
  request: Request,
  response: Response,
) {
  const userId = request.authUser?.id;
  if (!userId) {
    throw new HttpError(401, "Authentication is required.");
  }

  const { toolId } = entitlementBodySchema.parse(request.body);
  const fileCount = typeof request.body.fileCount === "number" ? request.body.fileCount : 1;
  const totalSizeMB = typeof request.body.totalSizeMB === "number" ? request.body.totalSizeMB : 0;
  const processingTimeMs = typeof request.body.processingTimeMs === "number"
    ? request.body.processingTimeMs
    : undefined;

  const quotaCheck = await checkAndIncrementQuota(userId, toolId, fileCount, totalSizeMB, processingTimeMs);
  if (!quotaCheck.allowed) {
    response.status(200).json({
      status: "denied",
      allowed: false,
      reason: quotaCheck.reason,
      transactionId: null,
      cost: 0,
      creditsBefore: 0,
      creditsAfter: 0,
    });
    return;
  }

  const summary = await getQuotaSummary(userId);

  response.status(200).json({
    status: "ok",
    allowed: true,
    reason: "quota_available",
    transactionId: null,
    cost: 0,
    creditsBefore: 0,
    creditsAfter: 0,
    dailyUsed: summary?.daily.used,
    dailyLimit: summary?.daily.limit,
    monthlyUsed: summary?.monthly.used,
    monthlyLimit: summary?.monthly.limit,
  });
}

/**
 * GET /api/entitlement/balance
 *
 * Returns quota summary (replaces old credit balance endpoint).
 */
export async function entitlementBalanceController(
  request: Request,
  response: Response,
) {
  const userId = request.authUser?.id;
  if (!userId) {
    throw new HttpError(401, "Authentication is required.");
  }

  const summary = await getQuotaSummary(userId);
  if (!summary) {
    throw new HttpError(404, "User or organization not found.");
  }

  // Hoş geldin hediyesi / satın alınmış AI kredisi (ücretsiz üyede AI araçlarını açar).
  const aiBonusCredits = await getSpendableBonus(userId, summary.plan, request.authUser?.role);

  // Ücretli planlar için abonelik başlangıç ve bitiş tarihleri
  let subscriptionExpiry: string | null = null;
  let subscriptionStartedAt: string | null = null;
  if (summary.plan !== "FREE" && !summary.isAdmin) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { organizationId: true },
    });
    if (user?.organizationId) {
      const org = await prisma.organization.findUnique({
        where: { id: user.organizationId },
        select: { subscriptionExpiry: true },
      });
      subscriptionExpiry = org?.subscriptionExpiry?.toISOString() ?? null;
      // Admin hediyesi planlar ~100 yıl sonrası bir tarih taşır; gerçek dönem sonu olmadığı için gösterilmez.
      if (org?.subscriptionExpiry && org.subscriptionExpiry.getTime() > Date.now() + 50 * 365 * 24 * 60 * 60 * 1000) {
        subscriptionExpiry = null;
      }
    }
    // Dönem başlangıcı: son tamamlanmış ödemenin tarihi
    const lastCheckout = await prisma.paymentCheckout.findFirst({
      where: { userId, status: "completed" },
      orderBy: { completedAt: "desc" },
      select: { completedAt: true, createdAt: true },
    });
    if (lastCheckout) {
      subscriptionStartedAt = (lastCheckout.completedAt ?? lastCheckout.createdAt).toISOString();
    }
  }

  response.status(200).json({
    plan: summary.plan,
    daily: summary.daily,
    monthly: summary.monthly,
    watermarkEnabled: summary.watermarkEnabled,
    batchLimit: summary.batchLimit,
    fileSizeLimitMB: summary.fileSizeLimitMB,
    isAdmin: summary.isAdmin,
    subscriptionExpiry,
    subscriptionStartedAt,
    // Süreli (geçici) plan: bitiş tarihi + bitince dönülecek plan (yoksa null).
    overrideExpiresAt: summary.overrideExpiresAt,
    basePlan: summary.basePlan,
    aiBonusCredits,
  });
}

/**
 * GET /api/entitlement/transactions → operation log (replaces credit transactions)
 */
export async function entitlementTransactionsController(
  request: Request,
  response: Response,
) {
  const userId = request.authUser?.id;
  if (!userId) {
    throw new HttpError(401, "Authentication is required.");
  }

  const rawLimit = request.query.limit;
  const parsedLimit =
    typeof rawLimit === "string" ? Number.parseInt(rawLimit, 10) : NaN;
  const limit = Number.isFinite(parsedLimit) ? Math.trunc(parsedLimit) : 10;
  const take = Math.min(Math.max(1, limit), 100);

  const user = await prisma.user.findUnique({
    where: { id: userId },
  });

  const rows = await prisma.operationLog.findMany({
    where: { userId, organizationId: user?.organizationId ?? "" },
    orderBy: { createdAt: "desc" },
    take,
    select: {
      id: true,
      toolType: true,
      fileCount: true,
      totalFileSizeMB: true,
      status: true,
      createdAt: true,
    },
  });

  response.status(200).json(
    rows.map((r: { id: string; toolType: string; fileCount: number; totalFileSizeMB: number; status: string; createdAt: Date }) => ({
      id: r.id,
      toolType: r.toolType,
      fileCount: r.fileCount,
      totalFileSizeMB: r.totalFileSizeMB,
      status: r.status,
      createdAt: r.createdAt.toISOString(),
    })),
  );
}

/** POST /api/entitlement/download-log */
export async function downloadLogCreateController(
  request: Request,
  response: Response,
) {
  const userId = request.authUser?.id;
  if (!userId) throw new HttpError(401, "Authentication is required.");
  const body = downloadLogCreateSchema.parse(request.body);
  const ua = request.headers["user-agent"];
  const row = await prisma.downloadLog.create({
    data: {
      userId,
      isDemo: await isDemoUser(userId),
      resultId: body.resultId,
      toolId: body.toolId,
      clientIp: clientIpFromRequest(request),
      userAgent: typeof ua === "string" ? ua.slice(0, 1024) : null,
    },
  });
  response.status(201).json({ id: row.id, status: row.status });
}

/**
 * POST /api/entitlement/download-log/:id/ack
 *
 * Kota (günlük/aylık kullanım) BU NOKTADA düşülür: tarayıcı dosyayı gerçekten
 * indirdiğini onayladığında. İndirme başında değil — böylece ağ hatası/iptal
 * durumunda kullanıcının hakkı boşa yanmaz.
 *
 * Atomik `updateMany (status != SUCCESS)` ile yalnızca İLK ack kotayı düşürür;
 * yeniden gönderilen ack'ler (idempotent) tekrar düşürmez.
 */
export async function downloadLogAckController(
  request: Request,
  response: Response,
) {
  const userId = request.authUser?.id;
  if (!userId) throw new HttpError(401, "Authentication is required.");
  const idParse = z.string().cuid().safeParse(request.params["id"]);
  if (!idParse.success) throw new HttpError(400, "Invalid log id.");
  const found = await prisma.downloadLog.findFirst({
    where: { id: idParse.data, userId },
  });
  if (!found) throw new HttpError(404, "Log not found.");
  if (found.status === "SUCCESS") {
    response.status(200).json({ ok: true, already: true });
    return;
  }

  // Yarış koşulunu önle: sadece status henüz SUCCESS değilse SUCCESS'e çek.
  // count === 0 ise başka bir eşzamanlı ack kazanmıştır → kotayı tekrar düşürme.
  const claimed = await prisma.downloadLog.updateMany({
    where: { id: idParse.data, userId, status: { not: "SUCCESS" } },
    data: { status: "SUCCESS", ackedAt: new Date() },
  });
  if (claimed.count === 0) {
    response.status(200).json({ ok: true, already: true });
    return;
  }

  // Onaylanan indirme için kotayı şimdi düş (operasyon kaydı + sayaç artışı).
  // checkAndIncrementQuota admin/team/ücretsiz organizasyon mantığını içerir;
  // denied dönerse (örn. arada limit doldu) dosya zaten indirildiği için
  // bunu engelleyemeyiz — sadece loglar, ack yine başarılı sayılır.
  let quota: Awaited<ReturnType<typeof checkAndIncrementQuota>> | null = null;
  try {
    quota = await checkAndIncrementQuota(userId, found.toolId, 1, 0);
  } catch (err) {
    // Kota düşümü başarısız olsa bile ack'i geri almıyoruz (dosya teslim edildi).
    if (process.env.NODE_ENV !== "production") {
      console.warn("[entitlement] ack-time quota increment failed", err);
    }
  }

  response.status(200).json({
    ok: true,
    quotaCounted: quota?.allowed ?? false,
    dailyUsed: quota?.dailyUsed,
    dailyLimit: quota?.dailyLimit,
    monthlyUsed: quota?.monthlyUsed,
    monthlyLimit: quota?.monthlyLimit,
  });
}

/**
 * POST /api/entitlement/internal/editor-download
 *
 * PDF Düzenle indirme sayacı — SADECE dahili (FastAPI worker) çağrısı içindir.
 * `X-Internal-Secret` başlığı ile korunur (kullanıcı JWT'si gerekmez; misafir de sayılır).
 * Gövde: `{ idKey }` (Python'da güvenilir türetilir). Kararı 200 ile döndürür;
 * limit dolsa bile 200 döner (`allowed:false`) → Python 429'a çevirir.
 */
export async function editorDownloadConsumeController(
  request: Request,
  response: Response,
) {
  if (!(process.env.INTERNAL_SERVICE_SECRET ?? "").trim()) {
    throw new HttpError(503, "Internal service secret not configured.");
  }
  // Sabit zamanlı karşılaştırma (ortak yardımcı). Eskiden `provided !== secret`
  // ile doğrudan kıyaslanıyordu; bu sır artık IP rate-limit muafiyeti de
  // verdiği için zamanlama sızıntısı saldırgan açısından daha değerli.
  if (!requestHasInternalServiceSecret(request)) {
    throw new HttpError(403, "Forbidden.");
  }
  const idKey = typeof request.body?.idKey === "string" ? request.body.idKey.trim() : "";
  if (!idKey || !(idKey.startsWith("u:") || idKey.startsWith("g:")) || idKey.length > 80) {
    throw new HttpError(400, "Invalid idKey.");
  }
  // peek=true → yalnız oku (düşme): işlem başlamadan önce hak ön kontrolü.
  const plan = typeof request.body?.plan === "string" ? request.body.plan.toUpperCase() : undefined;
  const decision = request.body?.peek === true ? await peekEditorDownload(idKey, plan) : await consumeEditorDownload(idKey, plan);
  response.status(200).json(decision);
}

const outputRecordSchema = z.object({
  userId: z.string().min(1).max(64),
  toolId: z.string().min(1).max(64),
  resultId: z.string().min(1).max(256),
  sha256: z.string().regex(/^[0-9a-f]{64}$/i),
  sizeBytes: z.number().int().min(0).max(2_000_000_000),
  producedAt: z.number().positive().optional(),
});

/**
 * POST /api/entitlement/internal/output-record
 *
 * Sunucunun ürettiği çıktı dosyasının SHA-256 parmak izini kaydeder (dosya içeriği ASLA
 * saklanmaz). Anlaşmazlıkta "elindeki dosya bizim ürettiğimizle aynı mı?" sorusunu yanıtlar.
 * Yalnızca FastAPI worker çağırır (X-Internal-Secret). Aynı (userId, resultId) tekrar gelirse
 * ilk kayıt korunur (kanıt değiştirilemez).
 */
export async function outputRecordController(request: Request, response: Response) {
  if (!(process.env.INTERNAL_SERVICE_SECRET ?? "").trim()) {
    throw new HttpError(503, "Internal service secret not configured.");
  }
  if (!requestHasInternalServiceSecret(request)) {
    throw new HttpError(403, "Forbidden.");
  }
  const body = outputRecordSchema.parse(request.body);
  const user = await prisma.user.findUnique({ where: { id: body.userId }, select: { id: true, plan: true } });
  if (!user) {
    // Misafir/bilinmeyen kimlik: kayıt tutulmaz (hata değil).
    response.status(200).json({ ok: true, recorded: false });
    return;
  }
  try {
    await prisma.outputRecord.create({
      data: {
        userId: user.id,
        isDemo: await isDemoUser(user.id),
        toolId: body.toolId,
        resultId: body.resultId,
        fileSha256: body.sha256.toLowerCase(),
        fileSizeBytes: body.sizeBytes,
        planAtTime: user.plan,
        producedAt: body.producedAt ? new Date(body.producedAt * 1000) : null,
      },
    });
  } catch (err) {
    // Benzersizlik çakışması: kayıt zaten var → ilk kayıt korunur.
    if ((err as { code?: string }).code !== "P2002") throw err;
    response.status(200).json({ ok: true, recorded: false, already: true });
    return;
  }
  response.status(201).json({ ok: true, recorded: true });
}

const serviceEventSchema = z.object({
  kind: z.enum(["heartbeat", "http_5xx", "tool_call"]),
  component: z.literal("pdf"),
  ok: z.boolean().optional(),
  latencyMs: z.number().int().min(0).max(600_000).optional(),
  path: z.string().max(300).optional(),
  status: z.number().int().min(100).max(599).optional(),
  // Kalp atışı ekleri: süreç kimliği (yeniden başlatma tespiti), bellek, sürmekte olan işlemler.
  bootId: z.string().max(64).optional(),
  rssMb: z.number().min(0).max(100_000).optional(),
  inflight: z
    .array(
      z.object({
        tool: z.string().max(200),
        ageSec: z.number().min(0).max(100_000),
        sizeKb: z.number().min(0).max(10_000_000).nullable().optional(),
        token: z.string().max(4000).optional(),
      }),
    )
    .max(20)
    .optional(),
  // Araç çağrısı: süre, dosya boyutu ve (doğrulanıp atılacak) oturum anahtarı.
  durationMs: z.number().min(0).max(3_600_000).optional(),
  sizeKb: z.number().min(0).max(10_000_000).optional(),
  token: z.string().max(4000).optional(),
}).refine((b) => b.kind !== "http_5xx" || b.status === undefined || b.status >= 500, { message: "http_5xx için durum 500+ olmalı." });

/**
 * POST /api/entitlement/internal/service-event — PDF API'nin kalp atışı ve 5xx bildirimi (X-Internal-Secret).
 * Kişisel veri/dosya içeriği kabul edilmez; yalnız bileşen, durum, yol (kimlikler maskeli) ve durum kodu.
 */
export async function serviceEventController(request: Request, response: Response) {
  if (!(process.env.INTERNAL_SERVICE_SECRET ?? "").trim()) {
    throw new HttpError(503, "Internal service secret not configured.");
  }
  if (!requestHasInternalServiceSecret(request)) {
    throw new HttpError(403, "Forbidden.");
  }
  const body = serviceEventSchema.parse(request.body);
  if (body.kind === "heartbeat") {
    await notePdfHeartbeat(body.ok !== false, body.latencyMs, Date.now(), {
      ...(body.bootId ? { bootId: body.bootId } : {}),
      ...(body.rssMb !== undefined ? { rssMb: body.rssMb } : {}),
      ...(body.inflight ? { inflight: body.inflight.map((i) => ({ tool: i.tool, ageSec: i.ageSec, sizeKb: i.sizeKb ?? null, ...(i.token ? { token: i.token } : {}) })) } : {}),
    });
  } else if (body.kind === "tool_call") {
    if (body.path && body.status) {
      await recordToolCall({
        tool: body.path,
        status: body.status,
        ...(body.durationMs !== undefined ? { durationMs: body.durationMs } : {}),
        ...(body.sizeKb !== undefined ? { sizeKb: body.sizeKb } : {}),
        ...(body.token ? { token: body.token } : {}),
      });
    }
  } else if (body.path && body.status && body.status >= 500) {
    await recordHttpFailure("pdf", body.path, body.status);
  }
  response.status(200).json({ ok: true });
}
