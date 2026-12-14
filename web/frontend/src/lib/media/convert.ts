/** Tek dosyalık video dönüştürme ve ses okuma/yazma. */
import {
  AudioBufferSink, AudioBufferSource, Conversion, ConversionCanceledError, canEncodeAudio,
  VideoSample, type InputAudioTrack, type VideoCodec,
} from "mediabunny";
import { pcmLength, resample } from "./audioDsp";
import { capScale } from "./limits";
import {
  VIDEO_CODECS, audioCodecFor, audioOutputFormat, check, even, newOutput, noVideoDecode, noVideoEncode, openInput,
  pickVideoCodec, rateFor, toBlob, unsupported, usableBitrate, videoBitrateFor, videoOutputFormat,
} from "./core";
import {
  AUDIO_MIME, MediaCancelled, MediaUserError, VIDEO_MIME,
  type AudioFormat, type Pcm, type RunOpts, type VideoFormat,
} from "./types";
import { NO_AUTO_KEYS, keyPicker, keyTimes, withKey } from "./keyframes";

export type ConvertSpec = {
  format: VideoFormat;
  trim?: { start: number; end: number };
  /** Çıktı ölçüsü. fit: contain = siyah kenar, cover = kırparak doldur. */
  size?: { width: number; height: number; fit: "contain" | "cover" | "fill" };
  /** Döndürme sonrası görüntü pikseli cinsinden kırpma. */
  crop?: { left: number; top: number; width: number; height: number };
  rotate?: 0 | 90 | 180 | 270;
  flip?: boolean;
  fps?: number;
  videoBitrate?: number;
  /** Görüntüyü mutlaka yeniden sıkıştır. */
  forceVideo?: boolean;
  audio?: "keep" | "drop";
  audioBitrate?: number;
  stripTags?: boolean;
  /** Her karenin üstüne çizim (yazı, logo, altyazı, filtre…). Verilirse boyut `width`×`height` olur. */
  overlay?: {
    width: number;
    height: number;
    draw: (ctx: OffscreenCanvasRenderingContext2D, sample: VideoSample, t: number) => void;
  };
};

async function runConversion(conversion: Conversion, opts: RunOpts) {
  check(opts.signal);
  const abort = () => void conversion.cancel();
  opts.signal?.addEventListener("abort", abort);
  conversion.onProgress = (p) => opts.onProgress?.(p);
  try {
    await conversion.execute();
  } catch (e) {
    if (e instanceof ConversionCanceledError || opts.signal?.aborted) throw new MediaCancelled();
    throw e;
  } finally {
    opts.signal?.removeEventListener("abort", abort);
  }
}

export async function convert(file: Blob, spec: ConvertSpec, opts: RunOpts = {}): Promise<Blob> {
  check(opts.signal);
  const input = openInput(file);
  try {
    if (!(await input.canRead())) throw unsupported();
    const v = await input.getPrimaryVideoTrack();
    if (!v) throw new MediaUserError("Bu dosyada görüntü yok.", "This file has no video.");
    const a = spec.audio === "drop" ? null : await input.getPrimaryAudioTrack();
    const srcW = await v.getDisplayWidth();
    const srcH = await v.getDisplayHeight();
    const stats = await v.computePacketStats(300);
    const srcRate = stats.averageBitrate || 0;
    const fps = spec.fps ?? Math.min(60, stats.averagePacketRate || 30);
    const rot = spec.rotate ?? 0;
    const baseW = even(spec.overlay?.width ?? spec.size?.width ?? spec.crop?.width ?? (rot % 180 ? srcH : srcW));
    const baseH = even(spec.overlay?.height ?? spec.size?.height ?? spec.crop?.height ?? (rot % 180 ? srcW : srcH));
    // Paketin çıktı çözünürlüğü sınırı: aşan çıktı oranı bozulmadan küçültülür (kesme/sıkıştırma da yeniden kodlanır).
    const k = capScale(baseW, baseH);
    const capped = k < 1;
    const outW = capped ? even(baseW * k) : baseW;
    const outH = capped ? even(baseH * k) : baseH;

    const reencode = !!(spec.forceVideo || spec.overlay || spec.size || spec.crop || spec.fps || capped);
    // Ayar verilmediyse: kaynağın bit hızı korunur (ölçü küçüldüyse orantılı); görünür kayıp olmayacak tabanın altına inilmez.
    const ratio = Math.min(1, (outW * outH) / Math.max(1, srcW * srcH));
    const bitrate = Math.round(spec.videoBitrate ?? Math.max(videoBitrateFor(outW, outH, fps, 0.09), Math.min(srcRate * ratio * 1.15, videoBitrateFor(outW, outH, fps, 0.25))));
    const output = await newOutput((disk) => videoOutputFormat(spec.format, disk), file.size);
    const srcCodec = (await v.getCodec()) as VideoCodec;
    // MP4/MOV her cihazda açılsın diye yalnız H.264 / HEVC olduğu gibi kopyalanır (VP9, AV1 yeniden kodlanır).
    const copyable: VideoCodec[] = spec.format === "mp4" || spec.format === "mov" ? ["avc", "hevc"] : [...VIDEO_CODECS[spec.format]];
    if (spec.format === "mkv") copyable.push("hevc", "av1");
    const canCopy = !reencode && copyable.includes(srcCodec);
    if (!canCopy && !(await v.canDecode())) throw noVideoDecode();
    const codec = canCopy ? undefined : await pickVideoCodec(spec.format, outW, outH, bitrate);
    const audioCodec = a ? await audioCodecFor(spec.format) : null;

    const canvas = spec.overlay ? new OffscreenCanvas(outW, outH) : null;
    const ctx = canvas?.getContext("2d") ?? null;

    // Yeniden kodlanıyorsa kapak aynı kalsın diye anahtar kareler kaynaktaki anlara konur.
    const from = spec.trim?.start ?? Math.max(0, await v.getFirstTimestamp());
    const pick = canCopy ? null : keyPicker((await keyTimes(v)).map((t) => t - from));

    const conversion = await Conversion.init({
      input,
      output,
      tracks: "primary",
      trim: spec.trim,
      tags: spec.stripTags ? {} : undefined,
      showWarnings: false,
      video: {
        ...(codec ? { codec, bitrate } : {}),
        ...(pick ? { keyFrameInterval: NO_AUTO_KEYS } : {}),
        ...(spec.overlay
          ? {
              forceTranscode: true,
              allowRotationMetadata: false,
              processedWidth: outW,
              processedHeight: outH,
              process: (sample: VideoSample) => {
                ctx!.save();
                if (capped) ctx!.scale(outW / baseW, outH / baseH);
                spec.overlay!.draw(ctx!, sample, sample.timestamp + (spec.trim?.start ?? 0));
                ctx!.restore();
                return new VideoSample(canvas!, { timestamp: sample.timestamp, duration: sample.duration, encodeOptions: pick?.(sample.timestamp) });
              },
            }
          : {
              width: spec.size || capped ? outW : undefined,
              height: spec.size || capped ? outH : undefined,
              fit: spec.size?.fit ?? (capped ? "fill" : undefined),
              crop: spec.crop && { ...spec.crop, width: even(spec.crop.width), height: even(spec.crop.height) },
              rotate: rot,
              flip: spec.flip,
              allowRotationMetadata: !spec.flip,
              frameRate: spec.fps,
              forceTranscode: spec.forceVideo || !!spec.fps,
              process: pick ? (sample: VideoSample) => withKey(sample, pick(sample.timestamp)) : undefined,
            }),
      },
      audio: a
        ? { codec: audioCodec!, ...(spec.audioBitrate ? { bitrate: spec.audioBitrate, forceTranscode: true } : {}) }
        : { discard: true },
    });
    const lost = conversion.discardedTracks.find((d) => d.reason !== "discarded_by_user" && d.track.type === "video");
    if (lost) throw lost.reason === "no_encodable_target_codec" ? noVideoEncode() : noVideoDecode();
    // Ses kopyalanamıyor/çevrilemiyorsa sessizce atılmaz.
    if (a && conversion.discardedTracks.some((d) => d.reason !== "discarded_by_user" && d.track.type === "audio" && d.track.id === a.id)) {
      throw new MediaUserError("Videodaki ses bu tarayıcıda işlenemiyor.", "The audio in this video cannot be processed by this browser.");
    }
    if (!conversion.isValid) throw unsupported();
    await runConversion(conversion, opts);
    return toBlob(output, VIDEO_MIME[spec.format]);
  } finally {
    input.dispose();
  }
}

/** Dosyanın sesini belleğe açar (en çok 2 kanal). */
export async function decodePcm(file: Blob, range?: { start: number; end: number }, opts: RunOpts = {}): Promise<Pcm> {
  const input = openInput(file);
  try {
    if (!(await input.canRead())) return await decodeWithWebAudio(file, range);
    const a: InputAudioTrack | null = await input.getPrimaryAudioTrack();
    if (!a) throw new MediaUserError("Bu dosyada ses yok.", "This file has no audio.");
    if (!(await a.canDecode())) return await decodeWithWebAudio(file, range);
    const sampleRate = await a.getSampleRate();
    const outCh = Math.min(2, await a.getNumberOfChannels());
    const total = await a.computeDuration();
    const start = range?.start ?? 0;
    const end = Math.min(range?.end ?? total, total);
    const length = Math.max(1, Math.round((end - start) * sampleRate));
    const channels = Array.from({ length: outCh }, () => new Float32Array(length));
    const sink = new AudioBufferSink(a);
    for await (const { buffer, timestamp } of sink.buffers(start, end)) {
      check(opts.signal);
      const at = Math.round((timestamp - start) * sampleRate);
      const data = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
      // 5.1 gibi çok kanallıda orta (konuşma) kanalı iki yana eklenir.
      const centre = data.length >= 6 ? data[2]! : null;
      for (let c = 0; c < outCh; c++) {
        const dst = channels[c]!;
        const src = data[Math.min(c, data.length - 1)]!;
        const to = Math.min(buffer.length, length - at);
        for (let i = Math.max(0, -at); i < to; i++) dst[at + i] = src[i]! + (centre ? centre[i]! * 0.707 : 0);
      }
      opts.onProgress?.(Math.min(1, (timestamp - start) / Math.max(0.001, end - start)));
    }
    return { sampleRate, channels };
  } finally {
    input.dispose();
  }
}

async function decodeWithWebAudio(file: Blob, range?: { start: number; end: number }): Promise<Pcm> {
  const ac = new AudioContext();
  try {
    const buf = await ac.decodeAudioData(await file.arrayBuffer());
    const n = Math.min(2, buf.numberOfChannels);
    const a = Math.round((range?.start ?? 0) * buf.sampleRate);
    const b = Math.round((range?.end ?? buf.duration) * buf.sampleRate);
    return { sampleRate: buf.sampleRate, channels: Array.from({ length: n }, (_, i) => buf.getChannelData(i).slice(a, b)) };
  } catch {
    throw unsupported();
  } finally {
    void ac.close();
  }
}

export const audioBufferOf = (p: Pcm, from: number, to: number) => {
  const buf = new AudioBuffer({ length: to - from, sampleRate: p.sampleRate, numberOfChannels: p.channels.length });
  for (let c = 0; c < p.channels.length; c++) buf.copyToChannel(p.channels[c]!.subarray(from, to) as Float32Array<ArrayBuffer>, c);
  return buf;
};

export async function encodePcm(pcm: Pcm, format: AudioFormat, bitrate = 192_000, opts: RunOpts = {}): Promise<Blob> {
  if (!pcmLength(pcm)) throw new MediaUserError("Çıktıda ses kalmadı.", "There is no audio left in the output.");
  const codec = await audioCodecFor(format);
  const p = resample(pcm, rateFor(codec, pcm.sampleRate));
  const output = await newOutput((disk) => audioOutputFormat(format, disk), pcmLength(p) * p.channels.length * 2);
  const lossless = codec === "pcm-s16" || codec === "flac";
  const source = new AudioBufferSource(lossless ? { codec } : { codec, bitrate: await usableBitrate(codec, p.sampleRate, p.channels.length, bitrate) });
  output.addAudioTrack(source);
  await output.start();
  const step = p.sampleRate;
  for (let at = 0; at < pcmLength(p); at += step) {
    if (opts.signal?.aborted) {
      await output.cancel();
      throw new MediaCancelled();
    }
    await source.add(audioBufferOf(p, at, Math.min(pcmLength(p), at + step)));
    opts.onProgress?.(Math.min(1, (at + step) / pcmLength(p)));
    await new Promise((r) => setTimeout(r, 0));
  }
  await output.finalize();
  return toBlob(output, AUDIO_MIME[format]);
}

/** Videodan (ya da ses dosyasından) sesi hedef türe çevirir. Aynı codec ise kayıpsız kopyalar. */
export async function extractAudio(file: Blob, format: AudioFormat, bitrate?: number, range?: { start: number; end: number }, opts: RunOpts = {}): Promise<Blob> {
  const input = openInput(file);
  try {
    if (!(await input.canRead())) return await encodePcm(await decodeWithWebAudio(file, range), format, bitrate, opts);
    const a = await input.getPrimaryAudioTrack();
    if (!a) throw new MediaUserError("Bu dosyada ses yok.", "This file has no audio.");
    if (!(await a.canDecode())) return await encodePcm(await decodeWithWebAudio(file, range), format, bitrate, opts);
    const codec = await audioCodecFor(format);
    const output = await newOutput((disk) => audioOutputFormat(format, disk), file.size);
    const rate = rateFor(codec, await a.getSampleRate());
    const channels = Math.min(2, await a.getNumberOfChannels());
    const lossy = codec !== "pcm-s16" && codec !== "flac";
    const same = (await a.getCodec()) === codec;
    // Kayıplı hedefte bit hızı: istenen; yoksa kaynak aynı türdeyse kopyalanır, değilse 192 kbps.
    let wanted: number | undefined;
    if (lossy && (bitrate || !same) && (await canEncodeAudio(codec))) wanted = await usableBitrate(codec, rate, channels, bitrate ?? 192_000);
    const conversion = await Conversion.init({
      input,
      output,
      tracks: "primary",
      trim: range,
      showWarnings: false,
      video: { discard: true },
      audio: {
        codec,
        numberOfChannels: channels,
        sampleRate: rate,
        ...(wanted ? { bitrate: wanted, forceTranscode: !!bitrate } : {}),
      },
    });
    if (!conversion.isValid) return await encodePcm(await decodePcm(file, range, opts), format, bitrate, opts);
    await runConversion(conversion, opts);
    return toBlob(output, AUDIO_MIME[format]);
  } finally {
    input.dispose();
  }
}
