import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Canlı CSP `frame-src` blob adreslerine izin vermez: PDF'i çerçevede açan önizleme "Bu içerik engellenmiştir" der.
describe("kimlik önizlemesi", () => {
  it("PDF'i çerçevede değil sayfa resmi olarak gösterir", () => {
    const src = readFileSync(resolve(__dirname, "../components/tools/IdCardSheetTool.tsx"), "utf-8");
    expect(src).not.toMatch(/<(iframe|embed|object)\b/);
    expect(src).toContain('pdfPagesToImages(new File([blob], "onizleme.pdf"');
  });

  it("yazdırmanın kullandığı blob çerçevesine güvenlik ayarı izin verir", () => {
    const yaml = readFileSync(resolve(__dirname, "../../../../render.yaml"), "utf-8");
    expect(yaml).toMatch(/frame-src [^;"]*blob:/);
  });
});

describe("kimlik önizlemesi yazısı", () => {
  it("önizleme resimlerine yazı basılır, indirilen PDF'e basılmaz", () => {
    const src = readFileSync(resolve(__dirname, "../components/tools/IdCardSheetTool.tsx"), "utf-8");
    expect(src).toContain('stampPreview(f, tr ? "ÖNİZLEMEDİR" : "PREVIEW ONLY")');
    expect(src.match(/stampPreview\(/g)).toHaveLength(1);
  });
});
