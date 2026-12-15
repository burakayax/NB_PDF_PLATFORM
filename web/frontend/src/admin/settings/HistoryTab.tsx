import { useCallback, useEffect, useState } from "react";
import {
  fetchAdminControlMeta,
  fetchAdminRevisions,
  postAdminRollbackRevision,
  postAdminSystemReset,
  type AdminRevisionRow,
} from "../../api/admin";
import { notifyRuntimeRefresh } from "../../lib/runtimeRefreshEvents";
import { AdminField, AdminSection, ConfirmModal, adminInputClass } from "../mosaic/adminPrimitives";
import { plainError } from "./settingsApi";
import { GoLinkCard, TabIntro, WarnBox, type GoTab } from "./ui";

/** Teknik kapsam adı -> Patron'un anlayacağı ad + sıfırlanınca ne olacağı. */
export const SCOPE_INFO: Record<string, { label: string; reset: string; danger?: boolean }> = {
  "site.settings": {
    label: "Site ayarları",
    reset: "Tema, varsayılan dil, hız sınırı ve sitenin altındaki sosyal medya bağlantıları fabrika değerine döner.",
  },
  "global.flags": {
    label: "Açıp kapatma anahtarları ve ödeme / fiyat anahtarları",
    reset: "Yapay zekâ araçlarının açık/kapalı durumu ile fiyat gösterme, ödemeleri açma ve fatura kesme anahtarları fabrika değerine döner. Fabrika değerinde fiyatlar GİZLİ ve ödemeler KAPALIDIR: satış durabilir.",
    danger: true,
  },
  "global.notifications": { label: "Duyuru şeridi", reset: "Duyuru kapanır ve yazıları silinir." },
  "cms.content": { label: "Ana sayfa yazıları ve görseller", reset: "Ana sayfa başlıkları, düğme yazıları ve seçilen görseller boşalır." },
  "TOOLS.config": { label: "Araç ayarları", reset: "Bakım için kapatılmış araçlar ve araç kredi ayarları sıfırlanır." },
  "packages.config": {
    label: "Paketler ve fiyatlar",
    reset: "Paketlerin fiyat, limit ve araç erişimi ayarları boşalır; sonra hepsini yeniden girmeniz gerekir.",
    danger: true,
  },
  "global.elements": { label: "Genel site metinleri (üst slogan, alt bilgi notu)", reset: "Üst slogan ve alt bilgi notu boşalır." },
};

export function scopeLabel(scope: string): string {
  return SCOPE_INFO[scope]?.label ?? scope;
}

/** Sunucunun İngilizce özet cümlelerini sade Türkçeye çevirir. */
export function plainSummary(s: string | null): string {
  if (!s) return "—";
  const m = /^Rollback to snapshot before change at (.+)$/.exec(s);
  if (m) {
    const d = new Date(m[1]);
    return Number.isNaN(d.getTime()) ? "Eski bir sürüme dönüldü" : `${d.toLocaleString("tr-TR")} tarihli değişiklikten önceki hâle dönüldü`;
  }
  const u = /^Güncellendi: (.+)$/.exec(s);
  if (u) return `Ayar değiştirildi (${scopeLabel(u[1])})`;
  return s;
}

const HISTORY_SCOPES = ["site.settings", "global.flags", "global.notifications", "cms.content", "TOOLS.config", "packages.config", "global.elements"];

export function HistoryTab({ accessToken, isAdmin, onGo }: { accessToken: string; isAdmin: boolean; onGo: GoTab }) {
  const [scope, setScope] = useState("global.notifications");
  const [revisions, setRevisions] = useState<AdminRevisionRow[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [resettable, setResettable] = useState<string[]>([]);
  const [pick, setPick] = useState<Record<string, boolean>>({});
  const [confirmText, setConfirmText] = useState("");
  const [rollbackId, setRollbackId] = useState<string | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const reloadRevisions = useCallback(async () => {
    try {
      const { items } = await fetchAdminRevisions(accessToken, scope, 50);
      setRevisions(items);
      setLoaded(true);
    } catch {
      setMsg({ tone: "err", text: "Değişiklik geçmişi okunamadı. Sayfayı yenileyin." });
    }
  }, [accessToken, scope]);

  useEffect(() => {
    if (isAdmin) void reloadRevisions();
  }, [isAdmin, reloadRevisions]);

  useEffect(() => {
    if (!isAdmin) return;
    void fetchAdminControlMeta(accessToken)
      .then((m) => {
        setResettable([...m.resettableScopes]);
        setPick(Object.fromEntries(m.resettableScopes.map((s) => [s, false])));
      })
      .catch(() => setMsg({ tone: "err", text: "Sıfırlanabilir ayar listesi okunamadı." }));
  }, [accessToken, isAdmin]);

  if (!isAdmin) return <WarnBox>Ayar geçmişini ve sıfırlamayı yalnız tam yönetici hesabı kullanabilir.</WarnBox>;

  const doRollback = async () => {
    if (!rollbackId) return;
    setBusy(true);
    setMsg(null);
    try {
      await postAdminRollbackRevision(accessToken, rollbackId);
      setRollbackId(null);
      setMsg({ tone: "ok", text: "Seçilen değişiklikten önceki hâle dönüldü. Site birkaç saniye içinde güncellenir." });
      notifyRuntimeRefresh();
      void reloadRevisions();
    } catch (e) {
      setRollbackId(null);
      setMsg({ tone: "err", text: plainError(e, "Geri alınamadı. Birkaç saniye sonra tekrar deneyin.") });
    } finally {
      setBusy(false);
    }
  };

  const chosen = Object.entries(pick).filter(([, v]) => v).map(([k]) => k);
  const doReset = async () => {
    if (chosen.length === 0) {
      setResetOpen(false);
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      await postAdminSystemReset(accessToken, chosen);
      setConfirmText("");
      setResetOpen(false);
      setPick((p) => Object.fromEntries(Object.keys(p).map((k) => [k, false])));
      setMsg({ tone: "ok", text: "Seçilen ayarlar fabrika değerine döndürüldü." });
      notifyRuntimeRefresh();
      void reloadRevisions();
    } catch (e) {
      setResetOpen(false);
      setMsg({ tone: "err", text: plainError(e, "Sıfırlanamadı. Birkaç saniye sonra tekrar deneyin.") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <TabIntro title="Ayar geçmişi">
        Panelden yaptığınız her ayar değişikliğinin eski hâli burada saklanır; bir değişiklik kötü gittiyse tek tıkla önceki hâle dönebilirsiniz. En altta, ayarları fabrika değerine döndüren tehlikeli bölüm ayrıca durur.
      </TabIntro>

      <GoLinkCard
        title="Kim, ne zaman, ne yaptı?"
        text="Yönetici işlemlerinin tam kaydı (kredi verme, plan değiştirme, silme dahil) İşlem günlüğü sayfasındadır; aynı liste iki yerde tutulmadı."
        action="İşlem günlüğüne git"
        onGo={() => onGo("audit")}
      />

      {msg ? (
        <p role="status" className={`rounded-xl border px-4 py-2.5 text-sm font-semibold ${msg.tone === "ok" ? "border-[var(--pv-yesil)]/40 bg-[var(--pv-yesil-z)] text-[var(--pv-yesil)]" : "border-[var(--pv-kirmizi)]/40 bg-[var(--pv-kirmizi-z)] text-[var(--pv-kirmizi)]"}`}>
          {msg.text}
        </p>
      ) : null}

      <AdminSection title="Eski hâline dön" description="Önce hangi ayar grubuna baktığınızı seçin. Satırdaki düğme, o değişiklikten ÖNCEKİ hâli geri getirir.">
        <AdminField label="Ayar grubu">
          <select value={scope} onChange={(e) => { setLoaded(false); setScope(e.target.value); }} className={adminInputClass} aria-label="Ayar grubu">
            {HISTORY_SCOPES.map((s) => (
              <option key={s} value={s} className="bg-slate-900">
                {scopeLabel(s)}
              </option>
            ))}
          </select>
        </AdminField>
        {scope === "global.flags" || scope === "packages.config" ? (
          <WarnBox>Bu grup ödeme, fiyat ve paket ayarlarını içerir. Eski hâle dönmek satışı ve fiyatların görünmesini etkileyebilir; dönmeden önce tarihe dikkat edin.</WarnBox>
        ) : null}
        <div className="overflow-x-auto rounded-xl border border-[var(--pv-cizgi)]">
          <table className="w-full min-w-[560px] text-left text-xs">
            <thead className="border-b border-[var(--pv-cizgi)] text-[var(--pv-soluk)]">
              <tr>
                <th className="px-3 py-2">Ne zaman</th>
                <th className="px-3 py-2">Kim değiştirdi</th>
                <th className="px-3 py-2">Ne yapıldı</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {revisions.map((r) => (
                <tr key={r.id} className="border-b border-[var(--pv-cizgi)] text-[var(--pv-yazi)]">
                  <td className="whitespace-nowrap px-3 py-2">{new Date(r.createdAt).toLocaleString("tr-TR")}</td>
                  <td className="px-3 py-2">{r.userEmail}</td>
                  <td className="max-w-[320px] px-3 py-2">{plainSummary(r.summary)}</td>
                  <td className="px-3 py-2 text-right">
                    <button
                      type="button"
                      onClick={() => setRollbackId(r.id)}
                      className="whitespace-nowrap rounded-lg bg-[var(--pv-sari-z)] px-3 py-1.5 text-[11px] font-semibold text-[var(--pv-sari)]"
                    >
                      Bu değişiklikten önceki hâle dön
                    </button>
                  </td>
                </tr>
              ))}
              {loaded && revisions.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-3 py-6 text-center text-[var(--pv-soluk)]">
                    Bu grup için kayıtlı değişiklik yok. Bir ayarı ilk kez kaydettiğinizde burada görünür.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        <button type="button" onClick={() => void reloadRevisions()} className="rounded-lg border border-[var(--pv-cizgi)] px-3 py-1.5 text-xs font-semibold text-[var(--pv-yazi)]">
          Listeyi yenile
        </button>
      </AdminSection>

      <AdminSection
        title="Tehlikeli bölge: fabrika ayarlarına döndür"
        description="Seçtiğiniz ayar grupları ANINDA ilk kurulum değerine döner. Bu, tek bir değişikliği geri almak gibi değil; o gruptaki bütün ayarlarınızı siler."
        variant="danger"
      >
        <WarnBox>Yanlışlıkla basmamak için en altta “RESET” yazmanız ve ayrıca bir onay penceresini geçmeniz gerekir. İşlem sonradan yukarıdaki geçmişten geri alınabilir ama sitede kısa süreli kesinti yaşanabilir.</WarnBox>
        <div className="space-y-2">
          {resettable.map((s) => {
            const info = SCOPE_INFO[s];
            return (
              <label key={s} className="flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] p-3 text-sm text-[var(--pv-yazi)]">
                <input
                  type="checkbox"
                  checked={pick[s] === true}
                  onChange={(e) => setPick((p) => ({ ...p, [s]: e.target.checked }))}
                  className="mt-0.5 h-4 w-4"
                />
                <span>
                  <span className="font-semibold">{scopeLabel(s)}</span>
                  <span className={`mt-0.5 block text-xs ${info?.danger ? "text-[var(--pv-sari)]" : "text-[var(--pv-soluk)]"}`}>{info?.reset ?? "Fabrika değerine döner."}</span>
                </span>
              </label>
            );
          })}
        </div>
        <AdminField label="Onay: büyük harfle RESET yazın" description="Yanlışlıkla tıklamayı önlemek için.">
          <input className={adminInputClass} value={confirmText} onChange={(e) => setConfirmText(e.target.value)} placeholder="RESET" aria-label="Onay yazısı" />
        </AdminField>
        <button
          type="button"
          disabled={busy || confirmText !== "RESET" || chosen.length === 0}
          onClick={() => setResetOpen(true)}
          className="rounded-xl border border-[var(--pv-kirmizi)] bg-[var(--pv-kirmizi-z)] px-4 py-2 text-sm font-semibold text-[var(--pv-kirmizi)] disabled:opacity-40"
        >
          Seçilenleri fabrika ayarına döndür
        </button>
        {chosen.length === 0 ? <p className="text-xs text-[var(--pv-soluk)]">Önce yukarıdan en az bir ayar grubu seçin.</p> : null}
      </AdminSection>

      <ConfirmModal
        open={Boolean(rollbackId)}
        title="Önceki hâle dönülsün mü?"
        message="Seçtiğiniz değişiklikten ÖNCEKİ ayar hemen sitede geçerli olur. Bu sayfada kaydetmediğiniz bir şey yoksa güvenle devam edebilirsiniz."
        confirmLabel="Evet, önceki hâle dön"
        variant="danger"
        busy={busy}
        onClose={() => setRollbackId(null)}
        onConfirm={async () => {
          await doRollback();
        }}
      />
      <ConfirmModal
        open={resetOpen}
        title="Fabrika ayarına döndürülsün mü?"
        message={`Şu gruplar sıfırlanacak: ${chosen.map(scopeLabel).join(", ")}. Bu işlem hemen uygulanır.`}
        confirmLabel="Evet, sıfırla"
        variant="danger"
        busy={busy}
        onClose={() => setResetOpen(false)}
        onConfirm={async () => {
          await doReset();
        }}
      />
    </div>
  );
}
