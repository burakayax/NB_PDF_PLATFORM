import { prisma } from "../../lib/prisma.js";
import { operationWeight } from "../../lib/quota.js";

/**
 * YÖNETİM — KULLANICI DETAYI "ARAÇ KULLANIMI" listesi.
 *
 * Üç gerçek kayıt kaynağı birleştirilir (hiçbiri uydurma değildir):
 *  1. server  — OperationLog: sunucuda işlenen araç, işlem hakkından (günlük/aylık) düşer.
 *  2. device  — UserJourneyEvent "tool_used" (on_device=true): cihazda/tarayıcıda işlenen araç; hak düşmez, dosya
 *               sunucuya gitmez. Bu olay oturum kimliğiyle yazılır, kullanıcı kimliği yoktur (ölçüm izni verilmişse gelir);
 *               aynı oturumdaki en yakın sayfa görüntülemesi bu kullanıcıya aitse ona yazılır.
 *  3. ai      — AiRequestLog: yapay zekâ isteği, yapay zekâ hakkından düşer.
 * Dosya adı/içeriği hiçbir kaynakta tutulmaz; yalnız araç adı + zaman.
 */

export type ToolUsageEvent = {
  at: string;
  toolId: string;
  kind: "server" | "device" | "ai";
  /** Düşen hak miktarı (device için 0). */
  units: number;
  fileCount?: number;
  batch?: boolean;
  aiStatus?: string;
};

export type SessionEventInput = { id: string; sessionId: string; createdAt: Date; userId: string | null; toolId: string | null; extra: string | null };
export type SessionViewInput = { sessionId: string; createdAt: Date; userId: string | null };

/** Bir olay penceresi: aynı oturumda olaydan en fazla bu kadar önceki sayfa görüntülemesi geçerli sayılır. */
const SESSION_LOOKBACK_MS = 6 * 60 * 60 * 1000;

export function parseOnDevice(extra: string | null): boolean {
  if (!extra) return false;
  try {
    return (JSON.parse(extra) as { on_device?: unknown }).on_device === true;
  } catch {
    return false;
  }
}

/**
 * Kullanıcı kimliği boş "tool_used" olaylarından hangilerinin `userId` kullanıcısına ait olduğunu bulur:
 * olaydan hemen ÖNCEKİ (aynı oturum) sayfa görüntülemesi bu kullanıcıya aitse. Misafir görüntülemesi veya başka
 * bir kullanıcınınki ise olay bu kullanıcıya yazılmaz (aynı tarayıcıyı birden çok kişi kullanabilir).
 */
export function attributeSessionEvents(events: SessionEventInput[], views: SessionViewInput[], userId: string): SessionEventInput[] {
  const bySession = new Map<string, SessionViewInput[]>();
  for (const v of views) {
    const list = bySession.get(v.sessionId) ?? [];
    list.push(v);
    bySession.set(v.sessionId, list);
  }
  for (const list of bySession.values()) list.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  return events.filter((e) => {
    if (e.userId) return e.userId === userId;
    const list = bySession.get(e.sessionId);
    if (!list) return false;
    const t = e.createdAt.getTime();
    let last: SessionViewInput | null = null;
    for (const v of list) {
      if (v.createdAt.getTime() <= t) last = v;
      else break;
    }
    return !!last && t - last.createdAt.getTime() <= SESSION_LOOKBACK_MS && last.userId === userId;
  });
}

export async function loadUserToolUsage(userId: string, limit = 150): Promise<ToolUsageEvent[]> {
  const [ops, ai, ownViews] = await Promise.all([
    prisma.operationLog.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: limit,
      select: { toolType: true, createdAt: true, fileCount: true, isBatch: true },
    }),
    prisma.aiRequestLog.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: limit,
      select: { op: true, createdAt: true, units: true, status: true, refunded: true },
    }),
    prisma.pageView.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 3000,
      select: { sessionId: true },
    }),
  ]);

  const sessionIds = [...new Set(ownViews.map((v) => v.sessionId))].slice(0, 300);
  let deviceEvents: SessionEventInput[] = [];
  {
    const raw = await prisma.userJourneyEvent.findMany({
      where: {
        name: "tool_used",
        OR: [{ userId }, ...(sessionIds.length ? [{ userId: null, sessionId: { in: sessionIds } }] : [])],
      },
      orderBy: { createdAt: "desc" },
      take: 500,
      select: { id: true, sessionId: true, createdAt: true, userId: true, toolId: true, extra: true },
    });
    const onDevice = raw.filter((e) => e.toolId && parseOnDevice(e.extra));
    const needsViews = onDevice.filter((e) => !e.userId);
    const sessions = [...new Set(needsViews.map((e) => e.sessionId))];
    const views = sessions.length
      ? await prisma.pageView.findMany({
          where: { sessionId: { in: sessions } },
          select: { sessionId: true, createdAt: true, userId: true },
          take: 20000,
        })
      : [];
    deviceEvents = attributeSessionEvents(onDevice, views, userId);
  }

  const out: ToolUsageEvent[] = [
    ...ops.map((o): ToolUsageEvent => ({
      at: o.createdAt.toISOString(),
      toolId: o.toolType,
      kind: "server",
      units: operationWeight(o.toolType),
      fileCount: o.fileCount,
      batch: o.isBatch,
    })),
    ...deviceEvents.map((e): ToolUsageEvent => ({ at: e.createdAt.toISOString(), toolId: e.toolId as string, kind: "device", units: 0 })),
    ...ai.map((a): ToolUsageEvent => ({
      at: a.createdAt.toISOString(),
      toolId: a.op,
      kind: "ai",
      units: a.refunded ? 0 : a.units,
      aiStatus: a.refunded ? "iade edildi" : a.status,
    })),
  ];
  return out.sort((x, y) => (x.at < y.at ? 1 : x.at > y.at ? -1 : 0)).slice(0, limit);
}
