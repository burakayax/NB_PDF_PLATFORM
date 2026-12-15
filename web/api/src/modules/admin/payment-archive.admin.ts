import type { Request, Response } from "express";
import { z } from "zod";
import { HttpError } from "../../lib/http-error.js";
import { prisma } from "../../lib/prisma.js";
import { logAdminAudit } from "./admin-audit.service.js";

/**
 * YÖNETİM — ÖDEME ARŞİVLEME (yalnız görünürlük işareti).
 *
 * POST /api/admin/payments/archive     gövde: { conversationIds: string[], acknowledgePaid?: boolean }
 *                                      ya da  { bulk: "failed" }  (başarısız + süresi dolanların hepsi)
 * POST /api/admin/payments/unarchive   gövde: { conversationIds: string[] }
 *
 * Ödeme kaydına, faturaya, iade/itiraz kanıtına ve gelir toplamlarına DOKUNMAZ; ayrı tabloya (payment_archives)
 * "listeden gizle" işareti yazar. Her işlem yönetici denetim kaydına (AdminAuditLog) düşer: kim, ne zaman, hangi siparişler.
 *
 * Kural: "Ödendi" veya "İade edildi" bir kaydı arşivlemek serbesttir ama gerçek bir satışı gizlediği için
 * `acknowledgePaid: true` (ekrandaki uyarının onayı) istenir. Toplu "başarısızları arşivle" ödenmiş kayda hiç dokunmaz.
 */

const MAX_IDS = 200;
const FAILED_STATUSES = ["failed", "expired"];
const PAID_STATUSES = ["completed", "refunded"];

const archiveSchema = z.union([
  z.object({
    conversationIds: z.array(z.string().trim().min(1).max(200)).min(1).max(MAX_IDS),
    acknowledgePaid: z.boolean().optional(),
  }),
  z.object({ bulk: z.literal("failed") }),
]);
const unarchiveSchema = z.object({ conversationIds: z.array(z.string().trim().min(1).max(200)).min(1).max(MAX_IDS) });

function actorOf(request: Request) {
  const id = request.authUser?.id;
  const email = request.authUser?.email;
  if (!id || !email) throw new HttpError(401, "Authentication is required.");
  return { userId: id, email };
}

export async function adminArchivePaymentsController(request: Request, response: Response) {
  const actor = actorOf(request);
  const parsed = archiveSchema.safeParse(request.body ?? {});
  if (!parsed.success) throw new HttpError(400, "Geçersiz istek.");
  const body = parsed.data;

  let ids: string[];
  if ("bulk" in body) {
    const failed = await prisma.paymentCheckout.findMany({
      where: { status: { in: FAILED_STATUSES } },
      select: { conversationId: true },
    });
    ids = failed.map((r) => r.conversationId);
  } else {
    ids = [...new Set(body.conversationIds)];
    const paid = await prisma.paymentCheckout.count({
      where: { conversationId: { in: ids }, status: { in: PAID_STATUSES } },
    });
    if (paid > 0 && !body.acknowledgePaid) {
      throw new HttpError(409, "Seçilenlerde ödenmiş veya iade edilmiş satış var; gizlemeyi onaylamanız gerekir.");
    }
  }

  const existing = new Set(
    (await prisma.paymentArchive.findMany({ where: { conversationId: { in: ids } }, select: { conversationId: true } })).map(
      (a) => a.conversationId,
    ),
  );
  const real = new Set(
    (await prisma.paymentCheckout.findMany({ where: { conversationId: { in: ids } }, select: { conversationId: true } })).map(
      (c) => c.conversationId,
    ),
  );
  const toArchive = ids.filter((id) => real.has(id) && !existing.has(id));
  if (toArchive.length > 0) {
    await prisma.paymentArchive.createMany({
      data: toArchive.map((conversationId) => ({
        conversationId,
        archivedByEmail: actor.email,
        archivedByUserId: actor.userId,
      })),
    });
    await logAdminAudit(
      actor,
      "payment.archive",
      toArchive.length === 1 ? toArchive[0]! : null,
      `${toArchive.length} ödeme listeden gizlendi (arşivlendi)${"bulk" in body ? " — başarısızların toplu arşivi" : ""}.`,
      { conversationIds: toArchive.slice(0, 100), count: toArchive.length },
    );
  }
  response.json({ ok: true, archived: toArchive.length, alreadyArchived: ids.filter((id) => existing.has(id)).length });
}

export async function adminUnarchivePaymentsController(request: Request, response: Response) {
  const actor = actorOf(request);
  const parsed = unarchiveSchema.safeParse(request.body ?? {});
  if (!parsed.success) throw new HttpError(400, "Geçersiz istek.");
  const ids = [...new Set(parsed.data.conversationIds)];
  const res = await prisma.paymentArchive.deleteMany({ where: { conversationId: { in: ids } } });
  if (res.count > 0) {
    await logAdminAudit(
      actor,
      "payment.unarchive",
      res.count === 1 ? ids[0]! : null,
      `${res.count} ödeme arşivden geri alındı (listede yeniden görünür).`,
      { conversationIds: ids.slice(0, 100), count: res.count },
    );
  }
  response.json({ ok: true, restored: res.count });
}
