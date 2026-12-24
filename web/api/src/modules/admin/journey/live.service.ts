import { prisma } from "../../../lib/prisma.js";

/**
 * YÖNETİM PANELİ → "Şu an sitede" canlı liste.
 *
 * Son `minutes` dakikada sayfa görüntülemesi olan her tarayıcı oturumu için: kim (üyeyse adı,
 * değilse "Misafir"), şu an hangi sayfada, sitede ne zamandır, kaç sayfa gezdi ve (üyeyse) en son
 * sunucuda işlediği araç. Dosya içeriği, IP ve tarayıcı bilgisi DÖNMEZ.
 * Yönetici oturumları ve yönetim paneli sayfaları listeye girmez (yöneticinin kendi gezintisi sayılmaz).
 */
export type LiveVisitor = {
  sessionId: string;
  userId: string | null;
  /** Üyeyse görünen ad (ad, yoksa ilk ad, yoksa e-posta); misafirde null. */
  who: string | null;
  isMember: boolean;
  /** Şu an baktığı sayfa (son sayfa görüntülemesi). */
  path: string;
  /** Sitede ilk göründüğü an (bu pencere içinde). */
  firstSeenAt: string;
  /** Son hareketi. */
  lastSeenAt: string;
  pageCount: number;
  device: "telefon" | "bilgisayar";
  /** Üyenin pencere içindeki son sunucu işlemi (cihazda çalışan araçlar kayıt bırakmaz). */
  lastOperation: { tool: string; status: string; at: string } | null;
};

export type LiveVisitors = {
  windowMinutes: number;
  generatedAt: string;
  total: number;
  members: number;
  guests: number;
  visitors: LiveVisitor[];
};

const MAX_ROWS = 100;
const ADMIN_PATHS = ["/admin", "/nbadmin", "/en/admin", "/en/nbadmin"];

function displayName(u: { email: string; name: string | null; firstName: string | null }): string {
  return u.name?.trim() || u.firstName?.trim() || u.email;
}

function deviceOf(ua: string | null): "telefon" | "bilgisayar" {
  return ua && /Mobi|Android|iPhone|iPad/i.test(ua) ? "telefon" : "bilgisayar";
}

export async function getLiveVisitors(minutes = 5): Promise<LiveVisitors> {
  const since = new Date(Date.now() - minutes * 60 * 1000);

  const adminSessionRows = await prisma.pageView.findMany({
    where: { createdAt: { gte: new Date(Date.now() - 6 * 3600000) }, user: { role: "ADMIN" } },
    select: { sessionId: true },
    distinct: ["sessionId"],
  });
  const adminSessionIds = adminSessionRows.map((r) => r.sessionId);

  const views = await prisma.pageView.findMany({
    where: {
      createdAt: { gte: since },
      sessionId: { notIn: adminSessionIds },
      OR: [{ userId: null }, { user: { role: { not: "ADMIN" } } }],
      NOT: ADMIN_PATHS.map((p) => ({ path: { startsWith: p } })),
    },
    // Yoğun anda KESİLEN kayıtlar en eskiler olsun: yeni → eski çek, sonra eskiden yeniye işle.
    orderBy: { createdAt: "desc" },
    select: { sessionId: true, userId: true, path: true, userAgent: true, createdAt: true },
    take: 5000,
  });
  views.reverse();

  const bySession = new Map<string, LiveVisitor>();
  for (const v of views) {
    const cur = bySession.get(v.sessionId);
    if (!cur) {
      bySession.set(v.sessionId, {
        sessionId: v.sessionId,
        userId: v.userId,
        who: null,
        isMember: Boolean(v.userId),
        path: v.path,
        firstSeenAt: v.createdAt.toISOString(),
        lastSeenAt: v.createdAt.toISOString(),
        pageCount: 1,
        device: deviceOf(v.userAgent),
        lastOperation: null,
      });
    } else {
      cur.path = v.path;
      cur.lastSeenAt = v.createdAt.toISOString();
      cur.pageCount += 1;
      if (v.userId && !cur.userId) {
        cur.userId = v.userId;
        cur.isMember = true;
      }
    }
  }

  const userIds = [...new Set([...bySession.values()].map((s) => s.userId).filter((x): x is string => !!x))];
  if (userIds.length) {
    const [users, ops] = await Promise.all([
      prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, email: true, name: true, firstName: true } }),
      prisma.operationLog.findMany({
        where: { userId: { in: userIds }, createdAt: { gte: since } },
        orderBy: { createdAt: "desc" },
        select: { userId: true, toolType: true, status: true, createdAt: true },
        take: 500,
      }),
    ]);
    const userById = new Map(users.map((u) => [u.id, u]));
    const lastOpByUser = new Map<string, { tool: string; status: string; at: string }>();
    for (const o of ops) {
      if (!lastOpByUser.has(o.userId)) lastOpByUser.set(o.userId, { tool: o.toolType, status: String(o.status), at: o.createdAt.toISOString() });
    }
    for (const s of bySession.values()) {
      if (!s.userId) continue;
      const u = userById.get(s.userId);
      s.who = u ? displayName(u) : "Silinmiş hesap";
      s.lastOperation = lastOpByUser.get(s.userId) ?? null;
    }
  }

  const all = [...bySession.values()]
    .sort((a, b) => (a.lastSeenAt < b.lastSeenAt ? 1 : -1));
  const members = all.filter((v) => v.isMember).length;
  return {
    windowMinutes: minutes,
    generatedAt: new Date().toISOString(),
    total: all.length,
    members,
    guests: all.length - members,
    visitors: all.slice(0, MAX_ROWS),
  };
}
