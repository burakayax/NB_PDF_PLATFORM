import type { AutoHealIncident, AutoHealSeverity } from "../../api/admin";

/** Hata olaylarının görünümü için saf yardımcılar (test edilir). */

const RANK: Record<AutoHealSeverity, number> = { low: 0, medium: 1, high: 2, critical: 3 };

export type IncidentGroup = {
  key: string;
  message: string;
  server: boolean;
  severity: AutoHealSeverity;
  count: number;
  visitors: number;
  firstSeenAt: string;
  lastSeenAt: string;
  /** "open" varsa grup açık sayılır. */
  status: AutoHealIncident["status"];
  hidden: boolean;
  members: AutoHealIncident[];
};

const norm = (m: string) => m.trim().replace(/\s+/g, " ").slice(0, 160).toLowerCase();

/** Aynı mesajlı olayları (farklı sayfa/kaynakta tekrarlayanları) tek karta toplar. */
export function groupIncidents(list: AutoHealIncident[]): IncidentGroup[] {
  const map = new Map<string, IncidentGroup>();
  for (const i of list) {
    const key = `${i.server ? "s" : "c"}:${norm(i.message)}`;
    const g = map.get(key);
    if (!g) {
      map.set(key, {
        key,
        message: i.message,
        server: i.server,
        severity: i.severity,
        count: i.count,
        visitors: i.visitors,
        firstSeenAt: i.firstSeenAt,
        lastSeenAt: i.lastSeenAt,
        status: i.status,
        hidden: Boolean(i.hidden),
        members: [i],
      });
      continue;
    }
    g.members.push(i);
    g.count += i.count;
    g.visitors += i.visitors;
    if (RANK[i.severity] > RANK[g.severity]) g.severity = i.severity;
    if (i.firstSeenAt < g.firstSeenAt) g.firstSeenAt = i.firstSeenAt;
    if (i.lastSeenAt > g.lastSeenAt) g.lastSeenAt = i.lastSeenAt;
    // Grup durumu: biri açıksa açık; hepsi gizliyse gizli.
    if (i.status === "open") g.status = "open";
    g.hidden = g.hidden && Boolean(i.hidden);
  }
  return [...map.values()].sort((a, b) => RANK[b.severity] - RANK[a.severity] || b.lastSeenAt.localeCompare(a.lastSeenAt));
}

export type TimeFilter = "24h" | "7d" | "all";
export type SeverityFilter = "all" | "high" | "medium" | "low";

export function filterIncidents(list: AutoHealIncident[], time: TimeFilter, sev: SeverityFilter, now: Date = new Date()): AutoHealIncident[] {
  const span = time === "24h" ? 24 * 3600_000 : time === "7d" ? 7 * 24 * 3600_000 : null;
  return list.filter((i) => {
    if (span !== null && now.getTime() - new Date(i.lastSeenAt).getTime() > span) return false;
    if (sev === "high") return RANK[i.severity] >= 2;
    if (sev === "medium") return i.severity === "medium";
    if (sev === "low") return i.severity === "low";
    return true;
  });
}

/** "5 dakika önce" gibi sade zaman. */
export function ago(iso: string, now: Date = new Date()): string {
  const s = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 1000));
  if (s < 60) return "az önce";
  if (s < 3600) return `${Math.floor(s / 60)} dakika önce`;
  if (s < 86400) return `${Math.floor(s / 3600)} saat önce`;
  return `${Math.floor(s / 86400)} gün önce`;
}
