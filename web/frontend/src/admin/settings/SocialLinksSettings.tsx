import { useCallback, useEffect, useState } from "react";
import { notifyRuntimeRefresh } from "../../lib/runtimeRefreshEvents";
import { AdminSection, adminInputClass } from "../mosaic/adminPrimitives";
import { plainError, readSiteSettingsFresh, writeSiteSettings } from "./settingsApi";
import { SaveBar, WarnBox } from "./ui";
import { useUnsavedGuard } from "./unsavedGuard";

/**
 * Sitenin altında görünen sosyal medya hesapları (site.settings.socialLinks).
 * Otomatik paylaşım ayarları bununla karıştırılmasın: onlar "Sosyal medya" sayfasındadır.
 */
export function cleanLinks(list: string[]): string[] {
  return list.map((s) => s.trim()).filter(Boolean);
}

export function isHttpUrl(u: string): boolean {
  return /^https?:\/\/[^\s/]+\.[^\s]+$/i.test(u.trim());
}

export function SocialLinksSettings({ accessToken }: { accessToken: string }) {
  const [saved, setSaved] = useState<string[] | null>(null);
  const [list, setList] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const site = await readSiteSettingsFresh(accessToken);
      const l = Array.isArray(site.socialLinks) ? (site.socialLinks as unknown[]).filter((x): x is string => typeof x === "string") : [];
      setSaved(l);
      setList(l);
    } catch {
      setMsg({ tone: "err", text: "Sosyal medya hesapları okunamadı. Sayfayı yenileyin." });
    }
  }, [accessToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const dirty = saved != null && JSON.stringify(cleanLinks(list)) !== JSON.stringify(cleanLinks(saved));
  useUnsavedGuard("social-links", dirty);
  const bad = cleanLinks(list).filter((u) => !isHttpUrl(u));

  const save = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const cleaned = cleanLinks(list);
      const site = await readSiteSettingsFresh(accessToken);
      await writeSiteSettings(accessToken, { ...site, socialLinks: cleaned });
      setSaved(cleaned);
      setList(cleaned);
      setMsg({ tone: "ok", text: "Kaydedildi. Hesaplar sitenin alt kısmında görünür." });
      notifyRuntimeRefresh();
    } catch (e) {
      setMsg({ tone: "err", text: plainError(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <AdminSection
      title="Sitenin altındaki sosyal medya bağlantıları"
      description="Buraya eklediğiniz hesaplar sitenin her sayfasının en altında simge olarak görünür ve arama motorlarına “bu hesaplar bu markaya ait” bilgisi olarak iletilir. (Otomatik paylaşım ayarları burada değil, Sosyal medya sayfasındadır.)"
    >
      {saved == null && !msg ? <p className="text-sm text-[var(--pv-soluk)]">Yükleniyor…</p> : null}
      <div className="space-y-2">
        {saved != null && list.length === 0 ? <p className="text-xs text-[var(--pv-soluk)]">Henüz hesap eklenmedi. “Hesap ekle” ile başlayın.</p> : null}
        {list.map((url, i) => (
          <div key={i} className="flex gap-2">
            <input
              className={adminInputClass}
              value={url}
              placeholder="https://instagram.com/kullaniciadi"
              aria-label={`Sosyal medya adresi ${i + 1}`}
              onChange={(e) => setList((prev) => prev.map((u, idx) => (idx === i ? e.target.value : u)))}
            />
            <button
              type="button"
              onClick={() => setList((prev) => prev.filter((_, idx) => idx !== i))}
              className="shrink-0 rounded-lg border border-[var(--pv-cizgi)] px-3 text-xs font-semibold text-[var(--pv-yazi)] hover:border-[var(--pv-kirmizi)] hover:text-[var(--pv-kirmizi)]"
            >
              Sil
            </button>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={() => setList((prev) => [...prev, ""])}
        className="rounded-lg border border-[var(--pv-cizgi)] px-3 py-1.5 text-xs font-semibold text-[var(--pv-yazi)]"
      >
        + Hesap ekle
      </button>
      {bad.length > 0 ? (
        <WarnBox>Şu adresler https:// ile başlayan tam bir adres değil; kaydedilirse sitede görünmeyebilir: {bad.join(", ")}</WarnBox>
      ) : null}
      <SaveBar
        dirty={dirty}
        busy={busy}
        onSave={() => void save()}
        onDiscard={() => {
          setList(saved ?? []);
          setMsg(null);
        }}
        message={msg}
        saveLabel="Sosyal medya bağlantılarını kaydet"
      />
    </AdminSection>
  );
}
