import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { DEVICE_PROCESSING_MAX_MB, PLAN_LIMITS } from "../lib/plan-catalogue.js";
import { fillPlanTokens, livePlanLimitsDefaults } from "../lib/live-plan-limits.js";

const here = dirname(fileURLToPath(import.meta.url));

describe("e-posta metinlerindeki plan sayıları canlı plan verisinden dolar", () => {
  it("yer tutucular katalog değerleriyle dolar, açık yer tutucu kalmaz", () => {
    const d = livePlanLimitsDefaults();
    const out = fillPlanTokens("günde {daily.FREE}, ayda {monthly.PLUS}, {file.PRO}, {ai.STARTER}", "tr", d);
    expect(out).not.toContain("{");
    expect(out).toContain(`günde ${PLAN_LIMITS.FREE.dailyOperationLimit}`);
  });

  it("panelde sayı değişirse metin değişir", () => {
    const d = livePlanLimitsDefaults();
    const changed = JSON.parse(JSON.stringify(d));
    changed.FREE.dailyOperationLimit = 9;
    expect(fillPlanTokens("{daily.FREE}", "tr", changed)).toBe("9");
    expect(fillPlanTokens("{daily.FREE}", "tr", d)).not.toBe("9");
  });

  it("cihaz işleme sınırı ön yüzdeki sabitle aynı", () => {
    const src = readFileSync(join(here, "..", "..", "..", "frontend", "src", "lib", "deviceProcessing.mjs"), "utf8");
    expect(Number(/DEVICE_PROCESSING_MAX_MB\s*=\s*(\d+)/.exec(src)?.[1])).toBe(DEVICE_PROCESSING_MAX_MB);
  });
});
