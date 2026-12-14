import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * "Ayda 1 deneme" yarışı — GERÇEK veritabanında (yerelde SQLite, üretimde PostgreSQL aynı kod).
 * Aynı kullanıcı aynı kilitli araçta aynı anda N istek atınca yalnız biri geçmeli.
 */
const { prisma } = await import("../lib/prisma.js");
const { checkAndIncrementQuota } = await import("../lib/quota.js");

const tag = `yaris${Date.now()}`;
let userId = "";
let orgId = "";

beforeAll(async () => {
  const org = await prisma.organization.create({ data: { name: tag, slug: tag, plan: "FREE" } });
  orgId = org.id;
  const user = await prisma.user.create({ data: { email: `${tag}@example.test`, organizationId: org.id } });
  userId = user.id;
});
afterAll(async () => {
  await prisma.operationLog.deleteMany({ where: { userId } });
  await prisma.user.deleteMany({ where: { id: userId } });
  await prisma.organization.deleteMany({ where: { id: orgId } });
});

describe("ayda 1 deneme: paralel isteklerle aşılamaz", () => {
  it("12 paralel istek → yalnız 1 geçer, 1 işlem kaydı yazılır", async () => {
    const results = await Promise.all(Array.from({ length: 12 }, () => checkAndIncrementQuota(userId, "grayscale-pdf", 1, 0)));
    expect(results.filter((r) => r.allowed)).toHaveLength(1);
    expect(results.filter((r) => !r.allowed).every((r) => r.reason === "tool_not_allowed_on_plan")).toBe(true);
    expect(await prisma.operationLog.count({ where: { userId, toolType: "grayscale-pdf" } })).toBe(1);
  }, 60_000);

  it("başka bir deneme aracının hakkı ayrıdır; kilitli olmayan araç etkilenmez", async () => {
    const other = await checkAndIncrementQuota(userId, "flip-pdf", 1, 0);
    expect(other.allowed).toBe(true);
    const normal = await Promise.all(Array.from({ length: 3 }, () => checkAndIncrementQuota(userId, "merge", 1, 0)));
    expect(normal.every((r) => r.allowed)).toBe(true);
  }, 60_000);
});
