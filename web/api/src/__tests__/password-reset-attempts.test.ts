/** Yeni sıfırlama kodu istenince deneme sayacı sıfırlanır; iptal edilen kodlar saatlik sınırda sayılır. */
import { describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ updateMany: vi.fn(), deleteMany: vi.fn() }));
vi.mock("../lib/prisma.js", () => ({
  prisma: {
    user: {
      findUnique: vi.fn(async () => ({ id: "u9", email: "a@x.test", passwordHash: "x", authProvider: "local", preferredLanguage: "tr" })),
    },
    passwordResetCode: {
      findFirst: vi.fn(async () => null),
      count: vi.fn(async () => 0),
      create: vi.fn(),
      updateMany: h.updateMany,
      deleteMany: h.deleteMany,
    },
    $transaction: vi.fn(async () => []),
  },
}));
vi.mock("../lib/mailer.js", () => ({ sendMail: vi.fn(async () => undefined) }));

import { requestPasswordResetCode, verifyPasswordResetCode } from "../modules/auth/password-reset.service.js";

const wrong = async (times: number) => {
  for (let i = 0; i < times; i++) await expect(verifyPasswordResetCode("a@x.test", "000000")).rejects.toThrow();
};

describe("sıfırlama kodu deneme sayacı", () => {
  it("yeni kod 5 deneme hakkıyla gelir", async () => {
    await wrong(4);
    await requestPasswordResetCode("a@x.test", "tr");
    h.updateMany.mockClear(); // yeni kod isterken eskiler zaten kapatılır
    await wrong(4);
    expect(h.updateMany).not.toHaveBeenCalled();
    await wrong(1);
    expect(h.updateMany).toHaveBeenCalledTimes(1);
    expect(h.deleteMany).not.toHaveBeenCalled();
  });
});
