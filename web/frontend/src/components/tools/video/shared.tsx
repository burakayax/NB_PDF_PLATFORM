/** Araç dosyalarının ortak küçük parçaları. */
import type { ShellCtx } from "./MediaShell";
import { Pick, baseName, type Lang, type Opt } from "./kit";
import type { AudioFormat, MediaInfo, VideoFormat } from "../../../lib/media/types";
import { FileAudio, FileVideo } from "lucide-react";

export type ToolProps = { language: Lang };

/** Girdinin kabı korunur (tanınmıyorsa MP4). */
export function sameFormat(name: string): VideoFormat {
  const e = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase();
  return e === "webm" || e === "mkv" || e === "mov" ? e : "mp4";
}

/** Zincirde ad her adımda uzamasın: önceki adımın eki atılır, yalnız son işlem yazılır. */
const OLD_SUFFIX = /(?:-(?:sikistirilmis|compressed|boyutlandirilmis|resized|bilgi|info|temiz|clean|kesilmis|trimmed|birlestirilmis|merged|parcalar|parts|kirpilmis|cropped|dondurulmus|rotated|boomerang|ters|reversed|renk|color|yan-yana|side-by-side|kapatilmis|blurred|gif|video|kare|kareler|frame|frames|ses|audio|kucuk|small|cut|zil-sesi|ringtone|sessiz|muted|muzikli|music|yazili|text|logolu|watermarked|altyazi|subtitles|altyazili|subtitled|yeni|new|hizli|yavas|efektli|effect|sessizliksiz|no-silence|ses-ayarli|volume|\d+fps|\d+(?:\.\d+)?x))+$/i;
export const named = (file: File | { name: string }, suffix: string, ext: string) => `${baseName(file.name).replace(OLD_SUFFIX, "") || baseName(file.name)}-${suffix}.${ext}`;

export const FormatText = ({ t }: { t: string }) => <span className="vt-fmt">{t}</span>;

export function AudioFormatPick({ value, onChange, lang, only }: { value: AudioFormat; onChange: (f: AudioFormat) => void; lang: Lang; only?: AudioFormat[] }) {
  const tr = lang === "tr";
  const all: Opt<AudioFormat>[] = [
    { id: "mp3", text: "MP3", hint: tr ? "Her cihazda çalar" : "Plays everywhere", visual: <FormatText t="MP3" /> },
    { id: "m4a", text: "M4A", hint: tr ? "Küçük ve kaliteli (AAC)" : "Small and clear (AAC)", visual: <FormatText t="M4A" /> },
    { id: "wav", text: "WAV", hint: tr ? "Sıkıştırmasız, büyük" : "Uncompressed, large", visual: <FormatText t="WAV" /> },
    { id: "ogg", text: "OGG", hint: tr ? "Açık biçim (Opus)" : "Open format (Opus)", visual: <FormatText t="OGG" /> },
    { id: "flac", text: "FLAC", hint: tr ? "Kayıpsız sıkıştırma" : "Lossless compression", visual: <FormatText t="FLAC" /> },
  ];
  return <Pick lang={lang} label={tr ? "Ses biçimi" : "Audio format"} icon={<FileAudio className="h-6 w-6" />} value={value} onChange={onChange} options={only ? all.filter((o) => only.includes(o.id)) : all} />;
}

export function VideoFormatPick({ value, onChange, lang, hide }: { value: VideoFormat; onChange: (f: VideoFormat) => void; lang: Lang; /** Girdinin kendi biçimi: aynı biçime çevirmek anlamsız. */ hide?: string }) {
  const tr = lang === "tr";
  return (
    <Pick
      lang={lang}
      label={tr ? "Hedef biçim" : "Target format"}
      icon={<FileVideo className="h-6 w-6" />}
      value={value}
      onChange={onChange}
      options={[
        { id: "mp4", text: "MP4", hint: tr ? "En uyumlu: telefon, TV, sosyal ağ" : "Most compatible: phone, TV, social", visual: <FormatText t="MP4" /> },
        { id: "webm", text: "WebM", hint: tr ? "İnternet siteleri için küçük dosya" : "Small files for websites", visual: <FormatText t="WEBM" /> },
        { id: "mov", text: "MOV", hint: tr ? "Apple ve montaj programları" : "Apple and editing apps", visual: <FormatText t="MOV" /> },
        { id: "mkv", text: "MKV", hint: tr ? "Arşiv ve bilgisayar oynatıcıları" : "Archiving and desktop players", visual: <FormatText t="MKV" /> },
      ].filter((o) => o.id !== hide) as Opt<VideoFormat>[]}
    />
  );
}

export function mustDuration(ctx: ShellCtx): number {
  return ctx.info?.duration ?? 0;
}

export const videoOf = (i: MediaInfo | null) => i?.video ?? null;

export const longerThan = (seconds: number, limit: number, tr: boolean) =>
  seconds > limit + 0.5
    ? tr
      ? `Bu cihazda bu işlem en çok ${Math.round(limit / 60) >= 2 ? `${Math.round(limit / 60)} dakikalık` : `${limit} saniyelik`} içerikte çalışır. Önce Video Kes ya da Ses Kes ile kısaltın.`
      : `On this device this works for up to ${Math.round(limit / 60) >= 2 ? `${Math.round(limit / 60)} minutes` : `${limit} seconds`}. Trim it first.`
    : null;
