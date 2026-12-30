import { inviteMatchesEmail, withoutInviteToken } from "./invite-proof.js";
import crypto from "crypto";
import { prisma } from "../../lib/prisma.js";
import { logger } from "../../lib/file-log.js";
import { HttpError } from "../../lib/http-error.js";
import {
  sendTeamInviteEmail,
  sendInviteReminderEmail,
  sendUsageLimitWarningEmail,
  sendSubscriptionExpiryWarningEmail,
  sendWeeklyTeamSummaryEmail,
} from "../email/teamEmails.js";

import { businessMonthlyOps } from "../../lib/plan-catalogue.js";
import {
  memberSeatCapacity,
  totalExtraSeats,
  releaseTeamUser,
  syncTeamEntitlement,
  syncTeamSafely,
} from "../../lib/team-entitlement.js";
import { getSavedLimits } from "../../lib/packages-config.service.js";

export async function createTeamForOwner(
  ownerId: string,
  ownerName: string,
  db: Pick<typeof prisma, "team"> = prisma,
) {
  const existing = await db.team.findUnique({ where: { ownerId } });
  if (existing) return existing;

  return db.team.create({
    data: {
      name: `${ownerName} Ekibi`,
      ownerId,
      maxSeats: 5,
      extraSeats: 0,
      subscriptionStatus: "ACTIVE",
    },
  });
}

export async function inviteTeamMember(
  teamId: string,
  inviteEmail: string,
  patronName: string,
  teamName: string,
) {
  const team = await prisma.team.findUnique({
    where: { id: teamId },
    include: {
      members: { where: { inviteStatus: { not: "REVOKED" } } },
      seatGrants: true,
    },
  });
  if (!team) throw new HttpError(404, "Ekip bulunamadı.");

  if (team.subscriptionStatus !== "ACTIVE") throw new HttpError(403, "TEAM_SUBSCRIPTION_EXPIRED");

  // "5 kişi dahil" ekip sahibini de sayar.
  if (team.members.length >= memberSeatCapacity(team)) {
    throw new HttpError(402, "SEAT_LIMIT_REACHED");
  }

  const existing = team.members.find(
    (m) => m.inviteEmail.toLowerCase() === inviteEmail.toLowerCase(),
  );
  if (existing) throw new HttpError(409, "ALREADY_INVITED");

  const token = crypto.randomBytes(32).toString("hex");
  const member = await prisma.teamMember.create({
    data: {
      teamId,
      inviteEmail,
      inviteToken: token,
      inviteStatus: "PENDING",
    },
  });

  const inviteUrl = `${process.env["FRONTEND_ORIGIN"] ?? "https://nbpdf.com"}/team-invite?token=${token}`;
  await sendTeamInviteEmail({ patronName, teamName, inviteUrl, recipientEmail: inviteEmail });

  return member;
}

export async function acceptTeamInvite(token: string, userId: string) {
  const member = await prisma.teamMember.findUnique({
    where: { inviteToken: token },
    include: { team: true },
  });
  if (!member) throw new HttpError(404, "INVITE_NOT_FOUND");
  if (member.inviteStatus !== "PENDING") throw new HttpError(400, "INVITE_ALREADY_USED");
  // Durum veritabanındaki bayrağa değil, sahibin GERÇEK paketine göre belirlenir.
  const state = await syncTeamEntitlement(member.team.ownerId);
  if (!state?.entitled) throw new HttpError(403, "TEAM_SUBSCRIPTION_EXPIRED");

  if (member.team.ownerId === userId) throw new HttpError(400, "OWNER_CANNOT_JOIN_OWN_TEAM");
  // Davet kişiye özeldir: yalnız davet edilen adresin hesabı kabul edebilir.
  const account = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
  if (!account || !inviteMatchesEmail(member.inviteEmail, account.email)) {
    throw new HttpError(403, "INVITE_EMAIL_MISMATCH");
  }
  const ownTeam = await prisma.team.findUnique({ where: { ownerId: userId } });
  if (ownTeam?.subscriptionStatus === "ACTIVE") throw new HttpError(400, "ALREADY_TEAM_OWNER");

  // Bir kullanıcının tek üyelik satırı olabilir: başka ekipte etkinse reddet, eski kaydı boşa çıkar.
  const previous = await prisma.teamMember.findUnique({ where: { userId }, include: { team: true } });
  if (previous && previous.id !== member.id) {
    if (previous.inviteStatus === "ACCEPTED" && previous.team.subscriptionStatus === "ACTIVE") {
      throw new HttpError(400, "ALREADY_IN_ANOTHER_TEAM");
    }
    await prisma.teamMember.update({
      where: { id: previous.id },
      data: { userId: null, inviteStatus: "REVOKED", revokedAt: previous.revokedAt ?? new Date() },
    });
  }

  const seated = await prisma.teamMember.count({ where: { teamId: member.teamId, inviteStatus: "ACCEPTED" } });
  const seatGrants = await prisma.teamSeatGrant.findMany({ where: { teamId: member.teamId } });
  if (seated >= memberSeatCapacity({ ...member.team, seatGrants })) throw new HttpError(402, "SEAT_LIMIT_REACHED");

  const updated = await prisma.teamMember.update({
    where: { id: member.id },
    data: {
      userId,
      inviteStatus: "ACCEPTED",
      joinedAt: new Date(),
      inviteToken: null,
    },
  });

  await prisma.user.update({
    where: { id: userId },
    data: {
      isTeamMember: true,
      teamOwnerId: member.team.ownerId,
      plan: "BUSINESS",
      isVerified: true,
      teamMemberRole: "MEMBER",
    },
  });

  return updated;
}

export async function revokeTeamMember(teamId: string, memberId: string, ownerId: string) {
  const team = await prisma.team.findUnique({ where: { id: teamId } });
  if (!team || team.ownerId !== ownerId) throw new HttpError(403, "UNAUTHORIZED");

  const member = await prisma.teamMember.findFirst({
    where: { id: memberId, teamId },
  });
  if (!member) throw new HttpError(404, "Üye bulunamadı.");

  await prisma.teamMember.update({
    where: { id: memberId },
    data: { inviteStatus: "REVOKED", revokedAt: new Date() },
  });

  // Üye KENDİ planına döner ve ekip bağlantısı kesilir. Ödenen koltuk sayısı (extraSeats) DEĞİŞMEZ:
  // koltuk boşalır, sahibi başka birini davet edebilir. Yapay zekâ ve imza hakları ekip havuzunda
  // sayıldığı için üye değiştirmek yeni hak doğurmaz.
  if (member.userId) {
    const user = await prisma.user.findUnique({ where: { id: member.userId }, select: { teamOwnerId: true } });
    if (user?.teamOwnerId === ownerId) await releaseTeamUser(member.userId);
  }
  // Koltuk açıldıysa askıdaki üye (varsa) geri gelir.
  await syncTeamSafely(ownerId);
}

/** Rapor tarih aralığı (bitiş günü dahil). Verilmezse tüm kayıtlar. */
export type ActivityRange = { from?: Date; to?: Date };

export function activityRangeWhere(range: ActivityRange = {}) {
  const valid = (d?: Date) => (d && !Number.isNaN(d.getTime()) ? d : undefined);
  const from = valid(range.from);
  const to = valid(range.to);
  if (!from && !to) return {};
  const endOfDay = to ? new Date(to.getTime() + 24 * 60 * 60 * 1000 - 1) : undefined;
  return { createdAt: { ...(from ? { gte: from } : {}), ...(endOfDay ? { lte: endOfDay } : {}) } };
}

export async function getTeamDashboard(teamId: string, ownerId: string, range: ActivityRange = {}) {
  const team = await prisma.team.findUnique({
    where: { id: teamId },
    include: {
      seatGrants: true,
      members: {
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              updatedAt: true,
              lastLoginAt: true,
            },
          },
          activities: {
            orderBy: { createdAt: "desc" },
            take: 10,
          },
        },
      },
    },
  });

  if (!team) throw new HttpError(404, "Ekip bulunamadı.");
  if (team.ownerId !== ownerId) throw new HttpError(403, "UNAUTHORIZED");

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  const enrichedMembers = await Promise.all(
    team.members.map(async (m) => {
      const allActivities = await prisma.teamMemberActivity.findMany({
        where: { memberId: m.id, ...activityRangeWhere(range) },
        orderBy: { createdAt: "desc" },
      });
      const thisMonth = allActivities.filter((a) => a.createdAt >= monthStart);

      const toolCounts: Record<string, { name: string; count: number }> = {};
      for (const a of allActivities) {
        if (!toolCounts[a.toolId]) toolCounts[a.toolId] = { name: a.toolName, count: 0 };
        toolCounts[a.toolId]!.count += 1;
      }
      const toolBreakdown = Object.entries(toolCounts)
        .map(([toolId, { name, count }]) => ({ toolId, toolName: name, count }))
        .sort((a, b) => b.count - a.count);
      const mostUsedTool = toolBreakdown[0]?.toolName ?? null;

      const totalPages = allActivities.reduce((s, a) => s + (a.pageCount ?? 0), 0);
      const totalFileSizeGB =
        Math.round(
          (allActivities.reduce((s, a) => s + (a.fileSizeMB ?? 0), 0) / 1024) * 100,
        ) / 100;
      const lastActivity = allActivities[0]?.createdAt ?? null;

      return {
        ...m,
        stats: {
          totalOps: allActivities.length,
          thisMonthOps: thisMonth.length,
          mostUsedTool,
          totalPagesProcessed: totalPages,
          totalFileSizeGB,
          lastActivity,
          toolBreakdown,
        },
      };
    }),
  );

  const acceptedMembers = enrichedMembers.filter((m) => m.inviteStatus === "ACCEPTED");
  const summary = {
    activeMembers: acceptedMembers.length,
    // Üye koltuğu (ekip sahibi toplam kişi sayısının içindedir, burada sayılmaz).
    totalSeats: memberSeatCapacity(team),
    totalPeople: team.maxSeats + totalExtraSeats(team),
    totalOpsThisMonth: acceptedMembers.reduce((s, m) => s + m.stats.thisMonthOps, 0),
    totalPagesAllTime: acceptedMembers.reduce((s, m) => s + m.stats.totalPagesProcessed, 0),
    totalFileSizeGB:
      Math.round(
        acceptedMembers.reduce((s, m) => s + m.stats.totalFileSizeGB, 0) * 100,
      ) / 100,
  };

  // Süreli (ör. 1 aylık) koltuklardan yalnız süresi dolmamış olanlar ekrana gider.
  const seatGrants = team.seatGrants
    .filter((g) => g.endsAt.getTime() > Date.now())
    .sort((a, b) => a.endsAt.getTime() - b.endsAt.getTime())
    .map((g) => ({ seats: g.seats, endsAt: g.endsAt }));
  return { ...team, seatGrants, members: enrichedMembers.map(withoutInviteToken), summary };
}

export async function setMemberRole(
  teamId: string,
  memberId: string,
  ownerId: string,
  role: "MEMBER" | "MANAGER",
) {
  const team = await prisma.team.findUnique({ where: { id: teamId } });
  if (!team || team.ownerId !== ownerId) throw new HttpError(403, "UNAUTHORIZED");

  const member = await prisma.teamMember.findFirst({ where: { id: memberId, teamId } });
  if (!member) throw new HttpError(404, "Üye bulunamadı.");

  await prisma.teamMember.update({ where: { id: memberId }, data: { role } });

  if (member.userId) {
    await prisma.user.update({ where: { id: member.userId }, data: { teamMemberRole: role } });
  }

  return { ok: true, role };
}

export async function checkUsageAndNotify() {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  const teams = await prisma.team.findMany({
    where: { subscriptionStatus: "ACTIVE" },
    include: {
      seatGrants: true,
      owner: {
        select: {
          email: true,
          firstName: true,
          lastName: true,
          // Ekip havuzunun gerçek sayacı: sahibin org'u (üyelerin işlemleri de buraya düşer).
          organization: { select: { currentMonthOperations: true, lastMonthlyReset: true } },
        },
      },
    },
  });

  const savedBusinessBase = (await getSavedLimits())?.BUSINESS?.monthlyOperationLimit;
  for (const team of teams) {
    const org = team.owner.organization;
    // Sayaç ay başında tembel sıfırlanır; geçen aydan kalan sayı bu ayın kullanımı sayılmaz.
    const usedOps = org && org.lastMonthlyReset >= monthStart ? org.currentMonthOperations : 0;
    const poolLimit = businessMonthlyOps(totalExtraSeats(team), savedBusinessBase);
    const usageRatio = usedOps / poolLimit;
    if (usageRatio >= 0.8 && usageRatio < 1.0) {
      const patronName = [team.owner.firstName, team.owner.lastName].filter(Boolean).join(" ") || team.owner.email;
      await sendOne("usage warning", team.id, () =>
        sendUsageLimitWarningEmail({
          patronEmail: team.owner.email,
          patronName,
          teamName: team.name,
          usedOps,
          totalOps: poolLimit,
          usagePercent: Math.round(usageRatio * 100),
        }),
      );
    }
  }
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Bir alıcının e-posta hatası, sıradaki ekiplerin bildirimini durdurmasın. */
async function sendOne(job: string, teamId: string, send: () => Promise<unknown>): Promise<void> {
  try {
    await send();
  } catch (err) {
    logger.error("email", `${job} failed team=${teamId} (continuing)`, err instanceof Error ? err.message : err);
  }
}

/**
 * Davet başına TEK hatırlatma: iş günde bir çalışır, yalnız 24-48 saatlik davetleri seçer.
 * (Eskiden üst sınır yoktu; kabul edilmeyen davete her gün e-posta gidiyordu.)
 */
export async function sendInviteReminders() {
  const now = Date.now();

  const pending = await prisma.teamMember.findMany({
    where: {
      inviteStatus: "PENDING",
      invitedAt: { lte: new Date(now - DAY_MS), gt: new Date(now - 2 * DAY_MS) },
      inviteToken: { not: null },
      team: { subscriptionStatus: "ACTIVE" }, // paketi biten ekibin daveti zaten kabul edilemez
    },
    include: {
      team: {
        include: { owner: { select: { firstName: true, lastName: true, email: true } } },
      },
    },
  });

  for (const m of pending) {
    const patronName =
      [m.team.owner.firstName, m.team.owner.lastName].filter(Boolean).join(" ") ||
      m.team.owner.email;
    const inviteUrl = `${process.env["FRONTEND_ORIGIN"] ?? "https://nbpdf.com"}/team-invite?token=${m.inviteToken}`;
    await sendOne("invite reminder", m.teamId, () =>
      sendInviteReminderEmail({
        recipientEmail: m.inviteEmail,
        patronName,
        teamName: m.team.name,
        inviteUrl,
      }),
    );
  }
}

export async function sendExpiryWarnings() {
  const windows = [7, 1];

  for (const days of windows) {
    const now = new Date();
    const targetStart = new Date(now);
    targetStart.setDate(now.getDate() + days);
    targetStart.setHours(0, 0, 0, 0);
    const targetEnd = new Date(targetStart);
    targetEnd.setHours(23, 59, 59, 999);

    const teams = await prisma.team.findMany({
      where: {
        subscriptionStatus: "ACTIVE",
        subscriptionEndsAt: { gte: targetStart, lte: targetEnd },
      },
      include: {
        owner: { select: { email: true, firstName: true, lastName: true } },
        members: { where: { inviteStatus: "ACCEPTED" } },
      },
    });

    for (const team of teams) {
      const expiresAt = team.subscriptionEndsAt;
      if (!expiresAt) continue;
      const patronName =
        [team.owner.firstName, team.owner.lastName].filter(Boolean).join(" ") ||
        team.owner.email;
      await sendOne("expiry warning", team.id, () =>
        sendSubscriptionExpiryWarningEmail({
          patronEmail: team.owner.email,
          patronName,
          teamName: team.name,
          expiresAt,
          daysRemaining: days,
          activeMemberCount: team.members.length,
        }),
      );
    }
  }
}

export async function sendWeeklySummaries() {
  const weekStart = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  const teams = await prisma.team.findMany({
    where: { subscriptionStatus: "ACTIVE" },
    include: {
      owner: { select: { email: true, firstName: true, lastName: true } },
      members: {
        where: { inviteStatus: "ACCEPTED" },
        include: {
          user: { select: { firstName: true, lastName: true, email: true } },
          activities: { where: { createdAt: { gte: weekStart } } },
        },
      },
    },
  });

  for (const team of teams) {
    const memberBreakdown = team.members.map((m) => {
      const name =
        m.user
          ? [m.user.firstName, m.user.lastName].filter(Boolean).join(" ") || m.user.email
          : m.inviteEmail;
      return {
        name,
        operationCount: m.activities.length,
        pageCount: m.activities.reduce((s, a) => s + (a.pageCount ?? 0), 0),
      };
    });

    const totalOps = memberBreakdown.reduce((s, mb) => s + mb.operationCount, 0);
    if (totalOps === 0) continue;

    const totalPages = memberBreakdown.reduce((s, mb) => s + mb.pageCount, 0);

    const toolCounts: Record<string, number> = {};
    for (const m of team.members) {
      for (const a of m.activities) {
        toolCounts[a.toolName] = (toolCounts[a.toolName] ?? 0) + 1;
      }
    }
    const mostUsedTool = Object.entries(toolCounts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;

    const mostActiveMember =
      memberBreakdown.sort((a, b) => b.operationCount - a.operationCount)[0] ?? null;

    const patronName =
      [team.owner.firstName, team.owner.lastName].filter(Boolean).join(" ") ||
      team.owner.email;

    const now = new Date();
    await sendOne("weekly summary", team.id, () =>
      sendWeeklyTeamSummaryEmail({
        patronEmail: team.owner.email,
        patronName,
        teamName: team.name,
        weekStart,
        weekEnd: now,
        totalOps,
        totalPages,
        mostUsedTool,
        mostActiveMember: mostActiveMember ?? undefined,
        memberBreakdown,
      }),
    );
  }
}
