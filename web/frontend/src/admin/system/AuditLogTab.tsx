import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, RefreshCw, Search } from "lucide-react";
import { searchAdminAuditLog, type AuditSearchResult, type AuditSearchRow } from "../../api/panelSistem";
import { describeAction } from "../activityText";
import { DateRangeChips, EMPTY_RANGE, type DateRangeValue } from "../lib/DateRangeChips";
import { rangeFor } from "../lib/istanbulRange";
import { EmptyState } from "../mosaic/EmptyState";
import { extractDetails, extractDiff, groupByDay } from "./auditView";

/**
 * İŞLEM GÜNLÜĞÜ — yöneticilerin yaptığı değişikliklerin kaydı.
 * Salt okunur: buradan hiçbir kayıt silinmez ya da değiştirilmez; yalnız görünüm süzülür.
 * Liste sunucudan sayfa sayfa gelir (tamamı tek seferde çekilmez).
 */

const GROUP_STYLE: Record<string, string> = {
  odeme: "border-emerald-500/40 bg-emerald-500/10 text-[var(--pv-yesil)]",
  kullanici: "border-sky-500/40 bg-sky-500/10 text-sky-300",
  ayar: "border-[var(--pv-sari-c)] bg-[var(--pv-sari-z)] text-[var(--pv-sari)]",
  icerik: "border-violet-500/40 bg-violet-500/10 text-violet-300",
  kampanya: "border-pink-500/40 bg-pink-500/10 text-pink-300",
  yasal: "border-cyan-500/40 bg-cyan-500/10 text-cyan-300",
  diger: "border-slate-500/40 bg-slate-500/10 text-[var(--pv-soluk)]",
};

const selectCls =
  "rounded-lg border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] px-2 py-1.5 text-xs text-[var(--pv-yazi)] [color-scheme:dark] [&>option]:bg-slate-900";

const hm = (iso: string) => new Date(iso).toLocaleTimeString("tr-TR", { timeZone: "Europe/Istanbul", hour: "2-digit", minute: "2-digit" });

export function AuditLogTab({ accessToken }: { accessToken: string }) {
  const [rows, setRows] = useState<AuditSearchRow[]>([]);
  const [total, setTotal] = useState(0);
  const [meta, setMeta] = useState<Pick<AuditSearchResult, "actors" | "groups" | "latestAt"> | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pageSize, setPageSize] = useState(25);
  const [actor, setActor] = useState("");
  const [group, setGroup] = useState("");
  const [range, setRange] = useState<DateRangeValue>(EMPTY_RANGE);
  const [qDraft, setQDraft] = useState("");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [collapsedDays, setCollapsedDays] = useState<Set<string>>(new Set());
  const [freshAvailable, setFreshAvailable] = useState(false);
  const loadedLatest = useRef<string | null>(null);

  // Arama kutusu: yazmayı bırakınca uygula.
  useEffect(() => {
    const t = window.setTimeout(() => setQ(qDraft), 350);
    return () => window.clearTimeout(t);
  }, [qDraft]);

  const bounds = useMemo(
    () => rangeFor(range.preset, new Date(), { fromYmd: range.fromYmd, toYmd: range.toYmd }),
    [range],
  );

  const query = useCallback(
    (offset: number) => ({ limit: pageSize, offset, from: bounds.from, to: bounds.to, actor, group, q }),
    [pageSize, bounds, actor, group, q],
  );

  const loadFirst = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await searchAdminAuditLog(accessToken, query(0));
      setRows(r.items);
      setTotal(r.total);
      setMeta({ actors: r.actors, groups: r.groups, latestAt: r.latestAt });
      loadedLatest.current = r.latestAt;
      setFreshAvailable(false);
    } catch {
      setError("Günlük okunamadı. Sayfayı yenileyip tekrar deneyin.");
    } finally {
      setLoading(false);
    }
  }, [accessToken, query]);

  useEffect(() => {
    void loadFirst();
  }, [loadFirst]);

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const r = await searchAdminAuditLog(accessToken, query(rows.length));
      setRows((prev) => [...prev, ...r.items.filter((x) => !prev.some((p) => p.id === x.id))]);
      setTotal(r.total);
    } catch {
      setError("Daha fazla kayıt yüklenemedi.");
    } finally {
      setLoadingMore(false);
    }
  };

  // Yeni kayıt var mı? Dakikada bir hafifçe bakılır.
  useEffect(() => {
    const id = window.setInterval(() => {
      void searchAdminAuditLog(accessToken, { limit: 1, offset: 0 })
        .then((r) => {
          if (r.latestAt && loadedLatest.current && r.latestAt > loadedLatest.current) setFreshAvailable(true);
        })
        .catch(() => undefined);
    }, 60_000);
    return () => window.clearInterval(id);
  }, [accessToken]);

  const days = useMemo(() => groupByDay(rows), [rows]);
  const filtered = Boolean(actor || group || q.trim() || range.preset !== "all");
  const toggleDay = (key: string) =>
    setCollapsedDays((prev) => {
      const n = new Set(prev);
      if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });

  return (
    <div className="space-y-3">
      {/* Sabit filtre çubuğu */}
      <div className="sticky top-0 z-10 space-y-2 rounded-2xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] p-3 shadow-lg shadow-black/20">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--pv-soluk)]" />
            <input
              type="search"
              value={qDraft}
              onChange={(e) => setQDraft(e.target.value)}
              placeholder="Yönetici, işlem ya da açıklama ara…"
              aria-label="Günlükte ara"
              className="w-full rounded-lg border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] py-1.5 pl-8 pr-3 text-sm text-[var(--pv-yazi)] outline-none placeholder:text-[var(--pv-soluk)] focus:border-[var(--pv-ana)]"
            />
          </div>
          <select aria-label="Yönetici" className={selectCls} value={actor} onChange={(e) => setActor(e.target.value)}>
            <option value="">Tüm yöneticiler</option>
            {(meta?.actors ?? []).map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
          <select aria-label="İşlem türü" className={selectCls} value={group} onChange={(e) => setGroup(e.target.value)}>
            <option value="">Tüm işlem türleri</option>
            {(meta?.groups ?? []).map((g) => (
              <option key={g.id} value={g.id}>{g.label}</option>
            ))}
          </select>
          <select aria-label="Sayfa başına kayıt" className={selectCls} value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))}>
            <option value={25}>25 kayıt</option>
            <option value={50}>50 kayıt</option>
          </select>
        </div>
        <DateRangeChips value={range} onChange={setRange} />
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--pv-soluk)]">
          <span>
            {loading ? "Yükleniyor…" : `${total} kayıttan ${rows.length} tanesi gösteriliyor`}
            {filtered ? " (süzgeç açık)" : ""}
          </span>
          <span className="flex items-center gap-2">
            {filtered ? (
              <button
                type="button"
                className="font-semibold text-[var(--pv-ana)] hover:underline"
                onClick={() => {
                  setActor("");
                  setGroup("");
                  setQDraft("");
                  setQ("");
                  setRange(EMPTY_RANGE);
                }}
              >
                Süzgeçleri temizle
              </button>
            ) : null}
            <button type="button" onClick={() => void loadFirst()} className="inline-flex items-center gap-1 font-semibold text-[var(--pv-yazi)] hover:text-[var(--pv-ana)]">
              <RefreshCw className="h-3.5 w-3.5" /> Yenile
            </button>
          </span>
        </div>
      </div>

      {freshAvailable ? (
        <button
          type="button"
          onClick={() => void loadFirst()}
          className="w-full rounded-xl border border-[var(--pv-ana)] bg-[var(--pv-ana-z)] px-3 py-2 text-sm font-semibold text-[var(--pv-ana)]"
        >
          Yeni kayıtlar var — listeyi yenile
        </button>
      ) : null}

      {error ? <p className="rounded-xl border border-[var(--pv-kirmizi)] bg-[var(--pv-kirmizi-z)] px-3 py-2 text-sm text-[var(--pv-kirmizi)]">{error}</p> : null}

      {loading ? (
        <div className="flex justify-center py-12">
          <div className="h-7 w-7 animate-spin rounded-full border-2 border-[var(--pv-ana)] border-t-transparent" />
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          title={filtered ? "Bu süzgece uyan kayıt yok" : "Henüz kayıt yok"}
          description={
            filtered
              ? "Tarih aralığını genişletmeyi ya da süzgeçleri temizlemeyi deneyin."
              : "Bir yönetici bir şey değiştirdiğinde (kredi vermek, ayar kaydetmek gibi) burada görünür."
          }
        />
      ) : (
        <div className="space-y-3">
          {days.map((day) => {
            const isClosed = collapsedDays.has(day.key);
            return (
              <section key={day.key} className="overflow-hidden rounded-2xl border border-[var(--pv-cizgi)]">
                <button
                  type="button"
                  onClick={() => toggleDay(day.key)}
                  aria-expanded={!isClosed}
                  className="flex w-full items-center gap-2 bg-[var(--pv-yuzey)] px-3 py-2 text-left text-sm font-semibold text-[var(--pv-yazi)]"
                >
                  {isClosed ? <ChevronRight className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  {day.label}
                  <span className="text-xs font-normal text-[var(--pv-soluk)]">{day.items.length} işlem</span>
                </button>
                {isClosed ? null : (
                  <ul className="divide-y divide-[var(--pv-cizgi)]">
                    {day.items.map((row) => (
                      <AuditRow key={row.id} row={row} open={open === row.id} onToggle={() => setOpen(open === row.id ? null : row.id)} groups={meta?.groups ?? []} />
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
          {rows.length < total ? (
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => void loadMore()}
              className="w-full rounded-xl border border-[var(--pv-cizgi)] px-4 py-2.5 text-sm font-semibold text-[var(--pv-yazi)] transition hover:bg-[var(--pv-yuzey2)] disabled:opacity-50"
            >
              {loadingMore ? "Yükleniyor…" : `Daha fazla yükle (${total - rows.length} kayıt daha var)`}
            </button>
          ) : (
            <p className="text-center text-xs text-[var(--pv-soluk)]">Listenin sonu.</p>
          )}
        </div>
      )}
    </div>
  );
}

function AuditRow({ row, open, onToggle, groups }: { row: AuditSearchRow; open: boolean; onToggle: () => void; groups: { id: string; label: string }[] }) {
  const diff = extractDiff(row.meta);
  const details = extractDetails(row.meta);
  const groupLabel = groups.find((g) => g.id === row.group)?.label ?? row.group;
  return (
    <li className="bg-[var(--pv-yuzey)]/40">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-[var(--pv-yuzey)]">
        <span className="w-11 shrink-0 font-mono text-xs text-[var(--pv-soluk)]">{hm(row.createdAt)}</span>
        <span className={`hidden shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold sm:inline ${GROUP_STYLE[row.group] ?? GROUP_STYLE.diger}`}>{groupLabel}</span>
        <span className="min-w-0 flex-1 truncate text-sm text-[var(--pv-yazi)]">
          <b className="font-semibold">{describeAction(row.action)}</b>
          <span className="text-[var(--pv-soluk)]"> — {row.summary}</span>
        </span>
        <span className="hidden max-w-[160px] shrink-0 truncate text-xs text-[var(--pv-soluk)] md:inline">{row.userEmail}</span>
        {open ? <ChevronDown className="h-4 w-4 shrink-0 text-[var(--pv-soluk)]" /> : <ChevronRight className="h-4 w-4 shrink-0 text-[var(--pv-soluk)]" />}
      </button>
      {open ? (
        <div className="space-y-2 border-t border-[var(--pv-cizgi)] px-3 py-3 text-xs text-[var(--pv-yazi)]">
          <p className="text-sm">{row.summary}</p>
          <dl className="grid gap-1 sm:grid-cols-2">
            <div><dt className="inline text-[var(--pv-soluk)]">Yapan: </dt><dd className="inline break-all">{row.userEmail}</dd></div>
            <div><dt className="inline text-[var(--pv-soluk)]">Zaman: </dt><dd className="inline">{new Date(row.createdAt).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })}</dd></div>
            <div><dt className="inline text-[var(--pv-soluk)]">Konu: </dt><dd className="inline break-all">{row.targetKey ?? "—"}</dd></div>
            <div><dt className="inline text-[var(--pv-soluk)]">İşlem kodu: </dt><dd className="inline font-mono">{row.action}</dd></div>
          </dl>
          {diff.length > 0 ? (
            <div className="overflow-hidden rounded-xl border border-[var(--pv-cizgi)]">
              <table className="w-full text-left">
                <thead className="bg-[var(--pv-yuzey)] text-[var(--pv-soluk)]">
                  <tr><th className="px-2 py-1.5 font-semibold">Alan</th><th className="px-2 py-1.5 font-semibold">Eski değer</th><th className="px-2 py-1.5 font-semibold">Yeni değer</th></tr>
                </thead>
                <tbody>
                  {diff.map((d) => (
                    <tr key={d.label} className="border-t border-[var(--pv-cizgi)]">
                      <td className="px-2 py-1.5">{d.label}</td>
                      <td className="break-all px-2 py-1.5 text-[var(--pv-kirmizi)]">{d.before}</td>
                      <td className="break-all px-2 py-1.5 text-[var(--pv-yesil)]">{d.after}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          {details.length > 0 ? (
            <ul className="space-y-0.5 text-[var(--pv-soluk)]">
              {details.map(([k, v]) => (
                <li key={k} className="break-all"><span>{k}: </span><span className="text-[var(--pv-yazi)]">{v}</span></li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
