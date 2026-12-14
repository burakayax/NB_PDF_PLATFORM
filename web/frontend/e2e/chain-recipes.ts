/**
 * Genel sürücünün tek başına çalıştıramadığı araçlar için ön hazırlık adımları.
 * Her tarif bir kullanıcının yapacağını yapar: dosyayı yükler, gerekli alanı doldurur, işi başlatır,
 * sonucu İNDİRİR (çıktı zincire indirme anında girer). Taklit kullanılmaz.
 */
import type { Page } from "@playwright/test";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { inputsFor } from "./chain-scan";
import { sample } from "./chain-files";

type Recipe = (page: Page) => Promise<void>;

export const fileInput = (page: Page) => page.locator('input[type="file"]:not([capture])').first();
export const btn = (page: Page, name: RegExp | string) => page.getByRole("button", { name }).first();

/** Araca kendi örnek girdisini yükler. */
export async function upload(page: Page, slug: string) {
  const input = fileInput(page);
  await input.waitFor({ state: "attached", timeout: 15_000 });
  await input.setInputFiles(await inputsFor(slug));
  await page.waitForTimeout(1500);
}

/** Verilen ada sahip, görünür VE etkin düğmeye (varsa ilk etkin olana) basar; yoksa belirli süre bekler. */
export async function press(page: Page, name: RegExp | string, timeout = 30_000) {
  const re = typeof name === "string" ? new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) : name;
  const enabled = page.locator("button:not([disabled])").filter({ hasText: re }).filter({ visible: true }).last(); // açık pencere (en üstteki) DOM sonunda olur
  const byLabel = page.locator("button:not([disabled])[aria-label]").filter({ visible: true }).and(page.getByRole("button", { name: re })).first();
  const started = Date.now();
  while (Date.now() - started < timeout) {
    for (const b of [enabled, byLabel]) {
      if (await b.count()) {
        await b.scrollIntoViewIfNeeded({ timeout: 3000 }).catch(() => undefined);
        await b.click({ timeout: 8000 });
        return;
      }
    }
    await page.waitForTimeout(400);
  }
  throw new Error(`düğme bulunamadı ya da etkinleşmedi: ${re}`);
}

/** Yazı görüntüsü içeren, METİN KATMANI OLMAYAN (taranmış gibi) tek sayfalık PDF. */
export async function scannedPdf(page: Page): Promise<Buffer> {
  const b64 = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 1240;
    c.height = 1754;
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = "#000";
    g.font = "56px Arial";
    ["TARANMIS BELGE ORNEGI", "Bu satir resim olarak duruyor.", "Yazi tanima bunu okuyabilmeli.", "Fatura no 2026 1234 toplam 150 TL"].forEach((t, i) => g.fillText(t, 100, 220 + i * 120));
    return c.toDataURL("image/png").split(",")[1]!;
  });
  const doc = await PDFDocument.create();
  const img = await doc.embedPng(Buffer.from(b64, "base64"));
  doc.addPage([595, 842]).drawImage(img, { x: 0, y: 0, width: 595, height: 842 });
  return Buffer.from(await doc.save());
}

async function uploadScanned(page: Page) {
  const buffer = await scannedPdf(page);
  const input = fileInput(page);
  await input.waitFor({ state: "attached", timeout: 15_000 });
  await input.setInputFiles([{ name: "taranmis.pdf", mimeType: "application/pdf", buffer }]);
  await page.waitForTimeout(1500);
}

async function uploadBuffer(page: Page, name: string, mimeType: string, buffer: Buffer) {
  const input = fileInput(page);
  await input.waitFor({ state: "attached", timeout: 15_000 });
  await input.setInputFiles([{ name, mimeType, buffer }]);
  await page.waitForTimeout(1500);
}

/** Görsel sayfa seçici kendiliğinden açılır: sayfa 1 yazılır, «Tamam» ile kapatılır, sonra asıl düğmeye basılır. */
const pageRange = (re: RegExp) => async (page: Page) => {
  await page.locator('input[placeholder*="Örn"]').first().fill("1");
  const done = btn(page, /^Tamam$/);
  if (await done.isVisible({ timeout: 4000 }).catch(() => false)) await done.click();
  await press(page, re);
};

/** Zincirde bu araca ait bir çıktı görünene kadar bekler. */
export async function waitChain(page: Page, slug: string, timeout = 90_000) {
  await page.waitForFunction(
    async (slug) => {
      const store = await import(/* @vite-ignore */ "/src/lib/chain/store.ts" as string);
      return (store.getChain().steps as { slug: string }[]).some((s) => s.slug === slug);
    },
    slug,
    { timeout, polling: 1000 },
  );
}

/** Verilen satırları METİN olarak içeren PDF (kişisel veri örnekleri için). */
export async function textPdf(lines: string[]): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  lines.forEach((l, i) => page.drawText(l, { x: 60, y: 760 - i * 28, size: 14, font }));
  return Buffer.from(await doc.save());
}

/** Doldurulabilir kutulu (AcroForm) küçük bir PDF. */
export async function formPdf(): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([595, 842]);
  page.drawText("Ad Soyad", { x: 60, y: 770, size: 12, font });
  const form = doc.getForm();
  const f = form.createTextField("adsoyad");
  f.addToPage(page, { x: 60, y: 730, width: 300, height: 26 });
  page.drawText("Sehir", { x: 60, y: 690, size: 12, font });
  const g = form.createTextField("sehir");
  g.addToPage(page, { x: 60, y: 650, width: 300, height: 26 });
  return Buffer.from(await doc.save());
}

/** Sayfa üzerinde fareyle sürükleyerek çizer (gerçek işaretçi olayları). */
export async function dragOnPage(page: Page, from = [0.3, 0.2], to = [0.6, 0.3]) {
  await page.locator("canvas:visible").first().waitFor({ state: "visible", timeout: 20_000 });
  await page.waitForTimeout(800);
  // Birden çok tuval olabilir (önizleme, küçük resimler): en büyüğü çizim alanıdır.
  const boxes = await page.locator("canvas:visible").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }));
  const biggest = boxes.sort((a, b) => b.width * b.height - a.width * a.height)[0]!;
  // Alan sayfanın altında kalmış olabilir: fare yalnız görünen alanda çalışır, önce görünüme getirilir.
  await page.mouse.wheel(0, Math.max(0, biggest.y + biggest.height - (page.viewportSize()?.height ?? 720) + 80));
  await page.waitForTimeout(600);
  const box = (await page.locator("canvas:visible").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }))).sort((a, b) => b.width * b.height - a.width * a.height)[0]!;
  const at = (p: number[]) => [box.x + box.width * p[0]!, box.y + box.height * p[1]!] as const;
  await page.mouse.move(...at(from));
  await page.mouse.down();
  await page.mouse.move(...at([(from[0]! + to[0]!) / 2, (from[1]! + to[1]!) / 2]), { steps: 6 });
  await page.mouse.move(...at(to), { steps: 6 });
  await page.mouse.up();
}

const fillText = async (page: Page, value = "Deneme") => {
  const fields = page.locator("textarea:visible, input:not([type]):visible:not(aside *):not(header *), input[type=text]:visible:not(aside *):not(header *)");
  await fields.first().waitFor({ state: "visible", timeout: 15_000 });
  for (let i = 0; i < (await fields.count()); i++) if (!(await fields.nth(i).inputValue())) await fields.nth(i).fill(value);
};

/** Kayıt araçları: sahte kamera/mikrofon Chromium bayraklarıyla verilir; ekran paylaşımı sahte bir tuval akışıdır. */
async function record(page: Page, opts: { openCamera?: boolean; fakeScreen?: boolean }) {
  if (opts.fakeScreen) {
    await page.evaluate(() => {
      const c = document.createElement("canvas");
      c.width = 640;
      c.height = 360;
      const g = c.getContext("2d")!;
      let n = 0;
      setInterval(() => { g.fillStyle = `hsl(${(n += 7) % 360},70%,50%)`; g.fillRect(0, 0, 640, 360); }, 50);
      navigator.mediaDevices.getDisplayMedia = async () => c.captureStream(20);
    });
  }
  if (opts.openCamera) await press(page, /Kamerayı Aç/);
  await press(page, /Kaydı Başlat/);
  await page.waitForTimeout(2500);
  await press(page, /Kaydı Bitir/);
  await press(page, /^İndir$|İndir|Kaydet/, 60_000);
}

/** Zaman çubuğunda «Bitiş» tutamacını sola çekerek videonun bir kısmını seçer. */
async function trimEnd(page: Page, px = 140) {
  const handle = page.locator('[data-handle="b"]').first();
  await handle.waitFor({ state: "visible", timeout: 20_000 });
  const b = (await handle.boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 - px / 2, b.y + b.height / 2, { steps: 5 });
  await page.mouse.move(b.x + b.width / 2 - px, b.y + b.height / 2, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(500);
}

export const RECIPES: Record<string, Recipe> = {
  "rotate-pdf": async (page) => {
    await upload(page, "rotate-pdf");
    const done = btn(page, /^Tamam$/);
    if (await done.isVisible({ timeout: 4000 }).catch(() => false)) await done.click();
    await press(page, /Sayfaları Döndür/);
    await waitChain(page, "rotate-pdf", 40_000);
  },
  "ai-fotograf-studyosu": async (page) => {
    // Örnek resim 200 pikselden küçük; stüdyo en az 200 piksel ister, büyük bir resim verilir.
    const sharp = (await import("sharp")).default;
    const big = await sharp({ create: { width: 900, height: 1100, channels: 3, background: { r: 200, g: 205, b: 215 } } })
      .composite([{ input: Buffer.from('<svg width="900" height="1100"><ellipse cx="450" cy="480" rx="190" ry="250" fill="#e0b090"/><circle cx="380" cy="430" r="22" fill="#222"/><circle cx="520" cy="430" r="22" fill="#222"/><rect x="400" y="600" width="100" height="14" rx="7" fill="#a04040"/><rect x="250" y="780" width="400" height="320" rx="80" fill="#345"/></svg>') }])
      .png().toBuffer();
    await uploadBuffer(page, "yuz.png", "image/png", big);
    await press(page, /Fotoğrafı indir/, 120_000);
    await waitChain(page, "ai-fotograf-studyosu", 30_000);
  },
  "belge-tara": async (page) => {
    // Araç telefon kamerası içindir: telefon boyutuna geçilir, sahte kamera Chromium bayraklarıyla gelir.
    await page.setViewportSize({ width: 390, height: 844 });
    await press(page, /^Belge Tara$/);
    await page.getByRole("button", { name: /Fotoğraf çek/ }).click({ timeout: 30_000 });
    await press(page, /Sayfayı ekle/, 30_000);
    await page.getByRole("button", { name: /Taramayı bitir/ }).click({ timeout: 20_000 });
    await press(page, /PDF oluştur/, 20_000);
    await waitChain(page, "belge-tara", 60_000);
  },
  "videoya-filigran-ekleme": async (page) => {
    await upload(page, "videoya-filigran-ekleme");
    await page.locator('input[type=file][aria-label="Logo dosyası"]').setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: await sample("png") });
    await press(page, /Filigranı Ekle/);
    await waitChain(page, "videoya-filigran-ekleme", 120_000);
  },
  "videoya-altyazi-ekleme": async (page) => {
    await upload(page, "videoya-altyazi-ekleme");
    await page.locator('input[type=file][aria-label="Altyazı dosyası"]').setInputFiles({ name: "a.srt", mimeType: "text/plain", buffer: Buffer.from("1\n00:00:00,000 --> 00:00:00,900\nZincir deneme\n") });
    await press(page, /Altyazıyı Videoya Göm/);
    await waitChain(page, "videoya-altyazi-ekleme", 120_000);
  },
  "videoya-muzik-ekleme": async (page) => {
    await upload(page, "videoya-muzik-ekleme");
    await page.locator('input[type=file][aria-label="Müzik dosyası"]').setInputFiles({ name: "m.mp3", mimeType: "audio/mpeg", buffer: await sample("mp3") });
    await press(page, /Müziği Videoya Ekle/);
    await waitChain(page, "videoya-muzik-ekleme", 120_000);
  },
  "video-ses-kaldirma": async (page) => {
    await upload(page, "video-ses-kaldirma");
    await press(page, /Sesi Kaldır/);
    await waitChain(page, "video-ses-kaldirma", 120_000);
  },
  "videoya-yazi-ekleme": async (page) => {
    await upload(page, "videoya-yazi-ekleme");
    await page.locator("textarea:visible").first().fill("Zincir deneme");
    await press(page, /Yazıyı Videoya Ekle/);
    await waitChain(page, "videoya-yazi-ekleme", 120_000);
  },
  "video-kesme": async (page) => {
    await upload(page, "video-kesme");
    await trimEnd(page);
    await press(page, /Videoyu Kes/);
    await press(page, /İndir/, 120_000);
    await waitChain(page, "video-kesme", 30_000);
  },
  "ses-kesme": async (page) => {
    await upload(page, "ses-kesme");
    await trimEnd(page);
  },
  "ekran-kaydi": async (page) => {
    await record(page, { fakeScreen: true });
    await waitChain(page, "ekran-kaydi", 30_000);
  },
  "kamera-kaydi": async (page) => {
    await record(page, { openCamera: true });
    await waitChain(page, "kamera-kaydi", 30_000);
  },
  "ses-kaydi": async (page) => {
    await record(page, {});
    await waitChain(page, "ses-kaydi", 30_000);
  },
  "basvuru-fotografi-hazirla": async (page) => {
    await page.getByText("Seçmek için dokunun…").first().click();
    await page.getByRole("option").first().click();
    await upload(page, "basvuru-fotografi-hazirla");
  },
  // Fotoğraf araçları: gerekli alanlar doldurulur; asıl düğmeye genel sürücü basar.
  "resme-yazi-ekleme": async (page) => {
    await upload(page, "resme-yazi-ekleme");
    await fillText(page, "Zincir deneme yazisi");
  },
  "resme-filigran-ekleme": async (page) => {
    await upload(page, "resme-filigran-ekleme");
    await fillText(page, "© Zincir 2026");
  },
  "fotografa-telif-hakki-ekleme": async (page) => {
    await upload(page, "fotografa-telif-hakki-ekleme");
    await fillText(page, "Zincir Deneme");
    await press(page, /Telif bilgisini yaz/);
  },
  "youtube-kucuk-resim-yapma": async (page) => {
    await upload(page, "youtube-kucuk-resim-yapma");
    await fillText(page, "Zincir baslik");
  },
  "qr-kod-olusturma": async (page) => {
    await fillText(page, "https://ornek.com");
  },
  "fotograf-bulaniklastirma": async (page) => {
    await upload(page, "fotograf-bulaniklastirma");
    await dragOnPage(page, [0.2, 0.2], [0.6, 0.6]);
  },
  "sozlesme-denetci": async (page) => {
    await upload(page, "sozlesme-denetci");
    await press(page, /Hizmet alanım/);
    await press(page, /Hızlı tara/);
    await page.getByRole("dialog").locator('input[type="checkbox"]').first().check({ timeout: 8000 }).catch(async () => page.locator('input[type="checkbox"]:visible').last().check());
    await press(page, /Onayla ve başla/);
    await press(page, /Boyalı PDF.i indir/, 40_000);
    await waitChain(page, "sozlesme-denetci", 30_000);
  },
  "kimlik-karti-tek-sayfa": async (page) => {
    const png = await sample("png");
    const inputs = page.locator('input[type="file"]:not([capture])');
    await inputs.first().waitFor({ state: "attached", timeout: 15_000 });
    for (const i of [0, 1]) {
      // Yüklenen yüzün alanı önizlemeyle yer değiştirir: sıradaki boş alan hep ilk dosya alanıdır.
      await inputs.first().setInputFiles([{ name: `kimlik-${i}.png`, mimeType: "image/png", buffer: png }]);
      const tamam = btn(page, /^Tamam$/);
      if (await tamam.isVisible({ timeout: 3000 }).catch(() => false)) await tamam.click(); // kırpma penceresi varsa
      await page.waitForTimeout(800);
    }
    await press(page, /Tek sayfa PDF oluştur/);
    await waitChain(page, "kimlik-karti-tek-sayfa", 40_000);
  },
  "sayfa-duzeni": async (page) => {
    await uploadBuffer(page, "belge.pdf", "application/pdf", await sample("pdf"));
    await press(page, /PDF'i Hazırla/);
    await waitChain(page, "sayfa-duzeni", 40_000);
  },
  "imza-iste": async (page) => {
    // Gönderilmiş isteğin belgesini listeden indirir (çıktı zincire indirme anında girer).
    const dl = page.locator('button[title="İndir"]').first();
    await dl.waitFor({ state: "visible", timeout: 20_000 });
    await dl.click();
    await waitChain(page, "imza-iste", 20_000);
  },
  "dilekce-sablonlari": async (page) => {
    const inputs = page.locator("input:not([type]):visible:not(aside *):not(header *), input[type=text]:visible:not(aside *):not(header *), textarea:visible");
    await inputs.first().waitFor({ state: "visible", timeout: 20_000 });
    for (let i = 0; i < (await inputs.count()); i++) {
      const optional = await inputs.nth(i).evaluate((e) => /isteğe bağlı/.test(e.parentElement?.innerText ?? ""));
      if (!optional) await inputs.nth(i).fill("Deneme");
    }
    await press(page, /Dilekçeyi oluştur/);
    await waitChain(page, "dilekce-sablonlari", 40_000).catch(async () => press(page, /İndir/, 20_000));
  },
  "pdf-kesit-al": async (page) => {
    await upload(page, "pdf-kesit-al");
    await dragOnPage(page, [0.2, 0.2], [0.7, 0.4]);
    await press(page, /Kesiti Ekle/);
    await press(page, /^Tamam$|İndir/, 20_000);
  },
  "pdf-duzenle": async (page) => {
    await upload(page, "pdf-duzenle");
    const skip = btn(page, /Turu atla/);
    if (await skip.isVisible({ timeout: 6000 }).catch(() => false)) await skip.click();
    // Sayfadaki mevcut yazının üstüne tıklanır, yazı değiştirilir.
    await page.mouse.click(400, 384);
    await page.waitForTimeout(800);
    await page.keyboard.press("Control+A");
    await page.keyboard.type("Zincir duzenlendi");
    await press(page, /^Tamam$/);
    await press(page, /PDF'i Hazırla/);
    await waitChain(page, "pdf-duzenle", 40_000);
  },
  "yazi-editoru": async (page) => {
    await press(page, /Boş belgeyle başla/);
    await page.locator('[contenteditable="true"]').first().click();
    await page.keyboard.type("Zincir deneme metni.");
    await press(page, /PDF olarak indir/, 40_000);
  },
  "form-doldur": async (page) => {
    await uploadBuffer(page, "form.pdf", "application/pdf", await formPdf());
    const fields = page.locator("input[type=text]:visible:not(aside *):not(header *), textarea:visible");
    for (let i = 0; i < (await fields.count()); i++) await fields.nth(i).fill("Ayse Yilmaz");
    await press(page, /Formu doldur/, 40_000);
    await waitChain(page, "form-doldur", 40_000).catch(async () => press(page, /İndir/, 20_000));
  },
  "e-basvuru-uyumluluk": async (page) => {
    // A4 olmayan (Letter) sayfa: kontrol «düzeltme gerekiyor» der, «Düzelt» uyumlu PDF üretir.
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    doc.addPage([612, 792]).drawText("Zincir deneme sayfasi", { x: 60, y: 700, size: 20, font });
    await uploadBuffer(page, "letter.pdf", "application/pdf", Buffer.from(await doc.save()));
    await press(page, /Kontrol et/);
    await press(page, /^Düzelt$/, 20_000);
    await waitChain(page, "e-basvuru-uyumluluk", 30_000).catch(async () => press(page, /İndir/, 20_000));
  },

  "pdf-yorumla": async (page) => {
    await upload(page, "pdf-yorumla");
    await press(page, /^Kalem$/);
    await dragOnPage(page);
    await press(page, /Uygula ve İndir/);
  },
  "pdf-imzala": async (page) => {
    await upload(page, "pdf-imzala");
    await press(page, /^Metin$/);
    await press(page, /^Uygula$/);
    await press(page, /İndir/, 40_000);
  },
  // ---- Yapay zekâ araçları (yanıtlar sahte yapay zekâ ucundan gelir; gerçek model çağrılmaz) ----
  "pdf-ceviri": async (page) => {
    await upload(page, "pdf-ceviri");
    await press(page, /diline çevir/);
    await press(page, /^İndir$/);
  },
  "pdf-sinav-olustur": async (page) => {
    await upload(page, "pdf-sinav-olustur");
    await press(page, /Soruları Oluştur/);
    await press(page, /Soru kâğıdı \(PDF\)/);
  },
  "pdf-veri-cikar": async (page) => {
    await upload(page, "pdf-veri-cikar");
    await press(page, /Veriyi Çıkar/);
    await press(page, /^CSV/);
  },
  "ai-toplu-islem": async (page) => {
    await upload(page, "ai-toplu-islem");
    await press(page, /dosyayı işle/);
    await press(page, /Tümünü CSV indir/);
  },

  // ---- Sayfa ızgarası araçları ----
  split: async (page) => {
    await upload(page, "split");
    await pageRange(/Sayfaları Ayır/)(page);
  },
  "delete-pages": async (page) => {
    await upload(page, "delete-pages");
    await pageRange(/Sayfaları Sil/)(page);
  },

  "organize-pdf": async (page) => {
    await upload(page, "organize-pdf");
    await page.locator('[title="Sağa taşı"]').first().click({ force: true, timeout: 10_000 });
    const done = btn(page, /^Tamam$/);
    if (await done.isVisible({ timeout: 4000 }).catch(() => false)) await done.click();
    await press(page, /Sayfaları Sırala/);
  },

  // ---- Taranmış belge (görüntü katmanlı) ister ----
  "taranmis-pdf-ocr": async (page) => {
    await uploadScanned(page);
    await press(page, /Aranabilir PDF Yap/, 60_000);
  },
  "aranabilir-pdf": async (page) => {
    await uploadScanned(page);
    await press(page, /Aranabilir PDF Yap/, 60_000);
  },

  "pdf-sesli-oku": async (page) => {
    // Kısa metin: tarayıcıdaki ses modeli işlemcide çalıştığı için uzun belge dakikalar sürer.
    const input = fileInput(page);
    await input.waitFor({ state: "attached", timeout: 15_000 });
    await input.setInputFiles([{ name: "kisa.pdf", mimeType: "application/pdf", buffer: await textPdf(["Bu bir deneme okumasidir.", "Zincir testi icin kisa bir metin yazildi."]) }]);
    await page.waitForTimeout(1500);
    await press(page, /^Oku$/);
    await press(page, /Ses kaydını indir/, 300_000);
    await waitChain(page, "pdf-sesli-oku", 20_000);
  },
  "pdf-qr-ekle": async (page) => {
    await upload(page, "pdf-qr-ekle");
    await page.locator('input[placeholder="ornek.com"]').first().fill("https://ornek.com");
    await press(page, /QR'ı PDF'ye ekle/);
    await press(page, /^İndir|İndir$/);
  },
  "ustveri-temizle": async (page) => {
    await upload(page, "ustveri-temizle");
    await press(page, /Gizli bilgileri sil/);
    await waitChain(page, "ustveri-temizle", 30_000);
  },
  "html-to-pdf": async (page) => {
    await page.getByText("Sayfa kodu", { exact: false }).first().click();
    await page.locator("textarea").first().fill("<html><body><h1>Zincir</h1><p>Deneme sayfasi.</p></body></html>");
    await press(page, /PDF Oluştur/);
    await waitChain(page, "html-to-pdf", 30_000);
  },
  "pdf-birlestir-icindekiler": async (page) => {
    await upload(page, "pdf-birlestir-icindekiler");
    await press(page, /Birleştir ve içindekiler ekle/);
    await waitChain(page, "pdf-birlestir-icindekiler", 30_000);
  },
  "hassas-veri-gizle": async (page) => {
    const input = fileInput(page);
    await input.waitFor({ state: "attached", timeout: 15_000 });
    const buffer = await textPdf(["Ad Soyad: Ayse Yilmaz", "Telefon: 0532 123 45 67", "E-posta: ayse@ornek.com", "IBAN: TR33 0006 1005 1978 6457 8413 26"]);
    await input.setInputFiles([{ name: "kisisel.pdf", mimeType: "application/pdf", buffer }]);
    await page.waitForTimeout(2500);
    await press(page, /Tümünü seç/);
    await press(page, /Gizle|gizle/, 30_000);
    await waitChain(page, "hassas-veri-gizle", 60_000);
  },

  // ---- Alan doldurma isteyenler ----
  "unlock-pdf": async (page) => {
    await upload(page, "unlock-pdf");
    await page.locator('input[type="password"]').first().fill("1234");
    await press(page, /Kilidi Aç/);
  },
};
