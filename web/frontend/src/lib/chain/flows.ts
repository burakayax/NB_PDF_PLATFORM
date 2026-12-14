/** Hazır akışlar: sık yapılan işler için sıralı araç listeleri. */
export type ChainFlow = { id: string; steps: string[]; tr: { name: string; desc: string }; en: { name: string; desc: string } };

export const FLOWS: ChainFlow[] = [
  {
    id: "e-basvuru",
    steps: ["image-to-pdf", "compress", "e-basvuru-uyumluluk"],
    tr: { name: "E-başvuruya hazırla", desc: "Belge fotoğraflarını PDF yap, küçült, başvuru sitesine uygunluğunu kontrol et." },
    en: { name: "Prepare for online application", desc: "Turn document photos into a PDF, shrink it and check it for upload portals." },
  },
  {
    id: "tara-imzala",
    steps: ["belge-tara", "pdf-imzala", "compress"],
    tr: { name: "Tara, imzala, gönder", desc: "Belgeyi telefonla tara, imzanı ekle, e-postaya sığacak boyuta getir." },
    en: { name: "Scan, sign, send", desc: "Scan with your phone, add your signature, make it small enough to email." },
  },
  {
    id: "word-birlestir",
    steps: ["word-to-pdf", "merge", "compress"],
    tr: { name: "Word'den tek dosyaya", desc: "Word belgesini PDF yap, diğer PDF'lerle birleştir, küçült." },
    en: { name: "Word to a single file", desc: "Convert Word to PDF, merge with other PDFs, compress." },
  },
  {
    id: "basvuru-fotografi",
    steps: ["fotograf-kirpma", "basvuru-fotografi-hazirla", "vesikalik-fotograf-baski-sayfasi"],
    tr: { name: "Başvuru fotoğrafı", desc: "Fotoğrafı kırp, başvuru ölçüsüne ve arka plana getir, baskı sayfası al." },
    en: { name: "Application photo", desc: "Crop, fit the required size and background, get a print sheet." },
  },
  {
    id: "kimlik",
    steps: ["kimlik-karti-tek-sayfa", "watermark", "compress"],
    tr: { name: "Kimlik fotokopisi", desc: "Kimliğin iki yüzünü tek sayfaya koy, ne için verildiğini filigranla yaz, küçült." },
    en: { name: "ID copy", desc: "Put both sides on one page, watermark its purpose, compress." },
  },
];
