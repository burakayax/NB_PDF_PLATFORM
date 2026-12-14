/**
 * SIRADAKİ İŞLEM TABLOSU — her aracın ÇIKTISIYLA mantıken yapılacak işler, öneri sırasıyla.
 *
 * Tek kaynak: burada yazmayan araç önerilmez ("dosya türü uyuyor" tek başına yetmez).
 * Dosya türüne uymayanlar `targets.ts` tarafından elenir, o yüzden birden çok çıktı türü olan
 * araçta her türün hedefi aynı listede durur.
 *
 * Kurallar: araç kendini önermez; aynı işi ikinci kez yaptıran (sıkıştırılmışı sıkıştır) ve
 * işi geri alan (PDF→Word→PDF) öneri yazılmaz. `[]` = o çıktıyla yapılacak anlamlı bir iş yok.
 */

// ── PDF ──
const C = "compress";
const M = "merge";
const E = "encrypt";
const O = "organize-pdf";
const N = "page-numbers";
const W = "watermark";
const IMZA = "pdf-imzala";
const BASVURU = "e-basvuru-uyumluluk";
const RESME = "pdf-to-image";
const DONDUR = "rotate-pdf";
const SIL = "delete-pages";
const BOL = "split";
const TOC = "pdf-birlestir-icindekiler";
const DUZEN = "sayfa-duzeni";
const KARSILASTIR = "pdf-karsilastir";
/** İçeriği tamamlanmış belge: gönderme ve saklama adımları. */
const GONDER = [C, M, N, W, IMZA, E, BASVURU, RESME];
/** Sıfırdan PDF üreten dönüştürücüler. */
const YENI_PDF = [C, M, N, W, IMZA, O, E, BASVURU, RESME];
/** İmzalanan / form doldurulan belge: içeriği değiştiren araç önerilmez. */
const IMZALI = [C, M, E, BASVURU, RESME];

// ── Fotoğraf ──
const PDFYAP = "image-to-pdf";
const SIKISTIR = "gorsel-sikistir";
const BOYUT = "gorsel-boyutlandir";
const CEVIR = "resim-donusturucu";
const KIRP = "fotograf-kirpma";
const DUZENLE = "online-fotograf-duzenleme";
const YAZI = "resme-yazi-ekleme";
const CERCEVE = "resme-cerceve-ekleme";
const FILIGRAN = "resme-filigran-ekleme";
const KONUM_SIL = "exif-silme";
const BULANIK = "fotograf-bulaniklastirma";
const KALITE = "resim-baski-kalitesi-kontrol";
const BASKI = "fotograf-baski-boyutu";
const DPI = "resim-dpi-degistirme";
const YUVARLAK = "fotografi-yuvarlak-yapma";
const KOLAJ = "fotograf-kolaji-yapma";
const KONTAK = "kontak-sayfasi";
const ADLANDIR = "toplu-dosya-adi-degistirme";
const TOPLU_BOYUT = "toplu-resim-boyutlandirma";
const OCR = "resimden-yaziya-cevir";
const VIDEOYAP = "fotograftan-video-yapma";

// ── Video / ses ──
const VS = "video-sikistirma";
const VKES = "video-kesme";
const VSES = "videodan-ses-cikarma";
const VBOYUT = "video-boyutlandirma";
const VKIRP = "video-kirpma";
const VYAZI = "videoya-yazi-ekleme";
const VMUZIK = "videoya-muzik-ekleme";
const VALT = "videoya-altyazi-ekleme";
const VGIF = "videodan-gif-yapma";
const VBIRLES = "video-birlestirme";
const VKARE = "videodan-fotograf-alma";
const SKES = "ses-kesme";
const SSIK = "ses-sikistirma";
const SCEVIR = "ses-donusturucu";
const GURULTU = "gurultu-azaltma";
const SESSIZ = "sessizlik-silme";
const SYUKSELT = "ses-yukseltme";
const ZIL = "zil-sesi-yapma";
const SBIRLES = "ses-birlestirme";
const SVIDEO = "sesten-video-yapma";
/** Düzenlenmiş videonun ortak devamı. */
const VIDEO = [VS, VKES, VBOYUT, VYAZI, VMUZIK, VALT, VSES, VGIF, VBIRLES];
/** Düzenlenmiş sesin ortak devamı. */
const SES = [SKES, SSIK, SYUKSELT, SBIRLES, ZIL, SVIDEO, SCEVIR];

// "Tüm uygun araçlar" altında görünen ek gruplar (öne çıkan altıdan sonra gelir).
/** Belgeye son rötuş. */
const ROTUS = ["pdf-ust-alt-bilgi", "pdf-qr-ekle", "pdf-yorumla", "grayscale-pdf", "resize-pdf", "imza-iste", "pdf-to-pdfa", "ustveri-temizle"];
/** Sayfaların biçimiyle ilgili işler. */
const BICIM = ["pdf-yatay-yap", "flip-pdf", "pdf-tablo-buyut", "deskew-pdf", "alternate-mix-pdf", "pdf-kesit-al", "extract-images"];
/** Belgeyi okuma / anlama. */
const OKU = ["pdf-ozetle", "pdf-sohbet", "pdf-ceviri", "pdf-sinav-olustur", "pdf-veri-cikar", "sozlesme-denetci", "pdf-sesli-oku"];
/** Başka biçime aktarma — yalnız elde hazır bir PDF varken (kaynağından yeni üretilmişken değil). */
const AKTAR = ["pdf-to-word", "pdf-to-excel", "pdf-to-ppt", "pdf-to-text", "pdf-to-epub", "pdf-to-markdown", "pdf-to-udf"];
const FOTO_EK = ["fotograf-dondurme", "resim-buyutme", "fotografa-telif-hakki-ekleme", "exif-goruntuleyici", "youtube-kucuk-resim-yapma", "instagram-fotograf-bolme", "fotograftan-gif-yapma", "resimden-renk-bulma", "tasma-payi-verme", "kupa-baski-hazirlama", "magnet-baski-sayfasi", "urun-fotografi-hazirlama", "seffaf-imza-yapma", "ai-fotograf-studyosu", "kimlik-karti-tek-sayfa", "belge-tara"];
const VIDEO_EK = ["video-donusturucu", "video-fps-degistirme", "video-bilgi-silme", "video-bolme", "video-tekrarlama", "video-dondurme", "video-hizlandirma", "video-ters-cevirme", "video-renk-ayari", "videolari-yan-yana-koyma", "video-bulaniklastirma", "videoya-filigran-ekleme", "video-ses-kaldirma", "video-ses-yukseltme"];
const SES_EK = ["ses-hizi-degistirme", "ses-ters-cevirme", "ses-degistirici", "m4a-mp3-cevirme", "wav-mp3-cevirme"];

const uniq = (a: string[], b: string[]) => [...new Set([...a, ...b])];
const not = (list: string[], ...out: string[]) => list.filter((s) => !out.includes(s));

const RAW: Record<string, string[]> = {
  // ── Yapay zekâ (txt / docx / pdf / tablo çıktıları) ──
  "pdf-ozetle": ["word-to-pdf", "txt-to-pdf", M, E],
  "pdf-sohbet": ["txt-to-pdf", M, E],
  "pdf-ceviri": [KARSILASTIR, "word-to-pdf", "txt-to-pdf", C, M, E],
  "pdf-sinav-olustur": ["word-to-pdf", M, N, W, E],
  "sozlesme-denetci": [M, E, IMZA],
  "pdf-karsilastir": ["txt-to-pdf", M, E],
  "pdf-veri-cikar": ["excel-to-pdf"],
  "ai-toplu-islem": ["excel-to-pdf", ADLANDIR],
  "taranmis-pdf-ocr": ["pdf-ceviri", "pdf-ozetle", "txt-to-pdf", C, M, E],
  "aranabilir-pdf": uniq(["pdf-ozetle", "pdf-to-word", C, M, "hassas-veri-gizle", "txt-to-pdf", E], [...OKU, ...AKTAR]),
  "pdf-sesli-oku": [SKES, SSIK, SCEVIR, SVIDEO, "wav-mp3-cevirme"],
  "hassas-veri-gizle": [C, M, W, E, BASVURU, "ustveri-temizle", RESME],

  // ── PDF düzenleme ──
  "pdf-duzenle": GONDER,
  "yazi-editoru": [...YENI_PDF, "word-to-pdf", "word-to-udf"],
  "cv-olustur": [C, M, E, IMZA, BASVURU, RESME],
  "pdf-imzala": IMZALI,
  // İşaretlenen belge çoğu zaman imzalanıp gönderilir.
  "pdf-yorumla": [IMZA, C, M, E, "flatten-pdf", RESME],
  merge: uniq([O, C, N, TOC, W, IMZA, E, BOL, SIL, DONDUR, BASVURU], [...ROTUS, ...BICIM, ...OKU, ...AKTAR]),
  // Parçaların bir kısmı yeniden, başka sırayla birleştirilebilir (ZIP içindeki PDF'ler toplu alınır).
  split: uniq([C, O, M, DONDUR, N, W, IMZA, E, RESME, DUZEN, "ai-toplu-islem", ADLANDIR], [...ROTUS, ...BICIM, ...OKU]),
  "organize-pdf": uniq(GONDER, [...ROTUS, ...BICIM]),
  "delete-pages": uniq([O, C, M, N, W, IMZA, E, DONDUR, BASVURU], [...ROTUS, ...BICIM]),
  "rotate-pdf": uniq([O, C, M, N, SIL, IMZA, E, "taranmis-pdf-ocr"], [...ROTUS, ...BICIM]),
  "pdf-kesit-al": [PDFYAP, SIKISTIR, KIRP, OCR, YAZI, FILIGRAN, BULANIK, C, M, KOLAJ, KONTAK, ADLANDIR],
  compress: [BASVURU, M, IMZA, E, O, N, W, BOL, RESME],
  "extract-images": [SIKISTIR, PDFYAP, BOYUT, CEVIR, KIRP, KOLAJ, KONTAK, ADLANDIR, TOPLU_BOYUT],
  "page-numbers": [C, W, M, IMZA, E, BASVURU, RESME],
  watermark: [C, N, M, "flatten-pdf", E, BASVURU, RESME],
  "imza-iste": [M, E, BASVURU],
  "pdf-ust-alt-bilgi": GONDER,
  "sayfa-duzeni": [C, N, W, M, E],
  "pdf-to-pdfa": [BASVURU],
  "pdf-qr-ekle": [C, N, M, IMZA, E, RESME],
  "pdf-birlestir-icindekiler": [C, N, W, IMZA, E, BOL, BASVURU],
  "ustveri-temizle": [C, E, M, BASVURU, IMZA, W],
  "form-doldur": ["flatten-pdf", ...IMZALI, IMZA],
  "grayscale-pdf": GONDER,
  "resize-pdf": GONDER,
  "flip-pdf": [DONDUR, ...not(GONDER, BASVURU)],
  "pdf-yatay-yap": GONDER,
  "pdf-tablo-buyut": [C, M, N, W, E, RESME],
  "alternate-mix-pdf": [O, SIL, C, N, M, E, IMZA],
  "deskew-pdf": ["taranmis-pdf-ocr", "aranabilir-pdf", C, M, DONDUR, O, N],
  "flatten-pdf": [C, M, N, E, BASVURU, RESME],
  "repair-pdf": uniq([C, O, M, SIL, N, RESME, "pdf-to-word"], ["form-doldur", ...OKU, ...AKTAR]),
  // Şifreli dosya hiçbir araca parolasız girmez; hemen şifre kaldırmak da işi geri alır.
  encrypt: [],
  "unlock-pdf": uniq([C, M, O, SIL, BOL, N, W, "pdf-to-word", "pdf-duzenle", RESME], ["form-doldur", ...ROTUS, ...BICIM, ...OKU, ...AKTAR]),

  // ── Dönüştürme ──
  "pdf-to-word": ["word-to-udf"],
  "word-to-pdf": uniq(YENI_PDF, [...ROTUS]),
  "pdf-to-excel": [],
  "excel-to-pdf": uniq(YENI_PDF, [...ROTUS, ...BICIM]),
  "pdf-to-ppt": [],
  "ppt-to-pdf": [...YENI_PDF, DUZEN],
  "pdf-to-image": [SIKISTIR, BOYUT, KIRP, YAZI, FILIGRAN, KOLAJ, OCR, "fotograflari-birlestirme", KONTAK, VIDEOYAP, TOPLU_BOYUT, ADLANDIR],
  "image-to-pdf": [C, M, O, DONDUR, "aranabilir-pdf", IMZA, N, W, E, BASVURU],
  "belge-tara": uniq(["aranabilir-pdf", C, IMZA, BASVURU, M, W, E, OCR, "belge-fotografi-duzeltme", PDFYAP, "hassas-veri-gizle"], ["deskew-pdf", "grayscale-pdf", "image-to-udf", ...OKU]),
  "html-to-pdf": [C, M, N, W, SIL, O, E, RESME],
  "pdf-to-text": [],
  // Metinden çıkan belge sık sık Word/UDF olarak da istenir.
  "txt-to-pdf": uniq(YENI_PDF, ["pdf-to-word", "pdf-to-udf"]),
  "markdown-to-pdf": YENI_PDF,
  "rtf-to-pdf": YENI_PDF,
  "odt-to-pdf": YENI_PDF,
  "epub-to-pdf": [C, DUZEN, SIL, O, M, N, BOL, E],
  "pdf-to-epub": [],
  "pdf-to-markdown": [],
  "tiff-to-pdf": ["aranabilir-pdf", ...YENI_PDF, DONDUR],
  "udf-to-pdf": YENI_PDF,
  "pdf-to-udf": ["udf-viewer"],
  "word-to-udf": ["udf-viewer"],
  "udf-to-word": ["word-to-pdf"],
  "udf-viewer": [C, M, E, IMZA, N, BASVURU],
  "image-to-udf": uniq(["udf-viewer"], ["udf-to-word"]),
  "e-basvuru-uyumluluk": [IMZA, M],
  "dilekce-sablonlari": [IMZA, M, C, E, BASVURU, "word-to-pdf", "word-to-udf", "udf-viewer", "udf-to-pdf"],
  "kimlik-karti-tek-sayfa": [W, C, M, BASVURU, E, IMZA, RESME],

  // ── Fotoğraf ──
  "gorsel-sikistir": [PDFYAP, KONUM_SIL, BOYUT, CEVIR, FILIGRAN, KOLAJ, KONTAK, ADLANDIR],
  "gorsel-boyutlandir": uniq([SIKISTIR, KIRP, PDFYAP, CEVIR, FILIGRAN, KALITE], [...FOTO_EK]),
  "basvuru-fotografi-hazirla": uniq(["vesikalik-fotograf-baski-sayfasi", KALITE, PDFYAP, CEVIR], ["cv-olustur"]),
  "resim-donusturucu": uniq([BOYUT, SIKISTIR, KIRP, PDFYAP, DUZENLE, KONUM_SIL, "gif-mp4-cevirme", C, M, ADLANDIR], [...FOTO_EK]),
  "resim-buyutme": [DUZENLE, KALITE, KIRP, BASKI, SIKISTIR, PDFYAP],
  "toplu-resim-boyutlandirma": [SIKISTIR, PDFYAP, FILIGRAN, ADLANDIR, KONTAK, KOLAJ, CEVIR],
  "fotograf-kirpma": uniq([BOYUT, DUZENLE, PDFYAP, YAZI, SIKISTIR, YUVARLAK, "basvuru-fotografi-hazirla", BASKI], [...FOTO_EK]),
  "fotograf-dondurme": [KIRP, DUZENLE, PDFYAP, BOYUT, SIKISTIR],
  "online-fotograf-duzenleme": uniq([KIRP, YAZI, CERCEVE, BOYUT, SIKISTIR, PDFYAP], [...FOTO_EK]),
  "resme-yazi-ekleme": [CERCEVE, BOYUT, FILIGRAN, SIKISTIR, PDFYAP],
  "resme-cerceve-ekleme": [YAZI, BOYUT, SIKISTIR, BASKI, PDFYAP],
  "resme-filigran-ekleme": [SIKISTIR, BOYUT, KONUM_SIL, PDFYAP, ADLANDIR],
  "exif-silme": [SIKISTIR, BOYUT, BULANIK, FILIGRAN, PDFYAP, ADLANDIR],
  "fotograf-bulaniklastirma": [KONUM_SIL, SIKISTIR, KIRP, BOYUT, PDFYAP],
  "fotografa-telif-hakki-ekleme": [SIKISTIR, FILIGRAN, BOYUT, ADLANDIR, KONTAK],
  // Çıktısı metin raporudur; fotoğrafın kendisi çıktı değildir.
  "exif-goruntuleyici": [],
  "youtube-kucuk-resim-yapma": [SIKISTIR, CEVIR, FILIGRAN, DUZENLE],
  "fotograf-kolaji-yapma": [YAZI, CERCEVE, SIKISTIR, BOYUT, PDFYAP, BASKI],
  "instagram-fotograf-bolme": [DUZENLE, FILIGRAN, KIRP, YAZI, PDFYAP, ADLANDIR],
  "fotografi-yuvarlak-yapma": [BOYUT, SIKISTIR, YAZI, CEVIR],
  "fotograftan-gif-yapma": ["gif-mp4-cevirme", CEVIR],
  "qr-kod-olusturma": [YAZI, CERCEVE, PDFYAP, CEVIR],
  "toplu-dosya-adi-degistirme": [TOPLU_BOYUT, SIKISTIR, FILIGRAN, KONTAK, CEVIR, PDFYAP, M],
  "raw-jpg-cevirme": uniq([DUZENLE, KIRP, BOYUT, SIKISTIR, PDFYAP, KONTAK, ADLANDIR], [...FOTO_EK]),
  "resimden-renk-bulma": ["txt-to-pdf", PDFYAP, YAZI],
  "kontak-sayfasi": [SIKISTIR, CEVIR, YAZI, PDFYAP, C, E, M],
  "fotograf-baski-boyutu": [KALITE, DPI, SIKISTIR, PDFYAP, C, ADLANDIR],
  "resim-dpi-degistirme": [KALITE, BASKI, KIRP, PDFYAP, ADLANDIR],
  "vesikalik-fotograf-baski-sayfasi": [KALITE, CEVIR, SIKISTIR, C],
  "tasma-payi-verme": [DPI, KALITE, CEVIR, PDFYAP, C],
  "kupa-baski-hazirlama": [KALITE, DPI, CEVIR, SIKISTIR],
  "magnet-baski-sayfasi": [KALITE, CEVIR, SIKISTIR, C],
  "resim-baski-kalitesi-kontrol": ["txt-to-pdf"],
  "urun-fotografi-hazirlama": [FILIGRAN, SIKISTIR, CEVIR, KONUM_SIL, KONTAK, ADLANDIR],
  "seffaf-imza-yapma": [BOYUT, KIRP, CEVIR],
  "belge-fotografi-duzeltme": uniq([PDFYAP, OCR, BULANIK, SIKISTIR, FILIGRAN, C], ["image-to-udf"]),
  "fotograflari-birlestirme": [YAZI, CERCEVE, SIKISTIR, BOYUT, PDFYAP],
  "resimden-yaziya-cevir": ["txt-to-pdf", "word-to-pdf", "word-to-udf"],
  "ai-fotograf-studyosu": uniq(["basvuru-fotografi-hazirla", BOYUT, KIRP, SIKISTIR, YUVARLAK, PDFYAP], ["cv-olustur", ...not(FOTO_EK, "ai-fotograf-studyosu")]),

  // ── Video ──
  "video-sikistirma": [VKES, VSES, VBOYUT, "video-bilgisi"],
  "video-donusturucu": VIDEO,
  "mov-mp4-cevirme": VIDEO,
  "webm-mp4-cevirme": VIDEO,
  "mkv-mp4-cevirme": VIDEO,
  "video-boyutlandirma": [VS, VKES, VYAZI, VMUZIK, VALT, VGIF],
  "video-fps-degistirme": not(VIDEO, "video-fps-degistirme"),
  "video-bilgisi": ["txt-to-pdf"],
  "video-bilgi-silme": uniq(VIDEO, ["mov-mp4-cevirme", "mkv-mp4-cevirme"]),
  "video-kesme": uniq([VS, VSES, VYAZI, VGIF, VKIRP, VBOYUT, VMUZIK, VALT, VBIRLES], [...VIDEO_EK]),
  "video-birlestirme": [VS, VKES, VMUZIK, VALT, VYAZI, VBOYUT],
  "video-bolme": [VS, VKARE, VBIRLES, VBOYUT, VYAZI, VSES, ADLANDIR],
  "video-tekrarlama": [VS, VMUZIK, VYAZI, VKES],
  "video-kirpma": VIDEO,
  "video-dondurme": uniq(VIDEO, ["mov-mp4-cevirme"]),
  "video-hizlandirma": VIDEO,
  "video-ters-cevirme": VIDEO,
  "video-renk-ayari": VIDEO,
  "videolari-yan-yana-koyma": [VS, VKES, VMUZIK, VYAZI, VBOYUT],
  "video-bulaniklastirma": VIDEO,
  "videoya-yazi-ekleme": [VS, VBOYUT, VKES, VMUZIK, VALT],
  "videoya-filigran-ekleme": [VS, VBOYUT, VKES, VBIRLES],
  "videoya-altyazi-ekleme": [VS, VBOYUT, VKES],
  "altyazi-donusturucu": [],
  "videodan-ses-cikarma": uniq([SKES, GURULTU, SSIK, ZIL, SESSIZ, SCEVIR, SBIRLES, "ses-yaziya-cevirme"], [...SES_EK]),
  "video-ses-kaldirma": [VMUZIK, VS, VKES, VYAZI, VGIF, VBOYUT],
  "videoya-muzik-ekleme": [VS, VKES, VBOYUT, VYAZI, VALT],
  "video-ses-yukseltme": [VS, VKES, VYAZI, VALT, VBOYUT],
  // GIF'i hemen MP4'e çevirmek işi geri alır; fotoğraf araçları da hareketi düşürür.
  "videodan-gif-yapma": [],
  "gif-mp4-cevirme": [VMUZIK, VYAZI, VBOYUT, VS],
  "videodan-fotograf-alma": [KIRP, SIKISTIR, YAZI, PDFYAP, VIDEOYAP, KOLAJ, KONTAK, ADLANDIR],
  "fotograftan-video-yapma": [VMUZIK, VYAZI, VS, VBOYUT, VALT],
  "ekran-kaydi": uniq([VKES, VS, VKIRP, VGIF, VYAZI, VALT, VSES, "webm-mp4-cevirme"], [...VIDEO_EK]),
  "kamera-kaydi": uniq([VKES, VS, VYAZI, VMUZIK, VALT, VSES, "webm-mp4-cevirme"], [...VIDEO_EK]),
  "ses-kaydi": uniq([SKES, GURULTU, SESSIZ, SYUKSELT, "ses-degistirici", SSIK, SVIDEO, "ses-yaziya-cevirme"], ["ses-hizi-degistirme", "ses-ters-cevirme"]),

  // ── Ses ──
  "ses-donusturucu": not(SES, SCEVIR),
  "m4a-mp3-cevirme": not(SES, SCEVIR),
  "wav-mp3-cevirme": not(SES, SCEVIR),
  "whatsapp-ses-mp3-cevirme": not(SES, SCEVIR),
  "ses-sikistirma": [SKES, SBIRLES, SVIDEO],
  "ses-kesme": uniq([SSIK, SYUKSELT, ZIL, SBIRLES, SVIDEO, SCEVIR], [...SES_EK]),
  "zil-sesi-yapma": [SYUKSELT, SKES],
  "ses-birlestirme": [SSIK, SYUKSELT, SKES, SESSIZ, SVIDEO],
  "ses-yukseltme": [SSIK, SKES, ZIL, SBIRLES, SVIDEO],
  "ses-hizi-degistirme": SES,
  "ses-degistirici": [...SES, VS],
  "ses-ters-cevirme": SES,
  "sessizlik-silme": SES,
  "gurultu-azaltma": [SESSIZ, SYUKSELT, SKES, SSIK, SBIRLES, VS, VALT],
  "sesten-video-yapma": [VYAZI, VALT, VKES, VS, VBOYUT],
  // Çıktı metindir: PDF ve Word belgesine dönüşür; ses/video işi bitmiş olduğundan başka ses aracı önerilmez.
  "ses-yaziya-cevirme": ["txt-to-pdf", "markdown-to-pdf"],
};

/**
 * Her araç için ilk 12 öneri çıktıyla gerçekten yapılacak işlerdir (ilk 6 öne çıkar, kalanı "Tüm uygun
 * araçlar" altında durur). Dosya türüne göre dökülmez. Dar kullanımlı araçlar yalnız ait oldukları
 * işin devamında, aşağıdaki küçük listelerle eklenir.
 */
const MAX = 12;
const EXTRA: Record<string, string[]> = {
  "aranabilir-pdf": ["pdf-to-excel", "pdf-to-ppt", "pdf-to-text", "pdf-to-epub", "pdf-to-markdown", "pdf-to-udf", "pdf-kesit-al", "extract-images", "pdf-sesli-oku", "pdf-tablo-buyut"],
  "rotate-pdf": ["flip-pdf", "pdf-yatay-yap", "resize-pdf"],
  "organize-pdf": ["alternate-mix-pdf", "pdf-tablo-buyut"],
  compress: ["pdf-to-pdfa"],
  watermark: ["imza-iste"],
  "page-numbers": ["imza-iste"],
  "fotograf-kirpma": ["kupa-baski-hazirlama", "magnet-baski-sayfasi", "tasma-payi-verme", "fotograftan-gif-yapma", "belge-tara", "kimlik-karti-tek-sayfa"],
  "gorsel-boyutlandir": ["urun-fotografi-hazirlama", "seffaf-imza-yapma", "resimden-renk-bulma", "ai-fotograf-studyosu"],
  "video-kesme": ["video-dondurme", "video-hizlandirma", "video-ters-cevirme", "video-renk-ayari", "videolari-yan-yana-koyma", "video-bulaniklastirma", "videoya-filigran-ekleme", "video-ses-kaldirma", "video-ses-yukseltme"],
};
export const NEXT: Record<string, string[]> = Object.fromEntries(
  Object.entries(RAW).map(([k, v]) => [k, uniq(v.slice(0, MAX), EXTRA[k] ?? [])]),
);
