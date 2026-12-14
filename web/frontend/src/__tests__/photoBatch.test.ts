import { describe, expect, it } from "vitest";
import { batchAllowance } from "../lib/photoBatch";

const f = (name: string, type = "image/jpeg") => new File(["x"], name, { type });
const jpgs = (n: number) => Array.from({ length: n }, (_, i) => f(`a${i}.jpg`));
const heics = (n: number) => Array.from({ length: n }, (_, i) => f(`a${i}.heic`, "image/heic"));

describe("foto araçlarında toplu işlem kuralı (ücretsiz/Başlangıç 1, Plus 5, Pro 25, İşletme 50)", () => {
  it("tek dosya herkese ücretsiz", () => {
    expect(batchAllowance({ toolId: "fotograf-kirpma", files: jpgs(1), cap: 1, multiple: true })).toEqual({ process: 1, limited: false });
  });
  it("ücretsiz ve Başlangıç'ta çok dosyada yalnız ilki işlenir (engellenmez)", () => {
    expect(batchAllowance({ toolId: "toplu-resim-boyutlandirma", files: jpgs(8), cap: 1, multiple: true })).toEqual({ process: 1, limited: true });
  });
  it("Plus ilk 5 dosyayı işler, fazlası beklemede", () => {
    expect(batchAllowance({ toolId: "toplu-resim-boyutlandirma", files: jpgs(8), cap: 5, multiple: true })).toEqual({ process: 5, limited: true });
    expect(batchAllowance({ toolId: "toplu-resim-boyutlandirma", files: jpgs(5), cap: 5, multiple: true })).toEqual({ process: 5, limited: false });
  });
  it("Pro 25, İşletme 50 dosyayı birlikte işler", () => {
    expect(batchAllowance({ toolId: "toplu-resim-boyutlandirma", files: jpgs(25), cap: 25, multiple: true }).limited).toBe(false);
    expect(batchAllowance({ toolId: "toplu-resim-boyutlandirma", files: jpgs(30), cap: 25, multiple: true }).process).toBe(25);
    expect(batchAllowance({ toolId: "toplu-resim-boyutlandirma", files: jpgs(50), cap: 50, multiple: true }).process).toBe(50);
  });
  it("birlikte tek çıktı üreten araçlar toplu işlem sayılmaz", () => {
    expect(batchAllowance({ toolId: "fotograf-kolaji-yapma", files: jpgs(6), cap: 1, multiple: true, combine: true }).limited).toBe(false);
  });
  it("HEIC'te de istisna yok", () => {
    expect(batchAllowance({ toolId: "resim-donusturucu", files: heics(3), cap: 1, multiple: true })).toEqual({ process: 1, limited: true });
    expect(batchAllowance({ toolId: "resim-donusturucu", files: heics(6), cap: 25, multiple: true })).toEqual({ process: 6, limited: false });
  });
});
