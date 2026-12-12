/**
 * Fotoğraf araçlarında çalışma sahnesi: dosya seçilince büyük önizleme solda, TEK ayar paneli sağda.
 * Aracın önizleme bölümü <PhotoPreview> ile sarılır; sahne açıkken kabuğun önizleme yuvasına taşınır,
 * dışında olduğu yerde çizilir (misafir sayfası, test ortamı).
 */
import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";

export const PhotoStageContext = createContext<HTMLElement | null>(null);

export function PhotoPreview({ children }: { children: ReactNode }) {
  const slot = useContext(PhotoStageContext);
  return slot ? createPortal(children, slot) : <>{children}</>;
}
