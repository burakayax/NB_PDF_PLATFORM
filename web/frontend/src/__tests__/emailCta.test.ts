import { describe, expect, it } from "vitest";
import { CAMPAIGN_TEMPLATES, MAIL_SITE } from "../admin/marketing/campaignTemplates";
import { applyCtaTarget, emailCtaHref, hasCtaButton, readCtaLabel } from "../admin/marketing/emailCta";
import { isKnownTarget } from "../lib/linkTargets";

const tpl = (id: string) => CAMPAIGN_TEMPLATES.find((t) => t.id === id)!;

describe("e-posta düğme hedefi", () => {
  it("hedefleri mutlak https adrese çevirir (Türkçe, önek yok)", () => {
    expect(emailCtaHref("page:video")).toBe(`${MAIL_SITE}/video`);
    expect(emailCtaHref("page:photo")).toBe(`${MAIL_SITE}/fotograf`);
    expect(emailCtaHref("page:signup")).toBe(`${MAIL_SITE}/register`);
    expect(emailCtaHref("page:contact")).toBe(`${MAIL_SITE}/#contact`);
    expect(emailCtaHref("tool:compress")).toMatch(/^https:\/\/www\.pdfplatform\.app\/tools\//);
    expect(emailCtaHref("path:/blog/x")).toBe(`${MAIL_SITE}/blog/x`);
    expect(emailCtaHref("url:https://example.com/a")).toBe("https://example.com/a");
  });
  it("güvensiz ya da bilinmeyen hedefi reddeder", () => {
    expect(emailCtaHref("url:http://x.com")).toBeNull();
    expect(emailCtaHref("url:javascript:alert(1)")).toBeNull();
    expect(emailCtaHref("path:javascript:alert(1)")).toBeNull();
    expect(emailCtaHref("tool:yok")).toBeNull();
    expect(emailCtaHref("")).toBeNull();
  });
  it("yeni özellikler şablonu varsayılan olarak Video sayfasına gider ve seçileni uygular", () => {
    const t = tpl("whats-new");
    expect(t.ctaTarget).toBe("page:video");
    expect(hasCtaButton(t.bodyHtml)).toBe(true);
    const out = applyCtaTarget(t.bodyHtml, "page:photo", "Fotoğraf araçlarına git");
    expect(out).toContain(`class="em-btn-link" href="${MAIL_SITE}/fotograf"`);
    expect(out).toContain(">Fotoğraf araçlarına git</a>");
    expect(out).not.toContain(`href="${MAIL_SITE}/video"`);
  });
  it("tüm şablonların varsayılan hedefi geçerli ve düğme bağlantısı mutlak https", () => {
    for (const t of CAMPAIGN_TEMPLATES) {
      expect(isKnownTarget(t.ctaTarget!)).toBe(true);
      expect(hasCtaButton(t.bodyHtml)).toBe(true);
      const out = applyCtaTarget(t.bodyHtml, t.ctaTarget!);
      const hrefs = [...out.matchAll(/<a\b[^>]*href="([^"]*)"/g)].map((m) => m[1]);
      expect(hrefs.length).toBeGreaterThan(0);
      for (const h of hrefs) expect(h).toMatch(/^https:\/\//);
    }
  });
  it("düğme dışındaki bağlantılara dokunmaz", () => {
    const html = `<a href="https://a.test/abonelik">çık</a><a href="/x" style="background:#ea580c;">Git</a>`;
    const out = applyCtaTarget(html, "page:video");
    expect(out).toContain(`href="https://a.test/abonelik"`);
    expect(out).toContain(`href="${MAIL_SITE}/video"`);
  });
  it("özel adres ve düğme yazısı kaçışlıdır (xss güvenli)", () => {
    const html = `<a class="em-btn-link" href="x">Git</a>`;
    const out = applyCtaTarget(html, `url:https://e.com/a"onmouseover="alert(1)`, `<img src=x onerror=alert(1)>`);
    expect(out).not.toMatch(/<img/);
    expect(out).not.toContain(`"onmouseover`);
    expect(out).toContain("&quot;onmouseover");
    expect(out).toContain("&lt;img");
  });
  it("geçersiz hedefte metin değişmez; düğme yazısı okunur", () => {
    const t = tpl("whats-new");
    expect(applyCtaTarget(t.bodyHtml, "url:http://x.com")).toBe(t.bodyHtml);
    expect(readCtaLabel(t.bodyHtml)).toBe("Hemen deneyin");
  });
});
