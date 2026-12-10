import { PHOTO_TOOL_SLUGS } from "../seo/photoTools.mjs";
import { VIDEO_TOOL_SLUGS } from "../seo/videoTools.mjs";

/**
 * CİHAZDA ÇALIŞAN ARAÇLAR — tek kaynak.
 *
 * Bir aracın dosyayı sunucuya gönderip göndermediği, kullanıcıya gösterdiğimiz
 * gizlilik iddiasını belirler. Yanlış listeye giren araç, kullanıcıya "dosyan
 * cihazından çıkmaz" diyerek hassas belge yüklemesine yol açar — bu yüzden liste
 * `__tests__/onDeviceClaims.test.ts` ile denetlenir.
 *
 * İki liste var çünkü iki ayrı soruya cevap veriyorlar:
 *  • ON_DEVICE_SEO_TOOLS — araç SEO sayfasının başındaki gizlilik rozeti
 *  • ON_DEVICE_TOOLS — yükleme panelindeki "cihazında çalışır" rozeti; buna
 *    misafirde/çalışma alanında tarayıcıda işlenen yapısal araçlar da dahildir
 *    (birleştir, böl, döndür… — bunların ayrı bir SEO sayfası yoktur).
 */

export const ON_DEVICE_SEO_TOOLS: ReadonlySet<string> = new Set([
  "pdf-imzala",
  "pdf-yorumla",
  "pdf-kesit-al",
  "gorsel-sikistir",
  "gorsel-boyutlandir",
  "basvuru-fotografi-hazirla",
  "belge-tara",
  "aranabilir-pdf",
  "taranmis-pdf-ocr",
  "form-doldur",
  "ustveri-temizle",
  "pdf-qr-ekle",
  "yazi-editoru",
  "pdf-birlestir-icindekiler",
  "sayfa-duzeni",
  "udf-to-pdf",
  "pdf-to-udf",
  "word-to-udf",
  "udf-to-word",
  "udf-viewer",
  "image-to-udf",
  "txt-to-pdf",
  "markdown-to-pdf",
  "rtf-to-pdf",
  "odt-to-pdf",
  "epub-to-pdf",
  "pdf-to-epub",
  "pdf-to-markdown",
  "e-basvuru-uyumluluk",
  "dilekce-sablonlari",
  "kimlik-karti-tek-sayfa",
  "pdf-sesli-oku",
  "pdf-ust-alt-bilgi",
  "tiff-to-pdf",
  // Fotoğraf ve CV bilgisi tarayıcıdan çıkmaz: modeller cihazda (WASM) çalışır, CV tarayıcıda çizilir.
  "ai-fotograf-studyosu",
  "cv-olustur",
  // Yeni fotoğraf araçları (seo/photoTools.mjs): hepsi tarayıcıda çalışır.
  ...PHOTO_TOOL_SLUGS,
  // Video ve ses araçları (seo/videoTools.mjs): hepsi tarayıcıda çalışır.
  ...VIDEO_TOOL_SLUGS,
]);

/** Yapısal araçlar — pdf-lib ile tarayıcıda işlenir, sunucuya dosya gitmez. */
const ON_DEVICE_STRUCTURAL = [
  "merge",
  "split",
  "rotate-pdf",
  "delete-pages",
  "organize-pdf",
  "image-to-pdf",
] as const;

export const ON_DEVICE_TOOLS: ReadonlySet<string> = new Set([
  ...ON_DEVICE_SEO_TOOLS,
  ...ON_DEVICE_STRUCTURAL,
]);

export function isOnDeviceTool(id: string): boolean {
  return ON_DEVICE_TOOLS.has(id);
}
