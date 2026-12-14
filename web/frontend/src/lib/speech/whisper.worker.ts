/**
 * Konuşmayı yazıya çeviren çalışan (Web Worker). Whisper modeli cihazda çalışır; ses sunucuya gitmez.
 * Model dosyaları modelin kendi barındırıldığı yerden (Hugging Face) bir kez inip tarayıcı önbelleğine alınır;
 * çalışma-zamanı (WASM) dosyaları sitenin kendisinden gelir.
 */
import { env, pipeline } from "@huggingface/transformers";
import type { ToWorker, FromWorker, RawSegment } from "./protocol";

type Asr = (audio: Float32Array, opts: Record<string, unknown>) => Promise<{ text: string; chunks?: { text: string; timestamp: [number, number | null] }[] }>;

const post = (m: FromWorker) => (self as unknown as Worker).postMessage(m);

env.allowLocalModels = false;
env.useBrowserCache = true;
let asr: Asr | null = null;

async function load(modelId: string, revision: string, base: string) {
  const wasmBase = `${base}photo-ai/stt-ort/`;
  // Çok iş parçacığı çapraz-köken yalıtımı ister; sitede yok → tek iş parçacığı (zaten bu çalışanın içinde, ekran donmaz).
  const onnx = env.backends.onnx as { wasm?: { wasmPaths?: unknown; numThreads?: number; proxy?: boolean } };
  if (onnx.wasm) {
    onnx.wasm.wasmPaths = { mjs: `${wasmBase}ort-wasm-simd-threaded.mjs`, wasm: `${wasmBase}ort-wasm-simd-threaded.wasm` };
    onnx.wasm.numThreads = 1;
    onnx.wasm.proxy = false;
  }
  const files = new Map<string, { loaded: number; total: number }>();
  const pipe = await (pipeline as unknown as (task: string, model: string, o: Record<string, unknown>) => Promise<Asr>)(
    "automatic-speech-recognition",
    modelId,
    {
      revision,
      dtype: "q8",
      device: "wasm",
      progress_callback: (p: { status: string; file?: string; loaded?: number; total?: number }) => {
        if (p.status === "progress" && p.file && p.total) {
          files.set(p.file, { loaded: p.loaded ?? 0, total: p.total });
          let l = 0;
          let t = 0;
          for (const v of files.values()) { l += v.loaded; t += v.total; }
          post({ type: "download", loaded: l, total: t });
        }
      },
    },
  );
  asr = pipe;
}

/** Tekrarlayan "kafa karışıklığı" döngülerini (aynı cümlenin art arda sürmesi) keser. */
function dedupe(segs: RawSegment[]): RawSegment[] {
  const out: RawSegment[] = [];
  let run = 0;
  for (const s of segs) {
    const prev = out[out.length - 1];
    if (prev && prev.text.toLowerCase() === s.text.toLowerCase()) {
      run++;
      if (run >= 2) continue;
    } else run = 0;
    out.push(s);
  }
  return out;
}

self.onmessage = async (ev: MessageEvent<ToWorker>) => {
  const m = ev.data;
  try {
    if (m.type === "load") {
      await load(m.modelId, m.revision, m.base);
      post({ type: "ready" });
    } else if (m.type === "run" && asr) {
      const opts: Record<string, unknown> = { task: "transcribe", return_timestamps: true };
      if (m.language !== "auto") opts.language = m.language;
      const out = await asr(m.audio, opts);
      const segs: RawSegment[] = [];
      for (const c of out.chunks ?? []) {
        const text = c.text.trim();
        if (!text) continue;
        const start = c.timestamp[0] ?? 0;
        segs.push({ start, end: c.timestamp[1] ?? Math.min(start + 4, m.audio.length / 16000), text });
      }
      if (!segs.length && out.text.trim()) segs.push({ start: 0, end: m.audio.length / 16000, text: out.text.trim() });
      post({ type: "result", id: m.id, segments: dedupe(segs) });
    }
  } catch (e) {
    post({ type: "error", message: e instanceof Error ? e.message : String(e), id: (m as { id?: number }).id });
  }
};
