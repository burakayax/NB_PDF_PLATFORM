/**
 * TAM CÜMLE TARAMASI — insanların robota gerçekten yazacağı biçimde, her araç için çeşitli cümleler.
 * Kural: doğru araç robotun önerdiği araçlar arasında olmalı (tools / advice / convert-ask / guess).
 */
import { describe, expect, it } from "vitest";
import { findTools } from "../lib/toolFinder/engine";

export const SENTENCES: Record<string, string[]> = {
  "ses-yaziya-cevirme": ["ses kaydını yazıya çevirmek istiyorum", "mp3 dosyasını yazıya dökmek istiyorum", "konuşmayı yazıya çevir", "videodaki konuşmayı yazıya çevirmek istiyorum", "toplantı kaydının transkriptini çıkarmak istiyorum", "audio to text", "speech to text"],
  "pdf-ozetle": ["PDF dosyam var kısaca özetini çıkarmak istiyorum", "uzun bir raporu özetler misiniz", "belgenin ana fikrini öğrenmek istiyorum", "bu pdf'in özeti lazım", "summarize my pdf document"],
  "pdf-sohbet": ["PDF dosyama soru sormak istiyorum", "belgenin içinde ne yazıyor diye sormak istiyorum", "pdf ile sohbet etmek istiyorum", "dosyayla konuşabilir miyim", "ask questions about my pdf"],
  "pdf-ceviri": ["PDF dosyamı İngilizceye çevirmek istiyorum", "belgeyi Türkçeye çevirmem lazım", "yabancı dildeki pdf'i çevirmek istiyorum", "pdf çevirisi yapmak istiyorum", "translate my pdf to english"],
  "pdf-sinav-olustur": ["PDF dosyamdan test soruları üretmek istiyorum", "ders notlarımdan sınav hazırlamak istiyorum", "belgeden soru oluşturmak istiyorum", "çoktan seçmeli soru çıkarmak istiyorum", "generate quiz questions from pdf"],
  "pdf-karsilastir": ["iki PDF dosyasını karşılaştırmak istiyorum", "iki sürüm arasında ne değişmiş görmek istiyorum", "pdf farklarını bulmak istiyorum", "belgenin eski ve yeni halini kıyaslamak istiyorum", "compare two pdf files"],
  "sozlesme-denetci": ["sözleşmedeki riskli maddeleri bulmak istiyorum", "sözleşmeyi imzalamadan önce kontrol ettirmek istiyorum", "kira sözleşmemi incelemek istiyorum", "sözleşme analizi yapmak istiyorum", "review my contract for risks"],
  "ai-fotograf-studyosu": ["fotoğrafımı profesyonel yapmak istiyorum", "vesikalık fotoğraf hazırlamak istiyorum", "fotoğrafımın arka planını değiştirmek istiyorum", "özgeçmiş için fotoğraf düzenlemek istiyorum", "make a professional headshot photo"],
  "pdf-veri-cikar": ["PDF'ten fatura bilgilerini çıkarmak istiyorum", "belgedeki verileri tabloya dökmek istiyorum", "pdf'ten veri almak istiyorum", "fişlerden tutarları çekmek istiyorum", "extract data from pdf invoices"],
  "ai-toplu-islem": ["birçok PDF'i yapay zekayla toplu işlemek istiyorum", "yüzlerce belgeyi aynı anda özetlemek istiyorum", "toplu yapay zeka işlemi yapmak istiyorum", "bulk process many pdfs with ai"],
  "taranmis-pdf-ocr": ["taranmış PDF'in yazısını okumak istiyorum", "resimden yazı çıkarmak istiyorum", "taranmış belgeyi düzenlenebilir metne çevirmek istiyorum", "ocr yapmak istiyorum", "extract text from scanned pdf"],
  "aranabilir-pdf": ["taranmış PDF'i aranabilir hale getirmek istiyorum", "pdf içinde kelime arayabilmek istiyorum", "taranan belgede arama yapmak istiyorum", "make my scanned pdf searchable"],
  "pdf-duzenle": ["PDF dosyamdaki yazıyı değiştirmek istiyorum", "pdf içindeki metni düzenlemek istiyorum", "belgeye yazı eklemek istiyorum", "PDF'te yanlış yazılmış kelimeyi düzeltmek istiyorum", "edit text in my pdf"],
  "cv-olustur": ["özgeçmiş hazırlamak istiyorum", "CV oluşturmak istiyorum", "iş başvurusu için cv yapmak istiyorum", "hazır cv şablonu istiyorum", "create a resume"],
  "pdf-imzala": ["PDF dosyasını imzalamak istiyorum", "belgeye imzamı eklemek istiyorum", "sözleşmeyi dijital olarak imzalamak istiyorum", "ıslak imzamı pdf'e koymak istiyorum", "sign my pdf"],
  "pdf-yorumla": ["PDF'te önemli yerleri vurgulamak istiyorum", "belgeye not eklemek istiyorum", "pdf üzerine çizim yapmak istiyorum", "metni fosforlu kalemle işaretlemek istiyorum", "highlight text in pdf"],
  merge: ["birden fazla PDF dosyasını tek dosyada birleştirmek istiyorum", "elimde üç pdf var hepsini birleştirmek istiyorum", "iki belgeyi tek pdf yapmak istiyorum", "dosyaları art arda eklemek istiyorum", "combine multiple pdf files into one"],
  split: ["PDF dosyamdaki sayfaları ayrı ayrı almak istiyorum", "pdf'i bölmek istiyorum", "belgeden sadece 3-5. sayfaları almak istiyorum", "her sayfayı ayrı dosya yapmak istiyorum", "split pdf into separate pages"],
  "organize-pdf": ["PDF sayfalarının sırasını değiştirmek istiyorum", "sayfaları yeniden düzenlemek istiyorum", "sayfaları sürükleyip sıralamak istiyorum", "reorder pages in my pdf"],
  "delete-pages": ["PDF'ten bazı sayfaları silmek istiyorum", "belgeden gereksiz sayfaları çıkarmak istiyorum", "ilk sayfayı kaldırmak istiyorum", "delete pages from pdf"],
  "rotate-pdf": ["PDF sayfaları ters duruyor düzeltmek istiyorum", "belgeyi döndürmek istiyorum", "sayfaları 90 derece çevirmek istiyorum", "taradığım sayfalar yan çıkmış", "rotate my pdf"],
  "pdf-kesit-al": ["PDF'ten bir bölümün görüntüsünü almak istiyorum", "sayfanın bir kısmını resim olarak kaydetmek istiyorum", "pdf'ten ekran alıntısı almak istiyorum", "crop a region of pdf as image"],
  compress: ["PDF dosyamın boyutunu küçültmek istiyorum", "dosya çok büyük mail ile gönderemiyorum", "pdf'i sıkıştırmak istiyorum", "dosya boyutunu 2 mb'a düşürmek istiyorum", "reduce pdf file size"],
  "gorsel-sikistir": ["fotoğrafın boyutunu küçültmek istiyorum", "resmi sıkıştırmak istiyorum", "jpg dosyamı küçültmek istiyorum", "compress my image"],
  "gorsel-boyutlandir": ["fotoğrafı belirli bir boyuta getirmek istiyorum", "resmin ölçülerini değiştirmek istiyorum", "görseli yeniden boyutlandırmak istiyorum", "resize an image"],
  "extract-images": ["PDF dosyam var içerisindeki fotoğrafları almak istiyorum", "pdf'teki resimleri ayrı dosya olarak kaydetmek istiyorum", "belgedeki görselleri çıkarmak istiyorum", "pdf'den görselleri indirmek istiyorum", "extract images from pdf"],
  "page-numbers": ["PDF'e sayfa numarası eklemek istiyorum", "sayfaları numaralandırmak istiyorum", "belgeye sayfa numarası koymak istiyorum", "add page numbers to pdf"],
  watermark: ["PDF'e filigran eklemek istiyorum", "belgeye gizli yazısı basmak istiyorum", "her sayfaya logo koymak istiyorum", "taslak damgası eklemek istiyorum", "add a watermark to my pdf"],
  "imza-iste": ["başkasından PDF'i imzalamasını istemek istiyorum", "müşteriye imza için belge göndermek istiyorum", "imza talebi göndermek istiyorum", "request a signature from someone"],
  "tiff-to-pdf": ["TIFF dosyamı PDF yapmak istiyorum", "tif resmini pdf'e çevirmek istiyorum", "convert tiff to pdf"],
  "pdf-ust-alt-bilgi": ["PDF'e üst bilgi eklemek istiyorum", "her sayfanın altına tarih yazmak istiyorum", "belgeye alt bilgi koymak istiyorum", "add header and footer to pdf"],
  "pdf-sesli-oku": ["PDF'i sesli dinlemek istiyorum", "belgeyi bana okuyabilir misiniz", "metni sese çevirmek istiyorum", "pdf'i seslendirmek istiyorum", "read my pdf aloud"],
  "kimlik-karti-tek-sayfa": ["kimliğimin ön ve arka yüzünü tek sayfada yazdırmak istiyorum", "kimlik fotokopisi çıkarmak istiyorum", "nüfus cüzdanı ön arka tek sayfa", "ehliyetin iki yüzünü tek kağıda sığdırmak istiyorum", "id card front and back on one page"],
  "sayfa-duzeni": ["bir kağıda dört sayfa sığdırmak istiyorum", "pdf'i kitapçık olarak yazdırmak istiyorum", "kağıt tasarrufu için sayfaları küçültüp yan yana koymak istiyorum", "print multiple pages per sheet"],
  "pdf-to-pdfa": ["PDF'i PDF/A formatına çevirmek istiyorum", "arşiv için pdf/a yapmak istiyorum", "noter için pdfa gerekiyor", "convert pdf to pdf/a"],
  "pdf-qr-ekle": ["PDF'e QR kod eklemek istiyorum", "belgeye karekod koymak istiyorum", "add a qr code to pdf"],
  "pdf-birlestir-icindekiler": ["PDF'leri birleştirip içindekiler sayfası eklemek istiyorum", "birleştirilmiş belgeye içindekiler tablosu koymak istiyorum", "merge pdfs with a table of contents"],
  "ustveri-temizle": ["PDF'in gizli bilgilerini temizlemek istiyorum", "belgenin meta verisini silmek istiyorum", "yazar bilgisi görünmesin istiyorum", "remove metadata from pdf"],
  "form-doldur": ["PDF formunu doldurmak istiyorum", "başvuru formunu bilgisayarda doldurmam lazım", "pdf'teki kutucukları doldurmak istiyorum", "fill out a pdf form"],
  "grayscale-pdf": ["PDF'i siyah beyaz yapmak istiyorum", "renkli belgeyi gri tonlamaya çevirmek istiyorum", "yazdırırken mürekkep harcamasın siyah beyaz olsun", "convert pdf to black and white"],
  "resize-pdf": ["PDF sayfa boyutunu A4 yapmak istiyorum", "sayfaları A3'e büyütmek istiyorum", "belgenin kağıt boyutunu değiştirmek istiyorum", "change pdf page size"],
  "flip-pdf": ["PDF'i aynalamak istiyorum", "sayfaları ters çevirmek istiyorum ayna görüntüsü", "mirror a pdf"],
  "pdf-yatay-yap": ["PDF'i yatay yapmak istiyorum", "dikey sayfaları yatay hale getirmek istiyorum", "make pdf landscape"],
  "alternate-mix-pdf": ["çift taraflı taradığım iki dosyayı sırayla birleştirmek istiyorum", "ön yüzleri ve arka yüzleri ayrı taradım sıraya dizmek istiyorum", "interleave two pdfs"],
  "deskew-pdf": ["taradığım sayfa eğri çıkmış düzeltmek istiyorum", "eğri taramayı düzeltmek istiyorum", "yamuk taranan pdf'i düzeltmek istiyorum", "straighten a skewed scan"],
  "flatten-pdf": ["PDF'i düzleştirmek istiyorum", "form alanlarını sabitleyip değiştirilemez yapmak istiyorum", "flatten pdf"],
  "pdf-to-word": ["PDF'i Word'e çevirmek istiyorum", "pdf dosyamı düzenlenebilir word belgesi yapmak istiyorum", "pdf'ten docx'e dönüştürmek istiyorum", "convert pdf to word"],
  "word-to-pdf": ["Word dosyamı PDF yapmak istiyorum", "docx'i pdf'e çevirmek istiyorum", "word belgesini pdf olarak kaydetmek istiyorum", "convert word to pdf"],
  "pdf-to-excel": ["PDF'teki tabloyu Excel'e aktarmak istiyorum", "pdf'i excel'e çevirmek istiyorum", "pdf tablosunu xlsx yapmak istiyorum", "convert pdf to excel"],
  "excel-to-pdf": ["Excel dosyamı PDF yapmak istiyorum", "xlsx'i pdf'e çevirmek istiyorum", "tabloyu pdf olarak kaydetmek istiyorum", "convert excel to pdf"],
  "pdf-to-ppt": ["PDF'i PowerPoint sunumuna çevirmek istiyorum", "pdf'ten pptx yapmak istiyorum", "convert pdf to powerpoint"],
  "ppt-to-pdf": ["PowerPoint sunumumu PDF yapmak istiyorum", "pptx'i pdf'e çevirmek istiyorum", "sunumu pdf olarak kaydetmek istiyorum", "convert powerpoint to pdf"],
  "pdf-to-image": ["PDF sayfalarını resme çevirmek istiyorum", "pdf'i jpg yapmak istiyorum", "belgeyi png olarak kaydetmek istiyorum", "convert pdf to jpg"],
  "image-to-pdf": ["fotoğrafları PDF yapmak istiyorum", "jpg resimleri tek pdf'te toplamak istiyorum", "galerideki resimleri pdf'e çevirmek istiyorum", "convert images to pdf"],
  "belge-tara": ["telefonumla belge taramak istiyorum", "kamerayla evrakı pdf'e çevirmek istiyorum", "kağıdın fotoğrafını çekip pdf yapmak istiyorum", "scan a document with my phone"],
  "html-to-pdf": ["web sayfasını PDF yapmak istiyorum", "html dosyasını pdf'e çevirmek istiyorum", "internet sayfasını pdf olarak kaydetmek istiyorum", "convert html to pdf"],
  "pdf-to-text": ["PDF'ten metni almak istiyorum", "pdf'i txt dosyasına çevirmek istiyorum", "pdf içindeki yazıyı kopyalamak istiyorum", "convert pdf to text"],
  "txt-to-pdf": ["txt dosyasını PDF yapmak istiyorum", "metin belgesini pdf'e çevirmek istiyorum", "convert text file to pdf"],
  "markdown-to-pdf": ["Markdown dosyamı PDF yapmak istiyorum", "md dosyasını pdf'e çevirmek istiyorum", "convert markdown to pdf"],
  "rtf-to-pdf": ["RTF dosyamı PDF yapmak istiyorum", "rtf belgesini pdf'e çevirmek istiyorum", "convert rtf to pdf"],
  "odt-to-pdf": ["ODT dosyamı PDF yapmak istiyorum", "libreoffice belgesini pdf'e çevirmek istiyorum", "convert odt to pdf"],
  "epub-to-pdf": ["EPUB kitabı PDF yapmak istiyorum", "e-kitabı pdf'e çevirmek istiyorum", "convert epub to pdf"],
  "pdf-to-epub": ["PDF'i EPUB yapmak istiyorum", "pdf'i e-kitap formatına çevirmek istiyorum", "convert pdf to epub"],
  "pdf-to-markdown": ["PDF'i Markdown'a çevirmek istiyorum", "pdf'ten md dosyası yapmak istiyorum", "convert pdf to markdown"],
  encrypt: ["PDF dosyama şifre koymak istiyorum", "belgeyi parolayla korumak istiyorum", "pdf'i şifrelemek istiyorum", "password protect my pdf"],
  "unlock-pdf": ["PDF'in şifresini kaldırmak istiyorum", "şifreli pdf'i açmak istiyorum", "şifreyi biliyorum ama her seferinde sormasın", "remove password from pdf"],
  "hassas-veri-gizle": ["PDF'te kimlik numarasını karartmak istiyorum", "belgedeki iban ve isimleri gizlemek istiyorum", "kişisel bilgileri silmek istiyorum", "redact sensitive information in pdf"],
  "udf-to-pdf": ["UDF dosyasını PDF yapmak istiyorum", "uyap udf'sini pdf'e çevirmek istiyorum", "convert udf to pdf"],
  "pdf-to-udf": ["PDF'i UDF yapmak istiyorum", "uyap'a yüklemek için pdf'i udf'ye çevirmek istiyorum", "convert pdf to udf"],
  "word-to-udf": ["Word dosyasını UDF yapmak istiyorum", "docx'i udf formatına çevirmek istiyorum", "convert word to udf"],
  "udf-to-word": ["UDF dosyasını Word'e çevirmek istiyorum", "udf'yi docx yapmak istiyorum", "convert udf to word"],
  "udf-viewer": ["UDF dosyasını açmak istiyorum", "udf görüntülemek istiyorum", "udf dosyası nasıl açılır", "open udf file"],
  "e-basvuru-uyumluluk": ["PDF'im e-başvuru sistemine uygun mu kontrol etmek istiyorum", "başvuru portalı pdf'imi kabul etmiyor uygunluk kontrolü", "pdf boyut ve a4 sınırına uyuyor mu bakmak istiyorum", "check pdf for application portal limits"],
  "dilekce-sablonlari": ["dilekçe yazmak istiyorum", "hazır dilekçe şablonu arıyorum", "itiraz dilekçesi hazırlamak istiyorum", "petition template"],
  "image-to-udf": ["resmi UDF yapmak istiyorum", "tiff dosyasını udf'ye çevirmek istiyorum", "convert image to udf"],
  "repair-pdf": ["PDF dosyam açılmıyor onarmak istiyorum", "bozuk pdf'i kurtarmak istiyorum", "dosya hata veriyor açılmıyor", "repair a corrupted pdf"],
};

/** İkinci grup: kısa, dağınık, günlük konuşma biçimi (kelime odaklı eşleşmenin sınavı). */
const SHORT: [string, string][] = [
 ["merge","sayfaları birleştirsem"],["merge","bunları tek dosya yapabilir miyim"],["merge","iki pdf'i yapıştırmak"],["merge","dosyaları ekleyip tek parça yapmak"],["merge","cv ile ekleri birleştirmek"],
 ["split","pdf'i parçalara ayırmak"],["split","sadece 5. sayfa lazım"],["split","bir sayfayı dosyadan çekmek"],["split","bölümlere ayır"],["split","sayfaları kesmek"],
 ["compress","dosya çok ağır küçülsün"],["compress","mb düşürmek istiyorum"],["compress","hafifletmek istiyorum pdf'i"],["compress","e-postaya sığmıyor"],["compress","boyutu azalt"],
 ["pdf-to-word","pdf'i düzenlenebilir hale getirmek"],["pdf-to-word","word olarak almak istiyorum"],["pdf-to-word","pdf yi worde"],["pdf-to-word","doc'a çevir"],
 ["pdf-to-excel","tabloyu excel olarak almak"],["pdf-to-excel","pdf'ten xls"],["image-to-pdf","fotoğrafı pdf yap"],["image-to-pdf","resimleri pdf'te toplamak"],["image-to-pdf","jpeg'i pdf'e"],
 ["pdf-to-image","pdf'i jpeg yap"],["pdf-to-image","sayfayı fotoğraf olarak kaydet"],["pdf-to-image","pdf'ten png"],
 ["extract-images","pdf'teki fotoğrafları kaydetmek"],["extract-images","belgedeki resimleri almak"],["extract-images","içindeki görselleri çekmek"],["extract-images","pdf resimleri indir"],
 ["encrypt","şifre koy"],["encrypt","parola ile kilitle"],["encrypt","başkası açmasın"],["unlock-pdf","şifreyi kaldır"],["unlock-pdf","kilidi aç şifre biliyorum"],
 ["rotate-pdf","sayfa ters"],["rotate-pdf","yan duruyor"],["rotate-pdf","döndür"],["delete-pages","sayfa sil"],["delete-pages","ilk sayfayı at"],["delete-pages","sayfaları çıkar"],
 ["organize-pdf","sayfa sırası değiştir"],["organize-pdf","sayfaları karıştır sırala"],["pdf-imzala","imza at"],["pdf-imzala","imzamı eklemek"],["pdf-imzala","pdf imzalama"],
 ["watermark","filigran koy"],["watermark","logo basmak her sayfaya"],["page-numbers","sayfa numarası ver"],["page-numbers","numaralandır"],
 ["pdf-duzenle","pdf'te yazıyı düzelt"],["pdf-duzenle","metni değiştir"],["pdf-duzenle","pdf içinde yazı yazmak"],["pdf-duzenle","yazıyı sil"],
 ["taranmis-pdf-ocr","taranmış belgeyi okut"],["taranmis-pdf-ocr","ocr"],["taranmis-pdf-ocr","fotoğraftan yazı al"],["belge-tara","evrak tara"],["belge-tara","kamerayla tara"],
 ["pdf-ozetle","özet çıkar"],["pdf-ozetle","kısalt anlat"],["pdf-sohbet","belgeye soru sor"],["pdf-ceviri","pdf'i çevir ingilizce"],["pdf-ceviri","belgeyi almancaya çevirmek"],
 ["word-to-pdf","word'ü pdf yap"],["word-to-pdf","docx pdf"],["excel-to-pdf","excel'i pdf yap"],["ppt-to-pdf","sunumu pdf yap"],["pdf-to-ppt","pdf'i sunuma çevir"],
 ["html-to-pdf","web sayfasını pdf kaydet"],["pdf-to-text","pdf'ten yazıyı kopyala"],["pdf-to-text","txt'ye çevir"],
 ["form-doldur","formu doldur"],["grayscale-pdf","siyah beyaz yap"],["grayscale-pdf","renksiz olsun"],["resize-pdf","a4 yap"],["resize-pdf","sayfa boyutunu değiştir"],
 ["pdf-yatay-yap","yatay yap"],["pdf-sesli-oku","sesli oku"],["pdf-sesli-oku","dinlemek istiyorum"],["cv-olustur","cv hazırla"],["cv-olustur","özgeçmiş yap"],
 ["kimlik-karti-tek-sayfa","kimlik fotokopisi"],["kimlik-karti-tek-sayfa","ehliyet ön arka"],["ustveri-temizle","metadata sil"],["hassas-veri-gizle","tc kimlik no karart"],
 ["repair-pdf","pdf bozuk"],["repair-pdf","açılmıyor"],["deskew-pdf","eğri tarama"],["pdf-karsilastir","iki pdf farkı"],["sozlesme-denetci","sözleşme incele"],
 ["pdf-yorumla","vurgula"],["pdf-yorumla","not ekle pdf'e"],["pdf-qr-ekle","qr kod ekle"],["pdf-ust-alt-bilgi","üst bilgi alt bilgi"],["udf-to-pdf","udf'yi pdf'e"],["pdf-to-udf","uyap için udf"],
 ["flatten-pdf","düzleştir"],["pdf-to-pdfa","pdf/a"],["gorsel-sikistir","jpg küçült"],["gorsel-boyutlandir","fotoğraf boyutlandır"],["imza-iste","imza talep et"],
];

const cases = [...SHORT, ...Object.entries(SENTENCES).flatMap(([id, list]) => list.map((s) => [id, s] as [string, string]))].map(([id, s]) => [id, s] as const);
const unusedCases = 0;

void unusedCases;

function suggested(text: string): string[] {
  const r = findTools(text);
  return r.kind === "tools" || r.kind === "advice" || r.kind === "guess" || r.kind === "convert-ask" || r.kind === "not-offered" ? r.ids : [];
}

describe("tam cümle taraması", () => {
  it.each(cases)("%s ← %s", (id, text) => {
    expect(suggested(text)).toContain(id);
  });
});

describe("iki işi birden anlatan cümle", () => {
  it("her iki işin aracı da önerilir", () => {
    expect(suggested("pdf içindeki resimleri çıkarıp birleştirmek istiyorum")).toEqual(expect.arrayContaining(["extract-images", "merge"]));
    expect(suggested("pdf'i sıkıştır ve şifrele")).toEqual(expect.arrayContaining(["compress", "encrypt"]));
  });
  it("resmî kurum ile resim karışmaz", () => {
    expect(suggested("resmi sıkıştırmak istiyorum")).toContain("gorsel-sikistir");
    expect(findTools("resmi kurum yazısı").kind).not.toBe("none");
  });
});
