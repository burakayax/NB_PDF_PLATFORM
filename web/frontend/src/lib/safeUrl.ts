/**
 * Dışarıdan gelen (PDF içindeki bağlantı, yapay zekâ kaynağı, yönetici ayarı) adresleri
 * bağlantı olarak göstermeden önce süzer. Yalnız http, https, mailto ve tel kabul edilir;
 * "javascript:", "data:", "vbscript:" gibi her şey reddedilir (boş döner).
 */
export function safeExternalUrl(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  // Kontrol karakterleri ve boşluklar "java\tscript:" gibi gizleme denemelerinde kullanılır.
  const s = raw.replace(/[\u0000-\u0020\u007f-\u009f]/g, "");
  if (!s) return undefined;
  try {
    const u = new URL(s, "https://invalid.local");
    if (u.origin === "https://invalid.local" && !/^[a-z][a-z0-9+.-]*:/i.test(s)) return s.startsWith("/") ? s : undefined;
    return ["http:", "https:", "mailto:", "tel:"].includes(u.protocol) ? raw.trim() : undefined;
  } catch {
    return undefined;
  }
}
