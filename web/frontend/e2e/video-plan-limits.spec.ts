/**
 * Video/ses araçlarında paket sınırları: yazılan sınır, sınır aşımı kartı, zincirle taşınan dosya
 * (sınır atlatılamaz) ve toplu işlem.
 */
import { test, expect } from "./fixtures";
import type { Page } from "@playwright/test";
import { MEDIA } from "./media-samples";

type Plan = "GUEST" | "FREE" | "STARTER" | "PRO";

async function as(page: Page, plan: Plan) {
  await page.addInitScript((member) => {
    localStorage.setItem("nb-language", "tr");
    localStorage.setItem("nbpdf-cookie-consent-v3", JSON.stringify({ decided: true, analytics: false }));
    if (member) localStorage.setItem("nb_session_hint", "1");
  }, plan !== "GUEST");
  if (plan !== "GUEST") {
    await page.route("**/api/auth/refresh", (r) =>
      r.fulfill({ json: { accessToken: "e2e", user: { id: "e2e", email: "e2e@example.com", name: "Deneme", firstName: "Deneme", lastName: "Kisi", plan, role: "USER", preferredLanguage: "tr", emailVerified: true } } }),
    );
  }
}

const mp4 = (name: string) => ({ name, mimeType: "video/mp4", buffer: Buffer.from(MEDIA.mp4!, "base64") });
const input = (page: Page) => page.locator('[data-tool="video-sikistirma"] input[type=file]').first();

for (const [plan, label] of [["GUEST", "100 MB"], ["FREE", "200 MB"], ["STARTER", "500 MB"], ["PRO", "2 GB"]] as const) {
  test(`sinir dosya secmeden yazar: ${plan}`, async ({ page }) => {
    await as(page, plan);
    await page.goto("/tools/video-sikistirma");
    await expect(page.locator('[data-tool="video-sikistirma"]')).toContainText(new RegExp(`(En fazla|Up to) ${label}`));
  });
}

test("zincirle tasinan buyuk dosya misafir sinirini atlatamaz", async ({ page }) => {
  test.skip(!!process.env.CI, "/src modulunu cagirir: yalniz dev server'da calisir");
  await as(page, "GUEST");
  await page.goto("/tools/video-donusturucu");
  await expect(page.locator('[data-tool="video-donusturucu"]')).toBeVisible();
  const sent = await page.evaluate(async () => {
    const nav = await import(/* @vite-ignore */ "/src/lib/chain/navigate.ts" as string);
    return nav.sendToTool("video-sikistirma", [new File([new Uint8Array(101 * 1024 * 1024)], "buyuk.mp4", { type: "video/mp4" })], -1);
  });
  expect(sent).toBe(true);
  await expect.poll(() => page.url()).toContain("video-sikistirma");
  const tool = page.locator('[data-tool="video-sikistirma"]');
  await expect(tool.locator("[data-plan-card]")).toContainText("100 MB", { timeout: 20_000 });
  await expect(tool.locator("[data-run]")).toBeDisabled();
});

test("ucretsiz uye: ikinci dosya toplu isleme girmez, ilk dosya islenir", async ({ page }) => {
  await as(page, "FREE");
  await page.goto("/tools/video-sikistirma");
  await expect(page.locator('[data-tool="video-sikistirma"]')).toContainText(/(En fazla|Up to) 200 MB/);
  await input(page).setInputFiles([mp4("bir.mp4"), mp4("iki.mp4")]);
  const tool = page.locator('[data-tool="video-sikistirma"]');
  await expect(tool.locator("[data-plan-card]")).toBeVisible();
  await expect(tool.locator("[data-run]")).toBeEnabled();
  await expect(tool).not.toContainText("iki.mp4");
});

test("Pro: birden cok dosya tek seferde islenir, ZIP iner", async ({ page }) => {
  await as(page, "PRO");
  await page.goto("/tools/video-sikistirma");
  await expect(page.locator('[data-tool="video-sikistirma"]')).toContainText(/(En fazla|Up to) 2 GB/);
  await input(page).setInputFiles([mp4("bir.mp4"), mp4("iki.mp4")]);
  await page.locator('[data-tool="video-sikistirma"] [data-run]').click();
  await expect(page.locator("[data-result]")).toHaveAttribute("data-result-name", /(toplu-sonuclar|batch-results)\.zip/, { timeout: 60_000 });
});
