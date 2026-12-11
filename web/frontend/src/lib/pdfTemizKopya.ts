/**
 * Sayfaları bir belgeden ötekine, ÇIKARILAN İÇERİĞİ TAŞIMADAN kopyalar.
 *
 * NEDEN: pdf-lib `copyPages` sayfadan ulaşılabilen her nesneyi kopyalar. Başka sayfaya giden
 * bir bağlantı o sayfanın tamamını saklı bir kopya olarak getiriyordu: silinen sayfa dosyada
 * duruyor, bağlantı da ağaçta olmayan bu kopyaya gittiği için çalışmıyordu. Aynı yoldan
 * silinen sayfadaki form alanları, yorum yanıtları ve ortak kaynak sözlüğündeki görseller de
 * sızar. Form tanımı (/AcroForm) ise belge düzeyinde olduğundan hiç taşınmıyordu.
 */
import {
  decodePDFRawStream,
  PDFArray,
  PDFContentStream,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFNull,
  PDFObject,
  PDFObjectCopier,
  PDFPage,
  PDFRawStream,
  PDFRef,
  PDFStream,
  PDFString,
} from "pdf-lib";
import { adliHedef } from "./pdfOutlines";

const ad = (s: string) => PDFName.of(s);

// ─── Kaynak budama ────────────────────────────────────────────────────────────

/** Akışın açılmış metni; açılamayan süzgeçte null. */
function akisMetni(akis: PDFObject | undefined): string | null {
  try {
    let bytes: Uint8Array;
    if (akis instanceof PDFRawStream) bytes = decodePDFRawStream(akis).decode();
    else if (akis instanceof PDFContentStream) bytes = akis.getUnencodedContents();
    else return null;
    let metin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) metin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return metin;
  } catch {
    return null;
  }
}

function adlariTopla(metin: string, adlar: Set<string>): void {
  for (const m of metin.matchAll(/\/([^\s/[\]<>(){}%]+)/g)) {
    adlar.add(m[1]!.replace(/#([0-9a-fA-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16))));
  }
}

const sozluk = (d: PDFDict, anahtar: string): PDFDict | undefined => {
  const v = d.lookup(ad(anahtar));
  return v instanceof PDFDict ? v : undefined;
};

/**
 * `icerikler`in gerçekten kullandığı XObject ve yazı tiplerini bırakan yeni bir kaynak sözlüğü.
 * Bir içerik açılamazsa null döner (hiçbir şey atılmaz). Fazladan ad bulunması zararsızdır.
 */
function budanmisKaynak(kaynak: PDFDict, icerikler: PDFObject[], gorulen: Set<PDFObject>): PDFDict | null {
  const adlar = new Set<string>();
  for (const icerik of icerikler) {
    const metin = akisMetni(icerik);
    if (metin === null) return null;
    adlariTopla(metin, adlar);
  }

  // Kendi kaynağı olmayan form / Type3 harfleri sayfanın kaynaklarını kullanır.
  const xobjeler = sozluk(kaynak, "XObject");
  const tipler = sozluk(kaynak, "Font");
  const islenen = new Set<PDFObject>();
  for (let degisti = true; degisti; ) {
    degisti = false;
    for (const grup of [xobjeler, tipler]) {
      for (const [anahtar] of grup?.entries() ?? []) {
        if (!adlar.has(anahtar.decodeText())) continue;
        const nesne = grup!.lookup(anahtar);
        const akislar: (PDFObject | undefined)[] = [];
        if (nesne instanceof PDFStream) {
          if (nesne.dict.get(ad("Subtype")) === ad("Form") && !nesne.dict.get(ad("Resources"))) akislar.push(nesne);
        } else if (nesne instanceof PDFDict && !nesne.get(ad("Resources"))) {
          const harfler = sozluk(nesne, "CharProcs");
          for (const [h] of harfler?.entries() ?? []) akislar.push(harfler!.lookup(h));
        }
        for (const akis of akislar) {
          if (!akis || islenen.has(akis)) continue;
          islenen.add(akis);
          const metin = akisMetni(akis);
          if (metin === null) return null;
          adlariTopla(metin, adlar);
          degisti = true;
        }
      }
    }
  }

  const yeni = kaynak.clone(kaynak.context);
  for (const [grupAdi, grup] of [["XObject", xobjeler], ["Font", tipler]] as const) {
    if (!grup) continue;
    const kalan = kaynak.context.obj({});
    for (const [anahtar, deger] of grup.entries()) {
      if (!adlar.has(anahtar.decodeText())) continue;
      kalan.set(anahtar, deger);
      icKaynagiBuda(grup.lookup(anahtar), gorulen);
    }
    yeni.set(ad(grupAdi), kalan);
  }
  const desenler = sozluk(kaynak, "Pattern");
  for (const [anahtar] of desenler?.entries() ?? []) icKaynagiBuda(desenler!.lookup(anahtar), gorulen);
  return yeni;
}

/** Kendi /Resources'ı olan form, desen ve Type3 yazı tipini de budar. */
function icKaynagiBuda(nesne: PDFObject | undefined, gorulen: Set<PDFObject>): void {
  if (!nesne || gorulen.has(nesne)) return;
  gorulen.add(nesne);
  const dict = nesne instanceof PDFStream ? nesne.dict : nesne instanceof PDFDict ? nesne : undefined;
  const kaynak = dict && sozluk(dict, "Resources");
  if (!dict || !kaynak) return;
  const harfler = sozluk(dict, "CharProcs");
  const icerikler = harfler ? harfler.entries().map(([h]) => harfler.lookup(h)!) : [nesne];
  const yeni = budanmisKaynak(kaynak, icerikler, gorulen);
  if (yeni) dict.set(ad("Resources"), yeni);
}

function sayfaKaynaginiBuda(sayfa: PDFPage, gorulen: Set<PDFObject>): void {
  const kaynak = sayfa.node.Resources();
  if (kaynak) {
    const c = sayfa.node.Contents();
    const icerikler: PDFObject[] =
      c instanceof PDFArray ? Array.from({ length: c.size() }, (_, i) => c.lookup(i)!) : c ? [c] : [];
    const yeni = budanmisKaynak(kaynak, icerikler, gorulen);
    if (yeni) sayfa.node.set(ad("Resources"), yeni);
  }
  const notlar = sayfa.node.Annots();
  for (let i = 0; i < (notlar?.size() ?? 0); i++) {
    const not = notlar!.lookup(i);
    const gorunum = not instanceof PDFDict ? sozluk(not, "AP") : undefined;
    for (const [k] of gorunum?.entries() ?? []) {
      const v = gorunum!.lookup(k);
      if (v instanceof PDFDict) for (const [s] of v.entries()) icKaynagiBuda(v.lookup(s), gorulen);
      else icKaynagiBuda(v, gorulen);
    }
  }
}

// ─── Kopyalama ────────────────────────────────────────────────────────────────

const notRefleri = (sayfa: PDFPage): PDFRef[] =>
  (sayfa.node.Annots()?.asArray() ?? []).filter((x): x is PDFRef => x instanceof PDFRef);

/** `ref` ve üst alanları (form ağacında yukarı doğru). */
function ustZincir(belge: PDFDocument, ref: PDFRef): PDFRef[] {
  const zincir: PDFRef[] = [];
  let cur: PDFObject | undefined = ref;
  while (cur instanceof PDFRef && !zincir.includes(cur)) {
    zincir.push(cur);
    const d: PDFObject | undefined = belge.context.lookup(cur);
    cur = d instanceof PDFDict ? d.get(ad("Parent")) : undefined;
  }
  return zincir;
}

/** Yalnızca çıkarılan sayfalarda yaşayan notlar ve form alanları. */
function olenNesneler(src: PDFDocument, kalan: Set<number>): Set<PDFRef> {
  const sayfalar = src.getPages();
  const yasayan = new Set<PDFRef>();
  const adaylar: PDFRef[] = [];
  sayfalar.forEach((sayfa, i) => {
    for (const ref of notRefleri(sayfa)) {
      if (kalan.has(i)) for (const r of ustZincir(src, ref)) yasayan.add(r);
      else adaylar.push(...ustZincir(src, ref));
    }
  });

  const form = src.catalog.lookup(ad("AcroForm"));
  const alanlar = form instanceof PDFDict ? form.lookup(ad("Fields")) : undefined;
  const kuyruk = alanlar instanceof PDFArray ? alanlar.asArray() : [];
  const gezilen = new Set<PDFObject>();
  while (kuyruk.length) {
    const ref = kuyruk.pop()!;
    if (!(ref instanceof PDFRef) || gezilen.has(ref)) continue;
    gezilen.add(ref);
    adaylar.push(ref);
    const d = src.context.lookup(ref);
    const cocuklar = d instanceof PDFDict ? d.lookup(ad("Kids")) : undefined;
    if (cocuklar instanceof PDFArray) kuyruk.push(...cocuklar.asArray());
  }

  return new Set(adaylar.filter((r) => !yasayan.has(r)));
}

/** Belgedeki bütün sözlük ve dizileri (iç içe olanlar dahil) bir kez gezer. */
function herKapsayici(belge: PDFDocument, fn: (k: PDFDict | PDFArray) => void): void {
  const gez = (o: PDFObject) => {
    if (o instanceof PDFStream) return gez(o.dict);
    if (!(o instanceof PDFDict) && !(o instanceof PDFArray)) return;
    fn(o);
    const cocuklar = o instanceof PDFDict ? o.entries().map(([, v]) => v) : o.asArray();
    for (const c of cocuklar) gez(c);
  };
  for (const [, nesne] of belge.context.enumerateIndirectObjects()) gez(nesne);
}

/** Hedefi çıkarılmış bağlantıları kaldırır; adlandırılmış hedefleri doğrudan sayfaya çevirir. */
function baglantilariDuzelt(
  src: PDFDocument,
  sayfa: PDFPage,
  yerTutucu: PDFRef,
  yeniRef: (eski: PDFRef) => PDFRef | undefined,
  kopyala: (o: PDFObject) => PDFObject,
): void {
  const notlar = sayfa.node.Annots();
  if (!notlar) return;
  for (let i = notlar.size() - 1; i >= 0; i--) {
    const not = notlar.lookup(i);
    if (!(not instanceof PDFDict)) continue;
    const eylem = sozluk(not, "A");
    const git = eylem && eylem.get(ad("S")) === ad("GoTo") ? eylem : undefined;
    const [sahip, anahtar] = not.get(ad("Dest")) ? [not, ad("Dest")] : [git, ad("D")];
    let hedef = sahip?.lookup(anahtar);
    if (!sahip || !hedef) continue;

    let olu = false;
    if (hedef instanceof PDFName || hedef instanceof PDFString || hedef instanceof PDFHexString) {
      // Yeni belgede ad ağacı yok: kaynakta çözülüp doğrudan sayfaya bağlanır.
      hedef = adliHedef(src, hedef);
      const ilk = hedef instanceof PDFArray ? hedef.get(0) : undefined;
      const yeni = ilk instanceof PDFRef ? yeniRef(ilk) : undefined;
      if (yeni && hedef instanceof PDFArray) {
        const dizi = sayfa.node.context.obj([yeni]);
        for (const x of hedef.asArray().slice(1)) dizi.push(kopyala(x));
        sahip.set(anahtar, dizi);
      } else olu = true;
    } else if (hedef instanceof PDFArray) {
      olu = hedef.get(0) === yerTutucu;
    }
    if (!olu) continue;
    if (not.get(ad("Subtype")) === ad("Link")) notlar.remove(i);
    else {
      not.delete(ad("Dest"));
      not.delete(ad("A"));
    }
  }
}

/** Kalan form alanlarını çıktının /AcroForm'una yazar; aynı adlı alanlar karışmasın diye yeniden adlandırılır. */
function formlariAktar(
  src: PDFDocument,
  out: PDFDocument,
  sayfalar: PDFPage[],
  kopyala: (o: PDFObject) => PDFObject,
): void {
  const kokler = new Set<PDFRef>();
  for (const sayfa of sayfalar) {
    for (const ref of notRefleri(sayfa)) {
      const d = out.context.lookup(ref);
      if (d instanceof PDFDict && d.get(ad("Subtype")) === ad("Widget")) kokler.add(ustZincir(out, ref).at(-1)!);
    }
  }
  const kaynakForm = src.catalog.lookup(ad("AcroForm"));
  if (!(kaynakForm instanceof PDFDict) || kokler.size === 0) return;

  let form = out.catalog.lookup(ad("AcroForm")) as PDFDict | undefined;
  if (!form) {
    form = out.context.obj({ Fields: [] }) as PDFDict;
    out.catalog.set(ad("AcroForm"), out.context.register(form));
  }
  const alanlar = form.lookup(ad("Fields"), PDFArray);
  const adOku = (d: PDFDict) => {
    const t = d.lookup(ad("T"));
    return t instanceof PDFString || t instanceof PDFHexString ? t.decodeText() : undefined;
  };
  const adlar = new Set(alanlar.asArray().map((r) => adOku(out.context.lookup(r, PDFDict))));

  for (const ref of kokler) {
    if (alanlar.asArray().includes(ref)) continue;
    const alan = out.context.lookup(ref, PDFDict);
    // İmza yeniden yazılan dosyada geçersizdir; görüntüsü kalır, imzacı bilgisi taşınmaz.
    if (alan.get(ad("FT")) === ad("Sig")) {
      alan.delete(ad("V"));
      continue;
    }
    const isim = adOku(alan);
    if (isim !== undefined) {
      let yeni = isim;
      for (let n = 2; adlar.has(yeni); n++) yeni = `${isim}_${n}`;
      if (yeni !== isim) alan.set(ad("T"), PDFHexString.fromText(yeni));
      adlar.add(yeni);
    }
    alanlar.push(ref);
  }

  for (const anahtar of ["DA", "Q", "NeedAppearances"]) {
    const v = kaynakForm.get(ad(anahtar));
    if (v && !form.get(ad(anahtar))) form.set(ad(anahtar), kopyala(v));
  }
  const dr = kaynakForm.lookup(ad("DR"));
  if (!(dr instanceof PDFDict)) return;
  let hedefDr = sozluk(form, "DR");
  if (!hedefDr) {
    hedefDr = out.context.obj({}) as PDFDict;
    form.set(ad("DR"), hedefDr);
  }
  for (const [grupAdi] of dr.entries()) {
    const grup = dr.lookup(grupAdi);
    if (!(grup instanceof PDFDict)) {
      if (grup && !hedefDr.get(grupAdi)) hedefDr.set(grupAdi, kopyala(dr.get(grupAdi)!));
      continue;
    }
    let hedefGrup = hedefDr.lookup(grupAdi) as PDFDict | undefined;
    if (!hedefGrup) {
      hedefGrup = out.context.obj({}) as PDFDict;
      hedefDr.set(grupAdi, hedefGrup);
    }
    for (const [k, v] of grup.entries()) if (!hedefGrup.get(k)) hedefGrup.set(k, kopyala(v));
  }
}

/**
 * `src`'nin `sayfaNolari` (0 tabanlı) sayfalarını sırayla `out`'a ekler ve eklenen sayfaları döndürür.
 * `copyPages` + `addPage` yerine kullanılır. `src` budanır; kaydetmek için kullanılmamalıdır.
 */
export async function sayfalariAktar(src: PDFDocument, out: PDFDocument, sayfaNolari: number[]): Promise<PDFPage[]> {
  await src.flush();
  const kaynakSayfalar = src.getPages();
  const gorulen = new Set<PDFObject>();
  for (const i of new Set(sayfaNolari)) sayfaKaynaginiBuda(kaynakSayfalar[i]!, gorulen);

  const kopyalayici = PDFObjectCopier.for(src.context, out.context);
  // pdf-lib'in "bu nesne zaten kopyalandı" tablosu: önceden doldurulan nesne kopyalanmaz.
  const tablo = (kopyalayici as unknown as { traversedObjects: Map<PDFObject, PDFObject> }).traversedObjects;
  const yerTutucu = out.context.register(PDFNull);

  const yeniRefler = sayfaNolari.map(() => out.context.nextRef());
  kaynakSayfalar.forEach((s) => tablo.set(s.ref, yerTutucu));
  const eslenen = new Map<PDFRef, PDFRef>();
  sayfaNolari.forEach((no, k) => {
    const eski = kaynakSayfalar[no]!.ref;
    if (!eslenen.has(eski)) eslenen.set(eski, yeniRefler[k]!);
  });
  for (const [eski, yeni] of eslenen) tablo.set(eski, yeni);
  for (const olen of olenNesneler(src, new Set(sayfaNolari))) tablo.set(olen, yerTutucu);

  const kopyala = (o: PDFObject) => kopyalayici.copy(o);
  const eklenen = sayfaNolari.map((no, k) => {
    const yaprak = kopyalayici.copy(kaynakSayfalar[no]!.node);
    for (const anahtar of ["B", "PieceInfo", "Thumb", "Metadata"]) yaprak.delete(ad(anahtar));
    out.context.assign(yeniRefler[k]!, yaprak);
    const sayfa = PDFPage.of(yaprak, yeniRefler[k]!, out);
    out.addPage(sayfa);
    return sayfa;
  });

  for (const sayfa of eklenen) baglantilariDuzelt(src, sayfa, yerTutucu, (r) => eslenen.get(r), kopyala);

  // Yer tutucuya kalan atıflar (yanıt zinciri, form alt alanı, eylem) temizlenir.
  herKapsayici(out, (k) => {
    if (k instanceof PDFDict) {
      for (const [anahtar, v] of k.entries()) if (v === yerTutucu) k.delete(anahtar);
    } else {
      for (let i = k.size() - 1; i >= 0; i--) {
        if (k.get(i) !== yerTutucu) continue;
        // Hedef dizisinin ilk öğesi silinirse dizinin anlamı kayar.
        if (i === 0 && k.get(1) instanceof PDFName) k.set(0, PDFNull);
        else k.remove(i);
      }
    }
  });

  formlariAktar(src, out, eklenen, kopyala);
  return eklenen;
}

/** Hiçbir yerden ulaşılamayan nesneleri siler; pdf-lib bunları da dosyaya yazar. */
export async function erisilmeyenleriSil(belge: PDFDocument): Promise<void> {
  await belge.flush();
  const { Root, Info, Encrypt, ID } = belge.context.trailerInfo;
  const kuyruk: (PDFObject | undefined)[] = [Root, Info, Encrypt, ID];
  const erisilen = new Set<PDFObject>();
  while (kuyruk.length) {
    const o = kuyruk.pop();
    if (!o || erisilen.has(o)) continue;
    erisilen.add(o);
    if (o instanceof PDFRef) kuyruk.push(belge.context.lookup(o));
    else if (o instanceof PDFDict) for (const [, v] of o.entries()) kuyruk.push(v);
    else if (o instanceof PDFArray) for (const v of o.asArray()) kuyruk.push(v);
    else if (o instanceof PDFStream) kuyruk.push(o.dict);
  }
  for (const [ref] of belge.context.enumerateIndirectObjects()) {
    if (!erisilen.has(ref)) belge.context.delete(ref);
  }
}

/** İşaretleme notları: /T burada yazarın adıdır (form alanında ise alan adı). */
const YORUM_TURLERI = new Set(
  ["Text", "FreeText", "Line", "Square", "Circle", "Polygon", "PolyLine", "Highlight", "Underline", "Squiggly",
    "StrikeOut", "Stamp", "Caret", "Ink", "FileAttachment", "Sound", "Redact", "Popup"].map((s) => `/${s}`),
);

/** Sayfa, görsel, yorum ve imza düzeyindeki kişisel izleri siler (belge düzeyi ayrıca silinir). */
export function nesneIzleriniSil(belge: PDFDocument): void {
  herKapsayici(belge, (k) => {
    if (!(k instanceof PDFDict)) return;
    for (const anahtar of ["Metadata", "PieceInfo", "LastModified", "Thumb"]) k.delete(ad(anahtar));
    const tur = k.get(ad("Subtype"));
    if (tur instanceof PDFName && YORUM_TURLERI.has(tur.asString()) && (k.get(ad("Rect")) || k.get(ad("Parent")))) {
      for (const anahtar of ["T", "Subj", "CreationDate", "M"]) k.delete(ad(anahtar));
    } else if (tur === ad("Widget")) {
      k.delete(ad("M"));
    }
    // İmza sözlüğü: sertifika imzacının adını taşır; dosya yeniden yazılınca imza zaten geçersizdir.
    if (k.get(ad("ByteRange"))) {
      for (const anahtar of ["Name", "Reason", "Location", "ContactInfo", "M", "Prop_Build", "Cert", "Reference"]) {
        k.delete(ad(anahtar));
      }
      k.set(ad("Contents"), PDFHexString.of(""));
    }
  });
}
