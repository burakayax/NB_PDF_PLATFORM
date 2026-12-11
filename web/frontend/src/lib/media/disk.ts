/**
 * Büyük çıktılar belleğe yığılmaz: tarayıcının kendi disk alanına (OPFS) akıtılır.
 * Destek yoksa ya da yer yetmiyorsa null döner; çağıran belleğe yazar.
 */
const DIR = "media-out";
/** Eski çıktılar yeni işte silinir; zincirde elde tutulan dosya için pay bırakılır. */
const KEEP_MS = 2 * 60 * 60 * 1000;

export type DiskFile = {
  writable: FileSystemWritableFileStream;
  /** Yazma bittikten sonra diskteki dosyayı döndürür (belleğe kopyalamaz). */
  file: (mime: string) => Promise<Blob>;
};

export async function diskFile(expected: number): Promise<DiskFile | null> {
  try {
    const storage = navigator.storage;
    if (!storage?.getDirectory) return null;
    const room = await storage.estimate?.();
    if (room?.quota && room.quota - (room.usage ?? 0) < expected * 1.2) return null;
    const dir = await (await storage.getDirectory()).getDirectoryHandle(DIR, { create: true });
    const names: string[] = [];
    for await (const name of (dir as unknown as { keys(): AsyncIterable<string> }).keys()) names.push(name);
    for (const name of names) if (Date.now() - Number(name.split("-")[0]) > KEEP_MS) await dir.removeEntry(name).catch(() => {});
    const handle = await dir.getFileHandle(`${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, { create: true });
    const writable = await handle.createWritable();
    return {
      writable,
      file: async (mime) => {
        const f = await handle.getFile();
        return f.slice(0, f.size, mime);
      },
    };
  } catch {
    return null;
  }
}

/** Parçaları ZIP'e koyar; büyük arşiv diske akar, parçaların tümü bellekte birleşmez. */
export async function zipBlobs(entries: { name: string; blob: Blob }[]): Promise<Blob> {
  const { Zip, ZipPassThrough } = await import("fflate");
  const total = entries.reduce((s, e) => s + e.blob.size, 0);
  const disk = total >= 150 * 1024 * 1024 ? await diskFile(total) : null;
  const chunks: BlobPart[] = [];
  let writing: Promise<unknown> = Promise.resolve();
  let failed: unknown = null;
  const zip = new Zip((err, chunk) => {
    if (err) failed = err;
    else if (disk) writing = writing.then(() => disk.writable.write(chunk as Uint8Array<ArrayBuffer>));
    else chunks.push(chunk as Uint8Array<ArrayBuffer>);
  });
  for (const { name, blob } of entries) {
    const file = new ZipPassThrough(name);
    zip.add(file);
    const reader = blob.stream().getReader();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      file.push(value);
      await writing;
      if (failed) throw failed;
    }
    file.push(new Uint8Array(0), true);
  }
  zip.end();
  await writing;
  if (failed) throw failed;
  if (!disk) return new Blob(chunks, { type: "application/zip" });
  await disk.writable.close();
  return disk.file("application/zip");
}
