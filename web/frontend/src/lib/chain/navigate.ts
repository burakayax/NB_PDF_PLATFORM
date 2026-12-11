/** Araçlar arası geçiş: App gezinmeyi bağlar, zincir ekranları buradan çağırır. */
import { toolSlugToTr } from "../../seo/enSlugs.mjs";
import { saveCvPhotoHandoff, blobToDataUrl } from "../cvPhotoHandoff";
import { deliverWhenReady, cancelDelivery } from "./deliver";
import { fileKind } from "./toolIo";
import { markSent } from "./store";

export type ChainHost = {
  /** Araca git. `false` = gidilmedi (ör. kilitli araç, yükseltme penceresi açıldı). */
  open: (slug: string) => boolean;
  /** Bu ziyaretçi aracı kullanmak için üye olmalı mı. */
  needsAccount: (slug: string) => boolean;
  locked: (slug: string) => boolean;
};

let host: ChainHost | null = null;
export const registerChainHost = (h: ChainHost) => void (host = h);
export const chainHost = () => host;

export function normalizeToolSlug(raw: string): string {
  const s = toolSlugToTr(raw);
  return s === "merge-pdf" ? "merge" : s === "split-pdf" ? "split" : s;
}

export function slugFromPath(pathname: string = window.location.pathname): string {
  const m = /^(?:\/en)?\/(?:tools\/([^/]+)|(workspace))\/?$/.exec(pathname);
  if (!m) return "";
  return m[2] ? "split" : normalizeToolSlug(m[1]!);
}

/** Dosyaları hedef araca götürür; araç açılınca yükleme alanına bırakılır. */
export async function sendToTool(slug: string, files: File[], fromStep: number): Promise<boolean> {
  if (!host) return false;
  cancelDelivery();
  // CV Oluştur'da fotoğraf, dosya alanı değil CV fotoğrafı olarak taşınır (mevcut yol).
  const cvPhoto =
    slug === "cv-olustur" && files[0] && fileKind(files[0].name) !== "pdf" ? await blobToDataUrl(files[0]) : null;
  if (cvPhoto) saveCvPhotoHandoff(cvPhoto, slugFromPath());
  markSent(slug, files, fromStep);
  if (!host.open(slug)) return false;
  if (!cvPhoto) deliverWhenReady(slug, files);
  return true;
}

/** Dosyasız açış (hazır akışın ilk adımı). */
export function openTool(slug: string): boolean {
  cancelDelivery();
  return host?.open(slug) ?? false;
}
