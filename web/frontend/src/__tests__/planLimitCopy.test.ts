import { describe, expect, it } from "vitest";
import { higherTiersText, planDisplayName } from "../lib/planLimitCopy";
import { MERGE_FILE_LIMITS, mergeFileLimit } from "../lib/planTiers";

describe("plan sınırı cümleleri tablodan üretilir", () => {
  it("sonraki paketler tablodan okunur, artmayan kademe atlanır", () => {
    const t = higherTiersText(MERGE_FILE_LIMITS, "FREE", "tr");
    expect(t).toBe(`Başlangıç ${MERGE_FILE_LIMITS.STARTER}, Plus ${MERGE_FILE_LIMITS.PLUS}, Pro ${MERGE_FILE_LIMITS.PRO}`);
    expect(higherTiersText({ ...MERGE_FILE_LIMITS, STARTER: MERGE_FILE_LIMITS.FREE }, "FREE", "en")).not.toContain("Starter");
  });
  it("en üst pakette öneri yok; adlar iki dilde", () => {
    expect(higherTiersText(MERGE_FILE_LIMITS, "BUSINESS", "tr")).toBe("");
    expect(planDisplayName("BUSINESS", "en")).toBe("Business");
    expect(mergeFileLimit("PLUS", false)).toBe(MERGE_FILE_LIMITS.PLUS);
  });
});
