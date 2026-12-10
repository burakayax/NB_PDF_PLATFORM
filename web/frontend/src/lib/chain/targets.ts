/** Bir çıktı (bir ya da birkaç dosya) hangi araçlara gidebilir ve hangi sırayla önerilir. */
import { unzipSync } from "fflate";
import { CHAIN_SUGGESTIONS } from "../toolChaining";
import { PHOTO_NEXT } from "../photoNext";
import type { FeatureKey } from "../../api/subscription";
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

/** Video ve ses araçlarında araca özgü öneri sırası. */
const MEDIA_NEXT: Record<string, string[]> = {
  "video-sikistirma": ["videodan-ses-cikarma", "video-kesme", "video-boyutlandirma", "video-bilgisi"],
  "video-kesme": ["video-sikistirma", "videodan-ses-cikarma", "videoya-yazi-ekleme", "videodan-gif-yapma"],
  "videodan-ses-cikarma": ["ses-kesme", "gurultu-azaltma", "ses-sikistirma", "zil-sesi-yapma"],
  "videodan-gif-yapma": ["gif-mp4-cevirme"],
  "videodan-fotograf-alma": ["fotograftan-video-yapma", "gorsel-sikistir", "fotograf-kirpma", "resme-yazi-ekleme"],
  "ekran-kaydi": ["video-kesme", "video-sikistirma", "videodan-gif-yapma", "video-kirpma"],
  "kamera-kaydi": ["video-kesme", "video-sikistirma", "videoya-yazi-ekleme", "videoya-muzik-ekleme"],
  "ses-kaydi": ["ses-kesme", "gurultu-azaltma", "sessizlik-silme", "ses-degistirici"],
  "ses-kesme": ["ses-sikistirma", "ses-yukseltme", "zil-sesi-yapma", "sesten-video-yapma"],
  "gurultu-azaltma": ["sessizlik-silme", "ses-yukseltme", "ses-kesme", "video-sikistirma"],
  "videoya-altyazi-ekleme": ["video-sikistirma", "video-boyutlandirma", "video-kesme"],
};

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

const FIRST_BY_KIND: Record<string, string[]> = {
  video: ["video-sikistirma", "video-kesme", "videodan-ses-cikarma", "video-boyutlandirma", "videoya-yazi-ekleme", "videoya-muzik-ekleme", "videoya-altyazi-ekleme", "videodan-gif-yapma"],
  audio: ["ses-kesme", "ses-sikistirma", "ses-donusturucu", "gurultu-azaltma", "sessizlik-silme", "ses-yukseltme", "ses-birlestirme", "zil-sesi-yapma"],
  pdf: ["compress", "merge", "pdf-imzala", "organize-pdf", "pdf-to-image", "pdf-to-word", "e-basvuru-uyumluluk", "encrypt"],
  image: ["image-to-pdf", "gorsel-sikistir", "gorsel-boyutlandir", "fotograf-kirpma", "basvuru-fotografi-hazirla", "online-fotograf-duzenleme", "resim-donusturucu", "resimden-yaziya-cevir"],
  docx: ["word-to-pdf", "word-to-udf"],
  xlsx: ["excel-to-pdf"],
  pptx: ["ppt-to-pdf"],
  udf: ["udf-to-pdf", "udf-to-word", "udf-viewer"],
};

const groupOf = (name: string) => {
  const k = fileKind(name);
  if (TOOL_IO["video-kesme"]!.in.includes(k)) return "video";
  if (TOOL_IO["ses-kesme"]!.in.includes(k)) return "audio";
  return TOOL_IO["gorsel-boyutlandir"]!.in.includes(k) || ["gif", "bmp", "heic", "tif", "tiff"].includes(k) ? "image" : k;
};

/**
 * Uygun TÜM hedefler, öneri sırasıyla. `exclude`: çıktıyı üreten araç.
 * Birden çok dosyada yalnız toplu çalışan araçlar listelenir.
 */
export function targetsFor(source: string, files: { name: string }[], exclude: string = source): string[] {
  if (!files.length) return [];
  const many = files.length > 1;
  const fits = (slug: string) => {
    const io = TOOL_IO[slug];
    if (!io || slug === exclude || !io.in.length) return false;
    // "Her dosya" kabul eden araç (toplu ad değiştirme) yalnız toplu çıktıda anlamlıdır.
    if (io.in.includes(ANY) && !many) return false;
    if (many && !io.multi) return false;
    return files.every((f) => toolAccepts(slug, f.name));
  };
  const preferred = [
    ...(CHAIN_SUGGESTIONS[source as FeatureKey] ?? []),
    ...(PHOTO_NEXT[source] ?? []),
    ...(MEDIA_NEXT[source] ?? []),
    ...(FIRST_BY_KIND[groupOf(files[0]!.name)] ?? []),
  ];
  return [...new Set([...preferred, ...Object.keys(TOOL_IO)])].filter(fits);
}
