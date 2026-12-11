/**
 * ORTAK ÇALIŞMA EKRANI (video ve ses araçları).
 *
 * Kural: ekranda TEK oynatıcı ve TEK zaman çubuğu vardır. Görüntü değişiyorsa yanında "Yeni hali"
 * karesi canlı çizilir; aralık seçimi aynı çubuktaki iki tutamakla, alan seçimi görüntünün
 * üstünde yapılır. Ayar paneli MediaShell'dedir.
 */
import { FrameStrip } from "./frameStrip";
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from "react";
import { Eye, Loader2, Pause, Play } from "lucide-react";
import { fmtTime, type Lang } from "./kit";
import { nearestFrame, useSeek, useStrip } from "./scrub";
import { decodePcm, encodePcm } from "../../../lib/media/convert";
import { concat, pcmDuration, silence } from "../../../lib/media/audioDsp";
import type { Pcm } from "../../../lib/media/types";

export type Frame = CanvasImageSource;
export type View = {
  /** Çıktının gerçek ölçüsü. */
  w: number;
  h: number;
  /** `src` kaynağın o anki karesidir; `sw`×`sh` kaynağın ölçüsü, `t` kaynak zamanı. */
  draw: (g: CanvasRenderingContext2D, src: Frame, sw: number, sh: number, t: number) => void;
};

/** Kaynağı hedefe sığdırır (contain) ya da hedefi doldurur (cover). */
export function fitDraw(g: CanvasRenderingContext2D, src: Frame, sw: number, sh: number, W: number, H: number, fit: "contain" | "cover") {
  const s = fit === "cover" ? Math.max(W / sw, H / sh) : Math.min(W / sw, H / sh);
  g.drawImage(src, (W - sw * s) / 2, (H - sh * s) / 2, sw * s, sh * s);
}

export const identity = (w: number, h: number): View => ({ w, h, draw: (g, src) => g.drawImage(src, 0, 0, w, h) });

export type SoundFx = {
  /** Ayarlar değişince değişen anahtar. */
  key: string;
  process: (pcm: Pcm) => Pcm | Promise<Pcm>;
};

const EXCERPT = 20;

/** Dalga çizimi için 160 dilimlik tepe değerleri. */
function peaks(pcm: Pcm): number[] {
  const data = pcm.channels[0] ?? new Float32Array(0);
  const step = Math.max(1, Math.floor(data.length / 160));
  const out: number[] = [];
  for (let i = 0; i < 160; i++) {
    let max = 0;
    for (let k = i * step; k < Math.min(data.length, (i + 1) * step); k += 16) max = Math.max(max, Math.abs(data[k]!));
    out.push(max);
  }
  const top = Math.max(0.05, ...out);
  return out.map((v) => v / top);
}

/** Seçili ayarla işlenmiş kısa ses örneğinin adresi (ilk 20 saniye). */
function useProcessed(file: Blob, fx: SoundFx | undefined, range?: { start: number; end: number }, ends = false) {
  const [state, setState] = useState<{ url: string | null; busy: boolean; seconds: number; wave?: number[] }>({ url: null, busy: false, seconds: 0 });
  const latest = useRef(fx);
  latest.current = fx;
  const from = range?.start ?? 0;
  const to = range?.end ?? from + EXCERPT;
  const key = fx?.key;
  useEffect(() => {
    if (key == null) return setState({ url: null, busy: false, seconds: 0 });
    let gone = false;
    let url: string | null = null;
    setState((s) => ({ ...s, busy: true }));
    // Sürgü sürüklenirken her adımda yeniden hesaplanmasın.
    const timer = window.setTimeout(async () => {
      try {
        // Uzun seçimde geçişler duyulsun diye baştan ve sondan birer parça alınır.
        const pcm = ends && to - from > 30
          ? concat([await decodePcm(file, { start: from, end: from + 10 }), await decodePcm(file, { start: to - 10, end: to })])
          : await decodePcm(file, { start: from, end: Math.min(to, from + 60) }).catch(() => silence(Math.min(to - from, 60), 48000, 2));
        const out = await latest.current!.process(pcm);
        const blob = await encodePcm(out, "wav");
        if (gone) return;
        url = URL.createObjectURL(blob);
        setState({ url, busy: false, seconds: pcmDuration(out), wave: peaks(out) });
      } catch {
        if (!gone) setState({ url: null, busy: false, seconds: 0 });
      }
    }, 250);
    return () => {
      gone = true;
      window.clearTimeout(timer);
      if (url) URL.revokeObjectURL(url);
    };
  }, [file, key, from, to, ends]);
  return state;
}

export type Range = {
  start: number;
  end: number;
  onChange: (start: number, end: number) => void;
  /** keep: yalnız seçim çalınır. remove: seçim atlanır. mark: tamamı çalınır, ayar seçimde geçerlidir. */
  mode: "keep" | "remove" | "mark";
};

const MIN_RANGE = 0.1;

/** Tek zaman çubuğu: gezinme imleci ve (verilirse) başlangıç/bitiş tutamakları. */
function Timeline({ duration, time, range, wave, strip, onSeek, onDrag, lang }: {
  duration: number; time: number; range?: Range; wave?: number[] | null; strip?: string; lang: Lang;
  onSeek: (t: number) => void; onDrag: (dragging: boolean) => void;
}) {
  const tr = lang === "tr";
  const bar = useRef<HTMLDivElement>(null);
  const drag = useRef<"a" | "b" | "t" | null>(null);
  const total = duration || 1;
  const pct = (t: number) => `${Math.min(100, Math.max(0, (t / total) * 100))}%`;
  const at = (clientX: number) => {
    const r = bar.current!.getBoundingClientRect();
    return Math.round(Math.min(1, Math.max(0, (clientX - r.left) / r.width)) * total * 100) / 100;
  };
  const set = (which: "a" | "b" | "t", t: number) => {
    if (which === "t" || !range) return onSeek(t);
    const start = which === "a" ? Math.max(0, Math.min(t, range.end - MIN_RANGE)) : range.start;
    const end = which === "b" ? Math.min(total, Math.max(t, range.start + MIN_RANGE)) : range.end;
    range.onChange(start, end);
    onSeek(which === "a" ? start : end);
  };
  const stop = () => {
    if (!drag.current) return;
    drag.current = null;
    onDrag(false);
  };
  const handle = (which: "a" | "b", value: number) => (
    <button
      type="button" role="slider" className="vt-line__handle" data-handle={which} style={{ left: pct(value) }}
      aria-label={which === "a" ? (tr ? "Başlangıç" : "Start") : tr ? "Bitiş" : "End"}
      aria-valuemin={0} aria-valuemax={Math.round(total * 10) / 10} aria-valuenow={Math.round(value * 10) / 10} aria-valuetext={fmtTime(value)}
      onKeyDown={(e) => {
        const d = e.key === "ArrowLeft" ? -0.1 : e.key === "ArrowRight" ? 0.1 : 0;
        if (!d) return;
        e.preventDefault();
        set(which, value + d);
      }}
    />
  );
  return (
    <div
      ref={bar} className={strip ? "vt-line vt-line--strip" : "vt-line"} data-timeline
      onPointerDown={(e) => {
        const which = (e.target as HTMLElement).dataset.handle as "a" | "b" | undefined;
        drag.current = which ?? "t";
        e.currentTarget.setPointerCapture(e.pointerId);
        onDrag(true);
        if (!which) set("t", at(e.clientX));
      }}
      onPointerMove={(e) => { if (drag.current) set(drag.current, at(e.clientX)); }}
      onPointerUp={stop}
      onPointerCancel={stop}
    >
      <div className="vt-line__track">
        {strip ? <FrameStrip url={strip} duration={duration} /> : null}
        {wave ? <div className="vt-line__wave" aria-hidden>{wave.map((v, i) => <i key={i} style={{ height: `${Math.max(6, v * 100)}%` }} />)}</div> : null}
        {range ? <div className={`vt-line__sel vt-line__sel--${range.mode}`} style={{ left: pct(range.start), width: pct(range.end - range.start) }} /> : <div className="vt-line__done" style={{ width: pct(time) }} />}
      </div>
      <input type="range" className="vt-line__key" min={0} max={total} step={0.1} value={time} aria-label={tr ? "Zaman çubuğu" : "Timeline"} onChange={(e) => onSeek(Number(e.target.value))} />
      <i className="vt-line__head" style={{ left: pct(time) }} aria-hidden />
      {range ? <>{handle("a", range.start)}{handle("b", range.end)}</> : null}
    </div>
  );
}

function RangeText({ range, lang }: { range: Range; lang: Lang }) {
  const tr = lang === "tr";
  return (
    <p className="vt-rangetext" data-range>
      <span>{tr ? "Başlangıç" : "Start"} <b>{fmtTime(range.start)}</b></span>
      <span>{tr ? "Bitiş" : "End"} <b>{fmtTime(range.end)}</b></span>
    </p>
  );
}

/** "Orijinal / Yeni hali" dinleme anahtarı. */
function Which({ value, onChange, lang, busy }: { value: "old" | "new"; onChange: (v: "old" | "new") => void; lang: Lang; busy?: boolean }) {
  const tr = lang === "tr";
  return (
    <div className="vt-which" role="radiogroup" aria-label={tr ? "Dinlenen" : "Playing"}>
      <button type="button" role="radio" aria-checked={value === "old"} onClick={() => onChange("old")}>{tr ? "Orijinal" : "Original"}</button>
      <button type="button" role="radio" aria-checked={value === "new"} onClick={() => onChange("new")}>
        {tr ? "Yeni hali" : "Result"} {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
      </button>
    </div>
  );
}

/** Ses dosyaları: tek zaman çubuğu; ayar varsa aynı çubukta orijinal ya da yeni hali dinlenir. */
export function AudioStage({ file, url, lang, duration, fx, range, wave, hint, soundRange, ends }: {
  file: Blob; url: string; lang: Lang; duration: number; fx?: SoundFx; range?: Range; wave?: number[] | null; hint?: string;
  soundRange?: { start: number; end: number }; ends?: boolean;
}) {
  const tr = lang === "tr";
  const orig = useRef<HTMLAudioElement>(null);
  const made = useRef<HTMLAudioElement>(null);
  const [which, setWhich] = useState<"old" | "new">("new");
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const processed = useProcessed(file, fx, soundRange ?? (range ? { start: range.start, end: range.end } : undefined), ends);
  // Aralık seçilen araçlarda çubuk hep kaynağın çubuğudur; ayarlı örnek seçimin başından çalar.
  const isNew = !!fx && (range ? !!processed.url : which === "new");
  const length = range || !isNew ? duration : processed.seconds || 0;
  const offset = isNew && range ? range.start : 0;
  const el = () => (isNew ? made.current : orig.current);
  const live = useRef({ range, isNew, offset });
  live.current = { range, isNew, offset };
  const own = useOwnWave(file, !wave && !isNew);
  useEffect(() => {
    orig.current?.pause();
    made.current?.pause();
    setPlaying(false);
    setTime(live.current.offset);
  }, [which, processed.url]);
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const { range: r, isNew: fresh, offset: from } = live.current;
      const a = fresh ? made.current : orig.current;
      if (!a) return;
      if (!fresh && r?.mode === "keep" && (a.currentTime >= r.end || a.currentTime < r.start - 0.2)) a.currentTime = r.start;
      if (!fresh && r?.mode === "remove" && a.currentTime >= r.start && a.currentTime < r.end) a.currentTime = r.end;
      setTime(from + a.currentTime);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [playing]);
  const toggle = () => {
    const a = el();
    if (!a) return;
    if (a.paused) {
      if (!isNew && range?.mode === "keep" && (a.currentTime < range.start || a.currentTime >= range.end - 0.05)) a.currentTime = range.start;
      void a.play().catch(() => {});
    } else a.pause();
  };
  return (
    <div className="vt-compare vt-compare--audio" data-preview>
      {hint ? <p className="vt-hint">{hint}</p> : null}
      <audio ref={orig} src={url} preload="auto" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} />
      {processed.url ? <audio ref={made} data-after src={processed.url} preload="auto" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} /> : null}
      {fx && !range ? <Which value={which} onChange={setWhich} lang={lang} busy={processed.busy} /> : null}
      <div className="vt-transport">
        <button type="button" className="vt-play" onClick={toggle} disabled={!range && which === "new" && !!fx && !processed.url} aria-label={playing ? (tr ? "Durdur" : "Pause") : tr ? "Oynat" : "Play"}>
          {playing ? <Pause className="h-4 w-4" aria-hidden /> : <Play className="h-4 w-4" aria-hidden />}
        </button>
        <Timeline lang={lang} duration={length} time={time} range={range} wave={wave ?? (isNew ? processed.wave : own)} onDrag={() => {}}
          onSeek={(t) => { setTime(t); const a = el(); if (a) a.currentTime = Math.max(0, t - offset); }} />
        <span className="ph-chip">{fmtTime(time)} / {fmtTime(length)}</span>
      </div>
      {range ? <RangeText range={range} lang={lang} /> : null}
      {isNew && !range && !soundRange && duration > EXCERPT + 1 ? <small className="vt-set__hint">{tr ? "Yeni halinde ilk 20 saniyeyi dinlersiniz." : "The result preview plays the first 20 seconds."}</small> : null}
    </div>
  );
}

function useOwnWave(file: Blob, wanted: boolean): number[] | undefined {
  const [wave, setWave] = useState<number[]>();
  useEffect(() => {
    if (!wanted) return;
    let gone = false;
    // Çok uzun kayıtlarda dalga için tamamı çözülmez.
    decodePcm(file, { start: 0, end: 600 }).then((p) => !gone && setWave(peaks(p)), () => {});
    return () => {
      gone = true;
    };
  }, [file, wanted]);
  return wave;
}

type Props = {
  file: Blob;
  url: string;
  lang: Lang;
  /** Verilirse videonun yerinde sonuç çizilir; verilmezse videonun kendisi gösterilir. */
  view?: View;
  /** Tüm görüntüyü değiştiren ve kıyas gerektiren ayarlar (renk, ışık): orijinal de yanda. */
  compare?: boolean;
  /** Yeni halinin oynatma hızı. */
  rate?: number;
  /** Hız değişirken ses tonu korunsun mu. */
  keepPitch?: boolean;
  /** Yeni halinde ses yok. */
  silent?: boolean;
  /** Görüntü bu kare hızında tutulur. */
  fps?: number;
  reverse?: "reverse" | "boomerang";
  sound?: SoundFx;
  /** İşlenen ses örneğinin kaynaktaki aralığı. */
  soundRange?: { start: number; end: number };
  /** Örneğin video üzerinde başladığı an. */
  soundAt?: number;
  range?: Range;
  /** Görüntünün üstündeki tek cümlelik yönlendirme. */
  hint?: string;
  /** Orijinal görüntünün üstüne düzenleme katmanı (kapatma/kırpma alanı). */
  overlay?: ReactNode;
  /** Yeni halinin üstünde sürükleyerek konum seçme (0..1). */
  onPlace?: (x: number, y: number) => void;
  onTime?: (t: number) => void;
  /** Ek kaynaklar (yan yana): çizime `src` yerine dizi verilir. */
  extraUrls?: string[];
  drawAll?: (g: CanvasRenderingContext2D, videos: HTMLVideoElement[]) => void;
};

export function Compare({ file, url, lang, view, compare, rate = 1, keepPitch = true, silent, fps, reverse, sound, soundRange, soundAt, range, hint, overlay, onPlace, onTime, extraUrls, drawAll }: Props) {
  const tr = lang === "tr";
  const master = useRef<HTMLVideoElement>(null);
  const fast = useRef<HTMLVideoElement>(null);
  const extras = useRef<(HTMLVideoElement | null)[]>([]);
  const audio = useRef<HTMLAudioElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const proxy = useRef<HTMLCanvasElement>(null);
  const full = useRef<HTMLCanvasElement | null>(null);
  const dirty = useRef(true);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [dim, setDim] = useState({ w: 16, h: 9 });
  const [hear, setHear] = useState<"old" | "new">("new");
  const [showOld, setShowOld] = useState(false);
  const separate = rate !== 1;
  const strip = useStrip(url, !drawAll);
  const dragging = useRef(false);
  const wanted = useRef(0);
  const { seek, onSeeked, pending } = useSeek(master);
  const processed = useProcessed(file, sound, soundRange);
  const placing = useRef(false);
  // Her çizimde ayarlar güncel olsun diye en son değerler burada tutulur.
  const live = useRef({ view, fps, reverse, range, drawAll, separate, pending });
  live.current = { view, fps, reverse, range, drawAll, separate, pending };
  dirty.current = true;

  const others = () => [separate ? fast.current : null, ...extras.current].filter(Boolean) as HTMLVideoElement[];

  useEffect(() => {
    let raf = 0;
    let lastKey = "";
    const paint = () => {
      raf = requestAnimationFrame(paint);
      const m = master.current;
      if (!m) return;
      const { view: v, fps: hold, reverse: back, range: win, drawAll: all, separate: sep, pending: waiting } = live.current;
      if (!m.paused && win) {
        if (win.mode === "keep" && (m.currentTime >= win.end || m.currentTime < win.start - 0.2)) m.currentTime = win.start;
        if (win.mode === "remove" && m.currentTime >= win.start && m.currentTime < win.end - 0.05) m.currentTime = win.end;
      }
      // Sürüklerken gerçek kare yetişene kadar küçük kare gösterilir.
      const quick = dragging.current || waiting() ? nearestFrame(strip.current, wanted.current) : null;
      const over = proxy.current;
      if (over) {
        over.hidden = !quick;
        if (quick) {
          if (over.width !== quick.width || over.height !== quick.height) {
            over.width = quick.width;
            over.height = quick.height;
          }
          over.getContext("2d")!.drawImage(quick, 0, 0);
        }
      }
      const c = canvas.current;
      const source = sep ? fast.current : m;
      if (!c || !v || !source || source.readyState < 2) return;
      let t = quick ? wanted.current : source.currentTime;
      if (hold) t = Math.floor(t * hold) / hold;
      const key = `${t.toFixed(3)}|${quick ? "q" : ""}|${extras.current.map((x) => x?.currentTime.toFixed(2)).join()}`;
      if (key === lastKey && !dirty.current) return;
      lastKey = key;
      dirty.current = false;
      if (c.width !== v.w || c.height !== v.h) {
        c.width = v.w;
        c.height = v.h;
      }
      const g = c.getContext("2d")!;
      if (all) return all(g, [m, ...(extras.current.filter(Boolean) as HTMLVideoElement[])]);
      let frame: Frame = source;
      let sw = source.videoWidth;
      let sh = source.videoHeight;
      if (back) {
        // Tersten gösterim küçük kare şeridinden yapılır.
        const d = m.duration || 0;
        const at = back === "boomerang" ? (t < d / 2 ? t * 2 : (d - t) * 2) : d - t;
        const image = nearestFrame(strip.current, Math.max(0, Math.min(d, at)));
        if (!image) {
          dirty.current = true;
          return;
        }
        frame = image;
        sw = image.width;
        sh = image.height;
      } else if (quick) {
        // Küçük kare kaynağın ölçüsüne büyütülür (kırpma koordinatları kaymasın).
        const big = (full.current ??= document.createElement("canvas"));
        if (big.width !== sw || big.height !== sh) {
          big.width = sw;
          big.height = sh;
        }
        big.getContext("2d")!.drawImage(quick, 0, 0, sw, sh);
        frame = big;
      }
      v.draw(g, frame, sw, sh, t);
    };
    paint();
    return () => cancelAnimationFrame(raf);
  }, [strip]);

  useEffect(() => {
    const v = fast.current;
    if (!v) return;
    v.playbackRate = rate;
    v.preservesPitch = keepPitch;
    v.currentTime = master.current?.currentTime ?? 0;
    if (playing) void v.play().catch(() => {});
  }, [rate, keepPitch, playing]);

  // Duyulan ses: orijinal video, hızlandırılmış kopya ya da işlenmiş örnek.
  useEffect(() => {
    const m = master.current;
    const f = fast.current;
    const a = audio.current;
    if (!m) return;
    const old = hear === "old";
    m.muted = !(old || (!separate && !sound && !silent && !reverse));
    if (f) f.muted = old || !!silent;
    if (a) {
      const at = m.currentTime - (soundAt ?? soundRange?.start ?? 0);
      const on = !old && !silent && playing && at >= 0 && at < (a.duration || 0);
      if (on) {
        if (Math.abs(a.currentTime - at) > 0.3) a.currentTime = at;
        void a.play().catch(() => {});
      } else a.pause();
    }
  }, [hear, separate, sound, silent, reverse, playing, processed.url, time, soundAt, soundRange?.start]);

  const toggle = () => {
    const m = master.current;
    if (!m) return;
    if (m.paused) {
      if (range?.mode === "keep" && (m.currentTime < range.start || m.currentTime >= range.end - 0.05)) m.currentTime = range.start;
      void m.play().catch(() => {});
      others().forEach((v) => void v.play().catch(() => {}));
    } else {
      m.pause();
      others().forEach((v) => v.pause());
    }
  };
  const go = (t: number) => {
    wanted.current = t;
    setTime(t);
    seek(t);
    others().forEach((v) => (v.currentTime = Math.min(t, v.duration || t)));
    onTime?.(t);
  };
  const place = (e: RPointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    onPlace!(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)));
  };
  const ratio = (w: number, h: number) => ({ aspectRatio: `${w} / ${h}`, "--ar": w / h }) as React.CSSProperties;
  const both = !!view && !!compare;
  const side = showOld ? "old" : "new";

  return (
    <div className={`vt-compare ${both ? "" : "vt-compare--solo"}`} data-preview data-side={both ? side : undefined}>
      {hint ? <p className="vt-hint">{hint}</p> : null}
      <div className="vt-compare__panes">
        <figure className={`vt-pane vt-pane--old ${view && !compare ? "vt-pane--hidden" : ""}`}>
          {both ? <figcaption>{tr ? "Orijinal" : "Original"}</figcaption> : null}
          <div className="vt-pane__box" style={ratio(dim.w, dim.h)}>
            <video
              ref={master} src={url} playsInline preload="auto" loop
              onClick={overlay ? undefined : toggle}
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                setDim({ w: v.videoWidth || 16, h: v.videoHeight || 9 });
                setDuration(v.duration || 0);
                v.currentTime = Math.min(range?.start || 0.05, v.duration || 0);
              }}
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onSeeked={() => { onSeeked(); dirty.current = true; }}
              onTimeUpdate={(e) => { if (!dragging.current) { setTime(e.currentTarget.currentTime); onTime?.(e.currentTarget.currentTime); } }}
            />
            <canvas ref={proxy} className="vt-proxy" data-scrub hidden aria-hidden />
            {extraUrls?.map((u, i) => <video key={u} ref={(el) => { extras.current[i] = el; }} src={u} muted playsInline preload="auto" loop onSeeked={() => (dirty.current = true)} onLoadedData={() => (dirty.current = true)} className="vt-offscreen" />)}
            {view && !compare ? null : overlay}
          </div>
        </figure>
        {view ? (
          <figure className="vt-pane vt-pane--new">
            {both ? <figcaption>{tr ? "Yeni hali" : "Result"}</figcaption> : null}
            <div className="vt-pane__box" style={ratio(view.w, view.h)}>
              <canvas
                ref={canvas} data-after className={onPlace ? "vt-placeable" : undefined}
                onClick={onPlace ? undefined : toggle}
                onPointerDown={onPlace ? (e) => { placing.current = true; e.currentTarget.setPointerCapture(e.pointerId); place(e); } : undefined}
                onPointerMove={onPlace ? (e) => { if (placing.current) place(e); } : undefined}
                onPointerUp={() => (placing.current = false)}
                onPointerCancel={() => (placing.current = false)}
              />
              {overlay && !compare ? overlay : null}
            </div>
          </figure>
        ) : null}
      </div>
      {separate ? <video ref={fast} src={url} playsInline preload="auto" muted loop className="vt-offscreen" onLoadedData={(e) => { e.currentTarget.playbackRate = rate; dirty.current = true; }} onSeeked={() => (dirty.current = true)} /> : null}
      {sound && processed.url ? <audio ref={audio} src={processed.url} preload="auto" /> : null}
      <div className="vt-transport">
        <button type="button" className="vt-play" onClick={toggle} aria-label={playing ? (tr ? "Durdur" : "Pause") : tr ? "Oynat" : "Play"}>
          {playing ? <Pause className="h-4 w-4" aria-hidden /> : <Play className="h-4 w-4" aria-hidden />}
        </button>
        <Timeline lang={lang} duration={duration} time={time} range={range} strip={range ? url : undefined} onSeek={go} onDrag={(d) => (dragging.current = d)} />
        <span className="ph-chip">{fmtTime(time)} / {fmtTime(duration)}</span>
      </div>
      {range ? <RangeText range={range} lang={lang} /> : null}
      <div className="vt-transport vt-transport--extra">
        {sound || (separate && !silent) || reverse ? <Which value={hear} onChange={setHear} lang={lang} busy={processed.busy} /> : null}
        {both ? (
          <button type="button" className="vt-mini vt-oldtoggle" aria-pressed={showOld} onClick={() => setShowOld((x) => !x)}>
            <Eye className="h-4 w-4" aria-hidden /> {tr ? "Orijinali gör" : "See original"}
          </button>
        ) : null}
      </div>
    </div>
  );
}

export type Box = { x: number; y: number; w: number; h: number };

/** Orijinal görüntünün üstünde taşınıp boyutlandırılan alan. Değerler 0..1 oranındadır. */
export function AreaBox({ box, onChange, ratio, lang, blur, label }: { box: Box; onChange: (b: Box) => void; ratio?: number | null; lang: Lang; blur?: boolean; label?: string }) {
  const drag = useRef<{ mode: "move" | "size"; px: number; py: number; b: Box } | null>(null);
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const start = (mode: "move" | "size") => (e: RPointerEvent<HTMLElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { mode, px: e.clientX, py: e.clientY, b: box };
  };
  const move = (e: RPointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d) return;
    e.stopPropagation();
    const stage = e.currentTarget.closest(".vt-pane__box")!;
    const r = stage.getBoundingClientRect();
    const dx = (e.clientX - d.px) / r.width;
    const dy = (e.clientY - d.py) / r.height;
    if (d.mode === "move") return onChange({ ...d.b, x: clamp(d.b.x + dx, 0, 1 - d.b.w), y: clamp(d.b.y + dy, 0, 1 - d.b.h) });
    let w = clamp(d.b.w + dx, 0.05, 1 - d.b.x);
    let h = clamp(d.b.h + dy, 0.05, 1 - d.b.y);
    if (ratio) {
      h = (w * r.width) / ratio / r.height;
      if (h > 1 - d.b.y) {
        h = 1 - d.b.y;
        w = (h * r.height * ratio) / r.width;
      }
    }
    onChange({ x: d.b.x, y: d.b.y, w, h });
  };
  const end = () => (drag.current = null);
  return (
    <div className={`vt-area ${blur ? "vt-area--blur" : ""}`} style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }} onPointerDown={start("move")} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
      {label ? <span className="vt-area__label">{label}</span> : null}
      <button type="button" className="vt-area__grip" aria-label={lang === "tr" ? "Boyutlandır" : "Resize"} onPointerDown={start("size")} onPointerMove={move} onPointerUp={end} />
    </div>
  );
}

/** Canvas tabanlı canlı kare: kaynağı video olmayan önizlemeler (fotoğraflardan video, sesten video). */
export function LiveCanvas({ w, h, draw, duration, lang }: { w: number; h: number; draw: (g: CanvasRenderingContext2D, t: number) => void; duration: number; lang: Lang }) {
  const tr = lang === "tr";
  const canvas = useRef<HTMLCanvasElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    draw(c.getContext("2d")!, Math.min(time, Math.max(0, duration - 0.001)));
  });
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const step = (now: number) => {
      const gone = (now - last) / 1000;
      last = now;
      setTime((t) => (t + gone) % Math.max(0.1, duration));
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, duration]);
  return (
    <div className="vt-compare" data-preview>
      <figure className="vt-pane vt-pane--solo">
        <div className="vt-pane__box" style={{ aspectRatio: `${w} / ${h}`, "--ar": w / h } as React.CSSProperties}>
          <canvas ref={canvas} data-after />
        </div>
      </figure>
      {duration > 0 ? (
        <div className="vt-transport">
          <button type="button" className="vt-play" onClick={() => setPlaying((p) => !p)} aria-label={playing ? (tr ? "Durdur" : "Pause") : tr ? "Oynat" : "Play"}>
            {playing ? <Pause className="h-4 w-4" aria-hidden /> : <Play className="h-4 w-4" aria-hidden />}
          </button>
          <input type="range" min={0} max={duration} step={0.05} value={time} aria-label={tr ? "Önizleme anı" : "Preview time"} onChange={(e) => setTime(Number(e.target.value))} />
          <span className="ph-chip">{fmtTime(time)}</span>
        </div>
      ) : null}
    </div>
  );
}
