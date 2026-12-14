import { useState, type ReactNode } from "react";
import { Settings2 } from "lucide-react";
import { OptionCard } from "./OptionCard";

/**
 * İsteğe bağlı ayar grubu: kabarık bir düğme (başlık + seçili değerlerin özeti), basınca içerik küçük pencerede açılır.
 * Aşağı açılan bölüm yerine kullanılır; sayfada hiçbir şey yerinden oynamaz.
 */
export function PopupSection({ title, summary, icon, children, className = "" }: {
  title: string;
  summary?: string;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const tr = typeof document === "undefined" || !document.documentElement.lang.startsWith("en");
  return (
    <div className={`field ${className}`}>
      <OptionCard
        visual={icon ?? <Settings2 className="h-7 w-7" />}
        title={title}
        summary={summary ?? (tr ? "Ayarla" : "Set")}
        open={open}
        onToggle={() => setOpen(true)}
        onClose={() => setOpen(false)}
        closeLabel={tr ? "Kapat" : "Close"}
      >
        <div className="flex flex-col gap-4">{children}</div>
        <button type="button" onClick={() => setOpen(false)} className="ph-btn ph-btn--on justify-center">{tr ? "Tamam" : "Done"}</button>
      </OptionCard>
    </div>
  );
}
