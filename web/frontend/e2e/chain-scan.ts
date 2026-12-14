/**
 * Zincir taramasının ortak parçaları: sunucu taklidi, kaynak araçta çıktı üretme, öneriye tıklayıp
 * hedefte dosyanın yüklendiğini doğrulama.
 */
import type { Page, Route } from "@playwright/test";
import { expect } from "./fixtures";
import { TOOL_IO } from "../src/lib/chain/toolIo";
import { asMember, sample, imageZip } from "./chain-files";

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

export const MIME: Record<string, string> = {
  pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif",
  txt: "text/plain", md: "text/markdown", csv: "text/csv", zip: "application/zip", srt: "application/x-subrip",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  mp4: "video/mp4", mov: "video/quicktime", mkv: "video/x-matroska", webm: "video/webm",
  mp3: "audio/mpeg", wav: "audio/wav", m4a: "audio/mp4", opus: "audio/ogg", ogg: "audio/ogg",
};

const QUOTA = { used: 0, limit: null, remaining: null, unlimited: true, resetAt: "2027-01-01T00:00:00Z", contractReviewOpen: true, closedTools: [], closedNotes: {} };
/** Yapay zekâ uçları: gerçek model çağrılmaz, biçime uygun örnek yanıt döner. */
async function aiMock(r: Route, p: string) {
  const op = p.replace("/api/ai/", "");
  if (op === "quota") return r.fulfill({ json: { quota: QUOTA, contractReviewOpen: true, closedTools: [], closedNotes: {} } });
  if (op === "tool-status") return r.fulfill({ json: { notes: {} } });
  if (op === "contract-review/prescan")
    return r.fulfill({ json: { prescanId: "p1", docType: "Hizmet sözleşmesi", parties: [{ name: "A Ltd.", role: "hizmet_alan" }, { name: "B Ltd.", role: "hizmet_veren" }], sectorGuess: "ozel", valueInDoc: "", pageCount: 2, questions: [], units: 1, quickUnits: 1, consentVersion: "v1" } });
  if (op === "contract-review") return r.fulfill({ json: { jobId: "c1", units: 1, mode: "quick", quota: QUOTA } });
  if (/^contract-review\/[^/]+$/.test(op) && r.request().method() === "GET") {
    const finding = { id: "f1", severity: "orta", category: "Genel", title: "Örnek madde", clause: "1", page: 1, quote: "Zincir sayfa 1", quoteMatch: "exact", whyRisky: "Örnek", impact: "Örnek", recommendation: "Örnek", suggestedText: "Örnek", legalStatus: "dayanak_var", legalReferences: [], confidence: "orta" };
    return r.fulfill({ json: { id: "c1", status: "done", mode: "quick", stageIndex: 1, stageCount: 1, stageLabel: "Bitti", progressNote: "", proof: { reportId: "R1", reportSha256: "0".repeat(64), issuedAt: "2026-12-13T00:00:00Z", signature: "x" },
      report: { meta: { mode: "quick", docType: "Hizmet sözleşmesi", parties: ["A Ltd.", "B Ltd."], pageCount: 2, role: "hizmet_alan", analyzedAt: "2026-12-13T00:00:00Z", model: "test", lawCheck: { performed: false, sources: [], note: "" } }, riskLevel: "orta", headline: "Örnek rapor", summary: "Örnek özet.", priorities: [], concernResponses: [], findings: [finding], missingClauses: [], questionsForUser: [], assumptions: [] } } });
  }
  if (/^contract-review\//.test(op)) return r.fulfill({ json: { ok: true } });
  const body = (r.request().postDataJSON?.() ?? {}) as { segments?: string[] };
  const quiz = { questions: [{ type: "mcq", q: "Zincir sorusu?", options: ["A", "B", "C"], answer: 0, explanation: "Örnek", evidence: "Zincir sayfa 1" }], requested: 1, dropped: 0 };
  return r.fulfill({
    json: {
      quota: QUOTA,
      summary: "## Özet\n- Zincir deneme belgesi.",
      answer: "Belge zincir denemesidir.",
      translation: "Chain test document.",
      translations: (body.segments ?? ["x"]).map((x) => `${x} (çeviri)`),
      items: [{ type: "ad", value: "Zincir" }],
      data: { docType: "Deneme", fields: [{ label: "Ad", value: "Zincir" }], tables: [{ columns: ["A", "B"], rows: [["1", "2"]] }] },
      result: { summary: "Fark yok", changes: [{ type: "changed", title: "Başlık", detail: "Örnek" }] },
      quiz,
    },
  });
}

/** Sunucu taklidi: dönüşümün yerine, aracın bildirdiği türde örnek bir dosya döner. */
export async function fakeServer(page: Page, slug: string, log: string[] = []) {
  const ext = TOOL_IO[slug]!.out[0] ?? "pdf";
  const name = `cikti.${ext}`;
  const body = ext === "zip" && TOOL_IO[slug]!.out.includes("png") ? imageZip() : await sample(ext);
  const headers = {
    "content-type": MIME[ext] ?? "application/octet-stream",
    "content-disposition": `attachment; filename="${name}"`,
    "access-control-expose-headers": "content-disposition",
  };
  const file = (r: Route) => r.fulfill({ body, headers });
  const stored = { result_id: "r1", filename: name, mime: MIME[ext] ?? "", size_bytes: body.length, has_thumbnail: false };
  await page.route("**/api/**", async (r) => {
    const url = new URL(r.request().url());
    const p = url.pathname;
    if (p.startsWith("/src/")) return r.continue();
    log.push(`${r.request().method()} ${p}`);
    if (p.startsWith("/api/public/runtime")) return r.fulfill({ json: RUNTIME });
    if (p.startsWith("/api/auth/")) return r.abort();
    if (p === "/api/edit-text/quota") return r.fulfill({ json: { unlimited: true, allowed: true } });
    if (p.startsWith("/api/ai/")) return aiMock(r, p);
    if (p === "/api/signatures" && r.request().method() === "GET")
      return r.fulfill({ json: { requests: [{ id: "s1", title: "Deneme sozlesmesi", filename: "deneme.pdf", status: "PENDING", signerEmail: "imzaci@ornek.com", signerName: "Imzaci", createdAt: "2026-12-01T00:00:00Z", viewedAt: null, signedAt: null, declinedAt: null, declineReason: null, expiresAt: "2027-01-01T00:00:00Z" }], quota: { kullanilan: 0, sinir: null, kaldi: null } } });
    if (/^\/api\/signatures\/[^/]+\/download$/.test(p)) return file(r);
    if (r.request().method() === "GET") {
      if (p.startsWith("/api/health")) return r.fulfill({ json: { status: "ok", ok: true } });
      if (/\/download$/.test(p) || p.startsWith("/api/edit-text/download/")) return file(r);
      if (/\/api\/jobs\/[^/]+$/.test(p))
        return r.fulfill({ json: { id: "j1", status: "completed", result_id: "r1", filename: name, mime: stored.mime, size_bytes: body.length, ready: true, current: 1, total: 1, percent: 100, message: "", where: "", elapsed_seconds: 1, error: null } });
      return r.abort();
    }
    if (/\/api\/(subscription|admin|analytics|user|entitlement|payment|email)/.test(p)) return r.abort();
    if (p === "/api/inspect-pdf") return r.fulfill({ json: { filename: "zincirdosya.pdf", encrypted: false, page_count: 2, image_ratio: 0 } });
    if (p === "/api/pdf-analyze")
      return r.fulfill({ json: { pages: [{ width: 595, height: 842, elements: [{ type: "text", text: "Zincir sayfa 1", bbox: [60, 54, 215, 84], size: 28, line: "0:0:0", font: "helv" }] }], fonts: {} } });
    if (p === "/api/edit-text/quota") return r.fulfill({ json: { unlimited: true, allowed: true } });
    if (p === "/api/edit-text" && r.request().postData()?.includes('name="store"')) return r.fulfill({ json: { result_id: "r1", dl: "x", quota: { unlimited: true } } });
    if (p === "/api/edit-text" || p === "/api/edit-pdf" || p.startsWith("/api/edit-text/download/")) return file(r);
    if (p.endsWith("/start") || p === "/api/merge") return r.fulfill({ json: { job_id: "j1" } });
    return r.fulfill({ json: stored });
  });
}

export async function openAsMember(page: Page, slug: string, log: string[] = [], member = true) {
  await page.addInitScript(() => {
    localStorage.setItem("nbpdf-language", "tr");
    localStorage.setItem("nbpdf-cookie-consent-v3", JSON.stringify({ decided: true, necessary: true, analytics: false, errorMonitoring: false, paymentProcessing: true, marketing: false }));
    // Sistem kaydetme penceresi testte açılamaz; indirme bağlantıyla yapılır.
    Object.defineProperty(window, "showSaveFilePicker", { value: undefined, configurable: true });
  });
  await fakeServer(page, slug, log);
  if (member) await asMember(page);
  await page.goto(`/tools/${slug === "merge" || slug === "split" ? `${slug}-pdf` : slug}`);
  await page.getByRole("button", { name: "Yalnızca Zorunlu" }).click({ timeout: 5000 }).catch(() => undefined);
}

/** Kaynak aracın girdi dosyaları (toplu araçlara iki dosya). */
export async function inputsFor(slug: string) {
  const io = TOOL_IO[slug]!;
  const ext = io.in[0] === "*" ? "pdf" : slug === "raw-jpg-cevirme" ? "cr2" : io.in[0]!;
  const one = await sample(ext);
  const files = [{ name: `zincirdosya.${ext}`, mimeType: MIME[ext] ?? "application/octet-stream", buffer: one }];
  if (io.multi) files.push({ ...files[0]!, name: `zincirdosya-2.${ext}` });
  return files;
}

export const chainSteps = (page: Page) =>
  page.evaluate(async () => {
    const store = await import(/* @vite-ignore */ "/src/lib/chain/store.ts" as string);
    return (store.getChain().steps as { slug: string; files: File[] }[]).map((s) => ({ slug: s.slug, files: s.files.map((f) => f.name) }));
  });

/** İşi başlatan / bitiren düğmeler. Sıra önemlidir: önce asıl iş, sonra indirme. */
const BODY_BUTTONS = "button:not(aside *):not(header *):not(nav *):not([role=dialog] *):not([data-testid=chain-pill]):not([disabled])";
const ACTIONS = [
  "button.primary-action:not([disabled])",
  "main button.bg-gradient-to-r:not([disabled])",
];
const VERBS = /(düzleştir|onar|kilidi aç|sırala|azalt|tekrarla|koy|göm|işle|adlandır|oku|göster|kontrol|doldur|şifrele|büyüt|kes|yap|ayarla|yükselt|hızlandır|yavaşlat|bulanıklaştır|değiştir|yerleştir|bölmeyi|aktar|gönder|ters|yuvarlak|dosyayı al|fotoğrafı al|kareyi al|dönüştür|çevir|oluştur|uygula|sıkıştır|birleştir|boyutlandır|kaydet|hazırla|başlat|temizle|ayır|böl|kırp|döndür|ekle|sil|çıkar|dışa aktar|[iİ]ndir|üret|düzelt|analiz|karşılaştır|özetle|gizle|tara|bitir|tamam|durdur|çek)/i;
const SKIP = /(^değiştir$|dosyayı değiştir|bu ne demek|oynat|araç çubuğu|sıkıştırma kalitesi|hesab|dosya seç|dosyaları seç|başka|^yeniden$|yeniden yükle|kapat|vazgeç|iptal|üye ol|giriş|paket|akış|^kaldır$|temizle zinciri|paylaş|geri|nasıl)/i;

/** Sonuç çıkana kadar aracın asıl düğmesine basar. */
export async function produce(page: Page, slug: string, ms = 35_000): Promise<boolean> {
  const started = Date.now();
  const clicked = new Map<string, number>();
  while (Date.now() - started < ms) {
    if ((await chainSteps(page)).some((s) => s.slug === slug)) return true;
    let hit = false;
    for (const selector of [...ACTIONS, BODY_BUTTONS]) {
      const buttons = page.locator(selector).filter({ visible: true });
      const n = Math.min(await buttons.count(), 40);
      for (let i = 0; i < n && !hit; i++) {
        const b = buttons.nth(i);
        const label = ((await b.innerText({ timeout: 500 }).catch(() => "")) || (await b.getAttribute("aria-label", { timeout: 500 }).catch(() => "")) || "").trim();
        if (!label || !VERBS.test(label) || SKIP.test(label) || (clicked.get(label) ?? 0) >= 2) continue;
        clicked.set(label, (clicked.get(label) ?? 0) + 1);
        hit = await b.click({ timeout: 1500 }).then(() => true, () => false);
      }
      if (hit) break;
    }
    await page.waitForTimeout(hit ? 1200 : 700);
  }
  return false;
}

/** Açık sonuç ekranındaki ya da zincir penceresindeki "Sıradaki işlem" alanı. */
export async function chainArea(page: Page, source: string) {
  const inPage = page.locator('[data-testid="chain-next"]:not([role="dialog"] *)').first();
  if (await inPage.isVisible().catch(() => false)) return inPage;
  if (!(await page.getByRole("dialog").filter({ hasText: "İşlem zinciri" }).isVisible())) {
    // Tam ekran düzenleyiciler (ör. imza) yüzen düğmeyi örter; adım penceresi olayla da açılır.
    await page.getByTestId("chain-pill").waitFor({ timeout: 8000 });
    await page.evaluate(() => window.dispatchEvent(new Event("nb:open-chain")));
  }
  const sheet = page.getByRole("dialog").filter({ hasText: "İşlem zinciri" });
  const steps = await chainSteps(page);
  if (steps[steps.length - 1]?.slug === source) return sheet.locator('[data-testid="chain-next"]').last();
  // Hedef araç kendiliğinden sonuç ürettiyse kaynağın adımından dallanılır.
  const step = sheet.locator(`li[data-step="${source}"]`).first();
  if (!(await step.locator('[data-testid="chain-next"]').count())) await step.locator('[data-act="branch"]').click({ timeout: 8000 });
  return step.locator('[data-testid="chain-next"]');
}

export async function offered(page: Page, source: string): Promise<string[]> {
  const area = await chainArea(page, source);
  await area.locator("[data-next]").first().waitFor({ timeout: 10_000 });
  const all = area.getByTestId("chain-all");
  if ((await all.count()) && /Tüm/.test(await all.innerText())) await all.click({ timeout: 8000 });
  return area.locator("[data-next]").evaluateAll((els) => els.map((e) => e.getAttribute("data-next")!));
}

const state = (page: Page) =>
  page.evaluate(async () => {
    const store = await import(/* @vite-ignore */ "/src/lib/chain/store.ts" as string);
    const c = store.getChain();
    return { notice: (c.notice?.name as string | undefined) ?? null, waiting: c.waiting as string | null };
  });

const shows = (page: Page, stem: string) =>
  page.evaluate((stem) => {
    const text = document.body.innerText + [...document.querySelectorAll<HTMLInputElement | HTMLImageElement>("input,img")].map((e) => ("value" in e && e.type !== "file" ? e.value : e.getAttribute("alt") ?? "")).join(" ");
    return text.includes(stem) || /\b[1-9]\d*\s*(fotoğraf|dosya|görsel|resim|photos?|files?|images?)\b/i.test(document.body.innerText) || !!document.querySelector('[style*="blob:"], canvas') || !!document.querySelector('img[src^="blob:"], img[src^="data:image"], main canvas, .tool-form canvas, main video, main audio');
  }, stem);

/** Öneriye tıklar ve dosyanın hedef araca gerçekten yüklendiğini doğrular. */
export async function follow(page: Page, source: string, target: string) {
  const area = await chainArea(page, source);
  const button = area.locator(`[data-next="${target}"]`);
  if (!(await button.count())) await area.getByTestId("chain-all").click({ timeout: 8000 });
  await page.evaluate(async () => {
    const store = await import(/* @vite-ignore */ "/src/lib/chain/store.ts" as string);
    store.getChain().notice = null;
  });
  // Sonuç önizleme penceresi açıksa kullanıcı önce onu kapatır.
  const cover = page.locator('div[role="presentation"].fixed.inset-0, [role="dialog"][aria-label="Ücretsiz hesap daveti"]');
  if (await cover.first().isVisible().catch(() => false)) {
    await page.keyboard.press("Escape");
    await page.waitForTimeout(400);
  }
  await button.click({ timeout: 8000 });
  await expect.poll(() => page.url(), { timeout: 10_000 }).toMatch(new RegExp(`/tools/(${target}|${target}-pdf)$`));
  if (target === "basvuru-fotografi-hazirla") {
    await expect(page.getByTestId("chain-waiting")).toBeVisible({ timeout: 15_000 });
    await page.getByText("Seçmek için dokunun…").first().click();
    await page.getByRole("option").first().click();
  }
  if (target === "cv-olustur" && (await chainSteps(page)).some((st) => st.slug === source && /\.(jpe?g|png|webp)$/i.test(st.files[0] ?? ""))) {
    // CV'ye fotoğraf, dosya alanı değil CV fotoğrafı olarak taşınır (mevcut yol); araç bunu bildirir.
    await expect(page.getByText(/CV'nize eklendi|added to the CV/)).toBeVisible({ timeout: 15_000 });
    return;
  }
  if (process.env.CHAIN_VIEW === "misafir") {
    // Üyelik isteyen araçta misafir önce üye olur: dosya bellekte bekler ("Dosyanız bekliyor") ya da hemen yüklenir.
    await expect.poll(() => state(page).then((s) => s.notice ?? s.waiting), { timeout: 15_000, message: "dosya araca bırakılmadı, bekletilmedi" }).not.toBeNull();
    if ((await state(page)).notice === null) return;
  }
  await expect.poll(() => state(page).then((s) => s.notice), { timeout: 15_000, message: "dosya araca bırakılmadı" }).not.toBeNull();
  const name = (await state(page)).notice!;
  await expect.poll(() => shows(page, name.replace(/\.[^.]+$/, "")), { timeout: 15_000, message: "araç dosyayı göstermedi" }).toBe(true);
}

