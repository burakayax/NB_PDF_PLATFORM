import { assertDemoPaymentAllowed } from "../demo/demo.payments.js";
import { convertDemoOnPurchase } from "../demo/demo.lifecycle.js";
/**
 * YEDEK sağlayıcı — `PAYMENTS_PROVIDER=iyzico` ile seçilir (varsayılan paytr).
 * Do not add new features here. See `.cursor/plans/stripe-phase-1-systemmap_*.plan.md`.
 */
import { currentYearMonth } from "../ai/ai.quota.js";
import { isAddOnCheckout } from "./subscription-period.js";
import { invoicePaymentId, subscriptionInvoiceName } from "./invoice-labels.js";
import { SEAT_MONTH_DAYS } from "../../lib/seat-pricing.js";
import { randomUUID } from "node:crypto";
import { logger } from "../../lib/file-log.js";
import type { User } from "@prisma/client";
import { env } from "../../config/env.js";
import { HttpError } from "../../lib/http-error.js";
import { logSuspiciousActivity } from "../../lib/app-logger.js";
import { prisma } from "../../lib/prisma.js";
import { COUPON_HELD_MESSAGE, isCouponStillAvailable } from "../coupon/coupon.service.js";
import { syncTeamSafely } from "../../lib/team-entitlement.js";
import { applyRefundToAccount, isShortPassCheckout, nextSubscriptionExpiry } from "./subscription-period.js";
import { hashToken } from "../../lib/token.js";
import {
  eqIyzicoMoney,
  normalizeIyzicoMoneyString,
} from "../credit-checkout/credit-pack-pricing.js";
import type { CheckoutCurrency } from "./pricing-matrix.js";
import { getPriceBook } from "./payment-pricing.js";
import { buildCheckoutPricing, resolveEffectiveCountry } from "../../lib/vat.js";
import { invoicingPaused, exportExemptionOpen, foreignPaymentsOpen, FOREIGN_PAYMENTS_CLOSED_MESSAGE } from "../../lib/feature-switches.js";
import { captureCardEvidence, CARD_COUNTRY_UNKNOWN } from "./card-evidence.service.js";
import { invoiceDelayHours, scheduleInvoiceRecord, reviewCardAtPayment, notifyInvoicePausedAtPayment } from "./invoice-schedule.service.js";
import { decryptField } from "../../lib/encryption.js";
import { createTeamForOwner } from "../team/team.service.js";
import { cvPassInvoiceLabel, cvPassNewExpiry, netFromGrossTry, PLAN_LIMITS } from "../../lib/plan-catalogue.js";
import { missingInvoiceAddressFields } from "../billing/invoice-address.js";
import { getPaytrCredentials, isPaytrSelected, startPaytrSession } from "./paytr/paytr.service.js";
import { queryPaytrStatus, requestPaytrRefund, summarizePaytrReturns, toKurus } from "./paytr/paytr.client.js";
import IyzipayImport from "iyzipay";
import iyziUtilsImport from "iyzipay/lib/utils.js";

/** iyzipay CommonJS; ESM’de default import (Node 24 + require() ile ESM karışımı ERR_AMBIGUOUS_MODULE_SYNTAX verir). */
type IyzipayCtor = {
  new (o: { apiKey: string; secretKey: string; uri: string }): {
    checkoutFormInitialize: {
      create: (
        req: Record<string, unknown>,
        cb: (err: Error | null, result: IyzicoInitResult) => void,
      ) => void;
    };
    checkoutForm: {
      retrieve: (
        req: Record<string, unknown>,
        cb: (err: Error | null, result: IyzicoRetrieveResult) => void,
      ) => void;
    };
    refund: {
      create: (
        req: Record<string, unknown>,
        cb: (err: Error | null, result: IyzicoOperationResult) => void,
      ) => void;
    };
    cancel: {
      create: (
        req: Record<string, unknown>,
        cb: (err: Error | null, result: IyzicoOperationResult) => void,
      ) => void;
    };
  };
  LOCALE: { TR: string; EN: string };
  CURRENCY: { TRY: string; USD: string; EUR: string };
  PAYMENT_GROUP: { PRODUCT: string };
  BASKET_ITEM_TYPE: { VIRTUAL: string };
};

const Iyzipay = IyzipayImport as unknown as IyzipayCtor;

const PLAN_ORG_LIMITS: Record<string, {
  dailyOperationLimit: number | null;
  monthlyOperationLimit: number;
  fileSizeLimitMB: number;
  batchLimit: number;
  watermarkEnabled: boolean;
  queuePriority: "LOW" | "MEDIUM" | "HIGH" | "HIGHEST";
}> = {
  FREE:     { ...PLAN_LIMITS.FREE,     watermarkEnabled: false, queuePriority: "LOW" },
  STARTER:  { ...PLAN_LIMITS.STARTER,  watermarkEnabled: false, queuePriority: "LOW" },
  PLUS:     { ...PLAN_LIMITS.PLUS,     watermarkEnabled: false, queuePriority: "MEDIUM" },
  PRO:      { ...PLAN_LIMITS.PRO,      watermarkEnabled: false, queuePriority: "HIGH" },
  BUSINESS: { ...PLAN_LIMITS.BUSINESS, watermarkEnabled: false, queuePriority: "HIGHEST" },
};

async function resolvePlanLimits(plan: string) {
  try {
    const config = await prisma.planConfig.findUnique({ where: { plan: plan as never } });
    if (config) {
      return {
        dailyOperationLimit: config.dailyOperationLimit ?? null,
        monthlyOperationLimit: config.monthlyOperationLimit,
        fileSizeLimitMB: config.fileSizeLimitMB,
        batchLimit: config.batchLimit,
        watermarkEnabled: config.watermarkEnabled,
        queuePriority: config.queuePriority,
      };
    }
  } catch {
    // DB'de kayıt yoksa varsayılana dön
  }
  const def = PLAN_ORG_LIMITS[plan] ?? PLAN_ORG_LIMITS["FREE"];
  return {
    dailyOperationLimit: def.dailyOperationLimit ?? null,
    monthlyOperationLimit: def.monthlyOperationLimit,
    fileSizeLimitMB: def.fileSizeLimitMB,
    batchLimit: def.batchLimit,
    watermarkEnabled: def.watermarkEnabled,
    queuePriority: def.queuePriority,
  };
}

/** Sandbox-safe dummy postal addresses required by Checkout Form validator. */
const BUYER_DUMMY_STREET =
  "Çamlıca Mah. Teknokent Bulvarı No:42 Daire:7 Üsküdar İstanbul";

function getCheckoutFormCallbackUrl(): string {
  const base = env.PAYMENT_CALLBACK_BASE_URL.replace(/\/$/, "");
  return `${base}/api/payments/callback`;
}

function normalizeCheckoutPrice(raw: string | undefined): string {
  if (!raw?.trim()) {
    throw new HttpError(500, "Checkout price missing.");
  }
  try {
    return normalizeIyzicoMoneyString(raw.trim());
  } catch {
    throw new HttpError(500, "Checkout price normalization failed.");
  }
}
const iyziUtils = iyziUtilsImport as {
  calculateHmacSHA256Signature: (params: string[], secretKey: string) => string;
};

function getIyzipay() {
  if (!env.iyzicoEnabled) {
    throw new HttpError(503, "Payment service is not configured.");
  }
  return new Iyzipay({
    apiKey: env.IYZICO_API_KEY,
    secretKey: env.IYZICO_SECRET_KEY,
    uri: env.IYZICO_URI.trim(),
  });
}

function iyzicoFx(c: CheckoutCurrency): string {
  switch (c) {
    case "TRY":
      return Iyzipay.CURRENCY.TRY;
    case "USD":
      return Iyzipay.CURRENCY.USD;
    case "EUR":
      return Iyzipay.CURRENCY.EUR;
    default: {
      const _e: never = c;
      return _e;
    }
  }
}

type IyzicoInitResult = {
  status: string;
  errorCode?: string;
  errorMessage?: string;
  errorGroup?: string;
  conversationId?: string;
  token?: string;
  signature?: string;
  checkoutFormContent?: string;
  paymentPageUrl?: string;
};

type IyzicoOperationResult = {
  status: string;
  errorCode?: string;
  errorMessage?: string;
  errorGroup?: string;
  authCode?: string;
  hostReference?: string;
};

type IyzicoRetrieveResult = {
  status: string;
  errorCode?: string;
  errorMessage?: string;
  paymentStatus?: string;
  paymentId?: string;
  currency?: string;
  basketId?: string;
  conversationId?: string;
  paidPrice?: string | number;
  price?: string | number;
  token?: string;
  signature?: string;
  fraudStatus?: number;
  binNumber?: string;
  cardAssociation?: string;
  cardType?: string;
  cardCountry?: string;
  cardFamily?: string;
  paymentItems?: Array<{
    paymentTransactionId?: string;
    itemId?: string;
    price?: string | number;
    paidPrice?: string | number;
  }>;
};

/** SDK / API may return camelCase or snake_case; normalized before signature + DB lookups. */
function extractConversationIdFromRetrieve(raw: unknown): string | undefined {
  if (!raw || typeof raw !== "object") {
    return undefined;
  }
  const o = raw as Record<string, unknown>;
  const candidates = [
    o.conversationId,
    o.conversation_id,
    o.ConversationId,
    (o as { rawResult?: unknown }).rawResult,
  ];
  for (const c of candidates) {
    if (typeof c === "string" && c.trim()) {
      return c.trim();
    }
  }
  const nested = (o.rawResult ?? o.RawResult) as
    | Record<string, unknown>
    | undefined;
  if (nested && typeof nested === "object") {
    const n = nested.conversationId ?? nested.conversation_id;
    if (typeof n === "string" && n.trim()) {
      return n.trim();
    }
  }
  return undefined;
}

function verifyInitSignature(
  conversationId: string,
  token: string,
  signature: string | undefined,
  secretKey: string,
) {
  if (!signature) {
    throw new HttpError(502, "Missing payment provider signature.");
  }
  const calculated = iyziUtils.calculateHmacSHA256Signature(
    [conversationId, token],
    secretKey,
  );
  if (calculated !== signature) {
    logSuspiciousActivity({
      type: "iyzico_signature_mismatch",
      detail: "checkoutFormInitialize",
    });
    throw new HttpError(502, "Payment response could not be verified.");
  }
}

/**
 * CF retrieve response signature uses `paidPrice` / `price` with iyzico "trailing zero" canonicalization
 * (see Response Signature Validation — same numeric form as Number.parseFloat).
 */
function normalizeMoneyFieldForRetrieveSignature(raw: unknown): string {
  if (raw === undefined || raw === null) {
    return "";
  }
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return String(raw);
  }
  const s = String(raw).trim().replace(",", ".");
  if (!s) {
    return "";
  }
  const n = Number.parseFloat(s);
  return Number.isFinite(n) ? String(n) : s;
}

function verifyRetrieveSignature(
  result: IyzicoRetrieveResult,
  secretKey: string,
) {
  const {
    paymentStatus,
    paymentId,
    currency,
    basketId,
    conversationId,
    paidPrice,
    price,
    token,
    signature,
  } = result;
  const paymentStatusStr = String(paymentStatus ?? "");
  const paymentIdStr = String(paymentId ?? "");
  const currencyStr = String(currency ?? "");
  const basketIdStr = String(basketId ?? "");
  const conversationIdStr = String(conversationId ?? "");
  const paidPriceStr = normalizeMoneyFieldForRetrieveSignature(paidPrice);
  const priceStr = normalizeMoneyFieldForRetrieveSignature(price);
  const tokenStr = String(token ?? "");
  if (!signature) {
    throw new HttpError(502, "Missing payment provider signature.");
  }
  const calculated = iyziUtils.calculateHmacSHA256Signature(
    [
      paymentStatusStr,
      paymentIdStr,
      currencyStr,
      basketIdStr,
      conversationIdStr,
      paidPriceStr,
      priceStr,
      tokenStr,
    ],
    secretKey,
  );
  if (calculated !== signature) {
    logSuspiciousActivity({
      type: "iyzico_signature_mismatch",
      detail: "checkoutForm.retrieve",
    });
    throw new HttpError(502, "Payment result could not be verified.");
  }
}

function splitBuyerName(user: User): { name: string; surname: string } {
  const first = user.firstName?.trim();
  const last = user.lastName?.trim();
  if (first && last) {
    return { name: first, surname: last };
  }
  const full = user.name?.trim() || user.email.split("@")[0] || "User";
  const parts = full.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return { name: parts[0]!, surname: parts.slice(1).join(" ") };
  }
  return { name: full, surname: "User" };
}

/**
 * Faturalandırma formu (saveBillingInfo) phone/adres/taxId alanlarını
 * "ivHex:tagHex:ctHex" formatında ŞİFRELİ saklar; auth/profil akışı ise
 * düz metin (E.164) yazar. İki olasılığı da güvenle ele al — şifreli blob'u
 * çözmeden iyzico'ya göndermek "gsmNumber 25 karakterden fazla olamaz"
 * hatasına yol açıyor (hex rakamları telefon sanılıyor).
 */
function decryptBillingField(value: string | null | undefined): string {
  const v = value?.trim();
  if (!v) return "";
  if (/^[0-9a-f]+:[0-9a-f]+:[0-9a-f]+$/i.test(v)) {
    try {
      return decryptField(v).trim();
    } catch {
      return "";
    }
  }
  return v;
}

function gsmNumberForCheckout(user: Pick<User, "phone">): string {
  const raw = decryptBillingField(user.phone);
  if (!raw) {
    return env.IYZICO_BUYER_GSM;
  }
  if (raw.startsWith("+")) {
    const digits = raw.slice(1).replace(/\D/g, "");
    return digits.length >= 10 ? `+${digits}` : env.IYZICO_BUYER_GSM;
  }
  const digitsOnly = raw.replace(/\D/g, "");
  if (digitsOnly.length === 11 && digitsOnly.startsWith("0")) {
    return `+90${digitsOnly.slice(1)}`;
  }
  if (digitsOnly.length === 10) {
    return `+90${digitsOnly}`;
  }
  return digitsOnly.length >= 10 ? `+${digitsOnly}` : env.IYZICO_BUYER_GSM;
}

/** Prefer verified billing/profile rows when initializing Checkout Form (sandbox-safe placeholders fallback). */
function buyerVenueFromUser(user: User): {
  street: string;
  city: string;
  country: string;
  zipCode: string;
  gsmNumber: string;
} {
  const street = decryptBillingField(user.billingAddressLine) || BUYER_DUMMY_STREET;
  const city = user.city?.trim() || "Istanbul";
  const country = user.country?.trim() || "Turkey";
  const zipCode = user.billingPostalCode?.trim() || "34696";
  return {
    street,
    city,
    country,
    zipCode,
    gsmNumber: gsmNumberForCheckout(user),
  };
}

function promisifyInit(
  iyzipay: ReturnType<typeof getIyzipay>,
  request: Record<string, unknown>,
): Promise<IyzicoInitResult> {
  return new Promise((resolve, reject) => {
    iyzipay.checkoutFormInitialize.create(
      request,
      (err: Error | null, result: IyzicoInitResult) => {
        if (err) {
          reject(err);
          return;
        }
        resolve(result);
      },
    );
  });
}

function promisifyRetrieve(
  iyzipay: ReturnType<typeof getIyzipay>,
  request: Record<string, unknown>,
): Promise<IyzicoRetrieveResult> {
  return new Promise((resolve, reject) => {
    iyzipay.checkoutForm.retrieve(
      request,
      (err: Error | null, result: IyzicoRetrieveResult) => {
        if (err) {
          reject(err);
          return;
        }
        resolve(result);
      },
    );
  });
}

function promisifyRefund(
  iyzipay: ReturnType<typeof getIyzipay>,
  request: Record<string, unknown>,
): Promise<IyzicoOperationResult> {
  return new Promise((resolve, reject) => {
    iyzipay.refund.create(request, (err, result) => {
      if (err) { reject(err); return; }
      resolve(result);
    });
  });
}

function promisifyCancel(
  iyzipay: ReturnType<typeof getIyzipay>,
  request: Record<string, unknown>,
): Promise<IyzicoOperationResult> {
  return new Promise((resolve, reject) => {
    iyzipay.cancel.create(request, (err, result) => {
      if (err) { reject(err); return; }
      resolve(result);
    });
  });
}

export async function createPaymentCheckoutSession(params: {
  userId: string;
  plan: "STARTER" | "PLUS" | "PRO" | "BUSINESS";
  billing: "monthly" | "annual";
  clientIp: string;
  /**
   * Yalnızca dahili (server-side) çağrılar için. Asla istemciden gelen değer geçirilmemeli.
   * İstemci tarafından gelen ödeme isteği `createPaymentBodySchema` ile doğrulanır
   * ve bu parametre hiçbir zaman istek gövdesinden alınmaz.
   */
  priceTryOverride?: string;
  /** Dahili çağrılar için para birimi; varsayılan TRY. */
  checkoutCurrency?: CheckoutCurrency;
  subscriptionDaysOverride?: number;
  /** Cart line label on iyzico basket. */
  basketItemName?: string;
  /** Kupon bilgisi — fatura iskonto ve kullanım kaydı için */
  couponId?: string | null;
  discountPercent?: number | null;
  /** İskonto öncesi KDV hariç net fiyat (fatura iskonto satırı için) */
  originalNetAmount?: string | null;
  /** Business plan için ek koltuk sayısı */
  extraSeats?: number;
  /** True: mevcut Business sahibi sadece koltuk genişletiyor — plan aboneliği değişmiyor */
  seatsOnly?: boolean;
  /** Yalnız koltuk alımında süre: "MONTH" ya da "PERIOD". */
  seatTerm?: "MONTH" | "PERIOD" | null;
  /** Yönetici, paket sahibi (userId) adına alıyorsa yöneticinin kimliği; onay kaydı ondan alınır. */
  purchasedByUserId?: string | null;
  /** Top-up: ek AI kredisi satın alması. Doluysa callback planı aktive etmez, kredi ekler. */
  topupCredits?: number;
  /** CV Geçişi satın alması (saat). Doluysa callback planı aktive etmez, User.cvPassUntil uzatılır. */
  cvPassHours?: number;
  /** Bu ödeme için o anda alınan onay (kredi paketi); verilirse kullanıcı kaydındaki eski onayın yerine yazılır. */
  /** Bu ödeme için 7 günlük iade garantisi yok (Başlangıç, 7 Günlük Geçiş). Verilmezse plan Başlangıç ise true. */
  noRefund?: boolean;
  purchaseConsent?: { documentVersion: string; at: Date; /** Verilirse reşit olma beyanı olarak bu zaman yazılır (verilmezse onay anı). */ guardianDeclaredAt?: Date | null };
}): Promise<{
  token: string;
  checkoutFormContent: string;
  paymentPageUrl?: string;
  conversationId: string;
}> {
  // Demo hesabında ödeme izni panelden ayarlanır; tüm ödeme türleri bu tek kapıdan geçer.
  await assertDemoPaymentAllowed(
    params.userId,
    params.topupCredits != null || params.cvPassHours != null || params.seatsOnly ? null : params.plan,
  );
  const book = await getPriceBook();
  const isAnnualPlan = params.billing === "annual";
  const subscriptionDays = params.subscriptionDaysOverride ?? (isAnnualPlan ? 365 : 30);
  const planRow = book.plans[params.plan as "STARTER" | "PLUS" | "PRO" | "BUSINESS"] ?? book.plans.PRO;
  // Katalog fiyatı KDV DAHİLDİR; override verilmediyse önce KDV hariç nete çevrilir (yoksa KDV iki kez eklenirdi).
  const rawFromCatalog =
    params.priceTryOverride ?? netFromGrossTry(isAnnualPlan ? planRow.tryGrossYearly : planRow.tryGrossMonthly);
  // netPrice = KDV hariç tutar
  const netPrice = normalizeCheckoutPrice(rawFromCatalog);
  const settlementCurrency: CheckoutCurrency =
    params.priceTryOverride != null ? (params.checkoutCurrency ?? "TRY") : "TRY";
  // Yurt dışı (dolar/EUR) ödeme anahtarı kapalıysa hiçbir ödeme türü (abonelik, kredi, CV geçişi) başlamaz.
  if (settlementCurrency !== "TRY" && !(await foreignPaymentsOpen())) {
    throw new HttpError(403, FOREIGN_PAYMENTS_CLOSED_MESSAGE);
  }
  const iyziCurrency = iyzicoFx(settlementCurrency);

  const user = await prisma.user.findUnique({
    where: { id: params.userId },
  });

  if (!user) {
    throw new HttpError(404, "User account could not be found.");
  }

  if (!user.isVerified) {
    throw new HttpError(
      403,
      "Please verify your email before purchasing a subscription.",
    );
  }

  // KDV hesabı — çok-sinyal güvenli taraf kuralı:
  //   TRY ödemesi → daima TR, USD + boş/TR adres → TR (safe harbor)
  // İstisna anahtarı kapalıyken (varsayılan) yurt dışı adres de KDV'li: ülke TR sayılır.
  const customerCountry = (await exportExemptionOpen())
    ? resolveEffectiveCountry(settlementCurrency, user.billingCountryCode)
    : "TR";
  // Fatura adresi eksikse ödeme sağlayıcısına gitmeden dur (VUK md. 230). Ekran da aynı denetimi yapar;
  // bu satır ekranı atlatan isteklere karşı sunucu tarafı güvencesidir.
  const missingAddress = missingInvoiceAddressFields(
    { addressLine: decryptBillingField(user.billingAddressLine), district: user.billingDistrict, city: user.city },
    customerCountry,
  );
  if (missingAddress.length > 0) {
    throw new HttpError(
      400,
      "Fatura düzenlenebilmesi için açık adres, ilçe ve şehir bilgisi gereklidir. Lütfen fatura bilgilerinizi tamamlayın.",
    );
  }
  const vatPricing = buildCheckoutPricing(netPrice, customerCountry, settlementCurrency);
  // iyzico'ya KDV-dahil gross gonderilir
  const grossPrice = normalizeCheckoutPrice(vatPricing.grossAmount);

  const conversationId = randomUUID();
  const basketId = `nbpdf-${params.plan.toLowerCase()}-${conversationId.slice(0, 8)}`;
  const { name, surname } = splitBuyerName(user);
  const venue = buyerVenueFromUser(user);
  const fmtIyziDate = (d: Date) =>
    d.toISOString().slice(0, 19).replace("T", " ");
  const callbackUrl = getCheckoutFormCallbackUrl();

  const basketLabel = (() => {
    if (params.basketItemName) return params.basketItemName;
    if (params.seatsOnly && (params.extraSeats ?? 0) > 0) {
      const seats = params.extraSeats!;
      const period = subscriptionDays === 30 ? "1 ay" : subscriptionDays >= 365 ? "1 yıl" : `${subscriptionDays} gün`;
      return `PDF PLATFORM ${seats} Ekstra Koltuk (${period})`;
    }
    return params.plan === "BUSINESS"
      ? "PDF PLATFORM İşletme (1 ay)"
      : params.plan === "PLUS"
        ? "PDF PLATFORM Plus (1 ay)"
        : (params.plan === "PRO" && isAnnualPlan)
          ? "PDF PLATFORM PRO (1 yıl)"
          : "PDF PLATFORM PRO (1 ay)";
  })();

  // Onay kopyası düğmeye basan kişinindir (yönetici alımında paket sahibinin eski onayı değil).
  const consentSource = params.purchaseConsent
    ? {
        distanceSalesVersion: params.purchaseConsent.documentVersion,
        distanceSalesConsentedAt: params.purchaseConsent.at,
        withdrawalWaivedAt: params.purchaseConsent.at,
        guardianDeclaredAt: params.purchaseConsent.guardianDeclaredAt ?? params.purchaseConsent.at,
      }
    : params.purchasedByUserId
    ? await prisma.user.findUnique({
        where: { id: params.purchasedByUserId },
        select: { distanceSalesVersion: true, distanceSalesConsentedAt: true, withdrawalWaivedAt: true, guardianDeclaredAt: true },
      })
    : user;

  await prisma.paymentCheckout.create({
    data: {
      conversationId,
      purchasedByUserId: params.purchasedByUserId ?? null,
      userId: user.id,
      // İade ve iptal kurum kaydını bu alandan bulur (eskiden hiç yazılmıyordu: iade sonrası kurum ücretli kalıyordu).
      organizationId: user.organizationId ?? null,
      plan: params.plan,
      status: "pending",
      priceTry: grossPrice,
      netAmount: vatPricing.netAmount,
      kdvRate: vatPricing.kdvRate,
      kdvAmount: vatPricing.kdvAmount,
      customerCountry,
      paymentCurrency: settlementCurrency,
      subscriptionDays,
      couponId: params.couponId ?? null,
      discountPercent: params.discountPercent ?? null,
      originalNetAmount: params.originalNetAmount ?? null,
      extraSeats: params.extraSeats ?? 0,
      seatsOnly: params.seatsOnly ?? false,
      seatTerm: params.seatTerm ?? null,
      billingCycle: isAnnualPlan ? "YEARLY" : "MONTHLY",
      bonusAiCredits: params.topupCredits ?? null,
      cvPassHours: params.cvPassHours ?? null,
      noRefund: params.noRefund ?? (params.plan === "STARTER" && !params.seatsOnly && params.topupCredits == null && params.cvPassHours == null),
      // Ödeme anındaki onay kopyası: sonradan kullanıcı kaydı değişse de bu işlemin kanıtı kalır.
      contractVersion: consentSource?.distanceSalesVersion ?? null,
      distanceSalesConsentedAt: consentSource?.distanceSalesConsentedAt ?? null,
      withdrawalWaivedAt: consentSource?.withdrawalWaivedAt ?? null,
      guardianDeclaredAt: consentSource?.guardianDeclaredAt ?? null,
    },
  });

  // Kupon ayırma: sınır doluysa ödeme sayfası hiç açılmaz (henüz para alınmadı).
  if (params.couponId && !(await isCouponStillAvailable(params.couponId, user.id, conversationId))) {
    await prisma.paymentCheckout.updateMany({
      where: { conversationId, status: "pending" },
      data: { status: "failed" },
    });
    throw new HttpError(400, COUPON_HELD_MESSAGE);
  }

  // PayTR seçiliyse ödeme oturumunu PayTR başlatır; iyzico kodu aşağıda yedek olarak durur.
  if (isPaytrSelected()) {
    try {
      const gsm = venue.gsmNumber.replace(/\D/g, "");
      const session = await startPaytrSession({
        conversationId,
        grossPrice,
        currency: settlementCurrency,
        email: user.email,
        userName: `${name} ${surname}`.trim(),
        userAddress: [venue.street, user.billingDistrict?.trim(), venue.city].filter(Boolean).join(" "),
        userPhone: gsm.startsWith("90") ? `0${gsm.slice(2)}` : gsm,
        clientIp: params.clientIp,
        basketName: basketLabel,
        okUrl: paymentWorkspaceRedirectUrl(true, params.plan, params.extraSeats, params.seatsOnly, params.cvPassHours),
        failUrl: paymentWorkspaceRedirectUrl(false),
        lang: user.preferredLanguage === "en" ? "en" : "tr",
      });
      return { token: session.token, checkoutFormContent: "", paymentPageUrl: session.paymentPageUrl, conversationId };
    } catch (e) {
      await prisma.paymentCheckout.updateMany({
        where: { conversationId, status: "pending" },
        data: { status: "failed" },
      });
      throw e instanceof HttpError ? e : new HttpError(502, "Payment provider request failed.");
    }
  }

  const iyzipay = getIyzipay();
  const buyerId = user.id.slice(0, 20);

  const request = {
    locale: Iyzipay.LOCALE.TR,
    conversationId,
    price: grossPrice,
    paidPrice: grossPrice,
    currency: iyziCurrency,
    basketId,
    paymentGroup: Iyzipay.PAYMENT_GROUP.PRODUCT,
    callbackUrl,
    enabledInstallments: [1],
    buyer: {
      id: buyerId,
      name,
      surname,
      gsmNumber: venue.gsmNumber,
      email: user.email,
      identityNumber: env.IYZICO_BUYER_IDENTITY_NUMBER,
      lastLoginDate: fmtIyziDate(new Date()),
      registrationDate: fmtIyziDate(user.createdAt),
      registrationAddress: venue.street,
      ip: params.clientIp || "127.0.0.1",
      city: venue.city,
      country: venue.country,
      zipCode: venue.zipCode,
    },
    shippingAddress: {
      contactName: `${name} ${surname}`,
      city: venue.city,
      country: venue.country,
      address: venue.street,
      zipCode: venue.zipCode,
    },
    billingAddress: {
      contactName: `${name} ${surname}`,
      city: venue.city,
      country: venue.country,
      address: venue.street,
      zipCode: venue.zipCode,
    },
    basketItems: [
      {
        id: params.plan,
        name: basketLabel,
        category1: params.cvPassHours != null ? "CV Pass" : params.topupCredits != null ? "AI Credits" : "Subscription",
        category2: "Software",
        itemType: Iyzipay.BASKET_ITEM_TYPE.VIRTUAL,
        price: grossPrice,
      },
    ],
  };

  let result: IyzicoInitResult;
  try {
    result = await promisifyInit(iyzipay, request);
  } catch (e) {
    await prisma.paymentCheckout.updateMany({
      where: { conversationId, status: "pending" },
      data: { status: "failed" },
    });
    throw e instanceof HttpError
      ? e
      : new HttpError(502, "Payment provider request failed.");
  }

  if (result.status !== "success" || !result.token || !result.conversationId) {
    await prisma.paymentCheckout.updateMany({
      where: { conversationId, status: "pending" },
      data: { status: "failed" },
    });
    throw new HttpError(
      502,
      result.errorMessage ?? "Could not start payment session.",
    );
  }

  verifyInitSignature(
    result.conversationId,
    result.token,
    result.signature,
    env.IYZICO_SECRET_KEY,
  );

  await prisma.paymentCheckout.update({
    where: { conversationId },
    data: { iyzicoTokenHash: hashToken(result.token) },
  });

  return {
    token: result.token,
    checkoutFormContent: result.checkoutFormContent ?? "",
    paymentPageUrl: result.paymentPageUrl,
    conversationId: result.conversationId,
  };
}

export type PricingTierId = "starter" | "professional" | "unlimited_pro";

const ONE_TIME_TIER_SKU: Record<
  "starter" | "professional",
  "TIER_STARTER" | "TIER_PROFESSIONAL"
> = {
  starter: "TIER_STARTER",
  professional: "TIER_PROFESSIONAL",
};

export type TierCheckoutInitResult =
  | {
      mode: "iyzico";
      token: string;
      checkoutFormContent: string;
      paymentPageUrl?: string;
      conversationId: string;
    }
  | {
      mode: "fake";
      sessionId: string;
      amount: number;
      credits: number;
      redirectUrl: string;
    };

/** @deprecated Kredi paketi sistemi kaldırıldı. */
export async function initializeTierCheckout(_params: {
  userId: string;
  tier: PricingTierId;
  clientIp: string;
  currency: CheckoutCurrency;
}): Promise<TierCheckoutInitResult> {
  throw new HttpError(410, "Credit pack checkout is no longer available.");
}

/** @deprecated Kredi paketi sistemi kaldırıldı. */
export async function createCreditPackIyzicoSession(_params: {
  userId: string;
  clientIp: string;
}): Promise<never> {
  throw new HttpError(410, "Credit pack checkout is no longer available.");
}

/** SPA dönüş adresi (iyzico callback sonrası `303` ile gider; inline script kullanmıyoruz — üretimde Helmet CSP `script-src 'none'`.) */
export function paymentWorkspaceRedirectUrl(success: boolean, plan?: string, extraSeats?: number, seatsOnly?: boolean, cvPassHours?: number | null): string {
  const origin = env.FRONTEND_ORIGIN.replace(/\/+$/, "");
  const params = new URLSearchParams({ payment: success ? "success" : "failed" });
  if (success) {
    if (cvPassHours != null) {
      // CV Geçişi: plan değişmedi → "plan" gönderme (yoksa arayüz "Pro'ya geçtiniz" der).
      params.set("cvpass", String(cvPassHours));
    } else if (seatsOnly && extraSeats && extraSeats > 0) {
      params.set("seats", String(extraSeats));
    } else if (plan) {
      params.set("plan", plan);
    }
  }
  return `${origin}/workspace?${params.toString()}`;
}

export type ProcessPaymentCallbackOpts = {
  /** Some iyzico redirects include this; optional second field for `checkoutForm.retrieve` alongside `token`. */
  conversationIdFromRedirect?: string;
  /** Posted form field names (for diagnostics). */
  rawCallbackKeys?: string[];
};

const PC_LOG = "[iyzico/processPaymentCallback]";

/**
 * Thrown when the payment was verified by iyzico but our DB write failed.
 * The controller must return HTTP 500 so iyzico retries the webhook.
 */
export class PaymentFulfillmentDbError extends Error {
  constructor(cause: unknown) {
    super("Payment verified but DB fulfillment failed — webhook must be retried");
    this.name = "PaymentFulfillmentDbError";
    this.cause = cause;
  }
}

async function resolveConversationIdFromToken(
  token: string,
  result: IyzicoRetrieveResult,
): Promise<string | undefined> {
  const fromApi =
    extractConversationIdFromRetrieve(result)?.trim() ??
    String(result.conversationId ?? "").trim();
  const h = hashToken(token.trim());
  const paymentRow = await prisma.paymentCheckout.findFirst({
    where: { iyzicoTokenHash: h },
  });

  if (paymentRow) {
    const fromDb = paymentRow.conversationId;
    if (fromApi && fromApi !== fromDb) {
      logger.warn("payment",
        `${PC_LOG} conversationId from retrieve differs from DB row for this token — using DB`,
        { fromApi, fromDb },
      );
    }
    return fromDb;
  }

  return fromApi || undefined;
}

// ---------------------------------------------------------------------------
// Dahili fatura tetikleyici — abonelik aktivasyonunu asla engellemez
// ---------------------------------------------------------------------------

// Fatura durdurma (env INVOICE_GENERATION_PAUSED=1 veya admin anahtarı invoicingPaused) → lib/feature-switches.ts
export { invoicingPaused };

export type InvoiceAttempt = "ok" | "paused" | "failed";

export async function triggerInvoiceGeneration(
  checkout: {
    id: string;
    userId: string;
    plan: string;
    priceTry: string;
    conversationId: string;
    kdvRate?: number | null;
    kdvAmount?: string | null;
    netAmount?: string | null;
    customerCountry?: string | null;
    paymentCurrency?: string | null;
    couponId?: string | null;
    discountPercent?: number | null;
    originalNetAmount?: string | null;
    bonusAiCredits?: number | null;
    cvPassHours?: number | null;
  },
  retrieveResult: IyzicoRetrieveResult,
  opts?: { forceDomestic?: boolean },
): Promise<InvoiceAttempt> {
  // Kart kanıtı fatura durdurulmuş olsa da alınır (yalnız istisna anahtarı açıkken ve yabancı para biriminde).
  const evidenceVerdict = await captureCardEvidence({
    id: checkout.id,
    conversationId: checkout.conversationId,
    paymentCurrency: checkout.paymentCurrency,
    iyzicoPaymentId: (await prisma.paymentCheckout.findUnique({ where: { id: checkout.id }, select: { iyzicoPaymentId: true } }))?.iyzicoPaymentId,
  });
  if (await invoicingPaused()) {
    logger.warn("payment", `${PC_LOG} INVOICE_GENERATION_PAUSED açık — fatura kesilmedi`, {
      conversationId: checkout.conversationId,
    });
    return "paused";
  }
  let outcome: InvoiceAttempt = "failed";
  try {
    const user = await prisma.user.findUnique({
      where: { id: checkout.userId },
      select: {
        firstName: true,
        lastName: true,
        name: true,
        email: true,
        phone: true,
        billingAddressLine: true,
        billingDistrict: true,
        city: true,
        billingCountryCode: true,
        tcKimlikNo: true,
        taxId: true,
        taxOffice: true,
        companyName: true,
        invoiceType: true,
      },
    });
    if (!user) return "failed";

    // Çok-sinyal güvenli taraf: iyzico kart ülkesi + ödeme para birimi + beyan edilen ülke
    const cardCountryFromIyzico = (
      (retrieveResult as Record<string, unknown>).cardCountry as string | undefined ?? ""
    ).toUpperCase().trim();
    const isTRCard = cardCountryFromIyzico === "TURKEY" || cardCountryFromIyzico === "TR";
    const paymentCurr = (checkout.paymentCurrency ?? "TRY").toUpperCase();

    let countryCode: string;
    if (opts?.forceDomestic) {
      // Yönetici "KDV'li kes" dedi → yurt içi müşteri gibi KDV'li fatura
      countryCode = "TR";
    } else if (paymentCurr === "TRY") {
      // TRY ödemesi → daima Türkiye
      countryCode = "TR";
    } else if (isTRCard) {
      // Yabancı para birimi ama TR kart → KDV uygula (compliance güvenliği)
      countryCode = "TR";
      logger.warn("payment",`${PC_LOG} invoice: TR card on foreign currency — overriding to TR for KDV`, {
        conversationId: checkout.conversationId, cardCountry: cardCountryFromIyzico,
      });
    } else if (!(await exportExemptionOpen())) {
      countryCode = "TR";
    } else if (evidenceVerdict !== "FOREIGN") {
      // Kart yurt içi ya da BİLİNMİYOR → istisna yok, KDV'li fatura (şüphede vergiyi kaybetme).
      countryCode = "TR";
      logger.warn("payment",`${PC_LOG} invoice: kart ${evidenceVerdict ?? CARD_COUNTRY_UNKNOWN} — istisna uygulanmadı, KDV'li`, {
        conversationId: checkout.conversationId,
      });
    } else {
      // Kart yurt dışı → beyan edilen fatura ülkesi kullanılır
      countryCode = resolveEffectiveCountry(paymentCurr, checkout.customerCountry ?? user.billingCountryCode);
    }
    const { name, surname } = splitBuyerName(user as Parameters<typeof splitBuyerName>[0]);
    const fullName = user.companyName
      ? user.companyName
      : `${name} ${surname}`.trim();

    // TC No şifresini çöz — ASLA loglanmaz
    let nationalId: string | null = null;
    if (user.tcKimlikNo) {
      try {
        const { decryptField } = await import("../../lib/encryption.js");
        nationalId = decryptField(user.tcKimlikNo);
      } catch {
        logger.warn("payment",`${PC_LOG} TC No decrypt başarısız — fallback kullanılacak`);
        nationalId = null;
      }
    }

    const pdfBackendBase =
      process.env.PDF_BACKEND_URL ?? "http://127.0.0.1:8000";
    const grossPrice = checkout.priceTry;

    // iyzico retrieve sonucundan gerçek ödenen tutarı al;
    // yoksa DB'deki kayıtlı fiyatı kullan.
    const actualPaidPrice =
      retrieveResult.paidPrice != null
        ? parseFloat(String(retrieveResult.paidPrice))
        : parseFloat(grossPrice);

    // Ödemenin gerçek para birimini kullan (USD, EUR, TRY).
    // retrieveResult.currency iyzico'dan gelir (USD, TRY vb.);
    // checkout.paymentCurrency DB'ye yazılan değerdir — ikisi de geçerli.
    const actualCurrency =
      (retrieveResult.currency?.trim().toUpperCase()) ||
      (checkout.paymentCurrency?.trim().toUpperCase()) ||
      "TRY";

    const invoicePayload = {
      // PayTR ödemesinde "paytr:<sipariş no>" gider; faturada sağlayıcı adı doğru yazılsın.
      paymentId: invoicePaymentId(
        checkout,
        String((retrieveResult as Record<string, unknown>).paymentId ?? ""),
      ),
      status: "SUCCESS",
      customerCountry: countryCode,
      // Kart ülkesini de gönder — Python webhook_handler çok-sinyal denetimi için
      cardCountry: (retrieveResult as Record<string, unknown>).cardCountry ?? null,
      currency: actualCurrency,
      paidPrice: actualPaidPrice,
      price: actualPaidPrice,
      buyer: {
        name,
        surname,
        email: user.email,
        gsmNumber: gsmNumberForCheckout(user),
        identityNumber: nationalId ?? "",
        registrationAddress: decryptBillingField(user.billingAddressLine),
        city: user.city ?? "",
        district: user.billingDistrict ?? "",
        country: countryCode === "TR" ? "Turkey" : countryCode,
        invoiceType: user.invoiceType ?? "individual",
        taxId: decryptBillingField(user.taxId),
        taxOffice: user.taxOffice ?? "",
      },
      basketItems: [
        checkout.cvPassHours != null
          ? {
              id: "cv-pass",
              name: cvPassInvoiceLabel({ hours: checkout.cvPassHours }),
              category1: "CV Pass",
              itemType: "VIRTUAL",
              price: actualPaidPrice,
            }
          : checkout.bonusAiCredits != null
          ? {
              id: "ai-topup",
              name: `Ek AI Hizmet Bedeli (${checkout.bonusAiCredits} kredi)`,
              category1: "AI Credits",
              itemType: "VIRTUAL",
              price: actualPaidPrice,
            }
          : {
              id: checkout.plan,
              name: subscriptionInvoiceName(checkout),  // koltuk bilgisi de ad içinde (bkz. invoice-labels)
              category1: "Subscription",
              itemType: "VIRTUAL",
              price: actualPaidPrice,
            },
      ],
      // Kupon / iskonto bilgisi — webhook_handler.py faturada iskonto satırı için kullanır
      discountPercent: checkout.discountPercent ?? 0,
      originalNetAmount: checkout.originalNetAmount ?? null,
    };

    const resp = await fetch(`${pdfBackendBase}/api/internal/invoice`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...((process.env.INTERNAL_SERVICE_SECRET ?? "").trim()
          ? { "X-Internal-Secret": (process.env.INTERNAL_SERVICE_SECRET ?? "").trim() }
          : {}),
      },
      body: JSON.stringify(invoicePayload),
      signal: AbortSignal.timeout(90_000),
    });

    if (!resp.ok) {
      const text = await resp.text();
      logger.warn("payment",
        `${PC_LOG} invoice API returned ${resp.status}: ${text.slice(0, 200)}`,
      );
    } else {
      const data = (await resp.json()) as Record<string, unknown>;

      if (data["success"]) {
        outcome = "ok";
        logger.info("payment",`${PC_LOG} invoice generated`, {
          invoiceId: data["invoice_id"],
          invoiceNumber: data["invoice_number"],
          emailSent: data["email_sent"],
        });
      } else {
        logger.warn("payment",`${PC_LOG} invoice generation FAILED`, {
          success: data["success"],
          error: data["error"],
        });
      }

      if (data["success"] && data["invoice_id"]) {
        // Ödeme KDV'siz alındı ama fatura KDV'li kesildi (kart yerli/bilinmiyor): KDV ödenen tutarın içinden ayrılır.
        const forcedDomestic = countryCode === "TR" && (checkout.kdvRate ?? 0) === 0 && paymentCurr !== "TRY";
        const kdvR = forcedDomestic ? 20 : checkout.kdvRate ?? 20;
        const grossAmt = String(actualPaidPrice);
        const netAmt = !forcedDomestic && checkout.netAmount ? checkout.netAmount : String(round2(actualPaidPrice / (1 + kdvR / 100)));
        const kdvAmt = !forcedDomestic && checkout.kdvAmount ? checkout.kdvAmount : String(round2(actualPaidPrice - parseFloat(netAmt)));
        try {
          await prisma.invoice.upsert({
            where: { checkoutId: checkout.id },
            create: {
              checkoutId: checkout.id,
              userId: checkout.userId,
              externalId: String(data["invoice_id"]),
              invoiceNo: data["invoice_number"] ? String(data["invoice_number"]) : null,
              type: String(data["e_document_type"] ?? "e-arsiv"),
              status: "issued",
              pdfUrl: data["pdf_url"] ? String(data["pdf_url"]) : null,
              netAmount: netAmt,
              kdvRate: kdvR,
              kdvAmount: kdvAmt,
              grossAmount: grossAmt,
              currency: actualCurrency,
              customerName: fullName,
              customerEmail: user.email,
              customerCountry: countryCode,
              customerTaxId: user.taxId ?? null,
              isExport: countryCode !== "TR",
              sentAt: new Date(),
            },
            update: {
              externalId: String(data["invoice_id"]),
              invoiceNo: data["invoice_number"] ? String(data["invoice_number"]) : null,
              status: "issued",
              pdfUrl: data["pdf_url"] ? String(data["pdf_url"]) : null,
              sentAt: new Date(),
            },
          });
          logger.info("payment",`${PC_LOG} invoice record saved checkoutId=${checkout.id}`);
        } catch (dbErr) {
          logger.error("payment",`${PC_LOG} invoice DB kayıt hatası`, dbErr instanceof Error ? dbErr.message : dbErr);
        }
      }
    }
  } catch (err) {
    logger.error("payment",
      `${PC_LOG} triggerInvoiceGeneration error`,
      err instanceof Error ? err.message : err,
    );
    return "failed";
  }
  return outcome;
}

/**
 * Fatura zamanlaması: bekleme süresi > 0 ise (varsayılan 156 saat) fatura "bekliyor" olarak kaydedilir ve
 * saatlik iş vadesinde keser; iade olursa hiç kesilmez. 0 ise eski davranış (hemen kes).
 */
async function scheduleOrIssueInvoice(
  pending: Parameters<typeof triggerInvoiceGeneration>[0] & { id: string; userId: string; priceTry: string },
  result: IyzicoRetrieveResult,
): Promise<void> {
  const delayHours = invoiceDelayHours();
  if (delayHours <= 0) {
    await triggerInvoiceGeneration(pending, result);
    return;
  }
  await scheduleInvoiceRecord(pending.id, delayHours);
  if (await invoicingPaused()) {
    await notifyInvoicePausedAtPayment(pending);
  }
  const row = await prisma.paymentCheckout.findUnique({
    where: { id: pending.id },
    select: { invoiceDueAt: true, iyzicoPaymentId: true },
  });
  await reviewCardAtPayment({
    id: pending.id,
    userId: pending.userId,
    conversationId: pending.conversationId,
    paymentCurrency: pending.paymentCurrency,
    priceTry: pending.priceTry,
    invoiceDueAt: row?.invoiceDueAt ?? null,
    iyzicoPaymentId: row?.iyzicoPaymentId ?? null,
  });
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Ödemesi DOĞRULANMIŞ bir checkout'u tamamlar: plan/kredi/CV geçişi verir, kuponu işler, fatura keser.
 * Sağlayıcıdan bağımsızdır (iyzico retrieve sonucu veya PayTR bildirimi). Idempotenttir.
 * DB yazımı başarısız olursa PaymentFulfillmentDbError fırlatır (çağıran sağlayıcıya yeniden deneme yaptırmalı).
 * Dönüş: SPA yönlendirme adresi (`payment=success|failed`).
 */
export async function fulfillPaidCheckout(
  conversationId: string,
  result: IyzicoRetrieveResult,
): Promise<string> {
  const cardCountryRaw = (result.cardCountry ?? "").toUpperCase().trim();
  const isTurkishCard = cardCountryRaw === "TURKEY" || cardCountryRaw === "TR";
  const pending = await prisma.paymentCheckout.findUnique({
    where: { conversationId: String(conversationId) },
  });

  if (!pending) {
    logSuspiciousActivity({
      type: "iyzico_unknown_conversation",
      detail: conversationId,
    });
    logger.warn("payment",
      `${PC_LOG} no paymentCheckout for conversationId`,
      conversationId,
    );
    return paymentWorkspaceRedirectUrl(false);
  }

  logger.info("payment",`${PC_LOG} matched paymentCheckout (subscription)`, {
    conversationId: pending.conversationId,
    status: pending.status,
    plan: pending.plan,
    userId: pending.userId,
  });

  if (pending.status === "completed") {
    logger.info("payment",
      `${PC_LOG} subscription checkout already completed — idempotent success`,
    );
    return paymentWorkspaceRedirectUrl(true, pending.plan, pending.extraSeats, pending.seatsOnly, pending.cvPassHours);
  }

  // İade edilmiş ödemenin bildirimi/dönüş sayfası tekrar gelirse paket YENİDEN açılmaz (sağlayıcı "ödendi" demeye devam eder).
  if (pending.status === "refunded" || pending.refundedAt) {
    logger.warn("payment", `${PC_LOG} checkout already refunded — ignored`, { conversationId: pending.conversationId });
    return paymentWorkspaceRedirectUrl(false);
  }

  const expectedPrice = pending.priceTry;
  if (
    result.paidPrice != null &&
    !eqIyzicoMoney(result.paidPrice, expectedPrice)
  ) {
    logSuspiciousActivity({
      type: "iyzico_price_mismatch",
      detail: `expected=${expectedPrice} got=${String(result.paidPrice)}`,
    });
    logger.warn("payment",`${PC_LOG} subscription price mismatch`);
    return paymentWorkspaceRedirectUrl(false);
  }

  const subscriptionDays = pending.subscriptionDays ?? 30;
  let expiry = new Date();
  expiry.setDate(expiry.getDate() + subscriptionDays);
  // Aynı bildirim iki kez (eşzamanlı) gelirse koltuk gibi işlemler YALNIZ ilk uygulamada çalışır.
  let appliedNow = false;
  /** Süren Business döneminin yenilemeden ÖNCEKİ bitişi — parası ödenmiş koltuklar o güne kadar kalır. */
  let paidSeatsUntil: Date | null = null;

  // Plan limitlerini DB'den veya varsayılanlardan al
  const planLimits = await resolvePlanLimits(pending.plan);

  try {
    await prisma.$transaction(async (tx) => {
      // Kayıt önce tek adımda SAHİPLENİLİR: yalnız okumak yetmez, aynı anda gelen iki bildirim de "bekliyor"
      // görüp süreyi/krediyi iki kez ekleyebilirdi. İkinci istek burada bekler, sonra 0 kayıt bulur ve çıkar.
      const claim = await tx.paymentCheckout.updateMany({
        where: { conversationId, status: { notIn: ["completed", "refunded"] } },
        data: { status: "completed", completedAt: new Date() },
      });
      if (claim.count === 0) return;
      const current = await tx.paymentCheckout.findUnique({ where: { conversationId } });
      if (!current) return;
      appliedNow = true;

      if (current.cvPassHours != null) {
        // CV GEÇİŞİ: plan/org değişmez — süre, mevcut geçişin (varsa) ÜSTÜNE eklenir.
        const holder = await tx.user.findUnique({
          where: { id: current.userId },
          select: { cvPassUntil: true },
        });
        await tx.user.update({
          where: { id: current.userId },
          data: { cvPassUntil: cvPassNewExpiry(holder?.cvPassUntil, current.cvPassHours) },
        });
      } else if (current.bonusAiCredits != null) {
        // TOP-UP: plan/org değişmez — kullanıcıya ek AI kredisi eklenir.
        await tx.user.update({
          where: { id: current.userId },
          data: { bonusAiCredits: { increment: current.bonusAiCredits } },
        });
      } else {
        // DEMO → ÜCRETLİ: paket satın alındıysa demo bu işlemle birlikte biter.
        if (!current.seatsOnly) await convertDemoOnPurchase(tx, current.userId, current.plan);

        // ABONELİK: seatsOnly ise sadece koltuk; değilse planı aktive et.
        const updatedUser = await tx.user.update({
          where: { id: current.userId },
          data: current.seatsOnly ? {} : { plan: current.plan },
          select: { organizationId: true },
        });

        // Kullanıcının organizasyonunu güncelle (getQuotaSummary org.plan okur)
        const orgId = current.organizationId ?? updatedUser.organizationId;
        if (orgId && !current.seatsOnly) {
          const currentOrg = await tx.organization.findUnique({ where: { id: orgId } });
          const oldEnd = currentOrg?.subscriptionExpiry?.getTime() ?? 0;
          if (
            current.plan === "BUSINESS" &&
            currentOrg?.plan === "BUSINESS" &&
            !currentOrg.overrideExpiresAt &&
            oldEnd > Date.now() &&
            oldEnd - Date.now() <= 400 * 24 * 60 * 60 * 1000
          ) {
            paidSeatsUntil = currentOrg.subscriptionExpiry;
          }
          expiry = nextSubscriptionExpiry(currentOrg, current.plan, subscriptionDays);
          await tx.organization.update({
            where: { id: orgId },
            data: {
              plan: current.plan,
              subscriptionStatus: "active",
              subscriptionExpiry: expiry,
              // Satın alma, bekleyen geçici (panel) planı kapatır; yoksa o bitince ödenen paket geri alınırdı.
              basePlan: null,
              overrideExpiresAt: null,
              ...planLimits,
            },
          });
        }
      }

      // Business: ekip ve satın alınan koltuk, ödeme kaydıyla AYNI işlemde yazılır. Biri yazılamazsa
      // ödeme "tamamlandı" sayılmaz ve sağlayıcı bildirimi yeniden gönderir (para alınıp koltuk kaybolmaz).
      if (current.plan === "BUSINESS" && current.bonusAiCredits == null && current.cvPassHours == null) {
        const owner = await tx.user.findUnique({
          where: { id: current.userId },
          select: { firstName: true, lastName: true, email: true },
        });
        const ownerName =
          [owner?.firstName, owner?.lastName].filter(Boolean).join(" ") || owner?.email?.split("@")[0] || "İşletme";
        const team = await createTeamForOwner(current.userId, ownerName, tx);
        if (!current.seatsOnly) {
          // Paket alımı/yenilemesi: ek koltuk sayısı SATIN ALINANA eşitlenir. Ek koltuksuz yenilemede
          // eskiler biter (eskiden bir kez ödenen koltuk sonsuza kadar kalıyordu).
          // Süren dönemde DAHA AZ koltukla yenilenirse, eski dönemin parası ödenmiş koltukları o dönem
          // bitene kadar kalır (koltuk ücreti iade edilmediği için hemen silinemez).
          const dropped = team.extraSeats - (current.extraSeats ?? 0);
          if (dropped > 0 && paidSeatsUntil) {
            await tx.teamSeatGrant.create({
              data: {
                teamId: team.id,
                seats: dropped,
                endsAt: paidSeatsUntil,
                checkoutConversationId: current.conversationId,
              },
            });
          }
          await tx.team.update({ where: { id: team.id }, data: { extraSeats: current.extraSeats ?? 0 } });
        } else if (current.seatTerm === "MONTH") {
          // 1 aylık koltuk: kendi bitiş tarihiyle tutulur, süre dolunca kendiliğinden düşer.
          await tx.teamSeatGrant.create({
            data: {
              teamId: team.id,
              seats: current.extraSeats,
              endsAt: new Date(Date.now() + SEAT_MONTH_DAYS * 24 * 60 * 60 * 1000),
              checkoutConversationId: current.conversationId,
            },
          });
        } else {
          await tx.team.update({ where: { id: team.id }, data: { extraSeats: { increment: current.extraSeats } } });
        }
      }

      // İlk 7 gün yapay zekâ sınırı: ödeme anındaki aylık sayaç saklanır (yalnız paket ödemesi).
      let aiSnapshot: { aiUsedBefore: number; aiUsedBeforeMonth: string } | null = null;
      if (!isAddOnCheckout(current)) {
        const yearMonth = currentYearMonth();
        const usage = await tx.aiUsage.findUnique({
          where: { userId_yearMonth: { userId: current.userId, yearMonth } },
          select: { count: true },
        });
        aiSnapshot = { aiUsedBefore: usage?.count ?? 0, aiUsedBeforeMonth: yearMonth };
      }

      await tx.paymentCheckout.update({
        where: { conversationId },
        data: {
          ...(aiSnapshot ?? {}),
          status: "completed",
          completedAt: new Date(),
          cardCountry: result.cardCountry ?? null,
          cardBin: result.binNumber ? result.binNumber.slice(0, 6) : null,
          iyzicoPaymentId: result.paymentId ?? null,
          iyzicoPaymentTransactionId: result.paymentItems?.[0]?.paymentTransactionId ?? null,
        },
      });

      // Kupon kullanım kaydı — admin panelinde kullanım sayısını günceller
      if (current.couponId) {
        await tx.couponUse.create({
          data: {
            userId: current.userId,
            couponId: current.couponId,
          },
        });
        // NOT: Kupon burada otomatik PASİFLEŞTİRİLMEZ. Eski kod kuponun toplam
        // kullanımını "kullanıcı başına limit" ile kıyasladığı için (varsayılan 1)
        // her kampanya kuponu ilk satıştan sonra kapanıyordu. Limitler artık
        // yalnızca kupon doğrulamasında uygulanır.
        logger.info("payment",`${PC_LOG} coupon use recorded couponId=${current.couponId} userId=${current.userId}`);
      }
    });

    // Yenileme askıdaki üyeleri geri getirir; başka pakete geçiş üyeleri bırakır.
    // Hata ödemeyi bozmaz (kendi içinde yakalanır; saatlik tur ve ekip ekranı yeniden dener).
    if (appliedNow && pending.bonusAiCredits == null && pending.cvPassHours == null) {
      await syncTeamSafely(pending.userId);
    }
  } catch (dbErr) {
    // Payment was verified by iyzico but our DB write failed. Throw so the
    // controller returns HTTP 500 — iyzico will retry the webhook automatically.
    logger.error("payment",
      `${PC_LOG} DB fulfillment FAILED for conversationId=${conversationId}; will throw so caller returns 500 for iyzico retry`,
      dbErr instanceof Error ? (dbErr.stack ?? dbErr.message) : dbErr,
    );
    throw new PaymentFulfillmentDbError(dbErr);
  }

  logger.info("payment",`${PC_LOG} subscription updated successfully`, { conversationId, plan: pending.plan });

  // Ödeme başarısı / abonelik aktif e-postası (non-fatal). Top-up satın almasında
  // abonelik e-postası gönderilmez (plan değişmedi; fatura + kredi yeterli).
  void (async () => {
    try {
      if (pending.bonusAiCredits != null || pending.cvPassHours != null) return;
      const buyer = await prisma.user.findUnique({
        where: { id: pending.userId },
        select: { email: true, preferredLanguage: true },
      });
      if (buyer?.email) {
        const { createPaymentSuccessEmailTemplate } = await import("../subscription/subscription.email.js");
        const lang = buyer.preferredLanguage === "tr" ? "tr" : "en";
        const tpl = createPaymentSuccessEmailTemplate({
          planName: pending.plan,
          amount: pending.priceTry,
          currency: pending.paymentCurrency ?? "TRY",
          // Paket alımında "expiry" erken yenilemede kalan günleri de içerir; yalnız koltukta koltuğun bitişidir.
          periodEnd: expiry.toLocaleDateString(lang === "tr" ? "tr-TR" : "en-US", { dateStyle: "long", timeZone: "Europe/Istanbul" }),
          lang,
          shortPass: isShortPassCheckout(pending),
          ...(pending.seatsOnly
            ? { seatPurchase: { seats: pending.extraSeats, term: pending.seatTerm === "MONTH" ? "MONTH" as const : "PERIOD" as const } }
            : {}),
        });
        const { sendMail } = await import("../../lib/mailer.js");
        await sendMail({ to: buyer.email, ...tpl });
      }
    } catch (mailErr) {
      logger.error("payment", `${PC_LOG} payment success email failed (non-fatal)`, { detail: String(mailErr) });
    }
  })();

  // KDV uyum denetimi: TR kart + KDV'siz fatura → compliance uyarısı logla
  if (isTurkishCard && (pending.kdvRate === 0 || pending.paymentCurrency !== "TRY")) {
    logSuspiciousActivity({
      type: "vat_compliance_warning",
      detail: JSON.stringify({
        conversationId,
        paymentCurrency: pending.paymentCurrency,
        kdvRate: pending.kdvRate,
        customerCountry: pending.customerCountry,
        cardCountry: result.cardCountry,
        binPrefix: result.binNumber?.slice(0, 6),
        note: "TR kart + KDV muaf fatura — manuel inceleme gerekebilir",
      }),
    });
    logger.warn("payment",
      `${PC_LOG} VAT COMPLIANCE WARNING: Turkish card used on non-KDV invoice`,
      { conversationId, cardCountry: result.cardCountry },
    );
  }

  // Fire-and-forget fatura üretimi — abonelik aktivasyonunu asla engellemez
  void scheduleOrIssueInvoice(pending, result).catch((err) => {
    logger.error("payment",
      `${PC_LOG} invoice trigger başarısız (kritik değil)`,
      err instanceof Error ? err.message : err,
    );
  });

  return paymentWorkspaceRedirectUrl(true, pending.plan, pending.extraSeats, pending.seatsOnly, pending.cvPassHours);
}

export function isSuccessRedirect(url: string): boolean {
  try {
    return new URL(url).searchParams.get("payment") === "success";
  } catch {
    return false;
  }
}

/**
 * iyzico Checkout Form callback — posted `token`, then server calls `checkoutForm.retrieve` (NOT `threedsPayment.create`,
 * which is for direct `/payment/3dsecure/*` APIs). On success we grant credits or extend subscription.
 */
export async function processPaymentCallback(
  token: string,
  opts?: ProcessPaymentCallbackOpts,
): Promise<string> {
  logger.info("payment",`${PC_LOG} start`, {
    tokenPresent: Boolean(token?.trim()),
    tokenLen: token?.trim()?.length ?? 0,
    keys: opts?.rawCallbackKeys,
    conversationIdFromRedirect: opts?.conversationIdFromRedirect ?? null,
  });

  try {
    if (opts?.rawCallbackKeys?.some((k) => /conversationData/i.test(k))) {
      logger.warn("payment",
        `${PC_LOG} body contains conversationData-like field — typical of non–Checkout Form 3DS redirect; CF finalize uses POST token + checkoutForm.retrieve only.`,
      );
    }

    if (!token?.trim()) {
      logger.warn("payment",`${PC_LOG} abort: empty token`);
      return paymentWorkspaceRedirectUrl(false);
    }

    if (!env.iyzicoEnabled) {
      logger.warn("payment",`${PC_LOG} abort: iyzico not configured`);
      return paymentWorkspaceRedirectUrl(false);
    }

    const iyzipay = getIyzipay();
    const retrieveRequest: Record<string, unknown> = {
      locale: Iyzipay.LOCALE.TR,
      token: token.trim(),
    };
    if (opts?.conversationIdFromRedirect?.trim()) {
      retrieveRequest.conversationId = opts.conversationIdFromRedirect.trim();
    }

    logger.info("payment",`${PC_LOG} calling checkoutForm.retrieve`, {
      hasConversationIdInRequest: Boolean(retrieveRequest.conversationId),
    });

    let result: IyzicoRetrieveResult;
    try {
      result = await promisifyRetrieve(iyzipay, retrieveRequest);
    } catch (e) {
      logger.error("payment",
        `${PC_LOG} checkoutForm.retrieve threw`,
        e instanceof Error ? e.message : e,
      );
      return paymentWorkspaceRedirectUrl(false);
    }

    const extractedConv = extractConversationIdFromRetrieve(result);
    if (extractedConv) {
      result = { ...result, conversationId: extractedConv };
    }

    logger.info("payment",`${PC_LOG} retrieve raw`, {
      status: result.status,
      errorCode: result.errorCode,
      errorMessage: result.errorMessage,
      paymentStatus: result.paymentStatus,
      paymentId: result.paymentId,
      conversationId: result.conversationId,
      fraudStatus: result.fraudStatus,
      paidPrice: result.paidPrice,
      price: result.price,
      currency: result.currency,
      basketId: result.basketId,
      hasSignature: Boolean(result.signature),
      cardCountry: result.cardCountry,
      binNumber: result.binNumber ? `${result.binNumber.slice(0, 3)}***` : undefined,
    });

    if (result.status !== "success") {
      logger.warn("payment",`${PC_LOG} retrieve status !== success`);
      return paymentWorkspaceRedirectUrl(false);
    }

    try {
      verifyRetrieveSignature(result, env.IYZICO_SECRET_KEY);
      logger.info("payment",`${PC_LOG} retrieve signature OK`);
    } catch (verifyErr) {
      logger.error("payment",
        `${PC_LOG} retrieve signature verification failed`,
        verifyErr instanceof Error ? verifyErr.message : verifyErr,
      );
      return paymentWorkspaceRedirectUrl(false);
    }

    if (result.paymentStatus !== "SUCCESS") {
      logger.warn("payment",
        `${PC_LOG} payment not SUCCESS; paymentStatus=${String(result.paymentStatus)}`,
      );
      return paymentWorkspaceRedirectUrl(false);
    }

    const conversationId = await resolveConversationIdFromToken(token, result);
    if (!conversationId) {
      logger.warn("payment",
        `${PC_LOG} missing conversationId on retrieve result (and no DB row matched token hash)`,
      );
      return paymentWorkspaceRedirectUrl(false);
    }
    logger.info("payment",`${PC_LOG} conversationId resolved for fulfillment`, {
      conversationId,
    });

    return fulfillPaidCheckout(String(conversationId), result);
  } catch (unexpected) {
    // Re-throw DB fulfillment errors — the controller must return 500 for these.
    if (unexpected instanceof PaymentFulfillmentDbError) {
      throw unexpected;
    }
    logger.error("payment",
      `${PC_LOG} unexpected error`,
      unexpected instanceof Error
        ? (unexpected.stack ?? unexpected.message)
        : unexpected,
    );
    return paymentWorkspaceRedirectUrl(false);
  }
}

// ─── Refund ───────────────────────────────────────────────────────────────────

const REFUND_LOG = "[iyzico/refund]";
const IYZICO_REFUND_LOG = "[iyzico/issueRefund]";

const REFUND_COOLING_DAYS = 30;
const REFUND_MAX_PER_YEAR = 2;

export type RefundAbuseCheck =
  | { allowed: true; requiresAdminReview: boolean }
  | { allowed: false; reason: "cooling_period" | "refund_limit_exceeded" };

export async function checkRefundAbuse(userId: string): Promise<RefundAbuseCheck> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { totalRefunds: true, lastRefundedAt: true },
  });
  if (!user) return { allowed: false, reason: "refund_limit_exceeded" };

  // İlk iade her zaman onaylanır
  if (user.totalRefunds === 0) {
    return { allowed: true, requiresAdminReview: false };
  }

  // 30 günlük soğuma süresi (2. iade ve sonrası)
  if (user.lastRefundedAt) {
    const coolMs = REFUND_COOLING_DAYS * 24 * 60 * 60 * 1000;
    if (Date.now() - user.lastRefundedAt.getTime() < coolMs) {
      return { allowed: false, reason: "cooling_period" };
    }
  }

  // 12 ay içindeki iade sayısı
  const oneYearAgo = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000);
  const refundCount12m = await prisma.paymentCheckout.count({
    where: { userId, status: "refunded", refundedAt: { gte: oneYearAgo } },
  });

  if (refundCount12m >= REFUND_MAX_PER_YEAR) {
    return { allowed: false, reason: "refund_limit_exceeded" };
  }

  return { allowed: true, requiresAdminReview: refundCount12m >= 1 };
}

type PaytrVerify = "refunded" | "not_refunded" | "unknown";

/**
 * İade isteğinin sonucu belirsizse (bağlantı koptu / PayTR "toplam iade tutarı fazla" dedi)
 * PayTR Durum Sorgu'dan gerçek durumu okur. TAHMİN ETMEZ: iade tutarı okunamazsa "unknown".
 */
async function verifyPaytrRefund(merchantOid: string, expectedKurus: number): Promise<PaytrVerify> {
  try {
    const st = await queryPaytrStatus(merchantOid, getPaytrCredentials());
    if (!st.ok) return "unknown";
    const sum = summarizePaytrReturns(st.raw);
    if (sum.state === "none") return "not_refunded";
    if (sum.state === "unknown") return "unknown";
    return sum.totalKurus >= expectedKurus ? "refunded" : "not_refunded";
  } catch {
    return "unknown";
  }
}

/** PayTR İade API — tam iade (kısmi iade bu üründe yok). Sonuç, iyzico iadesiyle aynı biçimdedir. */
async function issuePaytrRefund(
  merchantOid: string,
  grossPrice: string,
  conversationId: string,
): Promise<{ ok: boolean; requiresManualReview?: boolean; error?: string }> {
  if (!env.paytrEnabled) {
    return { ok: false, error: "paytr_not_configured" };
  }
  const expectedKurus = toKurus(grossPrice);

  const resolveByStatus = async (why: string): Promise<{ ok: boolean; error?: string }> => {
    const v = await verifyPaytrRefund(merchantOid, expectedKurus);
    logger.warn("payment", "[paytr/refund] sonuç durum sorgu ile doğrulandı", { conversationId, why, verdict: v });
    if (v === "refunded") return { ok: true };
    if (v === "not_refunded") return { ok: false, error: `paytr_refund_not_done (${why})` };
    // Okunamadı: iade yapılmış OLABİLİR → otomatik tekrar/başarı sayma; elle PayTR panelinden bakılmalı.
    return { ok: false, error: `paytr_refund_unverified_check_panel (${why})` };
  };

  try {
    const r = await requestPaytrRefund(merchantOid, grossPrice, getPaytrCredentials(), conversationId);
    if (r.ok) {
      logger.info("payment", "[paytr/refund] iade kabul edildi", { conversationId, test: r.isTest });
      return { ok: true };
    }
    logger.warn("payment", "[paytr/refund] iade reddedildi", { conversationId, errNo: r.errNo, errMsg: r.errMsg });
    // 009 = "toplam iade tutarı ödeme tutarından fazla": daha önce iade edilmiş olabilir (ör. bağlantı kopan deneme).
    if (r.errNo === "009") return resolveByStatus("err_009");
    return { ok: false, error: `paytr_${r.errNo}: ${r.errMsg}` };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error("payment", "[paytr/refund] iade isteği hata verdi — durum sorgulanıyor", msg);
    return resolveByStatus("no_response");
  }
}

/**
 * Ödeme PayTR ile alınmışsa PayTR'ye iade gönderir. PayTR ödemesi DEĞİLSE null döner (çağıran eski akışı sürdürür).
 */
export async function refundPaytrCheckoutIfApplicable(checkout: {
  conversationId: string;
  iyzicoPaymentId?: string | null;
  priceTry: string;
}): Promise<null | { ok: boolean; error?: string }> {
  if (!checkout.iyzicoPaymentId?.startsWith("paytr:")) return null;
  return issuePaytrRefund(checkout.iyzicoPaymentId.slice("paytr:".length), checkout.priceTry, checkout.conversationId);
}

export async function issueIyzicoRefund(
  checkout: {
    conversationId: string;
    iyzicoPaymentId?: string | null;
    iyzicoPaymentTransactionId?: string | null;
    priceTry: string;
    completedAt?: Date | null;
    createdAt: Date;
  },
  clientIp = "127.0.0.1",
): Promise<{ ok: boolean; requiresManualReview?: boolean; error?: string }> {
  // PayTR ile alınmış ödeme ("paytr:" işaretli) → iade PayTR İade API'sinden yapılır.
  if (checkout.iyzicoPaymentId?.startsWith("paytr:")) {
    return issuePaytrRefund(checkout.iyzicoPaymentId.slice("paytr:".length), checkout.priceTry, checkout.conversationId);
  }

  // Legacy ödeme: iyzicoPaymentId kaydedilmemiş → iyzico çağrısı yapılamaz
  if (!checkout.iyzicoPaymentId) {
    logger.warn("payment",
      `${IYZICO_REFUND_LOG} iyzicoPaymentId eksik — manüel iade gerekiyor conversationId=${checkout.conversationId}`,
    );
    return { ok: true, requiresManualReview: true };
  }

  if (!env.iyzicoEnabled) {
    return { ok: false, error: "iyzico_not_configured" };
  }

  const iyzipay = getIyzipay();
  const refundConversationId = randomUUID();
  const safeIp = /^\d{1,3}(\.\d{1,3}){3}$/.test(clientIp ?? "") ? clientIp : "127.0.0.1";

  // Aynı takvim günü → cancel (anlık), farklı gün → refund
  const completedAt = checkout.completedAt ?? checkout.createdAt;
  const now = new Date();
  const isToday =
    completedAt.getFullYear() === now.getFullYear() &&
    completedAt.getMonth() === now.getMonth() &&
    completedAt.getDate() === now.getDate();

  if (isToday) {
    try {
      const cancelResult = await promisifyCancel(iyzipay, {
        locale: Iyzipay.LOCALE.TR,
        conversationId: refundConversationId,
        paymentId: checkout.iyzicoPaymentId,
        ip: safeIp,
      });
      logger.info("payment",`${IYZICO_REFUND_LOG} cancel sonucu`, {
        status: cancelResult.status,
        errorCode: cancelResult.errorCode,
        errorMessage: cancelResult.errorMessage,
      });
      if (cancelResult.status === "success") return { ok: true };
      logger.warn("payment",`${IYZICO_REFUND_LOG} cancel başarısız, refund deneniyor`, { errorCode: cancelResult.errorCode });
    } catch (cancelErr) {
      logger.warn("payment",`${IYZICO_REFUND_LOG} cancel hata fırlattı, refund deneniyor`, cancelErr instanceof Error ? cancelErr.message : String(cancelErr));
    }
  }

  if (!checkout.iyzicoPaymentTransactionId) {
    logger.warn("payment",
      `${IYZICO_REFUND_LOG} iyzicoPaymentTransactionId eksik — manüel iade gerekiyor conversationId=${checkout.conversationId}`,
    );
    return { ok: true, requiresManualReview: true };
  }

  try {
    const refundResult = await promisifyRefund(iyzipay, {
      locale: Iyzipay.LOCALE.TR,
      conversationId: refundConversationId,
      paymentTransactionId: checkout.iyzicoPaymentTransactionId,
      price: checkout.priceTry,
      currency: Iyzipay.CURRENCY.TRY,
      ip: safeIp,
    });
    logger.info("payment",`${IYZICO_REFUND_LOG} refund sonucu`, {
      status: refundResult.status,
      errorCode: refundResult.errorCode,
      errorMessage: refundResult.errorMessage,
    });
    if (refundResult.status === "success") return { ok: true };
    return { ok: false, error: refundResult.errorMessage ?? refundResult.errorCode ?? "iyzico_refund_failed" };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.error("payment",`${IYZICO_REFUND_LOG} refund hata fırlattı`, msg);
    return { ok: false, error: msg };
  }
}

/** Satın alımdan itibaren kaç gün içinde tam iade hakkı vardır. */
export const REFUND_WINDOW_DAYS = 7;

export type RefundResult =
  | { ok: true; conversationId: string; userId: string; planBefore: string; downgraded: boolean }
  | { ok: false; reason: "not_found" | "already_refunded" | "window_expired" | "not_completed" | "ai_unlocked" | "credit_pack_final" | "no_refund_final" }
  | { ok: false; reason: "provider_failed"; detail: string };

/**
 * Hem admin manuel iadesi hem de iyzico webhook bildirimi için ortak iade mantığı.
 * - 7 günlük pencere kontrolü yapar.
 * - Kullanıcı planını FREE'ye düşürür.
 * - PaymentCheckout.status'u "refunded" yapar.
 * - subscriptionExpiry'yi null'a çeker (org varsa da).
 */
export async function processRefund(
  conversationId: string,
  reason: string,
  /** Doğrulamalar geçtikten SONRA, veritabanı değişmeden ÖNCE çağrılır (ör. PayTR'ye iade). Başarısızsa hiçbir şey değişmez. */
  providerRefund?: (checkout: { conversationId: string; iyzicoPaymentId: string | null; priceTry: string }) => Promise<{ ok: boolean; error?: string }>,
  /**
   * ignoreWindow — yalnız yönetici: 7 günlük süre aşılmış olsa da iade et (diğer bütün adımlar aynıdır).
   * allowUsedCredits — KREDİ PAKETİ İADE EDİLMEZ; yalnız bu verilirse iade kaydedilir (bizden kaynaklanan hata
   * için yönetici zorlaması ya da paranın zaten iade edildiğini bildiren sağlayıcı bildirimi). Hesapta kalan
   * paket kredisi silinir.
   */
  /** withPackage — paket iadesine bağlı koltuk iadesi: müşterinin iade sayacına ayrıca yazılmaz. */
  opts?: { ignoreWindow?: boolean; allowUsedCredits?: boolean; withPackage?: boolean },
): Promise<RefundResult> {
  const checkout = await prisma.paymentCheckout.findUnique({
    where: { conversationId },
  });

  if (!checkout) {
    logger.warn("payment",`${REFUND_LOG} conversationId not found`, { conversationId });
    return { ok: false, reason: "not_found" };
  }

  if (checkout.status === "refunded" || checkout.refundedAt) {
    logger.info("payment",`${REFUND_LOG} already refunded — idempotent skip`, { conversationId });
    return { ok: false, reason: "already_refunded" };
  }

  if (checkout.status !== "completed") {
    logger.warn("payment",`${REFUND_LOG} checkout not completed, status=${checkout.status}`, { conversationId });
    return { ok: false, reason: "not_completed" };
  }

  // 7 günlük iade penceresi kontrolü
  const completedAt = checkout.completedAt ?? checkout.createdAt;
  const windowMs = REFUND_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  const ageMs = Date.now() - completedAt.getTime();
  if (ageMs > windowMs && !opts?.ignoreWindow) {
    const ageDays = Math.floor(ageMs / (24 * 60 * 60 * 1000));
    logger.warn("payment",`${REFUND_LOG} refund window expired`, { conversationId, ageDays, windowDays: REFUND_WINDOW_DAYS });
    return { ok: false, reason: "window_expired" };
  }

  const planBefore = checkout.plan;

  // Yapay zekâ hakkının tamamını açan müşteri 7 günlük iade garantisinden vazgeçmiştir; yalnız yönetici
  // zorlaması ya da paranın zaten iade edildiğini bildiren sağlayıcı bildirimi iade kaydedebilir.
  if (checkout.aiFullAccessAt && !opts?.ignoreWindow && !opts?.allowUsedCredits) {
    logger.warn("payment", `${REFUND_LOG} yapay zekâ hakkı tamamen açılmış, garanti sona erdi`, { conversationId });
    return { ok: false, reason: "ai_unlocked" };
  }

  // 7 Günlük Geçiş iade edilmez (ödemede açıkça onaylanır); yalnız yönetici zorlaması / sağlayıcı bildirimi iade kaydedebilir.
  if (checkout.noRefund && opts?.allowUsedCredits !== true && !opts?.ignoreWindow) {
    logger.warn("payment", `${REFUND_LOG} bu ödeme iade garantisi dışı (Başlangıç / 7 günlük geçiş)`, { conversationId });
    return { ok: false, reason: "no_refund_final" };
  }

  if (checkout.bonusAiCredits != null && opts?.allowUsedCredits !== true) {
    logger.warn("payment", `${REFUND_LOG} kredi paketi iade edilmez`, { conversationId });
    return { ok: false, reason: "credit_pack_final" };
  }
  // Kredi paketi: krediler PARA İADE EDİLMEDEN ÖNCE geri alınır (iade sürerken harcanamasın).
  const reclaimed = await reclaimPackCredits(checkout);
  const giveCreditsBack = async () => {
    if (reclaimed > 0) {
      await prisma.user.update({ where: { id: checkout.userId }, data: { bonusAiCredits: { increment: reclaimed } } });
    }
  };

  if (providerRefund) {
    let pr: { ok: boolean; error?: string };
    try {
      pr = await providerRefund(checkout);
    } catch (err) {
      await giveCreditsBack();
      throw err;
    }
    if (!pr.ok) {
      await giveCreditsBack();
      logger.error("payment", `${REFUND_LOG} sağlayıcı iadesi başarısız — kayıt değiştirilmedi`, { conversationId, error: pr.error });
      return { ok: false, reason: "provider_failed", detail: pr.error ?? "unknown" };
    }
  }

  let downgraded = false;
  await prisma.$transaction(async (tx) => {
    // Checkout kaydını güncelle
    await tx.paymentCheckout.update({
      where: { conversationId },
      data: {
        status: "refunded",
        refundedAt: new Date(),
        refundReason: reason.slice(0, 500),
        // Fatura henüz kesilmediyse (ertelenmiş fatura) hiç kesilmeyecek; iade faturası da gerekmez.
        ...(checkout.invoiceStatus === "scheduled" || checkout.invoiceStatus === null
          ? { invoiceStatus: "skipped_refunded" }
          : {}),
      },
    });

    // CV Geçişi / kredi paketi / ek koltuk iadesi PLANI düşürmez; kurallar subscription-period.ts'te.
    ({ downgraded } = await applyRefundToAccount(tx, checkout));
    if (!opts?.withPackage) {
      await tx.user.update({
        where: { id: checkout.userId },
        data: {
          ...(checkout.cvPassHours != null ? { cvPassUntil: new Date() } : {}),
          totalRefunds: { increment: 1 },
          lastRefundedAt: new Date(),
        },
      });
    }
  });
  // İade edilen ekip sahibinin üyeleri Business'tan çıkar; koltuk iadesinde fazlalık askıya alınır.
  await syncTeamSafely(checkout.userId);

  logger.info("payment",`${REFUND_LOG} refund processed`, {
    conversationId,
    userId: checkout.userId,
    planBefore,
    reason,
  });

  // İade faturası — arka planda tetikle, abonelik akışını bloke etme
  void triggerCreditNote(checkout.id, checkout.userId, reason).catch((err) => {
    logger.error("payment",`${REFUND_LOG} triggerCreditNote error`, err instanceof Error ? err.message : err);
  });

  return { ok: true, conversationId, userId: checkout.userId, planBefore, downgraded };
}

/**
 * İade edilen kredi paketinin kredilerini hesaptan düşer; bir kısmı harcanmışsa kalanı silinir.
 * Dönüş: düşülen kredi.
 */
async function reclaimPackCredits(checkout: { userId: string; bonusAiCredits: number | null }): Promise<number> {
  const pack = checkout.bonusAiCredits ?? 0;
  if (pack <= 0) return 0;
  const take = async (amount: number) =>
    (
      await prisma.user.updateMany({
        where: { id: checkout.userId, bonusAiCredits: { gte: amount } },
        data: { bonusAiCredits: { decrement: amount } },
      })
    ).count === 1;
  if (await take(pack)) return pack;
  const holder = await prisma.user.findUnique({ where: { id: checkout.userId }, select: { bonusAiCredits: true } });
  const left = Math.min(pack, holder?.bonusAiCredits ?? 0);
  return left > 0 && (await take(left)) ? left : 0;
}

// ---------------------------------------------------------------------------
// triggerCreditNote — iade sonrası fatura işlemi.
// KARAR (muhasebeci): satılan hizmet için biz ASLA iade faturası kesmeyiz.
//  - Bireysel (e-arşiv): kesilmiş fatura İPTAL edilmelidir (ayın 20'sine kadar). Programla iptal ucu BirFatura'dan
//    teyit edilene dek yönetici e-postayla uyarılır ve panelde "fatura iptali bekleniyor" görünür.
//  - Kurumsal: karşı taraf bize iade faturası keser (return-invoice.service.ts); burada ek iş yoktur.
// ---------------------------------------------------------------------------

async function triggerCreditNote(
  checkoutId: string,
  _userId: string,
  reason: string,
): Promise<void> {
  const invoice = await prisma.invoice.findUnique({ where: { checkoutId } });
  if (!invoice?.externalId) return; // fatura hiç kesilmemiş → yapılacak bir şey yok
  if (invoice.returnStatus) return; // kurumsal iade-faturası akışı kendi durumunu yönetir
  const { markInvoiceCancelNeeded } = await import("./return-invoice.service.js");
  await markInvoiceCancelNeeded(invoice, reason);
}
