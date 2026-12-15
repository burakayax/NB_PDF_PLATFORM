import { describe, expect, it } from "vitest";
import { toolUsageKey, toolUsageLabel, toolUsageLabelNoAiPrefix } from "../admin/lib/toolUsageLabels";

describe("araç kullanımı adları", () => {
  it("sunucu kimliği ve cihaz adresi aynı Türkçe adı verir", () => {
    expect(toolUsageLabel("merge")).toBe("PDF birleştir");
    expect(toolUsageLabel("merge-pdf")).toBe("PDF birleştir");
    expect(toolUsageKey("merge-pdf")).toBe(toolUsageKey("merge"));
    expect(toolUsageLabel("compress")).toBe("Sıkıştır");
  });
  it("toplu işlem ve bilinmeyen araç okunur kalır", () => {
    expect(toolUsageLabel("batch-compress")).toBe("Sıkıştır (toplu)");
    expect(toolUsageLabel("yeni-arac_x")).toBe("Yeni arac x");
    expect(toolUsageLabel("video-sikistirma")).toBe("Video Sıkıştır");
  });
});

describe("yapay zeka satirlari", () => {
  it("gercek sunucu kimlikleri tek onekle yazilir", () => {
    expect(toolUsageLabel("summarize")).toBe("Yapay zekâ: PDF özetle");
    expect(toolUsageLabel("translate")).toBe("Yapay zekâ: PDF çeviri");
  });
  it("kimlik zaten okunur ad olarak gelse de onek ikilenmez", () => {
    expect(toolUsageLabel("Yapay zekâ: PDF özetle")).toBe("Yapay zekâ: PDF özetle");
    expect(toolUsageLabel("Yapay zekâ: Yapay zekâ: PDF özetle")).toBe("Yapay zekâ: PDF özetle");
  });
  it("tur rozeti olan listede onek atilir", () => {
    expect(toolUsageLabelNoAiPrefix("summarize")).toBe("PDF özetle");
    expect(toolUsageLabelNoAiPrefix("merge")).toBe("PDF birleştir");
  });
});
