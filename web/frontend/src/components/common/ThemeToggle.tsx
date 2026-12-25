import { flushSync } from "react-dom";
import { Moon, Sun } from "lucide-react";
import { applyTheme, useLightReady, useThemePreference } from "../../lib/theme";
import { MOTION, prefersReducedMotion } from "../../lib/motion";

/**
 * Açık / koyu tema düğmesi. Yalnız açık temanın hazır olduğu ekranlara konur (bkz. lib/theme.ts isLightReady).
 * Düğme MEVCUT durumu değil, tıklayınca GEÇİLECEK durumu simgeyle gösterir (güneş = açığa geç).
 *
 * Hareket: tıklanan noktadan daire gibi yayılan tema geçişi (View Transitions API). Tarayıcı desteklemiyorsa
 * ya da "hareketi azalt" açıksa tema anında değişir. Simge güneş↔ay dönerek yer değiştirir.
 */
export function ThemeToggle({ tr, className = "" }: { tr: boolean; className?: string }) {
  const [pref, setPref] = useThemePreference();
  const ready = useLightReady();
  if (!ready) return null; // açık tema bu ekranda henüz hazır değil
  const toLight = pref === "dark";
  const label = toLight ? (tr ? "Açık temaya geç" : "Switch to light theme") : tr ? "Koyu temaya geç" : "Switch to dark theme";

  function change(e: React.MouseEvent<HTMLButtonElement>) {
    const next = toLight ? "light" : "dark";
    const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } };
    if (typeof doc.startViewTransition !== "function" || prefersReducedMotion()) {
      setPref(next);
      return;
    }
    const r = e.currentTarget.getBoundingClientRect();
    const x = e.clientX || r.left + r.width / 2;
    const y = e.clientY || r.top + r.height / 2;
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const vt = doc.startViewTransition(() => {
      flushSync(() => setPref(next));
      applyTheme(next);
    });
    vt.ready
      .then(() => {
        document.documentElement.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
          { duration: 650, easing: `cubic-bezier(${MOTION.ease.out.join(",")})`, pseudoElement: "::view-transition-new(root)" },
        );
      })
      .catch(() => {});
  }

  return (
    <button
      type="button"
      onClick={change}
      aria-label={label}
      title={label}
      data-theme-toggle={toLight ? "to-light" : "to-dark"}
      className={`nb-theme-toggle relative inline-flex h-8 w-8 items-center justify-center overflow-hidden rounded-lg border border-white/10 bg-white/5 text-gray-300 transition hover:bg-white/10 ${className}`}
    >
      <Sun className="nb-theme-toggle__sun h-4 w-4" aria-hidden="true" />
      <Moon className="nb-theme-toggle__moon h-4 w-4" aria-hidden="true" />
    </button>
  );
}

