import { describe, expect, it } from "vitest";
import { assertValidCmsContent } from "../modules/admin/content-admin.js";

describe("içerik kaydı doğrulaması", () => {
  it("geçerli nesneyi kabul eder", () => {
    expect(() => assertValidCmsContent({ landing: { tr: { hero: { headline: "x" } } } })).not.toThrow();
  });
  it("nesne olmayanı ve dizileri reddeder", () => {
    for (const bad of [null, "metin", 5, [1, 2]]) expect(() => assertValidCmsContent(bad)).toThrow();
  });
  it("çok büyük kaydı reddeder", () => {
    expect(() => assertValidCmsContent({ a: "x".repeat(700_000) })).toThrow();
  });
});
