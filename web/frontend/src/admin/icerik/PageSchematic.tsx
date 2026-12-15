/** Küçük sayfa şeması: sitenin hangi şeridinde göründüğünü gösterir (vurgulu şerit = bu bölüm). */
const BANDS: Array<{ id: string; h: number; label: string }> = [
  { id: "navbar", h: 7, label: "Üst menü" },
  { id: "hero", h: 22, label: "Açılış" },
  { id: "features", h: 14, label: "Kartlar" },
  { id: "faq", h: 12, label: "Sorular" },
  { id: "finalCta", h: 8, label: "Çağrı" },
  { id: "footer", h: 9, label: "Alt bilgi" },
];

export function PageSchematic({ active }: { active: string }) {
  if (active === "workspace") {
    return (
      <svg viewBox="0 0 56 72" className="h-[72px] w-[56px] shrink-0" role="img" aria-label="Giriş yapanların çalışma alanı: üst çubuğun altındaki şerit ve araç kartları">
        <rect x="1" y="1" width="54" height="70" rx="5" fill="var(--pv-yuzey2)" stroke="var(--pv-cizgi)" />
        <rect x="4" y="4" width="48" height="6" rx="2" fill="var(--pv-cizgi)" />
        <rect x="4" y="13" width="48" height="8" rx="2" fill="var(--pv-ana)" />
        {[0, 1, 2, 3].map((i) => (
          <rect key={i} x={4 + (i % 2) * 25} y={25 + Math.floor(i / 2) * 20} width="23" height="17" rx="2" fill="var(--pv-cizgi)" />
        ))}
      </svg>
    );
  }
  const tops: number[] = [];
  BANDS.reduce((acc, b) => {
    tops.push(acc);
    return acc + b.h * 0.9 + 1.5;
  }, 4);
  return (
    <svg viewBox="0 0 56 72" className="h-[72px] w-[56px] shrink-0" role="img" aria-label={`Sayfa şeması: ${BANDS.find((b) => b.id === active)?.label ?? ""} şeridi vurgulu`}>
      <rect x="1" y="1" width="54" height="70" rx="5" fill="var(--pv-yuzey2)" stroke="var(--pv-cizgi)" />
      {BANDS.map((b, i) => {
        const top = tops[i];
        return <rect key={b.id} x="4" y={top} width="48" height={b.h * 0.9} rx="2" fill={b.id === active ? "var(--pv-ana)" : "var(--pv-cizgi)"} />;
      })}
    </svg>
  );
}
