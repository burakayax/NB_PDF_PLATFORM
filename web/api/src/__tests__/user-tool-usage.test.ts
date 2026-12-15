import { describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ ops: vi.fn(), ai: vi.fn(), views: vi.fn(), events: vi.fn() }));
vi.mock("../lib/prisma.js", () => ({
  prisma: {
    operationLog: { findMany: h.ops },
    aiRequestLog: { findMany: h.ai },
    pageView: { findMany: h.views },
    userJourneyEvent: { findMany: h.events },
  },
}));
vi.mock("../lib/quota.js", () => ({ operationWeight: (t: string) => (t === "pdf-to-word" ? 2 : 1) }));

const { attributeSessionEvents, loadUserToolUsage, parseOnDevice } = await import("../modules/admin/user-tool-usage.js");

const d = (s: string) => new Date(s);
const ev = (id: string, sessionId: string, at: string, userId: string | null = null) => ({ id, sessionId, createdAt: d(at), userId, toolId: "merge-pdf", extra: '{"on_device":true}' });

describe("kullanıcı araç kullanımı", () => {
  it("on_device bayrağını okur", () => {
    expect(parseOnDevice('{"on_device":true}')).toBe(true);
    expect(parseOnDevice('{"on_device":false}')).toBe(false);
    expect(parseOnDevice(null)).toBe(false);
    expect(parseOnDevice("bozuk{")).toBe(false);
  });

  it("kimliksiz olay, aynı oturumda hemen öncesindeki sayfa görüntülemesi kullanıcıya aitse ona yazılır", () => {
    const views = [{ sessionId: "s1", createdAt: d("2026-12-15T10:00:00Z"), userId: "U" }];
    expect(attributeSessionEvents([ev("1", "s1", "2026-12-15T10:05:00Z")], views, "U").length).toBe(1);
  });

  it("misafir görüntülemesinden sonra, başka kullanıcıdan sonra veya 6 saatten eski görüntülemeyle yazılmaz", () => {
    const views = [
      { sessionId: "s1", createdAt: d("2026-12-15T10:00:00Z"), userId: "U" },
      { sessionId: "s1", createdAt: d("2026-12-15T11:00:00Z"), userId: null },
      { sessionId: "s2", createdAt: d("2026-12-15T10:00:00Z"), userId: "BASKA" },
      { sessionId: "s3", createdAt: d("2026-12-14T01:00:00Z"), userId: "U" },
    ];
    expect(attributeSessionEvents([ev("a", "s1", "2026-12-15T11:30:00Z")], views, "U")).toEqual([]);
    expect(attributeSessionEvents([ev("b", "s2", "2026-12-15T10:30:00Z")], views, "U")).toEqual([]);
    expect(attributeSessionEvents([ev("c", "s3", "2026-12-15T10:30:00Z")], views, "U")).toEqual([]);
  });

  it("kimlikli olay yalnız kendi kullanıcısına aittir", () => {
    expect(attributeSessionEvents([ev("x", "s", "2026-12-15T10:00:00Z", "U")], [], "U").length).toBe(1);
    expect(attributeSessionEvents([ev("y", "s", "2026-12-15T10:00:00Z", "V")], [], "U").length).toBe(0);
  });

  it("sunucu işlemi, cihaz kullanımı ve yapay zekâ birleşir, yeniden eskiye sıralanır; hak miktarı yazılır", async () => {
    h.ops.mockResolvedValue([{ toolType: "pdf-to-word", createdAt: d("2026-12-15T09:00:00Z"), fileCount: 1, isBatch: false }]);
    h.ai.mockResolvedValue([
      { op: "summarize", createdAt: d("2026-12-15T08:00:00Z"), units: 1, status: "DONE", refunded: false },
      { op: "chat", createdAt: d("2026-12-15T07:00:00Z"), units: 1, status: "FAILED", refunded: true },
    ]);
    h.views.mockImplementation(async (a: any) =>
      a.where.userId === "U"
        ? [{ sessionId: "s1" }]
        : [{ sessionId: "s1", createdAt: d("2026-12-15T09:30:00Z"), userId: "U" }],
    );
    h.events.mockResolvedValue([
      { ...ev("1", "s1", "2026-12-15T10:00:00Z"), extra: '{"on_device":true}' },
      { ...ev("2", "s1", "2026-12-15T10:01:00Z"), extra: '{"on_device":false}' },
    ]);
    const out = await loadUserToolUsage("U");
    expect(out.map((o) => `${o.kind}:${o.toolId}:${o.units}`)).toEqual([
      "device:merge-pdf:0",
      "server:pdf-to-word:2",
      "ai:summarize:1",
      "ai:chat:0",
    ]);
  });
});
