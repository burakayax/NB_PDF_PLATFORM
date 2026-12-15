/**
 * FİYAT KATALOĞU — sistemdeki TEK fiyat kaynağı.
 *
 * NEDEN BU DOSYA VAR: Fiyatlar daha önce dört ayrı yerde tanımlıydı (ana sayfa
 * kartları, uygulama içi yükseltme ekranı, ödeme denetleyicisi, veritabanı
 * varsayılanları) ve hiçbiri diğerini tutmuyordu. Kullanıcı 249 ₺ görüp 358,80 ₺
 * ödüyordu. Artık her yer buradan okur; `plan-catalogue.test.ts` ayrışmayı
 * engeller.
 *
 * TL FİYATLARI KDV DAHİLDİR. Türkiye'de tüketiciye gösterilen fiyatın vergi
 * dahil olması yasal zorunluluk; müşteri ne görüyorsa onu öder. iyzico'ya
 * KDV hariç (net) tutar gider, bu yüzden `netFromGrossTry` ile çevrilir.
 *
 * USD fiyatları yurt dışı müşteriler içindir. İhracat istisnası yönetim panelindeki
 * anahtarla açıksa (varsayılan KAPALI) KDV yoktur ve gösterilen tutar ödenen tutardır;
 * KAPALIYKEN ödeme ekranı USD tutarın üstüne %20 KDV ekler (`lib/vat.ts`,
 * `frontend/src/lib/checkoutQuote.ts` — ekran ve sunucu aynı hesabı yapar).
 */

/** Türkiye KDV oranı (2023+). `lib/vat.ts` ile aynı olmak zorunda. */
export const KDV_RATE = 0.2;

export type PaidPlanId = "STARTER" | "PLUS" | "PRO" | "BUSINESS";

/**
 * Yıllık faturalandırma YALNIZCA bu planlarda sunulur. Başlangıç aylıktır;
 * ekranda yıllık seçeneği gösterilmez (`MonthlyOnlyCard`). Başlangıç'ın yıllık
 * tutarı yine tanımlıdır ki elle üretilmiş bir istek fiyatsız kalmasın, ama
 * satın alma yolu kapalıdır.
 */
export const YEARLY_BILLING_PLANS: readonly PaidPlanId[] = ["PLUS", "PRO", "BUSINESS"];
export type CataloguePlanId = "FREE" | PaidPlanId;

export type PlanPrice = {
  /** TL, KDV DAHİL — müşteriye gösterilen ve ödenen tutar. */
  tryGrossMonthly: string;
  tryGrossYearly: string;
  /** USD — yurt dışı müşteriye gösterilen tutar (KDV: ihracat istisnası kapalıyken ödeme ekranında eklenir, açıkken yok). */
  usdMonthly: string;
  usdYearly: string;
};

/**
 * Fiyatlandırma gerekçesi (2026-09, ölçülerek belirlendi):
 *
 *  Maliyet tarafı — tek değişken gider yapay zekâ çağrılarıdır. Ölçülen en kötü
 *  durum hak başına ~0,035 $ (Claude Haiku 4.5; 1 $/M giriş, 5 $/M çıkış).
 *  Sunucu tarafı işlemlerin marjinal para maliyeti yoktur (sabit kapasite).
 *
 *  Marj tabanı — HER plan, aylık yapay zekâ hakkının TAMAMI kullanılsa bile
 *  (gerçekte kullanım bunun çok altındadır) ödeme komisyonu sonrası en az %55
 *  brüt marj bırakır. `plan-catalogue.test.ts` bunu her derlemede doğrular.
 *
 *  Piyasa tarafı (2026-09 ölçümü; güncel rakip tablosu için 2026-11-16 revizyonuna bakın) —
 *  iLovePDF 7 $/ay, Smallpdf Pro 15 $/ay, Adobe Acrobat Pro ~19,99 $/ay, ChatPDF 19,99 $/ay.
 *  (2026-11-16: iLovePDF resmi TR sayfasında Premium 9 $/ay; Pro 12,99 $ ile Smallpdf aralığında.)
 *
 *  Yıllık TL (KDV dahil, 12'ye tam bölünür; ekranda "ayda X" TAM rakam yazılır, "yaklaşık" yok):
 *  Plus 2.400 (ayda 200), Pro 3.600 (ayda 300), Business 15.000 (ayda 1.250). Yıllık USD de 12'ye
 *  tam bölünür: Plus 72 (ayda 6), Pro 108 (ayda 9), Business 504 (ayda 42).
 *
 *  FİYAT REVİZYONU (2026-10-15): TL fiyatları dolar fiyatının ~%65-70'ine çekildi
 *  (Başlangıç 129, Plus 229, Pro 399, Business 1.099); eskiden ~%50'ydi. Pro 399 ₺
 *  kullanıcı kararıdır — sonradan zam kötü algılanacağı için ödemeler açılmadan
 *  önce yapıldı. Kur 60 ₺/$'ı aşarsa TL fiyatlar yeniden gözden geçirilmeli.
 *
 *  FİYAT REVİZYONU (2026-11-16, finans raporu "PDF_Platform_Fiyatlandirma_Finans_Raporu_2026-11-15"):
 *  Ödemeler açılmadan ve en az 1 yıl değişmeyecek biçimde yeniden hesaplandı. TL (KDV dahil):
 *  Başlangıç 129 (değişmedi), Plus 279, Pro 449, Business 1.499, ek koltuk 299. Dolar: Başlangıç 4,99,
 *  Plus 7,99, Pro 12,99, Business 49,99, ek koltuk 9,99.
 *  FİYAT REVİZYONU (2026-11-17): yıllık fiyatlar tam sayı aylığa bölünecek şekilde değişti (yukarıda).
 *  Başlangıç yıllığı satılmaz (yalnız tanımlı).
 *  Başa-baş: kur 50–70 aralığında ayda 27–35 ödeyen müşteri (rapor bölüm 8).
 */
export const PLAN_PRICES: Record<PaidPlanId, PlanPrice> = {
  STARTER: {
    tryGrossMonthly: "129.00",
    tryGrossYearly: "1290.00",
    usdMonthly: "4.99",
    usdYearly: "49.92",
  },
  PLUS: {
    tryGrossMonthly: "279.00",
    tryGrossYearly: "2400.00",
    usdMonthly: "7.99",
    usdYearly: "72.00",
  },
  PRO: {
    tryGrossMonthly: "449.00",
    tryGrossYearly: "3600.00",
    usdMonthly: "12.99",
    usdYearly: "108.00",
  },
  BUSINESS: {
    tryGrossMonthly: "1499.00",
    tryGrossYearly: "15000.00",
    usdMonthly: "49.99",
    usdYearly: "504.00",
  },
};

/**
 * 7 GÜNLÜK GEÇİŞ — kısa süreli, TEK SEFERLİK Plus erişimi (Patron kararı 2026-12-15).
 *
 * Kendiliğinden YENİLENMEZ ve İADE EDİLMEZ (7 günlük otomatik iade garantisi bu bilete uygulanmaz).
 * Yalnız TL, KDV dahil. Kupon uygulanmaz. Fiyat ve süre TEK yerden buradan okunur; ekranlar
 * `/api/public/runtime` -> pricing.shortPass üzerinden gösterir, elle yazılmaz.
 * Satış anahtarı yönetim panelindedir (`shortPassDisabled`, varsayılan KAPALI).
 * Ödeme kaydında ayırt edici: plan = PLUS ve subscriptionDays = 7 (başka hiçbir ürün 7 gün değildir).
 */
export const SHORT_PASS = {
  plan: "PLUS",
  days: 7,
  tryGross: "149.00",
} as const;

/** Business planına eklenen her ek koltuğun fiyatı (Business'ın koltuk başı fiyatıyla aynı hizada). */
export const EXTRA_SEAT_PRICE = {
  tryGrossMonthly: "299.00",
  usdMonthly: "9.99",
} as const;

/**
 * Plan başına aylık yapay zekâ hakkı.
 *
 * NEDEN BURADA: Hak sayısı doğrudan maliyettir, yani fiyatın ayrılmaz parçası.
 * Ayrı dosyada tutulunca biri artırılıp diğeri unutuluyordu. `env` değerleri
 * bunları geçersiz kılabilir (acil durum ayarı), ama varsayılan burasıdır.
 */
/**
 * KUR RİSKİ: Yapay zekâ maliyeti dolar, TL fiyatları sabittir. Lira değer
 * kaybettikçe TL kanalının marjı daralır. Aşağıdaki hak sayıları, kur 60 ₺/$
 * olsa bile %55 marj kalacak şekilde seçildi (`plan-catalogue.test.ts` her
 * derlemede doğrular). Kur bunun üstüne çıkarsa TL fiyatları yükseltilmelidir.
 */
export const AI_MONTHLY_CREDITS: Record<CataloguePlanId, number> = {
  FREE: 0,
  STARTER: 5,
  PLUS: 15,
  PRO: 40,
  /** EKİP HAVUZU (kişi başı DEĞİL). SABİTTİR: ek koltuk yapay zekâ hakkı eklemez. */
  BUSINESS: 200,
};

/** Aylık sunucu işlem sınırı yok anlamına gelen büyük değer (DB'de null yerine bu tutulur). */
export const UNLIMITED_MONTHLY_OPS = 999999;

export type PlanLimits = {
  /** Günlük sunucu işlem hakkı; null = günlük sınır yok. */
  dailyOperationLimit: number | null;
  /** Aylık sunucu işlem hakkı; UNLIMITED_MONTHLY_OPS = sınırsız. */
  monthlyOperationLimit: number;
  fileSizeLimitMB: number;
  /**
   * Tek seferde işlenecek dosya sayısı (toplu işlem). 0 ve 1 = tek dosya (toplu işlem yok).
   * Plan merdiveni (2026-12-14): ücretsiz/Başlangıç 1, Plus 5, Pro 25, İşletme 50.
   */
  batchLimit: number;
};

/**
 * Plan başına SAYISAL LİMİTLER — tek kaynak. Ödeme, organizasyon oluşturma, abonelik
 * tanımları ve e-posta işleri buradan okur; ön yüzdeki `planConfig.ts` (üst çubuk, plan kartı,
 * uyarılar) aynı sayıları taşımak zorundadır ve `plan-catalogue.test.ts` ayrışmayı yakalar.
 * Yönetim panelindeki PlanConfig kaydı varsa çalışma anında o geçerli olur; bu değerler varsayılandır.
 */
export const PLAN_LIMITS: Record<CataloguePlanId, PlanLimits> = {
  FREE: { dailyOperationLimit: 3, monthlyOperationLimit: 30, fileSizeLimitMB: 80, batchLimit: 1 },
  STARTER: { dailyOperationLimit: 25, monthlyOperationLimit: 250, fileSizeLimitMB: 150, batchLimit: 1 },
  PLUS: { dailyOperationLimit: null, monthlyOperationLimit: 600, fileSizeLimitMB: 250, batchLimit: 5 },
  PRO: { dailyOperationLimit: null, monthlyOperationLimit: 1000, fileSizeLimitMB: 500, batchLimit: 25 },
  BUSINESS: { dailyOperationLimit: null, monthlyOperationLimit: 5000, fileSizeLimitMB: 1000, batchLimit: 50 },
};

/**
 * VİDEO / SES ARAÇLARI (cihazda işlenir) — dosya başına boyut ve tek seferde dosya sayısı.
 * PDF sınırlarından AYRIDIR. Telefon/zayıf cihazda cihazın kendi sınırı ayrıca geçerlidir.
 * Ön yüz kopyası: web/frontend/src/lib/planConfig.ts (`plan-limits-sync.test.ts` denetler).
 */
export const MEDIA_PLAN_LIMITS = {
  GUEST: { fileSizeLimitMB: 100, batchLimit: 1 },
  FREE: { fileSizeLimitMB: 200, batchLimit: 1 },
  STARTER: { fileSizeLimitMB: 500, batchLimit: 1 },
  PLUS: { fileSizeLimitMB: 1024, batchLimit: 5 },
  PRO: { fileSizeLimitMB: 2048, batchLimit: 25 },
  BUSINESS: { fileSizeLimitMB: 2048, batchLimit: 50 },
} as const;

/** PDF sunucusunun tek istekte kabul ettiği en çok dosya (routes.py /batch ile AYNI). Panel ayarı bunu aşamaz. */
export const MAX_SERVER_BATCH = 50;

/**
 * BUSINESS EKİP SINIRLARI (2026-11-16, finans raporu Ek A) — "sınırsız" vaadi KALDIRILDI.
 *
 * NEDEN: Business tek başına sunucu kapasitesini tüketebilecek tek plandı (PDF sunucusu tek işçi,
 * 512 MB). Sınırlar kapasiteyi korurken Pro'nun kişi başı 1.000 işlemiyle orantılı kalır.
 * Cihazda çalışan araçlar (birleştir, böl, döndür…) sunucuya gitmez; bu sınırlara girmez ve
 * sınırsız kalır. Sunucu işlemi, imza isteği ve ek koltuk tavanı EKİP HAVUZUDUR: ekibin tamamı
 * (sahibi + üyeleri) aynı sayaçtan düşer. Havuz, ek koltukla büyür.
 *
 *  - Sunucu işlemi: ayda 5.000 (5 koltuk dahil) + ek koltuk başına 500
 *  - Dosya boyutu: 1.000 MB (≈1 GB), toplu işlem: 50 dosya (PLAN_LIMITS.BUSINESS); toplu işlemde HER DOSYA hak sayılır
 *  - Yapay zekâ: ayda SABİT 200 (EKİP HAVUZU; ek koltukla artmaz). Kişi başı verildiğinde 6 kişilik ekip
 *    haklarını bitirirse Business zarar yazıyordu (2026-12-01 denetimi).
 *  - İmza isteği: ayda 300 + ek koltuk başına 20 (2026-12-01: ek koltuk Pro paketinden ucuza geldiği için
 *    1.000 + 60 yerine 500 + 20 yapıldı)
 *  - Koltuk: 5 dahil, en fazla 50 (45 ek); fazlası özel teklif
 * Ekranlardaki, e-postalardaki ve SEO sayfalarındaki metinler bu sayıları taşır;
 * `plan-limits-sync.test.ts` ön yüz kopyasıyla ayrışmayı yakalar.
 */
export const BUSINESS_TEAM = {
  includedSeats: 5,
  maxTotalSeats: 50,
  maxExtraSeats: 45,
  /** Ek koltuk başına eklenen aylık sunucu işlemi. */
  extraSeatMonthlyOps: 500,
  /** Ekip havuzu: ayda imza isteği (5 koltuk için). */
  signatureRequestsBase: 300,
  /** Ek koltuk başına eklenen aylık imza isteği. */
  extraSeatSignatureRequests: 20,
} as const;

/** Business ekibinin aylık sunucu işlem havuzu (ek koltuk sayısına göre). */
export function businessMonthlyOps(extraSeats: number, base: number = PLAN_LIMITS.BUSINESS.monthlyOperationLimit): number {
  const extra = Math.min(BUSINESS_TEAM.maxExtraSeats, Math.max(0, Math.trunc(extraSeats) || 0));
  return base + extra * BUSINESS_TEAM.extraSeatMonthlyOps;
}

/** Business ekibinin aylık imza isteği havuzu (ek koltuk sayısına göre). */
export function businessMonthlySignatureRequests(extraSeats: number): number {
  const extra = Math.min(BUSINESS_TEAM.maxExtraSeats, Math.max(0, Math.trunc(extraSeats) || 0));
  return BUSINESS_TEAM.signatureRequestsBase + extra * BUSINESS_TEAM.extraSeatSignatureRequests;
}

/** Cihazda (tarayıcıda) işleme TEKNİK üst sınırı (MB): mobil bellek koruması; üstü sunucu yoluna düşer. Plan sınırı DEĞİL. Ön yüz: planTiers.ts → DEVICE_PROCESSING_MAX_MB. */
export const DEVICE_PROCESSING_MAX_MB = 80;

/** Aylık imza isteği hakkı (İşletme ekip havuzudur: BUSINESS_TEAM). İmza servisi ve herkese açık plan verisi buradan okur. */
export const SIGNATURE_MONTHLY_QUOTA: Record<string, number> = { FREE: 1, STARTER: 3, PLUS: 10, PRO: 20 };

/** Ölçülen en kötü durum: bir yapay zekâ hakkının bize maliyeti (USD). */
export const AI_COST_PER_CREDIT_USD = 0.035;

/** KDV dahil TL tutarından iyzico'ya gidecek net (KDV hariç) tutarı üretir. */
export function netFromGrossTry(gross: string): string {
  const g = Number.parseFloat(gross.replace(",", "."));
  if (!Number.isFinite(g) || g <= 0) {
    throw new Error(`Geçersiz KDV dahil tutar: ${gross}`);
  }
  return (Math.round((g / (1 + KDV_RATE)) * 100) / 100).toFixed(2);
}

/**
 * Kredi paketi / CV Geçişi hangi para biriminde TAHSİL EDİLİR: fatura ülkesi belli
 * ve TR değilse USD, aksi halde (TR ya da boş) TL. Satın alma denetleyicileri ve
 * ekranda gösterilen fiyat (listeleme uçları) AYNI kuralı kullanır; ekranda
 * gördüğünüz para birimi ile kartınızdan çekilen para birimi farklı olmasın.
 */
export function chargeCurrencyForCountry(billingCountryCode: string | null | undefined): "TRY" | "USD" {
  const country = (billingCountryCode ?? "").toUpperCase().trim();
  return country !== "" && country !== "TR" ? "USD" : "TRY";
}

/**
 * Kredi paketi için ödeme sağlayıcısına gidecek tutar ve para birimi.
 * TL fiyat KDV DAHİLDİR; ödeme altyapısı KDV'yi üstüne eklediği için buraya NET (KDV hariç) tutar verilir
 * (abonelikle aynı kural). Yurt dışı: USD, KDV'siz (ihracat) — gösterilen tutar ödenen tutardır.
 */
export function topupCheckoutAmount(
  pack: { priceTRY: number; priceUSD: number },
  isForeign: boolean,
): { currency: "TRY" | "USD"; amount: string } {
  return isForeign
    ? { currency: "USD", amount: String(pack.priceUSD) }
    : { currency: "TRY", amount: netFromGrossTry(String(pack.priceTRY)) };
}

/**
 * EK AI KREDİSİ PAKETLERİ (top-up) — tek fiyat kaynağı. `ai.quota.ts` buradan okur.
 *
 * İKİ CÜZDAN: Plandan gelen AYLIK HAK her ay sıfırlanır ve yalnız basit araçlarda
 * geçer. Satın alınan KREDİ kalıcıdır; basit araçlarda aylık hak bitince devreye girer,
 * ağır araçlar (Sözleşme Denetçisi) YALNIZ krediyle çalışır.
 *
 * FİYAT GEREKÇESİ (2026-10-02, ölçülerek): Sözleşme Denetçisi tek çalışmada ~2,1 $
 * (küçük belge) ile ~3 $ (en uzun belge) arasında maliyet çıkarır — basit bir
 * araçtan (~0,035 $) 60-90 kat. TL paketleri eskiden USD paketlerinin kabaca yarı
 * fiyatındaydı ve TL kanalında denetim zarar yazdırıyordu. TL fiyatları USD fiyatının
 * 60 ₺/$ kuruyla ve %20 KDV dahil karşılığına çekildi (ör. 500 kredi: 29,99 $ ↔ 2.299 ₺);
 * böylece her paket, en uzun belgede bile en az %55 marj bırakır.
 *
 * KUR ÖLÇÜMÜ (2026-10-02, Anthropic bakiye yüklemesi): 20 $ + 4 $ vergi = 24 $ → 1.208 ₺;
 * gerçek kur ~50,3 ₺/$. Vergi dahil 1 API dolarının bize maliyeti ~60,4 ₺'dir (vergi geri
 * alınamıyorsa). 60 ₺/$ varsayımı, maliyete bu %20 vergiyi de KATAR: yani TL fiyatlar
 * vergi geri alınamasa bile %55 marj verir. Kur 60'ı aşarsa TL paketler yükseltilmelidir;
 * zarar ancak kur ~150 ₺/$ olunca başlar (`plan-catalogue.test.ts` her derlemede doğrular).
 *
 * Kredi başına fiyat, paket büyüdükçe düşer (50 → 500).
 */
export const TOPUP_PACKS = [
  // En küçük paket 50 kredidir (2026-12-01); 1 ve 5 kredilik paketler kaldırıldı.
  { id: "ai-50", credits: 50, priceUSD: 4.99, priceTRY: 359 },
  // Tek bir (en uzun belge dahil) sözleşme denetimini karşılayan en küçük paket.
  { id: "ai-125", credits: 125, priceUSD: 10.49, priceTRY: 759 },
  { id: "ai-150", credits: 150, priceUSD: 11.99, priceTRY: 869, popular: true },
  { id: "ai-500", credits: 500, priceUSD: 29.99, priceTRY: 2299 },
] as const;

/**
 * CV GEÇİŞİ — tüm CV şablonlarını SÜRELİ açan tek seferlik ürün (abonelik DEĞİL, yenilenmez).
 *
 * NEDEN: Rakipler (Zety, Resume.io) ucuz deneme + pahalı otomatik yenileme satar ve en çok
 * şikâyeti buradan alır. Biz "bir kez öde, bitir, git" diyen kullanıcıya yenilemesiz kısa geçiş
 * satarız; abone olmak isteyen zaten Pro'ya geçer (Pro/Business tüm şablonları süresiz açar).
 * Cihazda çalıştığı için marjinal maliyet SIFIRDIR → fiyat değer bazlıdır, maliyet bazlı değil.
 * TL fiyat KDV dahildir. Fiyatlar tek yerden değişir; ücretsiz şablon sayısı frontend'dedir.
 */
export const CV_PASSES = [
  { id: "cv-24h", hours: 24, priceUSD: 2.99, priceTRY: 49 },
  { id: "cv-7d", hours: 168, priceUSD: 5.99, priceTRY: 99, popular: true },
] as const;

export function cvPassById(id: string) {
  return CV_PASSES.find((p) => p.id === id) ?? null;
}

/** CV Geçişi için ödeme sağlayıcısına gidecek tutar (kredi paketiyle AYNI KDV kuralı). */
export function cvPassCheckoutAmount(
  pass: { priceTRY: number; priceUSD: number },
  isForeign: boolean,
): { currency: "TRY" | "USD"; amount: string } {
  return topupCheckoutAmount(pass, isForeign);
}

/** Geçiş bitiş zamanı: süre, hâlâ geçerli bir geçişin ÜSTÜNE eklenir (üst üste satın almak süre kaybettirmez). */
export function cvPassNewExpiry(current: Date | null | undefined, hours: number, nowMs: number = Date.now()): Date {
  const base = Math.max(nowMs, current?.getTime() ?? 0);
  return new Date(base + hours * 3_600_000);
}

/** Fatura kalemi adı. */
export function cvPassInvoiceLabel(pass: { hours: number }): string {
  return pass.hours >= 168 ? "CV Şablon Geçişi (7 gün)" : `CV Şablon Geçişi (${pass.hours} saat)`;
}

/**
 * SÖZLEŞME DENETÇİSİ hak bedeli ve maliyet modeli.
 *
 * ÖLÇÜM: 3,7 bin karakterlik tuzaklı örnek sözleşmede, claude-opus-5-5 ile 4 aşama
 * (ön tarama + iki paralel analiz + 16 resmî-kaynak araması + denetim) ≈ 117 bin giriş +
 * 54 bin çıkış token + 40 arama ≈ 2,1 $. Maliyetin çoğu çıktıdır (belge uzunluğundan
 * bağımsız); belge uzadıkça yalnızca giriş payı artar: en uzun belgede (240 bin karakter)
 * ~3 $ tahmin edilir (UZUN BELGE ÖLÇÜLMEDİ — gerçek kullanım günlüğüyle doğrulanmalı).
 *
 * Hak bedeli, en ucuz paketin (500 kredi) kredi başı fiyatında bile %55 marj bırakacak
 * şekilde seçildi; bu yüzden basit araçların aylık hakkından DÜŞMEZ, yalnız kredi geçer.
 */
export const CONTRACT_AUDIT = {
  baseCredits: 85,
  charsPerCredit: 6_500,
  minCredits: 85,
  maxCredits: 122,
  /** Küçük belgede ölçülen maliyet (USD). */
  costUsdSmall: 2.1,
  /** Belge uzadıkça eklenen (giriş) maliyet: 1000 karakter başına USD. */
  costUsdPerThousandChars: 0.0038,
} as const;

/** Bir sözleşme denetiminin kredi bedeli (belge uzunluğuna göre). */
export function contractAuditCredits(chars: number): number {
  const c = CONTRACT_AUDIT;
  const raw = c.baseCredits + Math.ceil(Math.max(0, chars) / c.charsPerCredit);
  return Math.min(c.maxCredits, Math.max(c.minCredits, raw));
}

/** Tahmini gerçek maliyet (USD) — marj testi ve kalibrasyon için. */
export function contractAuditCostUsd(chars: number): number {
  return CONTRACT_AUDIT.costUsdSmall + (Math.max(0, chars) / 1000) * CONTRACT_AUDIT.costUsdPerThousandChars;
}

/**
 * SÖZLEŞME DENETÇİSİ — HIZLI TARAMA: tek geçiş, mevzuat araması yok, en çok 8 bulgu.
 *
 * ÖLÇÜM (2026-10-02, 5 sayfalık örnek, claude-opus-5-5): ~11 bin giriş + ~7,3 bin çıkış
 * token ≈ 0,19 $ ve ~66 sn — tam denetimin (~2,3 $) yaklaşık on ikide biri. Belge uzadıkça
 * yalnız giriş payı artar (uzun belge ÖLÇÜLMEDİ; 240 bin karakterde ~0,45 $ tahmin).
 *
 * Basit bir araçtan (~0,035 $) pahalı olduğu için birkaç hak harcar: basit araçlar gibi önce
 * AYLIK HAKTAN, hak bitince krediden düşer (tam denetimden farkı bu). Bedel, en ucuz paketin
 * kredi başı fiyatında bile %55 marj bırakacak şekilde seçildi; plan testindeki "hak başı
 * 0,035 $" varsayımıyla da maliyetini aşmaz (20 hak × 0,035 $ ≥ 0,45 $).
 */
export const QUICK_SCAN = {
  baseCredits: 8,
  charsPerStep: 20_000,
  maxCredits: 20,
  /** Küçük belgede ölçülen maliyet (USD). */
  costUsdSmall: 0.19,
  /** Belge uzadıkça eklenen (giriş) maliyet: 1000 karakter başına USD. */
  costUsdPerThousandChars: 0.0011,
} as const;

/** Bir hızlı taramanın hak/kredi bedeli (belge uzunluğuna göre). */
export function quickScanCredits(chars: number): number {
  const q = QUICK_SCAN;
  return Math.min(q.maxCredits, q.baseCredits + Math.floor(Math.max(0, chars) / q.charsPerStep));
}

/** Tahmini gerçek maliyet (USD) — marj testi ve kalibrasyon için. */
export function quickScanCostUsd(chars: number): number {
  return QUICK_SCAN.costUsdSmall + (Math.max(0, chars) / 1000) * QUICK_SCAN.costUsdPerThousandChars;
}


/* ------------------------------------------------------------------------------------------------
 * PLAN MERDİVENİ (2026-12-14, PLAN_ARAC_ONERISI.md bölüm 4 ve 6) — yeni sınır türleri.
 * Ön yüz kopyası: web/frontend/src/lib/planTiers.ts (`plan-limits-sync.test.ts` denetler).
 * İlke: engelleme yok. Sınır aşılınca ilk N dosya/sayfa işlenir, yanında sade bir "Paketleri gör" bilgisi çıkar.
 * ---------------------------------------------------------------------------------------------- */

/** Kademe: oturumsuz ziyaretçi + paketler. */
export type TierId = "GUEST" | CataloguePlanId;

export const TIER_ORDER: readonly TierId[] = ["GUEST", "FREE", "STARTER", "PLUS", "PRO", "BUSINESS"];

/** PDF Birleştir: tek seferde birleştirilecek dosya sayısı. */
export const MERGE_FILE_LIMITS: Record<TierId, number> = { GUEST: 10, FREE: 25, STARTER: 50, PLUS: 100, PRO: 250, BUSINESS: 500 };
/** Görselden PDF: tek PDF'e konacak görsel sayısı. */
export const IMAGE_TO_PDF_LIMITS: Record<TierId, number> = { GUEST: 20, FREE: 50, STARTER: 100, PLUS: 200, PRO: 500, BUSINESS: 500 };

/** OCR / Aranabilir PDF / Resimden Yazıya: belge başına sayfa. Misafir OCR'da zaten üyelik ister (0). */
export const OCR_PAGE_LIMITS: Record<TierId, number> = { GUEST: 0, FREE: 10, STARTER: 30, PLUS: 100, PRO: 300, BUSINESS: 300 };
/** Yapay zekâ araçları: belge başına sayfa (ücretsiz üyede 3 hediye hak için). Misafir yapay zekâda üyelik ister (0). */
export const AI_DOC_PAGE_LIMITS: Record<TierId, number> = { GUEST: 0, FREE: 20, STARTER: 50, PLUS: 150, PRO: 400, BUSINESS: 400 };

/** Resim Büyütme en yüksek katsayı (misafir ve ücretsiz üye 2x). */
export const UPSCALE_MAX_FACTOR: Record<TierId, number> = { GUEST: 2, FREE: 2, STARTER: 4, PLUS: 8, PRO: 8, BUSINESS: 8 };

/** Sıkıştırmada 'hedef boyut' (örn. 200 KB) ve QR yüksek çözünürlük/vektör indirme için en düşük paket. */
export const TARGET_SIZE_MIN_PLAN: CataloguePlanId = "STARTER";
export const QR_HIGHRES_MIN_PLAN: CataloguePlanId = "STARTER";

/** Kolaj: her fotoğraf sayısı için gösterilen yerleşim (şablon) sayısı. Ücretsiz 2, Başlangıç ve üstü hepsi. */
export const COLLAGE_LAYOUT_LIMITS: Record<TierId, number> = { GUEST: 2, FREE: 2, STARTER: 99, PLUS: 99, PRO: 99, BUSINESS: 99 };

/** Video araçları (sıkıştırma/biçim/kesme) ve ses araçları için süre (dk) ve çözünürlük (en çok yükseklik px) sınırı. null = sınırsız. */
export type MediaDurationLimit = { maxMinutes: number | null; maxHeightPx: number | null };
export const VIDEO_DURATION_LIMITS: Record<TierId, MediaDurationLimit> = {
  GUEST: { maxMinutes: 5, maxHeightPx: 720 },
  FREE: { maxMinutes: 15, maxHeightPx: 1080 },
  STARTER: { maxMinutes: 60, maxHeightPx: 1080 },
  PLUS: { maxMinutes: 120, maxHeightPx: 2160 },
  PRO: { maxMinutes: null, maxHeightPx: 2160 },
  BUSINESS: { maxMinutes: null, maxHeightPx: 2160 },
};
export const AUDIO_DURATION_LIMITS: Record<TierId, MediaDurationLimit> = {
  GUEST: { maxMinutes: 10, maxHeightPx: null },
  FREE: { maxMinutes: 30, maxHeightPx: null },
  STARTER: { maxMinutes: 120, maxHeightPx: null },
  PLUS: { maxMinutes: null, maxHeightPx: null },
  PRO: { maxMinutes: null, maxHeightPx: null },
  BUSINESS: { maxMinutes: null, maxHeightPx: null },
};

/**
 * AYDA 1 DENEME: ücretsiz üyenin kilitli Başlangıç araçlarını ayda bir kez çalıştırıp indirmesi.
 * Anahtarlar sunucu araç kimlikleridir; "ai-photo-studio" AI Fotoğraf Stüdyosu denemesidir (küçük çözünürlük, filigran YOK).
 */
export const MONTHLY_TRIAL_TOOLS = [
  "grayscale-pdf",
  "resize-pdf",
  "flip-pdf",
  "alternate-mix-pdf",
  "deskew-pdf",
  "pdf-yatay-yap",
  "pdf-tablo-buyut",
  "flatten-pdf",
  "excel-to-pdf",
  "pdf-to-excel",
  "encrypt",
  "page-numbers",
  "watermark",
  "extract-images",
  "ai-photo-studio",
] as const;
export type MonthlyTrialTool = (typeof MONTHLY_TRIAL_TOOLS)[number];
/** Ücretsiz üye ayda bu kadar deneme yapar (araç başına). */
export const MONTHLY_TRIAL_PER_TOOL = 1;
/** AI Fotoğraf Stüdyosu denemesinde çıktının en uzun kenarı (piksel): küçük çözünürlük, filigran YOK. Ön yüz kopyası: planTiers.ts. */
export const STUDIO_TRIAL_MAX_SIDE_PX = 800;
/** Stüdyonun sunucu araç kimliği (deneme sayacı bu adla tutulur). */
export const PHOTO_STUDIO_TOOL_ID = "ai-photo-studio";

export function isMonthlyTrialTool(toolId: string): toolId is MonthlyTrialTool {
  return (MONTHLY_TRIAL_TOOLS as readonly string[]).includes(toolId);
}

/** Paket kimliğini (veya boş = ziyaretçi) kademeye çevirir. Bilinmeyen değer ücretsiz üye sayılır. */
export function tierOf(plan: string | null | undefined): TierId {
  const p = (plan ?? "").toUpperCase();
  if (!p) return "GUEST";
  return (TIER_ORDER as readonly string[]).includes(p) ? (p as TierId) : "FREE";
}

export const mergeFileLimit = (plan: string | null | undefined): number => MERGE_FILE_LIMITS[tierOf(plan)];
export const imageToPdfLimit = (plan: string | null | undefined): number => IMAGE_TO_PDF_LIMITS[tierOf(plan)];
/** OCR belge sayfa sınırı; 0 = üyelik ister (misafir). */
export const ocrPageLimit = (plan: string | null | undefined): number => OCR_PAGE_LIMITS[tierOf(plan)];
/** Yapay zekâ belge sayfa sınırı; 0 = üyelik ister (misafir). */
export const aiDocPageLimit = (plan: string | null | undefined): number => AI_DOC_PAGE_LIMITS[tierOf(plan)];
export const upscaleMaxFactor = (plan: string | null | undefined): number => UPSCALE_MAX_FACTOR[tierOf(plan)];
export const collageLayoutLimit = (plan: string | null | undefined): number => COLLAGE_LAYOUT_LIMITS[tierOf(plan)];
export const videoDurationLimit = (plan: string | null | undefined): MediaDurationLimit => VIDEO_DURATION_LIMITS[tierOf(plan)];
export const audioDurationLimit = (plan: string | null | undefined): MediaDurationLimit => AUDIO_DURATION_LIMITS[tierOf(plan)];

/** Verilen paket, en düşük gereken pakete ulaşıyor mu? (ziyaretçi hiçbirine ulaşmaz) */
export function planAtLeast(plan: string | null | undefined, min: CataloguePlanId): boolean {
  return TIER_ORDER.indexOf(tierOf(plan)) >= TIER_ORDER.indexOf(min) && tierOf(plan) !== "GUEST";
}
/** Sıkıştırmada hedef boyut (örn. 200 KB) bu pakette açık mı? Hazır 3 seviye herkese açıktır. */
export const canUseTargetSize = (plan: string | null | undefined): boolean => planAtLeast(plan, TARGET_SIZE_MIN_PLAN);
export const canUseQrHighRes = (plan: string | null | undefined): boolean => planAtLeast(plan, QR_HIGHRES_MIN_PLAN);
/** Toplu işlem: tek seferde kaç dosya (cihaz araçları dahil). Ziyaretçi ve ücretsiz üye 1. */
export const deviceBatchLimit = (plan: string | null | undefined): number => {
  const t = tierOf(plan);
  return t === "GUEST" ? 1 : Math.max(1, PLAN_LIMITS[t].batchLimit);
};
