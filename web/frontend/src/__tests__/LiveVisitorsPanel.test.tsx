/**
 * Yönetim paneli "Şu an sitede" canlı listesi: üyenin adı görünür, misafir "Misafir" yazar,
 * sayfa okunur ada çevrilir, son sunucu işlemi gösterilir.
 */
import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, waitFor, cleanup } from "@testing-library/react";

vi.mock("../api/saasHttp", () => ({
  saasFetch: vi.fn(async () => ({
    ok: true,
    json: async () => ({
      windowMinutes: 5,
      generatedAt: new Date().toISOString(),
      total: 2,
      members: 1,
      guests: 1,
      visitors: [
        {
          sessionId: "s1",
          who: "Ayşe Yılmaz",
          isMember: true,
          path: "/tools/pdf-birlestir",
          firstSeenAt: new Date(Date.now() - 4 * 60000).toISOString(),
          lastSeenAt: new Date(Date.now() - 20000).toISOString(),
          pageCount: 3,
          device: "telefon",
          lastOperation: { tool: "merge", status: "SUCCESS", at: new Date(Date.now() - 60000).toISOString() },
        },
        {
          sessionId: "s2",
          who: null,
          isMember: false,
          path: "/",
          firstSeenAt: new Date(Date.now() - 60000).toISOString(),
          lastSeenAt: new Date(Date.now() - 60000).toISOString(),
          pageCount: 1,
          device: "bilgisayar",
          lastOperation: null,
        },
      ],
    }),
  })),
}));

import { LiveVisitorsPanel } from "../admin/journey/LiveVisitorsPanel";

afterEach(() => cleanup());

describe("LiveVisitorsPanel", () => {
  it("üyenin adını, baktığı yeri ve son işlemini gösterir; misafiri 'Misafir' yazar", async () => {
    render(<LiveVisitorsPanel accessToken="t" />);
    await waitFor(() => expect(screen.getAllByText(/Ayşe Yılmaz/).length).toBeGreaterThan(0));
    expect(screen.getAllByText(/Araç: pdf birlestir/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/merge/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/^Misafir/).length).toBeGreaterThan(0);
    expect(screen.getByText(/1 üye, 1 misafir/)).toBeTruthy();
  });
});
