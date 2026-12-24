import { afterEach, describe, expect, it, vi } from "vitest";

const kulube = vi.fn();
const guvenli = vi.fn();
vi.mock("../lib/heicSandbox", () => ({
  heicKulubedeCevir: (...a: unknown[]) => kulube(...a),
  guvenliJpeg: (...a: unknown[]) => guvenli(...a),
}));

import { HEIC_ACILAMADI_TR, heicToJpeg } from "../lib/heic";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  kulube.mockReset();
});

describe("heicToJpeg", () => {
  it("tarayıcı HEIC'i açabiliyorsa kulübeye gitmez", async () => {
    const jpeg = new Blob([new Uint8Array([0xff, 0xd8])], { type: "image/jpeg" });
    vi.stubGlobal("createImageBitmap", async () => ({ width: 2, height: 2, close: () => undefined }));
    const ctx = { drawImage: vi.fn() };
    const canvas = { width: 0, height: 0, getContext: () => ctx, toBlob: (cb: (b: Blob) => void) => cb(jpeg) };
    const orig = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation(((t: string) => (t === "canvas" ? canvas : orig(t))) as typeof document.createElement);
    expect(await heicToJpeg(new Blob([new Uint8Array([1])]))).toBe(jpeg);
    expect(kulube).not.toHaveBeenCalled();
  });

  it("tarayıcı açamazsa ayrı adresteki kulübe kullanılır", async () => {
    vi.stubGlobal("createImageBitmap", async () => {
      throw new Error("desteklenmiyor");
    });
    const j = new Blob([new Uint8Array([0xff])], { type: "image/jpeg" });
    kulube.mockResolvedValue(j);
    expect(await heicToJpeg(new Blob([new Uint8Array([1])]), 0.8)).toBe(j);
    expect(kulube.mock.calls[0]![1]).toBe(0.8);
  });

  it("kulübe de başarısız olursa anlaşılır mesaj verir", async () => {
    vi.stubGlobal("createImageBitmap", async () => {
      throw new Error("x");
    });
    kulube.mockRejectedValue(new Error("HEIC_ZAMAN_ASIMI"));
    await expect(heicToJpeg(new Blob([new Uint8Array([1])]))).rejects.toThrow(HEIC_ACILAMADI_TR);
  });
});
