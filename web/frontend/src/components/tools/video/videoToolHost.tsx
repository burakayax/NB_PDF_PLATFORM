import { Suspense, type ComponentType } from "react";
import type { Language } from "../../../i18n/landing";
import { lazyWithRetry } from "../../../lib/lazyWithRetry";
import { ToolPageContext } from "../../common/toolPageContext";

/**
 * VİDEO VE SES ARAÇLARI — slug → bileşen. Her aile kendi parçasında yüklenir; yalnız açılınca iner.
 * Yeni araç: seo/videoToolsData.mjs (ya da audioToolsData.mjs) kaydı + buraya bileşen.
 */
type Comp = ComponentType<{ language: Language }>;
const from = <M,>(load: () => Promise<M>, name: keyof M) => lazyWithRetry(() => load().then((m) => ({ default: m[name] as unknown as Comp })));

const convertF = () => import("./convertTools");
const editF = () => import("./editTools");
const textF = () => import("./textTools");
const soundF = () => import("./soundTools");
const speechF = () => import("./speechTools");
const gifF = () => import("./gifTools");
const recF = () => import("./recordTools");

const COMPONENTS: Record<string, ReturnType<typeof lazyWithRetry<Comp>>> = {
  "video-sikistirma": from(convertF, "CompressVideoTool"),
  "video-donusturucu": from(convertF, "VideoConverterTool"),
  "mov-mp4-cevirme": from(convertF, "MovToMp4Tool"),
  "webm-mp4-cevirme": from(convertF, "WebmToMp4Tool"),
  "mkv-mp4-cevirme": from(convertF, "MkvToMp4Tool"),
  "video-boyutlandirma": from(convertF, "ResizeVideoTool"),
  "video-fps-degistirme": from(convertF, "VideoFpsTool"),
  "video-bilgisi": from(convertF, "VideoInfoTool"),
  "video-bilgi-silme": from(convertF, "RemoveMetadataTool"),
  "video-kesme": from(editF, "TrimVideoTool"),
  "video-birlestirme": from(editF, "MergeVideoTool"),
  "video-bolme": from(editF, "SplitVideoTool"),
  "video-tekrarlama": from(editF, "LoopVideoTool"),
  "video-kirpma": from(editF, "CropVideoTool"),
  "video-dondurme": from(editF, "RotateVideoTool"),
  "video-hizlandirma": from(editF, "SpeedVideoTool"),
  "video-ters-cevirme": from(editF, "ReverseVideoTool"),
  "video-renk-ayari": from(editF, "ColorVideoTool"),
  "videolari-yan-yana-koyma": from(editF, "SideBySideTool"),
  "video-bulaniklastirma": from(editF, "BlurVideoTool"),
  "videoya-yazi-ekleme": from(textF, "AddTextTool"),
  "videoya-filigran-ekleme": from(textF, "WatermarkVideoTool"),
  "videoya-altyazi-ekleme": from(textF, "AddSubtitleTool"),
  "altyazi-donusturucu": from(textF, "SubtitleConvertTool"),
  "videodan-ses-cikarma": from(soundF, "ExtractAudioTool"),
  "video-ses-kaldirma": from(soundF, "MuteVideoTool"),
  "videoya-muzik-ekleme": from(soundF, "AddMusicTool"),
  "video-ses-yukseltme": from(soundF, "VideoVolumeTool"),
  "ses-donusturucu": from(soundF, "AudioConverterTool"),
  "m4a-mp3-cevirme": from(soundF, "M4aToMp3Tool"),
  "wav-mp3-cevirme": from(soundF, "WavToMp3Tool"),
  "whatsapp-ses-mp3-cevirme": from(soundF, "WhatsappToMp3Tool"),
  "ses-sikistirma": from(soundF, "CompressAudioTool"),
  "ses-kesme": from(soundF, "AudioCutterTool"),
  "zil-sesi-yapma": from(soundF, "RingtoneTool"),
  "ses-birlestirme": from(soundF, "MergeAudioTool"),
  "ses-yukseltme": from(soundF, "AudioVolumeTool"),
  "ses-hizi-degistirme": from(soundF, "AudioSpeedTool"),
  "ses-degistirici": from(soundF, "VoiceChangerTool"),
  "ses-ters-cevirme": from(soundF, "ReverseAudioTool"),
  "sessizlik-silme": from(soundF, "RemoveSilenceTool"),
  "gurultu-azaltma": from(soundF, "NoiseReductionTool"),
  "ses-yaziya-cevirme": from(speechF, "SpeechToTextTool"),
  "videodan-gif-yapma": from(gifF, "VideoToGifTool"),
  "gif-mp4-cevirme": from(gifF, "GifToMp4Tool"),
  "videodan-fotograf-alma": from(gifF, "FramesTool"),
  "fotograftan-video-yapma": from(gifF, "PhotosToVideoTool"),
  "sesten-video-yapma": from(gifF, "AudioToVideoTool"),
  "ekran-kaydi": from(recF, "ScreenRecorderTool"),
  "kamera-kaydi": from(recF, "CameraRecorderTool"),
  "ses-kaydi": from(recF, "VoiceRecorderTool"),
};

export const VIDEO_HOST_SLUGS = Object.keys(COMPONENTS);

export function isVideoHostSlug(slug: string): boolean {
  return slug in COMPONENTS;
}

export function VideoToolHost({ slug, language, fallback }: { slug: string; language: Language; fallback?: React.ReactNode }) {
  const C = COMPONENTS[slug];
  if (!C) return null;
  return (
    <ToolPageContext.Provider value={{ describesTool: true, showBenefitsAnyway: true }}>
      <Suspense fallback={fallback ?? <div className="h-40 animate-pulse rounded-2xl bg-white/[0.04]" />}>
        <C key={slug} language={language} />
      </Suspense>
    </ToolPageContext.Provider>
  );
}
