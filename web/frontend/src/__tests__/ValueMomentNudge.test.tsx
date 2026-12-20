import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import { ValueMomentNudge } from "../components/tools/ValueMomentNudge";

const trackFunnelEvent = vi.fn();
vi.mock("../lib/analytics", () => ({
  trackFunnelEvent: (...a: unknown[]) => trackFunnelEvent(...a),
}));

const take = () => {
  act(() => {
    window.dispatchEvent(new Event("nb:file-downloaded"));
  });
  act(() => {
    vi.advanceTimersByTime(1000);
  });
};

/** ÜCRETSİZ HESAP DAVETİ: yalnız dosya alındıktan sonra, sonuç ekranını kapatmadan. */
describe("ValueMomentNudge", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    trackFunnelEvent.mockReset();
    localStorage.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("indirme/paylaşma olmadan, ne kadar beklenirse beklensin çıkmaz", () => {
    render(<ValueMomentNudge language="tr" />);
    act(() => {
      vi.advanceTimersByTime(10 * 60 * 1000);
    });
    expect(screen.queryByRole("region")).toBeNull();
    expect(trackFunnelEvent).not.toHaveBeenCalled();
  });

  it("indirmeden sonra sayfanın içinde belirir; pencere ya da perde değildir", () => {
    const { container } = render(<ValueMomentNudge language="tr" source="merge_success" />);
    take();
    const card = screen.getByRole("region");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(container.contains(card)).toBe(true);
    expect(card.className).not.toMatch(/(^| )(fixed|inset-0)( |$)/);
    expect(trackFunnelEvent).toHaveBeenCalledWith("sign_up_cta_shown", { source: "merge_success", variant: "after_download_contextual" });
  });

  it("dosya önceden indirildiyse (fileTaken) belirir", () => {
    render(<ValueMomentNudge language="tr" fileTaken />);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByRole("region")).toBeTruthy();
  });

  it("kapatınca 24 saat snooze'a girer ve dismiss event'i gönderir", () => {
    render(<ValueMomentNudge language="tr" source="split_success" />);
    take();
    act(() => {
      screen.getByLabelText("Kapat").click();
    });
    expect(screen.queryByRole("region")).toBeNull();
    expect(trackFunnelEvent).toHaveBeenCalledWith("sign_up_cta_dismissed", { source: "split_success", variant: "after_download_contextual" });
    expect(localStorage.getItem("nb_value_nudge_snooze_until")).not.toBeNull();
  });

  it("üye ol'a tıklayınca click event'i gönderir", () => {
    render(<ValueMomentNudge language="tr" source="udf_to_pdf_success" />);
    take();
    screen.getByText("Ücretsiz hesap aç").click();
    expect(trackFunnelEvent).toHaveBeenCalledWith("sign_up_cta_click", { source: "udf_to_pdf_success", variant: "after_download_contextual" });
  });
});

describe("ValueMomentNudge — video sonucu", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    trackFunnelEvent.mockReset();
    localStorage.clear();
  });
  afterEach(() => vi.useRealTimers());

  it("video sonucunda da aynı küçük kutu çıkar, eski büyük kart yok", () => {
    render(<ValueMomentNudge language="tr" source="video_success" />);
    take();
    expect(screen.queryByText("Bu işlemi ücretsiz yaptın 🎉")).toBeNull();
    expect(screen.getByRole("region", { name: "Ücretsiz hesap daveti" })).toBeTruthy();
    expect(trackFunnelEvent).toHaveBeenCalledWith("sign_up_cta_shown", { source: "video_success", variant: "after_download_contextual" });
  });
});
