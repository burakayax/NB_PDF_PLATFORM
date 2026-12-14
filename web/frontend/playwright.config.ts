import { defineConfig, devices } from "@playwright/test";

const isCI = !!process.env.CI;
// CI'da üretim derlemesi `vite preview` ile servis edilir; yerelde dev server.
const PREVIEW_PORT = 4173;
const baseURL =
  process.env.PLAYWRIGHT_BASE_URL ??
  (isCI ? `http://localhost:${PREVIEW_PORT}` : "http://localhost:5173");

export default defineConfig({
  testDir: "./e2e",
  // Tüm araç taraması kaynak modülünü (/src/...) doğrudan çağırır; bu yalnız dev server'da
  // vardır, CI'nın servis ettiği üretim derlemesinde yoktur. Yerelde `npm run e2e` çalıştırır.
  testIgnore: isCI ? ["**/chain-tools.spec.ts", "**/chain-scan.spec.ts"] : [],
  fullyParallel: false,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  workers: 1,
  // CI'da hem GitHub anotasyonları hem de artifact olarak yüklenebilen HTML
  // raporu üret (upload-artifact playwright-report/ klasörünü arıyor).
  reporter: isCI
    ? [["github"], ["html", { open: "never" }]]
    : "html",
  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  // Yerelde Playwright dev server'ı yönetir. CI'da sunucu workflow adımında
  // elle yönetilir (çıktı dosyaya yönlendirilip süreç açıkça öldürülür) —
  // Playwright'ın `npm run preview` çocuk sürecini Linux'ta tam
  // öldürememesi adımı sonsuza kadar açık bırakabiliyordu.
  ...(isCI || process.env.PLAYWRIGHT_BASE_URL
    ? {}
    : {
        webServer: {
          command: "npm run dev",
          url: "http://localhost:5173",
          reuseExistingServer: true,
          timeout: 60_000,
        },
      }),
});
