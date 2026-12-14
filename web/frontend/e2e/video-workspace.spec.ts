/**
 * ÇALIŞMA EKRANI KURALLARI (video ve ses araçları), 1366x768, dosya yüklüyken:
 *  - bütün ayarlar tek panelin içinde, panel önizlemeyle aynı ekranda
 *  - ana düğme kaydırmadan görünür
 *  - tek oynatıcı, tek zaman çubuğu
 *  - ayar değiştirilirken pencere/karartma açılmaz, önizleme görünür kalır ve üstüne katman gelmez
 */
import { test, expect } from "./fixtures";
import type { Page } from "@playwright/test";
import { MEDIA } from "./media-samples";

type Case = { slug: string; files: string[]; compare?: boolean };

const one = (key: string, slugs: string): Case[] => slugs.split(" ").map((slug) => ({ slug, files: [key] }));

const CASES: Case[] = [
  ...one("mp4", "video-sikistirma video-donusturucu video-boyutlandirma video-bilgi-silme video-kesme video-bolme video-tekrarlama video-kirpma video-dondurme video-hizlandirma video-ters-cevirme video-bulaniklastirma videoya-yazi-ekleme videoya-filigran-ekleme videoya-altyazi-ekleme videoya-muzik-ekleme video-ses-yukseltme videodan-gif-yapma videodan-fotograf-alma"),
  { slug: "video-renk-ayari", files: ["mp4"], compare: true },
  { slug: "video-birlestirme", files: ["mp4", "mov"] },
  { slug: "videolari-yan-yana-koyma", files: ["mp4", "mov"] },
  ...one("mov", "mov-mp4-cevirme"),
  ...one("webm", "webm-mp4-cevirme"),
  ...one("mkv", "mkv-mp4-cevirme"),
  ...one("gif", "gif-mp4-cevirme"),
  ...one("png", "fotograftan-video-yapma"),
  ...one("mp3", "sesten-video-yapma ses-donusturucu ses-sikistirma ses-kesme zil-sesi-yapma ses-yukseltme ses-hizi-degistirme ses-degistirici ses-ters-cevirme sessizlik-silme gurultu-azaltma ses-yaziya-cevirme"),
  { slug: "ses-birlestirme", files: ["mp3", "wav"] },
  ...one("m4a", "m4a-mp3-cevirme"),
  ...one("wav", "wav-mp3-cevirme"),
  ...one("opus", "whatsapp-ses-mp3-cevirme"),
  ...one("srt", "altyazi-donusturucu"),
];

const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR4nGP8z8Dwn4GBgYGJAQoAAB8QAgJk0j3HAAAAAElFTkSuQmCC";

async function open(page: Page, c: Case) {
  await page.addInitScript(() => {
    localStorage.setItem("nb-language", "tr");
    localStorage.setItem("nbpdf-cookie-consent-v3", JSON.stringify({ decided: true, analytics: false }));
  });
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(`/tools/${c.slug}`);
  const tool = page.locator(`[data-tool="${c.slug}"]`);
  await tool.locator("input[type=file]:not(.vt-hidden)").first().setInputFiles(
    c.files.map((key, i) => ({ name: `ornek${i}.${key}`, mimeType: "", buffer: Buffer.from(key === "png" ? PNG : MEDIA[key]!, "base64") })),
  );
  await expect(tool.locator("[data-run]")).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(900);
  return tool;
}

/** Ekranda görünen kurallar; ihlaller liste olarak döner. */
const problems = (page: Page, compare: boolean) =>
  page.evaluate((compare) => {
    const out: string[] = [];
    const rect = (s: string) => document.querySelector(s)?.getBoundingClientRect();
    const seen = (e: Element) => {
      const r = e.getBoundingClientRect();
      return r.width > 40 && r.height > 20 && getComputedStyle(e).visibility !== "hidden" && !e.closest(".vt-pane--hidden") && !e.classList.contains("vt-offscreen");
    };
    const panel = document.querySelector("[data-panel]")!;
    const stage = document.querySelector("[data-stage]");
    for (const s of document.querySelectorAll("[data-tool] [data-setting]")) if (!panel.contains(s)) out.push(`panel disinda ayar: ${s.getAttribute("data-setting")}`);
    const run = rect("[data-run]")!;
    if (run.bottom > innerHeight + 1 || run.top < 0) out.push(`ana dugme gorunmuyor (${Math.round(run.top)}-${Math.round(run.bottom)})`);
    const hit = document.elementFromPoint(run.x + run.width / 2, run.y + run.height / 2);
    if (!hit?.closest("[data-run]")) out.push("ana dugmenin ustunde baska bir sey var");
    if (stage) {
      const s = stage.getBoundingClientRect();
      const p = panel.getBoundingClientRect();
      if (p.left < s.right - 4 || s.top >= innerHeight || p.top >= innerHeight) out.push("panel onizlemenin yaninda degil");
      const screens = [...stage.querySelectorAll("video, canvas:not([data-scrub])")].filter(seen);
      if (screens.length > (compare ? 2 : 1)) out.push(`birden fazla goruntu: ${screens.length}`);
      if (stage.querySelectorAll("[data-timeline], input[type=range]").length > 2) out.push("birden fazla zaman cubugu");
      if (stage.querySelectorAll("[data-timeline]").length > 1) out.push("birden fazla zaman cubugu");
      if (stage.querySelector("video[controls], audio[controls]") && stage.querySelector("[data-timeline]")) out.push("ikinci oynatici");
      for (const screen of screens) {
        const r = screen.getBoundingClientRect();
        const top = document.elementFromPoint(r.x + r.width / 2, r.y + 8);
        if (top && !stage.contains(top)) out.push(`onizlemenin ustunde katman: ${top.className}`);
        for (let e: Element | null = screen; e; e = e.parentElement) {
          const st = getComputedStyle(e);
          if (st.filter !== "none" || Number(st.opacity) < 1) out.push(`onizleme bulanik/soluk: ${e.className}`);
        }
      }
    }
    for (const d of document.querySelectorAll('[role="dialog"], .vt-veil')) if (seen(d)) out.push("pencere/karartma acik");
    return out;
  }, compare);

for (const c of CASES) {
  test(`calisma ekrani: ${c.slug}`, async ({ page }) => {
    const tool = await open(page, c);
    expect(await problems(page, !!c.compare)).toEqual([]);
    // Her ayar grubunda başka bir seçenek ve sürgü denenir; kurallar bozulmamalı.
    const groups = tool.locator("[data-panel] [data-setting]");
    for (let i = 0; i < (await groups.count()); i++) {
      const group = groups.nth(i);
      const chip = group.locator('[role="radio"][aria-checked="false"]').first();
      if (await chip.count()) await chip.click();
      const range = group.locator('input[type="range"]').first();
      if (await range.count()) await range.press("ArrowRight");
    }
    await page.waitForTimeout(400);
    // Ayarlarla panel uzayabilir; ana düğme yine görünür kalmalı.
    expect(await problems(page, !!c.compare)).toEqual([]);
  });
}

test("video bilgisi: ana dugme kaydirmadan gorunur", async ({ page }) => {
  const tool = await open(page, { slug: "video-bilgisi", files: ["mp4"] });
  await expect(tool.locator("[data-run]")).toBeInViewport({ ratio: 1 });
});

for (const slug of ["ekran-kaydi", "kamera-kaydi", "ses-kaydi"]) {
  test(`kayit ekrani kaydirmadan sigar: ${slug}`, async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("nb-language", "tr");
      localStorage.setItem("nbpdf-cookie-consent-v3", JSON.stringify({ decided: true, analytics: false }));
    });
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto(`/tools/${slug}`);
    const tool = page.locator(`[data-tool="${slug}"]`);
    await expect(tool.locator("[data-run]")).toBeVisible();
    for (const el of [tool.locator("[data-run]"), ...(await tool.locator("[data-setting]").all())]) await expect(el).toBeInViewport({ ratio: 1 });
  });
}

test("sesi tumden kaldirmada onizleme yok, aralik secilince var", async ({ page }) => {
  const tool = await open(page, { slug: "video-ses-kaldirma", files: ["mp4"] });
  await expect(tool.locator("[data-stage]")).toHaveCount(0);
  await tool.getByRole("radio", { name: /Yalnız seçtiğim aralık/ }).click();
  await expect(tool.locator("[data-stage] video")).toBeVisible();
});

test("tek dosyalik aracta tek dosya satiri: Degistir ve sil", async ({ page }) => {
  const tool = await open(page, { slug: "video-bolme", files: ["mp4"] });
  await expect(tool.locator("[data-onefile]")).toHaveCount(1);
  await expect(tool.locator(".nb-dropzone")).toHaveCount(0);
  await tool.locator('[data-onefile] input[type="file"]').setInputFiles({ name: "yeni.mp4", mimeType: "video/mp4", buffer: Buffer.from(MEDIA.mp4!, "base64") });
  await expect(tool.locator("[data-onefile]")).toContainText("yeni.mp4");
  await tool.locator("[data-onefile]").getByRole("button", { name: "Kaldır" }).click();
  await expect(tool.locator(".nb-dropzone")).toBeVisible();
});
