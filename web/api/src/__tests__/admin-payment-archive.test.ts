/**
 * Ödeme arşivi: yalnız görünürlük işareti. Kurallar: ödenmiş/iade edilmiş kayıt onaysız arşivlenmez, toplu
 * "başarısız" yalnız başarısız/süresi dolanlara dokunur, denetim kaydı düşer, geri alma çalışır.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  checkoutFindMany: vi.fn(),
  checkoutCount: vi.fn(),
  archFindMany: vi.fn(),
  archCreateMany: vi.fn(),
  archDeleteMany: vi.fn(),
  audit: vi.fn(),
}));

vi.mock("../lib/prisma.js", () => ({
  prisma: {
    paymentCheckout: { findMany: h.checkoutFindMany, count: h.checkoutCount },
    paymentArchive: { findMany: h.archFindMany, createMany: h.archCreateMany, deleteMany: h.archDeleteMany },
  },
}));
vi.mock("../modules/admin/admin-audit.service.js", () => ({ logAdminAudit: h.audit }));

const { adminArchivePaymentsController, adminUnarchivePaymentsController } = await import("../modules/admin/payment-archive.admin.js");

async function call(fn: (req: any, res: any) => Promise<void>, body: unknown) {
  let out: any;
  const res = { json: (b: unknown) => (out = b) };
  const req = { body, authUser: { id: "adm1", email: "yonetici@x.test" } };
  await fn(req, res);
  return out;
}

describe("ödeme arşivi", () => {
  beforeEach(() => {
    Object.values(h).forEach((m) => m.mockReset());
    h.archFindMany.mockResolvedValue([]);
    h.checkoutCount.mockResolvedValue(0);
    h.checkoutFindMany.mockImplementation(async (a: any) => {
      const ids: string[] | undefined = a?.where?.conversationId?.in;
      return (ids ?? ["f1", "f2"]).map((conversationId) => ({ conversationId }));
    });
  });

  it("ödenmiş/iade kaydı onaysız arşivlenemez (409), onayla serbest", async () => {
    h.checkoutCount.mockResolvedValue(1);
    await expect(call(adminArchivePaymentsController, { conversationIds: ["a"] })).rejects.toMatchObject({ statusCode: 409 });
    expect(h.archCreateMany).not.toHaveBeenCalled();
    const r = await call(adminArchivePaymentsController, { conversationIds: ["a"], acknowledgePaid: true });
    expect(r).toMatchObject({ ok: true, archived: 1 });
    expect(h.archCreateMany).toHaveBeenCalledWith({
      data: [{ conversationId: "a", archivedByEmail: "yonetici@x.test", archivedByUserId: "adm1" }],
    });
  });

  it("denetim kaydına kim ne zaman (zaman damgası kayıtta) ve hangi siparişler yazılır", async () => {
    await call(adminArchivePaymentsController, { conversationIds: ["a", "b"] });
    expect(h.audit).toHaveBeenCalledTimes(1);
    const [actor, action, , summary, meta] = h.audit.mock.calls[0]!;
    expect(actor).toEqual({ userId: "adm1", email: "yonetici@x.test" });
    expect(action).toBe("payment.archive");
    expect(summary).toMatch(/2 ödeme/);
    expect(meta).toMatchObject({ conversationIds: ["a", "b"], count: 2 });
  });

  it("toplu 'başarısız': yalnız failed/expired aranır; ödenmişe dokunmaz", async () => {
    const r = await call(adminArchivePaymentsController, { bulk: "failed" });
    expect(r.archived).toBe(2);
    const where = h.checkoutFindMany.mock.calls[0]![0].where;
    expect(where).toEqual({ status: { in: ["failed", "expired"] } });
    expect(h.checkoutCount).not.toHaveBeenCalled();
  });

  it("zaten arşivli ve olmayan sipariş tekrar yazılmaz", async () => {
    h.archFindMany.mockResolvedValue([{ conversationId: "a" }]);
    h.checkoutFindMany.mockImplementation(async (a: any) => {
      const ids: string[] = a.where.conversationId.in;
      return ids.filter((i) => i !== "yok").map((conversationId) => ({ conversationId }));
    });
    const r = await call(adminArchivePaymentsController, { conversationIds: ["a", "b", "yok"] });
    expect(r).toMatchObject({ archived: 1, alreadyArchived: 1 });
    expect(h.archCreateMany.mock.calls[0]![0].data.map((d: any) => d.conversationId)).toEqual(["b"]);
  });

  it("geçersiz gövde 400", async () => {
    await expect(call(adminArchivePaymentsController, {})).rejects.toMatchObject({ statusCode: 400 });
    await expect(call(adminArchivePaymentsController, { conversationIds: [] })).rejects.toMatchObject({ statusCode: 400 });
  });

  it("geri alma: işareti siler ve denetim kaydı yazar", async () => {
    h.archDeleteMany.mockResolvedValue({ count: 2 });
    const r = await call(adminUnarchivePaymentsController, { conversationIds: ["a", "b"] });
    expect(r).toEqual({ ok: true, restored: 2 });
    expect(h.archDeleteMany).toHaveBeenCalledWith({ where: { conversationId: { in: ["a", "b"] } } });
    expect(h.audit.mock.calls[0]![1]).toBe("payment.unarchive");
  });
});
