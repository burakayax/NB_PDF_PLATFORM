/**
 * Cihazda (tarayıcıda) işlemenin TEKNİK üst sınırı (MB): mobil bellek koruması; bunun üstündeki ya da parolalı dosya
 * sunucu yoluna düşer. Plan sınırı DEĞİLDİR (plan sınırları planTiers.ts'te). Metinler, e-postalar ve SEO sayfaları
 * bu sayıyı BURADAN okur; elle yazılmaz. Sunucu kopyası: web/api/src/lib/plan-catalogue.ts → DEVICE_PROCESSING_MAX_MB
 * (`plan-limits-sync.test.ts` karşılaştırır).
 */
export const DEVICE_PROCESSING_MAX_MB = 80;
