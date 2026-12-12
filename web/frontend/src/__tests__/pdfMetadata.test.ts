import { describe, it, expect } from "vitest";
import { PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import { ustveriOku, ustveriTemizle, jpegUstveriSil, SifreliBelgeHatasi } from "../lib/pdfMetadata";

/**
 * PDF ÜSTVERİ TEMİZLEME.
 *
 * Korunan davranışlar: belge özelliklerinin GERÇEKTEN silinmesi, XMP bloğunun ve
 * belge kimliğinin de gitmesi (çoğu araç bunları atlıyor), gömülü JPEG'lerin
 * EXIF/GPS bloklarının ayıklanması ve görüntünün bozulmaması.
 */

/** Üstveri dolu bir örnek belge. */
async function ornekBelge(): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.addPage([200, 200]);
  pdf.setTitle("Gizli Teklif");
  pdf.setAuthor("Ayşe Yılmaz");
  pdf.setSubject("Fiyat görüşmesi");
  pdf.setKeywords(["teklif", "gizli"]);
  pdf.setCreator("Kurum Şablonu 3.2");
  pdf.setProducer("Şirket PDF Üreteci");
  return pdf.save();
}

/** İçinde XMP bloğu olan belge. */
async function xmpliBelge(): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.addPage([200, 200]);
  const xmp = pdf.context.stream("<?xpacket begin=''?><x:xmpmeta/>", {
    Type: "Metadata",
    Subtype: "XML",
  });
  pdf.catalog.set(PDFName.of("Metadata"), pdf.context.register(xmp));
  return pdf.save();
}

/** EXIF bloğu taşıyan küçük bir JPEG (gerçek işaret yapısıyla). */
function exifliJpeg(): Uint8Array {
  const exifGovde = new Uint8Array(20).fill(0x41); // sahte EXIF içeriği
  const app1Uzunluk = exifGovde.length + 2;
  return new Uint8Array([
    0xff, 0xd8, // SOI
    0xff, 0xe1, (app1Uzunluk >> 8) & 0xff, app1Uzunluk & 0xff, ...exifGovde, // APP1 (EXIF)
    0xff, 0xe2, 0x00, 0x06, 0x49, 0x43, 0x43, 0x00, // APP2 (ICC renk profili — KORUNMALI)
    0xff, 0xdb, 0x00, 0x04, 0x00, 0x01, // DQT (görüntü verisi)
    0xff, 0xda, 0x00, 0x03, 0x01, 0x11, 0x22, 0x33, // SOS + veri
  ]);
}

describe("üstveri okuma", () => {
  it("dolu alanları listeler", async () => {
    const ozet = await ustveriOku(await ornekBelge());
    expect(ozet.alanlar["Title"]).toBe("Gizli Teklif");
    expect(ozet.alanlar["Author"]).toBe("Ayşe Yılmaz");
    expect(ozet.alanlar["Producer"]).toBe("Şirket PDF Üreteci");
  });

  it("belgeyi açarken üstveriyi DEĞİŞTİRMEZ", async () => {
    // Kütüphane varsayılan ayarla "Producer" alanına kendi adını yazıyor;
    // temizleme aracında bu, silineni yenisiyle değiştirmek olurdu.
    const ozet = await ustveriOku(await ornekBelge());
    expect(ozet.alanlar["Producer"]).not.toMatch(/pdf-lib/i);
  });

  it("XMP bloğunu tespit eder", async () => {
    expect((await ustveriOku(await xmpliBelge())).xmpVar).toBe(true);
  });
});

describe("üstveri temizleme", () => {
  it("belge özelliklerini siler", async () => {
    const { bytes } = await ustveriTemizle(await ornekBelge());
    const ozet = await ustveriOku(bytes);
    expect(ozet.alanlar).toEqual({});
  });

  it("XMP bloğunu da siler (çoğu araç bunu atlıyor)", async () => {
    const { bytes } = await ustveriTemizle(await xmpliBelge());
    expect((await ustveriOku(bytes)).xmpVar).toBe(false);
  });

  it("belge kimliğini siler", async () => {
    const { bytes } = await ustveriTemizle(await ornekBelge());
    expect((await ustveriOku(bytes)).kimlikVar).toBe(false);
  });

  it("temizlik sonrası kendi adını da yazmaz", async () => {
    const { bytes } = await ustveriTemizle(await ornekBelge());
    const metin = new TextDecoder("latin1").decode(bytes);
    expect(metin).not.toMatch(/pdf-lib/i);
  });

  it("sayfalar korunur (belge bozulmaz)", async () => {
    const { bytes } = await ustveriTemizle(await ornekBelge());
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBe(1);
  });

  it("kullanıcı isterse yeni değer yazabilir", async () => {
    const { bytes } = await ustveriTemizle(await ornekBelge(), {
      yeniAlanlar: { Title: "Teklif", Author: "Şirket" },
    });
    const ozet = await ustveriOku(bytes);
    expect(ozet.alanlar["Title"]).toBe("Teklif");
    expect(ozet.alanlar["Author"]).toBe("Şirket");
    expect(ozet.alanlar["Subject"]).toBeUndefined();
  });
});

describe("gömülü görsel EXIF temizliği", () => {
  it("EXIF bloğunu atar, renk profilini ve görüntüyü korur", () => {
    const { cikti, temizlendi } = jpegUstveriSil(exifliJpeg());
    expect(temizlendi).toBe(true);
    const metin = Array.from(cikti);
    // APP1 (0xFFE1) gitmeli
    expect(metin.some((b, i) => b === 0xff && metin[i + 1] === 0xe1)).toBe(false);
    // APP2/ICC (0xFFE2) ve SOS (0xFFDA) kalmalı
    expect(metin.some((b, i) => b === 0xff && metin[i + 1] === 0xe2)).toBe(true);
    expect(metin.some((b, i) => b === 0xff && metin[i + 1] === 0xda)).toBe(true);
    expect(cikti.length).toBeLessThan(exifliJpeg().length);
  });

  it("üstverisi olmayan JPEG'e dokunmaz", () => {
    const sade = new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0x00, 0x03, 0x01, 0x22]);
    const { cikti, temizlendi } = jpegUstveriSil(sade);
    expect(temizlendi).toBe(false);
    expect(cikti).toBe(sade);
  });

  it("JPEG olmayan veriyi olduğu gibi bırakır", () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]);
    expect(jpegUstveriSil(png).temizlendi).toBe(false);
  });

  it("PDF'e gömülü JPEG'in EXIF'ini temizler ve sayar", async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage([100, 100]);
    const stream = PDFRawStream.of(
      pdf.context.obj({
        Type: "XObject",
        Subtype: "Image",
        Filter: "DCTDecode",
        Width: 1,
        Height: 1,
        ColorSpace: "DeviceRGB",
        BitsPerComponent: 8,
      }),
      exifliJpeg(),
    );
    pdf.context.register(stream);
    const kaynak = await pdf.save();

    expect((await ustveriOku(kaynak)).exifliGorsel).toBe(1);
    const { bytes, temizlenenGorsel } = await ustveriTemizle(kaynak, { gorselleriTemizle: true });
    expect(temizlenenGorsel).toBe(1);
    expect((await ustveriOku(bytes)).exifliGorsel).toBe(0);
  });

  it("seçenek kapalıyken görsellere dokunmaz", async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage([100, 100]);
    const gorsel = pdf.context.register(
      PDFRawStream.of(pdf.context.obj({ Filter: "DCTDecode" }), exifliJpeg()),
    );
    pdf.getPage(0).node.set(PDFName.of("Resources"), pdf.context.obj({ XObject: { G: gorsel } }));
    const { bytes, temizlenenGorsel } = await ustveriTemizle(await pdf.save());
    expect(temizlenenGorsel).toBe(0);
    expect((await ustveriOku(bytes)).exifliGorsel).toBe(1);
  });
});

describe("yalnız sahip parolalı (kısıtlamalı) belge", () => {
  // pikepdf ile üretildi: kullanıcı parolası boş, sahip parolası var, RC4 (R=2 ve R=3).
  const ORNEKLER = {
    "40 bit": "JVBERi0xLjMKJb/3ov4KMSAwIG9iago8PCAvUGFnZXMgMyAwIFIgL1R5cGUgL0NhdGFsb2cgPj4KZW5kb2JqCjIgMCBvYmoKPDwgL0F1dGhvciA8M2I4ZGJkZjk3MTU5NjQzMzQxZTg4Mz4gPj4KZW5kb2JqCjMgMCBvYmoKPDwgL0NvdW50IDEgL0tpZHMgWyA0IDAgUiBdIC9UeXBlIC9QYWdlcyA+PgplbmRvYmoKNCAwIG9iago8PCAvQ29udGVudHMgNSAwIFIgL01lZGlhQm94IFsgMCAwIDIwMCAyMDAgXSAvUGFyZW50IDMgMCBSIC9SZXNvdXJjZXMgPDwgPj4gL1R5cGUgL1BhZ2UgPj4KZW5kb2JqCjUgMCBvYmoKPDwgL0xlbmd0aCAwIC9GaWx0ZXIgL0ZsYXRlRGVjb2RlID4+CnN0cmVhbQoKZW5kc3RyZWFtCmVuZG9iago2IDAgb2JqCjw8IC9GaWx0ZXIgL1N0YW5kYXJkIC9MZW5ndGggNDAgL08gPDZhMDgyOTg3NTQzMDBkZGM2MzMwY2MyNWIzODY3NjVlOTAzYzhhZDNhZTYzMTM4OWFjMGQ0OTkxNTM2YTQ1OGQ+IC9QIC0xMiAvUiAyIC9VIDw0YWIwNGY1N2M1YTRjYTZhNGZkYTMxYThlZTg5MDY4NzYzYjk2N2QzY2ViMzkxMTdiN2JmOGJlYWM0ZDEyYzdiPiAvViAxID4+CmVuZG9iagp4cmVmCjAgNwowMDAwMDAwMDAwIDY1NTM1IGYgCjAwMDAwMDAwMTUgMDAwMDAgbiAKMDAwMDAwMDA2NCAwMDAwMCBuIAowMDAwMDAwMTE4IDAwMDAwIG4gCjAwMDAwMDAxNzcgMDAwMDAgbiAKMDAwMDAwMDI4MyAwMDAwMCBuIAowMDAwMDAwMzUzIDAwMDAwIG4gCnRyYWlsZXIgPDwgL0luZm8gMiAwIFIgL1Jvb3QgMSAwIFIgL1NpemUgNyAvSUQgWzxmMTYyM2EwODMyOWI0NTJjYjdiZjA0NTRmODhjYWJhYz48ZjE2MjNhMDgzMjliNDUyY2I3YmYwNDU0Zjg4Y2FiYWM+XSAvRW5jcnlwdCA2IDAgUiA+PgpzdGFydHhyZWYKNTYwCiUlRU9GCg==",
    "128 bit": "JVBERi0xLjQKJb/3ov4KMSAwIG9iago8PCAvUGFnZXMgMyAwIFIgL1R5cGUgL0NhdGFsb2cgPj4KZW5kb2JqCjIgMCBvYmoKPDwgL0F1dGhvciA8YjBjYzFmNjM5MzI5N2E5NjNiODkzMD4gPj4KZW5kb2JqCjMgMCBvYmoKPDwgL0NvdW50IDEgL0tpZHMgWyA0IDAgUiBdIC9UeXBlIC9QYWdlcyA+PgplbmRvYmoKNCAwIG9iago8PCAvQ29udGVudHMgNSAwIFIgL01lZGlhQm94IFsgMCAwIDIwMCAyMDAgXSAvUGFyZW50IDMgMCBSIC9SZXNvdXJjZXMgPDwgPj4gL1R5cGUgL1BhZ2UgPj4KZW5kb2JqCjUgMCBvYmoKPDwgL0xlbmd0aCAwIC9GaWx0ZXIgL0ZsYXRlRGVjb2RlID4+CnN0cmVhbQoKZW5kc3RyZWFtCmVuZG9iago2IDAgb2JqCjw8IC9GaWx0ZXIgL1N0YW5kYXJkIC9MZW5ndGggMTI4IC9PIDw5NTNkNjhmOTQ4ZTY1ZjRmZDE1ZjQ0ZGQ2YjU5NTA2OTE1ZDU1YmEwMzRlNzY2NzhhMTg2N2Y4Nzg5M2Q3ZTU3PiAvUCAtMTAyOCAvUiAzIC9VIDw2ZjQ0YmM3MGMyMjA4MGRmZWY2ZjgxZjQ1Zjc5MWFjMTAwMjE0NDY5OTBiOWU0MTE0MDcxYTRkOTEwNDk4NGMxPiAvViAyID4+CmVuZG9iagp4cmVmCjAgNwowMDAwMDAwMDAwIDY1NTM1IGYgCjAwMDAwMDAwMTUgMDAwMDAgbiAKMDAwMDAwMDA2NCAwMDAwMCBuIAowMDAwMDAwMTE4IDAwMDAwIG4gCjAwMDAwMDAxNzcgMDAwMDAgbiAKMDAwMDAwMDI4MyAwMDAwMCBuIAowMDAwMDAwMzUzIDAwMDAwIG4gCnRyYWlsZXIgPDwgL0luZm8gMiAwIFIgL1Jvb3QgMSAwIFIgL1NpemUgNyAvSUQgWzxmMTYyM2EwODMyOWI0NTJjYjdiZjA0NTRmODhjYWJhYz48ZjE2MjNhMDgzMjliNDUyY2I3YmYwNDU0Zjg4Y2FiYWM+XSAvRW5jcnlwdCA2IDAgUiA+PgpzdGFydHhyZWYKNTYzCiUlRU9GCg==",
  };

  for (const [ad, b64] of Object.entries(ORNEKLER)) {
    it(`${ad}: bozuk çıktı üretmek yerine reddedilir`, async () => {
      const bytes = new Uint8Array(Buffer.from(b64, "base64"));
      await expect(ustveriOku(bytes)).rejects.toBeInstanceOf(SifreliBelgeHatasi);
      await expect(ustveriTemizle(bytes)).rejects.toBeInstanceOf(SifreliBelgeHatasi);
    });
  }
});
