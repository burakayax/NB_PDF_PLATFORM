import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, cleanup, fireEvent } from "@testing-library/react";

vi.mock("../contexts/CheckoutCurrencyContext", async (orig) => {
  const real = await orig<typeof import("../contexts/CheckoutCurrencyContext")>();
  return { ...real, useCheckoutCurrency: () => ({ currency: "TRY" as const, loading: false }) };
});
vi.mock("../contexts/SettingsContext", async (orig) => {
  const real = await orig<typeof import("../contexts/SettingsContext")>();
  return { ...real, useSettings: () => ({ pricing: undefined, cards: undefined, flags: undefined }) as never };
});
vi.mock("../hooks/useSettings", () => ({ useSettings: () => ({ flags: { featureFlags: { paymentsDisabled: false } } }) }));
vi.mock("../lib/priceVisibility", async (orig) => ({ ...(await orig<Record<string, unknown>>()), PRICES_HIDDEN: false }));
const payApi = vi.hoisted(() => ({ create: vi.fn(async () => ({ token: "t", checkoutFormContent: "", paymentPageUrl: "", conversationId: "c" })) }));
vi.mock("../api/payment", async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  fetchCvPasses: async () => [{ id: "cv-7d", hours: 168, priceTRY: 99, priceUSD: 5.99, popular: true, chargeCurrency: "TRY" }],
  createCvPassCheckout: payApi.create,
}));
vi.mock("../lib/iyzicoLaunch", () => ({ launchIyzicoCheckout: vi.fn() }));

import { PaymentSummaryModal } from "../components/dashboard/PaymentSummaryModal";
import { BillingInfoModal } from "../components/pricing/BillingInfoModal";
import { CvPassModal } from "../components/tools/cv/CvPassModal";
import { pricingSectionCopy } from "../i18n/pricingSection";
import { REFUND_SCOPE } from "../content/refundScope.mjs";
import { NO_REFUND_PLAN_DOCS_VERSION } from "../content/legalVersion";

describe("iade kapsamı — tek kaynak", () => {
  it("fiyat sayfası başlığı ve metni garantiyi Plus/Pro/İşletme ile sınırlar, Başlangıç ve bileti dışarıda bırakır", () => {
    const c = pricingSectionCopy("tr");
    expect(c.refundHeading).toContain(REFUND_SCOPE.tr.badgeSuffix);
    expect(c.refundBody).toContain(REFUND_SCOPE.tr.excluded);
    expect(REFUND_SCOPE.tr.excluded).toMatch(/Başlangıç/);
    expect(REFUND_SCOPE.tr.excluded).toMatch(/7 Günlük Geçiş/);
    expect(pricingSectionCopy("en").refundBody).toContain(REFUND_SCOPE.en.excluded);
  });
  it("tek kullanımlık ürün listesi (kredi paketi, CV Geçişi, bilet, tek başına koltuk) yasal metinde yer alır", async () => {
    const { legalDocuments } = await import("../content/legalContent.mjs");
    const all = JSON.stringify(legalDocuments);
    expect(all).toContain(REFUND_SCOPE.tr.singleUse.slice(0, 80));
    expect(all).toContain(REFUND_SCOPE.en.singleUse.slice(0, 80));
    expect(all).not.toMatch(/7 günün ardından kanuni bir iade yükümlülüğü doğmaz/);
  });
});

describe("Başlangıç paketi — iade edilmez kutusu ve açık onay", () => {
  const realFetch = globalThis.fetch;
  let calls: Array<{ url: string; body?: string }> = [];
  beforeEach(() => {
    cleanup();
    calls = [];
    globalThis.fetch = vi.fn(async (url: unknown, init?: { body?: unknown }) => {
      calls.push({ url: String(url), body: init?.body as string | undefined });
      if (String(url).includes("/api/billing/info")) return new Response(JSON.stringify({ billingCountryCode: "TR" }), { status: 200 });
      if (String(url).includes("/api/payments/initialize")) return new Response(JSON.stringify({ mode: "iyzico", token: "t", checkoutFormContent: "", paymentPageUrl: "", conversationId: "c" }), { status: 200 });
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;
  });
  afterEach(() => { globalThis.fetch = realFetch; });

  it("fatura adımı: Başlangıç'ta yeşil 7 gün garantisi yok, 'Bu paket iade edilmez' var; Plus'ta garanti var", async () => {
    render(<BillingInfoModal open language="tr" accessToken="t" noRefundPlan onClose={() => {}} onComplete={() => {}} />);
    await waitFor(() => expect(screen.getByTestId("short-pass-no-refund-box")).toBeInTheDocument());
    expect(document.body.textContent).toMatch(/Bu paket iade edilmez/);
    expect(document.body.textContent).not.toMatch(/7 Gün Tam İade Garantisi/);
    cleanup();
    render(<BillingInfoModal open language="tr" accessToken="t" onClose={() => {}} onComplete={() => {}} />);
    await waitFor(() => expect(document.body.textContent).toMatch(/7 Gün Tam İade Garantisi/));
    expect(screen.queryByTestId("short-pass-no-refund-box")).toBeNull();
  });

  it("ödeme özeti: Başlangıç için iade edilmez onayı olmadan ödeme düğmesi kapalı; onayla sunucuya -iadesiz sürümü gider; Plus'ta onay kutusu yok", async () => {
    render(<PaymentSummaryModal open planId="STARTER" accessToken="t" language="tr" onClose={() => {}} onPurchaseSuccess={() => {}} />);
    await waitFor(() => expect(screen.getByTestId("short-pass-consent")).toBeInTheDocument());
    const pay = screen.getByRole("button", { name: /Güvenli ödemeye geç/ });
    fireEvent.click(document.querySelector('input[type="checkbox"]:not([data-testid])') as HTMLInputElement);
    expect(pay).toBeDisabled();
    fireEvent.click(screen.getByTestId("short-pass-consent"));
    fireEvent.click(pay);
    await waitFor(() => expect(calls.some((c) => c.url.includes("/api/payments/initialize"))).toBe(true));
    const sent = JSON.parse(calls.find((c) => c.url.includes("/api/payments/initialize"))!.body!);
    expect(sent.planId).toBe("STARTER");
    expect(sent.shortPass).toBeUndefined();
    expect(sent.consent).toMatchObject({ termsAccepted: true, noRefundAccepted: true, documentVersion: NO_REFUND_PLAN_DOCS_VERSION });
    cleanup();
    render(<PaymentSummaryModal open planId="PLUS" accessToken="t" language="tr" onClose={() => {}} onPurchaseSuccess={() => {}} />);
    await waitFor(() => expect(document.body.textContent).toMatch(/Ödeme Özeti/));
    expect(screen.queryByTestId("short-pass-consent")).toBeNull();
  });
});

describe("CV Geçişi — iade yok onayı", () => {
  beforeEach(() => { cleanup(); payApi.create.mockClear(); });
  it("iki onay işaretlenmeden satın alma düğmesi kapalı; işaretlenince onay sunucuya gider", async () => {
    render(<CvPassModal language="tr" accessToken="tok" onClose={() => {}} onUpgrade={() => {}} />);
    const buy = await screen.findByRole("button", { name: "Satın Al" });
    expect(buy).toBeDisabled();
    expect(document.body.textContent).toMatch(/iade yapılmaz/);
    const links = [...screen.getByTestId("cv-pass-consent").querySelectorAll("a")];
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/legal/on-bilgilendirme", "/legal/mesafeli-satis"]);
    expect(links.every((l) => l.getAttribute("target") === "_blank")).toBe(true);
    const boxes = screen.getByTestId("cv-pass-consent").querySelectorAll("input");
    fireEvent.click(boxes[0]!);
    expect(buy).toBeDisabled();
    fireEvent.click(boxes[1]!);
    expect(buy).not.toBeDisabled();
    fireEvent.click(buy);
    await waitFor(() => expect(payApi.create).toHaveBeenCalled());
    const args = payApi.create.mock.calls[0] as unknown as [string, string, { termsAccepted: boolean; noRefundAccepted: boolean; documentVersion: string }];
    expect(args[2]).toMatchObject({ termsAccepted: true, noRefundAccepted: true });
    expect(args[2].documentVersion).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("SSS: iptal cümlesi kapsamlı", () => {
  it("fiyat SSS'sinde 'ilk 7 gün tam iade' cümlesi Başlangıç ve bileti dışarıda bırakır (tek kaynak)", async () => {
    const src = (await import("node:fs")).readFileSync("src/i18n/pricingFaq.ts", "utf8");
    expect(src).not.toMatch(/ilk 7 gün tam iade, sonrasında/);
    expect(src).toContain("REFUND_SCOPE.tr.cancelRefund");
    expect(REFUND_SCOPE.tr.cancelRefund).toMatch(/Başlangıç paketi ve 7 Günlük Geçiş iade edilmez/);
    expect(REFUND_SCOPE.en.cancelRefund).toMatch(/Starter plan and the 7-Day Pass are not refundable/);
  });
});

import { upgradeModalCopy } from "../i18n/upgradeModal";
describe("yükseltme penceresi iade metni kapsamlı", () => {
  it("TR ve EN iade alt metni tek kaynaktaki kapsamı içerir", () => {
    expect(upgradeModalCopy("tr").refundSub).toContain(REFUND_SCOPE.tr.badgeSuffix);
    expect(upgradeModalCopy("en").refundSub).toContain(REFUND_SCOPE.en.badgeSuffix);
  });
});
