import { describe, expect, it } from "vitest";
import { TOOLS } from "../lib/toolCatalog";
import { toolSlugForFeature } from "../lib/toolRoutes";
import type { FeatureKey } from "../api/subscription";
import { ARAC_SAYISI, TOPLAM_ARAC_SAYISI, TOOL_SLUGS } from "../seo/seoContent.mjs";
import { PHOTO_TOOL_SLUGS as FOTO } from "../seo/photoTools.mjs";
import { VIDEO_TOOL_SLUGS } from "../seo/videoTools.mjs";

/** "PDF aracı" sayılmayanlar: fotoğraf ile video/ses araçları. */
const PHOTO_TOOL_SLUGS = [...FOTO, ...VIDEO_TOOL_SLUGS];

/**
 * Araç sayısı (başlık, açıklama, ana sayfa, fiyat kartı) TOOL_SLUGS uzunluğundan türer.
 * Yeni araç yalnız katalogda (toolCatalog.ts) ya da yalnız TOOL_SLUGS'ta eklenirse sayı
 * sessizce yanlış kalır. Bu test iki listeyi eşit tutar: biri eksikse BURADA kırılır.
 */
describe("araç sayısı tek kaynak", () => {
  it("katalogdaki her araç TOOL_SLUGS'ta var", () => {
    const eksik = TOOLS.map((t) => toolSlugForFeature(t.id as FeatureKey)).filter((s) => !TOOL_SLUGS.includes(s));
    expect(eksik).toEqual([]);
  });
  it("TOOL_SLUGS'taki her slug katalogdaki bir araca karşılık gelir", () => {
    const katalog = new Set(TOOLS.map((t) => toolSlugForFeature(t.id as FeatureKey)));
    const fazla = TOOL_SLUGS.filter((s) => !katalog.has(s));
    expect(fazla).toEqual([]);
  });
  it("tekrarlı slug yok ve sayı listeyle aynı", () => {
    expect(new Set(TOOL_SLUGS).size).toBe(TOOL_SLUGS.length);
    // Fotoğraf araçları ayrı kayıttan eklenir; "PDF aracı sayısı" onları saymaz.
    expect(ARAC_SAYISI).toBe(TOOL_SLUGS.length - PHOTO_TOOL_SLUGS.length);
  });
});

/**
 * Ekrandaki sayılar çalışma anında hesaplanır (useToolCount). Ayar gelmeden önceki (derleme zamanı) değer ile
 * gelen değer AYNI olmalı; yoksa sayfa açılırken sayı atlar. İki sayı da doğru kaynağa bağlı olmalı.
 */
describe("araç sayısı çalışma zamanı", () => {
  it("toplam = foto dahil tüm slug'lar, PDF sayısı = foto hariç", () => {
    expect(TOPLAM_ARAC_SAYISI).toBe(TOOL_SLUGS.length);
    expect(TOPLAM_ARAC_SAYISI - ARAC_SAYISI).toBe(PHOTO_TOOL_SLUGS.length);
  });
  it("ayar gelince (kapatılan araç yok) değerler değişmez", () => {
    const photo = new Set<string>(PHOTO_TOOL_SLUGS);
    expect(TOOL_SLUGS.length).toBe(TOPLAM_ARAC_SAYISI);
    expect(TOOL_SLUGS.filter((s) => !photo.has(s)).length).toBe(ARAC_SAYISI);
  });
});
