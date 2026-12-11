/** GIF, kare alma, fotoğraflardan video, sesten video. */
import { Compare, LiveCanvas, identity } from "./stage";
import { useRef, useState, useEffect } from "react";
import { Camera, Disc3, Film, Image as ImageIcon, Images, Music, Repeat2, Scaling, Timer, Gauge, Sparkles } from "lucide-react";
import { zipSync } from "fflate";
import { GIFEncoder, applyPalette, quantize } from "gifenc";
import { decompressFrames, parseGIF } from "gifuct-js";
import { MediaShell, type ShellCtx } from "./MediaShell";
import { Key, Keys, Pick, baseName, fmtTime } from "./kit";
import { FormatText, longerThan, named, type ToolProps } from "./shared";
import * as dsp from "../../../lib/media/audioDsp";
import { decodePcm } from "../../../lib/media/convert";
import { compose, openClip } from "../../../lib/media/compose";
import { even } from "../../../lib/media/core";
import { obscure } from "../../../lib/media/draw";
import { MediaCancelled, MediaUserError, type Pcm, type RunOpts } from "../../../lib/media/types";

const part = (opts: RunOpts, from: number, to: number): RunOpts => ({ signal: opts.signal, onProgress: (p) => opts.onProgress?.(from + (to - from) * p) });
const tick = () => new Promise((r) => setTimeout(r, 0));

export function VideoToGifTool({ language }: ToolProps) {
  const tr = language === "tr";
  const [range, setRange] = useState({ start: 0, end: 0 });
  const [width, setWidth] = useState(480);
  const [fps, setFps] = useState(12);
  return (
    <MediaShell
      toolId="videodan-gif-yapma"
      language={language}
      kind="video"
      onFiles={(_, infos) => setRange({ start: 0, end: Math.min(5, infos[0]?.duration ?? 0) })}
      runLabel={{ tr: "GIF Yap", en: "Make GIF" }}
      blocker={(ctx) => (range.end - range.start > ctx.limits.maxGifSec + 0.05 ? (tr ? `GIF için en fazla ${ctx.limits.maxGifSec} saniye seçin.` : `Select at most ${ctx.limits.maxGifSec} seconds for a GIF.`) : null)}
      run={async (ctx, opts) => {
        const v = ctx.info!.video!;
        const w = even(Math.min(width, v.width));
        const h = even((w * v.height) / v.width);
        const clip = await openClip(ctx.file, { width: w, height: h, fit: "contain" });
        try {
          const count = Math.max(2, Math.round((range.end - range.start) * fps));
          const gif = GIFEncoder();
          const canvas = new OffscreenCanvas(w, h);
          const c = canvas.getContext("2d", { willReadFrequently: true })!;
          // Süre 10 ms katlarına yuvarlanırken birikmesin (GIF'in zaman birimi).
          let written = 0;
          let i = 0;
          for await (const frame of clip.frames(Array.from({ length: count }, (_, k) => range.start + k / fps))) {
            if (opts.signal?.aborted) throw new MediaCancelled();
            if (frame) c.drawImage(frame, 0, 0, w, h);
            const { data } = c.getImageData(0, 0, w, h);
            const palette = quantize(data, 256);
            const next = Math.round(((i + 1) * 100) / fps) * 10;
            gif.writeFrame(applyPalette(data, palette), w, h, { palette, delay: next - written, repeat: 0 });
            written = next;
            i++;
            opts.onProgress?.(i / count);
            await tick();
          }
          gif.finish();
          return { blob: new Blob([gif.bytes() as BlobPart], { type: "image/gif" }), filename: named(ctx.file, "gif", "gif"), note: `${w}×${h} · ${fps} FPS · ${fmtTime(count / fps)}` };
        } finally {
          clip.close();
        }
      }}
      stage={(ctx) => {
        const v = ctx.info!.video!;
        const w = even(Math.min(width, v.width));
        const h = even((w * v.height) / v.width);
        return <Compare file={ctx.file} url={ctx.url} lang={language} view={identity(w, h)} fps={fps} silent
          range={{ start: range.start, end: range.end || ctx.info!.duration, mode: "keep", onChange: (start, end) => setRange({ start, end }) }}
          hint={tr ? "GIF olacak kısmı tutamaklarla seçin." : "Pick the part for the GIF with the handles."} />;
      }}
    >
      {(ctx) => (
        <>
          <Keys>
            <Pick lang={language} label={tr ? "Genişlik" : "Width"} icon={<Scaling className="h-6 w-6" />} value={width} onChange={setWidth} valueText={`${Math.min(width, ctx.info!.video!.width)} px`}
              options={[240, 320, 480, 640, 800].filter((n) => n <= Math.max(240, ctx.info!.video!.width)).map((n) => ({ id: n, text: `${n} px`, hint: n === 320 ? (tr ? "Mesajlaşma için" : "For chats") : n === 800 ? (tr ? "Büyük dosya" : "Large file") : undefined, visual: <FormatText t={String(n)} /> }))} />
            <Pick lang={language} label={tr ? "Akıcılık" : "Smoothness"} icon={<Gauge className="h-6 w-6" />} value={fps} onChange={setFps} valueText={`${fps} FPS`}
              options={[8, 12, 15, 20, 25].filter((n) => n <= Math.max(12, Math.round(ctx.info!.video!.fps))).map((n) => ({ id: n, text: `${n} FPS`, hint: n === 8 ? (tr ? "En küçük dosya" : "Smallest file") : n === 25 ? (tr ? "En akıcı" : "Smoothest") : undefined }))} />
          </Keys>
        </>
      )}
    </MediaShell>
  );
}

type GifFrame = { dims: { width: number; height: number; top: number; left: number }; patch: Uint8ClampedArray; delay: number; disposalType: number };

export function GifToMp4Tool({ language }: ToolProps) {
  const tr = language === "tr";
  const [repeat, setRepeat] = useState(1);
  return (
    <MediaShell
      toolId="gif-mp4-cevirme"
      language={language}
      kind="any"
      noProbe
      accept="image/gif,.gif"
      filter={(f) => /\.gif$/i.test(f.name) || f.type === "image/gif"}
      dropText={{ tr: "GIF dosyasını buraya sürükle", en: "Drag your GIF here" }}
      runLabel={{ tr: "MP4'e Çevir", en: "Convert to MP4" }}
      run={async (ctx, opts) => {
        let width: number, height: number, frames: GifFrame[];
        try {
          const gif = parseGIF(await ctx.file.arrayBuffer());
          width = gif.lsd.width;
          height = gif.lsd.height;
          frames = decompressFrames(gif, true) as GifFrame[];
        } catch {
          frames = [];
          width = height = 0;
        }
        if (!frames.length || !width) throw new MediaUserError("Bu GIF okunamadı.", "This GIF could not be read.");
        if (width * height > 4096 * 2304) throw new MediaUserError("GIF ölçüsü çok büyük.", "The GIF is too large.");
        // Tarayıcılar 20 ms'den kısa süreyi 100 ms oynatır; aynı davranış.
        const delays = frames.map((f) => (f.delay < 20 ? 100 : f.delay) / 1000);
        const once = delays.reduce((s, d) => s + d, 0);
        const over = longerThan(once * repeat, ctx.limits.maxComposeSec, tr);
        if (over) throw new MediaUserError(over, over);
        const W = even(Math.max(16, width));
        const H = even(Math.max(16, height));
        const full = new OffscreenCanvas(width, height);
        const fc = full.getContext("2d", { willReadFrequently: true })!;
        const patch = new OffscreenCanvas(1, 1);
        const pc = patch.getContext("2d")!;
        const blob = await compose({
          width: W,
          height: H,
          fps: Math.min(50, Math.max(5, frames.length / once)),
          duration: once * repeat,
          produce: async ({ ctx: c, push }) => {
            let t = 0;
            for (let r = 0; r < repeat; r++) {
              fc.clearRect(0, 0, width, height);
              for (let i = 0; i < frames.length; i++) {
                const f = frames[i]!;
                const before = f.disposalType === 3 ? fc.getImageData(0, 0, width, height) : null;
                patch.width = f.dims.width;
                patch.height = f.dims.height;
                pc.putImageData(new ImageData(new Uint8ClampedArray(f.patch), f.dims.width, f.dims.height), 0, 0);
                fc.drawImage(patch, f.dims.left, f.dims.top);
                // Saydam yerler videoda beyaz görünür.
                c.fillStyle = "#fff";
                c.fillRect(0, 0, W, H);
                c.drawImage(full, 0, 0, width < 16 ? W : width, height < 16 ? H : height);
                await push(t, delays[i]!);
                t += delays[i]!;
                if (f.disposalType === 2) fc.clearRect(f.dims.left, f.dims.top, f.dims.width, f.dims.height);
                else if (before) fc.putImageData(before, 0, 0);
              }
            }
          },
        }, opts);
        return { blob, filename: named(ctx.file, "video", "mp4"), note: `${W}×${H} · ${fmtTime(once * repeat)}` };
      }}
    >
      {(ctx) => (
        <>
          <Keys>
            <Pick lang={language} label={tr ? "Kaç kez oynasın" : "Repeats"} icon={<Repeat2 className="h-6 w-6" />} value={repeat} onChange={setRepeat}
              options={[1, 2, 3, 5, 10].map((n) => ({ id: n, text: tr ? `${n} kez` : `${n}×`, visual: <FormatText t={`${n}×`} /> }))} />
          </Keys>
        </>
      )}
    </MediaShell>
  );
}

export function FramesTool({ language }: ToolProps) {
  const tr = language === "tr";
  const [mode, setMode] = useState<"one" | "every">("one");
  const [every, setEvery] = useState(1);
  const [format, setFormat] = useState<"jpg" | "png">("jpg");
  const [at, setAt] = useState(0);
  const video = useRef<HTMLVideoElement>(null);
  const count = (d: number) => Math.max(1, Math.ceil((d - 0.02) / every));
  return (
    <MediaShell
      toolId="videodan-fotograf-alma"
      language={language}
      kind="video"
      onFiles={() => setAt(0)}
      runLabel={{ tr: "Fotoğrafı Al", en: "Get Photos" }}
      blocker={(ctx) => (mode === "every" && count(ctx.info!.duration) > 300 ? (tr ? "300'den fazla fotoğraf oluşur; daha uzun bir aralık seçin." : "That makes over 300 photos; pick a longer interval.") : null)}
      run={async (ctx, opts) => {
        const dur = ctx.info!.duration;
        const clip = await openClip(ctx.file);
        try {
          const times = mode === "one" ? [Math.min(at, Math.max(0, dur - 0.04))] : Array.from({ length: count(dur) }, (_, i) => i * every);
          const canvas = new OffscreenCanvas(clip.width, clip.height);
          const c = canvas.getContext("2d")!;
          const mime = format === "png" ? "image/png" : "image/jpeg";
          const entries: Record<string, Uint8Array> = {};
          let single: Blob | null = null;
          let i = 0;
          for await (const frame of clip.frames(times)) {
            if (opts.signal?.aborted) throw new MediaCancelled();
            if (frame) c.drawImage(frame, 0, 0, clip.width, clip.height);
            const blob = await canvas.convertToBlob({ type: mime, quality: 0.95 });
            if (mode === "one") single = blob;
            else entries[`${baseName(ctx.file.name)}-${String(i + 1).padStart(3, "0")}.${format}`] = new Uint8Array(await blob.arrayBuffer());
            i++;
            opts.onProgress?.(i / times.length);
          }
          const note = `${clip.width}×${clip.height}`;
          if (single) return { blob: single, filename: named(ctx.file, tr ? "kare" : "frame", format), note };
          return { blob: new Blob([zipSync(entries, { level: 0 }) as BlobPart], { type: "application/zip" }), filename: named(ctx.file, tr ? "kareler" : "frames", "zip"), note: tr ? `${i} fotoğraf · ${note}` : `${i} photos · ${note}` };
        } finally {
          clip.close();
        }
      }}
      stage={(ctx) => (mode === "one" ? (
        <Compare file={ctx.file} url={ctx.url} lang={language} onTime={setAt}
          hint={tr ? "Zaman çubuğunu istediğiniz ana getirin; o an fotoğraf olur." : "Move the timeline to the moment you want."} />
      ) : null)}
    >
      {(ctx) => (
        <>
          <Keys>
            <Pick lang={language} label={tr ? "Kaç fotoğraf" : "How many"} icon={<Camera className="h-6 w-6" />} value={mode} onChange={setMode}
              options={[{ id: "one", text: tr ? "Seçtiğim an" : "The chosen moment", visual: <ImageIcon className="h-6 w-6" /> }, { id: "every", text: tr ? "Belirli aralıklarla" : "At intervals", hint: tr ? "ZIP olarak iner" : "Downloads as ZIP", visual: <Images className="h-6 w-6" /> }]} />
            {mode === "every" ? (
              <Pick lang={language} label={tr ? "Aralık" : "Interval"} icon={<Timer className="h-6 w-6" />} value={every} onChange={setEvery} valueText={tr ? `${every} saniyede bir` : `Every ${every} s`}
                options={[0.5, 1, 2, 5, 10, 30].map((n) => ({ id: n, text: tr ? `${String(n).replace(".", ",")} saniyede bir` : `Every ${n} s` }))} />
            ) : null}
            <Pick lang={language} label={tr ? "Fotoğraf türü" : "Photo type"} icon={<ImageIcon className="h-6 w-6" />} value={format} onChange={setFormat}
              options={[{ id: "jpg", text: "JPG", hint: tr ? "Küçük dosya" : "Small file", visual: <FormatText t="JPG" /> }, { id: "png", text: "PNG", hint: tr ? "Kayıpsız" : "Lossless", visual: <FormatText t="PNG" /> }]} />
          </Keys>
          {mode === "every" ? <p className="field--full field-hint">{tr ? `${count(ctx.info!.duration)} fotoğraf çıkacak.` : `${count(ctx.info!.duration)} photos.`}</p> : null}
        </>
      )}
    </MediaShell>
  );
}

type Shape = "w" | "s" | "v";
const SHAPES: Record<Shape, [number, number]> = { w: [1920, 1080], s: [1080, 1080], v: [1080, 1920] };

function ShapePick({ value, onChange, language }: { value: Shape; onChange: (s: Shape) => void } & ToolProps) {
  const tr = language === "tr";
  const sh = (w: number, h: number) => <span className="vt-shape" style={{ width: w, height: h }} />;
  return (
    <Pick lang={language} label={tr ? "Video ölçüsü" : "Video size"} icon={<Film className="h-6 w-6" />} value={value} onChange={onChange}
      options={[
        { id: "w", text: tr ? "Yatay 16:9" : "Wide 16:9", visual: sh(36, 20) },
        { id: "s", text: tr ? "Kare 1:1" : "Square 1:1", visual: sh(28, 28) },
        { id: "v", text: tr ? "Dikey 9:16" : "Vertical 9:16", visual: sh(18, 32) },
      ]} />
  );
}

/** Görseli kareye ortalar; boş kalan yeri aynı görselin bulanığıyla doldurur. */
function paintImage(c: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D, img: ImageBitmap, W: number, H: number, zoom = 1) {
  const cover = Math.max(W / img.width, H / img.height);
  c.drawImage(img, (W - img.width * cover) / 2, (H - img.height * cover) / 2, img.width * cover, img.height * cover);
  obscure(c, c.canvas, 0, 0, W, H, "blur", 2);
  c.fillStyle = "rgba(0,0,0,0.35)";
  c.fillRect(0, 0, W, H);
  const s = Math.min(W / img.width, H / img.height) * zoom;
  c.drawImage(img, (W - img.width * s) / 2, (H - img.height * s) / 2, img.width * s, img.height * s);
}

const loadImage = async (f: File) => {
  try {
    return await createImageBitmap(f, { imageOrientation: "from-image" });
  } catch {
    throw new MediaUserError(`${f.name} açılamadı. JPG, PNG ya da WebP kullanın.`, `${f.name} could not be opened. Use JPG, PNG or WebP.`);
  }
};

function useExtraFile(accept: string, label: string) {
  const [file, setFile] = useState<File | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const el = (
    <input ref={input} type="file" accept={accept} className="vt-hidden" aria-label={label} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) setFile(f); }} />
  );
  return { file, setFile, el, open: () => input.current?.click() };
}

export function PhotosToVideoTool({ language }: ToolProps) {
  const tr = language === "tr";
  const [each, setEach] = useState(3);
  const [shape, setShape] = useState<Shape>("w");
  const [motion, setMotion] = useState<"zoom" | "fade" | "none">("fade");
  const music = useExtraFile("audio/*,.mp3,.m4a,.wav,.ogg", tr ? "Müzik dosyası" : "Music file");
  return (
    <MediaShell
      toolId="fotograftan-video-yapma"
      language={language}
      kind="image"
      multiple
      minFiles={1}
      runLabel={{ tr: "Video Oluştur", en: "Create Video" }}
      blocker={(ctx) => longerThan(ctx.files.length * each, ctx.limits.maxComposeSec, tr)}
      run={async (ctx, opts) => {
        const [W, H] = SHAPES[shape];
        const fps = 30;
        const duration = ctx.files.length * each;
        let audio: Pcm | null = null;
        if (music.file) {
          const add = await decodePcm(music.file, undefined, part(opts, 0, 0.1));
          audio = dsp.fade(dsp.mix(dsp.silence(duration, 48000, 2), add, 0, 1, true), 0.2, Math.min(2, duration / 4));
        }
        const trans = motion === "none" ? 0 : Math.min(0.7, each / 3);
        const prev = new OffscreenCanvas(W, H);
        const blob = await compose({
          width: W,
          height: H,
          fps,
          duration,
          audio,
          videoBitrate: 5_000_000,
          produce: async ({ canvas, ctx: c, push }) => {
            let n = 0;
            for (let i = 0; i < ctx.files.length; i++) {
              const img = await loadImage(ctx.files[i]!);
              const frames = Math.round(each * fps);
              for (let f = 0; f < frames; f++) {
                const t = f / fps;
                c.globalAlpha = 1;
                paintImage(c, img, W, H, motion === "zoom" ? 1 + 0.06 * (f / frames) : 1);
                if (trans && i && t < trans) {
                  c.globalAlpha = 1 - t / trans;
                  c.drawImage(prev, 0, 0);
                  c.globalAlpha = 1;
                }
                await push(n / fps, 1 / fps);
                n++;
              }
              prev.getContext("2d")!.drawImage(canvas, 0, 0);
              img.close();
            }
          },
        }, part(opts, 0.1, 1));
        return { blob, filename: tr ? "slayt-videosu.mp4" : "slideshow.mp4", note: `${W}×${H} · ${fmtTime(duration)}` };
      }}
      stage={(ctx) => <PhotosStage files={ctx.files} each={each} shape={shape} motion={motion} lang={language} />}
    >
      {(ctx) => (
        <>
          <Keys>
            <Pick lang={language} label={tr ? "Her fotoğraf" : "Each photo"} icon={<Timer className="h-6 w-6" />} value={each} onChange={setEach} valueText={tr ? `${each} saniye` : `${each} s`}
              options={[1, 2, 3, 4, 5, 8, 10].map((n) => ({ id: n, text: tr ? `${n} saniye` : `${n} s` }))} />
            <ShapePick language={language} value={shape} onChange={setShape} />
            <Pick lang={language} label={tr ? "Geçiş" : "Transition"} icon={<Sparkles className="h-6 w-6" />} value={ctx.files.length < 2 && motion === "fade" ? "none" : motion} onChange={setMotion}
              options={([{ id: "fade", text: tr ? "Yumuşak geçiş" : "Cross fade" }, { id: "zoom", text: tr ? "Yavaş yakınlaşma" : "Slow zoom" }, { id: "none", text: tr ? "Geçişsiz" : "No transition" }] as const).filter((o) => ctx.files.length > 1 || o.id !== "fade")} />
            <Key icon={<Music className="h-6 w-6" />} label={tr ? "Müzik (isteğe bağlı)" : "Music (optional)"} value={music.file?.name ?? (tr ? "Seçin" : "Choose")} onClick={music.open} />
          </Keys>
          {music.el}
          <p className="field--full field-hint">{tr ? "Video süresi" : "Video length"}: {fmtTime(ctx.files.length * each)}</p>
        </>
      )}
    </MediaShell>
  );
}

export function AudioToVideoTool({ language }: ToolProps) {
  const tr = language === "tr";
  const [shape, setShape] = useState<Shape>("w");
  const cover = useExtraFile("image/png,image/jpeg,image/webp", tr ? "Kapak görseli" : "Cover image");
  return (
    <MediaShell
      toolId="sesten-video-yapma"
      language={language}
      kind="audio"
      runLabel={{ tr: "Video Oluştur", en: "Create Video" }}
      blocker={(ctx: ShellCtx) => longerThan(ctx.info!.duration, ctx.limits.maxAudioSec, tr)}
      run={async (ctx, opts) => {
        const [W, H] = SHAPES[shape];
        const audio = await decodePcm(ctx.file, undefined, part(opts, 0, 0.2));
        const duration = dsp.pcmDuration(audio);
        const img = cover.file ? await loadImage(cover.file) : null;
        // Görüntü sabit: saniyede 2 kare yeter, dosya küçük kalır.
        const fps = 2;
        const blob = await compose({
          width: W,
          height: H,
          fps,
          duration,
          audio,
          videoBitrate: 1_200_000,
          produce: async ({ ctx: c, push }) => {
            paintCover(c, img, W, H, baseName(ctx.file.name));
            const total = Math.ceil(duration * fps);
            for (let i = 0; i < total; i++) await push(i / fps, Math.min(1 / fps, duration - i / fps));
          },
        }, part(opts, 0.2, 1));
        img?.close();
        return { blob, filename: named(ctx.file, "video", "mp4"), note: `${W}×${H} · ${fmtTime(duration)}` };
      }}
      stage={(ctx) => <CoverStage cover={cover.file} name={baseName(ctx.file.name)} shape={shape} lang={language} />}
    >
      {() => (
        <>
          <Keys>
            <Key icon={<Disc3 className="h-6 w-6" />} label={tr ? "Kapak görseli (isteğe bağlı)" : "Cover image (optional)"} value={cover.file?.name ?? (tr ? "Dosya adı yazılır" : "File name is shown")} onClick={cover.open} />
            <ShapePick language={language} value={shape} onChange={setShape} />
          </Keys>
          {cover.el}
        </>
      )}
    </MediaShell>
  );
}



function paintCover(c: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D, img: ImageBitmap | null, W: number, H: number, name: string) {
  if (img) return paintImage(c, img, W, H);
  const g = c.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, "#312e81");
  g.addColorStop(1, "#0f766e");
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);
  c.fillStyle = "#fff";
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.font = `700 ${Math.round(Math.min(W, H) / 18)}px system-ui, Arial, sans-serif`;
  c.fillText(name, W / 2, H / 2, W * 0.86);
}

/** Seçilen fotoğrafların küçük kopyaları (önizleme için). */
function useBitmaps(files: File[]): ImageBitmap[] {
  const [images, setImages] = useState<ImageBitmap[]>([]);
  const key = files.map((f) => `${f.name}:${f.size}:${f.lastModified}`).join("|");
  useEffect(() => {
    let gone = false;
    void (async () => {
      const out: ImageBitmap[] = [];
      for (const f of files) {
        try {
          const full = await loadImage(f);
          const k = Math.min(1, 960 / Math.max(full.width, full.height));
          out.push(await createImageBitmap(full, { resizeWidth: Math.max(1, Math.round(full.width * k)), resizeHeight: Math.max(1, Math.round(full.height * k)) }));
          full.close();
        } catch {
          /* açılamayan görsel önizlemede atlanır */
        }
      }
      if (!gone) setImages(out);
    })();
    return () => {
      gone = true;
    };
  }, [key]);
  return images;
}

function PhotosStage({ files, each, shape, motion, lang }: { files: File[]; each: number; shape: Shape; motion: "zoom" | "fade" | "none"; lang: ToolProps["language"] }) {
  const images = useBitmaps(files);
  const W = SHAPES[shape][0] / 2;
  const H = SHAPES[shape][1] / 2;
  if (!images.length) return null;
  const trans = motion === "none" ? 0 : Math.min(0.7, each / 3);
  return (
    <LiveCanvas w={W} h={H} duration={images.length * each} lang={lang} draw={(c, at) => {
      const i = Math.min(images.length - 1, Math.floor(at / each));
      const t = at - i * each;
      const zoom = (k: number) => (motion === "zoom" ? 1 + 0.06 * k : 1);
      c.globalAlpha = 1;
      paintImage(c, images[i]!, W, H, zoom(t / each));
      if (trans && i && t < trans) {
        c.globalAlpha = 1 - t / trans;
        paintImage(c, images[i - 1]!, W, H, zoom(1));
        c.globalAlpha = 1;
      }
    }} />
  );
}

function CoverStage({ cover, name, shape, lang }: { cover: File | null; name: string; shape: Shape; lang: ToolProps["language"] }) {
  const images = useBitmaps(cover ? [cover] : []);
  const W = SHAPES[shape][0] / 2;
  const H = SHAPES[shape][1] / 2;
  return <LiveCanvas w={W} h={H} duration={0} lang={lang} draw={(c) => paintCover(c, cover ? (images[0] ?? null) : null, W, H, name)} />;
}
