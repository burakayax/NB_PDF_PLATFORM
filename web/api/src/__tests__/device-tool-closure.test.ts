import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Cihaz araçlarını panelden KAPATMA: varsayılan boş (bugünkü davranış), yalnız kapatır, sunucu araçlarının
 * kilidine (allowedFeatures) hiçbir yoldan dokunmaz.
 */
const store = new Map<string, unknown>();
vi.mock("../lib/site-config.service.js", () => ({
  getSetting: vi.fn(async (k: string) => store.get(k) ?? null),
  setSetting: vi.fn(async (k: string, v: unknown) => {
    store.set(k, v);
  }),
  registerPackagesMergedInvalidator: vi.fn(),
}));
vi.mock("../lib/prisma.js", () => ({ prisma: {} }));
vi.mock("../modules/organization/organization.service.js", () => ({
  createOrganizationForUser: vi.fn(),
  revertExpiredOverride: vi.fn(),
}));

const { upsertPackagesConfigPartial, invalidateResolvedPackagesConfig } = await import("../lib/packages-config.service.js");
const { getPlanDefinitionsResolved, getGuestClosedTools, getGuestLimits } = await import("../modules/subscription/plan-runtime.js");
const { planDefinitions, featureCatalog } = await import("../modules/subscription/subscription.config.js");

beforeEach(() => {
  store.clear();
  invalidateResolvedPackagesConfig();
});

const PLANS = ["FREE", "STARTER", "PLUS", "PRO", "BUSINESS"] as const;

describe("cihaz aracı kapatma", () => {
  it("kayıt yokken hiçbir paket ve misafir için kapalı araç yok; sunucu araç listeleri koddakiyle aynı", async () => {
    const defs = await getPlanDefinitionsResolved();
    for (const p of PLANS) {
      expect(defs[p].closedDeviceTools).toEqual([]);
      expect(defs[p].allowedFeatures).toEqual(planDefinitions[p].allowedFeatures);
    }
    expect(await getGuestClosedTools()).toEqual([]);
  });

  it("kapatılan araç yalnız o pakette kapanır; araç listesi (kilit) değişmez", async () => {
    await upsertPackagesConfigPartial({ plansOverride: { FREE: { closedDeviceTools: ["pdf-imzala", "video-kesme"] } } });
    const defs = await getPlanDefinitionsResolved();
    expect(defs.FREE.closedDeviceTools).toEqual(["pdf-imzala", "video-kesme"]);
    expect(defs.PRO.closedDeviceTools).toEqual([]);
    expect(defs.FREE.allowedFeatures).toEqual(planDefinitions.FREE.allowedFeatures);
  });

  it("sunucu araç anahtarı ve bozuk değerler kapatma listesine alınmaz; sunucu kilidi gevşemez", async () => {
    await upsertPackagesConfigPartial({
      plansOverride: { STARTER: { closedDeviceTools: ["compress", "../etc", "PDF Imzala", 5, "pdf-imzala"], allowedFeatures: ["split"] } },
    });
    const defs = await getPlanDefinitionsResolved();
    expect(defs.STARTER.closedDeviceTools).toEqual(["pdf-imzala"]);
    // Sunucu aracı (compress) kapatma listesinden kapatılamaz/açılamaz: yalnız allowedFeatures belirler.
    expect(defs.STARTER.allowedFeatures).toEqual(["split"]);
  });

  it("kapatma listesi yanlışlıkla bir sunucu aracını AÇAMAZ: kilitli araç kilitli kalır", async () => {
    await upsertPackagesConfigPartial({ plansOverride: { FREE: { closedDeviceTools: ["encrypt", "pdf-to-ppt"] } } });
    const defs = await getPlanDefinitionsResolved();
    for (const k of ["encrypt", "pdf-to-ppt", "watermark"] as const) {
      expect(defs.FREE.allowedFeatures.includes(k)).toBe(false);
    }
    expect(featureCatalog.length).toBeGreaterThan(30);
  });

  it("misafir listesi ayrı kaydedilir ve plan tanımlarını etkilemez", async () => {
    await upsertPackagesConfigPartial({ plansOverride: { GUEST: { closedDeviceTools: ["video-kesme", "merge", "x"] } } });
    expect(await getGuestClosedTools()).toEqual(["video-kesme", "merge"]);
    const defs = await getPlanDefinitionsResolved();
    expect(defs.FREE.closedDeviceTools).toEqual([]);
  });
});

describe("misafir sınırları", () => {
  it("kayıt yokken bugünkü sabit değerler (PDF 80 MB, video/ses 100 MB, toplu 1)", async () => {
    expect(await getGuestLimits()).toEqual({ pdfFileSizeMB: 80, mediaFileSizeMB: 100, mediaBatchLimit: 1 });
  });

  it("panelden kaydedilen değer okunur; aşırı değer sınıra çekilir, sayı olmayan varsayılana döner", async () => {
    await upsertPackagesConfigPartial({ plansOverride: { GUEST: { limits: { pdfFileSizeMB: 120, mediaFileSizeMB: 99999, mediaBatchLimit: "x" } } } });
    expect(await getGuestLimits()).toEqual({ pdfFileSizeMB: 120, mediaFileSizeMB: 500, mediaBatchLimit: 1 });
    invalidateResolvedPackagesConfig();
    await upsertPackagesConfigPartial({ plansOverride: { GUEST: { limits: { pdfFileSizeMB: 0, mediaBatchLimit: 50 } } } });
    expect(await getGuestLimits()).toEqual({ pdfFileSizeMB: 10, mediaFileSizeMB: 100, mediaBatchLimit: 10 });
  });
});
