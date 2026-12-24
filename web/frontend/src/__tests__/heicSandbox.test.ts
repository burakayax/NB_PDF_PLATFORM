import { describe, expect, it, vi } from "vitest";
import { guvenliJpeg } from "../lib/heicSandbox";

const jpegBaytlari = (n = 8) => {
  const u = new Uint8Array(n);
  u[0] = 0xff;
  u[1] = 0xd8;
  u[2] = 0xff;
  return u.buffer;
};

describe("kulübeden gelen veri kontrolü", () => {
  it("boş veriyi reddeder", async () => {
    await expect(guvenliJpeg(new ArrayBuffer(0), 0.9)).rejects.toThrow("HEIC_CIKTI_BOYUT");
  });
  it("JPEG imzası olmayan veriyi (HTML, PNG, metin) reddeder", async () => {
    const html = new TextEncoder().encode("<html><script>alert(1)</script>").buffer;
    await expect(guvenliJpeg(html as ArrayBuffer, 0.9)).rejects.toThrow("HEIC_CIKTI_TUR");
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]).buffer;
    await expect(guvenliJpeg(png, 0.9)).rejects.toThrow("HEIC_CIKTI_TUR");
  });
  it("devasa piksel sayısını reddeder", async () => {
    vi.stubGlobal("createImageBitmap", async () => ({ width: 20000, height: 20000, close: () => undefined }));
    await expect(guvenliJpeg(jpegBaytlari(), 0.9)).rejects.toThrow("HEIC_CIKTI_PIKSEL");
    vi.unstubAllGlobals();
  });
  it("geçerli JPEG'i tuvale çizip yeniden kodlar (gömülü içerik düşer)", async () => {
    vi.stubGlobal("createImageBitmap", async () => ({ width: 4, height: 4, close: () => undefined }));
    const yeni = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: "image/jpeg" });
    const canvas = { width: 0, height: 0, getContext: () => ({ drawImage: vi.fn() }), toBlob: (cb: (b: Blob) => void) => cb(yeni) };
    const orig = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation(((t: string) => (t === "canvas" ? canvas : orig(t))) as typeof document.createElement);
    expect(await guvenliJpeg(jpegBaytlari(), 0.9)).toBe(yeni);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
});
