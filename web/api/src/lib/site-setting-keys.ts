/**
 * Canonical SiteSetting keys (Prisma). Legacy keys remain readable for backward compatibility.
 */
export const SITE_SETTING_KEYS = {
  SITE_SETTINGS: "site.settings",
  CMS_CONTENT: "cms.content",
  /** Unified plans override, marketing copy, and payment prices (single source of truth for writes). */
  PACKAGES_CONFIG: "packages.config",
  TOOLS_CONFIG: "TOOLS.config",
  GLOBAL_FLAGS: "global.flags",
  /** System-wide banner / announcement (JSON). */
  GLOBAL_NOTIFICATIONS: "global.notifications",
  GLOBAL_ELEMENTS: "global.elements",
  /** @deprecated Read merged via packages resolver; still honored if packages.config omits sections. */
  PLANS_OVERRIDE_LEGACY: "plans.override",
  /** @deprecated */
  PACKAGES_MARKETING_LEGACY: "packages.marketing",
  /** @deprecated */
  PAYMENT_PRICES_LEGACY: "payment.prices",
  /** Marketing automation: JSON { welcomeEnabled, lifecycleEnabled, upgradeCtaUrl, winbackCouponCode, exitIntentCouponCode, exitIntentDiscountPercent } */
  EMAIL_AUTOMATION: "email.automation",
  /** Sosyal medya otomasyonu: JSON { enabled, hour, minute, timeZone, lang, platforms[] } */
  SOCIAL_AUTOMATION: "social.automation",
  /** Facebook yorum yanıt taslakları: JSON { drafts[], seen[] } (onay bekler, otomatik yayınlanmaz) */
  FACEBOOK_REPLY_DRAFTS: "social.facebook.replyDrafts",
  /** Facebook haftalık rapor: JSON { weekKey, text, createdAt, followers[] } */
  FACEBOOK_WEEKLY_REPORT: "social.facebook.weeklyReport",
  /**
   * Misafir (üye olmayan) PDF Sıkıştır hakkı — yönetim panelinden ayarlanır: JSON
   * { enabled, dailyLimit, globalDailyLimit, maxMB }. PDF servisi bunu dahili uçtan okur.
   */
  GUEST_COMPRESS: "guest.compress",
  /** PDF Düzenle günlük hakları (yönetim paneli): JSON { guest, free, starter }; Plus ve üzeri sınırsız. */
  EDITOR_LIMITS: "editor.limits",
  /**
   * Ticari e-postalarda görünen gönderen kimliği: JSON
   * { legalName, entityType, mersisNo, taxNo, phone, contactEmail, postalAddress }
   * Ticari İletişim Yönetmeliği md.7 gereği zorunlu; eksikse gönderim durur.
   */
  EMAIL_SENDER_IDENTITY: "email.senderIdentity",
  /** Hata otomasyonu ayarları (yönetim paneli): JSON, bkz. modules/autoheal/autoheal.config.ts */
  AUTOHEAL_CONFIG: "autoheal.config",
  /** Ana sayfa vitrin duyurusu (yeni araç kartı + düğme): JSON, bkz. modules/promo/promo.config.ts */
  PROMO: "site.promo",
  /** Hata otomasyonu durumu (olay listesi, imleç, e-posta sayacı): JSON */
  AUTOHEAL_STATE: "autoheal.state",
} as const;

export type SiteSettingKey = (typeof SITE_SETTING_KEYS)[keyof typeof SITE_SETTING_KEYS];

export const PACKAGES_RELATED_KEYS: ReadonlySet<string> = new Set([
  SITE_SETTING_KEYS.PACKAGES_CONFIG,
  SITE_SETTING_KEYS.PLANS_OVERRIDE_LEGACY,
  SITE_SETTING_KEYS.PACKAGES_MARKETING_LEGACY,
  SITE_SETTING_KEYS.PAYMENT_PRICES_LEGACY,
]);
