/**
 * Konuşmayı yazıya çevirme (cihazda). Ses/video dosyasından sesi açar, 16 kHz parçalara böler ve
 * Whisper modelini bir Web Worker içinde çalıştırır. Dosya hiçbir yere gönderilmez.
 */
import { AudioBufferSink } from "mediabunny";
import { openInput } from "../media/core";
import { decodePcm } from "../media/convert";
import { MediaCancelled, MediaUserError } from "../media/types";
import type { Segment } from "./format";
import type { FromWorker, SpeechLang, ToWorker } from "./protocol";
import { Resampler, TARGET_RATE, Windower, rms, toMono, type Win } from "./windows";

export type SpeechModelId = "fast" | "accurate";

/** Boyutlar modelin yarı-sıkıştırılmış (int8) dosyalarının gerçek toplamıdır (ölçüldü). Sürüm sabitlidir. */
export const SPEECH_MODELS: Record<SpeechModelId, { repo: string; revision: string; mb: number }> = {
  fast: { repo: "onnx-community/whisper-base", revision: "27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c", mb: 80 },
  accurate: { repo: "onnx-community/whisper-small", revision: "36050c46d777d46dc4b5f43f6d90574fc38f8732", mb: 245 },
};

const SILENCE_RMS = 0.0025;
const CACHE = "transformers-cache";

/** Model bu tarayıcıda daha önce indirilmiş mi? */
export async function isModelCached(model: SpeechModelId): Promise<boolean> {
  try {
    if (typeof caches === "undefined") return false;
    const c = await caches.open(CACHE);
    const keys = await c.keys();
    const m = SPEECH_MODELS[model];
    return keys.some((r) => r.url.includes(`${m.repo}/resolve/${m.revision}/onnx/decoder_model_merged_quantized.onnx`));
  } catch {
    return false;
  }
}

export type TranscribeOpts = {
  model: SpeechModelId;
  language: SpeechLang;
  signal?: AbortSignal;
  /** Dosyanın süresi (sn) — yüzde hesabı için. */
  duration: number;
  onDownload?: (loaded: number, total: number) => void;
  onPhase?: (p: "download" | "load" | "work") => void;
  /** 0..1 — yalnız yazıya çevirme kısmı. */
  onProgress?: (p: number) => void;
  /** Her parça bitince o ana kadarki tüm satırlar. */
  onPartial?: (segs: Segment[]) => void;
};

const modelError = () =>
  new MediaUserError(
    "Konuşma tanıma modeli indirilemedi. İnternet bağlantınızı kontrol edip aynı düğmeye yeniden basın; indirilen kısım atılmaz.",
    "The speech model could not be downloaded. Check your connection and press the same button again.",
  );

function makeWorker(): Worker {
  return new Worker(new URL("./whisper.worker.ts", import.meta.url), { type: "module" });
}

/** Ses akışını 30 sn'lik pencerelere böler; çözülemezse tüm ses tek seferde çözülüp bölünür. */
async function* windowsOf(file: File, signal?: AbortSignal): AsyncGenerator<Win> {
  const input = openInput(file);
  let yielded = false;
  try {
    const track = (await input.canRead()) ? await input.getPrimaryAudioTrack() : null;
    if (!track) throw new Error("no-stream");
    if (!(await track.canDecode())) throw new Error("no-decode");
    const sink = new AudioBufferSink(track);
    const rate = await track.getSampleRate();
    const rs = new Resampler(rate);
    const w = new Windower();
    for await (const { buffer } of sink.buffers()) {
      if (signal?.aborted) throw new MediaCancelled();
      const chans = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
      for (const win of w.add(rs.push(toMono(chans)))) {
        yielded = true;
        yield win;
      }
    }
    for (const win of w.flush()) {
      yielded = true;
      yield win;
    }
  } catch (e) {
    if (e instanceof MediaCancelled || yielded) throw e;
    // Mediabunny'nin açamadığı kayıtlar için tarayıcının kendi çözücüsü.
    const pcm = await decodePcm(file);
    const rs = new Resampler(pcm.sampleRate);
    const w = new Windower();
    const mono = rs.push(toMono(pcm.channels));
    const step = TARGET_RATE * 20;
    for (let i = 0; i < mono.length; i += step) {
      if (signal?.aborted) throw new MediaCancelled();
      for (const win of w.add(mono.subarray(i, i + step))) yield win;
    }
    for (const win of w.flush()) yield win;
  } finally {
    input.dispose();
  }
}

export async function transcribe(file: File, o: TranscribeOpts): Promise<Segment[]> {
  const m = SPEECH_MODELS[o.model];
  if (o.signal?.aborted) throw new MediaCancelled();
  const worker = makeWorker();
  const pending = new Map<number, { ok: (s: Segment[]) => void; fail: (e: Error) => void }>();
  let ready: { ok: () => void; fail: (e: Error) => void } | null = null;
  // terminate() hiçbir olay üretmez: bekleyen sözler burada bırakılmazsa ekran "İşleniyor"da takılı kalır.
  const stop = () => {
    worker.terminate();
    const err = new MediaCancelled();
    ready?.fail(err);
    for (const p of pending.values()) p.fail(err);
    pending.clear();
  };
  o.signal?.addEventListener("abort", stop, { once: true });
  worker.onmessage = (ev: MessageEvent<FromWorker>) => {
    const d = ev.data;
    if (d.type === "download") o.onDownload?.(d.loaded, d.total);
    else if (d.type === "ready") ready?.ok();
    else if (d.type === "result") {
      pending.get(d.id)?.ok(d.segments.map((s) => ({ ...s })));
      pending.delete(d.id);
    } else if (d.type === "error") {
      const err = new Error(d.message);
      if (d.id != null) {
        pending.get(d.id)?.fail(err);
        pending.delete(d.id);
      } else ready?.fail(err);
    }
  };
  worker.onerror = (e) => {
    const err = new Error(e.message || "worker");
    ready?.fail(err);
    for (const p of pending.values()) p.fail(err);
  };
  const send = (msg: ToWorker, transfer: Transferable[] = []) => worker.postMessage(msg, transfer);

  try {
    const cached = await isModelCached(o.model);
    o.onPhase?.(cached ? "load" : "download");
    if (o.signal?.aborted) throw new MediaCancelled();
    const base = (import.meta.env.BASE_URL as string | undefined) ?? "/";
    await new Promise<void>((ok, fail) => {
      ready = { ok, fail };
      send({ type: "load", modelId: m.repo, revision: m.revision, base: new URL(base, location.href).href });
    }).catch((e: Error) => {
      if (o.signal?.aborted) throw new MediaCancelled();
      console.error(e);
      throw modelError();
    });
    if (o.signal?.aborted) throw new MediaCancelled();
    o.onPhase?.("work");

    const all: Segment[] = [];
    let id = 0;
    for await (const win of windowsOf(file, o.signal)) {
      if (o.signal?.aborted) throw new MediaCancelled();
      const end = win.start + win.samples.length / TARGET_RATE;
      if (rms(win.samples) >= SILENCE_RMS) {
        const my = ++id;
        const segs = await new Promise<Segment[]>((ok, fail) => {
          pending.set(my, { ok, fail });
          const copy = win.samples; // çalışana aktarılır
          send({ type: "run", id: my, audio: copy, language: o.language }, [copy.buffer]);
        }).catch((e: Error) => {
          if (o.signal?.aborted) throw new MediaCancelled();
          throw e;
        });
        for (const s of segs) {
          const start = win.start + s.start;
          const e = Math.min(win.start + Math.max(s.end, s.start + 0.5), end);
          all.push({ start, end: Math.max(e, start + 0.3), text: s.text });
        }
        o.onPartial?.(all.slice());
      }
      o.onProgress?.(Math.min(1, end / Math.max(1, o.duration)));
    }
    o.onProgress?.(1);
    return all;
  } finally {
    o.signal?.removeEventListener("abort", stop);
    worker.terminate();
  }
}
