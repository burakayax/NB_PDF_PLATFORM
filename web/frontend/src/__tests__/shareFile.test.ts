import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canShareFile, canShareFilename } from "../lib/shareFile";

const CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const IPHONE_SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const IPHONE_CHROME = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0.0.0 Mobile/15E148 Safari/604.1";
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function browser(userAgent: string, canShare = true) {
  vi.stubGlobal("navigator", { userAgent, canShare: () => canShare, share: async () => {} });
}
const file = (name: string, type: string) => new File(["x"], name, { type });

describe("canShareFile", () => {
  beforeEach(() => browser(CHROME));
  afterEach(() => vi.unstubAllGlobals());

  it("Chrome: Word, Excel, PowerPoint ve ZIP paylaşılamaz (canShare evet dese bile)", () => {
    expect(canShareFile(file("a.docx", DOCX))).toBe(false);
    expect(canShareFile(file("a.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"))).toBe(false);
    expect(canShareFile(file("a.pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation"))).toBe(false);
    expect(canShareFilename("a.pptx")).toBe(false);
    expect(canShareFile(file("a.zip", "application/zip"))).toBe(false);
  });

  it("Chrome: PDF ve resim paylaşılır", () => {
    expect(canShareFile(file("Rapor.PDF", "application/pdf"))).toBe(true);
    expect(canShareFile(file("a.png", "image/png"))).toBe(true);
  });

  it("iPhone tarayıcılarında Word kısıtı uygulanmaz", () => {
    for (const ua of [IPHONE_SAFARI, IPHONE_CHROME]) {
      browser(ua);
      expect(canShareFile(file("a.docx", DOCX))).toBe(true);
    }
  });

  it("tarayıcı hayır derse paylaşılmaz", () => {
    browser(IPHONE_SAFARI, false);
    expect(canShareFile(file("a.pdf", "application/pdf"))).toBe(false);
  });
});
