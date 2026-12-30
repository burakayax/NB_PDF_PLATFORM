/**
 * BUSINESS KURALLARI — gerçek (deneme) veritabanında uçtan uca senaryolar.
 *
 * 2026-12-01 denetiminde bulunan açıkların geri gelmemesi için: süre/iade sonrası ekip kapanmalı,
 * yapay zekâ ve imza hakkı ekip havuzu olmalı, üye değiştirmek hak doğurmamalı, koltuk paketle
 * bitmeli, toplu işlemde her dosya sayılmalı.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("../modules/email/teamEmails.js", () => ({
  sendTeamInviteEmail: vi.fn(),
  sendInviteReminderEmail: vi.fn(),
  sendUsageLimitWarningEmail: vi.fn(),
  sendSubscriptionExpiryWarningEmail: vi.fn(),
  sendWeeklyTeamSummaryEmail: vi.fn(),
}));

// SQLite geçiş dosyaları güncel şemanın gerisinde olduğu için test kendi geçici veritabanını
// doğrudan güncel şemadan kurar; geliştirme/CI veritabanına dokunmaz.
const apiRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const dbDir = mkdtempSync(join(tmpdir(), "nbpdf-biz-"));
process.env.DATABASE_URL = `file:${join(dbDir, "biz.db").split(sep).join("/")}`;
execFileSync(process.execPath, [join(apiRoot, "node_modules", "prisma", "build", "index.js"), "db", "push"], {
  cwd: apiRoot,
  env: process.env,
  stdio: "pipe",
});

const { prisma } = await import("../lib/prisma.js");
const { syncTeamEntitlement, syncAllTeams } = await import("../lib/team-entitlement.js");
const { acceptTeamInvite, createTeamForOwner, inviteTeamMember, revokeTeamMember, getTeamDashboard, sendInviteReminders } = await import(
  "../modules/team/team.service.js"
);
const { reserveAiQuota, getAiQuota, refundAiQuota, reservePurchasedCredits, refundPurchasedCredits } = await import(
  "../modules/ai/ai.quota.js"
);
const { checkQuota, checkAndIncrementQuota, chargeExtraOperations, getQuotaSummary } = await import("../lib/quota.js");
const { sendInviteReminderEmail } = await import("../modules/email/teamEmails.js");
const { ensurePaidSubscriptionActiveOrDowngrade } = await import("../modules/subscription/subscription.service.js");
const { PLAN_LIMITS } = await import("../lib/plan-catalogue.js");
const { applyRefundToAccount, nextSubscriptionExpiry } = await import("../modules/payment/subscription-period.js");
const { purgeUserDataBeforeDelete } = await import("../lib/account-purge.js");
const { imzaKontenjani } = await import("../modules/signature/signature.service.js");

const DAY = 24 * 60 * 60 * 1000;
const run = `biz-${Date.now()}`;
let seq = 0;
const userIds: string[] = [];
const orgIds: string[] = [];

async function makeUser(plan: "FREE" | "PRO" | "BUSINESS", days = 30) {
  seq += 1;
  const org = await prisma.organization.create({
    data: {
      name: `${run}-${seq}`,
      slug: `${run}-${seq}`,
      plan,
      monthlyOperationLimit: plan === "BUSINESS" ? 5000 : plan === "PRO" ? 1000 : 30,
      fileSizeLimitMB: plan === "FREE" ? 80 : 500,
      batchLimit: plan === "FREE" ? 0 : 25,
      subscriptionStatus: plan === "FREE" ? "none" : "active",
      subscriptionExpiry: plan === "FREE" ? null : new Date(Date.now() + days * DAY),
    },
  });
  orgIds.push(org.id);
  const user = await prisma.user.create({
    data: { email: `${run}-${seq}@example.test`, passwordHash: "x", plan, organizationId: org.id },
  });
  userIds.push(user.id);
  return { user, org };
}

async function makeTeam(memberCount: number) {
  const owner = await makeUser("BUSINESS");
  const team = await createTeamForOwner(owner.user.id, "Deneme");
  const members = [];
  for (let i = 0; i < memberCount; i += 1) members.push(await addMember(team.id));
  return { owner, team, members };
}

async function addMember(teamId: string, existing?: Awaited<ReturnType<typeof makeUser>>) {
  const m = existing ?? (await makeUser("FREE"));
  const invite = await inviteTeamMember(teamId, m.user.email, "Sahip", "Ekip");
  const row = await acceptTeamInvite(invite.inviteToken!, m.user.id);
  return { ...m, memberRowId: row.id };
}

const planOf = async (id: string) => (await prisma.user.findUniqueOrThrow({ where: { id } })).plan;
const expireOrg = (id: string) =>
  prisma.organization.update({ where: { id }, data: { subscriptionExpiry: new Date(Date.now() - DAY) } });

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.$disconnect();
  try {
    rmSync(dbDir, { recursive: true, force: true });
  } catch {
    /* Windows dosyayı kısa süre kilitli tutabilir */
  }
});

describe("ekip hakkı sahibin paketine bağlıdır", () => {
  it("süre bitince üyeler Business'tan çıkar; yenilenince geri gelir", async () => {
    const { owner, members } = await makeTeam(2);
    await expireOrg(owner.org.id);

    // Eşitleme henüz çalışmasa bile ekip havuzu kullanılamaz.
    const before = await getQuotaSummary(members[0]!.user.id);
    expect(before?.plan).toBe("FREE");

    await syncAllTeams();
    for (const m of members) expect(await planOf(m.user.id)).toBe("FREE");

    await prisma.organization.update({
      where: { id: owner.org.id },
      data: { subscriptionExpiry: new Date(Date.now() + 30 * DAY) },
    });
    await syncTeamEntitlement(owner.user.id);
    for (const m of members) expect(await planOf(m.user.id)).toBe("BUSINESS");
  });

  it("tam iade ekibi kapatır ve ek koltukları siler", async () => {
    const { owner, team, members } = await makeTeam(1);
    await prisma.team.update({ where: { id: team.id }, data: { extraSeats: 3 } });
    await prisma.$transaction((tx) =>
      applyRefundToAccount(tx, {
        conversationId: `${run}-iade`,
        userId: owner.user.id,
        organizationId: owner.org.id,
        plan: "BUSINESS",
        seatsOnly: false,
        extraSeats: 3,
        subscriptionDays: 30,
        cvPassHours: null,
        bonusAiCredits: null,
      }),
    );
    await syncTeamEntitlement(owner.user.id);
    expect(await planOf(owner.user.id)).toBe("FREE");
    expect(await planOf(members[0]!.user.id)).toBe("FREE");
    expect((await prisma.team.findUniqueOrThrow({ where: { id: team.id } })).extraSeats).toBe(0);
  });

  it("koltuk iadesi paketi iptal etmez; fazla üye (en son katılan) askıya alınır", async () => {
    const { owner, team } = await makeTeam(4);
    await prisma.team.update({ where: { id: team.id }, data: { extraSeats: 1 } });
    const fifth = await addMember(team.id);
    await prisma.$transaction((tx) =>
      applyRefundToAccount(tx, {
        conversationId: `${run}-koltuk`,
        userId: owner.user.id,
        organizationId: owner.org.id,
        plan: "BUSINESS",
        seatsOnly: true,
        extraSeats: 1,
        subscriptionDays: 20,
        cvPassHours: null,
        bonusAiCredits: null,
      }),
    );
    const synced = await syncTeamEntitlement(owner.user.id);
    expect(await planOf(owner.user.id)).toBe("BUSINESS");
    expect(synced?.releasedUserIds).toEqual([fifth.user.id]);
    expect(await planOf(fifth.user.id)).toBe("FREE");
  });

  it("5 kişiye sahip dahildir: 5. üye davet edilemez", async () => {
    const { team } = await makeTeam(4);
    await expect(inviteTeamMember(team.id, `${run}-fazla@example.test`, "S", "E")).rejects.toThrow(
      "SEAT_LIMIT_REACHED",
    );
  });

  it("ekipten çıkan üye kendi ücretli paketine döner", async () => {
    const { owner, team } = await makeTeam(0);
    const pro = await makeUser("PRO");
    const joined = await addMember(team.id, pro);
    expect(await planOf(pro.user.id)).toBe("BUSINESS");
    await revokeTeamMember(team.id, joined.memberRowId, owner.user.id);
    expect(await planOf(pro.user.id)).toBe("PRO");
  });

  it("ekip sahibi silinmeden önce üyeler bırakılır", async () => {
    const { owner, members } = await makeTeam(1);
    await purgeUserDataBeforeDelete(owner.user.id);
    expect(await planOf(members[0]!.user.id)).toBe("FREE");
  });

  it("süresi bitmiş ekibin daveti kabul edilemez; sahip kendi ekibine katılamaz", async () => {
    const { owner, team } = await makeTeam(0);
    const guest = await makeUser("FREE");
    const invite = await inviteTeamMember(team.id, guest.user.email, "S", "E");
    await expect(acceptTeamInvite(invite.inviteToken!, owner.user.id)).rejects.toThrow("OWNER_CANNOT_JOIN_OWN_TEAM");
    await expireOrg(owner.org.id);
    await expect(acceptTeamInvite(invite.inviteToken!, guest.user.id)).rejects.toThrow("TEAM_SUBSCRIPTION_EXPIRED");
  });

  it("çıkarılan üye yeniden davet edilebilir", async () => {
    const { owner, team, members } = await makeTeam(1);
    await revokeTeamMember(team.id, members[0]!.memberRowId, owner.user.id);
    await addMember(team.id, members[0]!);
    expect(await planOf(members[0]!.user.id)).toBe("BUSINESS");
  });
});

describe("ekip havuzları", () => {
  it("yapay zekâ hakkı ekip için ortaktır ve üye değiştirmek yenilemez", async () => {
    const { owner, team, members } = await makeTeam(2);
    const [a, b] = members;
    expect((await getAiQuota(owner.user.id, "BUSINESS")).limit).toBe(200);

    expect(await reserveAiQuota(a!.user.id, "BUSINESS", "USER", "summarize", 150)).toBeTruthy();
    expect((await getAiQuota(b!.user.id, "BUSINESS")).monthlyRemaining).toBe(50);
    expect(await reserveAiQuota(b!.user.id, "BUSINESS", "USER", "chat", 50)).toBeTruthy();
    expect(await reserveAiQuota(owner.user.id, "BUSINESS", "USER", "chat", 1)).toBe(false);

    await revokeTeamMember(team.id, a!.memberRowId, owner.user.id);
    const fresh = await addMember(team.id);
    expect(await reserveAiQuota(fresh.user.id, "BUSINESS", "USER", "chat", 1)).toBe(false);

    // Ek koltuk yapay zekâ hakkı EKLEMEZ.
    await prisma.team.update({ where: { id: team.id }, data: { extraSeats: 2 } });
    expect((await getAiQuota(owner.user.id, "BUSINESS")).limit).toBe(200);
  });

  it("ekipten çıkarılan üye eski oturum anahtarıyla havuzdan harcayamaz", async () => {
    const { owner, team, members } = await makeTeam(1);
    await revokeTeamMember(team.id, members[0]!.memberRowId, owner.user.id);
    // Oturum anahtarı hâlâ "BUSINESS" der.
    expect(await reserveAiQuota(members[0]!.user.id, "BUSINESS", "USER", "chat", 1)).toBe(false);
    expect((await getAiQuota(owner.user.id, "BUSINESS")).used).toBe(0);
  });

  it("imza havuzu üye çıkarılınca sıfırlanmaz", async () => {
    const { owner, team, members } = await makeTeam(1);
    await prisma.signatureRequest.create({
      data: {
        ownerId: members[0]!.user.id,
        poolOwnerId: owner.user.id,
        title: "t",
        filename: "a.pdf",
        originalData: new Uint8Array([1]),
        originalHash: "h",
        signerEmail: "imza@example.test",
        tokenHash: `${run}-imza`,
        expiresAt: new Date(Date.now() + DAY),
      },
    });
    await revokeTeamMember(team.id, members[0]!.memberRowId, owner.user.id);
    expect((await imzaKontenjani(owner.user.id)).kullanilan).toBe(1);
  });

  it("hak denetimi geçerli paketi bildirir (yoğunlukta iş sırası buna göre): üye Business, diğerleri kendi planı", async () => {
    const { members } = await makeTeam(1);
    expect((await checkQuota(members[0]!.user.id, "compress", 1, 1)).plan).toBe("BUSINESS");
    expect((await checkQuota((await makeUser("PRO")).user.id, "compress", 1, 1)).plan).toBe("PRO");
    expect((await checkQuota((await makeUser("FREE")).user.id, "compress", 1, 1)).plan).toBe("FREE");
  });

  it("toplu işlemde her dosya sayılır ve kalan hak yetmezse başlamaz", async () => {
    const { owner, members } = await makeTeam(1);
    const uid = members[0]!.user.id;
    await prisma.organization.update({
      where: { id: owner.org.id },
      data: { currentMonthOperations: 4980, lastMonthlyReset: new Date() },
    });
    expect((await checkQuota(uid, "batch-compress", 21, 1)).allowed).toBe(false);
    expect((await checkQuota(uid, "batch-compress", 20, 1)).allowed).toBe(true);
    expect((await checkQuota(uid, "batch-pdf-to-image", 11, 1)).allowed).toBe(false);
    expect((await checkQuota(uid, "batch-compress", 51, 1)).reason).toBe("batch_limit_exceeded");

    await chargeExtraOperations(uid, 19);
    await checkAndIncrementQuota(uid, "batch-compress", 1, 0);
    const org = await prisma.organization.findUniqueOrThrow({ where: { id: owner.org.id } });
    expect(org.currentMonthOperations).toBe(5000);
  });

  it("ekip raporu sunucu ve yapay zekâ işlemlerini kaydeder", async () => {
    const { owner, team, members } = await makeTeam(1);
    await checkAndIncrementQuota(members[0]!.user.id, "pdf-to-word", 1, 0);
    await reserveAiQuota(members[0]!.user.id, "BUSINESS", "USER", "summarize");
    const dash = await getTeamDashboard(team.id, owner.user.id);
    expect(dash.members[0]!.stats.totalOps).toBe(2);
    const past = await getTeamDashboard(team.id, owner.user.id, { to: new Date(Date.now() - 10 * DAY) });
    expect(past.members[0]!.stats.totalOps).toBe(0);
  });
});

describe("abonelik süresi", () => {
  const now = Date.UTC(2026, 11, 1);
  const org = { plan: "BUSINESS", subscriptionStatus: "active", overrideExpiresAt: null };

  it("erken yenilemede kalan günler korunur", () => {
    const next = nextSubscriptionExpiry({ ...org, subscriptionExpiry: new Date(now + 10 * DAY) }, "BUSINESS", 30, now);
    expect(next.getTime()).toBe(now + 40 * DAY);
  });

  it("paket değişiminde ya da süresiz panel paketinde bugünden sayılır", () => {
    const soon = { ...org, subscriptionExpiry: new Date(now + 10 * DAY) };
    expect(nextSubscriptionExpiry(soon, "PRO", 30, now).getTime()).toBe(now + 30 * DAY);
    const forever = { ...org, subscriptionExpiry: new Date(now + 36_500 * DAY) };
    expect(nextSubscriptionExpiry(forever, "BUSINESS", 30, now).getTime()).toBe(now + 30 * DAY);
  });
});

describe("satın alınan kredi ekip sahibinde ortak havuzdur", () => {
  const bonusOf = async (id: string) => (await prisma.user.findUniqueOrThrow({ where: { id } })).bonusAiCredits;
  const setBonus = (id: string, bonusAiCredits: number) => prisma.user.update({ where: { id }, data: { bonusAiCredits } });

  it("üye, sahibin kredisiyle detaylı denetim yapabilir; iade sahibe döner", async () => {
    const { owner, members } = await makeTeam(1);
    const uid = members[0]!.user.id;
    await setBonus(owner.user.id, 125);
    await setBonus(uid, 0);
    expect((await getAiQuota(uid, "BUSINESS")).bonus).toBe(125);

    const receipt = await reservePurchasedCredits(uid, "USER", "contract-review", 90);
    expect(receipt).toBeTruthy();
    expect(await bonusOf(owner.user.id)).toBe(35);

    await refundPurchasedCredits(uid, "USER", 90, receipt || undefined);
    expect(await bonusOf(owner.user.id)).toBe(125);
    expect(await bonusOf(uid)).toBe(0);
  });

  it("havuz yetmezse üyenin kendi kredisi tamamlar; iade herkesin kendi hesabına döner", async () => {
    const { owner, members } = await makeTeam(1);
    const uid = members[0]!.user.id;
    await setBonus(owner.user.id, 60);
    await setBonus(uid, 40);

    expect(await reservePurchasedCredits(uid, "USER", "contract-review", 101)).toBe(false);
    expect([await bonusOf(owner.user.id), await bonusOf(uid)]).toEqual([60, 40]);

    const receipt = await reservePurchasedCredits(uid, "USER", "contract-review", 90);
    expect([await bonusOf(owner.user.id), await bonusOf(uid)]).toEqual([0, 10]);
    await refundPurchasedCredits(uid, "USER", 90, receipt || undefined);
    expect([await bonusOf(owner.user.id), await bonusOf(uid)]).toEqual([60, 40]);
  });

  it("aylık havuz doluyken krediden düşülen işlem hata verirse aylık sayaç değil kredi geri döner", async () => {
    const { owner, members } = await makeTeam(1);
    const uid = members[0]!.user.id;
    await setBonus(owner.user.id, 10);
    expect(await reserveAiQuota(uid, "BUSINESS", "USER", "summarize", 199)).toBeTruthy();
    const receipt = await reserveAiQuota(uid, "BUSINESS", "USER", "summarize", 5);
    expect(await bonusOf(owner.user.id)).toBe(5);
    await refundAiQuota(uid, "BUSINESS", "USER", 5, receipt || undefined);
    expect(await bonusOf(owner.user.id)).toBe(10);
    expect((await getAiQuota(uid, "BUSINESS")).used).toBe(199);
  });

  it("ekipten çıkan üye sahibin kredisini kullanamaz", async () => {
    const { owner, team, members } = await makeTeam(1);
    await setBonus(owner.user.id, 125);
    await setBonus(members[0]!.user.id, 0);
    await revokeTeamMember(team.id, members[0]!.memberRowId, owner.user.id);
    expect(await reservePurchasedCredits(members[0]!.user.id, "USER", "contract-review", 90)).toBe(false);
    expect(await bonusOf(owner.user.id)).toBe(125);
  });
});

describe("1 aylık ek koltuk", () => {
  const grant = (teamId: string, endsAt: Date, key: string) =>
    prisma.teamSeatGrant.create({ data: { teamId, seats: 1, endsAt, checkoutConversationId: key } });

  it("süresince 6. kişiyi açar; süre dolunca en son katılan askıya alınır, yeni koltukla geri gelir", async () => {
    const { owner, team } = await makeTeam(4);
    await grant(team.id, new Date(Date.now() + 30 * DAY), `${run}-ay1`);
    const sixth = await addMember(team.id);
    expect(await planOf(sixth.user.id)).toBe("BUSINESS");
    expect((await getTeamDashboard(team.id, owner.user.id)).summary.totalPeople).toBe(6);

    await prisma.teamSeatGrant.updateMany({ where: { teamId: team.id }, data: { endsAt: new Date(Date.now() - 1000) } });
    const synced = await syncTeamEntitlement(owner.user.id);
    expect(synced?.releasedUserIds).toEqual([sixth.user.id]);
    expect(await planOf(sixth.user.id)).toBe("FREE");

    await grant(team.id, new Date(Date.now() + 30 * DAY), `${run}-ay2`);
    await syncTeamEntitlement(owner.user.id);
    expect(await planOf(sixth.user.id)).toBe("BUSINESS");
  });

  it("iadesi yalnız o süreli koltuğu siler; paket koltuklarına dokunmaz", async () => {
    const { owner, team } = await makeTeam(0);
    await prisma.team.update({ where: { id: team.id }, data: { extraSeats: 2 } });
    const key = `${run}-ay-iade`;
    await grant(team.id, new Date(Date.now() + 30 * DAY), key);
    await prisma.$transaction((tx) =>
      applyRefundToAccount(tx, {
        conversationId: key,
        userId: owner.user.id,
        organizationId: owner.org.id,
        plan: "BUSINESS",
        seatsOnly: true,
        seatTerm: "MONTH",
        extraSeats: 1,
        subscriptionDays: 30,
        cvPassHours: null,
        bonusAiCredits: null,
      }),
    );
    expect(await prisma.teamSeatGrant.count({ where: { teamId: team.id } })).toBe(0);
    expect((await prisma.team.findUniqueOrThrow({ where: { id: team.id } })).extraSeats).toBe(2);
    expect(await planOf(owner.user.id)).toBe("BUSINESS");
  });
});

describe("paket bitişi ve hediye paket", () => {
  it("süresi biten ücretli paketin sınırları hesapta kalmaz", async () => {
    const { user, org } = await makeUser("PRO", -1);
    const r = await ensurePaidSubscriptionActiveOrDowngrade(user.id);
    expect(r.downgraded).toBe(true);
    const after = await prisma.organization.findUniqueOrThrow({ where: { id: org.id } });
    expect(after.plan).toBe("FREE");
    expect(after.dailyOperationLimit).toBe(PLAN_LIMITS.FREE.dailyOperationLimit);
    expect(after.monthlyOperationLimit).toBe(PLAN_LIMITS.FREE.monthlyOperationLimit);
    expect(after.fileSizeLimitMB).toBe(PLAN_LIMITS.FREE.fileSizeLimitMB);
  });

  it("aboneliği eskiden bitmiş üyeye verilen süreli paket, süresi dolana kadar kalır", async () => {
    const { user, org } = await makeUser("PRO", -10);
    await prisma.organization.update({
      where: { id: org.id },
      data: { basePlan: "FREE", overrideExpiresAt: new Date(Date.now() + 3 * DAY) },
    });
    expect((await ensurePaidSubscriptionActiveOrDowngrade(user.id)).user.plan).toBe("PRO");

    await prisma.organization.update({ where: { id: org.id }, data: { overrideExpiresAt: new Date(Date.now() - DAY) } });
    expect((await ensurePaidSubscriptionActiveOrDowngrade(user.id)).user.plan).toBe("FREE");
  });
});

describe("ekip e-postaları ve eşzamanlı işlem", () => {
  it("davet başına tek hatırlatma gider; bir gönderim hatası diğerlerini durdurmaz", async () => {
    const { user } = await makeUser("BUSINESS");
    const team = await createTeamForOwner(user.id, "Hatırlatma");
    const invite = (n: string, hours: number) =>
      prisma.teamMember.create({
        data: { teamId: team.id, inviteEmail: `${n}-${run}@example.test`, inviteToken: `${n}-${run}`, invitedAt: new Date(Date.now() - hours * 3600_000) },
      });
    await invite("yeni", 2);
    await invite("bir", 30);
    await invite("iki", 31);
    await invite("eski", 24 * 9);
    const send = vi.mocked(sendInviteReminderEmail);
    send.mockReset();
    send.mockRejectedValueOnce(new Error("posta kutusu yok"));
    await sendInviteReminders();
    const to = send.mock.calls.map(([m]) => m.recipientEmail).filter((e) => e.includes(run)).sort();
    expect(to).toEqual([`bir-${run}@example.test`, `iki-${run}@example.test`]);
  });

  it("aynı anda gelen istekler günlük sınırı aşamaz", async () => {
    const { user, org } = await makeUser("FREE");
    await prisma.organization.update({ where: { id: org.id }, data: { customDailyLimit: 2 } });
    const results = await Promise.all(Array.from({ length: 6 }, () => checkAndIncrementQuota(user.id, "merge", 1, 1)));
    expect(results.filter((r) => r.allowed)).toHaveLength(2);
  });
});
