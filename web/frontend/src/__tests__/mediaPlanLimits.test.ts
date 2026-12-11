import { afterEach, describe, expect, it } from "vitest";
import { setCurrentPlan } from "../lib/currentPlan";
import { mediaPlan } from "../lib/media/planLimits";

const MB = 1024 * 1024;

describe("video/ses paket sınırı oturumdaki plandan okunur", () => {
  afterEach(() => setCurrentPlan(null));
  it.each([
    [null, false, "GUEST", 100, 1],
    ["FREE", false, "FREE", 200, 1],
    ["STARTER", false, "STARTER", 1024, 1],
    ["PLUS", false, "PLUS", 1024, 1],
    ["PRO", false, "PRO", 2048, 25],
    ["BUSINESS", false, "BUSINESS", 2048, 50],
    ["FREE", true, "BUSINESS", 2048, 50],
  ])("%s ekip=%s", (plan, team, id, mb, batch) => {
    setCurrentPlan(plan, team);
    expect(mediaPlan()).toEqual({ id, maxBytes: mb * MB, batch });
  });
});
