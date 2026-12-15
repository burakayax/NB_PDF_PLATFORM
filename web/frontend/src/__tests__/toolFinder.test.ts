import { describe, expect, it } from "vitest";
import { findTools } from "../lib/toolFinder/engine";
import { NOT_OFFERED, PHRASES } from "../lib/toolFinder/lexicon";
import { SITUATIONS } from "../lib/toolFinder/situations";
import { TOOLS } from "../lib/toolCatalog";

/** [ziyaretçinin cümlesi, ilk sırada beklenen araç] */
const CASES: [string, string][] = [
  ["PDF dosyam var içerisinde fotoğrafları almak istiyorum", "extract-images"],
  ["pdf içindeki resimleri kaydetmek", "extract-images"],
  ["Elimde bir pdf dosyası var bundaki sayfaları ayrı ayrı almak istiyorum", "split"],
  ["pdf sayfa ayırma", "split"],
  ["pdf'i ikiye bölmek istiyorum", "split"],
  ["split pdf into individual pages", "split"],
  ["iki pdf dosyasını birleştirmek istiyorum", "merge"],
  ["merge pdf files", "merge"],
  ["belgedeki 3 sayfayı silmek istiyorum", "delete-pages"],
  ["pdf sayfa sıralaması değiştirme", "organize-pdf"],
  ["sayfalar yan duruyor", "rotate-pdf"],
  ["pdf döndürme ve kaydetme", "rotate-pdf"],
  ["pdf boyutu küçültme 1 mb olarak", "compress"],
  ["pdf sıkıştır", "compress"],
  ["compress pdf", "compress"],
  ["pfd kucultme", "compress"],
  ["pdf sıkıstrma", "compress"],
  ["fotoğraf boyutu küçültme 100 kb", "gorsel-sikistir"],
  ["resim boyutlandırma", "gorsel-boyutlandir"],
  ["pdf word çevirme", "pdf-to-word"],
  ["pdf yi worde nasıl çeviririm", "pdf-to-word"],
  ["PDF'yi Word'e dönüştür", "pdf-to-word"],
  ["word dosyasını pdf yapma", "word-to-pdf"],
  ["word'ü pdf yapmak", "word-to-pdf"],
  ["convert word to pdf", "word-to-pdf"],
  ["pdf excel çevirme", "pdf-to-excel"],
  ["excel tablosunu pdf yapma", "excel-to-pdf"],
  ["sunum dosyasını pdf yapma", "ppt-to-pdf"],
  ["pdf powerpoint çevirme", "pdf-to-ppt"],
  ["pdf jpg çevirme", "pdf-to-image"],
  ["jpg pdf yapma", "image-to-pdf"],
  ["fotoğrafı pdf yapma", "image-to-pdf"],
  ["resimleri birleştirip pdf yapma", "image-to-pdf"],
  ["pdf udf çevirme", "pdf-to-udf"],
  ["udf pdf çevirme", "udf-to-pdf"],
  ["word udf yapma", "word-to-udf"],
  ["udf word dönüştürücü", "udf-to-word"],
  ["udf dosya açma", "udf-viewer"],
  ["jpg udf ye çevir", "image-to-udf"],
  ["epub pdf çevirme", "epub-to-pdf"],
  ["pdf epub dönüştürücü", "pdf-to-epub"],
  ["telefonla belge tarama", "belge-tara"],
  ["pdf imza atma", "pdf-imzala"],
  ["sözleşmeyi karşı tarafa imzalatmak istiyorum", "imza-iste"],
  ["pdf yazı değiştirme", "pdf-duzenle"],
  ["pdf üzerine not alma", "pdf-yorumla"],
  ["pdf altını çizme", "pdf-yorumla"],
  ["pdf şifreleme", "encrypt"],
  ["pdf şifre kaldırma", "unlock-pdf"],
  ["pdf filigran ekleme", "watermark"],
  ["pdf sayfa numarası ekleme", "page-numbers"],
  ["pdf özet çıkarma", "pdf-ozetle"],
  ["pdf türkçeye çevirme", "pdf-ceviri"],
  ["pdf den test oluşturma", "pdf-sinav-olustur"],
  ["iki pdf karşılaştırma", "pdf-karsilastir"],
  ["kira sözleşmesi inceleme", "sozlesme-denetci"],
  ["vesikalık fotoğraf yapma", "ai-fotograf-studyosu"],
  ["cv hazırlama ücretsiz", "cv-olustur"],
  ["özgeçmiş oluşturma", "cv-olustur"],
  ["resimdeki yazıyı metne çevirme", "taranmis-pdf-ocr"],
  ["aranabilir pdf yapma", "aranabilir-pdf"],
  ["pdf den resim çıkarma", "extract-images"],
  ["pdf ekran görüntüsü alma", "pdf-kesit-al"],
  ["pdf siyah beyaz yapma", "grayscale-pdf"],
  ["a3 pdf a4 yapma", "resize-pdf"],
  ["dikey pdf yatay yapma", "pdf-yatay-yap"],
  ["pdf form doldurma", "form-doldur"],
  ["pdf e qr kod ekleme", "pdf-qr-ekle"],
  ["pdf kitapçık yapma", "sayfa-duzeni"],
  ["kimlik ön arka tek sayfa", "kimlik-karti-tek-sayfa"],
  ["pdf sesli okuma türkçe", "pdf-sesli-oku"],
  ["bozuk pdf onarma", "repair-pdf"],
  ["pdf açılmıyor", "repair-pdf"],
  ["pdf meta veri silme", "ustveri-temizle"],
  ["tc kimlik numarasını karartmak istiyorum", "hassas-veri-gizle"],
  ["dilekçe örneği", "dilekce-sablonlari"],
  ["fatura bilgilerini excele aktarma", "pdf-veri-cikar"],
  // Gerçek arama önerileriyle yapılan taramada yanlış çıkanlar
  ["pdf kilit açma", "unlock-pdf"],
  ["pdf resim çıkarma", "extract-images"],
  ["extract images from pdf", "extract-images"],
  ["pdf word karşılaştırma", "pdf-karsilastir"],
  ["vesikalık fotoğraf yapma yapay zeka", "ai-fotograf-studyosu"],
  ["metni sese çevirme türkçe", "pdf-sesli-oku"],
  ["pdf udf ye nasıl çevrilir", "pdf-to-udf"],
  ["pdf imzalatma", "imza-iste"],
  ["change text in pdf", "pdf-duzenle"],
  ["highlight pdf document", "pdf-yorumla"],
  ["compare pdf documents", "pdf-karsilastir"],
  ["scan document to pdf", "belge-tara"],
  ["remove pdf password protection", "unlock-pdf"],
  ["pdfa çevirme", "pdf-to-pdfa"],
  ["pdf tablo çıkarma", "pdf-to-excel"],
  ["pdf ekran görüntüsü", "pdf-kesit-al"],
];

describe("araç bulucu", () => {
  it.each(CASES)("%s → %s", (text, expected) => {
    const r = findTools(text);
    expect(r.kind === "tools" ? r.ids[0] : r).toBe(expected);
  });

  it("olmayan işte yanlış araca göndermez", () => {
    expect(findTools("pdf filigran kaldırma")).toMatchObject({ kind: "not-offered", id: "watermark-remove" });
    expect(findTools("pdf şifresini unuttum")).toMatchObject({ kind: "not-offered", id: "password-recover" });
    expect(findTools("e-imza ile imzalamak istiyorum")).toMatchObject({ kind: "not-offered", id: "e-signature" });
  });

  it.each([
    ["Elimde bir pdf dosyası var ve yazıları küçük onları büyütmek istiyorum", "text-too-small"],
    ["pdf deki yazılar çok küçük", "text-too-small"],
    ["punto büyütmek istiyorum", "text-too-small"],
    ["yazı boyutunu küçültmek istiyorum", "text-too-big"],
    ["telefonda okuyamıyorum sürekli yaklaştırıyorum", "phone-reading"],
    ["belge çok uzun okumaya vaktim yok", "too-long"],
    ["belge ingilizce anlamıyorum", "foreign-language"],
    ["yazdırırken çok kağıt harcıyor", "print-cheaper"],
    ["çıktıda kenarlar kesiliyor", "print-cut-off"],
    ["yazıyı kopyalayamıyorum", "cannot-copy"],
    ["belgede ismim yanlış yazılmış", "mistake"],
    ["kimse değiştiremesin istiyorum", "protect-from-change"],
    ["sistem dosyamı kabul etmiyor", "upload-rejected"],
    ["iş başvurusu yapacağım", "job-application"],
    ["tarama çok soluk çıkmış", "faint-scan"],
    ["pdf'ime sayfa eklemek istiyorum", "add-page"],
    ["yazıcım yok ama imzalamam lazım", "sign-without-printer"],
    ["elimde kağıt evrak var", "paper-to-digital"],
    ["çok fazla dosya göndereceğim", "many-files"],
    ["sınava çalışıyorum", "study"],
    ["direkt pdf yapabiliyor muyuz yoksa word'de yazıp mı çevirmek gerekiyor", "create-from-scratch"],
    ["sıfırdan pdf oluşturmak istiyorum", "create-from-scratch"],
    ["boş bir pdf açıp yazı yazmak istiyorum", "create-from-scratch"],
    ["yazdıramıyorum yazıcı hata veriyor", "cannot-print"],
    ["dosya maile sığmıyor", "email-too-big"],
    ["pdf çok yavaş açılıyor", "slow-to-open"],
    ["taradığım dosya çok büyük", "scan-too-big"],
    ["tarama eğri çıktı", "bad-scan"],
    ["dosyam çok büyük mail ile gönderemiyorum", "email-too-big"],
    ["içinde kelime arayamıyorum", "search-in-scan"],
    ["sözleşmeyi anlamıyorum imzalamadan önce kontrol etmek istiyorum", "contract-risk"],
    ["form doldurmam lazım", "fill-form"],
    ["dilekçe yazmam lazım", "petition"],
    ["uyap yükleyemiyorum", "uyap-upload"],
    ["e-devlet dosya kabul etmiyor", "official-upload"],
    ["çift taraflı taradım sayfalar ayrı", "duplex-scan"],
    ["boş sayfaları silmek istiyorum", "blank-pages"],
    ["belgeye onaylandı damgası basmak istiyorum", "stamp-approved"],
    ["gözlerim yoruluyor dinlemek istiyorum", "eyes-tired"],
    ["telefon uygulaması var mı", "mobile-app"],
  ])("dert cümlesi: %s → %s", (text, id) => {
    expect(findTools(text)).toMatchObject({ kind: "advice", id });
  });

  it("durumlardaki araçların hepsi katalogda", () => {
    const catalog = new Set(TOOLS.map((t) => t.id));
    expect(SITUATIONS.flatMap((s) => s.tools).filter((id) => !catalog.has(id))).toEqual([]);
  });

  it("belirsiz dönüştürmede hangi biçim olduğunu sorar", () => {
    expect(findTools("pdf dönüştürme").kind).toBe("convert-ask");
  });

  it("araç dışı soruları tanır", () => {
    expect(findTools("merhaba")).toEqual({ kind: "topic", id: "greeting" });
    expect(findTools("fiyatlarınız nedir")).toEqual({ kind: "topic", id: "price" });
    expect(findTools("dosyalarım güvende mi")).toEqual({ kind: "topic", id: "privacy" });
  });

  it("ilgisiz yazıda uydurmaz", () => {
    expect(findTools("bugün hava çok güzel")).toEqual({ kind: "none" });
    expect(findTools("asdfgh")).toEqual({ kind: "none" });
    expect(findTools("")).toEqual({ kind: "none" });
  });

  it("her katalog aracının ifadesi var ve sözlükte olmayan araç yok", () => {
    const catalog = new Set(TOOLS.map((t) => t.id));
    const converted = /-to-/;
    expect(TOOLS.filter((t) => !PHRASES[t.id] && !converted.test(t.id)).map((t) => t.id)).toEqual([]);
    const referenced = [...Object.keys(PHRASES), ...Object.values(NOT_OFFERED).flatMap((n) => n.instead)];
    expect(referenced.filter((id) => !catalog.has(id))).toEqual([]);
  });

  it("katalogdaki her araç kendi adıyla bulunur (TR ve EN)", () => {
    const misses: string[] = [];
    for (const t of TOOLS) {
      for (const name of [t.tr.name, t.en.name]) {
        const r = findTools(name);
        if (!("ids" in r) || !r.ids.includes(t.id)) misses.push(`${t.id}: ${name}`);
      }
    }
    expect(misses).toEqual([]);
  });
});

describe("panelden öğretilen kurallar", () => {
  it("öğretilen cümle araca gider, benzer yazım da yakalanır; sıfırlanınca kaybolur", async () => {
    const { setLearnedRules } = await import("../lib/toolFinder/engine");
    expect(findTools("kedimi yıkamak istiyorum").kind).toBe("none");
    setLearnedRules([{ phrase: "kedimi yıkamak istiyorum", toolIds: ["merge", "silinmis-arac"] }]);
    const r = findTools("Kedimi yikamak istiyorum!");
    expect(r.kind === "tools" ? r.ids : r).toEqual(["merge"]);
    setLearnedRules([]);
    expect(findTools("kedimi yıkamak istiyorum").kind).toBe("none");
  });
});

describe("Patron'un yazdığı cevap + sayfa hedefi", () => {
  it("hesap nasıl açarım → cevap ve kayıt sayfası", async () => {
    const { setLearnedRules, findTools } = await import("../lib/toolFinder/engine");
    setLearnedRules([{ phrase: "hesap nasıl açarım", toolIds: [], answer: "Üye olmak ücretsiz.", target: "page:signup" }]);
    expect(findTools("hesap nasıl açarım")).toEqual({ kind: "taught", ids: [], answer: "Üye olmak ücretsiz.", target: "page:signup" });
    expect(findTools("merhaba hesap nasıl açarım acaba").kind).toBe("taught");
    setLearnedRules([]);
  });
});
