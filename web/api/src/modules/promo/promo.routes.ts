/**
 * Vitrin duyurusu uçları.
 *   GET /api/public/promo  → ana sayfa kartı (herkese açık; kapalıysa { promo: null })
 *   GET/PUT /api/admin/promo → yönetim paneli (admin)
 */
import { Router } from "express";
import { z } from "zod";

import { asyncHandler } from "../../lib/async-handler.js";
import { HttpError } from "../../lib/http-error.js";
import { requireAdmin } from "../../middleware/admin.middleware.js";
import { logAdminAudit } from "../admin/admin-audit.service.js";
import { cleanPromoTarget, isShowable, normalizePromo, readPromo, writePromo } from "./promo.config.js";

export const promoPublicRouter: Router = Router();
promoPublicRouter.get(
  "/",
  asyncHandler(async (_request, response) => {
    response.set("Cache-Control", "public, max-age=60");
    const p = await readPromo();
    response.json({ promo: isShowable(p) ? p : null });
  }),
);

export const promoAdminRouter: Router = Router();
promoAdminRouter.use(requireAdmin);

promoAdminRouter.get(
  "/",
  asyncHandler(async (_request, response) => {
    response.json({ promo: await readPromo() });
  }),
);

const putSchema = z
  .object({
    enabled: z.boolean(),
    badgeTr: z.string().max(60),
    badgeEn: z.string().max(60),
    titleTr: z.string().max(200),
    titleEn: z.string().max(200),
    textTr: z.string().max(500),
    textEn: z.string().max(500),
    buttonTr: z.string().max(80),
    buttonEn: z.string().max(80),
    target: z.string().max(260),
  })
  .strict();

promoAdminRouter.put(
  "/",
  asyncHandler(async (request, response) => {
    const parsed = putSchema.safeParse(request.body);
    if (!parsed.success) throw new HttpError(400, "Bilgiler okunamadı.");
    if (parsed.data.target.trim() !== "" && !cleanPromoTarget(parsed.data.target)) {
      throw new HttpError(400, "Düğmenin gideceği yer geçersiz.");
    }
    const next = normalizePromo(parsed.data);
    if (next.enabled && (next.titleTr === "" || next.target === "")) {
      throw new HttpError(400, "Duyuruyu açmak için başlık yazın ve düğmenin gideceği yeri seçin.");
    }
    const saved = await writePromo(next);
    await logAdminAudit(
      { userId: request.authUser?.id ?? "", email: request.authUser?.email ?? "system" },
      "promo.update",
      "site.promo",
      saved.enabled ? "Vitrin duyurusu güncellendi (açık)" : "Vitrin duyurusu güncellendi (kapalı)",
      { target: saved.target, enabled: saved.enabled },
    );
    response.json({ promo: saved });
  }),
);
