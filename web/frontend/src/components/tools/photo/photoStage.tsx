/**
 * Fotoğraf araçlarında çalışma sahnesi: dosya seçilince büyük önizleme solda, TEK ayar paneli sağda.
 * Aracın önizleme bölümü <PhotoPreview> ile sarılır; sahne açıkken kabuğun önizleme yuvasına taşınır,
 * dışında olduğu yerde çizilir (misafir sayfası, test ortamı).
 */
import { createContext, useContext, useState, type ReactNode } from "react";
import { useToolStage } from "../../ui/toolStage";
import { createPortal } from "react-dom";

export const PhotoStageContext = createContext<HTMLElement | null>(null);

export function PhotoPreview({ children }: { children: ReactNode }) {
  const slot = useContext(PhotoStageContext);
  return slot ? createPortal(children, slot) : <>{children}</>;
}

/**
 * Fotoğraf aracı sahnesi iskeleti (PhotoToolShell kullanmayan araçlar için): dosya çubuğu,
 * solda önizleme yuvası, sağda tek ayar paneli. `staged` kapalıyken yalnız `upload` çizilir.
 */
export function PhotoStageLayout({
  staged, upload, bar, children,
}: { staged: boolean; upload: ReactNode; bar: ReactNode; children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  const ref = useToolStage<HTMLDivElement>(staged);
  if (!staged) {
    return (
      <div className="photo-skin">
        <div className="tool-form">{upload}</div>
      </div>
    );
  }
  return (
    <PhotoStageContext.Provider value={slot}>
      <div className="photo-skin nbs nbp" ref={ref}>
        {bar}
        <div className="nbp-split">
          <div className="nbp-preview" ref={setSlot} />
          <div className="nbp-panel tool-form">{children}</div>
        </div>
      </div>
    </PhotoStageContext.Provider>
  );
}
