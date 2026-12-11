/**
 * Yüzen robot bir düğmenin ya da ayarın üstüne denk geldiğinde ekranın sağ kenarına çekilir
 * (yalnız ince bir parçası görünür, dokununca yine açılır); altı boşalınca geri gelir.
 */
import { useEffect, useState } from "react";

/** Kenara çekilince görünen genişlik; telefonda kart iç boşluğundan dar, hiçbir ögeye değmez. */
const PEEK = 14;
const CONTROLS =
  'button, a[href], input, select, textarea, label, summary, canvas, video, [role="button"], [role="slider"], [draggable="true"], [class*="cursor-"]';

export function useTuckAway(el: HTMLElement | null): number {
  const [shift, setShift] = useState(0);

  useEffect(() => {
    if (!el) return;
    let timer = 0;
    const check = () => {
      timer = 0;
      // offset* değerleri kaydırmayı (transform) saymaz: hep robotun asıl yerine bakılır.
      const { offsetLeft: left, offsetTop: top, offsetWidth: width, offsetHeight: height } = el;
      const covers = Array.from(document.querySelectorAll(CONTROLS)).some((node) => {
        if (el.contains(node)) return false;
        const r = node.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.right > left && r.left < left + width && r.bottom > top && r.top < top + height;
      });
      setShift(covers ? window.innerWidth - left - PEEK : 0);
    };
    const schedule = () => {
      if (!timer) timer = window.setTimeout(check, 100);
    };
    schedule();
    window.addEventListener("scroll", schedule, { capture: true, passive: true });
    window.addEventListener("resize", schedule);
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("scroll", schedule, { capture: true });
      window.removeEventListener("resize", schedule);
      observer.disconnect();
    };
  }, [el]);

  return shift;
}
