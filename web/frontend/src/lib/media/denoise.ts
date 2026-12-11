/** Konuşma için gürültü azaltma (RNNoise, Apache-2.0/BSD). 48 kHz, 480 örneklik kareler. */
import { createRNNWasmModuleSync } from "@jitsi/rnnoise-wasm";
import { resample } from "./audioDsp";
import { MediaCancelled, type Pcm, type RunOpts } from "./types";

const FRAME = 480;
/** RNNoise çıkışı iki kare (20 ms) gecikmelidir (konuşma kaydıyla ölçüldü); hizalamak için baştan atılır. */
const DELAY = FRAME * 2;
/** "Normal" ayarında aslından küçük bir pay bırakılır: ses daha doğal kalır. */
const WET = { normal: 0.85, strong: 1 };

export async function denoise(pcm: Pcm, strength: "normal" | "strong", opts: RunOpts = {}): Promise<Pcm> {
  const mod = createRNNWasmModuleSync();
  await mod.ready;
  const input = resample(pcm, 48000);
  const wet = WET[strength];
  const ptr = mod._malloc(FRAME * 4);
  const total = input.channels.length * input.channels[0]!.length;
  let done = 0;
  try {
    const channels: Float32Array[] = [];
    for (const ch of input.channels) {
      const state = mod._rnnoise_create(0);
      const out = new Float32Array(ch.length);
      try {
        for (let at = 0; at < ch.length + DELAY; at += FRAME) {
          const heap = mod.HEAPF32.subarray(ptr >> 2, (ptr >> 2) + FRAME);
          for (let i = 0; i < FRAME; i++) heap[i] = (ch[at + i] ?? 0) * 32768;
          mod._rnnoise_process_frame(state, ptr, ptr);
          const res = mod.HEAPF32.subarray(ptr >> 2, (ptr >> 2) + FRAME);
          for (let i = 0; i < FRAME; i++) {
            const k = at + i - DELAY;
            if (k >= 0 && k < out.length) out[k] = (res[i]! / 32768) * wet + ch[k]! * (1 - wet);
          }
          done += FRAME;
          if (at % (FRAME * 400) === 0) {
            if (opts.signal?.aborted) throw new MediaCancelled();
            opts.onProgress?.(Math.min(1, done / total));
            await new Promise((r) => setTimeout(r, 0));
          }
        }
      } finally {
        mod._rnnoise_destroy(state);
      }
      channels.push(out);
    }
    return { sampleRate: 48000, channels };
  } finally {
    mod._free(ptr);
  }
}
