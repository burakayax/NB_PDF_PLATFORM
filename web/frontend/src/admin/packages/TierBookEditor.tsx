import { useEffect, useMemo, useState } from "react";
import { putAdminTierBook } from "../../api/admin";
import { emitAdminToast } from "../lib/adminToast";
import { notifyRuntimeRefresh } from "../../lib/runtimeRefreshEvents";
import { adminInputClass } from "../mosaic/adminPrimitives";

/**
 * PLAN MERDİVENİ EDİTÖRÜ — Paketler > "Plan merdiveni" sekmesi.
 * Varsayılanlar kodda (plan-catalogue.ts); burada değişen hücreler panele KAYDEDİLİR ve çalışma anında
 * sitenin tamamında (araç ekranları, uyarı cümleleri, sunucu zorlaması) geçerli olur. Değiştirilmeyen
 * hücreler kayda girmez: kod varsayılanı değişirse onlar kendiliğinden güncellenir.
 */
type Tier = "GUEST" | "FREE" | "STARTER" | "PLUS" | "PRO" | "BUSINESS";
const TIERS: Tier[] = ["GUEST", "FREE", "STARTER", "PLUS", "PRO", "BUSINESS"];
const TIER_LABEL: Record<Tier, string> = { GUEST: "Misafir", FREE: "Ücretsiz üye", STARTER: "Başlangıç", PLUS: "Plus", PRO: "Pro", BUSINESS: "İşletme" };
type Dur = { maxMinutes: number | null; maxHeightPx: number | null };
export type TierBookData = {
  mergeFileLimits: Record<Tier, number>;
  imageToPdfLimits: Record<Tier, number>;
  ocrPageLimits: Record<Tier, number>;
  aiDocPageLimits: Record<Tier, number>;
  upscaleMaxFactor: Record<Tier, number>;
  collageLayoutLimits: Record<Tier, number>;
  videoDuration: Record<Tier, Dur>;
  audioDuration: Record<Tier, Dur>;
  monthlyTrialTools: string[];
  targetSizeMinPlan: string;
  qrHighResMinPlan: string;
};

const NUM_ROWS: Array<{ key: keyof TierBookData; label: string; help: string }> = [
  { key: "mergeFileLimits", label: "PDF Birleştir: dosya sayısı", help: "Tek seferde birleştirilecek en çok dosya." },
  { key: "imageToPdfLimits", label: "Görselden PDF: görsel sayısı", help: "Tek PDF'e konacak en çok görsel." },
  { key: "ocrPageLimits", label: "Taranmış belge (OCR): sayfa", help: "Belge başına sayfa. 0 yalnız Misafir'de geçerli: “üyelik ister”. Diğer paketlerde en az 1." },
  { key: "aiDocPageLimits", label: "Yapay zekâ araçları: sayfa", help: "Belge başına sayfa. 0 yalnız Misafir'de geçerli: “üyelik ister”. Diğer paketlerde en az 1." },
  { key: "upscaleMaxFactor", label: "Resim Büyütme: en çok kat", help: "Örn. 2, 4, 8." },
  { key: "collageLayoutLimits", label: "Kolaj: yerleşim sayısı", help: "Her fotoğraf sayısı için gösterilen yerleşim." },
];

/** Paket sırası: alttaki sınır üsttekinden büyük olamaz (sunucu da aynısını denetler). Boş süre = sınırsız = en üst. */
export function tierOrderProblems(form: TierBookData): string[] {
  const out: string[] = [];
  for (const { key, label } of NUM_ROWS) {
    const row = form[key] as Record<Tier, number>;
    for (let i = 1; i < TIERS.length; i++) {
      if (row[TIERS[i - 1]] > row[TIERS[i]]) out.push(`${label}: ${TIER_LABEL[TIERS[i - 1]]} değeri ${TIER_LABEL[TIERS[i]]} değerinden büyük olamaz.`);
    }
    if (key === "ocrPageLimits" || key === "aiDocPageLimits") {
      for (const t of TIERS) {
        if (t !== "GUEST" && row[t] < 1) out.push(`${label}: ${TIER_LABEL[t]} için 0 olamaz (0 yalnız Misafir'de “üyelik ister” anlamındadır).`);
      }
    }
  }
  for (const key of ["videoDuration", "audioDuration"] as const) {
    for (const field of ["maxMinutes", "maxHeightPx"] as const) {
      const v = (t: Tier) => form[key][t][field] ?? Number.POSITIVE_INFINITY;
      for (let i = 1; i < TIERS.length; i++) {
        if (v(TIERS[i - 1]) > v(TIERS[i])) out.push(`${key === "videoDuration" ? "Video" : "Ses"}${field === "maxHeightPx" ? " çözünürlüğü" : " süresi"}: ${TIER_LABEL[TIERS[i - 1]]} değeri ${TIER_LABEL[TIERS[i]]} değerinden büyük olamaz.`);
      }
    }
  }
  return out;
}

/** Sunucunun döndürdüğü sade Türkçe uyarıyı çıkarır; yoksa null. */
function serverMessage(err: unknown): string | null {
  const raw = err instanceof Error ? err.message : "";
  try {
    const j = JSON.parse(raw) as { message?: string; error?: string };
    const m = j.message ?? j.error;
    if (m && /[ğüşıöçĞÜŞİÖÇ]/.test(m)) return m;
  } catch {
    /* düz metin */
  }
  return null;
}

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export function TierBookEditor({ accessToken, data, onSaved }: { accessToken: string; data: TierBookData; onSaved: () => void }) {
  const [form, setForm] = useState<TierBookData>(() => clone(data));
  const [trialText, setTrialText] = useState(data.monthlyTrialTools.join(", "));
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setForm(clone(data));
    setTrialText(data.monthlyTrialTools.join(", "));
  }, [data]);

  const trialList = useMemo(() => trialText.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean), [trialText]);
  const dirty = JSON.stringify({ ...form, monthlyTrialTools: trialList }) !== JSON.stringify(data);

  const setNum = (key: keyof TierBookData, t: Tier, v: string) =>
    setForm((f) => ({ ...f, [key]: { ...(f[key] as Record<Tier, number>), [t]: Number(v) } }));
  const setDur = (key: "videoDuration" | "audioDuration", t: Tier, field: keyof Dur, v: string) =>
    setForm((f) => ({ ...f, [key]: { ...f[key], [t]: { ...f[key][t], [field]: v.trim() === "" ? null : Number(v) } } }));

  const save = async () => {
    // Yalnız DEĞİŞEN hücreler gönderilir.
    const patch: Record<string, unknown> = {};
    for (const { key } of NUM_ROWS) {
      for (const t of TIERS) {
        const now = (form[key] as Record<Tier, number>)[t];
        if (now !== (data[key] as Record<Tier, number>)[t]) patch[key] = { ...(patch[key] as object | undefined), [t]: now };
      }
    }
    for (const key of ["videoDuration", "audioDuration"] as const) {
      for (const t of TIERS) {
        if (JSON.stringify(form[key][t]) !== JSON.stringify(data[key][t])) patch[key] = { ...(patch[key] as object | undefined), [t]: form[key][t] };
      }
    }
    if (JSON.stringify(trialList) !== JSON.stringify(data.monthlyTrialTools)) patch.monthlyTrialTools = trialList;
    if (form.targetSizeMinPlan !== data.targetSizeMinPlan) patch.targetSizeMinPlan = form.targetSizeMinPlan;
    if (form.qrHighResMinPlan !== data.qrHighResMinPlan) patch.qrHighResMinPlan = form.qrHighResMinPlan;
    const problems = tierOrderProblems(form);
    if (problems.length) {
      emitAdminToast({ type: "error", message: `Kaydedilmedi. ${problems.join(" ")}` });
      return;
    }
    setBusy(true);
    try {
      await putAdminTierBook(accessToken, patch);
      emitAdminToast({ type: "success", message: "Plan merdiveni kaydedildi. Birkaç saniye içinde sitede geçerli olur." });
      notifyRuntimeRefresh();
      onSaved();
    } catch (err) {
      emitAdminToast({ type: "error", message: serverMessage(err) ?? "Kaydedilemedi: sayılar geçerli aralıkta olmalı." });
    } finally {
      setBusy(false);
    }
  };

  const cell = "w-20 " + adminInputClass;
  return (
    <div className="space-y-6" data-testid="tier-book-editor">
      <p className="text-[13px] leading-relaxed text-[var(--pv-yazi-soluk)]">
        Aşağıdaki sınırlar sitede, araç ekranlarında ve sunucuda aynen uygulanır. Bir sayıyı değiştirmezseniz kod varsayılanı geçerli kalır.
        Aşılınca kimse engellenmez: ilk dosyalar/sayfalar işlenir, yanında “Paketleri gör” bilgisi çıkar.
      </p>
      <div className="overflow-x-auto rounded-2xl border border-[var(--pv-cizgi)]">
        <table className="w-full text-left text-[13px]">
          <thead>
            <tr className="text-[var(--pv-yazi-soluk)]">
              <th className="p-3">Sınır</th>
              {TIERS.map((t) => <th key={t} className="p-3">{TIER_LABEL[t]}</th>)}
            </tr>
          </thead>
          <tbody>
            {NUM_ROWS.map((r) => (
              <tr key={r.key} className="border-t border-[var(--pv-cizgi)]">
                <td className="p-3"><div className="font-semibold">{r.label}</div><div className="text-[12px] text-[var(--pv-yazi-soluk)]">{r.help}</div></td>
                {TIERS.map((t) => (
                  <td key={t} className="p-2">
                    <input type="number" min={0} className={cell} aria-label={`${r.label} ${TIER_LABEL[t]}`} value={(form[r.key] as Record<Tier, number>)[t]} onChange={(e) => setNum(r.key, t, e.target.value)} />
                  </td>
                ))}
              </tr>
            ))}
            {(["videoDuration", "audioDuration"] as const).map((key) => (
              <tr key={key} className="border-t border-[var(--pv-cizgi)]">
                <td className="p-3">
                  <div className="font-semibold">{key === "videoDuration" ? "Video: süre (dk) ve çözünürlük (px)" : "Ses: süre (dk)"}</div>
                  <div className="text-[12px] text-[var(--pv-yazi-soluk)]">Boş = sınırsız. Çözünürlük: 720, 1080, 2160 (4K).</div>
                </td>
                {TIERS.map((t) => (
                  <td key={t} className="space-y-1 p-2">
                    <input type="number" min={1} placeholder="dk" className={cell} aria-label={`${key} süre ${TIER_LABEL[t]}`} value={form[key][t].maxMinutes ?? ""} onChange={(e) => setDur(key, t, "maxMinutes", e.target.value)} />
                    {key === "videoDuration" ? <input type="number" min={144} placeholder="px" className={cell} aria-label={`${key} çözünürlük ${TIER_LABEL[t]}`} value={form[key][t].maxHeightPx ?? ""} onChange={(e) => setDur(key, t, "maxHeightPx", e.target.value)} /> : null}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-[13px]">
          <span className="font-semibold">Hedef boyut (örn. 200 KB) en düşük paket</span>
          <select className={adminInputClass} value={form.targetSizeMinPlan} onChange={(e) => setForm((f) => ({ ...f, targetSizeMinPlan: e.target.value }))}>
            {(["STARTER", "PLUS", "PRO", "BUSINESS"] as const).map((p) => <option key={p} value={p}>{TIER_LABEL[p]}</option>)}
          </select>
        </label>
        <label className="block text-[13px]">
          <span className="font-semibold">QR yüksek çözünürlük / SVG en düşük paket</span>
          <select className={adminInputClass} value={form.qrHighResMinPlan} onChange={(e) => setForm((f) => ({ ...f, qrHighResMinPlan: e.target.value }))}>
            {(["STARTER", "PLUS", "PRO", "BUSINESS"] as const).map((p) => <option key={p} value={p}>{TIER_LABEL[p]}</option>)}
          </select>
        </label>
      </div>

      <label className="block text-[13px]">
        <span className="font-semibold">Ayda 1 deneme verilen araçlar (ücretsiz üye)</span>
        <span className="mt-0.5 block text-[12px] text-[var(--pv-yazi-soluk)]">Araç kimlikleri, virgülle ayrılmış. Yalnız ücretsiz üyede kilitli, Başlangıç'ta açık araçlar girebilir (Plus ve üstüne özel araç kaydedilmez).</span>
        <textarea className={adminInputClass + " mt-1 min-h-[72px]"} value={trialText} onChange={(e) => setTrialText(e.target.value)} aria-label="Ayda 1 deneme araçları" />
      </label>

      <div className="flex items-center gap-3">
        <button type="button" className="rounded-xl bg-[var(--pv-birincil)] px-4 py-2 text-[13px] font-bold text-white disabled:opacity-50" disabled={!dirty || busy} onClick={() => void save()}>
          {busy ? "Kaydediliyor…" : "Plan merdivenini kaydet"}
        </button>
        {dirty ? <span className="text-[12px] text-[var(--pv-sari)]">Kaydedilmemiş değişiklik var</span> : null}
      </div>
    </div>
  );
}
