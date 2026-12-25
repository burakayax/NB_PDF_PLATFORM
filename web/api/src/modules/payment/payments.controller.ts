import type { Request, Response } from "express";
import { z } from "zod";
import { BUSINESS_TEAM, SHORT_PASS, YEARLY_BILLING_PLANS, netFromGrossTry, type PaidPlanId } from "../../lib/plan-catalogue.js";
import { shortPassOpen } from "../../lib/feature-switches.js";
import { noRefundConsentOk, shortPassBlockReason, shortPassConsentOk } from "../../lib/short-pass.js";
import { getPriceBook } from "./payment-pricing.js";
import { HttpError } from "../../lib/http-error.js";
import { getPaymentClientIp } from "../../middleware/api-security.middleware.js";
import { createPaymentCheckoutSession } from "./payment.service.js";
import { resolvePurchaser } from "../../lib/purchaser.js";
import { isCheckoutCurrency, type CheckoutCurrency } from "./pricing-matrix.js";
import { prisma } from "../../lib/prisma.js";
import { getSeatQuote, monthSeatQuote, SEAT_MIN_BILLED_DAYS, type SeatQuote } from "../../lib/seat-pricing.js";
import { memberSeatCapacity, totalExtraSeats } from "../../lib/team-entitlement.js";
import { COUPON_HELD_MESSAGE, validateCouponForUser } from "../coupon/coupon.service.js";

const planPaymentBodySchema = z.object({
  planId: z.enum(["STARTER", "PLUS", "PRO", "BUSINESS"]),
  currency: z.enum(["TRY", "USD", "EUR"]).optional().default("TRY"),
  billingCycle: z.enum(["MONTHLY", "YEARLY"]).optional().default("MONTHLY"),
  couponCode: z.string().optional().nullable(),
  /** Ek koltuk: 5 dahil + en çok 45 ek = 50 kişi (BUSINESS_TEAM.maxExtraSeats); fazlası özel teklif. */
  extraSeats: z.number().int().min(0).max(BUSINESS_TEAM.maxExtraSeats).optional().default(0),
  seatsOnly: z.boolean().optional().default(false),
  /** Yalnız koltuk alımında süre: 1 ay ya da paket bitimine kadar. */
  seatTerm: z.enum(["MONTH", "PERIOD"]).optional().default("PERIOD"),
  /** Ödeme penceresinde çıkış-niyeti (exit-intent) indirimini uygula. Sunucu uygunluğu yeniden doğrular. */
  applyExitIntentDiscount: z.boolean().optional().default(false),
  /** 7 Günlük Geçiş (tek seferlik, yenilenmez, iade edilmez Plus). Yalnız planId=PLUS, aylık, TL. */
  shortPass: z.boolean().optional().default(false),
  /** 7 Günlük Geçiş'te ödeme anındaki açık onay: sözleşme + "yenilenmez, iade edilmez, cayma hakkından feragat". */
  consent: z.unknown().optional(),
});

/**
 * Çıkış-niyeti (exit-intent) indirimi — kullanıcı ödeme penceresini kapatmaya
 * çalıştığında sunulan, araştırmaya dayalı SABİT oran. Admin kuponlarından
 * tamamen bağımsızdır (couponId=null ile işlenir, CouponUse kaydı oluşmaz).
 *
 * Oran neden %15: exit-intent indirimleri tipik %10–15 bandında en iyi geri
 * kazanımı verir; %10 kolay göz ardı edilir, %20+ kullanıcıyı "her zaman
 * indirim bekle" davranışına iter. İlk-satışa kilitlendiği için (aşağıdaki
 * uygunluk kuralı) %15 hem ikna edici hem suistimale kapalıdır.
 */
export const EXIT_INTENT_DISCOUNT_PERCENT = 15;

/**
 * Suistimal engeli: indirim YALNIZCA ilk ücretli satışta verilir.
 * Kullanıcı FREE planda olmalı ve daha önce tamamlanmış bir ödemesi olmamalı.
 * Böylece kullanıcı pencereyi tekrar tekrar açıp indirimi sömüremez; ödeme
 * gerçekleştiğinde (ilk kez) hak biter.
 */
export async function getExitIntentEligibility(
  userId: string,
): Promise<{ eligible: boolean; discountPercent: number }> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { plan: true },
  });
  if (!user || user.plan !== "FREE") {
    return { eligible: false, discountPercent: 0 };
  }
  // Iadesi yapilmis odeme de "satis yapildi" sayilir: iade sonrasi plan FREE'ye doner,
  // ama ilk-satis indirimi ikinci kez verilmez.
  const priorPaid = await prisma.paymentCheckout.count({
    where: { userId, OR: [{ status: { in: ["completed", "refunded"] } }, { refundedAt: { not: null } }] },
  });
  if (priorPaid > 0) {
    return { eligible: false, discountPercent: 0 };
  }
  return { eligible: true, discountPercent: EXIT_INTENT_DISCOUNT_PERCENT };
}

/** GET /api/payments/exit-intent-offer — istemci teklifi göstermeden önce uygunluğu sorar. */
export async function getExitIntentOfferController(request: Request, response: Response): Promise<void> {
  const userId = request.authUser?.id;
  if (!userId) {
    throw new HttpError(401, "Authentication is required.");
  }
  const offer = await getExitIntentEligibility(userId);
  response.status(200).json(offer);
}

/** Extra seat monthly prices (net, excluding VAT) */
/**
 * ÖDENECEK TUTARLAR — tamamı `lib/plan-catalogue.ts`'ten okunur.
 *
 * TL tarafında katalog KDV DAHİL tutarı tutar; iyzico'ya KDV hariç (net) tutar
 * gitmeli ve `buildCheckoutPricing` KDV'yi geri ekleyerek aynı brüt tutara
 * ulaşmalıdır. Bu çevrim burada yapılır ki müşterinin gördüğü rakamla
 * kartından inen rakam birebir aynı olsun.
 *
 * USD tarafında ihracat istisnası nedeniyle KDV %0'dır; net = brüt.
 */
const BASKET_NAMES_TR: Record<"STARTER" | "PLUS" | "PRO" | "BUSINESS", string> = {
  STARTER: "PDF PLATFORM Başlangıç",
  PLUS: "PDF PLATFORM Plus",
  PRO: "PDF PLATFORM Pro",
  BUSINESS: "PDF PLATFORM İşletme",
};

/** TC Kimlik No algoritması — 11 hane checksum doğrulaması */
function isValidTckn(tckn: string): boolean {
  if (!tckn || tckn.length !== 11 || !/^\d{11}$/.test(tckn) || tckn[0] === "0") return false;
  const d = tckn.split("").map(Number);
  const d10 = ((d[0] + d[2] + d[4] + d[6] + d[8]) * 7 - (d[1] + d[3] + d[5] + d[7])) % 10;
  return d10 === d[9] && (d[0]+d[1]+d[2]+d[3]+d[4]+d[5]+d[6]+d[7]+d[8]+d[9]) % 10 === d[10];
}

/** Onayın ödeme başlatmaya kadar geçerli sayıldığı süre (fatura adımı ödemenin hemen öncesindedir). */
const PAYMENT_CONSENT_MAX_AGE_MS = 6 * 60 * 60 * 1000;

export async function initializePaymentsController(request: Request, response: Response): Promise<void> {
  const actorId = request.authUser?.id;
  if (!actorId) {
    throw new HttpError(401, "Authentication is required.");
  }
  // Ekipte yalnız paket sahibi ya da yöneticisi alım yapar; yöneticinin alımı sahibin hesabına yazılır.
  const purchaser = await resolvePurchaser(actorId);
  const userId = purchaser.payerId;

  const parsed = planPaymentBodySchema.safeParse(request.body ?? {});
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message ?? "Invalid request body.");
  }

  const { planId, billingCycle, couponCode, seatsOnly, seatTerm, applyExitIntentDiscount, shortPass } = parsed.data;
  if (purchaser.onBehalf) {
    if (planId !== "BUSINESS") {
      throw new HttpError(403, "Yönetici olarak yalnız ekibin İşletme paketi için işlem yapabilirsiniz (ek koltuk ve yenileme).");
    }
    const payer = await prisma.user.findUnique({
      where: { id: userId },
      select: { billingAddressLine: true, city: true },
    });
    if (!payer?.billingAddressLine || !payer.city) {
      throw new HttpError(400, "Paket sahibinin fatura bilgileri eksik. Önce paket sahibi fatura bilgilerini tamamlamalıdır.");
    }
  }
  if (shortPass && (planId !== SHORT_PASS.plan || billingCycle !== "MONTHLY" || seatsOnly || parsed.data.extraSeats > 0)) {
    throw new HttpError(400, "7 Günlük Geçiş yalnızca Plus paketi için, ek koltuksuz satın alınabilir.");
  }
  // Ek koltuk yalnız Business'ta satılır.
  const extraSeats = planId === "BUSINESS" ? parsed.data.extraSeats : 0;
  let seatQuote: SeatQuote | null = null;

  // Koltuk tavanı (5 dahil + en çok 45 ek = 50 kişi). Yalnız-koltuk alımında mevcut ek koltuklarla
  // toplam da bu tavanı aşamaz; ekibi olmayan biri yalnız koltuk satın alamaz.
  if (seatsOnly) {
    if (extraSeats < 1) {
      throw new HttpError(400, "En az 1 ek koltuk seçmelisiniz.");
    }
    const ownTeam = await prisma.team.findUnique({
      where: { ownerId: userId },
      select: { extraSeats: true, seatGrants: true },
    });
    if (!ownTeam) {
      throw new HttpError(400, "Ek koltuk satın almak için önce İşletme planına sahip olmalısınız.");
    }
    // 1 aylık ya da paket bitimine kadar; ücret süreye göre hesaplanır (lib/seat-pricing.ts).
    const periodQuote = await getSeatQuote(userId);
    seatQuote = seatTerm === "MONTH" ? monthSeatQuote(periodQuote) : periodQuote;
    if (periodQuote && !seatQuote) {
      throw new HttpError(400, "Paketinizin bitmesine 30 günden az kaldı; 'paket bitimine kadar' seçeneğini kullanın.");
    }
    if (!seatQuote) {
      throw new HttpError(
        400,
        "Ek koltuk için geçerli bir İşletme döneminiz olmalı. Paketiniz bittiyse yenilerken koltuk sayısını seçebilirsiniz; özel (süresiz) paketler için bizimle iletişime geçin.",
      );
    }
    if (totalExtraSeats(ownTeam) + extraSeats > BUSINESS_TEAM.maxExtraSeats) {
      throw new HttpError(
        400,
        `Ekip en fazla ${BUSINESS_TEAM.maxTotalSeats} kişi olabilir (${BUSINESS_TEAM.includedSeats} dahil + ${BUSINESS_TEAM.maxExtraSeats} ek). Daha büyük ekipler için bizimle iletişime geçin.`,
      );
    }
  }

  // Business yenilemesi: koltuklar bu ödemedeki sayıya eşitlenir.
  if (!seatsOnly && planId === "BUSINESS") {
    const team = await prisma.team.findUnique({
      where: { ownerId: userId },
      include: { members: { where: { inviteStatus: "ACCEPTED" }, select: { id: true } }, seatGrants: true },
    });
    if (team?.subscriptionStatus === "ACTIVE") {
      const capacity = memberSeatCapacity({ maxSeats: team.maxSeats, extraSeats, seatGrants: team.seatGrants });
      if (team.members.length > capacity) {
        throw new HttpError(
          400,
          `Ekibinizde ${team.members.length} üye var. En az ${team.members.length - memberSeatCapacity({ maxSeats: team.maxSeats, extraSeats: 0, seatGrants: team.seatGrants })} ek koltuk seçin ya da önce üye çıkarın.`,
        );
      }
      // Dönem sürerken koltuk ARTIRMA buradan yapılamaz: yeni koltuk, ödenmemiş kalan günlerde de açılırdı.
      const running = await getSeatQuote(userId);
      if (running && running.remainingDays > SEAT_MIN_BILLED_DAYS && extraSeats > team.extraSeats) {
        throw new HttpError(
          400,
          `Süren bir döneminiz var. Koltuk eklemek için Ekip sayfasındaki "Ekibi Büyüt" düğmesini kullanın; yenilemede en çok ${team.extraSeats} ek koltuk seçebilirsiniz.`,
        );
      }
    }
  }

  // Mesafeli Sözleşmeler Yönetmeliği m.7/1: ön bilgilerin edinildiği teyit edilmeden sözleşme
  // kurulmuş sayılmaz. Ekrandaki kontrol atlatılabildiği için onay kaydı SUNUCUDA da aranır.
  const consent = await prisma.user.findUnique({
    // Onay, düğmeye BASAN kişiden alınır (yönetici alımında yöneticiden).
    where: { id: actorId },
    select: { distanceSalesConsentedAt: true, withdrawalWaivedAt: true, guardianDeclaredAt: true },
  });
  const consentAgeMs = consent?.distanceSalesConsentedAt
    ? Date.now() - consent.distanceSalesConsentedAt.getTime()
    : Number.POSITIVE_INFINITY;
  if (!consent?.withdrawalWaivedAt || !consent.guardianDeclaredAt || consentAgeMs > PAYMENT_CONSENT_MAX_AGE_MS) {
    throw new HttpError(
      403,
      "Ödemeden önce Ön Bilgilendirme Formu, Mesafeli Satış Sözleşmesi ve cayma hakkı onaylarının ve reşit olma/yasal temsilci beyanının verilmesi gerekir. Lütfen fatura bilgileri adımını tamamlayın.",
    );
  }
  let shortPassConsentVersion: string | null = null;
  // Başlangıç paketi (2026-12-15 sonrası) iade garantisi dışıdır: açık onay sunucuda da zorunlu.
  const starterNoRefund = !shortPass && !seatsOnly && planId === "STARTER";
  if (starterNoRefund) {
    const c = noRefundConsentOk(parsed.data.consent, "iadesiz");
    if (!c.ok) {
      throw new HttpError(403, "Başlangıç paketi iade edilmez. Satın almadan önce “hemen başlasın, cayma hakkımdan feragat ediyorum, iade edilmez” onayını işaretlemeniz gerekir.");
    }
    shortPassConsentVersion = c.documentVersion;
  }
  if (shortPass) {
    const actor = await prisma.user.findUnique({ where: { id: actorId }, select: { role: true } });
    if (!(await shortPassOpen()) && actor?.role !== "ADMIN") {
      throw new HttpError(403, "7 Günlük Geçiş şu anda satışta değil.");
    }
    const consentCheck = shortPassConsentOk(parsed.data.consent);
    if (!consentCheck.ok) {
      throw new HttpError(
        403,
        "7 Günlük Geçiş için “hemen başlamasını istiyorum, cayma hakkımdan feragat ediyorum; yenilenmez ve iade edilmez” onayını işaretlemeniz gerekir.",
      );
    }
    shortPassConsentVersion = consentCheck.documentVersion;
    const buyer = await prisma.user.findUnique({
      where: { id: userId },
      select: { plan: true, billingCountryCode: true, isTeamMember: true, organization: true },
    });
    const block = shortPassBlockReason({
      userPlan: buyer?.plan,
      organization: buyer?.organization ?? null,
      isTeamMember: buyer?.isTeamMember === true,
      couponCode,
      applyExitIntentDiscount,
      currency: parsed.data.currency,
      billingCountryCode: buyer?.billingCountryCode,
    });
    if (block) throw new HttpError(400, block);
  }
  const rawCurrency = parsed.data.currency;
  // EUR: iyzico USD fiyat bandıyla işler; kullanıcıya fiyat ekranda EUR olarak gösterilir
  // ama ödeme teknik olarak USD üzerinden gerçekleşir. Bu durum checkout sayfasında
  // ve fatura üzerinde açıkça belirtilir.
  const checkoutCurrency: CheckoutCurrency = rawCurrency === "EUR" ? "USD" : (rawCurrency as CheckoutCurrency);
  const displayCurrency = rawCurrency; // Kullanıcıya gösterim için orijinal para birimi

  // Güvenlik: USD ödeme + TR fatura adresi → bloke et.
  // TR fatura adresli kullanıcılar TRY kanalını kullanmalıdır.
  if (checkoutCurrency !== "TRY") {
    if (userId) {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { billingCountryCode: true },
      });
      const billingCountry = (user?.billingCountryCode ?? "").toUpperCase().trim();
      if (!billingCountry || billingCountry === "TR") {
        throw new HttpError(
          400,
          "Türkiye fatura adresli hesaplar TRY ödeme kanalını kullanmalıdır. " +
          "Lütfen TRY seçeneğiyle devam edin veya yurt dışı fatura adresinizi güncelleyin.",
        );
      }
    }
  }

  const isYearly = billingCycle === "YEARLY";
  // Satılmayan bir döngü için ödeme başlatılmaz: Başlangıç yalnızca
  // aylıktır ve ekranda yıllık seçeneği hiç gösterilmez.
  if (isYearly && !YEARLY_BILLING_PLANS.includes(planId)) {
    throw new HttpError(400, "Bu pakette yıllık ödeme seçeneği bulunmuyor. Lütfen aylık seçeneğiyle devam edin.");
  }
  // TL: ana sayfada GÖRÜLEN fiyat yönetim panelindeki (Paketler) tutardır; ödeme de
  // AYNI tutarı çekmeli. Panel yalnız Pro aylık/yıllık ve Business aylık için
  // tutar girilmesine izin verir; Business yıllığı sabit tutardır. Panelde
  // elle girilmemişse bu değerler katalogla birebir aynıdır.
  // Fiyatlar yönetim panelindeki FİYAT DEFTERİNDEN (varsayılan: plan-catalogue.ts) okunur;
  // ekranda görülen tutar ile tahsil edilen tutar aynı kaynaktan gelir.
  const book = await getPriceBook();
  let priceObj: { monthly: string; yearly: string };
  if (checkoutCurrency === "USD") {
    priceObj = { monthly: book.plans[planId].usdMonthly, yearly: book.plans[planId].usdYearly };
  } else {
    priceObj = {
      monthly: netFromGrossTry(book.plans[planId].tryGrossMonthly),
      yearly: netFromGrossTry(book.plans[planId].tryGrossYearly),
    };
  }
  if (shortPass) {
    // Tek fiyat kaynağı: katalogdaki 7 günlük bilet fiyatı (KDV dahil → net).
    priceObj = { monthly: netFromGrossTry(SHORT_PASS.tryGross), yearly: netFromGrossTry(SHORT_PASS.tryGross) };
  }
  const seatUnitPrice =
    checkoutCurrency === "USD"
      ? Number.parseFloat(book.extraSeat.usdMonthly)
      : Number.parseFloat(netFromGrossTry(book.extraSeat.tryGrossMonthly));
  const seatMonthlyTotal = (extraSeats ?? 0) * seatUnitPrice;
  // Koltukta indirim yoktur: yıllıkta aylık tutar × 12. Dönem içi alımda kalan gün katsayısı.
  const seatTotal = seatQuote
    ? Math.round(seatMonthlyTotal * seatQuote.factor * 100) / 100
    : isYearly
      ? Math.round(seatMonthlyTotal * 12 * 100) / 100
      : seatMonthlyTotal;
  // seatsOnly=true: mevcut Business sahibi sadece ek koltuk satın alıyor
  const basePriceNum = seatsOnly
    ? seatTotal
    : parseFloat(isYearly ? priceObj.yearly : priceObj.monthly) + seatTotal;
  const originalBasePrice = basePriceNum.toFixed(2);
  let basePrice = originalBasePrice;

  let appliedCouponId: string | null = null;
  let appliedDiscountPercent: number | null = null;

  // Kupon varsa doğrula ve KDV matrahına (net fiyat) uygula.
  // PLAN_PRICES_* değerleri KDV hariç (net) fiyatlardır.
  // KDV Kanunu Md.25: iskonto faturada gösterilmeli ve matrahtan düşülür.
  if (couponCode?.trim()) {
    const v = await validateCouponForUser(couponCode, userId);
    if (!v.ok) {
      throw new HttpError(
        400,
        v.reason === "limit"
          ? "Bu promosyon kodunun kullanım limitine ulaştınız."
          : v.reason === "held"
            ? COUPON_HELD_MESSAGE
            : "Geçersiz veya pasif promosyon kodu.",
      );
    }
    appliedCouponId = v.coupon.id;
    appliedDiscountPercent = v.coupon.discountPercent;
    const netPrice = parseFloat(basePrice);
    const discountedNet = Math.round(netPrice * (1 - v.coupon.discountPercent / 100) * 100) / 100;
    basePrice = Math.max(discountedNet, 0.01).toFixed(2);
  } else if (applyExitIntentDiscount && !seatsOnly) {
    // Çıkış-niyeti indirimi — kupon YOKSA ve kullanıcı uygunsa uygulanır.
    // Kupon ile asla birlikte (stacking) çalışmaz; couponId=null kalır.
    const elig = await getExitIntentEligibility(userId);
    if (elig.eligible && elig.discountPercent > 0) {
      appliedDiscountPercent = elig.discountPercent;
      const netPrice = parseFloat(basePrice);
      const discountedNet = Math.round(netPrice * (1 - elig.discountPercent / 100) * 100) / 100;
      basePrice = Math.max(discountedNet, 0.01).toFixed(2);
    }
  }

  // TC Kimlik No isteğe bağlı: kayıtlı numara geçersizse temizlenir (ödeme engellenmez)
  if (checkoutCurrency === "TRY") {
    const invoiceUser = await prisma.user.findUnique({
      where: { id: userId },
      select: { tcKimlikNo: true, invoiceType: true },
    });
    const isIndividual = (invoiceUser?.invoiceType ?? "individual") !== "corporate";
    if (isIndividual && invoiceUser?.tcKimlikNo) {
      try {
        const { decryptField } = await import("../../lib/encryption.js");
        const tc = decryptField(invoiceUser.tcKimlikNo);
        if (!isValidTckn(tc)) {
          // T.C. Kimlik No isteğe bağlıdır: geçersiz kayıtlı numara ödemeyi ENGELLEMEZ; silinir ve fatura
          // nihai tüketici (11111111111) adına kesilir. (Geçersiz numara BirFatura'da faturayı da bozardı.)
          await prisma.user.update({ where: { id: userId }, data: { tcKimlikNo: null } });
        }
      } catch (err) {
        if (err instanceof HttpError) throw err;
        // Decrypt hatası — TC doğrulanamadı, geçişe izin ver
      }
    }
  }

  // basePrice KDV hariç (net) fiyattır; createPaymentCheckoutSession içinde
  // buildCheckoutPricing KDV'yi ekler ve iyzico'ya gross gönderir.
  const priceTryOverride = basePrice;
  const billing = (seatQuote ? seatQuote.yearly : isYearly) ? "annual" : "monthly";
  const subscriptionDaysOverride = shortPass ? SHORT_PASS.days : seatQuote ? seatQuote.billedDays : isYearly ? 365 : 30;

  const session = await createPaymentCheckoutSession({
    userId,
    plan: planId,
    billing,
    clientIp: getPaymentClientIp(request),
    priceTryOverride,
    checkoutCurrency,
    subscriptionDaysOverride,
    basketItemName: shortPass
      ? "PDF PLATFORM Plus 7 Günlük Geçiş (7 gün, tek seferlik)"
      : seatsOnly
      ? undefined
      : `${BASKET_NAMES_TR[planId]}${(extraSeats ?? 0) > 0 ? ` + ${extraSeats} Ek Koltuk` : ""} (${isYearly ? "1 yıl" : "1 ay"})`, // seatsOnly: basket adı payment.service içinde otomatik üretilir
    couponId: appliedCouponId,
    discountPercent: appliedDiscountPercent,
    // İskonto uygulandıysa (kupon VEYA exit-intent) liste fiyatını gönder → faturada iskonto satırı.
    originalNetAmount: appliedDiscountPercent != null ? originalBasePrice : null,
    extraSeats: extraSeats ?? 0,
    seatsOnly: seatsOnly ?? false,
    seatTerm: seatsOnly ? seatTerm : null,
    purchasedByUserId: purchaser.onBehalf ? actorId : null,
    // Bilette onay düğmeye basıldığı AN kaydedilir (cayma feragati + yenilenmez/iade edilmez); yalnız tek ödemenin kanıtıdır.
    noRefund: shortPass || starterNoRefund,
    ...(shortPassConsentVersion
      ? { purchaseConsent: { documentVersion: shortPassConsentVersion, at: new Date(), guardianDeclaredAt: consent.guardianDeclaredAt } }
      : {}),
  });

  response.status(200).json({
    mode: "iyzico",
    token: session.token,
    checkoutFormContent: session.checkoutFormContent,
    paymentPageUrl: session.paymentPageUrl,
    conversationId: session.conversationId,
  });
}

/**
 * GET /api/payments/pricing — herkese açık, GEÇERLİ plan fiyatları.
 *
 * Fiyatlar `lib/plan-catalogue.ts`'ten (TL'de yönetim panelindeki Pro/Business tutarlarıyla) okunur;
 * ekranda görülen ve ödemede çekilen tutarla birebir aynıdır. TL fiyatlar KDV DAHİLDİR. Döviz
 * fiyatlarında KDV, ihracat istisnası kapalıyken ödeme ekranında eklenir (bkz. `lib/vat.ts`).
 * (Eskiden burada kullanımdan kalkmış "tier" fiyatları dönüyordu: 149/399/699 ₺.)
 */
export async function getPaymentsPricingPublicController(request: Request, response: Response): Promise<void> {
  const raw = request.query.currency;
  let c: CheckoutCurrency = "TRY";
  if (typeof raw === "string" && isCheckoutCurrency(raw)) {
    c = raw;
  }
  const book = await getPriceBook();
  const plans = (["STARTER", "PLUS", "PRO", "BUSINESS"] as const).map((id) => {
    const row = book.plans[id];
    const yearlyOk = YEARLY_BILLING_PLANS.includes(id);
    if (c === "TRY") return { id, monthly: row.tryGrossMonthly, yearly: yearlyOk ? row.tryGrossYearly : null };
    // EUR ekranda gösterilir ama ödeme USD bandıyla işlenir (bkz. initializePaymentsController).
    return { id, monthly: row.usdMonthly, yearly: yearlyOk ? row.usdYearly : null };
  });
  response.status(200).json({
    currency: c,
    vatIncluded: c === "TRY",
    plans,
    extraSeatMonthly: c === "TRY" ? book.extraSeat.tryGrossMonthly : book.extraSeat.usdMonthly,
  });
}
