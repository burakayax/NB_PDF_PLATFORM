// Kullanıcı veya sistem metnini HTML e-posta gövdesinde güvenle göstermek için kaçışlar uygular.
// <script> veya özel karakterlerin şablonu bozmasını veya XSS riskini azaltır.
// Atlanırsa veya eksik kalırsa e-posta istemcilerinde biçim bozulması veya enjeksiyon riski artar.
export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Çift tırnaklı HTML öznitelik değerleri için güvenli metin üretir (satır sonlarını sadeleştirir).
// Öznitelik içi tırnak kaçışı, gövde kaçışıyla birlikte tutarlı olmalıdır.
// Kullanılmazsa href veya title gibi alanlarda öznitelik sınırları kırılabilir.
export function escapeHtmlAttr(text: string): string {
  return escapeHtml(text).replace(/\n/g, " ");
}

/**
 * E-postanın düz metin (text/plain) karşılığını HTML'den üretir.
 * Bağlantılar "etiket (adres)" biçiminde korunur; gizli ön izleme satırı ve stil/baş kısmı atılır.
 * Düz metin parçası boş ya da tek satır olursa spam süzgeçleri puan kırar ve metin tabanlı
 * istemciler (akıllı saat, bazı kurumsal ağlar) içeriği hiç göremez.
 */
export function htmlToPlainText(html: string): string {
  const decode = (s: string) =>
    s
      .replace(/&nbsp;|&#8203;|&zwnj;/g, " ")
      .replace(/&rarr;/g, "→")
      .replace(/&#10003;/g, "✓")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'");
  const body = html.includes("<body") ? html.slice(html.indexOf("<body")) : html;
  const text = body
    .replace(/<div style="display:none[\s\S]*?<\/div>/i, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<a\s[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_m, href: string, label: string) => {
      const l = label.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      if (!l || l === href) return href;
      return `${l} (${href})`;
    })
    .replace(/<\/(p|div|h1|h2|h3|tr|table)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/td>/gi, " ")
    .replace(/<[^>]+>/g, "");
  return decode(text)
    .split("\n")
    .map((l) => l.replace(/[ \t]+/g, " ").trim())
    .filter((l, i, a) => l !== "" || (i > 0 && a[i - 1] !== ""))
    .join("\n")
    .trim();
}
