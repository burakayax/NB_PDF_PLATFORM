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
  for (let i = 0; i < pages; i++) doc.addPage([595, 842]).drawText(`Zincir sayfa ${i + 1}`, { x: 60, y: 760, size: 28, font });
  return Buffer.from(await doc.save());
}

const text = (s: string) => Buffer.from(s, "utf8");
const zip = (files: Record<string, string>) => Buffer.from(zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)]))));

export async function sample(ext: string): Promise<Buffer> {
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
