// @vitest-environment node
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Sitenin güvenlik kuralı (render.yaml `/*` Content-Security-Policy) "yazıdan kod çalıştırma"yı
 * (`unsafe-eval`) YASAKLAR. Aşağıdaki kalıplar kuralı tetikler ve canlıda "EvalError" olarak görünür
 * (HEIC aracında yaşandı). Bu test aynı hatanın başka araçta sessizce geri gelmesini önler.
 */
const SRC = path.resolve(__dirname, "..");
function files(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === "__tests__") continue;
      files(p, out);
    } else if (/\.(ts|tsx)$/.test(e.name)) out.push(p);
  }
  return out;
}
const ALL = files(SRC).map((f) => ({ f: path.relative(SRC, f).replace(/\\/g, "/"), s: fs.readFileSync(f, "utf8") }));

describe("CSP: unsafe-eval gerektiren kod yok", () => {
  it("kaynakta eval( / new Function( yok", () => {
    const kotu = ALL.filter(({ s }) => /(^|[^\w.$])eval\s*\(|new\s+Function\s*\(/.test(s.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, ""))).map((x) => x.f);
    expect(kotu).toEqual([]);
  });

  it("setTimeout/setInterval'a metin verilmiyor", () => {
    const kotu = ALL.filter(({ s }) => /set(Timeout|Interval)\(\s*["'`]/.test(s)).map((x) => x.f);
    expect(kotu).toEqual([]);
  });

  it("pdf.js her getDocument çağrısında isEvalSupported:false kullanıyor", () => {
    const kotu: string[] = [];
    for (const { f, s } of ALL) {
      for (const m of s.matchAll(/\.getDocument\(/g)) {
        const parca = s.slice(m.index!, m.index! + 420);
        // Çağrının kapanışına kadar bak (iç içe parantez: en fazla ~400 karakter yeter).
        if (!/isEvalSupported\s*:\s*false/.test(parca)) kotu.push(`${f}:${s.slice(0, m.index!).split("\n").length}`);
      }
    }
    expect(kotu).toEqual([]);
  });

  it("HEIC kütüphanesi yalnız CSP derlemesinden (heic-to/csp) alınıyor", () => {
    const kotu = ALL.filter(({ s }) => /from\s+["']heic-to["']|import\(\s*["']heic-to["']\s*\)/.test(s)).map((x) => x.f);
    expect(kotu).toEqual([]);
  });

  it("render.yaml CSP'sinde unsafe-eval yok (kural gevşetilmedi)", () => {
    const yaml = fs.readFileSync(path.resolve(SRC, "../../../render.yaml"), "utf8");
    const m = /name: Content-Security-Policy\s*\n\s*value: "([^"]+)"/.exec(yaml);
    expect(m).not.toBeNull();
    expect(m![1]).not.toMatch(/'unsafe-eval'/);
    expect(m![1]).toMatch(/script-src[^;]*'wasm-unsafe-eval'/);
  });
});
