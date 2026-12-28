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
      slug: "bilgisayarda-ekran-kaydi-alma-sesli",
      date: "2026-12-28",
      updated: "2026-12-28",
      readMinutes: 4,
      tags: { tr: ["Ekran Kaydı", "Bilgisayar", "Video"], en: ["Screen Recording", "Computer", "Video"] },
      accent: "rose",
      tool: "/tools/ekran-kaydi",
    },
    {
      title: "Bilgisayarda Ekran Kaydı Alma: Sesli ve Programsız",
      description:
        "Bilgisayarda program kurmadan ekran kaydı nasıl alınır? Mikrofon ve bilgisayar sesi, tek pencere seçimi, telefonda kayıt ve sessiz çıkan kaydın çözümü.",
      excerpt:
        "Tarayıcıdan ekranı, tek pencereyi ya da sekmeyi kaydedin. Sesin kayda girmesi için paylaşım ekranındaki seçeneğe dikkat edin.",
      blocks: [
        { t: "lead", x: "Bilgisayarda ekran kaydı almak için program kurmanız gerekmez. Ekran Kaydı aracını Chrome, Edge ya da Firefox'ta açın, mikrofonu seçin, Kaydı Başlat'a basın ve kaydedilecek ekranı gösterin. Bitince MP4 dosyasını indirirsiniz." },
        { t: "h2", x: "Adım adım ekran kaydı" },
        { t: "steps", items: [
          { title: "Mikrofonu seçin", x: "Anlatım yapacaksanız «Mikrofon açık» kalsın. Yalnızca görüntü gerekiyorsa kapatın." },
          { title: "Kaydı Başlat'a basın", x: "Tarayıcı neyi paylaşacağınızı sorar: bütün ekran, tek pencere ya da tek sekme. Bildirimleriniz görünmesin istiyorsanız tek pencere ya da sekme seçin." },
          { title: "Gerekirse duraklatın", x: "Hazırlık yaparken Duraklat'a, sonra Devam et'e basın. Araya boş bölüm girmez." },
          { title: "Kaydı Bitir'e basın", x: "Kayıt cihazınızda MP4'e çevrilir. İzleyip indirin." },
        ] },
        { t: "cta", title: "Ekran Kaydı Al", x: "Ekranınızı mikrofonla birlikte kaydedin. Program yok, kayıt cihazınızda kalır.", btn: "Aracı aç", tool: "/tools/ekran-kaydi" },
        { t: "h2", x: "Bilgisayarın sesi neden kayda girmiyor?" },
        { t: "p", x: "Mikrofon sesi ile bilgisayarın kendi sesi ayrı şeylerdir. Bir videonun ya da toplantının sesini de almak için paylaşım penceresindeki ses paylaşma seçeneğini açmanız gerekir. Bu seçenek her tarayıcıda ve her seçimde çıkmaz; görünmüyorsa bütün ekran yerine tek sekme seçmeyi deneyin." },
        { t: "tip", x: "Uzun kayda başlamadan önce on saniyelik bir deneme yapın ve sesin geldiğini dinleyin." },
        { t: "h2", x: "Telefonda ekran kaydı" },
        { t: "p", x: "Telefon tarayıcıları web sitelerinin ekranı kaydetmesine izin vermez. iPhone'da Denetim Merkezi'ndeki, Android'de hızlı ayarlardaki ekran kaydı düğmesini kullanın. Çıkan videoyu kesmek ya da küçültmek için dosyayı buradaki video araçlarında açabilirsiniz." },
        { t: "h2", x: "Kayıt bitince" },
        { t: "ul", items: [
          "Baştaki ve sondaki boşlukları Video Kes ile atın.",
          "E-postaya sığmıyorsa Video Sıkıştır ile küçültün.",
          "Birkaç kaydı Video Birleştir ile tek dosya yapın.",
        ] },
        { t: "tip", x: "Toplantı ya da görüşme kaydedecekseniz önce katılımcılardan izin alın." },
      ],
      faq: [
        { q: "Program kurmadan ekran kaydı alınır mı?", a: "Evet. Bilgisayarda Chrome, Edge ya da Firefox yeterlidir. Kayıt tarayıcıda yapılır ve MP4 olarak iner." },
        { q: "En fazla ne kadar kayıt yapabilirim?", a: "Bilgisayarda tek kayıt en fazla 60 dakikadır. Belleği az bilgisayarlarda sınır 15 dakikaya iner; aracın ekranında sizin sınırınız yazar." },
        { q: "Kaydım bir yere yükleniyor mu?", a: "Hayır. Görüntü ve ses cihazınızda işlenir, sunucuya gönderilmez." },
        { q: "Windows'un kendi ekran kaydı yok mu?", a: "Var. Windows 11'de Ekran Alıntısı Aracı ve Windows + G ile açılan Xbox Game Bar kayıt yapabilir. Tarayıcı yöntemi, bunlar kapalıysa ya da başka bir bilgisayardaysanız işe yarar." },
      ],
    },
    {
      title: "How to Record Your Computer Screen With Sound, No Install",
      description:
        "Record your computer screen without installing anything: microphone and system sound, a single window or tab, phones, and fixing a silent recording.",
      excerpt:
        "Record the whole screen, one window or one tab from your browser. To capture sound, watch the option in the sharing dialog.",
      blocks: [
        { t: "lead", x: "You do not need to install a program to record your computer screen. Open the Screen Recorder in Chrome, Edge or Firefox, choose the microphone, press Start Recording and pick what to share. When you stop, you download an MP4." },
        { t: "h2", x: "Step by step" },
        { t: "steps", items: [
          { title: "Choose the microphone", x: "Keep the microphone on if you will narrate. Turn it off if you only need the picture." },
          { title: "Press Start Recording", x: "The browser asks what to share: the whole screen, one window or one tab. Pick a window or tab if you do not want notifications in the video." },
          { title: "Pause when needed", x: "Press Pause while you prepare something, then Resume. No empty stretch is added." },
          { title: "Press Stop Recording", x: "The recording is turned into MP4 on your device. Watch it and download it." },
        ] },
        { t: "cta", title: "Screen Recorder", x: "Record your screen with your microphone. No install, and the recording stays on your device.", btn: "Open the tool", tool: "/tools/ekran-kaydi" },
        { t: "h2", x: "Why is the computer sound missing?" },
        { t: "p", x: "Your microphone and the sound the computer plays are separate. To capture a video or a call, turn on the share audio option in the browser's sharing dialog. Not every browser offers it for every choice; if you do not see it, try sharing one tab instead of the whole screen." },
        { t: "tip", x: "Before a long recording, make a ten second test and listen to it." },
        { t: "h2", x: "Recording a phone screen" },
        { t: "p", x: "Phone browsers do not let websites record the screen. Use the screen recording button in Control Center on iPhone or in quick settings on Android. You can then trim or shrink that video with the tools here." },
        { t: "h2", x: "After recording" },
        { t: "ul", items: [
          "Cut the empty start and end with Trim Video.",
          "Shrink it with Compress Video if it is too big for email.",
          "Join several recordings with Merge Videos.",
        ] },
        { t: "tip", x: "If you record a meeting or a call, ask the other people for permission first." },
      ],
      faq: [
        { q: "Can I record my screen without installing software?", a: "Yes. On a computer, Chrome, Edge or Firefox is enough. The recording is made in the browser and downloads as MP4." },
        { q: "How long can I record?", a: "Up to 60 minutes per recording on a computer. On computers with little memory the limit drops to 15 minutes; the tool shows your limit." },
        { q: "Is my recording uploaded?", a: "No. Picture and sound are processed on your device and are not sent to a server." },
      ],
    },
  ),

  post(
    {
      slug: "video-birlestirme-nasil-yapilir-programsiz",
      date: "2026-12-28",
      updated: "2026-12-28",
      readMinutes: 4,
      tags: { tr: ["Video Birleştirme", "Video", "MP4"], en: ["Merge Videos", "Video", "MP4"] },
      accent: "emerald",
      tool: "/tools/video-birlestirme",
    },
    {
      title: "Video Birleştirme Nasıl Yapılır? Programsız Anlatım",
      description:
        "İki ya da daha çok videoyu program kurmadan tek video yapın. Sıralama, dikey ve yatay videoları birleştirme, siyah kenar sorunu ve boyut küçültme.",
      excerpt:
        "Videoları ekleyin, sıraya koyun, birleştirin. Çıktının ölçüsünü ilk video belirler; siyah kenar istemiyorsanız ekranı doldurun.",
      blocks: [
        { t: "lead", x: "Videoları birleştirmek için Video Birleştir aracına en az iki video ekleyin, oklarla sıraya koyun ve Videoları Birleştir'e basın. Tek bir MP4 iner. İşlem tarayıcınızda yapılır; videolar sunucuya yüklenmez ve üzerine filigran eklenmez." },
        { t: "h2", x: "Adım adım" },
        { t: "steps", items: [
          { title: "Videoları ekleyin", x: "Bilgisayarda en fazla 20, telefonda en fazla 10 dosya seçebilirsiniz." },
          { title: "Sırayı kontrol edin", x: "Çıktının ölçüsünü ilk video belirler. Hangi video doğru yöndeyse onu başa almak işinizi kolaylaştırır." },
          { title: "Birleştirin", x: "Videoları Birleştir'e basın ve sonucu baştan sona izleyip indirin." },
        ] },
        { t: "cta", title: "Video Birleştir", x: "Videolarınızı sıraya koyup tek MP4 yapın. Programsız, yüklemeden.", btn: "Aracı aç", tool: "/tools/video-birlestirme" },
        { t: "h2", x: "Dikey ve yatay videolar birlikteyse" },
        { t: "p", x: "Ölçüler farklıysa araç iki seçenek gösterir. «Tamamı görünsün» seçilirse görüntü kesilmez ama kenarlarda siyah boşluk kalır. «Ekranı doldur» seçilirse boşluk kalmaz ama kenarlar kesilir. Yüz ya da yazı kenara yakınsa ilkini seçin." },
        { t: "h2", x: "Birleştirmeden önce" },
        { t: "ul", items: [
          "Gereksiz bölümleri önce Video Kes ile atın; dosya küçülür ve işlem hızlanır.",
          "Yan duran videoyu Video Döndür ile düzeltin.",
          "İki videoyu arka arkaya değil aynı anda göstermek istiyorsanız Videoları Yan Yana Koy aracını kullanın.",
        ] },
        { t: "h2", x: "Birleşen video çok büyükse" },
        { t: "p", x: "Uzun videolar WhatsApp'a ya da e-postaya sığmayabilir. Çıkan dosyayı Video Sıkıştır ile hedef boyuta indirin." },
      ],
      faq: [
        { q: "Telefonda video birleştirebilir miyim?", a: "Evet. Araç telefonun tarayıcısında da çalışır. Telefonda en fazla 10 video ve toplam 8 dakikalık çıktı yapılabilir; daha uzun işler için bilgisayar kullanın." },
        { q: "Birleşen video ne kadar uzun olabilir?", a: "Bilgisayarda en fazla 30 dakika, telefonda ve belleği az cihazlarda en fazla 8 dakika." },
        { q: "Videoların üzerine filigran ekleniyor mu?", a: "Hayır, birleştirilen videoya site filigranı eklenmez." },
        { q: "Sadece sesleri birleştirebilir miyim?", a: "Evet. MP3 ve diğer ses dosyaları için Ses Birleştir aracını kullanın." },
      ],
    },
    {
      title: "How to Merge Videos Into One Without Software",
      description:
        "Join two or more videos into one file without installing anything. Order, mixing vertical and horizontal clips, black bars and reducing the size.",
      excerpt:
        "Add the clips, put them in order and merge. The first video sets the size; fill the screen if you do not want black bars.",
      blocks: [
        { t: "lead", x: "To merge videos, add at least two clips to the Merge Videos tool, set the order with the arrows and press Merge Videos. You get a single MP4. It runs in your browser, so the clips are not uploaded, and no watermark is added." },
        { t: "h2", x: "Step by step" },
        { t: "steps", items: [
          { title: "Add the videos", x: "You can pick up to 20 files on a computer and up to 10 on a phone." },
          { title: "Check the order", x: "The first video sets the output size, so start with a clip that has the orientation you want." },
          { title: "Merge", x: "Press Merge Videos, watch the result and download it." },
        ] },
        { t: "cta", title: "Merge Videos", x: "Put your clips in order and make one MP4. No install, no upload.", btn: "Open the tool", tool: "/tools/video-birlestirme" },
        { t: "h2", x: "Mixing vertical and horizontal clips" },
        { t: "p", x: "When sizes differ the tool offers two choices. Show everything keeps the whole picture but leaves black gaps. Fill the screen removes the gaps but cuts the edges. Choose the first if a face or text is close to the edge." },
        { t: "h2", x: "Before you merge" },
        { t: "ul", items: [
          "Cut the parts you do not need with Trim Video first.",
          "Fix a sideways clip with Rotate Video.",
          "To show two clips at the same time instead of one after the other, use the side by side tool.",
        ] },
        { t: "h2", x: "If the result is too big" },
        { t: "p", x: "Long videos may not fit in email or a messaging app. Bring the file down to a target size with Compress Video." },
      ],
      faq: [
        { q: "Can I merge videos on a phone?", a: "Yes, it works in a phone browser with up to 10 clips and up to 8 minutes of output. Use a computer for longer work." },
        { q: "How long can the merged video be?", a: "Up to 30 minutes on a computer, and up to 8 minutes on phones and devices with little memory." },
        { q: "Is there a watermark?", a: "No, the merged video carries no site watermark." },
      ],
    },
  ),

  post(
    {
      slug: "iphone-android-zil-sesi-yapma",
      date: "2026-12-28",
      updated: "2026-12-28",
      readMinutes: 5,
      tags: { tr: ["Zil Sesi", "iPhone", "Android"], en: ["Ringtone", "iPhone", "Android"] },
      accent: "amber",
      tool: "/tools/zil-sesi-yapma",
    },
    {
      title: "iPhone ve Android'de Zil Sesi Yapma: Şarkıdan Zil Sesi",
      description:
        "Şarkının istediğiniz bölümünü zil sesi yapın. iPhone'da iOS 26 ile bilgisayarsız ekleme, eski iPhone'lar için M4R ve Android'de MP3 zil sesi ayarlama.",
      excerpt:
        "Şarkının 30 saniyeden kısa bölümünü seçin. iOS 26 yüklü iPhone'da ve Android'de bilgisayar gerekmez.",
      blocks: [
        { t: "lead", x: "Zil sesi yapmak için şarkının 30 saniyeden kısa bir bölümünü kesip telefona uygun biçimde kaydetmeniz yeterli. Android için MP3 seçin. iPhone'da iOS 26 ya da sonrası varsa yine MP3 işinizi görür; daha eski iPhone'larda M4R gerekir." },
        { t: "h2", x: "Şarkıdan zil sesi hazırlayın" },
        { t: "steps", items: [
          { title: "Şarkıyı ekleyin", x: "Zil Sesi Yap aracını açıp ses dosyanızı seçin. Bir videoyu da ekleyebilirsiniz; araç sesini kullanır." },
          { title: "Bölümü seçin", x: "Tutamakları nakaratın başına ve sonuna getirin. En fazla 30 saniye olabilir; iPhone için 29 saniye seçmek güvenlidir." },
          { title: "Telefonu seçin", x: "Android ve iOS 26 yüklü iPhone için «Android (MP3)», eski iPhone için «iPhone (M4R)» seçin." },
          { title: "İndirin", x: "Zil Sesi Yap'a basın, dinleyin ve dosyayı telefona kaydedin." },
        ] },
        { t: "cta", title: "Zil Sesi Yap", x: "Şarkınızın sevdiğiniz bölümünden zil sesi yapın. Dosya cihazınızdan çıkmaz.", btn: "Aracı aç", tool: "/tools/zil-sesi-yapma" },
        { t: "h2", x: "iPhone'a ekleme: iOS 26 ve sonrası" },
        { t: "ol", items: [
          "Dosyalar uygulamasında MP3'e dokunun.",
          "Paylaş düğmesine basın.",
          "Daha fazla seçeneğinin altındaki «Zil Sesi Olarak Kullan» komutunu seçin.",
          "Zil sesi, Ayarlar'da Ses ve Dokunuş bölümündeki Zil Sesi listesine eklenir.",
        ] },
        { t: "p", x: "Komutun adı iPhone'unuzun diline ve sürümüne göre biraz değişebilir. Hiç görünmüyorsa dosyanın 30 saniyeden kısa olduğunu kontrol edin." },
        { t: "h2", x: "Eski iPhone'a ekleme" },
        { t: "p", x: "M4R dosyasını bilgisayara indirin ve telefonu kabloyla bağlayın. Mac'te Finder'ı, Windows'ta Apple Aygıtları uygulamasını açıp dosyayı telefona sürükleyin. Bilgisayarınız yoksa telefondaki GarageBand uygulaması da zil sesi ekleyebilir." },
        { t: "h2", x: "Android'de ayarlama" },
        { t: "p", x: "Ayarlar'da Ses bölümündeki Telefon zil sesi satırını açın ve listeye MP3 dosyanızı ekleyin. Menü adları markaya göre değişir." },
        { t: "tip", x: "Yalnızca kullanma hakkınız olan müzikleri kullanın. Apple Music gibi abonelik uygulamalarından indirilen şarkılar korumalıdır ve zil sesi yapılamaz." },
      ],
      faq: [
        { q: "Bilgisayarsız iPhone zil sesi yapılır mı?", a: "Evet. iOS 26 ve sonrasında 30 saniyeden kısa bir MP3 ya da M4A dosyası Dosyalar uygulamasının paylaş menüsünden zil sesi yapılabilir. Eski sürümlerde GarageBand kullanılabilir." },
        { q: "Zil sesi en fazla kaç saniye olabilir?", a: "Araç en fazla 30 saniyelik zil sesi hazırlar. iPhone 30 saniyeden kısa dosya istediği için 29 saniye seçmek güvenlidir." },
        { q: "M4R nedir?", a: "iPhone'un zil sesi için kullandığı ses dosyası biçimidir. Android telefonlar MP3 kullanır." },
        { q: "WhatsApp ses kaydından zil sesi olur mu?", a: "Evet. Sesi telefona kaydedip araçta açın. Açılmazsa önce WhatsApp Sesini MP3 Yap aracıyla çevirin." },
      ],
    },
    {
      title: "How to Make a Ringtone for iPhone and Android From a Song",
      description:
        "Turn part of a song into a ringtone. Add it on iPhone without a computer in iOS 26, use M4R on older iPhones, and set an MP3 ringtone on Android.",
      excerpt:
        "Pick a part shorter than 30 seconds. On Android and on iPhones with iOS 26 you do not need a computer.",
      blocks: [
        { t: "lead", x: "To make a ringtone, cut a part of a song shorter than 30 seconds and save it in the right format. Choose MP3 for Android. MP3 also works on iPhones with iOS 26 or later; older iPhones need M4R." },
        { t: "h2", x: "Make the ringtone" },
        { t: "steps", items: [
          { title: "Add the song", x: "Open the Ringtone Maker and pick your audio file. You can also add a video; the tool uses its sound." },
          { title: "Choose the part", x: "Drag the handles to the start and end of the chorus. The limit is 30 seconds; 29 is a safe choice for iPhone." },
          { title: "Choose the phone", x: "Pick Android (MP3) for Android and for iPhones with iOS 26, or iPhone (M4R) for older iPhones." },
          { title: "Download", x: "Press Make Ringtone, listen, and save the file to your phone." },
        ] },
        { t: "cta", title: "Ringtone Maker", x: "Make a ringtone from your favourite part of a song. The file never leaves your device.", btn: "Open the tool", tool: "/tools/zil-sesi-yapma" },
        { t: "h2", x: "Add it to an iPhone with iOS 26 or later" },
        { t: "ol", items: [
          "Tap the MP3 in the Files app.",
          "Tap the share button.",
          "Tap More, then Use as Ringtone.",
          "The sound appears in Settings, under Sounds & Haptics, Ringtone.",
        ] },
        { t: "p", x: "If the command does not appear, check that the file is shorter than 30 seconds." },
        { t: "h2", x: "Older iPhones" },
        { t: "p", x: "Download the M4R to a computer and connect the phone with a cable. Open Finder on a Mac or the Apple Devices app on Windows and drag the file to the phone. Without a computer, GarageBand on the phone can also add a ringtone." },
        { t: "h2", x: "Set it on Android" },
        { t: "p", x: "Open the phone ringtone entry in the Sound section of Settings and add your MP3 to the list. Menu names differ by brand." },
        { t: "tip", x: "Use only music you have the right to use. Songs downloaded in subscription apps such as Apple Music are protected and cannot become ringtones." },
      ],
      faq: [
        { q: "Can I add an iPhone ringtone without a computer?", a: "Yes. From iOS 26, an MP3 or M4A shorter than 30 seconds can be set from the share menu in the Files app. On older versions you can use GarageBand." },
        { q: "How long can a ringtone be?", a: "The tool makes ringtones up to 30 seconds. iPhone wants a file under 30 seconds, so 29 is safe." },
        { q: "What is M4R?", a: "It is the audio format iPhone uses for ringtones. Android phones use MP3." },
      ],
    },
  ),

  post(
    {
      slug: "ses-kaydini-yaziya-cevirme-ucretsiz",
      date: "2026-12-28",
      updated: "2026-12-28",
      readMinutes: 5,
      tags: { tr: ["Ses Yazıya Çevirme", "Transkript", "Altyazı"], en: ["Speech to Text", "Transcript", "Subtitles"] },
      accent: "violet",
      tool: "/tools/ses-yaziya-cevirme",
    },
    {
      title: "Ses Kaydını Yazıya Çevirme: Ders, Toplantı, WhatsApp",
      description:
        "Ses dosyasını ya da videoyu yazıya çevirin: ders, toplantı ve WhatsApp ses kaydı. Dil ve doğruluk seçimi, hataları azaltma, Word ve altyazı olarak indirme.",
      excerpt:
        "Kaydı ekleyin, dili seçin, metni Word ya da altyazı olarak indirin. Dosyanız cihazınızdan çıkmaz.",
      blocks: [
        { t: "lead", x: "Ses kaydını yazıya çevirmek için dosyayı Ses Yazıya Çevir aracına ekleyin, konuşma dilini seçin ve Yazıya Çevir'e basın. Metni kopyalayabilir; Word, TXT ya da altyazı dosyası olarak indirebilirsiniz. Çevirme cihazınızda yapılır, kaydınız hiçbir yere gönderilmez." },
        { t: "h2", x: "Adım adım" },
        { t: "steps", items: [
          { title: "Kaydı ekleyin", x: "Ses dosyası ya da video olabilir. Videoda önce sesi ayırmanız gerekmez." },
          { title: "Dili seçin", x: "Türkçe ya da İngilizce seçin. Otomatik de çalışır ama kısa ve gürültülü kayıtta dili elle seçmek daha iyi sonuç verir." },
          { title: "Doğruluğu seçin", x: "Türkçe için «Daha doğru» önerilir. «Hızlı» seçeneği çabuk biter ama Türkçede daha çok hata yapar." },
          { title: "Çevirin ve okuyun", x: "İlk kullanımda konuşma tanıma modeli bir kez indirilir (yaklaşık 80 ya da 245 MB). Bu yüzden ilk seferde Wi-Fi kullanın." },
        ] },
        { t: "cta", title: "Ses Yazıya Çevir", x: "Konuşmayı metne dökün, Word ya da altyazı olarak indirin. Dosyanız yüklenmez.", btn: "Aracı aç", tool: "/tools/ses-yaziya-cevirme" },
        { t: "h2", x: "WhatsApp ses kaydını yazıya çevirme" },
        { t: "p", x: "Sesli mesaja basılı tutun, Paylaş'ı seçip dosyayı telefona kaydedin. Sonra dosyayı araçta açın. Dosya açılmazsa önce WhatsApp Sesini MP3 Yap aracıyla MP3'e çevirin." },
        { t: "h2", x: "Hataları azaltmak için" },
        { t: "ul", items: [
          "Telefonu konuşana yakın koyun; uzak kayıtta hata artar.",
          "Uğultu ya da fan sesi varsa önce Gürültü Azalt aracını deneyin.",
          "Uzun kaydın yalnızca bir bölümü gerekiyorsa önce Ses Kes ile ayırın.",
          "Özel adları, sayıları ve tarihleri metinde mutlaka kontrol edin.",
        ] },
        { t: "h2", x: "Metinden altyazı yapma" },
        { t: "p", x: "Sonucu SRT olarak indirip Videoya Altyazı Ekle aracında videonuza gömebilirsiniz. Önce metindeki hataları düzeltin; videoya gömülen yazı sonradan değiştirilemez." },
        { t: "tip", x: "Başkalarının konuşmasını kaydetmeden önce izin alın. Resmî bir işte kullanacaksanız metni kayıtla karşılaştırın; otomatik çeviri tutanak yerine geçmez." },
      ],
      faq: [
        { q: "Ses kaydını ücretsiz yazıya çevirebilir miyim?", a: "Evet, araç ücretsiz kullanılabilir. Dosya boyutu sınırı üyeliğinize göre değişir ve araç ekranında yazar." },
        { q: "Türkçede ne kadar doğru?", a: "Temiz ve yakın kayıtta kelimelerin çoğunu doğru yazar. Özel adlarda, yabancı sözcüklerde ve üst üste konuşmalarda hata yapar." },
        { q: "Kimin konuştuğunu ayırıyor mu?", a: "Hayır. Metni zaman bilgisiyle verir ama konuşmacıları ayırmaz." },
        { q: "Dosyam sunucuya gidiyor mu?", a: "Hayır. İnen yalnızca konuşma tanıma modelidir; ses ya da video dosyanız cihazınızda işlenir." },
      ],
    },
    {
      title: "How to Transcribe a Voice Recording to Text for Free",
      description:
        "Turn a lecture, a meeting or a WhatsApp voice message into text. Choosing language and accuracy, fewer mistakes, and saving as Word or subtitles.",
      excerpt:
        "Add the recording, pick the language and download the text as Word or subtitles. Your file stays on your device.",
      blocks: [
        { t: "lead", x: "To turn a recording into text, add it to the Speech to Text tool, pick the spoken language and press Transcribe. Copy the text or download it as Word, TXT or a subtitle file. It runs on your device and your recording is not sent anywhere." },
        { t: "h2", x: "Step by step" },
        { t: "steps", items: [
          { title: "Add the recording", x: "It can be an audio file or a video. You do not need to extract the sound first." },
          { title: "Pick the language", x: "Choose Turkish or English. Automatic also works, but picking the language is better for short or noisy audio." },
          { title: "Pick the accuracy", x: "More accurate gives the better text. Fast finishes sooner but makes more mistakes." },
          { title: "Transcribe and read", x: "The speech model downloads once on first use (about 80 or 245 MB), so use Wi-Fi the first time." },
        ] },
        { t: "cta", title: "Speech to Text", x: "Turn speech into text and download it as Word or subtitles. Your file is not uploaded.", btn: "Open the tool", tool: "/tools/ses-yaziya-cevirme" },
        { t: "h2", x: "Transcribing a WhatsApp voice message" },
        { t: "p", x: "Long-press the voice message, choose Share and save the file, then open it in the tool. If it does not open, convert it with WhatsApp Audio to MP3 first." },
        { t: "h2", x: "How to get fewer mistakes" },
        { t: "ul", items: [
          "Keep the phone close to the speaker; distant recordings have more errors.",
          "If there is a hum or fan noise, try the noise reduction tool first.",
          "If you need only one part of a long recording, cut it out first.",
          "Always check names, numbers and dates in the text.",
        ] },
        { t: "h2", x: "Turning the text into subtitles" },
        { t: "p", x: "Download the result as SRT and burn it into your video with Add Subtitles to Video. Fix mistakes first, because burned-in text cannot be changed later." },
        { t: "tip", x: "Ask for permission before recording other people. For official use, compare the text with the recording." },
      ],
      faq: [
        { q: "Is it free?", a: "Yes, you can use the tool for free. The file size limit depends on your account and is shown in the tool." },
        { q: "Does it separate speakers?", a: "No. It gives the text with timestamps but does not tell speakers apart." },
        { q: "Is my file uploaded?", a: "No. Only the speech model is downloaded; your audio or video is processed on your device." },
      ],
    },
  ),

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

  post(
    {
      slug: "e-devletten-indirilen-pdf-nerede-acilmiyor",
      date: "2026-12-28",
      updated: "2026-12-28",
      readMinutes: 5,
      tags: { tr: ["e-Devlet", "PDF açma", "Telefon"], en: ["Open PDF", "Downloads", "Phone"] },
      accent: "sky",
      tool: "/tools/repair-pdf",
    },
    {
      title: "e-Devlet'ten İndirilen PDF Nerede, Neden Açılmıyor?",
      description:
        "e-Devlet'ten indirdiğiniz dosya iPhone, Android ve bilgisayarda nereye iner? PDF açılmıyorsa ya da inmiyorsa sırayla ne yapılır?",
      excerpt:
        "Belgeyi indirdiniz ama bulamıyorsunuz ya da dokununca açılmıyor. Dosyanın yerini cihaz cihaz gösteriyor, açılmama sebeplerini sırayla eliyoruz.",
      blocks: [
        { t: "lead", x: "Kısa cevap: e-Devlet'ten indirilen PDF, Android'de Dosyalar uygulamasının «İndirilenler» bölümünde, iPhone'da Dosyalar uygulamasının «İndirilenler» klasöründe, bilgisayarda ise «İndirilenler» klasöründe durur. Dosya orada olduğu hâlde açılmıyorsa sorun çoğunlukla belgede değil, telefonun PDF'i yanlış uygulamayla açmaya çalışmasındadır." },
        { t: "h2", x: "İndirdiğim dosya nerede?" },
        { t: "h3", x: "Android telefon (Samsung, Xiaomi, Redmi ve diğerleri)" },
        { t: "p", x: "Dosyalar uygulamasını açıp «İndirilenler»e dokunun. Uygulamanın adı markaya göre değişir; Samsung'da «Dosyalarım» diye geçer. Listede göremiyorsanız uygulamanın arama kutusuna «pdf» yazın." },
        { t: "h3", x: "iPhone ve iPad" },
        { t: "p", x: "Dosyalar uygulamasını açın, «Göz At» bölümünden iCloud Drive içindeki «İndirilenler» klasörüne bakın. Orada yoksa «iPhone'umda» konumundaki «İndirilenler»i kontrol edin. PDF yalnızca ekranda açıldıysa henüz kaydedilmemiştir: paylaş düğmesine basıp «Dosyalar'a Kaydet»i seçin." },
        { t: "h3", x: "Bilgisayar" },
        { t: "p", x: "Tarayıcıda Ctrl + J tuşlarına basın (Mac'te Chrome için Command + Shift + J). Son inen dosyalar listelenir; oradan dosyanın bulunduğu klasörü açabilirsiniz." },
        { t: "h2", x: "e-Devlet PDF'i telefonda açılmıyorsa" },
        { t: "steps", items: [
          { title: "Dosyanın adına bakın", x: "Adın sonunda «.pdf» yazmalı. İnme yarıda kesildiyse dosyayı silip belgeyi yeniden indirin." },
          { title: "Başka bir uygulamayla açın", x: "Dosyalar uygulamasında PDF'e uzun basın, «Birlikte aç» ya da «Başka uygulamayla aç»ı seçin. Listeden Drive ya da bir PDF okuyucu seçin. Bazı telefonlarda PDF'ler kendiliğinden tarayıcıya gönderilir ve boş ekran görünür." },
          { title: "PDF okuyucu yoksa ekleyin", x: "Telefonunuzda PDF açan bir uygulama yoksa resmî uygulama mağazasından bir PDF okuyucu kurun." },
          { title: "e-Devlet uygulaması yerine tarayıcıyı deneyin", x: "Uygulama indirmiyorsa telefonun tarayıcısından turkiye.gov.tr adresine girip belgeyi oradan indirin. Tersi de işe yarayabilir." },
          { title: "Boş yer ve izinleri kontrol edin", x: "Depolama doluysa dosya inmez. Telefon ayarlarında uygulamanın dosya iznini de kontrol edin." },
        ] },
        { t: "tip", x: "PDF açmak için reklamda ya da bir internet sitesinde önünüze çıkan «PDF'inizi güncelleyin» uyarısına basmayın. Uygulama güncellemesini yalnızca telefonunuzun kendi uygulama mağazasından yapın." },
        { t: "h2", x: "Dosya hiçbir cihazda açılmıyorsa" },
        { t: "p", x: "Aynı PDF bilgisayarda da telefonda da açılmıyorsa dosya eksik inmiş olabilir. En doğru yol belgeyi e-Devlet'ten yeniden oluşturup indirmektir; barkodu sağlam kalır. Yeniden indirme şansınız yoksa PDF Onar aracını deneyebilirsiniz, ama her bozuk dosya kurtarılamaz." },
        { t: "cta", title: "PDF Onar", x: "Açılmayan PDF'i onarmayı deneyin. e-Devlet belgesinde önce yeniden indirmeyi deneyin.", btn: "Aracı aç", tool: "/tools/repair-pdf" },
        { t: "h2", x: "e-Devlet'ten belge indiremiyorum" },
        { t: "ul", items: [
          "Oturum süresi dolmuş olabilir: çıkış yapıp yeniden girin ve belgeyi tekrar oluşturun.",
          "Tarayıcı açılır pencereyi engellemiş olabilir: adres çubuğundaki uyarıya bakıp turkiye.gov.tr için izin verin.",
          "WhatsApp ya da Instagram içinden açılan sayfada indirme çalışmayabilir: adresi doğrudan Chrome'da ya da Safari'de açın.",
          "Hizmet geçici olarak kapalı olabilir: ekranda böyle bir uyarı varsa daha sonra yeniden deneyin.",
        ] },
        { t: "h2", x: "Açıldıktan sonra" },
        { t: "p", x: "Belgeyi bir kuruma göndereceksiniz diye ekran görüntüsü almayın; indirdiğiniz PDF'i olduğu gibi gönderin. Birden fazla belge isteniyorsa PDF Birleştir ile tek dosya yapabilirsiniz. Barkodun okunur kalması için e-Devlet sayfalarını kırpmayın ve yazdırıp yeniden taramayın." },
      ],
      faq: [
        { q: "e-Devlet'ten indirdiğim dosya nerede?", a: "Android'de Dosyalar (Samsung'da Dosyalarım) uygulamasının İndirilenler bölümünde, iPhone'da Dosyalar uygulamasının İndirilenler klasöründe, bilgisayarda İndirilenler klasöründedir." },
        { q: "e-Devlet PDF'i neden açılmıyor?", a: "En sık sebepler telefonun PDF'i uygun olmayan bir uygulamayla açması, telefonda PDF okuyucu bulunmaması ya da dosyanın eksik inmesidir. Önce başka bir uygulamayla açın, olmazsa belgeyi yeniden indirin." },
        { q: "Xiaomi ya da Redmi telefonda e-Devlet PDF'i açılmıyor, ne yapmalıyım?", a: "Dosyalar uygulamasında İndirilenler'e girin, PDF'e uzun basıp başka uygulamayla açmayı seçin ve Drive ya da bir PDF okuyucu işaretleyin. Olmazsa belgeyi telefonun tarayıcısından yeniden indirin." },
        { q: "iPhone'da e-Devlet belgesini nasıl kaydederim?", a: "Belge ekranda açıkken paylaş düğmesine basın, «Dosyalar'a Kaydet»i seçin ve bir klasör belirleyin. Sonra Dosyalar uygulamasından açabilirsiniz." },
        { q: "PDF Onar e-Devlet belgesini kurtarır mı?", a: "Bazı bozuk dosyalarda işe yarar ama garanti değildir. e-Devlet belgesinde en doğrusu belgeyi yeniden oluşturup indirmektir." },
      ],
    },
    {
      title: "Where Did My Downloaded PDF Go? Find and Open It",
      description:
        "Find a downloaded PDF on iPhone, Android, Windows or Mac, and fix a PDF that will not open on your phone. Short steps, in the right order.",
      excerpt:
        "You tapped download and nothing seemed to happen, or the file is there and will not open. Here is where to look and what to try.",
      blocks: [
        { t: "lead", x: "Short answer: look in the Downloads section of the Files app on Android, the Downloads folder of the Files app on iPhone, or the Downloads folder on a computer. If the PDF is there but will not open, the phone is often handing it to the wrong app." },
        { t: "h2", x: "Where the file is" },
        { t: "ul", items: [
          "Android: open Files (My Files on Samsung) and tap Downloads. If it is not listed, search for «pdf».",
          "iPhone and iPad: open Files, tap Browse, then check Downloads under iCloud Drive and under On My iPhone.",
          "Windows: press Ctrl + J in your browser to list recent downloads, or open the Downloads folder.",
          "Mac: open Downloads in Finder. In Chrome, Command + Shift + J lists recent downloads.",
        ] },
        { t: "p", x: "On an iPhone, a PDF that only opened on screen has not been saved yet. Tap the share button and choose Save to Files." },
        { t: "h2", x: "The PDF is there but will not open" },
        { t: "steps", items: [
          { title: "Check the name", x: "It should end in .pdf. If the download stopped halfway, delete the file and download it again." },
          { title: "Open it with another app", x: "Press and hold the file, choose Open with, and pick Drive or a PDF reader." },
          { title: "Try the browser directly", x: "Links opened inside a chat or social app sometimes cannot download. Open the page in Chrome or Safari instead." },
          { title: "Check free space", x: "A full phone cannot finish the download." },
        ] },
        { t: "tip", x: "Ignore web pages and ads that tell you to «update your PDF». Update apps only from your phone's own app store." },
        { t: "h2", x: "It fails on every device" },
        { t: "p", x: "Then the file itself is probably incomplete. Download it again from the source first. If the source is gone, a repair tool may recover the pages, though not every damaged file can be saved." },
        { t: "cta", title: "Repair PDF", x: "Try to recover a PDF that will not open. Download it again first if you can.", btn: "Open the tool", tool: "/tools/repair-pdf" },
      ],
      faq: [
        { q: "Where do downloaded PDFs go on an iPhone?", a: "To the Downloads folder in the Files app, under iCloud Drive or On My iPhone. A PDF that only opened on screen must be saved with Share, then Save to Files." },
        { q: "Why will a PDF not open on my Android phone?", a: "Usually no PDF reader is installed, the wrong app is trying to open it, or the download is incomplete. Press and hold the file, choose Open with and pick a PDF reader." },
        { q: "Can a damaged PDF be repaired?", a: "Sometimes. Download it again first; if that is not possible, try a repair tool. Recovery is not guaranteed." },
      ],
    },
  ),

  post(
    {
      slug: "e-devlete-pdf-belge-yukleme-yuklenmiyor",
      date: "2026-12-28",
      updated: "2026-12-28",
      readMinutes: 6,
      tags: { tr: ["e-Devlet", "Belge yükleme", "Resmî Evrak"], en: ["Upload", "Application", "File size"] },
      accent: "sky",
      tool: "/tools/e-basvuru-uyumluluk",
    },
    {
      title: "e-Devlet'e PDF Yükleme: Belge Yüklenmiyorsa Çözüm",
      description:
        "e-Devlet'e ya da başvuru ekranına belge PDF olarak nasıl yüklenir? Yüklenmiyor, kabul etmiyor, boyut büyük hatalarının sırayla çözümü.",
      excerpt:
        "Diploma, kimlik ya da dilekçeyi başvuru ekranına yüklemek istiyorsunuz ama ekran dosyayı almıyor. Belgeyi PDF yapmaktan hatayı çözmeye kadar adımlar.",
      blocks: [
        { t: "lead", x: "Belge yüklemede ekranın baktığı üç şey vardır: dosya türü (çoğunlukla PDF), dosya boyutu ve dosya sayısı. Yükleme olmuyorsa neredeyse her zaman bunlardan biri tutmuyordur. Önce ekranda yazan şartı okuyun, sonra dosyayı ona uydurun." },
        { t: "h2", x: "e-Devlet'e belge PDF olarak nasıl yüklenir?" },
        { t: "steps", items: [
          { title: "Şartı okuyun", x: "Yükleme düğmesinin yanında kabul edilen dosya türü ve en büyük boyut yazar. Bu değerler hizmete ve kuruma göre değişir." },
          { title: "Belgeyi PDF yapın", x: "Kâğıt belgeyi telefonla çekecekseniz Belge Tara aracı kenarları bulur ve PDF verir. Elinizde fotoğraf varsa Görselden PDF'e aracını kullanın." },
          { title: "Gerekiyorsa tek dosya yapın", x: "Ekran tek dosya alıyorsa sayfaları ya da belgeleri PDF Birleştir ile toplayın." },
          { title: "Boyutu kontrol edin", x: "Sınırı aşıyorsa PDF Sıkıştır'da hedef boyutu seçin ve sonucu açıp yazıların okunduğuna bakın." },
          { title: "Yükleyip önizleyin", x: "Dosyayı seçin, yükleme bitene kadar sayfayı kapatmayın. Ekranda önizleme varsa doğru belgenin yüklendiğini kontrol edin." },
        ] },
        { t: "cta", title: "E-başvuru PDF Uyumluluk Kontrolü", x: "Ekranda yazan sınırı girin; araç boyutu, sayfa sayısını ve A4'ü yüklemeden önce denetler.", btn: "Aracı aç", tool: "/tools/e-basvuru-uyumluluk" },
        { t: "h2", x: "Belge yüklenmiyor: hangi durumda ne yapılır?" },
        { t: "ul", items: [
          "«Dosya boyutu büyük»: taranmış ya da fotoğraftan yapılmış sayfaları sıkıştırın. e-Devlet'ten indirdiğiniz barkodlu sayfaları sıkıştırmayın; büyüklüğe yol açan genelde onlar değildir.",
          "«Dosya türü uygun değil»: JPG, HEIC ya da Word dosyası seçmiş olabilirsiniz. Dosyanın adını elle «.pdf» yapmak işe yaramaz; gerçekten PDF'e çevirin.",
          "Seç düğmesine basınca bir şey olmuyor: sayfayı WhatsApp gibi bir uygulamanın içinde değil, doğrudan Chrome'da ya da Safari'de açın.",
          "Yükleme yarıda kalıyor: bağlantıyı değiştirip (Wi-Fi ya da mobil veri) yeniden deneyin.",
          "Dosya parolalı: parolasını biliyorsanız PDF Şifre Kaldır ile açıp öyle yükleyin.",
          "Dosya adı sorun çıkarıyor: «diploma.pdf» gibi kısa, boşluksuz ve Türkçe karaktersiz bir ad deneyin.",
        ] },
        { t: "h2", x: "Lise ya da üniversite diploması PDF olarak nasıl yüklenir?" },
        { t: "p", x: "Önce diplomaya gerçekten gerek var mı bakın: birçok başvuruda e-Devlet'ten alınan mezun belgesi kabul edilir ve bu belge zaten PDF'tir. Hangisinin istendiği ilanda ya da kılavuzda yazar." },
        { t: "p", x: "Diplomanın kendisi isteniyorsa onu düz bir zemine koyun, gölge düşmeyen aydınlık bir yerde tam üstten çekin ve Belge Tara ile PDF yapın. Arka yüzünde yazı ya da onay varsa onu ikinci sayfa olarak ekleyin. Yazılar ve mühür okunur kalmalı." },
        { t: "h2", x: "Kimliğin ya da sürücü belgesinin iki yüzü isteniyorsa" },
        { t: "p", x: "Ekran «ön-arka tek dosya» istiyorsa iki yüzü ayrı ayrı yüklemeye çalışmayın. Kimlik Ön-Arka Tek Sayfa aracı iki yüzü tek A4 sayfaya koyar ve tek PDF verir." },
        { t: "tip", x: "Sıkıştırma ve uyumluluk düzeltmesi e-imzalı PDF'in imzasını bozabilir. Belge e-imzalıysa özgün hâlini yükleyin; büyük geliyorsa ilgili kuruma sorun." },
        { t: "h2", x: "Hepsi tamam ama yine olmuyorsa" },
        { t: "p", x: "Dosya türü, boyutu ve sayısı ekrandaki şarta uyuyorsa sorun sistemde olabilir. Hatanın ekran görüntüsünü alın, başvuru süresi dolmadan ilgili kurumun destek kanalına yazın. Son güne bırakmamak en iyi önlemdir." },
      ],
      faq: [
        { q: "e-Devlet'e PDF nasıl yüklenir?", a: "Yükleme ekranındaki dosya türü ve boyut şartını okuyun, belgenizi PDF yapın, sınırı aşıyorsa sıkıştırın ve seç düğmesiyle yükleyin. Şartlar hizmete göre değişir." },
        { q: "e-Devlet'e belge neden yüklenmiyor?", a: "Çoğunlukla dosya PDF değildir, boyutu sınırı aşıyordur ya da ekran tek dosya istiyordur. Bunlar tamamsa başka bir tarayıcı ve bağlantıyla deneyin." },
        { q: "e-Devlet en fazla kaç MB dosya kabul eder?", a: "Tek bir değer yoktur; sınır hizmete ve kuruma göre değişir. Yükleme ekranında yazan değeri esas alın." },
        { q: "Fotoğrafı PDF olarak nasıl yüklerim?", a: "Fotoğrafı Görselden PDF'e aracıyla çevirin. Belge fotoğrafıysa kenarları düzelten Belge Tara daha temiz sonuç verir." },
        { q: "Lise diplomasını PDF olarak nasıl yüklerim?", a: "Diplomayı aydınlık yerde tam üstten çekip Belge Tara ile PDF yapın, arka yüzünde yazı varsa ikinci sayfa olarak ekleyin. Başvuru mezun belgesini kabul ediyorsa e-Devlet'ten indirdiğiniz PDF'i kullanabilirsiniz." },
      ],
    },
    {
      title: "PDF Upload Not Working? Fix a Rejected File",
      description:
        "An application form refuses your PDF? Check the file type, size, file count, password and name in order, and fix each one before you upload again.",
      excerpt:
        "Forms rarely explain why they refuse a file. In practice it is almost always one of five things, and each takes a minute to fix.",
      blocks: [
        { t: "lead", x: "An upload form checks very little: the file type, the size and how many files you send. When it refuses a PDF, one of those usually does not match what the form asks for. Read the note beside the upload button first, then work down this list." },
        { t: "h2", x: "Five checks, in order" },
        { t: "ol", items: [
          "Type: a photo renamed to .pdf is still a photo. Convert it properly with the image to PDF tool.",
          "Size: if the file is over the limit shown, pick a target size in Compress PDF, then open the result and make sure the text is readable.",
          "Count: if the form takes a single file, combine your documents with Merge PDF.",
          "Password: a protected PDF is often refused. If you know the password, remove it first.",
          "Name: try a short name without spaces or accented letters, such as diploma.pdf.",
        ] },
        { t: "cta", title: "Filing PDF Compliance Check", x: "Enter the limits shown on the form and check size, page count and A4 before you upload.", btn: "Open the tool", tool: "/tools/e-basvuru-uyumluluk" },
        { t: "h2", x: "The button does nothing" },
        { t: "p", x: "This is usually the browser, not the file. Pages opened inside a chat or social app may not be allowed to pick files. Open the address directly in Chrome or Safari, and if the upload stalls, switch between Wi-Fi and mobile data." },
        { t: "h2", x: "Both sides of a card in one file" },
        { t: "p", x: "When a form wants the front and back of an ID or licence together, put both on one page instead of sending two files. The ID front and back tool gives you a single A4 PDF." },
        { t: "tip", x: "Compressing can break a digital signature. If your PDF is digitally signed, upload the original and ask the institution what to do if it is too large." },
        { t: "h2", x: "Still refused?" },
        { t: "p", x: "If the type, size and count all match, the fault may be on their side. Take a screenshot of the error and contact the institution before the deadline." },
      ],
      faq: [
        { q: "Why does a website reject my PDF?", a: "Most often the file is over the size limit, is not really a PDF, is password protected, or the form accepts only one file." },
        { q: "How do I make a PDF small enough to upload?", a: "Choose a target size in Compress PDF. Scanned pages shrink the most; check that the text is still readable." },
        { q: "Can I just rename a JPG to PDF?", a: "No. Renaming does not change the format. Convert the image to a PDF." },
      ],
    },
  ),

  post(
    {
      slug: "kimlik-surucu-belgesi-on-arka-tek-dosya-pdf",
      date: "2026-12-28",
      updated: "2026-12-28",
      readMinutes: 5,
      tags: { tr: ["Kimlik", "Sürücü belgesi", "Resmî Evrak"], en: ["ID card", "Driving licence", "Scan"] },
      accent: "teal",
      tool: "/tools/kimlik-karti-tek-sayfa",
    },
    {
      title: "Kimlik ve Ehliyet Ön Arka Tek Dosya PDF Nasıl Yapılır?",
      description:
        "Başvuru, sürücü belgesinin ya da kimliğin iki yüzünü tek dosya mı istiyor? Telefonla çekip tek PDF yapmanın adımları ve sık hatalar.",
      excerpt:
        "«Her iki yüzünü (ön-arka) tek dosya halinde yükleyiniz» diyen ekranlar iki ayrı fotoğrafı kabul etmez. İki yüzü tek sayfada toplamanın yolu burada.",
      blocks: [
        { t: "lead", x: "«Lütfen sürücü belgesinin her iki yüzünü (ön-arka) tek dosya halinde yükleyiniz» uyarısı, ön ve arka yüzün aynı PDF'in içinde olmasını ister. En kolay yolu iki yüzün fotoğrafını çekip tek A4 sayfaya yerleştirmektir. Tarayıcı ya da fotokopi makinesi gerekmez." },
        { t: "h2", x: "Ön ve arka yüz tek PDF nasıl yapılır?" },
        { t: "steps", items: [
          { title: "İki yüzü çekin", x: "Kartı koyu ve düz bir zemine koyun. Telefonu kartın tam üstünde tutun; flaş yerine gün ışığı kullanın, kartın üzerinde parlama olmasın." },
          { title: "Belge türünü seçin", x: "Kimlik Ön-Arka Tek Sayfa aracında kimlik kartı ya da ehliyeti seçin." },
          { title: "Fotoğrafları ekleyip kırpın", x: "Ön yüzü ve arka yüzü kendi kutusuna ekleyin. Açılan pencerede yalnızca kart kalacak şekilde kırpın." },
          { title: "PDF Oluştur'a basın", x: "İki yüz gerçek boyutunda tek A4 sayfaya yerleşir. Çıkan tek PDF'i başvuru ekranına yükleyin." },
        ] },
        { t: "cta", title: "Kimlik Ön–Arka Tek Sayfa", x: "Kimlik, ehliyet ve diğer kartların iki yüzünü tek A4 PDF yapın. Fotoğraflar cihazınızdan çıkmaz.", btn: "Aracı aç", tool: "/tools/kimlik-karti-tek-sayfa" },
        { t: "h2", x: "Hangi belgeler için kullanılır?" },
        { t: "ul", items: [
          "T.C. kimlik kartı ve sürücü belgesi: ikisi de aynı boydadır, ön ve arka yüz birlikte yerleşir.",
          "Özel güvenlik kimlik kartı, öğrenci ya da personel kartı: kredi kartı boyundaysa «Kredi kartı boyunda kart» seçeneğini kullanın.",
          "Araç ruhsatı ve evlilik cüzdanı: kenarları siz seçersiniz, belge o şekliyle yerleşir.",
          "Pasaport: arka yüz yoktur; yalnızca fotoğraflı bilgi sayfası konur.",
        ] },
        { t: "h2", x: "Elinizde iki ayrı PDF varsa" },
        { t: "p", x: "Ön ve arka yüzü daha önce ayrı PDF olarak taradıysanız PDF Birleştir ile iki sayfalı tek dosya yapabilirsiniz. Ekran tek sayfa istiyorsa bu yetmez; o zaman iki yüzü aynı sayfaya koyan aracı kullanın, araç PDF de kabul eder." },
        { t: "h2", x: "Sık yapılan hatalar" },
        { t: "ul", items: [
          "Kartı elde tutarak çekmek: parmak kenarı kapatır ve görüntü eğik çıkar.",
          "Parlama: hologramın üzerine ışık vurursa numara okunmaz. Kartı ya da kendinizi biraz çevirin.",
          "Kenarı kesmek: dört köşe de görünmeli.",
          "Fazla sıkıştırmak: dosya küçülür ama yazı okunmaz. Yüklemeden önce açıp yakınlaştırın.",
        ] },
        { t: "h2", x: "Kimliğinizi korumak için filigran" },
        { t: "p", x: "Kopyayı bir işletmeye ya da kişiye veriyorsanız üzerine «Yalnızca kira sözleşmesi için» gibi bir yazı ekleyebilirsiniz. Resmî başvurularda filigran sorun çıkarabilir; önce başvuru şartına bakın." },
        { t: "tip", x: "Kimlik görüntünüzü tanımadığınız sitelere yüklemeyin. Bu araç fotoğrafları kendi cihazınızda işler, internete göndermez." },
      ],
      faq: [
        { q: "Sürücü belgesinin ön ve arka yüzü tek dosya nasıl yapılır?", a: "İki yüzün fotoğrafını çekin, Kimlik Ön-Arka Tek Sayfa aracında ehliyeti seçip fotoğrafları ekleyin ve PDF Oluştur'a basın. İki yüz tek A4 sayfalık bir PDF olur." },
        { q: "Kimlik PDF nasıl yapılır?", a: "Kimliğin ön ve arka yüzünü telefonla çekip araca ekleyin, kartı kırpın ve PDF olarak indirin. Program kurmak gerekmez." },
        { q: "Özel güvenlik kimlik kartını PDF yapabilir miyim?", a: "Evet. Kart kredi kartı boyundaysa «Kredi kartı boyunda kart» seçeneğini, değilse «Başka belge»yi seçin ve iki yüzünü ekleyin." },
        { q: "Kimlik fotoğrafım sunucuya yüklenir mi?", a: "Hayır. Fotoğraflar tarayıcınızda işlenir ve cihazınızdan çıkmaz." },
        { q: "Dosya başvuru ekranına büyük gelirse ne yapmalıyım?", a: "PDF Sıkıştır'da ekranda yazan sınırın altında bir hedef boyut seçin, sonra yazıların okunduğunu kontrol edin." },
      ],
    },
    {
      title: "Scan Both Sides of an ID on One Page (Phone or PC)",
      description:
        "Put the front and back of an ID card or driving licence on one A4 page as a PDF, using phone photos. No scanner, and photos stay on your device.",
      excerpt:
        "Forms and landlords often want the front and back together. You do not need a copier: two phone photos are enough.",
      blocks: [
        { t: "lead", x: "To get both sides of an ID on one page, photograph the front and the back, drop them into the ID front and back tool and create the PDF. Both sides land on a single A4 page at real card size, which is what a photocopier would give you." },
        { t: "h2", x: "Step by step" },
        { t: "steps", items: [
          { title: "Take two photos", x: "Lay the card on a dark, flat surface and shoot from directly above in daylight. Avoid flash, because it bounces off the hologram." },
          { title: "Choose the document", x: "Pick ID card, driving licence or a credit-card size card such as a student or staff card." },
          { title: "Crop each side", x: "Add the front and the back, and crop so only the card is inside the box. If a photo is tilted, mark the four corners." },
          { title: "Create the PDF", x: "Preview the page, then download one PDF with both sides on it." },
        ] },
        { t: "cta", title: "ID Front and Back on One Page", x: "Two photos in, one A4 PDF out. Your ID photos never leave your device.", btn: "Open the tool", tool: "/tools/kimlik-karti-tek-sayfa" },
        { t: "h2", x: "Already have two scans?" },
        { t: "p", x: "You can add PDFs as well as photos, so scans of each side work too. If two pages in one file are acceptable, Merge PDF is quicker; if the form asks for a single page, use the ID tool." },
        { t: "h2", x: "Before you send it" },
        { t: "ul", items: [
          "Zoom in: the number, name and dates must be readable.",
          "All four corners should be visible.",
          "For private uses such as a rental, consider a watermark that names the purpose. Official offices may refuse one, so check first.",
          "Print at 100 percent if you need the card at its real size.",
        ] },
        { t: "tip", x: "Making a copy of your own ID for an application is normal, but rules on copying IDs differ by country. Send it only to someone who has a reason to ask." },
      ],
      faq: [
        { q: "How do I scan the front and back of an ID on one page?", a: "Photograph both sides, add them to the ID front and back tool, crop each one and create the PDF. Both sides are placed on one A4 page." },
        { q: "Can I do this on my phone?", a: "Yes. It works in the phone's browser and nothing needs to be installed." },
        { q: "Is my ID uploaded anywhere?", a: "No. The photos are processed in your browser and stay on your device." },
        { q: "Does it work for a driving licence?", a: "Yes. A licence is the same size as an ID card, so both sides fit in the same way." },
      ],
    },
  ),
];

/** Elle yazılmış Instagram slaytları (carouselCopy.mjs'e katılır). */
export const HAMLE_CAROUSELS = {
  "bilgisayarda-ekran-kaydi-alma-sesli": {
    hook: "Ekran kaydın sessiz mi çıkıyor?",
    slides: [
      ["Program gerekmez", "Ekran Kaydı aracını bilgisayarda Chrome, Edge ya da Firefox'ta aç."],
      ["Mikrofonu seç", "Anlatım yapacaksan mikrofon açık kalsın."],
      ["Bilgisayarın sesi ayrı", "Paylaşım penceresindeki ses paylaşma seçeneğini de aç."],
      ["Önce kısa deneme", "On saniye kaydet, sesi dinle, sonra uzun kayda başla."],
    ],
  },
  "video-birlestirme-nasil-yapilir-programsiz": {
    hook: "Parça parça videoları tek video mu yapacaksın?",
    slides: [
      ["Ekle ve sırala", "Video Birleştir aracına videoları ekle, oklarla sıraya koy."],
      ["İlk video önemli", "Çıktının ölçüsünü ilk video belirler."],
      ["Siyah kenar mı çıktı?", "«Ekranı doldur» seç. Kenarlar biraz kesilir, boşluk kalmaz."],
      ["Yüklenmez", "İşlem tarayıcında yapılır, filigran eklenmez."],
    ],
  },
  "iphone-android-zil-sesi-yapma": {
    hook: "Sevdiğin şarkıyı zil sesi mi yapacaksın?",
    slides: [
      ["30 saniyeden kısa", "Nakaratı seç. iPhone için 29 saniye güvenlidir."],
      ["Android: MP3", "İndir, ses ayarlarından telefon zil sesi olarak seç."],
      ["iOS 26 ve sonrası", "MP3'ü Dosyalar'da aç, paylaş menüsünden zil sesi yap. Bilgisayar gerekmez."],
      ["Eski iPhone: M4R", "Bilgisayardan Finder ya da Apple Aygıtları ile ekle."],
    ],
  },
  "ses-kaydini-yaziya-cevirme-ucretsiz": {
    hook: "Ders kaydını elle mi yazıyorsun?",
    slides: [
      ["Kaydı ekle", "Ses ya da video olabilir. Dosyan cihazından çıkmaz."],
      ["Dili seç", "Türkçe için «Daha doğru» seçeneğini kullan."],
      ["Word ya da altyazı", "Metni kopyala; Word, TXT ya da SRT olarak indir."],
      ["Mutlaka oku", "Özel adları, sayıları ve tarihleri kayıtla karşılaştır."],
    ],
  },
  "e-devletten-indirilen-pdf-nerede-acilmiyor": {
    hook: "e-Devlet'ten indirdiğin PDF nereye gitti?",
    slides: [
      ["Android'de", "Dosyalar uygulamasını aç, İndirilenler'e dokun. Samsung'da uygulamanın adı Dosyalarım."],
      ["iPhone'da", "Dosyalar uygulamasındaki İndirilenler'e bak. Ekranda açıldıysa önce Dosyalar'a Kaydet'i seç."],
      ["Açılmıyorsa", "PDF'e uzun bas, başka uygulamayla aç ve bir PDF okuyucu seç."],
      ["Hâlâ olmuyorsa", "Belgeyi telefonun tarayıcısından yeniden indir. Ekran görüntüsü barkodu bozabilir."],
    ],
  },
  "e-devlete-pdf-belge-yukleme-yuklenmiyor": {
    hook: "Başvuru ekranı belgeni almıyor mu?",
    slides: [
      ["Önce şartı oku", "Kabul edilen dosya türü ve en büyük boyut yükleme düğmesinin yanında yazar."],
      ["Gerçekten PDF mi?", "Fotoğrafın adını .pdf yapmak yetmez. Görselden PDF'e aracıyla çevir."],
      ["Boyut büyükse", "PDF Sıkıştır'da hedef boyutu seç, sonra yazıların okunduğuna bak."],
      ["Tek dosya istiyorsa", "Belgeleri PDF Birleştir ile topla. Kimliğin iki yüzünü tek sayfaya koy."],
    ],
  },
  "kimlik-surucu-belgesi-on-arka-tek-dosya-pdf": {
    hook: "Ehliyetin ön ve arkası tek dosya mı isteniyor?",
    slides: [
      ["İki fotoğraf yeter", "Kartı koyu ve düz bir zemine koy, tam üstten çek. Flaş kullanma."],
      ["Kırp ve yerleştir", "Kimlik Ön-Arka Tek Sayfa aracında iki yüzü ekle, kenarları ayarla."],
      ["Tek PDF indir", "İki yüz gerçek boyutunda tek A4 sayfaya yerleşir. Dosya cihazından çıkmaz."],
      ["Göndermeden bak", "Yakınlaştır: numara ve ad okunuyor mu, dört köşe görünüyor mu?"],
    ],
  },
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
