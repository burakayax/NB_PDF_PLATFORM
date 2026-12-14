// ────────────────────────────────────────────────────────────────────────
// PDF TABLO BÜYÜT REHBERİ — «PDF Tablo Büyüt» aracını anlatan yazı. Yalnızca aracın GERÇEK
// davranışına dayanır: çizgili (kenarlıklı), yazı tabanlı tablolarda çalışır; taranmış belgede ve
// çizgisiz tabloda çalışmaz; yazı yeniden yazılmaz (OCR/yapay zekâ yok); belge başına en çok 40
// sayfa; ücretli planlarda. Ölçüler, tek bir gerçek kontenjan listesinde (5 sayfa,
// yazı yaklaşık 5,3 punto) yapılan denemedir ve bu yazıda «örnek» diye belirtilir.
// TR ve EN metinler ayrı yazılmıştır (çeviri değil).
// ────────────────────────────────────────────────────────────────────────

const post = (meta, tr, en) => ({ ...meta, tr, en });

import { TABLO_EN_SLUGS } from "./blogSlugTables.mjs";
export { TABLO_EN_SLUGS };

export const TABLO_POSTS = [
  post(
    {
      slug: "pdf-tablo-yazisi-kucuk-buyutme",
      date: "2026-12-09",
      updated: "2026-12-09",
      readMinutes: 5,
      tags: { tr: ["PDF Tablo Büyüt", "Küçük Yazı", "PDF Araçları"], en: ["Enlarge PDF Table", "Small Text", "PDF Tools"] },
      accent: "sky",
      tool: "/tools/pdf-tablo-buyut",
    },
    {
      title: "PDF Tablo Yazısı Çok Küçük mü? Sayfayı Doldurarak Büyütün",
      description:
        "Kontenjan, ders programı ya da fiyat listesi PDF'inde yazı çok mu küçük? Tabloyu sayfaya doldurmanın yolu, dikey-yatay farkı ve sınırlar.",
      excerpt:
        "Tablo sayfaya sığsın diye yazı küçülmüş, sağda solda boş şerit kalmış. Yazıyı yeniden yazmadan tabloyu sayfaya doldurmak mümkün; işte nasıl.",
      blocks: [
        { t: "lead", x: "Bir kontenjan listesi, ders programı ya da fiyat tablosu PDF olarak geldi. Sayfa dolu görünüyor ama yazılar o kadar küçük ve ince ki yakınlaştırmadan okunmuyor. Oysa sayfanın sağında ve solunda boş şeritler var. Sorun yazıda değil, tablonun sayfaya yerleştirilme biçiminde." },
        { t: "h2", x: "Yazı neden bu kadar küçük?" },
        { t: "p", x: "Tablolar genellikle Excel ya da bir kurum sistemi tarafından PDF'e dökülür. Geniş bir tablo dikey bir sayfaya sığdırılınca program tüm sütunları sığdırmak için yazıyı küçültür. Kenarlara boşluk bırakılır, tablonun kendisi ise sayfanın ortasında dar bir bant olarak kalır." },
        { t: "h2", x: "Yakınlaştırmak, yazdırmak, baştan yazmak: neden yetmiyor?" },
        { t: "ul", items: [
          "Ekranda yakınlaştırınca yazı büyür ama sağdaki sütunlar ekranın dışına taşar; her satırı okumak için sürekli kaydırırsınız.",
          "Yazdırırken «sayfaya sığdır» seçmek zaten sığmış sayfayı aynı küçüklükte basar; kâğıtta da yazı küçük kalır.",
          "Tabloyu Excel'e ya da Word'e çevirip yeniden düzenlemek, yüzlerce satırda hem zaman alır hem de satır kayması riski taşır.",
        ] },
        { t: "h2", x: "Çözüm: boş kenarları atıp tabloyu sayfaya doldurmak" },
        { t: "p", x: "«PDF Tablo Büyüt» tablonun gerçek sınırlarını bulur, dışındaki boşluğu atar ve tabloyu sayfa genişliğine oturtur. Satırlar çizgilerinden kesilir; bir satır iki sayfaya bölünmez. Yazı yeniden yazılmaz: sayfanın kendisi büyütülerek yeni sayfalara dizilir. Bu yüzden harf ve rakamlar olduğu gibi kalır." },
        { t: "steps", items: [
          { title: "PDF'i ekleyin", x: "Tablolu PDF'i araca bırakın. Parolalıysa parolayı girin." },
          { title: "Sayfa yönünü seçin", x: "«Dikey sayfa» A4 dikeyi korur. «Yatay sayfa» tabloyu yan kâğıda alır ve yazı daha da büyür." },
          { title: "Seçenekleri gözden geçirin", x: "Sütunlar arasındaki boşluğu daraltmak yazıyı büyütür; kapatırsanız tablo olduğu gibi kalır. İlk satırı her sayfada tekrarlama kutusu da açık gelir." },
          { title: "Büyüt'e basıp indirin", x: "Sonucu gözden geçirin ve indirin." },
        ] },
        { t: "cta", title: "PDF Tablo Büyüt", x: "Küçük yazılı tabloyu sayfayı dolduracak şekilde büyütün.", btn: "Aracı aç", tool: "/tools/pdf-tablo-buyut" },
        { t: "h2", x: "Ne kadar büyür? Bir örnek" },
        { t: "p", x: "Denediğimiz bir kontenjan listesinde (5 sayfa, yazı yaklaşık 5,3 punto) sonuçlar şöyle çıktı. Her listede oran değişir; sütun sayısı ve boşluk miktarı belirleyicidir." },
        { t: "ul", items: [
          "Dikey sayfa, sütunlar olduğu gibi: yaklaşık 1,4 kat (yazı ≈ 7,3 punto), 6 sayfa.",
          "Dikey sayfa, sütun boşlukları daraltılmış: yaklaşık 1,6 kat (≈ 8,7 punto), 7 sayfa.",
          "Yatay sayfa, sütunlar olduğu gibi: yaklaşık 2 kat (≈ 10,5 punto), 13 sayfa.",
          "Yatay sayfa, sütun boşlukları daraltılmış: yaklaşık 2,4 kat (≈ 12,5 punto), 16 sayfa.",
        ] },
        { t: "p", x: "Yazı büyüdükçe sayfa sayısı artar; çünkü aynı satırlar daha geniş yer kaplar. Telefonda ya da ekranda okuyacaksanız dikey, kâğıda ya da geniş ekrana bakacaksanız yatay daha rahat olur." },
        { t: "h2", x: "Satır eksilir mi, rakam değişir mi?" },
        { t: "p", x: "Hayır. Araç yazıyı okuyup yeniden üretmez; OCR ya da yapay zekâ kullanmaz. Aynı örnekte 428 satırın hepsi çıktıda harfi harfine aynıydı. Yine de önemli bir listede birkaç satırı özgün dosyayla karşılaştırmak iyi bir alışkanlıktır." },
        { t: "h2", x: "Hangi dosyalarda çalışır?" },
        { t: "ul", items: [
          "Satır çizgileri olan (kenarlıklı), yazısı seçilebilen tablolarda çalışır.",
          "Taranmış (resim) belgelerde ve çizgisiz düz yazıda çalışmaz; araç bunu açıkça söyler.",
          "Sayfayı zaten dolduran tablolarda büyütecek yer olmadığı için uyarı verir.",
          "Belge başına en çok 40 sayfa işlenir.",
          "Birleştirilmiş hücre ya da koyu zeminli başlık varsa sütunlar daraltılmaz, yazı kesilmesin diye tablo olduğu gibi büyütülür.",
        ] },
        { t: "tip", x: "Sütun boşlukları daraltıldığında dosyada metin sütun sütun dizili durur. Arama çalışır, ama bir bölümü kopyalayıp yapıştırırsanız yazılar satır satır yerine sütun sütun gelebilir. Kopyalama önemliyse daraltma kutusunu kapatın." },
        { t: "h2", x: "Hangi planlarda?" },
        { t: "p", x: "PDF Tablo Büyüt, ücretli planlara dahildir. Dosyanız işlem için bize gelir ve iş bitince bizden silinir; sizdeki özgün dosyaya dokunulmaz." },
      ],
      faq: [
        { q: "PDF'teki tablo yazısını nasıl büyütürüm?", a: "PDF Tablo Büyüt aracına dosyayı bırakın, dikey ya da yatay sayfa seçin ve Büyüt'e basın. Araç tablonun dışındaki boş kenarları atar ve tabloyu sayfaya doldurur." },
        { q: "Yazıda ya da rakamlarda değişiklik olur mu?", a: "Hayır. Yazı yeniden yazılmaz; sayfanın kendisi büyütülüp yeni sayfalara dizilir. Denemede bütün satırlar özgün dosyayla aynı çıktı." },
        { q: "Taranmış PDF'lerde çalışır mı?", a: "Hayır. Yazısı seçilebilen, çizgili tablolar içindir. Taranmış belgede araç bunu bildirir." },
        { q: "Dikey mi yatay mı seçmeliyim?", a: "Yatay sayfa yazıyı daha çok büyütür (örnekte yaklaşık 2 ila 2,4 kat) ama sayfa sayısı artar. Dikey sayfa A4 düzenini korur (örnekte yaklaşık 1,4 ila 1,6 kat)." },
        { q: "Bu araç hangi planlarda var?", a: "ücretli planlara dahildir." },
      ],
    },
    {
      title: "PDF Table Text Too Small? Enlarge It to Fill the Page",
      description:
        "Quota list, timetable or price list PDF with tiny text? How to make the table fill the page, portrait versus landscape, and the limits.",
      excerpt:
        "The table was shrunk to fit, leaving empty strips on both sides. You can fill the page without retyping anything; here is how.",
      blocks: [
        { t: "lead", x: "A quota list, a timetable or a price table arrives as a PDF. The page looks full, yet the text is so small and thin that you cannot read it without zooming in. Meanwhile the left and right of the page are empty strips. The problem is not the text; it is how the table was placed on the page." },
        { t: "h2", x: "Why is the text so small?" },
        { t: "p", x: "Tables are usually exported to PDF from a spreadsheet or an institutional system. When a wide table is fitted onto a portrait page, the program shrinks the text so that every column fits. Margins are left on the sides and the table itself ends up as a narrow band in the middle of the page." },
        { t: "h2", x: "Why zooming, printing or retyping do not solve it" },
        { t: "ul", items: [
          "Zooming on screen makes the text bigger, but the right-hand columns run off the screen and you keep scrolling sideways to read each row.",
          "Choosing «fit to page» when printing prints an already-fitted page at the same small size; the text stays small on paper.",
          "Converting the table to Excel or Word and rearranging it takes time over hundreds of rows and risks shifting a line.",
        ] },
        { t: "h2", x: "The fix: drop the empty margins and fill the page" },
        { t: "p", x: "«Enlarge PDF Table» finds the real edges of the table, throws away the empty space around it and fits the table to the page width. Rows are cut along their ruled lines, so no row is split across two pages. The text is not retyped: the page itself is scaled up and laid out across new pages, so letters and digits stay exactly as they were." },
        { t: "steps", items: [
          { title: "Add the PDF", x: "Drop the PDF with the table into the tool. Enter the password if it has one." },
          { title: "Pick the page direction", x: "«Portrait» keeps upright A4. «Landscape» puts the table on a sideways sheet and the text grows even more." },
          { title: "Review the options", x: "Tightening the gaps between columns makes the text larger; turn it off to keep the table as it is. «Repeat the first row on every page» is on by default." },
          { title: "Press Enlarge and download", x: "Check the result and download it." },
        ] },
        { t: "cta", title: "Enlarge PDF Table", x: "Make a small-print table fill the page.", btn: "Open the tool", tool: "/tools/pdf-tablo-buyut" },
        { t: "h2", x: "How much bigger? One example" },
        { t: "p", x: "In an admission quota list we tried (5 pages, text about 5.3 pt) the results were as below. Every list differs; the number of columns and the amount of empty margin decide the outcome." },
        { t: "ul", items: [
          "Portrait, columns as they are: about 1.4x (text ≈ 7.3 pt), 6 pages.",
          "Portrait, column gaps tightened: about 1.6x (≈ 8.7 pt), 7 pages.",
          "Landscape, columns as they are: about 2x (≈ 10.5 pt), 13 pages.",
          "Landscape, column gaps tightened: about 2.4x (≈ 12.5 pt), 16 pages.",
        ] },
        { t: "p", x: "As the text grows the page count grows too, because the same rows take more room. Choose portrait for reading on a phone or screen and landscape for paper or a wide display." },
        { t: "h2", x: "Do rows disappear or digits change?" },
        { t: "p", x: "No. The tool does not read and regenerate your text; it uses no OCR and no AI. In the same example all 428 rows came out letter for letter identical. For an important list it is still a good habit to compare a few rows with the original." },
        { t: "h2", x: "Which files does it work on?" },
        { t: "ul", items: [
          "Tables with ruled row lines (bordered) and selectable text.",
          "Not scanned (image) documents and not borderless running text; the tool says so plainly.",
          "A table that already fills the page leaves no room to grow, so the tool tells you so.",
          "At most 40 pages per document.",
          "With merged cells or a dark header band, columns are not tightened so that no text gets cut; the table is simply enlarged.",
        ] },
        { t: "tip", x: "When column gaps are tightened, the text is stored column by column in the file. Search works, but if you copy a section and paste it, the words may come out column by column instead of row by row. If copying matters, turn the tightening option off." },
        { t: "h2", x: "Which plans include it?" },
        { t: "p", x: "Enlarge PDF Table is included in the paid plans. Your file comes to us for processing and is deleted from our side when the job is done; your original file is never touched." },
      ],
      faq: [
        { q: "How do I make the text in a PDF table bigger?", a: "Drop the file into Enlarge PDF Table, pick portrait or landscape and press Enlarge. The tool drops the empty margins around the table and fits it to the page." },
        { q: "Can text or digits change?", a: "No. The text is not retyped; the page itself is scaled and laid out over new pages. In our test every row matched the original." },
        { q: "Does it work on scanned PDFs?", a: "No. It is for tables with ruled lines and selectable text. On a scanned document the tool tells you so." },
        { q: "Portrait or landscape?", a: "Landscape enlarges the text more (about 2 to 2.4 times in our example) but adds pages. Portrait keeps the A4 layout (about 1.4 to 1.6 times)." },
        { q: "Which plans include this tool?", a: "It is included in the paid plans." },
      ],
    },
  ),
];

/** Elle yazılmış Instagram slaytları (carouselCopy.mjs'e katılır). */
export const TABLO_CAROUSELS = {
  "pdf-tablo-yazisi-kucuk-buyutme": {
    hook: "Tablodaki yazılar karınca gibi mi?",
    slides: [
      ["Sayfa dolu, yazı küçük", "Geniş tablo dikey sayfaya sığdırılınca yazı küçülür; sağda ve solda boş şeritler kalır."],
      ["Yakınlaştırmak yetmez", "Büyütünce sağdaki sütunlar ekrandan taşar. Yazdırınca da aynı küçüklükte çıkar."],
      ["Boşluğu at, sayfayı doldur", "Araç tablonun gerçek sınırlarını bulur ve sayfa genişliğine oturtur. Satırlar çizgiden kesilir."],
      ["Dikey ya da yatay", "Örnek listede dikey yaklaşık 1,4 ila 1,6 kat, yatay yaklaşık 2 ila 2,4 kat büyüdü."],
      ["Satır eksilmez", "Yazı yeniden yazılmaz. Çizgili, yazısı seçilebilen tablolarda çalışır; taranmış belgede çalışmaz."],
    ],
  },
};
