import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = { dayKey: string; guid: string };
let rows: Row[] = [];

// Sorgudaki tür süzgecini (guid önekiyle başlayan / başlamayan) taklit eder.
vi.mock("../lib/prisma.js", () => ({
  prisma: {
    socialPost: {
      findMany: async ({ where }: { where: any }) =>
        rows.filter((r) => {
          if (!where.OR.some((o: any) => r.dayKey.startsWith(o.dayKey.startsWith))) return false;
          if (where.guid) return r.guid.startsWith(where.guid.startsWith);
          if (where.NOT) return !r.guid.startsWith(where.NOT.guid.startsWith);
          return true;
        }),
    },
  },
}));

const { facebookQuotaReason } = await import("../modules/social/social.service.js");
const { toolReelGuid } = await import("../modules/social/tool-reels.service.js");

const blog = (dayKey: string): Row => ({ dayKey, guid: `https://pdfplatform.app/tr/blog/${dayKey}` });
const reel = (dayKey: string): Row => ({ dayKey, guid: toolReelGuid("watermark") });

describe("Facebook hakları: blog ve video ayrı", () => {
  beforeEach(() => {
    rows = [];
  });

  it("bugünkü blog gönderisi videoyu engellemez, tersi de geçerli", async () => {
    rows = [blog("2026-11-30")];
    expect(await facebookQuotaReason("2026-11-30", "reel")).toBeNull();
    rows = [reel("2026-11-30")];
    expect(await facebookQuotaReason("2026-11-30", "post")).toBeNull();
  });

  it("aynı türde günde en fazla 1", async () => {
    rows = [blog("2026-11-30"), reel("2026-11-30")];
    expect(await facebookQuotaReason("2026-11-30", "post")).toContain("blog gönderisi var");
    expect(await facebookQuotaReason("2026-11-30", "reel")).toContain("video var");
  });

  it("haftalık sınır yalnız blog gönderilerini sayar", async () => {
    const days = ["2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28"];
    rows = days.map(reel);
    expect(await facebookQuotaReason("2026-11-30", "post")).toBeNull();
    expect(await facebookQuotaReason("2026-11-30", "reel")).toBeNull();
    rows = days.map(blog);
    expect(await facebookQuotaReason("2026-11-30", "post")).toContain("son 7 günde 5");
    expect(await facebookQuotaReason("2026-11-30", "reel")).toBeNull();
  });
});
