/**
 * Zengin metin kutularında (PDF Düzenle, imza notu, yönetici e-posta editörü) tutulan HTML'i
 * kullanıcıya geri yüklemeden önce temizler. Düzenli ifade değil, tarayıcının KENDİ ayrıştırıcısı
 * (DOMParser; betik çalıştırmaz, resim yüklemez) + izin listesi kullanılır:
 *   - yalnız biçim etiketleri kalır (kalın, italik, altı çizili, renk, yazı boyutu, satır sonu…);
 *   - tüm "on…" olay öznitelikleri, <script>/<img>/<svg>/<iframe>… ve her bağlantı düşer;
 *   - style değerinde url(), expression(), @import, javascript: geçen bildirimler atılır.
 */
const IZINLI_ETIKET = new Set(["DIV", "P", "SPAN", "B", "STRONG", "I", "EM", "U", "S", "STRIKE", "BR", "FONT", "SUB", "SUP", "UL", "OL", "LI", "H1", "H2", "H3"]);
const IZINLI_STIL = new Set([
  "color", "background-color", "font-family", "font-size", "font-weight", "font-style", "text-align", "line-height",
  "text-decoration", "text-decoration-line", "letter-spacing", "word-spacing", "text-transform", "vertical-align",
]);
const RENK = /^(#[0-9a-f]{3,8}|[a-z]{3,20}|rgba?\(\s*\d{1,3}\s*(,\s*[\d.]+\s*){2,3}\))$/i;

function stilTemizle(stil: string): string {
  const cikti: string[] = [];
  for (const parca of stil.split(";")) {
    const i = parca.indexOf(":");
    if (i < 0) continue;
    const ad = parca.slice(0, i).trim().toLowerCase();
    const deger = parca.slice(i + 1).trim();
    if (!IZINLI_STIL.has(ad) || !deger || deger.length > 120) continue;
    if (/url\s*\(|expression|@import|javascript|vbscript|[<>{}\\]/i.test(deger)) continue;
    cikti.push(`${ad}:${deger}`);
  }
  return cikti.join(";");
}

function dugumTemizle(kaynak: Node, hedefBelge: Document, hedef: Node): void {
  kaynak.childNodes.forEach((c) => {
    if (c.nodeType === 3) {
      hedef.appendChild(hedefBelge.createTextNode(c.textContent ?? ""));
      return;
    }
    if (c.nodeType !== 1) return;
    const el = c as Element;
    if (!IZINLI_ETIKET.has(el.tagName)) {
      // Güvensiz kapsayıcıların içeriği de atılır; zararsız bilinmeyen etiketin yalnız metni kalır.
      if (/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|SVG|MATH|TEMPLATE|NOSCRIPT|LINK|META|IMG|VIDEO|AUDIO|FORM|INPUT|TEXTAREA|SELECT|BUTTON)$/i.test(el.tagName)) return;
      dugumTemizle(el, hedefBelge, hedef);
      return;
    }
    const yeni = hedefBelge.createElement(el.tagName.toLowerCase());
    const stil = el.getAttribute("style");
    if (stil) {
      const t = stilTemizle(stil);
      if (t) yeni.setAttribute("style", t);
    }
    if (el.tagName === "FONT") {
      const renk = el.getAttribute("color");
      if (renk && RENK.test(renk.trim())) yeni.setAttribute("color", renk.trim());
      const boy = el.getAttribute("size");
      if (boy && /^[1-7]$/.test(boy)) yeni.setAttribute("size", boy);
      const yuz = el.getAttribute("face");
      if (yuz && /^[\p{L}\p{N} ,'-]{1,60}$/u.test(yuz)) yeni.setAttribute("face", yuz);
    }
    const hiza = el.getAttribute("align");
    if (hiza && /^(left|right|center|justify)$/i.test(hiza)) yeni.setAttribute("align", hiza.toLowerCase());
    hedef.appendChild(yeni);
    dugumTemizle(el, hedefBelge, yeni);
  });
}

/** Zengin metin HTML'ini izin listesiyle temizler (betik çalıştırmadan). */
export function sanitizeRichHtmlSafe(html: string): string {
  if (typeof DOMParser === "undefined") return escapeText(html);
  const doc = new DOMParser().parseFromString(`<!doctype html><body>${String(html ?? "").slice(0, 200_000)}`, "text/html");
  const hedefBelge = document.implementation.createHTMLDocument("");
  const kap = hedefBelge.createElement("div");
  dugumTemizle(doc.body, hedefBelge, kap);
  return kap.innerHTML;
}

/** HTML'in yalnız görünen metni (betik çalıştırmadan, resim yüklemeden). */
export function htmlToPlainText(html: string): string {
  if (typeof DOMParser === "undefined") return escapeText(html);
  const doc = new DOMParser().parseFromString(`<!doctype html><body>${String(html ?? "")}`, "text/html");
  return (doc.body.textContent ?? "").trim();
}

function escapeText(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
