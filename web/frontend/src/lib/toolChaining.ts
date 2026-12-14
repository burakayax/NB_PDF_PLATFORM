/**
 * Eski "sıradaki adım" tabloları `lib/chain/next.ts` içine taşındı; burada yalnız
 * arka planda çalışan araç listesi kalır.
 */
import type { FeatureKey } from "../api/subscription";

type FeatureId = FeatureKey;

/**
 * ARKA PLANDA çalıştırılan araçlar.
 *
 * Bu dönüşümler sayfa sayısına göre dakikalar sürebiliyor. Cevabı bekleyen tek
 * bir istekte bağlantı koparsa (mobil ağ, ara sunucu zaman aşımı, sekmenin
 * uykuya geçmesi) yapılan iş boşa gidiyor ve ilerleme çubuğu sonunda takılı
 * kalıyordu. Buradaki araçlar önce sunucuda sıraya alınır, sonra gerçek sayfa
 * ilerlemesi okunur.
 *
 * Yeni bir aracı buraya eklemeden önce sunucuda `<uç>/start` yolunun açıldığını
 * doğrula; aksi halde istek 404 döner.
 */
export const BACKGROUND_JOB_TOOLS = new Set<FeatureId>([
  "pdf-to-excel",
  "pdf-to-word",
  "pdf-to-ppt",
  // Ağır belgelerde ölçülen süreler: sıkıştırma 150 sayfada 69 sn, görsele
  // çevirme 48 sn. Tek istekte beklenirken ekranda yalnızca "işlem sürüyor"
  // yazıyordu; bir dakikayı aşan sessiz bekleme kullanıcının sekmeyi kapattığı
  // yer. Artık ikisi de sayfa sayfa ilerleme gösteriyor.
  "compress",
  "pdf-to-image",
]);
