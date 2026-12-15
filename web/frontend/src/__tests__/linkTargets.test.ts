import { describe, expect, it } from "vitest";
import { describeTarget, isKnownTarget, targetHref, toolTargetOptions } from "../lib/linkTargets";
import { TOOLS } from "../lib/toolCatalog";

describe("hedef seçici", () => {
  it("araç listesi katalogdan otomatik gelir", () => {
    expect(toolTargetOptions().length).toBe(TOOLS.length);
  });
  it("sayfa, araç ve özel adresi gerçek adrese çevirir", () => {
    expect(targetHref("page:signup", "tr")).toBe("/register");
    expect(targetHref("page:pricing", "tr")).toBe("/pricing");
    expect(targetHref(`tool:${TOOLS[0]!.id}`, "tr")).toMatch(/^\/tools\//);
    expect(targetHref("path:/blog/ornek", "tr")).toBe("/blog/ornek");
    expect(targetHref("url:https://example.com/x", "tr")).toBe("https://example.com/x");
  });
  it("bilinmeyen hedef null döner", () => {
    expect(isKnownTarget("tool:yok-boyle-arac")).toBe(false);
    expect(targetHref("tool:yok-boyle-arac", "tr")).toBeNull();
    expect(targetHref("url:http://guvensiz.com", "tr")).toBeNull();
    expect(describeTarget("page:signup")).toBe("Sayfa: Üye ol (kayıt sayfası)");
  });
});
