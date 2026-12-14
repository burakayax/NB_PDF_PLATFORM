/** Video/ses motorunun ortak türleri. Ağır kütüphane içermez (ana pakete girebilir). */
export type VideoFormat = "mp4" | "webm" | "mov" | "mkv";
export type AudioFormat = "mp3" | "wav" | "m4a" | "ogg" | "flac" | "aac";

export type Pcm = { sampleRate: number; channels: Float32Array[] };

export type MediaInfo = {
  bytes: number;
  duration: number;
  container: string;
  video: { width: number; height: number; fps: number; codec: string; rotation: number; bitrate: number | null; decodable: boolean } | null;
  audio: { codec: string; sampleRate: number; channels: number; bitrate: number | null; decodable: boolean } | null;
  tags: Record<string, string>;
};

export type RunOpts = {
  signal?: AbortSignal;
  /** 0..1 */
  onProgress?: (p: number) => void;
};

/** Kullanıcıya olduğu gibi gösterilebilecek iki dilli hata. */
export class MediaUserError extends Error {
  tr: string;
  en: string;
  constructor(tr: string, en: string) {
    super(tr);
    this.name = "MediaUserError";
    this.tr = tr;
    this.en = en;
  }
}

export class MediaCancelled extends Error {
  constructor() {
    super("cancelled");
    this.name = "MediaCancelled";
  }
}

export const VIDEO_MIME: Record<VideoFormat, string> = {
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  mkv: "video/x-matroska",
};

export const AUDIO_MIME: Record<AudioFormat, string> = {
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  ogg: "audio/ogg",
  flac: "audio/flac",
  aac: "audio/aac",
};
