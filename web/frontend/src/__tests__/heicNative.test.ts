import { afterEach, describe, expect, it, vi } from "vitest";

const heicTo = vi.fn();
const guvenli = vi.fn();
// Sitenin güvenlik kuralı (unsafe-eval YOK) nedeniyle YALNIZ "csp" derlemesi kullanılmalı;
// normal "heic-to" içe aktarılırsa bu test kırılır (mock yok → gerçek kütüphane yüklenir).
vi.mock("heic-to/csp", () => ({ heicTo: (...a: unknown[]) => heicTo(...a) }));
vi.mock("../lib/heicSafe", () => ({ guvenliJpeg: (...a: unknown[]) => guvenli(...a) }));

import { HEIC_ACILAMADI_TR, heicToJpeg } from "../lib/heic";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  heicTo.mockReset();
  guvenli.mockReset();
});

describe("heicToJpeg", () => {
  it("tarayıcı HEIC'i açabiliyorsa kütüphaneye gitmez", async () => {
    const jpeg = new Blob([new Uint8Array([0xff, 0xd8])], { type: "image/jpeg" });
    vi.stubGlobal("createImageBitmap", async () => ({ width: 2, height: 2, close: () => undefined }));
    const ctx = { drawImage: vi.fn() };
    const canvas = { width: 0, height: 0, getContext: () => ctx, toBlob: (cb: (b: Blob) => void) => cb(jpeg) };
    const orig = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation(((t: string) => (t === "canvas" ? canvas : orig(t))) as typeof document.createElement);
    expect(await heicToJpeg(new Blob([new Uint8Array([1])]))).toBe(jpeg);
    expect(heicTo).not.toHaveBeenCalled();
  });

  it("tarayıcı açamazsa CSP uyumlu kütüphane çalışır ve çıktı doğrulanıp yeniden kodlanır", async () => {
    vi.stubGlobal("createImageBitmap", async () => {
      throw new Error("desteklenmiyor");
    });
    const ham = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: "image/jpeg" });
    const temiz = new Blob([new Uint8Array([0xff])], { type: "image/jpeg" });
    heicTo.mockResolvedValue(ham);
    guvenli.mockResolvedValue(temiz);
    expect(await heicToJpeg(new Blob([new Uint8Array([1])]), 0.8)).toBe(temiz);
    expect(heicTo.mock.calls[0]![0]).toMatchObject({ type: "image/jpeg", quality: 0.8 });
    expect(guvenli.mock.calls[0]![1]).toBe(0.8);
  });

  it("kütüphane başarısız olursa anlaşılır mesaj verir", async () => {
    vi.stubGlobal("createImageBitmap", async () => {
      throw new Error("x");
    });
    heicTo.mockRejectedValue(new Error("bozuk"));
    await expect(heicToJpeg(new Blob([new Uint8Array([1])]))).rejects.toThrow(HEIC_ACILAMADI_TR);
  });

  it("çıktı doğrulaması reddederse anlaşılır mesaj verir", async () => {
    vi.stubGlobal("createImageBitmap", async () => {
      throw new Error("x");
    });
    heicTo.mockResolvedValue(new Blob([new Uint8Array([1])]));
    guvenli.mockRejectedValue(new Error("HEIC_CIKTI_TUR"));
    await expect(heicToJpeg(new Blob([new Uint8Array([1])]))).rejects.toThrow(HEIC_ACILAMADI_TR);
  });
});
