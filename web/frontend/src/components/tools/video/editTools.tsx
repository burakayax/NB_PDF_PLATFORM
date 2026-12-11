/** Kes, birleştir, böl, tekrarla, kırp, döndür, hız, ters, renk, yan yana, bulanıklaştır. */
import { useState, type ReactNode, useEffect } from "react";
import { Columns2, Combine, Crop, EyeOff, FastForward, Maximize, Rewind, RotateCw, Scissors, SlidersHorizontal, Split, Sunrise, Repeat2, Volume2, Contrast } from "lucide-react";
import { MediaShell, type ShellCtx } from "./MediaShell";
import { AreaBox, Compare, fitDraw, identity, type Box } from "./stage";
import { Keys, Panel, Pick, Range, baseName, fmtTime, SecondsRange } from "./kit";
import { FormatText, longerThan, named, sameFormat, type ToolProps } from "./shared";
import { concat, playbackRate, reverse as reversePcm, silence, timeStretch, toChannels, resample } from "../../../lib/media/audioDsp";
import { convert, decodePcm } from "../../../lib/media/convert";
import { compose, loopVideo, openClip, type Clip } from "../../../lib/media/compose";
import { zipBlobs } from "../../../lib/media/disk";
import { even } from "../../../lib/media/core";
import { applyLookPixels, canFilter, lookFilter, obscure, type Look } from "../../../lib/media/draw";
import { MediaUserError, type Pcm, type RunOpts, type VideoFormat } from "../../../lib/media/types";

const part = (opts: RunOpts, from: number, to: number): RunOpts => ({ signal: opts.signal, onProgress: (p) => opts.onProgress?.(from + (to - from) * p) });

/** Sesi tam `seconds` uzunluğa getirir (kırpar ya da sessizlik ekler) ve 48 kHz stereo yapar. */
function fitPcm(p: Pcm | null, seconds: number): Pcm {
  const n = Math.round(seconds * 48000);
  const base = p ? resample(toChannels(p, 2), 48000) : silence(0);
  return {
    sampleRate: 48000,
    channels: [0, 1].map((c) => {
      const out = new Float32Array(n);
      const src = base.channels[c] ?? base.channels[0];
      if (src) out.set(src.subarray(0, n));
      return out;
    }),
  };
}

/** Birden çok videoyu art arda tek videoda birleştirir. Ölçü ilk videodan gelir. */
async function joinVideos(files: Blob[], fit: "contain" | "cover", opts: RunOpts, limitSec: number, tr: boolean): Promise<Blob> {
  const first = await openClip(files[0]!);
  const scale = Math.min(1, 1920 / Math.max(first.width, first.height));
  const width = even(first.width * scale);
  const height = even(first.height * scale);
  first.close();
  const clips: Clip[] = [];
  try {
    for (const f of files) clips.push(await openClip(f, { width, height, fit }));
    const fps = Math.min(30, Math.max(...clips.map((c) => Math.round(c.fps))) || 30);
    const duration = clips.reduce((s, c) => s + c.duration, 0);
    const over = longerThan(duration, limitSec, tr);
    if (over) throw new MediaUserError(over, over);
    let audio: Pcm | null = null;
    if (clips.some((c) => c.hasAudio)) {
      const parts: Pcm[] = [];
      for (let i = 0; i < files.length; i++) {
        const frames = Math.max(1, Math.round(clips[i]!.duration * fps));
        parts.push(fitPcm(clips[i]!.hasAudio ? await decodePcm(files[i]!, undefined, { signal: opts.signal }) : null, frames / fps));
      }
      audio = concat(parts);
    }
    return await compose({
      width,
      height,
      fps,
      duration,
      audio,
      keys: clips.flatMap((c, i) => {
        const start = clips.slice(0, i).reduce((s, x) => s + x.duration, 0);
        return [start, ...c.keys.map((k) => start + k)];
      }),
      produce: async ({ ctx, push }) => {
        let n = 0;
        for (const clip of clips) {
          const count = Math.max(1, Math.round(clip.duration * fps));
          const times = Array.from({ length: count }, (_, i) => i / fps);
          for await (const frame of clip.frames(times)) {
            ctx.fillStyle = "#000";
            ctx.fillRect(0, 0, width, height);
            if (frame) ctx.drawImage(frame, 0, 0, width, height);
            await push(n / fps, 1 / fps);
            n++;
          }
        }
      },
    }, opts);
  } finally {
    clips.forEach((c) => c.close());
  }
}

export function TrimVideoTool({ language }: ToolProps) {
  const tr = language === "tr";
  const [range, setRange] = useState({ start: 0, end: 0 });
  const [mode, setMode] = useState<"keep" | "remove">("keep");
  return (
    <MediaShell
      toolId="video-kesme"
      language={language}
      kind="video"
      onFiles={(_, infos) => setRange({ start: 0, end: infos[0]?.duration ?? 0 })}
      runLabel={{ tr: "Videoyu Kes", en: "Trim Video" }}
      blocker={(ctx) => (mode === "remove" && range.start <= 0.05 && range.end >= ctx.info!.duration - 0.05 ? (tr ? "Çıkarılacak kısmı seçin; tüm videoyu çıkaramazsınız." : "Select the part to remove, not the whole video.") : null)}
      run={async (ctx, opts) => {
        const dur = ctx.info!.duration;
        const format = sameFormat(ctx.file.name);
        const filename = named(ctx.file, tr ? "kesilmis" : "trimmed", format);
        if (mode === "keep") {
          if (range.start <= 0.01 && range.end >= dur - 0.01) throw new MediaUserError("Kesilecek aralığı seçin; şu an videonun tamamı seçili.", "Select a range; the whole video is selected.");
          return { blob: await convert(ctx.file, { format, trim: range, forceVideo: true }, opts), filename, note: fmtTime(range.end - range.start) };
        }
        const pieces: { start: number; end: number }[] = [];
        if (range.start > 0.05) pieces.push({ start: 0, end: range.start });
        if (range.end < dur - 0.05) pieces.push({ start: range.end, end: dur });
        const blobs: Blob[] = [];
        for (let i = 0; i < pieces.length; i++) blobs.push(await convert(ctx.file, { format: "mp4", trim: pieces[i], forceVideo: true }, part(opts, (i / pieces.length) * 0.5, ((i + 1) / pieces.length) * 0.5)));
        const blob = blobs.length === 1 ? blobs[0]! : await joinVideos(blobs, "contain", part(opts, 0.5, 1), ctx.limits.maxComposeSec, tr);
        return { blob, filename: named(ctx.file, tr ? "kesilmis" : "trimmed", "mp4"), note: fmtTime(dur - (range.end - range.start)) };
      }}
      stage={(ctx) => (
        <Compare file={ctx.file} url={ctx.url} lang={language} range={{ start: range.start, end: range.end || ctx.info!.duration, mode, onChange: (start, end) => setRange({ start, end }) }}
          hint={mode === "keep" ? (tr ? "Tutamakları sürükleyin: arada kalan kısım alınacak." : "Drag the handles: the part between them is kept.") : tr ? "Tutamakları sürükleyin: arada kalan kısım silinecek." : "Drag the handles: the part between them is removed."} />
      )}
    >
      {(ctx) => (
        <>
          <Keys>
            <Pick
              lang={language}
              label={tr ? "Seçilen kısım" : "Selected part"}
              icon={<Scissors className="h-6 w-6" />}
              value={mode}
              onChange={setMode}
              options={[
                { id: "keep", text: tr ? "Seçilen kısmı al" : "Keep the selection", hint: tr ? "Gerisi atılır" : "The rest is dropped", visual: <span className="vt-cut vt-cut--keep"><i /></span> },
                { id: "remove", text: tr ? "Seçilen kısmı çıkar" : "Remove the selection", hint: tr ? "Kalan parçalar birleşir" : "Remaining parts are joined", visual: <span className="vt-cut vt-cut--remove"><i /></span> },
              ]}
            />
          </Keys>
        </>
      )}
    </MediaShell>
  );
}

export function MergeVideoTool({ language }: ToolProps) {
  const tr = language === "tr";
  const [fit, setFit] = useState<"contain" | "cover">("contain");
  const mixed = (infos: ({ video?: { width: number; height: number } | null } | null)[]) => new Set(infos.map((i) => (i?.video ? Math.round((i.video.width / i.video.height) * 50) : 0))).size > 1;
  return (
    <MediaShell
      toolId="video-birlestirme"
      language={language}
      kind="video"
      multiple
      minFiles={2}
      runLabel={{ tr: "Videoları Birleştir", en: "Merge Videos" }}
      run={async (ctx, opts) => ({ blob: await joinVideos(ctx.files, fit, opts, ctx.limits.maxComposeSec, tr), filename: named(ctx.file, tr ? "birlestirilmis" : "merged", "mp4"), note: `${ctx.files.length} video` })}
      stage={(ctx) => (mixed(ctx.infos) ? <MergeStage ctx={ctx} fit={fit} lang={language} /> : null)}
    >
      {(ctx) => (mixed(ctx.infos) ? <Keys>
          <Pick
            lang={language}
            label={tr ? "Farklı ölçüdeki videolar" : "Videos of other sizes"}
            icon={<Combine className="h-6 w-6" />}
            value={fit}
            onChange={setFit}
            options={[
              { id: "contain", text: tr ? "Tamamı görünsün" : "Show everything", hint: tr ? "Boşluk siyah kalır" : "Gaps stay black", visual: <span className="vt-fill"><i /></span> },
              { id: "cover", text: tr ? "Ekranı doldur" : "Fill the screen", hint: tr ? "Kenarlar kesilir" : "Edges are cut", visual: <span className="vt-fill vt-fill--crop"><i /></span> },
            ]}
          />
        </Keys> : null)}
    </MediaShell>
  );
}

export function SplitVideoTool({ language }: ToolProps) {
  const tr = language === "tr";
  const [mode, setMode] = useState<"sec" | "count">("sec");
  const [sec, setSec] = useState(30);
  const [count, setCount] = useState(2);
  const partsOf = (d: number) => (mode === "sec" ? Math.ceil((d - 0.2) / sec) : count);
  const LENGTHS = [15, 30, 60, 90, 120, 300];
  return (
    <MediaShell
      toolId="video-bolme"
      language={language}
      kind="video"
      onFiles={(_, infos) => {
        // Süreye göre bölünemeyecek kadar kısa videoda yalnız parça sayısı sorulur.
        const d = infos[0]?.duration ?? 0;
        const fits = LENGTHS.filter((n) => n < d - 0.2);
        if (!fits.length) setMode("count");
        else setSec((n) => (fits.includes(n) ? n : fits[fits.length - 1]!));
      }}
      runLabel={{ tr: "Videoyu Böl", en: "Split Video" }}
      blocker={(ctx) => {
        const n = partsOf(ctx.info!.duration);
        if (n < 2) return tr ? "Video bu ayarda tek parça kalıyor; daha kısa bir süre seçin." : "The video stays in one piece; pick a shorter length.";
        return n > 60 ? (tr ? "60'tan fazla parça oluşur; daha uzun bir süre seçin." : "That makes more than 60 parts.") : null;
      }}
      run={async (ctx, opts) => {
        const d = ctx.info!.duration;
        const n = partsOf(d);
        const len = mode === "sec" ? sec : d / n;
        const format = sameFormat(ctx.file.name);
        const entries: { name: string; blob: Blob }[] = [];
        for (let i = 0; i < n; i++) {
          const blob = await convert(ctx.file, { format, trim: { start: i * len, end: Math.min(d, (i + 1) * len) }, forceVideo: true }, part(opts, i / n, (i + 1) / n));
          entries.push({ name: `${baseName(ctx.file.name)}-${String(i + 1).padStart(2, "0")}.${format}`, blob });
        }
        return { blob: await zipBlobs(entries), filename: named(ctx.file, tr ? "parcalar" : "parts", "zip"), note: tr ? `${n} parça hazır` : `${n} parts ready` };
      }}
    >
      {(ctx) => (
        <>
          <Keys>
            {ctx.info!.duration > 15.2 ? (
            <Pick
              lang={language}
              label={tr ? "Bölme biçimi" : "How to split"}
              icon={<Split className="h-6 w-6" />}
              value={mode}
              onChange={setMode}
              options={[
                { id: "sec", text: tr ? "Süreye göre" : "By length", hint: tr ? "Her parça aynı süre" : "Same length each", visual: <FormatText t="sn" /> },
                { id: "count", text: tr ? "Parça sayısına göre" : "By number of parts", hint: tr ? "Eşit parçalar" : "Equal parts", visual: <FormatText t="÷" /> },
              ]}
            />) : null}
            {mode === "sec" ? (
              <Pick lang={language} label={tr ? "Parça süresi" : "Part length"} icon={<FormatText t={`${sec}`} />} value={sec} onChange={setSec}
                options={LENGTHS.filter((n) => n < ctx.info!.duration - 0.2).map((n) => ({ id: n, text: n < 60 ? `${n} ${tr ? "saniye" : "seconds"}` : `${n / 60} ${tr ? "dakika" : n === 60 ? "minute" : "minutes"}`, hint: n === 30 ? (tr ? "Durum paylaşımı" : "Status posts") : undefined }))} />
            ) : (
              <Pick lang={language} label={tr ? "Parça sayısı" : "Number of parts"} icon={<FormatText t={`${count}`} />} value={count} onChange={setCount}
                options={[2, 3, 4, 5, 6, 8, 10].map((n) => ({ id: n, text: tr ? `${n} parça` : `${n} parts` }))} />
            )}
          </Keys>
          <p className="field--full field-hint">{tr ? `${Math.max(1, partsOf(ctx.info!.duration))} parça oluşacak.` : `${Math.max(1, partsOf(ctx.info!.duration))} parts will be made.`}</p>
        </>
      )}
    </MediaShell>
  );
}

export function LoopVideoTool({ language }: ToolProps) {
  const tr = language === "tr";
  const [times, setTimes] = useState(2);
  return (
    <MediaShell
      toolId="video-tekrarlama"
      language={language}
      kind="video"
      runLabel={{ tr: "Videoyu Tekrarla", en: "Loop Video" }}
      blocker={(ctx) => longerThan(ctx.info!.duration * times, ctx.limits.maxAudioSec, tr) ?? (ctx.file.size * times > ctx.limits.maxTotalBytes ? (tr ? "Sonuç bu cihaz için çok büyük olur; tekrar sayısını azaltın." : "The result would be too large for this device.") : null)}
      run={async (ctx, opts) => {
        const format = sameFormat(ctx.file.name);
        return { blob: await loopVideo(ctx.file, times, format, opts), filename: named(ctx.file, `${times}x`, format), note: fmtTime(ctx.info!.duration * times) };
      }}
    >
      {() => (
        <Keys>
          <Pick lang={language} label={tr ? "Kaç kez oynasın" : "How many times"} icon={<Repeat2 className="h-6 w-6" />} value={times} onChange={setTimes}
            options={[2, 3, 4, 5, 10].map((n) => ({ id: n, text: tr ? `${n} kez` : `${n} times`, visual: <FormatText t={`${n}×`} /> }))} />
        </Keys>
      )}
    </MediaShell>
  );
}

type RatioId = "free" | "1" | "9:16" | "16:9" | "4:5";
const RATIO: Record<RatioId, number | null> = { free: null, "1": 1, "9:16": 9 / 16, "16:9": 16 / 9, "4:5": 4 / 5 };

export function CropVideoTool({ language }: ToolProps) {
  const tr = language === "tr";
  const [ratio, setRatio] = useState<RatioId>("free");
  const [box, setBox] = useState<Box>({ x: 0.1, y: 0.1, w: 0.8, h: 0.8 });
  const fitRatio = (r: RatioId, w: number, h: number) => {
    setRatio(r);
    const t = RATIO[r];
    if (!t) return;
    const a = w / h;
    const bw = t >= a ? 1 : t / a;
    const bh = t >= a ? a / t : 1;
    setBox({ x: (1 - bw) / 2, y: (1 - bh) / 2, w: bw, h: bh });
  };
  const px = (ctx: ShellCtx) => {
    const v = ctx.info!.video!;
    return { left: Math.round(box.x * v.width), top: Math.round(box.y * v.height), width: Math.min(v.width, even(box.w * v.width)), height: Math.min(v.height, even(box.h * v.height)) };
  };
  return (
    <MediaShell
      toolId="video-kirpma"
      language={language}
      kind="video"
      onFiles={() => { setRatio("free"); setBox({ x: 0.1, y: 0.1, w: 0.8, h: 0.8 }); }}
      runLabel={{ tr: "Videoyu Kırp", en: "Crop Video" }}
      run={async (ctx, opts) => {
        const format = sameFormat(ctx.file.name);
        const crop = px(ctx);
        return { blob: await convert(ctx.file, { format, crop }, opts), filename: named(ctx.file, tr ? "kirpilmis" : "cropped", format), note: `${crop.width}×${crop.height}` };
      }}
      stage={(ctx) => {
        const c = px(ctx);
        return (
          <Compare file={ctx.file} url={ctx.url} lang={language}
            overlay={<AreaBox lang={language} box={box} onChange={setBox} ratio={RATIO[ratio]} />}
            hint={tr ? "Kalacak yeri kutuyla seçin: kutuyu sürükleyin, köşesinden büyütün." : "Pick what to keep: drag the box, resize it from the corner."}
            view={{ w: c.width, h: c.height, draw: (g, src) => g.drawImage(src, c.left, c.top, c.width, c.height, 0, 0, c.width, c.height) }} />
        );
      }}
    >
      {(ctx) => (
        <>
          <Keys>
            <Pick lang={language} label={tr ? "Oran" : "Ratio"} icon={<Crop className="h-6 w-6" />} value={ratio} onChange={(r) => fitRatio(r, ctx.info!.video!.width, ctx.info!.video!.height)}
              options={[
                { id: "free", text: tr ? "Serbest" : "Free", visual: <Maximize className="h-6 w-6" /> },
                { id: "1", text: tr ? "Kare 1:1" : "Square 1:1", visual: <span className="vt-shape" style={{ width: 28, height: 28 }} /> },
                { id: "9:16", text: tr ? "Dikey 9:16" : "Vertical 9:16", visual: <span className="vt-shape" style={{ width: 18, height: 32 }} /> },
                { id: "16:9", text: tr ? "Yatay 16:9" : "Wide 16:9", visual: <span className="vt-shape" style={{ width: 36, height: 20 }} /> },
                { id: "4:5", text: "4:5", visual: <span className="vt-shape" style={{ width: 24, height: 30 }} /> },
              ]} />
          </Keys>
          <p className="field--full field-hint">{tr ? "Kalacak alan" : "Kept area"}: {px(ctx).width}×{px(ctx).height}</p>
        </>
      )}
    </MediaShell>
  );
}

type Turn = "r" | "l" | "u" | "h" | "v";

export function RotateVideoTool({ language }: ToolProps) {
  const tr = language === "tr";
  const [turn, setTurn] = useState<Turn>("r");
  const css: Record<Turn, string> = { r: "rotate(90deg)", l: "rotate(-90deg)", u: "rotate(180deg)", h: "scaleX(-1)", v: "scaleY(-1)" };
  const F = ({ t }: { t: Turn }) => <span className="vt-turn" style={{ transform: css[t] }}>F</span>;
  return (
    <MediaShell
      toolId="video-dondurme"
      language={language}
      kind="video"
      runLabel={{ tr: "Videoyu Döndür", en: "Rotate Video" }}
      run={async (ctx, opts) => {
        const format = sameFormat(ctx.file.name);
        const spec = turn === "r" ? { rotate: 90 as const } : turn === "l" ? { rotate: 270 as const } : turn === "u" ? { rotate: 180 as const } : turn === "h" ? { flip: true } : { flip: true, rotate: 180 as const };
        return { blob: await convert(ctx.file, { format, ...spec }, opts), filename: named(ctx.file, tr ? "dondurulmus" : "rotated", format) };
      }}
      stage={(ctx) => {
        const v = ctx.info!.video!;
        const W = even(v.width);
        const H = even(v.height);
        const side = turn === "r" || turn === "l";
        return (
          <Compare file={ctx.file} url={ctx.url} lang={language}
            view={{ w: side ? H : W, h: side ? W : H, draw: (g, src) => {
              g.save();
              g.translate((side ? H : W) / 2, (side ? W : H) / 2);
              if (turn === "r") g.rotate(Math.PI / 2);
              if (turn === "l") g.rotate(-Math.PI / 2);
              if (turn === "u") g.rotate(Math.PI);
              g.scale(turn === "h" ? -1 : 1, turn === "v" ? -1 : 1);
              g.drawImage(src, -W / 2, -H / 2, W, H);
              g.restore();
            } }} />
        );
      }}
    >
      {(ctx) => (
        <>
          <Keys>
            <Pick lang={language} label={tr ? "Yön" : "Direction"} icon={<RotateCw className="h-6 w-6" />} value={turn} onChange={setTurn}
              options={[
                { id: "r", text: tr ? "Sağa 90°" : "Right 90°", visual: <F t="r" /> },
                { id: "l", text: tr ? "Sola 90°" : "Left 90°", visual: <F t="l" /> },
                { id: "u", text: tr ? "Baş aşağı 180°" : "Upside down 180°", visual: <F t="u" /> },
                { id: "h", text: tr ? "Yatay ayna" : "Mirror horizontally", visual: <F t="h" /> },
                { id: "v", text: tr ? "Dikey ayna" : "Mirror vertically", visual: <F t="v" /> },
              ]} />
          </Keys>
        </>
      )}
    </MediaShell>
  );
}

const SPEEDS = [0.25, 0.5, 0.75, 1.25, 1.5, 2, 3, 4];

export function SpeedVideoTool({ language }: ToolProps) {
  const tr = language === "tr";
  const [speed, setSpeed] = useState(2);
  const [sound, setSound] = useState<"keep" | "natural" | "none">("keep");
  return (
    <MediaShell
      toolId="video-hizlandirma"
      language={language}
      kind="video"
      runLabel={{ tr: "Hızı Değiştir", en: "Change Speed" }}
      blocker={(ctx) => longerThan(Math.max(ctx.info!.duration, ctx.info!.duration / speed), ctx.limits.maxComposeSec, tr)}
      run={async (ctx, opts) => {
        const v = ctx.info!.video!;
        const duration = ctx.info!.duration / speed;
        const fps = Math.min(60, Math.max(24, speed < 1 ? v.fps : Math.min(60, v.fps * speed)));
        const count = Math.max(1, Math.round(duration * fps));
        let audio: Pcm | null = null;
        if (ctx.info!.audio && sound !== "none") {
          const pcm = await decodePcm(ctx.file, undefined, part(opts, 0, 0.1));
          audio = fitPcm(sound === "keep" ? timeStretch(pcm, speed) : playbackRate(pcm, speed), count / fps);
        }
        const clip = await openClip(ctx.file);
        try {
          const width = even(clip.width);
          const height = even(clip.height);
          const blob = await compose({
            width, height, fps, duration, audio,
            keys: clip.keys.map((k) => k / speed),
            produce: async ({ ctx: c, push }) => {
              let i = 0;
              for await (const frame of clip.frames(Array.from({ length: count }, (_, k) => (k / fps) * speed))) {
                if (frame) c.drawImage(frame, 0, 0, width, height);
                await push(i / fps, 1 / fps);
                i++;
              }
            },
          }, part(opts, 0.1, 1));
          return { blob, filename: named(ctx.file, `${speed}x`, "mp4"), note: `${speed}× · ${fmtTime(duration)}` };
        } finally {
          clip.close();
        }
      }}
      stage={(ctx) => <Compare file={ctx.file} url={ctx.url} lang={language} view={identity(even(ctx.info!.video!.width), even(ctx.info!.video!.height))} rate={speed} keepPitch={sound !== "natural"} silent={sound === "none"} />}
    >
      {(ctx) => (
        <>
          <Keys>
            <Pick lang={language} label={tr ? "Hız" : "Speed"} icon={<FastForward className="h-6 w-6" />} value={speed} onChange={setSpeed} valueText={`${speed}×`}
              options={SPEEDS.map((n) => ({ id: n, text: `${n}×`, hint: n < 1 ? (tr ? "Ağır çekim" : "Slow motion") : tr ? "Hızlandır" : "Faster", visual: <FormatText t={`${n}×`} /> }))} />
            {ctx.info!.audio ? (
              <Pick lang={language} label={tr ? "Ses" : "Sound"} icon={<Volume2 className="h-6 w-6" />} value={sound} onChange={setSound}
                options={[
                  { id: "keep", text: tr ? "Ton aynı kalsın" : "Keep pitch", hint: tr ? "Konuşma doğal duyulur" : "Voices stay natural" },
                  { id: "natural", text: tr ? "Ton da değişsin" : "Change pitch too", hint: tr ? "İnce ya da kalın ses" : "Higher or deeper" },
                  { id: "none", text: tr ? "Sessiz" : "No sound" },
                ]} />
            ) : null}
          </Keys>
          <p className="field--full field-hint">{tr ? "Yeni süre" : "New length"}: {fmtTime(ctx.info!.duration / speed)}</p>
        </>
      )}
    </MediaShell>
  );
}

export function ReverseVideoTool({ language }: ToolProps) {
  const tr = language === "tr";
  const [style, setStyle] = useState<"reverse" | "boomerang">("reverse");
  const [sound, setSound] = useState<"reverse" | "none">("reverse");
  return (
    <MediaShell
      toolId="video-ters-cevirme"
      language={language}
      kind="video"
      runLabel={{ tr: "Videoyu Ters Çevir", en: "Reverse Video" }}
      blocker={(ctx) => longerThan(ctx.info!.duration, ctx.limits.maxReverseSec, tr)}
      run={async (ctx, opts) => {
        const info = await openClip(ctx.file);
        const long = Math.max(info.width, info.height);
        const scale = Math.min(1, (ctx.limits.maxReverseSec < 60 ? 1280 : 1920) / long);
        const width = even(info.width * scale);
        const height = even(info.height * scale);
        const fps = Math.min(30, Math.round(info.fps) || 30);
        const dur = info.duration;
        info.close();
        const clip = await openClip(ctx.file, { width, height, fit: "contain" });
        try {
          const count = Math.max(1, Math.round(dur * fps));
          const times = Array.from({ length: count }, (_, i) => i / fps);
          const boom = style === "boomerang";
          const total = boom ? count * 2 : count;
          let audio: Pcm | null = null;
          if (ctx.info!.audio && sound === "reverse") {
            const pcm = fitPcm(await decodePcm(ctx.file, undefined, part(opts, 0, 0.1)), count / fps);
            audio = boom ? concat([pcm, reversePcm(pcm)]) : reversePcm(pcm);
          }
          const blob = await compose({
            width, height, fps, duration: total / fps, audio,
            keys: boom ? [...clip.keys, ...clip.keys.map((k) => 2 * (count / fps) - k)] : clip.keys.map((k) => count / fps - k),
            produce: async ({ ctx: c, push }) => {
              let n = 0;
              const emit = async (img: CanvasImageSource) => {
                c.drawImage(img, 0, 0, width, height);
                await push(n / fps, 1 / fps);
                n++;
              };
              if (boom) for await (const f of clip.frames(times)) await emit(f!);
              // Sondan başa, küçük dilimler halinde: her dilim ileri okunur, ters yazılır (bellek sınırlı kalır).
              const CHUNK = 20;
              for (let end = count; end > 0; end -= CHUNK) {
                const held: ImageBitmap[] = [];
                for await (const f of clip.frames(times.slice(Math.max(0, end - CHUNK), end))) held.push(await createImageBitmap(f!));
                for (let i = held.length - 1; i >= 0; i--) {
                  await emit(held[i]!);
                  held[i]!.close();
                }
              }
            },
          }, part(opts, 0.1, 1));
          return { blob, filename: named(ctx.file, boom ? "boomerang" : tr ? "ters" : "reversed", "mp4") };
        } finally {
          clip.close();
        }
      }}
      stage={(ctx) => {
        const d = ctx.info!.duration;
        const hear = ctx.info!.audio && sound === "reverse";
        return (
          <Compare file={ctx.file} url={ctx.url} lang={language} view={identity(even(ctx.info!.video!.width), even(ctx.info!.video!.height))} reverse={style} silent={sound === "none"}
            sound={hear ? { key: style, process: (p) => (style === "boomerang" ? concat([p, reversePcm(p)]) : reversePcm(p)) } : undefined}
            soundRange={{ start: Math.max(0, d - 20), end: d }} />
        );
      }}
    >
      {(ctx) => (
        <Keys>
          <Pick lang={language} label={tr ? "Biçim" : "Style"} icon={<Rewind className="h-6 w-6" />} value={style} onChange={setStyle}
            options={[
              { id: "reverse", text: tr ? "Yalnız ters" : "Reverse only", hint: tr ? "Sondan başa" : "End to start", visual: <FormatText t="◀" /> },
              { id: "boomerang", text: "Bumerang", hint: tr ? "İleri, sonra geri" : "Forward then back", visual: <FormatText t="▶◀" /> },
            ]} />
          {ctx.info!.audio ? (
            <Pick lang={language} label={tr ? "Ses" : "Sound"} icon={<Volume2 className="h-6 w-6" />} value={sound} onChange={setSound}
              options={[
                { id: "reverse", text: tr ? "Ses de ters" : "Reverse sound too" },
                { id: "none", text: tr ? "Sessiz" : "No sound" },
              ]} />
          ) : null}
        </Keys>
      )}
    </MediaShell>
  );
}

const PRESETS: { id: Look["preset"]; tr: string; en: string }[] = [
  { id: "none", tr: "Filtresiz", en: "No filter" },
  { id: "vivid", tr: "Canlı", en: "Vivid" },
  { id: "warm", tr: "Sıcak", en: "Warm" },
  { id: "cool", tr: "Soğuk", en: "Cool" },
  { id: "bw", tr: "Siyah beyaz", en: "Black and white" },
  { id: "sepia", tr: "Eski (sepya)", en: "Sepia" },
];

export function ColorVideoTool({ language }: ToolProps) {
  const tr = language === "tr";
  const [look, setLook] = useState<Look>({ brightness: 110, contrast: 105, saturation: 100, preset: "none" });
  const [fade, setFade] = useState(0);
  const set = (p: Partial<Look>) => setLook((l) => ({ ...l, ...p }));
  const same = look.brightness === 100 && look.contrast === 100 && look.saturation === 100 && look.preset === "none" && !fade;
  const paint = (c: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, W: number, H: number, image: () => void) => {
    if (canFilter()) {
      c.filter = lookFilter(look);
      image();
      c.filter = "none";
    } else {
      image();
      applyLookPixels(c, W, H, look);
    }
  };
  const frameFx = (c: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, W: number, H: number, t: number, total: number, image: () => void) => {
    paint(c, W, H, image);
    const k = fade ? Math.min(1, t / fade, Math.max(0, total - t) / fade) : 1;
    if (k < 1) {
      c.fillStyle = `rgba(0,0,0,${1 - Math.max(0, k)})`;
      c.fillRect(0, 0, W, H);
    }
  };
  return (
    <MediaShell
      toolId="video-renk-ayari"
      language={language}
      kind="video"
      runLabel={{ tr: "Renkleri Uygula", en: "Apply Colors" }}
      blocker={() => (same ? (tr ? "Bir ayar ya da filtre seçin." : "Pick a setting or a filter.") : null)}
      run={async (ctx, opts) => {
        const v = ctx.info!.video!;
        const W = even(v.width);
        const H = even(v.height);
        const total = ctx.info!.duration;
        const blob = await convert(ctx.file, {
          format: "mp4",
          overlay: {
            width: W,
            height: H,
            draw: (c, sample, t) => frameFx(c, W, H, t, total, () => sample.draw(c, 0, 0, W, H)),
          },
        }, opts);
        return { blob, filename: named(ctx.file, tr ? "renk" : "color", "mp4") };
      }}
      stage={(ctx) => {
        const W = even(ctx.info!.video!.width);
        const H = even(ctx.info!.video!.height);
        return <Compare compare file={ctx.file} url={ctx.url} lang={language} view={{ w: W, h: H, draw: (g, src, _w, _h, t) => frameFx(g, W, H, t, ctx.info!.duration, () => g.drawImage(src, 0, 0, W, H)) }} />;
      }}
    >
      {(ctx) => (
        <>
          <Keys>
            <Pick lang={language} label={tr ? "Filtre" : "Filter"} icon={<Contrast className="h-6 w-6" />} value={look.preset} onChange={(preset) => set({ preset })}
              options={PRESETS.map((p) => ({ id: p.id, text: tr ? p.tr : p.en, visual: <span className="vt-swatch" style={{ filter: lookFilter({ brightness: 100, contrast: 100, saturation: 100, preset: p.id }) || "none" }} /> }))} />
            <Panel lang={language} label={tr ? "Işık ve renk" : "Light and colour"} icon={<SlidersHorizontal className="h-6 w-6" />} value={`${tr ? "Parlaklık" : "Brightness"} %${look.brightness}`}>
              <Range label={tr ? "Parlaklık" : "Brightness"} value={look.brightness} min={40} max={180} onChange={(brightness) => set({ brightness })} show={`%${look.brightness}`} />
              <Range label={tr ? "Kontrast" : "Contrast"} value={look.contrast} min={50} max={180} onChange={(contrast) => set({ contrast })} show={`%${look.contrast}`} />
              <Range label={tr ? "Canlılık" : "Saturation"} value={look.saturation} min={0} max={200} onChange={(saturation) => set({ saturation })} show={`%${look.saturation}`} />
            </Panel>
            <Pick lang={language} label={tr ? "Açılış ve kapanış" : "Fade in and out"} icon={<Sunrise className="h-6 w-6" />} value={fade} onChange={setFade}
              options={[
                { id: 0, text: tr ? "Karartma yok" : "No fade" },
                { id: 0.5, text: tr ? "Yarım saniye" : "Half a second" },
                { id: 1, text: tr ? "1 saniye" : "1 second" },
                { id: 2, text: tr ? "2 saniye" : "2 seconds" },
              ]} />
          </Keys>
        </>
      )}
    </MediaShell>
  );
}

type Layout = "row" | "col" | "grid";

export function SideBySideTool({ language }: ToolProps) {
  const tr = language === "tr";
  const [layout, setLayout] = useState<Layout>("row");
  const [sound, setSound] = useState("all");
  return (
    <MediaShell
      toolId="videolari-yan-yana-koyma"
      language={language}
      kind="video"
      multiple
      minFiles={2}
      runLabel={{ tr: "Videoları Yan Yana Koy", en: "Combine Side by Side" }}
      blocker={(ctx) =>
        ctx.files.length > 4
          ? tr ? "En çok 4 video yan yana konabilir; fazlasını kaldırın." : "Up to 4 videos; remove the extra ones."
          : longerThan(Math.max(...ctx.infos.map((i) => i?.duration ?? 0)), ctx.limits.maxComposeSec, tr)
      }
      run={async (ctx, opts) => {
        const n = ctx.files.length;
        const cols = layout === "row" ? n : layout === "col" ? 1 : 2;
        const rows = Math.ceil(n / cols);
        const v = ctx.infos[0]!.video!;
        const scale = Math.min(1, 1920 / Math.max(v.width * cols, v.height * rows));
        const cw = even(v.width * scale);
        const ch = even(v.height * scale);
        const clips: Clip[] = [];
        try {
          for (const f of ctx.files) clips.push(await openClip(f, { width: cw, height: ch, fit: "cover" }));
          const fps = Math.min(30, Math.round(Math.max(...clips.map((c) => c.fps))) || 30);
          const duration = Math.max(...clips.map((c) => c.duration));
          const count = Math.max(1, Math.round(duration * fps));
          let audio: Pcm | null = null;
          const chosen = ctx.files.map((_, i) => i).filter((i) => ctx.infos[i]?.audio && (sound === "all" || sound === String(i)));
          if (chosen.length) {
            const parts: Pcm[] = [];
            for (const i of chosen) parts.push(fitPcm(await decodePcm(ctx.files[i]!, undefined, { signal: opts.signal }), count / fps));
            const k = 1 / Math.sqrt(parts.length);
            audio = {
              sampleRate: 48000,
              channels: [0, 1].map((c) => {
                const out = new Float32Array(parts[0]!.channels[0]!.length);
                for (const p of parts) for (let i = 0; i < out.length; i++) out[i] = Math.max(-1, Math.min(1, out[i]! + p.channels[c]![i]! * k));
                return out;
              }),
            };
          }
          const blob = await compose({
            width: cw * cols, height: ch * rows, fps, duration, audio, keys: clips[0]!.keys,
            produce: async ({ ctx: c, push }) => {
              // Kısa videolar son karesinde bekler.
              const gens = clips.map((clip) => clip.frames(Array.from({ length: count }, (_, i) => Math.min(i / fps, clip.duration - 0.05))));
              for (let i = 0; i < count; i++) {
                for (let k = 0; k < gens.length; k++) {
                  const f = (await gens[k]!.next()).value;
                  if (f) c.drawImage(f, (k % cols) * cw, Math.floor(k / cols) * ch, cw, ch);
                }
                await push(i / fps, 1 / fps);
              }
              await Promise.all(gens.map((g) => g.return(null)));
            },
          }, opts);
          return { blob, filename: named(ctx.file, tr ? "yan-yana" : "side-by-side", "mp4"), note: `${cw * cols}×${ch * rows}` };
        } finally {
          clips.forEach((c) => c.close());
        }
      }}
      stage={(ctx) => (ctx.files.length >= 2 && ctx.files.length <= 4 ? <SideStage ctx={ctx} layout={layout} lang={language} /> : null)}
    >
      {(ctx) => (
        <Keys>
          <Pick lang={language} label={tr ? "Düzen" : "Layout"} icon={<Columns2 className="h-6 w-6" />} value={layout} onChange={setLayout}
            options={[
              { id: "row", text: tr ? "Yan yana" : "Side by side", visual: <span className="vt-grid" style={{ gridTemplateColumns: "1fr 1fr" }}><i /><i /></span> },
              { id: "col", text: tr ? "Alt alta" : "Stacked", visual: <span className="vt-grid" style={{ gridTemplateColumns: "1fr" }}><i /><i /></span> },
              { id: "grid", text: tr ? "Izgara 2×2" : "Grid 2×2", visual: <span className="vt-grid" style={{ gridTemplateColumns: "1fr 1fr" }}><i /><i /><i /><i /></span> },
            ].filter((o) => o.id !== "grid" || ctx.files.length > 2) as { id: Layout; text: string; visual: ReactNode }[]} />
          {ctx.infos.some((i) => i?.audio) ? <Pick lang={language} label={tr ? "Duyulacak ses" : "Which sound"} icon={<Volume2 className="h-6 w-6" />} value={sound} onChange={setSound}
            options={[
              ...(ctx.infos.filter((i) => i?.audio).length > 1 ? [{ id: "all", text: tr ? "Hepsinin sesi" : "Mix all" }] : []),
              ...ctx.files.flatMap((f, i) => (ctx.infos[i]?.audio ? [{ id: String(i), text: tr ? `${i + 1}. videonun sesi` : `Sound of video ${i + 1}`, hint: f.name }] : [])),
              { id: "none", text: tr ? "Sessiz" : "No sound" },
            ]} /> : null}
        </Keys>
      )}
    </MediaShell>
  );
}

export function BlurVideoTool({ language }: ToolProps) {
  const tr = language === "tr";
  const [box, setBox] = useState<Box>({ x: 0.35, y: 0.3, w: 0.3, h: 0.3 });
  const [mode, setMode] = useState<"blur" | "pixel" | "black">("blur");
  const [all, setAll] = useState(true);
  const [range, setRange] = useState({ start: 0, end: 0 });
  return (
    <MediaShell
      toolId="video-bulaniklastirma"
      language={language}
      kind="video"
      onFiles={(_, infos) => { setRange({ start: 0, end: infos[0]?.duration ?? 0 }); setAll(true); setBox({ x: 0.35, y: 0.3, w: 0.3, h: 0.3 }); }}
      runLabel={{ tr: "Alanı Bulanıklaştır", en: "Blur Area" }}
      run={async (ctx, opts) => {
        const v = ctx.info!.video!;
        const W = even(v.width);
        const H = even(v.height);
        const format: VideoFormat = "mp4";
        const blob = await convert(ctx.file, {
          format,
          overlay: {
            width: W,
            height: H,
            draw: (c, sample, t) => {
              sample.draw(c, 0, 0, W, H);
              if (all || (t >= range.start && t <= range.end)) obscure(c, c.canvas, box.x * W, box.y * H, box.w * W, box.h * H, mode);
            },
          },
        }, opts);
        return { blob, filename: named(ctx.file, tr ? "kapatilmis" : "blurred", format) };
      }}
      stage={(ctx) => {
        const W = even(ctx.info!.video!.width);
        const H = even(ctx.info!.video!.height);
        return (
          <Compare file={ctx.file} url={ctx.url} lang={language}
            hint={tr ? "Gizlemek istediğiniz yeri kutuyla örtün: kutuyu sürükleyin, köşesinden büyütün." : "Cover what you want to hide: drag the box, resize it from the corner."}
            overlay={<AreaBox lang={language} box={box} onChange={setBox} blur />}
            view={{ w: W, h: H, draw: (g, src, _w, _h, t) => {
              g.drawImage(src, 0, 0, W, H);
              if (all || (t >= range.start - 0.05 && t <= range.end + 0.05)) obscure(g, g.canvas, box.x * W, box.y * H, box.w * W, box.h * H, mode);
            } }} />
        );
      }}
    >
      {(ctx) => (
        <>
          <Keys>
            <Pick lang={language} label={tr ? "Kapatma türü" : "Effect"} icon={<EyeOff className="h-6 w-6" />} value={mode} onChange={setMode}
              options={[
                { id: "blur", text: tr ? "Bulanıklaştır" : "Blur", visual: <span className="vt-fx vt-fx--blur" /> },
                { id: "pixel", text: tr ? "Mozaik" : "Pixelate", visual: <span className="vt-fx vt-fx--pixel" /> },
                { id: "black", text: tr ? "Siyah kutu" : "Black box", visual: <span className="vt-fx vt-fx--black" /> },
              ]} />
            <Pick lang={language} label={tr ? "Ne zaman" : "When"} icon={<Scissors className="h-6 w-6" />} value={all ? "all" : "part"} onChange={(x) => setAll(x === "all")}
              options={[
                { id: "all", text: tr ? "Video boyunca" : "Whole video" },
                { id: "part", text: tr ? "Yalnız bir aralıkta" : "Only in a range" },
              ]} />
          </Keys>
          {!all ? <SecondsRange lang={language} start={range.start} end={range.end} duration={ctx.info!.duration} onChange={(start, end) => setRange({ start, end })} /> : null}
        </>
      )}
    </MediaShell>
  );
}



/** Farklı ölçüdeki videonun ilk videonun ölçüsüne nasıl oturacağını gösterir. */
function MergeStage({ ctx, fit, lang }: { ctx: ShellCtx; fit: "contain" | "cover"; lang: ToolProps["language"] }) {
  const first = ctx.infos[0]!.video!;
  const shape = (i: number) => Math.round((ctx.infos[i]!.video!.width / ctx.infos[i]!.video!.height) * 50);
  const other = ctx.files[ctx.infos.findIndex((i, k) => !!i?.video && shape(k) !== shape(0))] ?? ctx.file;
  const [url] = useUrls([other]);
  const W = even(first.width);
  const H = even(first.height);
  if (!url) return null;
  return <Compare key={url} file={other} url={url} lang={lang} view={{ w: W, h: H, draw: (g, src, sw, sh) => { g.fillStyle = "#000"; g.fillRect(0, 0, W, H); fitDraw(g, src, sw, sh, W, H, fit); } }} />;
}

function SideStage({ ctx, layout, lang }: { ctx: ShellCtx; layout: Layout; lang: ToolProps["language"] }) {
  const urls = useUrls(ctx.files.slice(1));
  const n = ctx.files.length;
  const cols = layout === "row" ? n : layout === "col" ? 1 : 2;
  const rows = Math.ceil(n / cols);
  const v = ctx.infos[0]!.video!;
  const scale = Math.min(1, 1920 / Math.max(v.width * cols, v.height * rows));
  const cw = even(v.width * scale);
  const ch = even(v.height * scale);
  if (urls.length !== n - 1) return null;
  return (
    <Compare key={urls.join()} file={ctx.file} url={ctx.url} lang={lang} extraUrls={urls}
      view={{ w: cw * cols, h: ch * rows, draw: () => {} }}
      drawAll={(g, videos) => videos.forEach((video, k) => {
        if (video.readyState < 2) return;
        g.save();
        g.beginPath();
        g.rect((k % cols) * cw, Math.floor(k / cols) * ch, cw, ch);
        g.clip();
        g.translate((k % cols) * cw, Math.floor(k / cols) * ch);
        fitDraw(g, video, video.videoWidth, video.videoHeight, cw, ch, "cover");
        g.restore();
      })} />
  );
}

function useUrls(files: File[]): string[] {
  const [urls, setUrls] = useState<string[]>([]);
  const key = files.map((f) => `${f.name}:${f.size}:${f.lastModified}`).join("|");
  useEffect(() => {
    const made = files.map((f) => URL.createObjectURL(f));
    setUrls(made);
    return () => made.forEach((u) => URL.revokeObjectURL(u));
  }, [key]);
  return urls;
}
