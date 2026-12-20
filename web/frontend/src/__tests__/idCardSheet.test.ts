import { initialCropRect } from "../components/tools/IdCropDialog";
import { describe, expect, it } from "vitest";
import { A4_MM, CARD_MM, CUSTOM_LIMITS, alignmentsConflict, defaultAligns, layoutSheet, sideBySideAligns } from "../lib/idCardSheet";
import { photocopyPixels } from "../lib/idCardSheet";

const mm = (pt: number) => (pt * 25.4) / 72;

describe("kimlik kartı A4 yerleşimi", () => {
  it("kartlar gerçek boyutta (85,6 × 54 mm) ve yatayda ortalı", () => {
    const { cards } = layoutSheet("id1", "two");
    expect(cards).toHaveLength(2);
    expect(mm(cards[0]!.w)).toBeCloseTo(CARD_MM.id1.w, 1);
    expect(mm(cards[0]!.h)).toBeCloseTo(CARD_MM.id1.h, 1);
    expect(mm(cards[0]!.x)).toBeCloseTo((A4_MM.w - CARD_MM.id1.w) / 2, 1);
  });

  it("iki yüz alt alta ve çakışmıyor, sayfaya sığıyor", () => {
    for (const kind of ["id1", "id3"] as const) {
      const { page, cards } = layoutSheet(kind, "two");
      expect(cards[1]!.y).toBeGreaterThan(cards[0]!.y + cards[0]!.h);
      expect(cards[1]!.y + cards[1]!.h).toBeLessThan(page.h);
    }
  });

  it("tek yüz modunda yalnız bir kart", () => {
    expect(layoutSheet("id3", "one").cards).toHaveLength(1);
  });

  it("sayfa A4 ölçüsünde", () => {
    const { page } = layoutSheet("id1", "two");
    expect(mm(page.w)).toBeCloseTo(210, 1);
    expect(mm(page.h)).toBeCloseTo(297, 1);
  });

  it("hizalama: ön ve arka ayrı konumlanır, sayfa içinde kalır", () => {
    const L = { h: "left", v: "top" } as const;
    const R = { h: "right", v: "bottom" } as const;
    const { cards } = layoutSheet("id1", "two", { front: L, back: R });
    expect(mm(cards[0]!.x)).toBeCloseTo(15, 1);
    expect(mm(cards[0]!.y)).toBeCloseTo(15, 1);
    expect(mm(cards[1]!.x + cards[1]!.w)).toBeCloseTo(A4_MM.w - 15, 1);
    expect(mm(cards[1]!.y + cards[1]!.h)).toBeCloseTo(A4_MM.h - 15, 1);
  });

  it("aynı veya üst üste konumlar çakışır; yan yana düzen kimlikte var, pasaportta yok", () => {
    const T = { h: "center", v: "top" } as const;
    expect(alignmentsConflict("id1", T, T)).toBe(true);
    expect(alignmentsConflict("id1", T, { h: "left", v: "top" })).toBe(true);
    expect(alignmentsConflict("id1", T, { h: "center", v: "bottom" })).toBe(false);
    expect(alignmentsConflict("id1", { h: "left", v: "top" }, { h: "right", v: "top" })).toBe(false);
    expect(sideBySideAligns("id1")).not.toBeNull();
    expect(sideBySideAligns("id3")).toBeNull();
  });

  it("alt alta (aynı konum) tek blok: arka yüz ön yüzün hemen altında, her belge türünde sayfaya sığar", () => {
    for (const kind of ["id1", "id3"] as const) {
      const { page, cards } = layoutSheet(kind, "two", defaultAligns(kind));
      const gap = mm(cards[1]!.y - (cards[0]!.y + cards[0]!.h));
      expect(gap).toBeCloseTo(12, 1);
      expect(cards[1]!.y + cards[1]!.h).toBeLessThan(page.h);
    }
    // Sayfanın ortasında blok: üst ve alt boşluk eşit
    const mid = { h: "center", v: "middle" } as const;
    const { page, cards } = layoutSheet("id1", "two", { front: mid, back: mid });
    expect(cards[0]!.y).toBeCloseTo(page.h - (cards[1]!.y + cards[1]!.h), 1);
  });

  it("elle girilen en büyük ölçüde iki yüz alt alta yine sayfaya sığar", () => {
    const size = { w: CUSTOM_LIMITS.maxW, h: CUSTOM_LIMITS.maxH };
    const { page, cards } = layoutSheet(size, "two", defaultAligns(size));
    expect(mm(cards[0]!.w)).toBeCloseTo(size.w, 1);
    expect(cards[0]!.x).toBeGreaterThan(0);
    expect(cards[1]!.y + cards[1]!.h).toBeLessThan(page.h);
  });
});

describe("kırpma başlangıç kutusu", () => {
  const A = 85.6 / 54;
  it("belge oranındaki fotoğrafta hiçbir kenar kesilmez", () => {
    for (const [w, h] of [[1712, 1080], [1600, 1060], [856, 520]] as const) {
      const r = initialCropRect(w, h, A);
      expect(r.x).toBeLessThanOrEqual(1e-6);
      expect(r.y).toBeLessThanOrEqual(1e-6);
      expect(r.x + r.w).toBeGreaterThanOrEqual(w - 1e-6);
      expect(r.y + r.h).toBeGreaterThanOrEqual(h - 1e-6);
      expect(r.w / r.h).toBeCloseTo(A);
    }
  });
  it("masada çekilmiş fotoğrafta kutu içeride başlar", () => {
    const r = initialCropRect(3000, 4000, A);
    expect(r.w).toBeCloseTo(2700);
    expect(r.x).toBeCloseTo(150);
  });
});

describe("fotokopi görünümü", () => {
  const px = (rows: [number, number, number][]) => new Uint8ClampedArray(rows.flatMap((c) => [...c, 255]));

  it("renkleri griye çevirir, açık zemini beyaza ve koyu yazıyı siyaha çeker", () => {
    const d = px([[20, 20, 40], ...Array.from({ length: 8 }, () => [190, 215, 225] as [number, number, number]), [120, 90, 70]]);
    photocopyPixels(d, 10, 1);
    for (let i = 0; i < d.length; i += 4) expect([d[i + 1], d[i + 2], d[i + 3]]).toEqual([d[i], d[i], 255]);
    expect(d[0]).toBe(0);
    expect(d[4]).toBe(255);
    // Ara ton (vesikalık) tam siyah ya da beyaz olmaz.
    expect(d[36]).toBeGreaterThan(40);
    expect(d[36]).toBeLessThan(215);
  });

  it("tek tonlu görüntüyü siyaha çevirmez", () => {
    const d = px([[200, 200, 200], [200, 200, 200]]);
    photocopyPixels(d, 2, 1);
    expect(d[0]).toBe(0 + d[4]!);
  });

  it("yandan gelen ışığı düzler, vesikalığı ağartmaz", () => {
    const w = 120, h = 80;
    const d = new Uint8ClampedArray(w * h * 4);
    const inPhoto = (x: number, y: number) => x >= 10 && x < 50 && y >= 20 && y < 70;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const v = Math.round((inPhoto(x, y) ? 110 : 220) * (1 - (0.35 * x) / w));
        d.set([v, v, v, 255], (y * w + x) * 4);
      }
    photocopyPixels(d, w, h);
    const at = (x: number, y: number) => d[(y * w + x) * 4]!;
    expect(at(2, 5)).toBeGreaterThan(245);
    expect(at(117, 75)).toBeGreaterThan(245);
    expect(at(30, 45)).toBeLessThan(150);
  });
});
