import { describe, expect, it } from "vitest";
import { temizNot } from "../modules/signature/signature.note.js";

/** İmza isteği notu alıcıda dangerouslySetInnerHTML ile gösterilir: çıktıda hiçbir canlı etiket/öznitelik olmamalı. */
const SALDIRILAR = [
  '<img src=x onerror="window.__PWNED=1">',
  '"><svg onload=window.__PWNED=1>',
  "<script>window.__PWNED=1</script>",
  "<SCRIPT SRC=//evil/x.js></SCRIPT>",
  '<a href="javascript:window.__PWNED=1">tikla</a>',
  '<b onmouseover="window.__PWNED=1">kalin</b>',
  '<span style="background:url(javascript:window.__PWNED=1);color:red">x</span>',
  '<span style="color:red;} body{display:none}">x</span>',
  "<iframe src=//evil></iframe>",
  '<div style="x:expression(window.__PWNED=1)">x</div>',
  "<<script>script>window.__PWNED=1<</script>/script>",
  '<font color="red\\" onmouseover=\\"alert(1)">x</font>',
  "<img src=x onerror=window.__PWNED=1",
  "<style>@import 'http://evil/x.css'</style>merhaba",
];

describe("imza notu temizleyici (XSS)", () => {
  for (const s of SALDIRILAR) {
    it(`etkisiz: ${s.slice(0, 40)}`, () => {
      const out = temizNot(s);
      // İzin verilen etiketler dışında hiçbir "<tag" kalmaz.
      const etiketler = [...out.matchAll(/<\s*\/?\s*([a-zA-Z0-9]+)/g)].map((m) => m[1]!.toLowerCase());
      for (const e of etiketler) expect(["b", "i", "u", "div", "p", "span", "br"]).toContain(e);
      // Metin düğümündeki kaçışlı "&lt;img onerror=" zararsızdır; asıl denetim GERÇEK etiketlerin içinde.
      const gercekEtiketler = [...out.matchAll(/<[^>]*>/g)].map((m) => m[0]).join(" ");
      expect(gercekEtiketler).not.toMatch(/\bon\w+\s*=/i);
      expect(gercekEtiketler).not.toMatch(/javascript:/i);
      expect(gercekEtiketler).not.toMatch(/url\s*\(/i);
      expect(gercekEtiketler).not.toMatch(/expression/i);
      // style özniteliği yalnız temizlenmiş biçimde (renk/boyut/kalın/italik/altçizgi) gelebilir.
      for (const m of out.matchAll(/style="([^"]*)"/g)) expect(m[1]).toMatch(/^(color:#[0-9a-f]{3,8}|font-size:\d+px|font-weight:700|font-style:italic|text-decoration:underline)(;(color:#[0-9a-f]{3,8}|font-size:\d+px|font-weight:700|font-style:italic|text-decoration:underline))*$/i);
    });
  }
  it("biçimli notu korur", () => {
    const out = temizNot('<b>Önemli</b> <span style="color:#ff0000">kırmızı</span>');
    expect(out).toContain("<b>Önemli</b>");
    expect(out).toContain("color:#ff0000");
  });
});
