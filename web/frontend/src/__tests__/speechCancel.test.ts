import { afterEach, describe, expect, it, vi } from "vitest";
import { transcribe } from "../lib/speech/transcribe";
import { MediaCancelled } from "../lib/media/types";

/** Gerçek çalışan gibi: terminate() sonrası hiçbir olay gelmez. */
class SilentWorker {
  static last: SilentWorker | null = null;
  onmessage: ((e: unknown) => void) | null = null;
  onerror: ((e: unknown) => void) | null = null;
  terminated = false;
  sent: unknown[] = [];
  constructor() {
    SilentWorker.last = this;
  }
  postMessage(m: unknown) {
    this.sent.push(m);
  }
  terminate() {
    this.terminated = true;
  }
}

afterEach(() => vi.unstubAllGlobals());

describe("Ses Yazıya Çevirme: iptal", () => {
  it("model inerken iptal edilince söz takılı kalmaz, MediaCancelled ile biter", async () => {
    vi.stubGlobal("Worker", SilentWorker);
    const ac = new AbortController();
    const job = transcribe(new File(["x"], "a.wav"), { model: "fast", language: "auto", duration: 1, signal: ac.signal });
    const ended = expect(job).rejects.toBeInstanceOf(MediaCancelled);
    await vi.waitFor(() => expect(SilentWorker.last?.sent.length).toBe(1));
    ac.abort();
    await ended;
    expect(SilentWorker.last!.terminated).toBe(true);
  });

  it("başlamadan iptal edilmişse çalışan hiç kurulmaz", async () => {
    SilentWorker.last = null;
    vi.stubGlobal("Worker", SilentWorker);
    const ac = new AbortController();
    ac.abort();
    await expect(
      transcribe(new File(["x"], "a.wav"), { model: "fast", language: "auto", duration: 1, signal: ac.signal }),
    ).rejects.toBeInstanceOf(MediaCancelled);
    expect(SilentWorker.last).toBeNull();
  });
});
