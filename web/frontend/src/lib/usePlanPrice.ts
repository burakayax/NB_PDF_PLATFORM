import { useMemo } from "react";
import { useOptionalSettings } from "../contexts/SettingsContext";
import { useCheckoutCurrency } from "../contexts/CheckoutCurrencyContext";
import { applyPriceBook, applyTryPriceOverrides } from "./checkoutQuote";
import { PLANS, formatPrice, type PlanId } from "./planConfig";

/**
 * Bir paketin AYLIK fiyatı, kullanıcının gördüğü para biriminde ("₺129"). Fiyat defteri (panel) uygulanmış plan
 * listesinden okunur: ana sayfa kartı ve ödeme özetiyle aynı sayı. Ücretsiz plan ve okunamayan paket için null.
 */
export function usePlanPriceText(id: PlanId | null | undefined): string | null {
  const settings = useOptionalSettings();
  const { currency: checkoutCurrency } = useCheckoutCurrency();
  const pricing = settings?.pricing;
  const plans = useMemo(
    () => (pricing?.planPrices ? applyPriceBook(PLANS, pricing) : applyTryPriceOverrides(PLANS, pricing?.tryPrices)),
    [pricing],
  );
  if (!id || id === "FREE") return null;
  const plan = plans.find((p) => p.id === id);
  if (!plan) return null;
  const text = formatPrice(plan, checkoutCurrency === "TRY" ? "TRY" : "USD", "MONTHLY");
  return checkoutCurrency === "EUR" ? text.replace("$", "€") : text;
}
