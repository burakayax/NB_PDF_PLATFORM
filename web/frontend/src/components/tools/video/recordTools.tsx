/** Ekran, kamera ve ses kaydı. Kayıt cihazda tutulur; bitince MP4 / seçilen ses biçimine çevrilir. */
import { useEffect, useRef, useState } from "react";
import { Circle, Mic, MonitorDot, Pause, Play, Square, SwitchCamera, Webcam, Loader2 } from "lucide-react";
import type { Language } from "../../../i18n/landing";
import { MediaResult, errorText, type ShellOut } from "./MediaShell";
import { AudioFormatPick, type ToolProps } from "./shared";
import { Keys, Note, Pick, fmtTime } from "./kit";
import { mediaLimits } from "../../../lib/media/limits";
import type { AudioFormat } from "../../../lib/media/types";

type Kind = "screen" | "camera" | "mic";

const pickMime = (kind: Kind) => {
  const list = kind === "mic" ? ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"] : ["video/mp4;codecs=avc1.640028,mp4a.40.2", "video/webm;codecs=h264,opus", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"];
  return list.find((m) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m));
};

const stamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");

function Recorder({ kind, toolId, language }: { kind: Kind; toolId: string; language: Language }) {
  const tr = language === "tr";
  const [limits] = useState(mediaLimits);
  const [state, setState] = useState<"idle" | "ready" | "rec" | "paused" | "saving">("idle");
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [warn, setWarn] = useState<string | null>(null);
  const [result, setResult] = useState<ShellOut | null>(null);
  const [mic, setMic] = useState(true);
  const [facing, setFacing] = useState<"user" | "environment">("user");
  const [format, setFormat] = useState<AudioFormat>("mp3");
  const [progress, setProgress] = useState(0);
  const preview = useRef<HTMLVideoElement>(null);
  const meter = useRef<HTMLCanvasElement>(null);
  const streams = useRef<MediaStream[]>([]);
  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const audioCtx = useRef<AudioContext | null>(null);
  const chunks = useRef<Blob[]>([]);
  const elapsed = useRef(0);

  const supported = typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices && (kind !== "screen" || !!navigator.mediaDevices.getDisplayMedia);

  const release = () => {
    streams.current.forEach((s) => s.getTracks().forEach((t) => t.stop()));
    streams.current = [];
    stream.current = null;
    void audioCtx.current?.close().catch(() => {});
    audioCtx.current = null;
  };
  useEffect(() => () => {
    if (recorder.current && recorder.current.state !== "inactive") recorder.current.stop();
    release();
  }, []);

  useEffect(() => {
    if (state !== "rec") return;
    const from = Date.now() - elapsed.current * 1000;
    const id = window.setInterval(() => {
      elapsed.current = (Date.now() - from) / 1000;
      setSeconds(elapsed.current);
      if (elapsed.current >= limits.maxRecordSec && recorder.current?.state === "recording") {
        setState("saving");
        recorder.current.stop();
      }
    }, 200);
    return () => window.clearInterval(id);
  }, [state]);

  const level = (s: MediaStream) => {
    const ac = audioCtx.current ?? (audioCtx.current = new AudioContext());
    const an = ac.createAnalyser();
    an.fftSize = 256;
    ac.createMediaStreamSource(s).connect(an);
    const data = new Uint8Array(an.frequencyBinCount);
    const hist: number[] = Array(60).fill(0);
    const loop = () => {
      if (!audioCtx.current) return;
      an.getByteTimeDomainData(data);
      hist.push(Math.max(...data.map((v) => Math.abs(v - 128))) / 128);
      hist.shift();
      const c = meter.current;
      const g = c?.getContext("2d");
      if (c && g) {
        g.clearRect(0, 0, c.width, c.height);
        g.fillStyle = "#2dd4bf";
        hist.forEach((v, i) => {
          const h = Math.max(3, v * c.height);
          g.fillRect(i * 6, (c.height - h) / 2, 4, h);
        });
      }
      window.setTimeout(loop, 60);
    };
    loop();
  };

  const fail = (e: unknown) => {
    release();
    setState("idle");
    const name = e instanceof Error ? e.name : "";
    if (name === "NotAllowedError" || name === "SecurityError") {
      const how = tr ? "Adres çubuğundaki izin simgesine basıp izin verin, sonra yeniden deneyin." : "Click the permission icon in the address bar, allow it and try again.";
      if (kind === "screen") setError(tr ? "Ekran paylaşımı başlatılmadı. Düğmeye yeniden basıp paylaşılacak ekranı, pencereyi ya da sekmeyi seçin." : "Screen sharing did not start. Press the button again and pick a screen, window or tab.");
      else if (kind === "mic") setError(`${tr ? "Mikrofon izni verilmedi." : "Microphone access was denied."} ${how}`);
      else setError(`${tr ? "Kamera izni verilmedi." : "Camera access was denied."} ${how}`);
    }
    else if (name === "NotFoundError") setError(kind === "camera" ? (tr ? "Kamera bulunamadı." : "No camera found.") : tr ? "Mikrofon bulunamadı." : "No microphone found.");
    else setError(errorText(e, tr));
  };

  const openCamera = async (face = facing) => {
    setError(null);
    release();
    try {
      const video = { facingMode: face, width: { ideal: 1920 }, height: { ideal: 1080 } };
      setWarn(null);
      let s: MediaStream;
      try {
        s = await navigator.mediaDevices.getUserMedia({ video, audio: mic ? { echoCancellation: true, noiseSuppression: true } : false });
      } catch (e) {
        if (!mic) throw e;
        // Yalnız mikrofon engelliyse kamera yine açılır; kullanıcıya sessiz olacağı söylenir.
        s = await navigator.mediaDevices.getUserMedia({ video, audio: false });
        setWarn(tr ? "Mikrofon açılamadı (izin yok ya da bulunamadı); kayıt SESSİZ olacak. İzin verip kamerayı yeniden açın." : "The microphone could not open (denied or missing); the recording will be SILENT. Allow it and reopen the camera.");
      }
      streams.current = [s];
      stream.current = s;
      if (preview.current) preview.current.srcObject = s;
      setState("ready");
    } catch (e) {
      fail(e);
    }
  };

  const start = async () => {
    setError(null);
    if (kind !== "camera") setWarn(null);
    try {
      let s = stream.current;
      if (kind === "screen") {
        const screen = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: true });
        streams.current = [screen];
        const tracks: MediaStreamTrack[] = [...screen.getVideoTracks()];
        const sources: MediaStream[] = [];
        if (screen.getAudioTracks().length) sources.push(new MediaStream(screen.getAudioTracks()));
        if (mic) {
          const voice = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).catch(() => null);
          if (voice) {
            streams.current.push(voice);
            sources.push(voice);
          } else setWarn(tr ? "Mikrofon açılamadı; kayıt mikrofonsuz yapılıyor." : "The microphone could not open; recording without it.");
        }
        if (sources.length === 1) tracks.push(sources[0]!.getAudioTracks()[0]!);
        else if (sources.length > 1) {
          const ac = (audioCtx.current = new AudioContext());
          const out = ac.createMediaStreamDestination();
          for (const src of sources) ac.createMediaStreamSource(src).connect(out);
          tracks.push(out.stream.getAudioTracks()[0]!);
        }
        s = new MediaStream(tracks);
        // Tarayıcının "paylaşımı durdur" düğmesi de kaydı bitirir.
        screen.getVideoTracks()[0]!.addEventListener("ended", () => stop());
        if (preview.current) preview.current.srcObject = s;
      } else if (kind === "mic") {
        s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
        streams.current = [s];
        level(s);
      }
      if (!s) return;
      chunks.current = [];
      elapsed.current = 0;
      setSeconds(0);
      const mimeType = pickMime(kind);
      const r = new MediaRecorder(s, { mimeType, videoBitsPerSecond: 6_000_000, audioBitsPerSecond: 160_000 });
      r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      r.onstop = () => void save(r.mimeType || mimeType || "");
      recorder.current = r;
      r.start(1000);
      setState("rec");
    } catch (e) {
      fail(e);
    }
  };

  const stop = () => {
    if (recorder.current && recorder.current.state !== "inactive") {
      setState("saving");
      recorder.current.stop();
    }
  };

  const pause = () => {
    const r = recorder.current;
    if (!r) return;
    if (r.state === "recording") { r.pause(); setState("paused"); }
    else { r.resume(); setState("rec"); }
  };

  const save = async (mime: string) => {
    release();
    const raw = new Blob(chunks.current, { type: mime.split(";")[0] });
    chunks.current = [];
    setProgress(0);
    try {
      if (!raw.size) throw new Error("empty");
      const rawName = `${kind}.${mime.includes("mp4") ? "mp4" : mime.includes("ogg") ? "ogg" : "webm"}`;
      const file = new File([raw], rawName, { type: raw.type });
      const opts = { onProgress: setProgress };
      if (kind === "mic") {
        const { decodePcm, encodePcm } = await import("../../../lib/media/convert");
        const blob = await encodePcm(await decodePcm(file), format, 192_000, opts);
        setResult({ blob, filename: `${tr ? "ses-kaydi" : "recording"}-${stamp()}.${format}`, note: fmtTime(elapsed.current) });
      } else {
        const { convert } = await import("../../../lib/media/convert");
        let blob: Blob;
        let ext = "mp4";
        try {
          blob = await convert(file, { format: "mp4" }, opts);
        } catch (e) {
          // Çevrilemezse kayıt kaybolmasın: tarayıcının ürettiği dosya verilir.
          console.error(e);
          blob = raw;
          ext = rawName.split(".").pop()!;
        }
        const name = kind === "screen" ? (tr ? "ekran-kaydi" : "screen") : tr ? "kamera-kaydi" : "camera";
        setResult({ blob, filename: `${name}-${stamp()}.${ext}`, note: fmtTime(elapsed.current) });
      }
      setState("idle");
    } catch (e) {
      setState("idle");
      setError(e instanceof Error && e.message === "empty" ? (tr ? "Kayıt boş çıktı; yeniden deneyin." : "The recording is empty; try again.") : errorText(e, tr));
    }
  };

  if (result) return <MediaResult toolId={toolId} language={language} out={result} originals={[]} onClose={() => { setResult(null); setSeconds(0); }} />;

  const recording = state === "rec" || state === "paused";
  const Icon = kind === "screen" ? MonitorDot : kind === "camera" ? Webcam : Mic;
  return (
    <div className="photo-skin" data-tool={toolId}>
      <div className={`tool-form ${supported ? "vt-work vt-work--rec" : ""}`}>
        {!supported ? (
          <Note>{kind === "screen" ? (tr ? "Bu tarayıcı ekran kaydını desteklemiyor (telefonlar desteklemez). Bilgisayardan Chrome, Edge ya da Firefox ile açın; telefonda cihazın kendi ekran kaydını kullanın." : "This browser cannot record the screen (phones cannot). Use a computer, or your phone's built-in recorder.") : tr ? "Bu tarayıcı kayıt özelliğini desteklemiyor." : "This browser does not support recording."}</Note>
        ) : (
          <>
            <div className="field--full vt-work__stage" data-stage>
            <div className={`vt-rec ${recording ? "vt-rec--on" : ""}`}>
              {kind === "mic" ? (
                <canvas ref={meter} width={360} height={70} className="max-w-full" aria-hidden />
              ) : (
                <video ref={preview} autoPlay muted playsInline className={state === "idle" ? "vt-hidden" : "vt-player"} style={kind === "camera" && facing === "user" ? { transform: "scaleX(-1)" } : undefined} />
              )}
              {state === "idle" && kind !== "mic" ? <Icon className="h-12 w-12 opacity-60" aria-hidden /> : null}
              <p className="vt-rec__time" role="timer">
                {recording ? <Circle className="h-3 w-3 animate-pulse fill-red-500 text-red-500" aria-hidden /> : null}
                {fmtTime(seconds, false)}
              </p>
            </div>
            </div>
            <div className="field--full vt-work__panel" data-panel>
            {warn && <div className="field--full"><Note>{warn}</Note></div>}
            {error && <p role="alert" className="field--full ph-alert ph-alert--error">{error}</p>}
            {!recording && state !== "saving" && (
              <Keys>
                {kind !== "mic" ? (
                  <Pick lang={language} label={tr ? "Mikrofon" : "Microphone"} icon={<Mic className="h-6 w-6" />} value={mic ? "on" : "off"} onChange={(v) => { setMic(v === "on"); if (kind === "camera") { release(); setState("idle"); } }}
                    options={[{ id: "on", text: tr ? "Mikrofon açık" : "Microphone on" }, { id: "off", text: tr ? "Mikrofon kapalı" : "Microphone off" }]} />
                ) : (
                  <AudioFormatPick lang={language} value={format} onChange={setFormat} only={["mp3", "m4a", "wav"]} />
                )}
                {kind === "camera" ? (
                  <Pick lang={language} label={tr ? "Kamera" : "Camera"} icon={<SwitchCamera className="h-6 w-6" />} value={facing} onChange={(f) => { setFacing(f); if (state === "ready") void openCamera(f); }}
                    options={[{ id: "user", text: tr ? "Ön kamera" : "Front camera" }, { id: "environment", text: tr ? "Arka kamera" : "Back camera" }]} />
                ) : null}
              </Keys>
            )}
            {state === "saving" ? (
              <p className="field--full vt-reading" role="status"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {tr ? "Kayıt hazırlanıyor" : "Preparing the recording"} %{Math.round(progress * 100)}</p>
            ) : recording ? (
              <div className="field--full flex gap-3">
                <button type="button" className="vt-cancel flex-1" onClick={pause}>
                  {state === "paused" ? <Play className="h-4 w-4" aria-hidden /> : <Pause className="h-4 w-4" aria-hidden />}
                  {state === "paused" ? (tr ? "Devam et" : "Resume") : tr ? "Duraklat" : "Pause"}
                </button>
                <button type="button" data-run className="nbtn nbtn--danger nbtn--lg vt-stop flex-1" onClick={stop}>
                  <span className="inline-flex items-center justify-center gap-2"><Square className="h-4 w-4 fill-current" aria-hidden />{tr ? "Kaydı Bitir" : "Stop Recording"}</span>
                </button>
              </div>
            ) : kind === "camera" && state === "idle" ? (
              <button type="button" data-run className="nbtn nbtn--primary nbtn--lg" onClick={() => void openCamera()}>{tr ? "Kamerayı Aç" : "Open Camera"}</button>
            ) : (
              <button type="button" data-run className="nbtn nbtn--primary nbtn--lg" onClick={() => void start()}>
                <span className="inline-flex items-center justify-center gap-2"><Circle className="h-4 w-4 fill-current" aria-hidden />{tr ? "Kaydı Başlat" : "Start Recording"}</span>
              </button>
            )}
            <p className="field--full field-hint">{tr ? `En uzun kayıt: ${Math.round(limits.maxRecordSec / 60)} dakika.` : `Longest recording: ${Math.round(limits.maxRecordSec / 60)} minutes.`}</p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export const ScreenRecorderTool = ({ language }: ToolProps) => <Recorder kind="screen" toolId="ekran-kaydi" language={language} />;
export const CameraRecorderTool = ({ language }: ToolProps) => <Recorder kind="camera" toolId="kamera-kaydi" language={language} />;
export const VoiceRecorderTool = ({ language }: ToolProps) => <Recorder kind="mic" toolId="ses-kaydi" language={language} />;
