/** Görsel kütüphanesi için saf yardımcılar: dosya denetimi, otomatik küçültme, "nerede kullanılıyor" bulma. */

export const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;
export const SHRINK_ABOVE_BYTES = 2 * 1024 * 1024;
export const SHRINK_MAX_SIDE = 2400;
export const LOGO_SOFT_BYTES = 500 * 1024;

export const ACCEPT_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "application/pdf"] as const;
export const ACCEPT_LABEL = "PNG, JPG, WebP, GIF veya PDF";

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1).replace(".", ",")} MB`;
}

export type FileCheck = { ok: boolean; error?: string };

export function checkFile(file: { name: string; type: string; size: number }, canShrink: boolean): FileCheck {
  const isSvg = file.type === "image/svg+xml" || /\.svg$/i.test(file.name);
  if (isSvg) return { ok: false, error: "SVG dosyaları güvenlik nedeniyle kabul edilmez. PNG ya da WebP olarak kaydedip yükleyin." };
  if (!(ACCEPT_TYPES as readonly string[]).includes(file.type) || !/\.(png|jpe?g|webp|gif|pdf)$/i.test(file.name)) {
    return { ok: false, error: `Bu dosya türü kabul edilmez. ${ACCEPT_LABEL} yükleyebilirsiniz.` };
  }
  if (file.size === 0) return { ok: false, error: "Dosya boş görünüyor." };
  const shrinkable = canShrink && file.type !== "image/gif" && file.type !== "application/pdf";
  if (file.size > MAX_UPLOAD_BYTES && !shrinkable) {
    return { ok: false, error: `Dosya ${formatBytes(file.size)}; en çok ${formatBytes(MAX_UPLOAD_BYTES)} yüklenebilir.` };
  }
  return { ok: true };
}

export type ShrinkResult = { file: File; shrunk: boolean; before: number; after: number; width?: number; height?: number };

/**
 * Büyük görseli yüklemeden önce küçültür (uzun kenar en çok 2400 piksel). Şeffaflık korunur (PNG/WebP kendi türünde kalır).
 * GIF (hareketli olabilir) ve PDF'e dokunulmaz. Küçültme dosyayı büyütürse özgün dosya kullanılır.
 */
export async function shrinkImage(file: File): Promise<ShrinkResult> {
  const same: ShrinkResult = { file, shrunk: false, before: file.size, after: file.size };
  if (!file.type.startsWith("image/") || file.type === "image/gif") return same;
  try {
    const bmp = await createImageBitmap(file);
    const side = Math.max(bmp.width, bmp.height);
    const tooBig = file.size > SHRINK_ABOVE_BYTES || side > SHRINK_MAX_SIDE;
    if (!tooBig) {
      bmp.close();
      return { ...same, width: bmp.width, height: bmp.height };
    }
    const scale = side > SHRINK_MAX_SIDE ? SHRINK_MAX_SIDE / side : 1;
    const w = Math.max(1, Math.round(bmp.width * scale));
    const h = Math.max(1, Math.round(bmp.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return same;
    ctx.drawImage(bmp, 0, 0, w, h);
    bmp.close();
    const blob: Blob | null = await new Promise((res) => canvas.toBlob(res, file.type, 0.86));
    if (!blob || blob.size >= file.size) return { ...same, width: w, height: h };
    return { file: new File([blob], file.name, { type: file.type }), shrunk: true, before: file.size, after: blob.size, width: w, height: h };
  } catch {
    return same;
  }
}

/** Köşeleri opak beyaz bir görsel koyu zeminde "kutu" gibi görünür (logoda beyaz kutu olmaz). */
export function hasOpaqueWhiteCorners(img: HTMLImageElement): boolean {
  try {
    const w = Math.min(img.naturalWidth, 64);
    const h = Math.min(img.naturalHeight, 64);
    if (!w || !h) return false;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    if (!ctx) return false;
    ctx.drawImage(img, 0, 0, w, h);
    const px = (x: number, y: number) => ctx.getImageData(x, y, 1, 1).data;
    return [px(0, 0), px(w - 1, 0), px(0, h - 1), px(w - 1, h - 1)].every((p) => p[3] > 240 && p[0] > 240 && p[1] > 240 && p[2] > 240);
  } catch {
    return false;
  }
}

export type UsageRule = { label: string; path: string[]; live: boolean };
export const USAGE_RULES: UsageRule[] = [
  { label: "Logo (giriş yapanların üst çubuğu)", path: ["assets", "logoUrl"], live: true },
  { label: "Eski karşılama görseli (sitede gösterilmiyor)", path: ["assets", "heroImageUrl"], live: false },
  { label: "Eski ekran görüntüsü 1 (sitede gösterilmiyor)", path: ["assets", "screenshot1Url"], live: false },
  { label: "Eski ekran görüntüsü 2 (sitede gösterilmiyor)", path: ["assets", "screenshot2Url"], live: false },
];

function strAt(root: Record<string, unknown>, path: string[]): string {
  let cur: unknown = root;
  for (const k of path) {
    if (!cur || typeof cur !== "object") return "";
    cur = (cur as Record<string, unknown>)[k];
  }
  return typeof cur === "string" ? cur : "";
}

/** Bu görselin sitede nerelerde kullanıldığı (içerik kaydındaki bağlantılara bakılarak). */
export function usageOf(cms: Record<string, unknown> | null, storageKey: string): Array<{ label: string; live: boolean }> {
  if (!cms) return [];
  const out: Array<{ label: string; live: boolean }> = [];
  for (const r of USAGE_RULES) {
    if (strAt(cms, r.path).includes(storageKey)) out.push({ label: r.label, live: r.live });
  }
  if (out.length === 0 && JSON.stringify(cms).includes(storageKey)) out.push({ label: "Ana sayfa yazılarında geçiyor", live: true });
  return out;
}

export const STATIC_SLOTS: Array<{ id: string; title: string; where: string; rec: string; src: string; dark?: boolean }> = [
  { id: "emblem", title: "Amblem", where: "Telefonda üst çubukta ve ana sayfa menüsünde logonun yanında.", rec: "Kare, 128×128, şeffaf PNG", src: "/emblem.png" },
  { id: "og", title: "Paylaşım görseli", where: "Bağlantı WhatsApp, X, LinkedIn ya da Google'da paylaşılınca çıkan büyük görsel.", rec: "1200×630, PNG ya da JPG, en çok 1 MB", src: "/og-image.png" },
  { id: "favicon", title: "Sekme simgesi", where: "Tarayıcı sekmesinde sitenin adının yanındaki küçük simge.", rec: "32×32 ve 192×192 PNG", src: "/icons/favicon-32.png" },
  { id: "app", title: "Uygulama simgesi", where: "Siteyi telefonun ana ekranına eklediğinizde görünen simge.", rec: "512×512, kenarlara taşmayan PNG", src: "/icons/icon-192.png" },
];
