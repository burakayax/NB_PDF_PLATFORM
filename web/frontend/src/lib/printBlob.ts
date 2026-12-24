/**
 * YAZDIR DÜĞMESİ — uygulama (tarayıcı). Dosya cihazdan çıkmaz; her şey blob adresleriyle yerelde olur.
 *
 * YÖNTEMLER (neden bunlar):
 *  - pdf-native: masaüstü Chrome/Edge/Firefox'ta PDF gizli iframe'e konur, tarayıcının kendi PDF görüntüleyicisi
 *    basar (en iyi kalite, yazı net kalır). Yüklenmezse otomatik pdf-raster'a düşer.
 *  - pdf-raster: Android Chrome, iPhone/iPad, masaüstü Safari gibi PDF'i iframe'de göstermeyen ya da yazdırmayı
 *    güvenilmez yapan ortamlarda sayfalar pdf.js ile görüntüye çevrilir ve "yazdırma katmanı"na konur.
 *  - image-layer: görsel doğrudan yazdırma katmanına konur.
 *  YAZDIRMA KATMANI: sayfaya geçici eklenen bir bölüm; yalnız yazdırırken görünür, uygulamanın geri kalanı
 *  yazdırmada gizlenir. Her tarayıcıda (iOS Safari AirPrint dahil) window.print() ile aynı biçimde çalışır;
 *  yeni pencere açmadığı için açılır pencere engelleyicisine takılmaz.
 *  Her sayfa kendi boyutunda (@page + adlandırılmış sayfa) basılır; "sayfaya sığdır" küçültmesini önlemek için
 *  kenar boşluğu 0 ve görüntü sayfayı tam kaplayacak ölçüdedir. Gerçek ölçü istenen araçlarda (DPI bilgisi olan
 *  görsel) sayfa görselin gerçek mm ölçüsünde açılır.
 */
import { MAX_RASTER_PAGES, type PrintMethod } from "./printPolicy";
import { readPrintInfo } from "./printMeta";

export type PrintResult =
  | { status: "printed"; pages: number; method: PrintMethod }
  | { status: "too-many-pages"; pages: number }
  | { status: "cancelled" }
  | { status: "error" };

const LAYER_ID = "nb-print-layer";
const STYLE_ID = "nb-print-style";
const FRAME_ID = "nb-print-frame";
const FALLBACK_CLEANUP_MS = 5 * 60 * 1000;
const RASTER_LONG_SIDE = 1754; // A4'te ~150 DPI: okunaklı ve bellek dostu

let activeCleanup: (() => void) | null = null;
let generation = 0;

/** Etkin yazdırma kalıntılarını temizler (panel kapanınca / yeni yazdırma başlarken). */
export function cancelPrint(): void {
  generation++;
  if (activeCleanup) {
    const c = activeCleanup;
    activeCleanup = null;
    c();
  }
}

type PageSpec = { url: string; wMm?: number; hMm?: number };

function mm(n: number): string {
  return `${Math.round(n * 100) / 100}mm`;
}

function buildCss(pages: PageSpec[], fit: boolean): string {
  const first = pages[0];
  const named = pages
    .map((p, i) => (p.wMm && p.hMm ? `@page p${i}{size:${mm(p.wMm)} ${mm(p.hMm)};margin:0}` : ""))
    .join("");
  const defaultPage = first?.wMm && first?.hMm ? `@page{size:${mm(first.wMm)} ${mm(first.hMm)};margin:0}` : fit ? "@page{margin:8mm}" : "@page{margin:0}";
  return `
#${LAYER_ID}{display:none}
@media print{
${defaultPage}${named}
html.nb-printing,html.nb-printing body{background:#fff!important;margin:0!important;padding:0!important;height:auto!important;min-height:0!important;overflow:visible!important}
html.nb-printing body > *:not(#${LAYER_ID}){display:none!important}
#${LAYER_ID}{display:block!important;background:#fff}
#${LAYER_ID} .pg{display:flex;align-items:center;justify-content:center;overflow:hidden;break-after:page;page-break-after:always;break-inside:avoid;box-sizing:border-box}
#${LAYER_ID} .pg:last-child{break-after:auto;page-break-after:auto}
#${LAYER_ID} img{display:block;object-fit:contain;width:100%;height:100%}
#${LAYER_ID} .pg.fit{height:250mm}
#${LAYER_ID} .pg.fit img{width:auto;height:auto;max-width:100%;max-height:250mm}
}`;
}

function mountLayer(pages: PageSpec[], fit: boolean): () => void {
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = buildCss(pages, fit);
  const layer = document.createElement("div");
  layer.id = LAYER_ID;
  layer.setAttribute("aria-hidden", "true");
  pages.forEach((p, i) => {
    const pg = document.createElement("div");
    pg.className = fit ? "pg fit" : "pg";
    if (p.wMm && p.hMm) {
      pg.style.setProperty("page", `p${i}`);
      pg.style.width = mm(p.wMm);
      pg.style.height = mm(p.hMm - 0.4); // yuvarlama taşması boş sayfa üretmesin
    }
    const img = document.createElement("img");
    img.alt = "";
    img.src = p.url;
    pg.appendChild(img);
    layer.appendChild(pg);
  });
  document.head.appendChild(style);
  document.body.appendChild(layer);
  document.documentElement.classList.add("nb-printing");
  return () => {
    document.documentElement.classList.remove("nb-printing");
    layer.remove();
    style.remove();
  };
}

/** Katmanı yazdırır; yazdırma bitince (afterprint) ya da güvenli süre sonunda her şeyi siler. */
async function printLayer(pages: PageSpec[], fit: boolean, revokeUrls: string[]): Promise<void> {
  const unmount = mountLayer(pages, fit);
  let done = false;
  let timer = 0;
  const finish = () => {
    if (done) return;
    done = true;
    window.clearTimeout(timer);
    window.removeEventListener("afterprint", finish);
    unmount();
    revokeUrls.forEach((u) => URL.revokeObjectURL(u));
    if (activeCleanup === finish) activeCleanup = null;
  };
  activeCleanup = finish;
  window.addEventListener("afterprint", finish);
  timer = window.setTimeout(finish, FALLBACK_CLEANUP_MS);
  // Görüntüler çözülmeden yazdırılırsa boş sayfa çıkar.
  const imgs = Array.from(document.querySelectorAll<HTMLImageElement>(`#${LAYER_ID} img`));
  await Promise.all(imgs.map((i) => i.decode().catch(() => undefined)));
  const t0 = Date.now();
  try {
    window.print();
  } catch (e) {
    finish();
    throw e;
  }
  // Masaüstü tarayıcıda print() pencere kapanana dek bekler; hemen döndüyse (iOS/Safari) afterprint/zaman aşımı temizler.
  if (Date.now() - t0 > 400) finish();
}

function blobToImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("image"));
    };
    img.src = url;
  });
}

/** DPI bilgisi güvenilir mi? 72/96 çoğu dosyada "belirtilmemiş" anlamına gelir. */
export function usableDpi(dpi: number | undefined): number | null {
  if (!dpi || dpi < 100 || dpi > 1200 || dpi === 72 || dpi === 96) return null;
  return dpi;
}

async function printImage(blob: Blob, trueSize: boolean): Promise<PrintResult> {
  const url = URL.createObjectURL(blob);
  let wMm: number | undefined;
  let hMm: number | undefined;
  if (trueSize) {
    try {
      const info = readPrintInfo(new Uint8Array(await blob.arrayBuffer()));
      const dpiX = usableDpi(info.dpiX);
      const dpiY = usableDpi(info.dpiY) ?? dpiX;
      const img = await blobToImage(blob);
      if (dpiX && dpiY) {
        wMm = (img.naturalWidth / dpiX) * 25.4;
        hMm = (img.naturalHeight / dpiY) * 25.4;
      }
    } catch {
      /* ölçü okunamazsa sığdır */
    }
  }
  const exact = !!(wMm && hMm);
  await printLayer([{ url, wMm, hMm }], !exact, [url]);
  return { status: "printed", pages: 1, method: "image-layer" };
}

async function rasterPages(blob: Blob, isMobile: boolean, gen: number): Promise<{ pages: PageSpec[]; urls: string[] } | "too-many" | "cancelled"> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/build/pdf.worker.mjs?url")).default;
  const task = pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false });
  const urls: string[] = [];
  try {
    const doc = await task.promise;
    const max = isMobile ? MAX_RASTER_PAGES.mobile : MAX_RASTER_PAGES.desktop;
    if (doc.numPages > max) return "too-many";
    const pages: PageSpec[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      if (gen !== generation) {
        urls.forEach((u) => URL.revokeObjectURL(u));
        return "cancelled";
      }
      const page = await doc.getPage(n);
      const base = page.getViewport({ scale: 1 }); // 1 birim = 1 punto (1/72 inç)
      const vp = page.getViewport({ scale: RASTER_LONG_SIDE / Math.max(base.width, base.height) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(vp.width);
      canvas.height = Math.round(vp.height);
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      const jpg = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("raster"))), "image/jpeg", 0.9));
      canvas.width = canvas.height = 0; // bellek hemen bırakılsın
      const url = URL.createObjectURL(jpg);
      urls.push(url);
      pages.push({ url, wMm: (base.width / 72) * 25.4, hMm: (base.height / 72) * 25.4 });
      page.cleanup();
    }
    return { pages, urls };
  } catch (e) {
    urls.forEach((u) => URL.revokeObjectURL(u));
    throw e;
  } finally {
    void task.destroy();
  }
}

async function printRaster(blob: Blob, isMobile: boolean, gen: number): Promise<PrintResult> {
  const r = await rasterPages(blob, isMobile, gen);
  if (r === "cancelled") return { status: "cancelled" };
  if (r === "too-many") {
    // Sayıyı raporlamak için ikinci okuma gerekmez; üst sınırı yeterli bilgi olarak döndür.
    return { status: "too-many-pages", pages: isMobile ? MAX_RASTER_PAGES.mobile : MAX_RASTER_PAGES.desktop };
  }
  if (gen !== generation) {
    r.urls.forEach((u) => URL.revokeObjectURL(u));
    return { status: "cancelled" };
  }
  await printLayer(r.pages, false, r.urls);
  return { status: "printed", pages: r.pages.length, method: "pdf-raster" };
}

/** Masaüstü: PDF'i gizli iframe'de tarayıcının kendi görüntüleyicisine bastırır. true: yazdırma başlatıldı. */
function printNativePdf(blob: Blob): Promise<boolean> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(new Blob([blob], { type: "application/pdf" }));
    const frame = document.createElement("iframe");
    frame.id = FRAME_ID;
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none";
    let settled = false;
    let timer = 0;
    let cleanTimer = 0;
    const cleanup = () => {
      window.clearTimeout(timer);
      window.clearTimeout(cleanTimer);
      frame.remove();
      URL.revokeObjectURL(url);
      if (activeCleanup === cleanup) activeCleanup = null;
    };
    const fail = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(false);
    };
    timer = window.setTimeout(fail, 8000);
    frame.onload = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      // PDF görüntüleyicisi yüklendikten sonra kısa bir bekleme; hemen print() boş sayfa verebiliyor.
      window.setTimeout(() => {
        try {
          frame.contentWindow?.focus();
          frame.contentWindow?.print();
          resolve(true);
        } catch {
          cleanup();
          resolve(false);
          return;
        }
        // Yazdırma penceresi sayfayı bekletmez; iframe uzun süre sonra silinir (önizleme açıkken kaybolmasın).
        cleanTimer = window.setTimeout(cleanup, FALLBACK_CLEANUP_MS * 2);
      }, 350);
    };
    activeCleanup = cleanup;
    frame.src = url;
    document.body.appendChild(frame);
  });
}

export async function printBlob(input: {
  blob: Blob;
  method: PrintMethod;
  trueSize: boolean;
  mobile: boolean;
}): Promise<PrintResult> {
  cancelPrint();
  const gen = generation;
  try {
    if (input.method === "image-layer") return await printImage(input.blob, input.trueSize);
    if (input.method === "pdf-native") {
      if (await printNativePdf(input.blob)) return { status: "printed", pages: 0, method: "pdf-native" };
      if (gen !== generation) return { status: "cancelled" };
    }
    return await printRaster(input.blob, input.mobile, gen);
  } catch {
    cancelPrint();
    return { status: "error" };
  }
}
