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
const launch = vi.hoisted(() => vi.fn());
vi.mock("../lib/iyzicoLaunch", () => ({ launchIyzicoCheckout: launch }));

import { PaymentSummaryModal } from "../components/dashboard/PaymentSummaryModal";

type Call = { url: string; method: string; body: Record<string, unknown> | null };
let calls: Call[] = [];
let eligible = true;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function installFetch() {
  calls = [];
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
    calls.push({ url, method: init?.method ?? "GET", body });
    if (url.includes("/api/billing/info")) return json({ billingCountryCode: "TR" });
    if (url.includes("/api/payments/exit-intent-offer")) return json({ eligible, discountPercent: eligible ? 15 : 0 });
    if (url.includes("/validate-coupon")) return json({ valid: true, discountPercent: 20 });
    if (url.includes("/api/payments/initialize"))
      return json({ mode: "iyzico", token: "t", checkoutFormContent: "", paymentPageUrl: "https://www.paytr.com/x", conversationId: "c" });
    return json({});
  }) as unknown as typeof fetch;
}

const initCalls = () => calls.filter((c) => c.url.includes("/api/payments/initialize"));
const text = () => document.body.textContent ?? "";

function renderModal(onClose = vi.fn(), props: Partial<{ seatsOnly: boolean; extraSeats: number }> = {}) {
  return render(
    <PaymentSummaryModal open planId="PRO" accessToken="t" language="tr" onClose={onClose} onPurchaseSuccess={() => {}} {...props} />,
  );
}

async function pay() {
  fireEvent.click(document.querySelector('input[type="checkbox"]') as HTMLInputElement);
  const btn = await screen.findByRole("button", { name: /Güvenli ödemeye geç/ });
  await waitFor(() => expect((btn as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(btn);
  await waitFor(() => expect(initCalls().length).toBe(1));
}

describe("PaymentSummaryModal — çıkış-niyeti %15 indirimi", () => {
  const realFetch = globalThis.fetch;
  beforeEach(() => {
    cleanup();
    eligible = true;
    launch.mockClear();
    installFetch();
  });
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  it("kapatmaya çalışınca (Esc) teklif görünür, pencere kapanmaz; özet %15 gösterir; ödemede bayrak gider, kupon gitmez", async () => {
    const onClose = vi.fn();
    renderModal(onClose);
    await waitFor(() => expect(calls.some((c) => c.url.includes("/api/billing/info"))).toBe(true));
    expect(text()).not.toMatch(/Bekleyin/);
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(text()).toMatch(/Bekleyin! Size özel %15 indirim uyguladık/));
    expect(onClose).not.toHaveBeenCalled();
    expect(text()).toMatch(/−%15/);
    expect(text()).toMatch(/İskonto \(−%15\)/);
    await pay();
    const body = initCalls()[0]!.body!;
    expect(body.applyExitIntentDiscount).toBe(true);
    expect(body.couponCode).toBeUndefined();
  });

  it("teklif tek seferliktir: ikinci kapatma pencereyi kapatır", async () => {
    const onClose = vi.fn();
    renderModal(onClose);
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(text()).toMatch(/Bekleyin/));
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(calls.filter((c) => c.url.includes("exit-intent-offer")).length).toBe(1);
  });

  it("sunucu uygun değil derse teklif çıkmaz, pencere kapanır, indirim bayrağı gitmez", async () => {
    eligible = false;
    const onClose = vi.fn();
    renderModal(onClose);
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(text()).not.toMatch(/Bekleyin/);
    await pay();
    expect(initCalls()[0]!.body!.applyExitIntentDiscount).toBe(false);
  });

  it("yalnız ek koltuk alımında teklif sorulmaz", async () => {
    const onClose = vi.fn();
    renderModal(onClose, { seatsOnly: true, extraSeats: 2 });
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(calls.some((c) => c.url.includes("exit-intent-offer"))).toBe(false);
  });

  it("teklif sonrası kupon uygulanırsa kupon kazanır: %20 gider, çıkış indirimi gitmez, teklif başlığı kalkar", async () => {
    renderModal();
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(text()).toMatch(/Bekleyin/));
    const input = screen.getByPlaceholderText("CODE");
    fireEvent.change(input, { target: { value: "yaz20" } });
    fireEvent.click(screen.getByRole("button", { name: "Uygula" }));
    await waitFor(() => expect(text()).toMatch(/%20 indirim uygulandı/));
    expect(text()).not.toMatch(/Bekleyin/);
    expect(text()).not.toMatch(/İskonto \(−%15\)/);
    await pay();
    const body = initCalls()[0]!.body!;
    expect(body.couponCode).toBe("YAZ20");
    expect(body.applyExitIntentDiscount).toBe(false);
  });

  it("kupon alanı yazılıp boşaltılırsa %15 ekranda geri gelir (ekran ile sunucu tutarı aynı kalır)", async () => {
    renderModal();
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(text()).toMatch(/Bekleyin/));
    const input = screen.getByPlaceholderText("CODE");
    fireEvent.change(input, { target: { value: "A" } });
    expect(text()).not.toMatch(/İskonto \(−%15\)/);
    fireEvent.change(input, { target: { value: "" } });
    await waitFor(() => expect(text()).toMatch(/İskonto \(−%15\)/));
    await pay();
    expect(initCalls()[0]!.body!.applyExitIntentDiscount).toBe(true);
  });
});
