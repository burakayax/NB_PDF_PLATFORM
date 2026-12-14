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
];

/** Elle yazılmış Instagram slaytları (carouselCopy.mjs'e katılır). */
export const HAMLE_CAROUSELS = {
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
