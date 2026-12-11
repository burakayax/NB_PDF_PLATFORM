import { describe, expect, it } from "vitest";
import { estimateJpegQuality, outputQuality } from "./outputQuality";

/** Nicemleme tablosundaki 64 değerin hepsi `v` olan en küçük JPEG başlığı. */
const jpeg = (v: number) => new Uint8Array([0xff, 0xd8, 0xff, 0xdb, 0x00, 0x43, 0x00, ...Array<number>(64).fill(v), 0xff, 0xda, 0x00, 0x02]);

describe("outputQuality", () => {
  it("kaynak JPG kalitesini tablodan okur", () => {
    expect(estimateJpegQuality(jpeg(58))).toBeLessThan(55);
    expect(estimateJpegQuality(jpeg(1))).toBeGreaterThan(98);
    expect(estimateJpegQuality(new Uint8Array([1, 2, 3, 4]))).toBeNull();
  });

  it("en yüksek kaliteye hiçbir biçimde çıkmaz; küçük kaliteli kaynakta görünür kaliteyi korur", async () => {
    expect(await outputQuality(new Blob([jpeg(1)]), "image/jpeg")).toBe(0.92);
    expect(await outputQuality(new Blob([jpeg(58)]), "image/jpeg")).toBe(0.82);
    expect(await outputQuality(new Blob([jpeg(58)]), "image/jpeg", true)).toBe(0.92);
    expect(await outputQuality(new Blob([jpeg(1)]), "image/webp")).toBe(0.85);
  });
});
