/**
 * FOTOĞRAF ARAÇLARI ARASI DEVAM — işi biten fotoğraf, yeniden yüklenmeden sıradaki araca gider.
 *
 * Dosya yalnız bellekte durur (sunucuya ya da diske yazılmaz), hedef araç açılınca bir kez
 * alınır; hedef açılmazsa 60 saniye sonra geçersizdir.
 */

export const OPEN_PHOTO_TOOL_EVENT = "nb:open-photo-tool";

const TTL_MS = 60_000;
let pending: { slug: string; files: File[]; at: number } | null = null;

export function setPhotoHandoff(slug: string, files: File[]): void {
  pending = { slug, files, at: Date.now() };
}

export function takePhotoHandoff(slug: string, now = Date.now()): File[] | null {
  if (!pending || pending.slug !== slug) return null;
  const { files, at } = pending;
  pending = null;
  return now - at > TTL_MS ? null : files;
}
