/**
 * ÇALIŞMA SAHNESİ — dosya seçildikten sonraki araç ekranının ortak parçaları.
 *
 * Kural: dosya seçilince büyük yükleme alanı kalkar; denetimler VE ana düğme kaydırmadan görünür.
 *  - useToolStage(active): sayfa başlığını küçültür (data-tool-hero) ve sahneyi görünüme alır.
 *  - FilePickButton: "Dosya ekle / Değiştir" düğmesi (büyük kesik çizgili kutunun yerine).
 *  - fileDrop(): sahnenin tamamı sürükle-bırak hedefi kalır.
 */
import { createContext, useContext, useEffect, useRef, type DragEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Button, type ButtonSize, type ButtonVariant } from "./button";

/** Sahne açıkken: ayar panelinin yuvası. Sahne dışında null. */
export const StageContext = createContext<{ panel: HTMLElement | null } | null>(null);

/** İçindeki ayarlar önizlemenin yanındaki TEK panele gider; sahne dışında olduğu yerde çizilir. */
export function InPanel({ children }: { children: ReactNode }) {
  const stage = useContext(StageContext);
  if (!stage) return <>{children}</>;
  return stage.panel ? createPortal(children, stage.panel) : null;
}

export function useToolStage<T extends HTMLElement = HTMLDivElement>(active: boolean) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!active) return;
    const body = document.body;
    body.dataset.toolStage = String(Number(body.dataset.toolStage ?? 0) + 1);
    const frame = requestAnimationFrame(() => {
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      if (r.top < 0 || r.bottom > window.innerHeight) el.scrollIntoView({ block: "start", behavior: "auto" });
    });
    return () => {
      cancelAnimationFrame(frame);
      const n = Number(body.dataset.toolStage ?? 1) - 1;
      if (n > 0) body.dataset.toolStage = String(n);
      else delete body.dataset.toolStage;
    };
  }, [active]);
  return ref;
}

export function fileDrop(onFiles: (files: File[]) => void, disabled?: boolean) {
  return {
    onDragOver: (e: DragEvent) => {
      if (!disabled && e.dataTransfer.types.includes("Files")) e.preventDefault();
    },
    onDrop: (e: DragEvent) => {
      if (disabled || !e.dataTransfer.files.length) return;
      e.preventDefault();
      onFiles(Array.from(e.dataTransfer.files));
    },
  };
}

export function FilePickButton({
  accept, multiple, onFiles, icon, children, disabled, variant = "secondary", size = "sm",
}: {
  accept: string; multiple?: boolean; onFiles: (files: File[]) => void; icon?: ReactNode; children: ReactNode;
  disabled?: boolean; variant?: ButtonVariant; size?: ButtonSize;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept={accept}
        multiple={multiple}
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) onFiles(files);
        }}
      />
      <Button variant={variant} size={size} icon={icon} disabled={disabled} onClick={() => input.current?.click()}>
        {children}
      </Button>
    </>
  );
}
