import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Check,
  Download,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";

import { saasFetch, buildSaasApiUrl } from "../../api/saasHttp";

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
  const [offset, setOffset] = useState(0);
  /** Kutuya yazılan metin — arama ancak gönderildiğinde uygulanır. */
  const [queryDraft, setQueryDraft] = useState("");
  const [query, setQuery] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [demoOnly, setDemoOnly] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        limit: String(PAGE_SIZE),
        offset: String(offset),
      });
      if (query) params.set("q", query);
      if (demoOnly) params.set("demo", "1");
      const res = await saasFetch(`/api/admin/email-compliance/consents?${params.toString()}`, {
        headers: { authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) throw new Error(await res.text());
      setData((await res.json()) as Payload);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Onay kayıtları yüklenemedi.");
    } finally {
      setLoading(false);
    }
  }, [accessToken, offset, query, demoOnly]);

  useEffect(() => {
    void load();
  }, [load]);

  /**
   * Belgeyi indirir.
   *
   * Düz bir bağlantı kullanılamıyor: uç yönetici yetkisi istiyor ve yetki
   * başlığı ancak istek içinde gönderilebilir. Bu yüzden dosya önce belleğe
   * alınıp tarayıcıya öyle veriliyor.
   */
  const download = async () => {
    setDownloading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (query) params.set("q", query);
      if (demoOnly) params.set("demo", "1");
      const res = await fetch(
        buildSaasApiUrl(`/api/admin/email-compliance/consents/export?${params.toString()}`),
        { headers: { authorization: `Bearer ${accessToken}` }, credentials: "include" },
      );
      if (!res.ok) throw new Error(await res.text());

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const stamp = new Date().toISOString().slice(0, 10);
      const a = document.createElement("a");
      a.href = url;
      a.download = `ticari-ileti-onay-kayitlari-${stamp}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      // Bellek serbest bırakılmazsa dosya sekme kapanana kadar tutulur.
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Belge indirilemedi.");
    } finally {
      setDownloading(false);
    }
  };

  const submitSearch = () => {
    setOffset(0);
    setQuery(queryDraft.trim());
  };

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center py-24 text-[var(--pv-soluk)]">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" /> Yükleniyor…
      </div>
    );
  }

  const rows = data?.rows ?? [];
  const total = data?.total ?? 0;
  const pageEnd = Math.min(offset + PAGE_SIZE, total);

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-[var(--pv-yazi)]">
            <ShieldCheck className="h-5 w-5 text-[var(--pv-yesil)]" />
            Onay kayıtları
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[var(--pv-soluk)]">
            Tanıtım e-postası izninin kanıt defteri. Kim, ne zaman, hangi kanaldan onay verdi ya
            da listeden çıktı — hepsi burada. Bir denetimde ya da şikâyette bu kaydı belge olarak
            sunabilirsiniz. Kayıtlar 10 yıl saklanır, elle silinemez.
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
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 px-4 py-2 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
          >
            {downloading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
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

      {/* Özet sayılar */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className={`${CARD} p-4`}>
          <p className="text-xs uppercase tracking-wide text-[var(--pv-soluk)]">Toplam kayıt</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-[var(--pv-yazi)]">{total}</p>
        </div>
        <div className={`${CARD} p-4`}>
          <p className="text-xs uppercase tracking-wide text-[var(--pv-soluk)]">Onay verildi</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-[var(--pv-yesil)]">
            {data?.totals.granted ?? 0}
          </p>
        </div>
        <div className={`${CARD} p-4`}>
          <p className="text-xs uppercase tracking-wide text-[var(--pv-soluk)]">Listeden çıkıldı</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-[var(--pv-kirmizi)]">
            {data?.totals.revoked ?? 0}
          </p>
        </div>
      </div>

      {/* Arama */}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--pv-soluk)]" />
          <input
            type="text"
            value={queryDraft}
            onChange={(e) => setQueryDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") submitSearch();
            }}
            placeholder="E-posta adresi ya da kullanıcı kimliği ile ara…"
            className="w-full rounded-xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] py-2 pl-9 pr-3 text-sm text-[var(--pv-yazi)] outline-none placeholder:text-[var(--pv-soluk)] focus:border-[var(--pv-ana)]"
          />
        </div>
        <button
          type="button"
          onClick={submitSearch}
          className="rounded-xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] px-4 py-2 text-sm text-[var(--pv-yazi)] transition hover:bg-[var(--pv-yuzey2)]"
        >
          Ara
        </button>
        <label className="flex shrink-0 cursor-pointer items-center gap-2 rounded-xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] px-3 text-sm text-[var(--pv-yazi)]">
          <input
            type="checkbox"
            className="h-4 w-4 accent-cyan-500"
            checked={demoOnly}
            onChange={(e) => {
              setOffset(0);
              setDemoOnly(e.target.checked);
            }}
          />
          Yalnız demo
        </label>
        {query ? (
          <button
            type="button"
            onClick={() => {
              setQueryDraft("");
              setQuery("");
              setOffset(0);
            }}
            className="rounded-xl px-3 py-2 text-sm text-[var(--pv-soluk)] transition hover:text-[var(--pv-yazi)]"
          >
            Temizle
          </button>
        ) : null}
      </div>

      {/* Defter */}
      {rows.length === 0 ? (
        <div className={`${CARD} p-10 text-center`}>
          <ShieldCheck className="mx-auto h-8 w-8 text-[var(--pv-soluk)]" />
          <p className="mt-3 text-sm text-[var(--pv-yazi)]">
            {query ? "Bu aramaya uyan kayıt yok." : "Henüz onay kaydı yok."}
          </p>
          <p className="mt-1 text-xs text-[var(--pv-soluk)]">
            Kayıt formundaki tanıtım e-postası kutusu işaretlendiğinde ve biri listeden
            çıktığında buraya kayıt düşer.
          </p>
        </div>
      ) : (
        <div className={`${CARD} overflow-hidden`}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="border-b border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] text-xs uppercase tracking-wide text-[var(--pv-soluk)]">
                <tr>
                  <th className="px-4 py-3 font-medium">İşlem</th>
                  <th className="px-4 py-3 font-medium">E-posta</th>
                  <th className="px-4 py-3 font-medium">Kanal</th>
                  <th className="px-4 py-3 font-medium">Tarih</th>
                  <th className="px-4 py-3 font-medium">IP</th>
                  <th className="px-4 py-3 font-medium">Tarayıcı</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--pv-cizgi)]">
                {rows.map((r) => (
                  <tr key={r.id} className="align-top transition hover:bg-[var(--pv-yuzey)]">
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
                      {r.consentText ? (
                        <p
                          className="mt-1 max-w-md text-xs leading-relaxed text-[var(--pv-soluk)]"
                          title={r.consentText}
                        >
                          Onayladığı metin: {r.consentText}
                        </p>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-[var(--pv-yazi)]">
                      {SOURCE_LABEL[r.source] ?? r.source}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums text-[var(--pv-yazi)]">
                      {formatDateTime(r.createdAt)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums text-[var(--pv-soluk)]">
                      {r.ip ?? "—"}
                    </td>
                    <td className="px-4 py-3 text-xs text-[var(--pv-soluk)]" title={r.userAgent ?? ""}>
                      {shortAgent(r.userAgent)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Sayfalama */}
          {total > PAGE_SIZE ? (
            <div className="flex items-center justify-between border-t border-[var(--pv-cizgi)] px-4 py-3 text-sm">
              <span className="text-[var(--pv-soluk)]">
                {offset + 1}–{pageEnd} / {total} kayıt
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={offset === 0 || loading}
                  onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
                  className="rounded-lg border border-[var(--pv-cizgi)] px-3 py-1.5 text-[var(--pv-yazi)] transition hover:bg-[var(--pv-yuzey2)] disabled:opacity-40"
                >
                  Önceki
                </button>
                <button
                  type="button"
                  disabled={pageEnd >= total || loading}
                  onClick={() => setOffset(offset + PAGE_SIZE)}
                  className="rounded-lg border border-[var(--pv-cizgi)] px-3 py-1.5 text-[var(--pv-yazi)] transition hover:bg-[var(--pv-yuzey2)] disabled:opacity-40"
                >
                  Sonraki
                </button>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
