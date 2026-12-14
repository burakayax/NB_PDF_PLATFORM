/**
 * VİDEO VE SES ARAÇLARI — SINIRLAR (tek yer).
 *
 * Her şey kullanıcının cihazında işlendiği için sınırlar sunucu için değil, tarayıcının
 * belleği içindir. Ücret/plan kilidi yok; ileride konacaksa yine buradan yapılır.
 */
import { MEDIA_MOBILE_INPUT_MB } from "../mediaPlanLimits.mjs";

const MB = 1024 * 1024;

export type MediaLimits = {
  /** Tek dosya üst sınırı. */
  maxInputBytes: number;
  /** Birden çok dosyada toplam üst sınır. */
  maxTotalBytes: number;
  /** Sesi bütün olarak belleğe açan işlemlerde (kesme, hız, gürültü…) en uzun süre. */
  maxAudioSec: number;
  /** Görüntüyü yeniden kurarak işleyen işlemlerde (birleştirme, hız, yan yana…) en uzun çıktı. */
  maxComposeSec: number;
  /** Ters çevirme için en uzun süre. */
  maxReverseSec: number;
  /** GIF için en uzun parça. */
  maxGifSec: number;
  /** Ekran, kamera ve ses kaydında en uzun süre. */
  maxRecordSec: number;
  /** Fotoğraftan videoda en çok görsel. */
  maxImages: number;
  /** Birleştirmede en çok dosya. */
  maxFiles: number;
};

export const DESKTOP_LIMITS: MediaLimits = {
  maxInputBytes: 2048 * MB,
  maxTotalBytes: 2048 * MB,
  maxAudioSec: 90 * 60,
  maxComposeSec: 30 * 60,
  maxReverseSec: 180,
  maxGifSec: 30,
  maxRecordSec: 60 * 60,
  maxImages: 100,
  maxFiles: 20,
};

export const MOBILE_LIMITS: MediaLimits = {
  maxInputBytes: MEDIA_MOBILE_INPUT_MB * MB,
  maxTotalBytes: 600 * MB,
  maxAudioSec: 20 * 60,
  maxComposeSec: 8 * 60,
  maxReverseSec: 45,
  maxGifSec: 15,
  maxRecordSec: 15 * 60,
  maxImages: 40,
  maxFiles: 10,
};

/**
 * ÇIKTI ÇÖZÜNÜRLÜĞÜ SINIRI (plan merdiveni; panelden değişir). Kısa kenar bu değeri aşan çıktı oranı bozulmadan küçültülür
 * (engelleme yok; ekranda önceden söylenir). Kabuk her işten önce paketin değerini yazar; null = sınır yok.
 */
let outputHeightCapPx: number | null = null;
export function setOutputHeightCap(px: number | null): void {
  outputHeightCapPx = typeof px === "number" && px > 0 ? px : null;
}
export const outputHeightCap = (): number | null => outputHeightCapPx;
/** Çıktının kısa kenarı sınırı aşıyorsa küçültme katsayısı (≤ 1), aşmıyorsa 1. */
export function capScale(width: number, height: number): number {
  const cap = outputHeightCapPx;
  const short = Math.min(width, height);
  return cap && short > cap ? cap / short : 1;
}

/** Telefon/tablet ya da az bellekli cihaz mı. */
export function isWeakDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const coarse = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
  return Boolean(coarse) || (typeof mem === "number" && mem <= 4);
}

export function mediaLimits(): MediaLimits {
  return isWeakDevice() ? MOBILE_LIMITS : DESKTOP_LIMITS;
}
