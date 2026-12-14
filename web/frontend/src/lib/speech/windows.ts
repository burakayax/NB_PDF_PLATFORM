/**
 * Ses → Whisper'ın istediği 16 kHz tek kanal parçalar. Dosya baştan sona belleğe alınmaz:
 * çözülen ses akıtılır, ~30 sn'lik pencerelere bölünür (kesim, son birkaç saniyedeki en sessiz yerden).
 */
export const TARGET_RATE = 16000;
export const WINDOW_SEC = 15;
const SEARCH_SEC = 6;

/** Akıtılan ses blokları için durum tutan 16 kHz'e indirgeyici (alan ortalaması; konuşma için yeterli). */
export class Resampler {
  private pos = 0; // kaynak örnek konumu (kesirli) — bir sonraki çıkış örneğinin başladığı yer
  private acc = 0;
  private cnt = 0;
  private readonly step: number;
  constructor(private readonly srcRate: number) {
    this.step = srcRate / TARGET_RATE;
  }
  /** Tek kanallı blok verir, 16 kHz örnekler döner. */
  push(mono: Float32Array): Float32Array {
    if (this.srcRate === TARGET_RATE) return mono;
    const out: number[] = [];
    for (let i = 0; i < mono.length; i++) {
      this.acc += mono[i]!;
      this.cnt++;
      this.pos++;
      if (this.pos >= this.step) {
        out.push(this.acc / this.cnt);
        this.acc = 0;
        this.cnt = 0;
        this.pos -= this.step;
      }
    }
    return Float32Array.from(out);
  }
}

/** Kanalları ortalayıp tek kanala indirir. */
export function toMono(channels: Float32Array[]): Float32Array {
  if (channels.length === 1) return channels[0]!;
  const n = channels[0]!.length;
  const out = new Float32Array(n);
  for (const ch of channels) for (let i = 0; i < n; i++) out[i]! += ch[i]!;
  const k = 1 / channels.length;
  for (let i = 0; i < n; i++) out[i]! *= k;
  return out;
}

export function rms(a: Float32Array, from = 0, to = a.length): number {
  let s = 0;
  for (let i = from; i < to; i++) s += a[i]! * a[i]!;
  return Math.sqrt(s / Math.max(1, to - from));
}

/** Pencerenin son SEARCH_SEC saniyesindeki en sessiz 200 ms'nin başlangıcı (örnek sırası). */
export function quietestCut(buf: Float32Array): number {
  const frame = Math.round(TARGET_RATE * 0.2);
  const from = Math.max(0, buf.length - SEARCH_SEC * TARGET_RATE);
  let best = buf.length;
  let bestE = Infinity;
  for (let i = from; i + frame <= buf.length; i += frame >> 1) {
    const e = rms(buf, i, i + frame);
    if (e < bestE) {
      bestE = e;
      best = i + (frame >> 1);
    }
  }
  return best;
}

export type Win = { samples: Float32Array; start: number };

/** Bloklar eklendikçe tam pencereleri üretir (sabit boyutlu arabellek; blok başına kopya yok). */
export class Windower {
  private buf = new Float32Array(WINDOW_SEC * TARGET_RATE * 2);
  private len = 0;
  private offset = 0; // arabelleğin başının saniye cinsinden konumu
  add(block: Float32Array): Win[] {
    const out: Win[] = [];
    let at = 0;
    while (at < block.length) {
      const room = this.buf.length - this.len;
      const n = Math.min(room, block.length - at);
      this.buf.set(block.subarray(at, at + n), this.len);
      this.len += n;
      at += n;
      while (this.len >= WINDOW_SEC * TARGET_RATE) {
        const cut = Math.max(10 * TARGET_RATE, quietestCut(this.buf.subarray(0, WINDOW_SEC * TARGET_RATE)));
        out.push({ samples: this.buf.slice(0, cut), start: this.offset });
        this.buf.copyWithin(0, cut, this.len);
        this.len -= cut;
        this.offset += cut / TARGET_RATE;
      }
    }
    return out;
  }
  flush(): Win[] {
    const out: Win[] = [];
    if (this.len > TARGET_RATE * 0.3) out.push({ samples: this.buf.slice(0, this.len), start: this.offset });
    this.len = 0;
    return out;
  }
}
