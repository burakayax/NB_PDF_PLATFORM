import { describe, expect, it } from "vitest";
import { dayHeading, rangeFor } from "../admin/lib/istanbulRange";
import { extractDetails, extractDiff, groupByDay } from "../admin/system/auditView";
import { ago, filterIncidents, groupIncidents } from "../admin/system/incidentView";
import type { AutoHealIncident } from "../api/admin";

describe("Istanbul tarih aralıkları", () => {
  it("Bugün: İstanbul gün sınırı (UTC+3)", () => {
    const r = rangeFor("today", new Date("2026-12-15T22:30:00Z")); // İstanbul'da 16 Aralık 01:30
    expect(r).toEqual({ from: "2026-12-15T21:00:00.000Z", to: "2026-12-16T21:00:00.000Z" });
    const early = rangeFor("today", new Date("2026-12-15T20:59:00Z")); // hâlâ 15 Aralık 23:59
    expect(early.from).toBe("2026-12-14T21:00:00.000Z");
  });
  it("Son 7 gün bugünü de sayar; Bu ay / Geçen ay ay başı sınırları", () => {
    const now = new Date("2026-12-15T10:00:00Z");
    expect(rangeFor("last7", now).from).toBe("2026-12-08T21:00:00.000Z");
    expect(rangeFor("thisMonth", now)).toEqual({ from: "2026-11-30T21:00:00.000Z", to: "2026-12-31T21:00:00.000Z" });
    expect(rangeFor("lastMonth", now)).toEqual({ from: "2026-10-31T21:00:00.000Z", to: "2026-11-30T21:00:00.000Z" });
    // Ocak'ta "geçen ay" önceki yılın Aralık'ı
    expect(rangeFor("lastMonth", new Date("2027-01-10T10:00:00Z")).from).toBe("2026-11-30T21:00:00.000Z");
  });
  it("Özel aralık bitiş günü dahil; tümü sınırsız", () => {
    const r = rangeFor("custom", new Date(), { fromYmd: "2026-12-01", toYmd: "2026-12-03" });
    expect(r).toEqual({ from: "2026-11-30T21:00:00.000Z", to: "2026-12-03T21:00:00.000Z" });
    expect(rangeFor("all")).toEqual({ from: null, to: null });
  });
  it("Gün başlıkları: Bugün / Dün / tarih", () => {
    const now = new Date("2026-12-15T10:00:00Z");
    expect(dayHeading("2026-12-15T09:00:00Z", now).label).toBe("Bugün");
    expect(dayHeading("2026-12-14T09:00:00Z", now).label).toBe("Dün");
    expect(dayHeading("2026-12-10T09:00:00Z", now).label).toMatch(/10 Aralık 2026/);
    // UTC'de dün gece 22:00 = İstanbul'da bugün 01:00
    expect(dayHeading("2026-12-14T22:00:00Z", now).label).toBe("Bugün");
  });
});

describe("işlem günlüğü görünümü", () => {
  it("eski/yeni farkı yalnız değişen alanları gösterir", () => {
    expect(extractDiff({ before: { a: 1, b: 2 }, after: { a: 1, b: 3 } })).toEqual([{ label: "b", before: "2", after: "3" }]);
    expect(extractDiff({ old: "x", new: "y" })).toEqual([{ label: "Değer", before: "x", after: "y" }]);
    expect(extractDiff({ count: 3 })).toEqual([]);
    expect(extractDiff(null)).toEqual([]);
    expect(extractDetails({ before: 1, after: 2, count: 3 })).toEqual([["count", "3"]]);
  });
  it("günlere gruplar, sırayı korur", () => {
    const g = groupByDay(
      [{ createdAt: "2026-12-15T09:00:00Z" }, { createdAt: "2026-12-15T08:00:00Z" }, { createdAt: "2026-12-14T09:00:00Z" }],
      new Date("2026-12-15T10:00:00Z"),
    );
    expect(g.map((x) => [x.label, x.items.length])).toEqual([["Bugün", 2], ["Dün", 1]]);
  });
});

const inc = (o: Partial<AutoHealIncident>): AutoHealIncident => ({
  id: "1", message: "TypeError: x", source: null, url: null, stack: null, server: false, severity: "low", count: 2, visitors: 1,
  firstSeenAt: "2026-12-14T10:00:00Z", lastSeenAt: "2026-12-15T09:00:00Z", status: "open", notifiedSeverity: null, notifiedAt: null, ...o,
});

describe("hata olayı gruplama ve süzgeç", () => {
  it("aynı mesajlı olaylar tek kartta toplanır; en yüksek önem ve toplam sayı", () => {
    const g = groupIncidents([
      inc({ id: "a", count: 3, severity: "low" }),
      inc({ id: "b", message: "  typeerror:   X ", count: 4, severity: "high", lastSeenAt: "2026-12-15T09:30:00Z" }),
      inc({ id: "c", message: "Başka hata", severity: "medium" }),
    ]);
    expect(g).toHaveLength(2);
    expect(g[0]!.severity).toBe("high");
    expect(g[0]!.count).toBe(7);
    expect(g[0]!.members).toHaveLength(2);
    expect(g[0]!.lastSeenAt).toBe("2026-12-15T09:30:00Z");
  });
  it("sunucu ve sayfa hatası ayrı gruplanır; biri açıksa grup açık", () => {
    const g = groupIncidents([inc({ id: "a", server: true }), inc({ id: "b", server: false }), inc({ id: "c", server: false, status: "resolved" })]);
    expect(g).toHaveLength(2);
    expect(g.find((x) => !x.server)!.status).toBe("open");
  });
  it("zaman ve önem süzgeci", () => {
    const now = new Date("2026-12-15T10:00:00Z");
    const list = [inc({ id: "a", lastSeenAt: "2026-12-15T09:00:00Z", severity: "high" }), inc({ id: "b", lastSeenAt: "2026-12-10T09:00:00Z", severity: "low" })];
    expect(filterIncidents(list, "24h", "all", now).map((i) => i.id)).toEqual(["a"]);
    expect(filterIncidents(list, "7d", "all", now).map((i) => i.id)).toEqual(["a", "b"]);
    expect(filterIncidents(list, "all", "high", now).map((i) => i.id)).toEqual(["a"]);
    expect(filterIncidents(list, "all", "low", now).map((i) => i.id)).toEqual(["b"]);
  });
  it("sade zaman metni", () => {
    const now = new Date("2026-12-15T10:00:00Z");
    expect(ago("2026-12-15T09:55:00Z", now)).toBe("5 dakika önce");
    expect(ago("2026-12-15T07:00:00Z", now)).toBe("3 saat önce");
    expect(ago("2026-12-13T10:00:00Z", now)).toBe("2 gün önce");
  });
});
