/**
 * VİDEO / SES ARAÇLARI ORTAK KABUĞU
 *
 * Fotoğraf araçlarıyla aynı iskelet: standart yükleme alanı, `.photo-skin` + `.tool-form`,
 * `.primary-action`, ortak sonuç ekranı. Kabuk dosya alma, bilgi okuma, sınır, ilerleme,
 * iptal, hata ve sonucu yönetir; araç yalnız ayarlarını ve işlemini tanımlar.
 */
import { FileListHead } from "../../common/FileListHead";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowRight, ArrowUp, FileAudio, FileImage, FileVideo, Loader2, FilePlus2, FileText, Plus, Trash2, X } from "lucide-react";
import type { Language } from "../../../i18n/landing";
import { WorkspaceUploadField } from "../../common/WorkspaceUploadField";
import { useToolPageContext } from "../../common/toolPageContext";
import { ToolResultPanel } from "../../common/ToolResultPanel";
import { ValueMomentNudge } from "../ValueMomentNudge";
import { usePhotoHandoff } from "../../../lib/usePhotoHandoff";
import { MEDIA_PLAN_LIMITS, formatMediaSize } from "../../../lib/mediaPlanLimits.mjs";
import { mediaPlan, useMediaPlan, type MediaPlanId } from "../../../lib/media/planLimits";
import { mediaLimits, setOutputHeightCap, type MediaLimits } from "../../../lib/media/limits";
import { currentTier, useCurrentTier } from "../../../lib/currentPlan";
import { AUDIO_DURATION_LIMITS, VIDEO_DURATION_LIMITS } from "../../../lib/planTiers";
import { durationOverSentence, resolutionCapSentence } from "../../../lib/planLimitCopy";
import { localizedPath } from "../../../seo/enSlugs.mjs";
import { MediaCancelled, MediaUserError, type MediaInfo, type RunOpts } from "../../../lib/media/types";
import { fmtSize, fmtTime } from "./kit";
import { Button } from "../../ui/button";
import { FilePickButton, useToolStage } from "../../ui/toolStage";

export type MediaKind = "video" | "audio" | "image" | "av" | "any";

export type ShellCtx = {
  tr: boolean;
  files: File[];
  file: File;
  info: MediaInfo | null;
  infos: (MediaInfo | null)[];
  url: string;
  urls: string[];
  limits: MediaLimits;
};

export type ShellOut = { blob: Blob; filename: string; note?: string; /** Sonuç ekranında ek içerik. */ extra?: ReactNode };

const EXT: Record<Exclude<MediaKind, "any" | "av">, RegExp> = {
  video: /\.(mp4|m4v|mov|mkv|webm|ts|3gp|3g2)$/i,
  audio: /\.(mp3|wav|m4a|m4r|aac|ogg|oga|opus|flac|weba|amr|aif|aiff)$/i,
  image: /\.(jpe?g|png|webp|gif|bmp|avif)$/i,
};

const LEGACY = /\.(avi|wmv|flv|mpg|mpeg|vob|rm|rmvb)$/i;

export function matchesKind(f: File, kind: MediaKind): boolean {
  if (kind === "any") return true;
  if (LEGACY.test(f.name)) return false;
  if (kind === "av") return matchesKind(f, "video") || matchesKind(f, "audio");
  return f.type.startsWith(`${kind}/`) || EXT[kind].test(f.name);
}

const ACCEPT: Record<MediaKind, string> = {
  video: "video/*,.mp4,.m4v,.mov,.mkv,.webm,.ts,.3gp",
  audio: "audio/*,.mp3,.wav,.m4a,.m4r,.aac,.ogg,.opus,.flac,.amr,.aiff",
  image: "image/png,image/jpeg,image/webp,image/gif,image/bmp",
  av: "video/*,audio/*,.mp4,.mov,.mkv,.webm,.mp3,.wav,.m4a,.aac,.ogg,.opus,.flac",
  any: "",
};

const NAMES: Record<MediaKind, { tr: [string, string, string]; en: [string, string, string] }> = {
  video: { tr: ["Videoyu buraya sürükle", "Videoları buraya sürükle", "MP4, MOV, MKV, WebM"], en: ["Drag your video here", "Drag your videos here", "MP4, MOV, MKV, WebM"] },
  audio: { tr: ["Ses dosyasını buraya sürükle", "Ses dosyalarını buraya sürükle", "MP3, WAV, M4A, OGG, FLAC"], en: ["Drag your audio file here", "Drag your audio files here", "MP3, WAV, M4A, OGG, FLAC"] },
  image: { tr: ["Görseli buraya sürükle", "Fotoğrafları buraya sürükle", "JPG, PNG, WebP"], en: ["Drag your image here", "Drag your photos here", "JPG, PNG, WebP"] },
  av: { tr: ["Videoyu ya da sesi buraya sürükle", "Dosyaları buraya sürükle", "MP4, MOV, MP3, WAV, M4A"], en: ["Drag a video or audio file here", "Drag your files here", "MP4, MOV, MP3, WAV, M4A"] },
  any: { tr: ["Dosyayı buraya sürükle", "Dosyaları buraya sürükle", ""], en: ["Drag your file here", "Drag your files here", ""] },
};

export function errorText(e: unknown, tr: boolean): string {
  if (e instanceof MediaUserError) return tr ? e.tr : e.en;
  const m = e instanceof Error ? `${e.name} ${e.message}` : String(e);
  if (/memory|allocation|RangeError|Array buffer|QuotaExceeded/i.test(m)) {
    return tr
      ? "Cihazınızın belleği bu dosyaya yetmedi. Daha kısa bir parça ya da daha küçük bir dosya deneyin; bilgisayarda deneyebilirsiniz."
      : "Your device ran out of memory. Try a shorter clip or a smaller file, or use a computer.";
  }
  if (/webcodecs|VideoEncoder|VideoDecoder|AudioEncoder|not supported|NotSupported/i.test(m)) {
    return tr
      ? "Tarayıcınız bu işlemi desteklemiyor. Güncel Chrome, Edge ya da Safari ile deneyin."
      : "Your browser does not support this. Try an up-to-date Chrome, Edge or Safari.";
  }
  return tr ? "İşlem tamamlanamadı. Dosyanın bozuk olmadığından emin olup yeniden deneyin." : "The operation failed. Make sure the file is not damaged and try again.";
}

type Props = {
  toolId: string;
  language: Language;
  kind: MediaKind;
  multiple?: boolean;
  minFiles?: number;
  /** Bilgi okuma kapalı (altyazı dosyası gibi). */
  noProbe?: boolean;
  accept?: string;
  filter?: (f: File) => boolean;
  /** Yükleme kutusu başlığı yerine. */
  dropText?: { tr: string; en: string };
  /** Kabuğun oynatıcısını gizle (araç kendi ön izlemesini çiziyorsa). */
  /** Dosya gerekmeden çalışır (kayıt araçları ayrı bileşendir; bu, kayıttan gelen dosya için). */
  initialFiles?: File[];
  children?: (ctx: ShellCtx) => ReactNode;
  /** Çalıştırmadan önce engel varsa metnini döndürür. */
  blocker?: (ctx: ShellCtx) => string | null;
  run: (ctx: ShellCtx, opts: RunOpts) => Promise<ShellOut>;
  runLabel: { tr: string; en: string };
  onFiles?: (files: File[], infos: (MediaInfo | null)[]) => void;
  /** Önizleme sahnesi: verilirse solda sahne, sağda tek ayar paneli kurulur. */
  stage?: (ctx: ShellCtx) => ReactNode;
  /** Yalnız sesi kullanan araç: video dosyasında da ses süre sınırı geçerli, çözünürlük sınırı uyarısı çıkmaz. */
  audioOnly?: boolean;
};

export function MediaShell({
  toolId, language, kind, multiple, minFiles = 1, noProbe, accept, filter, dropText, initialFiles, children, blocker, run, runLabel, onFiles, stage, audioOnly,
}: Props) {
  const tr = language === "tr";
  const { describesTool } = useToolPageContext();
  const [limits] = useState(mediaLimits);
  const plan = useMediaPlan();
  const tier = useCurrentTier();
  const batch = BATCH_TOOLS.has(toolId);
  const [blocked, setBlocked] = useState<Blocked | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const stageRef = useToolStage<HTMLDivElement>(files.length > 0);
  const [infos, setInfos] = useState<(MediaInfo | null)[]>([]);
  const [urls, setUrls] = useState<string[]>([]);
  const [reading, setReading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ShellOut | null>(null);
  const abort = useRef<AbortController | null>(null);
  const urlsRef = useRef<string[]>([]);
  urlsRef.current = urls;
  const work = useRef<HTMLDivElement>(null);
  const had = files.length > 0;
  // Dosya yüklenince çalışma alanı ekranın başına gelir: sahne, ayarlar ve ana düğme birlikte görünür.
  useEffect(() => {
    if (had) window.setTimeout(() => work.current?.scrollIntoView({ block: "start" }), 80);
  }, [had]);
  const onFilesRef = useRef(onFiles);
  onFilesRef.current = onFiles;
  const stateRef = useRef({ files, infos });
  stateRef.current = { files, infos };

  useEffect(() => () => {
    urlsRef.current.forEach((u) => URL.revokeObjectURL(u));
    abort.current?.abort();
  }, []);

  const addFiles = useCallback(
    async (incoming: File[]) => {
      setError(null);
      setBlocked(null);
      const ok = incoming.filter(filter ?? ((f) => matchesKind(f, kind)));
      if (!ok.length) {
        const legacy = incoming.some((f) => LEGACY.test(f.name));
        setError(
          legacy
            ? tr ? "AVI, WMV, FLV ve MPG dosyaları tarayıcıda açılamıyor. MP4, MOV, MKV ya da WebM ekleyin." : "AVI, WMV, FLV and MPG cannot be opened in the browser. Add MP4, MOV, MKV or WebM."
            : tr ? `Bu araç için uygun bir dosya ekleyin (${NAMES[kind].tr[2]}).` : `Please add a supported file (${NAMES[kind].en[2]}).`,
        );
        return;
      }
      let cur = stateRef.current;
      const many = multiple || batch;
      let chosen = many ? ok : [ok[0]!];
      const all = many ? [...cur.files, ...chosen] : chosen;
      const max = kind === "image" ? limits.maxImages : limits.maxFiles;
      if (multiple && !batch && all.length > max) {
        setError(tr ? `Tek seferde en çok ${max} dosya eklenebilir.` : `You can add up to ${max} files.`);
        return;
      }
      // Paket sınırı ile cihaz sınırı ayrı söylenir: bu cihazın kaldıramayacağı dosya için paket önerilmez.
      const media = kind !== "image" && kind !== "any";
      const planNow = mediaPlan();
      const heavy = chosen.filter((f) => !matchesKind(f, "image"));
      if (heavy.some((f) => f.size > limits.maxInputBytes) || (!batch && all.reduce((s, f) => s + f.size, 0) > limits.maxTotalBytes)) {
        const m = fmtSize(limits.maxInputBytes);
        setError(tr ? `Bu cihazda en çok ${m} dosya işlenebiliyor. Daha küçük bir dosya seçin ya da bilgisayardan deneyin.` : `This device can handle files up to ${m}. Pick a smaller file or use a computer.`);
        return;
      }
      if (media) {
        const allowed = chosen.filter((f) => f.size <= planNow.maxBytes);
        if (allowed.length < chosen.length) {
          setBlocked({ kind: "size" });
          if (!allowed.length) return;
          chosen = allowed;
        }
      }
      if (batch) {
        const room = Math.max(0, planNow.batch - cur.files.length);
        if (planNow.batch <= 1) {
          if (chosen.length + cur.files.length > 1 && chosen.length > 1) setBlocked({ kind: "batch" });
          // Tek dosyalık planda yeni dosya eskisinin yerine geçer.
          chosen = chosen.slice(0, 1);
          cur = { files: [], infos: [] };
        } else if (chosen.length > room) {
          setError(tr ? `Tek seferde en çok ${planNow.batch} dosya işlenebiliyor.` : `Up to ${planNow.batch} files at once.`);
          chosen = chosen.slice(0, room);
        }
        if ([...cur.files, ...chosen].reduce((s, f) => s + f.size, 0) > MAX_BATCH_BYTES) {
          setError(tr ? "Toplu işte dosyaların toplamı 3,9 GB'ı geçemez." : "A batch can total at most 3.9 GB.");
          return;
        }
        if (!chosen.length) return;
      }
      setReading(true);
      const read: (MediaInfo | null)[] = [];
      const kept: File[] = [];
      let problem: string | null = null;
      let tooLong: string | null = null;
      for (const f of chosen) {
        if (noProbe || kind === "image" || kind === "any" || matchesKind(f, "image")) {
          read.push(null);
          kept.push(f);
          continue;
        }
        try {
          const { probe } = await import("../../../lib/media/core");
          const info = await probe(f);
          if (kind === "video" && !info.video) throw new MediaUserError("Bu dosyada görüntü yok.", "This file has no video.");
          if (kind === "audio" && !info.audio) throw new MediaUserError("Bu dosyada ses yok.", "This file has no audio.");
          // Paket süre sınırı (panelden değişir): aşan dosya işleme girmeden önce sade bir cümleyle söylenir.
          const over = durationOverSentence({
            table: info.video && !audioOnly ? VIDEO_DURATION_LIMITS : AUDIO_DURATION_LIMITS,
            tier: currentTier(),
            language: tr ? "tr" : "en",
            kind: info.video && !audioOnly ? "video" : "audio",
            minutes: info.duration / 60,
          });
          if (over) {
            tooLong = over;
            continue;
          }
          read.push(info);
          kept.push(f);
        } catch (e) {
          problem = `${f.name}: ${errorText(e, tr)}`;
        }
      }
      setReading(false);
      if (tooLong) setBlocked({ kind: "duration", text: tooLong });
      if (problem) setError(problem);
      if (!kept.length) return;
      setResult(null);
      // Toplu araçta tek dosyalık paket: yeni dosya öncekinin yerini alır.
      const append = !!multiple || (batch && cur.files.length > 0);
      const nextFiles = append ? [...cur.files, ...kept] : kept;
      const nextInfos = append ? [...cur.infos, ...read] : read;
      stateRef.current = { files: nextFiles, infos: nextInfos };
      setFiles(nextFiles);
      setInfos(nextInfos);
      setUrls((old) => {
        if (!append) old.forEach((u) => URL.revokeObjectURL(u));
        const fresh = kept.map((f) => URL.createObjectURL(f));
        return append ? [...old, ...fresh] : fresh;
      });
      onFilesRef.current?.(nextFiles, nextInfos);
    },
    [filter, kind, multiple, limits, tr, noProbe, batch, audioOnly],
  );

  usePhotoHandoff(toolId, (incoming) => void addFiles(incoming));

  const initialDone = useRef(false);
  useEffect(() => {
    if (initialFiles?.length && !initialDone.current) {
      initialDone.current = true;
      void addFiles(initialFiles);
    }
  }, [initialFiles, addFiles]);

  const reorder = (from: number, to: number) => {
    const swap = <T,>(a: T[]) => {
      const n = a.slice();
      [n[from], n[to]] = [n[to]!, n[from]!];
      return n;
    };
    setFiles(swap);
    setInfos(swap);
    setUrls(swap);
  };
  const remove = (i: number) => {
    URL.revokeObjectURL(urls[i]!);
    const nf = files.filter((_, k) => k !== i);
    const ni = infos.filter((_, k) => k !== i);
    setFiles(nf);
    setInfos(ni);
    setUrls((u) => u.filter((_, k) => k !== i));
    setError(null);
    onFilesRef.current?.(nf, ni);
  };

  const ctx: ShellCtx | null = files.length && urls.length === files.length
    ? { tr, files, file: files[0]!, info: infos[0] ?? null, infos, url: urls[0]!, urls, limits }
    : null;
  const stop = ctx ? blocker?.(ctx) ?? null : null;
  const enough = files.length >= (multiple ? minFiles : 1);
  const stageNode = ctx && stage ? stage(ctx) : null;
  const batching = batch && files.length > 1;
  // Çıktı çözünürlüğü sınırı: paketin sınırını aşan bir video varsa işlemeden ÖNCE söylenir (engelleme yok, küçültülerek işlenir).
  const resNote = (() => {
    for (const inf of infos) {
      if (!inf?.video || audioOnly) continue;
      const s = resolutionCapSentence({ table: VIDEO_DURATION_LIMITS, tier, language: tr ? "tr" : "en", sourceHeight: Math.min(inf.video.width, inf.video.height) });
      if (s) return s;
    }
    return null;
  })();
  /** İkinci dosya alamayan durum: büyük yükleme kutusu yerine tek satır (Değiştir, sil). */
  const single = !multiple && !(batch && plan.batch > 1);
  /** Girdi dosyaları için geçerli boyut: paket ile cihazın küçüğü. */
  const maxBytes = kind === "image" || kind === "any" ? limits.maxInputBytes : Math.min(plan.maxBytes, limits.maxInputBytes);

  const doRun = async () => {
    if (!ctx || stop) return;
    setError(null);
    setBusy(true);
    setProgress(0);
    // Çıktı çözünürlüğü sınırı bu paketin değeriyle ayarlanır (aşan çıktı oranı bozulmadan küçültülür).
    setOutputHeightCap(VIDEO_DURATION_LIMITS[tier].maxHeightPx);
    const ac = new AbortController();
    abort.current = ac;
    // Telefon ekranı kapanıp işlem yarıda kalmasın.
    const lock = await (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request("screen").catch(() => null);
    try {
      let last = 0;
      const onProgress = (p: number) => {
        const now = performance.now();
        if (now - last > 120 || p >= 1) {
          last = now;
          setProgress(Math.min(1, Math.max(0, p)));
        }
      };
      let out: ShellOut;
      if (!batching) out = await run(ctx, { signal: ac.signal, onProgress });
      else {
        // Toplu işlem: dosyalar aynı ayarla SIRAYLA işlenir (bellek tek dosya kadar kalır).
        const done: { name: string; blob: Blob }[] = [];
        const failed: string[] = [];
        for (let i = 0; i < files.length; i++) {
          const one: ShellCtx = { ...ctx, files: [files[i]!], file: files[i]!, infos: [infos[i] ?? null], info: infos[i] ?? null, urls: [urls[i]!], url: urls[i]! };
          try {
            const why = blocker?.(one);
            if (why) throw new MediaUserError(why, why);
            const r = await run(one, { signal: ac.signal, onProgress: (p) => onProgress((i + p) / files.length) });
            let name = r.filename;
            for (let n = 2; done.some((d) => d.name === name); n++) name = r.filename.replace(/(\.[^.]+)?$/, `-${n}$1`);
            done.push({ name, blob: r.blob });
          } catch (e) {
            if (e instanceof MediaCancelled || ac.signal.aborted) throw e;
            failed.push(`${files[i]!.name}: ${errorText(e, tr)}`);
          }
        }
        if (!done.length) throw new MediaUserError(failed.join(" "), failed.join(" "));
        const { zipBlobs } = await import("../../../lib/media/disk");
        const note = (tr ? `${done.length} dosya hazır` : `${done.length} files ready`) + (failed.length ? (tr ? `. İşlenemeyen: ${failed.join("; ")}` : `. Failed: ${failed.join("; ")}`) : "");
        out = { blob: await zipBlobs(done), filename: tr ? "toplu-sonuclar.zip" : "batch-results.zip", note };
      }
      if (!ac.signal.aborted) setResult(out);
    } catch (e) {
      if (!(e instanceof MediaCancelled) && !ac.signal.aborted) {
        console.error(e);
        setError(errorText(e, tr));
      }
    } finally {
      void lock?.release().catch(() => {});
      setBusy(false);
      abort.current = null;
    }
  };

  if (result) {
    return <MediaResult toolId={toolId} language={language} out={result} originals={files} onClose={() => setResult(null)} />;
  }

  const names = NAMES[kind][tr ? "tr" : "en"];
  const maxText = fmtSize(maxBytes).replace(/\.0+(?= )/, "");
  const limitText = (tr ? `En fazla ${maxText}` : `Up to ${maxText}`) + (batch && plan.batch > 1 ? (tr ? ` · tek seferde ${plan.batch} dosya` : ` · ${plan.batch} files at once`) : "") + (tr ? " · cihazınızda işlenir" : " · processed on your device");
  return (
    <div ref={stageRef} className={`photo-skin${files.length > 0 ? " nbs" : ""}`} data-tool={toolId}>
      <div ref={work} className={`tool-form ${stageNode ? "vt-work" : ""}`}>
        {stageNode ? <div className="field--full vt-work__stage" data-stage>{stageNode}</div> : null}
        <div className={stageNode ? "field--full vt-work__panel" : "vt-work__flow"} data-panel>
        {single && files.length === 1 ? (
          <ul className="field--full vt-files" data-onefile onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (!busy) void addFiles(Array.from(e.dataTransfer.files)); }}>
            <FileRow
              file={files[0]!}
              info={infos[0] ?? null}
              url={urls[0]}
              tr={tr}
              accept={accept ?? ACCEPT[kind]}
              onReplace={busy ? undefined : (f) => void addFiles(f)}
              onRemove={busy ? undefined : () => remove(0)}
            />
          </ul>
        ) : (
        <WorkspaceUploadField
          toolId={toolId}
          language={language}
          accept={accept ?? ACCEPT[kind]}
          multiple={multiple || (batch && (plan.batch > 1 || files.length === 0))}
          disabled={busy}
          appendMode={files.length > 0}
          label={dropText ? (tr ? dropText.tr : dropText.en) : multiple ? names[1] : names[0]}
          limitLabel={() => limitText}
          hideHeader={describesTool}
          onFiles={(f) => void addFiles(f)}
        />
        )}

        {reading && (
          <p className="field--full vt-reading" role="status">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {tr ? "Dosya okunuyor…" : "Reading the file…"}
          </p>
        )}

        {files.length > 0 && !(single && files.length === 1) && (
          <>
          {files.length > 1 ? <FileListHead count={files.length} language={language} className="field--full" /> : null}
          <ul className="field--full vt-files">
            {files.map((f, i) => (
              <FileRow
                key={`${f.name}-${f.size}-${i}`}
                file={f}
                info={infos[i] ?? null}
                url={urls[i]}
                tr={tr}
                index={(multiple || batching) && files.length > 1 ? i : undefined}
                onUp={multiple && i > 0 ? () => reorder(i, i - 1) : undefined}
                onDown={multiple && i < files.length - 1 ? () => reorder(i, i + 1) : undefined}
                onRemove={busy ? undefined : () => remove(i)}
              />
            ))}
          </ul>
          </>
        )}


        {blocked && <PlanCard kind={blocked.kind} text={blocked.text} plan={plan.id} tr={tr} />}
        {resNote && <PlanCard kind="resolution" text={resNote} plan={plan.id} tr={tr} />}

        {ctx && children?.(ctx)}

        {stop && <p role="note" className="field--full vt-note">{stop}</p>}

        {error && (
          <p role="alert" className="field--full ph-alert ph-alert--error">
            {error}
          </p>
        )}

        {busy ? (
          <div className="field--full vt-progress" role="status">
            <div className="vt-progress__head">
              <span className="inline-flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" aria-hidden />{tr ? "İşleniyor, sayfayı kapatmayın" : "Working, keep this page open"}</span>
              <strong>%{Math.round(progress * 100)}</strong>
            </div>
            <div className="vt-progress__bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}><i style={{ width: `${progress * 100}%` }} /></div>
            <button type="button" className="vt-cancel" onClick={() => abort.current?.abort()}>
              <X className="h-4 w-4" aria-hidden /> {tr ? "İptal et" : "Cancel"}
            </button>
          </div>
        ) : (
          <button type="button" className="nbtn nbtn--primary nbtn--lg nbs-run" data-run onClick={() => void doRun()} disabled={!ctx || !enough || !!stop || reading}>
            <span className="inline-flex items-center justify-center gap-2">
              {tr ? runLabel.tr : runLabel.en}
              <ArrowRight className="ph-cta-arrow h-4 w-4" aria-hidden />
            </span>
          </button>
        )}
        {files.length > 0 && !enough && multiple && (
          <p className="field--full vt-note"><Plus className="h-4 w-4 shrink-0" aria-hidden /> {tr ? `En az ${minFiles} dosya ekleyin.` : `Add at least ${minFiles} files.`}</p>
        )}
        </div>
      </div>
    </div>
  );
}

/** Aynı ayarla birden çok dosyaya uygulanabilen araçlar (Pro ve İşletme'de toplu işlem). */
export const BATCH_TOOLS: ReadonlySet<string> = new Set([
  "video-sikistirma", "video-donusturucu", "mov-mp4-cevirme", "webm-mp4-cevirme", "mkv-mp4-cevirme", "video-boyutlandirma",
  "video-fps-degistirme", "video-bilgi-silme", "videodan-ses-cikarma", "video-ses-kaldirma", "video-ses-yukseltme",
  "video-dondurme", "video-hizlandirma", "video-ters-cevirme", "video-renk-ayari", "video-tekrarlama",
  "videoya-yazi-ekleme", "videoya-filigran-ekleme", "altyazi-donusturucu", "ses-donusturucu", "m4a-mp3-cevirme",
  "wav-mp3-cevirme", "whatsapp-ses-mp3-cevirme", "ses-sikistirma", "ses-yukseltme", "ses-hizi-degistirme",
  "ses-degistirici", "ses-ters-cevirme", "sessizlik-silme", "gurultu-azaltma",
]);
/** ZIP biçimi 4 GB'ın üstünü taşımaz; toplu işte toplam bununla sınırlıdır. */
const MAX_BATCH_BYTES = 3.9 * 1024 * 1024 * 1024;

type Blocked = { kind: "size" | "batch" | "duration"; /** Hazır cümle (süre sınırı); yoksa ilgili türün standart cümlesi. */ text?: string };

/** Sınır aşıldığında tek, kibar kart: geri sayım ya da baskı yok. */
function PlanCard({ kind, plan, tr, text: given }: { kind: Blocked["kind"] | "resolution"; plan: MediaPlanId; tr: boolean; text?: string }) {
  const guest = plan === "GUEST";
  const text = given ? given : kind === "batch"
    ? tr ? `Birden çok dosyayı tek seferde işlemek Plus (${MEDIA_PLAN_LIMITS.PLUS.batchLimit} dosya), Pro (${MEDIA_PLAN_LIMITS.PRO.batchLimit}) ve İşletme (${MEDIA_PLAN_LIMITS.BUSINESS.batchLimit}) paketlerinde. İlk dosyanız eklendi, onu şimdi işleyebilirsiniz.` : `Processing several files at once is part of Plus (${MEDIA_PLAN_LIMITS.PLUS.batchLimit} files), Pro (${MEDIA_PLAN_LIMITS.PRO.batchLimit}) and Business (${MEDIA_PLAN_LIMITS.BUSINESS.batchLimit}). Your first file was added and you can process it now.`
    : guest
      ? tr ? `Üye olmadan dosya başına en fazla ${formatMediaSize(MEDIA_PLAN_LIMITS.GUEST.fileSizeLimitMB)}. Ücretsiz üye olun, ${formatMediaSize(MEDIA_PLAN_LIMITS.FREE.fileSizeLimitMB)}'a kadar işleyin.` : `Without an account files can be up to ${formatMediaSize(MEDIA_PLAN_LIMITS.GUEST.fileSizeLimitMB)}. Join free to process up to ${formatMediaSize(MEDIA_PLAN_LIMITS.FREE.fileSizeLimitMB)}.`
      : plan === "FREE"
        ? tr ? `Ücretsiz üyelikte dosya başına en fazla ${formatMediaSize(MEDIA_PLAN_LIMITS.FREE.fileSizeLimitMB)}. Başlangıç ${formatMediaSize(MEDIA_PLAN_LIMITS.STARTER.fileSizeLimitMB)}, Plus ${formatMediaSize(MEDIA_PLAN_LIMITS.PLUS.fileSizeLimitMB)}, Pro ${formatMediaSize(MEDIA_PLAN_LIMITS.PRO.fileSizeLimitMB)}.` : `Free accounts go up to ${formatMediaSize(MEDIA_PLAN_LIMITS.FREE.fileSizeLimitMB)} per file. Starter ${formatMediaSize(MEDIA_PLAN_LIMITS.STARTER.fileSizeLimitMB)}, Plus ${formatMediaSize(MEDIA_PLAN_LIMITS.PLUS.fileSizeLimitMB)}, Pro ${formatMediaSize(MEDIA_PLAN_LIMITS.PRO.fileSizeLimitMB)}.`
        : tr ? `Paketinizde dosya başına en fazla ${formatMediaSize(mediaPlan().maxBytes / (1024 * 1024))}. Daha büyük dosyalar için üst paketlere bakın.` : `Your plan goes up to ${formatMediaSize(mediaPlan().maxBytes / (1024 * 1024))} per file. See higher plans for larger files.`;
  return (
    <div className="field--full ph-alert ph-alert--warn" role="note" data-plan-card={kind}>
      <span className="flex-1">{text}</span>
      {given ? (
        <a className="underline underline-offset-2 whitespace-nowrap" href={localizedPath("/pricing", tr ? "tr" : "en")} target="_blank" rel="noopener">{tr ? "Paketleri gör" : "See plans"}</a>
      ) : (
        <a className="underline underline-offset-2 whitespace-nowrap" href={guest ? "/register" : "/?upgrade=1"}>{guest ? (tr ? "Ücretsiz üye ol" : "Join free") : tr ? "Paketleri gör" : "See plans"}</a>
      )}
    </div>
  );
}

function FileRow({
  file, info, url, tr, index, onUp, onDown, onRemove, onReplace, accept,
}: {
  file: File; info: MediaInfo | null; url?: string; tr: boolean; index?: number; onUp?: () => void; onDown?: () => void; onRemove?: () => void;
  onReplace?: (files: File[]) => void; accept?: string;
}) {
  const image = matchesKind(file, "image");
  const Icon = info?.video ? FileVideo : image ? FileImage : /\.(srt|vtt)$/i.test(file.name) ? FileText : FileAudio;
  return (
    <li className={onReplace && !onUp && !onDown ? "nbs-bar nbs-bar--wide vt-bar" : "ph-file vt-file"}>
      {index != null ? <span className="vt-file__no">{index + 1}</span> : null}
      <div className={onReplace && !onUp && !onDown ? "nbs-bar__thumb" : "ph-file__thumb"}>
        {image && url ? <img src={url} alt="" /> : info?.video && url ? <video src={`${url}#t=0.1`} muted preload="metadata" /> : <Icon className="h-7 w-7" aria-hidden />}
      </div>
      {onReplace && !onUp && !onDown ? (
        <>
          <div className="nbs-bar__text">
            <p className="nbs-bar__name">{file.name}</p>
            <p className="nbs-bar__meta">{[info ? fmtTime(info.duration, false) : null, info?.video ? `${info.video.width}×${info.video.height}` : null, fmtSize(file.size)].filter(Boolean).join(" · ")}</p>
          </div>
          <FilePickButton accept={accept ?? "*/*"} onFiles={onReplace} icon={<FilePlus2 />}>{tr ? "Değiştir" : "Replace"}</FilePickButton>
          {onRemove ? <Button variant="danger" size="sm" icon={<Trash2 />} onClick={onRemove}>{tr ? "Kaldır" : "Remove"}</Button> : null}
        </>
      ) : (
        <>
          <div className="min-w-0 flex-1">
            <p className="ph-file__name">{file.name}</p>
            <div className="ph-file__chips">
              {info ? <span className="ph-chip">{fmtTime(info.duration, false)}</span> : null}
              {info?.video ? <span className="ph-chip">{info.video.width}×{info.video.height}</span> : null}
              <span className="ph-chip ph-chip--soft">{fmtSize(file.size)}</span>
            </div>
          </div>
          {onUp ? <button type="button" onClick={onUp} className="ph-iconbtn" aria-label={tr ? "Yukarı taşı" : "Move up"}><ArrowUp className="h-4 w-4" aria-hidden /></button> : null}
          {onDown ? <button type="button" onClick={onDown} className="ph-iconbtn" aria-label={tr ? "Aşağı taşı" : "Move down"}><ArrowDown className="h-4 w-4" aria-hidden /></button> : null}
          {onRemove ? <button type="button" onClick={onRemove} className="ph-iconbtn ph-iconbtn--danger" aria-label={tr ? "Kaldır" : "Remove"}><Trash2 className="h-4 w-4" aria-hidden /></button> : null}
        </>
      )}
    </li>
  );
}

/** İş bitti ekranı: ortak sonuç paneli + çıktının oynatıcısı + boyut + sıradaki araçlar. */
/**
 * Önizleme YALNIZ görerek/dinleyerek seçim yapılan araçlarda (ve yeni kayıtta) gösterilir.
 * Diğerlerinde (sıkıştırma, dönüştürme vb.) küçük dosya kartı ile sonuç paneli yeter.
 */
export const PREVIEW_TOOLS: ReadonlySet<string> = new Set([
  "video-kesme", "video-kirpma", "video-dondurme", "video-renk-ayari", "video-bulaniklastirma",
  "videoya-yazi-ekleme", "videoya-filigran-ekleme", "videoya-altyazi-ekleme",
  "videodan-gif-yapma", "videodan-fotograf-alma", "ses-kesme", "zil-sesi-yapma",
  "ekran-kaydi", "kamera-kaydi", "ses-kaydi",
]);

const COMPARE_TOOLS: ReadonlySet<string> = new Set([
  "video-sikistirma", "ses-sikistirma", "video-donusturucu", "mov-mp4-cevirme", "webm-mp4-cevirme", "mkv-mp4-cevirme",
  "video-boyutlandirma", "video-fps-degistirme", "ses-donusturucu", "m4a-mp3-cevirme", "wav-mp3-cevirme", "whatsapp-ses-mp3-cevirme",
]);

export function MediaResult({ toolId, language, out, originals, onClose }: { toolId: string; language: Language; out: ShellOut; originals: File[]; onClose: () => void }) {
  const tr = language === "tr";
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const u = URL.createObjectURL(out.blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [out.blob]);
  const type = out.blob.type;
  const preview = PREVIEW_TOOLS.has(toolId);
  const [duration, setDuration] = useState<number | null>(null);
  useEffect(() => {
    if (preview || !/^(audio|video)\//.test(out.blob.type)) return;
    let alive = true;
    void import("../../../lib/media/core").then(({ probe }) => probe(out.blob)).then((i) => alive && setDuration(i.duration)).catch(() => {});
    return () => void (alive = false);
  }, [out.blob, preview]);
  const before = originals.reduce((s, f) => s + f.size, 0);
  const saved = before - out.blob.size;
  // Eski ve yeni boyut yalnız aynı dosyanın yeni hâli üretilen araçlarda anlamlı.
  const compare = before > 0 && COMPARE_TOOLS.has(toolId);
  return (
    <ToolResultPanel hidePrint ratingToolSlug={toolId} blob={out.blob} filename={out.filename} language={language} processedOnDevice onClose={onClose}>
      <div className="ph-result" data-result data-result-name={out.filename} data-result-size={out.blob.size}>
        {preview && url && type.startsWith("video/") ? <video className="vt-player" src={url} controls playsInline /> : null}
        {preview && url && type.startsWith("audio/") ? <audio className="w-full" src={url} controls /> : null}
        {preview && url && type.startsWith("image/") ? <img className="vt-player" src={url} alt="" /> : null}
        {url && <a className="vt-hidden" data-result-link href={url} download={out.filename}>{out.filename}</a>}
        <div className="flex flex-wrap items-center justify-center gap-2">
          {duration != null ? <span className="ph-chip">{fmtTime(duration, false)}</span> : null}
          {compare ? <span className="ph-chip">{tr ? "Önce" : "Before"}: {fmtSize(before)}</span> : null}
          <span className="ph-chip ph-chip--accent">{compare ? `${tr ? "Sonra" : "After"}: ` : ""}{fmtSize(out.blob.size)}</span>
          {compare && saved > before * 0.02 ? <span className="ph-chip vt-chip--good">%{Math.round((saved / before) * 100)} {tr ? "daha küçük" : "smaller"}</span> : null}
        </div>
        {out.note ? <p className="ph-result__note">{out.note}</p> : null}
        {out.extra}
      </div>
      <ValueMomentNudge language={language} source="video_success" />
    </ToolResultPanel>
  );
}
