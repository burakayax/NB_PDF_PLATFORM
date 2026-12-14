import { Layers, Sparkles } from "lucide-react";
import type { Language } from "../../i18n/landing";
import { localizedPath } from "../../seo/enSlugs.mjs";
import { trackGAEvent, trackUpgradeClick } from "../../lib/analytics";
import { useCurrentTier } from "../../lib/currentPlan";
import { DEVICE_BATCH_LIMITS } from "../../lib/planTiers";
import { higherTiersText } from "../../lib/planLimitCopy";
import { firstBatchPlan, inPlan } from "../../lib/planCopy";

/**
 * TOPLU İŞLEM — PAKET KAZANIMI KARTI (2026-12-14 merdiveni: ücretsiz/Başlangıç 1, Plus 5, Pro 25, İşletme 50).
 *
 * Araçlarımızın çoğu cihazda çalıştığı için ücretsiz kullanıcıya doğal bir duvar
 * yoktur; aboneliğin karşılığını somut bir kazanımla göstermek gerekir. Seçilen
 * kazanım TOPLU İŞLEM: tek dosya herkese açık kalır, çok dosyayı tek seferde
 * işlemek Plus (5) ve üstünün getirisidir.
 *
 * Tasarım kuralları (bilerek):
 *  • ENGELLEMEZ. Kullanıcı işlemi yine yapar; yalnız ilk dosya işlenir.
 *  • ÖNCEDEN söyler. Kart düğmenin ÜSTÜNDE durur, kullanıcı basmadan önce ne
 *    olacağını bilir. "Bastım, meğer sadece biri işlenmiş" sürprizi olmaz.
 *  • Pazarlık etmez, korkutmaz, geri sayım yapmaz. Bir cümle kazanım, bir bağlantı.
 */
export function ProBatchNotice({
  language,
  fileCount,
  freeCount = 1,
  toolName,
  source = "batch_gate",
}: {
  language: Language;
  /** Kullanıcının eklediği dosya sayısı (1'den büyükken gösterilir). */
  fileCount: number;
  /** Ücretsiz işlenecek dosya sayısı (varsayılan 1). */
  freeCount?: number;
  /** "20 dosyayı tek seferde" cümlesindeki araç adı — ör. "UDF dosyasını". */
  toolName?: string;
  /** GA'da hangi araçtan geldiğini ayırmak için. */
  source?: string;
}) {
  const tr = language === "tr";
  const tier = useCurrentTier();
  if (fileCount < 2) return null;

  const fiyatYolu = localizedPath("/pricing", tr ? "tr" : "en");
  const cap = DEVICE_BATCH_LIMITS[tier];
  const next = higherTiersText(DEVICE_BATCH_LIMITS, tier, language, " dosya", " files");

  return (
    <div className="field--full rounded-2xl border border-violet-400/25 bg-gradient-to-r from-violet-500/[0.10] to-fuchsia-500/[0.06] p-4">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-500/20 text-violet-200 ring-1 ring-violet-400/30">
          <Layers className="h-4.5 w-4.5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-bold text-white">
            {cap > 1
              ? tr ? `Bu pakette tek seferde ${cap} dosya` : `${cap} files at once on this plan`
              : tr ? `Toplu işlem ${inPlan(firstBatchPlan() ?? "PLUS", "tr")} başlar` : `Batch processing starts ${inPlan(firstBatchPlan() ?? "PLUS", "en")}`}
          </p>
          <p className="mt-1 text-[12px] leading-relaxed text-slate-300">
            {tr
              ? `${fileCount} dosya eklediniz. ${freeCount > 1 ? `İlk ${freeCount} dosya` : "İlk dosya"} işlenecek.${next ? ` Hepsini tek seferde işlemek için: ${next}.` : ""}`
              : `You added ${fileCount} files. ${freeCount > 1 ? `The first ${freeCount} files` : "The first one"} will be processed.${next ? ` To process more at once: ${next}.` : ""}`}
          </p>
          <p className="mt-1.5 text-[12px] text-slate-400">
            {tr
              ? `${toolName ?? "Araç"} tek dosyada her zaman ücretsiz kalır — bunu kaldırmıyoruz.`
              : `${toolName ?? "The tool"} stays free for a single file — that is not going away.`}
          </p>
          <a
            href={fiyatYolu}
            target="_blank"
            rel="noopener"
            onClick={() => { trackGAEvent("batch_gate_click", { source }); trackUpgradeClick(`batch_gate:${source}`); }}
            className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-3.5 py-2 text-[12px] font-bold text-white transition hover:from-violet-500 hover:to-fuchsia-500"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {tr ? "Paketleri gör" : "See plans"}
          </a>
        </div>
      </div>
    </div>
  );
}

/**
 * YÜKLEMEDEN ÖNCE: kuralı tek satırda söyler (sürpriz olmasın, Pro'nun ne verdiği baştan görünsün).
 */
export function ProBatchHint({ language, source }: { language: Language; source: string }) {
  const tr = language === "tr";
  const tier = useCurrentTier();
  const cap = DEVICE_BATCH_LIMITS[tier];
  if (!higherTiersText(DEVICE_BATCH_LIMITS, tier, "tr")) return null;
  return (
    <p className="field--full flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-center text-[12px] text-slate-400">
      <span>{cap > 1 ? (tr ? `Tek seferde ${cap} fotoğraf.` : `${cap} photos at once.`) : tr ? "Tek fotoğraf ücretsiz." : "One photo is free."}</span>
      <a
        href={localizedPath("/pricing", tr ? "tr" : "en")}
        target="_blank"
        rel="noopener"
        onClick={() => { trackGAEvent("batch_gate_click", { source: `hint_${source}` }); trackUpgradeClick(`batch_hint:${source}`); }}
        className="inline-flex items-center gap-1 font-semibold text-violet-300 underline-offset-2 hover:underline"
      >
        <Sparkles className="h-3.5 w-3.5" />
        {tr ? `Daha fazlası: ${higherTiersText(DEVICE_BATCH_LIMITS, tier, "tr", " dosya")}` : `More at once: ${higherTiersText(DEVICE_BATCH_LIMITS, tier, "en", " files")}`}
      </a>
    </p>
  );
}

/**
 * SONUÇ EKRANI: ücretsiz pay işlendi, kalan dosyalar duruyor. En doğal an burasıdır —
 * kullanıcı sonucu gördü. Engel, geri sayım yok; indirme düğmesi aynen kalır.
 */
export function ProRemainingCard({ language, remaining, source }: { language: Language; remaining: number; source: string }) {
  const tr = language === "tr";
  const tier = useCurrentTier();
  if (remaining < 1) return null;
  return (
    <div className="mt-4 rounded-2xl border border-violet-400/25 bg-gradient-to-r from-violet-500/[0.12] to-fuchsia-500/[0.07] p-4 text-left">
      <p className="text-[14px] font-bold text-white">
        {tr ? `${remaining} fotoğrafınız daha bekliyor` : `${remaining} more photo${remaining > 1 ? "s are" : " is"} waiting`}
      </p>
      <p className="mt-1 text-[12px] leading-relaxed text-slate-300">
        {tr
          ? `Aynı anda daha fazla dosya işleyip tek dosyada indirebilirsiniz: ${higherTiersText(DEVICE_BATCH_LIMITS, tier, "tr", " dosya")}.`
          : `Process more files at once and download them in one file: ${higherTiersText(DEVICE_BATCH_LIMITS, tier, "en", " files")}.`}
      </p>
      <a
        href={localizedPath("/pricing", tr ? "tr" : "en")}
        target="_blank"
        rel="noopener"
        onClick={() => { trackGAEvent("batch_gate_click", { source: `result_${source}` }); trackUpgradeClick(`batch_result:${source}`); }}
        className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-3.5 py-2 text-[12px] font-bold text-white transition hover:from-violet-500 hover:to-fuchsia-500"
      >
        <Sparkles className="h-3.5 w-3.5" />
        {tr ? "Paketleri gör" : "See plans"}
      </a>
    </div>
  );
}
