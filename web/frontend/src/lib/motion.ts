/**
 * HAREKET SABİTLERİ — site genelinde tek kaynak.
 * CSS tarafı karşılığı: styles/hareket.css içindeki --nb-* değişkenleri (aynı değerler).
 * Kural: yalnız transform/opacity animasyonu; "hareketi azalt" tercihinde kapanır.
 */
export const MOTION = {
  dur: { fast: 0.15, base: 0.3, slow: 0.55, celebrate: 1.1 },
  ease: {
    out: [0.22, 1, 0.36, 1] as const,
    inOut: [0.65, 0, 0.35, 1] as const,
    spring: [0.34, 1.56, 0.64, 1] as const,
  },
  spring: { soft: { type: "spring", stiffness: 220, damping: 24 } as const, snappy: { type: "spring", stiffness: 380, damping: 28 } as const },
  stagger: 0.07,
  /** Kart çevirme (PDF'den Word): toplam süre ms. Ters dönüş de aynı. Tek yerden ayarlanır. */
  flipMs: 1500,
} as const;

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
}
