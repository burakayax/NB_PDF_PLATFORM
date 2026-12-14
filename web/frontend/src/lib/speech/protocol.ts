/** Konuşma tanıma çalışanı ile sayfa arasındaki iletiler. */
export type RawSegment = { start: number; end: number; text: string };
export type SpeechLang = "auto" | "turkish" | "english";

export type ToWorker =
  | { type: "load"; modelId: string; revision: string; base: string }
  | { type: "run"; id: number; audio: Float32Array; language: SpeechLang };

export type FromWorker =
  | { type: "download"; loaded: number; total: number }
  | { type: "ready" }
  | { type: "result"; id: number; segments: RawSegment[] }
  | { type: "error"; message: string; id?: number };
