/**
 * ZİNCİRLEME — gerçek işlemlerle uçtan uca (cihazda çalışan araçlar; sunucu yok).
 * Her adımda önceki çıktı yeniden yüklenmeden sıradaki araca geçer.
 */
import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { sample } from "./chain-files";

test.use({ locale: "tr-TR" });
test.setTimeout(120_000);

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("nbpdf-language", "tr"));
});

async function start(page: Page, slug: string, files: { name: string; ext: string; mimeType: string }[]) {
  await page.goto(`/tools/${slug}`);
  await page.getByRole("button", { name: "Yalnızca Zorunlu" }).click({ timeout: 4000 }).catch(() => undefined);
  const input = page.locator('input[type="file"]').first();
  await input.waitFor({ state: "attached" });
  await input.setInputFiles(await Promise.all(files.map(async (f) => ({ name: f.name, mimeType: f.mimeType, buffer: await sample(f.ext) }))));
}

const run = (page: Page, name: string | RegExp) => page.getByRole("button", { name }).first().click();

async function next(page: Page, slug: string) {
  const panel = page.locator(".nb-result-panel");
  await expect(panel).toBeVisible({ timeout: 30_000 });
  await expect(panel.locator("[data-next]").first()).toBeVisible();
  const button = panel.locator(`[data-next="${slug}"]`);
  if (!(await button.count())) await panel.getByTestId("chain-all").click();
  await button.click();
  await expect(page.getByRole("status").filter({ hasText: "bu araca taşındı" })).toBeVisible({ timeout: 15_000 });
}

test("resim → boyutlandır → PDF", async ({ page }) => {
  await start(page, "gorsel-boyutlandir", [{ name: "belge.png", ext: "png", mimeType: "image/png" }]);
  await run(page, "Boyutlandır");
  await next(page, "image-to-pdf");
  await run(page, /PDF'e Çevir/);
  await expect(page.locator(".nb-result-panel").getByTestId("chain-history").locator("li[data-step]")).toHaveCount(2, { timeout: 30_000 });
});

test("metin → PDF → Markdown → PDF → UDF → Word → UDF → PDF → EPUB → PDF", async ({ page }) => {
  await start(page, "txt-to-pdf", [{ name: "belge.txt", ext: "txt", mimeType: "text/plain" }]);
  await run(page, "PDF'ye çevir");
  await next(page, "pdf-to-markdown");
  await run(page, "Markdown'a çevir");
  await next(page, "markdown-to-pdf");
  await run(page, "PDF'ye çevir");
  await next(page, "pdf-to-udf");
  await run(page, "UDF'ye çevir");
  await next(page, "udf-to-word");
  await run(page, "Word'e çevir");
  await next(page, "word-to-udf");
  await run(page, "UDF'ye çevir");
  await next(page, "udf-to-pdf");
  await run(page, "PDF'e çevir");
  await next(page, "pdf-to-epub");
  await run(page, "EPUB'a çevir");
  await next(page, "epub-to-pdf");
  await run(page, "PDF'ye çevir");

  const panel = page.locator(".nb-result-panel");
  const steps = panel.getByTestId("chain-history").locator("li[data-step]");
  await expect(steps).toHaveCount(9, { timeout: 30_000 });

  // Her adım yeniden indirilebilir (ve indirme yeni adım sayılmaz).
  const [dl] = await Promise.all([page.waitForEvent("download"), steps.nth(0).locator('[data-act="download"]').click()]);
  expect(dl.suggestedFilename()).toMatch(/\.pdf$/);
  expect(readFileSync((await dl.path())!).subarray(0, 4).toString()).toBe("%PDF");
  await expect(steps).toHaveCount(9);

  // Geriye dönüş: ilk adımın çıktısıyla başka yöne devam.
  await steps.nth(0).locator('[data-act="branch"]').click();
  const direct = steps.nth(0).locator('[data-next="pdf-to-udf"]');
  if (!(await direct.count())) await steps.nth(0).getByTestId("chain-all").click();
  await direct.click();
  await expect(page).toHaveURL(/pdf-to-udf/);
  await run(page, "UDF'ye çevir");
  await expect(panel.getByTestId("chain-history").locator("li[data-step]")).toHaveCount(2, { timeout: 30_000 });

  // Adımı yeniden yap: girdisiyle aynı araç açılır.
  await panel.locator('li[data-step="pdf-to-udf"] [data-act="redo"]').click();
  await expect(page.getByRole("status").filter({ hasText: "bu araca taşındı" })).toBeVisible({ timeout: 15_000 });
});

test("bölme (ZIP) → birleştirme → resme/PDF devam", async ({ page }) => {
  await start(page, "split-pdf", [{ name: "rapor.pdf", ext: "pdf", mimeType: "application/pdf" }]);
  // Dosya yüklenince sayfa seçici kendiliğinden açılır (aracın kendi davranışı).
  await run(page, "Tamam");
  await run(page, "Eşit parçalar");
  await page.getByRole("spinbutton", { name: /kaç sayfa/ }).fill("1");
  await run(page, /PDF'i Böl/);
  await next(page, "merge");
  await expect(page.getByRole("button", { name: /PDF'i Birleştir/ })).toBeEnabled({ timeout: 20_000 });
  await run(page, /PDF'i Birleştir/);
  await expect(page.locator(".nb-result-panel [data-next]").first()).toBeVisible({ timeout: 30_000 });
});

test("Instagram bölme (birden çok resim) → tek PDF", async ({ page }) => {
  await start(page, "instagram-fotograf-bolme", [{ name: "genis.png", ext: "png", mimeType: "image/png" }]);
  await run(page, "Parçalara böl");
  await next(page, "image-to-pdf");
  await run(page, /PDF'e Çevir/);
  await expect(page.locator(".nb-result-panel")).toBeVisible({ timeout: 30_000 });
});

test("GIF çıktısı → Resim Dönüştürücü", async ({ page }) => {
  await start(page, "fotograftan-gif-yapma", [
    { name: "a.png", ext: "png", mimeType: "image/png" },
    { name: "b.png", ext: "png", mimeType: "image/png" },
  ]);
  await run(page, "GIF oluştur");
  await next(page, "resim-donusturucu");
});

test("sonuç ekranı olmayan araç: indirince yüzen 'Sıradaki işlem' çıkar", async ({ page }) => {
  await start(page, "pdf-yorumla", [{ name: "not.pdf", ext: "pdf", mimeType: "application/pdf" }]);
  const canvas = page.locator("canvas").first();
  await expect(canvas).toBeVisible({ timeout: 20_000 });
  await run(page, "Kutu");
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + 60, box.y + 60);
  await page.mouse.down();
  await page.mouse.move(box.x + 160, box.y + 130, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByTestId("chain-pill")).toHaveCount(0);
  await Promise.all([page.waitForEvent("download"), run(page, /Uygula ve İndir/)]);
  await page.getByTestId("chain-pill").click();
  await page.getByRole("dialog").locator('[data-next="pdf-imzala"]').click();
  await expect(page.getByRole("status").filter({ hasText: "bu araca taşındı" })).toBeVisible({ timeout: 15_000 });
});

test("hazır akış: ana sayfadan başlar, sıradaki adımı gösterir (telefon)", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Yalnızca Zorunlu" }).click({ timeout: 4000 }).catch(() => undefined);
  await page.getByTestId("open-flows").click();
  await page.locator('[data-flow="e-basvuru"]').click();
  await expect(page).toHaveURL(/image-to-pdf/);
  await expect(page.getByTestId("chain-pill")).toContainText("1/3");
  await page.locator('input[type="file"]').first().setInputFiles({ name: "kimlik.png", mimeType: "image/png", buffer: await sample("png") });
  await run(page, /PDF'e Çevir/);
  const panel = page.locator(".nb-result-panel");
  await expect(panel.getByTestId("chain-flow")).toBeVisible({ timeout: 30_000 });
  await expect(panel.locator("[data-next]").first()).toHaveAttribute("data-next", "compress");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  await page.screenshot({ path: "test-results/chain-telefon.png", fullPage: false });
});
