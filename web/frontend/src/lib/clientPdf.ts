/**
 * Tarayıcı-içi (client-side) PDF motoru — pdf-lib ile. Dosyalar SUNUCUYA HİÇ
 * GİTMEDEN cihazda işlenir: anında sonuç, %100 gizlilik, sıfır sunucu maliyeti,
 * çevrimdışı çalışır. Yapısal araçlar (birleştir, görsel→PDF, döndür, sayfa sil,
 * yeniden sırala) buradan koşar; dönüştürme/OCR/sıkıştırma gibi ağır işler
 * sunucuda kalır.
 *
 * NOT: pdf-lib şifre korumalı (encrypted) PDF'leri ÇÖZEMEZ. Şifreli dosyalar
 * için sunucu yoluna düşülür (çağıran taraf `PdfEncryptedError`'ı yakalar).
 */
import { PDFDocument, degrees, rgb, LineCapStyle } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { zipSync, strToU8 } from "fflate";
import { PdfEncryptedError } from "./clientPdfCore";
import { pageFrame, uprightPlacement } from "./pdfPageFrame";
import { donukCizim, gorunenBoyut } from "./pdfRotatedDraw";
import { exifAcisi } from "./exif";
import { PDF_SAVE_OPTIONS } from "./pdfSaveOptions";
import { birlesikYerImleriniAktar, yerImleriniAktar } from "./pdfOutlines";
import { erisilmeyenleriSil, sayfalariAktar } from "./pdfTemizKopya";
import type { SearchablePage, SignatureItem, AnnotationItem } from "./clientPdfCore";

// Geriye-uyum: `./clientPdf`'ten doğrudan import eden çağıranlar (SearchablePdfTool,
// testler, summaryPdf) bu hafif sembolleri buradan almaya devam edebilsin.
export { PdfEncryptedError, pdfBytesToBlob, zipBytesToBlob } from "./clientPdfCore";
export type {
  SearchableWord,
  SearchablePage,
  SignatureItem,
  AnnotationItem,
} from "./clientPdfCore";

async function loadPdf(bytes: ArrayBuffer | Uint8Array): Promise<PDFDocument> {
  try {
    // ignoreEncryption: false → şifreliyse hata fırlatır (sunucuya düşmek için).
    return await PDFDocument.load(bytes, { ignoreEncryption: false });
  } catch (e) {
    const msg = e instanceof Error ? e.message.toLowerCase() : "";
    if (msg.includes("encrypt")) throw new PdfEncryptedError();
    throw e;
  }
}

/** Birden fazla PDF'i tek belgede birleştirir. Sayfalar `files` sırasına göre eklenir. */
/**
 * Çıktının künyesine ürünün adını yazar.
 *
 * NEDEN: Varsayılan hâlde üretici alanında kullandığımız açık kaynak
 * kütüphanenin adı ("pdf-lib") yazıyordu. Çıktının künyesine bakan kurumsal
 * kullanıcı orada bir kütüphane adı görüyor, ürünün adını hiç görmüyordu —
 * hem amatör duruyor hem de karşı tarafa ulaşan her dosyadaki ücretsiz tanıtım
 * kanalı boşa gidiyordu. Belgenin özgün başlığı varsa korunur.
 */
function markaKunyesi(doc: PDFDocument, ozgunBaslik?: string): void {
  try {
    doc.setProducer("PDF Platform (pdfplatform.app)");
    doc.setCreator("PDF Platform (pdfplatform.app)");
    const baslik = (ozgunBaslik ?? "").trim();
    if (baslik) doc.setTitle(baslik);
    doc.setModificationDate(new Date());
  } catch {
    // Künye yazılamazsa çıktı yine geçerlidir; işlemi bozmaya değmez.
  }
}

export async function mergePdfs(
  files: Array<ArrayBuffer | Uint8Array>,
): Promise<Uint8Array> {
  if (files.length === 0) throw new Error("No files to merge.");
  const out = await PDFDocument.create();
  const kaynaklar: PDFDocument[] = [];
  for (const bytes of files) {
    const src = await loadPdf(bytes);
    await sayfalariAktar(src, out, src.getPageIndices());
    kaynaklar.push(src);
  }
  birlesikYerImleriniAktar(kaynaklar, out);
  markaKunyesi(out);
  await erisilmeyenleriSil(out);
  return out.save(PDF_SAVE_OPTIONS);
}

type ImageInput = {
  bytes: ArrayBuffer | Uint8Array;
  mime: string;
  /** Kaynağın çözünürlüğü (inç başına nokta); verilirse "original" sayfa, gerçek kâğıt ölçüsünde olur. */
  dpi?: number;
};

/** A4 (nokta cinsinden). Çalışma kâğıdı çıktısının varsayılan sayfası. */
const A4 = { w: 595.28, h: 841.89 };

export type SheetOptions = {
  /** Sütun sayısı: 1 (geniş içerik) veya 2 (soru/küçük kesit). */
  columns?: 1 | 2;
  /** Sayfa kenar boşluğu (nokta). */
  margin?: number;
  /** Kesitler arası dikey boşluk (nokta). */
  gap?: number;
};

/**
 * Görselleri A4 sayfalara SIRAYLA DİZER — her görsele ayrı sayfa açmaz.
 *
 * Kesit aracının asıl çıktısı budur: bir kitapçıktan alınan 12 soru, 12 ayrı
 * sayfa değil; sırayla dizilmiş, yazdırılabilir 2-3 sayfalık bir çalışma
 * kâğıdı olur.
 *
 * İki sütunda yerleşim SATIR SATIR ilerler (1 sol, 2 sağ, 3 alt sola…) —
 * sütunu baştan sona doldurup diğerine geçmez; kullanıcı iki sütun dediğinde
 * gördüğü şey yan yana iki kesittir. Satırın yüksekliği o satırdaki en uzun
 * kesit kadardır; sayfaya sığmayan satır bir sonraki sayfaya iner.
 */
export async function imagesToSheets(
  images: ImageInput[],
  options: SheetOptions = {},
): Promise<Uint8Array> {
  if (images.length === 0) throw new Error("No images.");
  const columns = options.columns === 2 ? 2 : 1;
  const margin = options.margin ?? 36;
  const gap = options.gap ?? 18;

  const out = await PDFDocument.create();
  const colWidth = (A4.w - margin * 2 - (columns - 1) * gap) / columns;
  const contentHeight = A4.h - margin * 2;

  // Önce hepsini göm ve yerleşim ölçülerini hesapla.
  const items: Array<{ img: Awaited<ReturnType<typeof out.embedPng>>; w: number; h: number }> = [];
  for (const img of images) {
    const isPng = img.mime.includes("png");
    const embedded = isPng ? await out.embedPng(img.bytes) : await out.embedJpg(img.bytes);
    let scale = Math.min(1, colWidth / embedded.width);
    if (embedded.height * scale > contentHeight) scale = contentHeight / embedded.height;
    items.push({ img: embedded, w: embedded.width * scale, h: embedded.height * scale });
  }

  let page = out.addPage([A4.w, A4.h]);
  let cursorY = A4.h - margin;

  for (let i = 0; i < items.length; i += columns) {
    const row = items.slice(i, i + columns);
    const rowHeight = Math.max(...row.map((it) => it.h));
    // Satır bu sayfaya sığmıyorsa yeni sayfa (sayfanın başındaysak zaten sığar).
    if (cursorY - rowHeight < margin && cursorY < A4.h - margin) {
      page = out.addPage([A4.w, A4.h]);
      cursorY = A4.h - margin;
    }
    row.forEach((it, col) => {
      // Hücre içinde yatayda ortala, dikeyde satırın üstüne hizala.
      const cellX = margin + col * (colWidth + gap);
      page.drawImage(it.img, {
        x: cellX + (colWidth - it.w) / 2,
        y: cursorY - it.h,
        width: it.w,
        height: it.h,
      });
    });
    cursorY -= rowHeight + gap;
  }

  markaKunyesi(out);
  return out.save(PDF_SAVE_OPTIONS);
}

/** Görselden PDF'te sayfa ölçüsü: A4'e sığdır (varsayılan) ya da görselin kendi ölçüsü. */
export type ImagePageSize = "a4" | "original";

/** A4 — punto cinsinden (1 punto = 1/72 inç). */
const A4_PT = { w: 595.28, h: 841.89 };

/**
 * Görselleri (JPG/PNG) tek PDF'e çevirir.
 *
 * VARSAYILAN A4: Eskiden sayfa, görselin PİKSEL ölçüsü kadar yapılıyordu;
 * 1600x1200 piksellik sıradan bir fotoğraf 56x42 cm'lik bir sayfa üretiyordu ve
 * yazdırmaya kalkan kullanıcı sürprizle karşılaşıyordu. Artık görsel, yönü
 * korunarak A4'e sığdırılır; "görselle aynı" isteyen kullanıcı için eski
 * davranış seçenek olarak durur.
 */
export async function imagesToPdf(
  images: ImageInput[],
  pageSize: ImagePageSize = "a4",
): Promise<Uint8Array> {
  if (images.length === 0) throw new Error("No images.");
  const out = await PDFDocument.create();
  for (const img of images) {
    const isPng = img.mime.includes("png");
    const embedded = isPng
      ? await out.embedPng(img.bytes)
      : await out.embedJpg(img.bytes);

    // Telefon fotoğrafı yan kaydedilip "çevirerek göster" notu (EXIF) taşır; PDF bu notu okumaz.
    const aci = isPng ? 0 : exifAcisi(img.bytes);
    const gorunen = gorunenBoyut(embedded.width, embedded.height, aci);

    if (pageSize === "original") {
      // Çözünürlük biliniyorsa (taranmış TIFF) sayfa gerçek kâğıt ölçüsünde olur: 300 dpi'lik A4 tarama
      // 2480x3508 punto (87x124 cm) değil, 595x842 punto (A4) çıkar. Bilinmiyorsa piksel = punto.
      const k = img.dpi ? 72 / img.dpi : 1;
      const w = gorunen.en * k;
      const h = gorunen.boy * k;
      const page = out.addPage([w, h]);
      page.drawImage(embedded, donukCizim({ x: 0, y: 0, width: w, height: h }, aci));
      continue;
    }

    // Yatay görsel yatay A4'e, dikey görsel dikey A4'e gider.
    const yatay = gorunen.en > gorunen.boy;
    const sayfaW = yatay ? A4_PT.h : A4_PT.w;
    const sayfaH = yatay ? A4_PT.w : A4_PT.h;
    const page = out.addPage([sayfaW, sayfaH]);

    // Oran korunur, kenarlarda ince bir boşluk bırakılır.
    const bosluk = 18;
    const olcek = Math.min(
      (sayfaW - bosluk * 2) / gorunen.en,
      (sayfaH - bosluk * 2) / gorunen.boy,
    );
    const w = gorunen.en * olcek;
    const h = gorunen.boy * olcek;
    page.drawImage(embedded, donukCizim({ x: (sayfaW - w) / 2, y: (sayfaH - h) / 2, width: w, height: h }, aci));
  }
  markaKunyesi(out);
  return out.save(PDF_SAVE_OPTIONS);
}

/**
 * Görselleri, üzerine GÖRÜNMEZ metin katmanı (OCR) gömülü ARANABİLİR PDF'e çevirir.
 * Görsel göze aynı görünür; arkasındaki metin seçilebilir/aranabilir olur (Ctrl+F,
 * kopyala, ekran okuyucu). Türkçe için Unicode font (`fontBytes`, ör. Roboto)
 * fontkit ile gömülür. Her şey cihazda; dosya sunucuya gitmez.
 */
export async function imagesToSearchablePdf(
  pages: SearchablePage[],
  fontBytes: ArrayBuffer | Uint8Array,
): Promise<Uint8Array> {
  if (pages.length === 0) throw new Error("No pages.");
  const out = await PDFDocument.create();
  out.registerFontkit(fontkit);
  const font = await out.embedFont(fontBytes, { subset: true });
  for (const pg of pages) {
    const isPng = pg.mime.includes("png");
    const img = isPng ? await out.embedPng(pg.bytes) : await out.embedJpg(pg.bytes);
    // Sayfa piksel değil punto boyutunda olmalı: aksi halde 2x ölçekle çizilmiş bir A4
    // sayfa (1190x1684) iki kat büyük, 300 dpi tarama (2480x3508) dört kat büyük çıkar.
    // En uzun kenar A4'e sığacak kadar küçültülür; küçük görsellere dokunulmaz.
    const k = Math.min(1, A4_PT.h / Math.max(img.width, img.height));
    const pageW = img.width * k;
    const pageH = img.height * k;
    const page = out.addPage([pageW, pageH]);
    page.drawImage(img, { x: 0, y: 0, width: pageW, height: pageH });
    for (const w of pg.words) {
      const h = Math.max(1, w.y1 - w.y0) * k;
      const size = h * 0.8;
      try {
        // opacity 0 → görünmez ama seçilebilir/aranabilir. pdf-lib origin sol-alt.
        page.drawText(w.text, {
          x: w.x0 * k,
          y: pageH - w.y1 * k + h * 0.15,
          size,
          font,
          color: rgb(0, 0, 0),
          opacity: 0,
        });
      } catch {
        /* fontta olmayan karakter → o kelimeyi atla, PDF bozulmasın */
      }
    }
  }
  markaKunyesi(out);
  return out.save(PDF_SAVE_OPTIONS);
}

/**
 * İmza (ve metin) görsellerini PDF'e GÖMER — cihazda, düzleştirilmiş çıktı.
 * Aynı görsel birden çok yerde kullanılıyorsa bir kez embed edilir (boyut).
 */
export async function applySignatures(
  pdfBytes: ArrayBuffer | Uint8Array,
  items: SignatureItem[],
): Promise<Uint8Array> {
  const doc = await loadPdf(pdfBytes);
  const pages = doc.getPages();
  const embedCache = new Map<Uint8Array, Awaited<ReturnType<typeof doc.embedPng>>>();
  for (const it of items) {
    const page = pages[it.page];
    if (!page) continue;
    let img = embedCache.get(it.pngBytes);
    if (!img) {
      img = await doc.embedPng(it.pngBytes);
      embedCache.set(it.pngBytes, img);
    }
    const fr = pageFrame(page);
    const w = it.wNorm * fr.visW;
    const h = it.aspect > 0 ? w / it.aspect : w;
    const op = it.opacity ?? 1;
    const pl = uprightPlacement(fr, it.xNorm * fr.visW, it.yNorm * fr.visH, w, h, it.rotationDeg ?? 0);
    page.drawImage(img, {
      x: pl.x,
      y: pl.y,
      width: w,
      height: h,
      opacity: op,
      ...(Math.abs(pl.angleDeg) > 1e-9 ? { rotate: degrees(pl.angleDeg) } : {}),
    });
  }
  markaKunyesi(doc);
  return doc.save(PDF_SAVE_OPTIONS);
}

/**
 * Yorumlama öğelerini PDF'e GÖMER — cihazda, düzleştirilmiş çıktı. Vurgu, kutu,
 * serbest çizim, ok/çizgi ve metin/not tek geçişte işlenir.
 */
export async function applyAnnotations(
  pdfBytes: ArrayBuffer | Uint8Array,
  items: AnnotationItem[],
): Promise<Uint8Array> {
  const doc = await loadPdf(pdfBytes);
  const pages = doc.getPages();
  const imgCache = new Map<Uint8Array, Awaited<ReturnType<typeof doc.embedPng>>>();
  for (const it of items) {
    const page = pages[it.page];
    if (!page) continue;
    // Koordinatlar okuyucuda GÖRÜNEN alana oranlıdır (sayfa döndürülmüş/kırpılmış olabilir).
    const fr = pageFrame(page);
    const pw = fr.visW;
    const ph = fr.visH;
    const pt = (xn: number, yn: number) => fr.toPdf(xn * pw, yn * ph);
    const col = "color" in it ? rgb(it.color[0], it.color[1], it.color[2]) : rgb(0, 0, 0);
    if (it.type === "highlight" || it.type === "rect") {
      // Dönmüş sayfada eksen eşleşmesi değişir: iki karşı köşeyi eşleyip dikdörtgeni yeniden kur.
      const p1 = pt(it.xNorm, it.yNorm);
      const p2 = pt(it.xNorm + it.wNorm, it.yNorm + it.hNorm);
      const x = Math.min(p1.x, p2.x);
      const y = Math.min(p1.y, p2.y);
      const w = Math.abs(p2.x - p1.x);
      const h = Math.abs(p2.y - p1.y);
      if (it.type === "highlight") {
        page.drawRectangle({ x, y, width: w, height: h, color: col, opacity: 0.35 });
      } else {
        page.drawRectangle({
          x,
          y,
          width: w,
          height: h,
          borderColor: col,
          borderWidth: it.borderWidth ?? 2,
          opacity: 0,
          borderOpacity: 1,
        });
      }
    } else if (it.type === "pen") {
      const pts = it.pointsNorm;
      for (let i = 1; i < pts.length; i++) {
        page.drawLine({
          start: pt(pts[i - 1][0], pts[i - 1][1]),
          end: pt(pts[i][0], pts[i][1]),
          thickness: it.thickness,
          color: col,
          lineCap: LineCapStyle.Round,
          opacity: it.opacity ?? 1,
        });
      }
    } else if (it.type === "line") {
      const start = pt(it.x1Norm, it.y1Norm);
      const end = pt(it.x2Norm, it.y2Norm);
      page.drawLine({ start, end, thickness: it.thickness, color: col, lineCap: LineCapStyle.Round });
      if (it.arrow) {
        const ang = Math.atan2(end.y - start.y, end.x - start.x);
        const head = Math.max(8, it.thickness * 4);
        const spread = Math.PI / 7;
        for (const s of [ang + Math.PI - spread, ang + Math.PI + spread]) {
          page.drawLine({
            start: end,
            end: { x: end.x + head * Math.cos(s), y: end.y + head * Math.sin(s) },
            thickness: it.thickness,
            color: col,
            lineCap: LineCapStyle.Round,
          });
        }
      }
    } else if (it.type === "image") {
      let img = imgCache.get(it.pngBytes);
      if (!img) {
        img = await doc.embedPng(it.pngBytes);
        imgCache.set(it.pngBytes, img);
      }
      const w = it.wNorm * pw;
      const h = it.aspect > 0 ? w / it.aspect : w;
      const pl = uprightPlacement(fr, it.xNorm * pw, it.yNorm * ph, w, h);
      page.drawImage(img, {
        x: pl.x,
        y: pl.y,
        width: w,
        height: h,
        ...(fr.rot ? { rotate: degrees(pl.angleDeg) } : {}),
      });
    }
  }
  markaKunyesi(doc);
  return doc.save(PDF_SAVE_OPTIONS);
}

/** Sayfaları döndürür. `rotations`: sayfa index → derece (0/90/180/270). */
export async function rotatePdf(
  bytes: ArrayBuffer | Uint8Array,
  rotations: Record<number, number>,
): Promise<Uint8Array> {
  const doc = await loadPdf(bytes);
  const pages = doc.getPages();
  for (const [idxStr, deg] of Object.entries(rotations)) {
    const i = Number(idxStr);
    if (pages[i] && deg % 360 !== 0) {
      const current = pages[i]!.getRotation().angle;
      pages[i]!.setRotation(degrees((current + deg) % 360));
    }
  }
  markaKunyesi(doc);
  return doc.save(PDF_SAVE_OPTIONS);
}

/** Belirtilen (0-tabanlı) sayfaları siler. */
export async function deletePages(
  bytes: ArrayBuffer | Uint8Array,
  pagesToDelete: number[],
): Promise<Uint8Array> {
  const doc = await loadPdf(bytes);
  const silinecek = new Set(pagesToDelete.filter((i) => i >= 0 && i < doc.getPageCount()));
  const kalan = Array.from({ length: doc.getPageCount() }, (_, i) => i).filter(
    (i) => !silinecek.has(i),
  );
  if (kalan.length === 0) throw new Error("All pages would be deleted.");

  // SAYFA SİLMEK DOSYAYI GERÇEKTEN KÜÇÜLTMELİ.
  //
  // Sayfayı belgeden çıkarmak, o sayfanın yazı tiplerini ve görsellerini dosyanın
  // içinde bırakıyordu: ölçümde 30 sayfalık 1.158 KB'lık bir belgeden 5 sayfa
  // silince çıktı 1.162 KB, yani DAHA BÜYÜK oluyordu. Kullanıcı haklı olarak
  // "sildim ama küçülmedi" diyordu. Kalan sayfaları yeni bir belgeye kopyalamak,
  // yalnızca gerçekten kullanılan kaynakları taşır.
  const out = await PDFDocument.create();
  await sayfalariAktar(doc, out, kalan);
  yerImleriniAktar(doc, out, kalan);
  markaKunyesi(out);
  await erisilmeyenleriSil(out);
  return out.save(PDF_SAVE_OPTIONS);
}

/** Sayfaları yeni sıraya göre yeniden dizer. `order`: yeni sırada eski index'ler. */
export async function reorderPages(
  bytes: ArrayBuffer | Uint8Array,
  order: number[],
): Promise<Uint8Array> {
  const src = await loadPdf(bytes);
  const out = await PDFDocument.create();
  await sayfalariAktar(src, out, order);
  yerImleriniAktar(src, out, order);
  markaKunyesi(out);
  await erisilmeyenleriSil(out);
  return out.save(PDF_SAVE_OPTIONS);
}

/** PDF sayfa sayısı (şifreliyse `PdfEncryptedError` fırlatır). Görsel seçici
 * modalı `maxPage`'i önceden ister. */
export async function getPdfPageCount(
  bytes: ArrayBuffer | Uint8Array,
): Promise<number> {
  const doc = await loadPdf(bytes);
  return doc.getPageCount();
}

/** AYIR — her seçili sayfayı AYRI PDF yapıp tek ZIP'e toplar. `pages0`: 0-tabanlı
 * sayfa index'leri. (Tek-PDF "single" modu için `reorderPages` kullanılır.) */
export async function splitPagesToZip(
  bytes: ArrayBuffer | Uint8Array,
  pages0: number[],
  baseName = "sayfa",
): Promise<Uint8Array> {
  const src = await loadPdf(bytes);
  const files: Record<string, Uint8Array> = {};
  for (const i of pages0) {
    const out = await PDFDocument.create();
    await sayfalariAktar(src, out, [i]);
    yerImleriniAktar(src, out, [i]);
    markaKunyesi(out);
    await erisilmeyenleriSil(out);
    files[`${baseName}_${i + 1}.pdf`] = await out.save(PDF_SAVE_OPTIONS);
  }
  return zipSync(files);
}

/** Kaynaktaki [ilk, son] (0 tabanlı, dahil) sayfa aralığını yeni bir PDF olarak kaydeder. */
async function aralikKaydet(src: PDFDocument, ilk: number, son: number): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  const idx = Array.from({ length: son - ilk + 1 }, (_, k) => ilk + k);
  await sayfalariAktar(src, out, idx);
  yerImleriniAktar(src, out, idx);
  markaKunyesi(out);
  await erisilmeyenleriSil(out);
  return out.save(PDF_SAVE_OPTIONS);
}

/** En çok bu kadar dosya üretilir (kötüye kullanım ve bellek sınırı). */
const MAKS_PARCA = 300;

/**
 * Her `n` sayfada bir dosya (ZIP). Belge zaten tek parçaysa "single-part" hatası fırlatır.
 * Kalan sayfalar son dosyaya girer.
 */
export async function splitEveryNToZip(
  bytes: ArrayBuffer | Uint8Array,
  n: number,
  baseName = "parca",
): Promise<Uint8Array> {
  const src = await loadPdf(bytes);
  const toplam = src.getPageCount();
  const k = Math.max(1, Math.floor(n));
  if (Math.ceil(toplam / k) <= 1) throw new Error("single-part");
  if (Math.ceil(toplam / k) > MAKS_PARCA) throw new Error("too-many");
  const files: Record<string, Uint8Array> = {};
  for (let a = 0; a < toplam; a += k) {
    const b = Math.min(toplam - 1, a + k - 1);
    files[`${baseName}_${a + 1}-${b + 1}.pdf`] = await aralikKaydet(src, a, b);
  }
  return zipSync(files);
}

/**
 * Boyuta göre bölme (ZIP): her parça `maxBytes`'ı aşmaz; boyut, kaydedilen gerçek dosyadan ölçülür.
 * Tek başına sınırı aşan sayfa kendi dosyasına konur ve ZIP'e bir uyarı notu eklenir.
 */
export async function splitBySizeToZip(
  bytes: ArrayBuffer | Uint8Array,
  maxBytes: number,
  baseName = "parca",
): Promise<Uint8Array> {
  if (!(maxBytes >= 20 * 1024)) throw new Error("limit-small");
  const src = await loadPdf(bytes);
  const toplam = src.getPageCount();
  const files: Record<string, Uint8Array> = {};
  const asan: number[] = [];
  let parcaSayisi = 0;
  let a = 0;
  while (a < toplam) {
    const ilk = await aralikKaydet(src, a, a);
    if (ilk.byteLength > maxBytes) {
      asan.push(a + 1);
      files[`${baseName}_${a + 1}.pdf`] = ilk;
      a += 1;
    } else {
      // Üstel büyüt, sonra ikili arama: sınırı aşmayan en uzun aralık.
      let iyi = a;
      let iyiBayt = ilk;
      let adim = 1;
      while (iyi + adim < toplam) {
        const dene = await aralikKaydet(src, a, iyi + adim);
        if (dene.byteLength <= maxBytes) {
          iyi += adim;
          iyiBayt = dene;
          adim *= 2;
        } else break;
      }
      let alt = iyi;
      let ust = Math.min(toplam - 1, iyi + adim);
      while (alt < ust) {
        const orta = Math.ceil((alt + ust + 1) / 2);
        const dene = await aralikKaydet(src, a, orta);
        if (dene.byteLength <= maxBytes) {
          alt = orta;
          iyiBayt = dene;
        } else {
          ust = orta - 1;
        }
      }
      files[`${baseName}_${a + 1}-${alt + 1}.pdf`] = iyiBayt;
      a = alt + 1;
    }
    parcaSayisi += 1;
    if (parcaSayisi > MAKS_PARCA) throw new Error("too-many");
  }
  if (Object.keys(files).length <= 1 && asan.length === 0) throw new Error("single-part");
  if (asan.length > 0) {
    files["UYARI - sinir asan sayfalar.txt"] = strToU8(
      `Aşağıdaki sayfalar tek başına ${(maxBytes / (1024 * 1024)).toFixed(2)} MB sınırını aştığı için kendi dosyalarına konuldu ` +
        `(dosya boyutu sınırdan büyüktür):\n\n${asan.map((n) => `- Sayfa ${n}`).join("\n")}\n\n` +
        "Bu sayfaları küçültmek için PDF Sıkıştır aracını kullanabilirsiniz.\n",
    );
  }
  return zipSync(files);
}

/** Kırpma dikdörtgeni — sayfaya ORANLI (0..1), ÜST-tabanlı sol-üst köşe (diğer
 * araçlarla tutarlı). */
export type CropRect = { xNorm: number; yNorm: number; wNorm: number; hNorm: number };

/** Tek bir sayfanın CropBox'ını oranlı dikdörtgene göre ayarlar (üst-tabanlı → alt-sol). */
function setPageCrop(page: ReturnType<PDFDocument["getPage"]>, crop: CropRect): void {
  const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
  const xN = clamp01(crop.xNorm);
  const yN = clamp01(crop.yNorm);
  const wN = clamp01(crop.wNorm);
  const hN = clamp01(crop.hNorm);
  if (wN <= 0.001 || hN <= 0.001) throw new Error("Crop area is empty.");
  // Dikdörtgen okuyucuda GÖRÜNEN alana oranlıdır (sayfa döndürülmüş/önceden kırpılmış olabilir).
  const fr = pageFrame(page);
  const p1 = fr.toPdf(xN * fr.visW, yN * fr.visH);
  const p2 = fr.toPdf((xN + wN) * fr.visW, (yN + hN) * fr.visH);
  page.setCropBox(Math.min(p1.x, p2.x), Math.min(p1.y, p2.y), Math.abs(p2.x - p1.x), Math.abs(p2.y - p1.y));
}

/** KIRP — sayfaların görünür alanını (CropBox) daraltır. İçerik SİLİNMEZ (standart,
 * geri alınabilir PDF kırpması).
 * - `crop` tek bir CropRect ise: `pages`'teki sayfalara (boşsa TÜMÜNE) aynı kırpma.
 * - `crop` bir harita ise ({sayfaIndex: CropRect}): HER sayfaya KENDİ dikdörtgeni;
 *   haritada olmayan sayfalar dokunulmadan (tam) kalır. */
export async function cropPdf(
  bytes: ArrayBuffer | Uint8Array,
  crop: CropRect | Record<number, CropRect>,
  pages?: number[],
): Promise<Uint8Array> {
  const doc = await loadPdf(bytes);
  const all = doc.getPages();
  if ("xNorm" in crop) {
    const targets = pages && pages.length ? pages : all.map((_, i) => i);
    for (const i of targets) {
      const page = all[i];
      if (page) setPageCrop(page, crop);
    }
  } else {
    for (const [k, rect] of Object.entries(crop)) {
      const page = all[Number(k)];
      if (page) setPageCrop(page, rect);
    }
  }
  markaKunyesi(doc);
  return doc.save(PDF_SAVE_OPTIONS);
}
