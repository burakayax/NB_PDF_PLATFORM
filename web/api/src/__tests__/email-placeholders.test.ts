import { describe, expect, it, vi } from "vitest";

const findManyMock = vi.fn();
vi.mock("../lib/prisma.js", () => ({
  prisma: { user: { findMany: (...a: unknown[]) => findManyMock(...a), count: async () => 0 }, adminAuditLog: { create: async () => ({}) } },
}));
vi.mock("../modules/email/sender-identity.service.js", async (orig) => ({
  ...(await orig<typeof import("../modules/email/sender-identity.service.js")>()),
  refreshSenderIdentity: async () => ({}),
  missingSenderIdentityFields: () => [],
}));

import { findUnfilledPlaceholders, assertNoUnfilledPlaceholders } from "../lib/email-placeholders.js";
import { broadcastCampaignToAllUsers } from "../modules/admin/marketing-admin.service.js";
import { sendCampaignToUser } from "../modules/email/emailCampaign.service.js";

describe("doldurulmamış yer tutucu", () => {
  it("büyük harfli köşeli parantezleri bulur, normal köşeli parantezi bulmaz", () => {
    expect(findUnfilledPlaceholders("Kod: [KUPON KODU] ve [SON TARİH]", "x")).toEqual(["[KUPON KODU]", "[SON TARİH]"]);
    expect(findUnfilledPlaceholders("[1] kaynak, [not] ve [a]")).toEqual([]);
  });
  it("kalan yer tutucuda 400 ile reddeder", () => {
    expect(() => assertNoUnfilledPlaceholders("Konu", "<p>[KUPON KODU]</p>")).toThrow(/KUPON KODU/);
    expect(() => assertNoUnfilledPlaceholders("Konu", "<p>YAZ2024</p>")).not.toThrow();
  });
  it("toplu duyuru: yer tutucu varsa tek kullanıcı sorgulanmadan ve e-posta gitmeden reddedilir", async () => {
    findManyMock.mockReset();
    await expect(
      broadcastCampaignToAllUsers("İndirim [SON TARİH]", "<p>Kod [KUPON KODU]</p>", 40, { userId: "a", email: "a@x.test" } as never),
    ).rejects.toThrow(/Doldurulmamış/);
    expect(findManyMock).not.toHaveBeenCalled();
  });
  it("kayıtlı kampanya: yer tutucu kalmışsa kullanıcıya gönderilmez", async () => {
    const c = { subjectTr: "[KUPON KODU]", subjectEn: "s", titleTr: "t", titleEn: "t", introTr: "i", introEn: "i", bodyTr: "b", bodyEn: "b", ctaLabelTr: "c", ctaLabelEn: "c" };
    await expect(
      sendCampaignToUser(c as never, { id: "u", email: "u@x.test", name: null, firstName: null, preferredLanguage: "tr" }),
    ).rejects.toThrow();
  });
});
