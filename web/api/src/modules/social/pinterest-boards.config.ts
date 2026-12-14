/**
 * Pinterest pano YAPILANDIRMASI — tek yer.
 *
 * Yeni araç, pano ya da anahtar kelime eklemek için yalnız bu dosya düzenlenir; seçim mantığı
 * (`pinterest-board.ts`) buradaki verileri okur. Hiçbir şey kodun içine dağıtılmaz.
 *
 * Seçim sırası (bkz. chooseBoard):
 *   1. elle seçim  2. araç eşleştirmesi  3. blog kategorisi/etiketi  4. başlık+açıklama anahtar kelimesi  5. varsayılan
 */

export const PIN_BOARD_KEYS = ["cv", "pdf-duzenleme", "tarama", "gizlilik", "hukuk", "ogrenci", "donusum"] as const;
export type PinBoardKey = (typeof PIN_BOARD_KEYS)[number];

export function isPinBoardKey(value: unknown): value is PinBoardKey {
  return typeof value === "string" && (PIN_BOARD_KEYS as readonly string[]).includes(value);
}

/** Hiçbir kural tutmazsa gidilecek pano. */
export const DEFAULT_PIN_BOARD: PinBoardKey = "pdf-duzenleme";

/** Pinterest'te görünecek pano adı ve açıklaması (panolar bu bilgiyle oluşturulur, adla eşleştirilir). */
export const PIN_BOARDS: Record<PinBoardKey, { name: string; description: string }> = {
  cv: {
    name: "CV Örnekleri ve CV Hazırlama",
    description: "Meslek meslek CV örnekleri, iş başvurusu için CV hazırlama ipuçları ve hazır şablonlar.",
  },
  "pdf-duzenleme": {
    name: "PDF Düzenleme İpuçları",
    description: "PDF birleştirme, sıkıştırma, Word'e çevirme ve düzenleme için ücretsiz, pratik yöntemler.",
  },
  tarama: {
    name: "Telefonla Belge Tarama",
    description: "Telefonla belge tarama, fotoğrafı PDF yapma ve aranabilir PDF (OCR) ipuçları.",
  },
  gizlilik: {
    name: "Belge Gizliliği ve Kişisel Veri",
    description: "PDF paylaşmadan önce kişisel verileri koruma: kimlik numarası gizleme, üstveri temizleme.",
  },
  hukuk: {
    name: "Sözleşme ve Hukuk Belgeleri",
    description: "Sözleşme hazırlama ve kontrol, cezai şart hesaplama, UYAP belgeleriyle çalışma rehberleri.",
  },
  ogrenci: {
    name: "Öğrenciler İçin PDF ve Ödev İpuçları",
    description: "Ödev, tez ve ders notları için PDF birleştirme, sıkıştırma ve düzenleme ipuçları.",
  },
  donusum: {
    name: "E-kitap ve Metin Dönüşümü",
    description: "EPUB, Markdown, TXT, RTF ve ODT dosyalarını PDF'e çevirme; PDF'ten e-kitap ve Markdown çıkarma rehberleri.",
  },
};

/**
 * ARAÇ → PANO. Anahtar: aracın sayfa adresindeki ad (`/tools/<ad>`). Sitedeki TÜM araçlar burada olmalı;
 * eksik araç testte yakalanır (social-pinterest-boards.test.ts).
 */
export const TOOL_BOARD: Record<string, PinBoardKey> = {
  // ── PDF düzenleme ──
  "merge-pdf": "pdf-duzenleme",
  "pdf-birlestir-icindekiler": "pdf-duzenleme",
  "pdf-qr-ekle": "pdf-duzenleme",
  "split-pdf": "pdf-duzenleme",
  compress: "pdf-duzenleme",
  "rotate-pdf": "pdf-duzenleme",
  "delete-pages": "pdf-duzenleme",
  "organize-pdf": "pdf-duzenleme",
  "page-numbers": "pdf-duzenleme",
  watermark: "pdf-duzenleme",
  "pdf-to-word": "pdf-duzenleme",
  "pdf-to-excel": "pdf-duzenleme",
  "pdf-to-ppt": "pdf-duzenleme",
  "word-to-pdf": "pdf-duzenleme",
  "excel-to-pdf": "pdf-duzenleme",
  "ppt-to-pdf": "pdf-duzenleme",
  "pdf-to-image": "pdf-duzenleme",
  "pdf-to-text": "pdf-duzenleme",
  "txt-to-pdf": "donusum",
  "markdown-to-pdf": "donusum",
  "rtf-to-pdf": "donusum",
  "odt-to-pdf": "donusum",
  "epub-to-pdf": "donusum",
  "pdf-to-epub": "donusum",
  "pdf-to-markdown": "donusum",
  "html-to-pdf": "pdf-duzenleme",
  "extract-images": "pdf-duzenleme",
  "pdf-imzala": "pdf-duzenleme",
  "imza-iste": "pdf-duzenleme",
  "pdf-duzenle": "pdf-duzenleme",
  "pdf-karsilastir": "pdf-duzenleme",
  "pdf-kesit-al": "pdf-duzenleme",
  "sayfa-duzeni": "pdf-duzenleme",
  "resize-pdf": "pdf-duzenleme",
  "flip-pdf": "pdf-duzenleme",
  "pdf-yatay-yap": "pdf-duzenleme",
  "pdf-tablo-buyut": "pdf-duzenleme",
  "flatten-pdf": "pdf-duzenleme",
  "grayscale-pdf": "pdf-duzenleme",
  "repair-pdf": "pdf-duzenleme",
  "pdf-to-pdfa": "pdf-duzenleme",
  "alternate-mix-pdf": "pdf-duzenleme",
  "unlock-pdf": "pdf-duzenleme",
  "form-doldur": "pdf-duzenleme",
  "pdf-ceviri": "pdf-duzenleme",
  "pdf-sinav-olustur": "ogrenci",
  "pdf-ozetle": "ogrenci",
  "pdf-sohbet": "pdf-duzenleme",
  "pdf-yorumla": "pdf-duzenleme",
  "pdf-veri-cikar": "pdf-duzenleme",
  "ai-toplu-islem": "pdf-duzenleme",
  "gorsel-sikistir": "pdf-duzenleme",
  "gorsel-boyutlandir": "pdf-duzenleme",
  // ── Fotoğraf araçları (ayrı pano yok; Patron karar verene dek mevcut panolara) ──
  "fotograf-baski-boyutu": "pdf-duzenleme",
  "resim-baski-kalitesi-kontrol": "pdf-duzenleme",
  "magnet-baski-sayfasi": "pdf-duzenleme",
  "basvuru-fotografi-hazirla": "pdf-duzenleme",
  "resim-dpi-degistirme": "pdf-duzenleme",
  "fotografa-telif-hakki-ekleme": "pdf-duzenleme",
  "online-fotograf-duzenleme": "pdf-duzenleme",
  "fotograftan-gif-yapma": "pdf-duzenleme",
  "fotograflari-birlestirme": "pdf-duzenleme",
  "fotograf-bulaniklastirma": "gizlilik",
  "resim-buyutme": "pdf-duzenleme",
  "resme-cerceve-ekleme": "pdf-duzenleme",
  "resim-donusturucu": "pdf-duzenleme",
  "fotograf-dondurme": "pdf-duzenleme",
  "resme-filigran-ekleme": "pdf-duzenleme",
  "fotograf-kirpma": "pdf-duzenleme",
  "resme-yazi-ekleme": "pdf-duzenleme",
  "seffaf-imza-yapma": "pdf-duzenleme",
  "youtube-kucuk-resim-yapma": "pdf-duzenleme",
  "fotograf-kolaji-yapma": "pdf-duzenleme",
  "kontak-sayfasi": "pdf-duzenleme",
  "instagram-fotograf-bolme": "pdf-duzenleme",
  "fotografi-yuvarlak-yapma": "pdf-duzenleme",
  "qr-kod-olusturma": "pdf-duzenleme",
  "raw-jpg-cevirme": "pdf-duzenleme",
  "resimden-renk-bulma": "pdf-duzenleme",
  "tasma-payi-verme": "pdf-duzenleme",
  "toplu-resim-boyutlandirma": "pdf-duzenleme",
  "toplu-dosya-adi-degistirme": "pdf-duzenleme",
  "kupa-baski-hazirlama": "pdf-duzenleme",
  "urun-fotografi-hazirlama": "pdf-duzenleme",
  "vesikalik-fotograf-baski-sayfasi": "pdf-duzenleme",
  "exif-silme": "gizlilik",
  "exif-goruntuleyici": "gizlilik",
  "resimden-yaziya-cevir": "tarama",
  "belge-fotografi-duzeltme": "tarama",
  // ── Tarama ──
  "belge-tara": "tarama",
  "image-to-pdf": "tarama",
  "taranmis-pdf-ocr": "tarama",
  "aranabilir-pdf": "tarama",
  "deskew-pdf": "tarama",
  // ── Gizlilik ──
  "hassas-veri-gizle": "gizlilik",
  "ustveri-temizle": "gizlilik",
  encrypt: "gizlilik",
  // ── Hukuk ──
  "sozlesme-denetci": "hukuk",
  "udf-to-pdf": "hukuk",
  "pdf-to-udf": "hukuk",
  "word-to-udf": "hukuk",
  "udf-to-word": "hukuk",
  "udf-viewer": "hukuk",
  "image-to-udf": "hukuk",
  "e-basvuru-uyumluluk": "hukuk",
  "dilekce-sablonlari": "hukuk",
  "kimlik-karti-tek-sayfa": "pdf-duzenleme",
  "pdf-sesli-oku": "ogrenci",
  "pdf-ust-alt-bilgi": "pdf-duzenleme",
  "tiff-to-pdf": "tarama",
  // ── CV ──
  "cv-olustur": "cv",
  "ai-fotograf-studyosu": "cv",
  // ── Video ve ses araçları ile PDF Oluştur (ayrı pano yok; fotoğraf araçlarıyla aynı geçici kural) ──
  "altyazi-donusturucu": "pdf-duzenleme",
  "ekran-kaydi": "pdf-duzenleme",
  "fotograftan-video-yapma": "pdf-duzenleme",
  "gif-mp4-cevirme": "pdf-duzenleme",
  "gurultu-azaltma": "pdf-duzenleme",
  "kamera-kaydi": "pdf-duzenleme",
  "m4a-mp3-cevirme": "pdf-duzenleme",
  "mkv-mp4-cevirme": "pdf-duzenleme",
  "mov-mp4-cevirme": "pdf-duzenleme",
  "ses-birlestirme": "pdf-duzenleme",
  "ses-degistirici": "pdf-duzenleme",
  "ses-donusturucu": "pdf-duzenleme",
  "ses-hizi-degistirme": "pdf-duzenleme",
  "ses-kaydi": "pdf-duzenleme",
  "ses-kesme": "pdf-duzenleme",
  "ses-sikistirma": "pdf-duzenleme",
  "ses-yaziya-cevirme": "pdf-duzenleme",
  "ses-ters-cevirme": "pdf-duzenleme",
  "ses-yukseltme": "pdf-duzenleme",
  "sessizlik-silme": "pdf-duzenleme",
  "sesten-video-yapma": "pdf-duzenleme",
  "video-bilgi-silme": "pdf-duzenleme",
  "video-bilgisi": "pdf-duzenleme",
  "video-birlestirme": "pdf-duzenleme",
  "video-bolme": "pdf-duzenleme",
  "video-boyutlandirma": "pdf-duzenleme",
  "video-bulaniklastirma": "pdf-duzenleme",
  "video-dondurme": "pdf-duzenleme",
  "video-donusturucu": "pdf-duzenleme",
  "video-fps-degistirme": "pdf-duzenleme",
  "video-hizlandirma": "pdf-duzenleme",
  "video-kesme": "pdf-duzenleme",
  "video-kirpma": "pdf-duzenleme",
  "video-renk-ayari": "pdf-duzenleme",
  "video-ses-kaldirma": "pdf-duzenleme",
  "video-ses-yukseltme": "pdf-duzenleme",
  "video-sikistirma": "pdf-duzenleme",
  "video-tekrarlama": "pdf-duzenleme",
  "video-ters-cevirme": "pdf-duzenleme",
  "videodan-fotograf-alma": "pdf-duzenleme",
  "videodan-gif-yapma": "pdf-duzenleme",
  "videodan-ses-cikarma": "pdf-duzenleme",
  "videolari-yan-yana-koyma": "pdf-duzenleme",
  "videoya-altyazi-ekleme": "pdf-duzenleme",
  "videoya-filigran-ekleme": "pdf-duzenleme",
  "videoya-muzik-ekleme": "pdf-duzenleme",
  "videoya-yazi-ekleme": "pdf-duzenleme",
  "wav-mp3-cevirme": "pdf-duzenleme",
  "webm-mp4-cevirme": "pdf-duzenleme",
  "whatsapp-ses-mp3-cevirme": "pdf-duzenleme",
  "yazi-editoru": "pdf-duzenleme",
  "zil-sesi-yapma": "pdf-duzenleme",
};

/**
 * BLOG KATEGORİSİ / ETİKETİ → PANO. Yazının kategorileri ve adresindeki sözcüklerle eşleşir.
 * Terimler küçük harfe ve Türkçe karaktersiz yazıya çevrilerek karşılaştırılır (ö→o, ı→i…).
 * Üç harf ve altı terimler TAM sözcük, uzun terimler sözcük BAŞI olarak aranır ("sozlesme" → "sozlesmesi" de tutar).
 * Sıra önemlidir: ilk tutan kazanır.
 */
export const CATEGORY_RULES: { board: PinBoardKey; terms: string[] }[] = [
  { board: "cv", terms: ["cv", "ozgecmis", "europass", "on yazi", "cover letter", "resume", "is basvurusu", "mulakat", "ats"] },
  { board: "hukuk", terms: ["sozlesme", "uyap", "cezai sart", "ihale", "sartname", "kira kontrat", "dilekce", "contract", "tender"] },
  { board: "gizlilik", terms: ["kvkk", "kimlik", "metadata", "ustveri", "karart", "redact", "kisisel veri", "hassas veri", "privacy", "gizlilik"] },
  { board: "donusum", terms: ["epub", "e-kitap", "ekitap", "markdown"] },
  { board: "tarama", terms: ["belge tara", "tarama", "tarayici", "scan", "ocr", "fotograftan pdf", "aranabilir"] },
];

/**
 * BAŞLIK + AÇIKLAMA ANAHTAR KELİMELERİ → PANO (kategori tutmadığında son çare).
 * Aynı eşleştirme kuralları; sıra yine önemlidir.
 */
export const KEYWORD_RULES: { board: PinBoardKey; terms: string[] }[] = [
  ...CATEGORY_RULES,
  {
    board: "ogrenci",
    terms: ["odev", "tez", "tezi", "tezler", "ogrenci", "universite", "ders notu", "ders notlari", "akademik", "makale", "student", "homework", "thesis"],
  },
];
