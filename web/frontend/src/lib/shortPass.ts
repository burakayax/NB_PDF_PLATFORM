import type { PlanDefinition } from "./planConfig";
import type { Language } from "../i18n/landing";

/**
 * 7 GÜNLÜK GEÇİŞ — ekran yardımcıları. Fiyat ve süre SUNUCUDAN gelir (`/api/public/runtime` →
 * pricing.shortPass; kaynağı web/api/src/lib/plan-catalogue.ts → SHORT_PASS). Burada elle rakam YOKTUR:
 * sunucu bilgiyi vermediyse kart hiç gösterilmez, ödeme özeti açılmaz.
 */
export type ShortPassInfo = { plan: string; days: number; tryGross: string };

/** Panelde "Geçişi aç" anahtarı AÇIKÇA false ise satış açıktır (varsayılan kapalı; sunucuyla aynı kural). */
export function shortPassSaleOpen(flags: { featureFlags?: Record<string, boolean> } | null | undefined): boolean {
  return flags?.featureFlags?.shortPassDisabled === false;
}

export function shortPassDays(sp: ShortPassInfo | null | undefined): number {
  return sp && Number.isFinite(sp.days) && sp.days > 0 ? sp.days : 7;
}

export function shortPassTryMinor(sp: ShortPassInfo | null | undefined): number | null {
  const n = Math.round(Number.parseFloat(String(sp?.tryGross ?? "")) * 100);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Plus plan tanımını, 7 günlük bilet fiyatıyla (aylık TL yerine) döndürür; bilgi yoksa undefined. */
export function withShortPassPrice(base: PlanDefinition, sp: ShortPassInfo | null | undefined): PlanDefinition | undefined {
  const minor = shortPassTryMinor(sp);
  if (minor == null) return undefined;
  return { ...base, pricing: { ...base.pricing, monthly: { ...base.pricing.monthly, TRY: minor } } };
}

/** "149 ₺" (kuruş yoksa yazılmaz). */
export function formatShortPassPrice(sp: ShortPassInfo | null | undefined, lang: Language): string | null {
  const minor = shortPassTryMinor(sp);
  if (minor == null) return null;
  const v = minor / 100;
  return `${v.toLocaleString(lang === "tr" ? "tr-TR" : "en-US", { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 })} ₺`;
}

/** Bu plandaki kullanıcı 7 Günlük Geçiş alabilir mi? (Sunucu kuralının ekran kopyası; asıl denetim sunucudadır.) */
export function shortPassAllowedForPlan(plan: string | null | undefined): boolean {
  const p = (plan ?? "FREE").toUpperCase();
  return p === "FREE" || p === "PLUS";
}
