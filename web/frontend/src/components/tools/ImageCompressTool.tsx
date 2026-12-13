import { damagedMessage, splitDamaged } from "../../lib/imageCheck";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, FilePlus2, Loader2, SlidersHorizontal, Trash2 } from "lucide-react";
import { Button } from "../ui/button";
import { FilePickButton } from "../ui/toolStage";
import { PhotoStageLayout } from "./photo/photoStage";
import type { Language } from "../../i18n/landing";
import { Collapsible } from "../common/Collapsible";
import { DropMenu, Slider } from "./photo/fields";
import { WorkspaceUploadField } from "../common/WorkspaceUploadField";
import { useToolPageContext } from "../common/toolPageContext";
import { PhotoFileCard, PhotoResultSummary, SizeGainTiles } from "./photo/photoKit";
import { ToolResultPanel } from "../common/ToolResultPanel";
import { ValueMomentNudge } from "./ValueMomentNudge";
import { usePhotoHandoff } from "../../lib/usePhotoHandoff";
import { zipStore } from "../../lib/zipStore";
import {
  compressImage,
  extForFormat,
  type CompressOutcome,
  type OutputFormat,
} from "../../lib/imageCompress";
import { totalSizeLimitMessage, useFileLimitMB } from "../../lib/uploadLimits";
import { TotalSizeWarning } from "../common/TotalSizeWarning";
import { batchAllowance } from "../../lib/photoBatch";
import { canBatchProcess, useCurrentPlan } from "../../lib/currentPlan";
import { ProBatchHint, ProBatchNotice, ProRemainingCard } from "./ProBatchNotice";

/**
 * GÖRSEL SIKIŞTIR — Görsel→PDF (GuestToolCore) ile AYNI akış/kabuk:
 * ToolUploadPanel (ortak yükleme ekranı) + dosya listesi + işle + sonuç ekranı
 * (Tekrar indir / Paylaş / Yeni işlem). Tamamen CİHAZDA (canvas), dosya yüklenmez.
 * Tek görsel → sıkıştırılmış görsel; çok görsel → tek ZIP (toplu işlem Pro; ücretsizde ilk görsel).
 */

/** "auto" = her görsel için en küçük sonucu veren biçimi kendisi seçer. */
type Format = OutputFormat | "auto";
type Picked = { id: string; file: File; previewUrl: string };
type Result = {
  outputs: File[];
  blob: Blob;
  filename: string;
  count: number;
  /** Girdi ve çıktı toplam boyutları — kazancı göstermek için. */
  inBytes: number;
  outBytes: number;
  /** Sıkıştırma kazanç sağlamadığı için orijinali korunan görsel sayısı. */
  keptCount: number;
  /** Hedef boyut modunda istenen sınır (bayt); kalite modunda undefined. */
  targetBytes?: number;
  /** Hedefin altına inebilen görsel sayısı. */
  metCount?: number;
  /** Hedefe inebilmek için ölçüsü küçültülen görsel sayısı. */
  downscaledCount?: number;
  /** Kullanılan en düşük kalite — kullanıcıya dürüst geri bildirim için. */
  minQuality: number | null;
};

/** Sıkıştırma modu: kaliteyi kullanıcı seçer ya da hedef boyut belirler. */
type Mode = "quality" | "target";

/**
 * Hazır hedef boyutlar (KB). Kurumların istediği ve insanların aradığı
 * rakamlar bunlar — kullanıcı hesap yapmak zorunda kalmasın.
 */
const TARGET_PRESETS_KB = [20, 50, 100, 200, 500, 1024];

/**
 * Kullanılan kaliteyi düz Türkçeye çevirir.
 *
 * Yüzde tek başına hiçbir şey anlatmaz; kullanıcı "%42" görünce bunun fotoğrafına
 * ne yaptığını bilemez. Beklentiyi indirmeden ÖNCE doğru kurmak, indirdikten sonra
 * hayal kırıklığı yaşamasından iyidir.
 */
function kaliteYorumu(q: number, tr: boolean): string {
  if (q >= 0.8) {
    return tr
      ? "kayıp gözle fark edilmez."
      : "the loss is not visible to the eye.";
  }
  if (q >= 0.6) {
    return tr
      ? "ekranda fark edilmez; büyük baskıda hafif yumuşama görülebilir."
      : "invisible on screen; slight softening may show in large prints.";
  }
  if (q >= 0.45) {
    return tr
      ? "yakından bakınca yumuşama ve hafif lekelenme görülür. Vesikalık ve belge için genelde yeterli, baskı için değil."
      : "softening and slight blotching are visible up close. Usually fine for ID photos and documents, not for print.";
  }
  return tr
    ? "gözle görülür kalite kaybı var: ince ayrıntılar ve yazılar bozulmuş olabilir. Sonucu indirmeden önce büyütüp kontrol edin."
    : "there is visible quality loss: fine detail and text may be degraded. Zoom in and check before you rely on it.";
}

const MAX_FILES = 30;

const uid = () => `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
function humanSize(b: number): string {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`;
  return `${(b / 1024 / 1024).toFixed(1)} MB`;
}
/**
 * Varsayılan ("auto") biçim = YÜKLENENLE AYNI. JPG yükleyen JPG, PNG yükleyen PNG alır:
 * resmi başvuru siteleri ve eski programlar WebP kabul etmez, kullanıcı beklemediği biçimle
 * karşılaşmamalı. Dosya seçme penceresi işlemden ÖNCE açıldığı için uzantı baştan bilinir.
 * WebP isteyen biçim listesinden kendisi seçer (en küçük sonuç oradadır).
 */
function resolveFormat(chosen: Format, file: File): OutputFormat {
  if (chosen !== "auto") return chosen;
  const t = (file.type || "").toLowerCase();
  if (t === "image/jpeg" || t === "image/jpg") return "image/jpeg";
  if (t === "image/webp") return "image/webp";
  if (t === "image/png" || t === "image/gif") return "image/png";
  return "image/jpeg";
}

export function ImageCompressTool({ language }: { language: Language }) {
  const tr = language === "tr";
  // Araç zaten anlatılmış bir sayfanın (GuestSeoToolPage) ya da Hero'nun kendi
  // tanıtım şeridinin İÇİNDEYSE, yükleme panelinin kendi başlığı tekrar etmesin.
  const { describesTool } = useToolPageContext();
  const [files, setFiles] = useState<Picked[]>([]);
  const [quality, setQuality] = useState(70);
  const [mode, setMode] = useState<Mode>("quality");
  /** Hedef boyut, KB cinsinden (kullanıcı bu birimle düşünür). */
  const [targetKb, setTargetKb] = useState(100);
  const [format, setFormat] = useState<Format>("auto");
  /** 0 = orijinal ölçü. Uzun kenar sınırı — en büyük kazancı bu sağlar. */
  const [maxDim, setMaxDim] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (files.length > 0) listRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [files.length]);


  const addFiles = useCallback(async (incoming: FileList | File[]) => {
    setError(null);
    const imgs = Array.from(incoming).filter((f) => f.type.startsWith("image/"));
    if (imgs.length === 0) {
      setError(tr ? "Lütfen görsel (JPG/PNG/WebP) ekleyin." : "Please add image files (JPG/PNG/WebP).");
      return;
    }
    const { good, damaged } = await splitDamaged(imgs);
    if (damaged.length) setError(damagedMessage(damaged, tr));
    if (!good.length) return;
    setFiles((prev) => {
      const next = [...prev];
      for (const f of good) {
        if (next.length >= MAX_FILES) break;
        next.push({ id: uid(), file: f, previewUrl: URL.createObjectURL(f) });
      }
      return next;
    });
  }, [tr]);

  usePhotoHandoff("gorsel-sikistir", (incoming) => void addFiles(incoming));

  const remove = (id: string) =>
    setFiles((prev) => {
      const it = prev.find((p) => p.id === id);
      if (it) URL.revokeObjectURL(it.previewUrl);
      return prev.filter((p) => p.id !== id);
    });

  const reset = () => {
    files.forEach((f) => URL.revokeObjectURL(f.previewUrl));
    setFiles([]);
    setResult(null);
    setError(null);
  };

  const limitMB = useFileLimitMB();
  const totalSizeError = totalSizeLimitMessage(files.map((f) => f.file), limitMB, language);
  const totalIn = files.reduce((s, f) => s + f.file.size, 0);
  const paid = canBatchProcess(useCurrentPlan());
  const allow = batchAllowance({ toolId: "gorsel-sikistir", files: files.map((f) => f.file), paid, multiple: true });

  const run = async () => {
    setError(null);
    if (files.length === 0) {
      setError(tr ? "En az 1 görsel ekleyin." : "Add at least 1 image.");
      return;
    }
    if (totalSizeError) return;
    const q = Math.min(0.95, Math.max(0.2, quality / 100));
    const targetBytes = mode === "target" ? Math.max(1, Math.round(targetKb * 1024)) : undefined;
    // Ücretsizde yalnız ilk görsel işlenir (önceden söylenir, engellenmez).
    const active = allow.limited ? files.slice(0, allow.process) : files;
    const activeIn = active.reduce((s, f) => s + f.file.size, 0);
    const multi = active.length > 1;
    const first = active[0]!.file;
    const firstFormat = resolveFormat(format, first);
    const outName = multi
      ? "sikistirilmis-gorseller.zip"
      : `${(first.name || "gorsel").replace(/\.[^.]+$/, "")}-sikistirilmis.${extForFormat(firstFormat)}`;

    try {
      setBusy(true);
      // Sıralı işle: aynı anda 30 büyük görseli çözmek belleği şişirir.
      const outcomes: CompressOutcome[] = [];
      for (const p of active) {
        outcomes.push(
          await compressImage(p.file, {
            quality: q,
            maxDim,
            format: resolveFormat(format, p.file),
            targetBytes,
          }),
        );
      }
      const keptCount = outcomes.filter((o) => o.kept).length;
      const outSum = outcomes.reduce((n, o) => n + o.blob.size, 0);

      let outBlob: Blob;
      let filename: string;
      let outputs: File[];
      if (multi) {
        const entries = await Promise.all(
          outcomes.map(async (o, i) => {
            const base = (active[i]!.file.name || `gorsel-${i + 1}`).replace(/\.[^.]+$/, "");
            return { name: `${base}.${o.ext}`, data: new Uint8Array(await o.blob.arrayBuffer()) };
          }),
        );
        outBlob = new Blob([zipStore(entries) as BlobPart], { type: "application/zip" });
        filename = outName;
        outputs = entries.map((e, i) => new File([outcomes[i]!.blob], e.name, { type: outcomes[i]!.blob.type }));
      } else {
        const single = outcomes[0]!;
        outBlob = single.blob;
        // Orijinali korunduysa dosya kendi uzantısıyla inmeli.
        filename = single.kept
          ? first.name
          : `${(first.name || "gorsel").replace(/\.[^.]+$/, "")}-sikistirilmis.${single.ext}`;
        outputs = [new File([single.blob], filename, { type: single.blob.type })];
      }

      // Kalite bilgisi dürüstlük için taşınır: kullanıcı hedefi tutturmak uğruna
      // ne kadar kaliteden vazgeçtiğini görmeden indirmemeli.
      const kaliteler = outcomes.map((o) => o.usedQuality).filter((x): x is number => x != null);
      setResult({
        blob: outBlob,
        filename,
        outputs,
        count: active.length,
        inBytes: activeIn,
        outBytes: multi ? outBlob.size : outSum,
        keptCount,
        minQuality: kaliteler.length > 0 ? Math.min(...kaliteler) : null,
        ...(targetBytes
          ? {
              targetBytes,
              metCount: outcomes.filter((o) => o.targetMet).length,
              downscaledCount: outcomes.filter((o) => o.downscaledForTarget).length,
            }
          : {}),
      });
    } catch {
      setError(tr ? "İşlem sırasında bir hata oluştu." : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  // ── Sonuç — TÜM araçlarla ortak panel ─────────────────────────────────────
  if (result) {
    const saved = result.inBytes - result.outBytes;
    const pct = result.inBytes > 0 ? Math.round((saved / result.inBytes) * 100) : 0;
    return (
      <ToolResultPanel
        ratingToolSlug="gorsel-sikistir"
        blob={result.blob}
        filename={result.filename}
        language={language}
        processedOnDevice
        onClose={() => setResult(null)}
      >
        {result.count === 1 && result.blob.type.startsWith("image/") ? (
          <PhotoResultSummary tr={tr} beforeUrl={files[0]!.previewUrl} afterBlob={result.blob} beforeBytes={result.inBytes} />
        ) : (
          <div className="ph-result"><SizeGainTiles tr={tr} beforeBytes={result.inBytes} afterBytes={result.outBytes} /></div>
        )}
        {saved > 0 ? null : saved < 0 ? (
          <p className="ph-alert ph-alert--warn mt-4 text-left">
            {tr
              ? `Dosya küçülmedi, büyüdü: ${humanSize(result.inBytes)} → ${humanSize(result.outBytes)}. Seçtiğiniz biçim bu görsel için daha büyük dosya üretiyor. Daha küçük sonuç için biçimi «Yüklenenle aynı biçim» seçip tekrar deneyin.`
              : `The file did not shrink, it grew: ${humanSize(result.inBytes)} → ${humanSize(result.outBytes)}. The chosen format makes a larger file for this image. For a smaller result, choose “Same format as uploaded” and try again.`}
          </p>
        ) : (
          <p className="mt-4 text-[13px] font-semibold text-slate-300">
            {tr
              ? `Görselleriniz zaten optimize — ${humanSize(result.inBytes)} olarak korundu.`
              : `Your images were already optimized — kept at ${humanSize(result.inBytes)}.`}
          </p>
        )}
        {result.keptCount > 0 && saved > 0 ? (
          <p className="mt-1 text-[12px] text-slate-400">
            {tr
              ? `${result.keptCount} görsel zaten optimizeydi; orijinali korundu.`
              : `${result.keptCount} image(s) were already optimized; the original was kept.`}
          </p>
        ) : null}

        {/* HEDEF BOYUT — sonucu olduğu gibi söyle. Hedefe inilememişse bunu
            saklamak, kullanıcıyı başvuru ekranında hataya sokar. */}
        {result.targetBytes != null && result.metCount != null ? (
          result.metCount === result.count ? (
            <p className="mt-2 text-[12px] font-semibold text-emerald-300">
              {tr
                ? `Hedef tutturuldu: ${result.count > 1 ? "tüm görseller" : "görsel"} ${humanSize(result.targetBytes)} sınırının altında.`
                : `Target met: ${result.count > 1 ? "all images are" : "the image is"} under ${humanSize(result.targetBytes)}.`}
            </p>
          ) : (
            <p className="mt-2 rounded-lg border border-amber-500/25 bg-amber-500/[0.07] px-3 py-2 text-left text-[12px] text-amber-200">
              {tr
                ? `${result.count - result.metCount} görsel ${humanSize(result.targetBytes)} sınırının altına indirilemedi. En küçük hâli verildi — daha da küçültmek görseli okunamaz hâle getirirdi. Ölçüyü elle düşürmeyi ya da hedefi biraz yükseltmeyi deneyin.`
                : `${result.count - result.metCount} image(s) could not be brought under ${humanSize(result.targetBytes)}. You have the smallest version — going further would make the image unusable. Try lowering the dimensions or raising the target slightly.`}
            </p>
          )
        ) : null}

        {result.downscaledCount ? (
          <p className="mt-1 text-[12px] text-amber-300/90">
            {tr
              ? `${result.downscaledCount} görselin piksel ölçüsü küçültüldü — hedefe yalnızca kaliteyle inilemedi.`
              : `${result.downscaledCount} image(s) were reduced in dimensions — quality alone could not reach the target.`}
          </p>
        ) : null}

        {/* Ne kadar kaliteden vazgeçildiği — tahmin değil, gerçekten kullanılan değer. */}
        {result.minQuality != null ? (
          <p className="mt-1 text-[12px] text-slate-400">
            {tr
              ? `Kullanılan kalite: %${Math.round(result.minQuality * 100)} — ${kaliteYorumu(result.minQuality, true)}`
              : `Quality used: ${Math.round(result.minQuality * 100)}% — ${kaliteYorumu(result.minQuality, false)}`}
          </p>
        ) : null}
        <ProRemainingCard language={language} remaining={files.length - result.count} source="gorsel-sikistir" />
        <ValueMomentNudge language={language} source="image_compress_success" />
      </ToolResultPanel>
    );
  }

  const bar = (
    <div className="nbs-bar nbs-bar--wide">
      <div className="nbs-bar__thumb">{files[0]?.previewUrl ? <img src={files[0].previewUrl} alt="" className="h-full w-full object-cover" /> : null}</div>
      <div className="nbs-bar__text">
        <p className="nbs-bar__name">{files.length === 1 ? files[0]!.file.name : `${files.length} ${tr ? "görsel" : "images"}`}</p>
        <p className="nbs-bar__meta">{humanSize(totalIn)}</p>
      </div>
      <FilePickButton accept="image/png,image/jpeg,image/jpg,image/webp" multiple disabled={busy} onFiles={(fl) => void addFiles(fl)} icon={<FilePlus2 />}>
        {tr ? "Ekle" : "Add"}
      </FilePickButton>
      <Button variant="danger" size="sm" icon={<Trash2 />} disabled={busy} onClick={reset}>
        {tr ? "Tümünü sil" : "Clear all"}
      </Button>
    </div>
  );

  return (
    <PhotoStageLayout
      staged={files.length > 0}
      bar={bar}
      upload={
        <>
        <WorkspaceUploadField
              toolId="gorsel-sikistir"
            language={language}
            accept="image/png,image/jpeg,image/jpg,image/webp"
            multiple
            disabled={busy}
            appendMode={files.length > 0}
            label={tr ? "Görselleri buraya sürükle" : "Drag your images here"}
            note="JPG, PNG, WebP"
            limitMB={limitMB}
            hideHeader={describesTool}
            onFiles={(fl) => void addFiles(fl)}
          />
          {!paid && files.length === 0 && <ProBatchHint language={language} source="gorsel-sikistir" />}
        </>
      }
    >
        {files.length > 0 && (
          <>
            {/* Seçilen görseller */}
            <div className={`field field--full${files.length === 1 ? " nbs-off" : ""}`}>
              <span>
                {tr ? "Seçilen görseller" : "Selected images"} — {files.length} {tr ? "görsel" : "images"} · {humanSize(totalIn)}
              </span>
              <ul ref={listRef} className="space-y-2.5">
                {files.map((f) => (
                  <li key={f.id}>
                    <PhotoFileCard tr={tr} previewUrl={f.previewUrl} name={f.file.name} bytes={f.file.size} onRemove={() => remove(f.id)} />
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={reset}
                className="ph-chip mt-1 w-fit cursor-pointer transition hover:border-red-400/60 hover:text-red-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {tr ? "Tümünü sil" : "Clear all"}
              </button>
            </div>

            {/* MOD SEÇİMİ — kullanıcı ya kaliteyi ya da sonucun boyutunu belirler.
                Kurumlar şartı boyut olarak yazdığı için ikinci yol çoğu zaman
                aranan şeydir; ama varsayılanı değiştirmiyoruz. */}
            <div className="field field--full">
              <span>{tr ? "Nasıl küçültelim?" : "How should we shrink it?"}</span>
              <DropMenu
                value={mode}
                onChange={setMode}
                options={[
                  { id: "quality" as Mode, text: tr ? "Görüntü net kalsın" : "Keep the picture sharp", hint: tr ? "Netliği siz ayarlarsınız; çoğu kişi için doğru seçim" : "You set the sharpness; right for most people" },
                  { id: "target" as Mode, text: tr ? "Belli bir boyutun altına insin" : "Fit under a size limit", hint: tr ? "Bir site «en fazla 500 KB» gibi sınır koyduysa" : "When a site says, for example, max 500 KB" },
                ]}
              />
              <span className="field-hint">
                {mode === "target"
                  ? tr
                    ? "Dosyanın en fazla kaç KB olacağını seçin. Fotoğrafı o boyutun altına indiririz, görüntüyü mümkün olduğunca net tutarız."
                    : "Give a size; we keep quality at the highest value that stays under it."
                  : tr
                    ? "Aşağıdaki çubukla kaliteyi siz belirlersiniz; dosya boyutu ona göre çıkar. Emin değilseniz çubuğa dokunmayın, hazır ayar iyi sonuç verir."
                    : "You set the quality; the size follows from it."}
              </span>
            </div>

            {mode === "target" && (
              <div className="field field--full">
                <span>{tr ? "Dosya en fazla kaç KB olsun?" : "How many KB at most?"}</span>
                <DropMenu
                  value={TARGET_PRESETS_KB.includes(targetKb) ? targetKb : -1}
                  onChange={(v) => { if (v > 0) setTargetKb(v); }}
                  options={[
                    ...TARGET_PRESETS_KB.map((kb) => ({ id: kb, text: kb >= 1024 ? `${kb / 1024} MB` : `${kb} KB` })),
                    ...(TARGET_PRESETS_KB.includes(targetKb) ? [] : [{ id: -1, text: `${targetKb} KB`, hint: tr ? "Kendi yazdığınız değer" : "Your own value" }]),
                  ]}
                />
                <input
                  type="number"
                  min={5}
                  max={20480}
                  value={targetKb}
                  onChange={(e) => setTargetKb(Math.max(5, Number(e.target.value) || 5))}
                  className="mt-2"
                  aria-label={tr ? "Hedef boyut (KB)" : "Target size (KB)"}
                />
                <span className="field-hint">
                  {tr
                    ? "KB cinsinden. Hedef çok düşükse önce kalite düşer, yetmezse görselin piksel ölçüsü küçültülür — ikisini de sonuç ekranında açıkça yazarız. Görseli kırpmanıza gerek yok; kırpmak boyutu düşürmenin yanlış yoludur, görüntünün bir kısmını kaybedersiniz."
                    : "In KB. If the target is very low we first reduce quality, then the pixel dimensions — and we state both plainly on the result screen. You do not need to crop: cropping is the wrong way to shrink a file, it throws away part of the picture."}
                </span>
              </div>
            )}

            {mode === "quality" && (
            <div className="field--full">
              <Slider
                label={tr ? "Görüntü kalitesi" : "Picture quality"}
                value={quality}
                min={20}
                max={95}
                step={5}
                unit="%"
                disabled={format === "image/png"}
                onChange={setQuality}
                hint={format === "image/png"
                  ? tr
                    ? "PNG dosyalarında bu çubuk çalışmaz. Daha çok küçülsün istiyorsanız aşağıdan dosya türünü JPEG veya WebP yapın."
                    : "PNG is lossless — the quality slider has no effect. Pick WebP or JPEG as the format for the biggest savings."
                  : tr
                    ? "Yüksek kalite = daha net ama büyük dosya. Çoğu fotoğrafta %70 civarı gözle fark edilmez, dosyayı ciddi küçültür. Çok düşürürseniz yazılar bozulur."
                    : "Around 70% gives a big size reduction with loss that's usually invisible for photos. Below that, text and fine detail degrade first."}
              />
            </div>
            )}

            <div className="field--full">
              <Collapsible icon={<SlidersHorizontal className="h-4 w-4" />} title={tr ? "Dosya türü ve en-boy küçültme (isteğe bağlı)" : "File type and dimensions (optional)"} summary={`${format === "auto" ? (tr ? "Aynı tür" : "Same format") : format.replace("image/", "").toUpperCase()} · ${maxDim ? tr ? "küçültülür" : "shrunk" : tr ? "küçültme yok" : "no shrinking"}${mode === "quality" && format !== "image/png" ? " · %" + quality : ""}`}>
                <div className="grid gap-4 sm:grid-cols-2">
            <div className="field">
              <span>{tr ? "Dosya türü" : "File type"}</span>
<DropMenu
                value={format}
                onChange={setFormat}
                options={[
                  { id: "auto" as Format, text: tr ? "Yüklediğinizle aynı (önerilen)" : "Same as uploaded (recommended)" },
                  { id: "image/webp" as Format, text: "WebP", hint: tr ? "Çok küçük dosya; eski programlar açamayabilir" : "Very small; old programs may not open it" },
                  { id: "image/jpeg" as Format, text: "JPEG", hint: tr ? "Her yerde açılır (.jpg)" : "Opens everywhere (.jpg)" },
                  { id: "image/png" as Format, text: "PNG", hint: tr ? "En net hâli; dosya büyük olur" : "Sharpest; larger file" },
                ]}
              />
              <span className="field-hint">
                {tr
                  ? "Emin değilseniz «Yüklediğinizle aynı» bırakın. Sonuç orijinalden büyük çıkarsa dosyanız olduğu gibi korunur."
                  : "If the result would be larger than the original, your file is kept as-is — nothing ever grows."}
              </span>
            </div>

            <div className="field">
              <span>{tr ? "Fotoğraf ne kadar küçülsün?" : "How much should the photo shrink?"}</span>
<DropMenu
                value={maxDim}
                onChange={setMaxDim}
                options={[
                  { id: 0, text: tr ? "Hiç küçültme" : "Don't shrink", hint: tr ? "Olduğu gibi kalsın" : "Keep as is" },
                  { id: 2560, text: tr ? "Az küçült" : "A little", hint: tr ? "Çok net kalır" : "Stays very sharp" },
                  { id: 1920, text: tr ? "Orta" : "Medium", hint: tr ? "Ekranda ve e-postada rahat" : "Fine on screen and email" },
                  { id: 1280, text: tr ? "Çok küçült" : "A lot", hint: tr ? "Hızlı gönderim" : "Quick to send" },
                  { id: 800, text: tr ? "En küçük" : "Smallest", hint: tr ? "Küçük önizleme için" : "For small previews" },
                ]}
              />
              <span className="field-hint">
                {tr
                  ? "Fotoğrafı küçültmek dosya boyutunu en çok azaltan ayardır. Başvuru için net kalması gerekiyorsa «Hiç küçültme» deyin."
                  : "Reducing the dimensions is what shrinks the file size the most."}
              </span>
            </div>


                </div>
              </Collapsible>
            </div>
          </>
        )}

        {error && (
          <p role="alert" className="field--full ph-alert ph-alert--error">
            {error}
          </p>
        )}

        <TotalSizeWarning message={totalSizeError} className="field--full" />

        {allow.limited && <ProBatchNotice language={language} fileCount={files.length} freeCount={allow.process} toolName={tr ? "Bu araç" : "This tool"} source="photo_gorsel-sikistir" />}

        <button type="button" className="nbtn nbtn--primary nbtn--lg nbs-run" data-busy={busy ? "true" : undefined} onClick={() => void run()} disabled={busy || files.length === 0 || totalSizeError !== null}>
          {busy ? (
            <span className="inline-flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              {tr ? "İşleniyor…" : "Processing…"}
            </span>
          ) : (
            <span className="inline-flex items-center justify-center gap-2">
              {allow.limited ? (tr ? "İlk fotoğrafı sıkıştır (ücretsiz)" : "Compress the first photo (free)") : tr ? "Sıkıştır" : "Compress"}
              <ArrowRight className="ph-cta-arrow h-4 w-4" aria-hidden />
            </span>
          )}
        </button>
    </PhotoStageLayout>
  );
}
