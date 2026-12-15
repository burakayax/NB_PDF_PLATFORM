import { describe, expect, it } from "vitest";
import { istanbulDayEnd, istanbulDayStart, istanbulYmd } from "../lib/istanbul-day.js";

describe("Türkiye gün sınırları", () => {
  it("gün başı 00:00 +03 = önceki günün 21:00 UTC'si", () => {
    expect(istanbulDayStart("2026-12-01").toISOString()).toBe("2026-11-30T21:00:00.000Z");
    expect(istanbulDayEnd("2026-12-01").toISOString()).toBe("2026-12-01T21:00:00.000Z");
  });
  it("ay sonu geceyarısı sınırı: 30 Kasım 23:30 TR Kasım'a, 1 Aralık 00:30 TR Aralık'a düşer", () => {
    const kasimSonu = new Date("2026-11-30T20:30:00Z");
    const aralikBasi = new Date("2026-11-30T21:30:00Z");
    expect(istanbulYmd(kasimSonu)).toBe("2026-11-30");
    expect(istanbulYmd(aralikBasi)).toBe("2026-12-01");
    expect(kasimSonu < istanbulDayEnd("2026-11-30")).toBe(true);
    expect(aralikBasi >= istanbulDayEnd("2026-11-30")).toBe(true);
    expect(aralikBasi >= istanbulDayStart("2026-12-01")).toBe(true);
  });
  it("yıl sonu ve artık gün", () => {
    expect(istanbulDayEnd("2026-12-31").toISOString()).toBe("2026-12-31T21:00:00.000Z");
    expect(istanbulDayStart("2028-02-29").toISOString()).toBe("2028-02-28T21:00:00.000Z");
  });
});
