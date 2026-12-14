/** Zincir testlerinin örnek dosyaları (testte üretilir, depoya ikili dosya girmez). */
import { PDFDocument, StandardFonts } from "pdf-lib";
import { zipSync, strToU8 } from "fflate";
import { deflateSync } from "node:zlib";
import type { Page } from "@playwright/test";
import { MEDIA } from "./media-samples";

function crc(buf: Buffer): number {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

export function png(w = 640, h = 800): Buffer {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * (w * 3 + 1) + 1 + x * 3;
      const ink = x > 80 && x < w - 80 && y > 100 && y < h - 100;
      raw[i] = ink ? 40 : 235;
      raw[i + 1] = ink ? (x * 255) / w : 235;
      raw[i + 2] = ink ? (y * 255) / h : 235;
    }
  const chunk = (type: string, data: Buffer) => {
    const head = Buffer.alloc(4);
    head.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const tail = Buffer.alloc(4);
    tail.writeUInt32BE(crc(body));
    return Buffer.concat([head, body, tail]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

export async function pdf(pages = 2): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pages; i++) {
    const page = doc.addPage([595, 842]);
    page.drawText(`Zincir sayfa ${i + 1}`, { x: 60, y: 760, size: 28, font });
    // Yapay zekâ araçları yeterli metin ister (az metinde OCR'a düşer): sayfayı gerçek cümlelerle doldur.
    for (let l = 0; l < 14; l++) page.drawText(`Bu satir ${l + 1}. ornek paragraftir; belge zincir denemesi icin hazirlandi ve secilebilir yazi icerir.`, { x: 60, y: 720 - l * 22, size: 11, font });
  }
  return Buffer.from(await doc.save());
}

const text = (s: string) => Buffer.from(s, "utf8");
const zip = (files: Record<string, string>) => Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)]))));

/** Gerçek (240x160) JPEG: JPG'ye özel araçlar (EXIF silme vb.) PNG baytlarını kabul etmez. */
const JPEG = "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";

/** İçinde gerçek görseller olan ZIP (PDF'ten görsele, görselleri çıkar gibi araçların çıktısı). */
export const imageZip = () => Buffer.from(zipSync({ "sayfa-1.png": new Uint8Array(png()), "sayfa-2.png": new Uint8Array(png()) }));

/** Gerçek (sıkıştırılmamış) TIFF: sharp ile üretilir. */
async function tiff(): Promise<Buffer> {
  const sharp = (await import("sharp")).default;
  return sharp({ create: { width: 96, height: 64, channels: 3, background: "#336699" } }).tiff({ compression: "none" }).toBuffer();
}

/** RAW dosyası: kameranın içine koyduğu büyük JPEG önizlemesi + başlık (araç yalnız bunu çıkarır). */
async function rawFile(): Promise<Buffer> {
  const sharp = (await import("sharp")).default;
  const jpeg = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#808080", noise: { type: "gaussian", mean: 128, sigma: 60 } } }).jpeg({ quality: 95 }).toBuffer();
  return Buffer.concat([Buffer.from("II*\0\x10\0\0\0CR\x02\0", "binary"), Buffer.alloc(64), jpeg, Buffer.alloc(16)]);
}

const ODT_MIME = "application/vnd.oasis.opendocument.text";
const odt = () =>
  Buffer.from(
    zipSync(
      {
        mimetype: [strToU8(ODT_MIME), { level: 0 }],
        "META-INF/manifest.xml": strToU8('<?xml version="1.0" encoding="UTF-8"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2"><manifest:file-entry manifest:full-path="/" manifest:media-type="' + ODT_MIME + '"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/></manifest:manifest>'),
        "content.xml": strToU8('<?xml version="1.0" encoding="UTF-8"?><office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" office:version="1.2"><office:body><office:text><text:h text:outline-level="1">Zincir belgesi</text:h><text:p>Bu bir deneme paragrafidir.</text:p><text:p>Ikinci paragraf.</text:p></office:text></office:body></office:document-content>'),
      },
    ),
  );
const epub = () =>
  Buffer.from(
    zipSync({
      mimetype: [strToU8("application/epub+zip"), { level: 0 }],
      "META-INF/container.xml": strToU8('<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'),
      "OEBPS/content.opf": strToU8('<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Zincir kitabi</dc:title><dc:identifier id="id">zincir-1</dc:identifier><dc:language>tr</dc:language></metadata><manifest><item id="c1" href="c1.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c1"/></spine></package>'),
      "OEBPS/c1.xhtml": strToU8('<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>Bolum</title></head><body><h1>Birinci bolum</h1><p>Bu bir deneme paragrafidir.</p></body></html>'),
    }),
  );

export async function sample(ext: string): Promise<Buffer> {
  if (ext === "tif" || ext === "tiff") return tiff();
  if (ext === "cr2") return rawFile();
  if (ext === "odt") return odt();
  if (ext === "epub") return epub();
  if (ext === "jpg" || ext === "jpeg") return Buffer.from(JPEG, "base64");
  if (ext === "pdf") return pdf();
  if (MEDIA[ext]) return Buffer.from(MEDIA[ext]!, "base64");
  if (["png", "jpg", "jpeg", "webp", "gif", "bmp", "heic", "svg", "avif"].includes(ext)) return png();
  if (ext === "docx")
    return zip({
      "[Content_Types].xml": '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>',
      "word/document.xml": '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Zincir</w:t></w:r></w:p></w:body></w:document>',
    });
  if (ext === "udf") return zip({ "content.xml": '<?xml version="1.0" encoding="UTF-8"?><template format_id="1.8"><content><![CDATA[Zincir]]></content><elements resolver="hvl-default"><paragraph><content startOffset="0" length="6"/></paragraph></elements></template>' });
  if (ext === "rtf") return text("{\\rtf1 Zincir}");
  return text("Zincir deneme metni: bu satir secilebilir yazi icerir ve sayfayi doldurur.\n".repeat(30));
}

export async function asMember(page: Page) {
  await page.addInitScript(() => localStorage.setItem("nb_session_hint", "1"));
  await page.route("**/api/auth/refresh", (r) =>
    r.fulfill({ json: { accessToken: "e2e", user: { id: "e2e", email: "e2e@example.com", name: "Deneme", firstName: "Deneme", lastName: "Kisi", plan: "BUSINESS", role: "ADMIN", preferredLanguage: "tr", emailVerified: true } } }),
  );
}

/** Uygulamanın kendi taşıma yolu çağrılır (sonuç ekranındaki düğmenin yaptığı). */
export async function carry(page: Page, slug: string, files: { name: string; type: string; b64: string }[]) {
  return page.evaluate(
    async ({ slug, files }) => {
      const nav = await import(/* @vite-ignore */ "/src/lib/chain/navigate.ts" as string);
      const list = files.map((f) => new File([Uint8Array.from(atob(f.b64), (c) => c.charCodeAt(0))], f.name, { type: f.type }));
      return nav.sendToTool(slug, list, -1) as Promise<boolean>;
    },
    { slug, files },
  );
}
