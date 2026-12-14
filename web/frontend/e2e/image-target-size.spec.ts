import { test, expect } from "@playwright/test";
import sharp from "sharp";
import type { Page } from "@playwright/test";

/** Giriş yapmış üye gibi davranır (plan: hedef boyut Başlangıç ve üstü). */
async function asMember(page: Page, plan: "FREE" | "STARTER") {
  await page.addInitScript(() => {
    localStorage.setItem("nb-language", "tr");
    localStorage.setItem("nbpdf-language", "tr");
    localStorage.setItem("nbpdf-language-explicit", "1");
    localStorage.setItem("nbpdf-cookie-consent-v3", JSON.stringify({ decided: true, analytics: false }));
    localStorage.setItem("nb_session_hint", "1");
  });
  await page.route("**/api/auth/refresh", (r) =>
    r.fulfill({ json: { accessToken: "e2e", user: { id: "e2e", email: "e2e@example.com", name: "Deneme", firstName: "Deneme", lastName: "Kisi", plan, role: "USER", preferredLanguage: "tr", emailVerified: true } } }),
  );
}

/**
 * HEDEF BOYUT MODU GERÇEKTEN HEDEFİN ALTINA İNMELİ.
 *
 * Bu iddia kullanıcıyı doğrudan etkiler: "60 KB" diyip 90 KB dosya veren bir araç,
 * kullanıcıyı başvuru ekranında hataya sokar. Kalite araması tarayıcının kendi
 * kodlayıcısına dayandığı için yalnızca gerçek tarayıcıda doğrulanabilir.
 */

/** Sıkıştırılması zor, gürültülü ve büyük bir JPEG üretir. */
async function buyukJpeg(): Promise<Buffer> {
  const w = 1600;
  const h = 1200;
  const px = Buffer.alloc(w * h * 3);
  // Rastgele gürültü: düz renk kolay sıkışır ve testi anlamsız kılar.
  for (let i = 0; i < px.length; i += 1) px[i] = (i * 7919) % 256;
  return sharp(px, { raw: { width: w, height: h, channels: 3 } })
    .jpeg({ quality: 100 })
    .toBuffer();
}

test("hedef boyut modu dosyayı istenen sınırın altına indiriyor (Başlangıç üyesi)", async ({ page }) => {
  await asMember(page, "STARTER");
  await page.addInitScript(() => {
    Reflect.deleteProperty(window, "showSaveFilePicker");
  });

  await page.goto("/tools/gorsel-sikistir");
  await expect(page).toHaveURL(/gorsel-sikistir|compress-image/);

  // OTURUM GERİ YÜKLENMEDEN DOSYA SEÇME: sayfa önce ziyaretçi düzeniyle açılır, oturum (yenileme çağrısı) dönünce
  // üye çalışma alanına geçilir ve araç ekranı YENİDEN kurulur; o ara seçilen dosya kaybolur ("Nasıl küçültelim"
  // düğmesi hiç çıkmaz). Gerçek kullanıcı da üye ekranı oturunca dosya seçer; test de aynı sırayı bekler.
  await expect(page.getByRole("button", { name: /Hesap menüsü|Account menu/i })).toBeVisible();
  await expect(page.locator(".nb-dropzone input[type=file]").first()).toBeAttached();

  const kaynak = await buyukJpeg();
  await page.locator(".nb-dropzone input[type=file]").first().setInputFiles({ name: "vesikalik.jpg", mimeType: "image/jpeg", buffer: kaynak });

  // Hedef boyut moduna geç ve 50 KB seç. Seçenekler açılır kartın penceresinde durur:
  // önce kart açılır, seçim yapılınca pencere kendiliğinden kapanır.
  await page.getByRole("button", { name: /Nasıl küçültelim|How should we shrink it/i }).click();
  await page.getByRole("radio", { name: /Belli bir boyutun altına insin|Fit under a size limit/i }).click();
  await page.getByRole("button", { name: /Dosya en fazla kaç KB olsun|How many KB at most/i }).click();
  await page.getByRole("radio", { name: /^50 KB/ }).click();

  await page.getByRole("button", { name: /^Sıkıştır$|^Compress$/ }).click();

  const indir = page.getByRole("button", { name: /^İndir$|^Download$/ });
  await expect(indir).toBeVisible({ timeout: 30_000 });

  // Hedefin tutturulduğu AÇIKÇA yazmalı.
  await expect(page.getByText(/Hedef tutturuldu|Target met/i)).toBeVisible();

  // Kullanılan kalite kullanıcıya söylenmeli (dürüstlük şartı).
  // İki nokta şart: sayfadaki SSS metni de "quality used" ifadesini içeriyor,
  // aranan ise sonuç ekranındaki "Kullanılan kalite: %42 — …" satırı.
  await expect(page.getByText(/(?:Kullanılan kalite|Quality used):/)).toBeVisible();

  const indirmePromise = page.waitForEvent("download");
  await indir.click();
  const dosya = await indirmePromise;

  const yol = await dosya.path();
  const { statSync } = await import("node:fs");
  const boyut = statSync(yol).size;
  console.log(`kaynak=${kaynak.length} bayt, cikti=${boyut} bayt`);

  expect(boyut).toBeLessThanOrEqual(50 * 1024);
  expect(boyut).toBeGreaterThan(0);
});
