import { describe, it, expect, vi, afterEach } from "vitest";
import { iyilestirPikseller } from "../lib/documentEnhance";
import { dortgenIncelt, type RQuad } from "../lib/quadRefine";
import { zamanAsimli, ML_ZAMAN_ASIMI_MS } from "../lib/documentScan";

/** 240x320 "belge": kâğıt 235, ince mürekkep çizgileri 30, sol kenardan giren GÖLGE (x<110, parlaklığın %45'i),
 *  ve içeride kapalı koyu bir fotoğraf bloğu (renk 70). */
function sahte(golge: boolean) {
  const w = 240;
  const h = 320;
  const px = new Uint8ClampedArray(w * h * 4);
  const kagit = (x: number, y: number) => {
    let v = 235;
    if (y % 14 < 2 && x > 20 && x < w - 20 && y > 20) v = 30; // yazı çizgisi
    if (x > 120 && x < 200 && y > 200 && y < 270) v = 70; // koyu blok
    return v;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let v = kagit(x, y);
      if (golge && x < 110) v *= 0.45;
      const i = (y * w + x) * 4;
      px[i] = px[i + 1] = px[i + 2] = v;
      px[i + 3] = 255;
    }
  }
  return { px, w, h };
}
const ort = (px: Uint8ClampedArray, w: number, x0: number, x1: number, y0: number, y1: number) => {
  let s = 0;
  let n = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { s += px[(y * w + x) * 4]!; n++; }
  return s / n;
};

describe("gölge giderme (iyilestirPikseller)", () => {
  it("gölgedeki kâğıt, aydınlık kâğıtla aynı beyazlığa gelir", () => {
    const { px, w, h } = sahte(true);
    const onceGolge = ort(px, w, 30, 100, 24, 40);
    const onceAydin = ort(px, w, 130, 200, 24, 40);
    expect(onceAydin - onceGolge).toBeGreaterThan(80); // başlangıçta büyük fark var
    iyilestirPikseller(px, w, h, "auto");
    const golge = ort(px, w, 30, 100, 298, 306);
    const aydin = ort(px, w, 130, 200, 298, 306);
    expect(Math.abs(aydin - golge)).toBeLessThan(12);
    expect(golge).toBeGreaterThan(225);
  });
  it("mürekkep gölgede bile koyu kalır, koyu blok parlamaz", () => {
    const { px, w, h } = sahte(true);
    iyilestirPikseller(px, w, h, "color");
    // y=28..29 satırı yazı çizgisi (28%14==0)
    expect(ort(px, w, 40, 90, 28, 30)).toBeLessThan(110);
    expect(ort(px, w, 130, 190, 210, 260)).toBeLessThan(120); // blok korunur
  });
  it("gölgesiz sayfada kâğıdı bozmaz", () => {
    const { px, w, h } = sahte(false);
    iyilestirPikseller(px, w, h, "color");
    expect(ort(px, w, 130, 200, 298, 306)).toBeGreaterThan(235);
  });
  it("siyah-beyaz çıktı yalnız iki uca yakın değer üretir", () => {
    const { px, w, h } = sahte(true);
    iyilestirPikseller(px, w, h, "bw");
    expect(ort(px, w, 30, 100, 298, 306)).toBeGreaterThan(245); // gölgeli kâğıt beyaz
  });
});

describe("köşe inceltme (dortgenIncelt)", () => {
  it("kaymış köşeleri gerçek kenara çeker", () => {
    const w = 400;
    const h = 300;
    const g = new Float32Array(w * h).fill(90);
    for (let y = 60; y < 240; y++) for (let x = 80; x < 330; x++) g[y * w + x] = 220;
    const kaymis: RQuad = [
      { x: 98, y: 80 }, { x: 310, y: 72 }, { x: 345, y: 255 }, { x: 70, y: 250 },
    ];
    const r = dortgenIncelt(g, w, h, kaymis);
    const hedef = [[80, 60], [330, 60], [330, 240], [80, 240]];
    r.quad.forEach((p, i) => {
      expect(Math.hypot(p.x - hedef[i]![0]!, p.y - hedef[i]![1]!)).toBeLessThan(3);
    });
    expect(r.ortalamaDestek).toBeGreaterThan(0.8);
  });
  it("kenarsız düz görüntüde köşeleri oynatmaz ve destek vermez", () => {
    const w = 300;
    const h = 200;
    const g = new Float32Array(w * h).fill(128);
    const q: RQuad = [{ x: 40, y: 30 }, { x: 260, y: 30 }, { x: 260, y: 170 }, { x: 40, y: 170 }];
    const r = dortgenIncelt(g, w, h, q);
    expect(r.degisti).toBe(false);
    expect(r.ortalamaDestek).toBeLessThan(0.1);
  });
});

describe("sinir ağı zaman aşımı (zamanAsimli)", () => {
  afterEach(() => vi.useRealTimers());
  it("süre dolunca ml-zaman-asimi hatasıyla reddeder", async () => {
    vi.useFakeTimers();
    const asili = new Promise<string>(() => {});
    const sonuc = expect(zamanAsimli(asili)).rejects.toThrow("ml-zaman-asimi");
    await vi.advanceTimersByTimeAsync(ML_ZAMAN_ASIMI_MS + 1);
    await sonuc;
  });
  it("süre dolmadan biten işin sonucunu döndürür", async () => {
    vi.useFakeTimers();
    const is = new Promise<string>((coz) => setTimeout(() => coz("tamam"), 500));
    const sonuc = zamanAsimli(is);
    await vi.advanceTimersByTimeAsync(600);
    await expect(sonuc).resolves.toBe("tamam");
  });
});
