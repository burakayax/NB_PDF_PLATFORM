/** 2026-12-10 güvenlik denetimi: üretimde sahte ödeme bağlanmaz, sıfırlama kodu 5 yanlışta iptal olur. */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ updateMany: vi.fn() }));
vi.mock("../lib/prisma.js", () => ({
  prisma: {
    user: { findUnique: vi.fn(async () => ({ id: "u1", passwordHash: "x", authProvider: "local" })) },
    passwordResetCode: { findFirst: vi.fn(async () => null), updateMany: h.updateMany },
  },
}));

import { verifyPasswordResetCode } from "../modules/auth/password-reset.service.js";

describe("güvenlik düzeltmeleri", () => {
  it("sahte ödeme yalnız üretim dışında bağlanır", () => {
    const app = readFileSync(new URL("../app.ts", import.meta.url), "utf8").replace(/\r\n/g, "\n");
    expect(app).toMatch(/NODE_ENV !== "production"\) \{\n {2}app\.use\(\n {4}"\/api\/fake-payment"/);
    expect(app.match(/"\/api\/fake-payment"/g)).toHaveLength(1);
  });

  it("beşinci yanlış kodda bekleyen kodlar iptal edilir", async () => {
    for (let i = 0; i < 4; i++) await expect(verifyPasswordResetCode("a@x.test", "000000")).rejects.toThrow();
    expect(h.updateMany).not.toHaveBeenCalled();
    await expect(verifyPasswordResetCode("a@x.test", "000000")).rejects.toThrow();
    expect(h.updateMany).toHaveBeenCalledTimes(1);
  });
});
