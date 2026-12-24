import { useCallback, useEffect, useState } from "react";
import { CreditCard, FileText, Globe2, Loader2, Plug, Tag, Ticket } from "lucide-react";

import { fetchAdminCardListStatus, fetchAdminSettings, putAdminSettingsPatches, type AdminCardListStatus } from "../../api/admin";
import { notifyRuntimeRefresh } from "../../lib/runtimeRefreshEvents";
import { Pill } from "../shell/ui";
import { ConfirmDialog, type ConfirmTone } from "./ConfirmDialog";

/**
 * Ödemeler ve iade sekmesinin üstündeki ana anahtarlar (global.flags.featureFlags).
 * Hepsi "durdur" anlamlıdır: anahtar yoksa ya da true ise DURDURULMUŞ; yalnız açıkça false → çalışır.
 * DURDURMAK anında kaydedilir (acil durumda hızlı olsun); AÇMAK ise ortada açılan ikinci onay penceresinden geçer.
 * Kayıt sırasında diğer bayraklar (yapay zekâ durumları vb.) ezilmez.
 */
const SWITCHES = [
  {
    key: "paymentsDisabled",
    shortLabel: "Ödeme alma",
    title: "Ödemeler",
    onText: "KAPALI — kullanıcılar ödeme yapamaz (siz admin olarak deneyebilirsiniz)",
    offText: "AÇIK — kullanıcılar ödeme yapabilir",
    openLabel: "Ödemeleri aç",
    closeLabel: "Ödemeleri kapat",
    Icon: CreditCard,
    confirm: {
      tone: "danger" as ConfirmTone,
      title: "Ödemeler açılsın mı?",
      confirmLabel: "Evet, ödemeleri aç",
      points: [
        "Açtığınız anda kullanıcılar GERÇEK para ödeyebilir.",
        "Fatura kesme durdurulmuşsa alınan ödemeler faturasız kalır.",
        "Önce e-imza, BirFatura ve iade akışının hazır olduğundan emin olun.",
      ],
    },
  },
  {
    key: "pricesHidden",
    shortLabel: "Fiyat gösterme",
    title: "Fiyatlar (sitede)",
    onText: "GİZLİ — fiyat yerine “Yakında” yazar (ödeme alınamaz)",
    offText: "GÖRÜNÜR — fiyatlar herkese gösterilir",
    openLabel: "Fiyatları göster",
    closeLabel: "Fiyatları gizle",
    Icon: Tag,
    confirm: {
      tone: "warning" as ConfirmTone,
      title: "Fiyatlar sitede gösterilsin mi?",
      confirmLabel: "Evet, fiyatları göster",
      points: [
        "Fiyat sayfası, kredi paketleri ve ek koltuk ekranlarında rakamlar herkese görünür.",
        "Ödemeler ayrı bir anahtardır: fiyatlar görünse de 'Ödemeler' kapalıysa kimse ödeme yapamaz.",
        "PayTR incelemesi için fiyatların görünür olması gerekir.",
      ],
    },
  },
  {
    key: "invoicingPaused",
    shortLabel: "Fatura kesme",
    title: "Fatura kesme",
    onText: "DURDURULDU — fatura, iade faturası ve fatura e-postası oluşmaz",
    offText: "AÇIK — ödeme sonrası fatura kesilir",
    openLabel: "Fatura kesmeyi aç",
    closeLabel: "Fatura kesmeyi durdur",
    Icon: FileText,
    confirm: {
      tone: "warning" as ConfirmTone,
      title: "Fatura kesme açılsın mı?",
      confirmLabel: "Evet, fatura kesmeyi aç",
      points: [
        "Bundan sonraki ödemeler için fatura planlanır; ödemeden yaklaşık 6,5 gün sonra GİB'e iletilir.",
        "Kesilen e-fatura / e-arşiv geri alınamaz; yanlış belge için iptal ya da iade süreci gerekir.",
        "BirFatura bilgilerinin ve test faturasının doğru olduğundan emin olun.",
      ],
    },
  },
  {
    key: "exportExemptionDisabled",
    shortLabel: "Yurt dışı KDV istisnası",
    title: "Yurt dışı KDV istisnası",
    onText: "KAPALI — yurt dışı adresli müşteriye de KDV'li fatura kesilir",
    offText: "AÇIK — yurt dışı müşteriye KDV %0 (ihracat istisnası) uygulanır",
    openLabel: "İstisnayı aç",
    closeLabel: "İstisnayı kapat",
    Icon: Globe2,
    confirm: {
      tone: "danger" as ConfirmTone,
      title: "Yurt dışı KDV istisnası açılsın mı?",
      confirmLabel: "Evet, istisnayı aç",
      points: [
        "Yabancı adresli VE yabancı kartlı müşteriye KDV %0 (ihracat istisnası) uygulanır.",
        "Kart ülkesi belirlenemeyen ve Türk kartlı müşteriler KDV'li kalır.",
        "Muhasebeci onayı, BIN listesi doğrulaması ve BirFatura istisna testi bitmeden açmayın.",
      ],
    },
  },
  {
    key: "foreignPaymentsDisabled",
    shortLabel: "Yurt dışı ödeme",
    title: "Yurt dışı (dolar) ödemesi",
    onText: "KAPALI — yurt dışı adresli müşteri ödeme yapamaz; ödeme ekranında bilgi mesajı görür (Türkiye'den TL ödemesi etkilenmez)",
    offText: "AÇIK — yurt dışı adresli müşteri dolarla ödeyebilir",
    openLabel: "Yurt dışı ödemeyi aç",
    closeLabel: "Yurt dışı ödemeyi kapat",
    Icon: Globe2,
    confirm: {
      tone: "danger" as ConfirmTone,
      title: "Yurt dışı ödemesi açılsın mı?",
      confirmLabel: "Evet, yurt dışı ödemeyi aç",
      points: [
        "Yabancı adresli müşteriler dolarla GERÇEK para ödeyebilir.",
        "PayTR'den yabancı kart ve USD izni yazılı olarak gelmeden açmayın.",
        "Yurt dışı KDV istisnası ayrı bir anahtardır; muhasebeci onayı olmadan onu da açmayın.",
      ],
    },
  },
  {
    key: "shortPassDisabled",
    shortLabel: "7 Günlük Geçiş",
    title: "7 Günlük Geçiş (Plus)",
    onText: "KAPALI — sitede satılmaz (siz admin olarak deneyebilirsiniz)",
    offText: "AÇIK — Ücretsiz/Plus hesaplar tek seferlik 7 günlük Plus alabilir (yenilenmez, iade edilmez)",
    openLabel: "Geçişi aç",
    closeLabel: "Geçişi kapat",
    Icon: Ticket,
    confirm: {
      tone: "warning" as ConfirmTone,
      title: "7 Günlük Geçiş satışa açılsın mı?",
      confirmLabel: "Evet, geçişi aç",
      points: [
        "Fiyat ve süre koddadır (7 gün); ödeme ekranında müşteri 'iade edilmez, yenilenmez' onayını işaretlemeden satın alamaz.",
        "Yalnız Ücretsiz plandaki ya da Plus paketi olan hesaplar alabilir; Başlangıç, Pro ve İşletme sahipleri engellenir.",
        "Ödemeler ayrı bir anahtardır: 'Ödemeler' kapalıysa geçiş de satılmaz.",
      ],
    },
  },
  {
    key: "apiDisabled",
    shortLabel: "Geliştirici API",
    title: "Geliştirici API'si",
    onText: "KAPALI — API adresi yanıt vermez, yeni anahtar üretilemez (kod silinmedi, kenarda bekliyor)",
    offText: "AÇIK — anahtar sahipleri API'ye çağrı yapabilir (hakları düşer)",
    openLabel: "API'yi aç",
    closeLabel: "API'yi kapat",
    Icon: Plug,
    confirm: {
      tone: "danger" as ConfirmTone,
      title: "Geliştirici API'si açılsın mı?",
      confirmLabel: "Evet, API'yi aç",
      points: [
        "Açtığınız anda eski ve yeni anahtar sahipleri dışarıdan çağrı yapabilir; yapay zekâ hakları ve maliyet düşer.",
        "Herkese açık bir adres olur; saldırganlar için hedef yüzeyi büyür.",
        "Bağımsız bir güvenlik denetimi yapılmadan ve sitedeki API metinleri geri getirilmeden açmayın.",
      ],
    },
  },
] as const;

type FlagKey = (typeof SWITCHES)[number]["key"];

function readFeatureFlags(root: unknown): Record<string, unknown> {
  if (root && typeof root === "object" && !Array.isArray(root)) {
    const ff = (root as Record<string, unknown>).featureFlags;
    if (ff && typeof ff === "object" && !Array.isArray(ff)) return { ...(ff as Record<string, unknown>) };
  }
  return {};
}

/** Ödemeler sekmesinde gösterilmeyen (başka sekmede kendi yeri olan) anahtarlar. */
const NOT_IN_PAYMENTS: readonly FlagKey[] = ["apiDisabled"];

export function PaymentSwitches({ accessToken, collapsible = false, keys }: { accessToken: string; collapsible?: boolean; keys?: readonly FlagKey[] }) {
  const visible = SWITCHES.filter((s) => (keys ? keys.includes(s.key) : !NOT_IN_PAYMENTS.includes(s.key)));
  const [open, setOpen] = useState(!collapsible);
  const [stopped, setStopped] = useState<Record<FlagKey, boolean> | null>(null);
  const [busyKey, setBusyKey] = useState<FlagKey | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [binStatus, setBinStatus] = useState<AdminCardListStatus | null>(null);
  const [pending, setPending] = useState<FlagKey | null>(null);

  useEffect(() => {
    if (keys) return;
    let alive = true;
    void fetchAdminCardListStatus(accessToken)
      .then((r) => {
        if (alive) setBinStatus(r);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [accessToken, keys]);

  const load = useCallback(async () => {
    try {
      const all = await fetchAdminSettings(accessToken);
      const ff = readFeatureFlags(all["global.flags"]);
      setStopped({
        paymentsDisabled: ff.paymentsDisabled !== false,
        pricesHidden: ff.pricesHidden !== false,
        invoicingPaused: ff.invoicingPaused !== false,
        exportExemptionDisabled: ff.exportExemptionDisabled !== false,
        foreignPaymentsDisabled: ff.foreignPaymentsDisabled !== false,
        shortPassDisabled: ff.shortPassDisabled !== false,
        apiDisabled: ff.apiDisabled !== false,
      });
      setErr(null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Anahtarlar okunamadı.");
    }
  }, [accessToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggle = async (key: FlagKey, nextStopped: boolean) => {
    setBusyKey(key);
    setErr(null);
    try {
      // Güncel ayarı yeniden oku: başka bayrakları ezmeden yalnız bu anahtarı yaz.
      const all = await fetchAdminSettings(accessToken);
      const fr = all["global.flags"];
      const root = fr && typeof fr === "object" && !Array.isArray(fr) ? { ...(fr as Record<string, unknown>) } : {};
      const ff = readFeatureFlags(root);
      ff[key] = nextStopped;
      await putAdminSettingsPatches(accessToken, { "global.flags": { ...root, featureFlags: ff } });
      setStopped((prev) => (prev ? { ...prev, [key]: nextStopped } : prev));
      notifyRuntimeRefresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Kaydedilemedi.");
    } finally {
      setBusyKey(null);
    }
  };

  const pendingDef = SWITCHES.find((x) => x.key === pending) ?? null;

  return (
    <section className="rounded-2xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)]" aria-label={keys ? "Anahtarlar" : "Ödeme anahtarları"}>
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--pv-cizgi)] px-4 py-3">
        {visible.map((s) => {
          const isStopped = stopped ? stopped[s.key] : null;
          return (
            <Pill key={s.key} tone={isStopped === null ? "gray" : isStopped ? "gray" : "green"}>
              {s.shortLabel} {isStopped === null ? "…" : isStopped ? "kapalı" : "açık"}
            </Pill>
          );
        })}
        {collapsible ? (
          <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="ml-auto text-sm font-semibold text-[var(--pv-ana)] hover:underline">
            {open ? "Gizle" : "Ayarları değiştir"}
          </button>
        ) : null}
      </div>
      <div className={`grid md:grid-cols-2 ${open ? "" : "hidden"}`}>
        {visible.map((s) => {
          const isStopped = stopped ? stopped[s.key] : null;
          const busy = busyKey === s.key;
          const live = isStopped === false;
          const Icon = s.Icon;
          return (
            <div key={s.key} className="flex items-center gap-3 border-b border-[var(--pv-cizgi)] px-4 py-3 last:border-b-0 md:[&:nth-child(odd)]:border-r">
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] ${live ? "bg-[var(--pv-yesil-z)] text-[var(--pv-yesil)]" : "bg-[var(--pv-yuzey2)] text-[var(--pv-soluk)]"}`}>
                <Icon className="h-5 w-5" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-[var(--pv-yazi)]">{s.title}</p>
                <p className="text-xs leading-snug text-[var(--pv-soluk)]">{isStopped === null ? "Yükleniyor…" : isStopped ? s.onText : s.offText}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={live}
                data-testid={`switch-${s.key}`}
                disabled={isStopped === null || busy}
                onClick={() => (isStopped ? setPending(s.key) : void toggle(s.key, true))}
                className="flex shrink-0 flex-col items-center gap-1 rounded-lg px-1 py-1 text-center transition disabled:opacity-50"
              >
                <span aria-hidden className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${live ? "bg-[var(--pv-yesil)]" : "bg-[var(--pv-soluk)]/50"}`}>
                  <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${live ? "left-[22px]" : "left-0.5"}`} />
                </span>
                <span className="inline-flex max-w-[110px] items-center gap-1 text-[11px] font-semibold leading-tight text-[var(--pv-yazi)]">
                  {busy && <Loader2 className="h-3 w-3 animate-spin" />}
                  {isStopped ? s.openLabel : s.closeLabel}
                </span>
              </button>
            </div>
          );
        })}
      </div>
      {err && <p className="px-4 py-2 text-sm text-[var(--pv-kirmizi)]">{err}</p>}
      {!keys && binStatus && (
        <p className={`border-t border-[var(--pv-cizgi)] px-4 py-3 text-xs leading-snug ${binStatus.stale ? "text-[var(--pv-sari)]" : "text-[var(--pv-soluk)]"}`} data-testid="bin-status">
          Kart (BIN) listesi: {binStatus.entries.toLocaleString("tr-TR")} kayıt
          {binStatus.generatedAt ? ` · ${binStatus.ageDays ?? "?"} gün önce güncellendi` : " · hiç güncellenmedi"}
          {` · son 30 günde kart ülkesi kaydı alınan ${binStatus.total30d} ödemenin ${binStatus.unknown30d}’i belirlenemedi`}
          {binStatus.stale ? " — LİSTE BOŞ YA DA ESKİ: yurt dışı istisnası açılmadan önce güncelleyin (aylık otomatik güncelleme önerisi GitHub’da açılır)." : "."}
        </p>
      )}
      {pendingDef && (
        <ConfirmDialog
          tone={pendingDef.confirm.tone}
          title={pendingDef.confirm.title}
          points={[...pendingDef.confirm.points]}
          confirmLabel={pendingDef.confirm.confirmLabel}
          busy={busyKey === pendingDef.key}
          onCancel={() => setPending(null)}
          onConfirm={() => {
            const k = pendingDef.key;
            void toggle(k, false).finally(() => setPending(null));
          }}
        />
      )}
    </section>
  );
}
