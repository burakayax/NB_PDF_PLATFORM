import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ToolResultPanel } from "../components/common/ToolResultPanel";

const CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/158.0.0.0 Safari/537.36";
const OFFICE = "application/vnd.openxmlformats-officedocument.";

const panel = (filename: string, type: string) =>
  render(<ToolResultPanel blob={new Blob(["x"], { type })} filename={filename} language="tr" onClose={vi.fn()} />);

describe("Sonuç ekranı Paylaş düğmesi (Chrome)", () => {
  beforeEach(() => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(CHROME);
    // Gerçek Chrome gibi: canShare dosya türüne bakmadan "evet" der.
    Object.defineProperty(navigator, "canShare", { value: () => true, configurable: true });
    Object.defineProperty(navigator, "share", { value: vi.fn(), configurable: true });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    Reflect.deleteProperty(navigator, "canShare");
    Reflect.deleteProperty(navigator, "share");
  });

  it("PDF'te çıkar", () => {
    panel("a.pdf", "application/pdf");
    expect(screen.getByRole("button", { name: "Paylaş" })).toBeTruthy();
  });

  it.each([
    ["a.docx", `${OFFICE}wordprocessingml.document`],
    ["a.xlsx", `${OFFICE}spreadsheetml.sheet`],
    ["a.pptx", `${OFFICE}presentationml.presentation`],
    ["a.zip", "application/zip"],
  ])("%s dosyasında çıkmaz, İndir kalır", (name, type) => {
    panel(name, type);
    expect(screen.queryByRole("button", { name: "Paylaş" })).toBeNull();
    expect(screen.getByRole("button", { name: "İndir" })).toBeTruthy();
  });
});
