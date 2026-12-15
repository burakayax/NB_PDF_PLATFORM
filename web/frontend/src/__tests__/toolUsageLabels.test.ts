import { describe, expect, it } from "vitest";
import { toolUsageKey, toolUsageLabel } from "../admin/lib/toolUsageLabels";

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
