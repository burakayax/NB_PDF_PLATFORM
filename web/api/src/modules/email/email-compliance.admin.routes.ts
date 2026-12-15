/**
 * Ticari e-posta uyumu — yönetim uçları (`/api/admin/email-compliance`).
 *
 * İKİ İŞ:
 *   1. Gönderen kimliği (unvan/MERSİS ya da ad-soyad/T.C., iletişim, adres) —
 *      okuma ve kaydetme. Bu bilgiler tanıtım e-postalarının altında görünür
 *      ve eksikse ticari gönderim tamamen durur.
 *   2. Onay kanıt defteri — kim, ne zaman, hangi kanaldan onay verdi ya da
 *      listeden çıktı. Listelenir ve belge olarak indirilebilir.
 *
 * NEDEN AYRI DOSYA: Misafire açık uçlarla aynı yerde durursa biri yanlışlıkla
 * açık listeye ekleyebilir. Yönetim koruması her yönlendiricide AYRI uygulanır;
 * "/api/admin" kökünde toplu bir koruma YOK.
 */

import { Router } from "express";
import { z } from "zod";

import { asyncHandler } from "../../lib/async-handler.js";
import { HttpError } from "../../lib/http-error.js";
import { requireAdmin } from "../../middleware/admin.middleware.js";
import { prisma } from "../../lib/prisma.js";
import { logAdminAudit, type AdminActor } from "../admin/admin-audit.service.js";
import {
  iysUrgency,
  readPendingBatch,
  readUploadedUntil,
  toIysCsv,
  writeUploadedUntil,
} from "./iys-export.service.js";
import {
  missingSenderIdentityFields,
  readSenderIdentity,
  writeSenderIdentity,
} from "./sender-identity.service.js";

/** İşlemi yapan yöneticiyi kimliklendirir (denetim kaydı için). */
function adminActor(request: { authUser?: { id?: string; email?: string } }): AdminActor {
  const u = request.authUser;
  if (!u?.id || !u?.email) {
    throw new HttpError(401, "Yönetici oturumu gerekli.");
  }
  return { userId: u.id, email: u.email };
}

export const emailComplianceAdminRouter: Router = Router();

// Bu satır olmadan uçlar açıktır.
emailComplianceAdminRouter.use(requireAdmin);

/* ─── Gönderen kimliği ──────────────────────────────────────────────────── */

const identitySchema = z.object({
  legalName: z.string().max(200),
  entityType: z.enum(["company", "sole"]),
  mersisNo: z.string().max(40),
  taxNo: z.string().max(20),
  phone: z.string().max(40),
  contactEmail: z.string().max(200),
  postalAddress: z.string().max(500),
});

emailComplianceAdminRouter.get(
  "/identity",
  asyncHandler(async (_request, response) => {
    const identity = await readSenderIdentity();
    response.json({
      identity,
      missing: missingSenderIdentityFields(identity),
    });
  }),
);

emailComplianceAdminRouter.put(
  "/identity",
  asyncHandler(async (request, response) => {
    const parsed = identitySchema.safeParse(request.body);
    if (!parsed.success) {
      throw new HttpError(400, parsed.error.issues[0]?.message ?? "Geçersiz bilgi.");
    }

    const saved = await writeSenderIdentity(parsed.data);
    const missing = missingSenderIdentityFields(saved);

    await logAdminAudit(
      adminActor(request),
      "email.sender_identity.update",
      "sender_identity",
      `Gönderen kimliği güncellendi (${saved.entityType === "company" ? "şirket" : "şahıs"})`,
      { missingCount: missing.length },
    );

    response.json({ ok: true, identity: saved, missing });
  }),
);

/* ─── Onay kanıt defteri ────────────────────────────────────────────────── */

/** Bir sayfada en fazla kaç kayıt — tarayıcıyı boğmadan geniş pencere. */
const MAX_PAGE = 200;

type ConsentRow = {
  id: string;
  userId: string;
  email: string;
  granted: boolean;
  source: string;
  consentText: string | null;
  ip: string | null;
  userAgent: string | null;
  createdAt: Date;
};

/** Demo hesabı açılmış adresler (silinen demolarda da adres kalır). */
async function demoEmailSet(emails?: string[]): Promise<Set<string>> {
  const rows = await prisma.demoAccount.findMany({
    where: emails ? { emailSnapshot: { in: emails } } : {},
    select: { emailSnapshot: true },
  });
  return new Set(rows.map((r) => r.emailSnapshot.toLowerCase()));
}

/** Liste süzgeçleri. Hepsi isteğe bağlı; boş = o süzgeç yok. */
export type ConsentFilters = {
  q: string;
  demoOnly: boolean;
  /** "granted" = onay verildi, "revoked" = geri alındı. */
  kind: "" | "granted" | "revoked";
  /** "uploaded" = İYS'ye aktarıldı, "pending" = aktarım bekliyor. */
  iys: "" | "uploaded" | "pending";
  source: string;
  from: Date | null;
  to: Date | null;
  /** hide = arşivlenenler gizli (varsayılan), only = yalnız arşivlenenler, all = hepsi. */
  archived: "hide" | "only" | "all";
};

function parseDate(v: unknown): Date | null {
  if (typeof v !== "string" || !v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function parseConsentFilters(query: Record<string, unknown>): ConsentFilters {
  const kind = String(query.kind ?? "");
  const iys = String(query.iys ?? "");
  const archived = String(query.archived ?? "hide");
  return {
    q: String(query.q ?? ""),
    demoOnly: query.demo === "1",
    kind: kind === "granted" || kind === "revoked" ? kind : "",
    iys: iys === "uploaded" || iys === "pending" ? iys : "",
    source: String(query.source ?? "").slice(0, 60),
    from: parseDate(query.from),
    to: parseDate(query.to),
    archived: archived === "only" || archived === "all" ? archived : "hide",
  };
}

/**
 * Süzgeçlerden veritabanı koşulu üretir.
 * `uploadedUntil`: İYS'ye en son aktarılan zaman. Bu zamana kadarki (dahil) kayıtlar "aktarıldı" sayılır.
 */
export function buildConsentWhere(
  f: ConsentFilters,
  uploadedUntil: Date | null,
  demoEmails: string[] = [],
): Record<string, unknown> {
  const and: Record<string, unknown>[] = [];
  const term = f.q.trim();
  if (term) and.push({ OR: [{ email: { contains: term } }, { userId: { contains: term } }] });
  if (f.demoOnly) and.push({ email: { in: demoEmails } });
  if (f.kind) and.push({ granted: f.kind === "granted" });
  if (f.source) and.push({ source: f.source });
  if (f.from || f.to) {
    and.push({ createdAt: { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lt: f.to } : {}) } });
  }
  if (f.iys === "uploaded") {
    and.push(uploadedUntil ? { createdAt: { lte: uploadedUntil } } : { id: { in: [] } });
  } else if (f.iys === "pending") {
    if (uploadedUntil) and.push({ createdAt: { gt: uploadedUntil } });
  }
  if (f.archived === "hide") and.push({ archive: { is: null } });
  else if (f.archived === "only") and.push({ archive: { isNot: null } });
  return and.length ? { AND: and } : {};
}

async function whereFor(f: ConsentFilters) {
  const [uploadedUntil, demo] = await Promise.all([
    readUploadedUntil(),
    f.demoOnly ? demoEmailSet() : Promise.resolve(new Set<string>()),
  ]);
  return { where: buildConsentWhere(f, uploadedUntil, [...demo]), uploadedUntil };
}

emailComplianceAdminRouter.get(
  "/consents",
  asyncHandler(async (request, response) => {
    const rawLimit = Number(request.query.limit);
    const rawOffset = Number(request.query.offset);
    const limit = Math.min(Math.max(Number.isFinite(rawLimit) ? rawLimit : 50, 1), MAX_PAGE);
    const offset = Math.max(Number.isFinite(rawOffset) ? rawOffset : 0, 0);
    const { where, uploadedUntil } = await whereFor(parseConsentFilters(request.query));

    const [rows, total, grantedCount] = await Promise.all([
      prisma.marketingConsentLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: offset,
        take: limit,
        include: { archive: true },
      }),
      prisma.marketingConsentLog.count({ where }),
      prisma.marketingConsentLog.count({ where: { AND: [where, { granted: true }] } }),
    ]);

    const demo = await demoEmailSet(rows.map((r) => r.email));
    response.json({
      rows: rows.map(({ archive, ...r }) => ({
        ...r,
        isDemo: demo.has(r.email.toLowerCase()),
        archivedAt: archive?.archivedAt ?? null,
        iysStatus: uploadedUntil && r.createdAt.getTime() <= uploadedUntil.getTime() ? "uploaded" : "pending",
      })),
      total,
      offset,
      limit,
      totals: { granted: grantedCount, revoked: total - grantedCount },
      iysUploadedUntil: uploadedUntil?.toISOString() ?? null,
    });
  }),
);

/**
 * Satırları arşivle / arşivden çıkar.
 *
 * YASAL KURAL: arşiv yalnız GÖRÜNÜRLÜK işaretidir. Onay/ret kaydının kendisine (kişi, tarih, metin, IP)
 * dokunulmaz, silinmez; gönderim kapısı ve İYS aktarımı arşivden etkilenmez. Her işlem denetim
 * günlüğüne (kim, ne zaman, hangi kayıtlar) yazılır.
 */
const archiveSchema = z.object({
  ids: z.array(z.string().min(1).max(60)).min(1).max(500),
  archive: z.boolean(),
});

emailComplianceAdminRouter.post(
  "/consents/archive",
  asyncHandler(async (request, response) => {
    const parsed = archiveSchema.safeParse(request.body);
    if (!parsed.success) throw new HttpError(400, "Geçersiz istek.");
    const actor = adminActor(request);
    const ids = [...new Set(parsed.data.ids)];
    const existing = await prisma.marketingConsentLog.findMany({
      where: { id: { in: ids } },
      select: { id: true },
    });
    const valid = existing.map((r) => r.id);
    let changed = 0;
    if (parsed.data.archive) {
      const already = await prisma.marketingConsentArchive.findMany({
        where: { logId: { in: valid } },
        select: { logId: true },
      });
      const done = new Set(already.map((r) => r.logId));
      const todo = valid.filter((id) => !done.has(id));
      if (todo.length) {
        await prisma.marketingConsentArchive.createMany({
          data: todo.map((logId) => ({ logId, archivedByEmail: actor.email })),
        });
      }
      changed = todo.length;
    } else {
      const res = await prisma.marketingConsentArchive.deleteMany({ where: { logId: { in: valid } } });
      changed = res.count;
    }
    if (changed > 0) {
      await logAdminAudit(
        actor,
        parsed.data.archive ? "email.consent_log.archive" : "email.consent_log.unarchive",
        "consent_logs",
        `Onay kaydı ${parsed.data.archive ? "arşivlendi" : "arşivden çıkarıldı"} (${changed} kayıt; kayıt içeriği değişmedi)`,
        { count: changed, ids: valid.slice(0, 100) },
      );
    }
    response.json({ ok: true, changed });
  }),
);

/**
 * Defteri CSV olarak indirir — denetimde belge olarak sunulabilsin diye.
 *
 * NEDEN CSV: Hem Excel'de açılır hem düz metin olarak okunur; PDF üretmek için
 * ek bağımlılık gerekirdi ve resmî talepte istenen şey verinin kendisi, biçimi
 * değil. Arama filtresi uygulanmışsa yalnız eşleşen kayıtlar iner.
 */
emailComplianceAdminRouter.get(
  "/consents/export",
  asyncHandler(async (request, response) => {
    const filters = parseConsentFilters(request.query);
    const q = filters.q;
    const { where } = await whereFor(filters);
    const rows: ConsentRow[] = await prisma.marketingConsentLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
    });
    const demo = await demoEmailSet(rows.map((r) => r.email));

    const header = [
      "Kayıt No",
      "Kullanıcı Kimliği",
      "E-posta",
      "İşlem",
      "Kanal",
      "Onaylanan Metin",
      "IP Adresi",
      "Tarayıcı Bilgisi",
      "Tarih ve Saat",
      "Demo Hesabı",
    ];

    const csv = [header, ...rows.map((r) => [...toCsvRow(r), demo.has(r.email.toLowerCase()) ? "Evet" : "Hayır"])]
      .map((cols) => cols.map(csvCell).join(";"))
      .join("\r\n");

    const stamp = new Date().toISOString().slice(0, 10);
    response.setHeader("Content-Type", "text/csv; charset=utf-8");
    response.setHeader(
      "Content-Disposition",
      `attachment; filename="ticari-ileti-onay-kayitlari-${stamp}.csv"`,
    );
    // BOM: Excel'in Türkçe karakterleri doğru göstermesi için şart.
    response.send("﻿" + csv);

    await logAdminAudit(
      adminActor(request),
      "email.consent_log.export",
      "consent_logs",
      `Onay kayıtları dışa aktarıldı (${rows.length} kayıt)`,
      { count: rows.length, query: q || null },
    );
  }),
);

/* ─── İYS'ye yüklenecek onaylar ─────────────────────────────────────────── */

/** Bekleyen onaylar: sayı + önizleme (e-postalar tam görünür; yalnız yönetici görür). */
emailComplianceAdminRouter.get(
  "/iys/pending",
  asyncHandler(async (_request, response) => {
    const p = await readPendingBatch();
    const demo = await demoEmailSet(p.batch.map((r) => r.email));
    response.json({
      pendingTotal: p.pendingTotal,
      urgency: iysUrgency(p.oldestAt),
      oldestAt: p.oldestAt?.toISOString() ?? null,
      batchSize: p.batch.length,
      until: p.until?.toISOString() ?? null,
      uploadedUntil: p.uploadedUntil?.toISOString() ?? null,
      rows: p.batch.map((r) => ({
        email: r.email,
        granted: r.granted,
        at: r.at.toISOString(),
        isDemo: demo.has(r.email),
      })),
    });
  }),
);

/** İYS biçiminde CSV (en eski 50 adres). İndirmek işaretlemez. */
emailComplianceAdminRouter.get(
  "/iys/export",
  asyncHandler(async (_request, response) => {
    const p = await readPendingBatch();
    if (p.batch.length === 0) throw new HttpError(404, "İYS'ye yüklenecek yeni onay yok.");
    response.setHeader("Content-Type", "text/csv; charset=utf-8");
    response.setHeader(
      "Content-Disposition",
      `attachment; filename="iys-yukle-${new Date().toISOString().slice(0, 10)}.csv"`,
    );
    response.send(toIysCsv(p.batch));
  }),
);

const iysDoneSchema = z.object({ until: z.string().datetime() });

/** "İYS'ye yükledim" — bu zamana kadarki kayıtlar bekleyenlerden çıkar. */
emailComplianceAdminRouter.post(
  "/iys/mark-uploaded",
  asyncHandler(async (request, response) => {
    const parsed = iysDoneSchema.safeParse(request.body);
    if (!parsed.success) throw new HttpError(400, "Geçersiz zaman.");
    const until = new Date(parsed.data.until);
    const current = await readUploadedUntil();
    // Geriye gitmeye izin yok: yüklenmiş kayıtlar yeniden bekleyen olmasın.
    if (!current || until.getTime() > current.getTime()) {
      await writeUploadedUntil(until);
    }
    await logAdminAudit(
      adminActor(request),
      "email.iys.mark_uploaded",
      "iys_upload",
      "Onaylar İYS'ye yüklendi olarak işaretlendi",
      { until: until.toISOString() },
    );
    response.json({ ok: true });
  }),
);

const SOURCE_LABEL: Record<string, string> = {
  signup: "Kayıt formu",
  settings: "Hesap ayarları",
  unsubscribe_link: "E-postadaki çıkış bağlantısı",
  admin: "Yönetici işlemi",
  demo_first_login: "Demo ilk giriş onayı",
};

function toCsvRow(r: ConsentRow): string[] {
  return [
    r.id,
    r.userId,
    r.email,
    r.granted ? "Onay verildi" : "Onay geri alındı",
    SOURCE_LABEL[r.source] ?? r.source,
    r.consentText ?? "",
    r.ip ?? "",
    r.userAgent ?? "",
    r.createdAt.toISOString(),
  ];
}

/**
 * CSV hücresi kaçışı.
 *
 * Tırnak ikilenir ve hücre tırnağa alınır. Ayrıca `=`, `+`, `-`, `@` ile
 * başlayan değerlerin önüne tek tırnak konur: Excel bunları formül sanıp
 * çalıştırabiliyor ve kullanıcıdan gelen bir metin (tarayıcı bilgisi gibi)
 * bu karakterle başlayabilir.
 */
function csvCell(value: string): string {
  const risky = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${risky.replace(/"/g, '""')}"`;
}
