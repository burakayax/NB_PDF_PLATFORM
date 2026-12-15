import type { Request, Response } from "express";
import { z } from "zod";
import { HttpError } from "../../lib/http-error.js";
import { prisma } from "../../lib/prisma.js";
import { SITE_SETTING_KEYS } from "../../lib/site-setting-keys.js";
import { getSettingDirect, setSettingFromAdminPatch } from "../../lib/site-config.service.js";
import { logAdminAudit, type AdminActor } from "./admin-audit.service.js";

/**
 * "İçerik ve görseller" ekranının yan uçları:
 *  - ana sayfa yazılarının eski sürümleri (geri dönmek için, yayına çıkarmadan taslağa yüklenir)
 *  - görsellerin alt metni ve adı (görsel tablosuna kolon eklemeden, tek bir ayar kaydında tutulur)
 */

export const MEDIA_META_KEY = "media.meta";
const MAX_CMS_BYTES = 600_000;

export function assertValidCmsContent(content: unknown): asserts content is Record<string, unknown> {
  if (content === null || typeof content !== "object" || Array.isArray(content)) {
    throw new HttpError(400, "İçerik geçerli bir kayıt değil.");
  }
  if (JSON.stringify(content).length > MAX_CMS_BYTES) {
    throw new HttpError(413, "İçerik çok büyük.");
  }
}

export async function listCmsVersions(limit: number) {
  const rows = await prisma.settingRevision.findMany({
    where: { scope: SITE_SETTING_KEYS.CMS_CONTENT },
    orderBy: { createdAt: "desc" },
    take: Math.min(Math.max(limit, 1), 30),
  });
  return rows.map((r) => {
    let content: unknown = null;
    try {
      content = JSON.parse(r.previousJson) as unknown;
    } catch {
      content = null;
    }
    return {
      id: r.id,
      createdAt: r.createdAt.toISOString(),
      userEmail: r.userEmail,
      /** Bu kayıt, o kaydetme İŞLEMİNDEN ÖNCEKİ halidir. */
      content: content && typeof content === "object" && !Array.isArray(content) ? (content as Record<string, unknown>) : {},
    };
  });
}

export type MediaMetaEntry = { alt?: string; label?: string };

export async function readMediaMeta(): Promise<Record<string, MediaMetaEntry>> {
  const raw = await getSettingDirect(MEDIA_META_KEY);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }
  const out: Record<string, MediaMetaEntry> = {};
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (v && typeof v === "object") {
      const e = v as Record<string, unknown>;
      out[id] = {
        ...(typeof e.alt === "string" ? { alt: e.alt } : {}),
        ...(typeof e.label === "string" ? { label: e.label } : {}),
      };
    }
  }
  return out;
}

const metaBody = z.object({
  alt: z.string().trim().max(200).optional(),
  label: z.string().trim().max(80).optional(),
});

export async function putMediaMeta(id: string, body: unknown, actor: AdminActor) {
  const parsed = metaBody.safeParse(body);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message ?? "Geçersiz bilgi.");
  }
  const asset = await prisma.mediaAsset.findUnique({ where: { id }, select: { id: true } });
  if (!asset) {
    throw new HttpError(404, "Görsel bulunamadı.");
  }
  const all = await readMediaMeta();
  const next: MediaMetaEntry = { ...(all[id] ?? {}) };
  if (parsed.data.alt !== undefined) next.alt = parsed.data.alt;
  if (parsed.data.label !== undefined) next.label = parsed.data.label;
  if (!next.alt) delete next.alt;
  if (!next.label) delete next.label;
  if (Object.keys(next).length === 0) {
    delete all[id];
  } else {
    all[id] = next;
  }
  await setSettingFromAdminPatch(MEDIA_META_KEY, all);
  await logAdminAudit(actor, "media.meta", MEDIA_META_KEY, "Görsel adı / alt metni güncellendi");
  return next;
}

export async function cmsVersionsController(request: Request, response: Response) {
  const limit = Number(request.query.limit ?? 15);
  response.json({ items: await listCmsVersions(Number.isFinite(limit) ? limit : 15) });
}

export async function mediaMetaListController(_request: Request, response: Response) {
  response.json({ items: await readMediaMeta() });
}

export async function mediaMetaPutController(request: Request, response: Response) {
  const u = request.authUser;
  if (!u?.id || !u?.email) {
    throw new HttpError(401, "Authentication is required.");
  }
  const id = String(request.params.id ?? "");
  const entry = await putMediaMeta(id, request.body, { userId: u.id, email: u.email });
  response.json({ ok: true, meta: entry });
}
