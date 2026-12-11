/** Ses araçları ve videonun sesiyle yapılan işlemler. */
import { AudioStage, Compare, type SoundFx } from "./stage";
import { useEffect, useRef, useState } from "react";
import { AudioLines, AudioWaveform, BellRing, Combine, Drama, FastForward, Gauge, Music, Rewind, Scissors, SlidersHorizontal, Smartphone, Volume2, VolumeX, Wind, Waves } from "lucide-react";
import { MediaShell, matchesKind, type ShellCtx } from "./MediaShell";
import { Key, Keys, Note, Panel, Pick, Range, fmtTime, SecondsRange } from "./kit";
import { AudioFormatPick, FormatText, longerThan, named, sameFormat, type ToolProps } from "./shared";
import * as dsp from "../../../lib/media/audioDsp";
import { convert, decodePcm, encodePcm, extractAudio } from "../../../lib/media/convert";
import { mediaPlan } from "../../../lib/media/planLimits";
import { replaceAudio } from "../../../lib/media/compose";
import { MediaUserError, type AudioFormat, type Pcm, type RunOpts } from "../../../lib/media/types";

const part = (opts: RunOpts, from: number, to: number): RunOpts => ({ signal: opts.signal, onProgress: (p) => opts.onProgress?.(from + (to - from) * p) });

/** Girdi videoysa görüntü aynen kalır, yalnız sesi değişir; ses dosyasıysa seçilen biçimde kaydedilir. */
async function writeSound(ctx: ShellCtx, pcm: Pcm, format: AudioFormat, suffix: string, opts: RunOpts, note?: string) {
  if (ctx.info?.video) {
    const v = sameFormat(ctx.file.name);
    return { blob: await replaceAudio(ctx.file, pcm, v, opts), filename: named(ctx.file, suffix, v), note };
  }
  return { blob: await encodePcm(pcm, format, 192_000, opts), filename: named(ctx.file, suffix, format), note };
}

const tooLong = (ctx: ShellCtx) => longerThan(Math.max(0, ...ctx.infos.map((i) => i?.duration ?? 0)), ctx.limits.maxAudioSec, ctx.tr);

/** Dosyanın dalga biçimi (kesme ekranı için). */
function useWave(file: File | null) {
  const [wave, setWave] = useState<number[] | null>(null);
  useEffect(() => {
    let alive = true;
    setWave(null);
    if (!file) return;
    void decodePcm(file)
      .then((p) => {
        const w = dsp.waveform(p, 160);
        const max = Math.max(0.05, ...w);
        if (alive) setWave(w.map((v) => v / max));
      })
      .catch(() => alive && setWave(null));
    return () => { alive = false; };
  }, [file]);
  return wave;
}

// ─── Dönüştürme ────────────────────────────────────────────────────────────────

export function ExtractAudioTool({ language }: ToolProps) {
  const tr = language === "tr";
  const [format, setFormat] = useState<AudioFormat>("mp3");
  const [range, setRange] = useState({ start: 0, end: 0 });
  const [whole, setWhole] = useState(true);
  return (
    <MediaShell
      toolId="videodan-ses-cikarma"
      language={language}
      kind="video"
      stage={(ctx) => <Compare file={ctx.file} url={ctx.url} lang={language} />}
      onFiles={(_, infos) => { setRange({ start: 0, end: infos[0]?.duration ?? 0 }); setWhole(true); }}
      runLabel={{ tr: "Sesi Çıkar", en: "Extract Audio" }}
      blocker={(ctx) => (ctx.info!.audio ? null : tr ? "Bu videoda ses yok." : "This video has no audio.")}
      run={async (ctx, opts) => ({ blob: await extractAudio(ctx.file, format, undefined, whole ? undefined : range, opts), filename: named(ctx.file, tr ? "ses" : "audio", format), note: fmtTime(whole ? ctx.info!.duration : range.end - range.start) })}
    >
      {(ctx) => (
        <>
          <Keys>
            <AudioFormatPick lang={language} value={format} onChange={setFormat} />
            <Pick lang={language} label={tr ? "Hangi kısım" : "Which part"} icon={<Scissors className="h-6 w-6" />} value={whole ? "all" : "part"} onChange={(v) => setWhole(v === "all")}
              options={[{ id: "all", text: tr ? "Videonun tamamı" : "Whole video" }, { id: "part", text: tr ? "Seçtiğim aralık" : "A range I pick" }]} />
          </Keys>
          {!whole ? <SecondsRange lang={language} start={range.start} end={range.end} duration={ctx.info!.duration} onChange={(start, end) => setRange({ start, end })} /> : null}
        </>
      )}
    </MediaShell>
  );
}

type Quality = "high" | "mid" | "small";
const MP3_RATE: Record<Quality, number> = { high: 256_000, mid: 192_000, small: 96_000 };

function QualityPick({ value, onChange, language }: { value: Quality; onChange: (q: Quality) => void } & ToolProps) {
  const tr = language === "tr";
  return (
    <Pick lang={language} label={tr ? "Ses kalitesi" : "Quality"} icon={<Gauge className="h-6 w-6" />} value={value} onChange={onChange}
      options={[
        { id: "high", text: tr ? "Yüksek (256 kbps)" : "High (256 kbps)", hint: tr ? "Müzik için" : "For music", visual: <FormatText t="256" /> },
        { id: "mid", text: tr ? "Dengeli (192 kbps)" : "Balanced (192 kbps)", visual: <FormatText t="192" /> },
        { id: "small", text: tr ? "Küçük dosya (96 kbps)" : "Small file (96 kbps)", hint: tr ? "Konuşma için yeterli" : "Enough for speech", visual: <FormatText t="96" /> },
      ]} />
  );
}

const ownAudio = (name: string) => (/\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? "").replace("m4r", "m4a");

export function AudioConverterTool({ language }: ToolProps) {
  const [format, setFormat] = useState<AudioFormat>("mp3");
  return (
    <MediaShell
      toolId="ses-donusturucu"
      language={language}
      kind="audio"
      onFiles={(files) => files[0] && setFormat((f) => (f === ownAudio(files[0]!.name) ? (f === "mp3" ? "m4a" : "mp3") : f))}
      runLabel={{ tr: "Sesi Dönüştür", en: "Convert Audio" }}
      run={async (ctx, opts) => ({ blob: await extractAudio(ctx.file, format, undefined, undefined, opts), filename: `${ctx.file.name.replace(/\.[^.]+$/, "")}.${format}` })}
    >
      {(ctx) => <Keys><AudioFormatPick lang={language} value={format} onChange={setFormat} only={(["mp3", "m4a", "wav", "ogg", "flac"] as const).filter((f) => f !== ownAudio(ctx.file.name))} /></Keys>}
    </MediaShell>
  );
}

function ToMp3({ language, toolId, match, accept }: ToolProps & { toolId: string; match: RegExp; accept: string }) {
  const [q, setQ] = useState<Quality>("mid");
  return (
    <MediaShell
      toolId={toolId}
      language={language}
      kind="audio"
      accept={accept}
      filter={(f) => match.test(f.name)}
      runLabel={{ tr: "MP3'e Çevir", en: "Convert to MP3" }}
      run={async (ctx, opts) => ({ blob: await extractAudio(ctx.file, "mp3", MP3_RATE[q], undefined, opts), filename: `${ctx.file.name.replace(/\.[^.]+$/, "")}.mp3` })}
    >
      {() => <Keys><QualityPick language={language} value={q} onChange={setQ} /></Keys>}
    </MediaShell>
  );
}

export const M4aToMp3Tool = ({ language }: ToolProps) => <ToMp3 language={language} toolId="m4a-mp3-cevirme" match={/\.(m4a|m4r|aac|mp4)$/i} accept=".m4a,.m4r,.aac,.mp4,audio/mp4,audio/aac" />;
export const WavToMp3Tool = ({ language }: ToolProps) => <ToMp3 language={language} toolId="wav-mp3-cevirme" match={/\.wav$/i} accept=".wav,audio/wav" />;
export const WhatsappToMp3Tool = ({ language }: ToolProps) => <ToMp3 language={language} toolId="whatsapp-ses-mp3-cevirme" match={/\.(opus|ogg|oga|m4a|aac|mp4)$/i} accept=".opus,.ogg,.oga,.m4a,.aac,audio/ogg,audio/opus" />;

export function CompressAudioTool({ language }: ToolProps) {
  const tr = language === "tr";
  const [level, setLevel] = useState<"music" | "mid" | "speech">("mid");
  const cfg = { music: { rate: 160_000, mono: false }, mid: { rate: 112_000, mono: false }, speech: { rate: 64_000, mono: true } }[level];
  return (
    <MediaShell
      toolId="ses-sikistirma"
      language={language}
      kind="audio"
      runLabel={{ tr: "Sesi Sıkıştır", en: "Compress Audio" }}
      blocker={tooLong}
      run={async (ctx, opts) => {
        let pcm = await decodePcm(ctx.file, undefined, part(opts, 0, 0.4));
        if (cfg.mono) pcm = dsp.toChannels(pcm, 1);
        const blob = await encodePcm(pcm, "mp3", cfg.rate, part(opts, 0.4, 1));
        if (blob.size >= ctx.file.size) return { blob: ctx.file as Blob, filename: ctx.file.name, note: tr ? "Bu dosya zaten küçük; daha küçük bir sürüm çıkmadı, aslı korundu." : "This file is already small; the original is kept." };
        return { blob, filename: named(ctx.file, tr ? "kucuk" : "small", "mp3") };
      }}
    >
      {() => (
        <Keys>
          <Pick lang={language} label={tr ? "Boyut düzeyi" : "Level"} icon={<SlidersHorizontal className="h-6 w-6" />} value={level} onChange={setLevel}
            options={[
              { id: "music", text: tr ? "Müzik (160 kbps)" : "Music (160 kbps)", visual: <FormatText t="160" /> },
              { id: "mid", text: tr ? "Dengeli (112 kbps)" : "Balanced (112 kbps)", visual: <FormatText t="112" /> },
              { id: "speech", text: tr ? "Konuşma (64 kbps)" : "Speech (64 kbps)", hint: tr ? "Tek kanal, en küçük" : "Mono, smallest", visual: <FormatText t="64" /> },
            ]} />
        </Keys>
      )}
    </MediaShell>
  );
}

// ─── Kesme, zil sesi, birleştirme ──────────────────────────────────────────────

const FADES = [0, 0.5, 1, 2, 3];
function FadePick({ label, value, onChange, language }: { label: string; value: number; onChange: (v: number) => void } & ToolProps) {
  const tr = language === "tr";
  return (
    <Pick lang={language} label={label} icon={<Waves className="h-6 w-6" />} value={value} onChange={onChange}
      options={FADES.map((s) => ({ id: s, text: s ? `${s} ${tr ? "saniye" : "s"}` : tr ? "Yok" : "None" }))} />
  );
}

const outFor = (name: string): AudioFormat => {
  const e = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase();
  return e === "wav" || e === "flac" || e === "ogg" ? e : e === "m4a" || e === "aac" ? "m4a" : "mp3";
};

function CutStage({ ctx, range, setRange, language, fx, hint, mode }: { ctx: ShellCtx; range: { start: number; end: number }; setRange: (r: { start: number; end: number }) => void; fx?: SoundFx; hint: string; mode: "keep" | "remove" } & ToolProps) {
  const wave = useWave(ctx.file);
  return (
    <AudioStage file={ctx.file} url={ctx.url} lang={language} duration={ctx.info!.duration} wave={wave ?? Array.from({ length: 160 }, () => 0.06)} fx={fx} ends hint={hint}
      range={{ start: range.start, end: range.end || ctx.info!.duration, mode, onChange: (start, end) => setRange({ start, end }) }} />
  );
}

export function AudioCutterTool({ language }: ToolProps) {
  const tr = language === "tr";
  const [range, setRange] = useState({ start: 0, end: 0 });
  const [mode, setMode] = useState<"keep" | "remove">("keep");
  const [fadeIn, setFadeIn] = useState(0);
  const [fadeOut, setFadeOut] = useState(0);
  const [format, setFormat] = useState<AudioFormat>("mp3");
  return (
    <MediaShell
      toolId="ses-kesme"
      language={language}
      kind="audio"
      onFiles={(files, infos) => { setRange({ start: 0, end: infos[0]?.duration ?? 0 }); if (files[0]) setFormat(outFor(files[0].name)); }}
      runLabel={{ tr: "Sesi Kes", en: "Cut Audio" }}
      blocker={(ctx) => tooLong(ctx) ?? (mode === "remove" && range.start <= 0.05 && range.end >= ctx.info!.duration - 0.05 ? (tr ? "Çıkarılacak kısmı seçin." : "Select the part to remove.") : null)}
      run={async (ctx, opts) => {
        if (mode === "keep" && !fadeIn && !fadeOut && range.start <= 0.01 && range.end >= ctx.info!.duration - 0.01) throw new MediaUserError("Kesilecek aralığı seçin; şu an sesin tamamı seçili.", "Select a range; the whole audio is selected.");
        const pcm = await decodePcm(ctx.file, undefined, part(opts, 0, 0.4));
        let out = mode === "keep" ? dsp.slice(pcm, range.start, range.end) : dsp.keepRanges(pcm, [{ start: 0, end: range.start }, { start: range.end, end: dsp.pcmDuration(pcm) }].filter((r) => r.end - r.start > 0.05));
        out = dsp.fade(out, fadeIn, fadeOut);
        return { blob: await encodePcm(out, format, 192_000, part(opts, 0.4, 1)), filename: named(ctx.file, tr ? "kesilmis" : "cut", format), note: fmtTime(dsp.pcmDuration(out)) };
      }}
      stage={(ctx) => (
        <CutStage language={language} ctx={ctx} range={range} setRange={setRange} mode={mode}
          fx={mode === "keep" && (fadeIn || fadeOut) ? { key: `${fadeIn}|${fadeOut}`, process: (p) => dsp.fade(p, fadeIn, fadeOut) } : undefined}
          hint={mode === "keep" ? (tr ? "Tutamakları sürükleyin: arada kalan kısım alınacak." : "Drag the handles: the part between them is kept.") : tr ? "Tutamakları sürükleyin: arada kalan kısım silinecek." : "Drag the handles: the part between them is removed."} />
      )}
    >
      {(ctx) => (
        <>
          <Keys>
            <Pick lang={language} label={tr ? "Seçilen kısım" : "Selected part"} icon={<Scissors className="h-6 w-6" />} value={mode} onChange={setMode}
              options={[
                { id: "keep", text: tr ? "Seçilen kısmı al" : "Keep the selection", visual: <span className="vt-cut vt-cut--keep"><i /></span> },
                { id: "remove", text: tr ? "Seçilen kısmı çıkar" : "Remove the selection", visual: <span className="vt-cut vt-cut--remove"><i /></span> },
              ]} />
            <FadePick language={language} label={tr ? "Yumuşak başlangıç" : "Fade in"} value={fadeIn} onChange={setFadeIn} />
            <FadePick language={language} label={tr ? "Yumuşak bitiş" : "Fade out"} value={fadeOut} onChange={setFadeOut} />
            <AudioFormatPick lang={language} value={format} onChange={setFormat} />
          </Keys>
        </>
      )}
    </MediaShell>
  );
}

export function RingtoneTool({ language }: ToolProps) {
  const tr = language === "tr";
  const [range, setRange] = useState({ start: 0, end: 0 });
  const [phone, setPhone] = useState<"iphone" | "android">("iphone");
  const [fadeIn, setFadeIn] = useState(1);
  return (
    <MediaShell
      toolId="zil-sesi-yapma"
      language={language}
      kind="av"
      onFiles={(_, infos) => setRange({ start: 0, end: Math.min(30, infos[0]?.duration ?? 0) })}
      runLabel={{ tr: "Zil Sesi Yap", en: "Make Ringtone" }}
      blocker={(ctx) => tooLong(ctx) ?? (!ctx.info!.audio ? (tr ? "Bu dosyada ses yok." : "This file has no audio.") : range.end - range.start > 30.05 ? (tr ? "Zil sesi en fazla 30 saniye olabilir; aralığı daraltın." : "A ringtone can be at most 30 seconds.") : null)}
      run={async (ctx, opts) => {
        const pcm = await decodePcm(ctx.file, range, part(opts, 0, 0.4));
        const out = dsp.fade(pcm, fadeIn, 0.5);
        const m4a = phone === "iphone";
        const blob = await encodePcm(out, m4a ? "m4a" : "mp3", 192_000, part(opts, 0.4, 1));
        return { blob, filename: named(ctx.file, tr ? "zil-sesi" : "ringtone", m4a ? "m4r" : "mp3"), note: m4a ? (tr ? "M4R dosyasını Finder / Apple Aygıtları ya da GarageBand ile iPhone'a ekleyin." : "Add the M4R to your iPhone with Finder, Apple Devices or GarageBand.") : tr ? "Telefonda Ayarlar > Ses > Zil sesi bölümünden seçin." : "Pick it in Settings > Sound > Ringtone." };
      }}
      stage={(ctx) => (
        <CutStage language={language} ctx={ctx} range={range} setRange={setRange} mode="keep"
          fx={fadeIn && ctx.info!.audio ? { key: `${fadeIn}`, process: (p) => dsp.fade(p, fadeIn, 0.5) } : undefined}
          hint={tr ? "Zil sesi olacak kısmı tutamaklarla seçin." : "Pick the ringtone part with the handles."} />
      )}
    >
      {(ctx) => (
        <>
          <Keys>
            <Pick lang={language} label={tr ? "Telefon" : "Phone"} icon={<Smartphone className="h-6 w-6" />} value={phone} onChange={setPhone}
              options={[
                { id: "iphone", text: "iPhone (M4R)", visual: <BellRing className="h-6 w-6" /> },
                { id: "android", text: "Android (MP3)", visual: <BellRing className="h-6 w-6" /> },
              ]} />
            <FadePick language={language} label={tr ? "Yumuşak başlangıç" : "Fade in"} value={fadeIn} onChange={setFadeIn} />
          </Keys>
          <p className="field--full field-hint">{tr ? "Zil sesi en çok 30 saniye olabilir." : "A ringtone can be up to 30 seconds."}</p>
        </>
      )}
    </MediaShell>
  );
}

export function MergeAudioTool({ language }: ToolProps) {
  const tr = language === "tr";
  const [gap, setGap] = useState<"none" | "fade" | "pause">("none");
  const [format, setFormat] = useState<AudioFormat>("mp3");
  return (
    <MediaShell
      toolId="ses-birlestirme"
      language={language}
      kind="audio"
      multiple
      minFiles={2}
      runLabel={{ tr: "Sesleri Birleştir", en: "Merge Audio" }}
      blocker={(ctx) => longerThan(ctx.infos.reduce((s, i) => s + (i?.duration ?? 0), 0), ctx.limits.maxAudioSec, tr)}
      run={async (ctx, opts) => {
        const parts: Pcm[] = [];
        for (let i = 0; i < ctx.files.length; i++) {
          let p = await decodePcm(ctx.files[i]!, undefined, part(opts, (i / ctx.files.length) * 0.5, ((i + 1) / ctx.files.length) * 0.5));
          p = dsp.resample(dsp.toChannels(p, 2), 48000);
          if (gap === "fade") p = dsp.fade(p, 0.4, 0.4);
          if (gap === "pause" && i) parts.push(dsp.silence(1, 48000, 2));
          parts.push(p);
        }
        const all = dsp.concat(parts);
        return { blob: await encodePcm(all, format, 192_000, part(opts, 0.5, 1)), filename: named(ctx.file, tr ? "birlestirilmis" : "merged", format), note: fmtTime(dsp.pcmDuration(all)) };
      }}
      stage={(ctx) => (ctx.files.length > 1 ? <SoundStage ctx={ctx} lang={language} fx={{ key: `${gap}|${ctx.files.map((f) => f.name + f.size).join()}`, process: async () => {
        // İlk birleşim yeri: birincinin son 4, ikincinin ilk 4 saniyesi.
        const end = ctx.infos[0]?.duration ?? 4;
        const parts: Pcm[] = [];
        for (const [i, range] of [{ start: Math.max(0, end - 4), end }, { start: 0, end: 4 }].entries()) {
          let p = dsp.resample(dsp.toChannels(await decodePcm(ctx.files[i]!, range), 2), 48000);
          if (gap === "fade") p = dsp.fade(p, 0.4, 0.4);
          if (gap === "pause" && i) parts.push(dsp.silence(1, 48000, 2));
          parts.push(p);
        }
        return dsp.concat(parts);
      } }} /> : null)}
    >
      {() => (
        <Keys>
          <Pick lang={language} label={tr ? "Parçalar arası" : "Between parts"} icon={<Combine className="h-6 w-6" />} value={gap} onChange={setGap}
            options={[
              { id: "none", text: tr ? "Bitişik" : "Back to back" },
              { id: "fade", text: tr ? "Yumuşak geçiş" : "Soft fade" },
              { id: "pause", text: tr ? "1 saniye sessizlik" : "1 second pause" },
            ]} />
          <AudioFormatPick lang={language} value={format} onChange={setFormat} />
        </Keys>
      )}
    </MediaShell>
  );
}

// ─── Efektler (ses dosyası ya da videonun sesi) ────────────────────────────────

type LevelId = "auto" | "50" | "150" | "200" | "300";
function VolumeShell({ language, toolId, video, runLabel }: ToolProps & { toolId: string; video: boolean; runLabel: { tr: string; en: string } }) {
  const tr = language === "tr";
  const [level, setLevel] = useState<LevelId>("auto");
  const [format, setFormat] = useState<AudioFormat>("mp3");
  return (
    <MediaShell
      toolId={toolId}
      language={language}
      kind={video ? "video" : "audio"}
      onFiles={(files) => files[0] && setFormat(outFor(files[0].name))}
      runLabel={runLabel}
      blocker={(ctx) => tooLong(ctx) ?? (ctx.info!.audio ? null : tr ? "Bu dosyada ses yok." : "This file has no audio.")}
      run={async (ctx, opts) => {
        const pcm = await decodePcm(ctx.file, undefined, part(opts, 0, 0.35));
        const out = level === "auto" ? dsp.normalize(pcm) : dsp.gain(pcm, Number(level) / 100);
        return writeSound(ctx, out, format, tr ? "ses-ayarli" : "volume", part(opts, 0.35, 1));
      }}
      stage={(ctx) => (ctx.info!.audio ? <SoundStage ctx={ctx} lang={language} fx={{ key: level, process: (p) => (level === "auto" ? dsp.normalize(p) : dsp.gain(p, Number(level) / 100)) }} /> : null)}
    >
      {(ctx) => (
        <Keys>
          <Pick lang={language} label={tr ? "Ses düzeyi" : "Volume"} icon={<Volume2 className="h-6 w-6" />} value={level} onChange={setLevel}
            options={[
              { id: "auto", text: tr ? "Otomatik dengele" : "Auto level", hint: tr ? "Bozulmadan en yüksek" : "Loudest without clipping", visual: <FormatText t="A" /> },
              { id: "50", text: "%50", hint: tr ? "Kıs" : "Quieter", visual: <FormatText t="50" /> },
              { id: "150", text: "%150", visual: <FormatText t="150" /> },
              { id: "200", text: "%200", hint: tr ? "İki katı" : "Double", visual: <FormatText t="200" /> },
              { id: "300", text: "%300", hint: tr ? "Çok kısık kayıtlar" : "Very quiet recordings", visual: <FormatText t="300" /> },
            ]} />
          {!ctx.info!.video ? <AudioFormatPick lang={language} value={format} onChange={setFormat} /> : null}
        </Keys>
      )}
    </MediaShell>
  );
}
export const VideoVolumeTool = ({ language }: ToolProps) => <VolumeShell language={language} toolId="video-ses-yukseltme" video runLabel={{ tr: "Sesi Yükselt", en: "Change Volume" }} />;
export const AudioVolumeTool = ({ language }: ToolProps) => <VolumeShell language={language} toolId="ses-yukseltme" video={false} runLabel={{ tr: "Sesi Yükselt", en: "Boost Volume" }} />;

export function AudioSpeedTool({ language }: ToolProps) {
  const tr = language === "tr";
  const [speed, setSpeed] = useState(1.5);
  const [keep, setKeep] = useState(true);
  const [format, setFormat] = useState<AudioFormat>("mp3");
  return (
    <MediaShell
      toolId="ses-hizi-degistirme"
      language={language}
      kind="audio"
      onFiles={(files) => files[0] && setFormat(outFor(files[0].name))}
      runLabel={{ tr: "Hızı Değiştir", en: "Change Speed" }}
      blocker={tooLong}
      run={async (ctx, opts) => {
        const pcm = await decodePcm(ctx.file, undefined, part(opts, 0, 0.3));
        const out = keep ? dsp.timeStretch(pcm, speed) : dsp.playbackRate(pcm, speed);
        return writeSound(ctx, out, format, `${speed}x`, part(opts, 0.5, 1), `${speed}× · ${fmtTime(dsp.pcmDuration(out))}`);
      }}
      stage={(ctx) => (ctx.info!.audio ? <SoundStage ctx={ctx} lang={language} fx={{ key: `${speed}|${keep}`, process: (p) => (keep ? dsp.timeStretch(p, speed) : dsp.playbackRate(p, speed)) }} /> : null)}
    >
      {(ctx) => (
        <>
          <Keys>
            <Pick lang={language} label={tr ? "Hız" : "Speed"} icon={<FastForward className="h-6 w-6" />} value={speed} onChange={setSpeed} valueText={`${speed}×`}
              options={[0.5, 0.75, 1.25, 1.5, 1.75, 2, 2.5, 3].map((n) => ({ id: n, text: `${n}×`, hint: n < 1 ? (tr ? "Yavaşlat" : "Slower") : tr ? "Hızlandır" : "Faster", visual: <FormatText t={`${n}×`} /> }))} />
            <Pick lang={language} label={tr ? "Ses tonu" : "Pitch"} icon={<AudioLines className="h-6 w-6" />} value={keep ? "keep" : "move"} onChange={(v) => setKeep(v === "keep")}
              options={[{ id: "keep", text: tr ? "Tonu koru" : "Keep pitch", hint: tr ? "Konuşma doğal kalır" : "Voices stay natural" }, { id: "move", text: tr ? "Ton da değişsin" : "Change pitch too" }]} />
            <AudioFormatPick lang={language} value={format} onChange={setFormat} />
          </Keys>
          <p className="field--full field-hint">{tr ? "Yeni süre" : "New length"}: {fmtTime(ctx.info!.duration / speed)}</p>
        </>
      )}
    </MediaShell>
  );
}

type Effect = "deep" | "high" | "child" | "giant" | "robot" | "echo" | "phone" | "custom";

export function VoiceChangerTool({ language }: ToolProps) {
  const tr = language === "tr";
  const [effect, setEffect] = useState<Effect>("deep");
  const [semi, setSemi] = useState(3);
  const [format, setFormat] = useState<AudioFormat>("mp3");
  const apply = (p: Pcm): Pcm => {
    if (effect === "deep") return dsp.pitchShift(p, -4);
    if (effect === "giant") return dsp.pitchShift(p, -8);
    if (effect === "high") return dsp.pitchShift(p, 4);
    if (effect === "child") return dsp.pitchShift(p, 8);
    if (effect === "robot") return dsp.robotize(p);
    if (effect === "echo") return dsp.echo(p);
    if (effect === "phone") return dsp.telephone(p);
    return dsp.pitchShift(p, semi);
  };
  const names: [Effect, string, string, string][] = [
    ["deep", "Kalın ses", "Deep", "♭"], ["giant", "Çok kalın (dev)", "Giant", "♭♭"], ["high", "İnce ses", "High", "♯"], ["child", "Çocuk sesi", "Child", "♯♯"],
    ["robot", "Robot", "Robot", "R"], ["echo", "Yankı", "Echo", "))"], ["phone", "Telefon sesi", "Phone", "☎"], ["custom", "Kendi ayarım", "Custom pitch", "±"],
  ];
  return (
    <MediaShell
      toolId="ses-degistirici"
      language={language}
      kind="av"
      onFiles={(files) => files[0] && setFormat(outFor(files[0].name))}
      runLabel={{ tr: "Sesi Değiştir", en: "Change Voice" }}
      blocker={(ctx) => tooLong(ctx) ?? (!ctx.info!.audio ? (tr ? "Bu dosyada ses yok." : "This file has no audio.") : effect === "custom" && !semi ? (tr ? "Tonu sıfırdan farklı bir değere getirin." : "Move the pitch away from zero.") : null)}
      run={async (ctx, opts) => {
        const pcm = await decodePcm(ctx.file, undefined, part(opts, 0, 0.3));
        opts.onProgress?.(0.4);
        await new Promise((r) => setTimeout(r, 30));
        return writeSound(ctx, apply(pcm), format, tr ? "efektli" : "effect", part(opts, 0.5, 1));
      }}
      stage={(ctx) => (ctx.info!.audio ? <SoundStage ctx={ctx} lang={language} fx={{ key: `${effect}|${semi}`, process: apply }} /> : null)}
    >
      {(ctx) => (
        <Keys>
          <Pick lang={language} label={tr ? "Efekt" : "Effect"} icon={<Drama className="h-6 w-6" />} value={effect} onChange={setEffect}
            options={names.map(([id, t, e, mark]) => ({ id, text: tr ? t : e, visual: <FormatText t={mark} /> }))} />
          {effect === "custom" ? (
            <Panel lang={language} label={tr ? "Ton ayarı" : "Pitch"} icon={<SlidersHorizontal className="h-6 w-6" />} value={`${semi > 0 ? "+" : ""}${semi}`}>
              <Range label={tr ? "Yarım ses (eksi: kalın)" : "Semitones (negative: deeper)"} value={semi} min={-12} max={12} onChange={setSemi} />
            </Panel>
          ) : null}
          {!ctx.info!.video ? <AudioFormatPick lang={language} value={format} onChange={setFormat} /> : null}
        </Keys>
      )}
    </MediaShell>
  );
}

export function ReverseAudioTool({ language }: ToolProps) {
  const tr = language === "tr";
  const [format, setFormat] = useState<AudioFormat>("mp3");
  return (
    <MediaShell
      toolId="ses-ters-cevirme"
      language={language}
      kind="audio"
      onFiles={(files) => files[0] && setFormat(outFor(files[0].name))}
      runLabel={{ tr: "Sesi Ters Çevir", en: "Reverse Audio" }}
      blocker={tooLong}
      run={async (ctx, opts) => writeSound(ctx, dsp.reverse(await decodePcm(ctx.file, undefined, part(opts, 0, 0.4))), format, tr ? "ters" : "reversed", part(opts, 0.4, 1))}
      stage={(ctx) => (ctx.info!.audio ? <SoundStage ctx={ctx} lang={language} soundRange={{ start: Math.max(0, ctx.info!.duration - 20), end: ctx.info!.duration }} fx={{ key: "ters", process: (p) => dsp.reverse(p) }} /> : null)}
    >
      {(ctx) => <Keys><AudioFormatPick lang={language} value={format} onChange={setFormat} only={(["mp3", "m4a", "wav", "ogg", "flac"] as const).filter((f) => f !== ownAudio(ctx.file.name))} /></Keys>}
    </MediaShell>
  );
}

const SILENCE = { gentle: { db: -48, min: 1 }, normal: { db: -40, min: 0.6 }, strong: { db: -34, min: 0.35 } };

export function RemoveSilenceTool({ language }: ToolProps) {
  const tr = language === "tr";
  const [level, setLevel] = useState<keyof typeof SILENCE>("normal");
  const [format, setFormat] = useState<AudioFormat>("mp3");
  return (
    <MediaShell
      toolId="sessizlik-silme"
      language={language}
      kind="audio"
      onFiles={(files) => files[0] && setFormat(outFor(files[0].name))}
      runLabel={{ tr: "Sessizlikleri Sil", en: "Remove Silence" }}
      blocker={tooLong}
      run={async (ctx, opts) => {
        const pcm = await decodePcm(ctx.file, undefined, part(opts, 0, 0.4));
        // Eşik kaydın kendi düzeyine göre: kısık kayıtta her şey "sessiz" sayılmasın.
        const pk = dsp.peak(pcm);
        const db = SILENCE[level].db + Math.min(0, 20 * Math.log10(Math.max(0.01, pk)));
        const ranges = dsp.findSoundRanges(pcm, db, SILENCE[level].min);
        if (!ranges.length) throw new MediaUserError("Kayıtta ses bulunamadı.", "No sound was found in the recording.");
        const out = dsp.keepRanges(pcm, ranges);
        const cut = dsp.pcmDuration(pcm) - dsp.pcmDuration(out);
        return writeSound(ctx, out, format, tr ? "sessizliksiz" : "trimmed", part(opts, 0.4, 1), cut < 0.2 ? (tr ? "Silinecek uzun bir boşluk bulunamadı." : "No long pauses were found.") : tr ? `${fmtTime(cut)} boşluk silindi; yeni süre ${fmtTime(dsp.pcmDuration(out))}.` : `${fmtTime(cut)} of silence removed; new length ${fmtTime(dsp.pcmDuration(out))}.`);
      }}
      stage={(ctx) => (ctx.info!.audio ? <SoundStage ctx={ctx} lang={language} soundRange={{ start: 0, end: Math.min(60, ctx.info!.duration) }} fx={{ key: level, process: (p) => {
          const ranges = dsp.findSoundRanges(p, SILENCE[level].db + Math.min(0, 20 * Math.log10(Math.max(0.01, dsp.peak(p)))), SILENCE[level].min);
          return ranges.length ? dsp.keepRanges(p, ranges) : p;
        } }} /> : null)}
    >
      {() => (
        <Keys>
          <Pick lang={language} label={tr ? "Hassasiyet" : "Sensitivity"} icon={<AudioWaveform className="h-6 w-6" />} value={level} onChange={setLevel}
            options={[
              { id: "gentle", text: tr ? "Az sil" : "Gentle", hint: tr ? "Yalnız 1 sn üstü boşluklar" : "Only pauses over 1 s" },
              { id: "normal", text: "Normal", hint: tr ? "0,6 sn üstü boşluklar" : "Pauses over 0.6 s" },
              { id: "strong", text: tr ? "Çok sil" : "Strong", hint: tr ? "Kısa duraksamalar da" : "Short pauses too" },
            ]} />
          <AudioFormatPick lang={language} value={format} onChange={setFormat} />
        </Keys>
      )}
    </MediaShell>
  );
}

export function NoiseReductionTool({ language }: ToolProps) {
  const tr = language === "tr";
  const [strength, setStrength] = useState<"normal" | "strong">("normal");
  const [format, setFormat] = useState<AudioFormat>("mp3");
  return (
    <MediaShell
      toolId="gurultu-azaltma"
      language={language}
      kind="av"
      onFiles={(files) => files[0] && setFormat(outFor(files[0].name))}
      runLabel={{ tr: "Gürültüyü Azalt", en: "Reduce Noise" }}
      blocker={(ctx) => tooLong(ctx) ?? (ctx.info!.audio ? null : tr ? "Bu dosyada ses yok." : "This file has no audio.")}
      run={async (ctx, opts) => {
        const pcm = await decodePcm(ctx.file, undefined, part(opts, 0, 0.1));
        const { denoise } = await import("../../../lib/media/denoise");
        const out = await denoise(pcm, strength, part(opts, 0.1, 0.8));
        return writeSound(ctx, out, format, tr ? "temiz" : "clean", part(opts, 0.8, 1));
      }}
      stage={(ctx) => (ctx.info!.audio ? <SoundStage ctx={ctx} lang={language} fx={{ key: strength, process: async (p) => (await import("../../../lib/media/denoise")).denoise(p, strength, {}) }} /> : null)}
    >
      {(ctx) => (
        <>
          <Keys>
            <Pick lang={language} label={tr ? "Temizlik gücü" : "Strength"} icon={<Wind className="h-6 w-6" />} value={strength} onChange={setStrength}
              options={[{ id: "normal", text: "Normal", hint: tr ? "Sesi en doğal bırakır" : "Most natural" }, { id: "strong", text: tr ? "Güçlü" : "Strong", hint: tr ? "Gürültülü kayıtlar" : "Noisy recordings" }]} />
            {!ctx.info!.video ? <AudioFormatPick lang={language} value={format} onChange={setFormat} /> : null}
          </Keys>
          <Note>{tr ? "Konuşma kayıtları içindir; müzikte kullanmayın." : "Made for speech; do not use it on music."}</Note>
        </>
      )}
    </MediaShell>
  );
}

// ─── Videonun sesini kaldır / müzik ekle ───────────────────────────────────────

export function MuteVideoTool({ language }: ToolProps) {
  const tr = language === "tr";
  const [whole, setWhole] = useState(true);
  const [range, setRange] = useState({ start: 0, end: 0 });
  return (
    <MediaShell
      toolId="video-ses-kaldirma"
      language={language}
      kind="video"
      stage={(ctx) => <Compare file={ctx.file} url={ctx.url} lang={language} />}
      onFiles={(_, infos) => { setRange({ start: 0, end: infos[0]?.duration ?? 0 }); setWhole(true); }}
      runLabel={{ tr: "Sesi Kaldır", en: "Remove Audio" }}
      blocker={(ctx) => (!ctx.info!.audio ? (tr ? "Bu videoda zaten ses yok." : "This video already has no audio.") : whole ? null : tooLong(ctx))}
      run={async (ctx, opts) => {
        const format = sameFormat(ctx.file.name);
        const filename = named(ctx.file, tr ? "sessiz" : "muted", format);
        if (whole) return { blob: await convert(ctx.file, { format, audio: "drop" }, opts), filename };
        const pcm = await decodePcm(ctx.file, undefined, part(opts, 0, 0.35));
        const a = Math.round(range.start * pcm.sampleRate);
        const b = Math.round(range.end * pcm.sampleRate);
        for (const c of pcm.channels) c.fill(0, a, b);
        return { blob: await replaceAudio(ctx.file, pcm, format, part(opts, 0.35, 1)), filename };
      }}
    >
      {(ctx) => (
        <>
          {ctx.info?.audio ? <Keys>
            <Pick lang={language} label={tr ? "Ne kaldırılsın" : "What to mute"} icon={<VolumeX className="h-6 w-6" />} value={whole ? "all" : "part"} onChange={(v) => setWhole(v === "all")}
              options={[{ id: "all", text: tr ? "Videonun tüm sesi" : "All the sound" }, { id: "part", text: tr ? "Yalnız seçtiğim aralık" : "Only the selected range" }]} />
          </Keys> : null}
          {!whole ? <SecondsRange lang={language} start={range.start} end={range.end} duration={ctx.info!.duration} onChange={(start, end) => setRange({ start, end })} /> : null}
        </>
      )}
    </MediaShell>
  );
}

export function AddMusicTool({ language }: ToolProps) {
  const tr = language === "tr";
  const [music, setMusic] = useState<File | null>(null);
  const [orig, setOrig] = useState(100);
  const [vol, setVol] = useState(60);
  const [offset, setOffset] = useState(0);
  const [loop, setLoop] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  return (
    <MediaShell
      toolId="videoya-muzik-ekleme"
      language={language}
      kind="video"
      runLabel={{ tr: "Müziği Videoya Ekle", en: "Add Music" }}
      blocker={(ctx) => tooLong(ctx) ?? (!music ? (tr ? "Eklenecek müzik ya da ses dosyasını seçin." : "Choose the music or audio to add.") : null)}
      run={async (ctx, opts) => {
        const add = await decodePcm(music!, offset ? { start: offset, end: Number.MAX_SAFE_INTEGER } : undefined, part(opts, 0, 0.2));
        const dur = ctx.info!.duration;
        const base = ctx.info!.audio && orig > 0 ? await decodePcm(ctx.file, undefined, part(opts, 0.2, 0.4)) : null;
        const sr = base?.sampleRate ?? 48000;
        const frame = dsp.silence(dur, sr, 2);
        if (base) {
          const b = dsp.toChannels(base, 2);
          frame.channels.forEach((c, i) => c.set(b.channels[i]!.subarray(0, c.length)));
        }
        let mixed = dsp.mix(frame, add, orig / 100, vol / 100, loop);
        mixed = dsp.fade(mixed, 0, Math.min(1.5, dur / 4));
        const format = sameFormat(ctx.file.name);
        return { blob: await replaceAudio(ctx.file, mixed, format, part(opts, 0.4, 1)), filename: named(ctx.file, tr ? "muzikli" : "music", format) };
      }}
      stage={(ctx) => (
        <SoundStage ctx={ctx} lang={language} hint={music ? undefined : tr ? "Önce sağdan müzik dosyasını seçin." : "First choose the music file on the right."}
          fx={music ? { key: `${music.name}|${music.size}|${orig}|${vol}|${offset}|${loop}`, process: async (p) => {
            const add = await decodePcm(music, { start: offset, end: offset + 60 });
            const base = ctx.info!.audio && orig > 0 ? dsp.toChannels(p, 2) : dsp.silence(dsp.pcmDuration(p), p.sampleRate, 2);
            return dsp.mix(base, add, orig / 100, vol / 100, loop);
          } } : undefined} />
      )}
    >
      {(ctx) => (
        <>
          <Keys>
            <Key icon={<Music className="h-6 w-6" />} label={tr ? "Müzik / ses dosyası" : "Music or audio file"} value={music?.name ?? (tr ? "Seçin" : "Choose")} onClick={() => input.current?.click()} />
            <Panel lang={language} label={tr ? "Ses düzeyleri" : "Volumes"} icon={<SlidersHorizontal className="h-6 w-6" />} value={tr ? `Müzik %${vol} · Video %${orig}` : `Music ${vol}% · Video ${orig}%`}>
              <Range label={tr ? "Müzik" : "Music"} value={vol} min={0} max={150} step={5} onChange={setVol} show={`%${vol}`} />
              <Range label={tr ? "Videonun kendi sesi" : "Original sound"} value={orig} min={0} max={150} step={5} onChange={setOrig} show={`%${orig}`} />
            </Panel>
            <Panel lang={language} label={tr ? "Müziğin başlangıcı" : "Music start"} icon={<Rewind className="h-6 w-6" />} value={`${fmtTime(offset)}${loop ? (tr ? " · tekrarlar" : " · loops") : ""}`}>
              <Range label={tr ? "Müziğin kaçıncı saniyesinden başlasın" : "Start the music at"} value={offset} min={0} max={600} step={1} onChange={setOffset} show={fmtTime(offset, false)} />
              <label className="vt-check"><input type="checkbox" checked={loop} onChange={(e) => setLoop(e.target.checked)} /> {tr ? "Müzik kısaysa baştan tekrarla" : "Repeat if the music is shorter"}</label>
            </Panel>
          </Keys>
          <input ref={input} type="file" accept="audio/*,video/*,.mp3,.m4a,.wav,.ogg,.flac" className="vt-hidden" aria-label={tr ? "Müzik dosyası" : "Music file"}
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              const cap = Math.min(mediaPlan().maxBytes, ctx.limits.maxInputBytes);
              if (f.size > cap) return setErr(tr ? `Müzik dosyası en fazla ${Math.round(cap / 1048576)} MB olabilir.` : `The music file can be at most ${Math.round(cap / 1048576)} MB.`);
              if (!matchesKind(f, "av")) return setErr(tr ? "Bu dosya türü desteklenmiyor." : "This file type is not supported.");
              try {
                const { probe } = await import("../../../lib/media/core");
                const info = await probe(f);
                if (!info.audio) return setErr(tr ? "Bu dosyada ses yok." : "This file has no audio.");
                if (info.duration > ctx.limits.maxAudioSec) return setErr(tr ? "Müzik dosyası bu cihaz için çok uzun." : "The music file is too long for this device.");
                setErr(null);
                setMusic(f);
              } catch {
                setErr(tr ? "Müzik dosyası açılamadı." : "The music file could not be opened.");
              }
            }} />
          {err ? <p role="alert" className="field--full ph-alert ph-alert--error">{err}</p> : null}
        </>
      )}
    </MediaShell>
  );
}

/** Ses ayarı: ses dosyasında tek dalga çubuğu, videoda tek video; ikisinde de orijinal/yeni anahtarı. */
function SoundStage({ ctx, lang, fx, soundRange, hint }: { ctx: ShellCtx; lang: ToolProps["language"]; fx?: SoundFx; soundRange?: { start: number; end: number }; hint?: string }) {
  const duration = ctx.info!.duration;
  if (!ctx.info!.video) return <AudioStage file={ctx.file} url={ctx.url} lang={lang} duration={duration} fx={fx} soundRange={soundRange} hint={hint} />;
  // Önizleme örneği: en çok ilk bir dakika.
  return <Compare file={ctx.file} url={ctx.url} lang={lang} sound={fx} soundRange={soundRange ?? { start: 0, end: Math.min(60, duration) }} hint={hint} />;
}
