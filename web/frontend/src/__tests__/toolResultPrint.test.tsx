import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ToolResultPanel } from "../components/common/ToolResultPanel";

const UA_DESKTOP = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36";
const UA_WHATSAPP = "Mozilla/5.0 (Linux; Android 13; wv) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36";

function setEnv(ua: string, pdfViewer = true) {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(ua);
  Object.defineProperty(navigator, "pdfViewerEnabled", { value: pdfViewer, configurable: true });
  window.print = vi.fn();
}
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
const panel = (filename: string, type: string, extra: Record<string, unknown> = {}) =>
  render(<ToolResultPanel blob={new Blob(["x"], { type })} filename={filename} language="tr" onClose={vi.fn()} {...extra} />);

describe("Sonuç ekranı Yazdır düğmesi", () => {
  it("PDF sonuçta çıkar", () => {
    setEnv(UA_DESKTOP);
    panel("a.pdf", "application/pdf");
    expect(screen.getByTestId("result-print")).toBeTruthy();
  });
  it("ZIP ve Word sonuçta çıkmaz", () => {
    setEnv(UA_DESKTOP);
    panel("a.zip", "application/zip");
    expect(screen.queryByTestId("result-print")).toBeNull();
    cleanup();
    panel("a.docx", "");
    expect(screen.queryByTestId("result-print")).toBeNull();
  });
  it("video/ses ve hidePrint'te çıkmaz", () => {
    setEnv(UA_DESKTOP);
    panel("a.mp4", "video/mp4");
    expect(screen.queryByTestId("result-print")).toBeNull();
    cleanup();
    panel("a.pdf", "application/pdf", { hidePrint: true });
    expect(screen.queryByTestId("result-print")).toBeNull();
  });
  it("görselde yalnız kayıtlı araçta çıkar", () => {
    setEnv(UA_DESKTOP);
    panel("a.png", "image/png", { ratingToolSlug: "resim-donusturucu" });
    expect(screen.queryByTestId("result-print")).toBeNull();
    cleanup();
    panel("a.png", "image/png");
    expect(screen.queryByTestId("result-print")).toBeNull();
    cleanup();
    panel("a.png", "image/png", { ratingToolSlug: "kontak-sayfasi" });
    expect(screen.getByTestId("result-print")).toBeTruthy();
  });
  it("uygulama içi tarayıcıda çıkmaz; dosya işlemleri gizliyse de çıkmaz", () => {
    setEnv(UA_WHATSAPP);
    panel("a.pdf", "application/pdf");
    expect(screen.queryByTestId("result-print")).toBeNull();
    cleanup();
    setEnv(UA_DESKTOP);
    panel("a.pdf", "application/pdf", { hideFileActions: true });
    expect(screen.queryByTestId("result-print")).toBeNull();
  });
});
