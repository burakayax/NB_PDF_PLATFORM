import { useEffect, useRef } from "react";

/**
 * Panel aramasından bir ekrana "şuraya git" isteği. Ekran henüz açık değilse istek bekletilir,
 * ekran açılınca (ya da zaten açıksa hemen) tüketilir.
 */
export type PanelFocus = { tab: string; sub?: string; query?: string };

let pending: PanelFocus | null = null;
const EVENT = "pv-panel-focus";

export function requestPanelFocus(f: PanelFocus): void {
  pending = f;
  window.dispatchEvent(new CustomEvent(EVENT));
}

/** `tab` ekranı için bekleyen isteği verir ve siler. */
export function takePanelFocus(tab: string): PanelFocus | null {
  if (pending && pending.tab === tab) {
    const f = pending;
    pending = null;
    return f;
  }
  return null;
}

export function usePanelFocus(tab: string, onFocus: (f: PanelFocus) => void): void {
  const cb = useRef(onFocus);
  cb.current = onFocus;
  useEffect(() => {
    const run = () => {
      const f = takePanelFocus(tab);
      if (f) cb.current(f);
    };
    run();
    window.addEventListener(EVENT, run);
    return () => window.removeEventListener(EVENT, run);
  }, [tab]);
}
