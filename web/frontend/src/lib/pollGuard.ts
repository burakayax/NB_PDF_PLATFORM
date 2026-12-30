/**
 * Sunucuda süren bir işin durumunu soran döngüler için ortak kural.
 *
 * İş sunucuda sürerken bağlantı kısa süre koparsa (mobil ağ, anlık 502) ekranın "başarısız" demesi yanlıştır:
 * kullanıcı işi yeniden başlatıp hakkını/kredisini ikinci kez harcar.
 */
export const POLL_OUTAGE_LIMIT_MS = 60_000;

/** Geçici mi: bağlantı koptu ya da sunucu anlık yanıt vermedi (5xx/408/429) ya da oturum anahtarı
 *  yenileniyor (401; sıradaki sorgu yeni anahtarla gider). Yetki reddi (403) ve kayıp iş (404) kalıcıdır. */
export function isTransientPollError(e: unknown): boolean {
  if (e instanceof DOMException && e.name === "AbortError") return false;
  const status = (e as { status?: number } | null)?.status;
  return status === undefined || status >= 500 || status === 401 || status === 408 || status === 429;
}

/** Son başarılı yanıttan bu yana geçen süreyi izler; `tolerate(e)` true ise sormaya devam edilir. */
export function createPollGuard(limitMs = POLL_OUTAGE_LIMIT_MS) {
  let last = Date.now();
  return {
    ok() {
      last = Date.now();
    },
    tolerate(e: unknown): boolean {
      return isTransientPollError(e) && Date.now() - last <= limitMs;
    },
  };
}
