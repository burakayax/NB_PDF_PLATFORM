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
    if (e.pointerType === "touch") return; // dokunmatikte imleç ışığı/eğilme yok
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

/**
 * KART ÇEVİRME (yalnız PDF'den Word çalışma alanı): dosya yüklenince ya da kaldırılınca araç kartının TAMAMI
 * 3B olarak döner; eski yüz (yükleme alanı / dosya ekranı) karttan çıkar, yeni yüz açılır.
 * Mantığa dokunmaz: olaydan önce kartın görüntüsü kopyalanır, değişim DOM'a yansıyınca kopya yüzle birlikte döndürülür.
 * "Hareketi azalt" açıksa hiçbir şey yapmaz (geçiş anlık).
 */
export function installCardFlip(): () => void {
  if (prefersReducedMotion()) return () => {};
  const DUR = MOTION.flipMs;
  let snap: { card: HTMLElement; clone: HTMLElement; had: string; h: number; at: number } | null = null;
  let busy = false;

  const findCard = (): HTMLElement | null => {
    const probe = document.querySelector(".nb-dropzone, .selected-file-card");
    return (probe?.closest(".workspace-card") as HTMLElement | null) ?? null;
  };
  // Kartın "yüzü": yükleme alanı / dosya listesi / dosya kartı var mı? Kopyadaki (inert) parçalar sayılmaz.
  const live = (c: HTMLElement, q: string) => [...c.querySelectorAll(q)].some((e) => !e.closest("[inert]"));
  const face = (c: HTMLElement) => [".nb-dropzone", ".selected-files", ".selected-file-card"].map((q) => (live(c, q) ? 1 : 0)).join("");
  const hasFile = (c: HTMLElement) => live(c, ".selected-file-card, .selected-files");

  const take = () => {
    if (busy) return;
    const card = findCard();
    if (!card) return;
    const clone = card.cloneNode(true) as HTMLElement;
    clone.setAttribute("aria-hidden", "true");
    clone.setAttribute("inert", "");
    snap = { card, clone, had: face(card), h: card.getBoundingClientRect().height, at: performance.now() };
  };

  const onChange = (e: Event) => {
    const t = e.target as HTMLElement | null;
    if (t instanceof HTMLInputElement && t.type === "file") take();
  };
  const onDrop = () => take();
  const onClick = (e: MouseEvent) => {
    const card = findCard();
    if (card && hasFile(card) && card.contains(e.target as Node) && (e.target as HTMLElement).closest("button")) take();
  };

  const mo = new MutationObserver(() => {
    if (!snap || busy) return;
    if (performance.now() - snap.at > 2500) {
      snap = null;
      return;
    }
    const card = findCard();
    if (!card || card !== snap.card) return;
    const sig = face(card);
    if (sig === snap.had) return;
    const now = live(card, ".selected-file-card");
    const s = snap;
    snap = null;
    busy = true;
    // Yükleme: kart -180°→0° (eski yüz arkada, sağ kenar geriye gider). Silme: BİREBİR TERSİ 0°→-180° (aynı eksen, aynı süre, ters yön).
    const reverse = !now;
    const parent = card.parentElement as HTMLElement;
    const prevPersp = parent.style.perspective;
        const cs = getComputedStyle(card);
    s.clone.style.cssText += `;position:absolute;left:0;top:0;width:100%;height:${s.h}px;margin:0;overflow:hidden;pointer-events:none;backface-visibility:hidden;-webkit-backface-visibility:hidden;transform:${reverse ? "rotateY(0deg)" : "rotateY(180deg)"};z-index:5;background:${cs.backgroundColor === "rgba(0, 0, 0, 0)" ? "inherit" : cs.backgroundColor};border-radius:inherit`;
    card.querySelectorAll(":scope > *").forEach((c) => {
      // Dönüşümsüz (static) çocuklar arka yüz gizlemesine katılmaz; hafif Z kaydırma onları kendi düzlemine alır.
      (c as HTMLElement).style.backfaceVisibility = "hidden";
      (c as HTMLElement).style.transform = reverse ? "rotateY(180deg) translateZ(0.1px)" : "translateZ(0.1px)";
    });
    parent.style.perspective = "1800px";
    // Stil dosyasında "overflow-x: clip !important" var; o 3B bağlamı düzleştirir, dönüş boyunca !important ile ezilir.
    card.style.setProperty("overflow-x", "visible", "important");
    card.style.setProperty("overflow-y", "visible", "important");
    card.style.transformStyle = "preserve-3d";
    card.appendChild(s.clone);
    // Tek akıcı ease-in-out dönüş (duraksama yok). Yalnız transform çalışır: yükseklik/gölge animasyonu YOK (her karede düzen/boyama maliyeti).
    // Yükseklik anında yeni değerine geçer; eski yüz kendi boyunda (kopya) döner.
    // Kart cam efektli (backdrop-filter): 3B bağlamı düzleştirir, yeni yüz arkadan görünürdü. Dönüş boyunca kapatılır.
    const prevBf = card.style.backdropFilter;
    card.style.backdropFilter = "none";
    (card.style as CSSStyleDeclaration & { webkitBackdropFilter: string }).webkitBackdropFilter = "none";
    card.style.willChange = "transform";
    card.style.boxShadow = "0 40px 80px -28px rgba(99,102,241,0.55)";
    s.clone.classList.add("nb-flip-clone");
    s.clone.style.willChange = "transform";
    const ease = "cubic-bezier(0.45, 0, 0.55, 1)";
    const anim = card.animate(
      reverse ? [{ transform: "rotateY(0deg)" }, { transform: "rotateY(-180deg)" }] : [{ transform: "rotateY(-180deg)" }, { transform: "rotateY(0deg)" }],
      { duration: DUR, easing: ease, fill: "forwards" },
    );
    card.animate(
      [{ translate: "0 0", scale: "1" }, { translate: "0 -16px", scale: "1.02", offset: 0.5 }, { translate: "0 0", scale: "1" }],
      { duration: DUR, easing: ease },
    );
    let finished = false;
    // Kart yüksekliği dönen yüzle uyumlu: ilk yarıda eski yüzün boyunda kalır, kart yana bakarken (yarıda) yeni boya geçer.
    const newH = card.getBoundingClientRect().height;
    const hAnim = card.animate(
      [{ height: `${s.h}px` }, { height: `${s.h}px`, offset: 0.5 }, { height: `${newH}px`, offset: 0.5001 }, { height: `${newH}px` }],
      { duration: DUR, easing: "linear" },
    );
    void hAnim;
    const done = () => {
      if (finished) return;
      finished = true;
      s.clone.remove();
      card.style.transformStyle = "";
      card.style.willChange = "";
      card.style.backdropFilter = prevBf;
      (card.style as CSSStyleDeclaration & { webkitBackdropFilter: string }).webkitBackdropFilter = "";
      card.style.boxShadow = "";
      card.style.removeProperty("overflow-x");
      card.style.removeProperty("overflow-y");
      parent.style.perspective = prevPersp;
      card.querySelectorAll(":scope > *").forEach((c) => { (c as HTMLElement).style.backfaceVisibility = ""; (c as HTMLElement).style.transform = ""; });
      anim.cancel(); // dolgu (fill) tutuluyordu: stiller sıfırlanır sıfırlanmaz aynı anda bırakılır, ara kare yok
      busy = false;
    };
    anim.onfinish = done;
    anim.oncancel = done;
  });

  document.addEventListener("change", onChange, true);
  document.addEventListener("drop", onDrop, true);
  document.addEventListener("click", onClick, true);
  mo.observe(document.body, { childList: true, subtree: true });
  return () => {
    document.removeEventListener("change", onChange, true);
    document.removeEventListener("drop", onDrop, true);
    document.removeEventListener("click", onClick, true);
    mo.disconnect();
  };
}
