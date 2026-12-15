import { useCallback, useEffect, useState } from "react";
import { Archive, ArchiveRestore, Ban, Loader2, Receipt, RefreshCw, RotateCcw, Undo2, X, Zap } from "lucide-react";

import {
  archiveAdminPayments,
  fetchAdminPayments,
  fetchAdminPaytrStatus,
  postAdminInvoiceAction,
  refundAdminPayment,
  unarchiveAdminPayments,
  type AdminInvoiceAction,
  type AdminPaymentRow,
  type AdminPaymentsPage,
  type AdminPaytrStatus,
  type AdminRefundResult,
} from "../../api/admin";
import { ConfirmDialog, type ConfirmTone } from "./ConfirmDialog";
import { activePreset, RANGE_PRESET_LABEL, RANGE_PRESET_ORDER, rangeForPreset, type RangePreset } from "./dateRanges";
import { PaymentsSummary } from "./PaymentsSummary";
import { PaymentSwitches } from "./PaymentSwitches";
import { compactNumber } from "../shell/delta";
import { Avatar, EmptyBox, ErrorBox, Pill, PvBtn, PvCard, PvInput, PvKpi, PvSearch, PvSelect, SkeletonRows, type PillTone } from "../shell/ui";

/**
 * Ödemeler ve iade — yönetim ekranı.
 *
 * Ödeme sayısı büyüdüğünde iade edilecek kişiyi bulabilmek için aranabilir/süzülebilir liste.
 * İade düğmesi sunucudaki PayTR iade akışına bağlıdır: PayTR iadesi başarısız olursa kayıt ve plan
 * DEĞİŞMEZ (bkz. admin.controller → adminIssueRefundController).
 */

const FIELD =
  "w-full rounded-lg border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] px-3 py-2 text-[13px] text-[var(--pv-yazi)] placeholder:text-[var(--pv-soluk)] focus:border-[var(--pv-ana)] focus:outline-none [color-scheme:dark]";
const LABEL = "mb-1 block text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--pv-soluk)]";
const PAGE_SIZE = 25;

const STATUS_LABEL: Record<string, string> = {
  completed: "Ödendi",
  refunded: "İade edildi",
  pending: "Bekliyor",
  failed: "Başarısız",
  expired: "Süresi doldu",
};
const STATUS_TONE: Record<string, PillTone> = {
  completed: "green",
  refunded: "gray",
  pending: "amber",
  failed: "red",
  expired: "gray",
};
const KIND_LABEL: Record<string, string> = {
  plan: "Abonelik",
  topup: "AI kredisi",
  cvpass: "CV Geçişi",
  seats: "Ek koltuk",
};
const PLAN_LABEL: Record<string, string> = {
  FREE: "Ücretsiz",
  STARTER: "Başlangıç",
  PLUS: "Plus",
  PRO: "Pro",
  BUSINESS: "İşletme",
};

type Filters = {
  q: string;
  status: string;
  plan: string;
  kind: string;
  from: string;
  to: string;
  minAmount: string;
  maxAmount: string;
  /** hide: arşivlenenler gizli (varsayılan) · include: arşivlenenler de görünsün */
  archived: string;
};
const EMPTY: Filters = { q: "", status: "all", plan: "all", kind: "all", from: "", to: "", minAmount: "", maxAmount: "", archived: "hide" };

function money(n: number, currency: string): string {
  const sym = currency === "TRY" ? "₺" : currency === "USD" ? "$" : `${currency} `;
  return `${sym}${n.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function dateTime(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("tr-TR", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function PaymentsTab({ accessToken }: { accessToken: string }) {
  const [draft, setDraft] = useState<Filters>(EMPTY);
  const [applied, setApplied] = useState<Filters>(EMPTY);
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<AdminPaymentsPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [target, setTarget] = useState<AdminPaymentRow | null>(null);
  const [statusRow, setStatusRow] = useState<AdminPaymentRow | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await fetchAdminPayments(accessToken, { ...applied, limit: String(PAGE_SIZE), offset: String(offset) }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ödemeler yüklenemedi.");
    } finally {
      setLoading(false);
    }
  }, [accessToken, applied, offset]);

  useEffect(() => {
    void load();
  }, [load]);

  const apply = () => {
    setOffset(0);
    setApplied(draft);
  };
  const clear = () => {
    setDraft(EMPTY);
    setOffset(0);
    setApplied(EMPTY);
  };
  const set = (k: keyof Filters) => (e: { target: { value: string } }) => setDraft((d) => ({ ...d, [k]: e.target.value }));
  const onEnter = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") apply();
  };
  /** Açılır listeler ve hızlı tarih düğmeleri seçilir seçilmez uygulanır; yazı/tutar kutuları için "Ara" gerekir. */
  const applyNow = (next: Filters) => {
    setDraft(next);
    setApplied(next);
    setOffset(0);
    setSelected(new Set());
  };
  const setNow = (k: keyof Filters) => (e: { target: { value: string } }) => applyNow({ ...draft, [k]: e.target.value });
  const pickPreset = (p: RangePreset) => {
    const r = rangeForPreset(p);
    applyNow({ ...draft, from: r.from, to: r.to });
  };
  const clearDates = () => applyNow({ ...draft, from: "", to: "" });
  const dirty = JSON.stringify(draft) !== JSON.stringify(applied);
  const currentPreset = activePreset(applied.from, applied.to);
  const showArchived = applied.archived === "include";

  // Arşiv: yalnız listeden gizler; kayıt, fatura, iade kanıtı ve toplamlar değişmez.
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [archiveAsk, setArchiveAsk] = useState<{ ids: string[]; bulk: boolean; count: number; hasPaid: boolean } | null>(null);
  const [archiveBusy, setArchiveBusy] = useState(false);
  const toggleSel = (id: string) =>
    setSelected((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const askArchive = (rows: AdminPaymentRow[]) =>
    setArchiveAsk({
      ids: rows.map((r) => r.conversationId),
      bulk: false,
      count: rows.length,
      hasPaid: rows.some((r) => r.status === "completed" || r.status === "refunded"),
    });
  const doArchive = async () => {
    if (!archiveAsk) return;
    setArchiveBusy(true);
    try {
      const r = await archiveAdminPayments(
        accessToken,
        archiveAsk.bulk ? { bulk: "failed" } : { conversationIds: archiveAsk.ids, acknowledgePaid: archiveAsk.hasPaid },
      );
      setNotice({
        ok: true,
        text: `${r.archived} ödeme arşivlendi (listeden gizlendi). Kayıtlar silinmedi; "Arşivlenenleri göster" ile görüp geri alabilirsiniz.`,
      });
      setArchiveAsk(null);
      setSelected(new Set());
      void load();
    } catch (e) {
      setNotice({ ok: false, text: e instanceof Error ? e.message : "Arşivlenemedi." });
      setArchiveAsk(null);
    } finally {
      setArchiveBusy(false);
    }
  };
  const doUnarchive = async (ids: string[]) => {
    try {
      const r = await unarchiveAdminPayments(accessToken, ids);
      setNotice({ ok: true, text: `${r.restored} ödeme arşivden geri alındı.` });
      setSelected(new Set());
      void load();
    } catch (e) {
      setNotice({ ok: false, text: e instanceof Error ? e.message : "Geri alınamadı." });
    }
  };

  const onRefunded = (r: AdminRefundResult, row: AdminPaymentRow) => {
    setTarget(null);
    if (r.awaitingReturnInvoice) {
      setNotice({
        ok: true,
        text: `${row.user.email} kurumsal alıcı: kendisine fatura ekli e-posta gönderildi ve iade faturası istendi. İade faturası sisteme ulaşınca para otomatik iade edilecek.`,
      });
      void load();
      return;
    }
    setNotice({
      ok: r.providerRefunded,
      text: r.providerRefunded
        ? `${row.user.email} için iade PayTR üzerinden yapıldı; hesap planı Ücretsiz'e alındı.`
        : `${row.user.email} kaydı iade edildi ve plan Ücretsiz'e alındı, ANCAK para PayTR üzerinden otomatik iade EDİLMEDİ (bu ödeme PayTR kaydı değil). Parayı elle iade edin.`,
    });
    void load();
  };

  const filtersActive = JSON.stringify(applied) !== JSON.stringify(EMPTY);
  const total = data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.floor(offset / PAGE_SIZE) + 1;

  const [moreFilters, setMoreFilters] = useState(false);
  const [showSummary, setShowSummary] = useState(false);
  const selCls = "!w-auto";
  const opt = "bg-slate-900 text-slate-100";

  return (
    <div className="space-y-4">
      <PaymentSwitches accessToken={accessToken} collapsible />

      {notice && (
        <div
          role="status"
          className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            notice.ok ? "border-[var(--pv-yesil)]/40 bg-[var(--pv-yesil-z)] text-[var(--pv-yesil)]" : "border-[var(--pv-sari-c)] bg-[var(--pv-sari-z)] text-[var(--pv-sari)]"
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Kapat">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {data && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <PvKpi label="Listedeki kayıt" value={compactNumber(data.total)} sub={showArchived ? "arşivlenenler dahil" : "arşivlenenler gizli"} />
          <PvKpi label="Ödenen (seçili dönem)" value={money(data.totals.completedAmount, "TRY")} sub={`${data.totals.completedCount.toLocaleString("tr-TR")} ödeme · arşiv toplamı etkilemez`} />
          <PvKpi label="İade edilen (seçili dönem)" value={money(data.totals.refundedAmount, "TRY")} sub={`${data.totals.refundedCount.toLocaleString("tr-TR")} ödeme`} />
        </div>
      )}

      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <PvSearch value={draft.q} onChange={set("q")} onKeyDown={onEnter} placeholder="ornek@mail.com veya Ayşe Yılmaz" aria-label="Ödeme ara" className="min-w-[200px]" />
          <PvSelect aria-label="Durum" className={selCls} value={draft.status} onChange={setNow("status")}>
            <option value="all" className={opt}>Tüm durumlar</option>
            <option value="completed" className={opt}>Ödendi</option>
            <option value="refunded" className={opt}>İade edildi</option>
            <option value="pending" className={opt}>Bekliyor</option>
            <option value="failed" className={opt}>Başarısız</option>
            <option value="expired" className={opt}>Süresi doldu</option>
          </PvSelect>
          <PvSelect aria-label="Ürün türü" className={selCls} value={draft.kind} onChange={setNow("kind")}>
            <option value="all" className={opt}>Tüm ürünler</option>
            {Object.entries(KIND_LABEL).map(([k, v]) => (
              <option key={k} value={k} className={opt}>{v}</option>
            ))}
          </PvSelect>
          <PvSelect aria-label="Paket" className={selCls} value={draft.plan} onChange={setNow("plan")}>
            <option value="all" className={opt}>Tüm paketler</option>
            {Object.entries(PLAN_LABEL).filter(([k]) => k !== "FREE").map(([k, v]) => (
              <option key={k} value={k} className={opt}>{v}</option>
            ))}
          </PvSelect>
          <PvBtn onClick={() => setMoreFilters((v) => !v)} aria-expanded={moreFilters}>Özel tarih ve tutar</PvBtn>
          <PvBtn
            tone={dirty ? "primary" : "ghost"}
            onClick={apply}
            title="Yazdığınız arama ve tutar kutularını uygular. Açılır listeler ve dönem düğmeleri seçince zaten uygulanır."
          >
            Ara
          </PvBtn>
          <PvBtn onClick={clear}>Temizle</PvBtn>
          <PvBtn onClick={() => void load()} disabled={loading} aria-label="Yenile">
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden /> Yenile
          </PvBtn>
        </div>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Hızlı tarih seçimi">
          <span className="text-xs font-semibold text-[var(--pv-soluk)]">Dönem:</span>
          {RANGE_PRESET_ORDER.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => pickPreset(p)}
              aria-pressed={currentPreset === p}
              className={`h-8 rounded-full border px-3 text-xs font-semibold transition ${
                currentPreset === p
                  ? "border-[var(--pv-ana)] bg-[var(--pv-ana-z)] text-[var(--pv-ana)]"
                  : "border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] text-[var(--pv-yazi)] hover:bg-[var(--pv-yuzey2)]"
              }`}
            >
              {RANGE_PRESET_LABEL[p]}
            </button>
          ))}
          {(applied.from || applied.to) && (
            <button type="button" onClick={clearDates} className="h-8 rounded-full px-2 text-xs font-semibold text-[var(--pv-soluk)] underline hover:text-[var(--pv-yazi)]">
              Tüm zamanlar
            </button>
          )}
          {(applied.from || applied.to) && !currentPreset && (
            <span className="text-xs text-[var(--pv-soluk)]">Özel aralık: {applied.from || "…"} – {applied.to || "…"}</span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <PvBtn className="!h-9" aria-pressed={showArchived} onClick={() => applyNow({ ...draft, archived: showArchived ? "hide" : "include" })}>
            <Archive className="h-4 w-4" aria-hidden /> {showArchived ? "Arşivlenenleri gizle" : "Arşivlenenleri göster"}
            {data?.archivedCount ? <span className="ml-1 rounded-full bg-[var(--pv-yuzey2)] px-1.5 text-xs tabular-nums">{data.archivedCount}</span> : null}
          </PvBtn>
          {(data?.archivableFailedCount ?? 0) > 0 && (
            <PvBtn
              className="!h-9"
              onClick={() => setArchiveAsk({ ids: [], bulk: true, count: data?.archivableFailedCount ?? 0, hasPaid: false })}
              title="Başarısız ve süresi dolmuş tüm kayıtları listeden gizler. Ödenmiş satışlara dokunmaz."
            >
              Başarısız ve süresi dolanların hepsini arşivle ({data?.archivableFailedCount})
            </PvBtn>
          )}
        </div>
        {selected.size > 0 && data && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--pv-ana)]/40 bg-[var(--pv-ana-z)] px-3 py-2 text-sm text-[var(--pv-yazi)]">
            <span className="font-semibold">{selected.size} ödeme seçili</span>
            {data.rows.some((r) => selected.has(r.conversationId) && !r.archived) && (
              <PvBtn className="!h-8" onClick={() => askArchive(data.rows.filter((r) => selected.has(r.conversationId) && !r.archived))}>
                <Archive className="h-4 w-4" aria-hidden /> Seçilenleri arşivle
              </PvBtn>
            )}
            {data.rows.some((r) => selected.has(r.conversationId) && r.archived) && (
              <PvBtn
                className="!h-8"
                onClick={() => void doUnarchive(data.rows.filter((r) => selected.has(r.conversationId) && r.archived).map((r) => r.conversationId))}
              >
                <ArchiveRestore className="h-4 w-4" aria-hidden /> Seçilenleri geri al
              </PvBtn>
            )}
            <button type="button" className="text-xs font-semibold underline" onClick={() => setSelected(new Set())}>Seçimi kaldır</button>
          </div>
        )}
        {moreFilters && (
          <div className="grid gap-3 rounded-2xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] p-4 sm:grid-cols-2 lg:grid-cols-4">
            <label><span className="mb-1 block text-xs font-semibold text-[var(--pv-soluk)]">Tarih (başlangıç)</span><PvInput type="date" value={draft.from} onChange={set("from")} onKeyDown={onEnter} /></label>
            <label><span className="mb-1 block text-xs font-semibold text-[var(--pv-soluk)]">Tarih (bitiş)</span><PvInput type="date" value={draft.to} onChange={set("to")} onKeyDown={onEnter} /></label>
            <label><span className="mb-1 block text-xs font-semibold text-[var(--pv-soluk)]">En az tutar (TL)</span><PvInput type="number" min="0" value={draft.minAmount} onChange={set("minAmount")} onKeyDown={onEnter} /></label>
            <label><span className="mb-1 block text-xs font-semibold text-[var(--pv-soluk)]">En çok tutar (TL)</span><PvInput type="number" min="0" value={draft.maxAmount} onChange={set("maxAmount")} onKeyDown={onEnter} /></label>
          </div>
        )}
      </div>

      {data?.truncated && (
        <p className="rounded-xl border border-[var(--pv-sari-c)] bg-[var(--pv-sari-z)] px-4 py-3 text-sm font-medium text-[var(--pv-sari)]">
          Çok sayıda kayıt var; yalnızca en yeni 5000 kayıt tarandı. Eski bir ödemeyi bulmak için tarih aralığını daraltın.
        </p>
      )}
      {error && <ErrorBox title="Ödemeler alınamadı" text={error} onRetry={() => void load()} />}

      <PvCard className="overflow-hidden">
        <div className="hidden items-center gap-3 border-b border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] px-4 py-3 text-xs font-semibold text-[var(--pv-soluk)] xl:flex">
          <div className="w-5 shrink-0">
            <input
              type="checkbox"
              aria-label="Bu sayfadaki tümünü seç"
              checked={!!data && data.rows.length > 0 && data.rows.every((r) => selected.has(r.conversationId))}
              onChange={(e) => setSelected(e.target.checked && data ? new Set(data.rows.map((r) => r.conversationId)) : new Set())}
            />
          </div>
          <div className="w-28 shrink-0">Tarih</div>
          <div className="min-w-0 flex-1">Müşteri</div>
          <div className="w-24 shrink-0">Ürün</div>
          <div className="w-24 shrink-0 text-right">Tutar</div>
          <div className="w-28 shrink-0">Ödeme</div>
          <div className="w-72 shrink-0">Fatura</div>
          <div className="w-40 shrink-0 text-right">İşlem</div>
        </div>
        {loading && !data && <SkeletonRows n={6} />}
        {data && data.rows.length === 0 && (
          <EmptyBox
            title={filtersActive ? "Eşleşen kayıt yok" : "Henüz satış yok"}
            text={filtersActive ? "Aramayı, dönemi veya süzgeci değiştirin." : "İlk ödeme geldiğinde burada görünür."}
            action={filtersActive ? <PvBtn onClick={clear}>Süzgeci temizle</PvBtn> : undefined}
          />
        )}
        {data?.rows.map((r) => (
          <div
            key={r.conversationId}
            className={`flex flex-wrap items-start gap-x-3 gap-y-2 border-b border-[var(--pv-cizgi)] px-4 py-3 last:border-0 hover:bg-[var(--pv-yuzey2)]/40 xl:flex-nowrap ${r.archived ? "opacity-60" : ""}`}
          >
            <div className="w-5 shrink-0 pt-1">
              <input type="checkbox" aria-label={`${r.user.email} ödemesini seç`} checked={selected.has(r.conversationId)} onChange={() => toggleSel(r.conversationId)} />
            </div>
            <div className="w-full shrink-0 text-xs tabular-nums text-[var(--pv-soluk)] xl:w-28 xl:text-sm xl:text-[var(--pv-yazi)]">
              {dateTime(r.completedAt ?? r.createdAt)}
              {r.refundedAt && <div className="text-xs text-[var(--pv-soluk)]">İade: {dateTime(r.refundedAt)}</div>}
            </div>
            <div className="flex min-w-0 flex-1 basis-[280px] items-center gap-3 xl:min-w-[260px]">
              <Avatar name={r.user.name || r.user.email} />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[var(--pv-yazi)]" title={r.user.name || undefined}>{r.user.name || "—"}</p>
                <p className="break-all text-xs leading-snug text-[var(--pv-soluk)]" title={r.user.email}>{r.user.email}</p>
              </div>
            </div>
            <div className="w-24 shrink-0 text-sm text-[var(--pv-yazi)]">
              {KIND_LABEL[r.kind] ?? r.kind}
              {r.kind === "plan" && (
                <div className="text-xs text-[var(--pv-soluk)]">
                  {PLAN_LABEL[r.plan] ?? r.plan}, {r.billingCycle === "YEARLY" ? "yıllık" : "aylık"}
                </div>
              )}
              {r.discountPercent ? <div className="text-xs text-[var(--pv-sari)]">%{r.discountPercent} indirim</div> : null}
            </div>
            <div className="shrink-0 text-right text-sm font-bold tabular-nums text-[var(--pv-yazi)] xl:w-24">
              {money(r.amount, r.currency)}
              {r.kdvAmount && <div className="text-xs font-normal text-[var(--pv-soluk)]">KDV {r.kdvAmount}</div>}
            </div>
            <div className="w-28 shrink-0">
              <Pill tone={STATUS_TONE[r.status] ?? "gray"}>{STATUS_LABEL[r.status] ?? r.status}</Pill>
              {r.archived && <div className="mt-1 text-[11px] font-semibold text-[var(--pv-sari)]">Arşivde (listeden gizli)</div>}
              <div className="mt-1 text-[11px] text-[var(--pv-soluk)]">{r.provider === "paytr" ? "PayTR" : "Diğer sağlayıcı"}</div>
            </div>
            <div className="min-w-0 basis-full text-[var(--pv-soluk)] xl:w-72 xl:shrink-0 xl:basis-auto">
              <InvoiceCell accessToken={accessToken} row={r} onChanged={() => void load()} />
            </div>
            <div className="ml-auto flex shrink-0 flex-wrap items-center justify-end gap-2 xl:w-40">
              {r.archived ? (
                <PvBtn className="!h-9" onClick={() => void doUnarchive([r.conversationId])}>
                  <ArchiveRestore className="h-3.5 w-3.5" aria-hidden /> Geri al
                </PvBtn>
              ) : (
                <PvBtn className="!h-9" onClick={() => askArchive([r])} title="Listeden gizler; kayıt silinmez">
                  <Archive className="h-3.5 w-3.5" aria-hidden /> Arşivle
                </PvBtn>
              )}
              {r.provider === "paytr" && (
                <PvBtn className="!h-9" onClick={() => setStatusRow(r)}>PayTR durumunu sorgula</PvBtn>
              )}
              {r.refundable ? (
                <PvBtn className="!h-9" tone="danger" onClick={() => setTarget(r)}>
                  <Undo2 className="h-3.5 w-3.5" aria-hidden /> İade et
                </PvBtn>
              ) : null}
            </div>
          </div>
        ))}
      </PvCard>

      {data && total > PAGE_SIZE && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-[var(--pv-soluk)]">
          <span>
            {offset + 1}-{Math.min(offset + PAGE_SIZE, total)} / {total.toLocaleString("tr-TR")} · sayfa {page} / {pageCount}
          </span>
          <div className="flex gap-2">
            <PvBtn className="!h-9" disabled={offset === 0 || loading} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>Önceki</PvBtn>
            <PvBtn className="!h-9" disabled={offset + PAGE_SIZE >= total || loading} onClick={() => setOffset(offset + PAGE_SIZE)}>Sonraki</PvBtn>
          </div>
        </div>
      )}

      <div>
        <PvBtn onClick={() => setShowSummary((v) => !v)} aria-expanded={showSummary}>
          {showSummary ? "Gelir ve KDV özetini gizle" : "Gelir ve KDV özetini göster"}
        </PvBtn>
        {showSummary ? <div className="mt-3"><PaymentsSummary accessToken={accessToken} /></div> : null}
      </div>

      {archiveAsk && (
        <ConfirmDialog
          tone={archiveAsk.hasPaid ? "warning" : "info"}
          title={archiveAsk.bulk ? `${archiveAsk.count} başarısız ödeme arşivlensin mi?` : `${archiveAsk.count} ödeme arşivlensin mi?`}
          subtitle="Arşivlenen ödemeler listeden gizlenir"
          points={[
            "Kayıt silinmez: ödeme, fatura, iade ve itiraz kanıtı olduğu gibi kalır.",
            "Gelir ve iade toplamları değişmez.",
            "İstediğiniz zaman \"Arşivlenenleri göster\" ile görüp geri alabilirsiniz.",
            ...(archiveAsk.bulk ? ["Yalnız başarısız ve süresi dolmuş kayıtlar arşivlenir; ödenmiş satışlara dokunulmaz."] : []),
            ...(archiveAsk.hasPaid
              ? ["DİKKAT: Seçtikleriniz arasında ödenmiş veya iade edilmiş gerçek satış var. Bunları gizlemek muhasebe takibinizi zorlaştırabilir; yine de gizlemek istediğinizden emin olun."]
              : []),
          ]}
          confirmLabel="Evet, arşivle"
          busy={archiveBusy}
          onCancel={() => setArchiveAsk(null)}
          onConfirm={() => void doArchive()}
        />
      )}

      {statusRow && <StatusDialog accessToken={accessToken} row={statusRow} onClose={() => setStatusRow(null)} />}

      {target && (
        <RefundDialog
          accessToken={accessToken}
          row={target}
          windowDays={data?.refundWindowDays ?? 7}
          onClose={() => setTarget(null)}
          onDone={(r) => onRefunded(r, target)}
        />
      )}
    </div>
  );
}

const INVOICE_ACTION_LABEL: Record<AdminInvoiceAction, string> = {
  AUTO: "Otomatiğe döndür",
  VAT: "KDV'li kes (vadesinde)",
  CANCEL: "Fatura kesme",
  NOW: "Şimdi kes",
  NOW_VAT: "Şimdi KDV'li kes",
};

function cardNote(country: string | null | undefined): string | null {
  if (!country) return null;
  if (country === "??") return "Kart: belirlenemedi";
  return country === "TR" || country === "TURKEY" ? "Kart: yurt içi" : `Kart: yurt dışı (${country})`;
}

/** Fatura sütunu: ertelenmiş fatura durumu ve yönetici kararı (KDV'li kes / kesme / şimdi kes). */
function InvoiceCell({ accessToken, row, onChanged }: { accessToken: string; row: AdminPaymentRow; onChanged: () => void }) {
  const [busy, setBusy] = useState<AdminInvoiceAction | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [asking, setAsking] = useState<AdminInvoiceAction | null>(null);

  const act = async (a: AdminInvoiceAction) => {
    setBusy(a);
    setErr(null);
    try {
      const r = await postAdminInvoiceAction(accessToken, row.conversationId, a);
      if (r.outcome === "paused") setErr("Fatura kesme DURDURULMUŞ: önce üstteki 'Fatura kesme' düğmesini açın.");
      else if (r.outcome === "failed") setErr("Fatura kesilemedi (BirFatura hatası); sonraki saatlik turda yeniden denenir.");
      else onChanged();
      if (r.outcome === "paused" || r.outcome === "failed") onChanged();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "İşlem yapılamadı.");
    } finally {
      setBusy(null);
      setAsking(null);
    }
  };

  const btnBase =
    "!min-h-0 !h-7 inline-flex items-center gap-1 rounded-full border !px-2 !py-0 !text-[11px] font-semibold leading-none transition disabled:opacity-50";
  const btnNeutral = `${btnBase} border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] text-[var(--pv-yazi)] hover:opacity-80`;
  const btnPrimary = `${btnBase} border-[var(--pv-ana)]/40 bg-[var(--pv-ana-z)] text-[var(--pv-ana)] hover:opacity-80`;
  const btnDanger = `${btnBase} border-[var(--pv-kirmizi)]/40 bg-[var(--pv-kirmizi-z)] text-[var(--pv-kirmizi)] hover:opacity-80`;
  const card = cardNote(row.cardCountry);

  const returnNote =
    row.returnStatus === "requested"
      ? "İade faturası bekleniyor"
      : row.returnStatus === "received"
        ? "İade faturası alındı, iade yapılıyor"
        : row.returnStatus === "refunded" && row.returnInvoiceNo
          ? `İade faturası: ${row.returnInvoiceNo}`
          : row.returnStatus === "cancel_needed"
            ? "Fatura İPTAL edilmeli (BirFatura panelinden)"
            : null;
  if (row.invoiceNo) {
    return (
      <div>
        <Pill tone="green">{row.invoiceNo}</Pill>
        {returnNote && <div className="mt-0.5 text-[11px] font-semibold text-[var(--pv-sari)]">{returnNote}</div>}
      </div>
    );
  }
  if (row.status !== "completed") {
    return <Pill tone="gray" dot={false}>{row.invoiceStatus === "skipped_refunded" ? "İade: fatura kesilmedi" : row.invoiceStatus ?? "Yok"}</Pill>;
  }
  if (row.invoiceStatus === "issued") return <Pill tone="green">Kesildi</Pill>;
  if (row.invoiceStatus === "processing") return <Pill tone="amber">Kesiliyor…</Pill>;

  const cancelled = row.invoiceStatus === "cancelled";
  const due = row.invoiceDueAt ? dateTime(row.invoiceDueAt) : null;
  const headline = cancelled
    ? "Fatura kesilmeyecek (karar verildi)"
    : row.invoiceStatus === "scheduled"
      ? `${row.invoiceAction === "VAT" ? "KDV'li" : "Otomatik"} kesilecek: ${due ?? "—"}`
      : "Fatura yok";

  return (
    <div className="min-w-0 space-y-1.5 xl:min-w-[210px]">
      <Pill tone={cancelled ? "gray" : "amber"}>{headline}</Pill>
      {card && <div className="text-[11px] text-[var(--pv-soluk)]">{card}</div>}
      <div className="flex flex-wrap gap-1.5">
        {!cancelled && row.invoiceAction !== "VAT" && (
          <button type="button" className={btnNeutral} disabled={busy !== null} onClick={() => setAsking("VAT")}>
            <Receipt className="h-3 w-3" aria-hidden />{INVOICE_ACTION_LABEL.VAT}
          </button>
        )}
        {!cancelled && row.invoiceAction === "VAT" && (
          <button type="button" className={btnNeutral} disabled={busy !== null} onClick={() => setAsking("AUTO")}>
            <RotateCcw className="h-3 w-3" aria-hidden />{INVOICE_ACTION_LABEL.AUTO}
          </button>
        )}
        <button type="button" className={btnPrimary} disabled={busy !== null} onClick={() => setAsking("NOW")}>
          <Zap className="h-3 w-3" aria-hidden />{INVOICE_ACTION_LABEL.NOW}
        </button>
        <button type="button" className={btnPrimary} disabled={busy !== null} onClick={() => setAsking("NOW_VAT")}>
          <Zap className="h-3 w-3" aria-hidden />{INVOICE_ACTION_LABEL.NOW_VAT}
        </button>
        {cancelled ? (
          <button type="button" className={btnNeutral} disabled={busy !== null} onClick={() => setAsking("AUTO")}>
            <RotateCcw className="h-3 w-3" aria-hidden />Yeniden planla
          </button>
        ) : (
          <button type="button" className={btnDanger} disabled={busy !== null} onClick={() => setAsking("CANCEL")}>
            <Ban className="h-3 w-3" aria-hidden />{INVOICE_ACTION_LABEL.CANCEL}
          </button>
        )}
      </div>
      {err && <div className="text-[11px] text-rose-200">{err}</div>}
      {asking && (
        <ConfirmDialog
          tone={INVOICE_CONFIRM[asking].tone}
          title={INVOICE_CONFIRM[asking].title}
          subtitle={`${row.user.email} · sipariş ${row.conversationId}`}
          points={INVOICE_CONFIRM[asking].points}
          confirmLabel={INVOICE_CONFIRM[asking].confirmLabel}
          busy={busy !== null}
          onCancel={() => setAsking(null)}
          onConfirm={() => void act(asking)}
        />
      )}
    </div>
  );
}

/** Fatura karar düğmelerinin ortada açılan ikinci onay metinleri. */
const INVOICE_CONFIRM: Record<AdminInvoiceAction, { tone: ConfirmTone; title: string; confirmLabel: string; points: string[] }> = {
  AUTO: {
    tone: "info",
    title: "Otomatiğe döndürülsün mü?",
    confirmLabel: "Evet, otomatiğe döndür",
    points: [
      "Daha önce verdiğiniz karar kaldırılır.",
      "Fatura planlanan günde, kart ve adrese bakılarak sistem tarafından otomatik kesilir.",
    ],
  },
  VAT: {
    tone: "info",
    title: "KDV'li kesilsin mi?",
    confirmLabel: "Evet, KDV'li kes",
    points: [
      "Fatura yine planlanan günde (ödemeden yaklaşık 6,5 gün sonra) kesilir, ama KDV'li olur.",
      "Müşterinin Türkiye'den olduğundan eminseniz doğru seçimdir.",
      "Bu sürede iade olursa fatura hiç kesilmez.",
    ],
  },
  NOW: {
    tone: "warning",
    title: "Fatura şimdi kesilsin mi?",
    confirmLabel: "Evet, şimdi kes",
    points: [
      "Fatura hemen GİB'e iletilir; geri alınamaz.",
      "KDV durumunu sistem kart ve adrese bakarak kendisi belirler.",
      "7 günlük iade süresi dolmadan kesilirse, müşteri iade ederse iptal ya da iade faturası gerekir.",
    ],
  },
  NOW_VAT: {
    tone: "warning",
    title: "Fatura şimdi ve KDV'li kesilsin mi?",
    confirmLabel: "Evet, şimdi KDV'li kes",
    points: [
      "Fatura hemen GİB'e iletilir; geri alınamaz.",
      "KDV mutlaka uygulanır (yurt içi müşteri gibi).",
      "7 günlük iade süresi dolmadan kesilirse, müşteri iade ederse iptal ya da iade faturası gerekir.",
    ],
  },
  CANCEL: {
    tone: "danger",
    title: "Bu satışa fatura kesilmesin mi?",
    confirmLabel: "Evet, fatura kesme",
    points: [
      "Satış geçerliyse fatura kesmemek yasal risktir (fatura 7 gün içinde kesilmek zorundadır).",
      "Yalnızca satış gerçekten iptal ya da iade edildiyse kullanın.",
      "Sonradan vazgeçerseniz 'Yeniden planla' ile geri alabilirsiniz.",
    ],
  },
};

const STATUS_FIELD_LABEL: Record<string, string> = {
  payment_amount: "Sipariş tutarı",
  payment_total: "Müşterinin ödediği",
  payment_date: "İşlem tarihi",
  currency: "Para birimi",
  net_tutar: "Kesinti sonrası net",
  kesinti_tutari: "Kesinti",
  taksit: "Taksit",
  odeme_tipi: "Ödeme tipi",
  kart_marka: "Kart markası",
  kart_bin: "Kartın ilk 6 hanesi (BIN)",
};

/** PayTR Durum Sorgu cevabını yorumsuz, olduğu gibi gösterir (tahmin yok). */
function PaytrStatusView({ status }: { status: AdminPaytrStatus }) {
  if (!status.ok) {
    return (
      <p className="mt-2 rounded-md border border-amber-400/30 bg-amber-500/10 px-2.5 py-2 text-[12px] leading-relaxed text-amber-100">
        PayTR cevabı: <strong>{status.errNo}</strong> — {status.errMsg}
      </p>
    );
  }
  const f = status.fields;
  const returns = Array.isArray(f.returns) ? f.returns : [];
  return (
    <div className="mt-2 rounded-md border border-emerald-400/25 bg-emerald-500/[0.07] px-2.5 py-2 text-[12px] text-slate-100">
      <p className="font-semibold text-emerald-200">PayTR bu siparişi buluyor.</p>
      <dl className="mt-1.5 space-y-1">
        <div className="flex justify-between gap-3"><dt className="text-slate-400">Test işlemi mi?</dt><dd>{status.testMode ? "Evet (test)" : "Hayır (canlı)"}</dd></div>
        {Object.entries(STATUS_FIELD_LABEL).map(([k, label]) =>
          f[k] !== undefined && f[k] !== "" ? (
            <div key={k} className="flex justify-between gap-3"><dt className="text-slate-400">{label}</dt><dd>{String(f[k])}</dd></div>
          ) : null,
        )}
        <div className="flex justify-between gap-3">
          <dt className="text-slate-400">PayTR'deki iadeler</dt>
          <dd>{returns.length === 0 ? "Yok" : `${returns.length} kayıt: ${JSON.stringify(returns)}`}</dd>
        </div>
      </dl>
      <div className="mt-2 border-t border-white/[0.08] pt-2">
        <p className="font-semibold text-slate-200">Kayıtlı kart kanıtı (şifreli saklanır, burada çözülür)</p>
        {status.savedEvidence ? (
          <dl className="mt-1 space-y-1">
            <div className="flex justify-between gap-3"><dt className="text-slate-400">Kartın ilk 6 hanesi</dt><dd>{status.savedEvidence.bin ?? "—"}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-slate-400">Bulunan ülke</dt><dd>{status.savedEvidence.country === "??" ? "belirlenemedi" : status.savedEvidence.country ?? "—"}</dd></div>
            <div className="flex justify-between gap-3">
              <dt className="text-slate-400">Karar</dt>
              <dd>{status.savedEvidence.verdict === "FOREIGN" ? "Yurt dışı kart" : status.savedEvidence.verdict === "TR" ? "Yurt içi kart → KDV'li" : "Belirlenemedi → KDV'li"}</dd>
            </div>
          </dl>
        ) : (
          <p className="mt-1 text-slate-400">Bu ödeme için kart kanıtı kaydedilmemiş (yalnız yabancı para birimli ödemelerde ve istisna açıkken alınır).</p>
        )}
      </div>
    </div>
  );
}

function StatusDialog({ accessToken, row, onClose }: { accessToken: string; row: AdminPaymentRow; onClose: () => void }) {
  const [busy, setBusy] = useState(true);
  const [status, setStatus] = useState<AdminPaytrStatus | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const r = await fetchAdminPaytrStatus(accessToken, row.conversationId);
        if (alive) setStatus(r);
      } catch (e) {
        if (alive) setErr(e instanceof Error ? e.message : "PayTR durumu sorgulanamadı.");
      } finally {
        if (alive) setBusy(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [accessToken, row.conversationId]);

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="PayTR durumu">
      <div className="w-full max-w-md rounded-2xl border border-white/[0.12] bg-slate-900 p-5 shadow-2xl">
        <h2 className="text-base font-bold text-white">PayTR durumu</h2>
        <p className="mt-1 text-[12px] text-slate-400">{row.user.email} · sipariş {row.conversationId} (para hareketi yapmaz, yalnız sorgular)</p>
        {busy && <p className="mt-3 flex items-center gap-2 text-[12.5px] text-slate-300"><Loader2 className="h-4 w-4 animate-spin" /> Sorgulanıyor…</p>}
        {err && <p className="mt-3 text-[12px] text-rose-200">{err}</p>}
        {status && <PaytrStatusView status={status} />}
        <div className="mt-4 flex justify-end">
          <button type="button" onClick={onClose} className="rounded-lg border border-white/[0.14] px-3 py-1.5 text-[12.5px] font-semibold text-slate-100 hover:bg-white/[0.06]">Kapat</button>
        </div>
      </div>
    </div>
  );
}

function RefundDialog({
  accessToken,
  row,
  windowDays,
  onClose,
  onDone,
}: {
  accessToken: string;
  row: AdminPaymentRow;
  windowDays: number;
  onClose: () => void;
  onDone: (r: AdminRefundResult) => void;
}) {
  const [reason, setReason] = useState("");
  const [force, setForce] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const outsideWindow = !row.withinRefundWindow;
  const creditPack = row.kind === "topup";
  const aiUnlocked = Boolean(row.aiFullAccessAt);
  const needsForce = outsideWindow || creditPack || aiUnlocked;
  const canSubmit = reason.trim().length > 0 && (!needsForce || force) && !busy;

  const submit = async () => {
    setBusy(true);
    setErr(null);
    try {
      onDone(await refundAdminPayment(accessToken, row.conversationId, reason.trim(), needsForce && force));
    } catch (e) {
      setErr(e instanceof Error ? e.message : "İade yapılamadı.");
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="İade onayı">
      <div className="w-full max-w-md rounded-2xl border border-white/[0.12] bg-slate-900 p-5 shadow-2xl">
        <h2 className="text-base font-bold text-white">İadeyi onayla</h2>
        <dl className="mt-3 space-y-1.5 rounded-xl border border-white/[0.08] bg-black/25 p-3 text-[12.5px]">
          <div className="flex justify-between gap-3"><dt className="text-slate-400">Kullanıcı</dt><dd className="text-right text-slate-100">{row.user.name || "—"}<br />{row.user.email}</dd></div>
          <div className="flex justify-between gap-3"><dt className="text-slate-400">Ürün</dt><dd className="text-slate-100">{KIND_LABEL[row.kind]} · {PLAN_LABEL[row.plan] ?? row.plan}</dd></div>
          <div className="flex justify-between gap-3"><dt className="text-slate-400">İşlem tarihi</dt><dd className="text-slate-100">{dateTime(row.completedAt ?? row.createdAt)}</dd></div>
          <div className="flex justify-between gap-3"><dt className="text-slate-400">İade tutarı</dt><dd className="font-bold text-rose-200">{money(row.amount, row.currency)}</dd></div>
          <div className="flex justify-between gap-3"><dt className="text-slate-400">Sağlayıcı</dt><dd className="text-slate-100">{row.provider === "paytr" ? "PayTR (otomatik iade)" : "PayTR dışı (para elle iade edilir)"}</dd></div>
        </dl>

        <p className="mt-3 text-[12px] leading-relaxed text-amber-200">
          Bu işlem geri alınamaz. {row.provider === "paytr" ? "Tutar müşterinin kartına PayTR üzerinden iade edilir. " : ""}
          {creditPack ? "Hesapta kalan paket kredisi silinir; planı değişmez." : "Müşterinin planı Ücretsiz'e düşer."}
        </p>

        {needsForce && (
          <label className="mt-3 flex items-start gap-2 rounded-lg border border-amber-400/30 bg-amber-500/10 p-3 text-[12px] text-amber-100">
            <input type="checkbox" className="mt-0.5" checked={force} onChange={(e) => setForce(e.target.checked)} />
            <span>
              {aiUnlocked && !creditPack
                ? "Müşteri yapay zekâ hakkının tamamını açıp 7 günlük iade garantisinden vazgeçti. Yine de iade ediyorum."
                : creditPack
                ? "Kredi paketi iade edilmez. Bizden kaynaklanan bir hata (ör. çift çekim) olduğu için iade ediyorum."
                : `Ödeme ${windowDays} günlük iade süresini aşmış. Süreyi bilerek aşarak iade etmek istiyorum.`}
            </span>
          </label>
        )}

        <label className={`${LABEL} mt-3`} htmlFor="refund-reason">İade nedeni (zorunlu)</label>
        <textarea
          id="refund-reason"
          rows={2}
          maxLength={500}
          className={FIELD}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Örn: müşteri talebi, 7 gün içinde cayma"
        />

        {err && <p className="mt-3 rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-[12px] text-rose-200">{err}</p>}

        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={busy} className="rounded-lg border border-white/[0.12] px-4 py-2 text-[13px] font-semibold text-slate-200 hover:bg-white/[0.05] disabled:opacity-50">
            Vazgeç
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={!canSubmit}
            className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-[13px] font-bold text-white hover:bg-rose-500 disabled:opacity-40"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} İadeyi yap
          </button>
        </div>
      </div>
    </div>
  );
}
