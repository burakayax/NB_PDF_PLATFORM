import { useCallback, useEffect, useState } from "react";
import { saasFetch } from "../../api/saasHttp";
import { readAccessToken } from "../../lib/accessTokenStore";
import { pageLabel } from "./insightsModel";

type LiveVisitor = {
  sessionId: string;
  who: string | null;
  isMember: boolean;
  path: string;
  firstSeenAt: string;
  lastSeenAt: string;
  pageCount: number;
  device: "telefon" | "bilgisayar";
  lastOperation: { tool: string; status: string; at: string } | null;
};
type LivePayload = { windowMinutes: number; generatedAt: string; total: number; members: number; guests: number; visitors: LiveVisitor[] };

/** "3 dk önce" / "az önce" biçimi (saniye hassasiyeti gerekmez). */
function ago(iso: string, now: number): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 45) return "az önce";
  const m = Math.round(s / 60);
  return `${m} dk önce`;
}

function since(iso: string, now: number): string {
  const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  return m < 1 ? "1 dk'dan az" : `${m} dk`;
}

/**
 * Şu an sitede olan ziyaretçilerin canlı listesi: üyeyse adı, hangi sayfada/araçta, ne zamandır sitede.
 * 15 saniyede bir tazelenir; sekme arka plandayken sormaz.
 */
export function LiveVisitorsPanel({ accessToken }: { accessToken: string }) {
  const [data, setData] = useState<LivePayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    try {
      const res = await saasFetch("/api/admin/journeys/live?minutes=5", {
        headers: { authorization: `Bearer ${readAccessToken() ?? accessToken}` },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setData((await res.json()) as LivePayload);
      setError(null);
      setNow(Date.now());
    } catch {
      setError("Canlı liste şu an alınamadı.");
    }
  }, [accessToken]);

  useEffect(() => {
    void load();
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 15000);
    return () => window.clearInterval(id);
  }, [load]);

  if (!data) {
    return <p className="text-[12.5px] text-[var(--pv-soluk)]">{error ?? "Yükleniyor…"}</p>;
  }
  return (
    <div className="mt-3">
      <p className="mb-2 text-[12px] text-[var(--pv-soluk)]">
        Son {data.windowMinutes} dakikada hareketi olanlar · {data.members} üye, {data.guests} misafir · her 15 saniyede tazelenir
        {error ? <span className="ml-2 text-amber-400">{error}</span> : null}
      </p>
      {data.visitors.length === 0 ? (
        <p className="text-[12.5px] text-[var(--pv-soluk)]">Şu an sitede kimse görünmüyor.</p>
      ) : (
        <>
        {/* Telefon: tablo yerine kart (yana kaydırma gerekmesin) */}
        <ul className="space-y-2 sm:hidden">
          {data.visitors.map((v) => (
            <li key={v.sessionId} className="rounded-lg border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] px-3 py-2.5 text-[12.5px]">
              <div className="flex items-baseline justify-between gap-2">
                <span className={v.isMember ? "font-semibold text-[var(--pv-yazi)]" : "text-[var(--pv-soluk)]"}>{v.who ?? "Misafir"}</span>
                <span className="shrink-0 text-[11px] text-[var(--pv-soluk)]">{ago(v.lastSeenAt, now)} · {v.device}</span>
              </div>
              <p className="mt-0.5 text-[var(--pv-yazi)]" title={v.path}>
                {pageLabel(v.path)} <span className="text-[11px] text-[var(--pv-soluk)]">· {v.pageCount} sayfa · {since(v.firstSeenAt, now)} sitede</span>
              </p>
              {v.lastOperation ? (
                <p className="mt-0.5 text-[11.5px] text-[var(--pv-soluk)]">Son işlem: {v.lastOperation.tool} · {ago(v.lastOperation.at, now)}</p>
              ) : null}
            </li>
          ))}
        </ul>
        <div className="hidden overflow-x-auto rounded-lg border border-[var(--pv-cizgi)] sm:block">
          <table className="w-full min-w-[640px] text-left text-[12.5px]">
            <thead className="bg-[var(--pv-yuzey2)] text-[11px] uppercase tracking-wide text-[var(--pv-soluk)]">
              <tr>
                <th className="px-3 py-2 font-semibold">Kim</th>
                <th className="px-3 py-2 font-semibold">Şu an baktığı yer</th>
                <th className="px-3 py-2 font-semibold">Sitede</th>
                <th className="px-3 py-2 font-semibold">Son hareket</th>
                <th className="px-3 py-2 font-semibold">Son işlemi</th>
              </tr>
            </thead>
            <tbody>
              {data.visitors.map((v) => (
                <tr key={v.sessionId} className="border-t border-[var(--pv-cizgi)]">
                  <td className={`px-3 py-2 ${v.isMember ? "font-semibold text-[var(--pv-yazi)]" : "text-[var(--pv-soluk)]"}`}>
                    {v.who ?? "Misafir"}
                    <span className="ml-1.5 text-[10.5px] font-normal text-[var(--pv-soluk)]">{v.device}</span>
                  </td>
                  <td className="px-3 py-2 text-[var(--pv-yazi)]" title={v.path}>
                    {pageLabel(v.path)}
                    <span className="ml-1.5 text-[10.5px] text-[var(--pv-soluk)]">{v.pageCount} sayfa</span>
                  </td>
                  <td className="px-3 py-2 text-[var(--pv-yazi)]">{since(v.firstSeenAt, now)}</td>
                  <td className="px-3 py-2 text-[var(--pv-yazi)]">{ago(v.lastSeenAt, now)}</td>
                  <td className="px-3 py-2 text-[var(--pv-yazi)]">
                    {v.lastOperation ? (
                      <>
                        {v.lastOperation.tool}
                        <span className="ml-1.5 text-[10.5px] text-[var(--pv-soluk)]">{ago(v.lastOperation.at, now)}</span>
                      </>
                    ) : (
                      <span className="text-[var(--pv-soluk)]">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        </>
      )}
      <p className="mt-2 text-[11px] text-[var(--pv-soluk)]">
        Bu liste yalnız <strong>analiz çerezini kabul eden</strong> ziyaretçileri gösterir ("Yalnızca zorunlu" diyenler ve 5 dakikadır sayfa değiştirmeyenler görünmez); gerçek sayıdan az olabilir. "Son işlemi" yalnız sunucuda işlenen araçları gösterir; cihazda çalışan araçlar kayıt bırakmaz, onlar için "Şu an baktığı yer" araç sayfasını gösterir.
      </p>
    </div>
  );
}
