import { describe, expect, it } from "vitest";
import { tierOrderProblems, type TierBookData } from "../admin/packages/TierBookEditor";

const row = (g: number, f: number, s: number, p: number, pr: number, b: number) => ({ GUEST: g, FREE: f, STARTER: s, PLUS: p, PRO: pr, BUSINESS: b });
const dur = (m: number | null, h: number | null = null) => ({ maxMinutes: m, maxHeightPx: h });
const durRow = (...m: Array<number | null>) => ({ GUEST: dur(m[0]), FREE: dur(m[1]), STARTER: dur(m[2]), PLUS: dur(m[3]), PRO: dur(m[4]), BUSINESS: dur(m[5]) });

function book(over: Partial<TierBookData> = {}): TierBookData {
  return {
    mergeFileLimits: row(10, 25, 50, 100, 250, 500),
    imageToPdfLimits: row(20, 50, 100, 200, 500, 500),
    ocrPageLimits: row(0, 10, 30, 100, 300, 300),
    aiDocPageLimits: row(0, 20, 50, 150, 400, 400),
    upscaleMaxFactor: row(2, 2, 4, 8, 8, 8),
    collageLayoutLimits: row(3, 3, 5, 6, 6, 6),
    videoDuration: durRow(5, 10, 30, null, null, null),
    audioDuration: durRow(10, 30, 120, null, null, null),
    monthlyTrialTools: [],
    targetSizeMinPlan: "STARTER",
    qrHighResMinPlan: "STARTER",
    ...over,
  };
}

describe("plan merdiveni: paket sırası denetimi (panel)", () => {
  it("geçerli defter uyarı vermez; 0 yalnız misafirde serbest", () => {
    expect(tierOrderProblems(book())).toEqual([]);
  });

  it("alttaki paket üsttekinden büyükse sade Türkçe uyarı verir", () => {
    const p = tierOrderProblems(book({ mergeFileLimits: row(10, 80, 50, 100, 250, 500) }));
    expect(p).toHaveLength(1);
    expect(p[0]).toMatch(/Ücretsiz üye değeri Başlangıç değerinden büyük olamaz/);
  });

  it("OCR/yapay zekâ sayfa sınırında Misafir dışında 0 reddedilir", () => {
    expect(tierOrderProblems(book({ ocrPageLimits: row(0, 0, 30, 100, 300, 300) })).join(" ")).toMatch(/0 olamaz/);
    expect(tierOrderProblems(book({ aiDocPageLimits: row(0, 20, 50, 150, 400, 0) })).length).toBeGreaterThan(0);
  });

  it("süre: boş (sınırsız) en üsttür", () => {
    expect(tierOrderProblems(book({ videoDuration: durRow(5, null, 30, null, null, null) })).join(" ")).toMatch(/Video süresi/);
  });
});
