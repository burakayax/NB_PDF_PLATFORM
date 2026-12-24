import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchAdminControlMeta, putAdminSettingsPatches, type AdminControlMeta } from "../../api/admin";
import { notifyRuntimeRefresh } from "../../lib/runtimeRefreshEvents";
import { adminInputClass, AdminSection } from "../mosaic/adminPrimitives";
import { asRecord, plainError, readFlagsFresh } from "./settingsApi";
import { GoLinkCard, SaveBar, SwitchRow, TabIntro, WarnBox, type GoTab } from "./ui";
import { useUnsavedGuard } from "./unsavedGuard";
import { PaymentSwitches } from "../payments/PaymentSwitches";

/** Sunucudaki sınırla aynı (ai-tool-switch.ts). */
export const AI_NOTE_MAX = 200;

type BoolMap = Record<string, boolean>;

export function boolMap(root: Record<string, unknown>, field: "featureFlags" | "betaFeatures"): BoolMap {
  const o: BoolMap = {};
  for (const [k, v] of Object.entries(asRecord(root[field]))) if (typeof v === "boolean") o[k] = v;
  return o;
}

type Loaded = {
  feature: BoolMap;
  beta: BoolMap;
  aiOpen: BoolMap;
  aiNote: Record<string, string>;
};

export function deriveState(meta: AdminControlMeta, root: Record<string, unknown>): Loaded {
  const fr = boolMap(root, "featureFlags");
  const br = boolMap(root, "betaFeatures");
  const st = asRecord(root.aiToolStates);
  const nt = asRecord(root.aiToolNotes);
  return {
    feature: Object.fromEntries(meta.featureFlagCatalog.map((f) => [f.key, fr[f.key] !== false])),
    beta: Object.fromEntries(meta.betaFlagCatalog.map((f) => [f.key, br[f.key] !== false])),
    aiOpen: Object.fromEntries((meta.aiToolCatalog ?? []).map((t) => [t.id, st[t.id] === "open" ? true : st[t.id] === "closed" ? false : t.defaultOpen])),
    aiNote: Object.fromEntries((meta.aiToolCatalog ?? []).map((t) => [t.id, typeof nt[t.id] === "string" ? (nt[t.id] as string) : ""])),
  };
}

/** Kaydedilecek "global.flags" gövdesini kurar; sayfada gösterilmeyen tüm anahtarlara (fiyat, ödeme...) dokunmaz. */
export function buildFlags(meta: AdminControlMeta, root: Record<string, unknown>, s: Loaded): Record<string, unknown> {
  const ff = { ...boolMap(root, "featureFlags") };
  const bf = { ...boolMap(root, "betaFeatures") };
  for (const f of meta.featureFlagCatalog) ff[f.key] = s.feature[f.key] === true;
  for (const f of meta.betaFlagCatalog) bf[f.key] = s.beta[f.key] === true;
  const next: Record<string, unknown> = { ...root, featureFlags: ff, betaFeatures: bf };
  if (meta.aiToolCatalog?.length) {
    next.aiToolStates = Object.fromEntries(meta.aiToolCatalog.map((t) => [t.id, s.aiOpen[t.id] ? "open" : "closed"]));
    next.aiToolNotes = Object.fromEntries(
      meta.aiToolCatalog.map((t) => [t.id, (s.aiNote[t.id] ?? "").trim().slice(0, AI_NOTE_MAX)] as const).filter(([, v]) => v),
    );
  }
  return next;
}

function sameMap<T>(a: Record<string, T>, b: Record<string, T>): boolean {
  const ks = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of ks) if (a[k] !== b[k]) return false;
  return true;
}

export function SwitchesTab({ accessToken, isAdmin, onGo }: { accessToken: string; isAdmin: boolean; onGo: GoTab }) {
  const [meta, setMeta] = useState<AdminControlMeta | null>(null);
  const [saved, setSaved] = useState<Loaded | null>(null);
  const [cur, setCur] = useState<Loaded | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const m = await fetchAdminControlMeta(accessToken);
      const root = await readFlagsFresh(accessToken);
      const d = deriveState(m, root);
      setMeta(m);
      setSaved(d);
      setCur(d);
      setMsg(null);
    } catch {
      setMsg({ tone: "err", text: "Anahtarlar okunamadı. Sayfayı yenileyip tekrar deneyin." });
    }
  }, [accessToken]);

  useEffect(() => {
    if (isAdmin) void load();
  }, [isAdmin, load]);

  const dirty = useMemo(
    () => Boolean(cur && saved && !(sameMap(cur.feature, saved.feature) && sameMap(cur.beta, saved.beta) && sameMap(cur.aiOpen, saved.aiOpen) && sameMap(cur.aiNote, saved.aiNote))),
    [cur, saved],
  );
  useUnsavedGuard("switches", dirty);

  if (!isAdmin) return <WarnBox>Açıp kapatma anahtarlarını yalnız tam yönetici hesabı değiştirebilir.</WarnBox>;

  const save = async () => {
    if (!meta || !cur) return;
    setBusy(true);
    setMsg(null);
    try {
      // Güncel kaydı yeniden oku: ödeme / fiyat anahtarlarını ve diğer sekmelerin yazdıklarını ezme.
      const root = await readFlagsFresh(accessToken);
      const next = buildFlags(meta, root, cur);
      await putAdminSettingsPatches(accessToken, { "global.flags": next });
      setSaved(cur);
      setMsg({ tone: "ok", text: "Kaydedildi. Değişiklik birkaç saniye içinde sitede geçerli olur." });
      notifyRuntimeRefresh();
    } catch (e) {
      setMsg({ tone: "err", text: plainError(e) });
    } finally {
      setBusy(false);
    }
  };

  const ai = meta?.aiToolCatalog ?? [];
  const legacy = meta ? [...meta.featureFlagCatalog.map((f) => ({ ...f, group: "feature" as const })), ...meta.betaFlagCatalog.map((f) => ({ ...f, group: "beta" as const }))] : [];

  return (
    <div className="space-y-6">
      <TabIntro title="Açıp kapatmalar">
        Burada yapay zekâ destekli araçları tek tek açıp kapatırsınız. Her anahtarın altında, açıkken ve kapalıyken sitede ne olacağı yazıyor; değişiklik, aşağıdaki Kaydet düğmesine basınca geçerli olur.
      </TabIntro>

      <div className="grid gap-3 lg:grid-cols-2">
        <GoLinkCard title="Fiyatları göster / gizle, ödemeleri aç / kapat" text="Fiyat, ödeme, fatura kesme ve yurt dışı ödeme anahtarları satışla ilgili olduğu için Ödemeler ve iade sayfasındadır." action="Ödemeler ve iade" onGo={() => onGo("payments")} />
        <GoLinkCard title="Bir PDF aracını bakım için kapatmak" text="Normal (yapay zekâsız) araçları kapatmak ve masaüstü programı yükseltme mesajı burada değil, kendi sayfasındadır." action="Araç kapatma ve bakım" onGo={() => onGo("TOOLS")} />
        <GoLinkCard title="Bakım modu (siteyi tümden kapatma)" text="Siteyi ziyaretçilere kapatan acil durum anahtarı Site ayarları sayfasındadır." action="Site ayarları" onGo={() => onGo("settings")} />
        <GoLinkCard title="Ziyaretçilerin sıkıştırma hakkını acil durdurma" text="Üyeliksiz ziyaretçi PDF Sıkıştır kullanımını tek tıkla kapatan düğme Haklar ve sınırlar sayfasındadır." action="Haklar ve sınırlar" onGo={() => onGo("settings-limits")} />
      </div>

      <AdminSection title="Geliştirici API'si" description="Sitede hiçbir yerde gösterilmeyen, dışarıdan anahtarla çağrılan API. Kapalıyken adres hiç yanıt vermez. Bu anahtar anında kaydedilir.">
        <PaymentSwitches accessToken={accessToken} keys={["apiDisabled"]} />
      </AdminSection>

      {msg && !meta ? <p className="text-sm font-semibold text-[var(--pv-kirmizi)]">{msg.text}</p> : null}
      {!meta && !msg ? <p className="text-sm text-[var(--pv-soluk)]">Yükleniyor…</p> : null}

      {meta && cur && saved ? (
        <>
          {ai.length > 0 ? (
            <AdminSection
              title="Yapay zekâ araçları"
              description="Sitedeki yapay zekâ destekli araçların her biri ayrı açılıp kapanır. Yöneticiler (siz) kapalı araçları da deneyebilir."
            >
              <ul className="grid gap-3 lg:grid-cols-2">
                {ai.map((t) => {
                  const on = cur.aiOpen[t.id] === true;
                  const changed = cur.aiOpen[t.id] !== saved.aiOpen[t.id] || (cur.aiNote[t.id] ?? "") !== (saved.aiNote[t.id] ?? "");
                  return (
                    <SwitchRow
                      key={t.id}
                      id={`ai-${t.id}`}
                      label={t.label}
                      on={on}
                      changed={changed}
                      onChange={(v) => setCur((c) => (c ? { ...c, aiOpen: { ...c.aiOpen, [t.id]: v } } : c))}
                      whenOn={`${t.description} Kullanıcının ayrıca paketi ve hakkı olması gerekir.`}
                      whenOff="Kullanıcıya “Çok yakında” yazar, araç çalışmaz, kredi düşmez."
                      badgeOn="Herkese açık"
                      badgeOff="Kapalı"
                    >
                      {!on ? (
                        <label className="mt-3 block">
                          <span className="text-[11px] font-semibold text-[var(--pv-yazi)]">Kullanıcıya gösterilecek not (isteğe bağlı)</span>
                          <textarea
                            value={cur.aiNote[t.id] ?? ""}
                            maxLength={AI_NOTE_MAX}
                            rows={2}
                            onChange={(e) => setCur((c) => (c ? { ...c, aiNote: { ...c.aiNote, [t.id]: e.target.value } } : c))}
                            placeholder="Örn. Şirketleşme sürecindeyiz, Kasım'da açılacak. Boş bırakırsanız: “Bu araç şu an kullanıma kapalı. Çok yakında.”"
                            className={`${adminInputClass} mt-1 min-h-[56px] text-xs`}
                          />
                          <span className="mt-0.5 block text-right text-[10.5px] text-[var(--pv-soluk)]">
                            {(cur.aiNote[t.id] ?? "").length}/{AI_NOTE_MAX}
                          </span>
                        </label>
                      ) : null}
                    </SwitchRow>
                  );
                })}
              </ul>
              <WarnBox>“Toplu yapay zekâ işlemi” kendi anahtarına sahip değildir: kullandığı araçlardan biri kapalıysa o işlem de çalışmaz.</WarnBox>
            </AdminSection>
          ) : null}

          {legacy.length > 0 ? (
            <details className="rounded-2xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] p-5">
              <summary className="cursor-pointer text-sm font-bold text-[var(--pv-yazi)]">
                Eski anahtarlar: şu an sitede hiçbir şeyi değiştirmiyor ({legacy.length})
              </summary>
              <div className="mt-3 space-y-3">
                <WarnBox>
                  Bu anahtarlar kayıtlı duruyor ama sitenin kodu bugün bunları okumuyor; açıp kapatmak hiçbir şeyi değiştirmez. Silmedik; ileride kullanılırsa diye burada bırakıldı. Değiştirmenize gerek yok.
                </WarnBox>
                <ul className="grid gap-3 lg:grid-cols-2">
                  {legacy.map((f) => {
                    const m = f.group === "feature" ? cur.feature : cur.beta;
                    const sm = f.group === "feature" ? saved.feature : saved.beta;
                    return (
                      <SwitchRow
                        key={`${f.group}-${f.key}`}
                        id={`legacy-${f.key}`}
                        label={f.label}
                        on={m[f.key] === true}
                        changed={m[f.key] !== sm[f.key]}
                        onChange={(v) => setCur((c) => (c ? { ...c, [f.group]: { ...c[f.group], [f.key]: v } } : c))}
                        whenOn="Şu an sitede görünür bir fark yaratmaz."
                        whenOff="Şu an sitede görünür bir fark yaratmaz."
                        badgeOn="Açık"
                        badgeOff="Kapalı"
                      >
                        <p className="mt-1 text-[11px] text-[var(--pv-soluk)]">{f.description}</p>
                      </SwitchRow>
                    );
                  })}
                </ul>
              </div>
            </details>
          ) : null}

          <SaveBar
            dirty={dirty}
            busy={busy}
            onSave={() => void save()}
            onDiscard={() => {
              setCur(saved);
              setMsg(null);
            }}
            message={msg}
            saveLabel="Anahtarları kaydet"
          />
        </>
      ) : null}
    </div>
  );
}
