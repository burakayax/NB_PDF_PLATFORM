import { describe, expect, it } from "vitest";
import { shortStamp, stamp, toCues, toPlainText, toSrt, toVtt } from "../lib/speech/format";
import { Resampler, TARGET_RATE, WINDOW_SEC, Windower, quietestCut } from "../lib/speech/windows";

const segs = [
  { start: 0, end: 2.5, text: "Merhaba dünya." },
  { start: 2.6, end: 5, text: "Nasılsınız?" },
  { start: 9, end: 12.25, text: "Yeni paragraf başlıyor." },
];

describe("zaman damgası", () => {
  it("SRT virgül, VTT nokta kullanır", () => {
    expect(stamp(3723.456, ",")).toBe("01:02:03,456");
    expect(stamp(3723.456, ".")).toBe("01:02:03.456");
    expect(stamp(-1, ",")).toBe("00:00:00,000");
  });
  it("kısa gösterim", () => {
    expect(shortStamp(67)).toBe("1:07");
    expect(shortStamp(3727)).toBe("1:02:07");
  });
});

describe("çıktı biçimleri", () => {
  it("SRT sıra numarası + aralık + metin", () => {
    const out = toSrt(segs);
    expect(out.startsWith("1\n00:00:00,000 --> 00:00:02,500\nMerhaba dünya.\n")).toBe(true);
    expect(out).toContain("3\n00:00:09,000 --> 00:00:12,250\nYeni paragraf başlıyor.");
  });
  it("VTT başlığı ile başlar", () => {
    expect(toVtt(segs).startsWith("WEBVTT\n\n00:00:00.000 --> 00:00:02.500")).toBe(true);
  });
  it("düz metin uzun boşlukta paragraf açar", () => {
    expect(toPlainText(segs)).toBe("Merhaba dünya. Nasılsınız?\n\nYeni paragraf başlıyor.");
    expect(toPlainText(segs, true).split("\n")[2]).toBe("[0:09] Yeni paragraf başlıyor.");
  });
  it("uzun satır süre paylaştırılarak bölünür, bitiş aynı kalır", () => {
    const long = "kelime ".repeat(30).trim();
    const cues = toCues([{ start: 10, end: 20, text: long }]);
    expect(cues.length).toBeGreaterThan(1);
    expect(cues[0]!.start).toBe(10);
    expect(cues[cues.length - 1]!.end).toBeCloseTo(20, 5);
    expect(cues.every((c) => c.text.length <= 84)).toBe(true);
  });
});

describe("ses pencereleri", () => {
  it("48 kHz → 16 kHz oranı üçte bir", () => {
    const r = new Resampler(48000);
    expect(r.push(new Float32Array(48000)).length).toBe(16000);
  });
  it("Pencere süresinden uzun ses parçalara bölünür, hiçbiri sınırı aşmaz, toplam korunur", () => {
    const w = new Windower();
    const total = TARGET_RATE * 100;
    const wins = [...w.add(new Float32Array(total).fill(0.1)), ...w.flush()];
    expect(wins.length).toBeGreaterThanOrEqual(4);
    expect(wins.every((x) => x.samples.length <= WINDOW_SEC * TARGET_RATE)).toBe(true);
    expect(wins.reduce((n, x) => n + x.samples.length, 0)).toBe(total);
    let at = 0;
    for (const x of wins) {
      expect(x.start).toBeCloseTo(at, 3);
      at += x.samples.length / TARGET_RATE;
    }
  });
  it("kesim en sessiz yerden yapılır", () => {
    const buf = new Float32Array(WINDOW_SEC * TARGET_RATE).fill(0.3);
    const quiet = (WINDOW_SEC - 3) * TARGET_RATE;
    buf.fill(0, quiet, quiet + TARGET_RATE / 2);
    const cut = quietestCut(buf);
    expect(cut).toBeGreaterThanOrEqual(quiet);
    expect(cut).toBeLessThanOrEqual(quiet + TARGET_RATE / 2);
  });
});
