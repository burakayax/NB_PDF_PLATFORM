/**
 * ROBOT "ANLAYAMADIM" DEFTERİ — gerçek (geçici) veritabanında kurallar.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const apiRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const dbDir = mkdtempSync(join(tmpdir(), "nbpdf-assistant-"));
process.env.DATABASE_URL = `file:${join(dbDir, "assistant.db").split(sep).join("/")}`;
execFileSync(process.execPath, [join(apiRoot, "node_modules", "prisma", "build", "index.js"), "db", "push"], {
  cwd: apiRoot,
  env: process.env,
  stdio: "pipe",
});

const { prisma } = await import("../lib/prisma.js");
const svc = await import("../modules/assistant/assistant.service.js");

describe("robot anlayamadığı sorular", () => {
  it("aynı cümle tekrar gelince yeni satır açılmaz, sayaç artar", async () => {
    expect(await svc.recordMiss("Faturamı yazdıramıyorum!")).toBe(true);
    expect(await svc.recordMiss("faturamı   yazdıramıyorum")).toBe(true);
    const list = await svc.listForAdmin();
    const row = list.open.find((r) => r.text.startsWith("Faturamı"))!;
    expect(row.count).toBe(2);
    expect(list.open.filter((r) => r.text.toLowerCase().includes("yazdıramıyorum"))).toHaveLength(1);
  });

  it("kişisel veri izi taşıyan ya da anlamsız cümleler kaydedilmez", async () => {
    for (const bad of ["bana ali@example.com adresinden yaz", "telefonum 0532 123 45 67 ara", "https://site.test/x", "ab", "!!! ???", "12345678901 kimlik"]) {
      expect(await svc.recordMiss(bad), bad).toBe(false);
    }
  });

  it("araca bağlanan soru herkese açık kural olur; geri alınınca kaybolur", async () => {
    const id = (await svc.listForAdmin()).open.find((r) => r.text.startsWith("Faturamı"))!.id;
    expect(await svc.mapMiss(id, { toolIds: svc.cleanToolIds(["compress-pdf", "KÖTÜ ID", "merge"]), phrase: "fatura yazdır", answer: "", target: "" })).toBe(true);
    expect(await svc.publicRules()).toEqual([{ phrase: "fatura yazdır", toolIds: ["compress-pdf", "merge"], answer: "", target: "" }]);
    expect((await svc.listForAdmin()).open.some((r) => r.id === id)).toBe(false);
    await svc.setStatus(id, "open");
    expect(await svc.publicRules()).toEqual([]);
  });

  it("karar verilmeyen eski kayıtlar silinir, araca bağlananlar kalır", async () => {
    await svc.recordMiss("eski bir soru örneği");
    await svc.recordMiss("bağlanmış eski soru");
    const mapped = await prisma.assistantMiss.findUnique({ where: { key: "bağlanmış eski soru" } });
    await svc.mapMiss(mapped!.id, { toolIds: ["merge"], phrase: "", answer: "", target: "" });
    const old = new Date(Date.now() - 100 * 24 * 60 * 60 * 1000);
    await prisma.assistantMiss.updateMany({ where: { key: { in: ["eski bir soru örneği", "bağlanmış eski soru"] } }, data: { lastAt: old } });
    expect(await svc.purgeOldMisses()).toBeGreaterThanOrEqual(1);
    expect(await prisma.assistantMiss.findUnique({ where: { key: "eski bir soru örneği" } })).toBeNull();
    expect(await prisma.assistantMiss.findUnique({ where: { key: "bağlanmış eski soru" } })).not.toBeNull();
  });

  it("yönetici cevap + sayfa hedefiyle kural yazar; araçsız kural da robota gider", async () => {
    expect(svc.cleanTarget("page:signup")).toBe("page:signup");
    expect(svc.cleanTarget("path:/blog/x")).toBe("path:/blog/x");
    expect(svc.cleanTarget("javascript:alert(1)")).toBe("");
    expect(svc.cleanTarget("https://kotu.example")).toBe("");
    expect(await svc.createRule({ toolIds: [], phrase: "hesap nasıl açarım", answer: "Üye olmak ücretsiz.", target: "page:signup" })).toBe("ok");
    expect(await svc.createRule({ toolIds: [], phrase: "a@b.com yaz", answer: "", target: "page:signup" })).toBe("junk");
    const rules = await svc.publicRules();
    expect(rules).toContainEqual({ phrase: "hesap nasıl açarım", toolIds: [], answer: "Üye olmak ücretsiz.", target: "page:signup" });
  });
});
