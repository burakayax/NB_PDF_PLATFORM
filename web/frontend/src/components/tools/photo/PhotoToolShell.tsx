import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, FileImage, FilePlus2, Loader2, Trash2 } from "lucide-react";
import { zipSync } from "fflate";
import type { Language } from "../../../i18n/landing";
import { WorkspaceUploadField } from "../../common/WorkspaceUploadField";
import { useToolPageContext } from "../../common/toolPageContext";
import { ToolResultPanel } from "../../common/ToolResultPanel";
import { ValueMomentNudge } from "../ValueMomentNudge";
import { usePhotoHandoff } from "../../../lib/usePhotoHandoff";
import { PhotoFileCard, PhotoResultSummary, SizeGainTiles } from "./photoKit";
import { PhotoStageContext } from "./photoStage";
import { Button } from "../../ui/button";
import { FilePickButton, useToolStage } from "../../ui/toolStage";
import { ProBatchHint, ProBatchNotice, ProRemainingCard } from "../ProBatchNotice";
import { deviceBatchCap, useCurrentPlan } from "../../../lib/currentPlan";
import { batchAllowance } from "../../../lib/photoBatch";
import { damagedMessage, splitDamaged } from "../../../lib/imageCheck";
import { humanSize, isImageFile, MAX_INPUT_BYTES, normalizeInput } from "../../../lib/imageEdit";

/** Giriş sınırı MB olarak (yazılar sabit sayı taşımasın diye bayttan türetilir). */
const MAX_INPUT_MB = Math.round(MAX_INPUT_BYTES / (1024 * 1024));

/**
 * FOTOĞRAF ARAÇLARI ORTAK KABUĞU
 *
 * Fotoğraf Boyutlandır ile AYNI iskelet: standart yükleme alanı, `.photo-skin` +
 * `.tool-form` alanları, `.primary-action` düğmesi, ortak sonuç ekranı.
 * Her araç yalnız (1) kendi ayar alanlarını ve (2) işlemi tanımlar; yükleme,
 * önizleme, hata, toplu işlem (ZIP) ve sonuç ekranı burada.
 */

export type ShellCtx = {
  files: File[];
  file: File | null;
  /** Görselin okunan ölçüsü (HEIC ise açılmış halinin ölçüsü). */
  dims: { w: number; h: number } | null;
  /** Ön izleme adresi (HEIC ise JPEG'e açılmış hali). */
  previewUrl: string | null;
  setError: (m: string | null) => void;
};

export type ShellOut = { blob: Blob; filename: string; note?: string };

type Props = {
  toolId: string;
  language: Language;
  /** Kabul edilen türler (varsayılan: JPG, PNG, WebP, HEIC). */
  accept?: string;
  note?: { tr: string; en: string };
  /** Birden çok dosya kabul eder; sonuç ZIP olur. */
  multiple?: boolean;
  /** true: tüm dosyalar BİRLİKTE tek çıktıya dönüşür (kolaj, GIF…); run bir kez çağrılır, ZIP yapılmaz. */
  combine?: boolean;
  /** Hiç dosya istemeyen araç (ör. QR): yükleme alanı da gösterilmez. */
  noFile?: boolean;
  /** Yükleme alanı görünür ama dosya ZORUNLU değildir (ör. kapak: arka plan fotoğrafı isteğe bağlı). */
  optionalFile?: boolean;
  /** Yükleme alanının tür filtresi (varsayılan görsel). */
  filter?: (f: File) => boolean;
  /** Önizleme/ölçü okumayı atlar (tarayıcının açamayacağı dosyalar: RAW, metin…). */
  skipProbe?: boolean;
  /** Ayar alanları. */
  children?: (ctx: ShellCtx) => ReactNode;
  /** Bir dosya için işlem. */
  run: (file: File | null, ctx: ShellCtx, index: number) => Promise<ShellOut>;
  runLabel: { tr: string; en: string };
  busyLabel: { tr: string; en: string };
  /** Yükleme kutusunun altına gösterilen kısa tanıtım (seçilen görselin yanı). */
  extraBelowPreview?: ReactNode;
  /** Önizlemeyi kendisi çizen araçlar için yerleşik önizlemeyi gizler. */
  hidePreview?: boolean;
  onFileChange?: (file: File | null, dims: { w: number; h: number } | null) => void;
  /** Sonuç ekranında gösterilen özet. */
  resultExtra?: (out: ShellOut, ctx: ShellCtx) => ReactNode;
  /** Çıktının görüntüleneceği MIME (ZIP için yok). */
  nudge?: string;
  /** true: sonuç ekranında önce/sonra ve boyut kutuları gösterilmez (çıktı görsel değilse, ör. metin). */
  plainResult?: boolean;
};

const IMG_ACCEPT = "image/png,image/jpeg,image/jpg,image/webp,image/gif,image/bmp,image/heic,image/heif,.heic,.heif";

const asFile = (o: ShellOut) => new File([o.blob], o.filename, { type: o.blob.type });

export function PhotoToolShell({
  toolId,
  language,
  accept = IMG_ACCEPT,
  note,
  multiple,
  combine,
  noFile,
  optionalFile,
  filter,
  skipProbe,
  children,
  run,
  runLabel,
  busyLabel,
  extraBelowPreview,
  hidePreview,
  onFileChange,
  resultExtra,
  nudge,
  plainResult,
}: Props) {
  const tr = language === "tr";
  const { describesTool } = useToolPageContext();
  const batchCap = deviceBatchCap(useCurrentPlan());
  const paid = batchCap > 1;
  const [files, setFiles] = useState<File[]>([]);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ i: number; n: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ out: ShellOut; ctx: ShellCtx; outputs: File[] } | null>(null);
  const settingsRef = useRef<HTMLDivElement>(null);
  const [previewSlot, setPreviewSlot] = useState<HTMLDivElement | null>(null);
  const staged = files.length > 0 || Boolean(noFile);
  const stageRef = useToolStage<HTMLDivElement>(staged);
  const onFileChangeRef = useRef(onFileChange);
  onFileChangeRef.current = onFileChange;

  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  const accepts = filter ?? isImageFile;

  const addFiles = useCallback(
    async (incoming: File[]) => {
      setError(null);
      const ok = incoming.filter(accepts);
      if (!ok.length) {
        setError(tr ? "Bu araç için uygun bir dosya ekleyin." : "Please add a supported file.");
        return;
      }
      let chosen = multiple ? ok : [ok[0]!];
      if (chosen.some((f) => f.size > MAX_INPUT_BYTES)) {
        setError(tr ? `Dosya ${MAX_INPUT_MB} MB'ı aşıyor.` : `A file exceeds ${MAX_INPUT_MB} MB.`);
        return;
      }
      if (!skipProbe) {
        const { good, damaged } = await splitDamaged(chosen);
        if (damaged.length) setError(damagedMessage(damaged, tr));
        if (!good.length) return;
        chosen = good;
      }
      setResult(null);
      setFiles((old) => (multiple ? [...old, ...chosen] : chosen));
      // Ön izleme ve ölçü: yalnız ilk görselden okunur.
      const first = chosen[0]!;
      if (skipProbe) {
        onFileChangeRef.current?.(first, null);
      } else if (!multiple || files.length === 0) {
        try {
          const norm = await normalizeInput(first);
          const url = URL.createObjectURL(norm);
          setPreviewUrl((old) => {
            if (old) URL.revokeObjectURL(old);
            return url;
          });
          const probe = new Image();
          probe.onload = () => {
            const d = { w: probe.naturalWidth, h: probe.naturalHeight };
            setDims(d);
            onFileChangeRef.current?.(first, d);
          };
          probe.src = url;
        } catch {
          setError(
            tr
              ? "Bu dosya açılamadı. Dosyanın bozuk olmadığından emin olun."
              : "This file could not be opened. Make sure it is not damaged.",
          );
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tr, multiple, files.length],
  );

  usePhotoHandoff(toolId, (incoming) => void addFiles(incoming));

  useEffect(() => {
    if (files.length && !staged) settingsRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [files.length, staged]);

  const reset = () => {
    setPreviewUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return null;
    });
    setFiles([]);
    setDims(null);
    setResult(null);
    setError(null);
    onFileChangeRef.current?.(null, null);
  };

  const allow = batchAllowance({ toolId, files, cap: batchCap, multiple, combine });
  // Ücretsizde toplu işlem sınırı: yalnız ilk dosya işlenir (engellenmez, önceden söylenir)
  const active = allow.limited ? files.slice(0, allow.process) : files;
  const ctx: ShellCtx = { files: active, file: active[0] ?? null, dims, previewUrl, setError };

  const doRun = async () => {
    setError(null);
    if (!noFile && !optionalFile && !files.length) {
      setError(tr ? "Önce bir görsel ekleyin." : "Add an image first.");
      return;
    }
    try {
      setBusy(true);
      if (noFile || (optionalFile && !files.length)) {
        const o = await run(null, ctx, 0);
        setResult({ out: o, ctx, outputs: [asFile(o)] });
      } else if (active.length === 1 || combine) {
        const o = await run(active[0]!, ctx, 0);
        setResult({ out: o, ctx, outputs: [asFile(o)] });
      } else {
        const entries: Record<string, Uint8Array> = {};
        const used = new Set<string>();
        const outputs: File[] = [];
        for (let i = 0; i < active.length; i++) {
          setProgress({ i: i + 1, n: active.length });
          // Tarayıcı ekranı yenileyebilsin (ilerleme sayısı görünsün, sayfa donmasın).
          await new Promise((r) => setTimeout(r, 0));
          const o = await run(active[i]!, ctx, i);
          let name = o.filename;
          let n = 2;
          while (used.has(name)) name = o.filename.replace(/(\.[^.]+)$/, `-${n++}$1`);
          used.add(name);
          outputs.push(asFile({ ...o, filename: name }));
          entries[name] = new Uint8Array(await o.blob.arrayBuffer());
        }
        const zip = zipSync(entries, { level: 0 });
        setResult({
          out: {
            blob: new Blob([zip as BlobPart], { type: "application/zip" }),
            filename: `${toolId}-${active.length}-dosya.zip`,
            note: tr ? `${active.length} dosya işlendi` : `${active.length} files processed`,
          },
          ctx,
          outputs,
        });
      }
    } catch (e) {
      const m = e instanceof Error ? e.message : "";
      if (m.startsWith("user:")) {
        setError(m.slice(5));
      } else if (m.startsWith("encode-unsupported")) {
        setError(
          tr
            ? "Tarayıcınız bu dosya türünü kaydedemiyor. Başka bir tür seçin (JPG her yerde çalışır)."
            : "Your browser cannot save this file type. Pick another (JPG works everywhere).",
        );
      } else {
        setError(tr ? "İşlem sırasında bir hata oluştu." : "Something went wrong.");
      }
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  if (result) {
    return (
      <ToolResultPanel
        ratingToolSlug={toolId}
        blob={result.out.blob}
        filename={result.out.filename}
        language={language}
        processedOnDevice
        hideOpen={result.out.blob.type === "application/zip"}
        onClose={() => setResult(null)}
      >
        {plainResult ? (result.out.note ? <div className="ph-result"><p className="ph-result__note">{result.out.note}</p></div> : null) : result.ctx.files.length === 1 && !result.ctx.files[0]!.type.includes("zip") ? (
          <PhotoResultSummary tr={tr} beforeUrl={result.ctx.previewUrl} afterBlob={result.out.blob} beforeBytes={result.ctx.files[0]!.size} beforeDims={result.ctx.dims}>
            {result.out.note && !/^\d+\s*[×x]\s*\d+\s*px$/i.test(result.out.note.trim()) ? <p className="ph-result__note">{result.out.note}</p> : null}
          </PhotoResultSummary>
        ) : (
          <div className="ph-result">
            {result.ctx.files.length > 0 ? <SizeGainTiles tr={tr} beforeBytes={result.ctx.files.reduce((sum, f) => sum + f.size, 0)} afterBytes={result.out.blob.size} /> : null}
            {result.out.note && !/^\d+\s*[×x]\s*\d+\s*px$/i.test(result.out.note.trim()) ? <p className="ph-result__note">{result.out.note}</p> : null}
          </div>
        )}
        {resultExtra?.(result.out, result.ctx)}
        <ProRemainingCard language={language} remaining={files.length - result.ctx.files.length} source={`photo_${toolId}`} />
        <ValueMomentNudge language={language} source={nudge ?? "photo_success"} />
      </ToolResultPanel>
    );
  }

  const runButton = (
    <button type="button" className={staged ? "nbtn nbtn--primary nbtn--lg nbs-run" : "primary-action"} data-busy={busy ? "true" : undefined} onClick={() => void doRun()} disabled={busy || (!noFile && !optionalFile && files.length === 0)}>
      {busy ? (
        <span className="inline-flex items-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin" />
          {tr ? busyLabel.tr : busyLabel.en}{progress ? ` ${progress.i} / ${progress.n}` : ""}
        </span>
      ) : (
        <span className="inline-flex items-center justify-center gap-2">
          {allow.limited ? (allow.process > 1 ? (tr ? `İlk ${allow.process} dosyayı işle` : `Process the first ${allow.process} files`) : tr ? "İlk dosyayı işle (ücretsiz)" : "Process the first file (free)") : tr ? runLabel.tr : runLabel.en}
          <ArrowRight className="ph-cta-arrow h-4 w-4" aria-hidden />
        </span>
      )}
    </button>
  );

  if (staged) {
    const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
    return (
      <PhotoStageContext.Provider value={previewSlot}>
        <div className="photo-skin nbs nbp" ref={stageRef}>
          {files.length > 0 ? (
          <div className={`nbs-bar nbs-bar--wide${files.length > 1 ? " nbs-bar--sum" : ""}`}>
            <div className="nbs-bar__thumb">
              {previewUrl ? <img src={previewUrl} alt="" className="h-full w-full object-cover" /> : <FileImage aria-hidden />}
            </div>
            <div className="nbs-bar__text">
              <p className="nbs-bar__name">{files.length > 1 ? <><span className="nb-count">{files.length}</span> {tr ? "Dosya Eklendi" : "Files Added"}</> : files[0]!.name}</p>
              <p className="nbs-bar__meta">{files.length === 1 && dims ? `${dims.w} × ${dims.h} px · ` : ""}{humanSize(totalBytes)}</p>
            </div>
            <FilePickButton accept={accept} multiple={multiple} disabled={busy} onFiles={(f) => void addFiles(f)} icon={<FilePlus2 />}>
              {multiple ? (tr ? "Ekle" : "Add") : tr ? "Değiştir" : "Change"}
            </FilePickButton>
            <Button variant="danger" size="sm" icon={<Trash2 />} disabled={busy} onClick={reset}>
              {tr ? "Kaldır" : "Remove"}
            </Button>
          </div>
          ) : null}
          <div className="nbp-split">
            <div className="nbp-preview" ref={setPreviewSlot} />
            <div className="nbp-panel tool-form">
              {extraBelowPreview}
              {children?.(ctx)}
              {allow.limited && <ProBatchNotice language={language} fileCount={files.length} freeCount={allow.process} toolName={tr ? "Bu araç" : "This tool"} source={`photo_${toolId}`} />}
              {error && (
                <p role="alert" className="field--full ph-alert ph-alert--error">
                  {error}
                </p>
              )}
              {runButton}
            </div>
          </div>
        </div>
      </PhotoStageContext.Provider>
    );
  }

  return (
    <div className="photo-skin">
      <div className="tool-form">
        {!noFile && (
          <WorkspaceUploadField
            toolId={toolId}
            language={language}
            accept={accept}
            multiple={multiple}
            disabled={busy}
            appendMode={files.length > 0}
            label={
              multiple
                ? tr ? "Görselleri buraya sürükle" : "Drag your images here"
                : tr ? "Görseli buraya sürükle" : "Drag your image here"
            }
            note={note ? (tr ? note.tr : note.en) : tr ? `JPG, PNG, WebP, HEIC · ${MAX_INPUT_MB} MB'a kadar` : `JPG, PNG, WebP, HEIC · up to ${MAX_INPUT_MB} MB`}
            hideHeader={describesTool}
            onFiles={(f) => void addFiles(f)}
          />
        )}

        {multiple && !combine && files.length === 0 && <ProBatchHint language={language} source={`photo_${toolId}`} />}

        {(files.length > 0 || noFile || optionalFile) && (
          <>
            {!noFile && !hidePreview && (
              <div className="field field--full" ref={settingsRef}>
                <span>{multiple ? (tr ? "Seçilen görseller" : "Selected images") : tr ? "Seçilen görsel" : "Selected image"}</span>
                <PhotoFileCard
                  tr={tr}
                  previewUrl={previewUrl}
                  name={files[0]?.name ?? ""}
                  count={files.length}
                  dims={dims}
                  bytes={files.reduce((sum, f) => sum + f.size, 0)}
                  onRemove={reset}
                />
                {extraBelowPreview}
              </div>
            )}
            {children?.(ctx)}
          </>
        )}

        {allow.limited && <ProBatchNotice language={language} fileCount={files.length} freeCount={allow.process} toolName={tr ? "Bu araç" : "This tool"} source={`photo_${toolId}`} />}

        {error && (
          <p role="alert" className="field--full ph-alert ph-alert--error">
            {error}
          </p>
        )}

        {runButton}
      </div>
    </div>
  );
}
