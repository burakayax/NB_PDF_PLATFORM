import { test, expect, devices } from "@playwright/test";
import sharp from "sharp";
import { PDFDocument } from "pdf-lib";

/**
 * YAZDIR DÜĞMESİ — gerçek tarayıcıda. Gerçek yazıcı penceresi test edilemez: window.print taklit edilir,
 * çağrıldığı anda sayfanın durumu (yazdırma katmanı, sayfa boyutu kuralı, görüntü sayısı) kaydedilir.
 */

async function tiff(): Promise<Buffer> {
  return sharp({ create: { width: 1240, height: 1754, channels: 3, background: { r: 200, g: 220, b: 250 } } })
    .withMetadata({ density: 150 })
    .tiff({ compression: "lzw" })
    .toBuffer();
}

const taklit = () => {
  const w = window as unknown as { __print: Array<Record<string, unknown>> };
  w.__print = [];
  window.print = () => {
    const layer = document.getElementById("nb-print-layer");
    w.__print.push({
      layer: !!layer,
      pages: layer ? layer.querySelectorAll("img").length : 0,
      css: document.getElementById("nb-print-style")?.textContent ?? "",
      rootClass: document.documentElement.className,
    });
  };
  Reflect.deleteProperty(window, "showSaveFilePicker");
};

async function sonucaGel(page: import("@playwright/test").Page) {
  await page.goto("/tools/tiff-to-pdf");
  await page.locator('input[type="file"]').first().setInputFiles({ name: "tarama.tif", mimeType: "image/tiff", buffer: await tiff() });
  await page.getByRole("button", { name: /PDF'e çevir|Convert to PDF|Çevir/i }).first().click();
  await expect(page.getByRole("button", { name: /^İndir$|^Download$/ })).toBeVisible({ timeout: 60_000 });
}

test("masaüstü: PDF sonucunda Yazdır çıkar, katman kurulur ve yazdırma bitince temizlenir", async ({ page }) => {
  await page.addInitScript(taklit);
  // Başsız Chromium'da PDF görüntüleyici yok: sayfaları görüntüye çevirme yolu denenir.
  await page.addInitScript(() => Object.defineProperty(navigator, "pdfViewerEnabled", { value: false, configurable: true }));
  await sonucaGel(page);
  const yaz = page.getByTestId("result-print");
  await expect(yaz).toBeVisible();
  await yaz.click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __print: unknown[] }).__print.length), { timeout: 30_000 }).toBe(1);
  const kayit = await page.evaluate(() => (window as unknown as { __print: Array<Record<string, unknown>> }).__print[0]!);
  expect(kayit.layer).toBe(true);
  expect(kayit.pages).toBe(1);
  expect(String(kayit.css)).toContain("@page");
  expect(String(kayit.rootClass)).toContain("nb-printing");
  // Gerçek yazdırma çıktısı: katman açıkken tarayıcının yazdırma biçimiyle PDF alınır; tek sayfa, A4 ölçüsünde, uygulama gizli.
  const cikti = await PDFDocument.load(await page.pdf({ preferCSSPageSize: true, printBackground: true }));
  expect(cikti.getPageCount()).toBe(1);
  const { width, height } = cikti.getPage(0).getSize();
  expect(Math.abs(width - 595)).toBeLessThan(4);
  expect(Math.abs(height - 842)).toBeLessThan(4);
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  await expect(page.locator("#nb-print-layer")).toHaveCount(0);
  await expect(page.locator("#nb-print-style")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.className)).not.toContain("nb-printing");
  await page.getByRole("button", { name: "Yalnızca Zorunlu" }).click({ timeout: 2000 }).catch(() => undefined);
  await page.locator(".nb-result-panel").screenshot({ path: test.info().outputPath("masaustu-sonuc.png") });
});

test("masaüstü: PDF görüntüleyicisi olan tarayıcıda gizli iframe kurulur, yüklenmezse yedek yola düşer ve her şey temizlenir", async ({ page }) => {
  await page.addInitScript(taklit);
  await page.addInitScript(() => Object.defineProperty(navigator, "pdfViewerEnabled", { value: true, configurable: true }));
  await sonucaGel(page);
  await page.getByTestId("result-print").click();
  await expect(page.locator("#nb-print-frame")).toHaveCount(1);
  // Başsız Chromium PDF'i iframe'de göstermez (indirmeye çalışır): zaman aşımından sonra sayfa görüntüsü yoluna düşer.
  await expect.poll(() => page.evaluate(() => (window as unknown as { __print: unknown[] }).__print.length), { timeout: 40_000 }).toBeGreaterThanOrEqual(1);
  await expect(page.locator("#nb-print-frame")).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  await expect(page.locator("#nb-print-layer")).toHaveCount(0);
});

test("fotoğraf aracı: kayıtlı araçta (QR) görsel sonucunda Yazdır çıkar", async ({ page }) => {
  await page.addInitScript(taklit);
  await page.goto("/tools/qr-kod-olusturma");
  await page.locator("input").first().fill("ornek.com");
  await page.getByRole("button", { name: /QR kodu oluştur|Create QR code/i }).first().click();
  const yaz = page.getByTestId("result-print");
  await expect(yaz).toBeVisible({ timeout: 30_000 });
  await yaz.click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __print: unknown[] }).__print.length), { timeout: 20_000 }).toBe(1);
  const kayit = await page.evaluate(() => (window as unknown as { __print: Array<Record<string, unknown>> }).__print[0]!);
  expect(kayit.pages).toBe(1);
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  await expect(page.locator("#nb-print-layer")).toHaveCount(0);
  await page.getByRole("button", { name: "Yalnızca Zorunlu" }).click({ timeout: 2000 }).catch(() => undefined);
  await page.locator(".nb-result-panel").screenshot({ path: test.info().outputPath("qr-sonuc.png") });
});

test.describe("iPhone", () => {
  const { defaultBrowserType: _unused, ...iphone } = devices["iPhone 13"];
  void _unused;
  test.use(iphone);
  test("iPhone: Yazdır çıkar, sayfa görüntüye çevrilip yazdırılır", async ({ page }) => {
    await page.addInitScript(taklit);
    await sonucaGel(page);
    await page.getByTestId("result-print").click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __print: unknown[] }).__print.length), { timeout: 30_000 }).toBe(1);
    await expect(page.getByTestId("result-print-note")).toContainText(/Yazdır/);
    await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
    await expect(page.locator("#nb-print-layer")).toHaveCount(0);
    await page.getByRole("button", { name: "Yalnızca Zorunlu" }).click({ timeout: 2000 }).catch(() => undefined);
  await page.locator(".nb-result-panel").screenshot({ path: test.info().outputPath("iphone-sonuc.png") });
  });
});

test.describe("Uygulama içi tarayıcı", () => {
  test.use({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 250.0" });
  test("Instagram içinde Yazdır gizli, İndir durur", async ({ page }) => {
    await page.addInitScript(taklit);
    await sonucaGel(page);
    await expect(page.getByTestId("result-print")).toHaveCount(0);
  });
});
