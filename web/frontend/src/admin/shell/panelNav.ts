import type { LucideIcon } from "lucide-react";
import { BarChart3, CreditCard, Home, Megaphone, SlidersHorizontal, Users } from "lucide-react";

/** Yönetim paneli ekranları. Her ekran, eski panelin bir bölümüne karşılık gelir (hiçbiri silinmedi, gruplandı). */
export type AdminTabId =
  | "dashboard"
  | "users"
  | "payments"
  | "demo"
  | "cmd-mkt"
  | "cmd-coupons"
  | "cmd-emails"
  | "cmd-social"
  | "packages"
  | "TOOLS"
  | "content"
  | "media"
  | "settings"
  | "settings-hub"
  | "settings-advanced"
  | "analytics"
  | "ratings"
  | "assistant"
  | "blocked"
  | "journeys"
  | "consents"
  | "autoheal"
  | "audit";

export type PanelPageId = "bugun" | "musteriler" | "satislar" | "ziyaretci" | "pazarlama" | "ayarlar";

export type PanelPage = {
  id: PanelPageId;
  label: string;
  subtitle: string;
  icon: LucideIcon;
  /** Sayfanın üst sekmeleri (Ayarlar için boş: ayarlar kendi menüsünü gösterir). */
  tabs: { id: AdminTabId; label: string }[];
};

export const PANEL_PAGES: PanelPage[] = [
  { id: "bugun", label: "Bugün", subtitle: "Sitede şu an ne oluyor", icon: Home, tabs: [{ id: "dashboard", label: "Bugün" }] },
  {
    id: "musteriler",
    label: "Müşteriler",
    subtitle: "Hesaplar, demo hesapları, puan ve yorumlar",
    icon: Users,
    tabs: [
      { id: "users", label: "Kullanıcılar" },
      { id: "demo", label: "Demo hesapları" },
      { id: "ratings", label: "Puan ve yorumlar" },
      { id: "assistant", label: "Robot soruları" },
      { id: "blocked", label: "Engellenenler" },
    ],
  },
  {
    id: "satislar",
    label: "Satışlar",
    subtitle: "Ödemeler, faturalar, paketler ve kuponlar",
    icon: CreditCard,
    tabs: [
      { id: "payments", label: "Ödemeler ve iade" },
      { id: "packages", label: "Paket ve fiyat" },
      { id: "cmd-coupons", label: "Kuponlar" },
    ],
  },
  {
    id: "ziyaretci",
    label: "Ziyaretçiler",
    subtitle: "Kim geliyor, nerede kalıyor, ne satın alıyor",
    icon: BarChart3,
    tabs: [
      { id: "journeys", label: "Yolculuk ve satışlar" },
      { id: "analytics", label: "İstatistikler" },
    ],
  },
  {
    id: "pazarlama",
    label: "Pazarlama",
    subtitle: "E-postalar ve sosyal medya",
    icon: Megaphone,
    tabs: [
      { id: "cmd-emails", label: "E-postalar" },
      { id: "cmd-mkt", label: "Otomatik gönderim" },
      { id: "cmd-social", label: "Sosyal medya" },
    ],
  },
  { id: "ayarlar", label: "Ayarlar", subtitle: "Nadiren değişen her şey burada", icon: SlidersHorizontal, tabs: [] },
];

/** Ayarlar altındaki sayfalar (taslaktaki Ayarlar menüsü). */
export type SettingsEntry = {
  group: string;
  id: string;
  label: string;
  desc: string;
  target: AdminTabId;
  icon: "globe" | "code" | "image" | "wrench" | "card" | "shield" | "pulse" | "history";
  /** Aynı ayar sayfasında ek sekmeler. */
  tabs?: { id: AdminTabId; label: string }[];
};

export const SETTINGS_ENTRIES: SettingsEntry[] = [
  { group: "Site", id: "site", label: "Site", desc: "Bakım modu, duyuru şeridi, tema ve dil, genel yazılar, iletişim hesapları", target: "settings", icon: "globe" },
  { group: "Site", id: "gelismis", label: "Gelişmiş", desc: "Özellik anahtarları, beta özellikleri ve sistem kontrolü", target: "settings-advanced", icon: "code" },
  { group: "Site", id: "gorsel", label: "Ana sayfa ve görseller", desc: "Başlıklar, düğmeler, öne çıkanlar, logo, görsel yükleme", target: "content", icon: "image", tabs: [{ id: "content", label: "Ana sayfa yazıları" }, { id: "media", label: "Görseller" }] },
  { group: "Site", id: "arac", label: "Araç kapatma ve bakım", desc: "Bir aracı geçici kapat ya da yalnız yöneticiye aç; masaüstü yükseltme mesajı", target: "TOOLS", icon: "wrench" },
  { group: "Para ve yasal", id: "odeme", label: "Ödeme ve fatura", desc: "Ödeme alma, fatura kesme, yurt dışı anahtarları (Satışlar sayfasında)", target: "payments", icon: "card" },
  { group: "Para ve yasal", id: "yasal", label: "Yasal kayıtlar", desc: "Onaylar ve İYS, gönderen kimliği, itiraz dosyası", target: "consents", icon: "shield" },
  { group: "Bakım ve güvenlik", id: "durum", label: "Sistem durumu ve hatalar", desc: "Hizmet durumu, hata izleme, araç çağrıları", target: "autoheal", icon: "pulse" },
  { group: "Bakım ve güvenlik", id: "gecmis", label: "İşlem günlüğü", desc: "Yöneticilerin yaptığı değişikliklerin geçmişi", target: "audit", icon: "history" },
];

const LEAF_TO_PAGE: Record<AdminTabId, PanelPageId> = {
  dashboard: "bugun",
  users: "musteriler",
  demo: "musteriler",
  ratings: "musteriler",
  assistant: "musteriler",
  blocked: "musteriler",
  payments: "satislar",
  packages: "satislar",
  "cmd-coupons": "satislar",
  journeys: "ziyaretci",
  analytics: "ziyaretci",
  "cmd-emails": "pazarlama",
  "cmd-mkt": "pazarlama",
  "cmd-social": "pazarlama",
  "settings-hub": "ayarlar",
  settings: "ayarlar",
  "settings-advanced": "ayarlar",
  content: "ayarlar",
  media: "ayarlar",
  TOOLS: "ayarlar",
  consents: "ayarlar",
  autoheal: "ayarlar",
  audit: "ayarlar",
};

export function pageOfTab(tab: AdminTabId): PanelPageId {
  return LEAF_TO_PAGE[tab];
}

export function pageById(id: PanelPageId): PanelPage {
  return PANEL_PAGES.find((p) => p.id === id) ?? PANEL_PAGES[0];
}

export function firstTabOfPage(id: PanelPageId): AdminTabId {
  const p = pageById(id);
  return p.tabs[0]?.id ?? "settings-hub";
}

/** Ayarlar altında açık olan sayfa (geri bağlantısı ve başlık için). */
export function settingsEntryOfTab(tab: AdminTabId): SettingsEntry | undefined {
  return SETTINGS_ENTRIES.find((e) => e.target === tab || e.tabs?.some((t) => t.id === tab));
}
