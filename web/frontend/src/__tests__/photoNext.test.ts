import { describe, expect, it } from "vitest";
import { setPhotoHandoff, takePhotoHandoff } from "../lib/photoNext";

const jpg = (name = "a.jpg") => new File(["x"], name, { type: "image/jpeg" });

describe("fotoğraf devri", () => {
  it("dosya yalnız hedef araca ve bir kez teslim edilir", () => {
    const f = jpg();
    setPhotoHandoff("fotograf-kirpma", [f]);
    expect(takePhotoHandoff("gorsel-sikistir")).toBeNull();
    expect(takePhotoHandoff("fotograf-kirpma")).toEqual([f]);
    expect(takePhotoHandoff("fotograf-kirpma")).toBeNull();
  });
});
