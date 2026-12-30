import { assertDemoMay } from "../demo/demo.guard.js";
import { withoutInviteToken } from "./invite-proof.js";
import { Router } from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { requireAuth } from "../../middleware/auth.middleware.js";
import { getClientIp } from "../../middleware/api-security.middleware.js";
import { prisma } from "../../lib/prisma.js";
import { BUSINESS_TEAM } from "../../lib/plan-catalogue.js";
import {
  createTeamForOwner,
  inviteTeamMember,
  acceptTeamInvite,
  revokeTeamMember,
  getTeamDashboard,
  setMemberRole,
} from "./team.service.js";
import { generateCSVReport, generateExcelReport } from "./report.generator.js";
import { getSeatQuote, monthSeatQuote } from "../../lib/seat-pricing.js";
import { memberSeatCapacity, syncTeamSafely } from "../../lib/team-entitlement.js";

const teamRouter = Router();

const invitePreviewLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  // IPv6 adresleri ağ bazında gruplanır; tek kişi adres değiştirerek sınırı aşamasın.
  keyGenerator: (req) => ipKeyGenerator(getClientIp(req)),
  message: { message: "Too many preview requests. Try again later." },
});

// Public endpoint — no auth required
teamRouter.get("/invite/preview", invitePreviewLimiter, async (req, res) => {
  try {
    const { token } = req.query as { token?: string };
    if (!token) {
      res.status(400).json({ message: "Token gerekli." });
      return;
    }
    const member = await prisma.teamMember.findUnique({
      where: { inviteToken: token },
      include: { team: { include: { owner: { select: { firstName: true, lastName: true, email: true } } } } },
    });
    if (!member) {
      res.status(404).json({ message: "INVITE_NOT_FOUND" });
      return;
    }
    if (member.inviteStatus !== "PENDING") {
      res.status(400).json({ message: "INVITE_ALREADY_USED" });
      return;
    }
    const ownerName =
      [member.team.owner.firstName, member.team.owner.lastName].filter(Boolean).join(" ") ||
      member.team.owner.email;
    res.json({ email: member.inviteEmail, teamName: member.team.name, ownerName });
  } catch {
    res.status(500).json({ message: "Sunucu hatası." });
  }
});

teamRouter.use(requireAuth);

teamRouter.get("/dashboard", async (req, res) => {
  try {
    const userId = req.authUser!.id;
    const authUser = req.authUser!;

    // Manager: patronun teamOwnerId'si üzerinden ekibe eriş
    const dbUser = await prisma.user.findUnique({
      where: { id: userId },
      select: { teamMemberRole: true, teamOwnerId: true, plan: true, firstName: true, lastName: true, email: true },
    });
    if (dbUser?.teamMemberRole === "MANAGER" && dbUser.teamOwnerId) {
      const ownerTeam = await prisma.team.findUnique({ where: { ownerId: dbUser.teamOwnerId } });
      if (!ownerTeam) {
        res.status(404).json({ message: "Ekip bulunamadı." });
        return;
      }
      await syncTeamSafely(ownerTeam.ownerId);
      const [data, seatPurchase] = await Promise.all([
        getTeamDashboard(ownerTeam.id, ownerTeam.ownerId),
        getSeatQuote(ownerTeam.ownerId),
      ]);
      res.json({ ...data, seatPurchase, seatPurchaseMonth: monthSeatQuote(seatPurchase) });
      return;
    }

    let team = await prisma.team.findUnique({ where: { ownerId: userId } });

    if (!team) {
      const user = dbUser;
      if (user?.plan !== "BUSINESS") {
        res.status(403).json({ message: "Ekip özelliği sadece İşletme planına dahildir." });
        return;
      }
      const ownerName =
        [user.firstName, user.lastName].filter(Boolean).join(" ") ||
        user.email?.split("@")[0] ||
        "İşletme";
      team = await createTeamForOwner(userId, ownerName);
    }

    await syncTeamSafely(userId);
    const [data, seatPurchase] = await Promise.all([getTeamDashboard(team.id, userId), getSeatQuote(userId)]);
    // seatPurchase: paket bitimine kadar koltuk fiyatı (null → şu an kendiliğinden satılamaz).
    // seatPurchaseMonth: 1 aylık koltuk fiyatı (null → pakette 30 günden az kaldı).
    res.json({ ...data, seatPurchase, seatPurchaseMonth: monthSeatQuote(seatPurchase) });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Sunucu hatası.";
    res.status(500).json({ message: msg });
  }
});

teamRouter.post("/invite", async (req, res) => {
  try {
    const userId = req.authUser!.id;
    await assertDemoMay(userId, "teamInvite");
    const { email } = req.body as { email: string };
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { firstName: true, lastName: true, email: true, plan: true, teamMemberRole: true, teamOwnerId: true },
    });

    // Manager: patronun ekibine davet gönderebilir
    if (user?.teamMemberRole === "MANAGER" && user.teamOwnerId) {
      const ownerTeam = await prisma.team.findUnique({ where: { ownerId: user.teamOwnerId } });
      if (!ownerTeam) {
        res.status(404).json({ message: "Ekip bulunamadı." });
        return;
      }
      const managerName = [user.firstName, user.lastName].filter(Boolean).join(" ") || (user.email ?? "Yönetici");
      const member = await inviteTeamMember(ownerTeam.id, email, managerName, ownerTeam.name);
      res.status(201).json(withoutInviteToken(member));
      return;
    }

    let team = await prisma.team.findUnique({ where: { ownerId: userId } });
    if (!team) {
      if (user?.plan !== "BUSINESS") {
        res.status(403).json({ message: "Ekip özelliği sadece İşletme planına dahildir." });
        return;
      }
      const ownerName =
        [user?.firstName, user?.lastName].filter(Boolean).join(" ") ||
        user?.email?.split("@")[0] ||
        "İşletme";
      team = await createTeamForOwner(userId, ownerName);
    }
    const patronName =
      [user?.firstName, user?.lastName].filter(Boolean).join(" ") || (user?.email ?? "Patron");
    const member = await inviteTeamMember(team.id, email, patronName, team.name);
    res.status(201).json(withoutInviteToken(member));
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Davet gönderilemedi.";
    if (msg === "SEAT_LIMIT_REACHED") {
      res.status(402).json({ message: msg });
      return;
    }
    res.status(400).json({ message: msg });
  }
});

teamRouter.post("/invite/accept", async (req, res) => {
  try {
    const userId = req.authUser!.id;
    const { token } = req.body as { token: string };
    await assertDemoMay(userId, "teamInvite");
    const member = await acceptTeamInvite(token, userId);
    res.json(member);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Davet kabul edilemedi.";
    res.status(400).json({ message: msg });
  }
});

teamRouter.patch("/members/:memberId/role", async (req, res) => {
  try {
    const userId = req.authUser!.id;
    const { memberId } = req.params;
    const { role } = req.body as { role: "MEMBER" | "MANAGER" };
    if (role !== "MEMBER" && role !== "MANAGER") {
      res.status(400).json({ message: "Geçersiz rol." });
      return;
    }
    const team = await prisma.team.findUnique({ where: { ownerId: userId } });
    if (!team) {
      res.status(403).json({ message: "Bu işlemi yalnızca ekip sahibi yapabilir." });
      return;
    }
    const result = await setMemberRole(team.id, memberId, userId, role);
    res.json(result);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Rol güncellenemedi.";
    res.status(400).json({ message: msg });
  }
});

teamRouter.delete("/members/:memberId", async (req, res) => {
  try {
    const userId = req.authUser!.id;
    const { memberId } = req.params;
    const dbU = await prisma.user.findUnique({
      where: { id: userId },
      select: { teamMemberRole: true, teamOwnerId: true },
    });
    let team = await prisma.team.findUnique({ where: { ownerId: userId } });

    // Manager: patronun teamOwnerId üzerinden
    if (!team && dbU?.teamMemberRole === "MANAGER" && dbU.teamOwnerId) {
      team = await prisma.team.findUnique({ where: { ownerId: dbU.teamOwnerId } });
    }
    if (!team) {
      res.status(404).json({ message: "Ekip bulunamadı." });
      return;
    }
    await revokeTeamMember(team.id, memberId, team.ownerId);
    res.json({ success: true });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Üye kaldırılamadı.";
    res.status(403).json({ message: msg });
  }
});

teamRouter.get("/report", async (req, res) => {
  try {
    const userId = req.authUser!.id;
    const format = (req.query["format"] as string) ?? "excel";
    const startDate = req.query["startDate"] ? new Date(req.query["startDate"] as string) : undefined;
    const endDate = req.query["endDate"] ? new Date(req.query["endDate"] as string) : undefined;

    const team = await prisma.team.findUnique({ where: { ownerId: userId } });
    if (!team) {
      res.status(404).json({ message: "Ekip bulunamadı." });
      return;
    }

    const data = await getTeamDashboard(team.id, userId, { from: startDate, to: endDate });
    const ts = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);

    if (format === "csv") {
      const csv = generateCSVReport(data);
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="team-report-${ts}.csv"`);
      res.send(csv);
      return;
    }

    const buffer = await generateExcelReport(data, startDate, endDate);
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader("Content-Disposition", `attachment; filename="team-report-${ts}.xlsx"`);
    res.send(buffer);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Rapor oluşturulamadı.";
    res.status(500).json({ message: msg });
  }
});

// PATCH /api/team/seats — KAPALI. Ek koltuk ücreti iade edilmez; koltuk, alınan sürenin sonuna kadar kullanılır.
// Daha az koltuk isteyen yenilerken daha az seçer. (Eskiden bu uç ödenmiş koltuğu hemen siliyordu.)
teamRouter.patch("/seats", (_req, res) => {
  res.status(410).json({
    message:
      "Ek koltuklar alındıkları sürenin sonuna kadar kullanılır ve ücreti tek başına iade edilmez. Daha az koltuk için yenilerken daha az koltuk seçin.",
  });
});

export default teamRouter;
