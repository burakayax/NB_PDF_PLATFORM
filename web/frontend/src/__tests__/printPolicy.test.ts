import { describe, expect, it } from "vitest";
import { PRINTABLE_IMAGE_TOOLS, decidePrint, printFileKind, type PrintEnv } from "../lib/printPolicy";
import { usableDpi } from "../lib/printBlob";
import { PHOTO_TOOL_META } from "../seo/photoTools.mjs";

const base: PrintEnv = { ios: false, android: false, inApp: false, safariDesktop: false, pdfViewer: true, hasPrint: true, standalone: false };
const d = (over: Partial<Omit<Parameters<typeof decidePrint>[0], "env">> & { env?: Partial<PrintEnv> }) =>
  decidePrint({ filename: "a.pdf", mime: "application/pdf", size: 1000, ...over, env: { ...base, ...over.env } });

describe("Yazdır düğmesi karar mantığı", () => {
  it("masaüstü Chrome/Edge/Firefox: PDF doğrudan tarayıcı görüntüleyicisiyle", () => {
    expect(d({})).toMatchObject({ show: true, method: "pdf-native", fileKind: "pdf" });
  });
  it("masaüstü Safari, Android ve iOS: PDF sayfaları görüntüye çevrilerek", () => {
    for (const env of [{ safariDesktop: true }, { android: true, pdfViewer: false }, { ios: true }, { pdfViewer: false }]) {
      expect(d({ env })).toMatchObject({ show: true, method: "pdf-raster" });
    }
  });
  it("uygulama içi tarayıcı ve print olmayan ortam: düğme yok", () => {
    expect(d({ env: { inApp: true } })).toEqual({ show: false, reason: "in-app" });
    expect(d({ env: { hasPrint: false } })).toEqual({ show: false, reason: "no-print" });
  });
  it("video ve ses ASLA", () => {
    for (const [f, m] of [["a.mp4", "video/mp4"], ["a.mp3", "audio/mpeg"], ["a.webm", ""], ["a.m4a", ""]]) {
      expect(d({ filename: f!, mime: m!, toolSlug: "kontak-sayfasi" })).toEqual({ show: false, reason: "media" });
    }
  });
  it("Word/Excel/PowerPoint/ZIP/metin/HEIC: düğme yok", () => {
    for (const f of ["a.docx", "a.xlsx", "a.pptx", "a.zip", "a.txt", "a.heic", "a.tif", "a.udf"]) {
      expect(d({ filename: f, mime: "", toolSlug: "kontak-sayfasi" })).toEqual({ show: false, reason: "type" });
    }
  });
  it("görsel: yalnız kayıtlı foto araçlarında; varsayılan KAPALI", () => {
    expect(d({ filename: "a.jpg", mime: "image/jpeg" })).toEqual({ show: false, reason: "tool-not-listed" });
    for (const slug of ["arka-plan-silme", "fotograf-sikistirma", "resim-boyutlandirma", "resim-donusturucu", "fotograftan-gif-yapma", "exif-silme", "resimden-renk-bulma", "fotograf-bulaniklastirma"]) {
      expect(d({ filename: "a.png", mime: "image/png", toolSlug: slug })).toEqual({ show: false, reason: "tool-not-listed" });
    }
    expect(d({ filename: "a.jpg", mime: "image/jpeg", toolSlug: "vesikalik-fotograf-baski-sayfasi" })).toMatchObject({ show: true, method: "image-layer", trueSize: true });
    expect(d({ filename: "a.png", mime: "image/png", toolSlug: "qr-kod-olusturma" })).toMatchObject({ show: true, trueSize: false });
  });
  it("devre dışı bayrağı her şeyi kapatır", () => {
    expect(d({ disabled: true })).toEqual({ show: false, reason: "disabled" });
  });
  it("çok büyük dosya işaretlenir", () => {
    expect(d({ size: 300 * 1024 * 1024 })).toMatchObject({ show: true, tooBig: true });
    expect(d({ size: 100 * 1024 * 1024, env: { pdfViewer: false } })).toMatchObject({ tooBig: true });
    expect(d({ size: 100 * 1024 * 1024 })).toMatchObject({ tooBig: false });
  });
  it("tür tespiti", () => {
    expect(printFileKind("x.PDF", "")).toBe("pdf");
    expect(printFileKind("x", "image/webp")).toBe("image");
  });
  it("kayıt defterindeki her araç gerçekten var (yazım hatası yok)", () => {
    const slugs = new Set(PHOTO_TOOL_META.map((m: { slug: string }) => m.slug));
    for (const s of Object.keys(PRINTABLE_IMAGE_TOOLS)) expect(slugs.has(s), s).toBe(true);
  });
  it("DPI: 72/96 belirtilmemiş sayılır", () => {
    expect(usableDpi(72)).toBeNull();
    expect(usableDpi(96)).toBeNull();
    expect(usableDpi(300)).toBe(300);
    expect(usableDpi(undefined)).toBeNull();
  });
});
