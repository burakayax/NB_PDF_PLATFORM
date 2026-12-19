/**
 * Araç sayfasının açıklaması. Telefonda iki satır gösterilir ki yükleme alanı ilk ekranda kalsın;
 * metnin tamamı sayfada durur (arama motorları görür), «Devamını oku» ile açılır.
 */
import { useState } from "react";

export function ToolIntro({ text, tr }: { text: string; tr: boolean }) {
  const [open, setOpen] = useState(false);
  const long = text.length > 90;
  return (
    <div className="nbs-hide mx-auto mt-3 max-w-xl sm:mt-4">
      <p className={`text-[15px] leading-relaxed text-slate-400 ${long && !open ? "max-sm:line-clamp-2" : ""}`}>{text}</p>
      {long ? (
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="mt-1 min-h-8 text-[13px] font-semibold text-cyan-300 sm:hidden">
          {open ? (tr ? "Kısalt" : "Show less") : tr ? "Devamını oku" : "Read more"}
        </button>
      ) : null}
    </div>
  );
}
