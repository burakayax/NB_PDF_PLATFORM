/**
 * ORTAK DÜĞME SİSTEMİ (görünüm: styles/tool-ui.css).
 *
 * Türler:  primary (ekranda tek ana iş) · secondary (yardımcı iş) · ghost (geri planda) · danger (silme)
 * Boylar:  sm 34px · md 40px · lg 48px — köşe ve gölge her boyda aynı dilden.
 * Simge:   `icon` solda; yalnız simgeli düğme için IconButton (ad zorunlu).
 * Seçenek düğmesi ayrı: video/kit.tsx › Key (aynı CSS ailesi).
 */
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { Loader2 } from "lucide-react";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ReactNode;
  iconAfter?: ReactNode;
  loading?: boolean;
};

export function Button({ variant = "secondary", size = "md", icon, iconAfter, loading, className = "", type = "button", children, disabled, ...rest }: Props) {
  return (
    <button type={type} className={`nbtn nbtn--${variant} nbtn--${size} ${className}`} disabled={disabled || loading} data-loading={loading || undefined} {...rest}>
      {loading ? <span className="nbtn__icon" aria-hidden><Loader2 className="animate-spin" /></span> : icon ? <span className="nbtn__icon" aria-hidden>{icon}</span> : null}
      {children != null ? <span>{children}</span> : null}
      {iconAfter ? <span className="nbtn__icon" aria-hidden>{iconAfter}</span> : null}
    </button>
  );
}

export function IconButton({
  label, variant = "ghost", size = "sm", className = "", children, ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; variant?: ButtonVariant; size?: ButtonSize }) {
  return (
    <button type="button" className={`nbtn nbtn--icon nbtn--${variant} nbtn--${size} ${className}`} aria-label={label} title={label} {...rest}>
      {children}
    </button>
  );
}
