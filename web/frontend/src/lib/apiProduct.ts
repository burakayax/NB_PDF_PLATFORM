/**
 * Geliştirici API ürününün sitede GÖRÜNÜR olup olmadığı (derleme anı sabiti).
 *
 * false (2026-12-24): API kapalı ve kenarda bekliyor — kullanıcıya görünen hiçbir sayfa, menü, paket
 * satırı ya da panel göstermez. Sunucu tarafı ayrıca `apiDisabled` anahtarıyla kapalıdır (yönetim paneli
 * → Açıp kapatmalar). API'yi geri açarken: bu sabiti true yap, sitemap/SEO betiğini çalıştır,
 * planConfig ve PlanPerksModal'daki API satırlarını (git geçmişi: calisma/api-kapat) geri getir.
 */
export const API_PRODUCT_VISIBLE = false;
