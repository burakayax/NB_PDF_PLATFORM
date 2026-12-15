import {
  LayoutDashboard, Users, Wrench, Megaphone, Ticket, Mail,
  Package, PenSquare, Image as ImageIcon, Settings, BarChart3, ScrollText, Timer,
  type LucideIcon,
} from "lucide-react";
import { InfoHint } from "../shell/ui";

/** Her admin bölümünün ne olduğu + ne işe yaradığı — "hiçbir şey belli değil" sorununu çözer. */
const INTRO: Record<string, { icon: LucideIcon; title: string; what: string; how?: string }> = {
  dashboard: {
    icon: LayoutDashboard,
    title: "Genel Bakış",
    what: "Sitenin canlı sağlık panosu: kullanıcı, günlük işlem, canlı oturum ve ödemeler.",
    how: "\"Bugün işlem\" = kullanıcıların SUNUCUDA yaptığı PDF işlemi (indirme). Tarayıcıda çalışan araçlar (birleştir/böl) burada sayılmaz. Sayfayı yenileyince güncellenir.",
  },
  users: {
    icon: Users,
    title: "Kullanıcılar",
    what: "Tüm hesapları ara ve yönet: plan/rol değiştir, kredi ver, günlük limit ayarla, hesabı sil.",
    how: "Bir kullanıcıya tıkla → detay paneli açılır (ödemeleri ve araç kullanımı).",
  },
  demo: {
    icon: Timer,
    title: "Demo hesapları",
    what: "Müşteriye süreli bir deneme hesabı açarsınız; paketi, açık araçları, yapay zekâ hakkını ve ödeme iznini siz belirlersiniz.",
    how: "\"Yeni demo hesabı\" ile açın. Listede bir satıra tıklayınca süreyi uzatabilir, durdurabilir ya da ayarları değiştirebilirsiniz.",
  },
  "cmd-mkt": {
    icon: Megaphone,
    title: "Pazarlama",
    what: "Otomatik e-posta serisinin ve indirim otomasyonunun ayarları (açık/kapalı, kupon kodu).",
    how: "E-postaların İÇERİĞİNİ \"E-postalar\" sekmesinden düzenlersin; burası genel ayarlardır.",
  },
  "cmd-broadcast": {
    icon: Mail,
    title: "Toplu e-posta",
    what: "Üyelere tek seferlik duyuru e-postası: şablonu seçin, sağda e-postanın nasıl görüneceğini görün, kontrol listesi yeşil olunca gönderin.",
    how: "Yalnız pazarlama izni veren üyelere gider; kaç kişi olduğunu göndermeden önce görürsünüz. Siz onaylamadan hiçbir şey gönderilmez.",
  },
  "cmd-promo": {
    icon: Megaphone,
    title: "Ana sayfa duyurusu",
    what: "Ana sayfanın üstünde görünen “Yeni araç / duyuru” kartı ve düğmesi. Düğmenin nereye gideceğini listeden seçersiniz.",
    how: "Yeni araç tanıtırken aracı seçin, alanlar dolsun, Kaydet deyin. Kapatınca ziyaretçi görmez.",
  },
  "cmd-coupons": {
    icon: Ticket,
    title: "Kuponlar",
    what: "İndirim kodu oluştur ve yönet: yüzde, kişi başına kullanım, son-kullanma tarihi.",
    how: "Kod ödeme ekranında uygulanır. Süresi geçen kupon otomatik geçersiz olur.",
  },
  "cmd-emails": {
    icon: Mail,
    title: "Pazarlama e-postaları",
    what: "Kullanıcılara otomatik giden e-postaları yönet: gör, düzenle, sil, KENDİ e-postanı ekle.",
    how: "\"Test\" ile kendine örnek gönder. Kayıttan N gün sonra, izin veren kullanıcılara gider.",
  },
  packages: {
    icon: Package,
    title: "Paket ve fiyat",
    what: "Paketlerin fiyatını, işlem limitlerini ve hangi aracın kimde (misafir, ücretsiz, ücretli paketler) açık olduğunu buradan yönetirsiniz; ana sayfadaki fiyat kartı yazıları da burada.",
    how: "Dört sekme var: Fiyatlar, Limitler, Araç erişimi, Ana sayfa kartları. Bir şeyi değiştirince altta Kaydet çubuğu çıkar; kaydetmeden hiçbir şey değişmez. Araç erişiminde hiçbir şeyi değiştirmezseniz bugünkü kurallar aynen sürer.",
  },
  TOOLS: {
    icon: Wrench,
    title: "Araç kapatma ve bakım",
    what: "Bir aracı bakım için herkese geçici kapatır ya da yeni aracı yalnız yöneticiye açık tutarsınız; masaüstü programındaki yükseltme mesajı da burada.",
    how: "İşaretlediğiniz araç kaydedince sitede kapanır, işareti kaldırınca eski haline döner. Hangi pakette hangi araç açık sorusu burada değil, Paketler ve haklar > Araç erişimi'ndedir.",
  },
  content: {
    icon: PenSquare,
    title: "Ana sayfa yazıları",
    what: "Ana sayfanın başlıklarını, açıklamalarını, düğme yazılarını ve sık sorulan soruları bölüm bölüm düzenlersiniz.",
    how: "Sağdaki önizleme sitenin kendisidir; Kaydet'e basana kadar sitede hiçbir şey değişmez. Araç sayısı gibi sayılar otomatiktir.",
  },
  media: {
    icon: ImageIcon,
    title: "Görseller",
    what: "Logoyu ve yüklediğiniz görselleri yönetirsiniz; her görselin sitede nerede kullanıldığı yazar.",
    how: "Yüklerken tür ve boyut denetlenir, büyük görseller otomatik küçülür. Logo uygulanmadan önce nasıl görüneceği gösterilir.",
  },
  settings: {
    icon: Settings,
    title: "Site ayarları",
    what: "Sistem ayarları: bakım modu, ödeme aç/kapa, özellik bayrakları.",
    how: "Ödemeyi buradan açtığında tüm satış/AI özellikleri aktifleşir.",
  },
  analytics: {
    icon: BarChart3,
    title: "İstatistikler",
    what: "Sitenin trafik, kullanım ve araç istatistikleri; sayfanın altında hangi aracın ne kadar kullanıldığı da var.",
    how: "Bu ekran yalnız rapordur; buradan hiçbir ayar değişmez. Üstteki tarihlerden dönemi seçebilirsiniz.",
  },
  payments: {
    icon: Package,
    title: "Ödemeler ve iade",
    what: "Gelen ödemeleri, faturaları ve iadeleri görürsünüz; ödeme almayı ve fatura kesmeyi açıp kapatan anahtarlar da burada.",
    how: "Anahtarı kapatırsanız sitede satın alma ya da fatura kesme durur; açınca devam eder. Bir ödemeye tıklayınca ayrıntısı ve iade seçeneği açılır.",
  },
  "cmd-social": {
    icon: Megaphone,
    title: "Sosyal medya",
    what: "Sosyal medya hesaplarına otomatik paylaşımların ayarları ve paylaşılanların listesi.",
  },
  ratings: {
    icon: BarChart3,
    title: "Puan ve yorumlar",
    what: "Kullanıcıların araçlara verdiği puanları ve yazdığı yorumları görürsünüz; yoruma yanıt verebilirsiniz.",
    how: "Puanlar yalnız size görünür, sitede gösterilmez.",
  },
  assistant: {
    icon: Wrench,
    title: "Robot soruları",
    what: "Sitedeki araç bulucu robotun cevaplayamadığı sorular; hangi aracın eksik olduğunu gösterir.",
    how: "Çok sorulan ama karşılığı olmayan konular yeni araç ya da yazı fikridir.",
  },
  blocked: {
    icon: Users,
    title: "Engellenenler",
    what: "Siteye kayıt olması engellenen e-posta adresleri.",
  },
  journeys: {
    icon: BarChart3,
    title: "Yolculuk ve satışlar",
    what: "Ziyaretçilerin siteye nereden geldiğini, hangi araçları kullandığını ve satışa dönüşüp dönüşmediğini görürsünüz.",
    how: "Yalnız rapordur; tabloları süzerek belirli bir kaynağı ya da aracı inceleyebilirsiniz.",
  },
  consents: {
    icon: ScrollText,
    title: "Yasal kayıtlar",
    what: "Tanıtım e-postası izinlerinin (İYS) kayıtları: kim, ne zaman, hangi kanaldan izin verdi ya da vazgeçti ve İYS’ye aktarıldı mı.",
    how: "Üstteki süzgeçlerle arayın. Kalabalığı azaltmak için “Arşivle” deyin: kayıt silinmez, yalnız listeden gizlenir (yasal saklama sürer); “Arşivlenenleri göster” ile geri alırsınız.",
  },
  autoheal: {
    icon: Settings,
    title: "Sistem durumu ve hatalar",
    what: "Sitenin şu an sağlıklı olup olmadığını tek bakışta gösterir; sorun varsa ne olduğunu ve ne yapmanız gerektiğini yazar.",
    how: "Üstteki büyük kart yeşilse bir şey yapmanız gerekmez. Sarı/kırmızıysa “Dikkat gerektirenler” listesine bakın; düzeltme için yazılım birimine bildirin.",
  },
  audit: {
    icon: ScrollText,
    title: "İşlem günlüğü",
    what: "Yöneticilerin yaptığı her değişikliğin kaydı: kim, ne zaman, ne yaptı (kredi verme, ayar değiştirme, iade vb.).",
    how: "Günlere göre gruplanır; bir satıra tıklayınca ayrıntısı açılır. Üstteki süzgeçlerle yönetici, işlem türü ve tarihe göre daraltın. Kayıtlar silinmez, değiştirilemez.",
  },
};

export function SectionIntro({ tab }: { tab: string }) {
  const info = INTRO[tab];
  if (!info) return null;
  return (
    <div className="mb-3">
      <InfoHint title={info.title}>
        <p>{info.what}</p>
        {info.how ? <p><b>Nasıl kullanılır: </b>{info.how}</p> : null}
      </InfoHint>
    </div>
  );
}
