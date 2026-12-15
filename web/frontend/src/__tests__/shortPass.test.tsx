import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, cleanup, fireEvent } from "@testing-library/react";

vi.mock("../contexts/CheckoutCurrencyContext", async (orig) => {
  const real = await orig<typeof import("../contexts/CheckoutCurrencyContext")>();
  return { ...real, useCheckoutCurrency: () => ({ currency: "TRY" as const, loading: false }) };
});

const settings = vi.hoisted(() => ({ pricing: undefined as unknown, flags: undefined as unknown }));
vi.mock("../contexts/SettingsContext", async (orig) => {
  const real = await orig<typeof import("../contexts/SettingsContext")>();
  return { ...real, useSettings: () => ({ pricing: settings.pricing, cards: undefined, flags: settings.flags }) as never };
});

import { PaymentSummaryModal } from "../components/dashboard/PaymentSummaryModal";
import { ShortPassCard } from "../components/pricing/ShortPassCard";
import { formatShortPassPrice, shortPassAllowedForPlan, shortPassSaleOpen, withShortPassPrice } from "../lib/shortPass";
import { PLANS } from "../lib/planConfig";

const info = { plan: "PLUS", days: 7, tryGross: "149.00" };

describe("7 Günlük Geçiş — yardımcılar (fiyat sunucudan)", () => {
  it("satış yalnız panelde AÇIKÇA false ise açık (varsayılan kapalı)", () => {
    expect(shortPassSaleOpen(undefined)).toBe(false);
    expect(shortPassSaleOpen({ featureFlags: {} })).toBe(false);
    expect(shortPassSaleOpen({ featureFlags: { shortPassDisabled: true } })).toBe(false);
    expect(shortPassSaleOpen({ featureFlags: { shortPassDisabled: false } })).toBe(true);
  });
  it("fiyat sunucu bilgisinden biçimlenir; bilgi yoksa gösterilmez", () => {
    expect(formatShortPassPrice(info, "tr")).toMatch(/^149\s?₺$/);
    expect(formatShortPassPrice({ ...info, tryGross: "199.50" }, "tr")).toMatch(/199,50/);
    expect(formatShortPassPrice(undefined, "tr")).toBeNull();
    const plus = PLANS.find((p) => p.id === "PLUS")!;
    expect(withShortPassPrice(plus, info)?.pricing.monthly.TRY).toBe(14900);
    expect(withShortPassPrice(plus, undefined)).toBeUndefined();
  });
  it("yalnız Ücretsiz ve Plus alabilir", () => {
    expect(["FREE", "PLUS", null, undefined].every((p) => shortPassAllowedForPlan(p))).toBe(true);
    expect(["STARTER", "PRO", "BUSINESS"].some((p) => shortPassAllowedForPlan(p))).toBe(false);
  });
});

describe("7 Günlük Geçiş — kart", () => {
  beforeEach(() => cleanup());
  it("kuralları açıkça yazar ve düğme çalışır", () => {
    const onSelect = vi.fn();
    render(<ShortPassCard language="tr" info={info} currentPlan="FREE" onSelect={onSelect} />);
    const text = document.body.textContent ?? "";
    expect(text).toMatch(/149/);
    expect(text).toMatch(/kendiliğinden yenilenmez/);
    expect(text).toMatch(/iade edilmez/);
    expect(text).toMatch(/kupon/i);
    fireEvent.click(screen.getByTestId("short-pass-cta"));
    expect(onSelect).toHaveBeenCalledTimes(1);
  });
  it("Pro sahibi için düğme kapalı ve neden yazılı", () => {
    const onSelect = vi.fn();
    render(<ShortPassCard language="tr" info={info} currentPlan="PRO" onSelect={onSelect} />);
    expect(screen.getByTestId("short-pass-cta")).toBeDisabled();
    expect(screen.getByTestId("short-pass-blocked").textContent).toMatch(/Pro/);
  });
});

describe("7 Günlük Geçiş — ödeme ekranı", () => {
  const realFetch = globalThis.fetch;
  let calls: Array<{ url: string; body?: string }> = [];
  beforeEach(() => {
    cleanup();
    calls = [];
    settings.pricing = { shortPass: info };
    settings.flags = { featureFlags: { shortPassDisabled: false } };
    globalThis.fetch = vi.fn(async (url: unknown, init?: { body?: unknown }) => {
      calls.push({ url: String(url), body: init?.body as string | undefined });
      if (String(url).includes("/api/billing/info")) return new Response(JSON.stringify({ billingCountryCode: "TR" }), { status: 200 });
      if (String(url).includes("/api/payments/initialize"))
        return new Response(JSON.stringify({ mode: "iyzico", token: "t", checkoutFormContent: "", paymentPageUrl: "", conversationId: "c" }), { status: 200 });
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  function renderModal() {
    return render(<PaymentSummaryModal open planId="PLUS" shortPass accessToken="t" language="tr" onClose={() => {}} onPurchaseSuccess={() => {}} />);
  }

  it("149 ₺ (KDV dahil) gösterir, kupon kutusu YOK, yenilenmez/iade edilmez yazar", async () => {
    renderModal();
    await waitFor(() => expect(document.body.textContent).toMatch(/Plus — 7 Günlük Geçiş/));
    const text = document.body.textContent ?? "";
    expect(text).toMatch(/149,00\s?₺/);
    expect(text).toMatch(/124,17/); // KDV hariç matrah
    expect(screen.getByTestId("short-pass-no-coupon")).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("CODE")).toBeNull();
    expect(text).toMatch(/otomatik yenilenmez; ücret iade edilmez/);
  });

  it("açık onay kutusu işaretlenmeden ödeme düğmesi kapalı; işaretlenince sunucuya shortPass + onay gider", async () => {
    renderModal();
    await waitFor(() => expect(screen.getByTestId("short-pass-consent")).toBeInTheDocument());
    const pay = screen.getByRole("button", { name: /Güvenli ödemeye geç/ });
    // Genel sözleşme kutusu tek başına yetmez.
    fireEvent.click(document.querySelector('input[type="checkbox"]:not([data-testid])') as HTMLInputElement);
    expect(pay).toBeDisabled();
    fireEvent.click(screen.getByTestId("short-pass-consent"));
    expect(pay).not.toBeDisabled();
    fireEvent.click(pay);
    await waitFor(() => expect(calls.some((c) => c.url.includes("/api/payments/initialize"))).toBe(true));
    const sent = JSON.parse(calls.find((c) => c.url.includes("/api/payments/initialize"))!.body!);
    expect(sent).toMatchObject({ planId: "PLUS", billingCycle: "MONTHLY", shortPass: true });
    expect(sent.couponCode).toBeUndefined();
    expect(sent.consent).toMatchObject({ termsAccepted: true, noRefundAccepted: true });
    expect(sent.consent.documentVersion).toMatch(/^\d{4}-\d{2}-\d{2}-bilet$/);
    expect(sent.applyExitIntentDiscount).toBe(false);
  });
});

describe("7 Günlük Geçiş — fatura/onay adımı", () => {
  it("iade garantisi kutusu yerine 'yenilenmez ve iade edilmez' kutusu çıkar; cayma metni bileti söyler", async () => {
    const { BillingInfoModal } = await import("../components/pricing/BillingInfoModal");
    const realFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => new Response("{}", { status: 200 })) as unknown as typeof fetch;
    cleanup();
    render(<BillingInfoModal open language="tr" accessToken="t" shortPass onClose={() => {}} onComplete={() => {}} />);
    await waitFor(() => expect(screen.getByTestId("short-pass-no-refund-box")).toBeInTheDocument());
    const text = document.body.textContent ?? "";
    expect(text).toMatch(/Bu bilet yenilenmez ve iade edilmez/);
    expect(text).not.toMatch(/7 Gün Tam İade Garantisi/);
    expect(text).toMatch(/7 gün süreli/);
    expect(text).toMatch(/cayma hakkınız sona erer/);
    globalThis.fetch = realFetch;
  });
});
