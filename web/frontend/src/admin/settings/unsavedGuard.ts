import { useEffect } from "react";

/**
 * Kaydedilmemiş değişiklik bekçisi.
 * Bir ayar ekranı "değiştirdim ama kaydetmedim" durumundayken buraya haber verir; panelde başka
 * sekmeye geçilirken ya da tarayıcı sekmesi kapatılırken Patron'a sorulur.
 */
const dirtyKeys = new Set<string>();

export function hasUnsavedChanges(): boolean {
  return dirtyKeys.size > 0;
}

export const UNSAVED_MESSAGE =
  "Kaydedilmemiş değişiklikleriniz var. Bu sayfadan ayrılırsanız kaybolacak. Yine de ayrılmak istiyor musunuz?";

/** Sekme değiştirmeden önce çağrılır; true = devam edilebilir. */
export function confirmLeaveIfUnsaved(): boolean {
  if (!hasUnsavedChanges()) return true;
  if (typeof window === "undefined") return true;
  const ok = window.confirm(UNSAVED_MESSAGE);
  if (ok) dirtyKeys.clear();
  return ok;
}

export function useUnsavedGuard(key: string, dirty: boolean): void {
  useEffect(() => {
    if (dirty) dirtyKeys.add(key);
    else dirtyKeys.delete(key);
    return () => {
      dirtyKeys.delete(key);
    };
  }, [key, dirty]);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);
}

/** Test yardımcısı. */
export function resetUnsavedGuard(): void {
  dirtyKeys.clear();
}
