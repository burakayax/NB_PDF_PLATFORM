/**
 * SEÇİM DÜĞME GRUBU — önizlemeyi etkileyen (ve panelde yeri olan) ayarlar pencere açmadan,
 * doğrudan burada durur ve anında yansır.
 *
 *  layout="list"    : alt alta, açıklamalı (ör. sıkıştırma hedefi)
 *  layout="segment" : yan yana kısa seçenekler (ör. al / çıkar)
 */
import { useId, type ReactNode } from "react";
import { Check } from "lucide-react";

export type Choice<T> = { id: T; text: string; hint?: string; icon?: ReactNode };

export function ChoiceGroup<T extends string | number>({
  label, value, options, onChange, layout = "list", disabled,
}: {
  label: string; value: T; options: Choice<T>[]; onChange: (v: T) => void; layout?: "list" | "segment"; disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="nbs-group">
      <p id={id} className="nbs-group__label">{label}</p>
      <div role="radiogroup" aria-labelledby={id} className={`nbs-choices nbs-choices--${layout}`}>
        {options.map((o) => (
          <button
            key={String(o.id)}
            type="button"
            role="radio"
            aria-checked={o.id === value}
            data-opt={String(o.id)}
            disabled={disabled}
            className="nbtn nbs-choice"
            onClick={() => onChange(o.id)}
          >
            {o.icon ? <span className="nbs-choice__icon" aria-hidden>{o.icon}</span> : null}
            <span className="nbs-choice__text">
              <span>{o.text}</span>
              {o.hint ? <small>{o.hint}</small> : null}
            </span>
            {layout === "list" ? <span className="nbs-choice__tick" aria-hidden>{o.id === value ? <Check /> : null}</span> : null}
          </button>
        ))}
      </div>
    </div>
  );
}
