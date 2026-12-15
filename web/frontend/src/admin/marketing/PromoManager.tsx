import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, MousePointerClick, Save, Sparkles } from "lucide-react";
import { fetchAdminPromo, saveAdminPromo, type PromoConfig } from "../../api/admin";
import { PromoCard } from "../../components/landing/PromoStrip";
import { describeTarget, isKnownTarget, toolTargetOptions } from "../../lib/linkTargets";
import { TOOLS } from "../../lib/toolCatalog";
import { adminInputClass } from "../mosaic/adminPrimitives";
import { TargetPicker } from "../mosaic/TargetPicker";

/**
 * VİTRİN DUYURUSU — ana sayfanın üstünde görünen "Yeni araç / duyuru" kartı ve düğmesi.
 * Yeni araç tanıtırken: araç seçin → alanlar kendiliğinden dolar → düğmenin gideceği yeri onaylayın → Kaydet.
 * Düğmenin hedefi araç/sayfa listesinden seçilir; araç listesi araç kayıtlarından otomatik gelir (yeni araç eklenince listeye düşer).
 */

const EMPTY: PromoConfig = {
  enabled: false,
  badgeTr: "Yeni",
  badgeEn: "New",
  titleTr: "",
  titleEn: "",
  textTr: "",
  textEn: "",
  buttonTr: "Hemen dene",
  buttonEn: "Try it now",
  target: "",
};

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block text-[12px] font-semibold text-[var(--pv-yazi)]">
      {label}
      {hint ? <span className="ml-1 font-normal text-[var(--pv-soluk)]">{hint}</span> : null}
      <div className="mt-1">{children}</div>
    </label>
  );
}

export function PromoManager({ accessToken }: { accessToken: string }) {
  const [saved, setSaved] = useState<PromoConfig | null>(null);
  const [draft, setDraft] = useState<PromoConfig>(EMPTY);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [previewLang, setPreviewLang] = useState<"tr" | "en">("tr");

  useEffect(() => {
    fetchAdminPromo(accessToken)
      .then((p) => {
        setSaved(p);
        setDraft(p);
      })
      .catch((e: Error) => setLoadErr(e.message || "Yüklenemedi."));
  }, [accessToken]);

  const set = (patch: Partial<PromoConfig>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setOk(false);
  };
  const dirty = saved !== null && JSON.stringify(saved) !== JSON.stringify(draft);
  const toolOptions = useMemo(() => toolTargetOptions(), []);

  const prefillFromTool = (value: string) => {
    if (!value) return;
    const tool = TOOLS.find((t) => `tool:${t.id}` === value);
    if (!tool) return;
    set({
      enabled: true,
      titleTr: `Yeni: ${tool.tr.name}`,
      titleEn: `New: ${tool.en.name}`,
      textTr: tool.tr.desc,
      textEn: tool.en.desc,
      buttonTr: "Hemen dene",
      buttonEn: "Try it now",
      badgeTr: "Yeni",
      badgeEn: "New",
      target: value,
    });
  };

  const problem =
    draft.enabled && draft.titleTr.trim() === ""
      ? "Duyuruyu açmak için bir başlık yazın."
      : draft.enabled && draft.target === ""
        ? "Duyuruyu açmak için düğmenin gideceği yeri seçin."
        : draft.target && !isKnownTarget(draft.target)
          ? "Seçili hedef artık yok (araç kaldırılmış olabilir). Yeniden seçin."
          : null;

  const save = () => {
    setBusy(true);
    setErr(null);
    setOk(false);
    saveAdminPromo(accessToken, draft)
      .then((p) => {
        setSaved(p);
        setDraft(p);
        setOk(true);
      })
      .catch((e: Error) => setErr(e.message))
      .finally(() => setBusy(false));
  };

  if (loadErr) return <p className="text-[13px] text-[var(--pv-kirmizi)]">{loadErr}</p>;
  if (!saved) return <Loader2 className="h-5 w-5 animate-spin text-[var(--pv-soluk)]" aria-hidden />;

  const previewable = draft.titleTr.trim() !== "" && draft.target !== "" && isKnownTarget(draft.target);

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(340px,480px)]">
      <div className="min-w-0 space-y-5">
        <ol className="grid gap-2 sm:grid-cols-3" aria-label="Nasıl kullanılır">
          {[
            ["1", "Aracı seçin", "Yeni bir araç tanıtıyorsanız aşağıdan seçin; başlık ve yazılar kendiliğinden dolar. Başka bir duyuruysa kendiniz yazın."],
            ["2", "Düğme nereye gitsin?", "“Gideceği yer” listesinden bir araç ya da site sayfası (fiyatlar, üye ol, blog…) seçin."],
            ["3", "Kaydedin", "Sağdaki kutu ana sayfada nasıl duracağını gösterir. “Ana sayfada göster” açıkken kaydedince site kısa sürede güncellenir."],
          ].map(([n, t, d]) => (
            <li key={n} className="rounded-xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] p-3 text-[12.5px] text-[var(--pv-yazi)]">
              <p className="flex items-center gap-2 font-bold">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--pv-ana-z)] text-[11px] text-[var(--pv-ana)]">{n}</span>
                {t}
              </p>
              <p className="mt-1 text-[11.5px] leading-snug text-[var(--pv-soluk)]">{d}</p>
            </li>
          ))}
        </ol>

        <section className="rounded-2xl border border-[var(--pv-ana)]/50 bg-[var(--pv-yuzey)] p-4 sm:p-5">
          <h3 className="flex items-center gap-2 text-[14px] font-bold text-[var(--pv-yazi)]">
            <Sparkles className="h-4 w-4 text-[var(--pv-ana)]" aria-hidden /> Yeni araç tanıtıyorum
          </h3>
          <p className="mt-0.5 text-[12px] text-[var(--pv-soluk)]">Aracı seçin; başlık, kısa yazı, düğme ve gideceği yer hazır dolar. Sonra isterseniz değiştirirsiniz.</p>
          <select
            aria-label="Tanıtılacak araç"
            value=""
            onChange={(e) => prefillFromTool(e.target.value)}
            className="mt-3 w-full rounded-xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] px-3 py-2.5 text-[13px] text-[var(--pv-yazi)] [color-scheme:dark] focus:border-[var(--pv-ana)] focus:outline-none"
          >
            <option value="">Araç seçin…</option>
            {toolOptions.map((o) => (
              <option key={o.value} value={o.value} className="bg-slate-900">
                {o.label}
              </option>
            ))}
          </select>
        </section>

        <section className="space-y-4 rounded-2xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] p-4 sm:p-5">
          <label className="flex items-start gap-3 rounded-xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] p-3">
            <input type="checkbox" checked={draft.enabled} onChange={(e) => set({ enabled: e.target.checked })} className="mt-0.5 h-4 w-4 accent-cyan-500" />
            <span>
              <span className="block text-[13.5px] font-bold text-[var(--pv-yazi)]">Ana sayfada göster</span>
              <span className="block text-[12px] text-[var(--pv-soluk)]">Kapalıyken ziyaretçi hiçbir şey görmez; yazdıklarınız saklanır.</span>
            </span>
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Başlık (Türkçe)">
              <input className={adminInputClass} maxLength={80} value={draft.titleTr} onChange={(e) => set({ titleTr: e.target.value })} placeholder="Örn. Yeni: Video Sıkıştırma" />
            </Field>
            <Field label="Title (English)" hint="boşsa Türkçe görünür">
              <input className={adminInputClass} maxLength={80} value={draft.titleEn} onChange={(e) => set({ titleEn: e.target.value })} />
            </Field>
            <Field label="Kısa yazı (Türkçe)">
              <textarea className={`${adminInputClass} min-h-[72px]`} maxLength={220} value={draft.textTr} onChange={(e) => set({ textTr: e.target.value })} placeholder="Tek cümle: ne işe yarıyor?" />
            </Field>
            <Field label="Short text (English)">
              <textarea className={`${adminInputClass} min-h-[72px]`} maxLength={220} value={draft.textEn} onChange={(e) => set({ textEn: e.target.value })} />
            </Field>
            <Field label="Düğme yazısı (Türkçe)">
              <input className={adminInputClass} maxLength={32} value={draft.buttonTr} onChange={(e) => set({ buttonTr: e.target.value })} />
            </Field>
            <Field label="Button (English)">
              <input className={adminInputClass} maxLength={32} value={draft.buttonEn} onChange={(e) => set({ buttonEn: e.target.value })} />
            </Field>
            <Field label="Rozet (Türkçe)" hint="başlığın yanındaki küçük etiket">
              <input className={adminInputClass} maxLength={24} value={draft.badgeTr} onChange={(e) => set({ badgeTr: e.target.value })} />
            </Field>
            <Field label="Badge (English)">
              <input className={adminInputClass} maxLength={24} value={draft.badgeEn} onChange={(e) => set({ badgeEn: e.target.value })} />
            </Field>
          </div>

          <div className="text-[12px] font-semibold text-[var(--pv-yazi)]">
            <span className="flex items-center gap-1.5">
              <MousePointerClick className="h-3.5 w-3.5 text-[var(--pv-ana)]" aria-hidden /> Düğmeye basınca nereye gitsin?
            </span>
            <p className="mt-0.5 font-normal text-[var(--pv-soluk)]">Araç, fiyatlar, üye ol / giriş, blog gibi bir yer seçin ya da listede yoksa özel adres yazın.</p>
            <div className="mt-1.5">
              <TargetPicker value={draft.target} onChange={(v) => set({ target: v })} />
            </div>
          </div>
        </section>

        {problem ? (
          <p className="flex items-start gap-2 rounded-xl border border-[var(--pv-sari-c)] bg-[var(--pv-sari-z)] px-3.5 py-2.5 text-[13px] text-[var(--pv-sari)]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {problem}
          </p>
        ) : null}
        {err ? <p className="rounded-xl border border-[var(--pv-kirmizi)] bg-[var(--pv-kirmizi-z)] px-3.5 py-2.5 text-[13px] text-[var(--pv-kirmizi)]">{err}</p> : null}
        {ok ? (
          <p role="status" className="flex items-center gap-2 rounded-xl border border-[var(--pv-yesil)]/40 bg-[var(--pv-yesil-z)] px-3.5 py-2.5 text-[13px] text-[var(--pv-yesil)]">
            <CheckCircle2 className="h-4 w-4" aria-hidden /> Kaydedildi. {draft.enabled ? "Duyuru ana sayfada yayında (kısa bir gecikme olabilir)." : "Duyuru kapalı; ziyaretçi görmüyor."}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={busy || !dirty || (draft.enabled && problem !== null)}
            onClick={save}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--pv-dugme)] px-5 py-2.5 text-[13.5px] font-bold text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Save className="h-4 w-4" aria-hidden />} Kaydet
          </button>
          {dirty ? <span className="text-[12px] text-[var(--pv-sari)]">Kaydedilmemiş değişiklik var.</span> : null}
          {dirty ? (
            <button type="button" onClick={() => setDraft(saved)} className="text-[12px] font-semibold text-[var(--pv-soluk)] hover:text-[var(--pv-yazi)]">
              Değişiklikleri at
            </button>
          ) : null}
        </div>
      </div>

      {/* Canlı önizleme: sitedeki kartın kendisi */}
      <aside className="min-w-0 xl:sticky xl:top-4" aria-label="Ana sayfa önizlemesi">
        <div className="rounded-2xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] p-3 sm:p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <p className="text-[13px] font-bold text-[var(--pv-yazi)]">Ana sayfada böyle görünür</p>
            <div className="inline-flex overflow-hidden rounded-lg border border-[var(--pv-cizgi)]" role="group" aria-label="Dil">
              {(["tr", "en"] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => setPreviewLang(l)}
                  aria-pressed={previewLang === l}
                  className={`px-3 py-1 text-[12px] font-bold ${previewLang === l ? "bg-[var(--pv-ana-z)] text-[var(--pv-ana)]" : "text-[var(--pv-soluk)]"}`}
                >
                  {l.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
          <div className="overflow-hidden rounded-xl bg-[#0a0f1e] px-3 pb-5 pt-1 sm:px-4" onClickCapture={(e) => (e.target as HTMLElement).closest("a") && e.preventDefault()}>
            {previewable ? (
              <PromoCard promo={draft} language={previewLang} />
            ) : (
              <p className="mt-6 rounded-xl border border-dashed border-white/15 px-4 py-8 text-center text-[12.5px] text-slate-400">
                Başlık yazıp düğmenin gideceği yeri seçince kart burada görünür.
              </p>
            )}
          </div>
          <p className="mt-2 text-[11.5px] text-[var(--pv-soluk)]">
            Düğme: <span className="font-semibold text-[var(--pv-yazi)]">{draft.target ? describeTarget(draft.target) : "henüz seçilmedi"}</span>
            {" · "}Durum: <span className={draft.enabled ? "font-semibold text-[var(--pv-yesil)]" : "font-semibold text-[var(--pv-soluk)]"}>{draft.enabled ? "ana sayfada açık" : "kapalı"}</span>
          </p>
        </div>
      </aside>
    </div>
  );
}
