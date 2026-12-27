/**
 * Web Share API helpers for handing a generated file to the OS share sheet
 * (WhatsApp, e-mail, AirDrop, …). File sharing (`navigator.share({ files })`)
 * works on Android/iOS and recent Chromium desktop; older browsers and Firefox
 * do not support it — callers must handle the "unsupported" outcome.
 *
 * We deliberately share ONLY the file (no `text`/`url`): WhatsApp & co. surface
 * Web Share text as a SEPARATE, deletable message — which looks like spam and
 * loses the branding the moment the user removes it. Branding instead lives
 * inside the PDF (metadata for everyone, a visible footer on free-plan output),
 * so it travels with the file permanently.
 */

/**
 * Coarse capability hint: the browser exposes the Web Share API at all. Used to
 * decide whether to even offer a "Paylaş" affordance (Firefox / old desktops
 * lack it entirely). Per-file feasibility is still re-checked via `canShareFile`.
 */
export function isShareApiAvailable(): boolean {
  return (
    typeof navigator !== "undefined" &&
    typeof navigator.canShare === "function" &&
    typeof navigator.share === "function"
  );
}

/**
 * File types Chromium actually lets through `navigator.share` (desktop + Android).
 * `navigator.canShare` does NOT check the type: for a Word/Excel/ZIP file it says
 * "yes" and the share then fails with NotAllowedError, so the button looks dead.
 * Source: chromium third_party/blink/renderer/modules/webshare/FILE_TYPES.md
 */
const CHROMIUM_SHARE_EXTENSIONS = new Set(
  (
    "avif bmp css csv ehtml flac gif htm html ico jfif jpeg jpg m4a m4v mp3 mp4 mpeg mpg oga ogg " +
    "ogm ogv opus pdf pjp pjpeg png shtm shtml svg svgz text tif tiff txt wav weba webm webp xbm"
  ).split(" "),
);
const CHROMIUM_SHARE_MIME_TYPES = new Set([
  "application/pdf",
  "audio/flac",
  "audio/mp3",
  "audio/mpeg",
  "audio/ogg",
  "audio/wav",
  "audio/webm",
  "audio/x-m4a",
  "image/avif",
  "image/bmp",
  "image/gif",
  "image/jpeg",
  "image/png",
  "image/svg+xml",
  "image/tiff",
  "image/webp",
  "image/x-icon",
  "image/x-ms-bmp",
  "image/x-xbitmap",
  "text/comma-separated-values",
  "text/css",
  "text/csv",
  "text/html",
  "text/plain",
  "video/mp4",
  "video/mpeg",
  "video/ogg",
  "video/webm",
]);

/** Chrome, Edge, Opera, Samsung Internet… Every iOS browser is WebKit ("CriOS", "EdgiOS") and is not matched. */
function isChromium(): boolean {
  return /\b(?:Chrome|Chromium)\/\d/.test(navigator.userAgent);
}

/** Name-only check for when the file's bytes are not fetched yet. */
export function canShareFilename(filename: string): boolean {
  if (!isShareApiAvailable()) return false;
  if (!isChromium()) return true;
  const ext = /\.([a-z0-9]+)$/i.exec(filename.trim())?.[1]?.toLowerCase() ?? "";
  return CHROMIUM_SHARE_EXTENSIONS.has(ext);
}

/** True when the current browser can share this specific file via the OS sheet. */
export function canShareFile(file: File): boolean {
  try {
    if (!canShareFilename(file.name)) return false;
    if (isChromium() && !CHROMIUM_SHARE_MIME_TYPES.has(file.type)) return false;
    return navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

export type ShareFileOutcome = "shared" | "cancelled" | "unsupported" | "error";

/**
 * Opens the OS share sheet with ONLY the file (no separate text message).
 * Returns:
 *   - `shared`      → user completed a share
 *   - `cancelled`   → user dismissed the sheet
 *   - `unsupported` → browser can't share files (caller should fall back)
 *   - `error`       → unexpected failure
 */
export async function shareFileWithPromo(
  file: File,
  title?: string,
): Promise<ShareFileOutcome> {
  if (!canShareFile(file)) {
    return "unsupported";
  }
  try {
    await navigator.share({
      files: [file],
      title: title?.trim() || file.name,
    });
    return "shared";
  } catch (e: unknown) {
    const name =
      e && typeof e === "object" && "name" in e
        ? String((e as { name: unknown }).name)
        : "";
    return name === "AbortError" ? "cancelled" : "error";
  }
}
