// @vitest-environment node
import { describe, it, expect } from "vitest";
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFRef,
  PDFString,
  StandardFonts,
} from "pdf-lib";
import { unzipSync, unzlibSync } from "fflate";
import { deletePages, mergePdfs, reorderPages, splitEveryNToZip, splitPagesToZip } from "../lib/clientPdf";
import { ustveriTemizle } from "../lib/pdfMetadata";

/**
 * GİZLİLİK: çıkarılan sayfa ve silinen üstveri çıktının BAYTLARINDA kalmamalı.
 * Okuyucunun göstermemesi yetmez; dosya sıkıştırmalar açılarak taranır.
 */
function hamMetin(bytes: Uint8Array): string {
  const latin = Buffer.from(bytes).toString("latin1");
  const parcalar = [latin];
  for (const m of latin.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)) {
    try {
      parcalar.push(Buffer.from(unzlibSync(Buffer.from(m[1]!, "latin1"))).toString("latin1"));
    } catch {
      /* sıkıştırılmamış akış zaten ilk parçada */
    }
  }
  // Onaltılık metinler (UTF-16BE dahil) çözülmüş hâliyle de aranır.
  for (const p of [...parcalar]) {
    for (const m of p.matchAll(/<([0-9A-Fa-f]{4,})>/g)) {
      const b = Buffer.from(m[1]!, "hex");
      parcalar.push(
        b[0] === 0xfe && b[1] === 0xff ? Buffer.from(b.subarray(2)).swap16().toString("utf16le") : b.toString("latin1"),
      );
    }
  }
  return parcalar.join("\n");
}

const N = (s: string) => PDFName.of(s);

function notEkle(doc: PDFDocument, sayfa: number, ref: PDFRef) {
  const node = doc.getPage(sayfa).node;
  const mevcut = node.Annots();
  if (mevcut) mevcut.push(ref);
  else node.set(N("Annots"), doc.context.obj([ref]));
}

function baglanti(doc: PDFDocument, kaynak: number, ek: Record<string, unknown>) {
  const ref = doc.context.register(
    doc.context.obj({ Type: "Annot", Subtype: "Link", Rect: [10, 10, 60, 30], ...ek } as never),
  );
  notEkle(doc, kaynak, ref);
}

/**
 * 6 sayfa. Hepsi TEK ortak kaynak sözlüğünü kullanır (her sayfanın kendi görseli içinde).
 * 1. sayfadan 5. sayfaya (doğrudan ve adlandırılmış hedef) ve 3. sayfaya bağlantı;
 * 5. sayfada form alanı ve yorum, 1. sayfada o yoruma yanıt zinciri; 2. sayfada form alanları.
 */
async function ornek(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const ctx = doc.context;
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const xobjeler = ctx.obj({}) as PDFDict;
  const ortak = ctx.register(ctx.obj({ XObject: xobjeler, Font: { F1: font.ref } }));
  for (let i = 1; i <= 6; i++) {
    const sayfa = doc.addPage([300, 400]);
    xobjeler.set(
      N(`G${i}`),
      ctx.register(ctx.flateStream(`GORSEL-SIRRI-${i}`, { Type: "XObject", Subtype: "Form", BBox: [0, 0, 1, 1] })),
    );
    sayfa.node.set(N("Resources"), ortak);
    sayfa.node.set(
      N("Contents"),
      ctx.register(ctx.flateStream(`q /G${i} Do Q BT /F1 12 Tf 20 200 Td (SAYFA-METNI-${i}) Tj ET`)),
    );
  }
  const ref = (i: number) => doc.getPage(i).ref;

  baglanti(doc, 0, { Dest: [ref(4), "Fit"] });
  baglanti(doc, 0, { A: { S: "GoTo", D: PDFString.of("bes") } });
  baglanti(doc, 0, { Dest: [ref(2), "Fit"] });
  doc.catalog.set(N("Dests"), ctx.obj({ bes: [ref(4), "Fit"] }));

  const form = doc.getForm();
  const kalan = form.createTextField("ad");
  kalan.setText("KALAN-DEGER");
  kalan.addToPage(doc.getPage(1), { x: 20, y: 300, width: 120, height: 20 });
  const kutu = form.createCheckBox("onay");
  kutu.addToPage(doc.getPage(1), { x: 20, y: 260, width: 15, height: 15 });
  const gizli = form.createTextField("gizli");
  gizli.setText("SILINEN-ALAN-DEGERI");
  gizli.addToPage(doc.getPage(4), { x: 20, y: 300, width: 200, height: 20 });

  const yorum = ctx.register(
    ctx.obj({ Type: "Annot", Subtype: "Text", Rect: [1, 1, 20, 20], Contents: PDFString.of("SILINEN-YORUM") }),
  );
  notEkle(doc, 4, yorum);
  const yanit = ctx.register(ctx.obj({ Type: "Annot", Subtype: "Text", Rect: [1, 1, 20, 20], IRT: yorum }));
  notEkle(doc, 0, yanit);

  return doc.save();
}

const SILINEN = ["SAYFA-METNI-5", "GORSEL-SIRRI-5", "SILINEN-ALAN-DEGERI", "SILINEN-YORUM"];

async function sizintiYok(bytes: Uint8Array, olmamali: string[], olmali: string[]) {
  const metin = hamMetin(bytes);
  for (const s of olmamali) expect(metin, `${s} dosyada kalmış`).not.toContain(s);
  for (const s of olmali) expect(metin, `${s} kayıp`).toContain(s);
}

/** Bağımsız okuyucu (pdf.js): bağlantı hedefleri sayfa numarası olarak, form alanları ada göre. */
async function pdfjsOku(bytes: Uint8Array) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const belge = await pdfjs.getDocument({ data: bytes.slice(), verbosity: 0 }).promise;
  const hedefler: number[] = [];
  for (let i = 1; i <= belge.numPages; i++) {
    for (const a of await (await belge.getPage(i)).getAnnotations()) {
      if (a.subtype !== "Link") continue;
      hedefler.push(await belge.getPageIndex(a.dest[0]));
    }
  }
  const alanlar = (await belge.getFieldObjects()) ?? {};
  return { sayfa: belge.numPages, hedefler: hedefler.sort(), alanlar };
}

describe("çıkarılan sayfa dosyada kalmaz", () => {
  it("test düzeneği: kaynakta hepsi var", async () => {
    await sizintiYok(await ornek(), [], SILINEN);
  });

  it("Sayfa Sil", async () => {
    const out = await deletePages(await ornek(), [4]);
    await sizintiYok(out, SILINEN, ["SAYFA-METNI-1", "GORSEL-SIRRI-1", "SAYFA-METNI-6", "KALAN-DEGER"]);
    const o = await pdfjsOku(out);
    expect(o.sayfa).toBe(5);
    expect(o.hedefler).toEqual([2]); // 5. sayfaya gidenler kalktı, 3. sayfaya giden çalışıyor
    expect(Object.keys(o.alanlar).sort()).toEqual(["ad", "onay"]);
  });

  it("Böl: yalnız 1. sayfa (tek parça ve ayrı ayrı)", async () => {
    const digerleri = [2, 3, 4, 5, 6].flatMap((i) => [`SAYFA-METNI-${i}`, `GORSEL-SIRRI-${i}`]);
    const gizliler = [...digerleri, "SILINEN-ALAN-DEGERI", "SILINEN-YORUM", "KALAN-DEGER"];
    const tek = await reorderPages(await ornek(), [0]);
    await sizintiYok(tek, gizliler, ["SAYFA-METNI-1"]);
    const zip = unzipSync(await splitPagesToZip(await ornek(), [0]));
    await sizintiYok(zip["sayfa_1.pdf"]!, gizliler, ["SAYFA-METNI-1"]);
  });

  it("Böl: her 3 sayfada bir", async () => {
    const zip = unzipSync(await splitEveryNToZip(await ornek(), 3));
    await sizintiYok(zip["parca_1-3.pdf"]!, ["SAYFA-METNI-4", ...SILINEN], ["SAYFA-METNI-3", "KALAN-DEGER"]);
    await sizintiYok(zip["parca_4-6.pdf"]!, ["SAYFA-METNI-3", "KALAN-DEGER"], SILINEN);
    expect((await pdfjsOku(zip["parca_1-3.pdf"]!)).hedefler).toEqual([2]);
  });
});

describe("bağlantılar ve form alanları korunur", () => {
  it("Düzenle (sıralama): hedefler yeni sayfaya gider", async () => {
    const out = await reorderPages(await ornek(), [5, 4, 3, 2, 1, 0]);
    const o = await pdfjsOku(out);
    expect(o.hedefler).toEqual([1, 1, 3]);
    expect(Object.keys(o.alanlar).sort()).toEqual(["ad", "gizli", "onay"]);
  });

  it("Birleştir: iki dosya, bağlantılar kendi dosyasında, aynı adlı alanlar ayrı", async () => {
    const out = await mergePdfs([await ornek(), await ornek()]);
    const o = await pdfjsOku(out);
    expect(o.hedefler).toEqual([10, 2, 4, 4, 8, 10].sort());
    expect(Object.keys(o.alanlar).sort()).toEqual(["ad", "ad_2", "gizli", "gizli_2", "onay", "onay_2"]);
    const doc = await PDFDocument.load(out);
    expect(doc.getForm().getTextField("ad_2").getText()).toBe("KALAN-DEGER");
  });

  it("aynı alanın bir parçası silinen sayfadaysa yalnız kalan parça taşınır", async () => {
    const doc = await PDFDocument.create();
    doc.addPage();
    doc.addPage();
    const alan = doc.getForm().createTextField("imza");
    alan.addToPage(doc.getPage(0), { x: 0, y: 0 });
    alan.addToPage(doc.getPage(1), { x: 0, y: 0 });
    const out = await PDFDocument.load(await deletePages(await doc.save(), [1]));
    expect(out.getForm().getTextField("imza").acroField.getWidgets()).toHaveLength(1);
  });
});

describe("Üstveri Temizle", () => {
  const IZLER = [
    "Ahmet Yazar",
    "Gizli Baslik",
    "AhmetPC",
    "XmpAhmetKisi",
    "SayfaXmpIzi",
    "Ahmet Yorumcu",
    "ImzaciKisi",
    "OzelProgramIzi",
  ];

  async function izli(nesneAkislari: boolean): Promise<Uint8Array> {
    const doc = await PDFDocument.create();
    const ctx = doc.context;
    const sayfa = doc.addPage([200, 200]);
    doc.setAuthor("Ahmet Yazar");
    doc.setTitle("Gizli Baslik");
    doc.setCreator("Word - AhmetPC");
    const xmp = (s: string) => ctx.register(ctx.flateStream(`<x:xmpmeta><dc:creator>${s}</dc:creator></x:xmpmeta>`, {
      Type: "Metadata",
      Subtype: "XML",
    }));
    doc.catalog.set(N("Metadata"), xmp("XmpAhmetKisi"));
    sayfa.node.set(N("Metadata"), xmp("SayfaXmpIzi"));
    sayfa.node.set(N("PieceInfo"), ctx.obj({ App: { Private: PDFHexString.fromText("OzelProgramIzi") } }));
    notEkle(
      doc,
      0,
      ctx.register(
        ctx.obj({
          Type: "Annot",
          Subtype: "Text",
          Rect: [1, 1, 20, 20],
          T: PDFHexString.fromText("Ahmet Yorumcu"),
          Contents: PDFString.of("YORUM-METNI"),
        }),
      ),
    );
    const imza = ctx.register(
      ctx.obj({ Type: "Sig", Name: PDFString.of("ImzaciKisi"), ByteRange: [0, 1, 2, 3], Contents: PDFString.of("ImzaciKisi") }),
    );
    const alan = ctx.register(
      ctx.obj({ Type: "Annot", Subtype: "Widget", FT: "Sig", T: PDFString.of("imza"), Rect: [0, 0, 1, 1], V: imza }),
    );
    notEkle(doc, 0, alan);
    doc.catalog.set(N("AcroForm"), ctx.obj({ Fields: [alan] }));
    return doc.save({ useObjectStreams: nesneAkislari, updateFieldAppearances: false });
  }

  for (const nesneAkislari of [false, true]) {
    it(`hiçbir iz baytlarda kalmaz (nesne akışı: ${nesneAkislari})`, async () => {
      const kaynak = await izli(nesneAkislari);
      await sizintiYok(kaynak, [], IZLER);
      const { bytes } = await ustveriTemizle(kaynak, { gorselleriTemizle: true });
      await sizintiYok(bytes, IZLER, ["YORUM-METNI"]);
      const doc = await PDFDocument.load(bytes);
      expect(doc.getPageCount()).toBe(1);
      expect((doc.getPage(0).node.Annots() as PDFArray).size()).toBe(2);
    });
  }

  it("yeni yazılan başlık korunur, eskisi kalmaz", async () => {
    const { bytes } = await ustveriTemizle(await izli(false), { yeniAlanlar: { Title: "Yeni Ad" } });
    await sizintiYok(bytes, IZLER, []);
    expect((await PDFDocument.load(bytes, { updateMetadata: false })).getTitle()).toBe("Yeni Ad");
  });
});
