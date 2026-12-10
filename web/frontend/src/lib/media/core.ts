/**
 * VİDEO / SES MOTORU (çekirdek) — açma, bilgi okuma, kodlayıcı seçimi.
 * Her şey tarayıcıda (WebCodecs + Mediabunny, MPL-2.0). Ağırdır: yalnız araç açılınca yüklenir.
 */
import {
  ALL_FORMATS, AdtsOutputFormat, BlobSource, BufferTarget, FlacOutputFormat, Input, MkvOutputFormat, MovOutputFormat,
  Mp3OutputFormat, Mp4OutputFormat, OggOutputFormat, Output, WavOutputFormat, WebMOutputFormat,
  canEncodeAudio, getFirstEncodableVideoCodec, StreamTarget,
  type AudioCodec, type OutputFormat, type VideoCodec,
} from "mediabunny";
import { MediaCancelled, MediaUserError, type AudioFormat, type MediaInfo, type VideoFormat } from "./types";
import { diskFile, type DiskFile } from "./disk";

export function openInput(file: Blob): Input {
  return new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
}

export const unsupported = () =>
  new MediaUserError(
    "Bu dosya açılamadı. MP4, MOV, MKV, WebM, TS, 3GP, MP3, WAV, M4A, OGG ya da FLAC ekleyin (AVI, WMV ve FLV desteklenmiyor).",
    "This file could not be opened. Add an MP4, MOV, MKV, WebM, TS, 3GP, MP3, WAV, M4A, OGG or FLAC file (AVI, WMV and FLV are not supported).",
  );

export const noVideoDecode = () =>
  new MediaUserError(
    "Tarayıcınız bu videonun sıkıştırma türünü açamıyor. Güncel Chrome, Edge ya da Safari ile deneyin.",
    "Your browser cannot decode this video's codec. Try an up-to-date Chrome, Edge or Safari.",
  );

export const noVideoEncode = () =>
  new MediaUserError(
    "Tarayıcınız bu ölçüde video kaydedemiyor. Daha küçük bir çözünürlük seçin ya da güncel Chrome / Edge ile deneyin.",
    "Your browser cannot save video at this size. Pick a smaller resolution or try an up-to-date Chrome / Edge.",
  );

export async function probe(file: Blob): Promise<MediaInfo> {
  const input = openInput(file);
  try {
    if (!(await input.canRead())) throw unsupported();
    const v = await input.getPrimaryVideoTrack();
    const a = await input.getPrimaryAudioTrack();
    if (!v && !a) throw unsupported();
    const duration = await input.computeDuration();
    const format = await input.getFormat();
    let video: MediaInfo["video"] = null;
    if (v) {
      const stats = await v.computePacketStats(300);
      video = {
        width: await v.getDisplayWidth(),
        height: await v.getDisplayHeight(),
        fps: Math.round(stats.averagePacketRate * 100) / 100,
        codec: String((await v.getCodec()) ?? "?"),
        rotation: await v.getRotation(),
        bitrate: stats.averageBitrate || null,
        decodable: await v.canDecode(),
      };
    }
    let audio: MediaInfo["audio"] = null;
    if (a) {
      audio = {
        codec: String((await a.getCodec()) ?? "?"),
        sampleRate: await a.getSampleRate(),
        channels: await a.getNumberOfChannels(),
        bitrate: (await a.computePacketStats(200)).averageBitrate || null,
        decodable: await a.canDecode(),
      };
    }
    const raw = (await input.getMetadataTags().catch(() => ({}))) as Record<string, unknown>;
    const tags: Record<string, string> = {};
    for (const [k, val] of Object.entries(raw)) {
      if (k === "raw" && val && typeof val === "object") {
        for (const [rk, rv] of Object.entries(val as Record<string, unknown>)) if (typeof rv === "string" && rv) tags[rk] = rv.slice(0, 200);
      } else if (typeof val === "string") tags[k] = val.slice(0, 200);
      else if (val instanceof Date) tags[k] = val.toISOString();
    }
    return { bytes: file.size, duration, container: format.name, video, audio, tags };
  } catch (e) {
    if (e instanceof MediaUserError) throw e;
    throw unsupported();
  } finally {
    input.dispose();
  }
}

const registered = new Set<string>();
/** Tarayıcıda yerleşik kodlayıcı yoksa küçük WASM kodlayıcıyı yükler (yalnız gerektiğinde iner). */
export async function ensureEncoder(codec: "mp3" | "aac" | "flac"): Promise<void> {
  if (registered.has(codec) || (await canEncodeAudio(codec))) return;
  if (codec === "mp3") (await import("@mediabunny/mp3-encoder")).registerMp3Encoder();
  else if (codec === "aac") (await import("@mediabunny/aac-encoder")).registerAacEncoder();
  else (await import("@mediabunny/flac-encoder")).registerFlacEncoder();
  registered.add(codec);
}

export const VIDEO_CODECS: Record<VideoFormat, VideoCodec[]> = {
  mp4: ["avc", "vp9", "av1"],
  mov: ["avc", "vp9"],
  webm: ["vp9", "vp8", "av1"],
  mkv: ["avc", "vp9", "vp8"],
};

/** `toDisk`: dosya sonradan başa dönülerek tamamlanır, tümü bellekte tutulmaz. */
export function videoOutputFormat(f: VideoFormat, toDisk = false): OutputFormat {
  const fastStart = toDisk ? false : ("in-memory" as const);
  if (f === "webm") return new WebMOutputFormat();
  if (f === "mkv") return new MkvOutputFormat();
  if (f === "mov") return new MovOutputFormat({ fastStart });
  return new Mp4OutputFormat({ fastStart });
}

export function audioOutputFormat(f: AudioFormat, toDisk = false): OutputFormat {
  if (f === "mp3") return new Mp3OutputFormat();
  if (f === "wav") return new WavOutputFormat();
  if (f === "ogg") return new OggOutputFormat();
  if (f === "flac") return new FlacOutputFormat();
  if (f === "aac") return new AdtsOutputFormat();
  return new Mp4OutputFormat({ fastStart: toDisk ? false : "in-memory" });
}

export async function audioCodecFor(f: AudioFormat | VideoFormat): Promise<AudioCodec> {
  if (f === "mp3") { await ensureEncoder("mp3"); return "mp3"; }
  if (f === "wav") return "pcm-s16";
  if (f === "ogg" || f === "webm") return "opus";
  if (f === "flac") { await ensureEncoder("flac"); return "flac"; }
  await ensureEncoder("aac");
  return "aac";
}

export function rateFor(codec: AudioCodec, rate: number): number {
  if (codec === "opus") return 48000;
  if ((codec === "mp3" || codec === "aac") && rate !== 44100 && rate !== 48000) return 44100;
  return rate;
}

/** İstenen bit hızı kabul edilmiyorsa (ör. tek kanalda yüksek AAC) bir alt basamağa iner. */
export async function usableBitrate(codec: AudioCodec, sampleRate: number, numberOfChannels: number, wanted: number): Promise<number> {
  wanted = Math.round(wanted);
  for (const b of [wanted, 256_000, 192_000, 160_000, 128_000, 96_000, 64_000, 48_000, 32_000]) {
    if (b > wanted) continue;
    if (await canEncodeAudio(codec, { bitrate: b, sampleRate, numberOfChannels })) return b;
  }
  return wanted;
}

/** Görüntü hızı ve ölçüye göre hedef bit hızı (bit/sn). bpp: piksel başına bit. */
export function videoBitrateFor(w: number, h: number, fps: number, bpp = 0.1): number {
  // Küçük görüntüde piksel başına daha çok bit gerekir.
  const boost = Math.min(1.8, Math.max(0.8, ((1280 * 720) / Math.max(1, w * h)) ** 0.25));
  return Math.round(Math.max(120_000, w * h * Math.min(60, Math.max(10, fps)) * bpp * boost));
}

export const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

export async function pickVideoCodec(format: VideoFormat, width: number, height: number, bitrate: number): Promise<VideoCodec> {
  const codec = await getFirstEncodableVideoCodec(VIDEO_CODECS[format], { width, height, bitrate });
  if (!codec) throw noVideoEncode();
  return codec;
}

export const check = (signal?: AbortSignal) => {
  if (signal?.aborted) throw new MediaCancelled();
};

/** Bu boyutun üstündeki işler çıktıyı belleğe değil diske yazar. */
export const DISK_FROM = 150 * 1024 * 1024;
const disks = new WeakMap<Output, DiskFile>();

/** `expected`: işlenen girdinin boyutu (bayt). `format` diske yazılacak biçimi `toDisk` ile alır. */
export async function newOutput(format: (toDisk: boolean) => OutputFormat, expected = 0): Promise<Output> {
  const disk = expected >= DISK_FROM ? await diskFile(expected) : null;
  if (!disk) return new Output({ format: format(false), target: new BufferTarget() });
  const output = new Output({ format: format(true), target: new StreamTarget(disk.writable, { chunked: true, chunkSize: 8 * 1024 * 1024 }) });
  disks.set(output, disk);
  return output;
}

export async function toBlob(output: Output, mime: string): Promise<Blob> {
  const disk = disks.get(output);
  return disk ? disk.file(mime) : new Blob([(output.target as BufferTarget).buffer!], { type: mime });
}
