import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup, act } from "@testing-library/react";
import { limitHint, setFileLimitMB, totalSizeLimitMessage } from "../lib/uploadLimits";
import { GuestToolCore } from "../components/tools/GuestToolCore";

vi.mock("../lib/clientPdfWorker", () => ({
  mergePdfs: vi.fn(),
  imagesToPdf: vi.fn(),
  pdfBytesToBlob: vi.fn(),
  getPdfPageCount: vi.fn(async () => 3),
  PdfEncryptedError: class extends Error {},
}));

const MB = 1024 * 1024;
// jsdom sayfa kaydirmayi desteklemez.
Element.prototype.scrollIntoView = () => {};

/** Gerçekten bellek ayırmadan istenen boyutta görünen PDF. */
function pdf(name: string, mb: number): File {
  const f = new File(["%PDF-"], name, { type: "application/pdf" });
  Object.defineProperty(f, "size", { value: Math.round(mb * MB) });
  Object.defineProperty(f, "arrayBuffer", { value: async () => new ArrayBuffer(8) });
  return f;
}

afterEach(() => {
  cleanup();
  setFileLimitMB(80);
});

describe("totalSizeLimitMessage", () => {
  it("tek tek sınırın altındaki dosyaların toplamı aşınca toplamı ve fazlalığı söyler", () => {
    const m = totalSizeLimitMessage([pdf("a.pdf", 60), pdf("b.pdf", 40)], 80, "tr")!;
    expect(m).toContain("2 dosyanın toplamı 100.0 MB");
    expect(m).toContain("tüm dosyaların toplamı");
    expect(m).toContain("en az 20.0 MB");
  });
  it("tek büyük dosyada dosyanın adını ve boyutunu söyler", () => {
    const m = totalSizeLimitMessage([pdf("rapor.pdf", 95)], 80, "tr")!;
    expect(m).toContain("«rapor.pdf» dosyası 95.0 MB");
  });
  it("sınırı kıl payı aşan toplam sınırla aynı sayı gibi görünmez", () => {
    const files = [pdf("a.pdf", 40), { name: "b.pdf", size: 40 * MB + 1 }];
    expect(totalSizeLimitMessage(files, 80, "tr")).toContain("80.1 MB");
  });
  it("tam sınırda ve sınırsız planda uyarı yok", () => {
    expect(totalSizeLimitMessage([pdf("a.pdf", 40), pdf("b.pdf", 40)], 80, "tr")).toBeNull();
    expect(totalSizeLimitMessage([pdf("a.pdf", 5000)], 999999, "tr")).toBeNull();
  });
  it.each([80, 100, 250, 500, 1000])("%i MB planında sınır toplam içindir", (limit) => {
    const half = limit / 2;
    expect(totalSizeLimitMessage([pdf("a", half), pdf("b", half)], limit, "tr")).toBeNull();
    expect(totalSizeLimitMessage([pdf("a", half), pdf("b", half + 1)], limit, "tr")).toContain(`${limit} MB sınırını aştınız`);
  });
  it("aracın kendi sınırında plan önerisi yazmaz", () => {
    expect(totalSizeLimitMessage([pdf("a", 30), pdf("b", 30)], 40, "tr", { toolCap: true })).not.toContain("plan");
  });
  it("yükleme alanı ifadesi", () => {
    expect(limitHint(80, true, "tr")).toBe("toplam 80 MB'a kadar");
    expect(limitHint(250, true, "en")).toBe("up to 250 MB in total");
    expect(limitHint(999999, true, "tr")).toBeNull();
  });
});

describe("Misafir PDF Birleştir — toplam sınır", () => {
  const add = (container: HTMLElement, files: File[]) =>
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files } });
  const mergeButton = () => screen.getByRole("button", { name: /PDF.i Birleştir/ }) as HTMLButtonElement;

  it("ilk ekranda sınırın toplam olduğunu yazar", () => {
    render(<GuestToolCore tool="merge" language="tr" />);
    expect(screen.getByText(/toplam 80 MB'a kadar/)).toBeTruthy();
  });

  it("60 + 40 MB: düğme pasif, uyarıda toplam yazar; fazlalık çıkınca uyarı kalkar", async () => {
    const { container } = render(<GuestToolCore tool="merge" language="tr" />);
    add(container, [pdf("a.pdf", 60), pdf("b.pdf", 40), pdf("c.pdf", 10)]);
    await waitFor(() => expect(screen.queryByText(/Denetleniyor/)).toBeNull());
    expect(mergeButton().disabled).toBe(true);
    expect(screen.getByTestId("total-size-warning").textContent).toContain("3 dosyanın toplamı 110.0 MB");
    fireEvent.click(screen.getAllByRole("button", { name: "Kaldır" })[1]!);
    await waitFor(() => expect(screen.queryByTestId("total-size-warning")).toBeNull());
    expect(mergeButton().disabled).toBe(false);
  });

  it("tek başına 95 MB'lık dosya da toplama girer ve düğmeyi kapatır", async () => {
    const { container } = render(<GuestToolCore tool="merge" language="tr" />);
    add(container, [pdf("a.pdf", 95), pdf("b.pdf", 1), pdf("c.pdf", 1)]);
    await waitFor(() => expect(screen.queryByText(/Denetleniyor/)).toBeNull());
    expect(mergeButton().disabled).toBe(true);
    expect(screen.getByTestId("total-size-warning").textContent).toContain("97.0 MB");
  });

  it("plan sınırı yükselince aynı kural yeni sınırla çalışır", async () => {
    act(() => setFileLimitMB(250));
    const { container } = render(<GuestToolCore tool="merge" language="tr" />);
    add(container, [pdf("a.pdf", 60), pdf("b.pdf", 40)]);
    await waitFor(() => expect(mergeButton().disabled).toBe(false));
    expect(screen.queryByTestId("total-size-warning")).toBeNull();
  });
});
