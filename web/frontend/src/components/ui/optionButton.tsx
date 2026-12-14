/**
 * SEÇENEK DÜĞMESİ — küçük pencere açan tek düğme biçimi (yalnız önizlemeyi ETKİLEMEYEN seçimler;
 * görüntüyü değiştiren ayarlar pencereye konmaz, ChoiceGroup / sürgü ile panelde durur).
 *
 * Solda seçileni anlatan simge ya da küçük resim, ortada ad + seçili değer, sağda dolu ok.
 * Kimlik turundaki OptionCard ile aynı alanlar (visual/title/summary): birleştirmede o da bunu çizmeli,
 * ikinci bir düğme dili olmasın.
 */
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { ChevronRight } from "lucide-react";

export function OptionButton({
  visual, title, summary, className = "", ...rest
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "title"> & { visual: ReactNode; title: string; summary?: ReactNode }) {
  return (
    <button type="button" aria-haspopup="dialog" className={`nbtn nbs-option ${className}`} {...rest}>
      <span className="nbs-option__visual" aria-hidden>{visual}</span>
      <span className="nbs-option__text">
        <small>{title}</small>
        {summary != null && summary !== "" ? <span>{summary}</span> : null}
      </span>
      <span className="nbs-option__arrow" aria-hidden><ChevronRight strokeWidth={3} /></span>
    </button>
  );
}
