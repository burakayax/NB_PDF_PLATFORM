import { describe, expect, it } from "vitest";
import { defaultTierBook, patchSavedTierBook, resolveTierBook, sanitizeSavedTierBook, tierReaches } from "../lib/tier-book.js";
import { MERGE_FILE_LIMITS, OCR_PAGE_LIMITS, MONTHLY_TRIAL_TOOLS, deviceBatchLimit } from "../lib/plan-catalogue.js";
import { decideMonthlyTrial, isTrialToolFor, monthStartMs } from "../lib/monthly-trial.js";

describe("kademe defteri: varsayılan kodda, geçersiz kılma panelde", () => {
  it("kayıt yoksa varsayılan = katalog", () => {
    const b = resolveTierBook(null);
    expect(b.mergeFileLimits).toEqual(MERGE_FILE_LIMITS);
    expect(b.ocrPageLimits).toEqual(OCR_PAGE_LIMITS);
    expect(b.monthlyTrialTools).toEqual([...MONTHLY_TRIAL_TOOLS]);
  });

  it("panelde kaydedilen hücre varsayılanı ezer, diğerleri kodu izler", () => {
    const saved = sanitizeSavedTierBook({ mergeFileLimits: { STARTER: 75 }, targetSizeMinPlan: "PLUS" });
    const b = resolveTierBook(saved);
    expect(b.mergeFileLimits.STARTER).toBe(75);
    expect(b.mergeFileLimits.PLUS).toBe(MERGE_FILE_LIMITS.PLUS);
    expect(b.targetSizeMinPlan).toBe("PLUS");
  });

  it("bozuk kayıt yok sayılır (çalışma anı çökmez)", () => {
    const saved = sanitizeSavedTierBook({ mergeFileLimits: { STARTER: -3, PLUS: "x", PRO: 3.5 }, monthlyTrialTools: ["Bad Id"], targetSizeMinPlan: "FREE", videoDuration: { FREE: { maxMinutes: 0, maxHeightPx: 1 } } });
    expect(saved).toEqual({});
    expect(resolveTierBook(saved)).toEqual(defaultTierBook());
  });

  it("panel yaması KATI doğrulanır: geçersiz değer hata verir", () => {
    expect(() => patchSavedTierBook({}, { mergeFileLimits: { STARTER: 0 } })).toThrow();
    expect(() => patchSavedTierBook({}, { monthlyTrialTools: ["ok-id", "NOT OK"] })).toThrow();
    expect(() => patchSavedTierBook({}, { qrHighResMinPlan: "FREE" })).toThrow();
  });

  it("yamalar üst üste biner; deneme listesi tamamen değişir", () => {
    const a = patchSavedTierBook({}, { mergeFileLimits: { STARTER: 60 } });
    const b = patchSavedTierBook(a, { mergeFileLimits: { PLUS: 120 }, monthlyTrialTools: ["encrypt"] });
    const r = resolveTierBook(b);
    expect(r.mergeFileLimits.STARTER).toBe(60);
    expect(r.mergeFileLimits.PLUS).toBe(120);
    expect(r.monthlyTrialTools).toEqual(["encrypt"]);
  });

  it("süre kaydı: boş (null) = sınırsız", () => {
    const r = resolveTierBook(patchSavedTierBook({}, { videoDuration: { PLUS: { maxMinutes: null, maxHeightPx: 2160 } } }));
    expect(r.videoDuration.PLUS.maxMinutes).toBeNull();
  });

  it("paket sıralaması: misafir hiçbir en-düşük-pakete ulaşmaz", () => {
    expect(tierReaches("GUEST", "STARTER")).toBe(false);
    expect(tierReaches("FREE", "STARTER")).toBe(false);
    expect(tierReaches("STARTER", "STARTER")).toBe(true);
    expect(tierReaches("BUSINESS", "PLUS")).toBe(true);
  });

  it("toplu işlem: ziyaretçi/ücretsiz/Başlangıç 1, Plus 5, Pro 25, İşletme 50", () => {
    expect([null, "FREE", "STARTER", "PLUS", "PRO", "BUSINESS"].map(deviceBatchLimit)).toEqual([1, 1, 1, 5, 25, 50]);
  });
});

describe("ayda 1 deneme (şemasız: işlem kaydından)", () => {
  const dbWith = (count: number) => ({ operationLog: { count: async () => count } }) as never;
  const base = { userId: "u1", toolType: "encrypt", trialTools: ["encrypt", "watermark"], timeZone: "Europe/Istanbul", starterPriceLabel: "₺129/ay" };

  it("bu ay hiç kullanılmadıysa izin verir", async () => {
    expect(await decideMonthlyTrial({ ...base, db: dbWith(0) })).toEqual({ allowed: true, trial: true });
  });
  it("hak bittiyse açıklayıcı ret (fiyat panelden gelen etiketten)", async () => {
    const r = await decideMonthlyTrial({ ...base, db: dbWith(1) });
    expect(r).toMatchObject({ allowed: false, reason: "tool_not_allowed_on_plan" });
    expect(r && !r.allowed && r.message).toContain("₺129/ay");
  });
  it("listede olmayan araç için karar vermez (normal kilit sürer)", async () => {
    expect(await decideMonthlyTrial({ ...base, toolType: "pdf-to-pdfa", db: dbWith(0) })).toBeNull();
    expect(isTrialToolFor(["encrypt"], "batch-encrypt")).toBe(true);
  });
  it("ay başı kullanıcının saat dilimine göre hesaplanır", () => {
    const now = Date.UTC(2026, 11, 14, 12, 0, 0);
    expect(monthStartMs(now, "UTC")).toBe(Date.UTC(2026, 11, 1));
    expect(monthStartMs(now, "Europe/Istanbul")).toBe(Date.UTC(2026, 10, 30, 21, 0, 0));
    // Ay sınırı: UTC 1 Aralık 00:30 = İstanbul 1 Aralık 03:30 (hâlâ Aralık)
    expect(monthStartMs(Date.UTC(2026, 11, 1, 0, 30), "Europe/Istanbul")).toBe(Date.UTC(2026, 10, 30, 21, 0, 0));
    // UTC 30 Kasım 22:00 = İstanbul 1 Aralık 01:00 → ay başı yine 1 Aralık İstanbul
    expect(monthStartMs(Date.UTC(2026, 10, 30, 22, 0), "Europe/Istanbul")).toBe(Date.UTC(2026, 10, 30, 21, 0, 0));
    expect(monthStartMs(now, "Bad/Zone")).toBe(Date.UTC(2026, 10, 30, 21, 0, 0));
  });
});

import { PHOTO_STUDIO_TOOL_ID } from "../lib/plan-catalogue.js";
import { planDefinitions } from "../modules/subscription/subscription.config.js";
import { validateTierHierarchy, validateTrialTools } from "../lib/tier-book.js";

describe("kademe defteri: sıra ve deneme listesi denetimi", () => {
  const ctx = {
    freeFeatures: planDefinitions.FREE.allowedFeatures as readonly string[],
    starterFeatures: planDefinitions.STARTER.allowedFeatures as readonly string[],
    extraAllowed: [PHOTO_STUDIO_TOOL_ID],
  };

  it("varsayılan defter sırayı bozmaz ve varsayılan deneme listesi kurala uyar", () => {
    expect(validateTierHierarchy(defaultTierBook())).toEqual([]);
    expect(validateTrialTools(defaultTierBook().monthlyTrialTools, ctx)).toEqual([]);
  });

  it("alttaki paket üsttekinden büyükse kayıt reddedilir (panel yaması)", () => {
    const saved = patchSavedTierBook({}, { mergeFileLimits: { FREE: 999 } });
    expect(validateTierHierarchy(resolveTierBook(saved)).join(" ")).toMatch(/Ücretsiz üye \(999\).*Başlangıç/);
    // eşitlik serbest
    expect(validateTierHierarchy(resolveTierBook(patchSavedTierBook({}, { mergeFileLimits: { FREE: 50 } })))).toEqual([]);
  });

  it("süre: sınırsız (boş) en üsttür; altta sınırsız, üstte sınırlıysa reddedilir", () => {
    const bad = resolveTierBook(patchSavedTierBook({}, { videoDuration: { FREE: { maxMinutes: null, maxHeightPx: 720 } } }));
    expect(validateTierHierarchy(bad).join(" ")).toMatch(/Video süresi/);
  });

  it("deneme listesi: Plus'a özel, ücretsizde zaten açık ya da bilinmeyen araç girerse reddedilir", () => {
    const onlyPlus = (planDefinitions.PLUS.allowedFeatures as readonly string[]).find((f) => !ctx.starterFeatures.includes(f));
    expect(onlyPlus).toBeTruthy();
    expect(validateTrialTools([onlyPlus as string], ctx)).toHaveLength(1);
    expect(validateTrialTools([ctx.freeFeatures[0]], ctx)).toHaveLength(1);
    expect(validateTrialTools(["yok-boyle-arac"], ctx)).toHaveLength(1);
    expect(validateTrialTools([PHOTO_STUDIO_TOOL_ID], ctx)).toEqual([]);
  });

  it("OCR/yapay zekâ sayfa sınırı: 0 yalnız misafirde (üyelik ister); ücretsiz ve üstünde 0 reddedilir", () => {
    expect(() => patchSavedTierBook({}, { ocrPageLimits: { FREE: 0 } })).toThrow();
    expect(() => patchSavedTierBook({}, { aiDocPageLimits: { PRO: 0 } })).toThrow();
    expect(() => patchSavedTierBook({}, { ocrPageLimits: { GUEST: 0 } })).not.toThrow();
    expect(defaultTierBook().ocrPageLimits.GUEST).toBe(0);
    expect(sanitizeSavedTierBook({ ocrPageLimits: { FREE: 0 } })).toEqual({});
  });
});
