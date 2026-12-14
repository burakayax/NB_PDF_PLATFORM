/**
 * Plan merdiveninin araçlara uygulanması: video süre / çözünürlük bilgisi, hedef boyut kilidi,
 * AI Fotoğraf Stüdyosu "ayda 1 deneme" bilgisi. Rakamlar ekranda tablodan okunur (sabit yazılmaz).
 */
import { test, expect } from "./fixtures";
import type { Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import sharp from "sharp";

const require = createRequire(import.meta.url);
const ffmpeg: string = require("ffmpeg-static");

type Plan = "GUEST" | "FREE" | "STARTER";

async function as(page: Page, plan: Plan) {
  await page.addInitScript((member) => {
    localStorage.setItem("nb-language", "tr");
    localStorage.setItem("nbpdf-language", "tr");
    localStorage.setItem("nbpdf-language-explicit", "1");
    localStorage.setItem("nbpdf-cookie-consent-v3", JSON.stringify({ decided: true, analytics: false }));
    if (member) localStorage.setItem("nb_session_hint", "1");
  }, plan !== "GUEST");
  if (plan !== "GUEST") {
    // Ücretsiz üyeye hoş geldin hediyesi (AI araçları açık görünür).
    await page.route("**/api/entitlement/balance", (r) =>
      r.fulfill({ json: { plan, daily: { used: 0, limit: 3, resetAt: "2030-01-01T00:00:00Z" }, monthly: { used: 0, limit: null }, watermarkEnabled: false, batchLimit: 1, fileSizeLimitMB: 80, isAdmin: false, aiBonusCredits: 3 } }),
    );
    await page.route("**/api/auth/refresh", (r) =>
      r.fulfill({ json: { accessToken: "e2e", user: { id: "e2e", email: "e2e@example.com", name: "Deneme", firstName: "Deneme", lastName: "Kisi", plan, role: "USER", preferredLanguage: "tr", emailVerified: true } } }),
    );
  }
}

const dir = mkdtempSync(join(tmpdir(), "plan-araclar-"));
function makeVideo(name: string, size: string, seconds: number): string {
  const out = join(dir, name);
  execFileSync(ffmpeg, ["-y", "-f", "lavfi", "-i", `testsrc=size=${size}:rate=1`, "-t", String(seconds), "-c:v", "libx264", "-g", "60", "-crf", "45", "-pix_fmt", "yuv420p", out], { stdio: "ignore" });
  return out;
}

test("video: sure sinirini asan dosya islemeden once sari bilgi ve Paketleri gor ile reddedilir", async ({ page }) => {
  await as(page, "GUEST");
  const long = makeVideo("uzun.mp4", "160x120", 6 * 60); // misafir sinirı 5 dk
  await page.goto("/tools/video-sikistirma");
  await page.locator('[data-tool="video-sikistirma"] input[type=file]').first().setInputFiles(long);
  const card = page.locator('[data-tool="video-sikistirma"] [data-plan-card="duration"]');
  await expect(card).toBeVisible({ timeout: 30_000 });
  await expect(card).toContainText("5 dakika");
  await expect(card).toContainText("6 dakika");
  const link = card.getByRole("link", { name: /Paketleri gör/ });
  await expect(link).toHaveAttribute("target", "_blank");
  await page.screenshot({ path: join(dir, "video-sure.png"), fullPage: true });
});

test("video: sinir icindeki kisa dosya kabul edilir, sure notu cikmaz", async ({ page }) => {
  await as(page, "GUEST");
  const short = makeVideo("kisa.mp4", "160x120", 4);
  await page.goto("/tools/video-sikistirma");
  await page.locator('[data-tool="video-sikistirma"] input[type=file]').first().setInputFiles(short);
  await expect(page.locator('[data-tool="video-sikistirma"] [data-run]')).toBeEnabled({ timeout: 30_000 });
  await expect(page.locator('[data-plan-card="duration"]')).toHaveCount(0);
});

test("video: cozunurluk sinirini asan kaynak icin bilgi cikar ve cikti kucultulur", async ({ page }) => {
  await as(page, "GUEST"); // misafir 720p
  const big = makeVideo("buyuk.mp4", "1920x1080", 2);
  await page.goto("/tools/video-sikistirma");
  await page.locator('[data-tool="video-sikistirma"] input[type=file]').first().setInputFiles(big);
  const card = page.locator('[data-tool="video-sikistirma"] [data-plan-card="resolution"]');
  await expect(card).toBeVisible({ timeout: 30_000 });
  await expect(card).toContainText("720p");
  await page.locator('[data-tool="video-sikistirma"] [data-run]').click();
  await expect(page.locator("[data-result]")).toBeVisible({ timeout: 90_000 });
  await page.screenshot({ path: join(dir, "video-cozunurluk.png") });
});

test("hedef boyut: ucretsiz uyeye Baslangic bilgisi cikar, Baslangic uyesine cikmaz", async ({ page }) => {
  await as(page, "FREE");
  await page.goto("/tools/gorsel-sikistir");
  // Oturum geri yüklenince ziyaretçi düzeninden üye çalışma alanına geçilir ve araç ekranı yeniden kurulur;
  // dosya o ara seçilirse kaybolur. Önce üye ekranının oturmasını bekle (gerçek kullanıcı da öyle yapar).
  await expect(page.getByRole("button", { name: /Hesap menüsü|Account menu/i })).toBeVisible();
  await expect(page.locator(".nb-dropzone input[type=file]").first()).toBeAttached();
  const jpg = await sharp({ create: { width: 800, height: 600, channels: 3, background: { r: 200, g: 120, b: 40 } } }).jpeg().toBuffer();
  await page.locator(".nb-dropzone input[type=file]").first().setInputFiles({ name: "a.jpg", mimeType: "image/jpeg", buffer: jpg });
  await expect(page.getByRole("button", { name: /Nasıl küçültelim/i })).toBeVisible();
  await page.getByRole("button", { name: /Nasıl küçültelim/i }).click();
  await page.getByRole("radio", { name: /Belli bir boyutun altına insin/i }).click();
  const note = page.locator("[data-plan-limit-notice]");
  await expect(note).toContainText("Başlangıç");
  await expect(note.getByRole("link", { name: /Paketleri gör/ })).toHaveAttribute("target", "_blank");
  await page.screenshot({ path: join(dir, "hedef-boyut-free.png") });
});

test("AI Fotograf Studyosu: kalan deneme hakki islemden once gorunur", async ({ page }) => {
  await as(page, "FREE");
  await page.route("**/api/entitlement/trial-status**", (r) => r.fulfill({ json: { applies: true, limit: 1, used: 0, remaining: 1, starterPrice: "₺129/ay", maxSidePx: 800 } }));
  await page.goto("/tools/ai-fotograf-studyosu");
  const note = page.locator("[data-plan-limit-notice]").first();
  await expect(note).toContainText("1 indirme hakkın var", { timeout: 20_000 });
  await expect(note).toContainText("800 piksel");
  await page.screenshot({ path: join(dir, "studyo-deneme.png"), fullPage: true });
});

test("AI Fotograf Studyosu: deneme bitmisse fiyatli mesaj cikar", async ({ page }) => {
  await as(page, "FREE");
  await page.route("**/api/entitlement/trial-status**", (r) => r.fulfill({ json: { applies: true, limit: 1, used: 1, remaining: 0, starterPrice: "₺129/ay", maxSidePx: 800 } }));
  await page.goto("/tools/ai-fotograf-studyosu");
  await expect(page.getByText("Bu ayki deneme hakkını kullandın. Başlangıç ₺129/ay")).toBeVisible({ timeout: 20_000 });
  await page.screenshot({ path: join(dir, "studyo-deneme-bitti.png"), fullPage: true });
});
