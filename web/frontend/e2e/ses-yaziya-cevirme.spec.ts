/**
 * Ses Yazıya Çevirme — uçtan uca. Model indirmesi ve çıkarımı SAHTELENİR (sahte çalışan); gerçek model
 * denemesi elle yapılır. Burada: dosya alma → ses çözme → parçalama → çalışana gönderme → sonuç ekranı → çıktılar.
 */
import { test, expect } from "./fixtures";
import type { Page } from "@playwright/test";

/** 3 sn'lik 440 Hz ses (PCM16, 16 kHz) — sessizlik eşiğinin üstünde, yani gerçekten "konuşma var" sayılır. */
function tone(): Buffer {
  const n = 16000 * 3;
  const b = Buffer.alloc(44 + n * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(16000, 24); b.writeUInt32LE(32000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * i) / 16000) * 12000), 44 + 2 * i);
  return b;
}

async function open(page: Page, opts: { slowMs?: number; failLoad?: boolean } = {}) {
  await page.addInitScript((o) => {
    localStorage.setItem("nb-language", "tr");
    localStorage.setItem("nbpdf-cookie-consent-v3", JSON.stringify({ decided: true, analytics: false }));
    const Real = window.Worker;
    let loads = 0;
    // @ts-expect-error — test için çalışanı değiştiriyoruz
    window.Worker = class {
      onmessage: ((e: { data: unknown }) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      constructor(url: string | URL, init?: WorkerOptions) {
        if (!String(url).includes("whisper")) return new Real(url, init) as unknown as Worker;
        (window as unknown as { __fakeWorkers: number }).__fakeWorkers = ((window as unknown as { __fakeWorkers?: number }).__fakeWorkers ?? 0) + 1;
      }
      postMessage(m: { type: string; id?: number }) {
        const emit = (data: unknown) => window.setTimeout(() => this.onmessage?.({ data }), 0);
        if (m.type === "load") {
          loads++;
          if (o.failLoad && loads === 1) return void emit({ type: "error", message: "network" });
          let sent = 0;
          const tick = () => {
            sent += 25;
            this.onmessage?.({ data: { type: "download", loaded: sent * 1e6, total: 100e6 } });
            if (sent < 100) window.setTimeout(tick, 120);
            else this.onmessage?.({ data: { type: "ready" } });
          };
          window.setTimeout(tick, 50);
        } else if (m.type === "run") {
          window.setTimeout(() => emit({ type: "result", id: m.id, segments: [{ start: 0, end: 1.5, text: "Merhaba dünya." }, { start: 1.6, end: 2.9, text: "Bu bir deneme kaydıdır." }] }), o.slowMs ?? 50);
        }
      }
      terminate() {}
    };
  }, opts);
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/tools/ses-yaziya-cevirme");
  const tool = page.locator('[data-tool="ses-yaziya-cevirme"]');
  await tool.locator("input[type=file]:not(.vt-hidden)").first().setInputFiles({ name: "toplanti.wav", mimeType: "audio/wav", buffer: tone() });
  await expect(tool.locator("[data-run]")).toBeVisible({ timeout: 30_000 });
  return tool;
}

test("ses yazıya çevirme: dosya → metin → kopyala / SRT / VTT", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
  const tool = await open(page);
  // İlk indirme öncesi boyut söylenir.
  await expect(tool.getByText(/MB bir kez indirilir/)).toBeVisible();
  await tool.locator("[data-run]").click();
  await expect(page.locator("[data-transcript]")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Merhaba dünya.")).toBeVisible();
  await expect(page.getByText("Bu bir deneme kaydıdır.")).toBeVisible();
  // Düz metin görünümü
  await page.getByRole("radio", { name: "Düz metin" }).click();
  await expect(page.locator("[data-transcript]")).toContainText("Merhaba dünya. Bu bir deneme kaydıdır.");
  // SRT indir
  const [dl] = await Promise.all([page.waitForEvent("download"), page.locator('[data-dl="srt"]').click()]);
  expect(dl.suggestedFilename()).toMatch(/\.srt$/);
  const path = await dl.path();
  const fs = await import("node:fs");
  const srt = fs.readFileSync(path!, "utf8");
  expect(srt).toContain("00:00:00,000 --> 00:00:01,500");
  expect(srt).toContain("Bu bir deneme kaydıdır.");
  const [vtt] = await Promise.all([page.waitForEvent("download"), page.locator('[data-dl="vtt"]').click()]);
  expect(fs.readFileSync((await vtt.path())!, "utf8").startsWith("WEBVTT")).toBe(true);
  // Word
  const [docx] = await Promise.all([page.waitForEvent("download"), page.locator('[data-dl="docx"]').click()]);
  expect(docx.suggestedFilename()).toMatch(/\.docx$/);
  // Kopyala
  await page.locator("[data-copy]").click();
  await expect(page.locator("[data-copy]")).toContainText("Kopyalandı");
});

test("ses yazıya çevirme: iptal düğmesi işi bırakır, hata çıkmaz", async ({ page }) => {
  const tool = await open(page, { slowMs: 20_000 });
  await tool.locator("[data-run]").click();
  await expect(tool.getByRole("button", { name: /İptal et/ })).toBeVisible();
  await tool.getByRole("button", { name: /İptal et/ }).click();
  await expect(tool.locator("[data-run]")).toBeVisible();
  await expect(tool.locator("[role=alert]")).toHaveCount(0);
});

test("ses yazıya çevirme: model inmezse anlaşılır hata, aynı düğmeyle yeniden denenir", async ({ page }) => {
  const tool = await open(page, { failLoad: true });
  await tool.locator("[data-run]").click();
  await expect(tool.locator("[role=alert]")).toContainText("indirilemedi");
  await tool.locator("[data-run]").click();
  await expect(page.locator("[data-transcript]")).toBeVisible({ timeout: 30_000 });
});

test("ses yazıya çevirme: telefon genişliğinde ana düğme ve ayarlar sığar", async ({ page }) => {
  const tool = await open(page);
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(tool.locator("[data-run]")).toBeVisible();
  const over = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  expect(over).toBe(false);
});
