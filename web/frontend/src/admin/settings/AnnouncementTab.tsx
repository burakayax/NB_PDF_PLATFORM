import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchAdminSettings, putAdminSettingsPatches } from "../../api/admin";
import { AnnouncementCard } from "../../components/common/SystemNotificationBanner";
import { notifyRuntimeRefresh } from "../../lib/runtimeRefreshEvents";
import { AdminField, AdminSection, adminInputClass } from "../mosaic/adminPrimitives";
import { SaveBar, SwitchRow, TabIntro, WarnBox } from "./ui";
import { useUnsavedGuard } from "./unsavedGuard";

/**
 * DUYURU — sitenin üstündeki duyuru şeridi.
 * Kayıt yeri değişmedi: "global.notifications" (aynı alanlar, aynı uç).
 */
export type Announcement = {
  enabled: boolean;
  variant: string;
  messageEn: string;
  messageTr: string;
  linkUrl: string;
  linkLabelEn: string;
  linkLabelTr: string;
};

export const EMPTY_ANNOUNCEMENT: Announcement = {
  enabled: false,
  variant: "info",
  messageEn: "",
  messageTr: "",
  linkUrl: "",
  linkLabelEn: "",
  linkLabelTr: "",
};

export const ANNOUNCEMENT_MAX = 300;

export const ANNOUNCEMENT_STYLES = [
  { value: "info", label: "Bilgi (mavi)", hint: "Genel haber, yeni özellik" },
  { value: "warning", label: "Uyarı (sarı)", hint: "Dikkat edilmesi gereken durum" },
  { value: "error", label: "Önemli sorun (kırmızı)", hint: "Kesinti, arıza" },
  { value: "success", label: "İyi haber (yeşil)", hint: "Sorun giderildi, kampanya başladı" },
] as const;

export function readAnnouncement(raw: unknown): Announcement {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ...EMPTY_ANNOUNCEMENT };
  const o = raw as Record<string, unknown>;
  const s = (k: string) => (typeof o[k] === "string" ? (o[k] as string) : "");
  return {
    enabled: o.enabled === true,
    variant: typeof o.variant === "string" && o.variant ? o.variant : "info",
    messageEn: s("messageEn"),
    messageTr: s("messageTr"),
    linkUrl: s("linkUrl"),
    linkLabelEn: s("linkLabelEn"),
    linkLabelTr: s("linkLabelTr"),
  };
}

/** Hatalı girişi kaydetmeden önce yakalar. Boş = sorun yok. */
export function announcementProblems(a: Announcement): string[] {
  const out: string[] = [];
  const url = a.linkUrl.trim();
  if (url && !/^(https:\/\/|\/(?!\/))/i.test(url)) {
    out.push("Bağlantı adresi https:// ile ya da / ile başlamalı (ör. https://pdfplatform.app/fiyatlar).");
  }
  return out;
}

function same(a: Announcement, b: Announcement): boolean {
  return (Object.keys(EMPTY_ANNOUNCEMENT) as (keyof Announcement)[]).every((k) => a[k] === b[k]);
}

export function AnnouncementTab({ accessToken, isAdmin }: { accessToken: string; isAdmin: boolean }) {
  const [saved, setSaved] = useState<Announcement>({ ...EMPTY_ANNOUNCEMENT });
  const [form, setForm] = useState<Announcement>({ ...EMPTY_ANNOUNCEMENT });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [previewLang, setPreviewLang] = useState<"tr" | "en">("tr");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const all = await fetchAdminSettings(accessToken);
      const a = readAnnouncement(all["global.notifications"]);
      setSaved(a);
      setForm(a);
      setMsg(null);
    } catch {
      setMsg({ tone: "err", text: "Duyuru ayarı okunamadı. Sayfayı yenileyip tekrar deneyin." });
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const dirty = !same(form, saved);
  useUnsavedGuard("announcement", dirty);
  const problems = useMemo(() => announcementProblems(form), [form]);

  const set = <K extends keyof Announcement>(k: K, v: Announcement[K]) => setForm((f) => ({ ...f, [k]: v }));

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const next: Announcement = { ...form, linkUrl: form.linkUrl.trim() };
      await putAdminSettingsPatches(accessToken, { "global.notifications": next });
      setSaved(next);
      setForm(next);
      setMsg({ tone: "ok", text: "Kaydedildi. Duyuru birkaç saniye içinde sitede görünür." });
      notifyRuntimeRefresh();
    } catch (e) {
      setMsg({ tone: "err", text: e instanceof Error ? e.message : "Kaydedilemedi." });
    } finally {
      setBusy(false);
    }
  };

  if (!isAdmin) {
    return <WarnBox>Duyuru şeridini yalnız tam yönetici hesabı değiştirebilir.</WarnBox>;
  }

  const previewMsg = previewLang === "tr" ? form.messageTr : form.messageEn;
  const previewLabel = previewLang === "tr" ? form.linkLabelTr : form.linkLabelEn;
  const missingTr = form.enabled && !form.messageTr.trim();
  const missingEn = form.enabled && !form.messageEn.trim();
  const linkNeedsLabelTr = form.linkUrl.trim() && !form.linkLabelTr.trim();
  const linkNeedsLabelEn = form.linkUrl.trim() && !form.linkLabelEn.trim();

  return (
    <div className="space-y-6">
      <TabIntro title="Duyuru şeridi">
        Sitenin en üstünde, ziyaretçilerin her sayfada gördüğü ince bir duyuru kutusu gösterir (ör. “Yarın 02:00-03:00 arası bakım var”). Yazıyı yazın, aşağıda sitede nasıl görüneceğini görün, kaydedince birkaç saniye içinde yayına girer.
      </TabIntro>

      {loading ? <p className="text-sm text-[var(--pv-soluk)]">Yükleniyor…</p> : null}

      <AdminSection title="Duyuru açık mı?" description="Kapatmak yazıları silmez; istediğiniz an tekrar açabilirsiniz.">
        <ul>
          <SwitchRow
            id="announce-enabled"
            label="Duyuru şeridi"
            on={form.enabled}
            onChange={(v) => set("enabled", v)}
            whenOn="Sitenin üstünde duyuru kutusu görünür. Her ziyaretçi, kendi dilindeki (Türkçe ya da İngilizce) yazıyı görür."
            whenOff="Hiçbir ziyaretçi duyuruyu görmez. Aşağıdaki yazılar saklanır."
            badgeOn="Yayında"
            badgeOff="Yayında değil"
            changed={form.enabled !== saved.enabled}
          />
        </ul>
      </AdminSection>

      <AdminSection title="Yazı ve renk" description="Duyurunun rengi, durumun ciddiyetini anlatır.">
        <AdminField label="Renk" description="Ziyaretçiye ne kadar önemli olduğunu hissettirir.">
          <select value={form.variant} onChange={(e) => set("variant", e.target.value)} className={adminInputClass} aria-label="Duyuru rengi">
            {ANNOUNCEMENT_STYLES.map((s) => (
              <option key={s.value} value={s.value} className="bg-slate-900">
                {s.label} — {s.hint}
              </option>
            ))}
          </select>
        </AdminField>
        <div className="grid gap-5 lg:grid-cols-2">
          <AdminField label="Türkçe yazı" description="Siteyi Türkçe kullanan ziyaretçilerin göreceği duyuru.">
            <textarea
              className={`${adminInputClass} min-h-[84px]`}
              maxLength={ANNOUNCEMENT_MAX}
              value={form.messageTr}
              onChange={(e) => set("messageTr", e.target.value)}
              aria-label="Türkçe duyuru yazısı"
            />
            <span className="mt-0.5 block text-right text-[10.5px] text-[var(--pv-soluk)]">
              {form.messageTr.length}/{ANNOUNCEMENT_MAX}
            </span>
          </AdminField>
          <AdminField label="İngilizce yazı" description="Siteyi İngilizce kullanan ziyaretçilerin göreceği duyuru.">
            <textarea
              className={`${adminInputClass} min-h-[84px]`}
              maxLength={ANNOUNCEMENT_MAX}
              value={form.messageEn}
              onChange={(e) => set("messageEn", e.target.value)}
              aria-label="İngilizce duyuru yazısı"
            />
            <span className="mt-0.5 block text-right text-[10.5px] text-[var(--pv-soluk)]">
              {form.messageEn.length}/{ANNOUNCEMENT_MAX}
            </span>
          </AdminField>
        </div>
        {missingTr ? <WarnBox>Türkçe yazı boş: duyuru açık ama Türkçe kullanan ziyaretçiler hiçbir şey görmez.</WarnBox> : null}
        {missingEn ? <WarnBox>İngilizce yazı boş: duyuru açık ama İngilizce kullanan ziyaretçiler hiçbir şey görmez.</WarnBox> : null}
      </AdminSection>

      <AdminSection title="Düğme (isteğe bağlı)" description="Duyurunun altına bir bağlantı düğmesi ekler (ör. “Ayrıntılar”). Adres boşsa düğme çıkmaz.">
        <AdminField label="Düğmenin gideceği adres" description="https:// ile başlayan tam adres ya da sitenin kendi sayfası (ör. /fiyatlar).">
          <input
            className={adminInputClass}
            value={form.linkUrl}
            onChange={(e) => set("linkUrl", e.target.value)}
            placeholder="https://pdfplatform.app/blog/duyuru"
            aria-label="Düğme adresi"
          />
        </AdminField>
        <div className="grid gap-5 sm:grid-cols-2">
          <AdminField label="Düğme yazısı (Türkçe)" description="Örn. Ayrıntılar">
            <input className={adminInputClass} value={form.linkLabelTr} onChange={(e) => set("linkLabelTr", e.target.value)} aria-label="Düğme yazısı Türkçe" />
          </AdminField>
          <AdminField label="Düğme yazısı (İngilizce)" description="Örn. Learn more">
            <input className={adminInputClass} value={form.linkLabelEn} onChange={(e) => set("linkLabelEn", e.target.value)} aria-label="Düğme yazısı İngilizce" />
          </AdminField>
        </div>
        {linkNeedsLabelTr ? <WarnBox>Türkçe düğme yazısı boş: Türkçe kullanan ziyaretçilerde düğme görünmez.</WarnBox> : null}
        {linkNeedsLabelEn ? <WarnBox>İngilizce düğme yazısı boş: İngilizce kullanan ziyaretçilerde düğme görünmez.</WarnBox> : null}
        {problems.map((p) => (
          <p key={p} className="text-xs font-semibold text-[var(--pv-kirmizi)]" role="alert">
            {p}
          </p>
        ))}
      </AdminSection>

      <AdminSection title="Sitede nasıl görünecek" description="Kaydetmeden önce burada kontrol edin. Gerçek şerit sitenin en üstünde bu şekilde durur.">
        <div className="flex gap-2" role="tablist" aria-label="Önizleme dili">
          {(["tr", "en"] as const).map((l) => (
            <button
              key={l}
              type="button"
              role="tab"
              aria-selected={previewLang === l}
              onClick={() => setPreviewLang(l)}
              className={`rounded-lg border px-3 py-1 text-xs font-semibold ${
                previewLang === l ? "border-[var(--pv-ana)] text-[var(--pv-yazi)]" : "border-[var(--pv-cizgi)] text-[var(--pv-soluk)]"
              }`}
            >
              {l === "tr" ? "Türkçe ziyaretçi" : "İngilizce ziyaretçi"}
            </button>
          ))}
        </div>
        <div data-testid="announcement-preview" className="rounded-xl border border-dashed border-[var(--pv-cizgi)] bg-[var(--pv-fon,#0b1220)] p-4">
          <div className="flex justify-center">
            {previewMsg.trim() ? (
              <AnnouncementCard message={previewMsg} linkUrl={form.linkUrl} linkLabel={previewLabel} variant={form.variant} />
            ) : (
              <p className="py-2 text-xs text-[var(--pv-soluk)]">Bu dil için yazı girilmemiş; ziyaretçi hiçbir şey görmez.</p>
            )}
          </div>
          {!form.enabled ? <p className="mt-3 text-center text-[11px] text-[var(--pv-sari)]">Duyuru şu an kapalı; bu yalnızca önizlemedir, sitede görünmez.</p> : null}
        </div>
      </AdminSection>

      <SaveBar
        dirty={dirty}
        busy={busy}
        onSave={() => void save()}
        onDiscard={() => {
          setForm(saved);
          setMsg(null);
        }}
        message={msg}
        saveLabel="Duyuruyu kaydet"
        disabledReason={problems.length ? "Kırmızı uyarıdaki hatayı düzeltin." : null}
      />
    </div>
  );
}
