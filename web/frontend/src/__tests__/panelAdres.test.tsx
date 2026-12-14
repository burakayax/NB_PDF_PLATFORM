/**
 * Üye menüsündeki HER araç (sol menü, telefon menüsü, Fotoğraf listesi): adres ve sekme
 * başlığı o araca geçmeli, yenileme aynı aracı açmalı, geri tuşu bir öncekine dönmeli.
 * Uygulamanın tamamı çizilir; oturum sahte yanıtla açılır.
 */
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { BrowserRouter } from "react-router-dom";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import App from "../App";
import { SettingsProvider } from "../contexts/SettingsContext";
import { loadToolSeo } from "../seo/toolSeoRuntime";

// Bazı modüller içe aktarılırken matchMedia okur.
vi.hoisted(() => {
  window.matchMedia = ((q: string) => ({
    matches: false, media: q, onchange: null,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});

const USER = {
  id: "e2e", email: "e2e@example.com", firstName: "E2E", plan: "BUSINESS", role: "USER",
  preferredLanguage: "tr", isVerified: true, createdAt: "2026-01-01T00:00:00.000Z",
};

/** Kendi paneliyle açılan satırlar: menüdeki ad → adres. */
const PANEL_ROWS: Record<string, string> = {
  "PDF Düzenle": "pdf-duzenle", "PDF İmzala": "pdf-imzala", "PDF İşaretle": "pdf-yorumla",
  "PDF'ten Kesit Al": "pdf-kesit-al", "UDF / UYAP Araçları": "udf-to-pdf",
  "Kimlik Ön–Arka Tek Sayfa": "kimlik-karti-tek-sayfa",
  "Ek Dönüştürmeler (TXT, EPUB, Markdown…)": "txt-to-pdf", "TIFF'ten PDF'e": "tiff-to-pdf",
  "Üst / Alt Bilgi Ekle": "pdf-ust-alt-bilgi", "Sesli Okuma": "pdf-sesli-oku",
  "Fotoğraf Sıkıştır": "gorsel-sikistir", "Fotoğraf Boyutlandır": "gorsel-boyutlandir",
  "Başvuru Fotoğrafı Hazırla": "basvuru-fotografi-hazirla", "Aranabilir PDF": "aranabilir-pdf",
  "PDF Oluştur": "yazi-editoru", "CV Oluştur": "cv-olustur", "Sayfa Düzeni": "sayfa-duzeni",
  "Form Doldur": "form-doldur", "İmza İste": "imza-iste", "Gizli Bilgi Temizle": "ustveri-temizle",
  "PDF'ye QR Kod Ekle": "pdf-qr-ekle", "Birleştir + İçindekiler": "pdf-birlestir-icindekiler",
  "PDF Özetle": "pdf-ozetle", "PDF ile Sohbet": "pdf-sohbet", "PDF Veri Çıkar": "pdf-veri-cikar",
  "PDF Çeviri": "pdf-ceviri", "Soru / Test Oluştur": "pdf-sinav-olustur", "PDF Karşılaştır": "pdf-karsilastir",
  "Sözleşme Denetçisi": "sozlesme-denetci", "AI Fotoğraf Stüdyosu": "ai-fotograf-studyosu",
  "Hassas Veri Gizle": "hassas-veri-gizle", "AI Toplu İşlem": "ai-toplu-islem",
};

/** Araç olmayan satırlar: tarayıcı kendi penceresini, akışlar listesini açar. */
const NOT_TOOLS = ["Belge Tara", "Hazır akışlar"];

const START = "/tools/compress";
type Visit = { label: string; path: string; title: string };
const path = () => window.location.pathname;
const sleep = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));

beforeAll(async () => {
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.includes("/api/auth/refresh")) {
      return new Response(JSON.stringify({ accessToken: "e2e", user: USER }), { headers: { "Content-Type": "application/json" } });
    }
    throw new TypeError("Failed to fetch");
  }));
  class Gozlemci { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }
  vi.stubGlobal("ResizeObserver", Gozlemci);
  vi.stubGlobal("IntersectionObserver", Gozlemci);
  Object.defineProperty(document, "fonts", { configurable: true, value: { ready: Promise.resolve(), load: async () => [], add() {}, check: () => true, forEach() {}, addEventListener() {}, removeEventListener() {} } });
  // Fotoğraf araçları çizim yüzeyi ister; jsdom vermez.
  const ctx: unknown = new Proxy(function () {}, { get: (_t, k) => (k === "then" ? undefined : k === Symbol.toPrimitive ? () => 0 : ctx), apply: () => ctx, set: () => true });
  HTMLCanvasElement.prototype.getContext = (() => ctx) as never;
  window.scrollTo = () => {};
  Element.prototype.scrollTo = () => {};
  Element.prototype.scrollIntoView = () => {};
  localStorage.setItem("nb_session_hint", "1");
  localStorage.setItem("nbpdf-language", "tr");
  localStorage.setItem("nbpdf-language-explicit", "1");
  localStorage.setItem("nb_tour_optout_v1", "1");
  await loadToolSeo();
}, 60_000);

afterEach(cleanup);

/** Adreste uygulamayı baştan açar (= sayfayı yenilemek). */
async function open(url: string) {
  cleanup();
  window.history.replaceState({}, "", url);
  render(<BrowserRouter><SettingsProvider><App /></SettingsProvider></BrowserRouter>);
  await waitFor(() => expect(document.querySelector("aside")).not.toBeNull(), { timeout: 8_000 });
  await sleep(50);
}

const aside = () => document.querySelector("aside")!;
const rowName = (el: Element) => {
  const clone = el.cloneNode(true) as Element;
  clone.querySelectorAll("[aria-hidden], [role=button], svg").forEach((n) => n.remove());
  return (clone.querySelector("span.leading-snug, span.leading-tight")?.textContent ?? clone.textContent ?? "").trim();
};

function expandAll(root: () => Element) {
  for (let i = 0; i < 40; i++) {
    const closed = root().querySelector('button[aria-expanded="false"]:not([aria-haspopup])');
    if (!closed) return;
    fireEvent.click(closed);
  }
}

/** Satıra tıkla; adres ve başlık oturunca kaydet. */
async function visit(label: string, click: () => void, seen: Visit[]) {
  const before = path();
  await act(async () => { click(); });
  const slug = PANEL_ROWS[label];
  await waitFor(() => {
    if (slug) expect(path(), label).toBe(`/tools/${slug}`);
    else expect(path(), label).not.toBe(before);
  });
  await sleep(30);
  seen.push({ label, path: path(), title: document.title });
}

/** Yenileme pahalı (uygulama baştan çizilir): kendi paneli olanların hepsi + birkaç form aracı. */
async function verifyBackAndReload(seen: Visit[], reload = true) {
  expect(new Set(seen.map((v) => v.path)).size, "her aracın adresi ayrı").toBe(seen.length);
  for (let i = seen.length - 2; i >= 0; i--) {
    const v = seen[i]!;
    await act(async () => { window.history.back(); });
    await waitFor(() => {
      expect(path(), `geri: ${v.label}`).toBe(v.path);
      expect(document.title, `geri: ${v.label}`).toBe(v.title);
    });
  }
  if (!reload) return;
  const formTools = seen.filter((v) => !PANEL_ROWS[v.label]).slice(0, 4);
  for (const v of [...seen.filter((v) => PANEL_ROWS[v.label]), ...formTools]) {
    await open(v.path);
    await waitFor(() => expect(document.title, `yenileme: ${v.label}`).toBe(v.title));
    expect(path(), `yenileme: ${v.label}`).toBe(v.path);
  }
}

describe("Üye menüsü — adres, başlık, yenileme, geri", () => {
  it("sol menüdeki tüm araçlar", async () => {
    await open(START);
    expandAll(aside);
    const rows = () => [...aside().querySelectorAll("button.rounded-2xl.text-left")];
    const labels = [...new Set(rows().map(rowName))].filter((l) => !NOT_TOOLS.includes(l));
    for (const label of Object.keys(PANEL_ROWS)) expect(labels, "menüde eksik").toContain(label);
    const seen: Visit[] = [];
    for (const label of labels) {
      expandAll(aside);
      const row = rows().find((r) => rowName(r) === label)!;
      expect(row, label).toBeTruthy();
      // İlk satır açılıştaki araçsa adres değişmez; o zaman atla.
      if (seen.length === 0 && !PANEL_ROWS[label]) {
        await act(async () => { fireEvent.click(row); });
        if (path() === START) continue;
        await sleep(30);
        seen.push({ label, path: path(), title: document.title });
        continue;
      }
      await visit(label, () => fireEvent.click(row), seen);
    }
    expect(seen.length).toBeGreaterThan(Object.keys(PANEL_ROWS).length);
    await verifyBackAndReload(seen);
  }, 600_000);

  it("telefon menüsündeki tüm araçlar", async () => {
    await open(START);
    const opener = () => document.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"][aria-controls], button.w-full[aria-haspopup="menu"]')!;
    const menu = () => document.querySelector('[role="menu"]');
    const openMenu = async () => {
      if (!menu()) await act(async () => { fireEvent.click(opener()); });
      expandAll(() => menu()!);
    };
    const items = () => [...menu()!.querySelectorAll("button.rounded-2xl")];
    await openMenu();
    const labels = [...new Set(items().map(rowName))].filter((l) => l && !NOT_TOOLS.includes(l));
    const seen: Visit[] = [];
    for (const label of labels) {
      await openMenu();
      const item = items().find((r) => rowName(r) === label)!;
      expect(item, label).toBeTruthy();
      if (seen.length === 0 && !PANEL_ROWS[label]) {
        await act(async () => { fireEvent.click(item); });
        if (path() === START) continue;
        await sleep(30);
        seen.push({ label, path: path(), title: document.title });
        continue;
      }
      await visit(label, () => fireEvent.click(item), seen);
    }
    expect(seen.length).toBeGreaterThan(Object.keys(PANEL_ROWS).length);
    // Adresler sol menüyle aynı; yenileme orada denendi.
    await verifyBackAndReload(seen, false);
  }, 600_000);

  it("Fotoğraf listesindeki araçlar ve PDF / Fotoğraf geçişi", async () => {
    await open(START);
    const media = (name: string) =>
      aside().querySelector(`button[aria-label="${name} Araçları"]`)!;
    await act(async () => { fireEvent.click(media("Fotoğraf")); });
    await waitFor(() => expect(path()).not.toBe(START));
    await sleep(30);
    const firstPhoto = path();
    expandAll(aside);
    const rows = () => [...aside().querySelectorAll("button.rounded-2xl.text-left")];
    // AI Stüdyo satırı PDF kabuğuna geçer; sol menü testi onu zaten dolaşıyor.
    const labels = [...new Set(rows().map(rowName))].filter((l) => !l.startsWith("AI ") && !NOT_TOOLS.includes(l));
    const seen: Visit[] = [];
    for (const label of labels) {
      expandAll(aside);
      const row = rows().find((r) => rowName(r) === label)!;
      const before = path();
      await act(async () => { fireEvent.click(row); });
      await sleep(30);
      if (path() === before) {
        expect(path(), label).toBe(firstPhoto);
        continue;
      }
      seen.push({ label, path: path(), title: document.title });
    }
    expect(seen.length, "fotoğraf araçları dolaşıldı").toBeGreaterThan(10);
    await verifyBackAndReload(seen);
    await open(START);
    await act(async () => { fireEvent.click(media("Fotoğraf")); });
    await waitFor(() => expect(path()).not.toBe(START));
    await act(async () => { fireEvent.click(media("PDF")); });
    await waitFor(() => expect(path()).toBe(START));
    await act(async () => { window.history.back(); });
    await waitFor(() => expect(path()).not.toBe(START));
  }, 600_000);
});
