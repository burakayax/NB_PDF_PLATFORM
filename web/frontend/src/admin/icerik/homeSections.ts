import { landingTranslations } from "../../i18n/landing";
import type { Lang, ListRow } from "./cmsDraft";

/**
 * Ana sayfanın bölümleri: her bölümün adı, SİTEDE NEREDE göründüğü ve düzenlenebilir alanları.
 * Alan adı = Patron'un sitede gördüğü yazı. Varsayılan metin koddan (sitenin kendi kaynağı) okunur; ikinci kopya yok.
 */

export type TextField = {
  id: string;
  /** Sitede gördüğünüz haliyle ad. */
  label: string;
  /** Bu yazı tam olarak nerede çıkar. */
  where: string;
  /** cms içindeki yer (dile özel). */
  path: (lang: Lang) => string[];
  multiline?: boolean;
  /** Önerilen en çok uzunluk; aşılırsa amber uyarı (sitede taşabilir/kırpılabilir). */
  soft: number;
  /** Kesin üst sınır (yazılamaz). */
  hard: number;
  /** "[ARAÇ SAYISI]" gibi otomatik değer eklenebilir mi. */
  tokens?: boolean;
  /** Boşken sitede görünen metin. */
  getDefault: (lang: Lang) => string;
};

export type ListKind = "cards" | "faq";

export type SectionDef = {
  id: string;
  /** Önizlemede kaydırılacak bölüm (sitedeki data-cms-section). */
  anchor: string;
  title: string;
  /** "Sitede şurada görünür" — tek cümle. */
  where: string;
  /** Küçük şema: hangi şerit vurgulanacak. */
  schematic: "navbar" | "hero" | "features" | "faq" | "finalCta" | "footer" | "workspace";
  fields: TextField[];
  list?: { kind: ListKind; path: (lang: Lang) => string[]; fallback: (lang: Lang) => ListRow[]; rowFields: Array<{ key: string; label: string; multiline?: boolean; soft: number; hard: number }>; noun: string; canAddRemove: boolean };
  note?: string;
};

const L = (lang: Lang) => landingTranslations[lang];

/**
 * Ana sayfanın büyük başlığı kodda süslü iki satırdır; panelde yazı olarak düzenlenir.
 * Burada yalnız "boşken görünen" düz metin vardır (landing testi, LandingPage ile uyumunu denetler).
 */
export const HERO_HEADLINE_DEFAULT: Record<Lang, string> = {
  tr: "PDF İşlemlerini Hızla ve Güvenle Tamamla",
  en: "Process PDFs Faster and Safer Than Ever",
};

export const HOME_SECTIONS: SectionDef[] = [
  {
    id: "navbar",
    anchor: "navbar",
    title: "Üst menü",
    where: "Sayfanın en üstündeki çubuk: marka adı, giriş ve kayıt düğmeleri.",
    schematic: "navbar",
    fields: [
      { id: "productLabel", label: "Marka adı (menüde)", where: "Sol üstte logonun yanındaki ad.", path: (l) => ["landing", l, "navbar", "productLabel"], soft: 24, hard: 40, getDefault: (l) => L(l).navbar.productLabel },
      { id: "login", label: "Giriş düğmesi", where: "Sağ üstte, üye olanların girdiği düğme.", path: (l) => ["landing", l, "navbar", "login"], soft: 14, hard: 24, getDefault: (l) => L(l).navbar.login },
      { id: "register", label: "Kayıt düğmesi", where: "Sağ üstte, yeni üye alan dolu düğme.", path: (l) => ["landing", l, "navbar", "register"], soft: 16, hard: 28, getDefault: (l) => L(l).navbar.register },
      { id: "openWorkspace", label: "Çalışma alanı düğmesi", where: "Giriş yapmış kişiye menüde görünen düğme.", path: (l) => ["landing", l, "navbar", "openWorkspace"], soft: 20, hard: 32, getDefault: (l) => L(l).navbar.openWorkspace },
    ],
  },
  {
    id: "hero",
    anchor: "hero",
    title: "Açılış bölümü",
    where: "Sayfa açılınca ilk görünen büyük alan: başlık, açıklama ve altındaki araç seçici.",
    schematic: "hero",
    fields: [
      { id: "headline", label: "Büyük başlık", where: "Sayfanın en üstündeki en büyük yazı (PDF sayfasında).", path: (l) => ["landing", l, "hero", "headline"], soft: 60, hard: 100, getDefault: (l) => HERO_HEADLINE_DEFAULT[l] },
      { id: "description", label: "Başlığın altındaki açıklama", where: "Büyük başlığın hemen altındaki gri cümle. Arama sonuçlarında da çıkar; kısa tutun.", path: (l) => ["landing", l, "hero", "description"], multiline: true, soft: 155, hard: 260, tokens: true, getDefault: (l) => L(l).hero.description },
    ],
    note: "Başlığın altındaki araç seçici otomatik gelir (araç listesinden). Fotoğraf ve Video sayfalarının başlıkları ayrıdır, buradan değişmez.",
  },
  {
    id: "features",
    anchor: "features",
    title: "Özellik kartları",
    where: "Açılışın altında, yan yana dizilen avantaj kartları.",
    schematic: "features",
    fields: [
      { id: "kicker", label: "Küçük üst etiket", where: "Bölüm başlığının üstündeki küçük yazı.", path: (l) => ["landing", l, "features", "kicker"], soft: 28, hard: 48, getDefault: (l) => L(l).features.kicker },
      { id: "title", label: "Bölüm başlığı", where: "Kartların üstündeki başlık.", path: (l) => ["landing", l, "features", "title"], soft: 60, hard: 100, getDefault: (l) => L(l).features.title },
    ],
    list: {
      kind: "cards",
      path: (l) => ["landing", l, "features", "items"],
      fallback: (l) => L(l).features.items.map((i) => ({ icon: i.icon, title: i.title, benefit: i.benefit })),
      rowFields: [
        { key: "title", label: "Kart başlığı", soft: 40, hard: 70 },
        { key: "benefit", label: "Kart açıklaması", multiline: true, soft: 140, hard: 240 },
      ],
      noun: "Kart",
      canAddRemove: false,
    },
  },
  {
    id: "faq",
    anchor: "faq",
    title: "Sık sorulan sorular",
    where: "Sayfanın altına yakın, açılıp kapanan soru listesi. Aynı sorular Google sonuçlarında da çıkabilir.",
    schematic: "faq",
    fields: [],
    list: {
      kind: "faq",
      path: (l) => ["landing", l, "faq"],
      fallback: (l) => L(l).faq.map((f) => ({ question: f.question, answer: f.answer })),
      rowFields: [
        { key: "question", label: "Soru", soft: 90, hard: 160 },
        { key: "answer", label: "Cevap", multiline: true, soft: 420, hard: 900 },
      ],
      noun: "Soru",
      canAddRemove: true,
    },
  },
  {
    id: "finalCta",
    anchor: "finalCta",
    title: "Sayfa sonu çağrısı",
    where: "Sayfanın en altında, ziyaretçiyi harekete geçiren renkli şerit.",
    schematic: "finalCta",
    fields: [
      { id: "title", label: "Başlık", where: "Şeridin büyük yazısı.", path: (l) => ["landing", l, "finalCta", "title"], soft: 70, hard: 120, getDefault: (l) => L(l).finalCta.title },
      { id: "description", label: "Açıklama", where: "Başlığın altındaki cümle.", path: (l) => ["landing", l, "finalCta", "description"], multiline: true, soft: 150, hard: 260, tokens: true, getDefault: (l) => L(l).finalCta.description },
      { id: "primaryCta", label: "Ana düğme", where: "Şeritteki dolu düğme.", path: (l) => ["landing", l, "finalCta", "primaryCta"], soft: 22, hard: 36, getDefault: (l) => L(l).finalCta.primaryCta },
      { id: "secondaryCta", label: "İkinci düğme", where: "Yanındaki çerçeveli düğme.", path: (l) => ["landing", l, "finalCta", "secondaryCta"], soft: 22, hard: 36, getDefault: (l) => L(l).finalCta.secondaryCta },
    ],
  },
  {
    id: "footer",
    anchor: "footer",
    title: "Sayfa altı (tüm sayfalarda)",
    where: "Her sayfanın en altındaki koyu alan: kısa tanıtım ve yasal bağlantılar.",
    schematic: "footer",
    fields: [
      { id: "description", label: "Kısa tanıtım", where: "Sol altta marka adının altındaki paragraf.", path: (l) => ["landing", l, "footer", "description"], multiline: true, soft: 160, hard: 280, getDefault: (l) => L(l).footer.description },
      { id: "termsLabel", label: "Kullanım koşulları bağlantısı", where: "Alt bağlantılar arasında.", path: (l) => ["landing", l, "footer", "termsLabel"], soft: 26, hard: 44, getDefault: (l) => L(l).footer.termsLabel },
      { id: "privacyLabel", label: "Gizlilik bağlantısı", where: "Alt bağlantılar arasında.", path: (l) => ["landing", l, "footer", "privacyLabel"], soft: 26, hard: 44, getDefault: (l) => L(l).footer.privacyLabel },
    ],
  },
];

/** Bu ekrandan değişmeyen, kendiliğinden gelen bölümler (Patron "neden yok?" demesin). */
export const AUTOMATIC_PARTS: Array<{ title: string; text: string }> = [
  { title: "Araç vitrini ve araç sayısı", text: "Açılıştaki araç seçici ile her yerde geçen araç sayısı, araç listesinden kendiliğinden gelir. Bir aracı kapatınca sayı da kendiliğinden düşer." },
  { title: "Fiyat kartları", text: "Fiyatlar, paket sınırları ve kart yazıları Paketler ve haklar bölümündedir." },
  { title: "Nasıl çalışır bölümü", text: "Sitenin kendi tasarımında sabittir; bu ekrandan değişmez." },
  { title: "Üstteki duyuru kutusu", text: "Tüm sitede çıkan duyuru Sistem ve güvenlik > Site ayarları içindedir." },
];
