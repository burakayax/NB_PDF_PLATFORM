import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const putPricing = vi.fn(async () => undefined);
const putOverride = vi.fn(async () => undefined);
const putLimits = vi.fn(async () => undefined);

vi.mock("../api/admin", () => ({
  fetchAdminPlans: vi.fn(async () => ({
    plans: ["FREE", "STARTER", "PLUS", "PRO", "BUSINESS"].map((name) => ({
      name,
      displayName: name,
      description: `${name} açıklama`,
      dailyLimit: name === "FREE" ? 3 : null,
      allowedFeatures: ["merge", "compress"],
      multiUser: name === "BUSINESS",
    })),
    checkoutStats: { PRO: { completed: 4, pending: 1 } },
    marketing: {},
    plansOverride: {},
    // Panelde ESKİ bir Pro fiyatı kayıtlı → sapma uyarısı çıkmalı
    paymentPrices: { PRO: "399.00", BUSINESS: "1499.00", PRO_ANNUAL: "3600.00" },
    priceBook: {
      plans: {
        STARTER: { tryGrossMonthly: "129.00", tryGrossYearly: "1290.00", usdMonthly: "4.99", usdYearly: "49.92" },
        PLUS: { tryGrossMonthly: "279.00", tryGrossYearly: "2400.00", usdMonthly: "7.99", usdYearly: "72.00" },
        PRO: { tryGrossMonthly: "399.00", tryGrossYearly: "3600.00", usdMonthly: "12.99", usdYearly: "108.00" },
        BUSINESS: { tryGrossMonthly: "1499.00", tryGrossYearly: "15000.00", usdMonthly: "49.99", usdYearly: "504.00" },
      },
      extraSeat: { tryGrossMonthly: "299.00", usdMonthly: "9.99" },
    },
    featureCatalog: ["merge", "compress", "split"],
    catalogue: {
      prices: {
        STARTER: { tryGrossMonthly: "129.00", tryGrossYearly: "1290.00", usdMonthly: "4.99", usdYearly: "49.92" },
        PLUS: { tryGrossMonthly: "279.00", tryGrossYearly: "2400.00", usdMonthly: "7.99", usdYearly: "72.00" },
        PRO: { tryGrossMonthly: "449.00", tryGrossYearly: "3600.00", usdMonthly: "12.99", usdYearly: "108.00" },
        BUSINESS: { tryGrossMonthly: "1499.00", tryGrossYearly: "15000.00", usdMonthly: "49.99", usdYearly: "504.00" },
      },
      limits: {
        FREE: { dailyOperationLimit: 3, monthlyOperationLimit: 30, fileSizeLimitMB: 80, batchLimit: 1 },
        STARTER: { dailyOperationLimit: 25, monthlyOperationLimit: 250, fileSizeLimitMB: 150, batchLimit: 1 },
        PLUS: { dailyOperationLimit: null, monthlyOperationLimit: 600, fileSizeLimitMB: 250, batchLimit: 5 },
        PRO: { dailyOperationLimit: null, monthlyOperationLimit: 1000, fileSizeLimitMB: 500, batchLimit: 25 },
        BUSINESS: { dailyOperationLimit: null, monthlyOperationLimit: 5000, fileSizeLimitMB: 1000, batchLimit: 100 },
      },
      aiMonthlyCredits: { FREE: 0, STARTER: 5, PLUS: 15, PRO: 40, BUSINESS: 100 },
      extraSeat: { tryGrossMonthly: "299.00", usdMonthly: "9.99" },
      team: { includedSeats: 5, maxTotalSeats: 50, extraSeatMonthlyOps: 1000, signatureRequestsBase: 300, extraSeatSignatureRequests: 60 },
      yearlyPlans: ["PLUS", "PRO", "BUSINESS"],
      vatRate: 0.2,
    },
  })),
  putAdminPlanPricing: (...a: unknown[]) => putPricing(...(a as [])),
  putAdminPlansOverride: (...a: unknown[]) => putOverride(...(a as [])),
  putAdminPlanLimits: (...a: unknown[]) => putLimits(...(a as [])),
  putAdminPackagesMarketing: vi.fn(async () => undefined),
}));

import { PackagesTab } from "../admin/packages/PackagesTab";

// Canlı kart önizlemesi sitenin ayarlar sağlayıcısını ister; burada yalnız çizildiği doğrulanır.
vi.mock("../components/ui/pricing-section", () => ({ PlanCardPreview: () => <div data-testid="kart-onizleme" /> }));

describe("Paket ve fiyat ekranı", () => {
  beforeEach(() => {
    putPricing.mockClear();
    putOverride.mockClear();
    putLimits.mockClear();
  });

  it("beş planın hepsini ve TL + USD fiyatlarını gösterir; kodla farklı kaydı uyarır", async () => {
    render(<PackagesTab accessToken="t" />);
    await screen.findByText("Paket ve fiyat");
    for (const n of ["Ücretsiz", "Başlangıç", "Plus", "Pro", "İşletme"]) {
      expect(screen.getAllByText(n).length).toBeGreaterThan(0);
    }
    expect(screen.getByDisplayValue("129.00")).toBeTruthy(); // Başlangıç TL — artık düzenlenebilir
    expect(screen.getByDisplayValue("7.99")).toBeTruthy(); // Plus USD
    expect(screen.getByDisplayValue("9.99")).toBeTruthy(); // ek koltuk USD
    expect(screen.getByText(/koddaki? tanımlı güncel fiyattan farklı|kodda tanımlı güncel fiyattan farklı/)).toBeTruthy();
  });

  it("Plus USD fiyatı değiştirilip kaydedilir; tüm planların TL+USD defteri gönderilir", async () => {
    const user = userEvent.setup();
    render(<PackagesTab accessToken="t" />);
    await screen.findByText("Paket ve fiyat");
    await user.click(screen.getByText("Güncel fiyatları yükle")); // eski Pro 399 → koddaki 449
    const plusUsd = screen.getByDisplayValue("7.99");
    await user.clear(plusUsd);
    await user.type(plusUsd, "8.49");
    await user.click(screen.getByText("Fiyatları kaydet"));
    await user.click(await screen.findByText("Evet, kaydet"));
    await waitFor(() => expect(putPricing).toHaveBeenCalledTimes(1));
    const body = (putPricing.mock.calls[0] as unknown[])[1] as {
      plans: Record<string, Record<string, string>>;
      extraSeat: Record<string, string>;
    };
    expect(body.plans.PRO.tryGrossMonthly).toBe("449.00");
    expect(body.plans.PLUS.usdMonthly).toBe("8.49");
    expect(body.plans.STARTER.tryGrossMonthly).toBe("129.00");
    expect(body.plans.BUSINESS.usdYearly).toBe("504.00");
    expect(body.extraSeat).toEqual({ tryGrossMonthly: "299.00", usdMonthly: "9.99" });
  });

  it("erişim sekmesi misafir + beş plan sütunu gösterir ve yalnız değişen planı kaydeder", async () => {
    const user = userEvent.setup();
    render(<PackagesTab accessToken="t" />);
    await screen.findByText("Paket ve fiyat");
    await user.click(screen.getByText("Araç erişimi"));
    expect(screen.getByText("Hangi araç kimde açık?")).toBeTruthy();
    const boxes = screen.getAllByRole("checkbox");
    // "Sayfa ayır" (split) satırı: misafir + 5 plan kutusu; Plus'ınkini aç
    const splitRow = screen.getByTestId("access-row-split");
    const rowBoxes = splitRow.querySelectorAll("input[type=checkbox]");
    expect(rowBoxes.length).toBe(6);
    expect(boxes.length).toBeGreaterThan(5);
    expect(screen.queryByText("Paket bilgileri")).toBeNull(); // işe yaramayan ad/açıklama alanları kaldırıldı
    await user.click(rowBoxes[3] as HTMLElement);
    await user.click(screen.getByText("Erişim kurallarını kaydet"));
    await waitFor(() => expect(putOverride).toHaveBeenCalledTimes(1));
    const sent = (putOverride.mock.calls[0] as unknown[])[1] as Record<string, { allowedFeatures: string[] }>;
    expect(Object.keys(sent)).toEqual(["PLUS"]); // dokunulmayan planlar dondurulmaz
    expect(sent.PLUS.allowedFeatures).toContain("split");
  });

  it("cihaz aracı kapatma: yalnız seçilen paket/misafir kaydedilir; yapay zekâ araçları değiştirilemez", async () => {
    const user = userEvent.setup();
    render(<PackagesTab accessToken="t" />);
    await screen.findByText("Paket ve fiyat");
    await user.click(screen.getByText("Araç erişimi"));
    const sign = screen.getByTestId("access-row-pdf-imzala");
    const boxes = sign.querySelectorAll("input[type=checkbox]");
    expect(boxes.length).toBe(6); // misafir + 5 paket
    for (const b of boxes) expect((b as HTMLInputElement).checked).toBe(true); // varsayılan: hepsi açık (bugünkü durum)
    const ai = screen.getByTestId("access-row-pdf-ozetle");
    expect(ai.querySelectorAll("input[type=checkbox]").length).toBe(0); // yapay zekâ: tabloda değiştirilemez
    await user.click(boxes[0] as HTMLElement); // misafir kapat
    await user.click(boxes[1] as HTMLElement); // ücretsiz kapat
    await user.click(screen.getByText("Erişim kurallarını kaydet"));
    await waitFor(() => expect(putOverride).toHaveBeenCalledTimes(1));
    const sent = (putOverride.mock.calls[0] as unknown[])[1] as Record<string, { allowedFeatures?: string[]; closedDeviceTools: string[] }>;
    expect(Object.keys(sent).sort()).toEqual(["FREE", "GUEST"]);
    expect(sent.GUEST.closedDeviceTools).toEqual(["pdf-imzala"]);
    expect(sent.FREE.closedDeviceTools).toEqual(["pdf-imzala"]);
  });

  it("misafir sınırları: varsayılan bugünkü değerler; geçersiz değer kaydedilmez, geçerli değer kaydedilir", async () => {
    const user = userEvent.setup();
    render(<PackagesTab accessToken="t" />);
    await screen.findByText("Paket ve fiyat");
    await user.click(screen.getByText("Araç erişimi"));
    const pdf = screen.getByTestId("guest-limit-pdf") as HTMLInputElement;
    expect(pdf.value).toBe("50");
    expect((screen.getByTestId("guest-limit-media") as HTMLInputElement).value).toBe("100");
    expect((screen.getByTestId("guest-limit-batch") as HTMLInputElement).value).toBe("1");
    await user.clear(pdf);
    await user.type(pdf, "5");
    await user.click(screen.getByText("Erişim kurallarını kaydet"));
    expect(putOverride).not.toHaveBeenCalled(); // 10-200 dışında
    await user.clear(pdf);
    await user.type(pdf, "90");
    await user.click(screen.getByText("Erişim kurallarını kaydet"));
    await waitFor(() => expect(putOverride).toHaveBeenCalledTimes(1));
    const sent = (putOverride.mock.calls[0] as unknown[])[1] as Record<string, { limits?: { pdfFileSizeMB: number } }>;
    expect(sent.GUEST.limits?.pdfFileSizeMB).toBe(90);
  });

  it("limitler sekmesi tüm sayıları gösterir; değişen planın limitleri kaydedilir", async () => {
    const user = userEvent.setup();
    render(<PackagesTab accessToken="t" />);
    await screen.findByText("Paket ve fiyat");
    await user.click(screen.getByText("Limitler"));
    expect(screen.getAllByText("Aylık sunucu işlemi").length).toBeGreaterThan(0);
    const monthly = screen.getAllByDisplayValue("250")[0]!; // Başlangıç aylık (ilk kart)
    await user.clear(monthly);
    await user.type(monthly, "400");
    expect(screen.getByText("Kod: 250")).toBeTruthy();
    await user.click(screen.getByText("Limitleri kaydet"));
    await user.click(await screen.findByText("Evet, kaydet"));
    await waitFor(() => expect(putLimits).toHaveBeenCalledTimes(1));
    const sent = (putLimits.mock.calls[0] as unknown[])[1] as Record<string, Record<string, unknown>>;
    expect(Object.keys(sent)).toEqual(["STARTER"]); // dokunulmayan planlar kodu izlemeye devam eder
    expect(sent.STARTER.monthlyOperationLimit).toBe(400);
    expect(sent.STARTER.dailyOperationLimit).toBe(25);
    expect(sent.STARTER.aiMonthlyCredits).toBe(5);
  });

  it("ana sayfa kartları: Ücretsiz kart da düzenlenebilir, Başlangıç araç listesi elle tutulmaz", async () => {
    const user = userEvent.setup();
    render(<PackagesTab accessToken="t" />);
    await screen.findByText("Paket ve fiyat");
    await user.click(screen.getByText("Ana sayfa kartları"));
    expect(screen.getAllByText("Ücretsiz").length).toBeGreaterThan(0);
    expect(screen.queryByText("Başlangıç kartında listelenen araçlar")).toBeNull();
    expect(screen.getByTestId("kart-onizleme")).toBeTruthy();
  });
});
