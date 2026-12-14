/**
 * Yapay zekâ belge araçlarında BELGE SAYFA SINIRI (plan merdiveni; panelde değişen kademe defterinden).
 *
 * Sunucu yalnız METİN alır (PDF cihazda okunur), sayfa sayısını kendisi sayamaz. Bu yüzden iki sinyal kullanılır:
 *  - istemcinin bildirdiği `pageCount` (dürüst istemci ilk N sayfayı keserek gönderir),
 *  - metin yoğunluğu: sayfa başına makul üst sınırı çok aşan metin, bildirilenden fazla sayfa demektir
 *    (bildirimi küçük yazan istemciyi de yakalar).
 * Sınır aşılırsa istek HAK DÜŞÜLMEDEN reddedilir.
 */

/** Dolu bir sayfanın makul en çok karakteri (sıkışık yasal metin ≈ 5-6 bin). Kaçırmamak için cömert tutulur. */
export const MAX_CHARS_PER_PAGE = 8000;

export type AiPageCheck = { ok: true } | { ok: false; pages: number; limit: number };

/** `limit` ≤ 0 → sınır uygulanmaz (ör. tablo geçersiz). */
export function checkAiDocPages(limit: number, declaredPages: unknown, totalChars: number): AiPageCheck {
  if (!Number.isFinite(limit) || limit <= 0) return { ok: true };
  const declared = typeof declaredPages === "number" && Number.isFinite(declaredPages) && declaredPages > 0 ? Math.floor(declaredPages) : 0;
  const byDensity = Math.ceil(Math.max(0, totalChars) / MAX_CHARS_PER_PAGE);
  const pages = Math.max(declared, byDensity);
  return pages > limit ? { ok: false, pages, limit } : { ok: true };
}

export function aiPageLimitMessage(pages: number, limit: number): string {
  return `Bu belge yaklaşık ${pages} sayfa; paketinde yapay zekâ belgeleri en çok ${limit} sayfa işleniyor. Belgeyi ${limit} sayfalık parçalara bölüp ayrı ayrı deneyebilirsin. Hakkın düşülmedi.`;
}
