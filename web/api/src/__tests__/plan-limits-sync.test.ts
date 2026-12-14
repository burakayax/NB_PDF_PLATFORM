import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { MEDIA_PLAN_LIMITS, PLAN_LIMITS, UNLIMITED_MONTHLY_OPS } from "../lib/plan-catalogue.js";
import { planDefinitions } from "../modules/subscription/subscription.config.js";

const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, "..", "..", "..", "frontend", "src", "lib", "planConfig.ts"), "utf8").split("\r\n").join("\n");

function toolList(name: string): string[] {
  const m = src.match(new RegExp(String.raw`export const ${name}: FeatureKey\[\] = \[([\s\S]*?)\];`));
  if (!m) throw new Error(`${name} bulunamadı`);
  return [...m[1].matchAll(/"([a-z0-9-]+)"/g)].map((x) => x[1]);
}

// Ön yüz plan tanımı DOĞRUDAN içe aktarılır (sayılar artık tek tablodan türetildiği için metin taraması yetmez).
const { PLANS: FE_PLANS, MEDIA_PLAN_LIMITS: FE_MEDIA } = await import("../../../frontend/src/lib/planConfig.ts");

describe("sayısal limitler: sunucu ve ön yüz aynı sayıyı söyler", () => {
  for (const id of ["FREE", "STARTER", "PLUS", "PRO", "BUSINESS"] as const) {
    it(`${id}: günlük / aylık / dosya boyutu / toplu işlem`, () => {
      const fe = FE_PLANS.find((p) => p.id === id)!;
      const be = PLAN_LIMITS[id];
      expect(fe.dailyOpsLimit).toBe(be.dailyOperationLimit);
      expect(fe.monthlyOpsLimit === null ? UNLIMITED_MONTHLY_OPS : fe.monthlyOpsLimit).toBe(be.monthlyOperationLimit);
      expect(fe.fileSizeMB === null ? 999999 : fe.fileSizeMB).toBe(be.fileSizeLimitMB);
      expect(fe.batchLimit).toBe(be.batchLimit);
    });

    it(`${id}: abonelik tanımındaki günlük limit katalogla aynı`, () => {
      expect(planDefinitions[id].dailyLimit).toBe(PLAN_LIMITS[id].dailyOperationLimit);
    });
  }
});

describe("kilitli araçlar: kart ve sunucu aynı listeden", () => {
  it("ücretsiz plan araçları", () => {
    expect([...toolList("FREE_PLAN_TOOL_IDS")].sort()).toEqual([...planDefinitions.FREE.allowedFeatures].sort());
  });
  it("starter plan araçları", () => {
    expect([...toolList("STARTER_TOOL_IDS")].sort()).toEqual([...planDefinitions.STARTER.allowedFeatures].sort());
  });
});

describe("video/ses sınırları: sunucu kataloğu ve ön yüz aynı", () => {
  it("her plan için boyut ve dosya sayısı", () => {
    expect(FE_MEDIA).toEqual(MEDIA_PLAN_LIMITS);
  });
});

describe("plan merdiveni (2026-12-14): sunucu kataloğu ve ön yüz kopyası aynı", async () => {
  const cat = await import("../lib/plan-catalogue.js");
  // Ön yüz dosyası api projesinin dışında; yalnız test okur (kendi içe aktarması yoktur).
  const fe = (await import("../../../frontend/src/lib/planTiers.ts")) as typeof import("../lib/plan-catalogue.js") & Record<string, unknown>;

  it("her tablo değer değer aynı", () => {
    for (const k of [
      "MERGE_FILE_LIMITS",
      "IMAGE_TO_PDF_LIMITS",
      "OCR_PAGE_LIMITS",
      "AI_DOC_PAGE_LIMITS",
      "UPSCALE_MAX_FACTOR",
      "COLLAGE_LAYOUT_LIMITS",
      "VIDEO_DURATION_LIMITS",
      "AUDIO_DURATION_LIMITS",
      "MONTHLY_TRIAL_TOOLS",
      "TARGET_SIZE_MIN_PLAN",
      "QR_HIGHRES_MIN_PLAN",
      "STUDIO_TRIAL_MAX_SIDE_PX",
      "TIER_ORDER",
    ] as const) {
      expect(fe[k], k).toEqual((cat as Record<string, unknown>)[k]);
    }
  });

  it("cihaz araçlarında toplu işlem ve dosya boyutu merdiveni PLAN_LIMITS ile aynı", () => {
    for (const id of ["FREE", "STARTER", "PLUS", "PRO", "BUSINESS"] as const) {
      expect((fe.DEVICE_BATCH_LIMITS as Record<string, number>)[id]).toBe(cat.deviceBatchLimit(id));
      expect((fe.DEVICE_FILE_SIZE_MB as Record<string, number>)[id]).toBe(PLAN_LIMITS[id].fileSizeLimitMB);
    }
    // Misafir: PDF 80 MB (misafir 50 MB'a İNMEDİ; ölçüm sonrası karar), toplu yok.
    expect((fe.DEVICE_FILE_SIZE_MB as Record<string, number>).GUEST).toBe(80);
    expect((fe.DEVICE_BATCH_LIMITS as Record<string, number>).GUEST).toBe(1);
  });

  it("karar merdiveni: boyut 80/150/250/500/1000, toplu 1/1/5/25/50", () => {
    expect([PLAN_LIMITS.FREE, PLAN_LIMITS.STARTER, PLAN_LIMITS.PLUS, PLAN_LIMITS.PRO, PLAN_LIMITS.BUSINESS].map((l) => l.fileSizeLimitMB)).toEqual([80, 150, 250, 500, 1000]);
    expect([PLAN_LIMITS.FREE, PLAN_LIMITS.STARTER, PLAN_LIMITS.PLUS, PLAN_LIMITS.PRO, PLAN_LIMITS.BUSINESS].map((l) => cat.deviceBatchLimit(l === PLAN_LIMITS.FREE ? "FREE" : l === PLAN_LIMITS.STARTER ? "STARTER" : l === PLAN_LIMITS.PLUS ? "PLUS" : l === PLAN_LIMITS.PRO ? "PRO" : "BUSINESS"))).toEqual([1, 1, 5, 25, 50]);
  });

  it("yardımcı fonksiyonlar iki tarafta aynı sonucu verir", () => {
    const f = fe as unknown as Record<string, (p: string | null) => unknown>;
    for (const p of [null, "FREE", "STARTER", "PLUS", "PRO", "BUSINESS"]) {
      for (const fn of ["mergeFileLimit", "imageToPdfLimit", "ocrPageLimit", "aiDocPageLimit", "upscaleMaxFactor", "collageLayoutLimit", "videoDurationLimit", "audioDurationLimit", "canUseTargetSize", "canUseQrHighRes", "deviceBatchLimit"]) {
        expect(f[fn](p), `${fn}(${p})`).toEqual((cat as unknown as Record<string, (p: string | null) => unknown>)[fn](p));
      }
    }
  });

  it("OCR ve yapay zekâ sayfa sınırları: karar tablosundaki sayılar", () => {
    expect(["FREE", "STARTER", "PLUS", "PRO", "BUSINESS"].map(cat.ocrPageLimit)).toEqual([10, 30, 100, 300, 300]);
    expect(["FREE", "STARTER", "PLUS", "PRO", "BUSINESS"].map(cat.aiDocPageLimit)).toEqual([20, 50, 150, 400, 400]);
    expect(cat.ocrPageLimit(null)).toBe(0);
  });

  it("birleştirme ve görselden PDF sayıları", () => {
    expect(["GUEST", "FREE", "STARTER", "PLUS", "PRO", "BUSINESS"].map((t) => cat.MERGE_FILE_LIMITS[t as "GUEST"])).toEqual([10, 25, 50, 100, 250, 500]);
    expect(["GUEST", "FREE", "STARTER", "PLUS", "PRO", "BUSINESS"].map((t) => cat.IMAGE_TO_PDF_LIMITS[t as "GUEST"])).toEqual([20, 50, 100, 200, 500, 500]);
  });

  it("video/ses: Başlangıç 500 MB, Plus 1 GB; süre ve çözünürlük tablosu", () => {
    expect(MEDIA_PLAN_LIMITS.STARTER.fileSizeLimitMB).toBe(500);
    expect(MEDIA_PLAN_LIMITS.PLUS.fileSizeLimitMB).toBe(1024);
    expect(MEDIA_PLAN_LIMITS.PLUS.batchLimit).toBe(5);
    expect(cat.videoDurationLimit("STARTER")).toEqual({ maxMinutes: 60, maxHeightPx: 1080 });
    expect(cat.videoDurationLimit("PLUS")).toEqual({ maxMinutes: 120, maxHeightPx: 2160 });
    expect(cat.videoDurationLimit(null)).toEqual({ maxMinutes: 5, maxHeightPx: 720 });
    expect(cat.audioDurationLimit("PLUS").maxMinutes).toBeNull();
    expect(cat.audioDurationLimit("FREE").maxMinutes).toBe(30);
  });

  it("resim büyütme katsayısı ve hedef boyut kapısı", () => {
    expect(["FREE", "STARTER", "PLUS"].map(cat.upscaleMaxFactor)).toEqual([2, 4, 8]);
    expect(cat.canUseTargetSize(null)).toBe(false);
    expect(cat.canUseTargetSize("FREE")).toBe(false);
    expect(cat.canUseTargetSize("STARTER")).toBe(true);
    expect(cat.canUseQrHighRes("FREE")).toBe(false);
    expect(cat.canUseQrHighRes("PLUS")).toBe(true);
  });

  it("araç merdiveni: 10 araç Başlangıç'ta, Plus'ta kalanlar kilitli, ücretsiz liste genişlemedi", () => {
    const inFree = new Set<string>(planDefinitions.FREE.allowedFeatures);
    const inStarter = new Set<string>(planDefinitions.STARTER.allowedFeatures);
    for (const id of ["grayscale-pdf", "resize-pdf", "flip-pdf", "alternate-mix-pdf", "deskew-pdf", "pdf-yatay-yap", "pdf-tablo-buyut", "flatten-pdf", "excel-to-pdf", "pdf-to-excel"]) {
      expect(inStarter.has(id), `${id} Başlangıç`).toBe(true);
      expect(inFree.has(id), `${id} ücretsiz üye`).toBe(false);
      expect(cat.isMonthlyTrialTool(id), `${id} deneme`).toBe(true);
    }
    for (const id of ["pdf-to-pdfa", "html-to-pdf", "repair-pdf", "pdf-to-ppt", "ppt-to-pdf"]) {
      expect(inStarter.has(id), `${id} Başlangıç değil`).toBe(false);
      expect(planDefinitions.PLUS.allowedFeatures).toContain(id);
    }
    expect(inFree.size).toBe(16);
  });
});
