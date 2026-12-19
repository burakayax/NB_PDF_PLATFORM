/**
 * Telefon ve tablette robot sayfanın üstünde yüzmez: üst çubukta ona ayrılan yere
 * ([data-assistant-slot]) yerleşir. Yer yoksa (masaüstü ya da üst çubuksuz ekran) köşede durur.
 */
import { useEffect, useState } from "react";

const NARROW = "(max-width: 1023px)";

export function useHeaderSlot(): HTMLElement | null {
  const [slot, setSlot] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const media = window.matchMedia?.(NARROW);
    if (!media) return;
    // Üst çubuk geç yüklenebilir ya da görünüm değişince yenilenebilir: DOM izlenir.
    const find = () => setSlot(media.matches ? document.querySelector<HTMLElement>("[data-assistant-slot]") : null);
    find();
    const observer = new MutationObserver(find);
    observer.observe(document.body, { childList: true, subtree: true });
    media.addEventListener?.("change", find);
    return () => {
      observer.disconnect();
      media.removeEventListener?.("change", find);
    };
  }, []);

  return slot;
}
