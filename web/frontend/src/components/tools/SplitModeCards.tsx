import { Check } from "lucide-react";

export type GuestSplitMode = "single" | "separate";
export type SplitModeKind = GuestSplitMode | "outline";

/** Küçük sayfa çizimi: kipin ne yaptığı yazıyı okumadan anlaşılsın. */
function Sheet({ x, y, w = 11, h = 15 }: { x: number; y: number; w?: number; h?: number }) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx="2" fill="white" />
      <path d={`M${x + 2.5} ${y + 4.5}h${w - 5}M${x + 2.5} ${y + 7.5}h${w - 5}`} stroke="#94a3b8" strokeWidth="1.2" strokeLinecap="round" />
    </g>
  );
}

function ModeArt({ kip }: { kip: SplitModeKind }) {
  return (
    <svg viewBox="0 0 44 32" className="h-9 w-12" aria-hidden="true">
      {kip === "single" && (
        <>
          <rect x="11" y="3" width="17" height="22" rx="2.5" fill="white" opacity="0.45" />
          <Sheet x={15} y={6} w={17} h={22} />
          <path d="M19 19h9M19 22.5h6" stroke="#94a3b8" strokeWidth="1.2" strokeLinecap="round" />
        </>
      )}
      {kip === "separate" && (
        <>
          <Sheet x={2} y={9} />
          <Sheet x={16.5} y={5} />
          <Sheet x={31} y={9} />
        </>
      )}
      {kip === "outline" && (
        <>
          <Sheet x={11} y={3} w={22} h={27} />
          <path d="M25 2h6v14l-3-3-3 3z" fill="#0f172a" />
        </>
      )}
    </svg>
  );
}

const KIPLER: { id: SplitModeKind; renk: string; tr: [string, string]; en: [string, string] }[] = [
  {
    id: "single",
    renk: "from-blue-500 to-indigo-600",
    tr: ["Tek PDF", "Seçtiğiniz sayfalar tek dosya olur"],
    en: ["Single PDF", "Selected pages become one file"],
  },
  {
    id: "separate",
    renk: "from-fuchsia-500 to-purple-600",
    tr: ["Ayrı dosyalar", "Her sayfa ayrı PDF, tek ZIP"],
    en: ["Separate files", "One PDF per page, in a ZIP"],
  },
  {
    id: "outline",
    renk: "from-emerald-500 to-teal-600",
    tr: ["Yer imine göre", "Her yer imi ayrı dosya olur, adını başlıktan alır"],
    en: ["By bookmarks", "One file per bookmark, named after its title"],
  },
];

export function SplitModeCards<T extends string = GuestSplitMode>({
  value,
  onChange,
  language,
  withOutline = false,
}: {
  value: T;
  onChange: (kip: T) => void;
  language: "tr" | "en";
  /** «Yer imine göre» yalnız üye çalışma alanında vardır (sunucuda işlenir). */
  withOutline?: boolean;
}) {
  const kipler = KIPLER.filter((k) => withOutline || k.id !== "outline");
  return (
    <div>
      <div className="grid grid-cols-[repeat(2,120px)] justify-center gap-3">
        {kipler.map((k) => {
          const secili = value === k.id;
          return (
            <button
              key={k.id}
              type="button"
              onClick={() => onChange(k.id as T)}
              aria-pressed={secili}
              className={`flex aspect-square min-w-0 flex-col items-center justify-center gap-2 rounded-xl border-2 p-1 text-center transition active:translate-y-[2px] active:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${
                secili
                  ? "border-cyan-300 bg-cyan-500/15 shadow-[0_3px_0_0_rgba(34,211,238,0.55)]"
                  : "border-white/15 bg-white/[0.04] shadow-[0_3px_0_0_rgba(148,163,184,0.25)] hover:border-white/35 hover:bg-white/[0.08]"
              }`}
            >
              <span className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br ${k.renk}`}>
                <ModeArt kip={k.id} />
              </span>
              <span className="text-[13px] font-bold leading-tight text-white">{(language === "tr" ? k.tr : k.en)[0]}</span>
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-center text-[12px] leading-snug text-slate-400">
        {KIPLER.filter((k) => k.id === value).map((k) => (language === "tr" ? k.tr : k.en)[1])}
      </p>
    </div>
  );
}
