/**
 * ZİNCİRLEME — TÜM araçlar taranır: taşınan dosya hedef araçta gerçekten yükleniyor mu?
 * Misafir ve üye (yönetici: hiçbir araç kilitli değil) panelinde, masaüstü ve telefonda.
 * Sunucu yoktur (/api kapalı); sınanan şey dosyanın aracın kendi yükleme alanına girmesidir.
 */
import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { TOOL_IO } from "../src/lib/chain/toolIo";
import { asMember, carry, sample } from "./chain-files";

const RAW = "raw-jpg-cevirme";
const flags = { maintenanceMode: false, betaFeatures: {}, featureFlags: { paymentsDisabled: false } };
const RUNTIME = {
  cms: {},
  site: { ...flags, analyticsEnabled: false, theme: "dark", defaultLanguage: "tr", freeDailyLimitDisplay: 5, notifications: [], socialLinks: [] },
  plans: [],
  TOOLSPublic: { disabledFeatures: [], adminOnlyFeatures: [], displayFreeDailyLimit: null },
  cards: { starterTools: [] },
  flags,
  notifications: [],
};
/** Her aracın deneneceği dosya türü. */
const TARGETS = Object.entries(TOOL_IO)
  .filter(([, io]) => io.in.length)
  .map(([slug, io]) => ({ slug, ext: io.in[0] === "*" ? "pdf" : slug === RAW ? "cr2" : io.in[0]! }));

const hasToolInput = (page: Page, name: string, type: string) =>
  page.evaluate(async ({ name, type }) => {
    const d = await import(/* @vite-ignore */ "/src/lib/chain/deliver.ts" as string);
    return d.findToolInput([new File(["x"], name, { type })]) !== null;
  }, { name, type });

const noticeName = (page: Page) =>
  page.evaluate(async () => {
    const store = await import(/* @vite-ignore */ "/src/lib/chain/store.ts" as string);
    return (store.getChain().notice?.name as string | undefined) ?? null;
  });

/** Yükleme sonrası araç ekranında dosyanın izi: adı, önizlemesi ya da sayfa görseli. */
const loaded = (page: Page) =>
  page.evaluate(() => {
    const text = document.body.innerText + [...document.querySelectorAll<HTMLInputElement | HTMLImageElement>("input,img")].map((e) => ("value" in e && e.type !== "file" ? e.value : e.getAttribute("alt") ?? "")).join(" ");
    return /zincirdosya/i.test(text) || !!document.querySelector('img[src^="blob:"], img[src^="data:image"], main canvas, .tool-form canvas');
  });

for (const who of ["misafir", "uye", "telefon"] as const) {
  test.describe(`zincir hedefleri — ${who}`, () => {
    test.use({ locale: "tr-TR", ...(who === "telefon" ? { viewport: { width: 390, height: 844 }, hasTouch: true } : {}) });
    test.setTimeout(40_000);
    for (const { slug, ext } of TARGETS) {
      test(`${slug} taşınan dosyayı kabul eder`, async ({ page }) => {
        await page.addInitScript(() => localStorage.setItem("nbpdf-language", "tr"));
        // Yapay zekâ araçları "Çok yakında" ekranında değil, açık hâlleriyle denenir.
        await page.route("**/api/public/runtime**", (r) => r.fulfill({ json: RUNTIME }));
        if (who !== "misafir") await asMember(page);
        await page.goto("/tools/gorsel-sikistir");
        await page.waitForSelector('input[type="file"]', { state: "attached" });
        const body = await sample(ext);
        const type = ext === "pdf" ? "application/pdf" : ["png", "jpg", "jpeg"].includes(ext) ? "image/png" : "";
        const name = `zincirdosya.${ext}`;
        // Araç kendisiyse önce başka araca geçilir (aynı sayfada kalınmasın).
        if (slug === "gorsel-sikistir") {
          await page.goto("/tools/gorsel-boyutlandir");
          await page.waitForSelector('input[type="file"]', { state: "attached" });
        }
        expect(await carry(page, slug, [{ name, type, b64: body.toString("base64") }])).toBe(true);
        await expect.poll(() => page.url()).toMatch(new RegExp(`/tools/(${slug}|${slug}-pdf)$`));
        if (slug === "basvuru-fotografi-hazirla") {
          // Araç önce kullanım yerini sorar: dosya bekler, seçim yapılınca kendiliğinden yüklenir.
          await expect(page.getByTestId("chain-waiting")).toBeVisible({ timeout: 15_000 });
          await page.getByRole("button", { name: "Yalnızca Zorunlu" }).click({ timeout: 2000 }).catch(() => undefined);
          await page.getByText("Seçmek için dokunun…").first().click();
          await page.getByRole("option").first().click();
        }
        // Misafire kapalı (üyelik isteyen) araç: dosya alanı yoktur, ekran üyelik ister. Aynı araç
        // üye turunda dosyayla sınanır. Yalnız misafirde ve yalnız üyelik ekranı varken geçerlidir.
        if (who === "misafir") {
          const gate = page.getByRole("main").getByRole("button", { name: /üye ol|giriş yap|üyelik/i }).or(page.getByText("oturum açman gerekiyor")).first();
          const arrived = () => noticeName(page).then((n) => n === name);
          await expect.poll(async () => (await arrived()) || (await gate.isVisible()), { timeout: 15_000 }).toBe(true);
          await page.waitForTimeout(1500);
          if (!(await arrived()) && !(await hasToolInput(page, name, type))) {
            test.info().annotations.push({ type: "uyelik", description: slug });
            return;
          }
        }
        await expect.poll(() => noticeName(page), { timeout: 15_000, message: "dosya araca bırakılmadı" }).toBe(name);
        await expect.poll(() => loaded(page), { timeout: 15_000, message: "araç dosyayı göstermedi" }).toBe(true);
      });
    }
  });
}
