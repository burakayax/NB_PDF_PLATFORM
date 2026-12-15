/**
 * İşlem günlüğü — sayfalı ve süzgeçli okuma (`GET /api/admin/audit-log/search`).
 *
 * Günlük SALT OKUNUR: bu dosya hiçbir kaydı silmez ya da değiştirmez. Yalnız görünümü kolaylaştırır:
 * sunucu tarafı sayfalama, yönetici/işlem grubu/tarih/metin süzgeci.
 */
import type { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { HttpError } from "../../lib/http-error.js";

/** İşlem anahtarının başı → sade grup. Tanımsız olanlar "diger" grubunda toplanır. */
export const AUDIT_GROUPS: Record<string, { label: string; prefixes: string[] }> = {
  odeme: { label: "Ödeme ve kredi", prefixes: ["payment", "invoice", "refund", "credits", "dispute", "output_file"] },
  kullanici: { label: "Kullanıcı", prefixes: ["user", "usage", "demo", "blocked_email", "session", "GDPR"] },
  ayar: {
    label: "Ayar",
    prefixes: ["app_settings", "tool_registry", "editor", "guest", "autoheal", "plans", "system", "email.sender_identity", "RETENTION"],
  },
  icerik: { label: "İçerik ve sosyal medya", prefixes: ["social", "cms", "media", "TOOL_RATING"] },
  kampanya: { label: "Kampanya ve e-posta", prefixes: ["coupon", "email.broadcast", "marketing", "campaign"] },
  yasal: { label: "Yasal kayıtlar", prefixes: ["email.consent_log", "email.iys"] },
};

/** Bir işlem anahtarının hangi gruba girdiğini söyler (grup yoksa "diger"). */
export function auditGroupOf(action: string): string {
  for (const [id, g] of Object.entries(AUDIT_GROUPS)) {
    if (g.prefixes.some((p) => action.startsWith(p))) return id;
  }
  return "diger";
}

export const auditSearchSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional().default(25),
  offset: z.coerce.number().int().min(0).optional().default(0),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  actor: z.string().max(200).optional(),
  group: z.string().max(20).optional(),
  q: z.string().max(200).optional(),
});

export function buildAuditWhere(p: z.infer<typeof auditSearchSchema>): Record<string, unknown> {
  const and: Record<string, unknown>[] = [];
  if (p.from || p.to) {
    and.push({ createdAt: { ...(p.from ? { gte: new Date(p.from) } : {}), ...(p.to ? { lt: new Date(p.to) } : {}) } });
  }
  if (p.actor) and.push({ userEmail: p.actor });
  if (p.group) {
    if (p.group === "diger") {
      const all = Object.values(AUDIT_GROUPS).flatMap((g) => g.prefixes);
      and.push({ AND: all.map((x) => ({ NOT: { action: { startsWith: x } } })) });
    } else if (AUDIT_GROUPS[p.group]) {
      and.push({ OR: AUDIT_GROUPS[p.group]!.prefixes.map((x) => ({ action: { startsWith: x } })) });
    }
  }
  const term = p.q?.trim();
  if (term) {
    and.push({
      OR: [
        { userEmail: { contains: term } },
        { action: { contains: term } },
        { summary: { contains: term } },
        { targetKey: { contains: term } },
      ],
    });
  }
  return and.length ? { AND: and } : {};
}

export async function adminAuditSearchController(request: Request, response: Response) {
  const parsed = auditSearchSchema.safeParse(request.query);
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? "Geçersiz istek.");
  const p = parsed.data;
  const where = buildAuditWhere(p);

  const [rows, total, latest, actors] = await Promise.all([
    prisma.adminAuditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: p.offset, take: p.limit }),
    prisma.adminAuditLog.count({ where }),
    prisma.adminAuditLog.findFirst({ orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
    prisma.adminAuditLog.groupBy({ by: ["userEmail"], _count: { _all: true }, orderBy: { _count: { userEmail: "desc" } }, take: 100 }),
  ]);

  response.json({
    items: rows.map((r) => {
      let meta: unknown = null;
      try {
        meta = r.metaJson ? (JSON.parse(r.metaJson) as unknown) : null;
      } catch {
        meta = null;
      }
      return {
        id: r.id,
        createdAt: r.createdAt.toISOString(),
        userId: r.userId,
        userEmail: r.userEmail,
        action: r.action,
        targetKey: r.targetKey,
        summary: r.summary,
        meta,
        group: auditGroupOf(r.action),
      };
    }),
    total,
    offset: p.offset,
    limit: p.limit,
    latestAt: latest?.createdAt.toISOString() ?? null,
    actors: actors.map((a) => a.userEmail),
    groups: Object.entries(AUDIT_GROUPS).map(([id, g]) => ({ id, label: g.label })).concat([{ id: "diger", label: "Diğer" }]),
  });
}
