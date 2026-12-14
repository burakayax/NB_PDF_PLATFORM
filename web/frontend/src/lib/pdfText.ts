import * as pdfjsLib from "pdfjs-dist";
import pdfjsWorker from "pdfjs-dist/build/pdf.worker.mjs?url";
import { AI_MAX_DOC_CHARS } from "./aiScope";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

/**
 * Yapay zekâ sınırının 1 fazlası okunur: sınırı aşan belge sessizce kısaltılmış halde
 * gönderilmez, sunucu onu açıkça reddeder.
 */
const MAX_TEXT_CHARS = AI_MAX_DOC_CHARS + 1;
const MAX_PAGES = 2000;

export type PdfTextResult = {
  text: string;
  pageCount: number;
  /** Taranmış/görüntü PDF olma ihtimali yüksek mi (metin yoğunluğu çok düşük)? */
  likelyScanned: boolean;
  /** Sayfa/uzunluk sınırı yüzünden belgenin tamamı okunamadı. */
  truncated: boolean;
  /** Metne giren sayfa sayısı (plan sayfa sınırı kesmişse pageCount'tan küçüktür). */
  pagesRead: number;
};

/**
 * PDF'ten metni CİHAZDA çıkarır (pdf.js) — yalnız metin sunucuya gider (AI için),
 * PDF dosyası cihazda kalır. Şifreli/taranmış (metinsiz) PDF'lerde boş/az metin döner.
 * `likelyScanned`: sayfa başına metin çok az → içerik büyük olasılıkla görüntü (OCR gerek).
 */
export async function extractPdfText(file: File, opts?: { wholeDocument?: boolean; /** Plan sayfa sınırı: yalnız ilk N sayfa okunur. */ maxPages?: number }): Promise<PdfTextResult> {
  // wholeDocument: metin cihazda kalacaksa (ör. kişisel veri taraması) sınır uygulanmaz.
  const maxChars = opts?.wholeDocument ? Number.POSITIVE_INFINITY : MAX_TEXT_CHARS;
  const maxPages = opts?.wholeDocument ? Number.POSITIVE_INFINITY : Math.min(MAX_PAGES, Math.max(1, opts?.maxPages ?? MAX_PAGES));
  const data = new Uint8Array(await file.arrayBuffer());
  const task = pdfjsLib.getDocument({ data, isEvalSupported: false });
  const doc = await task.promise;
  const pageCount = doc.numPages;
  const pages = Math.min(pageCount, maxPages);
  let out = "";
  let pagesWithText = 0;
  let pagesRead = 0;
  for (let i = 1; i <= pages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const line = content.items
      .map((it) => (typeof (it as { str?: unknown }).str === "string" ? (it as { str: string }).str : ""))
      .join(" ");
    out += line + "\n\n";
    pagesRead++;
    if (line.replace(/\s+/g, "").length >= 30) pagesWithText++;
    if (out.length > maxChars) break;
  }
  await doc.destroy();
  const truncated = pagesRead < pageCount || out.length > maxChars;
  // trim() sınır aşımını gizlemesin: kesilen metin kırpılmadan bırakılır.
  const text = out.length > maxChars ? out.slice(0, maxChars) : out.trim();
  // Taranmış sayılması için metnin neredeyse hiç olmaması ya da sayfaların çoğunun metinsiz olması
  // gerekir. Eskiden "sayfa başına 250 karakter" kuralı kısa notları ve slayt PDF'lerini yanlışlıkla
  // "taranmış" sayıyordu.
  const likelyScanned = text.replace(/\s+/g, "").length < 30 || pagesWithText / Math.max(1, pagesRead) < 0.4;
  return { text, pageCount, likelyScanned, truncated, pagesRead };
}
