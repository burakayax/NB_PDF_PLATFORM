import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  Check,
  Download,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";

import { saasFetch, buildSaasApiUrl } from "../../api/saasHttp";
import { DateRangeChips, EMPTY_RANGE, type DateRangeValue } from "../lib/DateRangeChips";
import { rangeFor } from "../lib/istanbulRange";

/**
 * Ticari ileti onay kanıt defteri — yönetim görünümü.
 *
 * NEDEN VAR: Ticari İletişim Yönetmeliği, onayın İSPATINI gönderenden istiyor.
 * Bir denetimde ya da şikâyette "bu kişi izin vermişti" demek yetmez;
 * ne zaman, hangi kanaldan ve hangi metni onayladığı gösterilmelidir.
 * Bu ekran o kanıtı okunur hâlde tutar ve belge olarak indirilmesini sağlar.
 *
 * NEDEN SİLME YOK: Kanıt defteri elle düzenlenebilir olursa kanıt olmaktan
 * çıkar. Kayıtlar yalnız saklama süresi (10 yıl) dolduğunda otomatik
 * silinir.
 */

const CARD = "rounded-2xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)]";
const PAGE_SIZE = 50;

type ConsentRow = {
  id: string;
  userId: string;
  email: string;
  granted: boolean;
  source: string;
  consentText: string | null;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
  isDemo?: boolean;
  /** İYS'ye aktarıldı mı? (aktarım zaman damgasına göre) */
  iysStatus?: "uploaded" | "pending";
  /** Yönetici arşivine alındıysa zamanı (kayıt silinmez; yalnız listeden gizlenir). */
  archivedAt?: string | null;
};

type Payload = {
  rows: ConsentRow[];
  total: number;
  offset: number;
  limit: number;
  totals: { granted: number; revoked: number };
};

const SOURCE_LABEL: Record<string, string> = {
  signup: "Kayıt formu",
  settings: "Hesap ayarları",
  unsubscribe_link: "Çıkış bağlantısı",
  admin: "Yönetici",
  unsubscribe_page: "Çıkış sayfası",
  demo_first_login: "Demo ilk giriş",
};

/** Kaydın bir demo hesabına ait olduğunu gösterir. */
function DemoMark() {
  return (
    <span className="ml-2 inline-block rounded-full border border-[var(--pv-ana)] bg-[var(--pv-ana-z)] px-2 py-0.5 text-[10px] font-bold text-[var(--pv-ana)]">
      Demo
    </span>
  );
}

function formatDateTime(iso: string): string {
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

/** Uzun tarayıcı bilgisini tabloda tek satıra sığacak hâle getirir. */
function shortAgent(ua: string | null): string {
  if (!ua) return "—";
  return ua.length > 48 ? `${ua.slice(0, 48)}…` : ua;
}

type IysPending = {
  pendingTotal: number;
  urgency: "none" | "ok" | "warn" | "overdue";
  batchSize: number;
  until: string | null;
  uploadedUntil: string | null;
  rows: { email: string; granted: boolean; at: string; isDemo?: boolean }[];
};

/**
 * İYS'ye yüklenecek yeni onaylar. İYS bizim sistemimize bağlanamadığı için
 * izinler panelden CSV ile elle yükleniyor (3 iş günü içinde, en çok 50'şer).
 */
function IysUploadCard({ accessToken }: { accessToken: string }) {
  const [p, setP] = useState<IysPending | null>(null);
  const [busy, setBusy] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const auth = { authorization: `Bearer ${accessToken}` };

  const load = useCallback(async () => {
    try {
      const res = await saasFetch("/api/admin/email-compliance/iys/pending", { headers: auth });
      if (!res.ok) throw new Error(await res.text());
      setP((await res.json()) as IysPending);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "İYS durumu yüklenemedi.");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const download = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(buildSaasApiUrl("/api/admin/email-compliance/iys/export"), {
        headers: auth,
        credentials: "include",
      });
      if (!res.ok) throw new Error(await res.text());
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = `iys-yukle-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setDownloaded(true);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Dosya indirilemedi.");
    } finally {
      setBusy(false);
    }
  };

  const markUploaded = async () => {
    if (!p?.until) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await saasFetch("/api/admin/email-compliance/iys/mark-uploaded", {
        method: "POST",
        headers: { ...auth, "content-type": "application/json" },
        body: JSON.stringify({ until: p.until }),
      });
      if (!res.ok) throw new Error(await res.text());
      setDownloaded(false);
      await load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "İşaretlenemedi.");
    } finally {
      setBusy(false);
    }
  };

  const pending = p?.pendingTotal ?? 0;
  const urgent = p?.urgency === "overdue" ? "border-[var(--pv-kirmizi)] bg-red-500/[0.06]"
    : p?.urgency === "warn" ? "border-[var(--pv-sari-c)] bg-amber-500/[0.06]"
    : "border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)]";

  return (
    <div className={`rounded-2xl border ${urgent} space-y-3 p-5`}>
      {p?.urgency === "overdue" ? (
        <p className="text-sm font-semibold text-[var(--pv-kirmizi)]">
          3 iş günlük bildirim süresi doldu — hemen yükleyin.
        </p>
      ) : p?.urgency === "warn" ? (
        <p className="text-sm font-semibold text-[var(--pv-sari)]">
          Bildirim süresinin son günü — bugün yükleyin.
        </p>
      ) : null}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-[var(--pv-yazi)]">İYS'ye yüklenecek onaylar</h3>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[var(--pv-soluk)]">
            Yeni onay ve ret kayıtları İYS'ye <b>3 iş günü içinde</b> bildirilmeli. Dosyayı indirin,
            İYS panelinde <i>İzin Yönetimi → İzin Ekle → Dosyadan çoklu izin yükle</i> ile yükleyin,
            sonra buradan "Yükledim" düğmesine basın. Tek dosyada en fazla 50 adres olur.
          </p>
        </div>
        <div className="flex min-w-0 flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void download()}
            disabled={busy || pending === 0}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 px-4 py-2 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            İYS dosyasını indir
          </button>
          <button
            type="button"
            onClick={() => void markUploaded()}
            disabled={busy || !downloaded || pending === 0}
            title={downloaded ? "" : "Önce dosyayı indirin"}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--pv-yesil)] bg-[var(--pv-yesil-z)] px-4 py-2 text-sm font-semibold text-[var(--pv-yesil)] transition hover:bg-[var(--pv-yesil-z)] disabled:opacity-40"
          >
            <Check className="h-4 w-4" />
            İYS'ye yükledim
          </button>
        </div>
      </div>

      {msg ? <p className="text-sm text-[var(--pv-sari)]">{msg}</p> : null}

      {p ? (
        pending === 0 ? (
          <p className="text-sm text-[var(--pv-yesil)]">Bekleyen onay yok — hepsi İYS'ye yüklendi.</p>
        ) : (
          <div className="text-sm text-[var(--pv-yazi)]">
            <p>
              <b className="text-[var(--pv-yazi)]">{pending}</b> adres bekliyor
              {pending > p.batchSize ? ` (bu dosyada ilk ${p.batchSize}; yükledikten sonra kalanı indirin)` : ""}
              :
            </p>
            <ul className="mt-2 space-y-1 text-xs text-[var(--pv-soluk)]">
              {p.rows.map((r) => (
                <li key={r.email}>
                  {r.granted ? "Onay" : "Ret"} · {r.email} · {formatDateTime(r.at)}
                  {r.isDemo ? <DemoMark /> : null}
                </li>
              ))}
            </ul>
          </div>
        )
      ) : null}
    </div>
  );
}

export function ConsentLogTab({ accessToken }: { accessToken: string }) {
  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  /** Kutuya yazılan metin; yazmayı bırakınca uygulanır. */
  const [queryDraft, setQueryDraft] = useState("");
  const [query, setQuery] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [demoOnly, setDemoOnly] = useState(false);
  const [kind, setKind] = useState("");
  const [iys, setIys] = useState("");
  const [source, setSource] = useState("");
  const [range, setRange] = useState<DateRangeValue>(EMPTY_RANGE);
  const [showArchived, setShowArchived] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [archiving, setArchiving] = useState(false);

  const bounds = useMemo(
    () => rangeFor(range.preset, new Date(), { fromYmd: range.fromYmd, toYmd: range.toYmd }),
    [range],
  );

  /** Liste ve belge aynı süzgeçle çalışır (ekranda ne görüyorsanız o iner). */
  const filterParams = useCallback(() => {
    const p = new URLSearchParams();
    if (query) p.set("q", query);
    if (demoOnly) p.set("demo", "1");
    if (kind) p.set("kind", kind);
    if (iys) p.set("iys", iys);
    if (source) p.set("source", source);
    if (bounds.from) p.set("from", bounds.from);
    if (bounds.to) p.set("to", bounds.to);
    p.set("archived", showArchived ? "only" : "hide");
    return p;
  }, [query, demoOnly, kind, iys, source, bounds, showArchived]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setOffset(0);
      setQuery(queryDraft.trim());
    }, 350);
    return () => window.clearTimeout(t);
  }, [queryDraft]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = filterParams();
      params.set("limit", String(PAGE_SIZE));
      params.set("offset", String(offset));
      const res = await saasFetch(`/api/admin/email-compliance/consents?${params.toString()}`, {
        headers: { authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) throw new Error(await res.text());
      setData((await res.json()) as Payload);
      setSelected(new Set());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Onay kayıtları yüklenemedi.");
    } finally {
      setLoading(false);
    }
  }, [accessToken, offset, filterParams]);

  useEffect(() => {
    void load();
  }, [load]);

  const resetPage = () => setOffset(0);

  /**
   * Belgeyi indirir. Düz bağlantı kullanılamıyor: uç yönetici yetkisi istiyor ve yetki başlığı
   * ancak istek içinde gönderilebilir. Ekrandaki süzgeçler belgeye de uygulanır.
   */
  const download = async () => {
    setDownloading(true);
    setError(null);
    try {
      const res = await fetch(
        buildSaasApiUrl(`/api/admin/email-compliance/consents/export?${filterParams().toString()}`),
        { headers: { authorization: `Bearer ${accessToken}` }, credentials: "include" },
      );
      if (!res.ok) throw new Error(await res.text());
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = `ticari-ileti-onay-kayitlari-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Belge indirilemedi.");
    } finally {
      setDownloading(false);
    }
  };

  const archive = async (ids: string[], doArchive: boolean) => {
    if (ids.length === 0) return;
    setArchiving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await saasFetch("/api/admin/email-compliance/consents/archive", {
        method: "POST",
        headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
        body: JSON.stringify({ ids, archive: doArchive }),
      });
      if (!res.ok) throw new Error(await res.text());
      setNotice(
        doArchive
          ? `${ids.length} kayıt arşive alındı. Kayıtlar silinmedi; yalnızca bu listeden gizlendi.`
          : `${ids.length} kayıt arşivden çıkarıldı.`,
      );
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Arşiv işlemi yapılamadı.");
    } finally {
      setArchiving(false);
    }
  };

  const rows = data?.rows ?? [];
  const total = data?.total ?? 0;
  const pageEnd = Math.min(offset + PAGE_SIZE, total);
  const filtered = Boolean(query || demoOnly || kind || iys || source || range.preset !== "all" || showArchived);
  const allOnPage = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const toggleAll = () => setSelected(allOnPage ? new Set() : new Set(rows.map((r) => r.id)));
  const toggleOne = (id: string) =>
    setSelected((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const selCls =
    "rounded-lg border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] px-2 py-1.5 text-xs text-[var(--pv-yazi)] [color-scheme:dark] [&>option]:bg-slate-900";

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center py-24 text-[var(--pv-soluk)]">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Yükleniyor…
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-[var(--pv-yazi)]">
            <ShieldCheck className="h-5 w-5 text-[var(--pv-yesil)]" />
            Onay ve İYS kayıtları
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[var(--pv-soluk)]">
            Tanıtım e-postası izninin (İYS) kanıt defteri. Kim, ne zaman, hangi kanaldan onay verdi ya da listeden çıktı
            ve İYS’ye aktarıldı mı — hepsi burada. Kalabalığı azaltmak için kayıtları <b>arşivleyebilirsiniz</b>: arşiv
            kaydı <b>silmez</b>, yalnızca bu listeden gizler; kanıt olarak saklanmaya devam eder ve e-posta gönderim kuralları değişmez. Kayıtlar 10 yıl saklanır, elle silinemez.
          </p>
        </div>

        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] px-3 py-2 text-sm text-[var(--pv-yazi)] transition hover:bg-[var(--pv-yuzey2)]"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Yenile
          </button>
          <button
            type="button"
            onClick={() => void download()}
            disabled={downloading || total === 0}
            title="Ekranda süzdüğünüz kayıtları indirir"
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 px-4 py-2 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
          >
            {downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Belge olarak indir
          </button>
        </div>
      </header>

      <IysUploadCard accessToken={accessToken} />

      {error ? (
        <div className={`${CARD} flex items-start gap-3 p-4`}>
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--pv-sari)]" />
          <p className="text-sm text-[var(--pv-yazi)]">{error}</p>
        </div>
      ) : null}
      {notice ? (
        <p role="status" className="rounded-xl border border-[var(--pv-yesil)] bg-[var(--pv-yesil-z)] px-3 py-2 text-sm text-[var(--pv-yesil)]">
          {notice}
        </p>
      ) : null}

      {/* Özet sayılar */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className={`${CARD} p-4`}>
          <p className="text-xs uppercase tracking-wide text-[var(--pv-soluk)]">{filtered ? "Süzgece uyan kayıt" : "Toplam kayıt"}</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-[var(--pv-yazi)]">{total}</p>
        </div>
        <div className={`${CARD} p-4`}>
          <p className="text-xs uppercase tracking-wide text-[var(--pv-soluk)]">Onay verildi</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-[var(--pv-yesil)]">{data?.totals.granted ?? 0}</p>
        </div>
        <div className={`${CARD} p-4`}>
          <p className="text-xs uppercase tracking-wide text-[var(--pv-soluk)]">Listeden çıkıldı</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-[var(--pv-kirmizi)]">{data?.totals.revoked ?? 0}</p>
        </div>
      </div>

      {/* Süzgeçler */}
      <div className={`${CARD} space-y-3 p-3`}>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--pv-soluk)]" />
            <input
              type="search"
              value={queryDraft}
              onChange={(e) => setQueryDraft(e.target.value)}
              placeholder="E-posta adresi ya da kullanıcı kimliği ile ara…"
              aria-label="Kayıtlarda ara"
              className="w-full rounded-lg border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] py-1.5 pl-9 pr-3 text-sm text-[var(--pv-yazi)] outline-none placeholder:text-[var(--pv-soluk)] focus:border-[var(--pv-ana)]"
            />
          </div>
          <select aria-label="Kayıt türü" className={selCls} value={kind} onChange={(e) => { resetPage(); setKind(e.target.value); }}>
            <option value="">Tüm kayıt türleri</option>
            <option value="granted">Onay verildi</option>
            <option value="revoked">Geri alındı (listeden çıktı)</option>
          </select>
          <select aria-label="İYS durumu" className={selCls} value={iys} onChange={(e) => { resetPage(); setIys(e.target.value); }}>
            <option value="">İYS: hepsi</option>
            <option value="pending">İYS’ye aktarım bekliyor</option>
            <option value="uploaded">İYS’ye aktarıldı</option>
          </select>
          <select aria-label="Kanal" className={selCls} value={source} onChange={(e) => { resetPage(); setSource(e.target.value); }}>
            <option value="">Tüm kanallar</option>
            {Object.entries(SOURCE_LABEL).map(([k, l]) => (
              <option key={k} value={k}>{l}</option>
            ))}
          </select>
          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--pv-cizgi)] px-2.5 py-1.5 text-xs text-[var(--pv-yazi)]">
            <input type="checkbox" className="h-3.5 w-3.5 accent-cyan-500" checked={demoOnly} onChange={(e) => { resetPage(); setDemoOnly(e.target.checked); }} />
            Yalnız demo
          </label>
        </div>
        <DateRangeChips value={range} onChange={(v) => { resetPage(); setRange(v); }} />
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--pv-cizgi)] pt-2">
          <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--pv-yazi)]">
            <input type="checkbox" className="h-3.5 w-3.5 accent-cyan-500" checked={showArchived} onChange={(e) => { resetPage(); setShowArchived(e.target.checked); }} />
            Arşivlenenleri göster (yalnız arşivdekiler listelenir)
          </label>
          <div className="flex flex-wrap items-center gap-2">
            {filtered ? (
              <button
                type="button"
                className="text-xs font-semibold text-[var(--pv-ana)] hover:underline"
                onClick={() => {
                  setQueryDraft(""); setQuery(""); setKind(""); setIys(""); setSource(""); setDemoOnly(false); setRange(EMPTY_RANGE); setShowArchived(false); setOffset(0);
                }}
              >
                Süzgeçleri temizle
              </button>
            ) : null}
            {selected.size > 0 ? (
              <button
                type="button"
                disabled={archiving}
                onClick={() => void archive([...selected], !showArchived)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pv-sari-c)] bg-[var(--pv-sari-z)] px-3 py-1.5 text-xs font-semibold text-[var(--pv-sari)] disabled:opacity-50"
              >
                {showArchived ? <ArchiveRestore className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
                {showArchived ? `Seçilen ${selected.size} kaydı geri al` : `Seçilen ${selected.size} kaydı arşivle`}
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {/* Defter */}
      {rows.length === 0 ? (
        <div className={`${CARD} p-10 text-center`}>
          <ShieldCheck className="mx-auto h-8 w-8 text-[var(--pv-soluk)]" />
          <p className="mt-3 text-sm text-[var(--pv-yazi)]">
            {filtered ? "Bu süzgece uyan kayıt yok." : "Henüz onay kaydı yok."}
          </p>
          <p className="mt-1 text-xs text-[var(--pv-soluk)]">
            {filtered
              ? "Tarih aralığını genişletmeyi ya da süzgeçleri temizlemeyi deneyin."
              : "Kayıt formundaki tanıtım e-postası kutusu işaretlendiğinde ve biri listeden çıktığında buraya kayıt düşer."}
          </p>
        </div>
      ) : (
        <div className={`${CARD} overflow-hidden`}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-sm">
              <thead className="border-b border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] text-xs uppercase tracking-wide text-[var(--pv-soluk)]">
                <tr>
                  <th className="w-10 px-3 py-3">
                    <input type="checkbox" aria-label="Sayfadaki tüm kayıtları seç" className="h-4 w-4 accent-cyan-500" checked={allOnPage} onChange={toggleAll} />
                  </th>
                  <th className="px-4 py-3 font-medium">İşlem</th>
                  <th className="px-4 py-3 font-medium">E-posta</th>
                  <th className="px-4 py-3 font-medium">Kanal</th>
                  <th className="px-4 py-3 font-medium">İYS</th>
                  <th className="px-4 py-3 font-medium">Tarih</th>
                  <th className="px-4 py-3 font-medium">IP / Tarayıcı</th>
                  <th className="px-4 py-3 font-medium" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--pv-cizgi)]">
                {rows.map((r) => (
                  <tr key={r.id} className="align-top transition hover:bg-[var(--pv-yuzey)]">
                    <td className="px-3 py-3">
                      <input type="checkbox" aria-label={`${r.email} kaydını seç`} className="h-4 w-4 accent-cyan-500" checked={selected.has(r.id)} onChange={() => toggleOne(r.id)} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {r.granted ? (
                        <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pv-yesil)] bg-[var(--pv-yesil-z)] px-2 py-1 text-xs font-medium text-[var(--pv-yesil)]">
                          <Check className="h-3 w-3" /> Onay verildi
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pv-kirmizi)] bg-[var(--pv-kirmizi-z)] px-2 py-1 text-xs font-medium text-[var(--pv-kirmizi)]">
                          <X className="h-3 w-3" /> Geri alındı
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-[var(--pv-yazi)]">{r.email}</span>
                      {r.isDemo ? <DemoMark /> : null}
                      {r.archivedAt ? (
                        <span className="ml-2 inline-block rounded-full border border-[var(--pv-cizgi)] px-2 py-0.5 text-[10px] font-bold text-[var(--pv-soluk)]">Arşivde</span>
                      ) : null}
                      {r.consentText ? (
                        <p className="mt-1 max-w-md text-xs leading-relaxed text-[var(--pv-soluk)]" title={r.consentText}>
                          Onayladığı metin: {r.consentText}
                        </p>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-[var(--pv-yazi)]">{SOURCE_LABEL[r.source] ?? r.source}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs">
                      {r.iysStatus === "uploaded" ? (
                        <span className="text-[var(--pv-yesil)]">Aktarıldı</span>
                      ) : (
                        <span className="text-[var(--pv-sari)]">Aktarım bekliyor</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums text-[var(--pv-yazi)]">{formatDateTime(r.createdAt)}</td>
                    <td className="px-4 py-3 text-xs text-[var(--pv-soluk)]" title={r.userAgent ?? ""}>
                      <span className="tabular-nums">{r.ip ?? "—"}</span>
                      <br />
                      {shortAgent(r.userAgent)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-right">
                      <button
                        type="button"
                        disabled={archiving}
                        onClick={() => void archive([r.id], !r.archivedAt)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--pv-cizgi)] px-2.5 py-1.5 text-xs font-semibold text-[var(--pv-yazi)] hover:bg-[var(--pv-yuzey2)] disabled:opacity-50"
                      >
                        {r.archivedAt ? <ArchiveRestore className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
                        {r.archivedAt ? "Geri al" : "Arşivle"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {total > PAGE_SIZE ? (
            <div className="flex items-center justify-between border-t border-[var(--pv-cizgi)] px-4 py-3 text-sm">
              <span className="text-[var(--pv-soluk)]">{offset + 1}–{pageEnd} / {total} kayıt</span>
              <div className="flex gap-2">
                <button type="button" disabled={offset === 0 || loading} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))} className="rounded-lg border border-[var(--pv-cizgi)] px-3 py-1.5 text-[var(--pv-yazi)] transition hover:bg-[var(--pv-yuzey2)] disabled:opacity-40">Önceki</button>
                <button type="button" disabled={pageEnd >= total || loading} onClick={() => setOffset(offset + PAGE_SIZE)} className="rounded-lg border border-[var(--pv-cizgi)] px-3 py-1.5 text-[var(--pv-yazi)] transition hover:bg-[var(--pv-yuzey2)] disabled:opacity-40">Sonraki</button>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
