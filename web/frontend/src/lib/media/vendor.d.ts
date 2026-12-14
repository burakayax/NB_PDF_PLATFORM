declare module "gifenc" {
  export function GIFEncoder(): {
    writeFrame: (index: Uint8Array, width: number, height: number, opts?: { palette?: number[][]; delay?: number; repeat?: number; transparent?: boolean; transparentIndex?: number; dispose?: number }) => void;
    finish: () => void;
    bytes: () => Uint8Array;
  };
  export function quantize(rgba: Uint8ClampedArray | Uint8Array, maxColors: number, opts?: { format?: "rgb565" | "rgb444" | "rgba4444" }): number[][];
  export function applyPalette(rgba: Uint8ClampedArray | Uint8Array, palette: number[][], format?: "rgb565" | "rgb444" | "rgba4444"): Uint8Array;
}
declare module "@jitsi/rnnoise-wasm" {
  export const createRNNWasmModuleSync: (opts?: Record<string, unknown>) => {
    ready: Promise<unknown>;
    HEAPF32: Float32Array;
    _malloc: (n: number) => number;
    _free: (p: number) => void;
    _rnnoise_create: (model: number) => number;
    _rnnoise_destroy: (s: number) => void;
    _rnnoise_process_frame: (s: number, out: number, input: number) => number;
  };
}
