// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach } from "vitest";
import { CvMakerTool } from "../components/tools/cv/CvMakerTool";

afterEach(cleanup);

describe("CV Oluştur: boş CV indirilmez", () => {
  it("form boşken PDF düğmesi indirme başlatmaz ve sarı uyarı gösterir", async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    localStorage.clear();
    class Gozlemci { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }
    vi.stubGlobal("ResizeObserver", Gozlemci);
    vi.stubGlobal("IntersectionObserver", Gozlemci);
    Object.defineProperty(document, "fonts", { configurable: true, value: { ready: Promise.resolve(), load: async () => [], add() {}, check: () => true, forEach() {}, addEventListener() {}, removeEventListener() {} } });
    render(<CvMakerTool language="tr" accessToken="x" onLogin={() => {}} onRegister={() => {}} onUpgrade={() => {}} isAdmin={false} aiComingSoon={false} />);
    const btn = (await screen.findAllByRole("button")).find((b) => /PDF olarak indir/.test(b.textContent ?? ""));
    expect(btn).toBeTruthy();
    fireEvent.click(btn!);
    const note = await screen.findByText(/Boş CV indirilemez/);
    expect(note.className).toMatch(/amber/);
    expect(click).not.toHaveBeenCalled();
  });
});
