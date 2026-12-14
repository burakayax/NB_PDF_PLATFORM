/**
 * Yapay zekâ belge araçlarında BELGE SAYFA SINIRI (plan merdiveni; panelde değişen kademe defterinden).
 *
 * Sunucu yalnız METİN alır (PDF cihazda okunur), sayfa sayısını kendisi sayamaz. Bu yüzden iki sinyal kullanılır:
 *  - istemcinin bildirdiği `pageCount` (dürüst istemci ilk N sayfayı keserek gönderir),
 *  - metin yoğunluğu: sayfa başına makul üst sınırı çok aşan metin, bildirilenden fazla sayfa demektir
 *    (bildirimi küçük yazan istemciyi de yakalar).
 * Sınır aşılırsa istek HAK DÜŞÜLMEDEN reddedilir.
 */

/**
 * Sayfa sayısı BİLDİRİLMİŞSE yoğunluk yalnız çapraz denetimdir (bildirimi küçük yazan istemciyi yakalar): dolu bir
 * sayfanın makul en çok karakteri. Ölçüm (A4, Helvetica): 11 pt/2,5 cm kenar ≈ 3,8 bin; 10 pt/dar kenar ≈ 5,6 bin;
 * 9 pt sıkışık hukuki ≈ 7,6 bin; 8 pt ≈ 9,8 bin. Dürüst yoğun belge yanlış reddedilmesin diye cömert tutulur.
 */
export const MAX_CHARS_PER_PAGE = 8000;

/**
 * Sayfa sayısı HİÇ bildirilmemişse (doğrudan API çağrısı) sayfa yalnız metinden kestirilir; burada cömert olmak sınırı
 * delmek demektir (8 bin/sayfa ile 20 sayfalık sınıra ~40 sayfalık normal belge sığıyordu). Normal bir dolu sayfa
 * (11 pt) ≈ 3,8 bin karakter olduğundan tam sayfa başına 4 bin kullanılır: belge sınırı vaadi tutar.
 */
export const CHARS_PER_PAGE_UNDECLARED = 4000;

export type AiPageCheck = { ok: true } | { ok: false; pages: number; limit: number };

/** `limit` ≤ 0 → sınır uygulanmaz (ör. tablo geçersiz). */
export function checkAiDocPages(limit: number, declaredPages: unknown, totalChars: number): AiPageCheck {
  if (!Number.isFinite(limit) || limit <= 0) return { ok: true };
  const declared = typeof declaredPages === "number" && Number.isFinite(declaredPages) && declaredPages > 0 ? Math.floor(declaredPages) : 0;
  const perPage = declared > 0 ? MAX_CHARS_PER_PAGE : CHARS_PER_PAGE_UNDECLARED;
  const byDensity = Math.ceil(Math.max(0, totalChars) / perPage);
  const pages = Math.max(declared, byDensity);
  return pages > limit ? { ok: false, pages, limit } : { ok: true };
}

export function aiPageLimitMessage(pages: number, limit: number): string {
  return `Bu belge yaklaşık ${pages} sayfa; paketinde yapay zekâ belgeleri en çok ${limit} sayfa işleniyor. Belgeyi ${limit} sayfalık parçalara bölüp ayrı ayrı deneyebilirsin. Hakkın düşülmedi.`;
}
