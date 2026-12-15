/** Robotun anlayamadığı sorular — yönetim uçları (`/api/admin/assistant`). */
import { Router } from "express";
import { z } from "zod";

import { asyncHandler } from "../../lib/async-handler.js";
import { HttpError } from "../../lib/http-error.js";
import { requireAdmin } from "../../middleware/admin.middleware.js";
import { cleanAnswer, cleanTarget, cleanToolIds, createRule, listForAdmin, mapMiss, removeMiss, setStatus } from "./assistant.service.js";

export const assistantAdminRouter: Router = Router();

// Admin koruması her yönlendiricide ayrı uygulanır (toolRatingAdminRouter gibi).
assistantAdminRouter.use(requireAdmin);

assistantAdminRouter.get(
  "/",
  asyncHandler(async (_request, response) => {
    response.json(await listForAdmin());
  }),
);

const ruleSchema = z.object({
  toolIds: z.array(z.string()).max(5).default([]),
  phrase: z.string().max(160).optional(),
  /** Robotun söyleyeceği cevap (yönetici yazar). */
  answer: z.string().max(600).optional(),
  /** "page:signup" ya da "path:/blog". */
  target: z.string().max(200).optional(),
});

/** Gövdeyi temizler; araç, sayfa ve cevaptan en az biri olmalı. */
function readRule(body: unknown) {
  const parsed = ruleSchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, "Bilgiler okunamadı.");
  const fields = {
    toolIds: cleanToolIds(parsed.data.toolIds),
    phrase: parsed.data.phrase ?? "",
    answer: cleanAnswer(parsed.data.answer),
    target: cleanTarget(parsed.data.target),
  };
  if (parsed.data.target && !fields.target) throw new HttpError(400, "Hedef sayfa geçersiz.");
  if (fields.toolIds.length === 0 && !fields.target && !fields.answer) throw new HttpError(400, "Bir cevap yazın ya da düğmenin nereye gideceğini seçin (araç ya da sayfa).");
  return fields;
}

assistantAdminRouter.post(
  "/:id/map",
  asyncHandler(async (request, response) => {
    const ok = await mapMiss(String(request.params.id), readRule(request.body));
    if (!ok) throw new HttpError(404, "Kayıt bulunamadı.");
    response.json({ ok: true });
  }),
);

/** Robotun hiç duymadığı bir soru için doğrudan kural ekle. */
assistantAdminRouter.post(
  "/",
  asyncHandler(async (request, response) => {
    const fields = readRule(request.body);
    if (fields.phrase.trim().length < 3) throw new HttpError(400, "Önce robotun duyacağı soruyu yazın.");
    if ((await createRule(fields)) === "junk") throw new HttpError(400, "Bu cümle kaydedilemez (çok kısa ya da kişisel bilgi içeriyor).");
    response.json({ ok: true });
  }),
);

assistantAdminRouter.post(
  "/:id/ignore",
  asyncHandler(async (request, response) => {
    if (!(await setStatus(String(request.params.id), "ignored"))) throw new HttpError(404, "Kayıt bulunamadı.");
    response.json({ ok: true });
  }),
);

/** Bağlanmış kuralı geri al: soru yeniden "karar bekleyen" olur. */
assistantAdminRouter.post(
  "/:id/reopen",
  asyncHandler(async (request, response) => {
    if (!(await setStatus(String(request.params.id), "open"))) throw new HttpError(404, "Kayıt bulunamadı.");
    response.json({ ok: true });
  }),
);

assistantAdminRouter.delete(
  "/:id",
  asyncHandler(async (request, response) => {
    if (!(await removeMiss(String(request.params.id)))) throw new HttpError(404, "Kayıt bulunamadı.");
    response.json({ ok: true });
  }),
);
