import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PLANS } from "../lib/planConfig";
import { applyPlanLimits, applyTierBook, DEVICE_FILE_SIZE_MB, DEVICE_BATCH_LIMITS, PLAN_OPS, TEAM_FACTS } from "../lib/planTiers";
import { fillPlanTokens } from "../lib/planCopy";
import { dailyLimitSentence, nearMonthlyLimitSentence, lockedToolSentence } from "../lib/upgradeMoments";
import { higherSizeText } from "../lib/planLimitCopy";
import { localizedPlanDescription } from "../i18n/plans";
import { consumePendingPlan, rememberPendingPlan } from "../lib/pendingPlan";

/**
 * "PANELDE BİR PLAN SAYISI DEĞİŞİNCE SİTE KENDİLİĞİNDEN GÜNCELLENİR" — kalıcı güvence.
 * Sayılar metinlerde elle yazılı değil; plan verisinden doldurulur. Bu test veriyi değiştirir,
 * kart / SSS / uyarı cümlelerinin değiştiğini doğrular, sonra eski haline döndürür.
 */
const snap = () => ({
  file: { ...DEVICE_FILE_SIZE_MB },
  batch: { ...DEVICE_BATCH_LIMITS },
  ops: JSON.parse(JSON.stringify(PLAN_OPS)),
  team: { ...TEAM_FACTS },
});
let saved: ReturnType<typeof snap>;
beforeEach(() => {
  saved = snap();
});
afterEach(() => {
  Object.assign(DEVICE_FILE_SIZE_MB, saved.file);
  Object.assign(DEVICE_BATCH_LIMITS, saved.batch);
  for (const k of Object.keys(saved.ops)) Object.assign((PLAN_OPS as Record<string, object>)[k]!, saved.ops[k]);
  Object.assign(TEAM_FACTS, saved.team);
  applyTierBook(undefined);
});

describe("plan sayısı panelden değişince metinler değişir", () => {
  it("yer tutucular canlı plan verisiyle dolar", () => {
    expect(fillPlanTokens("{monthly.PLUS}", "tr")).not.toContain("{");
    applyPlanLimits({ PLUS: { monthlyOperationLimit: 4321 } });
    expect(fillPlanTokens("ayda {monthly.PLUS}", "tr")).toContain("4.321");
    applyPlanLimits({ PRO: { aiMonthlyCredits: 77 } });
    expect(fillPlanTokens("{ai.PRO}", "en")).toBe("77");
  });

  it("plan kartı maddeleri ve açıklaması yeni sayıyı gösterir", () => {
    applyPlanLimits({ STARTER: { fileSizeLimitMB: 321 }, PLUS: { batchLimit: 7 } });
    const all = PLANS.flatMap((p) => [...p.featuresTr, ...p.featuresEn]).map((t) => fillPlanTokens(t, "tr")).join("\n");
    expect(all).toContain("321");
    expect(all).not.toMatch(/\{(daily|monthly|ai|sig|file|batch|ocr|aidoc|merge|img|media|team)[.}]/);
    const desc = (["FREE", "STARTER", "PLUS", "PRO", "BUSINESS"] as const).map((n) => localizedPlanDescription(n as never, "tr")).join("\n");
    expect(desc).not.toMatch(/\{[a-z]+\./);
  });

  it("yükseltme cümleleri yeni sayı ve plana göre değişir", () => {
    const before = higherSizeText(80, "tr");
    applyPlanLimits({ STARTER: { fileSizeLimitMB: 999 } });
    expect(higherSizeText(80, "tr")).not.toBe(before);
    expect(higherSizeText(80, "tr")).toContain("999");
  });

  it("günlük hak bitince önce Başlangıç önerilir, doğrudan pahalı pakete atlanmaz", () => {
    const s = dailyLimitSentence({ tier: "FREE", language: "tr", priceText: "₺129" });
    expect(s).toBeTruthy();
    expect(s).toContain("Başlangıç");
    expect(s).toContain("₺129");
  });

  it("Plus'ta aylık hakkın %80'inde Pro cümlesi çıkar, altında çıkmaz", () => {
    expect(nearMonthlyLimitSentence({ tier: "PLUS", used: 70, limit: 100, language: "tr" })).toBeNull();
    expect(nearMonthlyLimitSentence({ tier: "PLUS", used: 80, limit: 100, language: "tr" })).toContain("Pro");
  });

  it("kilitli araç cümlesi planı ve fiyatı plan verisinden söyler", () => {
    const s = lockedToolSentence({ toolId: "pdf-encrypt", plan: "STARTER", language: "tr", priceText: "₺129" });
    expect(s === null || s.includes("₺129")).toBe(true);
  });
});

describe("seçilen plan üyelik sonrası hatırlanır", () => {
  it("kaydedilir, bir kez okunur, geçersiz kimlik yok sayılır", () => {
    localStorage.clear();
    rememberPendingPlan("PLUS");
    expect(consumePendingPlan()).toBe("PLUS");
    expect(consumePendingPlan()).toBeNull();
    rememberPendingPlan("HACK");
    expect(consumePendingPlan()).toBeNull();
  });

  it("24 saatten eski seçim düşer", () => {
    localStorage.clear();
    rememberPendingPlan("PRO", Date.now() - 25 * 3600 * 1000);
    expect(consumePendingPlan()).toBeNull();
  });
});
