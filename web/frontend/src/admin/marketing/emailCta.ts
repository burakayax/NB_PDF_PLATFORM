import { isKnownTarget, targetHref } from "../../lib/linkTargets";
import { MAIL_SITE } from "./campaignTemplates";

/**
 * E-POSTA DÜĞMESİ HEDEFİ — "Hemen deneyin" gibi büyük düğmenin nereye gideceği.
 * Panelde seçilen hedef ("tool:…", "page:…", "path:/…", "url:https://…") e-postada çalışsın diye
 * MUTLAK https adresine çevrilir (e-postada göreli adres açılmaz). Dil: Türkçe (önek yok).
 */

/** Güvenli HTML öznitelik/metin kaçışı. */
export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Hedef → mutlak https adres; bilinmeyen/güvensiz hedefte null. */
export function emailCtaHref(target: string): string | null {
  if (!isKnownTarget(target)) return null;
  const href = targetHref(target, "tr");
  if (!href) return null;
  if (/^https:\/\//i.test(href)) return href;
  if (href.startsWith("/") && !href.startsWith("//")) return `${MAIL_SITE}${href}`;
  return null;
}

/** Şablondaki düğme bağlantıları: em-btn-link sınıfı ya da turuncu düğme biçimi (#ea580c). */
const CTA_ANCHOR = /<a\b(?=[^>]*(?:em-btn-link|#ea580c|rgb\(\s*234\s*,\s*88\s*,\s*12\s*\)))[^>]*>[\s\S]*?<\/a>/gi;

export function hasCtaButton(html: string): boolean {
  CTA_ANCHOR.lastIndex = 0;
  const r = CTA_ANCHOR.test(html);
  CTA_ANCHOR.lastIndex = 0;
  return r;
}

/**
 * Metindeki tüm düğme bağlantılarının adresini (ve verilmişse yazısını) değiştirir.
 * Geçersiz hedefte metni olduğu gibi döndürür. Abonelikten çık vb. bağlantılar düğme biçiminde olmadığı için etkilenmez.
 */
export function applyCtaTarget(html: string, target: string, label?: string): string {
  const href = emailCtaHref(target);
  if (!href) return html;
  const safeHref = escapeHtml(href);
  const safeLabel = label !== undefined && label.trim() !== "" ? escapeHtml(label.trim()) : null;
  return html.replace(CTA_ANCHOR, (anchor) => {
    let out = /\shref\s*=\s*("[^"]*"|'[^']*')/i.test(anchor)
      ? anchor.replace(/(\shref\s*=\s*)("[^"]*"|'[^']*')/i, (_m, p1: string) => `${p1}"${safeHref}"`)
      : anchor.replace(/^<a\b/i, `<a href="${safeHref}"`);
    if (safeLabel !== null) out = out.replace(/(<a\b[^>]*>)[\s\S]*?(<\/a>)$/i, (_m, o: string, c: string) => `${o}${safeLabel}${c}`);
    return out;
  });
}

/** Mevcut düğme yazısı (ilk düğmeden), düz metin. */
export function readCtaLabel(html: string): string {
  CTA_ANCHOR.lastIndex = 0;
  const m = CTA_ANCHOR.exec(html);
  CTA_ANCHOR.lastIndex = 0;
  return m ? m[0].replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").trim() : "";
}
