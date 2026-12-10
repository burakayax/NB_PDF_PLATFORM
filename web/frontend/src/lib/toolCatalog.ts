/**
 * ARAÇ KATALOĞU — her aracın adı, açıklaması, ikonu, kategorisi ve rengi.
 *
 * Tek kaynak: hem ana sayfadaki tam araç listesi hem de araçların yükleme
 * ekranındaki ortak panel (ToolUploadPanel) buradan beslenir. Daha önce ad ve
 * ikon listede, renk başka bir tabloda, yükleme ekranı ise her araçta ayrı ayrı
 * yazılıydı; araçların çoğu birbirinden farklı görünüyordu.
 *
 * Bileşen dosyasından AYRI tutulur: yükleme paneli bu veriyi okumak için ağır
 * bir bölüm bileşenini (ve framer-motion'ı) yüklemek zorunda kalmasın.
 *
 * Sınıf adları TAM yazılmalıdır (Tailwind derleme sırasında metni tarar);
 * `bg-${x}-500` gibi birleştirmeler üretimde renksiz kalır.
 */
import {
  ScanLine,
  Contrast,
  Shuffle,
  Scaling,
  FlipHorizontal2,
  RectangleHorizontal, ZoomIn,
  ArrowRightLeft,
  Camera,
  Combine,
  Droplets,
  Eraser,
  FileImage,
  FileInput,
  FileOutput,
  FileSearch,
  FileCheck2,
  FileSpreadsheet,
  FileStack,
  FileText,
  Archive,
  Grid2x2,
  FileSignature,
  FileType2,
  Files,
  Globe,
  Hash,
  Highlighter,
  Image as ImageIcon,
  Languages,
  Layers,
  Layout,
  ListOrdered,
  Lock,
  Maximize2,
  MessageSquareText,
  Minimize2,
  PenTool,
  Presentation,
  Repeat,
  Scale,
  Scan,
  Scissors,
  Sparkles,
  SquareSplitHorizontal,
  Table2,
  Trash2,
  Unlock,
  Wrench,
  QrCode,
  ListTree,
  type LucideIcon,
  Gavel,
  FilePen,
  FileUser,
  UserRound,
  ListChecks,
  ScanFace,
} from "lucide-react";
import { PHOTO_TOOL_META } from "../seo/photoTools.mjs";
import { VIDEO_TOOL_META } from "../seo/videoTools.mjs";
import { VIDEO_ICONS } from "./videoToolIcons";
import { PHOTO_ICONS } from "./photoToolIcons";

/** Araç kategorileri — ana sayfadaki listede başlık ve süzgeç olarak kullanılır. */
export type CategoryId = "ai" | "edit" | "scan" | "convert" | "security" | "legal" | "photo" | "video";

export type Tool = {
  id: string;
  cat: CategoryId;
  Icon: LucideIcon;
  /** Üyelik istemeden, cihazda anında çalışır. */
  free?: boolean;
  /** Ücretsiz ama üye girişi ister (cihazda çalışır, maliyeti yoktur). */
  account?: boolean;
  ai?: boolean;
  tr: { name: string; desc: string };
  en: { name: string; desc: string };
};

export const TOOLS: Tool[] = [
  // ── Yapay zekâ ────────────────────────────────────────────────────────────
  {
    id: "pdf-ozetle", cat: "ai", Icon: Sparkles, ai: true,
    tr: { name: "PDF Özetle", desc: "Uzun belgenin ana fikrini birkaç saniyede çıkarır." },
    en: { name: "Summarize PDF", desc: "Pulls the key points out of a long document in seconds." },
  },
  {
    id: "pdf-sohbet", cat: "ai", Icon: MessageSquareText, ai: true,
    tr: { name: "PDF ile Sohbet", desc: "Belgeye soru sorun, cevabı kaynağıyla alın." },
    en: { name: "Chat with PDF", desc: "Ask the document questions and get sourced answers." },
  },
  {
    id: "pdf-ceviri", cat: "ai", Icon: Languages, ai: true,
    tr: { name: "PDF Çeviri", desc: "Düzeni bozmadan belgeyi başka dile çevirir." },
    en: { name: "Translate PDF", desc: "Translates the document while keeping its layout." },
  },
  {
    id: "pdf-sinav-olustur", cat: "ai", Icon: ListChecks, ai: true,
    tr: { name: "Soru / Test Oluştur", desc: "Belgenizden çoktan seçmeli ve doğru-yanlış sorular üretir; testi çözün ya da PDF indirin." },
    en: { name: "Quiz Maker", desc: "Creates multiple-choice and true/false questions from your document; take the quiz or download a PDF." },
  },
  {
    id: "pdf-karsilastir", cat: "ai", Icon: ArrowRightLeft, ai: true,
    tr: { name: "PDF Karşılaştır", desc: "İki sürüm arasındaki farkları madde madde gösterir." },
    en: { name: "Compare PDFs", desc: "Lists what changed between two versions." },
  },
  {
    id: "sozlesme-denetci", cat: "ai", Icon: Gavel, ai: true,
    tr: { name: "Sözleşme Denetçisi", desc: "Riskli maddeleri bulur, belgede boyar; detaylı denetim mevzuatı da kontrol eder." },
    en: { name: "Contract Auditor", desc: "Finds and highlights risky clauses; the detailed audit also checks current law." },
  },
  {
    id: "ai-fotograf-studyosu", cat: "photo", Icon: UserRound, ai: true,
    tr: { name: "AI Fotoğraf Stüdyosu", desc: "Sıradan bir fotoğrafınızdan vesikalık, biyometrik, CV ve LinkedIn fotoğrafı hazırlar; arka planı değiştirir. Fotoğraf cihazınızdan çıkmaz." },
    en: { name: "AI Photo Studio", desc: "Prepares ID, biometric, CV and LinkedIn photos and swaps the background. The photo never leaves your device." },
  },
  {
    id: "pdf-veri-cikar", cat: "ai", Icon: Table2, ai: true,
    tr: { name: "PDF Veri Çıkar", desc: "Fatura ve formlardaki bilgileri tabloya döker." },
    en: { name: "Extract Data", desc: "Turns invoice and form fields into a clean table." },
  },
  {
    id: "ai-toplu-islem", cat: "ai", Icon: FileStack, ai: true,
    tr: { name: "AI Toplu İşlem", desc: "Onlarca belgeyi tek seferde özetler veya işler." },
    en: { name: "AI Batch", desc: "Summarizes or processes dozens of files at once." },
  },
  {
    id: "taranmis-pdf-ocr", cat: "scan", Icon: FileSearch, account: true,
    tr: { name: "Taranmış PDF (OCR)", desc: "Taranmış sayfadaki yazıyı okunabilir metne çevirir." },
    en: { name: "Scanned PDF (OCR)", desc: "Turns scanned pages into text you can read and copy." },
  },
  {
    id: "aranabilir-pdf", cat: "scan", Icon: FileCheck2, account: true,
    tr: { name: "Aranabilir PDF", desc: "Taranmış belgede Ctrl+F ile arama yapabilir hale gelin." },
    en: { name: "Searchable PDF", desc: "Make a scanned document findable with Ctrl+F." },
  },

  // ── Düzenle ───────────────────────────────────────────────────────────────
  {
    id: "pdf-duzenle", cat: "edit", Icon: FileType2,
    tr: { name: "PDF Düzenle", desc: "PDF'in içindeki yazıyı siler, düzeltir ya da yerine yenisini yazar." },
    en: { name: "Edit PDF", desc: "Deletes, fixes or replaces the text inside a PDF." },
  },
  {
    id: "yazi-editoru", cat: "edit", Icon: FilePen, account: true,
    tr: { name: "PDF Oluştur", desc: "Word gibi sıfırdan yaz: tablo, grafik, simge, resim ekle, istediğin yere sürükle; PDF olarak indir." },
    en: { name: "Create PDF", desc: "Write from scratch like Word: add tables, charts, symbols and images, drag them anywhere, and download a PDF." },
  },
  {
    id: "cv-olustur", cat: "edit", Icon: FileUser, account: true,
    tr: { name: "CV Oluştur", desc: "30 hazır şablondan seçin, bilgilerinizi girin; CV'niz canlı oluşsun, ATS röntgeniyle kontrol edin, PDF veya Word indirin." },
    en: { name: "CV Maker", desc: "Pick from 30 templates, fill in your details, watch your CV build live, check it with the ATS X-ray and download PDF or Word." },
  },
  {
    id: "pdf-imzala", cat: "edit", Icon: PenTool, free: true,
    tr: { name: "PDF İmzala", desc: "Parmağınızla ya da farenizle imza atıp belgenin istediğiniz yerine koyar." },
    en: { name: "Sign PDF", desc: "Draw your signature with finger or mouse and place it on the document." },
  },
  {
    id: "pdf-yorumla", cat: "edit", Icon: Highlighter, free: true,
    tr: { name: "PDF İşaretle", desc: "Belgenin üzerini fosforlu kalemle çizer gibi işaretler; not, ok ve kutu eklersiniz." },
    en: { name: "Markup PDF", desc: "Marks up a document like a highlighter; add notes, arrows and boxes." },
  },
  {
    id: "merge", cat: "edit", Icon: Combine, free: true,
    tr: { name: "PDF Birleştir", desc: "Ayrı ayrı duran PDF dosyalarını sizin dizdiğiniz sırayla tek dosya yapar." },
    en: { name: "Merge PDF", desc: "Joins separate PDF files into one, in the order you choose." },
  },
  {
    id: "split", cat: "edit", Icon: SquareSplitHorizontal, free: true,
    tr: { name: "PDF Böl", desc: "Uzun bir PDF'ten yalnız ihtiyacınız olan sayfaları alıp ayrı bir dosya yapar." },
    en: { name: "Split PDF", desc: "Takes just the pages you need out of a long PDF and saves them as a new file." },
  },
  {
    id: "organize-pdf", cat: "edit", Icon: ListOrdered, free: true,
    tr: { name: "Sayfa Sırala", desc: "PDF'in sayfalarının yerini değiştirir. Örneğin sondaki sayfayı en başa alabilirsiniz." },
    en: { name: "Reorder Pages", desc: "Changes the order of pages, for example moving the last page to the front." },
  },
  {
    id: "delete-pages", cat: "edit", Icon: Trash2, free: true,
    tr: { name: "Sayfa Sil", desc: "PDF'teki gereksiz sayfaları atar; kalan sayfalar yeni dosya olarak iner." },
    en: { name: "Delete Pages", desc: "Throws away pages you do not need and gives you the rest as a new file." },
  },
  {
    id: "rotate-pdf", cat: "edit", Icon: Repeat, free: true,
    tr: { name: "PDF Döndür", desc: "Yan ya da ters duran sayfaları okunacak şekilde düz çevirir." },
    en: { name: "Rotate PDF", desc: "Turns sideways or upside-down pages so you can read them." },
  },
  {
    id: "pdf-kesit-al", cat: "edit", Icon: Scissors, free: true,
    tr: { name: "PDF'ten Kesit Al", desc: "Sayfanın seçtiğiniz bir bölümünü (tablo, resim, paragraf) fotoğraf olarak kaydeder." },
    en: { name: "Snip to Image", desc: "Saves a part of a page you select, such as a table or picture, as an image." },
  },
  {
    id: "compress", cat: "edit", Icon: Minimize2,
    tr: { name: "PDF Sıkıştır", desc: "PDF dosyasının boyutunu (MB) küçültür; e-postaya ya da başvuru sitesine sığsın diye." },
    en: { name: "Compress PDF", desc: "Makes a PDF file smaller in MB so it fits in an email or upload form." },
  },
  {
    id: "gorsel-sikistir", cat: "photo", Icon: FileImage, free: true,
    tr: { name: "Fotoğraf Sıkıştır", desc: "Fotoğrafların dosya boyutunu (MB) düşürür, görüntü aynı kalır gibi görünür. E-postaya ve başvuru sitelerine sığsın diye." },
    en: { name: "Compress Photo", desc: "Make photos smaller while keeping them sharp." },
  },
  {
    id: "gorsel-boyutlandir", cat: "photo", Icon: Maximize2, free: true,
    tr: { name: "Fotoğraf Boyutlandır", desc: "Fotoğrafın en ve boyunu istediğiniz ölçüye getirir: Instagram, vize ya da YouTube gibi hazır ölçülerden birini seçebilir veya kendi istediğiniz değeri girebilirsiniz." },
    en: { name: "Resize Photo", desc: "Set a photo to exactly the size you need." },
  },
  {
    id: "basvuru-fotografi-hazirla", cat: "photo", Icon: ScanFace, free: true,
    tr: { name: "Başvuru Fotoğrafı Hazırla", desc: "Sınav, vize ve iş başvurusuna yükleyeceğiniz fotoğrafı istenen ölçüye ve dosya boyutuna (KB) getirir." },
    en: { name: "Application Photo Maker", desc: "Resize and compress your exam, visa or job application photo to the rules." },
  },
  {
    id: "extract-images", cat: "edit", Icon: ImageIcon,
    tr: { name: "Görselleri Çıkar", desc: "PDF'in içindeki fotoğraf ve logoları tek tek dosya olarak çıkarır." },
    en: { name: "Extract Images", desc: "Pulls the photos and logos out of a PDF as separate files." },
  },
  {
    id: "page-numbers", cat: "edit", Icon: Hash,
    tr: { name: "Sayfa Numarası", desc: "Her sayfanın altına ya da üstüne 1, 2, 3 diye sayfa numarası yazar." },
    en: { name: "Page Numbers", desc: "Writes 1, 2, 3 page numbers at the top or bottom of every page." },
  },
  {
    id: "watermark", cat: "edit", Icon: Droplets,
    tr: { name: "Filigran Ekle", desc: "Her sayfanın üzerine «GİZLİ», «TASLAK» ya da adınız gibi bir yazı basar." },
    en: { name: "Add Watermark", desc: "Stamps text such as CONFIDENTIAL, DRAFT or your name on every page." },
  },
  {
    id: "imza-iste", cat: "security", Icon: FileSignature,
    tr: { name: "İmza İste", desc: "Belgeyi imzalaması için başka birine bağlantı olarak gönderir; imzalanmış hali size gelir." },
    en: { name: "Request Signature", desc: "Sends a document to someone else to sign by link; the signed copy comes back to you." },
  },
  {
    id: "tiff-to-pdf", cat: "convert", Icon: FileType2, free: true,
    tr: { name: "TIFF'ten PDF'e", desc: "Tarayıcıdan çıkan TIFF dosyasını PDF'e çevirir. Bir TIFF'in içinde birkaç sayfa olabilir; hepsi sırayla PDF'e konur." },
    en: { name: "TIFF to PDF", desc: "Turn single or multi-page TIFF scans into a PDF; page order is kept." },
  },
  {
    id: "pdf-ust-alt-bilgi", cat: "edit", Icon: Hash, free: true,
    tr: { name: "Üst / Alt Bilgi Ekle", desc: "Her sayfanın üstüne ve altına başlık, tarih, dosya adı ve sayfa numarası yazın." },
    en: { name: "Add Header / Footer", desc: "Put a title, date, file name and page number at the top and bottom of every page." },
  },
  {
    id: "pdf-sesli-oku", cat: "convert", Icon: Scale, free: true,
    tr: { name: "Sesli Okuma", desc: "PDF'i ya da yazdığınız metni doğal bir Türkçe sesle dinleyin; ses dosyası olarak indirin." },
    en: { name: "Read Aloud", desc: "Listen to a PDF or your text in a natural Turkish voice; download it as an audio file." },
  },
  {
    id: "kimlik-karti-tek-sayfa", cat: "photo", Icon: Scale, free: true,
    tr: { name: "Kimlik Ön–Arka Tek Sayfa", desc: "Kimlik, ehliyet veya pasaportunuzun fotoğraflarından, iki yüzü tek A4 kâğıtta gerçek boyutta duran fotokopi hazırlar." },
    en: { name: "ID Front+Back on One Page", desc: "Put both sides of an ID, licence or passport on one A4 page at real size." },
  },
  {
    id: "sayfa-duzeni", cat: "edit", Icon: Grid2x2, free: true,
    tr: { name: "PDF Sayfa Düzeni", desc: "Birkaç sayfayı tek kâğıda küçülterek basar (kâğıt tasarrufu) ya da katlanınca kitapçık olacak şekilde dizer." },
    en: { name: "PDF Page Layout", desc: "Prints several pages on one sheet to save paper, or lays them out as a foldable booklet." },
  },
  {
    id: "pdf-to-pdfa", cat: "edit", Icon: Archive,
    tr: { name: "PDF'ten PDF/A'ya (Arşiv)", desc: "Resmi kurumların arşiv için istediği PDF/A biçimine çevirir; belge yıllar sonra da aynı görünür." },
    en: { name: "PDF to PDF/A (Archive)", desc: "Converts to the PDF/A archive format offices ask for, so it looks the same years later." },
  },
  {
    id: "pdf-qr-ekle", cat: "edit", Icon: QrCode, account: true,
    tr: { name: "PDF'ye QR Kod Ekle", desc: "Link, kişi kartı, WhatsApp, Wi-Fi QR kodunu sayfada istediğin yere koy." },
    en: { name: "Add QR Code to PDF", desc: "Place a link, contact card, WhatsApp or Wi-Fi QR code anywhere on the page." },
  },
  {
    id: "pdf-birlestir-icindekiler", cat: "edit", Icon: ListTree, account: true,
    tr: { name: "Birleştir + İçindekiler", desc: "PDF'leri birleştirir; tıklanabilir içindekiler sayfası ve yer imleri ekler." },
    en: { name: "Merge + Table of Contents", desc: "Merges PDFs and adds a clickable contents page and bookmarks." },
  },
  {
    id: "ustveri-temizle", cat: "edit", Icon: Eraser, account: true,
    tr: { name: "PDF Gizli Bilgi Temizle", desc: "Dosyanın içinde görünmeden duran yazar adı, tarih ve program bilgilerini siler." },
    en: { name: "Remove PDF Metadata", desc: "Removes hidden details inside the file such as author name, dates and software." },
  },
  {
    id: "form-doldur", cat: "edit", Icon: FileText, account: true,
    tr: { name: "PDF Form Doldur", desc: "PDF formundaki boş kutuları ekranda yazarak doldurur; yazıcıya ve kaleme gerek kalmaz." },
    en: { name: "Fill PDF Form", desc: "Fill in the blank boxes of a PDF form on screen, no printer or pen needed." },
  },
  {
    id: "grayscale-pdf", cat: "edit", Icon: Contrast,
    tr: { name: "PDF Siyah-Beyaz Yap", desc: "Renkli PDF'i siyah-beyaz yapar; yazıcıda renkli mürekkep harcanmaz." },
    en: { name: "Grayscale PDF", desc: "Turns a colour PDF black and white so printing uses no colour ink." },
  },
  {
    id: "resize-pdf", cat: "edit", Icon: Scaling,
    tr: { name: "PDF Sayfa Boyutunu Değiştir", desc: "Sayfaların kâğıt ölçüsünü değiştirir: örneğin farklı boydaki sayfaları A4 yapar." },
    en: { name: "Resize PDF Pages", desc: "Changes the paper size of pages, for example making mixed pages all A4." },
  },
  {
    id: "flip-pdf", cat: "edit", Icon: FlipHorizontal2,
    tr: { name: "PDF Çevir (Ayna)", desc: "Sayfaları aynadaki görüntü gibi ters çevirir; transfer baskı gibi işler için." },
    en: { name: "Flip PDF", desc: "Mirrors pages, for jobs such as transfer printing." },
  },
  {
    id: "pdf-yatay-yap", cat: "edit", Icon: RectangleHorizontal,
    tr: { name: "PDF Yatay Yap", desc: "Dik duran sayfaları yan (yatay) kâğıda yerleştirir; yazılar dönmez, düz okunur." },
    en: { name: "PDF to Landscape", desc: "Puts upright pages onto landscape paper; text stays the right way up." },
  },
  {
    id: "pdf-tablo-buyut", cat: "edit", Icon: ZoomIn,
    tr: { name: "PDF Tablo Büyüt", desc: "Küçücük yazılı tabloyu sayfaya büyütür; satırlar bölünmeden sonraki sayfalara akar." },
    en: { name: "Enlarge PDF Table", desc: "Blows a tiny-print table up to fill the page; rows flow onto new pages without being cut." },
  },
  {
    id: "alternate-mix-pdf", cat: "edit", Icon: Shuffle,
    tr: { name: "PDF Sırayla Birleştir", desc: "Ön yüzleri ve arka yüzleri ayrı taranmış iki PDF'i doğru sayfa sırasıyla birleştirir." },
    en: { name: "Alternate & Mix PDF", desc: "Combines two PDFs of separately scanned fronts and backs into the correct page order." },
  },
  {
    id: "deskew-pdf", cat: "edit", Icon: ScanLine,
    tr: { name: "PDF Eğri Taramayı Düzelt", desc: "Tarayıcıdan yamuk çıkmış sayfaları düzeltir." },
    en: { name: "Deskew PDF", desc: "Straightens pages that came out crooked from the scanner." },
  },
  {
    id: "flatten-pdf", cat: "edit", Icon: Layers,
    tr: { name: "PDF Düzleştir", desc: "Doldurduğunuz formu ve eklediğiniz notları sayfaya yapıştırır; kimse kolayca değiştiremez." },
    en: { name: "Flatten PDF", desc: "Fixes your filled form and notes onto the page so they cannot easily be changed." },
  },

  // ── Dönüştür ──────────────────────────────────────────────────────────────
  {
    id: "pdf-to-word", cat: "convert", Icon: FileText, account: true,
    tr: { name: "PDF'ten Word'e", desc: "PDF'i, yazılarını değiştirebileceğiniz bir Word dosyasına çevirir." },
    en: { name: "PDF to Word", desc: "Turns a PDF into a Word file whose text you can edit." },
  },
  {
    id: "word-to-pdf", cat: "convert", Icon: FileOutput, account: true,
    tr: { name: "Word'den PDF'e", desc: "Word dosyasını, her cihazda aynı görünen bir PDF yapar." },
    en: { name: "Word to PDF", desc: "Turns a Word file into a PDF that looks the same on every device." },
  },
  {
    id: "pdf-to-excel", cat: "convert", Icon: FileSpreadsheet,
    tr: { name: "PDF'ten Excel'e", desc: "PDF'teki tabloları, hesap yapabileceğiniz Excel dosyasına aktarır." },
    en: { name: "PDF to Excel", desc: "Moves tables from a PDF into an Excel file you can calculate with." },
  },
  {
    id: "excel-to-pdf", cat: "convert", Icon: FileInput,
    tr: { name: "Excel'den PDF'e", desc: "Excel tablonuzu, gönderince bozulmayan bir PDF yapar." },
    en: { name: "Excel to PDF", desc: "Turns your spreadsheet into a PDF that keeps its layout when shared." },
  },
  {
    id: "pdf-to-ppt", cat: "convert", Icon: Presentation,
    tr: { name: "PDF'ten PowerPoint'e", desc: "PDF'in her sayfasını bir sunum slaytı yapar. Sayfalar resim olarak konur, yazıları değiştirilemez." },
    en: { name: "PDF to PowerPoint", desc: "Makes each PDF page a slide. Pages are placed as pictures, so their text cannot be edited." },
  },
  {
    id: "ppt-to-pdf", cat: "convert", Icon: Layout,
    tr: { name: "PowerPoint'ten PDF'e", desc: "PowerPoint sunumunu, her cihazda aynı görünen PDF yapar." },
    en: { name: "PowerPoint to PDF", desc: "Turns a PowerPoint presentation into a PDF that looks the same everywhere." },
  },
  {
    id: "pdf-to-image", cat: "convert", Icon: Files, account: true,
    tr: { name: "PDF'ten Görsele", desc: "PDF'in her sayfasını ayrı bir resim (JPG veya PNG) olarak kaydeder." },
    en: { name: "PDF to Image", desc: "Saves every PDF page as a separate JPG or PNG picture." },
  },
  {
    id: "image-to-pdf", cat: "convert", Icon: Scan, free: true,
    tr: { name: "Görselden PDF'e", desc: "Fotoğraflarınızı sırayla dizip tek bir PDF dosyası yapar." },
    en: { name: "Image to PDF", desc: "Puts your photos in order into a single PDF file." },
  },
  {
    id: "belge-tara", cat: "scan", Icon: Camera, free: true,
    tr: { name: "Belge Tara", desc: "Telefonun kamerasıyla çekip düzgün bir PDF'e çevirin." },
    en: { name: "Scan Document", desc: "Shoot with your phone camera and get a clean PDF." },
  },
  {
    id: "html-to-pdf", cat: "convert", Icon: Globe,
    tr: { name: "HTML'den PDF'e", desc: "Bir web sayfasının adresini yazarsınız, sayfa PDF olarak iner." },
    en: { name: "HTML to PDF", desc: "Type a web page address and download the page as a PDF." },
  },
  {
    id: "pdf-to-text", cat: "convert", Icon: FileType2,
    tr: { name: "PDF'ten Metne", desc: "PDF'teki yazıları, kopyalayıp kullanabileceğiniz düz metin olarak verir." },
    en: { name: "PDF to Text", desc: "Gives you the writing in a PDF as plain text you can copy." },
  },
  {
    id: "txt-to-pdf", cat: "convert", Icon: FileType2, free: true,
    tr: { name: "TXT'den PDF'e", desc: "Metin dosyasını Türkçe karakterleri bozmadan PDF yapın." },
    en: { name: "TXT to PDF", desc: "Turn a text file into a PDF without breaking Turkish characters." },
  },
  {
    id: "markdown-to-pdf", cat: "convert", Icon: FileText, free: true,
    tr: { name: "Markdown'dan PDF'e", desc: "Markdown (.md) notunuzu başlık ve listeleriyle PDF yapın." },
    en: { name: "Markdown to PDF", desc: "Turn a Markdown (.md) note into a PDF with headings and lists." },
  },
  {
    id: "rtf-to-pdf", cat: "convert", Icon: FileType2, free: true,
    tr: { name: "RTF'den PDF'e", desc: "RTF belgesini Türkçe karakterli PDF'e çevirin." },
    en: { name: "RTF to PDF", desc: "Convert an RTF document to PDF with Turkish characters intact." },
  },
  {
    id: "odt-to-pdf", cat: "convert", Icon: FileOutput, free: true,
    tr: { name: "ODT'den PDF'e", desc: "LibreOffice ODT belgesini PDF'e çevirin." },
    en: { name: "ODT to PDF", desc: "Convert a LibreOffice ODT document to PDF." },
  },
  {
    id: "epub-to-pdf", cat: "convert", Icon: FileOutput, free: true,
    tr: { name: "EPUB'tan PDF'e", desc: "DRM'siz EPUB e-kitabını PDF'e çevirin." },
    en: { name: "EPUB to PDF", desc: "Convert a DRM-free EPUB e-book to PDF." },
  },
  {
    id: "pdf-to-epub", cat: "convert", Icon: FileInput, free: true,
    tr: { name: "PDF'ten EPUB'a", desc: "Metin PDF'ini telefonda okunur EPUB e-kitaba çevirin." },
    en: { name: "PDF to EPUB", desc: "Turn a text PDF into an EPUB e-book readable on a phone." },
  },
  {
    id: "pdf-to-markdown", cat: "convert", Icon: FileType2, free: true,
    tr: { name: "PDF'ten Markdown'a", desc: "PDF'i başlık ve listeleriyle Markdown'a çevirin." },
    en: { name: "PDF to Markdown", desc: "Turn a PDF into Markdown with its headings and lists." },
  },

  // ── Güvenlik ──────────────────────────────────────────────────────────────
  {
    id: "encrypt", cat: "security", Icon: Lock,
    tr: { name: "PDF Şifrele", desc: "PDF'e parola koyar; parolayı bilmeyen dosyayı açamaz." },
    en: { name: "Encrypt PDF", desc: "Puts a password on a PDF so only people who know it can open it." },
  },
  {
    id: "unlock-pdf", cat: "security", Icon: Unlock,
    tr: { name: "Şifre Kaldır", desc: "Parolasını bildiğiniz PDF'in şifresini kaldırır; bir daha sormaz." },
    en: { name: "Unlock PDF", desc: "Removes the password from a PDF you know the password to." },
  },
  {
    id: "hassas-veri-gizle", cat: "security", Icon: Eraser, ai: true,
    tr: { name: "Hassas Veri Gizle", desc: "Kimlik, IBAN ve isimleri geri alınamaz şekilde karartın." },
    en: { name: "Redact PDF", desc: "Black out IDs, account numbers and names for good." },
  },
  {
    id: "udf-to-pdf", cat: "legal", Icon: Scale, free: true,
    tr: { name: "UDF'den PDF'e", desc: "UYAP'tan inen .udf belgesini program kurmadan PDF'ye çevirin." },
    en: { name: "UDF to PDF", desc: "Turn a .udf file from UYAP into a PDF — no software needed." },
  },
  {
    id: "pdf-to-udf", cat: "legal", Icon: Scale, free: true,
    tr: { name: "PDF'ten UDF'ye", desc: "Metin içeren PDF'yi UYAP'ta açılabilen .udf belgesine çevirin." },
    en: { name: "PDF to UDF", desc: "Turn a text PDF into a .udf document that opens in UYAP." },
  },
  {
    id: "word-to-udf", cat: "legal", Icon: Scale, free: true,
    tr: { name: "Word'den UDF'ye", desc: "Word (.docx) dilekçenizi biçimiyle birlikte .udf'ye çevirin." },
    en: { name: "Word to UDF", desc: "Convert a Word (.docx) petition to .udf, keeping its formatting." },
  },
  {
    id: "udf-to-word", cat: "legal", Icon: Scale, free: true,
    tr: { name: "UDF'den Word'e", desc: "UYAP belgesini düzenlenebilir Word dosyasına çevirin." },
    en: { name: "UDF to Word", desc: "Turn a UYAP document into an editable Word file." },
  },
  {
    id: "udf-viewer", cat: "legal", Icon: Scale, free: true,
    tr: { name: "UDF Görüntüleyici", desc: "UDF dosyasını program kurmadan tarayıcıda açıp okuyun." },
    en: { name: "UDF Viewer", desc: "Open and read a UDF file in your browser — nothing to install." },
  },
  {
    id: "e-basvuru-uyumluluk", cat: "legal", Icon: Scale, free: true,
    tr: { name: "E-başvuru Uyumluluk Kontrolü", desc: "PDF'nin boyut, sayfa ve A4 sınırlarına uyup uymadığını denetleyin; düzeltin." },
    en: { name: "Filing Compliance Check", desc: "Check a PDF against size, page and A4 limits you choose, and fix it." },
  },
  {
    id: "dilekce-sablonlari", cat: "legal", Icon: Scale, free: true,
    tr: { name: "Dilekçe Şablonları", desc: "Hazır dilekçe ve form şablonunu doldurun; PDF veya UDF olarak indirin." },
    en: { name: "Petition Templates", desc: "Fill in a ready-made letter template and download it as PDF or UDF." },
  },
  {
    id: "image-to-udf", cat: "legal", Icon: Scale, free: true,
    tr: { name: "Görsel ve TIFF'ten UDF'ye", desc: "JPG, PNG ve çok sayfalı TIFF'i UDF belgesine çevirin." },
    en: { name: "Image and TIFF to UDF", desc: "Turn JPG, PNG and multi-page TIFF into a UDF document." },
  },
  {
    id: "repair-pdf", cat: "edit", Icon: Wrench,
    tr: { name: "PDF Onar", desc: "Açılmayan ya da hata veren PDF dosyasını kurtarmayı dener." },
    en: { name: "Repair PDF", desc: "Tries to rescue a PDF that will not open or shows errors." },
  },
];

// Fotoğraf araçları seo/photoTools.mjs kaydından üretilir (kategori: photo, üyeliksiz, cihazda).
for (const m of PHOTO_TOOL_META) {
  TOOLS.push({
    id: m.slug, cat: "photo", Icon: PHOTO_ICONS[m.icon] ?? ImageIcon, free: true,
    tr: { name: m.trName, desc: m.trDesc },
    en: { name: m.enName, desc: m.enDesc },
  });
}

// Video ve ses araçları seo/videoTools.mjs kaydından üretilir (kategori: video, üyeliksiz, cihazda).
for (const m of VIDEO_TOOL_META) {
  TOOLS.push({
    id: m.slug, cat: "video", Icon: VIDEO_ICONS[m.icon] ?? ImageIcon, free: true,
    tr: { name: m.trName, desc: m.trDesc },
    en: { name: m.enName, desc: m.enDesc },
  });
}

/**
 * ARAÇ RENKLERİ — her aracın kendi rengi var; ikon, renkli bir degrade kutunun
 * içinde durur. Kategori rengi yalnızca başlık ve süzgeç için kullanılır;
 * kartlar kategori içinde tek düze görünmesin diye araç bazında renklendirilir.
 *
 * Sınıf adları TAM yazılmalıdır (Tailwind derleme sırasında metni tarar);
 * `bg-${x}-500` gibi birleştirmeler üretimde renksiz kalır.
 */
export type HueId =
  | "violet" | "fuchsia" | "purple" | "indigo" | "blue" | "sky"
  | "cyan" | "teal" | "emerald" | "lime" | "amber" | "orange" | "rose";

export const HUES: Record<HueId, { tile: string; icon: string; ring: string; glow: string }> = {
  violet: {
    tile: "bg-gradient-to-br from-violet-500/30 to-violet-500/5 ring-violet-400/25",
    icon: "text-violet-200", ring: "group-hover:border-violet-400/45",
    glow: "group-hover:shadow-[0_20px_44px_-22px_rgba(139,92,246,0.65)]",
  },
  fuchsia: {
    tile: "bg-gradient-to-br from-fuchsia-500/30 to-fuchsia-500/5 ring-fuchsia-400/25",
    icon: "text-fuchsia-200", ring: "group-hover:border-fuchsia-400/45",
    glow: "group-hover:shadow-[0_20px_44px_-22px_rgba(217,70,239,0.65)]",
  },
  purple: {
    tile: "bg-gradient-to-br from-purple-500/30 to-purple-500/5 ring-purple-400/25",
    icon: "text-purple-200", ring: "group-hover:border-purple-400/45",
    glow: "group-hover:shadow-[0_20px_44px_-22px_rgba(168,85,247,0.65)]",
  },
  indigo: {
    tile: "bg-gradient-to-br from-indigo-500/30 to-indigo-500/5 ring-indigo-400/25",
    icon: "text-indigo-200", ring: "group-hover:border-indigo-400/45",
    glow: "group-hover:shadow-[0_20px_44px_-22px_rgba(99,102,241,0.65)]",
  },
  blue: {
    tile: "bg-gradient-to-br from-blue-500/30 to-blue-500/5 ring-blue-400/25",
    icon: "text-blue-200", ring: "group-hover:border-blue-400/45",
    glow: "group-hover:shadow-[0_20px_44px_-22px_rgba(59,130,246,0.65)]",
  },
  sky: {
    tile: "bg-gradient-to-br from-sky-500/30 to-sky-500/5 ring-sky-400/25",
    icon: "text-sky-200", ring: "group-hover:border-sky-400/45",
    glow: "group-hover:shadow-[0_20px_44px_-22px_rgba(56,189,248,0.65)]",
  },
  cyan: {
    tile: "bg-gradient-to-br from-cyan-500/30 to-cyan-500/5 ring-cyan-400/25",
    icon: "text-cyan-200", ring: "group-hover:border-cyan-400/45",
    glow: "group-hover:shadow-[0_20px_44px_-22px_rgba(34,211,238,0.65)]",
  },
  teal: {
    tile: "bg-gradient-to-br from-teal-500/30 to-teal-500/5 ring-teal-400/25",
    icon: "text-teal-200", ring: "group-hover:border-teal-400/45",
    glow: "group-hover:shadow-[0_20px_44px_-22px_rgba(20,184,166,0.65)]",
  },
  emerald: {
    tile: "bg-gradient-to-br from-emerald-500/30 to-emerald-500/5 ring-emerald-400/25",
    icon: "text-emerald-200", ring: "group-hover:border-emerald-400/45",
    glow: "group-hover:shadow-[0_20px_44px_-22px_rgba(16,185,129,0.65)]",
  },
  lime: {
    tile: "bg-gradient-to-br from-lime-500/30 to-lime-500/5 ring-lime-400/25",
    icon: "text-lime-200", ring: "group-hover:border-lime-400/45",
    glow: "group-hover:shadow-[0_20px_44px_-22px_rgba(132,204,22,0.65)]",
  },
  amber: {
    tile: "bg-gradient-to-br from-amber-500/30 to-amber-500/5 ring-amber-400/25",
    icon: "text-amber-200", ring: "group-hover:border-amber-400/45",
    glow: "group-hover:shadow-[0_20px_44px_-22px_rgba(245,158,11,0.65)]",
  },
  orange: {
    tile: "bg-gradient-to-br from-orange-500/30 to-orange-500/5 ring-orange-400/25",
    icon: "text-orange-200", ring: "group-hover:border-orange-400/45",
    glow: "group-hover:shadow-[0_20px_44px_-22px_rgba(249,115,22,0.65)]",
  },
  rose: {
    tile: "bg-gradient-to-br from-rose-500/30 to-rose-500/5 ring-rose-400/25",
    icon: "text-rose-200", ring: "group-hover:border-rose-400/45",
    glow: "group-hover:shadow-[0_20px_44px_-22px_rgba(244,63,94,0.65)]",
  },
};

/** Araç → renk. Anlamla eşleşir: Word mavi, Excel yeşil, PowerPoint turuncu,
 *  güvenlik yeşil/kırmızı, yapay zekâ mor tonları. */
export const TOOL_HUE: Record<string, HueId> = {
  // Yapay zekâ
  "pdf-ozetle": "fuchsia",
  "ai-fotograf-studyosu": "rose",
  "pdf-sohbet": "purple",
  "pdf-ceviri": "indigo",
  "pdf-sinav-olustur": "amber",
  "pdf-karsilastir": "violet",
  "sozlesme-denetci": "fuchsia",
  "pdf-veri-cikar": "teal",
  "ai-toplu-islem": "purple",
  "taranmis-pdf-ocr": "cyan",
  "aranabilir-pdf": "sky",
  // Düzenle
  "pdf-duzenle": "amber",
  "cv-olustur": "sky",
  "yazi-editoru": "violet",
  "pdf-imzala": "rose",
  "pdf-yorumla": "amber",
  merge: "violet",
  split: "indigo",
  "organize-pdf": "sky",
  "delete-pages": "rose",
  "rotate-pdf": "cyan",
  "pdf-kesit-al": "lime",
  compress: "emerald",
  "gorsel-sikistir": "emerald",
  "gorsel-boyutlandir": "lime",
  "basvuru-fotografi-hazirla": "teal",
  "extract-images": "fuchsia",
  "page-numbers": "blue",
  watermark: "sky",
  "flatten-pdf": "indigo",
  "grayscale-pdf": "sky",
  "resize-pdf": "orange",
  "flip-pdf": "fuchsia",
  "pdf-yatay-yap": "amber",
  "pdf-tablo-buyut": "sky",
  "alternate-mix-pdf": "violet",
  "deskew-pdf": "cyan",
  "form-doldur": "emerald",
  "ustveri-temizle": "rose",
  "pdf-qr-ekle": "cyan",
  "pdf-birlestir-icindekiler": "violet",
  "pdf-to-pdfa": "amber",
  "sayfa-duzeni": "lime",
  "imza-iste": "violet",
  // Dönüştür
  "pdf-to-word": "blue",
  "word-to-pdf": "blue",
  "pdf-to-excel": "emerald",
  "excel-to-pdf": "emerald",
  "pdf-to-ppt": "orange",
  "ppt-to-pdf": "orange",
  "pdf-to-image": "cyan",
  "image-to-pdf": "cyan",
  "belge-tara": "teal",
  "html-to-pdf": "sky",
  "pdf-to-text": "violet",
  "udf-to-pdf": "indigo",
  "pdf-to-udf": "indigo",
  "word-to-udf": "indigo",
  "udf-to-word": "indigo",
  "udf-viewer": "indigo",
  "image-to-udf": "indigo",
  "e-basvuru-uyumluluk": "indigo",
  "dilekce-sablonlari": "indigo",
  "kimlik-karti-tek-sayfa": "teal",
  "pdf-sesli-oku": "cyan",
  "pdf-ust-alt-bilgi": "blue",
  "tiff-to-pdf": "cyan",
  "txt-to-pdf": "violet",
  "markdown-to-pdf": "violet",
  "rtf-to-pdf": "blue",
  "odt-to-pdf": "blue",
  "epub-to-pdf": "orange",
  "pdf-to-epub": "orange",
  "pdf-to-markdown": "violet",
  // Güvenlik
  encrypt: "emerald",
  "unlock-pdf": "teal",
  "hassas-veri-gizle": "rose",
  "repair-pdf": "amber",
};

// Video ve ses araçlarının rengi de aynı yolla.
for (const m of VIDEO_TOOL_META) {
  const tone = /from-([a-z]+)-/.exec(m.grad)?.[1] ?? "violet";
  TOOL_HUE[m.slug] = (tone in HUES ? tone : "violet") as HueId;
}

// Fotoğraf araçlarının rengi, kayıttaki kart renginin ilk tonundan türetilir (eşleşmezse "teal").
for (const m of PHOTO_TOOL_META) {
  const tone = /from-([a-z]+)-/.exec(m.grad)?.[1] ?? "teal";
  TOOL_HUE[m.slug] = (tone in HUES ? tone : "teal") as HueId;
}
