/** Bir çıktı (bir ya da birkaç dosya) hangi araçlara gidebilir. */
import { unzipSync } from "fflate";
import { NEXT } from "./next";
import { ANY, TOOL_IO, fileKind, toolAccepts } from "./toolIo";

const MIME: Record<string, string> = {
  pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif",
  bmp: "image/bmp", tif: "image/tiff", tiff: "image/tiff", svg: "image/svg+xml", avif: "image/avif", txt: "text/plain",
  md: "text/markdown", csv: "text/csv", epub: "application/epub+zip",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

Object.assign(MIME, {
  mp4: "video/mp4", mov: "video/quicktime", mkv: "video/x-matroska", webm: "video/webm",
  mp3: "audio/mpeg", wav: "audio/wav", m4a: "audio/mp4", m4r: "audio/mp4", ogg: "audio/ogg", flac: "audio/flac",
});

const MAX_ZIP_ENTRIES = 100;

/** ZIP çıktısını cihazda açar (bölme, resme çevirme, toplu fotoğraf). ZIP değilse dosyalar aynen döner. */
export async function expandOutputs(files: File[]): Promise<File[]> {
  const out: File[] = [];
  for (const f of files) {
    if (fileKind(f.name) !== "zip") {
      out.push(f);
      continue;
    }
    try {
      const entries = unzipSync(new Uint8Array(await f.arrayBuffer()));
      for (const [path, data] of Object.entries(entries)) {
        const name = path.split("/").pop() ?? "";
        if (!name || name.startsWith(".") || !data.length) continue;
        out.push(new File([data as Uint8Array<ArrayBuffer>], name, { type: MIME[fileKind(name)] ?? "application/octet-stream" }));
        if (out.length >= MAX_ZIP_ENTRIES) return out;
      }
    } catch {
      out.push(f);
    }
  }
  return out;
}

/**
 * `source` çıktısıyla yapılabilecek işler, öneri sırasıyla: yalnız `NEXT` tablosunda yazanlardan,
 * dosyayı gerçekten alabilenler. Birden çok dosyada yalnız toplu çalışan araçlar kalır.
 */
export function targetsFor(source: string, files: { name: string }[]): string[] {
  if (!files.length) return [];
  const many = files.length > 1;
  return (NEXT[source] ?? []).filter((slug) => {
    const io = TOOL_IO[slug];
    if (!io || slug === source || !io.in.length) return false;
    // "Her dosya" kabul eden araç (toplu ad değiştirme) yalnız toplu çıktıda anlamlıdır.
    if (io.in.includes(ANY) && !many) return false;
    if (many && !io.multi) return false;
    return files.every((f) => toolAccepts(slug, f.name));
  });
}
