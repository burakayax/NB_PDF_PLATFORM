import { Avatar, Pill, PvBtn, PvSearch, PvSelect, type PillTone } from "../shell/ui";
import { usePanelFocus } from "../search/panelFocus";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Mail, UserPlus } from "lucide-react";
import {
  createAdminUser,
  deleteAdminUser,
  fetchAdminBlockedEmails,
  fetchAdminUserDetail,
  fetchAdminUsers,
  patchAdminUser,
  grantAdminTempPlan,
  setAdminTeamSeats,
  postAdminBlockedEmail,
  deleteAdminBlockedEmail,
  adminResetUserRateLimit,
  postAdminGrantBonusOpsToday,
  postAdminSetCustomDailyLimit,
  type AdminUserDetail,
  type AdminUserRow,
  type BlockedEmailRow,
} from "../../api/admin";
import type { AdminUiMode } from "../adminTypes";
import { AdminField, adminInputClass, AdminSection, AdminToggle, AdminImpactCard, AdminMutedBox, ConfirmModal } from "../mosaic/adminPrimitives";
import { AdminToolbar } from "../mosaic/AdminToolbar";
import { EmptyState } from "../mosaic/EmptyState";
import { MotionSlideOver } from "../mosaic/MotionSlideOver";

type Props = { accessToken: string; uiMode: AdminUiMode };

function userInitials(u: AdminUserRow): string {
  const n = (u.name ?? `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim()) || u.email;
  const p = n.split(/[\s@._-]+/).filter(Boolean);
  if (p.length >= 2) {
    return (p[0]![0]! + p[1]![0]!).toUpperCase();
  }
  return n.slice(0, 2).toUpperCase();
}

function userStatus(
  u: AdminUserRow,
  blockedSet: Set<string>,
): { label: string; className: string } {
  if (u.role === "ADMIN") {
    return { label: "Yönetici", className: "bg-[var(--pv-ana-z)] text-[var(--pv-ana)] ring-violet-500/35" };
  }
  if (blockedSet.has(u.email.toLowerCase())) {
    return { label: "Kara liste", className: "bg-[var(--pv-kirmizi-z)] text-[var(--pv-kirmizi)] ring-rose-500/35" };
  }
  if (!u.isVerified) {
    return { label: "E-posta onayı bekliyor", className: "bg-[var(--pv-sari-z)] text-[var(--pv-sari)] ring-amber-500/35" };
  }
  if (u.plan === "FREE") {
    return { label: "Ücretsiz", className: "bg-slate-500/20 text-[var(--pv-yazi)] ring-slate-500/35" };
  }
  // Ücretli abone — planı göster (Starter / Plus / Pro / Business).
  const paidLabels: Record<string, string> = { STARTER: "Starter", PLUS: "Plus", BUSINESS: "İşletme" };
  return { label: paidLabels[u.plan] ?? "Pro", className: "bg-[var(--pv-yesil-z)] text-[var(--pv-yesil)] ring-emerald-500/30" };
}

const PAGE_SIZE = 20;
const PLAN_TR: Record<string, string> = { FREE: "Ücretsiz", STARTER: "Başlangıç", PLUS: "Plus", PRO: "Pro", BUSINESS: "İşletme" };

export function AdminUserManagement({ accessToken, uiMode }: Props) {
  const advanced = uiMode === "advanced";
  const [q, setQ] = useState("");
  const [qDebounced, setQDebounced] = useState("");
  usePanelFocus("users", (f) => {
    if (f.query !== undefined) setQ(f.query);
  });
  const [plan, setPlan] = useState<"all" | "FREE" | "STARTER" | "PLUS" | "PRO" | "BUSINESS">("all");
  const [verified, setVerified] = useState<"all" | "yes" | "no">("all");
  // Sıralama — backend createdAt/email/plan (asc/desc) destekler.
  const [sortKey, setSortKey] = useState<"createdAt-desc" | "createdAt-asc" | "plan-desc" | "email-asc">("createdAt-desc");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<AdminUserRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<BlockedEmailRow[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newFirst, setNewFirst] = useState("");
  const [newLast, setNewLast] = useState("");
  const [selectOpen, setSelectOpen] = useState<AdminUserRow | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmDlg, setConfirmDlg] = useState<{
    title: string;
    message: string;
    action: () => Promise<void>;
    confirmLabel?: string;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [blockEmailInput, setBlockEmailInput] = useState("");
  const [blockReasonInput, setBlockReasonInput] = useState("");
  const [detailUser, setDetailUser] = useState<AdminUserRow | null>(null);
  const [detailData, setDetailData] = useState<AdminUserDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailTab, setDetailTab] = useState<"payments" | "tools">("payments");

  const debRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (debRef.current) clearTimeout(debRef.current);
    debRef.current = setTimeout(() => {
      setQDebounced(q);
      setPage(1);
    }, 380);
    return () => {
      if (debRef.current) clearTimeout(debRef.current);
    };
  }, [q]);

  const blockedSet = useMemo(
    () => new Set(blocked.map((b) => b.email.toLowerCase())),
    [blocked],
  );

  const loadBlocked = useCallback(async () => {
    try {
      setBlocked(await fetchAdminBlockedEmails(accessToken));
    } catch {
      /* ignore */
    }
  }, [accessToken]);

  const openDetail = useCallback(async (u: AdminUserRow) => {
    setDetailUser(u);
    setDetailData(null);
    setDetailLoading(true);
    setDetailTab("payments");
    try {
      const data = await fetchAdminUserDetail(accessToken, u.id);
      setDetailData(data);
    } catch {
      /* ignore */
    } finally {
      setDetailLoading(false);
    }
  }, [accessToken]);

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const [sort, dir] = sortKey.split("-") as ["createdAt" | "email" | "plan", "asc" | "desc"];
      const res = await fetchAdminUsers(accessToken, {
        q: qDebounced.trim() || undefined,
        page,
        pageSize: PAGE_SIZE,
        sort,
        dir,
        plan: plan === "all" ? "all" : plan,
        verified,
      });
      setRows(res.items);
      setTotal(res.total);
      setSelected(new Set());
    } catch (e) {
      setErr(e instanceof Error ? e.message : "İstek başarısız");
    } finally {
      setLoading(false);
    }
  }, [accessToken, qDebounced, page, plan, verified, sortKey]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void loadBlocked();
  }, [loadBlocked]);

  const requestDanger = useCallback(
    (opts: { title: string; message: string; confirmLabel?: string; action: () => Promise<void> }) => {
      setConfirmDlg(opts);
    },
    [],
  );

  const pageIds = useMemo(() => new Set(rows.map((r) => r.id)), [rows]);
  const allOnPage = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const toggleAllPage = () => {
    if (allOnPage) {
      setSelected((s) => {
        const n = new Set(s);
        for (const id of pageIds) n.delete(id);
        return n;
      });
    } else {
      setSelected((s) => {
        const n = new Set(s);
        for (const id of pageIds) n.add(id);
        return n;
      });
    }
  };

  const copySelectedEmails = useCallback(() => {
    const emails = rows.filter((r) => selected.has(r.id)).map((r) => r.email);
    if (emails.length === 0) return;
    void navigator.clipboard.writeText(emails.join(", "));
  }, [rows, selected]);

  return (
    <div className="space-y-6">
      <ConfirmModal
        open={!!confirmDlg}
        title={confirmDlg?.title ?? ""}
        message={confirmDlg?.message ?? ""}
        confirmLabel={confirmDlg?.confirmLabel ?? "Onayla"}
        cancelLabel="Vazgeç"
        variant="danger"
        busy={confirmBusy}
        onClose={() => {
          if (!confirmBusy) setConfirmDlg(null);
        }}
        onConfirm={async () => {
          if (!confirmDlg) return;
          setConfirmBusy(true);
          try {
            await confirmDlg.action();
            setConfirmDlg(null);
          } finally {
            setConfirmBusy(false);
          }
        }}
      />

      <div className="flex flex-wrap items-center gap-2">
        <PvSearch value={q} onChange={(e) => setQ(e.target.value)} placeholder="E-posta veya ad ara" aria-label="Kullanıcı ara" className="min-w-0" />
        <PvSelect aria-label="Plan" className="!w-auto" value={plan} onChange={(e) => { setPage(1); setPlan(e.target.value as typeof plan); }}>
          <option value="all" className="bg-[var(--pv-yuzey)] text-[var(--pv-yazi)]">Tüm paketler</option>
          <option value="FREE" className="bg-[var(--pv-yuzey)] text-[var(--pv-yazi)]">Ücretsiz</option>
          <option value="STARTER" className="bg-[var(--pv-yuzey)] text-[var(--pv-yazi)]">Başlangıç</option>
          <option value="PLUS" className="bg-[var(--pv-yuzey)] text-[var(--pv-yazi)]">Plus</option>
          <option value="PRO" className="bg-[var(--pv-yuzey)] text-[var(--pv-yazi)]">Pro</option>
          <option value="BUSINESS" className="bg-[var(--pv-yuzey)] text-[var(--pv-yazi)]">İşletme</option>
        </PvSelect>
        <PvSelect aria-label="E-posta onayı" className="!w-auto" value={verified} onChange={(e) => { setPage(1); setVerified(e.target.value as typeof verified); }}>
          <option value="all" className="bg-[var(--pv-yuzey)] text-[var(--pv-yazi)]">E-posta: tümü</option>
          <option value="yes" className="bg-[var(--pv-yuzey)] text-[var(--pv-yazi)]">Onaylı</option>
          <option value="no" className="bg-[var(--pv-yuzey)] text-[var(--pv-yazi)]">Onay bekliyor</option>
        </PvSelect>
        <PvSelect aria-label="Sıralama" className="!w-auto" value={sortKey} onChange={(e) => { setPage(1); setSortKey(e.target.value as typeof sortKey); }}>
          <option value="createdAt-desc" className="bg-[var(--pv-yuzey)] text-[var(--pv-yazi)]">Yeniden eskiye</option>
          <option value="createdAt-asc" className="bg-[var(--pv-yuzey)] text-[var(--pv-yazi)]">Eskiden yeniye</option>
          <option value="plan-desc" className="bg-[var(--pv-yuzey)] text-[var(--pv-yazi)]">Plana göre (abone önce)</option>
          <option value="email-asc" className="bg-[var(--pv-yuzey)] text-[var(--pv-yazi)]">E-postaya göre (A-Z)</option>
        </PvSelect>
        <PvBtn tone="primary" onClick={() => setCreateOpen((v) => !v)}>
          <UserPlus className="h-4 w-4" aria-hidden />
          {createOpen ? "Formu gizle" : "Kullanıcı ekle"}
        </PvBtn>
      </div>

      {selected.size > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--pv-ana)]/30 bg-[var(--pv-ana-z)] px-4 py-3">
          <p className="text-sm text-[var(--pv-ana)]">
            <span className="font-bold">{selected.size}</span> kullanıcı seçildi
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void copySelectedEmails()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pv-ana)] bg-[var(--pv-yuzey)] px-3 py-1.5 text-xs font-semibold text-[var(--pv-ana)]"
            >
              <Mail className="h-3.5 w-3.5" />
              E-postaları kopyala
            </button>
            <button type="button" onClick={() => setSelected(new Set())} className="text-xs text-[var(--pv-soluk)] underline">
              Seçimi temizle
            </button>
          </div>
        </div>
      ) : null}

      {createOpen ? (
        <AdminSection title="Yeni kullanıcı" description="E-posta bu panelde doğrulanmış kabul edilir.">
          <form
            className="grid gap-4 sm:grid-cols-2"
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await createAdminUser(accessToken, {
                  email: newEmail,
                  password: newPassword,
                  firstName: newFirst,
                  lastName: newLast,
                  plan: "FREE",
                  skipEmailVerification: true,
                });
                setNewEmail("");
                setNewPassword("");
                setCreateOpen(false);
                void load();
              } catch (er) {
                setErr(er instanceof Error ? er.message : "Oluşturma başarısız");
              }
            }}
          >
            <AdminField label="E-posta" description="Yeni hesabın giriş adresi. Daha önce kayıtlı bir adres olamaz.">
              <input required type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} className={adminInputClass} />
            </AdminField>
            <AdminField label="Şifre" description="Hesaba verilecek ilk şifre; kullanıcı sonra değiştirebilir.">
              <input required type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className={adminInputClass} />
            </AdminField>
            <AdminField label="Ad" description="Kullanıcının adı.">
              <input value={newFirst} onChange={(e) => setNewFirst(e.target.value)} className={adminInputClass} />
            </AdminField>
            <AdminField label="Soyad" description="Kullanıcının soyadı.">
              <input value={newLast} onChange={(e) => setNewLast(e.target.value)} className={adminInputClass} />
            </AdminField>
            <button type="submit" className="sm:col-span-2 rounded-xl bg-[var(--pv-dugme)] py-2.5 text-sm font-semibold text-white">
              Oluştur
            </button>
          </form>
        </AdminSection>
      ) : null}

      {err ? <p className="text-sm text-[var(--pv-kirmizi)]">{err}</p> : null}

      {loading && rows.length === 0 ? (
        <p className="text-sm text-[var(--pv-soluk)]">Yükleniyor…</p>
      ) : !loading && total === 0 ? (
        <EmptyState
          title="Kullanıcı bulunamadı"
          description="Arama veya filtreleri gevşetin; yeni hesap da oluşturabilirsiniz."
          ctaLabel="Filtreleri sıfırla"
          onCta={() => {
            setQ("");
            setQDebounced("");
            setPlan("all");
            setVerified("all");
            setPage(1);
            void load();
          }}
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)]">
          <div className="hidden items-center gap-3 border-b border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] px-4 py-3 text-xs font-semibold text-[var(--pv-soluk)] md:flex">
            <div className="w-5 shrink-0">
              <input type="checkbox" className="h-4 w-4" checked={allOnPage} onChange={toggleAllPage} aria-label="Sayfadakileri seç" />
            </div>
            <div className="min-w-0 flex-1">Kullanıcı</div>
            <div className="w-24 shrink-0">Paket</div>
            <div className="w-32 shrink-0">Durum</div>
            <div className="hidden w-28 shrink-0 lg:block">Konum</div>
            <div className="hidden w-24 shrink-0 xl:block">Kayıt</div>
            <div className="w-[140px] shrink-0 text-right">İşlem</div>
          </div>
          <ul>
            {rows.map((u) => {
              const st = userStatus(u, blockedSet);
              const ownerRow = u.isTeamMember && u.teamOwnerId ? rows.find((r) => r.id === u.teamOwnerId) : null;
              const statusText = st.label === "Yönetici" || st.label === "Kara liste" ? st.label : !u.isVerified ? "Onay bekliyor" : u.onlineNow ? "Aktif" : "Sitede değil";
              const tone: PillTone = st.label === "Kara liste" ? "red" : st.label === "Yönetici" ? "blue" : !u.isVerified ? "amber" : u.onlineNow ? "green" : "gray";
              return (
                <li key={u.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-[var(--pv-cizgi)] px-4 py-3 last:border-0 md:flex-nowrap">
                  <input type="checkbox" className="h-4 w-4 shrink-0" aria-label={`${u.email} seç`} checked={selected.has(u.id)}
                    onChange={() => setSelected((s0) => { const n = new Set(s0); if (n.has(u.id)) n.delete(u.id); else n.add(u.id); return n; })} />
                  <div className="flex min-w-0 flex-1 basis-[200px] items-center gap-3">
                    <Avatar name={u.name || u.firstName || u.email} />
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 text-sm font-semibold text-[var(--pv-yazi)]">
                        <span className="truncate">{u.name || u.firstName || "—"}</span>
                        {u.isTeamMember ? <span className="shrink-0 rounded-full bg-[var(--pv-ana-z)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pv-ana)]">Ekip üyesi</span> : null}
                      </p>
                      <p className="truncate text-xs text-[var(--pv-soluk)]">{u.email}</p>
                      {ownerRow ? <p className="truncate text-[11px] text-[var(--pv-soluk)]">↳ {ownerRow.name || ownerRow.email}</p> : null}
                    </div>
                  </div>
                  <div className="w-24 shrink-0 text-sm text-[var(--pv-yazi)]">{PLAN_TR[u.plan] ?? u.plan}</div>
                  <div className="w-32 shrink-0">
                    <Pill tone={tone}>{statusText}</Pill>
                  </div>
                  <div className="hidden w-28 shrink-0 truncate text-xs text-[var(--pv-soluk)] lg:block">{[u.city, u.country].filter(Boolean).join(", ") || "—"}</div>
                  <div className="hidden w-24 shrink-0 text-xs tabular-nums text-[var(--pv-soluk)] xl:block">
                    {new Date(u.createdAt).toLocaleDateString("tr-TR", { day: "2-digit", month: "short" })}
                  </div>
                  <div className="ml-auto flex w-[140px] shrink-0 items-center justify-end gap-2">
                    <PvBtn className="!h-9" onClick={() => void openDetail(u)} title="Detaylar ve geçmiş">Detay</PvBtn>
                    <PvBtn className="!h-9" tone="primary" onClick={() => setSelectOpen(u)}>Yönet</PvBtn>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-[var(--pv-soluk)]">
        <span>
          {total.toLocaleString("tr-TR")} kullanıcı · sayfa {page} / {Math.max(1, Math.ceil(total / PAGE_SIZE))}
        </span>
        <div className="flex gap-2">
          <PvBtn className="!h-9" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Önceki</PvBtn>
          <PvBtn className="!h-9" disabled={page * PAGE_SIZE >= total} onClick={() => setPage((p) => p + 1)}>Sonraki</PvBtn>
        </div>
      </div>

      <UserManagePanel
        user={selectOpen}
        accessToken={accessToken}
        onClose={() => setSelectOpen(null)}
        onRefresh={() => void load()}
        blockedSet={blockedSet}
        onBlockedChange={() => void loadBlocked()}
        requestDanger={requestDanger}
      />

      <UserDetailPanel
        user={detailUser}
        detail={detailData}
        loading={detailLoading}
        tab={detailTab}
        accessToken={accessToken}
        onTabChange={setDetailTab}
        onClose={() => { setDetailUser(null); setDetailData(null); }}
      />
    </div>
  );
}

type UsageInfo = NonNullable<AdminUserDetail["usage"]>;

function UsageGrantSection({
  accessToken,
  userId,
  usage,
}: {
  accessToken: string;
  userId: string;
  usage: UsageInfo | null;
}) {
  const [bonus, setBonus] = useState(5);
  const [customLimit, setCustomLimit] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<null | "bonus" | "limit" | "clear">(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [cur, setCur] = useState<UsageInfo | null>(usage);

  // Detay yüklenince/değişince mevcut durumu eşitle.
  useEffect(() => setCur(usage), [usage]);

  async function run(kind: "bonus" | "limit" | "clear", fn: () => Promise<string>) {
    setBusy(kind);
    setMsg(null);
    try {
      setMsg({ ok: true, text: await fn() });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(null);
    }
  }

  const fmtLimit = (n: number | null | undefined) =>
    n === null || n === undefined ? "∞" : String(n);

  return (
    <div className="rounded-xl border border-[var(--pv-ana)] bg-cyan-950/15 p-3">
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--pv-ana)]">
        Günlük kullanım hakkı
      </p>

      {cur ? (
        <div className="mb-3 grid grid-cols-2 gap-x-4 gap-y-1 rounded-lg bg-[var(--pv-yuzey)] px-3 py-2 text-[11px] sm:grid-cols-3">
          <span className="text-[var(--pv-soluk)]">Plan limiti: <span className="font-semibold text-[var(--pv-yazi)]">{fmtLimit(cur.planDailyLimit)}</span></span>
          <span className="text-[var(--pv-soluk)]">Özel limit: <span className={`font-semibold ${cur.customDailyLimit != null ? "text-[var(--pv-ana)]" : "text-[var(--pv-soluk)]"}`}>{cur.customDailyLimit != null ? cur.customDailyLimit : "—"}</span></span>
          <span className="text-[var(--pv-soluk)]">Bugünkü bonus: <span className={`font-semibold ${cur.bonusDailyOperations > 0 ? "text-[var(--pv-yesil)]" : "text-[var(--pv-soluk)]"}`}>{cur.bonusDailyOperations > 0 ? `+${cur.bonusDailyOperations}` : "—"}</span></span>
          <span className="text-[var(--pv-soluk)]">Efektif limit: <span className="font-semibold text-[var(--pv-sari)]">{fmtLimit(cur.effectiveDailyLimit)}</span></span>
          <span className="text-[var(--pv-soluk)]">Bugün kullanılan: <span className="font-semibold text-[var(--pv-yazi)]">{cur.currentDayOperations}</span></span>
        </div>
      ) : null}

      <AdminField label="İşlem nedeni (opsiyonel, audit log'a yazılır)" htmlFor="usg-reason" description="Yazdığınız neden İşlem günlüğüne kaydedilir; kullanıcıya gösterilmez.">
        <input
          id="usg-reason"
          className={adminInputClass}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="örn. destek talebi / jest"
        />
      </AdminField>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {/* Bugünlük +N işlem */}
        <div className="rounded-lg border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] p-2.5">
          <p className="mb-1.5 text-[11px] font-medium text-[var(--pv-yazi)]">Bugün için ekstra işlem</p>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={1}
              max={10000}
              className={`${adminInputClass} w-20`}
              value={bonus}
              onChange={(e) => setBonus(Math.max(1, Number(e.target.value) || 1))}
            />
            <button
              type="button"
              disabled={busy !== null}
              onClick={() =>
                void run("bonus", async () => {
                  const r = await postAdminGrantBonusOpsToday(accessToken, userId, bonus, reason);
                  setCur((p) =>
                    p
                      ? { ...p, bonusDailyOperations: r.bonusAfter, currentDayOperations: r.usedToday, effectiveDailyLimit: r.effectiveDailyLimit }
                      : p,
                  );
                  return `Bugün +${bonus} işlem eklendi. Bugünkü limit: ${r.effectiveDailyLimit ?? "∞"} (kullanılan: ${r.usedToday}).`;
                })
              }
              className="rounded-lg border border-[var(--pv-yesil)] bg-[var(--pv-yesil-z)] px-3 py-1.5 text-xs font-semibold text-emerald-100 hover:bg-[var(--pv-yesil-z)] disabled:opacity-50"
            >
              {busy === "bonus" ? "…" : "Ekle"}
            </button>
          </div>
          <p className="mt-1.5 text-[10px] leading-snug text-[var(--pv-soluk)]">Sadece bugün geçerli; gece sıfırlanır.</p>
        </div>

        {/* Kalıcı özel günlük limit */}
        <div className="rounded-lg border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] p-2.5">
          <p className="mb-1.5 text-[11px] font-medium text-[var(--pv-yazi)]">Kalıcı özel günlük limit</p>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={0}
              max={100000}
              className={`${adminInputClass} w-20`}
              value={customLimit}
              onChange={(e) => setCustomLimit(e.target.value)}
              placeholder="örn. 10"
            />
            <button
              type="button"
              disabled={busy !== null || customLimit.trim() === ""}
              onClick={() =>
                void run("limit", async () => {
                  const lim = Math.max(0, Number(customLimit) || 0);
                  const r = await postAdminSetCustomDailyLimit(accessToken, userId, lim, reason);
                  setCur((p) => ({
                    planDailyLimit: r.planDailyLimit,
                    customDailyLimit: r.customDailyLimit,
                    bonusDailyOperations: p?.bonusDailyOperations ?? 0,
                    currentDayOperations: r.usedToday,
                    effectiveDailyLimit: r.effectiveDailyLimit,
                  }));
                  return `Özel günlük limit ${lim} olarak ayarlandı (efektif: ${r.effectiveDailyLimit ?? "∞"}).`;
                })
              }
              className="rounded-lg border border-[var(--pv-ana)] bg-[var(--pv-ana-z)] px-3 py-1.5 text-xs font-semibold text-[var(--pv-ana)] hover:bg-[var(--pv-ana-z)] disabled:opacity-50"
            >
              {busy === "limit" ? "…" : "Kaydet"}
            </button>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() =>
                void run("clear", async () => {
                  const r = await postAdminSetCustomDailyLimit(accessToken, userId, null, reason);
                  setCustomLimit("");
                  setCur((p) => ({
                    planDailyLimit: r.planDailyLimit,
                    customDailyLimit: r.customDailyLimit,
                    bonusDailyOperations: p?.bonusDailyOperations ?? 0,
                    currentDayOperations: r.usedToday,
                    effectiveDailyLimit: r.effectiveDailyLimit,
                  }));
                  return "Özel limit kaldırıldı; kullanıcı plan limitine döndü.";
                })
              }
              className="rounded-lg border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] px-2.5 py-1.5 text-xs font-semibold text-[var(--pv-yazi)] hover:bg-[var(--pv-yuzey2)] disabled:opacity-50"
            >
              {busy === "clear" ? "…" : "Kaldır"}
            </button>
          </div>
          <p className="mt-1.5 text-[10px] leading-snug text-[var(--pv-soluk)]">Plan limitini ezer; her gün geçerli.</p>
        </div>
      </div>

      {msg ? (
        <p className={`mt-2.5 text-xs ${msg.ok ? "text-[var(--pv-yesil)]" : "text-[var(--pv-kirmizi)]"}`}>{msg.text}</p>
      ) : null}
    </div>
  );
}

function UserDetailPanel({
  user,
  detail,
  loading,
  tab,
  accessToken,
  onTabChange,
  onClose,
}: {
  user: AdminUserRow | null;
  detail: AdminUserDetail | null;
  loading: boolean;
  tab: "payments" | "tools";
  accessToken: string;
  onTabChange: (t: "payments" | "tools") => void;
  onClose: () => void;
}) {
  const fmtDate = (s: string) =>
    new Date(s).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" });

  return (
    <MotionSlideOver
      open={user !== null}
      onClose={onClose}
      title={user ? user.email : ""}
      description={user ? `${user.plan} · ${user.email}` : undefined}
      widthClassName="max-w-lg"
    >
      {user ? (
        <div className="flex flex-col gap-4">
          {/* Günlük kota sistemi kaldırıldı (araçlar sınırsız) — eski UsageGrantSection çıkarıldı. */}

          <div className="flex gap-1 rounded-xl bg-[var(--pv-yuzey)] p-1">
            {(["payments", "tools"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => onTabChange(t)}
                className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition ${
                  tab === t
                    ? "bg-[var(--pv-yuzey2)] text-[var(--pv-yazi)] shadow"
                    : "text-[var(--pv-soluk)] hover:text-[var(--pv-yazi)]"
                }`}
              >
                {t === "payments" ? "Ödemeler" : "Araç Kullanımı"}
              </button>
            ))}
          </div>

          {/* HESAP PAYLAŞIMI GÖRÜNÜRLÜĞÜ — otomatik yaptırım yok, karar yöneticinin.
              Paylaşımın gerçek izi eşzamanlı oturum değil, zaman içinde biriken
              farklı cihaz sayısıdır; burada o sayı gösterilir. */}
          {detail?.paylasim && (
            <div
              className={`rounded-xl border px-3.5 py-2.5 text-[12px] leading-relaxed ${
                detail.paylasim.risk === "yuksek"
                  ? "border-[var(--pv-kirmizi)] bg-rose-500/[0.08] text-[var(--pv-kirmizi)]"
                  : detail.paylasim.risk === "izlenmeli"
                    ? "border-[var(--pv-sari-c)] bg-amber-500/[0.08] text-[var(--pv-sari)]"
                    : "border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] text-[var(--pv-soluk)]"
              }`}
            >
              <p className="font-semibold">
                {detail.paylasim.risk === "yuksek"
                  ? "Olağandışı cihaz sayısı"
                  : detail.paylasim.risk === "izlenmeli"
                    ? "İzlenmeli"
                    : "Cihaz kullanımı olağan"}
              </p>
              <p className="mt-0.5">{detail.paylasim.aciklama}</p>
              <p className="mt-1 text-[var(--pv-soluk)]">
                Şu an açık oturum: {detail.paylasim.acikOturum} · Farklı ağ: {detail.paylasim.agSayisi}
              </p>
            </div>
          )}

          {loading ? (
            <p className="py-8 text-center text-sm text-[var(--pv-soluk)]">Yükleniyor…</p>
          ) : !detail ? (
            <p className="py-8 text-center text-sm text-[var(--pv-soluk)]">Veri yüklenemedi.</p>
          ) : tab === "payments" ? (
            <div className="space-y-3">
              {detail.paymentCheckouts.length === 0 && detail.creditPackCheckouts.length === 0 ? (
                <p className="py-6 text-center text-sm text-[var(--pv-soluk)]">Ödeme kaydı yok.</p>
              ) : (
                <>
                  {detail.paymentCheckouts.length > 0 ? (
                    <div>
                      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--pv-soluk)]">Abonelik Ödemeleri</p>
                      <div className="overflow-x-auto rounded-xl border border-[var(--pv-cizgi)]">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b border-[var(--pv-cizgi)] text-left text-[var(--pv-soluk)]">
                              <th className="px-3 py-2">Tarih</th>
                              <th className="px-3 py-2">Plan</th>
                              <th className="px-3 py-2 text-right">Tutar</th>
                              <th className="px-3 py-2">Durum</th>
                            </tr>
                          </thead>
                          <tbody>
                            {detail.paymentCheckouts.map((p) => (
                              <tr key={p.id} className="border-b border-[var(--pv-cizgi)] last:border-0">
                                <td className="px-3 py-2 font-mono text-[var(--pv-soluk)]">{fmtDate(p.createdAt)}</td>
                                <td className="px-3 py-2 font-medium text-[var(--pv-ana)]">{p.plan}</td>
                                <td className="px-3 py-2 text-right tabular-nums text-[var(--pv-yazi)]">{p.priceTry} {p.paymentCurrency}</td>
                                <td className={`px-3 py-2 font-semibold ${p.status === "completed" ? "text-[var(--pv-yesil)]" : p.status === "pending" ? "text-[var(--pv-sari)]" : "text-[var(--pv-kirmizi)]"}`}>
                                  {p.status}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : null}

                  {detail.creditPackCheckouts.length > 0 ? (
                    <div>
                      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[var(--pv-soluk)]">Kredi Paketi Ödemeleri</p>
                      <div className="overflow-x-auto rounded-xl border border-[var(--pv-cizgi)]">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b border-[var(--pv-cizgi)] text-left text-[var(--pv-soluk)]">
                              <th className="px-3 py-2">Tarih</th>
                              <th className="px-3 py-2">Paket</th>
                              <th className="px-3 py-2">Kredi</th>
                              <th className="px-3 py-2 text-right">Tutar</th>
                              <th className="px-3 py-2">Durum</th>
                            </tr>
                          </thead>
                          <tbody>
                            {detail.creditPackCheckouts.map((c) => (
                              <tr key={c.id} className="border-b border-[var(--pv-cizgi)] last:border-0">
                                <td className="px-3 py-2 font-mono text-[var(--pv-soluk)]">{fmtDate(c.createdAt)}</td>
                                <td className="px-3 py-2 text-[var(--pv-yazi)]">{c.product}</td>
                                <td className="px-3 py-2 font-bold tabular-nums text-[var(--pv-sari)]">{c.credits}</td>
                                <td className="px-3 py-2 text-right tabular-nums text-[var(--pv-yazi)]">{c.finalPriceTry} {c.paymentCurrency}</td>
                                <td className={`px-3 py-2 font-semibold ${c.status === "completed" ? "text-[var(--pv-yesil)]" : c.status === "pending" ? "text-[var(--pv-sari)]" : "text-[var(--pv-kirmizi)]"}`}>
                                  {c.status}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : null}
                </>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {(detail.toolUsageDetails ?? []).length === 0 ? (
                <p className="py-6 text-center text-sm text-[var(--pv-soluk)]">Araç kullanım kaydı yok.</p>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-[var(--pv-cizgi)]">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[var(--pv-cizgi)] text-left text-[var(--pv-soluk)]">
                        <th className="px-3 py-2">Araç</th>
                        <th className="px-3 py-2">Son kullanım</th>
                        <th className="px-3 py-2 text-right">Kullanım</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(detail.toolUsageDetails ?? []).map((a) => (
                        <tr key={a.toolId} className="border-b border-[var(--pv-cizgi)] last:border-0">
                          <td className="px-3 py-2 font-mono text-[var(--pv-yazi)]">{a.toolId}</td>
                          <td className="px-3 py-2 text-[var(--pv-soluk)]">
                            {a.sonKullanim
                              ? new Date(a.sonKullanim).toLocaleDateString("tr-TR", {
                                  day: "2-digit",
                                  month: "short",
                                  year: "numeric",
                                })
                              : "—"}
                          </td>
                          <td className="px-3 py-2 text-right font-bold tabular-nums text-[var(--pv-ana)]">{a.count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      ) : null}
    </MotionSlideOver>
  );
}

function UserManagePanel({
  user,
  accessToken,
  onClose,
  onRefresh,
  blockedSet,
  onBlockedChange,
  requestDanger,
}: {
  user: AdminUserRow | null;
  accessToken: string;
  onClose: () => void;
  onRefresh: () => void;
  blockedSet: Set<string>;
  onBlockedChange: () => void;
  requestDanger: (o: { title: string; message: string; confirmLabel?: string; action: () => Promise<void> }) => void;
}) {
  const [plan, setPlan] = useState(user?.plan ?? "FREE");
  const [saving, setSaving] = useState(false);
  const [vOk, setVok] = useState(user?.isVerified ?? true);
  const [tempPlan, setTempPlan] = useState<"STARTER" | "PLUS" | "PRO" | "BUSINESS">("PRO");
  const [tempDays, setTempDays] = useState(3);
  const [tempBusy, setTempBusy] = useState(false);
  const [tempMsg, setTempMsg] = useState<string | null>(null);
  const [seatCount, setSeatCount] = useState(0);
  const [seatBusy, setSeatBusy] = useState(false);
  const [seatMsg, setSeatMsg] = useState<string | null>(null);
  const [resetRateLimitBusy, setResetRateLimitBusy] = useState(false);
  const [resetRateLimitMsg, setResetRateLimitMsg] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      setPlan(user.plan);
      setVok(user.isVerified);
      setTempMsg(null);
      setSeatCount(0);
      setSeatMsg(null);
    }
  }, [user]);

  const st = user ? userStatus(user, blockedSet) : { label: "", className: "" };

  return (
    <MotionSlideOver
      open={user !== null}
      onClose={onClose}
      title={user ? user.email : ""}
      description={user ? `${st.label} · ${user.plan}` : undefined}
      widthClassName="max-w-md"
    >
      {user ? (
        <div className="space-y-6">
          <div className="flex items-center gap-3">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-500/30 to-slate-800 text-lg font-bold text-cyan-50 ring-1 ring-white/[0.08]">
              {userInitials(user)}
            </div>
            <div>
              <p className="text-sm font-semibold text-[var(--pv-yazi)]">{user.name || "İsimsiz"}</p>
              <p className="text-xs text-[var(--pv-soluk)]">{user.authProvider} · {user.preferredLanguage}</p>
            </div>
            <span className={`ml-auto rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ${st.className}`}>
              {st.label}
            </span>
          </div>

          <div className="space-y-3 rounded-2xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] p-4">
            <p className="text-[10px] font-bold uppercase tracking-widest text-[var(--pv-soluk)]">Erişim</p>
            <AdminField label="Plan" description="Kullanıcının paketini hemen değiştirir; ödeme almaz, yalnız erişimi değiştirir.">
              <select
                className={adminInputClass}
                value={plan}
                onChange={(e) => setPlan(e.target.value)}
              >
                <option value="FREE">FREE</option>
                <option value="STARTER">STARTER</option>
                <option value="PLUS">PLUS</option>
                <option value="PRO">PRO</option>
                <option value="BUSINESS">BUSINESS</option>
              </select>
            </AdminField>
            {plan !== "FREE" && (
              <p className="rounded-xl border border-[var(--pv-sari-c)] bg-[var(--pv-sari-z)] px-3 py-2 text-[11px] leading-snug text-[var(--pv-sari)]">
                Buradan verilen plan <span className="font-semibold">süresizdir</span>, kendiliğinden bitmez. Satılan ya da
                deneme paketleri için aşağıdaki “Süreli plan” bölümünü kullanın (en çok 365 gün).
              </p>
            )}
            <AdminToggle
              id="uv"
              label="E-posta doğrulandı"
              checked={vOk}
              onChange={setVok}
            />
            <button
              type="button"
              disabled={saving}
              onClick={async () => {
                setSaving(true);
                try {
                  await patchAdminUser(accessToken, user.id, {
                    plan: plan as "FREE" | "STARTER" | "PLUS" | "PRO" | "BUSINESS",
                    isVerified: vOk,
                  });
                  onRefresh();
                } catch (e) {
                  window.alert(e instanceof Error ? e.message : "Kayıt hatası");
                } finally {
                  setSaving(false);
                }
              }}
              className="w-full rounded-xl bg-[var(--pv-dugme)] py-2.5 text-sm font-semibold text-white"
            >
              {saving ? "…" : "Değişiklikleri kaydet"}
            </button>
          </div>

          {/* Süreli (geçici) plan — N gün sonra mevcut plana döner */}
          <div className="space-y-3 rounded-2xl border border-fuchsia-500/25 bg-fuchsia-500/[0.05] p-4">
            <p className="text-[10px] font-bold uppercase tracking-widest text-fuchsia-300/80">Süreli (geçici) plan</p>
            {user.overrideExpiresAt && new Date(user.overrideExpiresAt).getTime() > Date.now() ? (
              <div className="rounded-xl border border-fuchsia-400/30 bg-fuchsia-500/10 px-3 py-2 text-[12px] text-fuchsia-100">
                <span className="font-bold">Aktif:</span> {user.plan} planı{" "}
                <span className="font-semibold">{new Date(user.overrideExpiresAt).toLocaleString("tr-TR")}</span>{" "}
                tarihinde bitiyor → sonra <span className="font-semibold">{user.basePlan ?? "FREE"}</span> planına döner.
              </div>
            ) : null}
            <p className="text-[11px] leading-snug text-[var(--pv-soluk)]">
              N günlük plan tanımla; süre bitince kullanıcı önceki planına döner. Mevcut aboneliğinin süresi bu süreçte <span className="text-[var(--pv-yazi)]">durmaz</span>.
            </p>
            <div className="flex gap-2">
              <AdminField label="Plan" description="Geçici verilecek paket; süre bitince kullanıcı eski paketine döner.">
                <select
                  className={adminInputClass}
                  value={tempPlan}
                  onChange={(e) => setTempPlan(e.target.value as typeof tempPlan)}
                >
                  <option value="STARTER">STARTER</option>
                  <option value="PLUS">PLUS</option>
                  <option value="PRO">PRO</option>
                  <option value="BUSINESS">BUSINESS</option>
                </select>
              </AdminField>
              <AdminField label="Gün" description="Geçici paketin kaç gün süreceği.">
                <input
                  type="number"
                  min={1}
                  max={365}
                  className={adminInputClass}
                  value={tempDays}
                  onChange={(e) => setTempDays(Math.max(1, Math.min(365, Number(e.target.value) || 1)))}
                />
              </AdminField>
            </div>
            <button
              type="button"
              disabled={tempBusy}
              onClick={async () => {
                setTempBusy(true);
                setTempMsg(null);
                try {
                  const res = await grantAdminTempPlan(accessToken, user.id, tempPlan, tempDays);
                  const until = new Date(res.overrideExpiresAt).toLocaleString();
                  setTempMsg(`${tempPlan} · ${tempDays} gün tanımlandı — ${until} tarihine kadar; sonra ${res.basePlan} planına döner.`);
                  onRefresh();
                } catch (e) {
                  setTempMsg(e instanceof Error ? e.message : "Hata");
                } finally {
                  setTempBusy(false);
                }
              }}
              className="w-full rounded-xl border border-fuchsia-500/40 bg-fuchsia-500/15 py-2.5 text-sm font-semibold text-fuchsia-100 transition hover:bg-fuchsia-500/25 disabled:opacity-50"
            >
              {tempBusy ? "…" : `${tempDays} günlük ${tempPlan} tanımla`}
            </button>
            {tempMsg ? <p className="text-[11px] leading-snug text-fuchsia-200/90">{tempMsg}</p> : null}
          </div>

          {user.plan === "BUSINESS" && (
            <div className="space-y-3 rounded-2xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] p-4">
              <p className="text-[10px] font-bold uppercase tracking-widest text-[var(--pv-soluk)]">İşletme ek koltuk</p>
              <p className="text-[11px] leading-snug text-[var(--pv-soluk)]">
                Pakette ekip sahibi dahil 5 kişi vardır. Buraya yazılan sayı mevcut ek koltuk sayısının yerine geçer
                (0–45). Yalnız ekip sahibinde kullanılır.
              </p>
              <AdminField label="Ek koltuk" description="İşletme ekibine ödeme almadan eklenecek ek kişi sayısı.">
                <input
                  type="number"
                  min={0}
                  max={45}
                  className={adminInputClass}
                  value={seatCount}
                  onChange={(e) => setSeatCount(Math.max(0, Math.min(45, Math.floor(Number(e.target.value) || 0))))}
                />
              </AdminField>
              <button
                type="button"
                disabled={seatBusy}
                onClick={async () => {
                  setSeatBusy(true);
                  setSeatMsg(null);
                  try {
                    const res = await setAdminTeamSeats(accessToken, user.id, seatCount);
                    setSeatMsg(`Kaydedildi: ek koltuk ${res.extraSeats}, toplam ${res.totalPeople} kişi.`);
                    onRefresh();
                  } catch (e) {
                    setSeatMsg(e instanceof Error ? e.message : "Hata");
                  } finally {
                    setSeatBusy(false);
                  }
                }}
                className="w-full rounded-xl border border-[var(--pv-ana)] bg-[var(--pv-ana-z)] py-2.5 text-sm font-semibold text-[var(--pv-ana)] hover:bg-[var(--pv-ana-z)] disabled:opacity-50"
              >
                {seatBusy ? "…" : "Ek koltuk sayısını kaydet"}
              </button>
              {seatMsg ? <p className="text-[11px] leading-snug text-[var(--pv-ana)]">{seatMsg}</p> : null}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 text-[11px]">
            <div className="rounded-xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] p-3">
              <p className="text-[var(--pv-soluk)]">Bugünkü işlem</p>
              <p className="mt-1 font-semibold text-[var(--pv-yazi)]">{user.usageToday ? `${user.usageToday.operationsCount} işlem` : "—"}</p>
            </div>
            <div className="rounded-xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] p-3">
              <p className="text-[var(--pv-soluk)]">Konum</p>
              <p className="mt-1 font-semibold text-[var(--pv-yazi)]">{[user.city, user.country].filter(Boolean).join(", ") || "—"}</p>
            </div>
          </div>

          <div className="flex flex-col gap-2 border-t border-[var(--pv-cizgi)] pt-4">
            {/* Rate Limit Reset */}
            <div className="flex flex-col gap-1.5">
              <button
                type="button"
                disabled={resetRateLimitBusy}
                className="rounded-lg border border-[var(--pv-sari-c)] bg-[var(--pv-sari-z)] py-2 text-sm font-medium text-[var(--pv-sari)] transition hover:bg-[var(--pv-sari-z)] disabled:opacity-50"
                onClick={async () => {
                  setResetRateLimitBusy(true);
                  setResetRateLimitMsg(null);
                  try {
                    const result = await adminResetUserRateLimit(accessToken, user.id);
                    setResetRateLimitMsg(result.note || result.message);
                  } catch (e) {
                    setResetRateLimitMsg(e instanceof Error ? e.message : "Hata oluştu");
                  } finally {
                    setResetRateLimitBusy(false);
                  }
                }}
              >
                {resetRateLimitBusy ? "…" : "🚫 Rate Limit Sıfırla"}
              </button>
              {resetRateLimitMsg && (
                <p className="text-[11px] text-[var(--pv-sari)]">{resetRateLimitMsg}</p>
              )}
            </div>

            <button
              type="button"
              className="rounded-lg border border-[var(--pv-cizgi)] py-2 text-sm text-[var(--pv-yazi)]"
              onClick={() =>
                requestDanger({
                  title: "Kullanıcıyı sil",
                  message: `${user.email} silinecek`,
                  confirmLabel: "Sil",
                  action: async () => {
                    await deleteAdminUser(accessToken, user.id, false);
                    onClose();
                    onRefresh();
                  },
                })
              }
            >
              Hesabı sil
            </button>
            <button
              type="button"
              className="rounded-lg border border-[var(--pv-kirmizi)] bg-[var(--pv-kirmizi-z)] py-2 text-sm font-medium text-[var(--pv-kirmizi)]"
              onClick={() =>
                requestDanger({
                  title: "Sil + engelle",
                  message: "Hesap silinir, e-posta kara listeye alınır",
                  confirmLabel: "Sil ve engelle",
                  action: async () => {
                    await deleteAdminUser(accessToken, user.id, true);
                    onBlockedChange();
                    onClose();
                    onRefresh();
                  },
                })
              }
            >
              Sil ve engelle
            </button>
          </div>
        </div>
      ) : null}
    </MotionSlideOver>
  );
}
