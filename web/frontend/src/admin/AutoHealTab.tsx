import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, CircleHelp, RefreshCw, XCircle } from "lucide-react";
import {
  fetchAutoHeal,
  runAutoHealNow,
  saveAutoHeal,
  setAutoHealIncidentStatus,
  type AutoHealAdminState,
  type AutoHealSeverity,
} from "../api/admin";
import { fetchSystemOverview, setAutoHealIncidentHidden, type HealthLevel, type SystemOverview } from "../api/panelSistem";
import { EmptyState } from "./mosaic/EmptyState";
import { ServiceStatusSection } from "./ServiceStatusSection";
import { ToolCallsSection } from "./ToolCallsSection";
import { ago, filterIncidents, groupIncidents, type IncidentGroup, type SeverityFilter, type TimeFilter } from "./system/incidentView";

/**
 * SİSTEM DURUMU VE HATALAR
 * Üstte "her şey yolunda mı" kartları, altında dikkat gerektiren hatalar. Ayrıntılı kayıtlar ve ayarlar
 * en altta katlanır bölümlerdedir. Yapay zekâ kullanılmaz; hiçbir şey kendiliğinden düzeltilmez.
 */

type Props = { accessToken: string };

const SEV_LABEL: Record<AutoHealSeverity, string> = { low: "Düşük", medium: "Orta", high: "Yüksek", critical: "Kritik" };
const SEV_CLASS: Record<AutoHealSeverity, string> = {
  low: "border-slate-500/40 bg-slate-500/15 text-[var(--pv-yazi)]",
  medium: "border-[var(--pv-sari-c)] bg-[var(--pv-sari-z)] text-[var(--pv-sari)]",
  high: "border-orange-500/50 bg-orange-500/15 text-[var(--pv-sari)]",
  critical: "border-[var(--pv-kirmizi)] bg-[var(--pv-kirmizi-z)] text-[var(--pv-kirmizi)]",
};
const NOISE_LABEL: Record<string, string> = {
  extension: "Tarayıcı eklentisi",
  "injected-script": "Dışarıdan çalıştırılan betik",
  bot: "Bot / otomatik ziyaretçi",
  "browser-noise": "Bilinen zararsız tarayıcı uyarısı",
  "cross-origin-script": "Başka siteden yüklenen betik",
};

const LEVEL_UI: Record<HealthLevel, { box: string; text: string; label: string; Icon: typeof CheckCircle2 }> = {
  ok: { box: "border-[var(--pv-yesil)] bg-emerald-500/[0.08]", text: "text-[var(--pv-yesil)]", label: "Yolunda", Icon: CheckCircle2 },
  warn: { box: "border-[var(--pv-sari-c)] bg-amber-500/[0.08]", text: "text-[var(--pv-sari)]", label: "Dikkat", Icon: AlertTriangle },
  bad: { box: "border-[var(--pv-kirmizi)] bg-red-500/[0.08]", text: "text-[var(--pv-kirmizi)]", label: "Sorun var", Icon: XCircle },
  unknown: { box: "border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)]", text: "text-[var(--pv-soluk)]", label: "Bilgi", Icon: CircleHelp },
};

const BIG_HEAD: Record<HealthLevel, string> = {
  ok: "Her şey yolunda",
  warn: "Dikkat edilmesi gereken şeyler var",
  bad: "Acil bakılması gereken bir sorun var",
  unknown: "Durum ölçülemedi",
};

function when(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" });
}

const pill = (on: boolean) =>
  `rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
    on ? "border-[var(--pv-ana)] bg-[var(--pv-ana-z)] text-[var(--pv-ana)]" : "border-[var(--pv-cizgi)] text-[var(--pv-soluk)] hover:bg-[var(--pv-yuzey2)]"
  }`;
const smallBtn =
  "rounded-lg border border-[var(--pv-cizgi)] px-3 py-1.5 text-xs font-semibold text-[var(--pv-yazi)] hover:bg-[var(--pv-yuzey2)] disabled:opacity-50";

function Fold({ title, hint, children, defaultOpen = false }: { title: string; hint?: string; children: React.ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="rounded-2xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)]">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-2 px-4 py-3 text-left">
        {open ? <ChevronDown className="h-4 w-4 text-[var(--pv-soluk)]" /> : <ChevronRight className="h-4 w-4 text-[var(--pv-soluk)]" />}
        <span className="text-sm font-semibold text-[var(--pv-yazi)]">{title}</span>
        {hint ? <span className="text-xs text-[var(--pv-soluk)]">{hint}</span> : null}
      </button>
      {open ? <div className="space-y-4 border-t border-[var(--pv-cizgi)] p-4">{children}</div> : null}
    </section>
  );
}

export function AutoHealTab({ accessToken }: Props) {
  const [state, setState] = useState<AutoHealAdminState | null>(null);
  const [overview, setOverview] = useState<SystemOverview | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [time, setTime] = useState<TimeFilter>("all");
  const [sev, setSev] = useState<SeverityFilter>("all");

  const load = useCallback(async () => {
    try {
      const [s, o] = await Promise.all([fetchAutoHeal(accessToken), fetchSystemOverview(accessToken)]);
      setState(s);
      setOverview(o);
    } catch {
      setMsg({ tone: "err", text: "Sistem bilgisi okunamadı. Birkaç saniye sonra yenileyin." });
    }
  }, [accessToken]);

  useEffect(() => {
    void load();
    const id = window.setInterval(() => void load(), 60_000);
    return () => window.clearInterval(id);
  }, [load]);

  const act = useCallback(
    async (fn: () => Promise<unknown>, okText: string) => {
      setBusy(true);
      setMsg(null);
      try {
        await fn();
        await load();
        setMsg({ tone: "ok", text: okText });
      } catch {
        setMsg({ tone: "err", text: "İşlem yapılamadı. Tekrar deneyin." });
      } finally {
        setBusy(false);
      }
    },
    [load],
  );

  const groups = useMemo(() => {
    if (!state) return { attention: [] as IncidentGroup[], old: [] as IncidentGroup[], hidden: [] as IncidentGroup[], total: 0 };
    const all = filterIncidents(state.incidents, time, sev);
    const visible = groupIncidents(all.filter((i) => !i.hidden));
    return {
      attention: visible.filter((g) => g.status === "open"),
      old: visible.filter((g) => g.status !== "open"),
      hidden: groupIncidents(all.filter((i) => i.hidden)),
      total: all.length,
    };
  }, [state, time, sev]);

  if (!state || !overview) {
    return (
      <div className="rounded-2xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] p-6 text-sm text-[var(--pv-soluk)]" role="status">
        {msg ? msg.text : "Yükleniyor…"}
      </div>
    );
  }

  const cfg = state.config;
  const big = LEVEL_UI[overview.level];
  const noiseTotal = Object.values(state.noise).reduce((a, b) => a + b, 0);

  const applyAll = (g: IncidentGroup, fn: (id: string) => Promise<unknown>, okText: string) =>
    act(async () => {
      for (const m of g.members) await fn(m.id);
    }, okText);

  return (
    <div className="space-y-5">
      {/* 1) Tek bakışta durum */}
      <section aria-label="Genel durum" className={`rounded-2xl border p-5 ${big.box}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <big.Icon className={`h-9 w-9 ${big.text}`} />
            <div>
              <p className={`text-xl font-bold ${big.text}`}>{BIG_HEAD[overview.level]}</p>
              <p className="text-xs text-[var(--pv-soluk)]">Son kontrol: {ago(overview.checkedAt)} · bu sayfa dakikada bir kendini yeniler</p>
            </div>
          </div>
          <button type="button" disabled={busy} onClick={() => void act(() => runAutoHealNow(accessToken), "Analiz tamamlandı.")} className="inline-flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-500 disabled:opacity-50">
            <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} /> Şimdi kontrol et
          </button>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {overview.cards.map((c) => {
            const ui = LEVEL_UI[c.level];
            return (
              <div key={c.id} className={`rounded-xl border p-3 ${ui.box}`} title={c.basis}>
                <p className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-[var(--pv-soluk)]">
                  {c.title}
                  <span className={`inline-flex items-center gap-1 normal-case ${ui.text}`}><ui.Icon className="h-3.5 w-3.5" />{ui.label}</span>
                </p>
                <p className="mt-1.5 text-sm font-medium text-[var(--pv-yazi)]">{c.headline}</p>
                <p className="mt-1 text-[11px] leading-snug text-[var(--pv-soluk)]">{c.basis}</p>
              </div>
            );
          })}
        </div>
      </section>

      {msg ? (
        <p role="status" className={`text-sm ${msg.tone === "ok" ? "text-[var(--pv-yesil)]" : "text-[var(--pv-kirmizi)]"}`}>{msg.text}</p>
      ) : null}

      {/* 2) Dikkat gerektirenler */}
      <section className="space-y-3" aria-label="Dikkat gerektirenler">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-[var(--pv-yazi)]">Dikkat gerektirenler</h3>
            <p className="text-xs text-[var(--pv-soluk)]">Aynı hata tek kartta toplanır. Kendiliğinden geçtiyse “Çözüldü”, önemsizse “Yoksay” deyin.</p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {([["24h", "Son 24 saat"], ["7d", "Son 7 gün"], ["all", "Tümü"]] as const).map(([k, l]) => (
              <button key={k} type="button" aria-pressed={time === k} className={pill(time === k)} onClick={() => setTime(k)}>{l}</button>
            ))}
            <span className="mx-1 w-px bg-[var(--pv-cizgi)]" />
            {([["all", "Her önem"], ["high", "Yüksek+"], ["medium", "Orta"], ["low", "Düşük"]] as const).map(([k, l]) => (
              <button key={k} type="button" aria-pressed={sev === k} className={pill(sev === k)} onClick={() => setSev(k)}>{l}</button>
            ))}
          </div>
        </div>

        {groups.attention.length === 0 ? (
          <EmptyState
            title="Şu an dikkat gerektiren hata yok"
            description={cfg.enabled ? "Site hataları izleniyor; yeni bir sorun çıkarsa burada görünür." : "Hata izleme kapalı olduğu için yeni hata toplanmıyor. Aşağıdaki Ayarlar bölümünden açabilirsiniz."}
            icon={<CheckCircle2 className="h-9 w-9 text-[var(--pv-yesil)]" strokeWidth={1.25} />}
          />
        ) : (
          <ul className="space-y-2">
            {groups.attention.map((g) => (
              <IncidentCard key={g.key} g={g} advice={overview.advice[g.members[0]!.id]} busy={busy}>
                <button type="button" disabled={busy} className={smallBtn} onClick={() => void applyAll(g, (id) => setAutoHealIncidentStatus(accessToken, id, "ignored"), "Yoksayıldı.")}>Yoksay</button>
                <button type="button" disabled={busy} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50" onClick={() => void applyAll(g, (id) => setAutoHealIncidentStatus(accessToken, id, "resolved"), "Çözüldü olarak işaretlendi.")}>Çözüldü</button>
                <button type="button" disabled={busy} className={smallBtn} title="Listeden kaldırır; kayıt silinmez, aşağıdan geri getirilir." onClick={() => void applyAll(g, (id) => setAutoHealIncidentHidden(accessToken, id, true), "Gizlendi.")}>Gizle</button>
              </IncidentCard>
            ))}
          </ul>
        )}
      </section>

      {/* 3) Çözülmüş / eski */}
      <Fold title={`Çözülmüş ve yoksayılan hatalar (${groups.old.length})`} hint="Eskiler burada saklanır">
        {groups.old.length === 0 ? (
          <p className="text-sm text-[var(--pv-soluk)]">Henüz çözülmüş ya da yoksayılmış hata yok.</p>
        ) : (
          <ul className="space-y-2">
            {groups.old.map((g) => (
              <IncidentCard key={g.key} g={g} busy={busy} note={g.status === "ignored" ? "Yoksayıldı" : "Çözüldü"}>
                <button type="button" disabled={busy} className={smallBtn} onClick={() => void applyAll(g, (id) => setAutoHealIncidentStatus(accessToken, id, "open"), "Yeniden açıldı.")}>Yeniden aç</button>
                <button type="button" disabled={busy} className={smallBtn} onClick={() => void applyAll(g, (id) => setAutoHealIncidentHidden(accessToken, id, true), "Gizlendi.")}>Gizle</button>
              </IncidentCard>
            ))}
          </ul>
        )}
        {groups.hidden.length > 0 ? (
          <div className="space-y-2 border-t border-[var(--pv-cizgi)] pt-3">
            <p className="text-xs font-semibold text-[var(--pv-soluk)]">Gizlenenler ({groups.hidden.length})</p>
            <ul className="space-y-2">
              {groups.hidden.map((g) => (
                <IncidentCard key={g.key} g={g} busy={busy} note="Gizli">
                  <button type="button" disabled={busy} className={smallBtn} onClick={() => void applyAll(g, (id) => setAutoHealIncidentHidden(accessToken, id, false), "Geri getirildi.")}>Geri getir</button>
                </IncidentCard>
              ))}
            </ul>
          </div>
        ) : null}
      </Fold>

      {/* 4) Ayarlar */}
      <Fold title="Ayarlar: hata izleme ve e-posta bildirimi" hint={cfg.enabled ? "İzleme açık" : "İzleme kapalı"}>
        <p className="text-sm text-[var(--pv-soluk)]">
          Hata izleme, sitedeki sayfa ve sunucu hatalarını toplar; aynı hataları birleştirir; eklenti/bot gibi gerçek olmayanları eler. Seçtiğiniz dereceden
          önemli yeni hata çıkarsa size e-posta atar (saatte en çok 6). Hiçbir şeyi kendiliğinden düzeltmez.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" disabled={busy} className={smallBtn} onClick={() => void act(() => saveAutoHeal(accessToken, { enabled: !cfg.enabled }), cfg.enabled ? "İzleme kapatıldı." : "İzleme açıldı.")}>
            {cfg.enabled ? "İzlemeyi kapat" : "İzlemeyi aç"}
          </button>
          <label className="flex items-center gap-2 text-sm text-[var(--pv-yazi)]">
            E-posta gönder:
            <select
              disabled={busy}
              value={cfg.emailMinSeverity}
              onChange={(e) => void act(() => saveAutoHeal(accessToken, { emailMinSeverity: e.target.value }), "Ayar kaydedildi.")}
              className="rounded-lg border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] px-2 py-1.5 text-sm text-[var(--pv-yazi)] [color-scheme:dark] [&>option]:bg-slate-900"
            >
              {(Object.keys(SEV_LABEL) as AutoHealSeverity[]).map((s) => (
                <option key={s} value={s}>{SEV_LABEL[s]} ve üstü hatalarda</option>
              ))}
            </select>
          </label>
        </div>
        <p className="text-xs text-[var(--pv-soluk)]">Son analiz: {when(state.lastRunAt)}</p>
      </Fold>

      {/* 5) Teknik kayıtlar */}
      <Fold title="Teknik kayıtlar" hint="Çalışma oranı, araç çağrıları, elenen sahte hatalar">
        <ServiceStatusSection accessToken={accessToken} />
        <ToolCallsSection accessToken={accessToken} />
        <div>
          <p className="mb-2 text-sm font-semibold text-[var(--pv-yazi)]">Elenen sahte hatalar</p>
          <p className="mb-2 text-xs text-[var(--pv-soluk)]">Son 24 saatte {noiseTotal} kayıt gerçek hata sayılmadı.</p>
          <ul className="grid gap-2 sm:grid-cols-2">
            {Object.entries(state.noise).map(([k, v]) => (
              <li key={k} className="flex items-center justify-between rounded-xl border border-[var(--pv-cizgi)] px-3 py-2 text-sm text-[var(--pv-yazi)]">
                <span>{NOISE_LABEL[k] ?? k}</span>
                <span className="font-semibold tabular-nums">{v}</span>
              </li>
            ))}
          </ul>
        </div>
      </Fold>
    </div>
  );
}

function IncidentCard({ g, advice, note, busy: _busy, children }: { g: IncidentGroup; advice?: string; note?: string; busy: boolean; children: React.ReactNode }) {
  return (
    <li className="rounded-2xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] p-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${SEV_CLASS[g.severity]}`}>{SEV_LABEL[g.severity]}</span>
            <span className="text-[11px] text-[var(--pv-soluk)]">{g.server ? "Sunucu hatası" : "Sayfa hatası"}</span>
            {g.members.length > 1 ? <span className="text-[11px] text-[var(--pv-soluk)]">{g.members.length} farklı yerde</span> : null}
            {note ? <span className="text-[11px] font-semibold text-[var(--pv-soluk)]">· {note}</span> : null}
          </div>
          <p className="mt-1 break-words text-sm font-medium text-[var(--pv-yazi)]">{g.message}</p>
          <p className="mt-0.5 text-xs text-[var(--pv-soluk)]">
            {g.count} kez oldu · ilk: {ago(g.firstSeenAt)} · son: {ago(g.lastSeenAt)}
            {g.visitors > 0 ? ` · son 30 dk’da ${g.visitors} ziyaretçi` : ""}
          </p>
          {advice ? <p className="mt-1.5 text-xs text-[var(--pv-sari)]">Ne yapmalı: {advice}</p> : null}
        </div>
        <div className="flex flex-wrap gap-2">{children}</div>
      </div>
      <details className="mt-2 text-xs text-[var(--pv-soluk)]">
        <summary className="cursor-pointer select-none font-semibold text-[var(--pv-soluk)] hover:text-[var(--pv-yazi)]">Teknik ayrıntı</summary>
        <div className="mt-2 space-y-2">
          {g.members.map((m) => (
            <div key={m.id} className="rounded-lg bg-[var(--pv-yuzey2)] p-2 text-[var(--pv-yazi)]">
              <p className="break-all"><span className="text-[var(--pv-soluk)]">Kaynak: </span>{m.source ?? "—"}</p>
              <p className="break-all"><span className="text-[var(--pv-soluk)]">Adres: </span>{m.url ?? "—"}</p>
              <p><span className="text-[var(--pv-soluk)]">İlk görülme: </span>{when(m.firstSeenAt)}</p>
              <p><span className="text-[var(--pv-soluk)]">E-posta: </span>{m.notifiedAt ? `${when(m.notifiedAt)} (${SEV_LABEL[m.notifiedSeverity ?? "low"]})` : "gönderilmedi"}</p>
              {m.stack ? <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-all text-[11px] text-[var(--pv-soluk)]">{m.stack}</pre> : null}
            </div>
          ))}
        </div>
      </details>
    </li>
  );
}
