import { beforeEach, describe, expect, it, vi } from "vitest";

/** Aralık 2026 güvenlik taramasında bulunan açıkların geri gelmemesi için. */
const sendMail = vi.fn(async (_m: { html: string; text: string }) => undefined);
const updateMany = vi.fn(async (_a: unknown) => ({ count: 1 }));
const signatureFind = vi.fn();
const signatureUpdate = vi.fn();

vi.mock("../lib/mailer.js", () => ({ sendMail }));
vi.mock("../lib/password.js", () => ({ verifyPassword: async () => true, hashPassword: async () => "yeni-ozet" }));
vi.mock("../modules/demo/demo.guard.js", async (orig) => ({ ...(await orig<object>()), assertDemoMay: async () => undefined }));
vi.mock("../lib/prisma.js", () => ({
  prisma: {
    refreshToken: { updateMany },
    demoAccount: { updateMany: async () => ({ count: 0 }) },
    user: {
      findUnique: async () => ({ id: "u1", email: "a@b.co", passwordHash: "x", role: "USER", plan: "FREE", createdAt: new Date() }),
      update: async () => ({ id: "u1", email: "a@b.co", passwordHash: "y", role: "USER", plan: "FREE", createdAt: new Date() }),
    },
    signatureRequest: { findUnique: signatureFind, update: signatureUpdate },
  },
}));

beforeEach(() => vi.clearAllMocks());

describe("ekip davet e-postası", () => {
  it("isimdeki HTML'i çalıştırmaz, düz yazı olarak gösterir", async () => {
    const { sendTeamInviteEmail } = await import("../modules/email/teamEmails.js");
    await sendTeamInviteEmail({
      patronName: '<a href="https://kotu.example">Tıkla</a>',
      teamName: "<img src=x>",
      inviteUrl: "https://pdfplatform.app/team-invite?token=t",
      recipientEmail: "hedef@example.com",
    });
    const html = sendMail.mock.calls[0]![0].html;
    expect(html).not.toContain("https://kotu.example\">");
    expect(html).not.toContain("<img src=x>");
    expect(html).toContain("&lt;img src=x&gt;");
  });
});

describe("ekip CSV raporu", () => {
  it("formül gibi başlayan üye adını etkisizleştirir ve tırnağı kaçışlar", async () => {
    const { generateCSVReport } = await import("../modules/team/report.generator.js");
    const uye = {
      user: { firstName: '=HYPERLINK("http://kotu.example")', lastName: "", email: "u@example.com", updatedAt: new Date() },
      inviteEmail: "u@example.com",
      role: "MEMBER",
      inviteStatus: "ACCEPTED",
      stats: { totalOps: 0, thisMonthOps: 0, totalPagesProcessed: 0, totalFileSizeGB: 0 },
    };
    const satir = generateCSVReport({ members: [uye] } as never).split("\n")[1]!;
    expect(satir.startsWith(`"'=HYPERLINK(""http://kotu.example"")"`)).toBe(true);
  });
});

describe("şifre değişikliği", () => {
  it("bu cihaz dışındaki açık oturumları kapatır", async () => {
    const { changeUserPassword } = await import("../modules/auth/auth.service.js");
    const { hashToken } = await import("../lib/token.js");
    await changeUserPassword("u1", { currentPassword: "Eski!2345", newPassword: "Yeni!2345" } as never, "bu-cihaz");
    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: "u1", revokedAt: null, tokenHash: { not: hashToken("bu-cihaz") } },
        data: { revokedAt: expect.any(Date) },
      }),
    );
  });
});

describe("imza isteği", () => {
  it("reddedilmiş istek sonradan imzalanamaz", async () => {
    signatureFind.mockResolvedValue({ id: "i1", status: "DECLINED", deletedAt: null, expiresAt: new Date(Date.now() + 60_000) });
    const { imzayiUygula } = await import("../modules/signature/signature.service.js");
    await expect(imzayiUygula("t", { imzaPngBase64: "", imzalayanAd: "Ad Soyad", riza: true })).rejects.toMatchObject({ statusCode: 410 });
    expect(signatureUpdate).not.toHaveBeenCalled();
  });
});

describe("kanıt kayıtlarındaki IP adresi", () => {
  it("ziyaretçinin yazabildiği X-Forwarded-For başlığı doğrudan okunmaz", async () => {
    const { readFileSync, readdirSync } = await import("node:fs");
    const kok = new URL("../modules/", import.meta.url);
    const okuyan = (readdirSync(kok, { recursive: true }) as string[])
      .filter((f) => f.endsWith(".ts"))
      .filter((f) => /headers\[["']x-forwarded-for["']\]/.test(readFileSync(new URL(f.replace(/\\/g, "/"), kok), "utf8")));
    expect(okuyan).toEqual([]);
  });
});

describe("yönetim paneli dökümleri", () => {
  it("formül gibi başlayan metin zararsızlaştırılır, sayı olduğu gibi kalır", async () => {
    const { toCsv } = await import("../modules/admin/financial-export.admin.js");
    const satir = toCsv([{ eposta: "=cmd@x.com", tutar: "-12,50", adet: -3 }]).split("\r\n")[1];
    expect(satir).toBe('\'=cmd@x.com;"-12,50";-3');
  });
});

describe("sosyal medyaya video paylaşımı", () => {
  it("sunucu yalnız kendi sitemizin videosunu indirir", async () => {
    const { assertOwnReelUrl } = await import("../modules/social/reels.service.js");
    const { env } = await import("../config/env.js");
    expect(() => assertOwnReelUrl(`${new URL(env.APP_BASE_URL).origin}/a.mp4`)).not.toThrow();
    expect(() => assertOwnReelUrl("http://169.254.169.254/a.mp4")).toThrow();
  });
});
