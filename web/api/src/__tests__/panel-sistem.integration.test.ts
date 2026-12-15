/** Yasal kayıtlar (onay defteri arşivi/süzgeçleri), işlem günlüğü süzgeçleri ve sistem özeti kuralları. */
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const apiRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const dbDir = mkdtempSync(join(tmpdir(), "nbpdf-panelsistem-"));
process.env.DATABASE_URL = `file:${join(dbDir, "ps.db").split(sep).join("/")}`;
execFileSync(process.execPath, [join(apiRoot, "node_modules", "prisma", "build", "index.js"), "db", "push"], {
  cwd: apiRoot,
  env: process.env,
  stdio: "pipe",
});

const { prisma } = await import("../lib/prisma.js");
const { buildConsentWhere, parseConsentFilters } = await import("../modules/email/email-compliance.admin.routes.js");
const { buildAuditWhere, auditSearchSchema, auditGroupOf } = await import("../modules/admin/audit-log-search.admin.js");
const { buildOverview, adviceFor } = await import("../modules/autoheal/system-overview.js");

const d = (iso: string) => new Date(iso);

describe("onay defteri: süzgeç ve arşiv", () => {
  it("süzgeçler doğru satırları getirir; arşiv yalnız gizler, kayıt aynen kalır", async () => {
    const mk = (email: string, granted: boolean, source: string, at: string) =>
      prisma.marketingConsentLog.create({
        data: { userId: `u-${email}`, email, granted, source, consentText: "Metin", ip: "1.2.3.4", createdAt: d(at) },
      });
    const a = await mk("a@t.test", true, "signup", "2026-12-01T10:00:00Z");
    const b = await mk("b@t.test", false, "unsubscribe_link", "2026-12-05T10:00:00Z");
    const c = await mk("c@t.test", true, "settings", "2026-12-10T10:00:00Z");
    const until = d("2026-12-05T10:00:00Z");
    const find = async (q: Record<string, unknown>) =>
      (await prisma.marketingConsentLog.findMany({ where: buildConsentWhere(parseConsentFilters(q), until) as never, orderBy: { createdAt: "asc" } })).map((r) => r.email);

    expect(await find({})).toEqual(["a@t.test", "b@t.test", "c@t.test"]);
    expect(await find({ kind: "revoked" })).toEqual(["b@t.test"]);
    expect(await find({ iys: "uploaded" })).toEqual(["a@t.test", "b@t.test"]);
    expect(await find({ iys: "pending" })).toEqual(["c@t.test"]);
    expect(await find({ source: "settings" })).toEqual(["c@t.test"]);
    expect(await find({ q: "b@" })).toEqual(["b@t.test"]);
    expect(await find({ from: "2026-12-02T00:00:00Z", to: "2026-12-06T00:00:00Z" })).toEqual(["b@t.test"]);

    // Arşivle: varsayılan listeden düşer, "yalnız arşiv" ve "hepsi" görür; satır DEĞİŞMEZ.
    const before = await prisma.marketingConsentLog.findUniqueOrThrow({ where: { id: b.id } });
    await prisma.marketingConsentArchive.create({ data: { logId: b.id, archivedByEmail: "admin@x.test" } });
    expect(await find({})).toEqual(["a@t.test", "c@t.test"]);
    expect(await find({ archived: "only" })).toEqual(["b@t.test"]);
    expect(await find({ archived: "all" })).toEqual(["a@t.test", "b@t.test", "c@t.test"]);
    const after = await prisma.marketingConsentLog.findUniqueOrThrow({ where: { id: b.id } });
    expect(after).toEqual(before);
    // İYS aktarım kuyruğu arşivden etkilenmez.
    const { readPendingBatch } = await import("../modules/email/iys-export.service.js");
    expect((await readPendingBatch()).pendingTotal).toBe(3);

    // Geri al
    await prisma.marketingConsentArchive.deleteMany({ where: { logId: b.id } });
    expect(await find({})).toHaveLength(3);
    expect(a.id).not.toBe(c.id);
  });
});

describe("işlem günlüğü süzgeçleri", () => {
  it("grup, yönetici, tarih ve metin süzgeci; sayfalama sunucuda", async () => {
    const mk = (action: string, email: string, at: string, summary = "x") =>
      prisma.adminAuditLog.create({ data: { userEmail: email, action, summary, createdAt: d(at) } });
    await mk("payment.refund", "a@t.test", "2026-12-01T10:00:00Z", "İade yapıldı");
    await mk("user.update", "b@t.test", "2026-12-02T10:00:00Z");
    await mk("social.publish", "a@t.test", "2026-12-03T10:00:00Z");
    await mk("tool_registry.update", "a@t.test", "2026-12-04T10:00:00Z");
    await mk("bilinmeyen.islem", "a@t.test", "2026-12-05T10:00:00Z");
    const run = async (q: Record<string, string>) =>
      (await prisma.adminAuditLog.findMany({ where: buildAuditWhere(auditSearchSchema.parse(q)) as never, orderBy: { createdAt: "asc" } })).map((r) => r.action);

    expect(await run({ group: "odeme" })).toEqual(["payment.refund"]);
    expect(await run({ group: "icerik" })).toEqual(["social.publish"]);
    expect(await run({ group: "diger" })).toEqual(["bilinmeyen.islem"]);
    expect(await run({ actor: "b@t.test" })).toEqual(["user.update"]);
    expect(await run({ q: "İade" })).toEqual(["payment.refund"]);
    expect(await run({ from: "2026-12-02T00:00:00.000Z", to: "2026-12-04T00:00:00.000Z" })).toEqual(["user.update", "social.publish"]);
    expect(auditGroupOf("email.iys.mark_uploaded")).toBe("yasal");
    expect(await prisma.adminAuditLog.count()).toBe(5); // hiçbir kayıt silinmedi
  });
});

describe("sistem özeti", () => {
  const base = {
    windowMinutes: 30, dbOk: true, dbLatencyMs: 4,
    api: { uptimePct: 100, downMinutes: 0, noSignalMinutes: 0 },
    pdf: { uptimePct: 100, downMinutes: 0, noSignalMinutes: 0 },
    paymentsEnabled: true, paymentErrors24h: 0, emailConfigured: true,
    autoHealEnabled: true, lastRunAt: "2026-12-15T10:00:00Z", incidents: [], now: new Date("2026-12-15T10:05:00Z"),
  };
  const inc = (severity: "low" | "medium" | "high" | "critical", status: "open" | "resolved" = "open", hidden = false) => ({
    id: "i" + severity, message: "m", source: null, url: null, stack: null, server: true, severity, count: 3, visitors: 2,
    firstSeenAt: "2026-12-15T09:00:00Z", lastSeenAt: "2026-12-15T10:00:00Z", status, notifiedSeverity: null, notifiedAt: null, hidden,
  });

  it("her şey yolundaysa yeşil", () => {
    expect(buildOverview(base).level).toBe("ok");
  });
  it("veritabanı yoksa kırmızı; açık ciddi hata kırmızı; gizlenen sayılmaz", () => {
    expect(buildOverview({ ...base, dbOk: false }).level).toBe("bad");
    expect(buildOverview({ ...base, incidents: [inc("high")] }).cards.find((c) => c.id === "errors")?.level).toBe("bad");
    expect(buildOverview({ ...base, incidents: [inc("high", "open", true)] }).level).toBe("ok");
    expect(buildOverview({ ...base, incidents: [inc("critical", "resolved")] }).level).toBe("ok");
  });
  it("orta hata, bayat analiz, izleme kapalı = sarı; ödeme kapalı = ölçülemedi (rengi bozmaz)", () => {
    expect(buildOverview({ ...base, incidents: [inc("medium")] }).level).toBe("warn");
    expect(buildOverview({ ...base, lastRunAt: "2026-12-15T08:00:00Z" }).level).toBe("warn");
    expect(buildOverview({ ...base, autoHealEnabled: false }).level).toBe("warn");
    const off = buildOverview({ ...base, paymentsEnabled: false });
    expect(off.cards.find((c) => c.id === "payment")?.level).toBe("unknown");
    expect(off.level).toBe("ok");
  });
  it("PDF servisi kapalı kalmışsa site kartı kırmızı; öneri metni üretilir", () => {
    expect(buildOverview({ ...base, pdf: { uptimePct: 80, downMinutes: 6, noSignalMinutes: 0 } }).cards[0]?.level).toBe("bad");
    expect(adviceFor({ severity: "critical", server: true, count: 1, visitors: 1 })).toMatch(/Acil/);
  });
});
