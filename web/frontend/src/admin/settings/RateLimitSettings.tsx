import { useCallback, useEffect, useState } from "react";
import { AdminField, AdminSection, adminInputClass } from "../mosaic/adminPrimitives";
import { asRecord, plainError, readSiteSettingsFresh, writeSiteSettings } from "./settingsApi";
import { notifyRuntimeRefresh } from "../../lib/runtimeRefreshEvents";
import { SaveBar, WarnBox } from "./ui";
import { useUnsavedGuard } from "./unsavedGuard";

/**
 * HIZ SINIRI — "bir kişi dakikada en fazla kaç işlem yapabilsin".
 * Kayıt yeri değişmedi: site.settings içindeki apiSecurity (defaultPerMinute, abuseThreshold, abuseBlockMinutes).
 */
export type RateForm = { perMinute: string; threshold: string; blockMinutes: string };

const MAX = 100_000; // sunucudaki üst sınırla aynı

export function readRate(site: Record<string, unknown>): RateForm {
  const a = asRecord(site.apiSecurity);
  const n = (v: unknown, d: number) => String(typeof v === "number" && Number.isFinite(v) && v >= 1 ? Math.floor(v) : d);
  return {
    perMinute: n(a.defaultPerMinute, 60),
    threshold: n(a.abuseThreshold, 5),
    blockMinutes: n(a.abuseBlockMinutes, 60),
  };
}

/** Geçerli tam sayı (1..100000) ise sayıyı, değilse null döner. */
export function parseWhole(v: string): number | null {
  if (!/^\d+$/.test(v.trim())) return null;
  const n = Number(v.trim());
  return n >= 1 && n <= MAX ? n : null;
}

export function RateLimitSettings({ accessToken }: { accessToken: string }) {
  const [saved, setSaved] = useState<RateForm | null>(null);
  const [form, setForm] = useState<RateForm | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const r = readRate(await readSiteSettingsFresh(accessToken));
      setSaved(r);
      setForm(r);
    } catch {
      setMsg({ tone: "err", text: "Hız sınırı ayarı okunamadı. Sayfayı yenileyin." });
    }
  }, [accessToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const dirty = Boolean(form && saved && (form.perMinute !== saved.perMinute || form.threshold !== saved.threshold || form.blockMinutes !== saved.blockMinutes));
  useUnsavedGuard("rate-limit", dirty);

  if (!form || !saved) {
    return (
      <AdminSection title="Dakikada en fazla kaç işlem?" description="Sitenin aşırı yüklenmesini ve kötüye kullanımı önler.">
        <p className="text-sm text-[var(--pv-soluk)]">{msg ? msg.text : "Yükleniyor…"}</p>
      </AdminSection>
    );
  }

  const perMinute = parseWhole(form.perMinute);
  const threshold = parseWhole(form.threshold);
  const blockMinutes = parseWhole(form.blockMinutes);
  const invalid = perMinute == null || threshold == null || blockMinutes == null;
  const set = (k: keyof RateForm) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => (f ? { ...f, [k]: e.target.value } : f));

  const save = async () => {
    if (perMinute == null || threshold == null || blockMinutes == null) return;
    setBusy(true);
    setMsg(null);
    try {
      // Güncel kaydı yeniden oku: başka alanlara (tema, dil, sosyal medya...) dokunma.
      const site = await readSiteSettingsFresh(accessToken);
      const next = { ...site, apiSecurity: { ...asRecord(site.apiSecurity), defaultPerMinute: perMinute, abuseThreshold: threshold, abuseBlockMinutes: blockMinutes } };
      await writeSiteSettings(accessToken, next);
      const r = readRate(next);
      setSaved(r);
      setForm(r);
      setMsg({ tone: "ok", text: "Kaydedildi. Yeni sınır birkaç saniye içinde geçerli olur." });
      notifyRuntimeRefresh();
    } catch (e) {
      setMsg({ tone: "err", text: plainError(e) });
    } finally {
      setBusy(false);
    }
  };

  const bad = (v: number | null, raw: string) => (v == null && raw !== "" ? "border-[var(--pv-kirmizi)]" : "");

  return (
    <AdminSection
      title="Dakikada en fazla kaç işlem?"
      description="Aşırı yüklenmeyi ve kötü niyetli denemeleri önler. Çoğu zaman değiştirmeniz gerekmez; normal kullanıcı bu sınıra hiç takılmaz."
    >
      <div className="grid gap-5 lg:grid-cols-3">
        <AdminField
          label="Bir kişi dakikada en fazla kaç işlem yapabilsin?"
          description="PDF işlemleri gibi çoğu istek için. Kişi = üye ise hesabı, üye değilse internet bağlantısı. Giriş, ödeme ve sayfa bilgisi okuma için ayrı, sabit sınırlar vardır."
          hint="Şu anki önerilen değer 60."
        >
          <input
            inputMode="numeric"
            className={`${adminInputClass} ${bad(perMinute, form.perMinute)}`}
            value={form.perMinute}
            onChange={set("perMinute")}
            aria-label="Dakikada en fazla işlem sayısı"
          />
        </AdminField>
        <AdminField
          label="Sınırı kaç kez aşan geçici olarak engellensin?"
          description="Bir saat içinde sınırı bu kadar kez aşan kişi bir süre siteyi kullanamaz."
          hint="Önerilen değer 5."
        >
          <input
            inputMode="numeric"
            className={`${adminInputClass} ${bad(threshold, form.threshold)}`}
            value={form.threshold}
            onChange={set("threshold")}
            aria-label="Engellenmeden önce izin verilen aşım sayısı"
          />
        </AdminField>
        <AdminField
          label="Engellenen kişi kaç dakika beklesin?"
          description="Engel bu süre sonunda kendiliğinden kalkar. Bu sürede o kişi “çok fazla istek” uyarısı görür."
          hint="Önerilen değer 60 dakika."
        >
          <input
            inputMode="numeric"
            className={`${adminInputClass} ${bad(blockMinutes, form.blockMinutes)}`}
            value={form.blockMinutes}
            onChange={set("blockMinutes")}
            aria-label="Engel süresi (dakika)"
          />
        </AdminField>
      </div>
      {invalid ? (
        <p className="text-xs font-semibold text-[var(--pv-kirmizi)]" role="alert">
          Üç kutuya da 1 ile {MAX.toLocaleString("tr-TR")} arasında, tam bir sayı yazın (harf, virgül ya da boşluk olmasın).
        </p>
      ) : null}
      {perMinute != null && perMinute < 20 ? (
        <WarnBox>Dakikada {perMinute} işlem çok düşük: normal kullanıcılar bile sık sık “bekleyin” uyarısı alabilir. Emin değilseniz 60 bırakın.</WarnBox>
      ) : null}
      {blockMinutes != null && blockMinutes > 1440 ? (
        <WarnBox>Engel süresi bir günden uzun. Yanlışlıkla engellenen gerçek bir müşteri günlerce siteyi kullanamaz.</WarnBox>
      ) : null}
      <SaveBar
        dirty={dirty}
        busy={busy}
        onSave={() => void save()}
        onDiscard={() => {
          setForm(saved);
          setMsg(null);
        }}
        message={msg}
        saveLabel="Sınırları kaydet"
        disabledReason={invalid ? "Kutulardaki hatayı düzeltin." : null}
      />
    </AdminSection>
  );
}
