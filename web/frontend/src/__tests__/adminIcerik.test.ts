import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { landingTranslations } from "../i18n/landing";
import { getHeroHeadlineOverride, mergeLandingWithCms } from "../lib/landingCmsMerge";
import { HERO_HEADLINE_DEFAULT, HOME_SECTIONS } from "../admin/icerik/homeSections";
import { getToolField, migrateLegacy, setAt, setToolField, tokensFromDisplay, tokensToDisplay, unsetAt, getStr } from "../admin/icerik/cmsDraft";
import { checkFile, formatBytes, usageOf } from "../admin/icerik/mediaTools";

describe("ana sayfa yazıları: eski kayıtla uyum", () => {
  it("eski tek alan iki dile de taşınır, görünen sonuç değişmez", () => {
    const old = { homepage: { heroTitle: "Eski başlık", heroSubtitle: "Eski açıklama {toolCount}" }, TOOLSStrip: { headline: "Eski vitrin" } };
    const m = migrateLegacy(old);
    for (const lang of ["tr", "en"] as const) {
      const before = mergeLandingWithCms(landingTranslations[lang], old, lang);
      const after = mergeLandingWithCms(landingTranslations[lang], m, lang);
      expect(after.hero.headline).toBe(before.hero.headline);
      expect(after.hero.description).toBe(before.hero.description);
      expect(after.features.title).toBe(before.features.title);
      expect(getHeroHeadlineOverride(m, lang)).toBe("Eski başlık");
    }
    expect(getStr(m, ["homepage", "heroTitle"])).toBe("");
  });
  it("kayıt yoksa sitenin varsayılanı aynen kalır", () => {
    expect(mergeLandingWithCms(landingTranslations.tr, {}, "tr")).toEqual(landingTranslations.tr);
    expect(getHeroHeadlineOverride({}, "tr")).toBeNull();
  });
  it("tek kartı değiştirmek diğer kartları silmez", () => {
    const base = landingTranslations.tr;
    const cms = { landing: { tr: { features: { items: [{ icon: base.features.items[0].icon, title: "Yeni", benefit: "" }] } } } };
    const out = mergeLandingWithCms(base, cms, "tr");
    expect(out.features.items.length).toBe(base.features.items.length);
    expect(out.features.items[0].title).toBe("Yeni");
    expect(out.features.items[0].benefit).toBe(base.features.items[0].benefit);
  });
  it("boş soru listesi varsayılanı korur, dolu liste yerine geçer", () => {
    expect(mergeLandingWithCms(landingTranslations.tr, { landing: { tr: { faq: [] } } }, "tr").faq).toEqual(landingTranslations.tr.faq);
    const out = mergeLandingWithCms(landingTranslations.tr, { landing: { tr: { faq: [{ question: "S?", answer: "C." }] } } }, "tr");
    expect(out.faq).toEqual([{ question: "S?", answer: "C." }]);
  });
});

describe("panel yardımcıları", () => {
  it("yer tutucular okunur adla gösterilir ve geri dönüşür", () => {
    const raw = "Toplam {toolCount} araç, {freeCount} üyeliksiz";
    expect(tokensToDisplay(raw)).not.toContain("{");
    expect(tokensFromDisplay(tokensToDisplay(raw))).toBe(raw);
  });
  it("setAt eskiyi bozmaz, unsetAt varsayılana döndürür", () => {
    const a = { x: { y: "1" } };
    const b = setAt(a, ["x", "z"], "2");
    expect(a).toEqual({ x: { y: "1" } });
    expect(unsetAt(b, ["x", "z"])).toEqual(a);
  });
  it("araç düğmesi eski buttonText adıyla da okunur", () => {
    const c = { workspace: { TOOLS: { merge: { buttonText: "Eski" } } } };
    expect(getToolField(c, "merge", "button")).toBe("Eski");
    expect(getToolField(setToolField(c, "merge", "button", "Yeni"), "merge", "button")).toBe("Yeni");
  });
  it("her bölümün sitede nerede göründüğü yazılı ve varsayılanlar boş değil", () => {
    for (const s of HOME_SECTIONS) {
      expect(s.where.length).toBeGreaterThan(10);
      for (const f of s.fields) {
        expect(f.where.length).toBeGreaterThan(5);
        for (const lang of ["tr", "en"] as const) expect(f.getDefault(lang).trim(), `${s.id}.${f.id}.${lang}`).not.toBe("");
        expect(f.soft).toBeLessThanOrEqual(f.hard);
      }
    }
  });
  it("büyük başlığın varsayılanı ana sayfa kodundakiyle aynı", () => {
    const src = readFileSync(resolve(process.cwd(), "src/components/landing/LandingPage.tsx"), "utf8");
    for (const t of ["PDF İşlemlerini", "Hızla ve Güvenle", "Tamamla", "Process PDFs", "Faster and Safer", "Than Ever"]) expect(src).toContain(t);
    expect(HERO_HEADLINE_DEFAULT.tr).toBe("PDF İşlemlerini Hızla ve Güvenle Tamamla");
  });
  it("ana sayfa metinlerinde elle yazılmış araç sayısı yok", () => {
    const src = readFileSync(resolve(process.cwd(), "src/i18n/landing.ts"), "utf8");
    expect(src).not.toMatch(/\b\d+ tools work without an account/);
  });
});

describe("görsel yükleme denetimi", () => {
  it("SVG, yanlış tür ve büyük dosya reddedilir", () => {
    expect(checkFile({ name: "a.svg", type: "image/svg+xml", size: 10 }, true).ok).toBe(false);
    expect(checkFile({ name: "a.exe", type: "application/x-msdownload", size: 10 }, true).ok).toBe(false);
    expect(checkFile({ name: "a.png", type: "image/png", size: 20 * 1024 * 1024 }, false).ok).toBe(false);
    expect(checkFile({ name: "a.png", type: "image/png", size: 20 * 1024 * 1024 }, true).ok).toBe(true);
    expect(checkFile({ name: "a.pdf", type: "application/pdf", size: 20 * 1024 * 1024 }, true).ok).toBe(false);
    expect(checkFile({ name: "a.webp", type: "image/webp", size: 1000 }, true).ok).toBe(true);
  });
  it("kullanım yeri içerik kaydından bulunur", () => {
    const cms = { assets: { logoUrl: "http://x/api/media/files/abc.png", heroImageUrl: "" } };
    expect(usageOf(cms, "abc.png")[0].live).toBe(true);
    expect(usageOf(cms, "zzz.png")).toEqual([]);
    expect(formatBytes(1536)).toBe("2 KB");
  });
});
