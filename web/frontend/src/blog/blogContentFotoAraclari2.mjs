// Foto araç rehberleri — bölüm 2 (bulanıklaştırma, EXIF görüntüleme, YouTube kapağı, kolaj, Instagram bölme, yuvarlak profil, GIF, QR, toplu adlandırma, RAW).
export const FOTO_ARAC_2 = [
  // ── Bulanıklaştırma ──────────────────────────────────────────────────
  {
    slug: "fotograftaki-yuz-plaka-kimlik-numarasi-nasil-bulaniklastirilir",
    enSlug: "blur-faces-and-plates-in-a-photo",
    tool: "fotograf-bulaniklastirma",
    accent: "blue",
    min: 4,
    tags: [["Bulanıklaştırma", "Gizlilik", "Sansür"], ["Blur", "Privacy", "Redaction"]],
    tr: {
      title: "Fotoğraftaki Yüz ve Plaka Nasıl Bulanıklaştırılır?",
      description: "Paylaşmadan önce yüz, araç plakası, kimlik numarası ya da adresi gizleyin. Mozaik, bulanıklık ve siyah kutu farkı; hangisi geri alınamaz?",
      excerpt: "Hafif bulanıklık bazen okunur kalır. Hassas bilgi için hangi yöntemin güvenli olduğunu anlatıyoruz.",
      lead: "Bir ilan fotoğrafında araç plakası, bir ekran görüntüsünde adres, bir belge fotoğrafında kimlik numarası görünüyor olabilir. Paylaşmadan önce o alanları gizlemek gerekir. Fotoğraf üzerinde dikdörtgen çizersiniz; araç seçtiğiniz alanın piksellerini değiştirir.",
      pre: [
        ["Üç yöntem, üç güven düzeyi", [
          "Siyah kutu: alanı tamamen kapatır; en güvenli seçenektir.",
          "Mozaik: alanı iri karelere böler; kareler yeterince iri ise okunmaz.",
          "Bulanıklık: en doğal görünüm; ama hafif bulanıklık bazen yine okunabilir.",
        ]],
        ["Geri alınır mı?", "Kaydedilen dosyada hayır. Gizlenen alanın pikselleri gerçekten değişir; arkada saklı bir kopya kalmaz. Bu yüzden özgün fotoğrafı ayrıca saklayın."],
      ],
      stepsTitle: "Adım adım",
      steps: [
        ["Fotoğrafı ekleyin", "Gizlemek istediğiniz fotoğrafı bırakın."],
        ["Alanları çizin", "Fotoğraf üzerinde sürükleyerek gizlenecek yerleri çizin; türü seçin."],
        ["Gizleyin ve kaydedin", "«Gizle ve kaydet» düğmesine basın; sonucu yeşil ekrandan indirin."],
      ],
      cta: ["Fotoğraf Bulanıklaştırma", "Yüz, plaka ya da numarayı mozaik, bulanıklık ya da siyah kutuyla gizler. İşlem cihazınızda yapılır."],
      post: [
        ["Hangisini seçmeli?", "Plaka, kimlik numarası ve yüz için siyah kutu ya da iri mozaik önerilir. Hafif bulanıklığı yalnızca bilgi hassas değilse kullanın."],
        ["Paylaşmadan önce son kontrol", "Kaydettiğiniz dosyayı açıp yakınlaştırarak bakın. Kenarda kalmış bir rakam ya da yan plaka sık gözden kaçar."],
      ],
      tip: "Fotoğraf cihazınızdan çıkmadan işlenir; yani kimlik gibi hassas bir görseli bulanıklaştırırken bile sunucuya göndermiş olmazsınız.",
      faq: [
        ["Bulanıklaştırma geri alınabilir mi?", "Kaydedilen dosyada hayır; gizlenen alanın pikselleri değişir. En güvenli seçenek siyah kutudur."],
        ["Hangisini seçmeliyim?", "Plaka, kimlik numarası ve yüz için siyah kutu ya da iri mozaik önerilir; hafif bulanıklık bazen okunabilir kalır."],
        ["Fotoğrafım sunucuya gider mi?", "Hayır. İşlem tarayıcınızda yapılır."],
      ],
    },
    en: {
      title: "How to Hide a Face, a Licence Plate or an ID Number for Real",
      description: "Mosaic, blur or black box: which one actually hides sensitive details, why a light blur can fail, and how to check your result before sharing.",
      excerpt: "A soft blur feels safe and often is not. Match the method to how sensitive the detail is.",
      lead: "A plate in a for-sale photo, an address in a screenshot, an ID number in a picture of a form: all of it should be hidden before sharing. You draw rectangles over the parts to hide and the tool changes the pixels inside them.",
      pre: [
        ["Three methods, three levels of safety", [
          "Black box: covers the area completely and is the safest.",
          "Mosaic: breaks the area into large squares; unreadable when the squares are big enough.",
          "Blur: looks the most natural, but a light blur can stay legible.",
        ]],
        ["Can it be undone?", "Not in the saved file. The pixels inside the area are really changed and nothing is hidden behind them, so keep your original separately."],
      ],
      stepsTitle: "Hiding the details",
      steps: [
        ["Add the photo", "Drop the photo with the parts to hide."],
        ["Draw the areas", "Drag on the photo to mark areas; pick the type."],
        ["Hide and save", "Press «Hide and save» and download the result from the green screen."],
      ],
      cta: ["Blur Image Online", "Hides faces, plates and numbers with mosaic, blur or a black box, on your own device."],
      post: [
        ["Choosing for sensitivity", "For plates, ID numbers and faces choose a black box or coarse mosaic. Keep light blur for details that are not truly sensitive."],
        ["A last look before you post", "Open the saved file and zoom in. A digit at the edge or a plate seen at an angle is the usual thing people miss."],
      ],
      tip: "The photo is processed on your device, so even a picture of a sensitive document is never sent to a server while you hide things.",
      faq: [
        ["Can blurring be undone?", "Not in the saved file; the pixels of the hidden area are changed. A black box is the safest option."],
        ["Which should I choose?", "For plates, ID numbers and faces use a black box or coarse mosaic; a light blur can sometimes stay legible."],
        ["Is the photo uploaded?", "No. Everything runs in your browser."],
      ],
    },
    car: {
      hook: "Hafif bulanıklık bazen okunur kalır",
      slides: [
        ["Üç yöntem var", "Siyah kutu, mozaik ve bulanıklık. Güven düzeyleri birbirinden farklıdır."],
        ["En güvenlisi siyah kutu", "Alanı tamamen kapatır. Plaka ve kimlik numarası için bunu seçin."],
        ["Mozaik iri olmalı", "Kareler yeterince büyükse okunmaz. İnce mozaik yeterli olmayabilir."],
        ["Geri alınmaz", "Kaydedilen dosyada piksel gerçekten değişir. Özgün fotoğrafı ayrıca saklayın."],
        ["Yakınlaştırıp bakın", "Paylaşmadan önce kenarda kalan rakamlara bakın. İşlem cihazınızda yapılır."],
      ],
    },
  },
  // ── EXIF görüntüleyici ───────────────────────────────────────────────
  {
    slug: "fotograf-nerede-ve-ne-zaman-cekildi-exif-bilgisi-okuma",
    enSlug: "read-where-and-when-a-photo-was-taken",
    tool: "exif-goruntuleyici",
    accent: "blue",
    min: 4,
    tags: [["EXIF", "Fotoğraf Bilgisi", "Konum"], ["EXIF", "Photo Info", "Location"]],
    tr: {
      title: "Fotoğraf Nerede ve Ne Zaman Çekildi? EXIF Bilgisini Okuma",
      description: "Bir fotoğrafın cihazını, çekim zamanını, pozlama ayarlarını ve varsa konumunu görün. Hangi dosyalarda bilgi bulunur, hangilerinde bulunmaz?",
      excerpt: "Dosyanın içinde saklı bilgiyi okumak tek tıkla. Ama ekran görüntüsünde ya da paylaşılmış fotoğrafta çoğu zaman boş çıkar; nedenini anlatıyoruz.",
      lead: "Bir fotoğrafı ne zaman çektiğinizi, hangi telefonla çektiğinizi ya da başka birinin gönderdiği fotoğrafın nerede çekildiğini merak edebilirsiniz. Bu bilgiler çoğu zaman dosyanın içinde saklıdır. Araç onları düzenli bir listeyle gösterir.",
      pre: [
        ["Neler okunur?", [
          "Cihaz ve objektif: markası, modeli.",
          "Çekim zamanı: tarih ve saat.",
          "Pozlama bilgisi: diyafram, ISO ve pozlama süresi.",
          "Varsa konum: koordinatlar.",
        ]],
        ["Bilgi neden boş çıkıyor?", "Bilgiler en çok JPG dosyalarında bulunur. Ekran görüntülerinde genellikle yoktur. Mesajlaşma ve sosyal medya uygulamaları fotoğrafı yeniden kaydettiği için içindeki bilgiyi sıklıkla siler. Bu yüzden bir fotoğrafın nerede çekildiğini öğrenememeniz normaldir."],
      ],
      stepsTitle: "Adım adım",
      steps: [
        ["Fotoğrafı ekleyin", "İncelemek istediğiniz fotoğrafı bırakın."],
        ["Bilgileri okuyun", "Cihaz, tarih, ayarlar ve varsa konum listelenir."],
        ["İsterseniz raporu indirin", "«Raporu indir (.txt)» ile metin dosyası olarak kaydedin."],
      ],
      cta: ["EXIF Görüntüleyici", "Fotoğrafın cihaz, tarih, ayar ve konum bilgisini listeler. İşlem cihazınızda yapılır."],
      post: [
        ["Tersini isterseniz", "Fotoğrafı paylaşmadan önce içindeki konumu silmek istiyorsanız EXIF silme aracına geçebilirsiniz. Önce burada ne bulunduğuna bakmak, neyin silineceğini anlamanın en kolay yoludur."],
        ["Bu bilgiye güvenmeyin", "Tarih ve saat cihazın saatine bağlıdır; saat yanlış ayarlıysa bilgi yanlış olur. Bilgi, dosya düzenlenirken de değiştirilmiş olabilir."],
      ],
      tip: "Konum görünüyorsa bu fotoğrafı paylaşırsanız başkaları da görebilir. Paylaşmadan önce silmek akıllıca olur.",
      faq: [
        ["Fotoğrafın nerede çekildiğini öğrenebilir miyim?", "Fotoğraf konum bilgisini taşıyorsa evet; araç koordinatları gösterir. Birçok ekran görüntüsünde ve paylaşılmış fotoğrafta bu bilgi bulunmaz."],
        ["Hangi dosyalarda bilgi bulunur?", "En çok JPG dosyalarında; ekran görüntüleri ve platformların yeniden kaydettiği fotoğraflarda genellikle yoktur."],
        ["Rapor nasıl indirilir?", "Bilgileri okuduktan sonra raporu metin dosyası olarak indirebilirsiniz."],
      ],
    },
    en: {
      title: "Reading a Photo's Hidden Details: Date, Device, Place",
      description: "What the hidden data in a photo can tell you, why it is often blank on screenshots and shared pictures, and how far to trust it.",
      excerpt: "A photo file carries a small label of how it was made. Here is what is readable and why it so often is not.",
      lead: "Sometimes you want to know when you took a picture, on which phone, or where a photo someone sent you was taken. That information is often tucked inside the file, and a viewer lists it in plain rows.",
      pre: [
        ["What you can read", [
          "Device and lens: make and model.",
          "Time taken: date and time.",
          "Exposure: aperture, ISO and shutter time.",
          "Location, if present: coordinates.",
        ]],
        ["Why it comes up empty", "The data is mostly found in JPG files. Screenshots usually have none, and messaging or social apps often re-save the picture and drop what was inside. So finding nothing is quite normal."],
      ],
      stepsTitle: "Reading it",
      steps: [
        ["Add the photo", "Drop the photo to inspect."],
        ["Read the details", "Device, date, settings and location (if any) are listed."],
        ["Download the report", "Press «Download report (.txt)» to save it as a text file."],
      ],
      cta: ["EXIF Viewer Online", "Lists the device, date, settings and location of a photo, on your own device."],
      post: [
        ["The other direction", "If you would rather remove the location before sharing, switch to the EXIF removal tool. Looking here first is the easiest way to see what would be removed."],
        ["Do not treat it as proof", "The date comes from the device clock, so a wrong clock means a wrong date, and the data can be edited afterwards."],
      ],
      tip: "If coordinates show up, anyone you share the file with can read them. Strip them before posting.",
      faq: [
        ["Can I find out where a photo was taken?", "If the photo carries location data, yes; the tool shows the coordinates. Many screenshots and shared photos do not carry it."],
        ["Which files contain data?", "Mostly JPG files; screenshots and photos re-saved by platforms usually have none."],
        ["Can I keep a copy of the result?", "Yes, the report downloads as a text file."],
      ],
    },
    car: {
      hook: "Fotoğraf nerede ve ne zaman çekildi?",
      slides: [
        ["Dosyanın içinde saklı", "Cihaz, tarih, pozlama ayarları ve varsa konum fotoğrafın içinde taşınır."],
        ["Tek tıkla okunur", "Araç bilgileri düzenli bir liste olarak gösterir. İsterseniz rapor indirilir."],
        ["Boş çıkarsa şaşırmayın", "Ekran görüntülerinde bilgi yoktur. Uygulamalar fotoğrafı yeniden kaydedince siler."],
        ["Kesin kanıt değil", "Tarih cihazın saatine bağlıdır. Saat yanlışsa bilgi de yanlış olur."],
        ["Konum varsa dikkat", "Paylaşırsanız başkaları da okur. Paylaşmadan önce silebilirsiniz."],
      ],
    },
  },
  // ── YouTube küçük resim ──────────────────────────────────────────────
  {
    slug: "youtube-kucuk-resim-nasil-yapilir-kapak-gorseli-hazirlama",
    enSlug: "make-a-youtube-thumbnail-without-design-skills",
    tool: "youtube-kucuk-resim-yapma",
    accent: "fuchsia",
    min: 4,
    tags: [["YouTube", "Küçük Resim", "Kapak"], ["YouTube", "Thumbnail", "Cover"]],
    tr: {
      title: "YouTube Küçük Resim Nasıl Yapılır? Tasarım Bilmeden",
      description: "YouTube küçük resmi, Instagram, Pinterest ve LinkedIn kapağı için başlıklı görsel hazırlama: başlık yazma, arka plan seçme, okunur tutma.",
      excerpt: "İyi bir küçük resim üç şeydir: tek bir fikir, büyük bir başlık ve okunur bir zemin. Tasarım programı gerekmez.",
      lead: "Küçük resim, videonuzun vitrinidir; çoğu kişi tıklayıp tıklamayacağına yazıya bile bakmadan karar verir. Platformu seçer, başlığınızı yazar, isterseniz arka plana bir fotoğraf eklersiniz; ölçü platforma göre kendiliğinden ayarlanır.",
      pre: [
        ["İyi küçük resmin üç ilkesi", [
          "Tek fikir: tek bir fikri anlatın; birden çok metin ve görsel kalabalık yapar.",
          "Büyük, kısa başlık: telefonda küçücük görüneceğini düşünün; üç beş kelime yeter.",
          "Okunur zemin: fotoğraf arka plansa yazının okunmasını bozmayacak sade bir kısım seçin.",
        ]],
        ["Hangi platformlar?", "YouTube küçük resmi, Instagram gönderi ve hikâye, Pinterest, Facebook ve LinkedIn kapağı için hazır ölçüler vardır. Ölçüler platformların kendi yardım sayfaları esas alınarak hazırlandı."],
      ],
      stepsTitle: "Adım adım",
      steps: [
        ["Platformu seçin", "YouTube, Instagram, Pinterest gibi bir platform seçin; ölçü kendiliğinden ayarlanır."],
        ["Başlığı yazın", "Kısa ve büyük bir başlık yazın; isterseniz arka plana bir fotoğraf ekleyin."],
        ["Kapağı oluşturun", "«Kapağı oluştur» düğmesine basın, sonucu yeşil ekrandan indirin ve yükleyin."],
      ],
      cta: ["YouTube Küçük Resim ve Kapak Yapma", "Platform ölçüsüne göre başlıklı kapak görseli hazırlar. İşlem cihazınızda yapılır."],
      post: [
        ["Arka plan fotoğrafı zorunlu mu?", "Hayır. Eklemezseniz seçtiğiniz düz renk kullanılır. Fotoğraf eklerseniz yazının okunması için sade bir bölüm seçin."],
      ],
      tip: "Küçük resmi bitirdikten sonra ekranı uzaklaştırın ya da önizlemeyi küçültün. Hâlâ okunuyorsa iyidir.",
      faq: [
        ["Platform ölçüleri neye göre?", "Platformların kendi yardım sayfalarındaki ölçüler esas alındı (son kontrol: Aralık 2026)."],
        ["Arka plan fotoğrafı zorunlu mu?", "Hayır. Eklemezseniz seçtiğiniz düz renk kullanılır."],
        ["Hangi platformlar var?", "YouTube küçük resmi, Instagram gönderi ve hikâye, Pinterest, Facebook ve LinkedIn kapağı."],
      ],
    },
    en: {
      title: "Thumbnails That Get Read: Making One Without a Design Tool",
      description: "How to build a YouTube, Instagram, Pinterest or LinkedIn cover with a headline and a background photo, and keep it readable at phone size.",
      excerpt: "A thumbnail has about a second to work. One idea, one short headline and a calm background is the whole recipe.",
      lead: "A thumbnail is the shop window of your video, and viewers decide in a glance. Choose the platform, type a headline and optionally add a background photo; the size is set for the platform automatically.",
      pre: [
        ["Three rules that carry most of the weight", [
          "One idea: more text and more pictures simply add clutter.",
          "A big, short headline: it will be tiny on a phone, so three to five words.",
          "A calm background: if you use a photo, choose a plain part so the words stay readable.",
        ]],
        ["Which platforms", "Ready sizes exist for a YouTube thumbnail, Instagram posts and stories, Pinterest, Facebook and a LinkedIn cover. The sizes follow the platforms' own help pages."],
      ],
      stepsTitle: "Making one",
      steps: [
        ["Pick the platform", "Choose YouTube, Instagram, Pinterest or another; the size is set for you."],
        ["Write the headline", "Type a short, large headline and add a background photo if you wish."],
        ["Create the cover", "Press «Create cover», take the result from the green screen and upload it."],
      ],
      cta: ["YouTube Thumbnail & Cover Maker", "Makes a captioned cover at the right size for each platform, on your own device."],
      post: [
        ["Is a background photo required?", "No. Without one, the plain colour you choose is used. With a photo, pick a quiet area for the words."],
      ],
      tip: "Shrink the preview when you finish. If you can still read it, it will work in a feed.",
      faq: [
        ["Where do the platform sizes come from?", "They follow the platforms' own help pages (last checked: December 2026)."],
        ["Is a background photo required?", "No. Without one, the plain colour you choose is used."],
        ["Which platforms are covered?", "YouTube thumbnail, Instagram posts and stories, Pinterest, Facebook and LinkedIn covers."],
      ],
    },
    car: {
      hook: "Küçük resim: üç saniyede okunmalı",
      slides: [
        ["Tek fikir anlatın", "Birden çok yazı ve görsel kalabalık yapar. Tek bir fikir seçin."],
        ["Kısa ve büyük başlık", "Telefonda küçük görünecek. Üç beş kelime yeter."],
        ["Sade zemin seçin", "Fotoğraf eklerseniz yazının okunacağı sakin bir bölüm bulun."],
        ["Platformu seçin", "YouTube, Instagram, Pinterest, Facebook, LinkedIn için hazır ölçüler var."],
        ["Ölçüleri kontrol edin", "Değerler yaygındır ama platform değiştirebilir. Yüklemeden önce yardım sayfasına bakın."],
      ],
    },
  },
  // ── Kolaj ────────────────────────────────────────────────────────────
  {
    slug: "fotograf-kolaji-nasil-yapilir-hazir-yerlesim-bosluk-kose",
    enSlug: "make-a-photo-collage-in-your-browser",
    tool: "fotograf-kolaji-yapma",
    accent: "violet",
    min: 3,
    tags: [["Kolaj", "Fotoğraf", "Düzen"], ["Collage", "Photos", "Layout"]],
    tr: {
      title: "Fotoğraf Kolajı Nasıl Yapılır? 2–9 Fotoğraf, Hazır Düzen",
      description: "Birkaç fotoğrafı tek karede birleştirmek: yerleşim seçimi, boşluk, köşe yuvarlaklığı, sayfa oranı ve zemin rengi. Kaç fotoğraf kullanılır?",
      excerpt: "Kolaj, tek fotoğrafa sığmayan hikâyeyi anlatır. Yerleşimi seçmek, boşluğu ve oranı ayarlamak yeterli.",
      lead: "Bir gezinin, bir doğum gününün ya da bir ürünün birkaç karesini tek görselde göstermek istiyorsunuz. Hazır yerleşimlerden birini seçersiniz; fotoğraflar hücrelere sırayla yerleşir. Önizlemede sonucu görerek ayarlarsınız.",
      pre: [
        ["Ne ayarlanır?", [
          "Yerleşim: yan yana, ızgara, bir büyük birkaç küçük gibi hazır düzenler.",
          "Sayfa oranı: paylaşacağınız yere göre kare, dikey ya da geniş.",
          "Boşluk: fotoğraflar arasındaki mesafe.",
          "Köşe yuvarlaklığı: kutuları yumuşatır.",
          "Zemin rengi: boşlukların rengi.",
        ]],
        ["Kaç fotoğraf?", "En az 2, en fazla 9 fotoğraf kullanılır. Hücreler soldan sağa, yukarıdan aşağıya eklediğiniz sırayla dolar; sırayı bilerek ekleyin."],
      ],
      stepsTitle: "Adım adım",
      steps: [
        ["Fotoğrafları ekleyin", "2 ile 9 arası fotoğraf bırakın."],
        ["Yerleşimi seçin", "Hazır yerleşimlerden birini, oranı ve boşluğu seçin."],
        ["Kolajı oluşturun", "Sonucu yeşil ekrandan indirin."],
      ],
      cta: ["Fotoğraf Kolajı Yapma", "Fotoğrafları hazır yerleşimlerle tek görselde birleştirir. İşlem cihazınızda yapılır."],
      post: [
        ["İyi kolaj için", [
          "Benzer ışık ve renkteki fotoğrafları birlikte kullanın; karışık tonlar dağınık görünür.",
          "Asıl kareyi büyük hücreye koyun.",
          "Boşluğu fotoğraf sayısı arttıkça küçültün; dar alana çok boşluk, fotoğrafları küçültür.",
        ]],
      ],
      tip: "Kolajdan sonra metin eklemek isterseniz çıktıyı «Resme Yazı Ekleme» aracına verebilirsiniz.",
      faq: [
        ["Kaç fotoğraf ekleyebilirim?", "En fazla 9 fotoğraf kullanılır; en az 2 gerekir."],
        ["Fotoğrafların sırası nasıl belirlenir?", "Eklediğiniz sıra kullanılır; yerleşimdeki hücreler soldan sağa, yukarıdan aşağıya dolar."],
        ["Fotoğraflarım sunucuya gider mi?", "Hayır. Kolaj tarayıcınızda oluşturulur."],
      ],
    },
    en: {
      title: "A Photo Collage That Doesn't Look Cluttered",
      description: "Combine two to nine pictures into one image with ready layouts, then fine-tune the page ratio, gap, rounded corners and background colour.",
      excerpt: "A collage works when it has a clear hero picture and consistent gaps. The tool handles the arithmetic; you choose the story.",
      lead: "One picture rarely tells the whole story of a trip or an event. A collage puts several frames in one image. Pick a ready layout, add the photos and watch the preview while you adjust the details.",
      pre: [
        ["What you can adjust", [
          "Layout: side by side, grid, one large with several small.",
          "Page ratio: square, tall or wide to match where it will be shared.",
          "Gap between pictures.",
          "Corner roundness.",
          "Background colour that fills the gaps.",
        ]],
        ["How many pictures", "From 2 up to 9. Cells fill left to right and top to bottom in the order you added them, so add them in the order you want."],
      ],
      stepsTitle: "Building it",
      steps: [
        ["Add the photos", "Drop 2 to 9 photos."],
        ["Pick a layout", "Choose a ready layout, the ratio and the gap."],
        ["Create the collage", "Download the result from the green screen."],
      ],
      cta: ["Photo Collage Maker", "Combines photos into one image with ready layouts, on your own device."],
      post: [
        ["Making it look good", [
          "Group pictures with similar light and colour; a mix of tones looks scattered.",
          "Put your best frame in the largest cell.",
          "Shrink the gap as the number of pictures grows.",
        ]],
      ],
      tip: "If you want words on the collage, add them afterwards with the text-on-photo tool.",
      faq: [
        ["How many photos can I add?", "Up to 9 are used; at least 2 are needed."],
        ["How is the order decided?", "The order you added them; cells fill left to right, top to bottom."],
        ["Are my photos uploaded?", "No. The collage is made in your browser."],
      ],
    },
    car: {
      hook: "Birkaç kareyi tek görselde anlatın",
      slides: [
        ["Hazır yerleşim seçin", "Yan yana, ızgara ya da bir büyük birkaç küçük. Önizlemeyi görerek karar verin."],
        ["2 ile 9 fotoğraf", "En az 2, en çok 9 fotoğraf kullanılır. Hücreler eklediğiniz sırayla dolar."],
        ["Asıl kare büyük hücreye", "En iyi fotoğrafı büyük hücreye koyun. Gerisi onu tamamlar."],
        ["Benzer tonlar uyumlu", "Işık ve rengi birbirine yakın fotoğraflar daha derli toplu görünür."],
        ["Boşluk ve köşe", "Boşluğu, köşe yuvarlaklığını ve zemin rengini ayarlayabilirsiniz. İşlem cihazınızda yapılır."],
      ],
    },
  },
  // ── Instagram bölme ──────────────────────────────────────────────────
  {
    slug: "instagram-panorama-gonderi-fotograf-bolme-kaydirmali",
    enSlug: "post-a-panorama-on-instagram-as-a-carousel",
    tool: "instagram-fotograf-bolme",
    accent: "fuchsia",
    min: 4,
    tags: [["Instagram", "Panorama", "Fotoğraf Bölme"], ["Instagram", "Panorama", "Carousel"]],
    tr: {
      title: "Instagram'da Panorama Gönderi: Fotoğrafı Parçalara Bölme",
      description: "Geniş bir fotoğrafı 2–10 eşit parçaya bölüp kaydırmalı gönderide kesintisiz panorama gibi paylaşın. Oran seçimi, sıra ve ZIP.",
      excerpt: "Kaydırdıkça devam eden bir manzara. Doğru parça sayısı ve oranı seçerseniz panorama kesintisiz görünür.",
      lead: "Geniş bir manzara fotoğrafı tek karede küçük kalır. Eşit parçalara bölüp kaydırmalı gönderi olarak yüklerseniz, izleyen kaydırdıkça fotoğraf kesintisiz devam eder. Araç parçaları numaralı olarak ZIP içinde verir.",
      pre: [
        ["Parça sayısı ve oran", [
          "Parça sayısı 2 ile 10 arasındadır; fotoğraf ne kadar genişse o kadar çok parça uygundur.",
          "Parça oranı: 1:1, 4:5 ya da 3:4. Toplam oran fotoğrafınıza uyuyorsa kırpma azalır.",
          "Fotoğraf parçaların toplam oranına uymazsa ortadan kırpılarak oturtulur; kesim çizgileri önizlemede görünür.",
        ]],
        ["Yüklerken sıra", "Dosya adlarındaki numara sırasıyla (1, 2, 3…) yükleyin. Sırayı karıştırırsanız panorama bozulur."],
      ],
      stepsTitle: "Adım adım",
      steps: [
        ["Geniş fotoğrafı ekleyin", "Panorama fotoğrafını kutuya bırakın."],
        ["Parça sayısını seçin", "Kaç parça ve hangi oran olacağını seçin; kesim çizgilerini görün."],
        ["Bölün", "«Parçalara böl» düğmesine basın, ZIP'i indirin, parçaları sırayla yükleyin."],
      ],
      cta: ["Instagram Fotoğraf Bölme", "Geniş fotoğrafı eşit parçalara böler; ZIP olarak numaralı iner. İşlem cihazınızda yapılır."],
      post: [
        ["Başlamadan önce", "Önizlemede kesim çizgilerinin yüz ya da önemli nesne üzerinden geçmediğine bakın. Bir yüz iki parçaya bölünürse kaydırırken rahatsız edici görünür."],
      ],
      tip: "İlk parçayı kapak gibi düşünün; en çarpıcı bölümü birinci karenin içine alacak şekilde fotoğrafı konumlandırın.",
      faq: [
        ["Parçaları hangi sırayla yüklemeliyim?", "Dosya adlarındaki numara sırasıyla (1, 2, 3…) yükleyin; kaydırdıkça fotoğraf kesintisiz devam eder."],
        ["Fotoğrafım parçalara oturmazsa?", "Fotoğraf, parçaların toplam oranına ortadan kırpılarak oturtulur; kesim çizgileri önizlemede görünür."],
        ["Kaç parçaya bölebilirim?", "2 ile 10 arası eşit parçaya."],
      ],
    },
    en: {
      title: "Splitting a Panorama for Instagram Carousels",
      description: "Cut a wide picture into 2 to 10 equal pieces so it flows as you swipe. How to pick the number of pieces, the ratio and the upload order.",
      excerpt: "The trick is to match the piece count and ratio to the picture. Get that right and the seams vanish when swiping.",
      lead: "A wide landscape looks small in a single frame. Cut into equal pieces and posted as a carousel, it keeps going as viewers swipe. The tool delivers the pieces numbered inside a ZIP.",
      pre: [
        ["Pieces and ratio", [
          "Between 2 and 10 pieces; the wider the picture, the more pieces suit it.",
          "Piece ratio: 1:1, 4:5 or 3:4. The closer the combined ratio is to your picture, the less is cropped.",
          "If the picture does not match, it is cropped from the centre to fit and the cut lines show in the preview.",
        ]],
        ["Upload order", "Upload in the order of the numbers in the file names (1, 2, 3 …). Mix them up and the panorama breaks."],
      ],
      stepsTitle: "Splitting it",
      steps: [
        ["Add the wide photo", "Drop the panorama into the box."],
        ["Choose the number of pieces", "Pick how many pieces and which ratio; see the cut lines."],
        ["Split", "Press «Split into pieces», download the ZIP and upload the pieces in order."],
      ],
      cta: ["Split Image for Instagram", "Cuts a wide photo into equal numbered pieces, on your own device."],
      post: [
        ["Before you commit", "Look at the cut lines in the preview and make sure none runs through a face or an important object. A split face looks awkward when swiping."],
      ],
      tip: "Treat the first piece like a cover and position the picture so your strongest part falls inside it.",
      faq: [
        ["In what order do I upload the pieces?", "In the order of the numbers in the file names (1, 2, 3 …); the picture continues seamlessly as you swipe."],
        ["What if my photo does not fit the pieces?", "It is cropped from the centre to the combined ratio; cut lines show in the preview."],
        ["How many pieces can I make?", "From 2 to 10 equal pieces."],
      ],
    },
    car: {
      hook: "Kaydırdıkça devam eden panorama",
      slides: [
        ["Geniş fotoğrafı bölün", "2 ile 10 eşit parçaya bölünür. Kaydırdıkça fotoğraf kesintisiz devam eder."],
        ["Oranı seçin", "1:1, 4:5 ya da 3:4. Fotoğrafa uyan oran daha az kırpar."],
        ["Kesim çizgilerine bakın", "Yüz ya da önemli nesne iki parçaya bölünmesin. Önizleme çizgileri gösterir."],
        ["Numara sırasıyla yükleyin", "Dosya adlarındaki 1, 2, 3 sırasını koruyun. Karışırsa panorama bozulur."],
        ["Boşluğu ve köşeyi ayarlayın", "Fotoğraf sayısı arttıkça boşluğu küçültün. Zemin rengi boşlukları doldurur."],
      ],
    },
  },
  // ── Yuvarlak profil ──────────────────────────────────────────────────
  {
    slug: "yuvarlak-profil-fotografi-nasil-yapilir-daire-kirpma-png",
    enSlug: "make-a-round-profile-picture",
    tool: "fotografi-yuvarlak-yapma",
    accent: "cyan",
    min: 3,
    tags: [["Profil Fotoğrafı", "Daire Kırpma", "PNG"], ["Profile Picture", "Circle Crop", "PNG"]],
    tr: {
      title: "Yuvarlak Profil Fotoğrafı Nasıl Yapılır? Daire Kırpma",
      description: "Fotoğrafı daire biçiminde kırpın, yüzü ortalayın, isterseniz renkli halka ekleyin. Çıktı neden şeffaf PNG olur, ne işe yarar?",
      excerpt: "Çoğu profil alanı zaten daire gösterir. Yine de önceden yuvarlak hazırlarsanız yüzün kadrajda nerede kalacağını siz belirlersiniz.",
      lead: "Bir hesabın profil alanı sizin için kırpar; ama yüzü ortalayıp ortalamadığını bilemezsiniz. Fotoğrafı önceden dairesel kırparsanız yüzün tam ortada kalmasını siz kontrol edersiniz. Yakınlaştırıp kaydırırsınız; çıktı şeffaf zeminli PNG olur.",
      pre: [
        ["Yüzü ortalamak", "«Yakınlaştır» ve kaydırma çubuklarıyla yüzü dairenin ortasına getirin; önizleme anında değişir. Çenenin ve saçların kesilmemesine dikkat edin."],
        ["Halka (çerçeve)", "İsterseniz daireye renkli bir halka ekleyebilirsiniz. Marka renginizi kullanırsanız profiller tutarlı görünür."],
        ["Neden PNG?", "Daire dışındaki köşelerin şeffaf kalması için PNG kullanılır; JPG şeffaflığı desteklemez. Beyaz zemine yüklerseniz fark görmezsiniz, koyu temada ise köşeler temiz kalır."],
      ],
      stepsTitle: "Adım adım",
      steps: [
        ["Fotoğrafı ekleyin", "Profil için kullanacağınız fotoğrafı bırakın."],
        ["Yüzü ortalayın", "Yakınlaştırın ve kaydırın; isterseniz halka ekleyin."],
        ["Daire kırpın", "«Yuvarlak kırp» düğmesine basın ve şeffaf PNG'yi indirin."],
      ],
      cta: ["Fotoğrafı Yuvarlak Yapma", "Fotoğrafı daire kırpar; şeffaf zeminli PNG indirir. İşlem cihazınızda yapılır."],
      post: [
        ["Hangi fotoğraf iyi çıkar?", "Yüzün büyük ve iyi aydınlandığı, arka planı sade kareler. Uzaktan çekilmiş boy fotoğrafı daireye sığınca yüz çok küçük kalır."],
      ],
      tip: "Aynı yuvarlak fotoğrafı farklı hesaplarda kullanıyorsanız PNG'yi bir kez hazırlayıp saklayın.",
      faq: [
        ["Çıktı neden PNG?", "Daire dışındaki köşelerin şeffaf kalması için PNG kullanılır; JPG şeffaflığı desteklemez."],
        ["Yüzü nasıl ortalarım?", "«Yakınlaştır» ve kaydırma çubuklarıyla yüzü dairenin ortasına getirin; önizleme anında değişir."],
        ["Halka eklemek zorunlu mu?", "Hayır; isteğe bağlıdır."],
      ],
    },
    en: {
      title: "Round Profile Pictures: Centre the Face Properly",
      description: "Crop a photo into a circle, position the face and add an optional ring. Why the file is a transparent PNG and how to choose a photo that survives the crop.",
      excerpt: "Most profile slots crop to a circle anyway. Doing it yourself first means you decide where the face sits.",
      lead: "A site crops your picture for the profile slot, but you cannot see how. Crop it into a circle yourself and you control exactly where the face lands. Zoom, drag, and save a transparent PNG.",
      pre: [
        ["Centring the face", "Use the zoom and drag controls to bring the face to the middle of the circle; the preview updates immediately. Watch that the chin and hair are not clipped."],
        ["The optional ring", "Add a coloured ring if you like. Using a brand colour keeps profiles consistent across accounts."],
        ["Why the file is PNG", "The corners outside the circle must stay transparent, and JPG cannot hold transparency. On a white page you will not notice; on a dark theme the corners are clean."],
      ],
      stepsTitle: "Cropping the circle",
      steps: [
        ["Add the photo", "Drop the photo you will use for the profile."],
        ["Centre the face", "Zoom and move; add a ring if you like."],
        ["Crop the circle", "Press «Crop to circle» and download the transparent PNG."],
      ],
      cta: ["Circle Crop Photo", "Crops a photo into a circle and saves a transparent PNG, on your own device."],
      post: [
        ["A photo that survives the crop", "Pick one where the face is large, well lit and the background is plain. A full-length shot from a distance leaves a tiny face inside a circle."],
      ],
      tip: "Make the PNG once and keep it. Re-use the same file wherever you need your profile picture.",
      faq: [
        ["Why is the output a PNG?", "The corners outside the circle stay transparent, and JPG cannot hold transparency."],
        ["How do I centre the face?", "Use zoom and the move controls to put the face in the middle; the preview changes instantly."],
        ["Is the ring required?", "No, it is optional."],
      ],
    },
    car: {
      hook: "Yüzünüz dairenin ortasında mı?",
      slides: [
        ["Platform sizin yerinize kırpar", "Yüzün nerede kalacağını bilemezsiniz. Önceden daire kırparak siz belirleyin."],
        ["Yakınlaştır ve kaydır", "Yüzü dairenin ortasına getirin. Önizleme anında değişir."],
        ["Çene ve saç kesilmesin", "Dairede kenar kırpılır. Başın tamamının sığdığına bakın."],
        ["Çıktı şeffaf PNG", "Daire dışındaki köşeler boş kalır. JPG bunu taşıyamaz, bu yüzden PNG."],
        ["Yüz büyük olsun", "Yakın çekim ve sade arka plan en iyi sonucu verir. İşlem cihazınızda yapılır."],
      ],
    },
  },
  // ── GIF ──────────────────────────────────────────────────────────────
  {
    slug: "fotograflardan-gif-nasil-yapilir-kare-suresi-boyut",
    enSlug: "turn-several-photos-into-a-gif",
    tool: "fotograftan-gif-yapma",
    accent: "amber",
    min: 3,
    tags: [["GIF", "Animasyon", "Fotoğraf"], ["GIF", "Animation", "Photos"]],
    tr: {
      title: "Fotoğraflardan GIF Nasıl Yapılır? Kare Süresi ve Boyut Ayarı",
      description: "Birkaç fotoğraftan döngülü GIF yapın: kaç kare, kare süresi, boyut ve GIF'in 256 renk sınırı yüzünden oluşan bantlaşma.",
      excerpt: "Önce-sonra, adım adım ürün tanıtımı ya da kısa bir tatil klibi: GIF birkaç fotoğrafla hazırdır. Renk sınırını bilmek hayal kırıklığını önler.",
      lead: "GIF, birkaç fotoğrafı sırayla gösterip başa dönen küçük bir animasyondur. Fotoğrafları sırayla ekler, her karenin ne kadar kalacağını ve boyutu seçersiniz. Sonuç döngülü GIF olarak iner.",
      pre: [
        ["Ayarlar", [
          "Kare sayısı: en az 2, en çok 30 fotoğraf kullanılır.",
          "Sıra: eklediğiniz sıradır; baştan doğru sırada ekleyin.",
          "Kare süresi: her fotoğrafın ekranda ne kadar kalacağı. Kısa süre hareketli, uzun süre slayt gibi bir etki verir.",
          "Boyut: büyük GIF dosyası ağır olur; paylaşacağınız yere göre küçük tutun.",
        ]],
        ["GIF neden bazen kaba görünür?", "GIF biçimi en çok 256 renkle sınırlıdır. Fotoğraflardaki yumuşak renk geçişlerinde hafif bantlaşma olabilir. Bu aracın değil, biçimin sınırıdır."],
      ],
      stepsTitle: "Adım adım",
      steps: [
        ["Fotoğrafları ekleyin", "2–30 fotoğraf bırakın; sıra, eklediğiniz sıradır."],
        ["Süre ve boyutu seçin", "Her karenin süresini ve GIF boyutunu ayarlayın."],
        ["GIF oluşturun", "Sonucu yeşil ekrandan indirin."],
      ],
      cta: ["Fotoğraftan GIF Yapma", "Birkaç fotoğraftan döngülü GIF üretir. İşlem cihazınızda yapılır."],
      post: [
        ["Hangi içerik GIF'e uygun?", "Sade renkli, net kontrastlı fotoğraflar iyi sonuç verir. Çok renkli, yumuşak geçişli fotoğraflarda bantlaşma daha görünür olur; böyle fotoğraflar için kısa videoyu tercih edebilirsiniz."],
      ],
      tip: "Tüm karelerin aynı oran ve boyutta olması, GIF'in zıplamadan akmasını sağlar. Önce kırpıp sonra ekleyin.",
      faq: [
        ["Kaç fotoğraf kullanabilirim?", "En az 2, en çok 30 fotoğraf kullanılır."],
        ["GIF neden bazen kaba görünür?", "GIF biçimi 256 renkle sınırlıdır; fotoğraflardaki yumuşak geçişlerde hafif bantlaşma olabilir."],
        ["Kare süresi nasıl ayarlanır?", "Süre ve boyutu «Süre ve boyutu seç» adımında belirlersiniz."],
      ],
    },
    en: {
      title: "From Several Pictures to a Looping GIF",
      description: "How many frames, how long each should stay, what size to use, and why a GIF can show banding because the format is limited to 256 colours.",
      excerpt: "A GIF is the simplest animation you can build from stills. Knowing the format's colour ceiling saves you from disappointment.",
      lead: "A GIF shows pictures one after another and then starts again. Add the photos in order, choose how long each frame stays and pick a size; the result downloads as a looping GIF.",
      pre: [
        ["The settings", [
          "Frames: from 2 up to 30 photos.",
          "Order: the order in which you add them, so add them in the right sequence.",
          "Frame time: short feels like motion, long feels like a slideshow.",
          "Size: big GIFs are heavy; keep it small for the place you will share it.",
        ]],
        ["Why some GIFs look coarse", "The GIF format is limited to 256 colours, so smooth gradients in photographs can show slight banding. That is a limit of the format, not the tool."],
      ],
      stepsTitle: "Making the GIF",
      steps: [
        ["Add the photos", "Drop 2 to 30 photos; the order is the order you add them."],
        ["Set time and size", "Set how long each frame stays and the GIF size."],
        ["Create the GIF", "Download the result from the green screen."],
      ],
      cta: ["Photos to GIF", "Makes a looping GIF from several photos, on your own device."],
      post: [
        ["What suits a GIF", "Plain colours and clear contrast work well. Rich, softly graded photos show banding more; for those a short video is the better choice."],
      ],
      tip: "Give every frame the same ratio and size so the GIF does not jump. Crop first, add after.",
      faq: [
        ["How many photos can I use?", "At least 2 and at most 30."],
        ["Why does a GIF sometimes look coarse?", "The GIF format is limited to 256 colours, which can cause slight banding in smooth gradients."],
        ["Where do I set the frame time?", "In the step where you choose duration and size."],
      ],
    },
    car: {
      hook: "Fotoğraflardan GIF: renk sınırını bilin",
      slides: [
        ["2 ile 30 fotoğraf", "Fotoğrafları istediğiniz sırayla ekleyin. Sıra, eklediğiniz sıradır."],
        ["Kare süresi", "Kısa süre hareket hissi verir. Uzun süre slayt gibi akar."],
        ["Aynı oran, aynı boyut", "Önce kırpıp sonra ekleyin. Kareler zıplamadan akar."],
        ["256 renk sınırı", "GIF biçimi bu kadar renk taşır. Yumuşak geçişlerde hafif bantlaşma olabilir."],
        ["Sade renkler daha iyi", "Net kontrastlı fotoğraflar güzel çıkar. İşlem cihazınızda yapılır."],
      ],
    },
  },
  // ── QR Wi-Fi ─────────────────────────────────────────────────────────
  {
    slug: "wifi-qr-kod-nasil-olusturulur-misafir-icin",
    enSlug: "create-a-wifi-qr-code-for-guests",
    tool: "qr-kod-olusturma",
    accent: "cyan",
    min: 4,
    tags: [["QR Kod", "Wi-Fi", "Misafir"], ["QR Code", "Wi-Fi", "Guests"]],
    tr: {
      title: "Wi-Fi QR Kodu Nasıl Oluşturulur? Misafire Şifre Yazdırmadan",
      description: "Wi-Fi ağ adı ve şifresiyle QR kod oluşturun; telefon kamerasını tutan misafir ağa bağlansın. PNG ve SVG farkı, renk ve hata düzeltme.",
      excerpt: "Şifreyi harf harf okumak yerine kodu okutmak yeter. Üstelik kod bir hesaba bağlı değildir, süresi dolmaz.",
      lead: "Evde, işyerinde ya da kafede her misafire Wi-Fi şifresini söylemek zahmetlidir. Bunun yerine ağ adı ve şifreden bir QR kod üretirsiniz; kodu telefon kamerasıyla okutan kişi ağa bağlanabilir. Kodu yazdırıp çerçeveleyebilirsiniz.",
      pre: [
        ["Başka neler için QR yapılır?", [
          "Web sitesi adresi: menü, katalog, portföy.",
          "Metin: kısa bir not.",
          "Telefon, e-posta ve WhatsApp mesajı.",
          "Wi-Fi: ağ adı ve şifre ile bağlantı.",
        ]],
        ["Süresi dolar mı?", "Hayır. Kod doğrudan yazdığınız bilgiyi içerir; bir hesaba ya da sunucuya bağlı değildir. Bu yüzden sonradan «kodunuz sona erdi» gibi bir durum olmaz. Şifreyi değiştirirseniz kodu yeniden üretmeniz gerekir."],
      ],
      stepsTitle: "Adım adım",
      steps: [
        ["Türü seçin", "Web sitesi, Wi-Fi, telefon gibi bir tür seçin."],
        ["Bilgiyi yazın", "Adresi, ağ adını ve şifreyi ya da numarayı yazın."],
        ["QR kodu oluşturun", "«QR kodu oluştur» düğmesine basın, PNG ya da SVG indirin; telefonla okutarak deneyin."],
      ],
      cta: ["QR Kod Oluşturma", "Bağlantı, Wi-Fi, telefon, e-posta ya da WhatsApp için QR kod üretir. İşlem cihazınızda yapılır."],
      post: [
        ["PNG mi SVG mi?", "PNG ekranda ve küçük baskıda yeter. Büyük afiş ya da tabela basacaksanız SVG seçin; her boyutta keskin kalır."],
        ["Okunurluk", "Renkleri değiştirirseniz zemin ile kod arasındaki kontrastı yüksek tutun; açık renkli kod okunmaz. Baskıdan sonra mutlaka kendi telefonunuzla deneyin."],
      ],
      tip: "Ağ şifreniz kodun içindedir; kodu herkesin göreceği bir yere asarsanız şifreyi herkese vermiş olursunuz. Misafir ağı için ayrı bir şifre kullanın.",
      faq: [
        ["Wi-Fi QR kodu nasıl yapılır?", "«Wi-Fi» seçin, ağ adını ve şifreyi yazın. Telefon kamerasıyla okutan kişi ağa bağlanabilir."],
        ["QR kodun süresi dolar mı?", "Hayır. Kod doğrudan yazdığınız bilgiyi içerir; bir hesaba ya da sunucuya bağlı değildir."],
        ["PNG mi SVG mi seçmeliyim?", "Ekran ve küçük baskı için PNG; büyük baskı için SVG."],
      ],
    },
    en: {
      title: "Share Your Wi-Fi With a Scan: Building a QR Code for Guests",
      description: "Make a Wi-Fi QR code from a network name and password, choose PNG or SVG, keep it readable in print, and understand why it never expires.",
      excerpt: "Spelling a password out loud to every visitor gets old fast. A printed code does it for you.",
      lead: "At home, in a shop or at the office, telling every guest the Wi-Fi password is a chore. Turn the network name and password into a QR code instead; anyone who points a phone camera at it can join. Print it and put it in a frame.",
      pre: [
        ["What else a QR code can hold", [
          "A web address: menu, catalogue, portfolio.",
          "Plain text.",
          "A phone number, email or WhatsApp message.",
          "Wi-Fi: network name and password for joining.",
        ]],
        ["Does it expire?", "No. The code contains exactly what you typed and is not tied to an account or server, so there is no expiry date. If you change the password later, make a new code."],
      ],
      stepsTitle: "Creating the code",
      steps: [
        ["Choose the type", "Pick a type such as website, Wi-Fi or phone."],
        ["Enter the details", "Type the address, the network name and password, or the number."],
        ["Create the QR code", "Press «Create QR code», download as PNG or SVG and try it with a phone."],
      ],
      cta: ["QR Code Generator", "Creates QR codes for links, Wi-Fi, phone, email or WhatsApp, on your own device."],
      post: [
        ["PNG or SVG", "PNG is fine on screen and for small prints. For a large poster or sign choose SVG, which stays sharp at any size."],
        ["Keeping it scannable", "If you change colours, keep strong contrast between the code and its background; a pale code will not scan. Always test the printed copy with your own phone."],
      ],
      tip: "The password sits inside the code, so a code on a public wall gives it to everyone. Use a separate guest network password.",
      faq: [
        ["How do I make a Wi-Fi QR code?", "Choose «Wi-Fi», enter the network name and password. Anyone scanning with a phone camera can join."],
        ["Does a QR code expire?", "No. It contains what you typed and is not tied to an account or server."],
        ["PNG or SVG?", "PNG for screens and small prints; SVG for large prints."],
      ],
    },
    car: {
      hook: "Wi-Fi şifresini harf harf söylemeyin",
      slides: [
        ["Ağ adı ve şifreden kod", "Wi-Fi türünü seçin, bilgileri yazın. Kodu okutan kişi ağa bağlanır."],
        ["Süresi dolmaz", "Kod yazdığınız bilgiyi taşır. Bir hesaba bağlı değildir. Şifre değişirse yenisini üretin."],
        ["Baskı için SVG", "Büyük afişte SVG keskin kalır. Ekran ve küçük baskıda PNG yeter."],
        ["Kontrastı koruyun", "Renkleri değiştirirseniz zemin ile kod arasındaki farkı yüksek tutun."],
        ["Misafir şifresi ayırın", "Şifre kodun içindedir. Herkese açık yere asıyorsanız ayrı bir misafir ağı kullanın."],
      ],
    },
  },
  // ── Toplu adlandırma ─────────────────────────────────────────────────
  {
    slug: "fotograflari-toplu-yeniden-adlandirma-sirali-dosya-adi",
    enSlug: "rename-hundreds-of-photos-in-one-go",
    tool: "toplu-dosya-adi-degistirme",
    accent: "emerald",
    min: 3,
    tags: [["Dosya Adı", "Toplu İşlem", "Fotoğraf"], ["File Names", "Batch", "Photos"]],
    tr: {
      title: "Fotoğrafları Toplu Yeniden Adlandırma: Sıralı Dosya Adı",
      description: "Yüzlerce dosyaya tek seferde sıralı ad verin: ad, başlangıç numarası, rakam sayısı ve tarih. Görüntüye dokunulmaz, yalnız ad değişir.",
      excerpt: "Anlamsız kamera adlarını düzenli, sıralı adlara çevirmek dosyaları bulmayı ve sıralamayı kolaylaştırır.",
      lead: "Kameradan gelen «IMG_4821» gibi adlar bir yıl sonra hiçbir şey ifade etmez. Toplu yeniden adlandırmada bir ad ve başlangıç numarası seçersiniz; dosyalar «tatil-001, tatil-002…» diye sıralanır. İlk beş dosyanın yeni adını önceden görürsünüz.",
      pre: [
        ["Ayarlar", [
          "Ad: ortak kısım, örneğin «tatil» ya da «dugun».",
          "Başlangıç numarası: kaçıncı numaradan başlanacağı.",
          "Rakam sayısı: 3 rakam seçerseniz 001, 002 diye gider; sıralama düzgün kalır.",
          "Tarih: isterseniz adın içine tarih eklenir.",
        ]],
        ["Neden 001 yazılır?", "Bilgisayar adları harf sırasıyla dizdiği için 10, 2'den önce gelir. Rakamların başına sıfır koymak bunu önler; «001, 002… 010» doğru sırada kalır."],
      ],
      stepsTitle: "Adım adım",
      steps: [
        ["Dosyaları ekleyin", "Adını değiştireceğiniz dosyaları bırakın."],
        ["Adı belirleyin", "Ad, başlangıç numarası ve rakam sayısını seçin; örneği görün."],
        ["Yeniden adlandırın", "«Yeniden adlandır (ZIP)» düğmesine basın ve ZIP'i indirin."],
      ],
      cta: ["Toplu Dosya Adı Değiştirme", "Fotoğraf ve dosyalara sıralı yeni ad verir; görüntüye dokunmaz. İşlem cihazınızda yapılır."],
      post: [
        ["Kalite etkilenir mi?", "Hayır. Dosyalar yeniden kodlanmaz; içerikleri aynen kalır, yalnızca adları değişir. Her tür dosyada çalışır, fotoğraf olmak zorunda değildir."],
        ["Ücretsiz mi?", "Tek seferde çok dosyayı işlemek Pro'ya aittir; araç bunu işlemden önce bildirir."],
      ],
      tip: "Adların içine Türkçe karakter ve boşluk koymamak, dosyaları farklı programlarda sorunsuz açmak için güvenli bir alışkanlıktır.",
      faq: [
        ["Fotoğrafların kalitesi etkilenir mi?", "Hayır. Dosyalar yeniden kodlanmaz; içerikleri aynen kalır, yalnızca adları değişir."],
        ["Hangi dosyalarda çalışır?", "Her tür dosyada; yalnızca fotoğraf olmak zorunda değildir."],
        ["Yeni adı önceden görebilir miyim?", "Evet, ilk beş dosyanın yeni adı önceden gösterilir."],
      ],
    },
    en: {
      title: "Sequential File Names for Photo Folders, in One Pass",
      description: "Replace camera names like IMG_4821 with tidy numbered names in one pass. Choose a base name, a start number, the digit count and an optional date.",
      excerpt: "Good file names are a gift to your future self. Zero-padded numbers keep everything in the right order.",
      lead: "Camera names like «IMG_4821» mean nothing a year later. With batch renaming you pick a name and a starting number and the files become «trip-001, trip-002 …». The new names of the first five files are previewed before you commit.",
      pre: [
        ["The options", [
          "Name: the shared part, for example «trip» or «wedding».",
          "Start number: where the count begins.",
          "Digits: with three digits the numbers go 001, 002 and the order stays right.",
          "Date: optionally add a date to the name.",
        ]],
        ["Why the leading zeros", "Computers often sort names letter by letter, so 10 lands before 2. Padding with zeros keeps «001 … 010» in the order you expect."],
      ],
      stepsTitle: "Renaming the set",
      steps: [
        ["Add the files", "Drop the files you want to rename."],
        ["Set the name", "Choose the name, start number and digits; check the example."],
        ["Rename", "Press «Rename (ZIP)» and download the ZIP."],
      ],
      cta: ["Batch Rename Files", "Gives photos and files sequential new names without touching the content, on your own device."],
      post: [
        ["Does quality change?", "No. The files are not re-encoded, so the content stays identical and only the names change. It works on any file type, not just photos."],
        ["Free or Pro", "Processing many files in one go is a Pro feature, and the tool tells you before it starts."],
      ],
      tip: "Avoid spaces and special characters in names; plain letters and hyphens open cleanly in every program.",
      faq: [
        ["Is photo quality affected?", "No. Files are not re-encoded; contents stay the same and only the names change."],
        ["Which files does it work on?", "Any type of file, not only photos."],
        ["Can I preview the new names?", "Yes, the new names of the first five files are shown in advance."],
      ],
    },
    car: {
      hook: "IMG_4821 yerine tatil-001 olsun",
      slides: [
        ["Anlamsız adlardan kurtulun", "Kamera adları bir yıl sonra hiçbir şey ifade etmez. Ortak bir ad seçin."],
        ["Başlangıç numarası seçin", "Dosyalar tatil-001, tatil-002 diye sıralanır. İlk beş adı önceden görürsünüz."],
        ["Neden sıfırlı rakam?", "Bilgisayar harf sırasıyla dizer, 10 sayısı 2'den önce gelir. 001 yazmak bunu önler."],
        ["Görüntüye dokunulmaz", "Dosyalar yeniden kodlanmaz. Yalnızca adları değişir."],
        ["Her dosyada çalışır", "Fotoğraf olmak zorunda değil. Sonuç ZIP olarak iner."],
      ],
    },
  },
  // ── RAW ──────────────────────────────────────────────────────────────
  {
    slug: "raw-dosya-jpg-yapma-cr2-nef-arw-gomulu-onizleme",
    enSlug: "open-raw-files-as-jpg-what-you-really-get",
    tool: "raw-jpg-cevirme",
    accent: "sky",
    min: 4,
    tags: [["RAW", "JPG", "Fotoğrafçılık"], ["RAW", "JPG", "Photography"]],
    tr: {
      title: "RAW Dosyayı JPG Yapma: CR2, NEF, ARW Önizlemesi",
      description: "RAW dosyalarının içindeki gömülü JPG önizlemeyi çıkarmak: hangi markalar, neden gerçek bir dönüştürme değil, ne zaman yeterli olur?",
      excerpt: "Hızlıca bir müşteriye göstermek ya da paylaşmak istediğiniz RAW dosyasının içinde kameranın hazırladığı bir JPG var. Onu çıkarmak saniyeler sürer.",
      lead: "Canon, Nikon, Sony ve diğer kameraların RAW dosyalarının içinde kameranın hazırladığı bir JPG önizleme saklıdır. Bu araç o JPG'yi çıkarır. Yani RAW'ı yeniden işlemez; hızlı gösterim ve paylaşım için pratik bir yoldur.",
      pre: [
        ["Dürüst fark", "Gerçek bir RAW işleme pozlamayı, rengi ve gürültüyü yeniden hesaplar; bunun için Lightroom gibi bir program gerekir. Burada ise kameranın kendi hazırladığı hazır JPG çıkarılır. Genellikle tam boyutta ve kullanıma hazırdır ama RAW'ın düzeltme esnekliğini taşımaz."],
        ["Hangi uzantılar?", "CR2, CR3, NEF, ARW, DNG, ORF, RW2, RAF gibi gömülü JPG içeren çoğu RAW. Bazı dosyalarda önizleme küçük olabilir; bu durumda boyutu sınırlı çıkar."],
      ],
      stepsTitle: "Adım adım",
      steps: [
        ["RAW dosyalarını ekleyin", "CR2, NEF, ARW, DNG gibi dosyaları bırakın."],
        ["Çıkarın", "«JPG'ye çevir» düğmesine basın; gömülü JPG çıkarılır."],
        ["İndirin", "Pro ile birden çok dosya ZIP olarak iner."],
      ],
      cta: ["RAW JPG Çevirme", "RAW dosyasındaki gömülü JPG önizlemeyi çıkarır. İşlem cihazınızda yapılır."],
      post: [
        ["Ne zaman yeter?", "Müşteriye hızlı önizleme göndermek, sosyal medyada paylaşmak ya da hangi karenin seçileceğine bakmak için fazlasıyla yeterlidir. Baskı ya da ciddi renk düzeltmesi için RAW işleyen bir programa geçin."],
      ],
      tip: "RAW dosyalarını silmeyin. Çıkardığınız JPG önizleme, ileride daha iyi işlemek isterseniz yerine geçmez.",
      faq: [
        ["RAW dosyası gerçekten dönüştürülüyor mu?", "Hayır; kameranın dosyaya gömdüğü JPG önizleme çıkarılır. Bu genellikle tam boy ve kullanıma hazırdır ama RAW'ın esnekliğini taşımaz."],
        ["Hangi markalar desteklenir?", "Gömülü JPG içeren çoğu RAW (CR2, CR3, NEF, ARW, DNG, ORF, RW2, RAF…). Bazı dosyalarda önizleme küçük olabilir."],
        ["Birden çok dosya ücretsiz mi?", "Tek dosya ücretsizdir; birden çok dosyayı tek seferde işlemek Pro'ya aittir."],
      ],
    },
    en: {
      title: "RAW to JPG: What the Embedded Preview Really Is",
      description: "RAW files from Canon, Nikon, Sony and others hold a JPG preview made by the camera. Learn what extracting it gives you and when you need real RAW processing.",
      excerpt: "It is not a real conversion, and that is fine for sharing and culling. Knowing the difference stops surprises.",
      lead: "Most RAW files contain a ready-made JPG the camera prepared for its own screen. This tool pulls that picture out. It does not process the RAW data again, which makes it a quick way to show or share shots without opening a heavy program.",
      pre: [
        ["The honest difference", "Real RAW processing recalculates exposure, colour and noise, and that needs software such as Lightroom. Here you simply get the camera's own JPG, usually full size and ready to use, but without the editing latitude of the RAW."],
        ["Which files", "CR2, CR3, NEF, ARW, DNG, ORF, RW2, RAF and most others that carry an embedded JPG. On some files the preview is small, and then the output is limited in size."],
      ],
      stepsTitle: "Extracting the preview",
      steps: [
        ["Add RAW files", "Drop CR2, NEF, ARW, DNG or similar files."],
        ["Extract", "Press «Convert to JPG»; the embedded JPG is pulled out."],
        ["Download", "With Pro, many files download as one ZIP."],
      ],
      cta: ["RAW to JPG", "Extracts the embedded JPG preview from RAW files, on your own device."],
      post: [
        ["When it is enough", "For sending a quick preview to a client, posting online or deciding which frames to keep, it is more than enough. For print or serious colour work, use a program that processes RAW."],
      ],
      tip: "Do not delete your RAW files. The extracted preview cannot replace them if you later want to edit more carefully.",
      faq: [
        ["Is the RAW file really converted?", "No; the JPG preview the camera embedded is extracted. It is usually full size and ready to use but lacks RAW flexibility."],
        ["Which brands are supported?", "Most RAW files with an embedded JPG (CR2, CR3, NEF, ARW, DNG, ORF, RW2, RAF…). Some previews are small."],
        ["Are many files free?", "A single file is free; processing many in one go is a Pro feature."],
      ],
    },
    car: {
      hook: "RAW dosyasının içinde hazır bir JPG var",
      slides: [
        ["Kamera bir JPG saklar", "Canon, Nikon, Sony gibi kameraların RAW dosyalarında hazır önizleme bulunur."],
        ["Araç onu çıkarır", "RAW'ı yeniden işlemez. Gömülü JPG'yi dışarı alır. Birkaç saniyede biter."],
        ["Dürüst fark", "Pozlama ve renk düzeltmesi için RAW işleyen program gerekir. Önizleme o esnekliği taşımaz."],
        ["Ne zaman yeter?", "Hızlı önizleme, paylaşım ve kare seçimi için. Baskı ve ciddi düzeltme için değil."],
        ["RAW'ı silmeyin", "Çıkarılan JPG yerine geçmez. Asıl dosyayı saklayın."],
      ],
    },
  },
];
