/** Duyuru çubuğu: kapatma + hatırlama, duyuru değişince yeniden görünme, hedef yoksa çizmeme. */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicPromo } from "../api/public";

let current: PublicPromo | null = null;
vi.mock("../api/public", async (orig) => ({
  ...(await orig<typeof import("../api/public")>()),
  fetchPublicPromo: vi.fn(async () => current),
}));

import { PromoStrip, PromoCard, resetPromoCache } from "../components/landing/PromoStrip";

const base: PublicPromo = {
  badgeTr: "Yeni", badgeEn: "New",
  titleTr: "PDF Tablo Büyüt geldi", titleEn: "Table Zoom is here",
  textTr: "Tabloları büyütün", textEn: "Zoom your tables",
  buttonTr: "Dene", buttonEn: "Try",
  target: "page:pricing",
};

beforeEach(() => {
  localStorage.clear();
  resetPromoCache();
  current = base;
});
afterEach(cleanup);

describe("PromoStrip", () => {
  it("duyuruyu çizer, kapatılınca bir daha göstermez", async () => {
    const { unmount } = render(<PromoStrip language="tr" />);
    expect(await screen.findByText("PDF Tablo Büyüt geldi")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Duyuruyu kapat"));
    expect(screen.queryByText("PDF Tablo Büyüt geldi")).toBeNull();
    unmount();
    resetPromoCache();
    render(<PromoStrip language="tr" />);
    await waitFor(() => expect(localStorage.getItem("nb-promo-dismissed")).toBeTruthy());
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText("PDF Tablo Büyüt geldi")).toBeNull();
  });

  it("duyuru değişince yeniden görünür", async () => {
    const first = render(<PromoStrip language="tr" />);
    await screen.findByText("PDF Tablo Büyüt geldi");
    fireEvent.click(screen.getByLabelText("Duyuruyu kapat"));
    first.unmount();
    resetPromoCache();
    current = { ...base, titleTr: "Yeni başlık" };
    render(<PromoStrip language="tr" />);
    expect(await screen.findByText("Yeni başlık")).toBeTruthy();
  });

  it("kapalıyken (null) hiçbir şey çizmez", async () => {
    current = null;
    const { container } = render(<PromoStrip language="tr" />);
    await new Promise((r) => setTimeout(r, 20));
    expect(container.firstChild).toBeNull();
  });

  it("hedef geçersizse çizmez", () => {
    const { container } = render(<PromoCard promo={{ ...base, target: "" }} language="tr" />);
    expect(container.firstChild).toBeNull();
  });

  it("önizlemede kapatma düğmesi yoktur", () => {
    render(<PromoCard promo={base} language="en" />);
    expect(screen.queryByLabelText("Dismiss announcement")).toBeNull();
    expect(screen.getByText("Try")).toBeTruthy();
  });
});
