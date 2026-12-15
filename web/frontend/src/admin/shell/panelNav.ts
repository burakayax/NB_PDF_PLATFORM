import type { LucideIcon } from "lucide-react";
import { BarChart3, CreditCard, Home, Megaphone, Package, PenSquare, Share2, SlidersHorizontal, Users } from "lucide-react";

/** Yönetim paneli ekranları. Her ekran, eski panelin bir bölümüne karşılık gelir (hiçbiri silinmedi, gruplandı). */
export type AdminTabId =
  | "dashboard"
  | "users"
  | "payments"
  | "demo"
  | "cmd-mkt"
  | "cmd-coupons"
  | "cmd-broadcast"
  | "cmd-promo"
  | "cmd-emails"
  | "cmd-social"
  | "packages"
  | "TOOLS"
  | "content"
  | "media"
  | "settings"
  | "settings-hub"
  | "settings-advanced"
  | "settings-announce"
  | "settings-limits"
  | "settings-switches"
  | "settings-history"
  | "analytics"
  | "ratings"
  | "assistant"
  | "blocked"
  | "journeys"
  | "consents"
  | "autoheal"
  | "audit";

export type PanelPageId = "bugun" | "kullanicilar" | "satis" | "paketler" | "kampanya" | "icerik" | "sosyal" | "istatistik" | "sistem";

export type PanelPage = {
  id: PanelPageId;
  label: string;
  subtitle: string;
  icon: LucideIcon;
  /** Sayfanın üst sekmeleri. */
  tabs: { id: AdminTabId; label: string }[];
};

/**
 * Menü: Patron'un günlük işine göre gruplar. Her ekran (sekme kimliği) tek bir yerdedir; eski kimlikler
 * değişmedi, bu yüzden eski bağlantılar/kısayollar yeni yerine açılır.
 */
export const PANEL_PAGES: PanelPage[] = [
  { id: "bugun", label: "Bugün", subtitle: "Sitede şu an ne oluyor: gelir, yeni üye, bekleyen işler", icon: Home, tabs: [{ id: "dashboard", label: "Bugün" }] },
  {
    id: "kullanicilar",
    label: "Kullanıcılar",
    subtitle: "Hesaplar, demo hesapları, puan ve yorumlar, engellenenler",
    icon: Users,
    tabs: [
      { id: "users", label: "Kullanıcılar" },
      { id: "demo", label: "Demo hesapları" },
      { id: "ratings", label: "Puan ve yorumlar" },
      { id: "assistant", label: "Robot soruları" },
      { id: "blocked", label: "Engellenenler" },
    ],
  },
  { id: "satis", label: "Satış ve ödeme", subtitle: "Gelen ödemeler, faturalar, iadeler", icon: CreditCard, tabs: [{ id: "payments", label: "Ödemeler ve iade" }] },
  {
    id: "paketler",
    label: "Paketler ve haklar",
    subtitle: "Fiyat, limit, hangi araç kimde açık; araç kapatma",
    icon: Package,
    tabs: [
      { id: "packages", label: "Fiyat, limit ve araç erişimi" },
      { id: "TOOLS", label: "Araç kapatma ve bakım" },
    ],
  },
  {
    id: "kampanya",
    label: "Kampanya",
    subtitle: "Toplu e-posta, ana sayfa duyurusu, indirim kodları, otomatik gönderim",
    icon: Megaphone,
    tabs: [
      { id: "cmd-broadcast", label: "Toplu e-posta" },
      { id: "cmd-promo", label: "Ana sayfa duyurusu" },
      { id: "cmd-coupons", label: "Kuponlar" },
      { id: "cmd-emails", label: "E-postalar" },
      { id: "cmd-mkt", label: "Otomatik gönderim" },
    ],
  },
  {
    id: "icerik",
    label: "İçerik ve görseller",
    subtitle: "Ana sayfa yazıları, logo ve görseller",
    icon: PenSquare,
    tabs: [
      { id: "content", label: "Ana sayfa yazıları" },
      { id: "media", label: "Görseller" },
    ],
  },
  { id: "sosyal", label: "Sosyal medya", subtitle: "Otomatik paylaşımlar", icon: Share2, tabs: [{ id: "cmd-social", label: "Sosyal medya" }] },
  {
    id: "istatistik",
    label: "İstatistikler",
    subtitle: "Kim geliyor, nerede kalıyor, hangi araç kullanılıyor",
    icon: BarChart3,
    tabs: [
      { id: "journeys", label: "Yolculuk ve satışlar" },
      { id: "analytics", label: "İstatistikler" },
    ],
  },
  {
    id: "sistem",
    label: "Sistem ve güvenlik",
    subtitle: "Site ayarları, duyuru, haklar ve sınırlar, açıp kapatmalar, yasal kayıtlar, sistem durumu, günlükler",
    icon: SlidersHorizontal,
    tabs: [
      { id: "settings", label: "Site ayarları" },
      { id: "settings-announce", label: "Duyuru" },
      { id: "settings-limits", label: "Haklar ve sınırlar" },
      { id: "settings-switches", label: "Açıp kapatmalar" },
      { id: "consents", label: "Yasal kayıtlar" },
      { id: "autoheal", label: "Sistem durumu ve hatalar" },
      { id: "audit", label: "İşlem günlüğü" },
      { id: "settings-history", label: "Ayar geçmişi" },
    ],
  },
];

const LEAF_TO_PAGE: Record<AdminTabId, PanelPageId> = {
  dashboard: "bugun",
  users: "kullanicilar",
  demo: "kullanicilar",
  ratings: "kullanicilar",
  assistant: "kullanicilar",
  blocked: "kullanicilar",
  payments: "satis",
  packages: "paketler",
  TOOLS: "paketler",
  "cmd-coupons": "kampanya",
  "cmd-broadcast": "kampanya",
  "cmd-promo": "kampanya",
  "cmd-emails": "kampanya",
  "cmd-mkt": "kampanya",
  content: "icerik",
  media: "icerik",
  "cmd-social": "sosyal",
  journeys: "istatistik",
  analytics: "istatistik",
  "settings-hub": "sistem",
  settings: "sistem",
  "settings-advanced": "sistem",
  "settings-announce": "sistem",
  "settings-limits": "sistem",
  "settings-switches": "sistem",
  "settings-history": "sistem",
  consents: "sistem",
  autoheal: "sistem",
  audit: "sistem",
};

/** Adresten gelen metnin geçerli bir ekran kimliği olup olmadığı. */
export function isAdminTabId(v: string): v is AdminTabId {
  return Object.prototype.hasOwnProperty.call(LEAF_TO_PAGE, v);
}

export function pageOfTab(tab: AdminTabId): PanelPageId {
  return LEAF_TO_PAGE[tab];
}

export function pageById(id: PanelPageId): PanelPage {
  return PANEL_PAGES.find((p) => p.id === id) ?? PANEL_PAGES[0];
}

export function firstTabOfPage(id: PanelPageId): AdminTabId {
  const p = pageById(id);
  return p.tabs[0]?.id ?? "dashboard";
}

/**
 * Eski sekme kimlikleri yeni yerine açılır (kırık bağlantı kalmasın).
 * "Gelişmiş" sekmesi bölündü: hız sınırı ve hak ayarları artık "Haklar ve sınırlar"dadır.
 */
export function resolveLegacyTab(t: AdminTabId): AdminTabId {
  if (t === "settings-hub") return "settings";
  if (t === "settings-advanced") return "settings-limits";
  return t;
}
