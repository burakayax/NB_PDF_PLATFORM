// Blog adres (slug) tabloları — KÜÇÜK ve bağımsız. Ana pakete (enSlugs.mjs üzerinden) girdiği için ağır
// blog içerik dosyalarını (blogContentCv3 / blogContentYatay ve onların veri dosyaları) çekmez.
// Yeni meslek/yazı eklerken adres burada, metin ilgili blogContent*.mjs dosyasında tutulur.

/** Meslek id → { TR slug, EN slug, TR başlık adı, EN başlık adı, TR yalın ad, EN yalın ad } */
export const CV_PROFESSION_SLUGS = {
  sales: ["satis-danismani-cv-ornegi", "sales-representative-cv-example", "Satış Danışmanı", "Sales Representative"],
  accounting: ["muhasebeci-cv-ornegi", "accountant-cv-example", "Muhasebeci", "Accountant"],
  software: ["yazilim-gelistirici-cv-ornegi", "software-developer-cv-example", "Yazılımcı", "Software Developer"],
  teacher: ["ogretmen-cv-ornegi", "teacher-cv-example", "Öğretmen", "Teacher"],
  health: ["hemsire-cv-ornegi", "nurse-cv-example", "Hemşire", "Nurse"],
  support: ["musteri-temsilcisi-cv-ornegi", "customer-service-cv-example", "Müşteri Temsilcisi", "Customer Service Representative"],
  hr: ["insan-kaynaklari-uzmani-cv-ornegi", "hr-specialist-cv-example", "İnsan Kaynakları Uzmanı", "HR Specialist"],
  marketing: ["dijital-pazarlama-uzmani-cv-ornegi", "digital-marketing-cv-example", "Dijital Pazarlama Uzmanı", "Digital Marketing Specialist"],
  engineer: ["muhendis-cv-ornegi", "engineer-cv-example", "Mühendis", "Engineer"],
  hospitality: ["garson-otel-restoran-cv-ornegi", "hospitality-server-cv-example", "Garson / Otel / Restoran Çalışanı", "Hospitality & Restaurant Worker"],
  logistics: ["depo-lojistik-cv-ornegi", "warehouse-logistics-cv-example", "Lojistik ve Depo Çalışanı", "Warehouse & Logistics Associate"],
  manager: ["yonetici-cv-ornegi", "manager-cv-example", "Yönetici", "Manager"],
  design: ["grafik-tasarimci-cv-ornegi", "graphic-designer-cv-example", "Grafik Tasarımcı", "Graphic Designer"],
  admin: ["ofis-asistani-cv-ornegi", "office-administrator-cv-example", "Ofis Asistanı / Sekreter", "Office Administrator"],
};

/** EN slug eşlemesi (enSlugs.mjs buradan beslenir). */
export const CV_PROFESSION_EN_SLUGS = Object.fromEntries(Object.values(CV_PROFESSION_SLUGS).map(([tr, en]) => [tr, en]));

export const YATAY_EN_SLUGS = {
  "pdf-yatay-yapma-dikey-pdf-yatay-sayfa": "make-pdf-landscape-without-rotating",
  "dikey-sayfada-kucuk-kalan-tablo-yatay-pdf": "wide-table-tiny-in-portrait-pdf",
  "dikey-yatay-karisik-pdf-sayfa-yonu": "fix-mixed-orientation-pdf-pages",
};

export const QR_TOC_EN_SLUGS = {
  "pdf-ye-qr-kod-ekleme-rehberi": "add-qr-code-to-pdf-guide",
  "kartvizit-qr-kod-vcard-nasil-yapilir": "business-card-vcard-qr-code",
  "dava-dosyasi-ihale-icindekiler-yer-imi": "case-file-tender-table-of-contents-bookmarks",
};

export const TIFF_EN_SLUGS = {
  "tiff-pdf-cevirme-cok-sayfali-tif": "convert-multi-page-tiff-to-pdf",
};

export const PDF_HEDEF_EN_SLUGS = {
  "pdf-1-mb-alti-kucultme-hedef-boyut": "compress-pdf-under-1-mb-target-size",
};

export const TABLO_EN_SLUGS = {
  "pdf-tablo-yazisi-kucuk-buyutme": "enlarge-small-text-in-pdf-table",
};

export const HAMLE_EN_SLUGS = {
  "okula-universiteye-dilekce-nasil-yazilir": "how-to-write-petition-school-university",
  "mp4-video-kucultme-mb-dusurme": "make-mp4-smaller-reduce-video-size-mb",
  "pdf-udf-cevirme-uyap": "convert-pdf-to-udf-uyap",
  "pdf-siyah-beyaz-yapma-gri-tonlama": "make-pdf-black-and-white-grayscale",
  "e-devletten-indirilen-pdf-nerede-acilmiyor": "find-and-open-downloaded-pdf",
  "e-devlete-pdf-belge-yukleme-yuklenmiyor": "pdf-upload-not-working-rejected-file",
  "kimlik-surucu-belgesi-on-arka-tek-dosya-pdf": "scan-both-sides-of-id-on-one-page",
  "bilgisayarda-ekran-kaydi-alma-sesli": "record-computer-screen-with-sound",
  "video-birlestirme-nasil-yapilir-programsiz": "merge-videos-without-software",
  "iphone-android-zil-sesi-yapma": "make-ringtone-iphone-android",
  "ses-kaydini-yaziya-cevirme-ucretsiz": "transcribe-voice-recording-to-text",
};

/** Fotoğraf yazıları. Metin dosyasından (blogContentFoto.mjs, ~75 KB) alınınca o dosya her sayfanın açılışında iniyordu.
 *  Yeni fotoğraf yazısı eklenince buraya da eklenir; blogSlugTables testi eksiği yakalar. */
export const FOTO_EN_SLUGS = {
  "toplu-resim-boyutlandirma-kucultme-nasil-yapilir": "how-to-resize-many-images-at-once",
  "fotograf-kirpma-hazir-oranlar-kare-4-5-9-16": "crop-a-photo-to-the-right-aspect-ratio",
  "yan-yatan-fotograf-nasil-duzeltilir-dondurme-aynalama": "fix-a-sideways-photo-rotate-or-mirror",
  "karanlik-fotograf-aydinlatma-parlaklik-kontrast-ayari": "brighten-a-dark-photo-online",
  "resme-yazi-ekleme-meme-afis-baslik-emoji": "add-text-to-a-photo-captions-and-memes",
  "resme-cerceve-ekleme-polaroid-yuvarlak-kose-golge": "add-a-polaroid-frame-or-rounded-corners",
  "fotograflara-filigran-ekleme-telif-yazisi-tum-gorsele-yayma": "watermark-your-photos-before-sharing",
  "fotografa-telif-hakki-yazma-exif-telif-notu": "embed-copyright-info-in-photo-files",
  "kupa-baskisi-icin-fotograf-hazirlama-olcu-tasma-payi-ayna": "prepare-a-photo-for-mug-printing",
  "magnet-ve-etiket-baski-sayfasi-a4-dizilimi-kesim-isaretleri": "lay-out-magnets-and-labels-on-a-sheet",
  "fotograftaki-yuz-plaka-kimlik-numarasi-nasil-bulaniklastirilir": "blur-faces-and-plates-in-a-photo",
  "fotograf-nerede-ve-ne-zaman-cekildi-exif-bilgisi-okuma": "read-where-and-when-a-photo-was-taken",
  "youtube-kucuk-resim-nasil-yapilir-kapak-gorseli-hazirlama": "make-a-youtube-thumbnail-without-design-skills",
  "fotograf-kolaji-nasil-yapilir-hazir-yerlesim-bosluk-kose": "make-a-photo-collage-in-your-browser",
  "instagram-panorama-gonderi-fotograf-bolme-kaydirmali": "post-a-panorama-on-instagram-as-a-carousel",
  "yuvarlak-profil-fotografi-nasil-yapilir-daire-kirpma-png": "make-a-round-profile-picture",
  "fotograflardan-gif-nasil-yapilir-kare-suresi-boyut": "turn-several-photos-into-a-gif",
  "wifi-qr-kod-nasil-olusturulur-misafir-icin": "create-a-wifi-qr-code-for-guests",
  "fotograflari-toplu-yeniden-adlandirma-sirali-dosya-adi": "rename-hundreds-of-photos-in-one-go",
  "raw-dosya-jpg-yapma-cr2-nef-arw-gomulu-onizleme": "open-raw-files-as-jpg-what-you-really-get",
  "fotograftan-renk-kodu-bulma-hex-renk-paleti-cikarma": "pull-a-color-palette-from-a-photo",
  "kontak-sayfasi-nedir-musteriye-fotograf-sectirme-pdf": "contact-sheets-let-clients-pick-photos",
  "fotograf-baski-boyutlari-10x15-13x18-a4-hazirlama-300-dpi": "get-a-photo-ready-for-4x6-and-a4-prints",
  "resim-dpi-nasil-degistirilir-300-dpi-yapma-kalite-kaybi": "change-image-dpi-without-losing-quality",
  "vesikalik-fotografi-10x15-kagida-dizme-evde-baski": "print-passport-photos-at-home-on-4x6-paper",
  "tasma-payi-nedir-nasil-verilir-matbaa-icin-gorsel": "what-is-bleed-and-how-to-add-it",
  "urun-fotografi-beyaz-zemin-kare-tuval-e-ticaret": "clean-white-background-product-photos",
  "imza-arka-plani-silme-seffaf-imza-png-yapma": "make-a-transparent-signature-png",
  "egri-cekilmis-belge-fotografi-duzeltme-dort-kose": "straighten-a-skewed-document-photo",
  "basvuru-fotografi-yukleme-hatasi-boyut-kb-siniri-cozumu": "fix-photo-upload-errors-on-application-forms",
  "jpg-png-webp-avif-heic-farki-hangisi-secilmeli": "jpg-png-webp-avif-heic-which-to-choose",
  "heic-dosyasi-nasil-acilir-jpg-yapma": "how-to-open-heic-files-and-convert-to-jpg",
  "resimden-yazi-cikarma-ocr-nasil-yapilir": "extract-text-from-an-image-ocr",
  "fotograflari-birlestirme-yan-yana-alt-alta": "combine-photos-side-by-side-or-stacked",
  "fotograftan-konum-bilgisi-silme-exif": "remove-location-from-a-photo-exif",
  "baski-icin-fotograf-cozunurlugu-dpi": "photo-resolution-and-dpi-for-printing",
  "kucuk-fotografi-buyutme-bulanik-olmasin": "enlarge-a-small-photo-without-expecting-miracles",
};
