/** Parça seçme (zaman çizgisi), dalga biçimi ve görüntü üzerinde alan seçme. */
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode, type RefObject } from "react";
import { Pause, Play } from "lucide-react";
import { fmtTime, parseClock, type Lang } from "./kit";
import { nearestFrame, useSeek, useStrip } from "./scrub";

function TimeBox({ label, value, onChange, onHere, hereText }: { label: string; value: number; onChange: (v: number) => void; onHere?: () => void; hereText: string }) {
  const [text, setText] = useState(fmtTime(value));
  const [editing, setEditing] = useState(false);
  useEffect(() => { if (!editing) setText(fmtTime(value)); }, [value, editing]);
  return (
    <div className="vt-timebox">
      <label>
        <span>{label}</span>
        <input
          inputMode="decimal"
          value={text}
          aria-label={label}
          onFocus={() => setEditing(true)}
          onChange={(e) => {
            setText(e.target.value);
            const v = parseClock(e.target.value);
            if (v != null) onChange(v);
          }}
          onBlur={() => setEditing(false)}
        />
      </label>
      {onHere ? <button type="button" className="vt-mini" onClick={onHere}>{hereText}</button> : null}
    </div>
  );
}

/**
 * Oynatıcı + iki tutamaklı zaman çizgisi. `wave` verilirse çizginin içine dalga biçimi çizilir.
 * "Seçili kısmı dinle/izle" yalnız seçilen aralığı oynatır.
 */
export function TrimEditor({
  url, kind, duration, start, end, onChange, lang, wave, hidePlayer,
}: {
  url: string; kind: "video" | "audio"; duration: number; start: number; end: number;
  onChange: (start: number, end: number) => void; lang: Lang; wave?: number[] | null; hidePlayer?: boolean;
}) {
  const tr = lang === "tr";
  const media = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(0);
  const [playing, setPlaying] = useState(false);
  const drag = useRef<"a" | "b" | null>(null);
  const min = 0.1;
  const setA = (v: number) => onChange(Math.max(0, Math.min(v, end - min)), end);
  const setB = (v: number) => onChange(start, Math.min(duration, Math.max(v, start + min)));
  const showsVideo = kind === "video" && !hidePlayer;
  const strip = useStrip(url, showsVideo);
  const overlay = useRef<HTMLCanvasElement>(null);
  const { seek: seekTo, onSeeked, pending } = useSeek(media);
  /** Sürüklerken küçük kareyi anında göster; gerçek kare gelince örtü kalkar. */
  const settle = () => {
    onSeeked();
    if (!drag.current && !pending() && overlay.current) overlay.current.hidden = true;
  };
  const seek = (t: number) => {
    const frame = drag.current && showsVideo ? nearestFrame(strip.current, t) : null;
    const c = overlay.current;
    if (frame && c) {
      if (c.width !== frame.width || c.height !== frame.height) { c.width = frame.width; c.height = frame.height; }
      c.getContext("2d")!.drawImage(frame, 0, 0);
      c.hidden = false;
    }
    setNow(t);
    seekTo(t);
  };
  const release = () => {
    drag.current = null;
    settle();
  };
  const at = (e: RPointerEvent) => {
    const r = bar.current!.getBoundingClientRect();
    return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * duration;
  };
  const move = (e: RPointerEvent) => {
    if (!drag.current) return;
    const t = at(e);
    if (drag.current === "a") { setA(t); seek(Math.min(t, end - min)); }
    else { setB(t); seek(Math.max(t, start + min)); }
  };
  const pct = (t: number) => `${(duration ? t / duration : 0) * 100}%`;
  const toggle = () => {
    const m = media.current;
    if (!m) return;
    if (!m.paused) { m.pause(); return; }
    if (m.currentTime < start || m.currentTime >= end - 0.05) m.currentTime = start;
    void m.play();
  };
  const onTime = () => {
    const m = media.current!;
    setNow(m.currentTime);
    if (!m.paused && m.currentTime >= end) m.pause();
  };
  const common = { ref: media, src: url, preload: "metadata", onTimeUpdate: onTime, onPlay: () => setPlaying(true), onPause: () => setPlaying(false) } as const;
  return (
    <div className="field--full vt-trim">
      {showsVideo ? (
        <div className="vt-scrub">
          <video {...common} className="vt-player" playsInline onClick={toggle} onSeeked={settle} />
          <canvas ref={overlay} className="vt-scrub__frame" data-scrub hidden aria-hidden />
        </div>
      ) : <audio {...common} onSeeked={onSeeked} />}
      <div
        ref={bar}
        className={`vt-bar ${wave ? "vt-bar--wave" : ""}`}
        onPointerDown={(e) => {
          const t = at(e);
          drag.current = Math.abs(t - start) <= Math.abs(t - end) ? "a" : "b";
          e.currentTarget.setPointerCapture(e.pointerId);
          move(e);
        }}
        onPointerMove={move}
        onPointerUp={release}
        onPointerCancel={release}
      >
        {wave ? (
          <div className="vt-wave" aria-hidden>
            {wave.map((v, i) => <i key={i} style={{ height: `${Math.max(4, Math.min(100, v * 100))}%` }} />)}
          </div>
        ) : null}
        <div className="vt-bar__sel" style={{ left: pct(start), right: `calc(100% - ${pct(end)})` }} />
        <div className="vt-bar__head" style={{ left: pct(now) }} />
        {(["a", "b"] as const).map((h) => (
          <button
            key={h}
            type="button"
            className="vt-handle"
            style={{ left: pct(h === "a" ? start : end) }}
            aria-label={h === "a" ? (tr ? "Başlangıç tutamağı" : "Start handle") : tr ? "Bitiş tutamağı" : "End handle"}
            onKeyDown={(e) => {
              const d = e.key === "ArrowLeft" ? -0.1 : e.key === "ArrowRight" ? 0.1 : 0;
              if (!d) return;
              e.preventDefault();
              if (h === "a") setA(start + d); else setB(end + d);
            }}
          />
        ))}
      </div>
      <div className="vt-trim__row">
        <button type="button" className="vt-play" onClick={toggle}>
          {playing ? <Pause className="h-4 w-4" aria-hidden /> : <Play className="h-4 w-4" aria-hidden />}
          {playing ? (tr ? "Durdur" : "Pause") : tr ? "Seçimi oynat" : "Play selection"}
        </button>
        <span className="ph-chip">{tr ? "Seçilen" : "Selected"}: {fmtTime(end - start)}</span>
      </div>
      <div className="vt-trim__row">
        <TimeBox label={tr ? "Başlangıç" : "Start"} value={start} onChange={setA} onHere={() => setA(media.current?.currentTime ?? 0)} hereText={tr ? "Şu andan başlat" : "Start here"} />
        <TimeBox label={tr ? "Bitiş" : "End"} value={end} onChange={setB} onHere={() => setB(media.current?.currentTime ?? duration)} hereText={tr ? "Şu anda bitir" : "End here"} />
      </div>
    </div>
  );
}

export type Box = { x: number; y: number; w: number; h: number };

/** Gezinme sürgüsü: sürüklerken küçük kare, bırakınca gerçek kare. */
function useScrubSlider(url: string, video: RefObject<HTMLVideoElement | null>) {
  const strip = useStrip(url);
  const overlay = useRef<HTMLCanvasElement>(null);
  const held = useRef(false);
  const { seek, onSeeked, pending } = useSeek(video);
  const settle = () => {
    onSeeked();
    if (!held.current && !pending() && overlay.current) overlay.current.hidden = true;
  };
  return {
    overlay,
    settle,
    slider: { onPointerDown: () => (held.current = true), onPointerUp: () => { held.current = false; settle(); } },
    show: (t: number) => {
      const frame = held.current ? nearestFrame(strip.current, t) : null;
      const c = overlay.current;
      if (frame && c) {
        if (c.width !== frame.width || c.height !== frame.height) { c.width = frame.width; c.height = frame.height; }
        c.getContext("2d")!.drawImage(frame, 0, 0);
        c.hidden = false;
      }
      seek(t);
    },
  };
}

/** Görüntü üzerinde sürüklenip boyutlandırılan dikdörtgen. Değerler 0..1 oranındadır. */
export function AreaEditor({
  url, box, onChange, ratio, lang, children, blur,
}: {
  url: string; box: Box; onChange: (b: Box) => void; ratio?: number | null; lang: Lang; children?: ReactNode; blur?: boolean;
}) {
  const tr = lang === "tr";
  const stage = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [dim, setDim] = useState({ w: 16, h: 9 });
  const [dur, setDur] = useState(0);
  const [pos, setPos] = useState(0);
  const drag = useRef<{ mode: "move" | "size"; px: number; py: number; b: Box } | null>(null);
  const scrubber = useScrubSlider(url, video);
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  const start = (mode: "move" | "size") => (e: RPointerEvent) => {
    e.stopPropagation();
    stage.current!.setPointerCapture(e.pointerId);
    drag.current = { mode, px: e.clientX, py: e.clientY, b: box };
  };
  const move = (e: RPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const r = stage.current!.getBoundingClientRect();
    const dx = (e.clientX - d.px) / r.width;
    const dy = (e.clientY - d.py) / r.height;
    if (d.mode === "move") onChange({ ...d.b, x: clamp(d.b.x + dx, 0, 1 - d.b.w), y: clamp(d.b.y + dy, 0, 1 - d.b.h) });
    else {
      let w = clamp(d.b.w + dx, 0.05, 1 - d.b.x);
      let h = clamp(d.b.h + dy, 0.05, 1 - d.b.y);
      if (ratio) {
        h = (w * dim.w) / ratio / dim.h;
        if (h > 1 - d.b.y) { h = 1 - d.b.y; w = (h * dim.h * ratio) / dim.w; }
      }
      onChange({ x: d.b.x, y: d.b.y, w, h });
    }
  };
  return (
    <div className="field--full">
      <div ref={stage} className="vt-stage" style={{ aspectRatio: `${dim.w} / ${dim.h}`, maxWidth: `${Math.round((420 * dim.w) / dim.h)}px` }} onPointerMove={move} onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)}>
        <video
          ref={video}
          src={url}
          muted
          playsInline
          preload="auto"
          onSeeked={scrubber.settle}
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            setDim({ w: v.videoWidth || 16, h: v.videoHeight || 9 });
            setDur(v.duration || 0);
            v.currentTime = Math.min(0.1, v.duration || 0);
          }}
        />
        <canvas ref={scrubber.overlay} className="vt-scrub__frame" data-scrub hidden aria-hidden />
        <div className={`vt-area ${blur ? "vt-area--blur" : ""}`} style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }} onPointerDown={start("move")}>
          <button type="button" className="vt-area__grip" aria-label={tr ? "Boyutlandır" : "Resize"} onPointerDown={start("size")} />
        </div>
        {children}
      </div>
      {dur > 0 ? (
        <label className="vt-range mt-2">
          <span className="vt-range__head"><span>{tr ? "Videoda gezin" : "Scrub the video"}</span><span className="ph-chip">{fmtTime(pos)}</span></span>
          <input type="range" min={0} max={dur} step={0.1} value={pos} {...scrubber.slider} onChange={(e) => { const t = Number(e.target.value); setPos(t); scrubber.show(t); }} />
        </label>
      ) : null}
    </div>
  );
}

/** Videonun tek karesi üzerine canlı çizim (yazı, logo, altyazı, renk ayarı ön izlemesi). */
export function FramePreview({
  url, draw, lang, time, onTime,
}: {
  url: string;
  draw: (ctx: CanvasRenderingContext2D, frame: HTMLVideoElement, W: number, H: number, t: number) => void;
  lang: Lang; time?: number; onTime?: (t: number) => void;
}) {
  const tr = lang === "tr";
  const canvas = useRef<HTMLCanvasElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [dur, setDur] = useState(0);
  const [pos, setPos] = useState(time ?? 0);
  const [tick, setTick] = useState(0);
  const strip = useStrip(url);
  const { seek, onSeeked, pending } = useSeek(video);
  const held = useRef(false);
  /** Sürüklerken gösterilen küçük kare (gerçek kare gelene dek). */
  const proxy = useRef<ImageBitmap | null>(null);
  useEffect(() => {
    const c = canvas.current;
    const v = video.current;
    if (!c || !v || !v.videoWidth) return;
    if (c.width !== v.videoWidth || c.height !== v.videoHeight) { c.width = v.videoWidth; c.height = v.videoHeight; }
    const frame = proxy.current as unknown as HTMLVideoElement | null;
    draw(c.getContext("2d")!, frame ?? v, c.width, c.height, frame ? pos : v.currentTime);
  });
  void tick;
  return (
    <div className="field--full">
      <div className="vt-frame">
        <video
          ref={video}
          src={url}
          muted
          playsInline
          preload="auto"
          className="vt-hidden"
          onLoadedData={(e) => { setDur(e.currentTarget.duration || 0); e.currentTarget.currentTime = Math.min(pos || 0.1, e.currentTarget.duration || 0); setTick((n) => n + 1); }}
          onSeeked={() => { onSeeked(); if (!held.current && !pending()) proxy.current = null; setTick((n) => n + 1); }}
        />
        <canvas ref={canvas} aria-label={tr ? "Ön izleme" : "Preview"} />
      </div>
      {dur > 0 ? (
        <label className="vt-range mt-2">
          <span className="vt-range__head"><span>{tr ? "Ön izleme anı" : "Preview time"}</span><span className="ph-chip">{fmtTime(pos)}</span></span>
          <input
            type="range" min={0} max={dur} step={0.1} value={pos}
            onPointerDown={() => (held.current = true)}
            onPointerUp={() => { held.current = false; if (!pending()) { proxy.current = null; setTick((n) => n + 1); } }}
            onChange={(e) => {
              const t = Number(e.target.value);
              setPos(t);
              onTime?.(t);
              proxy.current = held.current ? nearestFrame(strip.current, t) : null;
              seek(t);
            }}
          />
        </label>
      ) : null}
    </div>
  );
}
