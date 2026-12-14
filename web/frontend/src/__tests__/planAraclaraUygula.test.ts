import { afterEach, describe, expect, it } from "vitest";
import { durationOverSentence, pageCapSentence, resolutionCapSentence } from "../lib/planLimitCopy";
import { AUDIO_DURATION_LIMITS, OCR_PAGE_LIMITS, VIDEO_DURATION_LIMITS, applyTierBook, canUseTargetSize, targetSizeMinPlan } from "../lib/planTiers";
import { capScale, setOutputHeightCap } from "../lib/media/limits";
import { MEDIA_MOBILE_INPUT_MB } from "../lib/mediaPlanLimits.mjs";

const saved = {
  ocr: { ...OCR_PAGE_LIMITS },
  video: JSON.parse(JSON.stringify(VIDEO_DURATION_LIMITS)),
};
afterEach(() => {
  applyTierBook({ ocrPageLimits: saved.ocr, videoDuration: saved.video } as never);
  setOutputHeightCap(null);
});

describe("OCR sayfa sinirı cümlesi", () => {
  it("uye icin ilk N sayfa ve ust paketler tablodan yazilir", () => {
    const s = pageCapSentence({ table: OCR_PAGE_LIMITS, tier: "FREE", language: "tr", total: 80, done: true });
    expect(s).toBe(`Belgenin ilk ${OCR_PAGE_LIMITS.FREE} sayfası işlendi. Başlangıç ${OCR_PAGE_LIMITS.STARTER} sayfa, Plus ${OCR_PAGE_LIMITS.PLUS} sayfa, Pro ${OCR_PAGE_LIMITS.PRO} sayfa.`);
  });

  it("panelde sayi degisince cumle degisir", () => {
    applyTierBook({ ocrPageLimits: { ...OCR_PAGE_LIMITS, FREE: 12, STARTER: 40 } } as never);
    const s = pageCapSentence({ table: OCR_PAGE_LIMITS, tier: "FREE", language: "tr", total: 80, done: false });
    expect(s).toContain("ilk 12 sayfa");
    expect(s).toContain("Başlangıç 40 sayfa");
  });
});

describe("video ve ses sure / cozunurluk", () => {
  it("sinir icinde cumle yok", () => {
    const cap = VIDEO_DURATION_LIMITS.FREE.maxMinutes!;
    expect(durationOverSentence({ table: VIDEO_DURATION_LIMITS, tier: "FREE", language: "tr", kind: "video", minutes: cap })).toBeNull();
  });

  it("sinir asilinca sure ve ust paketler tablodan gelir", () => {
    const cap = VIDEO_DURATION_LIMITS.FREE.maxMinutes!;
    const s = durationOverSentence({ table: VIDEO_DURATION_LIMITS, tier: "FREE", language: "tr", kind: "video", minutes: cap + 20 })!;
    expect(s).toContain(`${cap} dakika`);
    expect(s).toContain("Başlangıç");
  });

  it("sinirsiz pakette cumle yok; ses tablosu ayri", () => {
    expect(durationOverSentence({ table: VIDEO_DURATION_LIMITS, tier: "PRO", language: "tr", kind: "video", minutes: 9999 })).toBeNull();
    expect(AUDIO_DURATION_LIMITS.PLUS.maxMinutes).toBeNull();
  });

  it("panelde sure degisince karar degisir", () => {
    applyTierBook({ videoDuration: { ...VIDEO_DURATION_LIMITS, FREE: { maxMinutes: 40, maxHeightPx: 1080 } } } as never);
    expect(durationOverSentence({ table: VIDEO_DURATION_LIMITS, tier: "FREE", language: "tr", kind: "video", minutes: 30 })).toBeNull();
    expect(durationOverSentence({ table: VIDEO_DURATION_LIMITS, tier: "FREE", language: "tr", kind: "video", minutes: 50 })).toContain("40 dakika");
  });

  it("cozunurluk sinirı: ustundeyse cumle ve olcek kucultmesi, altindaysa yok", () => {
    const h = VIDEO_DURATION_LIMITS.FREE.maxHeightPx!;
    expect(resolutionCapSentence({ table: VIDEO_DURATION_LIMITS, tier: "FREE", language: "tr", sourceHeight: h })).toBeNull();
    expect(resolutionCapSentence({ table: VIDEO_DURATION_LIMITS, tier: "FREE", language: "tr", sourceHeight: 2160 })).toContain(`${h}p`);
    setOutputHeightCap(h);
    expect(capScale(3840, 2160)).toBeCloseTo(h / 2160);
    expect(capScale(1280, 720)).toBe(1);
    setOutputHeightCap(null);
    expect(capScale(3840, 2160)).toBe(1);
  });
});

describe("hedef boyut ve telefon siniri", () => {
  it("ucretsiz uye hedef boyutu kullanamaz, Baslangic ve ustu kullanir (misafir dahil)", () => {
    expect(canUseTargetSize(null)).toBe(false);
    expect(canUseTargetSize("FREE")).toBe(false);
    for (const p of ["STARTER", "PLUS", "PRO", "BUSINESS"]) expect(canUseTargetSize(p)).toBe(true);
    expect(targetSizeMinPlan()).toBe("STARTER");
  });

  it("panel en dusuk paketi Plus yapinca Baslangic de kullanamaz", () => {
    applyTierBook({ targetSizeMinPlan: "PLUS" } as never);
    expect(canUseTargetSize("STARTER")).toBe(false);
    expect(canUseTargetSize("PLUS")).toBe(true);
    applyTierBook({ targetSizeMinPlan: "STARTER" } as never);
  });

  it("telefon girdi sinirı tek kaynak sayidan gelir", () => {
    expect(MEDIA_MOBILE_INPUT_MB).toBeGreaterThan(0);
  });
});
