import { getSettingWithFallback, setSetting } from "../../lib/site-config.service.js";
import { SITE_SETTING_KEYS } from "../../lib/site-setting-keys.js";

/**
 * VİTRİN DUYURUSU — ana sayfada görünen tek "yeni araç / duyuru" kartı ve düğmesi.
 * Yönetim panelinden yazılır; düğmenin gideceği yer HEDEF SEÇİCİden gelir:
 *   "tool:<araç kodu>"  → araç sayfası (araç listesi kayıtlardan otomatik gelir)
 *   "page:<anahtar>"    → site sayfası (kayıt, giriş, fiyatlar, blog…)
 *   "path:/adres"       → sitede özel adres
 *   "url:https://…"     → dış adres
 */
export type PromoConfig = {
  enabled: boolean;
  badgeTr: string;
  badgeEn: string;
  titleTr: string;
  titleEn: string;
  textTr: string;
  textEn: string;
  buttonTr: string;
  buttonEn: string;
  target: string;
};

export const PROMO_DEFAULTS: PromoConfig = {
  enabled: false,
  badgeTr: "Yeni",
  badgeEn: "New",
  titleTr: "",
  titleEn: "",
  textTr: "",
  textEn: "",
  buttonTr: "Hemen dene",
  buttonEn: "Try it now",
  target: "",
};

const LIMITS = { badge: 24, title: 80, text: 220, button: 32 } as const;
const TARGET = /^(tool:[a-z0-9-]{2,64}|page:[a-z][a-z-]{1,23}|path:\/[A-Za-z0-9/_\-.?=&#%]{0,150}|url:https:\/\/[^\s"'<>]{4,200})$/;

export function cleanPromoTarget(raw: unknown): string {
  return typeof raw === "string" && TARGET.test(raw.trim()) ? raw.trim() : "";
}

const str = (v: unknown, max: number, fallback: string) =>
  typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : fallback;

export function normalizePromo(raw: Partial<Record<keyof PromoConfig, unknown>> | null | undefined): PromoConfig {
  const r = raw ?? {};
  const d = PROMO_DEFAULTS;
  return {
    enabled: r.enabled === true,
    badgeTr: str(r.badgeTr, LIMITS.badge, d.badgeTr),
    badgeEn: str(r.badgeEn, LIMITS.badge, d.badgeEn),
    titleTr: str(r.titleTr, LIMITS.title, ""),
    titleEn: str(r.titleEn, LIMITS.title, ""),
    textTr: str(r.textTr, LIMITS.text, ""),
    textEn: str(r.textEn, LIMITS.text, ""),
    buttonTr: str(r.buttonTr, LIMITS.button, d.buttonTr),
    buttonEn: str(r.buttonEn, LIMITS.button, d.buttonEn),
    target: cleanPromoTarget(r.target),
  };
}

export async function readPromo(): Promise<PromoConfig> {
  try {
    return normalizePromo(await getSettingWithFallback<Partial<PromoConfig>>(SITE_SETTING_KEYS.PROMO, {}));
  } catch {
    return { ...PROMO_DEFAULTS };
  }
}

export async function writePromo(next: PromoConfig): Promise<PromoConfig> {
  const clean = normalizePromo(next);
  await setSetting(SITE_SETTING_KEYS.PROMO, clean);
  return clean;
}

/** Ziyaretçiye gösterilebilir mi: açık, başlık ve hedef dolu. */
export function isShowable(p: PromoConfig): boolean {
  return p.enabled && p.titleTr !== "" && p.target !== "";
}
