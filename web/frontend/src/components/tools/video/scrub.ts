/**
 * Zaman çizgisini sürüklerken akıcı görüntü.
 *
 * Tarayıcı bir kareyi göstermek için en yakın anahtar kareden itibaren çözer; anahtar kareleri
 * seyrek (8–10 sn) bir 1080p videoda tek arama yüzlerce milisaniye sürer. İki önlem:
 *  1. Aynı anda tek arama: önceki bitmeden yenisi gönderilmez, bitince yalnız SON konuma gidilir.
 *  2. Küçük kare şeridi: video açılınca arka planda küçük kareler çıkarılır; sürüklerken
 *     en yakını anında gösterilir, bırakınca gerçek kare gelir.
 */
import { useCallback, useEffect, useRef, type RefObject } from "react";

type Frame = { t: number; image: ImageBitmap };
export type Strip = { frames: Frame[]; step: number };

/** En çok bu kadar küçük kare tutulur (320 px kenarla yaklaşık 70 MB). */
const MAX_FRAMES = 300;
const EDGE = 320;

async function buildStrip(url: string, strip: Strip, dead: () => boolean) {
  const [{ CanvasSink }, { openInput }] = await Promise.all([import("mediabunny"), import("../../../lib/media/core")]);
  const input = openInput(await (await fetch(url)).blob());
  try {
    const v = await input.getPrimaryVideoTrack();
    if (!v || !(await v.canDecode())) return;
    const first = await v.getFirstTimestamp();
    const duration = (await v.computeDuration()) - first;
    const w = await v.getDisplayWidth();
    const h = await v.getDisplayHeight();
    const s = Math.min(1, EDGE / Math.max(w, h));
    const sink = new CanvasSink(v, { width: Math.max(2, Math.round(w * s)), height: Math.max(2, Math.round(h * s)), fit: "fill", poolSize: 2 });
    strip.step = Math.max(0.2, duration / MAX_FRAMES);
    const times = Array.from({ length: Math.max(1, Math.ceil(duration / strip.step)) }, (_, i) => first + i * strip.step);
    let i = 0;
    for await (const wrapped of sink.canvasesAtTimestamps(times)) {
      if (dead()) return;
      if (wrapped) {
        const image = await createImageBitmap(wrapped.canvas);
        if (dead()) return image.close();
        strip.frames.push({ t: times[i]! - first, image });
      }
      i++;
    }
  } finally {
    input.dispose();
  }
}

/** `t` anına en yakın hazır kare (henüz o bölgeye gelinmediyse null). */
export function nearestFrame(strip: Strip, t: number): ImageBitmap | null {
  const f = strip.frames;
  if (!f.length) return null;
  let lo = 0;
  let hi = f.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (f[mid]!.t < t) lo = mid + 1;
    else hi = mid;
  }
  const best = lo > 0 && t - f[lo - 1]!.t < f[lo]!.t - t ? f[lo - 1]! : f[lo]!;
  return Math.abs(best.t - t) <= strip.step * 1.5 ? best.image : null;
}

/** Videonun küçük kare şeridi; dosya değişince ya da bileşen kapanınca bellekten atılır. */
export function useStrip(url: string, enabled = true) {
  const strip = useRef<Strip>({ frames: [], step: 1 });
  useEffect(() => {
    if (!enabled) return;
    let gone = false;
    const mine: Strip = { frames: [], step: 1 };
    strip.current = mine;
    // Sayfa çizildikten sonra başlar; hata olursa yalnız gerçek aramaya düşülür.
    const timer = window.setTimeout(() => void buildStrip(url, mine, () => gone).catch(() => {}), 150);
    return () => {
      gone = true;
      window.clearTimeout(timer);
      mine.frames.forEach((f) => f.image.close());
      mine.frames.length = 0;
    };
  }, [url, enabled]);
  return strip;
}

/** Aynı anda tek arama yapar; arama sürerken gelen istekler birikmez, yalnız sonuncusu uygulanır. */
export function useSeek(media: RefObject<HTMLMediaElement | null>) {
  const wanted = useRef<number | null>(null);
  const pump = useCallback(() => {
    const m = media.current;
    if (!m || wanted.current == null || m.seeking) return;
    const t = wanted.current;
    wanted.current = null;
    if (Math.abs(m.currentTime - t) < 0.001) return;
    Object.assign(m, { currentTime: t });
  }, [media]);
  return {
    seek: useCallback((t: number) => { wanted.current = t; pump(); }, [pump]),
    /** <video onSeeked> olayına bağlanır. */
    onSeeked: pump,
    pending: () => wanted.current != null || !!media.current?.seeking,
  };
}
