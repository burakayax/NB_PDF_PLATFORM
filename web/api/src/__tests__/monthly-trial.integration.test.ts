/**
 * AYDA 1 DENEME + TOPLU İŞLEM MERDİVENİ — gerçek (deneme) veritabanında uçtan uca.
 * Şema değişikliği YOK: deneme kullanımı OperationLog kayıtlarından okunur.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";

const apiRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const dbDir = mkdtempSync(join(tmpdir(), "nbpdf-trial-"));
process.env.DATABASE_URL = `file:${join(dbDir, "trial.db").split(sep).join("/")}`;
execFileSync(process.execPath, [join(apiRoot, "node_modules", "prisma", "build", "index.js"), "db", "push"], { cwd: apiRoot, env: process.env, stdio: "pipe" });

const { prisma } = await import("../lib/prisma.js");
const { checkQuota } = await import("../lib/quota.js");

const run = `trial-${Date.now()}`;
let seq = 0;
const userIds: string[] = [];
const orgIds: string[] = [];

async function makeUser(plan: "FREE" | "STARTER" | "PLUS") {
  seq += 1;
  const org = await prisma.organization.create({
    data: {
      name: `${run}-${seq}`,
      slug: `${run}-${seq}`,
      plan,
      monthlyOperationLimit: 250,
      fileSizeLimitMB: plan === "FREE" ? 80 : 150,
      batchLimit: plan === "PLUS" ? 5 : 1,
      subscriptionStatus: plan === "FREE" ? "none" : "active",
      subscriptionExpiry: plan === "FREE" ? null : new Date(Date.now() + 30 * 86_400_000),
    },
  });
  orgIds.push(org.id);
  const user = await prisma.user.create({ data: { email: `${run}-${seq}@example.test`, passwordHash: "x", plan, organizationId: org.id } });
  userIds.push(user.id);
  return { user, org };
}

afterAll(async () => {
  await prisma.operationLog.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.$disconnect();
  try {
    rmSync(dbDir, { recursive: true, force: true });
  } catch {
    /* Windows dosyayı kısa süre kilitli tutabilir */
  }
});

describe("ücretsiz üye: kilitli Başlangıç aracında ayda 1 deneme", () => {
  it("ilk kullanım serbest, işlem kaydından sonra aynı ay ikinci kullanım reddedilir", async () => {
    const { user, org } = await makeUser("FREE");
    expect((await checkQuota(user.id, "encrypt", 1, 1)).allowed).toBe(true);
    await prisma.operationLog.create({ data: { userId: user.id, organizationId: org.id, toolType: "encrypt", status: "SUCCESS" } });
    const second = await checkQuota(user.id, "encrypt", 1, 1);
    expect(second.allowed).toBe(false);
    expect(second.reason).toBe("tool_not_allowed_on_plan");
    expect(second.message).toContain("deneme hakkın bitti");
    // Başka kilitli araçta kendi denemesi duruyor.
    expect((await checkQuota(user.id, "watermark", 1, 1)).allowed).toBe(true);
  });

  it("Plus-kilitli araçta (PDF/A) deneme YOK", async () => {
    const { user } = await makeUser("FREE");
    const r = await checkQuota(user.id, "pdf-to-pdfa", 1, 1);
    expect(r.allowed).toBe(false);
    expect(r.message).toBeUndefined();
  });

  it("başarısız işlem denemeyi yakmaz", async () => {
    const { user, org } = await makeUser("FREE");
    await prisma.operationLog.create({ data: { userId: user.id, organizationId: org.id, toolType: "resize-pdf", status: "FAILED" } });
    expect((await checkQuota(user.id, "resize-pdf", 1, 1)).allowed).toBe(true);
  });

  it("Başlangıç üyesi o araçları sınırsız (günlük hak içinde) kullanır; Plus-kilitli olanı kullanamaz", async () => {
    const { user, org } = await makeUser("STARTER");
    await prisma.operationLog.create({ data: { userId: user.id, organizationId: org.id, toolType: "grayscale-pdf", status: "SUCCESS" } });
    expect((await checkQuota(user.id, "grayscale-pdf", 1, 1)).allowed).toBe(true);
    expect((await checkQuota(user.id, "excel-to-pdf", 1, 1)).allowed).toBe(true);
    expect((await checkQuota(user.id, "pdf-to-pdfa", 1, 1)).allowed).toBe(false);
  });
});

describe("toplu işlem merdiveni sunucuda", () => {
  it("ücretsiz ve Başlangıç tek dosya, Plus 5 dosyaya kadar", async () => {
    const free = await makeUser("FREE");
    const starter = await makeUser("STARTER");
    const plus = await makeUser("PLUS");
    expect((await checkQuota(free.user.id, "compress", 2, 1)).reason).toBe("batch_not_allowed_on_plan");
    expect((await checkQuota(starter.user.id, "compress", 2, 1)).reason).toBe("batch_not_allowed_on_plan");
    expect((await checkQuota(plus.user.id, "compress", 5, 1)).allowed).toBe(true);
    expect((await checkQuota(plus.user.id, "compress", 6, 1)).reason).toBe("batch_limit_exceeded");
  });
});
