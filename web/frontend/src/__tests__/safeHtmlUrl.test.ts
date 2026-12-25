// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { htmlToPlainText, sanitizeRichHtmlSafe } from "../lib/safeHtml";
import { safeExternalUrl } from "../lib/safeUrl";

const SALDIRILAR = [
  '<img src=x onerror="window.__PWNED=1">metin',
  '"><svg onload="window.__PWNED=1">',
  "<script>window.__PWNED=1</script>ok",
  '<b onmouseover="window.__PWNED=1">kalin</b>',
  '<span style="background:url(javascript:window.__PWNED=1);color:red">x</span>',
  '<div style="x:expression(alert(1))">x</div>',
  '<a href="javascript:window.__PWNED=1">tikla</a>',
  "<iframe src=//evil></iframe><object data=x></object><embed src=x>",
  "<math><mi xlink:href=javascript:alert(1)>x</mi></math>",
  '<form action="//evil"><input name=a><button>x</button></form>',
  '<link rel=stylesheet href="//evil/x.css"><style>@import url(//evil)</style>',
  '<font face="x\\" onmouseover=\\"alert(1)">x</font>',
  "<template><img src=x onerror=alert(1)></template>",
];

describe("sanitizeRichHtmlSafe", () => {
  for (const s of SALDIRILAR) {
    it(`etkisiz: ${s.slice(0, 40)}`, () => {
      const out = sanitizeRichHtmlSafe(s);
      const kap = document.createElement("div");
      kap.innerHTML = out;
      kap.querySelectorAll("*").forEach((el) => {
        expect(["DIV", "P", "SPAN", "B", "STRONG", "I", "EM", "U", "S", "STRIKE", "BR", "FONT", "SUB", "SUP", "UL", "OL", "LI", "H1", "H2", "H3"]).toContain(el.tagName);
        for (const a of Array.from(el.attributes)) expect(["style", "color", "size", "face", "align"]).toContain(a.name);
        expect(el.getAttribute("style") ?? "").not.toMatch(/url\s*\(|expression|javascript|@import/i);
      });
    });
  }
  it("biçimi korur", () => {
    const out = sanitizeRichHtmlSafe('<div><b>a</b> <span style="color:#ff0000;font-size:14px">b</span><br>c</div>');
    expect(out).toContain("<b>a</b>");
    expect(out).toContain("color:#ff0000");
    expect(out).toContain("<br>");
  });
});

describe("htmlToPlainText", () => {
  it("etiketsiz düz metin verir, betik çalıştırmaz", () => {
    expect(htmlToPlainText('<b>a</b><img src=x onerror="window.__PWNED=1">b')).toBe("ab");
    expect((window as unknown as { __PWNED?: number }).__PWNED).toBeUndefined();
  });
});

describe("safeExternalUrl", () => {
  it("güvenli adresleri geçirir", () => {
    expect(safeExternalUrl("https://pdfplatform.app/x?y=1")).toBe("https://pdfplatform.app/x?y=1");
    expect(safeExternalUrl("mailto:a@b.co")).toBe("mailto:a@b.co");
    expect(safeExternalUrl("/privacy")).toBe("/privacy");
  });
  it("tehlikelileri reddeder", () => {
    for (const u of ["javascript:alert(1)", " JaVa\tScRiPt:alert(1)", "data:text/html,<script>1</script>", "vbscript:x", "file:///C:/Windows/win.ini", "", null, undefined, 5]) {
      expect(safeExternalUrl(u as unknown)).toBeUndefined();
    }
  });
});
