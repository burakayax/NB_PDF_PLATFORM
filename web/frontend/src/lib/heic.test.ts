import { describe, expect, it, vi } from "vitest";

vi.mock("heic-to", () => ({ heicTo: vi.fn(async () => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: "image/jpeg" })) }));

import { isHeic } from "./heic";
import { filesToImageInputs } from "./tiffPages";

describe("HEIC", () => {
  it("türü boş gelse de uzantıdan tanınır", () => {
    expect(isHeic({ name: "IMG_1.HEIC", type: "" })).toBe(true);
    expect(isHeic({ name: "a.jpg", type: "image/jpeg" })).toBe(false);
  });

  it("Görselden PDF'e JPEG olarak girer", async () => {
    const [r] = await filesToImageInputs([new File([new Uint8Array([1])], "a.heic")]);
    expect(r!.mime).toBe("image/jpeg");
    expect(r!.bytes.byteLength).toBe(4);
  });
});
