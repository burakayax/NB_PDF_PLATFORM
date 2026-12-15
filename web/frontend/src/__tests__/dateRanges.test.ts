import { describe, expect, it } from "vitest";
import { activePreset, rangeForPreset } from "../admin/payments/dateRanges";

/** Türkiye sabit UTC+3. 2026-12-15 10:00 UTC = 13:00 İstanbul. */
const NOON = new Date("2026-12-15T10:00:00Z");

describe("dönem aralıkları (Europe/Istanbul)", () => {
  it("bugün / dün / son 7 / son 30", () => {
    expect(rangeForPreset("today", NOON)).toEqual({ from: "2026-12-15", to: "2026-12-15" });
    expect(rangeForPreset("yesterday", NOON)).toEqual({ from: "2026-12-14", to: "2026-12-14" });
    expect(rangeForPreset("last7", NOON)).toEqual({ from: "2026-12-09", to: "2026-12-15" });
    expect(rangeForPreset("last30", NOON)).toEqual({ from: "2026-11-16", to: "2026-12-15" });
  });

  it("bu ay / geçen ay / bu yıl", () => {
    expect(rangeForPreset("thisMonth", NOON)).toEqual({ from: "2026-12-01", to: "2026-12-15" });
    expect(rangeForPreset("lastMonth", NOON)).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(rangeForPreset("thisYear", NOON)).toEqual({ from: "2026-01-01", to: "2026-12-15" });
  });

  it("UTC kayması: 30 Kasım 21:30 UTC Türkiye'de 1 Aralık 00:30'dur → 'bugün' Aralık'tır", () => {
    const t = new Date("2026-11-30T21:30:00Z");
    expect(rangeForPreset("today", t)).toEqual({ from: "2026-12-01", to: "2026-12-01" });
    expect(rangeForPreset("thisMonth", t)).toEqual({ from: "2026-12-01", to: "2026-12-01" });
    expect(rangeForPreset("lastMonth", t)).toEqual({ from: "2026-11-01", to: "2026-11-30" });
  });

  it("UTC kayması: 30 Kasım 20:59 UTC hâlâ Türkiye'de 30 Kasım 23:59'dur", () => {
    const t = new Date("2026-11-30T20:59:00Z");
    expect(rangeForPreset("today", t)).toEqual({ from: "2026-11-30", to: "2026-11-30" });
  });

  it("ay başında 'geçen ay' ve yıl başında 'geçen ay' (Aralık)", () => {
    expect(rangeForPreset("lastMonth", new Date("2027-01-03T09:00:00Z"))).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(rangeForPreset("last7", new Date("2027-01-03T09:00:00Z"))).toEqual({ from: "2026-12-28", to: "2027-01-03" });
  });

  it("artık yıl: Mart başında geçen ay Şubat 29 gün", () => {
    expect(rangeForPreset("lastMonth", new Date("2028-03-02T09:00:00Z"))).toEqual({ from: "2028-02-01", to: "2028-02-29" });
  });

  it("activePreset seçili aralığı bulur", () => {
    expect(activePreset("2026-11-01", "2026-11-30", NOON)).toBe("lastMonth");
    expect(activePreset("2026-11-02", "2026-11-30", NOON)).toBeNull();
    expect(activePreset("", "", NOON)).toBeNull();
  });
});
