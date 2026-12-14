/** Paket kopyalayan (kayıpsız) ve kare kare yeniden kuran işlemler. */
import { AudioBufferSource, CanvasSink, CanvasSource, EncodedPacketSink, EncodedVideoPacketSource } from "mediabunny";
import { pcmLength, resample } from "./audioDsp";
import { capScale } from "./limits";
import { audioBufferOf, convert, decodePcm } from "./convert";
import {
  audioCodecFor, check, even, newOutput, noVideoDecode, openInput, pickVideoCodec, rateFor, toBlob, unsupported,
  usableBitrate, videoBitrateFor, videoOutputFormat,
} from "./core";
import { MediaCancelled, MediaUserError, VIDEO_MIME, type Pcm, type RunOpts, type VideoFormat } from "./types";
import { NO_AUTO_KEYS, keyPicker, keyTimes } from "./keyframes";

const noVideo = () => new MediaUserError("Bu dosyada görüntü yok.", "This file has no video.");

/**
 * Video karelerine hiç dokunmadan (kalite kaybı olmadan) ses izini `pcm` ile değiştirir.
 * `pcm` null ise çıktı sessizdir.
 */
export async function replaceAudio(file: Blob, pcm: Pcm | null, format: VideoFormat, opts: RunOpts = {}): Promise<Blob> {
  const input = openInput(file);
  try {
    if (!(await input.canRead())) throw unsupported();
    const v = await input.getPrimaryVideoTrack();
    if (!v) throw noVideo();
    const codec = (await v.getCodec())!;
    const outFormat = videoOutputFormat(format);
    if (!outFormat.getSupportedVideoCodecs().includes(codec)) {
      // Kap bu görüntü türünü taşımıyorsa önce görüntü çevrilir, sonra ses takılır.
      const converted = await convert(file, { format, audio: "drop" }, { signal: opts.signal, onProgress: (p) => opts.onProgress?.(p * 0.8) });
      return await replaceAudio(converted, pcm, format, { signal: opts.signal, onProgress: (p) => opts.onProgress?.(0.8 + p * 0.2) });
    }
    const output = await newOutput((disk) => videoOutputFormat(format, disk), file.size);
    const video = new EncodedVideoPacketSource(codec);
    output.addVideoTrack(video, { rotation: await v.getRotation() });
    let audio: AudioBufferSource | null = null;
    let p: Pcm | null = null;
    if (pcm && pcmLength(pcm)) {
      const ac = await audioCodecFor(format);
      p = resample(pcm, rateFor(ac, pcm.sampleRate));
      audio = new AudioBufferSource({ codec: ac, bitrate: await usableBitrate(ac, p.sampleRate, p.channels.length, 192_000) });
      output.addAudioTrack(audio);
    }
    await output.start();
    const duration = await v.computeDuration();
    const t0 = await v.getFirstTimestamp();
    const meta = { decoderConfig: (await v.getDecoderConfig()) ?? undefined };
    const sink = new EncodedPacketSink(v);
    let audioAt = 0;
    const feedAudio = async (until: number) => {
      if (!audio || !p) return;
      const end = Math.min(pcmLength(p), Math.round(until * p.sampleRate));
      while (audioAt < end) {
        const next = Math.min(end, audioAt + p.sampleRate);
        await audio.add(audioBufferOf(p, audioAt, next));
        audioAt = next;
      }
    };
    let first = true;
    for await (const packet of sink.packets()) {
      if (opts.signal?.aborted) {
        await output.cancel();
        throw new MediaCancelled();
      }
      const ts = packet.timestamp - t0;
      await video.add(packet.clone({ timestamp: ts }), first ? meta : undefined);
      first = false;
      await feedAudio(ts + 0.5);
      opts.onProgress?.(Math.min(1, ts / Math.max(0.001, duration)));
    }
    await feedAudio(duration - t0);
    await output.finalize();
    return toBlob(output, VIDEO_MIME[format]);
  } finally {
    input.dispose();
  }
}

/** Videoyu görüntüyü yeniden sıkıştırmadan art arda `times` kez tekrarlar. */
export async function loopVideo(file: Blob, times: number, format: VideoFormat, opts: RunOpts = {}): Promise<Blob> {
  const input = openInput(file);
  try {
    if (!(await input.canRead())) throw unsupported();
    const v = await input.getPrimaryVideoTrack();
    if (!v) throw noVideo();
    const a = await input.getPrimaryAudioTrack();
    const codec = (await v.getCodec())!;
    const outFormat = videoOutputFormat(format);
    if (!outFormat.getSupportedVideoCodecs().includes(codec)) {
      const converted = await convert(file, { format }, { signal: opts.signal });
      return await loopVideo(converted, times, format, opts);
    }
    const pcm = a ? await decodePcm(file, undefined, { signal: opts.signal }) : null;
    const t0 = await v.getFirstTimestamp();
    const span = (await v.computeDuration()) - t0;
    const output = await newOutput((disk) => videoOutputFormat(format, disk), file.size * times);
    const video = new EncodedVideoPacketSource(codec);
    output.addVideoTrack(video, { rotation: await v.getRotation() });
    let audio: AudioBufferSource | null = null;
    let p: Pcm | null = null;
    if (pcm) {
      const ac = await audioCodecFor(format);
      // Her turun sesi görüntü süresine eşitlenir (kayma birikmez).
      const sized: Pcm = {
        sampleRate: pcm.sampleRate,
        channels: pcm.channels.map((c) => {
          const r = new Float32Array(Math.round(span * pcm.sampleRate));
          r.set(c.subarray(0, r.length));
          return r;
        }),
      };
      p = resample(sized, rateFor(ac, pcm.sampleRate));
      audio = new AudioBufferSource({ codec: ac, bitrate: await usableBitrate(ac, p.sampleRate, p.channels.length, 192_000) });
      output.addAudioTrack(audio);
    }
    await output.start();
    const meta = { decoderConfig: (await v.getDecoderConfig()) ?? undefined };
    const sink = new EncodedPacketSink(v);
    let seq = 0;
    for (let k = 0; k < times; k++) {
      for await (const packet of sink.packets()) {
        if (opts.signal?.aborted) {
          await output.cancel();
          throw new MediaCancelled();
        }
        await video.add(packet.clone({ timestamp: packet.timestamp - t0 + k * span, sequenceNumber: seq }), seq === 0 ? meta : undefined);
        seq++;
      }
      if (audio && p) await audio.add(audioBufferOf(p, 0, pcmLength(p)));
      opts.onProgress?.((k + 1) / times);
    }
    await output.finalize();
    return toBlob(output, VIDEO_MIME[format]);
  } finally {
    input.dispose();
  }
}

export type Composer = {
  canvas: OffscreenCanvas;
  ctx: OffscreenCanvasRenderingContext2D;
  /** Tuvaldeki görüntüyü `t` anına `dur` saniyelik kare olarak ekler. */
  push: (t: number, dur: number) => Promise<void>;
};

export type ComposeSpec = {
  format?: VideoFormat;
  width: number;
  height: number;
  fps: number;
  /** Toplam süre (ilerleme ve ses boyu için). */
  duration: number;
  audio?: Pcm | null;
  videoBitrate?: number;
  /** Kaynak videonun anahtar kare anları, çıktı zamanına çevrilmiş (kapak aynı kalsın). */
  keys?: number[];
  produce: (c: Composer) => Promise<void>;
};

export async function compose(spec: ComposeSpec, opts: RunOpts = {}): Promise<Blob> {
  check(opts.signal);
  const format = spec.format ?? "mp4";
  const width = even(spec.width);
  const height = even(spec.height);
  // Paketin çıktı çözünürlüğü sınırı: araç tam ölçüde çizer, kodlayıcıya oranı korunarak küçültülmüş kare gider.
  const k = capScale(width, height);
  const outWidth = k < 1 ? even(width * k) : width;
  const outHeight = k < 1 ? even(height * k) : height;
  const bitrate = spec.videoBitrate ?? videoBitrateFor(outWidth, outHeight, spec.fps, 0.09);
  const codec = await pickVideoCodec(format, outWidth, outHeight, bitrate);
  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext("2d")!;
  const outCanvas = k < 1 ? new OffscreenCanvas(outWidth, outHeight) : canvas;
  const outCtx = k < 1 ? outCanvas.getContext("2d")! : null;
  const output = await newOutput((disk) => videoOutputFormat(format, disk), (bitrate / 8) * spec.duration);
  const pick = spec.keys ? keyPicker(spec.keys) : null;
  const video = new CanvasSource(outCanvas, { codec, bitrate, keyFrameInterval: pick ? NO_AUTO_KEYS : 2 });
  output.addVideoTrack(video);
  let audio: AudioBufferSource | null = null;
  let p: Pcm | null = null;
  if (spec.audio && pcmLength(spec.audio)) {
    const ac = await audioCodecFor(format);
    p = resample(spec.audio, rateFor(ac, spec.audio.sampleRate));
    audio = new AudioBufferSource({ codec: ac, bitrate: await usableBitrate(ac, p.sampleRate, p.channels.length, 192_000) });
    output.addAudioTrack(audio);
  }
  await output.start();
  let audioAt = 0;
  const feedAudio = async (until: number) => {
    if (!audio || !p) return;
    const end = Math.min(pcmLength(p), Math.round(until * p.sampleRate));
    while (audioAt < end) {
      const next = Math.min(end, audioAt + p.sampleRate);
      await audio.add(audioBufferOf(p, audioAt, next));
      audioAt = next;
    }
  };
  try {
    let n = 0;
    await spec.produce({
      canvas,
      ctx,
      push: async (t, dur) => {
        check(opts.signal);
        outCtx?.drawImage(canvas, 0, 0, outWidth, outHeight);
        await video.add(t, dur, pick?.(t));
        await feedAudio(t + 0.5);
        opts.onProgress?.(Math.min(0.99, (t + dur) / Math.max(0.001, spec.duration)));
        if (++n % 10 === 0) await new Promise((r) => setTimeout(r, 0));
      },
    });
    await feedAudio(spec.duration);
    await output.finalize();
  } catch (e) {
    void output.cancel();
    throw e;
  }
  opts.onProgress?.(1);
  return toBlob(output, VIDEO_MIME[format]);
}

export type Clip = {
  duration: number;
  width: number;
  height: number;
  fps: number;
  hasAudio: boolean;
  /** Anahtar kare anları (ilk kareye göre). */
  keys: number[];
  /** Verilen anlardaki kareleri sırayla döndürür (anlar artan olmalı). */
  frames: (times: number[]) => AsyncGenerator<OffscreenCanvas | HTMLCanvasElement | null>;
  close: () => void;
};

/** Bir videoyu kare okumak için açar; `box` verilirse kareler o kutuya sığdırılmış (ya da kırpılmış) gelir. */
export async function openClip(file: Blob, box?: { width: number; height: number; fit: "contain" | "cover" }): Promise<Clip> {
  const input = openInput(file);
  try {
    if (!(await input.canRead())) throw unsupported();
    const v = await input.getPrimaryVideoTrack();
    if (!v) throw noVideo();
    if (!(await v.canDecode())) throw noVideoDecode();
    const width = await v.getDisplayWidth();
    const height = await v.getDisplayHeight();
    const stats = await v.computePacketStats(120);
    const first = await v.getFirstTimestamp();
    const sink = new CanvasSink(v, box ? { width: even(box.width), height: even(box.height), fit: box.fit, poolSize: 3 } : { poolSize: 3 });
    return {
      duration: await v.computeDuration(),
      width,
      height,
      fps: Math.min(60, stats.averagePacketRate || 30),
      hasAudio: !!(await input.getPrimaryAudioTrack()),
      keys: (await keyTimes(v)).map((t) => t - first),
      async *frames(times) {
        for await (const w of sink.canvasesAtTimestamps(times.map((t) => Math.max(first, t)))) yield w ? w.canvas : null;
      },
      close: () => input.dispose(),
    };
  } catch (e) {
    input.dispose();
    throw e;
  }
}
