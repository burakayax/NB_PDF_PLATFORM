/**
 * Ödeme öncesi onaylanan metinlerin (Ön Bilgilendirme Formu + Mesafeli Satış Sözleşmesi) sürüm etiketi.
 * Kullanıcı onay verdiğinde sunucu bu etiketi kaydeder; itiraz halinde "hangi metni onayladı" sorusunu
 * yanıtlar. Bu iki metnin içeriği (src/content/legalContent.mjs) değiştiğinde etiketi güncelleyin.
 */
export const DISTANCE_SALES_DOCS_VERSION = "2026-12-15";

/** 7 Günlük Geçiş (yenilenmez, iade edilmez) için kabul edilen metin sürümü: bilet onayları bu ayrı etiketle kaydedilir. */
export const SHORT_PASS_DOCS_VERSION = `${DISTANCE_SALES_DOCS_VERSION}-bilet`;

/** Başlangıç paketi (iade garantisi dışı) için kabul edilen metin sürümü. */
export const NO_REFUND_PLAN_DOCS_VERSION = `${DISTANCE_SALES_DOCS_VERSION}-iadesiz`;
