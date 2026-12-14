import { AlertTriangle, ChevronRight, CreditCard, FileText, MessageSquare, Receipt, Share2 } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  fetchAdminAppSettings,
  fetchAdminPayments,
  fetchAdminPaymentsSummary,
  fetchAdminToday,
  type AdminOverview,
  type AdminPaymentRow,
  type AdminPaymentsSummary,
  type AdminToday,
  type AppSettingsPayload,
} from "../../api/admin";
import { pdfToolLabelTr } from "../lib/pdfToolLabels";
import { PERIOD_LABEL, compactNumber, formatDelta } from "../shell/delta";
import type { AdminTabId } from "../shell/panelNav";
import { Avatar, Pill, PvCard, PvKpi, Segmented } from "../shell/ui";

const tl = (n: number) => `${compactNumber(n)} TL`;
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function Card({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <PvCard className="p-5">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 className="min-w-0 truncate text-base font-bold text-[var(--pv-yazi)]">{title}</h2>
        {aside}
      </div>
      {children}
    </PvCard>
  );
}

function LinkBtn({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="shrink-0 text-sm font-semibold text-[var(--pv-ana)] hover:underline">
      {children}
    </button>
  );
}

function Row({ title, sub, right, lead }: { title: string; sub: string; right: ReactNode; lead?: ReactNode }) {
  return (
    <div className="flex items-center gap-3 border-t border-[var(--pv-cizgi)] py-3 first:border-t-0">
      {lead}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-[var(--pv-yazi)]">{title}</p>
        <p className="truncate text-xs text-[var(--pv-soluk)]">{sub}</p>
      </div>
      {right}
    </div>
  );
}

type PendingItem = { icon: ReactNode; title: string; sub: string; go: AdminTabId };

export function TodayHome({
  overview,
  accessToken,
  onGo,
  legacy,
}: {
  overview: AdminOverview;
  accessToken: string;
  onGo: (tab: AdminTabId) => void;
  legacy: ReactNode;
}) {
  const [summary, setSummary] = useState<AdminPaymentsSummary | null>(null);
  const [recent, setRecent] = useState<AdminPaymentRow[] | null>(null);
  const [app, setApp] = useState<AppSettingsPayload | null>(null);
  const [today, setToday] = useState<AdminToday | null>(null);
  const [warn, setWarn] = useState<string | null>(null);
  const [showMore, setShowMore] = useState(false);
  const [period, setPeriod] = useState<1 | 7 | 30>(1);

  useEffect(() => {
    let dead = false;
    const to = new Date();
    const from = new Date();
    from.setDate(from.getDate() - 59);
    void Promise.allSettled([
      fetchAdminPaymentsSummary(accessToken, { from: ymd(from), to: ymd(to), group: "day" }),
      fetchAdminPayments(accessToken, { limit: "5", status: "completed" }),
      fetchAdminAppSettings(accessToken),
      fetchAdminToday(accessToken, period),
    ]).then(([s, p, a, t]) => {
      if (dead) return;
      if (s.status === "fulfilled") setSummary(s.value);
      if (p.status === "fulfilled") setRecent(p.value.rows);
      if (a.status === "fulfilled") setApp(a.value);
      if (t.status === "fulfilled") setToday(t.value);
      setWarn([s, p, a, t].some((x) => x.status === "rejected") ? "Satış ve durum bilgilerinin bir kısmı yüklenemedi. Sayfayı yenileyip tekrar deneyin." : null);
    });
    return () => {
      dead = true;
    };
  }, [accessToken, period]);

  const daily = useMemo(() => new Map((summary?.rows ?? []).map((r) => [r.period, r.paidTotal - r.refundedTotal])), [summary]);
  const days = useMemo(() => {
    const out: { label: string; v: number }[] = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      out.push({ label: i === 0 ? "Bugün" : `${d.getDate()}.${d.getMonth() + 1}`, v: daily.get(ymd(d)) ?? 0 });
    }
    return out;
  }, [daily]);
  const max = Math.max(1, ...days.map((d) => d.v));
  const sumRange = (fromAgo: number, toAgo: number) => {
    let t = 0;
    for (let i = fromAgo; i >= toAgo; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      t += daily.get(ymd(d)) ?? 0;
    }
    return t;
  };
  const salesCur = sumRange(period - 1, 0);
  const salesPrev = sumRange(period * 2 - 1, period);

  const topTools = overview.mostUsedTOOLS.slice(0, 4);
  const maxTool = Math.max(1, ...topTools.map((t) => t.operationsAttributed));

  const pc = today?.pending;
  const pending: PendingItem[] = [];
  if (pc && pc.invoices > 0) pending.push({ icon: <FileText className="h-5 w-5" aria-hidden />, title: `${pc.invoices} fatura bekliyor`, sub: "Satış ve ödeme", go: "payments" });
  if (pc && pc.checkouts > 0) pending.push({ icon: <CreditCard className="h-5 w-5" aria-hidden />, title: `${pc.checkouts} ödeme bekliyor`, sub: "Satış ve ödeme", go: "payments" });
  if (pc && pc.socialDrafts > 0) pending.push({ icon: <Share2 className="h-5 w-5" aria-hidden />, title: `${pc.socialDrafts} gönderi onay bekliyor`, sub: "Sosyal medya", go: "cmd-social" });
  if (pc && pc.unansweredFeedback > 0) pending.push({ icon: <MessageSquare className="h-5 w-5" aria-hidden />, title: `${pc.unansweredFeedback} yorum yanıtsız`, sub: "Kullanıcılar", go: "ratings" });

  return (
    <div className="space-y-4">
      {warn ? (
        <div className="flex items-start gap-2 rounded-xl border border-[var(--pv-sari-c)] bg-[var(--pv-sari-z)] px-4 py-3 text-sm font-medium text-[var(--pv-sari)]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          {warn}
        </div>
      ) : null}

      <div className="flex justify-end">
        <Segmented<1 | 7 | 30> label="Dönem" value={period} onChange={setPeriod} options={[{ id: 1, label: "Bugün" }, { id: 7, label: "7 gün" }, { id: 30, label: "30 gün" }]} />
      </div>
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <PvKpi label="Satış" value={summary ? tl(salesCur) : "…"} delta={summary ? formatDelta(salesCur, salesPrev) : undefined} suffix={PERIOD_LABEL[period]} sub="yükleniyor" />
        <PvKpi label="Yeni üye" value={today ? compactNumber(today.newUsers.current) : "…"} delta={today ? formatDelta(today.newUsers.current, today.newUsers.previous, "abs") : undefined} suffix={PERIOD_LABEL[period]} sub="yükleniyor" />
        <PvKpi label="Ziyaretçi" value={today ? compactNumber(today.visitors.current) : "…"} delta={today ? formatDelta(today.visitors.current, today.visitors.previous, "abs") : undefined} suffix={PERIOD_LABEL[period]} sub="yükleniyor" />
        <PvKpi label="Şu an sitede" value={compactNumber(overview.distinctSessionsActiveNow)} sub={`${overview.registeredUsersActiveNow} üye, ${overview.anonymousSessionsActiveNow} misafir`} />
      </div>

      <Card title="Bekleyen işler" aside={pending.length > 0 ? <span className="rounded-full bg-[var(--pv-sari-z)] px-2 py-0.5 text-xs font-bold text-[var(--pv-sari)]">{pending.length}</span> : undefined}>
        {pending.length === 0 ? (
          <p className="text-sm text-[var(--pv-soluk)]">{today ? "Şu an sizi bekleyen bir iş yok." : "Yükleniyor…"}</p>
        ) : (
          <div className="grid md:grid-cols-2 xl:grid-cols-3">
            {pending.map((p) => (
              <button key={p.title} type="button" onClick={() => onGo(p.go)} className="flex min-w-0 items-center gap-3 rounded-xl p-2 text-left hover:bg-[var(--pv-yuzey2)]">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[var(--pv-sari-z)] text-[var(--pv-sari)]">{p.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-[var(--pv-yazi)]">{p.title}</span>
                  <span className="block truncate text-xs text-[var(--pv-soluk)]">{p.sub}</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[var(--pv-soluk)]" aria-hidden />
              </button>
            ))}
          </div>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <Card title="Satış" aside={<LinkBtn onClick={() => onGo("payments")}>Satışlara git</LinkBtn>}>
            <p className="-mt-2 mb-3 text-xs text-[var(--pv-soluk)]">son 14 gün, TL</p>
            <div className="flex h-44 items-end gap-1 sm:gap-1.5" role="img" aria-label="Son 14 günün satış tutarları">
              {days.map((d, i) => (
                <div key={i} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
                  <span className="hidden max-w-full truncate text-[10px] font-semibold tabular-nums text-[var(--pv-soluk)] sm:block">{d.v > 0 ? compactNumber(d.v) : ""}</span>
                  <div className={`w-full rounded-t bg-[var(--pv-ana)] ${i === days.length - 1 ? "" : "opacity-50"}`} style={{ height: `${Math.max(d.v > 0 ? 4 : 1, (d.v / max) * 100)}%`, minHeight: 2 }} />
                </div>
              ))}
            </div>
            <div className="mt-2 flex justify-between text-[11px] text-[var(--pv-soluk)]">
              <span>{days[0]?.label}</span>
              <span>{days[7]?.label}</span>
              <span>Bugün</span>
            </div>
          </Card>
        </div>
        <Card title="Son satışlar" aside={<LinkBtn onClick={() => onGo("payments")}>Tümü</LinkBtn>}>
          {recent === null ? <p className="text-sm text-[var(--pv-soluk)]">Yükleniyor…</p> : null}
          {recent && recent.length === 0 ? (
            <div className="flex flex-col items-center gap-1 py-6 text-center">
              <Receipt className="h-6 w-6 text-[var(--pv-soluk)]" aria-hidden />
              <p className="text-sm font-semibold text-[var(--pv-yazi)]">Henüz satış yok</p>
              <p className="text-xs text-[var(--pv-soluk)]">İlk ödeme geldiğinde burada görünür.</p>
            </div>
          ) : null}
          {recent?.map((p) => (
            <Row
              key={p.conversationId}
              lead={<Avatar name={p.user.name || p.user.email} />}
              title={p.user.name || p.user.email}
              sub={`${p.plan}${p.billingCycle ? `, ${p.billingCycle === "YEARLY" ? "yıllık" : "aylık"}` : ""} · ${new Date(p.completedAt ?? p.createdAt).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })}`}
              right={<span className="shrink-0 text-sm font-bold tabular-nums text-[var(--pv-yazi)]">{tl(p.amount)}</span>}
            />
          ))}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Sistem durumu" aside={<LinkBtn onClick={() => onGo("autoheal")}>Ayrıntı</LinkBtn>}>
          <Row title="Bakım modu" sub={app?.globalMaintenanceMode ? "Ziyaretçiler siteyi göremiyor" : "Ziyaretçiler siteyi görüyor"} right={app ? <Pill tone={app.globalMaintenanceMode ? "amber" : "green"}>{app.globalMaintenanceMode ? "Açık" : "Kapalı"}</Pill> : <Pill tone="gray" dot={false}>…</Pill>} />
          <Row title="Bekleyen ödeme" sub="Tamamlanmamış ödeme sayfaları" right={<Pill tone={overview.checkoutsPending === 0 ? "green" : "amber"}>{overview.checkoutsPending}</Pill>} />
        </Card>
        <Card title="En çok kullanılan araçlar" aside={<LinkBtn onClick={() => onGo("analytics")}>Tümü</LinkBtn>}>
          {topTools.length === 0 ? <p className="text-sm text-[var(--pv-soluk)]">Henüz veri yok</p> : null}
          <ul className="space-y-3">
            {topTools.map((t) => (
              <li key={t.featureKey}>
                <div className="flex justify-between gap-2 text-sm">
                  <span className="min-w-0 truncate text-[var(--pv-yazi)]">{pdfToolLabelTr(t.featureKey)}</span>
                  <span className="shrink-0 font-bold tabular-nums text-[var(--pv-yazi)]">{compactNumber(t.operationsAttributed)}</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--pv-yuzey2)]">
                  <div className="h-full rounded-full bg-[var(--pv-ana)]" style={{ width: `${Math.max(3, (t.operationsAttributed / maxTool) * 100)}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <div>
        <button type="button" onClick={() => setShowMore((v) => !v)} aria-expanded={showMore} className="rounded-lg border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] px-4 py-2.5 text-sm font-semibold text-[var(--pv-yazi)] hover:bg-[var(--pv-yuzey2)]">
          {showMore ? "Ayrıntılı genel bakışı gizle" : "Ayrıntılı genel bakışı göster"}
        </button>
        {showMore ? <div className="mt-4">{legacy}</div> : null}
      </div>
    </div>
  );
}
