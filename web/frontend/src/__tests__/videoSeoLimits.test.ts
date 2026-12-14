import { describe, expect, it } from "vitest";
import { MEDIA_PLAN_LIMITS } from "../lib/planConfig";
import { formatMediaSize } from "../lib/mediaPlanLimits.mjs";
import { VIDEO_TOOL_SEO_RAW, VIDEO_TOOL_SLUGS } from "../seo/videoTools.mjs";

describe("video araç sayfası metinleri", () => {
  it("boyut sınırı cevabı paket sınırlarıyla aynı", () => {
    const gb = formatMediaSize;
    const texts = [
      `${MEDIA_PLAN_LIMITS.GUEST.fileSizeLimitMB} MB`,
      `${MEDIA_PLAN_LIMITS.FREE.fileSizeLimitMB} MB`,
      gb(MEDIA_PLAN_LIMITS.STARTER.fileSizeLimitMB),
      gb(MEDIA_PLAN_LIMITS.PRO.fileSizeLimitMB),
    ];
    const answer = VIDEO_TOOL_SEO_RAW[VIDEO_TOOL_SLUGS[0]!]!.tr.faq.at(-1)!.a;
    for (const t of texts) expect(answer).toContain(t);
  });
});
