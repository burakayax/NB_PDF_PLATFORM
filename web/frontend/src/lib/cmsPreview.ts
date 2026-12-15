/** Query flag: landing/runtime reads draft CMS from sessionStorage (admin live preview iframe). */
export const CMS_PREVIEW_QUERY = "nbCmsPreview";

/** sessionStorage key for unsaved CMS JSON (same-origin iframe shares top sessionStorage). */
export const CMS_PREVIEW_SESSION_KEY = "nb.cms.preview.v1";

export function isCmsPreviewActive(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    return new URLSearchParams(window.location.search).get(CMS_PREVIEW_QUERY) === "1";
  } catch {
    return false;
  }
}

export function readCmsPreviewDraft(): Record<string, unknown> | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const raw = sessionStorage.getItem(CMS_PREVIEW_SESSION_KEY);
    if (!raw?.trim()) {
      return null;
    }
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function writeCmsPreviewDraft(cms: Record<string, unknown>): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    sessionStorage.setItem(CMS_PREVIEW_SESSION_KEY, JSON.stringify(cms));
  } catch {
    /* quota / private mode */
  }
}

/** postMessage type: admin iframe asks landing preview to scroll + highlight a section. */
export const ADMIN_PREVIEW_HIGHLIGHT = "nb-admin-preview-highlight";

export function postAdminPreviewHighlight(target: Window | null | undefined, section: string): void {
  if (!target || typeof section !== "string" || !section.trim()) {
    return;
  }
  try {
    if (typeof window === "undefined") {
      return;
    }
    target.postMessage({ type: ADMIN_PREVIEW_HIGHLIGHT, section: section.trim() }, window.location.origin);
  } catch {
    /* ignore */
  }
}

/** postMessage type: yönetim paneli, kaydedilmemiş taslağı önizleme penceresine anında gönderir (yeniden yükleme yok). */
export const ADMIN_PREVIEW_DRAFT = "nb-admin-preview-draft";

export function postAdminPreviewDraft(target: Window | null | undefined, cms: Record<string, unknown>): void {
  if (!target || typeof window === "undefined") {
    return;
  }
  try {
    target.postMessage({ type: ADMIN_PREVIEW_DRAFT, cms }, window.location.origin);
  } catch {
    /* ignore */
  }
}

/**
 * Önizleme penceresinde (?nbCmsPreview=1) çalışır: panelden gelen taslağı alır, vurgulanacak bölüme kaydırır.
 * Sıradan ziyaretçide hiçbir şey dinlemez. Dönen işlev dinleyiciyi kaldırır.
 */
export function listenForAdminPreview(onDraft: (cms: Record<string, unknown>) => void): () => void {
  if (typeof window === "undefined" || !isCmsPreviewActive()) {
    return () => {};
  }
  let clearTimer: number | undefined;
  const handler = (e: MessageEvent) => {
    if (e.origin !== window.location.origin || !e.data || typeof e.data !== "object") {
      return;
    }
    const d = e.data as { type?: unknown; cms?: unknown; section?: unknown };
    if (d.type === ADMIN_PREVIEW_DRAFT && d.cms && typeof d.cms === "object" && !Array.isArray(d.cms)) {
      onDraft(d.cms as Record<string, unknown>);
    } else if (d.type === ADMIN_PREVIEW_HIGHLIGHT && typeof d.section === "string") {
      const el = document.querySelector<HTMLElement>(`[data-cms-section="${CSS.escape(d.section)}"]`);
      if (!el) {
        return;
      }
      el.scrollIntoView({ behavior: "smooth", block: "start" });
      document.querySelectorAll<HTMLElement>("[data-cms-active]").forEach((n) => {
        n.style.outline = "";
        n.removeAttribute("data-cms-active");
      });
      el.setAttribute("data-cms-active", "1");
      el.style.outline = "2px dashed #f4bc50";
      el.style.outlineOffset = "-4px";
      window.clearTimeout(clearTimer);
      clearTimer = window.setTimeout(() => {
        el.style.outline = "";
        el.removeAttribute("data-cms-active");
      }, 2500);
    }
  };
  window.addEventListener("message", handler);
  return () => {
    window.removeEventListener("message", handler);
    window.clearTimeout(clearTimer);
  };
}
