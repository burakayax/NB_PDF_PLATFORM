import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act, fireEvent } from "@testing-library/react";
import { ToolScore } from "../components/common/ToolScore";
import { ToolRating } from "../components/common/ToolRating";
import { markToolUsed } from "../lib/toolRatingMemory";

const fetchMock = vi.fn();
const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");

beforeEach(() => {
  localStorage.clear();
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () => new Response(JSON.stringify({ ratingValue: 0, ratingCount: 0 })));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const flush = () => act(async () => {});

describe("puan yalnız kullanımdan sonra ve «Gönder» ile", () => {
  it("aracı kullanmamış ziyaretçiye yıldız gösterilmez", async () => {
    render(<ToolScore slug="kimlik" language="tr" />);
    await flush();
    expect(screen.queryByLabelText("1 yıldız ver")).toBeNull();
  });

  it("kullanınca yıldızlar sayfa yenilenmeden açılır; dokunmak göndermez, Gönder gönderir", async () => {
    render(<ToolScore slug="kimlik" language="tr" />);
    await flush();
    act(() => markToolUsed("kimlik"));
    fireEvent.click(screen.getByLabelText("1 yıldız ver"));
    await flush();
    expect(posts()).toHaveLength(0);
    fireEvent.click(screen.getByText("Gönder"));
    await flush();
    expect(posts()).toHaveLength(1);
    expect(JSON.parse(posts()[0]![1].body)).toEqual({ value: 1 });
  });

  it("sonuç ekranındaki soru da dokunuşla göndermez ve «Gönder»siz yol yoktur", async () => {
    render(<ToolRating toolSlug="kimlik" language="tr" />);
    fireEvent.click(screen.getByLabelText("1 yıldız"));
    await flush();
    expect(posts()).toHaveLength(0);
    expect(screen.queryByText("Geç")).toBeNull();
    fireEvent.click(screen.getByText("Gönder"));
    await flush();
    expect(posts()).toHaveLength(1);
  });
});
