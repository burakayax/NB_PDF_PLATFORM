// ─────────────────────────────────────────────────────────────────────────────
// ZİYARETÇİ HAMLELERİ — arama niyetine doğrudan cevap veren iki rehber:
// okul/üniversite dilekçesi, video MB küçültme. Yalnızca araçların GERÇEK özelliklerine dayanır;
// kurumların güncel şart/sınırı hakkında kesin iddia YOKTUR ("başvuru ekranındaki sınırı esas alın").
// TR birincil; EN metinler çeviri değil, ayrı yazılmıştır.
// ─────────────────────────────────────────────────────────────────────────────

import { HAMLE_EN_SLUGS } from "./blogSlugTables.mjs";
export { HAMLE_EN_SLUGS };

const post = (meta, tr, en) => ({ ...meta, tr, en });

export const HAMLE_POSTS = [
  post(
    {
      slug: "okula-universiteye-dilekce-nasil-yazilir",
      date: "2026-12-14",
      updated: "2026-12-14",
      readMinutes: 5,
      tags: { tr: ["Dilekçe", "Okul", "Üniversite"], en: ["Petition", "School", "University"] },
      accent: "violet",
      tool: "/tools/dilekce-sablonlari",
    },
    {
      title: "Okula ve Üniversiteye Dilekçe Nasıl Yazılır?",
      description:
        "Okul ya da üniversiteye verilecek dilekçenin bölümleri, hitap ve ek listesi. Genel Dilekçe şablonuyla yazıp PDF indirin.",
      excerpt:
        "İyi bir dilekçe kısa, tarihli, imzalı ve talebi tek cümlede söyleyen dilekçedir. Bölümleri sırasıyla anlatıyoruz.",
      blocks: [
        { t: "lead", x: "Okula ya da üniversiteye bir talepte bulunacaksınız: ders ekleme, belge isteme, not itirazı, kayıtla ilgili bir başvuru. Çoğu durumda yazılı dilekçe istenir ve eksik ya da dağınık bir dilekçe işin uzamasına yol açar." },
        { t: "h2", x: "Dilekçenin bölümleri" },
        { t: "ol", items: [
          "Makam: kime yazıyorsunuz? Örneğin «… Üniversitesi … Fakültesi Dekanlığına» ya da «… Okul Müdürlüğüne».",
          "Konu: tek satırda ne istediğiniz.",
          "Gövde: kim olduğunuz (öğrenci numarası, bölüm/sınıf), talebiniz ve varsa gerekçeniz. Kısa tutun; talebi ilk cümlede söyleyin.",
          "Saygı ifadesi ve talep cümlesi: «Gereğini arz ederim.» gibi.",
          "Tarih, ad soyad, imza ve iletişim bilgisi.",
          "Ekler: eklediğiniz belgelerin listesi.",
        ] },
        { t: "h2", x: "Genel Dilekçe şablonuyla yazın" },
        { t: "p", x: "Dilekçe Şablonları aracındaki «Genel Dilekçe» herhangi bir kuruma yazılacak başvuru için hazırdır. Bilgilerinizi doldurur, PDF olarak indirirsiniz; işlem cihazınızda yapılır. Yazdırıp ıslak imzalayabilir ya da PDF İmzala ile imza ekleyebilirsiniz." },
        { t: "cta", title: "Dilekçe Şablonları", x: "Genel Dilekçe şablonunu doldurun, PDF olarak indirin. Üyeliksiz, cihazınızda.", btn: "Aracı aç", tool: "/tools/dilekce-sablonlari" },
        { t: "h2", x: "Ekleri tek dosyada toplayın" },
        { t: "p", x: "Dilekçeye eklenecek belgeler (öğrenci belgesi, transkript, kimlik fotokopisi) ayrı ayrı PDF ise PDF Birleştir ile dilekçenin arkasına ekleyip tek dosya yapabilirsiniz. Başvuru sistemi boyut sınırı koyuyorsa PDF Sıkıştır'da hedef boyutu seçin." },
        { t: "tip", x: "Bu yazı genel bir yazım düzenidir. Okulunuzun ya da üniversitenizin kendi başvuru formu, dilekçe örneği veya teslim kanalı varsa onu kullanın; süreler ve kurallar kurumdan kuruma değişir." },
      ],
      faq: [
        { q: "Okula verilecek dilekçede neler bulunmalı?", a: "Makam, konu, kim olduğunuz ve talebiniz, saygı ifadesi, tarih, ad soyad ve imza, varsa ekler. Talebi ilk cümlede söylemek işi kolaylaştırır." },
        { q: "Dilekçeyi bilgisayarda yazıp PDF yapabilir miyim?", a: "Evet. Dilekçe Şablonları aracındaki Genel Dilekçe'yi doldurup PDF olarak indirebilirsiniz." },
        { q: "Dilekçeyi elle mi yazmalıyım?", a: "Bu kuruma göre değişir. Kurumun başvuru kuralını okulunuzdan ya da üniversitenizden öğrenin; bu yazı genel bir yazım düzenidir." },
        { q: "Ekleri dilekçeyle tek PDF yapabilir miyim?", a: "Evet. PDF Birleştir aracıyla dilekçeyi ve ekleri tek dosyada toplayabilirsiniz." },
      ],
    },
    {
      title: "How to Write a Petition to a School or University",
      description:
        "The parts of a petition to a school or university: addressee, subject, request, signature, attachments. Fill the General Petition template and get a PDF.",
      excerpt:
        "A good petition is short, dated, signed and states the request in the first sentence. Here are the parts in order.",
      blocks: [
        { t: "lead", x: "You need something from your school or university: adding a course, requesting a document, appealing a grade. A written petition is often required, and a vague one slows everything down." },
        { t: "h2", x: "The parts" },
        { t: "ol", items: [
          "Addressee: the office or dean you are writing to.",
          "Subject: what you want, in one line.",
          "Body: who you are (student number, department or class), your request and the reason if any. Keep it short and state the request first.",
          "Closing and request line.",
          "Date, full name, signature and contact details.",
          "Attachments: a list of the documents you add.",
        ] },
        { t: "h2", x: "Use the General Petition template" },
        { t: "p", x: "The General Petition in the petition templates tool suits any institution. Fill in your details and download a PDF; it runs on your device. Print and sign by hand, or add a signature to the PDF." },
        { t: "cta", title: "Petition Templates", x: "Fill the General Petition template and download it as a PDF. No signup, on your device.", btn: "Open the tool", tool: "/tools/dilekce-sablonlari" },
        { t: "tip", x: "This is a general layout. If your school has its own form or submission channel, use that; deadlines and rules differ by institution." },
      ],
      faq: [
        { q: "What should a school petition contain?", a: "An addressee, a subject line, who you are and your request, a closing line, date, name and signature, and a list of attachments." },
        { q: "Can I write it on the computer and save a PDF?", a: "Yes. Fill the General Petition template and download it as a PDF." },
        { q: "Can I merge the attachments into one PDF?", a: "Yes, with the merge PDF tool." },
      ],
    },
  ),

  post(
    {
      slug: "mp4-video-kucultme-mb-dusurme",
      date: "2026-12-14",
      updated: "2026-12-14",
      readMinutes: 4,
      tags: { tr: ["Video Sıkıştır", "MP4", "WhatsApp"], en: ["Compress Video", "MP4", "WhatsApp"] },
      accent: "violet",
      tool: "/tools/video-sikistirma",
    },
    {
      title: "MP4 Video Küçültme: Boyutu MB Olarak Düşürmenin Yolu",
      description:
        "Video e-postaya ya da WhatsApp'a sığmıyor mu? MP4 boyutunu küçültmenin yolu, kalite ayarı ve WhatsApp 16 MB seçeneği. Video sunucuya yüklenmez.",
      excerpt:
        "Sıkıştırma her zaman biraz ayrıntı kaybettirir; kaliteyi ya da hedef sınırı seçerek kaybı kontrol edebilirsiniz.",
      blocks: [
        { t: "lead", x: "Telefonla çektiğiniz video birkaç yüz megabayta ulaşabilir ve e-postaya, mesajlaşma uygulamasına ya da bir formun yükleme alanına sığmaz. Videoyu küçültmek için kaliteyi mi düşürmeli, çözünürlüğü mü? İkisi birlikte ayarlanır." },
        { t: "h2", x: "Adım adım" },
        { t: "steps", items: [
          { title: "Videoyu ekleyin", x: "Video Sıkıştırma aracını açın ve dosyayı seçin. İşlem tarayıcınızda yapılır; video sunucuya yüklenmez." },
          { title: "Kalite ya da hedef sınır seçin", x: "Kaliteyi siz seçebilir ya da «WhatsApp (16 MB)» gibi hazır sınırı seçebilirsiniz; araç çözünürlüğü ve bit hızını buna göre ayarlar." },
          { title: "Sıkıştırın ve kontrol edin", x: "Çıkan videoyu açıp ayrıntıya bakın. Beğenmediyseniz bir üst kaliteyi deneyin." },
        ] },
        { t: "cta", title: "Video Sıkıştır", x: "Videonun MB boyutunu küçültün. Cihazınızda, yüklemeden.", btn: "Aracı aç", tool: "/tools/video-sikistirma" },
        { t: "h2", x: "Kalite kaybı olur mu?" },
        { t: "p", x: "Sıkıştırma her zaman bir miktar ayrıntı kaybettirir. «Kaliteli» ayarında fark çoğu videoda göze çarpmaz; «En küçük» ayarında belirginleşebilir." },
        { t: "h2", x: "Başka ne işe yarar?" },
        { t: "ul", items: [
          "Videonun yalnız bir bölümü gerekiyorsa önce Video Kes ile kırpın, sonra sıkıştırın.",
          "Yalnız sesi gerekiyorsa Videodan Ses Çıkarma ile MP3 alın.",
          "MOV, MKV ya da WebM dosyanız varsa önce MP4'e çevirin.",
        ] },
      ],
      faq: [
        { q: "Video sıkıştırınca kalite bozulur mu?", a: "Her sıkıştırma bir miktar ayrıntı kaybettirir. «Kaliteli» ayarında çoğu videoda fark fark edilmez; «En küçük» ayarında belirginleşebilir." },
        { q: "WhatsApp için hangi ayarı seçmeliyim?", a: "«WhatsApp (16 MB)» ayarını seçin; araç çıktının bu sınırın altında kalması için bit hızını hesaplar." },
        { q: "Videom internete yüklenir mi?", a: "Hayır. İşlem tarayıcınızda, cihazınızda yapılır; video sunucuya gönderilmez." },
        { q: "Telefonda çalışır mı?", a: "Tarayıcı üzerinden çalışır; telefonda dosya sınırı cihazın kapasitesine bağlıdır." },
      ],
    },
    {
      title: "Make an MP4 Smaller: Reduce Video Size in MB",
      description:
        "Video too big for email or WhatsApp? Shrink an MP4 by choosing a quality or a ready limit such as WhatsApp 16 MB. Your video is never uploaded.",
      excerpt:
        "Compression always costs some detail; choosing the quality or a target limit lets you control the loss.",
      blocks: [
        { t: "lead", x: "A phone video can reach hundreds of megabytes and will not fit an email, a messaging app or a form's upload field. Shrinking it means adjusting resolution and bitrate together." },
        { t: "h2", x: "Three steps" },
        { t: "steps", items: [
          { title: "Add the video", x: "Open the video compressor and pick the file. It runs in your browser; the video is not uploaded." },
          { title: "Pick a quality or a limit", x: "Choose a quality yourself or a ready limit such as WhatsApp (16 MB); the tool sets resolution and bitrate to match." },
          { title: "Compress and check", x: "Open the result and look at the detail. If you do not like it, try a higher quality." },
        ] },
        { t: "cta", title: "Compress Video", x: "Reduce the video's size in MB, on your device, without uploading.", btn: "Open the tool", tool: "/tools/video-sikistirma" },
        { t: "h2", x: "Will quality suffer?" },
        { t: "p", x: "Compression always loses some detail. On the high-quality setting the difference is hard to see in most videos; on the smallest setting it can become noticeable." },
      ],
      faq: [
        { q: "Does compressing a video reduce quality?", a: "Always a little. On the high-quality setting it is usually hard to notice; on the smallest setting it can be visible." },
        { q: "Which setting for WhatsApp?", a: "Choose WhatsApp (16 MB); the tool computes the bitrate so the result stays under that limit." },
        { q: "Is my video uploaded?", a: "No. Everything runs in your browser on your device." },
      ],
    },
  ),
  post(
    {
      slug: "pdf-udf-cevirme-uyap",
      date: "2026-12-20",
      updated: "2026-12-20",
      readMinutes: 4,
      tags: { tr: ["UDF", "UYAP", "PDF"], en: ["UDF", "UYAP", "PDF"] },
      accent: "cyan",
      tool: "/tools/pdf-to-udf",
    },
    {
      title: "PDF'i UDF'ye Çevirme (UYAP): Adımlar ve Sınırlar",
      description:
        "PDF'i UDF'ye nasıl çevirirsiniz? Metin içeren PDF, taranmış belge ve TIFF için ayrı yollar; neyin aktarılıp neyin aktarılmadığı.",
      excerpt:
        "PDF'i UDF yapmadan önce tek soru yeter: içindeki yazı seçilebiliyor mu? Cevaba göre izleyeceğiniz yol değişir.",
      blocks: [
        { t: "lead", x: "PDF'i UDF'ye çevirmenin yolu, PDF'in içinde ne olduğuna bağlıdır. Sayfadaki bir kelimeyi fareyle seçebiliyorsanız metin içeren bir PDF'tir. Seçemiyorsanız sayfa aslında bir resimdir: taranmış ya da fotoğraflanmış belge." },
        { t: "h2", x: "Metin içeren PDF için adımlar" },
        { t: "steps", items: [
          { title: "PDF'i ekleyin", x: "PDF'ten UDF'ye aracını açıp dosyayı bırakın." },
          { title: "UDF'ye çevir'e basın", x: "Metin ve paragraflar okunup .udf belgesine yazılır. İşlem cihazınızda yapılır." },
          { title: "İndirip kontrol edin", x: "Dosyayı UYAP Doküman Editörü'nde açın, paragrafları ve tabloları gözden geçirin." },
        ] },
        { t: "cta", title: "PDF'ten UDF'ye", x: "Metin içeren PDF'inizi üyeliksiz ve ücretsiz çevirin.", btn: "Aracı aç", tool: "/tools/pdf-to-udf" },
        { t: "h2", x: "Ne aktarılır, ne aktarılmaz?" },
        { t: "ul", items: [
          "Aktarılan: metin ve paragraf yapısı.",
          "Aktarılmayan: yazı tipi, boyut, kalın ve italik gibi biçimler. Bunları editörde yeniden verirsiniz.",
          "Elektronik imza dönüştürülen kopyaya taşınmaz. Resmi gönderimde orijinal imzalı belgeyi kullanın.",
        ] },
        { t: "h2", x: "Taranmış PDF ve TIFF için" },
        { t: "p", x: "Taranmış bir PDF doğrudan çevrilemez, çünkü içinde okunacak yazı yoktur. Yazıya ihtiyacınız varsa önce OCR aracıyla metne çevirin ve sonucu mutlaka kontrol edin. Elinizde TIFF, JPG ya da PNG tarama varsa ve görüntüsü yeterliyse Görselden UDF'ye aracı her görseli ayrı sayfa olarak UDF'nin içine koyar; çok sayfalı TIFF de kabul edilir." },
        { t: "cta", title: "Görselden UDF'ye", x: "TIFF, JPG ve PNG taramaları sayfa sayfa UDF yapın.", btn: "Aracı aç", tool: "/tools/image-to-udf" },
        { t: "h2", x: "Göndermeden önce" },
        { t: "p", x: "Üretilen dosyayı bir kez açıp baştan sona okuyun: eksik satır, kayan tablo ya da yanlış sıra var mı? UDF Görüntüleyici ile program kurmadan da bakabilirsiniz. Bu araçlar resmi bir UYAP hizmeti değildir; kabul edilen dosya türü ve boyutu için işlem yaptığınız ekrandaki uyarıyı esas alın." },
      ],
      faq: [
        { q: "PDF'i UDF'ye ücretsiz çevirebilir miyim?", a: "Evet. PDF'ten UDF'ye aracı üyelik istemez ve ücretsizdir." },
        { q: "Dosyam bir sunucuya yükleniyor mu?", a: "Hayır. Dönüştürme tarayıcınızda, kendi cihazınızda yapılır." },
        { q: "Taranmış PDF neden çevrilmiyor?", a: "Sayfa resim olduğu için okunacak metin yoktur. Önce OCR ile metne çevirmeniz gerekir." },
        { q: "Word belgesini de UDF yapabilir miyim?", a: "Evet, Word'den UDF'ye aracı .docx dosyasını dönüştürür." },
      ],
    },
    {
      title: "Convert PDF to UDF (UYAP): Steps and Limits",
      description:
        "How to turn a PDF into a .udf document: separate routes for text PDFs, scans and TIFF files, and what carries over.",
      excerpt:
        "Before making a UDF, ask one question: can you select the words in the PDF? The answer decides the route.",
      blocks: [
        { t: "lead", x: "UDF is the document format of the UYAP Document Editor used in the Turkish judiciary system. How you get there depends on your PDF: if you can select a word with the mouse it holds real text; if you cannot, the page is a picture." },
        { t: "h2", x: "Steps for a text PDF" },
        { t: "steps", items: [
          { title: "Add the PDF", x: "Open PDF to UDF and drop the file in." },
          { title: "Press Convert to UDF", x: "Text and paragraphs are read and written into a .udf file on your own device." },
          { title: "Download and check", x: "Open it in the UYAP Document Editor and review paragraphs and tables." },
        ] },
        { t: "cta", title: "PDF to UDF", x: "Convert a text PDF free, without signing up.", btn: "Open the tool", tool: "/tools/pdf-to-udf" },
        { t: "h2", x: "What carries over" },
        { t: "ul", items: [
          "Kept: the text and its paragraph structure.",
          "Not kept: fonts, sizes, bold and italic. Apply them again in the editor.",
          "An electronic signature does not move to the converted copy. Use the signed original for official submissions.",
        ] },
        { t: "h2", x: "Scans and TIFF files" },
        { t: "p", x: "A scanned PDF cannot be converted directly because there is no text to read. If you need the words, run OCR first and proofread the result. If you have TIFF, JPG or PNG scans and the picture itself is enough, Image to UDF places each one on its own page, including multi-page TIFF." },
        { t: "cta", title: "Image to UDF", x: "Turn TIFF, JPG and PNG scans into a UDF, page by page.", btn: "Open the tool", tool: "/tools/image-to-udf" },
        { t: "h2", x: "Before you send it" },
        { t: "p", x: "Open the file once and read it through: missing lines, shifted tables, wrong order? The UDF viewer shows it without installing anything. These tools are not an official UYAP service; follow the file type and size notes on the screen you are submitting to." },
      ],
      faq: [
        { q: "Is PDF to UDF free?", a: "Yes. The PDF to UDF tool is free and needs no account." },
        { q: "Is my file uploaded?", a: "No. Conversion happens in your browser on your device." },
        { q: "Why will my scanned PDF not convert?", a: "The page is an image, so there is no text to read. Run OCR first." },
        { q: "Can I convert a Word file too?", a: "Yes, Word to UDF converts .docx files." },
      ],
    },
  ),
  post(
    {
      slug: "pdf-siyah-beyaz-yapma-gri-tonlama",
      date: "2026-12-20",
      updated: "2026-12-20",
      readMinutes: 4,
      tags: { tr: ["PDF", "Siyah Beyaz", "Baskı"], en: ["PDF", "Black and White", "Printing"] },
      accent: "violet",
      tool: "/tools/grayscale-pdf",
    },
    {
      title: "PDF Siyah Beyaz Yapma: Dosyayı mı, Çıktıyı mı?",
      description:
        "PDF'i siyah beyaz yapmanın iki yolu: yalnız yazdırırken ayarlamak ya da dosyanın kendisini gri tonlamaya çevirmek. Hangisi ne zaman?",
      excerpt:
        "Yalnız kâğıda siyah beyaz basacaksanız dosyayı değiştirmeniz gerekmez. Dosyayı gönderecekseniz işler değişir.",
      blocks: [
        { t: "lead", x: "Önce neye ihtiyacınız olduğuna karar verin. Sadece kâğıda siyah beyaz basmak istiyorsanız yazıcı ayarı yeter. Gönderdiğiniz ya da arşivlediğiniz dosyanın da renksiz olmasını istiyorsanız PDF'in kendisini çevirmeniz gerekir." },
        { t: "h2", x: "Yol 1: Yazdırırken ayarlamak" },
        { t: "p", x: "PDF'i açıp Yazdır'ı seçin ve renk ayarında «siyah beyaz» ya da «gri tonlama» seçeneğini işaretleyin. Ayarın adı ve yeri yazıcıya ve programa göre değişir. Dosyanız renkli kalır." },
        { t: "h2", x: "Yol 2: Dosyayı gri yapmak" },
        { t: "steps", items: [
          { title: "PDF'i ekleyin", x: "PDF Siyah-Beyaz Yap aracını açıp dosyayı bırakın." },
          { title: "Siyah-Beyaz Yap'a basın", x: "Sayfadaki renkler griye döner. Yazılar resme çevrilmez, seçilebilir kalır." },
          { title: "Sonucu kontrol edip indirin", x: "Desen, gölgeleme ya da özel renk profili kullanan bazı çizimlerde renk kalabilir." },
        ] },
        { t: "cta", title: "PDF Siyah-Beyaz Yap", x: "Renkli PDF'i gri tonlamaya çevirin.", btn: "Aracı aç", tool: "/tools/grayscale-pdf" },
        { t: "h2", x: "Gri tonlama ile saf siyah beyaz aynı şey değil" },
        { t: "p", x: "Gri tonlamada fotoğraflar ve gölgeler grinin tonlarıyla görünür. Fotokopi gibi yalnız siyah ve beyazdan oluşan bir sonuç bekliyorsanız farkı bilin: bu araç renkleri griye çevirir, griyi siyaha ya da beyaza zorlamaz." },
        { t: "h2", x: "Göndermeden önce" },
        { t: "ul", items: [
          "Renge dayanan bilgi (kırmızı işaret, renkli grafik) hâlâ anlaşılıyor mu?",
          "Açık renkli yazılar gri hâlde okunuyor mu?",
          "Özgün renkli dosyayı silmeyin.",
        ] },
      ],
      faq: [
        { q: "Siyah beyaz yapınca yazılar bozulur mu?", a: "Hayır. Metin resme çevrilmez, seçilebilir ve aranabilir kalır." },
        { q: "Dosya küçülür mü?", a: "Renkli görsel içeren belgelerde genellikle küçülür; oran belgeye göre değişir." },
        { q: "Araç ücretsiz mi?", a: "Ücretli paketlerde yer alır; ayda bir deneme hakkı vardır. Yalnız basacaksanız yazıcı ayarı ücretsiz bir yoldur." },
      ],
    },
    {
      title: "Make a PDF Black and White: the File or the Printout?",
      description:
        "Two ways to get a black-and-white PDF: change the print setting, or convert the file itself to grayscale. When to use which.",
      excerpt:
        "If you only need paper in black and white, leave the file alone. If you are sending the file, that changes.",
      blocks: [
        { t: "lead", x: "Decide what you need first. For a black-and-white printout the printer setting is enough. If the file you send or archive should have no colour, the PDF itself has to be converted." },
        { t: "h2", x: "Route 1: set it when printing" },
        { t: "p", x: "Open the PDF, choose Print and pick the black-and-white or grayscale option. Its name and place differ between printers and programs. Your file stays in colour." },
        { t: "h2", x: "Route 2: make the file grey" },
        { t: "steps", items: [
          { title: "Add the PDF", x: "Open Grayscale PDF and drop the file in." },
          { title: "Press Grayscale", x: "Colours turn grey. Text is not turned into a picture and stays selectable." },
          { title: "Check and download", x: "Some patterns, shadings or special colour profiles may keep their colour." },
        ] },
        { t: "cta", title: "Grayscale PDF", x: "Turn a colour PDF into grayscale.", btn: "Open the tool", tool: "/tools/grayscale-pdf" },
        { t: "h2", x: "Grayscale is not pure black and white" },
        { t: "p", x: "Photos and shadows remain as shades of grey. This tool turns colours into grey; it does not force grey into solid black or white the way a photocopier setting might." },
        { t: "h2", x: "Before sending" },
        { t: "ul", items: [
          "Is information that relied on colour (red marks, coloured charts) still clear?",
          "Is light-coloured text still readable in grey?",
          "Keep your colour original.",
        ] },
      ],
      faq: [
        { q: "Will the text get blurry?", a: "No. Text is not turned into an image and stays selectable and searchable." },
        { q: "Does the file get smaller?", a: "Usually, when it contains colour images; how much depends on the document." },
        { q: "Is the tool free?", a: "It is part of the paid plans, with one trial a month. For a printout only, the printer setting costs nothing." },
      ],
    },
  ),
];

/** Elle yazılmış Instagram slaytları (carouselCopy.mjs'e katılır). */
export const HAMLE_CAROUSELS = {
  "pdf-udf-cevirme-uyap": {
    hook: "PDF'i UDF yapman mı gerekiyor?",
    slides: [
      ["Önce yazıyı seç", "PDF'te bir kelimeyi seçebiliyorsan metin içerir. Seçemiyorsan sayfa bir resimdir."],
      ["Metinli PDF", "PDF'ten UDF'ye aracına bırak, çevir ve indir. Üyelik istemez."],
      ["Tarama ya da TIFF", "Görselden UDF'ye her görseli ayrı sayfa olarak UDF'nin içine koyar."],
      ["Biçim aktarılmaz", "Metin ve paragraflar gelir; yazı tipi ve kalın yazı editörde yeniden verilir."],
      ["Göndermeden oku", "Resmi bir UYAP hizmeti değildir; e-imza kopyaya taşınmaz. Dosyayı kontrol et."],
    ],
  },
  "pdf-siyah-beyaz-yapma-gri-tonlama": {
    hook: "PDF'i siyah beyaz mı yapacaksın?",
    slides: [
      ["Sadece basacaksan", "Yazdırma ekranında siyah beyaz seçmek yeter; dosya renkli kalır."],
      ["Dosyayı göndereceksen", "PDF Siyah-Beyaz Yap aracı renkleri griye çevirir."],
      ["Yazı seçilebilir kalır", "Metin resme çevrilmez; arama ve kopyalama çalışmaya devam eder."],
      ["Renge bağlı bilgi", "Kırmızı işaret ya da renkli grafik varsa gri hâlde okunduğunu kontrol et."],
    ],
  },
  "okula-universiteye-dilekce-nasil-yazilir": {
    hook: "Okula dilekçe yazacaksın ama nereden başlayacağını bilmiyor musun?",
    slides: [
      ["Önce makam", "Kime yazdığını başa yaz: okul müdürlüğü, dekanlık ya da öğrenci işleri."],
      ["Konu tek satır", "Ne istediğini bir satırda söyle. Okuyan ilk bakışta anlasın."],
      ["Talep ilk cümlede", "Öğrenci numaran, bölümün ve talebin. Gerekçeyi kısa tut."],
      ["Tarih, ad ve imza", "Dilekçe imzasız ve tarihsiz eksik sayılabilir. Ekleri de listele."],
      ["Şablondan PDF al", "Dilekçe Şablonları'nda Genel Dilekçe'yi doldur, PDF indir. Cihazında çalışır."],
    ],
  },
  "mp4-video-kucultme-mb-dusurme": {
    hook: "Videon WhatsApp'a sığmıyor mu?",
    slides: [
      ["Telefon videosu büyür", "Birkaç dakikalık video yüzlerce MB olabilir; e-postaya ve formlara sığmaz."],
      ["Kalite ya da sınır seç", "Kaliteyi sen seç ya da WhatsApp (16 MB) gibi hazır sınırı."],
      ["Araç ayarı yapar", "Çözünürlük ve bit hızı seçtiğin hedefe göre ayarlanır."],
      ["Kayıp olur mu?", "Her sıkıştırma biraz ayrıntı kaybettirir. Kaliteli ayarda fark çoğu videoda zor görünür."],
      ["Yüklenmez", "İşlem tarayıcında, cihazında yapılır. Video sunucuya gönderilmez."],
    ],
  },
};
