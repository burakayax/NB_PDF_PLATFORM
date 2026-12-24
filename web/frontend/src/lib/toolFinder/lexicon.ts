/**
 * ARAÇ BULUCU SÖZLÜĞÜ — robotun anladığı ifadeler (yapay zekâ YOK).
 *
 * Yazım biçimi: her satır bir ifade; ifadedeki TÜM kelimeler cümlede geçmelidir (sıra serbest).
 *  • kelime        → kökle başlayan her kelime ("kucult" → küçültme, küçültmek, küçültülür)
 *  • a|b|c         → seçeneklerden biri
 *  • =kelime       → yalnız tam kelime (kısa kökler için)
 * Türkçe karakter yazılmaz (ş→s, ı→i …); eşleştirme öncesi cümle de aynı biçime indirilir.
 * İngilizce ve Türkçe ifadeler aynı listededir: ziyaretçi hangi dilde yazarsa yazsın bulunur.
 *
 * Kaynak: araç kataloğu + Google arama önerileri (2026-12-08, TR ve EN).
 */

import { MEDIA_PHRASES } from "./lexiconMedia";

export const PHRASES: Record<string, string[]> = {
  ...MEDIA_PHRASES,
  // ── Birleştir / böl / sayfa işleri ────────────────────────────────────────
  merge: [
    "birlestir", "=merge", "=combine", "tek dosya yap|topla|getir|haline", "tek pdf olarak|halinde", "tek dosyada|dosyaya topla",
    "pdf ekle|ilistir pdf", "ust uste ekle", "dosyalari birlesti", "arka arkaya", "join pdf", "into one",
  ],
  split: [
    "bol|bolme|bolmek|bolucu|bolun", "ayir|ayirma|ayirmak", "parcala|parcalara", "ayri ayri", "tek tek sayfa", "sayfa tek tek",
    "sayfa ayir|ayri|ayikla", "sayfa cikar|cikart|almak|alma|cek", "ikiye bol|ayir", "sayfalar ayri", "bazi|belirli|sectigim sayfa",
    "aradan sayfa", "=split", "extract page", "separate page",
  ],
  "delete-pages": [
    "sayfa sil|silme|silmek", "sayfa kaldir", "sayfa cikar|cikart", "bos sayfa", "gereksiz|fazla sayfa", "istemedigim sayfa",
    "sayfa atmak|at", "delete page", "remove page",
  ],
  "organize-pdf": [
    "sayfa sirala|sira|sirasi", "sayfa yer degistir", "sayfa tasi|kaydir", "sayfa duzenle sira", "sirasini degistir",
    "sayfa karisik", "ters sirala", "reorder", "rearrange", "organize page", "sort page",
  ],
  "rotate-pdf": [
    "dondur", "ters cevir", "yan duruyor|donmus|cikmis|gorunuyor", "ters duruyor|donmus|cikmis|taranmis", "bas asagi", "sayfa cevir dik",
    "90|180 derece", "yamuk dondur", "=rotate", "upside down", "sideways",
  ],
  "alternate-mix-pdf": [
    "sirayla birlestir", "tek cift sayfa birlestir", "on arka tarama birlestir", "on yuz arka yuz tarama", "serpistir",
    "cift tarafli tarama", "alternate mix", "interleave", "odd even merge",
  ],
  "pdf-birlestir-icindekiler": [
    "icindekiler", "yer imi", "birlestir icindekiler", "fihrist", "table of contents", "bookmark",
  ],

  // ── Boyut ─────────────────────────────────────────────────────────────────
  compress: [
    "sikistir", "kucult", "boyut dusur|azalt|indir", "mb dusur|azalt|indir|altina", "kb dusur|azalt|indir|altina|yap",
    "dosya buyuk", "cok buyuk", "boyutu buyuk", "yer kapliyor", "yuklenmiyor|yukleyemiyorum|yuklenemiyor boyut|mb|buyuk",
    "mail|eposta|posta sigmiyor|gonderemiyorum|buyuk", "hafiflet", "=compress", "reduce size", "make smaller", "file too large|big", "shrink",
  ],
  "gorsel-sikistir": [
    "foto|resim|gorsel|jpg|jpeg|png kucult|sikistir", "foto|resim|gorsel|jpg|jpeg|png boyut dusur|azalt",
    "foto|resim|gorsel|jpg|jpeg|png mb|kb", "foto|resim|gorsel mb dusur", "compress image|photo|picture|jpg|png", "reduce image|photo size",
  ],
  "gorsel-boyutlandir": [
    "foto|resim|gorsel|jpg|png boyutlandir", "foto|resim|gorsel olcu|piksel|ebat|genislik|yukseklik", "boyutlandir foto|resim|gorsel",
    "piksel", "300x300|600x600", "foto|resim kirp", "resize image|photo|picture", "image dimensions",
  ],

  // ── Düzenleme ─────────────────────────────────────────────────────────────
  "pdf-duzenle": [
    "pdf duzenle|duzenleme|duzenlemek|duzenlerim|duzenlenir", "yazi|metin degistir|duzelt|sil", "pdf degisiklik|degistirmek",
    "yanlis|hata duzelt", "isim|tarih|rakam degistir", "uzerinde oynama", "pdf yazi tipi|font", "edit pdf", "change|edit text", "pdf editor",
  ],
  "pdf-yorumla": [
    "isaretle|isaretleme", "alti ciz|cizme|cizili", "altini ciz|cizme", "vurgula", "fosforlu", "not al|alma|ekle|dusmek",
    "yorum ekle|yaz", "uzerine yazi yaz|yazma|yazmak", "ustune yazi|ciz", "ok|kutu ciz", "=highlight", "annotate", "add comment|note", "write on pdf",
  ],
  "pdf-imzala": [
    "imzala|imzalama|imzalamak", "imza at|atma|atmak|atacagim|ekle|koy|bas", "islak imza", "imzami", "paraf",
    "sign pdf|document", "add signature", "=sign", "e-imza|eimza|elektronik",
  ],
  "imza-iste": [
    "imza iste|istemek|talep|toplamak|topla", "pdf imzalat|imzalatma|imzalatmak", "imzalat|imzalatma|imzalatmak|imzalatacagim", "karsi tarafa imza|imzalat",
    "baskasina|musteriye|kisiye imza|imzalat", "uzaktan imza", "imzalamasi icin gonder", "request signature", "send for signature", "get signed",
  ],
  "pdf-kesit-al": [
    "kesit", "ekran goruntusu", "ekran goruntusu al|alma|almak", "alan sec|kes|kirp", "parca kesip", "sayfanin bir kismi|bolumu|parcasi",
    "tabloyu|grafigi|sekli resim", "snapshot", "crop pdf", "screenshot",
  ],
  "extract-images": [
    "resim|foto|gorsel cikar|cikart|cikarma|ayikla", "icindeki|icinden|icerisindeki resim|foto|gorsel", "pdften|pdfden resim|foto|gorsel al|kaydet|indir",
    "extract image|photo|picture",
    "icinde|icerisinde|icindeki|icinden|icerisindeki resim|resimleri|foto|fotograf|fotograflari|gorsel|gorselleri", "pdf resimleri|fotograflari|gorselleri|resimlerini|fotograflarini al|almak|cikar|kaydet|indir|kopyala",
    "images|photos|pictures from|in|inside|out pdf", "save|get|take|grab|download images|photos|pictures pdf",
  ],
  "page-numbers": [
    "sayfa numara|numarasi|numaralandir", "numara ekle|ver|koy", "page number",
  ],
  "pdf-ust-alt-bilgi": [
    "ust bilgi", "alt bilgi", "ustbilgi|altbilgi", "antet", "her sayfaya baslik|tarih|yazi", "=header", "=footer",
  ],
  watermark: [
    "filigran ekle|ekleme|koy|bas|yaz", "=filigran", "damga ekle|bas|vur", "=damga", "kopyadir yazisi", "taslak yazisi", "logo ekle|koy|bas",
    "=watermark", "add watermark|stamp",
  ],
  "flatten-pdf": [
    "duzlestir", "degistirilemez", "degistirilmesin", "katman sabitle|birlestir|kaldir", "form sabitle|kilitle", "=flatten",
  ],
  "grayscale-pdf": [
    "siyah beyaz", "gri ton", "renksiz", "rengi kaldir", "grayscale", "black white", "greyscale",
  ],
  "resize-pdf": [
    "sayfa boyutu|olcusu|ebati degistir|ayarla|esitle|buyut", "sayfa boyut a4|a5|a3|letter", "a4|a5|a3|letter yap|cevir|getir|donustur|boyut",
    "sayfa boyutu esitle", "sayfa boyutu", "farkli boyutta sayfa", "resize page", "page size", "to a4",
  ],
  "flip-pdf": [
    "ayna", "aynala", "ters cevir", "yatay|dikey cevir ayna", "ters goruntu", "yazi tersten", "mirror", "=flip",
  ],
  "pdf-yatay-yap": [
    "yatay yap|yapma|yapmak|sayfa|cevir|hale", "dikey yatay", "landscape",
  ],
  "deskew-pdf": [
    "egri|yamuk tarama|taranmis|sayfa", "egri duzelt", "yamuk duzelt", "egrilik", "=deskew", "straighten scan", "crooked",
  ],
  "sayfa-duzeni": [
    "kitapcik", "bir|tek sayfaya|kagida 2|4|8|iki|dort sayfa", "2|4|8 sayfa tek", "sayfa duzeni", "kagit tasarrufu",
    "booklet", "pages per sheet", "n-up",
  ],
  "kimlik-karti-tek-sayfa": [
    "kimlik on|arka", "ehliyet", "pasaport sayfa|fotokopi|cikti|tara", "kimlik fotokopi", "kimlik tek sayfa", "nufus cuzdani",
    "on arka tek sayfa", "id card",
  ],
  "pdf-qr-ekle": [
    "karekod", "=qr", "kare kod", "qr code",
  ],
  "form-doldur": [
    "form doldur", "formu doldur", "basvuru formu doldur", "bosluklari doldur", "fill form", "fill pdf form",
  ],
  "ustveri-temizle": [
    "ustveri|metadata", "meta veri", "yazar bilgisi|adi", "gizli bilgi temizle|sil", "dosya bilgileri sil", "konum bilgisi|gps",
    "kim olusturdu gizle|sil", "remove metadata",
  ],
  "pdf-to-pdfa": [
    "pdfa|pdf-a", "pdfa cevir|donustur|yap", "pdf/a", "arsiv format|bicim", "arsivleme", "uzun sureli saklama", "iso arsiv", "archive format",
  ],
  "repair-pdf": [
    "onar", "bozuk", "bozulmus|bozuldu", "acilmiyor|acamiyorum", "hasarli", "hata veriyor", "kurtar", "repair", "corrupt", "damaged", "won't open", "cannot open",
  ],

  // ── Dönüştürme dışı metin/görüntü işleri ──────────────────────────────────
  "taranmis-pdf-ocr": [
    "=ocr", "taranmis yazi|metin|oku", "taranmis pdf", "resimdeki|fotograftaki|gorseldeki yazi|metin", "yaziya dokmek|cevir resim|foto",
    "resim|foto yazi cevir|oku|metin", "metin tanima", "yazi tanima", "secilemiyor|kopyalayamiyorum", "image to text", "scanned text",
  ],
  "aranabilir-pdf": [
    "aranabilir", "arama yapilabilir|yapamiyorum", "ctrl f", "kelime arayamiyorum|aratamiyorum|arama", "searchable",
  ],
  "belge-tara": [
    "belge tara|tarama|taratmak", "evrak tara|tarama", "tarayici yok|yerine", "telefonla|kamerayla|telefondan tara|tarama|taratmak",
    "fotograf cekip pdf", "cek pdf yap", "scanner", "scan document", "camscanner",
  ],

  // ── Güvenlik ──────────────────────────────────────────────────────────────
  encrypt: [
    "sifrele|sifreleme", "sifre koy|ekle|koruma|vermek", "parola koy|ekle|koruma|vermek", "kilitle", "sifreli yap", "kimse acamasin",
    "=encrypt", "password protect", "add password", "lock pdf",
  ],
  "unlock-pdf": [
    "sifre|parola kaldir|kir|sil|acma|acmak|cozme|coz", "kilit|kilidi acma|acmak|=ac|kaldir", "remove password protect", "sifreli pdf", "sifresiz yap", "=unlock", "remove password", "decrypt",
  ],
  "hassas-veri-gizle": [
    "karart|karartma", "hassas veri|bilgi", "kisisel veri|bilgi gizle|sil|kapat", "tc|tckn|iban|isim|telefon|adres gizle|karart|kapat|sil",
    "sansur", "yazi kapat|gizle", "kimlik gizle|gizleme|karart", "kvkk", "=redact", "black out", "hide sensitive",
  ],

  // ── Yapay zekâ ────────────────────────────────────────────────────────────
  "pdf-ozetle": [
    "ozet|ozetle|ozetleme", "kisaca anlat", "ana fikir", "uzun belge okumak", "summar", "tl;dr",
  ],
  "pdf-sohbet": [
    "pdf soru sor|sorma|sormak", "belgeye|dosyaya|pdfe soru", "pdf sohbet|konus", "belgeden cevap|bilgi bul", "chat pdf", "ask pdf|document",
  ],
  "pdf-ceviri": [
    "tercume", "turkceye|ingilizceye|almancaya|fransizcaya|arapcaya|ruscaya|ispanyolcaya", "ingilizce|almanca|fransizca|arapca|rusca|ispanyolca turkce",
    "dil cevir|ceviri", "pdf ceviri|cevirisi", "ingilizce|almanca|turkce cevir", "translat",
  ],
  "pdf-sinav-olustur": [
    "test olustur|hazirla|uret|yap|cikar", "soru olustur|hazirla|uret|cikar", "sinav olustur|hazirla|yap", "quiz", "coktan secmeli", "deneme sinavi hazirla",
  ],
  "pdf-karsilastir": [
    "karsilastir", "iki pdf|belge|dosya|surum fark", "fark bul|goster", "ne degismis", "surum kontrol", "compare", "difference",
  ],
  "sozlesme-denetci": [
    "sozlesme", "kontrat", "riskli madde", "kira sozlesmesi kontrol|incele", "contract",
  ],
  "ai-fotograf-studyosu": [
    "vesikalik", "biyometrik", "arka plan degistir|sil|kaldir|beyaz", "arkaplan", "cv|linkedin fotograf|foto|resmi", "fotograf studyo", "passport photo", "remove background", "id photo",
  ],
  "pdf-veri-cikar": [
    "veri cikar|cikart|cekme|aktar", "fatura bilgi|veri|excel|aktar|oku", "fis|dekont|makbuz excel|aktar|veri", "formlardaki bilgi", "extract data", "invoice data",
  ],
  "ai-toplu-islem": [
    "toplu ozet|islem|isleme", "cok sayida belge|dosya ozet|isle", "onlarca belge|dosya", "hepsini birden ozet", "batch",
  ],
  "cv-olustur": [
    "=cv", "ozgecmis", "is basvurusu hazirla|ozgecmis|belgesi", "=resume", "curriculum vitae",
  ],
  "pdf-sesli-oku": [
    "sesli oku|okuma|okusun|okut", "dinle|dinlemek|dinletmek", "sese cevir|donustur", "metni|metin|yazi|pdf sese cevir|donustur", "seslendir", "mp3", "okusun bana", "bana oku|okuyabilir|okuyun|okur", "read aloud", "text to speech",
  ],

  // ── Hukuk ─────────────────────────────────────────────────────────────────
  "udf-viewer": [
    "=udf", "uyap", "udf ac|acma|acmak|acamiyorum|goruntule|oku", "uyap belge|dosya ac|goruntule", "uyap editor", "open udf",
  ],
  "e-basvuru-uyumluluk": [
    "e-basvuru|ebasvuru", "e-devlet|edevlet yukle|pdf|dosya|kabul", "uyap yukle|yukleme|boyut|sinir|kabul", "sisteme yuklenmiyor|kabul",
    "basvuru sistemi kabul|yukle|reddedildi", "uyumluluk", "mahkeme|kurum yukle",
  ],
  "dilekce-sablonlari": [
    "dilekce", "sablon dilekce|tutanak|ihtarname", "ihtarname", "petition",
  ],
  "pdf-to-excel": ["tablo cikar|aktar|excel"],
  "pdf-to-text": ["metin|yazi kopyala|kopyalama", "copy text"],
  "html-to-pdf": ["web sayfasi|sitesi pdf", "siteyi pdf", "linki pdf", "url pdf", "web page pdf"],
};

/**
 * Ek anahtar kelimeler: ziyaretçilerin aynı işi anlatırken kullandığı eş anlamlılar.
 * (Cümlenin tamamı değil, işi belli eden kelimelerin birlikte geçmesi yeter.)
 */
const MORE_PHRASES: Record<string, string[]> = {
  "yazi-editoru": ["sifirdan yaz|yazmak|belge|yazi|hazirla", "word gibi|benzeri belge", "word olmadan pdf yaz"],
  "basvuru-fotografi-hazirla": ["basvuru|vize|pasaport|ehliyet|sinav fotografi", "biyometrik fotograf", "passport|visa|application photo"],
  "pdf-tablo-buyut": ["tablo buyut|buyutme|buyutmek", "tablo cok kucuk|buyuk yap", "enlarge table", "pdf tablo|tabloyu buyut|yakinlastir"],
  "resim-donusturucu": ["heic|webp|png|bmp jpg|jpeg", "resim donustur|donusturucu|cevir", "heic", "image converter|convert image"],
  "resim-buyutme": ["resim|foto|fotograf buyut|buyutme|buyutmek", "2x|3x|4x buyut", "cozunurlugunu artir|yukselt", "enlarge image|upscale"],
  "toplu-resim-boyutlandirma": ["toplu resim|foto|fotograf boyutlandir|kucult", "coklu|cok resim boyut", "batch resize"],
  "fotograf-kirpma": ["fotograf|foto|resim kirp|kirpma|kirpmak", "oran kirp", "crop image|crop photo"],
  "fotograf-dondurme": ["fotograf|foto|resim dondur|dondurme|ayna|aynala|yan yatmis", "flip|mirror|rotate image|rotate photo"],
  "online-fotograf-duzenleme": ["fotograf|foto duzenle|duzenleme|parlaklik|filtre|kontrast", "photo editor|edit photo|brightness"],
  "resme-yazi-ekleme": ["resme|fotografa yazi|emoji|metin ekle|ekleme", "caption|meme|add text to"],
  "resme-cerceve-ekleme": ["resme|fotografa cerceve|kenarlik|polaroid|golge ekle", "add border|frame photo"],
  "resme-filigran-ekleme": ["resme|fotografa filigran|logo|damga ekle", "watermark photo|watermark image"],
  "fotografa-telif-hakki-ekleme": ["telif|telif hakki|copyright", "fotografa telif|imza|isim yaz", "copyright photo"],
  "kupa-baski-hazirlama": ["kupa|bardak|mug baski|hazirla", "magnet baski olcu", "mug print"],
  "magnet-baski-sayfasi": ["magnet|etiket|sticker baski|sayfasi|cogalt", "a4e cogalt|a4 e cogalt", "magnet sticker print sheet", "repeat on a4"],
  "exif-silme": ["exif sil|silme|temizle", "konum bilgisi|konumu sil|kaldir", "metadata|meta veri foto sil", "remove exif|strip exif"],
  "fotograf-bulaniklastirma": ["bulaniklastir|bulanik yap|sansurle|blur", "yuz|plaka|tc kimlik gizle|kapat|sansur", "hide faces|blur image"],
  "exif-goruntuleyici": ["exif goruntule|bak|oku|goster", "fotografin konumu|kamerasi|cekim tarihi", "kamera bilgisi", "exif viewer"],
  "youtube-kucuk-resim-yapma": ["youtube|yt kucuk resim|thumbnail|kapak", "instagram|pinterest kapak yap|tasarla", "thumbnail maker"],
  "fotograf-kolaji-yapma": ["kolaj", "fotograflari|resimleri kolaj yap", "photo collage|collage maker"],
  "instagram-fotograf-bolme": ["instagram fotograf bol|bolme|grid|panorama", "instagram izgara|parcala", "split image for instagram"],
  "fotografi-yuvarlak-yapma": ["yuvarlak foto|fotograf|resim|profil yap|kes|kirp", "daire|cember kirp", "circle crop|round photo|round profile"],
  "fotograftan-gif-yapma": ["gif yap|olustur|hazirla|yapma", "fotograflardan|resimlerden gif", "photos to gif|make a gif"],
  "qr-kod-olusturma": ["qr kod olustur|yap|uret|olusturucu", "qr kodu|karekod", "karekod olustur", "qr code generator"],
  "toplu-dosya-adi-degistirme": ["toplu dosya adi|ismi degistir|yeniden adlandir", "dosya adlarini|isimlerini toplu degistir", "batch rename|rename files"],
  "raw-jpg-cevirme": ["raw jpg|jpeg|cevir|cevirme", "cr2|nef|arw|dng", "raw foto|dosyasi jpg", "raw to jpg"],
  "resimden-renk-bulma": ["resimden|fotograftan renk bul|bulma|palet|kodu", "hex renk|renk paleti|renk kodu", "color palette|find colours"],
  "kontak-sayfasi": ["kontak sayfasi|kontakt", "fotograflari tek sayfaya pdf", "kucuk resim sayfasi|indeks", "contact sheet"],
  "fotograf-baski-boyutu": ["fotograf|foto baski boyut|olcu|ebat", "10x15|13x18|4x6 baski", "baski icin fotograf boyutlandir", "photo print size"],
  "resim-dpi-degistirme": ["dpi degistir|degistirme|ayarla|yap|kontrol", "300 dpi", "cozunurluk dpi", "change dpi|set dpi"],
  "vesikalik-fotograf-baski-sayfasi": ["vesikalik baski sayfasi|dizilim", "vesikaliklari|vesikalik a4 diz|10x15 diz", "passport photo print|tile photos"],
  "tasma-payi-verme": ["tasma payi|tasma|bleed", "baski kenar payi|kenar payi ekle", "add bleed|print bleed"],
  "resim-baski-kalitesi-kontrol": ["baskida net|keskin cikar mi", "baski kalitesi|kalite kontrol", "cozunurluk baskiya yeter mi", "print quality check|print sharp"],
  "urun-fotografi-hazirlama": ["urun fotografi|foto hazirla", "beyaz zemin|beyaz arka plan|kare tuval", "pazaryeri urun foto|trendyol|hepsiburada foto", "product photo"],
  "seffaf-imza-yapma": ["seffaf imza", "imza arka plan sil|kaldir|seffaf", "imza png", "transparent signature"],
  "belge-fotografi-duzeltme": ["belge fotografi|foto duzelt|duzeltme|duzlestir", "egri cekilmis|cekim duzelt", "straighten document|fix skewed"],
  "fotograflari-birlestirme": ["fotograflari|resimleri birlestir|birlestirme|yan yana|alt alta", "iki fotografi|resmi birlestir", "combine photos|merge pictures"],
  "resimden-yaziya-cevir": ["resimden|fotograftan yaziya cevir|cevirme", "resimdeki yaziyi kopyala|oku", "gorselden metin kopyala", "image to text|ocr"],
  "pdf-karsilastir": ["kiyasla|kiyaslamak|kiyaslama|kiyaslayabilir", "eski yeni hali|halini|surum|versiyon", "fark|farklari bul|goster|gor"],
  "ai-fotograf-studyosu": ["foto|fotograf|fotografimi profesyonel|duzenle|guzellestir|iyilestir", "headshot|portrait|professional photo", "profil fotografi", "arka plan degistir|sil|kaldir"],
  "ai-toplu-islem": ["yuzlerce|binlerce|cok belge|dosya ozet|islem|cevir", "toplu ozet|ozetle|islem", "ayni anda belge|dosya ozet|cevir|islem"],
  "taranmis-pdf-ocr": ["resimden|gorselden|fotograftan yazi|metin cikar|oku|al|kopyala", "resimdeki|gorseldeki yazi|metin", "image to text", "yaziyi|metni resimden"],
  "aranabilir-pdf": ["taranan|taranmis|taratilmis belge|pdf arama|ara|arayabil", "belgede|pdf de arama yap|yapabil|yapmak"],
  "pdf-duzenle": ["belgeye|pdfe|pdf ye yazi|metin|isim|tarih ekle|ekleme|eklemek|yaz|yazmak", "pdf uzerine yaz|yazi|yazmak", "pdf de yazi|metin|kelime degistir|duzelt|duzenle"],
  merge: ["art arda ekle|eklemek|eklemek|sirala", "iki|uc|bes belge|dosya|pdf tek", "dosyalari|belgeleri bir arada|toplamak|topla|yan yana"],
  "pdf-kesit-al": ["bolumun|kismin|alanin|bolumunun gorunt|goruntusu|resmi|ekran", "sayfadan alan|bolum sec|kes", "ekran alintisi|goruntusu"],
  "gorsel-sikistir": ["resmi|resmin|resim|foto|fotografi|gorseli sikistir|sikistirmak|kucult|kucultmek|boyutunu dusur", "jpg|jpeg|png sikistir|kucult|boyut"],
  "gorsel-boyutlandir": ["resmin|resim|foto|fotografin|gorselin olcu|olculeri|olculerini|boyut|boyutu|boyutuna|ebat|piksel|cozunurluk", "resmi|fotografi|gorseli boyutlandir|boyutlandirmak|yeniden boyut|belirli boyut|getirmek|getir", "resize image|photo|picture"],
  "excel-to-pdf": ["tablo|tabloyu|tablosunu pdf olarak"],
  "pdf-to-image": ["png|jpg|jpeg|resim|gorsel|foto olarak kaydet|indir|al|cevir|donustur", "sayfalari|sayfayi resme|png ye|jpg ye|gorsele"],
  "image-to-pdf": ["resim|resimleri|jpg|jpeg|png|foto|fotograflari|gorselleri tek pdf|toplamak|toplama|topla|birlestir|yap|koy", "galeri|galerideki resim|foto pdf"],
  "pdf-to-epub": ["e-kitap|ekitap|e-kitabi formatina|formatinda|haline", "kindle|kobo"],
  "e-basvuru-uyumluluk": ["a4 sinir|siniri|sinirina|uyuyor|uygun|limit", "boyut sinir|siniri|limiti|sayfa siniri|uyuyor|uygun", "basvuru portal|sistem pdf kabul|uygun|uyum"],
};
MORE_PHRASES["pdf-to-word"] = ["duzenlenebilir|duzenlenir|duzenlenebilen hale|haline|yap|olsun|getirmek|getir", "doca|docxe|docye|docxa cevir|donustur|yap|al"];
MORE_PHRASES["ai-toplu-islem"] = ["yuzlerce|binlerce|onlarca", "ayni anda belge|dosya|pdf", "bulk|batch|many|multiple process|summarize|translate|analyze ai", "ai bulk|batch|many documents|files|pdfs"];
MORE_PHRASES["merge"].push("araya getir|getirmek|getirme|getirip", "tek yerde|yerde topla|toplamak");
MORE_PHRASES["taranmis-pdf-ocr"].push("taranan|taranmis|taratilan|tarama belge|belgeden|pdften metin|yazi cikar|cikarmak|cikarma|al|almak");
MORE_PHRASES["encrypt"] = ["baskasi|kimse|baskalari acmasin|gormesin|okumasin", "kilitle|kilitlemek|kilit koy|kilitlensin"];
MORE_PHRASES["pdf-to-text"] = ["txtye|txte|txta|txtya cevir|donustur|yap|al|kaydet"];
MORE_PHRASES["pdf-to-udf"] = ["uyap icin|ye|e udf"];
for (const [id, list] of Object.entries(MORE_PHRASES)) PHRASES[id] = [...(PHRASES[id] ?? []), ...list];

/**
 * Sitede OLMAYAN işler. Robot bunlarda en yakın araca sessizce göndermez; yapamadığımızı söyler.
 */
export type NotOfferedId = "watermark-remove" | "platform-download" | "password-recover" | "e-signature" | "header-remove" | "document-search" | "invert-colors";

export const NOT_OFFERED: Record<NotOfferedId, { phrases: string[]; tr: string; en: string; instead: string[] }> = {
  "watermark-remove": {
    phrases: ["filigran|damga kaldir|sil|silme|temizle|yok", "remove watermark|stamp", "watermark remover"],
    tr: "Filigran kaldırma aracımız yok. Kendi belgenizdeki bir yazıyı değiştirmek istiyorsanız PDF Düzenle'yi deneyebilirsiniz.",
    en: "We don't have a watermark removal tool. To change text in your own document, you can try Edit PDF.",
    instead: ["pdf-duzenle"],
  },
  "platform-download": {
    phrases: ["youtube|instagram|tiktok|twitter|facebook indir|indirme|indirici|mp3|cevir", "video indir|indirici|indirme", "download youtube|instagram|tiktok", "video downloader"],
    tr: "YouTube, Instagram, TikTok gibi sitelerden video indirmiyoruz. Elinizde dosya varsa kesebilir, dönüştürebilir ve sesini ayırabilirsiniz.",
    en: "We don't download videos from YouTube, Instagram, TikTok and similar sites. If you have the file, you can cut, convert and extract its audio.",
    instead: ["video-kesme", "video-donusturucu", "videodan-ses-cikarma"],
  },
  "password-recover": {
    phrases: ["sifre|parola unuttum|unuttu|bilmiyorum|kirma|kirici", "forgot password", "without password", "crack password"],
    tr: "Bilinmeyen bir parolayı kıramıyoruz. Parolayı biliyorsanız Şifre Kaldır aracıyla kilidi açabilirsiniz.",
    en: "We can't crack an unknown password. If you know it, Unlock PDF will remove it.",
    instead: ["unlock-pdf"],
  },
  "e-signature": {
    phrases: ["e-imza|eimza", "elektronik imza", "mobil imza", "nitelikli imza", "digital certificate"],
    tr: "Nitelikli elektronik imza (e-imza) hizmeti vermiyoruz. Elle çizdiğiniz imzayı belgeye PDF İmzala ile koyabilirsiniz.",
    en: "We don't provide certificate-based e-signatures. You can place a hand-drawn signature with Sign PDF.",
    instead: ["pdf-imzala"],
  },
  "header-remove": {
    phrases: ["ust|alt bilgi kaldir|sil", "sayfa numarasi sil|kaldir", "remove header|footer"],
    tr: "Hazır üst/alt bilgiyi tek tıkla silen bir aracımız yok. PDF Düzenle ile yazıyı elle silebilirsiniz.",
    en: "We don't have a one-click header/footer remover. You can delete the text manually with Edit PDF.",
    instead: ["pdf-duzenle"],
  },
  "invert-colors": {
    phrases: ["renk|renkleri ters", "negatife|negatif cevir", "invert color"],
    tr: "Renkleri tersine çeviren (negatif) bir aracımız yok.",
    en: "We don't have a tool that inverts colours.",
    instead: [],
  },
  "document-search": {
    phrases: ["kitap|roman|soru bankasi|ders notu|kpss|tyt|ayt|lgs pdf indir", "pdf indir kitap|roman", "bedava pdf kitap", "download book"],
    tr: "Kitap ya da ders dosyası dağıtmıyoruz; elinizdeki dosyalar üzerinde işlem yapıyoruz.",
    en: "We don't distribute books or study files; we work on files you already have.",
    instead: [],
  },
};

/** Araçla ilgili olmayan sık sorular. */
export type TopicId = "greeting" | "thanks" | "price" | "membership" | "privacy" | "contact" | "social";

export const TOPICS: Record<TopicId, string[]> = {
  greeting: ["=merhaba", "=selam", "=slm", "=mrb", "gunaydin", "iyi gunler|aksamlar", "=hello", "=hi", "=hey", "nasilsin"],
  thanks: ["tesekkur", "sagol|sagolun", "sag ol", "=thanks", "thank you", "eyvallah"],
  price: ["fiyat", "ucret|ucreti|ucretli|ucretsiz mi", "kac para|tl", "paket", "abonelik", "bedava mi", "=price|pricing", "how much", "subscription"],
  membership: ["uye ol|olmak|olmadan|olunur|girisi", "uyelik", "kayit ol|olmak|olmadan", "hesap ac|olustur", "sign up", "register", "need account"],
  privacy: ["guvenli mi", "gizlilik", "dosya|dosyam|dosyalarim|belgem|belgelerim saklaniyor|siliniyor|guvende|goruyor|kaydediliyor", "kvkk", "privacy", "is it safe"],
  contact: ["iletisim", "destek", "iade", "iptal etmek|abonelik", "sikayet", "yetkili", "contact", "support", "refund"],
  social: ["sosyal medya", "sosyal hesap|hesaplar|hesaplariniz|hesabiniz", "takip etmek|edeyim|edebilirim", "=instagram|youtube|tiktok|facebook|linkedin adresiniz|hesabiniz", "social media", "social accounts", "follow you"],
};

/** Yazım hatası düzeltmesine kapalı, anlam taşımayan kelimeler. */
export const STOP_WORDS = new Set([
  "bir", "bu", "su", "ve", "ile", "icin", "gibi", "ama", "ben", "benim", "elimde", "var", "yok", "istiyorum", "istiyoruz", "lazim",
  "gerek", "gerekiyor", "nasil", "yapabilirim", "yaparim", "dosya", "dosyam", "dosyasi", "dosyayi", "pdf", "belge", "ucretsiz",
  "online", "program", "programi", "yapay", "zeka", "cevrilir", "the", "and", "for", "want", "need", "how", "can", "file", "my",
]);
