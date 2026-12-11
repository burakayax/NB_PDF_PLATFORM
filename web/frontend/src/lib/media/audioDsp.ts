import type { Pcm } from "./types";

/** SES İŞLEME — saf fonksiyonlar (tarayıcı API'si istemez, testlenebilir). */

export const pcmLength = (p: Pcm) => p.channels[0]?.length ?? 0;
export const pcmDuration = (p: Pcm) => pcmLength(p) / p.sampleRate;

const mapCh = (p: Pcm, f: (c: Float32Array) => Float32Array): Pcm => ({ sampleRate: p.sampleRate, channels: p.channels.map(f) });

export function silence(seconds: number, sampleRate = 48000, channels = 2): Pcm {
  const n = Math.max(0, Math.round(seconds * sampleRate));
  return { sampleRate, channels: Array.from({ length: channels }, () => new Float32Array(n)) };
}

export function slice(p: Pcm, start: number, end: number): Pcm {
  const a = Math.max(0, Math.round(start * p.sampleRate));
  const b = Math.min(pcmLength(p), Math.round(end * p.sampleRate));
  return mapCh(p, (c) => c.slice(a, Math.max(a, b)));
}

export function concat(parts: Pcm[]): Pcm {
  if (!parts.length) return silence(0);
  const sampleRate = parts[0]!.sampleRate;
  const n = Math.max(...parts.map((p) => p.channels.length));
  const same = parts.map((p) => resample(toChannels(p, n), sampleRate));
  const total = same.reduce((s, p) => s + pcmLength(p), 0);
  const channels = Array.from({ length: n }, (_, ch) => {
    const out = new Float32Array(total);
    let at = 0;
    for (const p of same) {
      out.set(p.channels[ch]!, at);
      at += pcmLength(p);
    }
    return out;
  });
  return { sampleRate, channels };
}

export function toChannels(p: Pcm, n: number): Pcm {
  if (p.channels.length === n) return p;
  if (n === 1) {
    const len = pcmLength(p);
    const out = new Float32Array(len);
    for (const c of p.channels) for (let i = 0; i < len; i++) out[i]! += c[i]! / p.channels.length;
    return { sampleRate: p.sampleRate, channels: [out] };
  }
  return { sampleRate: p.sampleRate, channels: Array.from({ length: n }, (_, i) => p.channels[Math.min(i, p.channels.length - 1)]!) };
}

/** Pencereli sinc yeniden örnekleme (kenar yumuşatmalı: düşürürken tiz katlanması olmaz). */
export function resampleChannel(input: Float32Array, ratio: number): Float32Array {
  // ratio = çıkış örnek sayısı / giriş örnek sayısı
  if (Math.abs(ratio - 1) < 1e-9) return input;
  const outLen = Math.max(1, Math.round(input.length * ratio));
  const out = new Float32Array(outLen);
  const cutoff = Math.min(1, ratio);
  const half = 12;
  const radius = half / cutoff;
  for (let i = 0; i < outLen; i++) {
    const t = i / ratio;
    const from = Math.max(0, Math.ceil(t - radius));
    const to = Math.min(input.length - 1, Math.floor(t + radius));
    let sum = 0;
    let norm = 0;
    for (let j = from; j <= to; j++) {
      const x = (j - t) * cutoff;
      const sinc = x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
      const w = 0.5 + 0.5 * Math.cos((Math.PI * (j - t)) / radius);
      const k = sinc * w;
      sum += input[j]! * k;
      norm += k;
    }
    out[i] = norm ? sum / norm : 0;
  }
  return out;
}

export function resample(p: Pcm, sampleRate: number): Pcm {
  if (p.sampleRate === sampleRate) return p;
  return { sampleRate, channels: p.channels.map((c) => resampleChannel(c, sampleRate / p.sampleRate)) };
}

export function peak(p: Pcm): number {
  let m = 0;
  for (const c of p.channels) for (let i = 0; i < c.length; i++) { const v = Math.abs(c[i]!); if (v > m) m = v; }
  return m;
}

export function rms(p: Pcm): number {
  let s = 0;
  let n = 0;
  for (const c of p.channels) { for (let i = 0; i < c.length; i++) s += c[i]! * c[i]!; n += c.length; }
  return n ? Math.sqrt(s / n) : 0;
}

/** Yumuşak sınırlayıcı: eşik altı aynen, üstü yumuşakça 1.0'a yaklaşır (kırpılma çıtırtısı olmaz). */
const limit = (v: number) => {
  const t = 0.9;
  const a = Math.abs(v);
  if (a <= t) return v;
  return Math.sign(v) * (t + (1 - t) * Math.tanh((a - t) / (1 - t)));
};

export function gain(p: Pcm, factor: number): Pcm {
  return mapCh(p, (c) => {
    const out = new Float32Array(c.length);
    for (let i = 0; i < c.length; i++) out[i] = factor > 1 ? limit(c[i]! * factor) : c[i]! * factor;
    return out;
  });
}

/** En yüksek noktayı hedefe getirir (kırpma yok). */
export function normalize(p: Pcm, target = 0.97): Pcm {
  const pk = peak(p);
  return pk > 0 ? gain(p, Math.min(30, target / pk)) : p;
}

export function fade(p: Pcm, inSec: number, outSec: number): Pcm {
  const len = pcmLength(p);
  const a = Math.min(len, Math.round(inSec * p.sampleRate));
  const b = Math.min(len, Math.round(outSec * p.sampleRate));
  return mapCh(p, (c) => {
    const out = c.slice();
    for (let i = 0; i < a; i++) out[i]! *= i / a;
    for (let i = 0; i < b; i++) out[len - 1 - i]! *= i / b;
    return out;
  });
}

export const reverse = (p: Pcm): Pcm => mapCh(p, (c) => c.slice().reverse());

/** Üst üste bindirir; uzunluk `base` kadardır (loop=true ise ek ses baştan tekrarlanır). */
export function mix(base: Pcm, add: Pcm, baseGain: number, addGain: number, loop: boolean): Pcm {
  const other = resample(toChannels(add, base.channels.length), base.sampleRate);
  const len = pcmLength(base);
  const olen = pcmLength(other);
  return {
    sampleRate: base.sampleRate,
    channels: base.channels.map((c, ch) => {
      const out = new Float32Array(len);
      const o = other.channels[ch]!;
      for (let i = 0; i < len; i++) {
        const j = loop && olen ? i % olen : i;
        out[i] = limit(c[i]! * baseGain + (j < olen ? o[j]! * addGain : 0));
      }
      return out;
    }),
  };
}

/**
 * HIZI DEĞİŞTİR, TONU KORU (WSOLA). speed > 1 hızlandırır.
 * Pencereler örtüştürülerek eklenir; her adımda dalga biçimi en iyi uyan kaydırma aranır.
 */
export function timeStretch(p: Pcm, speed: number): Pcm {
  if (Math.abs(speed - 1) < 1e-3) return p;
  const sr = p.sampleRate;
  const win = Math.round(sr * 0.045) & ~1;
  const hop = win / 2;
  const seek = Math.round(sr * 0.012);
  const inLen = pcmLength(p);
  const outLen = Math.max(1, Math.round(inLen / speed));
  const mono = toChannels(p, 1).channels[0]!;
  const window = new Float32Array(win);
  for (let i = 0; i < win; i++) window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / win);
  const out = p.channels.map(() => new Float32Array(outLen + win));
  const weight = new Float32Array(outLen + win);
  let prev = 0;
  for (let k = 0, at = 0; at < outLen; k++, at += hop) {
    const ideal = Math.round(at * speed);
    let best = Math.min(Math.max(0, ideal), Math.max(0, inLen - 1));
    if (k > 0) {
      // Bir önceki parçanın doğal devamına en çok benzeyen başlangıcı bul.
      const natural = prev + hop;
      let bestScore = -Infinity;
      for (let d = -seek; d <= seek; d += 4) {
        const s = ideal + d;
        if (s < 0 || s + hop >= inLen || natural + hop >= inLen) continue;
        let dot = 0;
        let energy = 1e-9;
        for (let i = 0; i < hop; i += 4) {
          dot += mono[s + i]! * mono[natural + i]!;
          energy += mono[s + i]! * mono[s + i]!;
        }
        const score = dot / Math.sqrt(energy);
        if (score > bestScore) { bestScore = score; best = s; }
      }
    }
    prev = best;
    for (let ch = 0; ch < p.channels.length; ch++) {
      const src = p.channels[ch]!;
      const dst = out[ch]!;
      for (let i = 0; i < win && best + i < inLen && at + i < dst.length; i++) dst[at + i]! += src[best + i]! * window[i]!;
    }
    for (let i = 0; i < win && at + i < weight.length; i++) weight[at + i]! += window[i]!;
  }
  return {
    sampleRate: sr,
    channels: out.map((c) => {
      const r = c.slice(0, outLen);
      for (let i = 0; i < outLen; i++) if (weight[i]! > 1e-4) r[i]! /= weight[i]!;
      return r;
    }),
  };
}

/** Hız + ton birlikte (kaset gibi). */
export function playbackRate(p: Pcm, speed: number): Pcm {
  return { sampleRate: p.sampleRate, channels: p.channels.map((c) => resampleChannel(c, 1 / speed)) };
}

/** Ton değiştirme (yarım ses), süre aynı kalır. */
export function pitchShift(p: Pcm, semitones: number): Pcm {
  if (!semitones) return p;
  const f = 2 ** (semitones / 12);
  const out = playbackRate(timeStretch(p, 1 / f), f);
  const len = pcmLength(p);
  return mapCh(out, (c) => {
    if (c.length === len) return c;
    const r = new Float32Array(len);
    r.set(c.subarray(0, len));
    return r;
  });
}

/** Robot sesi: halka modülasyonu. */
export function robotize(p: Pcm, hz = 55): Pcm {
  return mapCh(p, (c) => {
    const out = new Float32Array(c.length);
    for (let i = 0; i < c.length; i++) out[i] = c[i]! * Math.sin((2 * Math.PI * hz * i) / p.sampleRate) * 1.5;
    return out;
  });
}

/** Yankı. */
export function echo(p: Pcm, delaySec = 0.28, decay = 0.45): Pcm {
  const d = Math.round(delaySec * p.sampleRate);
  return mapCh(p, (c) => {
    const out = new Float32Array(c.length + d * 3);
    out.set(c);
    for (let i = d; i < out.length; i++) out[i]! += out[i - d]! * decay;
    for (let i = 0; i < out.length; i++) out[i] = limit(out[i]!);
    return out;
  });
}

/** Telefon sesi: 300–3400 Hz bant geçiren. */
export function telephone(p: Pcm): Pcm {
  const sr = p.sampleRate;
  const hpA = Math.exp((-2 * Math.PI * 400) / sr);
  const lpA = Math.exp((-2 * Math.PI * 3000) / sr);
  return mapCh(p, (c) => {
    const out = new Float32Array(c.length);
    let px = 0, hp = 0, lp1 = 0, lp2 = 0;
    for (let i = 0; i < c.length; i++) {
      hp = hpA * (hp + c[i]! - px);
      px = c[i]!;
      lp1 = (1 - lpA) * hp + lpA * lp1;
      lp2 = (1 - lpA) * lp1 + lpA * lp2;
      out[i] = limit(lp2 * 1.6);
    }
    return out;
  });
}

export type Range = { start: number; end: number };

/** Sesli bölümleri bulur: `minSilence` saniyeden uzun sessizlikler atılır, kenarlarda `pad` bırakılır. */
export function findSoundRanges(p: Pcm, thresholdDb = -40, minSilence = 0.6, pad = 0.15): Range[] {
  const win = Math.max(1, Math.round(p.sampleRate * 0.02));
  const mono = toChannels(p, 1).channels[0]!;
  const thr = 10 ** (thresholdDb / 20);
  const loud: Range[] = [];
  for (let i = 0; i < mono.length; i += win) {
    let s = 0;
    const end = Math.min(mono.length, i + win);
    for (let j = i; j < end; j++) s += mono[j]! * mono[j]!;
    if (Math.sqrt(s / (end - i)) > thr) {
      const a = i / p.sampleRate;
      const b = end / p.sampleRate;
      const last = loud[loud.length - 1];
      if (last && a - last.end < minSilence) last.end = b;
      else loud.push({ start: a, end: b });
    }
  }
  const total = pcmDuration(p);
  const padded = loud.map((r) => ({ start: Math.max(0, r.start - pad), end: Math.min(total, r.end + pad) }));
  const merged: Range[] = [];
  for (const r of padded) {
    const last = merged[merged.length - 1];
    if (last && r.start <= last.end) last.end = Math.max(last.end, r.end);
    else merged.push({ ...r });
  }
  return merged;
}

/** Parçaları birleştirir; ek yerlerinde 8 ms yumuşatma ile "tık" sesi olmaz. */
export function keepRanges(p: Pcm, ranges: Range[]): Pcm {
  if (!ranges.length) return { sampleRate: p.sampleRate, channels: p.channels.map(() => new Float32Array(0)) };
  return concat(ranges.map((r) => fade(slice(p, r.start, r.end), 0.008, 0.008)));
}

/** Dalga biçimi çizimi için `n` dilimde tepe değerleri. */
export function waveform(p: Pcm, n: number): number[] {
  const mono = p.channels[0] ?? new Float32Array(0);
  const step = Math.max(1, Math.floor(mono.length / n));
  return Array.from({ length: n }, (_, i) => {
    let m = 0;
    for (let j = i * step; j < Math.min(mono.length, (i + 1) * step); j += 8) m = Math.max(m, Math.abs(mono[j]!));
    return m;
  });
}
