import { tmpdir } from "node:os";
import { join } from "node:path";
/**
 * ZİNCİR TARAMASI — her kaynak araçta gerçek çıktı üretilir, önerilen HER hedefe tıklanır ve
 * hedefte dosyanın yüklendiği doğrulanır. Sunucu gerektiren dönüşümlerde yanıt taklit edilir.
 * Sonuçlar test-results/chain-scan.jsonl dosyasına yazılır.
 */
import { appendFileSync, mkdirSync } from "node:fs";
import { test, expect } from "./fixtures";
import { TOOL_IO } from "../src/lib/chain/toolIo";
import { NEXT } from "../src/lib/chain/next";
import { MIME, chainSteps, follow, inputsFor, offered, openAsMember, produce } from "./chain-scan";
import { imageZip, sample } from "./chain-files";
import { RECIPES } from "./chain-recipes";

const SOURCES = Object.keys(NEXT).filter((s) => TOOL_IO[s]!.out.length && NEXT[s]!.length);
const report = (row: object) => {
  row = { view: process.env.CHAIN_VIEW ?? "uye", ...row };
  const dir = process.env.CHAIN_REPORT_DIR ?? join(tmpdir(), "chain-report"); // proje klasörüne yazılmaz: geliştirme sunucusu sayfayı yeniden yükler
  mkdirSync(dir, { recursive: true });
  appendFileSync(`${dir}/chain-scan-${process.env.CHAIN_VIEW ?? "uye"}.jsonl`, JSON.stringify(row) + "\n");
};

const VIEW = process.env.CHAIN_VIEW ?? "uye";
const ANSI = new RegExp(String.fromCharCode(27) + "\\[[0-9;]*m", "g");
const LIMIT = Number(process.env.CHAIN_LIMIT ?? 0);
test.use({ locale: "tr-TR", acceptDownloads: true, launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--autoplay-policy=no-user-gesture-required"] }, permissions: ["camera", "microphone"], hasTouch: true, ...(VIEW === "telefon" ? { viewport: { width: 390, height: 844 } } : {}) });
test.describe.configure({ mode: "parallel" });
test.setTimeout(Number(process.env.CHAIN_TIMEOUT ?? 420_000));

for (const slug of SOURCES) {
  test(`${slug} çıktısı önerilen her araca gider`, async ({ page }) => {
    const log: string[] = [];
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await openAsMember(page, slug, log, VIEW !== "misafir");
    let simulated = false;
    const recipe = RECIPES[slug];
    try {
      if (recipe) await recipe(page);
      else if (TOOL_IO[slug]!.in.length) {
        const input = page.locator('input[type="file"]:not([capture])').first();
        await input.waitFor({ state: "attached", timeout: 15_000 });
        await input.setInputFiles(await inputsFor(slug));
        await page.waitForTimeout(800);
      }
      if (!(await produce(page, slug, Number(process.env.CHAIN_PRODUCE_MS ?? 35_000)))) throw new Error("çıktı üretilemedi");
    } catch (e) {
      const screen = await page.locator("body").innerText().catch(() => "");
      const steps = await chainSteps(page).catch(() => []);
      report({ slug, steps, url: page.url(), produced: false, error: String(e).slice(0, 700), log: log.slice(-6), errors: errors.slice(-2), screen: screen.replace(/\s+/g, " ").slice(-600) });
      // Aracın kendi ekranı otomatik sürülemediyse çıktı, uygulamanın kendi kayıt yoluyla elle verilir
      // (yalnız hedeflerin dosyayı alıp almadığı sınanır) ve satır "simulated" diye işaretlenir.
      if (process.env.CHAIN_SIMULATE === "0") throw e;
      simulated = true;
      await openAsMember(page, slug, log, VIEW !== "misafir"); // aracın kendi hata penceresi zincir penceresini örtmesin
      const ext = TOOL_IO[slug]!.out[0]!;
      await page.evaluate(
        async ({ slug, ext, b64, type }) => {
          const store = await import(/* @vite-ignore */ "/src/lib/chain/store.ts" as string);
          store.addOutput(slug, [new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], `cikti.${ext}`, { type })]);
        },
        { slug, ext, b64: (ext === "zip" && TOOL_IO[slug]!.out.includes("png") ? imageZip() : await sample(ext)).toString("base64"), type: MIME[ext] ?? "application/octet-stream" },
      );
    }
    const files = (await chainSteps(page)).filter((s) => s.slug === slug).pop()!.files;
    const inline = await page.locator('[data-testid="chain-next"]:not([role="dialog"] *)').first().isVisible().catch(() => false);
    let why = "";
    const all = await offered(page, slug).catch((e) => ((why = String(e).slice(0, 400)), [] as string[]));
    if (why) report({ slug, view: VIEW, why });
    const only = process.env.CHAIN_ONLY?.split(",");
    const targets = (only ? all.filter((t) => only.includes(t)) : all).slice(0, LIMIT || undefined);
    const ok: string[] = [];
    const bad: Record<string, string> = {};
    for (const target of targets) {
      const t0 = Date.now();
      try {
        await follow(page, slug, target);
        ok.push(target);
        report({ slug, target, pass: true, ms: Date.now() - t0 });
      } catch (e) {
        bad[target] = String(e).replace(ANSI, "").replace(/\s+/g, " ").slice(0, 900);
        // Sonraki hedef temiz denensin: pencere açık kaldıysa kapatılır.
        report({ slug, target, pass: false, ms: Date.now() - t0, error: bad[target] });
        await page.keyboard.press("Escape");
        // Hedef tam ekran bir düzenleyiciyse sonraki hedefler için kaynak ekranı yeniden kurulur
        // (çıktı kaynağın kendi kayıt yoluyla yeniden verilir).
        try {
          await openAsMember(page, slug, log, VIEW !== "misafir");
          const ext = TOOL_IO[slug]!.out[0]!;
          await page.evaluate(
            async ({ slug, ext, b64, type }) => {
              const store = await import(/* @vite-ignore */ "/src/lib/chain/store.ts" as string);
              store.addOutput(slug, [new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], `cikti.${ext}`, { type })]);
            },
            { slug, ext, b64: (ext === "zip" && TOOL_IO[slug]!.out.includes("png") ? imageZip() : await sample(ext)).toString("base64"), type: MIME[ext] ?? "application/octet-stream" },
          );
        } catch {
          /* sonraki hedef kendi hatasını raporlar */
        }
      }
    }
    report({ slug, produced: true, simulated, inline, files, ok, bad });
    expect(targets.length, "öneri görünmedi").toBeGreaterThan(0);
    expect(bad).toEqual({});
    if (process.env.CHAIN_STRICT) expect(simulated, "çıktı araçta üretilemedi, elle verildi").toBe(false);
    else if (simulated) test.info().annotations.push({ type: "elle-verilen-cikti", description: slug });
  });
}
