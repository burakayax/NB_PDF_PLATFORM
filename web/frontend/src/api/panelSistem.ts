import { adminRequest } from "./admin";

/** Yönetim paneli "Sistem ve güvenlik" grubu için API çağrıları (işlem günlüğü + sistem özeti + hata gizleme). */

export type AuditSearchRow = {
  id: string;
  createdAt: string;
  userEmail: string;
  action: string;
  targetKey: string | null;
  summary: string;
  meta: unknown;
  group: string;
};

export type AuditSearchResult = {
  items: AuditSearchRow[];
  total: number;
  offset: number;
  limit: number;
  latestAt: string | null;
  actors: string[];
  groups: { id: string; label: string }[];
};

export type AuditSearchQuery = {
  limit: number;
  offset: number;
  from?: string | null;
  to?: string | null;
  actor?: string;
  group?: string;
  q?: string;
};

export async function searchAdminAuditLog(accessToken: string, q: AuditSearchQuery): Promise<AuditSearchResult> {
  const p = new URLSearchParams({ limit: String(q.limit), offset: String(q.offset) });
  if (q.from) p.set("from", q.from);
  if (q.to) p.set("to", q.to);
  if (q.actor) p.set("actor", q.actor);
  if (q.group) p.set("group", q.group);
  if (q.q?.trim()) p.set("q", q.q.trim());
  const r = await adminRequest(accessToken, `/audit-log/search?${p.toString()}`);
  if (!r.ok) throw new Error(await r.text());
  return r.json() as Promise<AuditSearchResult>;
}

export type HealthLevel = "ok" | "warn" | "bad" | "unknown";
export type HealthCard = { id: "site" | "payment" | "email" | "errors"; title: string; level: HealthLevel; headline: string; basis: string };
export type SystemOverview = { level: HealthLevel; cards: HealthCard[]; checkedAt: string; advice: Record<string, string> };

export async function fetchSystemOverview(accessToken: string): Promise<SystemOverview> {
  const r = await adminRequest(accessToken, "/system-overview");
  if (!r.ok) throw new Error(await r.text());
  return r.json() as Promise<SystemOverview>;
}

export async function setAutoHealIncidentHidden(accessToken: string, id: string, hidden: boolean): Promise<void> {
  const r = await adminRequest(accessToken, `/autoheal/incidents/${encodeURIComponent(id)}/hidden`, {
    method: "POST",
    body: JSON.stringify({ hidden }),
  });
  if (!r.ok) throw new Error(await r.text());
}
