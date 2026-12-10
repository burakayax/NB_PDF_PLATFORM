/**
 * VİDEO / SES ARAÇLARI ORTAK KABUĞU
 *
 * Fotoğraf araçlarıyla aynı iskelet: standart yükleme alanı, `.photo-skin` + `.tool-form`,
 * `.primary-action`, ortak sonuç ekranı. Kabuk dosya alma, bilgi okuma, sınır, ilerleme,
 * iptal, hata ve sonucu yönetir; araç yalnız ayarlarını ve işlemini tanımlar.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowRight, ArrowUp, FileAudio, FileImage, FileVideo, Loader2, FileText, Plus, Trash2, X } from "lucide-react";
import type { Language } from "../../../i18n/landing";
import { WorkspaceUploadField } from "../../common/WorkspaceUploadField";
import { useToolPageContext } from "../../common/toolPageContext";
import { ToolResultPanel } from "../../common/ToolResultPanel";
import { ValueMomentNudge } from "../ValueMomentNudge";
import { usePhotoHandoff } from "../../../lib/usePhotoHandoff";
import { mediaLimits, type MediaLimits } from "../../../lib/media/limits";
import { MediaCancelled, MediaUserError, type MediaInfo, type RunOpts } from "../../../lib/media/types";
import { fmtSize, fmtTime } from "./kit";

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
};

export function MediaShell({
  toolId, language, kind, multiple, minFiles = 1, noProbe, accept, filter, dropText, initialFiles, children, blocker, run, runLabel, onFiles,
}: Props) {
  const tr = language === "tr";
  const { describesTool } = useToolPageContext();
  const [limits] = useState(mediaLimits);
  const [files, setFiles] = useState<File[]>([]);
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
      const cur = stateRef.current;
      const chosen = multiple ? ok : [ok[0]!];
      const all = multiple ? [...cur.files, ...chosen] : chosen;
      const max = kind === "image" ? limits.maxImages : limits.maxFiles;
      if (multiple && all.length > max) {
        setError(tr ? `Tek seferde en çok ${max} dosya eklenebilir.` : `You can add up to ${max} files.`);
        return;
      }
      if (chosen.some((f) => f.size > limits.maxInputBytes) || all.reduce((s, f) => s + f.size, 0) > limits.maxTotalBytes) {
        const m = fmtSize(limits.maxInputBytes);
        setError(tr ? `Bu cihazda en çok ${m} dosya işlenebiliyor. Daha küçük bir dosya seçin ya da bilgisayardan deneyin.` : `This device can handle files up to ${m}. Pick a smaller file or use a computer.`);
        return;
      }
      setReading(true);
      const read: (MediaInfo | null)[] = [];
      const kept: File[] = [];
      let problem: string | null = null;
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
          read.push(info);
          kept.push(f);
        } catch (e) {
          problem = `${f.name}: ${errorText(e, tr)}`;
        }
      }
      setReading(false);
      if (problem) setError(problem);
      if (!kept.length) return;
      setResult(null);
      const nextFiles = multiple ? [...cur.files, ...kept] : kept;
      const nextInfos = multiple ? [...cur.infos, ...read] : read;
      stateRef.current = { files: nextFiles, infos: nextInfos };
      setFiles(nextFiles);
      setInfos(nextInfos);
      setUrls((old) => {
        if (!multiple) old.forEach((u) => URL.revokeObjectURL(u));
        const fresh = kept.map((f) => URL.createObjectURL(f));
        return multiple ? [...old, ...fresh] : fresh;
      });
      onFilesRef.current?.(nextFiles, nextInfos);
    },
    [filter, kind, multiple, limits, tr, noProbe],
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

  const doRun = async () => {
    if (!ctx || stop) return;
    setError(null);
    setBusy(true);
    setProgress(0);
    const ac = new AbortController();
    abort.current = ac;
    // Telefon ekranı kapanıp işlem yarıda kalmasın.
    const lock = await (navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request("screen").catch(() => null);
    try {
      let last = 0;
      const out = await run(ctx, {
        signal: ac.signal,
        onProgress: (p) => {
          const now = performance.now();
          if (now - last > 120 || p >= 1) {
            last = now;
            setProgress(Math.min(1, Math.max(0, p)));
          }
        },
      });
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
  const maxText = fmtSize(limits.maxInputBytes).replace(".00", "");
  return (
    <div className="photo-skin" data-tool={toolId}>
      <div className="tool-form">
        <WorkspaceUploadField
          toolId={toolId}
          language={language}
          accept={accept ?? ACCEPT[kind]}
          multiple={multiple}
          disabled={busy}
          appendMode={files.length > 0}
          label={dropText ? (tr ? dropText.tr : dropText.en) : multiple ? names[1] : names[0]}
          limitLabel={() => (tr ? `${maxText}'a kadar ücretsiz` : `Free up to ${maxText}`).replace("MB'a", "MB'a").replace("GB'a", "GB'a")}
          hideHeader={describesTool}
          onFiles={(f) => void addFiles(f)}
        />

        {reading && (
          <p className="field--full vt-reading" role="status">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {tr ? "Dosya okunuyor…" : "Reading the file…"}
          </p>
        )}

        {files.length > 0 && (
          <ul className="field--full vt-files">
            {files.map((f, i) => (
              <FileRow
                key={`${f.name}-${f.size}-${i}`}
                file={f}
                info={infos[i] ?? null}
                url={urls[i]}
                tr={tr}
                index={multiple && files.length > 1 ? i : undefined}
                onUp={multiple && i > 0 ? () => reorder(i, i - 1) : undefined}
                onDown={multiple && i < files.length - 1 ? () => reorder(i, i + 1) : undefined}
                // Tek dosyalık araçta "Dosya değiştir" zaten var; ayrıca silme düğmesi gerekmez.
                onRemove={busy || !multiple ? undefined : () => remove(i)}
              />
            ))}
          </ul>
        )}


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
          <button type="button" className="primary-action" data-run onClick={() => void doRun()} disabled={!ctx || !enough || !!stop || reading}>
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
  );
}

function FileRow({
  file, info, url, tr, index, onUp, onDown, onRemove,
}: {
  file: File; info: MediaInfo | null; url?: string; tr: boolean; index?: number; onUp?: () => void; onDown?: () => void; onRemove?: () => void;
}) {
  const image = matchesKind(file, "image");
  const Icon = info?.video ? FileVideo : image ? FileImage : /\.(srt|vtt)$/i.test(file.name) ? FileText : FileAudio;
  return (
    <li className="ph-file vt-file">
      {index != null ? <span className="vt-file__no">{index + 1}</span> : null}
      <div className="ph-file__thumb">
        {image && url ? <img src={url} alt="" /> : info?.video && url ? <video src={`${url}#t=0.1`} muted preload="metadata" /> : <Icon className="h-7 w-7" aria-hidden />}
      </div>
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
    <ToolResultPanel ratingToolSlug={toolId} blob={out.blob} filename={out.filename} language={language} processedOnDevice onClose={onClose}>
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
