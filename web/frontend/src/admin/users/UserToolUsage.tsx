import type { AdminToolUsageEvent, AdminUserDetail } from "../../api/admin";
import { TOOL_KIND_LABEL, toolUsageKey, toolUsageLabel, toolUsageLabelNoAiPrefix } from "../lib/toolUsageLabels";

/**
 * Kullanıcı detayı → "Araç Kullanımı".
 * Üstte araç bazında özet, altında tarih sıralı gerçek kullanım listesi. Her satırda aracın Türkçe adı ve hangi hakkın
 * düştüğü yazılır: sunucuda işlenen araç işlem hakkından düşer; cihazda işlenen araç hak düşürmez ve dosya sunucuya gitmez
 * (yalnız araç adı + zaman kaydedilir, içerik asla).
 */
const KIND_TONE: Record<AdminToolUsageEvent["kind"], string> = {
  server: "border-[var(--pv-ana)]/40 bg-[var(--pv-ana-z)] text-[var(--pv-ana)]",
  device: "border-[var(--pv-yesil)]/40 bg-[var(--pv-yesil-z)] text-[var(--pv-yesil)]",
  ai: "border-[var(--pv-sari-c)] bg-[var(--pv-sari-z)] text-[var(--pv-sari)]",
};

function fmt(s: string): string {
  return new Date(s).toLocaleString("tr-TR", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function UserToolUsage({ detail }: { detail: AdminUserDetail }) {
  const events = detail.toolUsageEvents ?? [];
  if (events.length === 0) {
    return (
      <div className="space-y-2">
        <p className="py-6 text-center text-sm text-[var(--pv-soluk)]">Araç kullanım kaydı yok.</p>
        <Note />
      </div>
    );
  }

  const summary = new Map<string, { label: string; server: number; device: number; ai: number; last: string }>();
  for (const e of events) {
    const key = `${e.kind === "ai" ? "ai:" : ""}${toolUsageKey(e.toolId)}`;
    const row = summary.get(key) ?? { label: toolUsageLabel(e.toolId), server: 0, device: 0, ai: 0, last: e.at };
    row[e.kind] += 1;
    if (e.at > row.last) row.last = e.at;
    summary.set(key, row);
  }
  const rows = [...summary.values()].sort((a, b) => b.server + b.device + b.ai - (a.server + a.device + a.ai));

  return (
    <div className="space-y-4">
      <div className="overflow-x-auto rounded-xl border border-[var(--pv-cizgi)]">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-[var(--pv-cizgi)] text-left text-[var(--pv-soluk)]">
              <th className="px-3 py-2">Araç</th>
              <th className="px-3 py-2 text-right">Sunucuda</th>
              <th className="px-3 py-2 text-right">Cihazında</th>
              <th className="px-3 py-2">Son kullanım</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} className="border-b border-[var(--pv-cizgi)] last:border-0">
                <td className="px-3 py-2 font-semibold text-[var(--pv-yazi)]">{r.label}</td>
                <td className="px-3 py-2 text-right tabular-nums text-[var(--pv-ana)]">{r.server + r.ai || "—"}</td>
                <td className="px-3 py-2 text-right tabular-nums text-[var(--pv-yesil)]">{r.device || "—"}</td>
                <td className="px-3 py-2 text-[var(--pv-soluk)]">{fmt(r.last)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div>
        <p className="mb-2 text-xs font-semibold text-[var(--pv-soluk)]">Son kullanımlar (yeniden eskiye, en çok {events.length})</p>
        <ul className="divide-y divide-[var(--pv-cizgi)] rounded-xl border border-[var(--pv-cizgi)]">
          {events.map((e, i) => (
            <li key={`${e.at}-${e.toolId}-${i}`} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[var(--pv-yazi)]">
                  {e.kind === "ai" ? toolUsageLabelNoAiPrefix(e.toolId) : toolUsageLabel(e.toolId)}
                  {e.batch && e.fileCount ? <span className="ml-1 text-xs font-normal text-[var(--pv-soluk)]">({e.fileCount} dosya)</span> : null}
                </p>
                <p className="text-xs text-[var(--pv-soluk)]">{fmt(e.at)}</p>
              </div>
              <div className="text-right">
                <span className={`inline-block rounded-full border px-2 py-0.5 text-[11px] font-semibold ${KIND_TONE[e.kind]}`}>{TOOL_KIND_LABEL[e.kind].title}</span>
                <p className="mt-0.5 text-[11px] text-[var(--pv-soluk)]">
                  {e.kind === "device"
                    ? TOOL_KIND_LABEL.device.hint
                    : e.kind === "ai"
                      ? e.units > 0 ? `${e.units} yapay zekâ hakkı düştü` : `Hak düşmedi (${e.aiStatus ?? "iade"})`
                      : e.units > 1 ? `${e.units} işlem hakkı düştü` : "1 işlem hakkı düştü"}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <Note />
    </div>
  );
}

function Note() {
  return (
    <p className="rounded-lg border border-[var(--pv-sari-c)] bg-[var(--pv-sari-z)] px-3 py-2 text-xs leading-relaxed text-[var(--pv-sari)]">
      Cihazında çalışan araçlar yalnız kullanıcı çerez/ölçüm iznini vermişse listelenir; çünkü bu araçlar dosyayı sunucuya göndermez.
      Yalnız araç adı ve zaman kaydedilir, dosya adı veya içerik asla.
    </p>
  );
}
