import { useCallback, useEffect, useState } from "react";
import {
  fetchAdminAuditLog,
  fetchAdminControlMeta,
  fetchAdminRevisions,
  fetchAdminSettings,
  postAdminRollbackRevision,
  postAdminSystemReset,
  putAdminSettingsPatches,
  type AdminAuditRow,
  type AdminControlMeta,
  type AdminRevisionRow,
} from "../api/admin";
import { notifyRuntimeRefresh } from "../lib/runtimeRefreshEvents";
import { GuestCompressSettings } from "./GuestCompressSettings";
import { EditorLimitsSettings } from "./EditorLimitsSettings";
import { AdminField, AdminImpactCard, AdminMutedBox, AdminSection, ConfirmModal, adminInputClass } from "./mosaic/adminPrimitives";

const REVISION_SCOPE_OPTIONS = [
  { value: "site.settings", label: "Site ayarları (tema, dil, API güvenliği)" },
  { value: "global.flags", label: "Genel bayraklar (bakım modu vb.)" },
  { value: "global.notifications", label: "Bildirimler ve duyuru şeridi" },
  { value: "cms.content", label: "Sayfa içeriği (CMS)" },
  { value: "TOOLS.config", label: "Araç ayarları (monetizasyon dahil)" },
  { value: "packages.config", label: "Paketler ve fiyatlar" },
  { value: "global.elements", label: "Genel site metinleri" },
] as const;

const DEFAULT_NOTIF = {
  enabled: false,
  variant: "info",
  messageEn: "",
  messageTr: "",
  linkUrl: "",
  linkLabelEn: "",
  linkLabelTr: "",
};

function flagsRecord(root: Record<string, unknown>): Record<string, boolean> {
  const ff = root.featureFlags;
  if (ff != null && typeof ff === "object" && !Array.isArray(ff)) {
    const o: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(ff as Record<string, unknown>)) {
      if (typeof v === "boolean") {
        o[k] = v;
      }
    }
    return o;
  }
  return {};
}

function betaRecord(root: Record<string, unknown>): Record<string, boolean> {
  const b = root.betaFeatures;
  if (b != null && typeof b === "object" && !Array.isArray(b)) {
    const o: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(b as Record<string, unknown>)) {
      if (typeof v === "boolean") {
        o[k] = v;
      }
    }
    return o;
  }
  return {};
}

/** Sunucudaki sınırla aynı (ai-tool-switch.ts). */
const AI_NOTE_MAX = 200;

export function SystemControlTab({ accessToken }: { accessToken: string }) {
  const [meta, setMeta] = useState<AdminControlMeta | null>(null);
  const [flagsRoot, setFlagsRoot] = useState<Record<string, unknown>>({});
  const [featureMap, setFeatureMap] = useState<Record<string, boolean>>({});
  const [betaMap, setBetaMap] = useState<Record<string, boolean>>({});
  // Yapay zekâ araçları: id → açık mı? `saved` sunucudaki hâl; `aiOpen` ekrandaki (kaydedilmemiş olabilir).
  const [aiOpen, setAiOpen] = useState<Record<string, boolean>>({});
  const [aiSaved, setAiSaved] = useState<Record<string, boolean>>({});
  // Aracı kapatırken yazılan not: kullanıcıya 'Çok Yakında' ekranında ve hata mesajında aynen gösterilir.
  const [aiNote, setAiNote] = useState<Record<string, string>>({});
  const [aiNoteSaved, setAiNoteSaved] = useState<Record<string, string>>({});
  const [notif, setNotif] = useState(DEFAULT_NOTIF);
  // Site ayarları (site.settings) — sosyal medya hesaplarını düzenlemek için.
  const [siteRoot, setSiteRoot] = useState<Record<string, unknown>>({});
  const [social, setSocial] = useState<string[]>([]);
  const [audit, setAudit] = useState<AdminAuditRow[]>([]);
  const [revScope, setRevScope] = useState<string>("site.settings");
  const [revisions, setRevisions] = useState<AdminRevisionRow[]>([]);
  const [resetPick, setResetPick] = useState<Record<string, boolean>>({});
  const [confirmReset, setConfirmReset] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rollbackId, setRollbackId] = useState<string | null>(null);
  const [resetOpen, setResetOpen] = useState(false);

  const reloadFlagsAndNotif = useCallback(async () => {
    const all = await fetchAdminSettings(accessToken);
    const fr = all["global.flags"];
    const root =
      fr && typeof fr === "object" && fr !== null && !Array.isArray(fr) ? { ...(fr as Record<string, unknown>) } : {};
    setFlagsRoot(root);
    const frMap = flagsRecord(root);
    const brMap = betaRecord(root);
    if (meta) {
      setFeatureMap(
        Object.fromEntries(meta.featureFlagCatalog.map((f) => [f.key, frMap[f.key] !== false])),
      );
      setBetaMap(Object.fromEntries(meta.betaFlagCatalog.map((f) => [f.key, brMap[f.key] !== false])));
      const st = root.aiToolStates && typeof root.aiToolStates === "object" && !Array.isArray(root.aiToolStates)
        ? (root.aiToolStates as Record<string, unknown>)
        : {};
      const aiNow = Object.fromEntries(
        (meta.aiToolCatalog ?? []).map((t) => [t.id, st[t.id] === "open" ? true : st[t.id] === "closed" ? false : t.defaultOpen]),
      );
      setAiOpen(aiNow);
      setAiSaved(aiNow);
      const nt = root.aiToolNotes && typeof root.aiToolNotes === "object" && !Array.isArray(root.aiToolNotes)
        ? (root.aiToolNotes as Record<string, unknown>)
        : {};
      const notesNow = Object.fromEntries(
        (meta.aiToolCatalog ?? []).map((t) => [t.id, typeof nt[t.id] === "string" ? (nt[t.id] as string) : ""]),
      );
      setAiNote(notesNow);
      setAiNoteSaved(notesNow);
    }

    const n = all["global.notifications"];
    if (n && typeof n === "object" && !Array.isArray(n)) {
      const o = n as Record<string, unknown>;
      setNotif({
        enabled: o.enabled === true,
        variant: typeof o.variant === "string" ? o.variant : "info",
        messageEn: typeof o.messageEn === "string" ? o.messageEn : "",
        messageTr: typeof o.messageTr === "string" ? o.messageTr : "",
        linkUrl: typeof o.linkUrl === "string" ? o.linkUrl : "",
        linkLabelEn: typeof o.linkLabelEn === "string" ? o.linkLabelEn : "",
        linkLabelTr: typeof o.linkLabelTr === "string" ? o.linkLabelTr : "",
      });
    } else {
      setNotif({ ...DEFAULT_NOTIF });
    }

    const ss = all["site.settings"];
    const ssRoot =
      ss && typeof ss === "object" && !Array.isArray(ss) ? { ...(ss as Record<string, unknown>) } : {};
    setSiteRoot(ssRoot);
    setSocial(
      Array.isArray(ssRoot.socialLinks)
        ? (ssRoot.socialLinks as unknown[]).filter((x): x is string => typeof x === "string")
        : [],
    );
  }, [accessToken, meta]);

  const reloadAudit = useCallback(async () => {
    const { items } = await fetchAdminAuditLog(accessToken, 150);
    setAudit(items);
  }, [accessToken]);

  const reloadRevisions = useCallback(async () => {
    const { items } = await fetchAdminRevisions(accessToken, revScope, 50);
    setRevisions(items);
  }, [accessToken, revScope]);

  useEffect(() => {
    void (async () => {
      try {
        const m = await fetchAdminControlMeta(accessToken);
        setMeta(m);
        const scopes: Record<string, boolean> = {};
        for (const s of m.resettableScopes) {
          scopes[s] = false;
        }
        setResetPick(scopes);
      } catch {
        setMsg("Kontrol meta verisi yüklenemedi.");
      }
    })();
  }, [accessToken]);

  useEffect(() => {
    if (!meta) {
      return;
    }
    void reloadFlagsAndNotif().catch(() => setMsg("Ayarlar yüklenemedi."));
  }, [reloadFlagsAndNotif, meta]);

  useEffect(() => {
    void reloadAudit().catch(() => setMsg("Denetim günlüğü yüklenemedi."));
  }, [reloadAudit]);

  useEffect(() => {
    void reloadRevisions().catch(() => setMsg("Geçmiş yüklenemedi."));
  }, [reloadRevisions]);

  const patchFeature = (key: string, on: boolean) => {
    setFeatureMap((prev) => ({ ...prev, [key]: on }));
  };

  const patchBeta = (key: string, on: boolean) => {
    setBetaMap((prev) => ({ ...prev, [key]: on }));
  };

  const saveFlagsAndNotifications = async () => {
    if (!meta) {
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const prevFf = flagsRecord(flagsRoot);
      const prevBf = betaRecord(flagsRoot);
      const mergedFf = { ...prevFf };
      const mergedBf = { ...prevBf };
      for (const f of meta.featureFlagCatalog) {
        mergedFf[f.key] = featureMap[f.key] === true;
      }
      for (const f of meta.betaFlagCatalog) {
        mergedBf[f.key] = betaMap[f.key] === true;
      }
      const nextFlags = {
        ...flagsRoot,
        featureFlags: mergedFf,
        betaFeatures: mergedBf,
      };
      await putAdminSettingsPatches(accessToken, {
        "global.flags": nextFlags,
        "global.notifications": notif,
      });
      setFlagsRoot(nextFlags);
      setMsg("Bayraklar ve sistem bildirimi kaydedildi.");
      notifyRuntimeRefresh();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Kayıt başarısız");
    } finally {
      setBusy(false);
    }
  };

  const aiDirty = (meta?.aiToolCatalog ?? []).some(
    (t) => aiOpen[t.id] !== aiSaved[t.id] || (aiNote[t.id] ?? "") !== (aiNoteSaved[t.id] ?? ""),
  );

  const saveAiTools = async () => {
    if (!meta?.aiToolCatalog) return;
    setBusy(true);
    setMsg(null);
    try {
      // Güncel ayarı yeniden oku: başka alanları (bayraklar, bildirim) ezmeden yalnızca aiToolStates'i yaz.
      const all = await fetchAdminSettings(accessToken);
      const fr = all["global.flags"];
      const root = fr && typeof fr === "object" && !Array.isArray(fr) ? { ...(fr as Record<string, unknown>) } : {};
      const states = Object.fromEntries(meta.aiToolCatalog.map((t) => [t.id, aiOpen[t.id] ? "open" : "closed"]));
      const notes = Object.fromEntries(
        meta.aiToolCatalog
          .map((t) => [t.id, (aiNote[t.id] ?? "").trim().slice(0, AI_NOTE_MAX)] as const)
          .filter(([, v]) => v),
      );
      const next = { ...root, aiToolStates: states, aiToolNotes: notes };
      await putAdminSettingsPatches(accessToken, { "global.flags": next });
      setFlagsRoot(next);
      setAiSaved({ ...aiOpen });
      setAiNoteSaved({ ...aiNote });
      setMsg("Yapay zekâ araçlarının durumu kaydedildi.");
      notifyRuntimeRefresh();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Kayıt başarısız");
    } finally {
      setBusy(false);
    }
  };

  const saveSocial = async () => {
    setBusy(true);
    setMsg(null);
    try {
      // Boşları at, baştaki/sondaki boşlukları temizle; mevcut site.settings ile
      // birleştirerek (diğer alanları ezmeden) tam blob'u yaz.
      const cleaned = social.map((s) => s.trim()).filter(Boolean);
      const next = { ...siteRoot, socialLinks: cleaned };
      await putAdminSettingsPatches(accessToken, { "site.settings": next });
      setSiteRoot(next);
      setSocial(cleaned);
      setMsg("Sosyal medya hesapları kaydedildi.");
      notifyRuntimeRefresh();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Kayıt başarısız");
    } finally {
      setBusy(false);
    }
  };

  const doRollback = async () => {
    if (!rollbackId) {
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      await postAdminRollbackRevision(accessToken, rollbackId);
      setRollbackId(null);
      setMsg("Seçilen sürüme geri alındı.");
      notifyRuntimeRefresh();
      void reloadFlagsAndNotif();
      void reloadAudit();
      void reloadRevisions();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Geri alma başarısız");
    } finally {
      setBusy(false);
    }
  };

  const doReset = async () => {
    const scopes = Object.entries(resetPick)
      .filter(([, v]) => v)
      .map(([k]) => k);
    if (scopes.length === 0) {
      setMsg("En az bir kapsam seçin.");
      setResetOpen(false);
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      await postAdminSystemReset(accessToken, scopes);
      setConfirmReset("");
      setResetOpen(false);
      setMsg("Seçilen kapsamlar varsayılana sıfırlandı.");
      notifyRuntimeRefresh();
      void reloadFlagsAndNotif();
      void reloadAudit();
      void reloadRevisions();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Sıfırlama başarısız");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <AdminImpactCard title="Bu sekmede ne değişir?">
        <p>
          <strong className="text-[var(--pv-yazi)]">Özellik / beta bayrakları</strong> ve <strong className="text-[var(--pv-yazi)]">sistem bildirimi</strong> doğrudan{" "}
          <code className="text-[var(--pv-yazi)]">global.flags</code> ve <code className="text-[var(--pv-yazi)]">global.notifications</code> üzerinden yayınlanır.{" "}
          <strong className="text-[var(--pv-yazi)]">Bakım modu</strong> hâlâ <strong className="text-[var(--pv-yazi)]">Site ayarları</strong> sekmesindedir.
        </p>
        <p>
          <strong className="text-[var(--pv-yazi)]">Denetim günlüğü</strong> yönetici eylemlerini kaydeder. <strong className="text-[var(--pv-yazi)]">Sürüm geçmişi</strong> her kayıttan önceki JSON anlık görüntüsünü saklar; geri al ile o hâle dönersiniz.
        </p>
      </AdminImpactCard>

      <AdminSection title="Sistem bildirimi (tüm site)" description="Üstte sabit ince duyuru; ziyaretçi diline göre EN veya TR metin gösterilir." variant="sky">
        <AdminField label="Duyuruyu göster" description="Açık olunca sitenin en üstünde duyuru şeridi görünür; kapalıyken hiçbir ziyaretçi görmez. Yazıları silmez.">
          <label className="flex cursor-pointer items-center gap-3 text-sm text-[var(--pv-yazi)]">
            <input
              type="checkbox"
              checked={notif.enabled}
              onChange={(e) => setNotif((n) => ({ ...n, enabled: e.target.checked }))}
              className="h-4 w-4 rounded border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)]"
            />
            Etkin
          </label>
        </AdminField>
        <AdminField label="Görünüm" description="info, warning, error veya success">
          <select
            value={notif.variant}
            onChange={(e) => setNotif((n) => ({ ...n, variant: e.target.value }))}
            className={adminInputClass}
          >
            <option value="info">info</option>
            <option value="warning">warning</option>
            <option value="error">error</option>
            <option value="success">success</option>
          </select>
        </AdminField>
        <AdminField label="Metin (English)" description="Şeritte İngilizce arayüzü kullanan ziyaretçilere görünen yazı.">
          <textarea className={`${adminInputClass} min-h-[56px]`} value={notif.messageEn} onChange={(e) => setNotif((n) => ({ ...n, messageEn: e.target.value }))} />
        </AdminField>
        <AdminField label="Metin (Türkçe)" description="Şeritte Türkçe arayüzü kullanan ziyaretçilere görünen yazı. Değiştirirseniz kaydedince şeritte hemen yeni yazı çıkar.">
          <textarea className={`${adminInputClass} min-h-[56px]`} value={notif.messageTr} onChange={(e) => setNotif((n) => ({ ...n, messageTr: e.target.value }))} />
        </AdminField>
        <AdminField label="Bağlantı URL (isteğe bağlı)" description="Doldurursanız şeritteki düğme bu adrese götürür; boşsa şeritte düğme çıkmaz.">
          <input className={adminInputClass} value={notif.linkUrl} onChange={(e) => setNotif((n) => ({ ...n, linkUrl: e.target.value }))} />
        </AdminField>
        <div className="grid gap-5 sm:grid-cols-2">
          <AdminField label="Bağlantı etiketi (EN)" description="Düğmenin İngilizce yazısı (ör. Learn more).">
            <input className={adminInputClass} value={notif.linkLabelEn} onChange={(e) => setNotif((n) => ({ ...n, linkLabelEn: e.target.value }))} />
          </AdminField>
          <AdminField label="Bağlantı etiketi (TR)" description="Düğmenin Türkçe yazısı (ör. Ayrıntılar).">
            <input className={adminInputClass} value={notif.linkLabelTr} onChange={(e) => setNotif((n) => ({ ...n, linkLabelTr: e.target.value }))} />
          </AdminField>
        </div>
      </AdminSection>

      {/* Misafir PDF Sıkıştır hakkı + acil kapatma (ayar veritabanında; PDF servisi ~30 sn içinde alır). */}
      <GuestCompressSettings accessToken={accessToken} />

      {/* PDF Düzenle günlük hakları (üyeliksiz / ücretsiz / Başlangıç; Plus ve üzeri sınırsız). */}
      <EditorLimitsSettings accessToken={accessToken} />

      <AdminSection
        title="Sosyal medya hesapları"
        description="Tam profil URL'si girin (https://…). Kaydedilen hesaplar hem sayfa alt bilgisinde (footer) görünür hem de Organization JSON-LD sameAs alanına eklenir — arama motorları ve AI markanızı bu profillerle eşleştirir."
        variant="sky"
      >
        <div className="space-y-2">
          {social.length === 0 ? (
            <p className="text-xs text-[var(--pv-soluk)]">Henüz hesap eklenmedi. “Hesap ekle” ile başlayın.</p>
          ) : null}
          {social.map((url, i) => (
            <div key={i} className="flex gap-2">
              <input
                className={adminInputClass}
                value={url}
                placeholder="https://instagram.com/kullaniciadi"
                onChange={(e) =>
                  setSocial((prev) => prev.map((u, idx) => (idx === i ? e.target.value : u)))
                }
              />
              <button
                type="button"
                onClick={() => setSocial((prev) => prev.filter((_, idx) => idx !== i))}
                className="shrink-0 rounded-lg border border-[var(--pv-cizgi)] px-3 text-xs font-semibold text-[var(--pv-yazi)] hover:border-[var(--pv-kirmizi)] hover:text-[var(--pv-kirmizi)]"
              >
                Sil
              </button>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSocial((prev) => [...prev, ""])}
            className="rounded-lg border border-[var(--pv-cizgi)] px-3 py-1.5 text-xs font-semibold text-[var(--pv-yazi)] hover:border-[var(--pv-cizgi)]"
          >
            + Hesap ekle
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void saveSocial()}
            className="rounded-xl bg-sky-600/75 px-5 py-2 text-sm font-semibold text-[var(--pv-yazi)] disabled:opacity-40"
          >
            {busy ? "Kaydediliyor…" : "Sosyal medyayı kaydet"}
          </button>
        </div>
        <AdminMutedBox>
          Desteklenen URL'ler otomatik etiketlenir (Instagram, X, LinkedIn, YouTube, Facebook, TikTok, GitHub, Telegram, Pinterest…). Geçersiz veya http(s) olmayan adresler sunucuda elenir.
        </AdminMutedBox>
      </AdminSection>

      {meta?.aiToolCatalog && meta.aiToolCatalog.length > 0 ? (
        <AdminSection
          title="Yapay zekâ araçları"
          description="Her aracı tek tek açıp kapatın. Kapalı araç kullanıcılara 'Çok Yakında' görünür, çalışmaz ve kredi düşmez. Siz (admin) kapalı araçları da deneyebilirsiniz."
          variant="violet"
        >
          <ul className="grid gap-3 sm:grid-cols-2">
            {meta.aiToolCatalog.map((t) => {
              const on = aiOpen[t.id] === true;
              const changed = aiOpen[t.id] !== aiSaved[t.id] || (aiNote[t.id] ?? "") !== (aiNoteSaved[t.id] ?? "");
              return (
                <li
                  key={t.id}
                  className={`flex items-start gap-3 rounded-2xl border p-4 transition ${
                    on ? "border-[var(--pv-yesil)] bg-emerald-500/[0.05]" : "border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)]"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[var(--pv-yazi)]">{t.label}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                          on ? "bg-[var(--pv-yesil-z)] text-[var(--pv-yesil)]" : "bg-slate-500/20 text-[var(--pv-yazi)]"
                        }`}
                      >
                        {on ? "Herkese açık" : "Kapalı · Çok Yakında"}
                      </span>
                      {changed ? <span className="rounded-full bg-[var(--pv-sari-z)] px-2 py-0.5 text-[10.5px] font-semibold text-[var(--pv-sari)]">Kaydedilmedi</span> : null}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--pv-soluk)]">{t.description}</p>
                    {!on ? (
                      <label className="mt-3 block">
                        <span className="text-[11px] font-semibold text-[var(--pv-yazi)]">Kullanıcıya gösterilecek not</span>
                        <textarea
                          value={aiNote[t.id] ?? ""}
                          maxLength={AI_NOTE_MAX}
                          rows={2}
                          onChange={(e) => setAiNote((prev) => ({ ...prev, [t.id]: e.target.value }))}
                          placeholder="Örn. Şirketleşme sürecindeyiz, Kasım'da açılacak. (Boş bırakırsanız: «Bu araç şu an kullanıma kapalı. Çok yakında.»)"
                          className={`${adminInputClass} mt-1 min-h-[56px] text-xs`}
                        />
                        <span className="mt-0.5 block text-right text-[10.5px] text-[var(--pv-soluk)]">
                          {(aiNote[t.id] ?? "").length}/{AI_NOTE_MAX}
                        </span>
                      </label>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={on}
                    aria-label={`${t.label} — ${on ? "açık" : "kapalı"}`}
                    onClick={() => setAiOpen((prev) => ({ ...prev, [t.id]: !on }))}
                    className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition ${on ? "bg-emerald-500" : "bg-slate-600"}`}
                  >
                    <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={busy || !aiDirty}
              onClick={() => void saveAiTools()}
              className="rounded-xl bg-violet-600/80 px-5 py-2 text-sm font-semibold text-[var(--pv-yazi)] disabled:opacity-40"
            >
              {busy ? "Kaydediliyor…" : "Araç durumlarını kaydet"}
            </button>
            {aiDirty ? (
              <button type="button" onClick={() => { setAiOpen({ ...aiSaved }); setAiNote({ ...aiNoteSaved }); }} className="text-xs font-semibold text-[var(--pv-yazi)] underline-offset-2 hover:underline">
                Değişiklikleri geri al
              </button>
            ) : (
              <span className="text-xs text-[var(--pv-soluk)]">Tüm değişiklikler kaydedildi.</span>
            )}
          </div>
          <AdminMutedBox>
            Araç açılınca hemen herkese görünür; kullanıcının ayrıca planı ya da kredisi olması gerekir. «Toplu AI işlem» kendi anahtarına sahip değildir; kullandığı araçlar kapalıysa o işlemler de çalışmaz.
          </AdminMutedBox>
        </AdminSection>
      ) : null}

      <AdminSection title="Özellik bayrakları" description="İstemci bu anahtarları okuyarak davranışı açıp kapatabilir (ör. iletişim formu)." variant="emerald">
        {meta ? (
          <div className="space-y-3">
            {meta.featureFlagCatalog.map((f) => (
              <label key={f.key} className="flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] p-3 text-sm text-[var(--pv-yazi)]">
                <input
                  type="checkbox"
                  checked={featureMap[f.key] === true}
                  onChange={(e) => patchFeature(f.key, e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)]"
                />
                <span>
                  <span className="font-semibold text-[var(--pv-yazi)]">{f.label}</span>
                  <span className="mt-0.5 block text-xs text-[var(--pv-soluk)]">{f.description}</span>
                  <code className="mt-1 block text-[10px] text-[var(--pv-soluk)]">{f.key}</code>
                </span>
              </label>
            ))}
          </div>
        ) : (
          <p className="text-sm text-[var(--pv-soluk)]">Katalog yükleniyor…</p>
        )}
      </AdminSection>

      <AdminSection title="Beta özellikleri" description="Deneysel işlevler; kullanıcılar için ayrıntılı açıklama ekleyin." variant="violet">
        {meta ? (
          <div className="space-y-3">
            {meta.betaFlagCatalog.map((f) => (
              <label key={f.key} className="flex cursor-pointer items-start gap-3 rounded-xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] p-3 text-sm text-[var(--pv-yazi)]">
                <input
                  type="checkbox"
                  checked={betaMap[f.key] === true}
                  onChange={(e) => patchBeta(f.key, e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)]"
                />
                <span>
                  <span className="font-semibold text-[var(--pv-yazi)]">{f.label}</span>
                  <span className="mt-0.5 block text-xs text-[var(--pv-soluk)]">{f.description}</span>
                  <code className="mt-1 block text-[10px] text-[var(--pv-soluk)]">{f.key}</code>
                </span>
              </label>
            ))}
          </div>
        ) : null}
      </AdminSection>

      <button
        type="button"
        disabled={busy}
        onClick={() => void saveFlagsAndNotifications()}
        className="rounded-xl bg-[var(--pv-dugme)] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-40"
      >
        {busy ? "Kaydediliyor…" : "Bayrakları ve bildirimi kaydet"}
      </button>

      <AdminSection title="Denetim günlüğü" description="Kim, hangi ayarı veya kullanıcıyı değiştirdi.">
        <div className="overflow-x-auto rounded-xl border border-[var(--pv-cizgi)]">
          <table className="w-full min-w-[720px] text-left text-[11px]">
            <thead className="border-b border-[var(--pv-cizgi)] text-[var(--pv-soluk)]">
              <tr>
                <th className="px-2 py-2">Zaman</th>
                <th className="px-2 py-2">Yönetici</th>
                <th className="px-2 py-2">Eylem</th>
                <th className="px-2 py-2">Hedef</th>
                <th className="px-2 py-2">Özet</th>
              </tr>
            </thead>
            <tbody>
              {audit.map((row) => (
                <tr key={row.id} className="border-b border-[var(--pv-cizgi)] text-[var(--pv-yazi)]">
                  <td className="whitespace-nowrap px-2 py-1.5 font-mono text-[10px]">{new Date(row.createdAt).toLocaleString("tr-TR")}</td>
                  <td className="max-w-[140px] truncate px-2 py-1.5">{row.userEmail}</td>
                  <td className="px-2 py-1.5">{row.action}</td>
                  <td className="max-w-[120px] truncate px-2 py-1.5 font-mono text-[10px]">{row.targetKey ?? "—"}</td>
                  <td className="max-w-[280px] truncate px-2 py-1.5">{row.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button
          type="button"
          onClick={() => void reloadAudit()}
          className="mt-2 rounded-lg border border-[var(--pv-cizgi)] px-3 py-1.5 text-xs font-semibold text-[var(--pv-yazi)]"
        >
          Listeyi yenile
        </button>
      </AdminSection>

      <AdminSection title="Ayar geçmişi ve geri al" description="Her kayıttan önceki değer saklanır; geri alınca o JSON tekrar yazılır.">
        <AdminField label="Kapsam" description="Duyurunun hangi sayfalarda görüneceğini seçer; değiştirirseniz şerit yalnız seçilen yerlerde çıkar.">
          <select value={revScope} onChange={(e) => setRevScope(e.target.value)} className={adminInputClass}>
            {REVISION_SCOPE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </AdminField>
        <div className="overflow-x-auto rounded-xl border border-[var(--pv-cizgi)]">
          <table className="w-full min-w-[560px] text-left text-[11px]">
            <thead className="border-b border-[var(--pv-cizgi)] text-[var(--pv-soluk)]">
              <tr>
                <th className="px-2 py-2">Zaman</th>
                <th className="px-2 py-2">Kim</th>
                <th className="px-2 py-2">Not</th>
                <th className="px-2 py-2" />
              </tr>
            </thead>
            <tbody>
              {revisions.map((r) => (
                <tr key={r.id} className="border-b border-[var(--pv-cizgi)] text-[var(--pv-yazi)]">
                  <td className="whitespace-nowrap px-2 py-1.5 font-mono text-[10px]">{new Date(r.createdAt).toLocaleString("tr-TR")}</td>
                  <td className="px-2 py-1.5">{r.userEmail}</td>
                  <td className="max-w-[240px] truncate px-2 py-1.5">{r.summary ?? "—"}</td>
                  <td className="px-2 py-1.5">
                    <button
                      type="button"
                      onClick={() => setRollbackId(r.id)}
                      className="rounded-lg bg-[var(--pv-sari-z)] px-2 py-1 text-[10px] font-semibold text-[var(--pv-sari)]"
                    >
                      Bu sürüme dön
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button
          type="button"
          onClick={() => void reloadRevisions()}
          className="mt-2 rounded-lg border border-[var(--pv-cizgi)] px-3 py-1.5 text-xs font-semibold text-[var(--pv-yazi)]"
        >
          Geçmişi yenile
        </button>
      </AdminSection>

      <AdminSection title="Varsayılana sıfırla" description="Dikkat: seçilen kapsamlar anında fabrika varsayılanına döner. Onay için RESET yazın." variant="amber">
        <AdminMutedBox>
          <code className="text-[var(--pv-yazi)]">packages.config</code> sıfırlanınca plan / fiyat birleşik kaydı boş nesneye döner; ardından planları yeniden yapılandırın.
        </AdminMutedBox>
        {meta ? (
          <div className="space-y-2">
            {meta.resettableScopes.map((scope) => (
              <label key={scope} className="flex cursor-pointer items-center gap-3 text-sm text-amber-50/95">
                <input
                  type="checkbox"
                  checked={resetPick[scope] === true}
                  onChange={(e) => setResetPick((p) => ({ ...p, [scope]: e.target.checked }))}
                  className="h-4 w-4 rounded border-[var(--pv-sari-c)] bg-[var(--pv-yuzey2)]"
                />
                <code className="text-xs">{scope}</code>
              </label>
            ))}
          </div>
        ) : null}
        <AdminField label="Onay (büyük harfle RESET yazın)" description="Yanlışlıkla tıklamayı önlemek için.">
          <input className={adminInputClass} value={confirmReset} onChange={(e) => setConfirmReset(e.target.value)} placeholder="RESET" />
        </AdminField>
        <button
          type="button"
          disabled={busy || confirmReset !== "RESET"}
          onClick={() => setResetOpen(true)}
          className="rounded-xl border border-[var(--pv-kirmizi)] bg-[var(--pv-kirmizi-z)] px-4 py-2 text-sm font-semibold text-red-100 disabled:opacity-40"
        >
          Seçilenleri sıfırla
        </button>
      </AdminSection>

      {msg ? <p className="text-sm text-[var(--pv-soluk)]">{msg}</p> : null}

      <ConfirmModal
        open={Boolean(rollbackId)}
        title="Geri al"
        message="Bu sürümdeki kayıtlı önceki JSON uygulanacak. Mevcut (kaydedilmemiş) form değişiklikleriniz etkilenmez; canlı ayar hemen güncellenir."
        confirmLabel="Geri al"
        variant="danger"
        busy={busy}
        onClose={() => setRollbackId(null)}
        onConfirm={async () => {
          await doRollback();
        }}
      />

      <ConfirmModal
        open={resetOpen}
        title="Varsayılana sıfırlama"
        message="Seçili tüm kapsamlar fabrika varsayılanına dönecek. Bu işlem geri alınabilir (yeni bir sürüm satırı oluşur) ancak kısa süreli kesinti yaratabilir."
        confirmLabel="Sıfırla"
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
