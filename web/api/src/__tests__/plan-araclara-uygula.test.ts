import { describe, expect, it } from "vitest";
import { CHARS_PER_PAGE_UNDECLARED, MAX_CHARS_PER_PAGE, aiPageLimitMessage, checkAiDocPages } from "../lib/ai-page-limit.js";
import { AI_DOC_PAGE_LIMITS, MONTHLY_TRIAL_TOOLS, PHOTO_STUDIO_TOOL_ID, STUDIO_TRIAL_MAX_SIDE_PX, isMonthlyTrialTool } from "../lib/plan-catalogue.js";
import { resolveTierBook, sanitizeSavedTierBook } from "../lib/tier-book.js";

describe("yapay zeka belge sayfa sinirı (sunucu)", () => {
  it("sinir icindeki belge gecer", () => {
    expect(checkAiDocPages(20, 20, 1000)).toEqual({ ok: true });
    expect(checkAiDocPages(20, undefined, 500)).toEqual({ ok: true });
  });

  it("bildirilen sayfa sinirı asarsa reddedilir; ileti hak dusulmedigini soyler", () => {
    const r = checkAiDocPages(20, 35, 1000);
    expect(r).toEqual({ ok: false, pages: 35, limit: 20 });
    expect(aiPageLimitMessage(35, 20)).toContain("20 sayfa");
    expect(aiPageLimitMessage(35, 20)).toContain("Hakkın düşülmedi");
  });

  it("sayfa sayisini kucuk bildiren istemci yogunluk denetimine takilir", () => {
    const r = checkAiDocPages(20, 3, MAX_CHARS_PER_PAGE * 25);
    expect(r.ok).toBe(false);
  });

  it("sayfa sayisi hic bildirilmezse metinden sikica kestirilir (20 sayfalik sinira ~40 sayfalik belge sigmaz)", () => {
    // 40 dolu sayfa (11 pt ≈ 3,8 bin) = 152 bin karakter; eskiden /8000 ile 19 sayfa sayilip geciyordu.
    expect(checkAiDocPages(20, undefined, 40 * 3800)).toMatchObject({ ok: false, limit: 20 });
    expect(checkAiDocPages(20, undefined, 20 * 3800).ok).toBe(true);
    // Bildirilmis sayfada yogunluk yalniz capraz denetimdir (cömert): 15 sayfalik sikisik 10 pt belge yanlis reddedilmez.
    expect(checkAiDocPages(20, 15, 15 * 5600).ok).toBe(true);
    expect(CHARS_PER_PAGE_UNDECLARED).toBeLessThan(MAX_CHARS_PER_PAGE);
  });

  it("sinir kademe defterinden gelir: panelde degisince karar degisir", () => {
    const def = resolveTierBook(null).aiDocPageLimits;
    expect(def).toEqual(AI_DOC_PAGE_LIMITS);
    const book = resolveTierBook(sanitizeSavedTierBook({ aiDocPageLimits: { STARTER: 60 } }));
    expect(book.aiDocPageLimits.STARTER).toBe(60);
    expect(checkAiDocPages(def.STARTER, 55, 100).ok).toBe(false);
    expect(checkAiDocPages(book.aiDocPageLimits.STARTER, 55, 100).ok).toBe(true);
  });
});

describe("AI Fotograf Studyosu denemesi", () => {
  it("deneme listesinde ve kucuk cozunurluk sabiti tanimli", () => {
    expect(PHOTO_STUDIO_TOOL_ID).toBe("ai-photo-studio");
    expect(isMonthlyTrialTool(PHOTO_STUDIO_TOOL_ID)).toBe(true);
    expect((MONTHLY_TRIAL_TOOLS as readonly string[]).includes(PHOTO_STUDIO_TOOL_ID)).toBe(true);
    expect(STUDIO_TRIAL_MAX_SIDE_PX).toBeGreaterThan(0);
  });

  it("panel deneme listesinden cikarirsa defterde de cikar", () => {
    const book = resolveTierBook(sanitizeSavedTierBook({ monthlyTrialTools: ["encrypt"] }));
    expect(book.monthlyTrialTools.includes("ai-photo-studio")).toBe(false);
  });
});
