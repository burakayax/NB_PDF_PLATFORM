import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * /api/entitlement/check: hak doldu / dosya sınırı aşıldı gibi RET kararlarında da paket bilgisi gelir ve hedef boyut
 * kapısı gerçek pakete göre hesaplanır (eskiden ret kararında paket boş kalıp ücretli üye "Başlangıç ve üstünde açık"
 * mesajını görüyordu).
 */
const canExecuteMock = vi.fn();
const summaryMock = vi.fn();
const roleMock = vi.fn();
vi.mock("../modules/entitlement/entitlement.engine.js", () => ({ canExecute: (...a: unknown[]) => canExecuteMock(...a) }));
vi.mock("../lib/quota.js", () => ({
  checkQuota: vi.fn(),
  incrementQuota: vi.fn(),
  checkAndIncrementQuota: vi.fn(),
  getQuotaSummary: (...a: unknown[]) => summaryMock(...a),
  chargeExtraOperations: vi.fn(),
  operationWeight: () => 1,
  starterPriceLabel: async () => "₺129",
}));
vi.mock("../lib/prisma.js", () => ({ prisma: { user: { findUnique: async () => ({ role: roleMock() }) } } }));
vi.mock("../lib/packages-config.service.js", async (orig) => ({
  ...(await orig<typeof import("../lib/packages-config.service.js")>()),
  getTierBook: async () => (await import("../lib/tier-book.js")).defaultTierBook(),
}));

const { entitlementCheckController } = await import("../modules/entitlement/entitlement.controller.js");

async function call() {
  let body: any;
  const res = { status: () => ({ json: (b: unknown) => (body = b) }) } as never;
  await entitlementCheckController({ authUser: { id: "u1" }, body: { toolId: "compress" } } as never, res);
  return body;
}

describe("entitlement/check paket bilgisi", () => {
  beforeEach(() => {
    canExecuteMock.mockReset();
    summaryMock.mockReset();
    roleMock.mockReturnValue("USER");
  });

  it("ret kararında (plan boş) ücretli üyenin paketi özetten alınır; hedef boyut açık kalır", async () => {
    canExecuteMock.mockResolvedValue({ allowed: false, reason: "daily_limit_reached" });
    summaryMock.mockResolvedValue({ plan: "PRO" });
    const r = await call();
    expect(r.allowed).toBe(false);
    expect(r.plan).toBe("PRO");
    expect(r.targetSizeAllowed).toBe(true);
  });

  it("ücretsiz üyede hedef boyut kapalı ve paket FREE olarak gelir", async () => {
    canExecuteMock.mockResolvedValue({ allowed: false, reason: "monthly_limit_reached" });
    summaryMock.mockResolvedValue({ plan: "FREE" });
    const r = await call();
    expect(r.plan).toBe("FREE");
    expect(r.targetSizeAllowed).toBe(false);
  });

  it("karar paket içeriyorsa ek sorgu yapılmaz", async () => {
    canExecuteMock.mockResolvedValue({ allowed: true, plan: "STARTER" });
    const r = await call();
    expect(summaryMock).not.toHaveBeenCalled();
    expect(r.plan).toBe("STARTER");
    expect(r.targetSizeAllowed).toBe(true);
  });
});
