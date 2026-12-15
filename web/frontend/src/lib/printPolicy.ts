/**
 * YAZDIR DÜĞMESİ — karar mantığı (saf, test edilir). Hangi sonuçta düğme çıkar, hangi yöntemle yazdırılır?
 *
 * İLKELER
 *  - Dosya hiçbir yere gönderilmez: yazdırılan şey, sonuç ekranındaki "İndir"in kaydedeceği aynı dosyadır.
 *    Önizleme/filigranlı kopya ile ham dosya ayrımı sunucu tarafında çözülür; bu ekrana yalnız teslim edilmiş
 *    dosya gelir, yazdırma ona yeni bir kapı açmaz.
 *  - Video ve ses araçlarında düğme ASLA çıkmaz.
 *  - PDF sonuçlarında (belge yazdırma doğaldır) çıkar. PDF dışı çıktıda yalnız aşağıdaki kayıtlı foto
 *    araçlarında çıkar. Yeni araç eklenince varsayılan KAPALI; yazdırılması anlamlıysa buraya eklenir.
 */

/** Yazdırması anlamlı foto araçları (tek kaynak). trueSize: görselin DPI bilgisi varsa gerçek ölçüde basılır. */
export const PRINTABLE_IMAGE_TOOLS: Record<string, { trueSize: boolean }> = {
  "vesikalik-fotograf-baski-sayfasi": { trueSize: true },
  "fotograf-baski-boyutu": { trueSize: true },
  "kontak-sayfasi": { trueSize: true },
  "fotograf-kolaji-yapma": { trueSize: false },
  "tasma-payi-verme": { trueSize: true },
  "kupa-baski-hazirlama": { trueSize: true },
  "magnet-baski-sayfasi": { trueSize: true },
  "belge-fotografi-duzeltme": { trueSize: false },
  "seffaf-imza-yapma": { trueSize: false },
  "qr-kod-olusturma": { trueSize: false },
};

export type PrintEnv = {
  ios: boolean;
  android: boolean;
  /** WhatsApp / Instagram / Facebook vb. uygulama içi tarayıcı: yazdırma çoğunlukla çalışmaz. */
  inApp: boolean;
  /** Masaüstü Safari: PDF'i iframe içinden yazdırmak güvenilmez. */
  safariDesktop: boolean;
  /** Tarayıcı PDF'i kendi görüntüleyicisiyle gösterebiliyor (navigator.pdfViewerEnabled). */
  pdfViewer: boolean;
  hasPrint: boolean;
  standalone: boolean;
};

export type PrintMethod = "pdf-native" | "pdf-raster" | "image-layer";

export type PrintDecision =
  | { show: false; reason: "no-print" | "in-app" | "type" | "tool-not-listed" | "media" | "disabled" }
  | { show: true; method: PrintMethod; fileKind: "pdf" | "image"; trueSize: boolean; tooBig: boolean };

/** Bellek koruması: bu boyutun üstündeki dosya cihazda yazdırmaya hazırlanmaz (indirip yazdırın). */
export const MAX_PRINT_BYTES = { pdfNative: 200 * 1024 * 1024, pdfRaster: 80 * 1024 * 1024, image: 50 * 1024 * 1024 };
export const MAX_RASTER_PAGES = { desktop: 150, mobile: 40 };

const MEDIA_EXT = /\.(mp4|webm|mov|mkv|avi|mp3|wav|m4a|ogg|flac|aac)$/i;
const IMG_EXT = /\.(png|jpe?g|webp|gif|bmp)$/i;

export function printFileKind(filename: string, mime: string): "pdf" | "image" | "media" | "other" {
  const name = filename.trim();
  const m = (mime || "").toLowerCase();
  if (MEDIA_EXT.test(name) || m.startsWith("video/") || m.startsWith("audio/")) return "media";
  if (/\.pdf$/i.test(name) || m === "application/pdf") return "pdf";
  if (IMG_EXT.test(name) || /^image\/(png|jpeg|webp|gif|bmp)$/.test(m)) return "image";
  return "other";
}

export function detectPrintEnv(): PrintEnv {
  const w = typeof window !== "undefined" ? window : undefined;
  const n = typeof navigator !== "undefined" ? navigator : undefined;
  if (!w || !n) {
    return { ios: false, android: false, inApp: false, safariDesktop: false, pdfViewer: false, hasPrint: false, standalone: false };
  }
  const ua = n.userAgent || "";
  // iPadOS Safari kendini Mac olarak tanıtır; dokunmatik varlığıyla ayrılır.
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && (n.maxTouchPoints ?? 0) > 1);
  const android = /Android/i.test(ua);
  const inApp = /FBAN|FBAV|FB_IAB|Instagram|Line\/|MicroMessenger|Snapchat|TikTok|musical_ly|; wv\)|WhatsApp/i.test(ua);
  const safariDesktop = !ios && !android && /Safari/.test(ua) && !/Chrome|Chromium|CriOS|Edg|OPR|Firefox|FxiOS/.test(ua);
  const pdfViewer = (n as Navigator & { pdfViewerEnabled?: boolean }).pdfViewerEnabled === true;
  const standalone =
    (typeof w.matchMedia === "function" && w.matchMedia("(display-mode: standalone)").matches) ||
    (n as Navigator & { standalone?: boolean }).standalone === true;
  return { ios, android, inApp, safariDesktop, pdfViewer, hasPrint: typeof w.print === "function", standalone };
}

/** Analitik için cihaz sınıfı (içerik yok). */
export function deviceClass(env: PrintEnv): "ios" | "android" | "desktop" | "in_app" {
  if (env.inApp) return "in_app";
  if (env.ios) return "ios";
  if (env.android) return "android";
  return "desktop";
}

export function decidePrint(input: {
  filename: string;
  mime: string;
  size: number;
  toolSlug?: string;
  env: PrintEnv;
  /** Sonuç ekranı sahibi düğmeyi kapatmak istiyorsa (ör. video/ses kabuğu). */
  disabled?: boolean;
}): PrintDecision {
  const { env } = input;
  if (input.disabled) return { show: false, reason: "disabled" };
  const kind = printFileKind(input.filename, input.mime);
  if (kind === "media") return { show: false, reason: "media" };
  if (kind === "other") return { show: false, reason: "type" };
  if (!env.hasPrint) return { show: false, reason: "no-print" };
  if (env.inApp) return { show: false, reason: "in-app" };

  if (kind === "image") {
    const tool = input.toolSlug ? PRINTABLE_IMAGE_TOOLS[input.toolSlug] : undefined;
    if (!tool) return { show: false, reason: "tool-not-listed" };
    return { show: true, method: "image-layer", fileKind: "image", trueSize: tool.trueSize, tooBig: input.size > MAX_PRINT_BYTES.image };
  }

  // PDF: tarayıcının kendi görüntüleyicisi varsa (masaüstü Chrome/Edge/Firefox) doğrudan o; yoksa sayfaları görüntüye çevir.
  const native = env.pdfViewer && !env.ios && !env.android && !env.safariDesktop;
  if (native) return { show: true, method: "pdf-native", fileKind: "pdf", trueSize: false, tooBig: input.size > MAX_PRINT_BYTES.pdfNative };
  return { show: true, method: "pdf-raster", fileKind: "pdf", trueSize: false, tooBig: input.size > MAX_PRINT_BYTES.pdfRaster };
}
