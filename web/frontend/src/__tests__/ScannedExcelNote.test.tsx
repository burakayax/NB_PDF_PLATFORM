import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ScannedExcelNote } from "../components/tools/ScannedExcelNote";

describe("ScannedExcelNote", () => {
  it("Türkçe uyarı sütunların korunamadığını söyler", () => {
    render(<ScannedExcelNote language="tr" />);
    expect(screen.getByRole("note").textContent).toContain("sütun");
  });
  it("İngilizce karşılığı var", () => {
    render(<ScannedExcelNote language="en" />);
    expect(screen.getByRole("note").textContent).toContain("columns");
  });
});
