import { useEffect, useState } from "react";
import { MOTION, prefersReducedMotion } from "../../lib/motion";

/** Boyutu okunur yazıya çevirir (1,4 MB). */
export function formatBytes(n: number): string {
  if (n < 1024) return `${Math.round(n)} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0).replace(".", ",")} KB`;
  return `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
}

/** Sayıyı 0'dan hedefe sayarak yükseltir (hareket azaltmada doğrudan hedef). */
export function CountUp({ value, format = (n: number) => String(Math.round(n)) }: { value: number; format?: (n: number) => string }) {
  const [shown, setShown] = useState(() => (prefersReducedMotion() ? value : 0));
  useEffect(() => {
    if (prefersReducedMotion()) {
      setShown(value);
      return;
    }
    const dur = MOTION.dur.celebrate * 1000;
    const start = performance.now() + 500;
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / dur));
      setShown(value * (1 - Math.pow(1 - t, 3)));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <span>{format(shown)}</span>;
}

/** Onay işaretinin çevresinde kısa, ölçülü ışık parçacıkları (konfeti değil). */
export function CelebrationBurst() {
  return (
    <span className="nb-burst" aria-hidden>
      {Array.from({ length: 10 }, (_, i) => (
        <i key={i} style={{ ["--a" as string]: `${i * 36}deg`, ["--d" as string]: `${46 + (i % 3) * 8}px` }} />
      ))}
    </span>
  );
}

/**
 * İmleç takibi: ana düğmelerde imlecin altında yumuşak ışık (--mx/--my) ve basınca dalga.
 * Yalnız hareket tercihi açıksa çalışır; dönen fonksiyon dinleyicileri kaldırır.
 */
export function installMotionPointer(): () => void {
  if (prefersReducedMotion()) return () => {};
  const sel = ".primary-action, .nb-result-actions > *, .nb-plan-card, .nb-tool-card, [data-nb-wow] .from-blue-600, [data-nb-wow] button[type=submit]";
  const move = (e: PointerEvent) => {
    const el = (e.target as Element | null)?.closest?.(sel) as HTMLElement | null;
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${e.clientX - r.left}px`);
    el.style.setProperty("--my", `${e.clientY - r.top}px`);
    if (el.classList.contains("nb-plan-card") || el.classList.contains("nb-tool-card")) {
      // 3B eğilme: imlecin kart merkezine göre konumu (en çok 7 derece)
      el.style.setProperty("--ry", `${((e.clientX - r.left) / r.width - 0.5) * 14}deg`);
      el.style.setProperty("--rx", `${-((e.clientY - r.top) / r.height - 0.5) * 14}deg`);
    }
  };
  const leave = (e: PointerEvent) => {
    const el = e.target as HTMLElement | null;
    if (el?.style && (el.classList?.contains("nb-plan-card") || el.classList?.contains("nb-tool-card"))) {
      el.style.removeProperty("--rx");
      el.style.removeProperty("--ry");
    }
  };
  const down = (e: PointerEvent) => {
    const el = (e.target as Element | null)?.closest?.(sel) as HTMLElement | null;
    if (!el || (el as HTMLButtonElement).disabled || el.classList.contains("nb-plan-card") || el.classList.contains("nb-tool-card")) return;
    const r = el.getBoundingClientRect();
    const d = Math.max(r.width, r.height) * 2;
    const rip = document.createElement("span");
    rip.className = "nb-ripple";
    rip.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;
    if (getComputedStyle(el).position === "static") el.style.position = "relative";
    el.style.overflow = "hidden";
    el.appendChild(rip);
    window.setTimeout(() => rip.remove(), 650);
  };
  document.addEventListener("pointermove", move, { passive: true });
  document.addEventListener("pointerdown", down, { passive: true });
  document.addEventListener("pointerout", leave, { passive: true });
  return () => {
    document.removeEventListener("pointermove", move);
    document.removeEventListener("pointerdown", down);
    document.removeEventListener("pointerout", leave);
  };
}

/** Ana sayfa / fiyat sayfası: "görsel etki" katmanını açar (imleç ışığı, parlayan düğmeler, kartlar). */
export function useWowLayer() {
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.nbWow = "1";
    const stop = installMotionPointer();
    return () => {
      stop();
      delete root.dataset.nbWow;
    };
  }, []);
}
