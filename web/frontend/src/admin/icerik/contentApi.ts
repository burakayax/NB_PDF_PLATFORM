import { adminRequest } from "../../api/admin";

export type CmsVersion = {
  id: string;
  createdAt: string;
  userEmail: string;
  /** O kaydetme işleminden ÖNCEKİ hali. */
  content: Record<string, unknown>;
};

export type MediaMeta = { alt?: string; label?: string };

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) {
    throw new Error(await res.text());
  }
  return (await res.json()) as T;
}

export async function fetchCmsVersions(accessToken: string, limit = 20): Promise<CmsVersion[]> {
  const r = await adminRequest(accessToken, `/cms/versions?limit=${limit}`);
  return (await json<{ items: CmsVersion[] }>(r)).items;
}

export async function fetchMediaMeta(accessToken: string): Promise<Record<string, MediaMeta>> {
  const r = await adminRequest(accessToken, "/media/meta");
  return (await json<{ items: Record<string, MediaMeta> }>(r)).items;
}

export async function saveMediaMeta(accessToken: string, id: string, meta: MediaMeta): Promise<MediaMeta> {
  const r = await adminRequest(accessToken, `/media/${encodeURIComponent(id)}/meta`, {
    method: "PUT",
    body: JSON.stringify(meta),
  });
  return (await json<{ meta: MediaMeta }>(r)).meta;
}
