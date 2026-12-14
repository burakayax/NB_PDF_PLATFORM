import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { TOOLS } from "../lib/toolCatalog";
import { HERO_CATS } from "../components/landing/heroToolCatalog";
import { SIDEBAR_TOOL_ORDER } from "../i18n/workspace";
import { PHOTO_TOOL_SLUGS } from "../seo/photoTools.mjs";
import { VIDEO_TOOL_SLUGS } from "../seo/videoTools.mjs";
import { pdfToolLabelTr as pdfToolLabel } from "../admin/lib/pdfToolLabels";
import { toolAccessBadge } from "../lib/toolAccess";
import { FLOWS } from "../lib/chain/flows";
import { buildToolAccessRows } from "../admin/lib/toolAccessRegistry";

/**
 * YENİ ARAÇ KONTROL LİSTESİ — OTOMATİK.
 *
 * Bir araç tek bir kayıt listesine eklendiğinde, görünmesi gereken HER yerde de görünmek zorundadır
 * (tam araç listesi, ana sayfadaki hızlı alan, üye kenar çubuğu, yönetim paneli "Araç erişimi", erişim rozeti).
 * Bu test kayıt listelerini kaynak alır ve eksik bir yüzey bulursa KIRMIZI olur; aracı eklerken
 * "hepsini yaptım mı?" diye bakmaya gerek kalmaz. Hiçbir araç kimliği testte elle yazılı DEĞİLDİR.
 */
const here = dirname(fileURLToPath(import.meta.url));

/** Sunucu kayıt listesi (`featureCatalog`): sunucuda çalışan her aracın kimliği. */
function serverFeatureCatalog(): string[] {
  const src = readFileSync(resolve(here, "../../../api/src/modules/subscription/subscription.config.ts"), "utf8");
  const start = src.indexOf("export const featureCatalog = [");
  const body = src.slice(src.indexOf("[", start), src.indexOf("] as const", start));
  return [...body.matchAll(/"([\w-]+)"/g)].map((m) => m[1]!);
}

const fullListIds = new Set(TOOLS.map((t) => t.id));
const heroIds = new Set<string>(
  HERO_CATS.flatMap((c) => c.items.map((it) => (it.k === "free" ? it.id : it.k === "editor" ? "pdf-duzenle" : (it as { slug: string }).slug))),
);
const sidebarIds = new Set<string>(SIDEBAR_TOOL_ORDER);

describe("yeni araç her yerde görünür", () => {
  it("sunucu kaydındaki her araç: tam listede VE üye kenar çubuğunda", () => {
    const server = serverFeatureCatalog();
    expect(server.length).toBeGreaterThan(20);
    expect(server.filter((id) => !fullListIds.has(id)), "tam listede yok").toEqual([]);
    expect(server.filter((id) => !sidebarIds.has(id)), "üye kenar çubuğunda yok").toEqual([]);
  });

  it("kenar çubuğundaki her araç sunucu kaydında ya da tam listede var", () => {
    const server = new Set(serverFeatureCatalog());
    expect([...sidebarIds].filter((id) => !server.has(id) && !fullListIds.has(id))).toEqual([]);
  });

  it("sunucu kaydındaki her aracın yönetim paneli etiketi var (Araç erişimi tablosunda ham kimlik görünmesin)", () => {
    const server = serverFeatureCatalog();
    expect(server.filter((id) => pdfToolLabel(id) === id)).toEqual([]);
  });

  it("üyeliksiz çalışan (free) her araç ana sayfa hızlı alanında da var", () => {
    expect(TOOLS.filter((t) => t.free).map((t) => t.id).filter((id) => !heroIds.has(id))).toEqual([]);
  });

  it("fotoğraf ve video/ses kayıtlarındaki her araç tam listede ve hızlı alanda var", () => {
    const registry = [...PHOTO_TOOL_SLUGS, ...VIDEO_TOOL_SLUGS] as string[];
    expect(registry.length).toBeGreaterThan(40);
    expect(registry.filter((id) => !fullListIds.has(id)), "tam listede yok").toEqual([]);
    expect(registry.filter((id) => !heroIds.has(id)), "hızlı alanda yok").toEqual([]);
  });

  it("tam listedeki her aracın TR+EN adı, açıklaması ve erişim rozeti var", () => {
    for (const t of TOOLS) {
      expect(t.tr.name.length, `${t.id} tr ad`).toBeGreaterThan(1);
      expect(t.en.name.length, `${t.id} en ad`).toBeGreaterThan(1);
      expect(t.tr.desc.length, `${t.id} tr açıklama`).toBeGreaterThan(5);
      expect(t.en.desc.length, `${t.id} en açıklama`).toBeGreaterThan(5);
      expect(toolAccessBadge(t, true).label.length, `${t.id} rozet`).toBeGreaterThan(0);
    }
  });

  it("aynı araç kimliği iki kez kayıtlı değil", () => {
    const ids = TOOLS.map((t) => t.id);
    expect(ids.length).toBe(new Set(ids).size);
  });
});

describe("öneri / zincir / ilgili araç listeleri aynı kayıttan türer", () => {
  it("hazır akışlardaki her adım tam listede var", () => {
    const missing = FLOWS.flatMap((f) => f.steps.filter((id) => !fullListIds.has(id)).map((id) => `${f.id}:${id}`));
    expect(missing).toEqual([]);
  });

  it("yönetim paneli 'Araç erişimi' satırları tam listeyle birebir aynı araçlar", () => {
    const rows = buildToolAccessRows(serverFeatureCatalog()).map((r) => r.id).sort();
    expect(rows).toEqual([...fullListIds].sort());
  });
});
