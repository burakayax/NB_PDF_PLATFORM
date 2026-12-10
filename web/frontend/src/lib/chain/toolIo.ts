/**
 * ARAÇ GİRDİ / ÇIKTI TABLOSU — zincirleme işlemin tek kaynağı.
 *
 * Her araç burada TEK TEK yazılıdır: hangi dosyayı alır (`in`), birden çok dosya alır mı (`multi`),
 * ne üretir (`out`). Yeni araç eklenince buraya da eklenmezse `chainToolIo.test.ts` kırılır.
 * `in: []` = araç dosya almaz; `out: []` = araç dosya üretmez.
 */
export type ToolIo = { in: readonly string[]; multi: boolean; out: readonly string[] };

const PDF = ["pdf"] as const;
const JPGPNG = ["jpg", "jpeg", "png"] as const;
const WEB = ["jpg", "jpeg", "png", "webp"] as const;
/** Fotoğraf araçlarının ortak kabul listesi (PhotoToolShell IMG_ACCEPT). */
const PHOTO = [...WEB, "gif", "bmp", "heic", "heif"] as const;
const ALL_IMAGES = [...PHOTO, "tif", "tiff", "svg", "avif", "ico"] as const;
const RAW = ["cr2", "cr3", "crw", "nef", "nrw", "arw", "srf", "sr2", "dng", "orf", "rw2", "raf", "pef", "srw", "3fr", "erf", "mrw"] as const;
/** "Her dosya" kabul eden araç (toplu ad değiştirme). */
export const ANY = "*";

const t = (input: readonly string[], out: readonly string[], multi = false): ToolIo => ({ in: input, out, multi });
const pdfPdf = t(PDF, PDF);
const photo = (out: readonly string[] = WEB, multi = false) => t(PHOTO, out, multi);

export const TOOL_IO: Record<string, ToolIo> = {
  // Yapay zekâ
  "pdf-ozetle": t(PDF, ["txt", "pdf", "docx"]),
  "pdf-sohbet": t(PDF, ["txt", "pdf"]),
  "pdf-ceviri": t(PDF, ["pdf", "docx", "txt"]),
  "pdf-sinav-olustur": t(PDF, ["pdf", "docx"]),
  "pdf-karsilastir": t(PDF, ["pdf", "txt"]),
  "sozlesme-denetci": t(PDF, PDF),
  "ai-fotograf-studyosu": t(PHOTO, WEB),
  "pdf-veri-cikar": t(PDF, ["xlsx", "csv", "json"]),
  "ai-toplu-islem": t(PDF, ["csv", "xlsx", "zip"], true),
  "taranmis-pdf-ocr": t([...PDF, ...WEB], ["pdf", "txt"]),
  "aranabilir-pdf": t([...PDF, ...WEB], ["pdf", "txt"]),
  "hassas-veri-gizle": t(PDF, PDF),
  // PDF düzenleme
  "pdf-duzenle": pdfPdf,
  // Yazı editörü boş belgeyle açılır; resim yalnız editörün içinden eklenir (araca dosyayla girilmez).
  "yazi-editoru": t([], ["pdf", "docx"]),
  "cv-olustur": t([...PDF, ...WEB], PDF),
  "pdf-imzala": pdfPdf,
  "pdf-yorumla": pdfPdf,
  merge: t(PDF, PDF, true),
  split: t(PDF, ["pdf", "zip"]),
  "organize-pdf": pdfPdf,
  "delete-pages": pdfPdf,
  "rotate-pdf": pdfPdf,
  "pdf-kesit-al": t(PDF, ["png", "jpg", "pdf", "zip"]),
  compress: pdfPdf,
  "extract-images": t(PDF, ["zip", "png", "jpg"]),
  "page-numbers": pdfPdf,
  watermark: pdfPdf,
  "imza-iste": pdfPdf,
  "pdf-ust-alt-bilgi": pdfPdf,
  "pdf-sesli-oku": t(PDF, []),
  "sayfa-duzeni": t(PDF, PDF, true),
  "pdf-to-pdfa": pdfPdf,
  "pdf-qr-ekle": pdfPdf,
  "pdf-birlestir-icindekiler": t(PDF, PDF, true),
  "ustveri-temizle": pdfPdf,
  "form-doldur": pdfPdf,
  "grayscale-pdf": pdfPdf,
  "resize-pdf": pdfPdf,
  "flip-pdf": pdfPdf,
  "pdf-yatay-yap": pdfPdf,
  "pdf-tablo-buyut": pdfPdf,
  "alternate-mix-pdf": t(PDF, PDF, true),
  "deskew-pdf": pdfPdf,
  "flatten-pdf": pdfPdf,
  "repair-pdf": pdfPdf,
  encrypt: pdfPdf,
  "unlock-pdf": pdfPdf,
  // Dönüştürme
  "pdf-to-word": t(PDF, ["docx"]),
  "word-to-pdf": t(["doc", "docx", "docm", "dotx", "dotm", "odt", "rtf"], PDF),
  "pdf-to-excel": t(PDF, ["xlsx"]),
  "excel-to-pdf": t(["xlsx", "xls", "xlsm", "xlsb", "xltx", "xltm", "ods", "csv"], PDF),
  "pdf-to-ppt": t(PDF, ["pptx"]),
  "ppt-to-pdf": t(["ppt", "pptx", "pptm", "potx", "potm", "odp"], PDF),
  "pdf-to-image": t(PDF, ["zip", "png", "jpg"]),
  "image-to-pdf": t(WEB, PDF, true),
  "belge-tara": t(WEB, ["pdf", "jpg", "png", "zip"], true),
  "html-to-pdf": t([], PDF),
  "pdf-to-text": t(PDF, ["txt"]),
  "txt-to-pdf": t(["txt", "text", "log"], PDF),
  "markdown-to-pdf": t(["md", "markdown", "txt"], PDF),
  "rtf-to-pdf": t(["rtf"], PDF),
  "odt-to-pdf": t(["odt"], PDF),
  "epub-to-pdf": t(["epub"], PDF),
  "pdf-to-epub": t(PDF, ["epub"]),
  "pdf-to-markdown": t(PDF, ["md"]),
  "tiff-to-pdf": t(["tif", "tiff"], PDF),
  "udf-to-pdf": t(["udf"], PDF),
  "pdf-to-udf": t(PDF, ["udf"]),
  "word-to-udf": t(["docx"], ["udf"]),
  "udf-to-word": t(["udf"], ["docx"]),
  "udf-viewer": t(["udf"], ["pdf"]),
  "image-to-udf": t([...WEB, "gif", "bmp", "tif", "tiff"], ["udf"], true),
  "e-basvuru-uyumluluk": pdfPdf,
  "dilekce-sablonlari": t([], ["pdf", "docx", "udf"]),
  "kimlik-karti-tek-sayfa": t(PHOTO, PDF),
  // Fotoğraf
  "gorsel-sikistir": t(WEB, ["jpg", "png", "webp", "zip"], true),
  "gorsel-boyutlandir": t(WEB, WEB),
  "basvuru-fotografi-hazirla": t(PHOTO, ["jpg", "png"]),
  "resim-donusturucu": t(ALL_IMAGES, ["jpg", "png", "webp", "avif", "gif", "bmp", "tiff", "pdf", "ico", "zip"], true),
  "resim-buyutme": photo(),
  "toplu-resim-boyutlandirma": t([...WEB, "svg", "heic", "heif"], [...WEB, "zip"], true),
  "fotograf-kirpma": photo(),
  "fotograf-dondurme": photo(),
  "online-fotograf-duzenleme": photo(),
  "resme-yazi-ekleme": photo(),
  "resme-cerceve-ekleme": photo(),
  "resme-filigran-ekleme": t([...WEB, "svg", "heic", "heif"], [...WEB, "zip"], true),
  "exif-silme": photo([...WEB, "zip"], true),
  "fotograf-bulaniklastirma": photo(),
  "fotografa-telif-hakki-ekleme": photo([...WEB, "zip"], true),
  "exif-goruntuleyici": t(JPGPNG, ["jpg", "png"]),
  "youtube-kucuk-resim-yapma": photo(["jpg", "png"]),
  "fotograf-kolaji-yapma": photo(["jpg", "png"], true),
  "instagram-fotograf-bolme": photo(["zip"]),
  "fotografi-yuvarlak-yapma": photo(["png"]),
  "fotograftan-gif-yapma": photo(["gif"], true),
  "qr-kod-olusturma": t([], ["png", "svg"]),
  "toplu-dosya-adi-degistirme": t([ANY], ["zip"], true),
  "raw-jpg-cevirme": t(RAW, ["jpg", "zip"], true),
  "resimden-renk-bulma": photo(["png", "txt"]),
  "kontak-sayfasi": photo(["jpg", "png", "pdf"], true),
  "fotograf-baski-boyutu": photo(["jpg", "pdf", "zip"], true),
  "resim-dpi-degistirme": t(JPGPNG, ["jpg", "png", "zip"], true),
  "vesikalik-fotograf-baski-sayfasi": photo(["jpg", "pdf"]),
  "tasma-payi-verme": photo(["jpg", "png", "pdf"]),
  "kupa-baski-hazirlama": photo(["jpg", "png", "pdf"]),
  "magnet-baski-sayfasi": photo(["pdf", "jpg", "png"], true),
  "resim-baski-kalitesi-kontrol": photo(["txt"]),
  "urun-fotografi-hazirlama": photo([...WEB, "zip"], true),
  "seffaf-imza-yapma": photo(["png"]),
  "belge-fotografi-duzeltme": photo(["jpg", "png", "pdf"]),
  "fotograflari-birlestirme": photo(["jpg", "png"], true),
  "resimden-yaziya-cevir": photo(["txt", "docx"], true),
};

export function fileKind(name: string): string {
  const m = /\.([A-Za-z0-9]+)$/.exec(name.trim());
  return m ? m[1]!.toLowerCase() : "";
}

export function toolAccepts(slug: string, name: string): boolean {
  const io = TOOL_IO[slug];
  if (!io) return false;
  return io.in.includes(ANY) || io.in.includes(fileKind(name));
}
