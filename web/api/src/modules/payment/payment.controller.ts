import type { Request, Response } from "express";
import { logger } from "../../lib/file-log.js";
import express from "express";
import { HttpError } from "../../lib/http-error.js";
import { getClientIp, getPaymentClientIp } from "../../middleware/api-security.middleware.js";
import { createPaymentBodySchema } from "./payment.schema.js";
import { prisma } from "../../lib/prisma.js";
import { topupPackById, topupInvoiceLabel } from "../ai/ai.quota.js";
import { topupCheckoutAmount, CV_PASSES, cvPassById, cvPassCheckoutAmount, cvPassInvoiceLabel, chargeCurrencyForCountry } from "../../lib/plan-catalogue.js";
import { resolvePurchaser } from "../../lib/purchaser.js";
import {
  createPaymentCheckoutSession,
  paymentWorkspaceRedirectUrl,
  processPaymentCallback,
  PaymentFulfillmentDbError,
} from "./payment.service.js";

/** Süre dolunca bile tarayıcıyı SPA’ya gönderiz (iyi/başarısız URL ayrımı güvenilir olmayabilir; ödeme yine PSP tarafında tamamlanmış olabilir). */
const CALLBACK_MAX_MS = 28_000;

export async function createPaymentController(request: Request, response: Response) {
  const userId = request.authUser?.id;
  if (!userId) {
    throw new HttpError(401, "Authentication is required.");
  }

  const parsed = createPaymentBodySchema.safeParse(request.body ?? {});
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message ?? "Invalid request body.");
  }

  // ESKİ uç: onay (ön bilgilendirme / mesafeli satış) denetimi ve kupon/koltuk hesabı yoktur.
  // Ekran yalnız /api/payments/initialize kullanır; bu uç kapatıldı.
  void parsed;
  void getClientIp;
  throw new HttpError(410, "Bu ödeme adresi kullanımdan kalktı. Lütfen ödemeyi sitedeki ödeme ekranından başlatın.");
}

/** POST /api/payment/topup — ek AI kredisi (top-up) satın alma. Abonelik checkout'unu
 * yeniden kullanır; callback plan yerine kredi ekler ve faturayı "Ek AI Hizmet Bedeli"
 * kalemiyle keser. Sadece aktif Pro/Business aboneleri satın alabilir. */
export async function createTopupCheckoutController(request: Request, response: Response) {
  const actorId = request.authUser?.id;
  if (!actorId) {
    throw new HttpError(401, "Authentication is required.");
  }
  // Ekip üyesi kredi alamaz; yöneticinin aldığı kredi paket sahibinin (ekip ortak) hesabına yazılır.
  const purchaser = await resolvePurchaser(actorId);
  const userId = purchaser.payerId;
  const packId = typeof request.body?.packId === "string" ? request.body.packId : "";
  const pack = topupPackById(packId);
  if (!pack) {
    throw new HttpError(400, "Geçersiz paket.");
  }
  // Kredi paketi iade edilmez; bunun dayanağı ödemeden ÖNCE alınan onaydır. Ekran atlatılabildiği için
  // onay sunucuda da aranır ve ödeme kaydına yazılır (onay düğmeye basan kişinindir).
  const consent = (request.body?.consent ?? {}) as {
    termsAccepted?: unknown;
    noRefundAccepted?: unknown;
    documentVersion?: unknown;
  };
  const documentVersion = typeof consent.documentVersion === "string" ? consent.documentVersion : "";
  if (consent.termsAccepted !== true || consent.noRefundAccepted !== true || !/^\d{4}-\d{2}-\d{2}$/.test(documentVersion)) {
    throw new HttpError(
      403,
      "Kredi satın almadan önce sözleşme onayı ile “krediler hemen yüklenir, iade edilmez” onayını işaretlemeniz gerekir.",
    );
  }
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { plan: true, billingCountryCode: true },
  });
  // Pay-per-use: FREE kullanıcı da işlem kredisi satın alabilir (e-posta doğrulaması
  // createPaymentCheckoutSession içinde zorunlu — fatura için yeterli). Plan yalnız
  // PaymentCheckout kaydına yazılır; top-up'ta aktive EDİLMEZ → geçerli bir placeholder.
  const placeholderPlan = user?.plan === "BUSINESS" ? "BUSINESS" : "PRO";

  // Yurtiçi/yurtdışı KDV — abonelikle AYNI güvenli-taraf kuralı:
  //   beyan edilen yabancı ülke → USD + ihracat istisnası (KDV %0)
  //   TR / bilinmiyor          → TRY + KDV %20 (şüphede vergi al)
  // (Eskiden TRY'ye sabitti → yurtdışı müşteriye de yanlışlıkla KDV kesiliyordu.)
  const country = (user?.billingCountryCode ?? "").toUpperCase().trim();
  const isForeign = country !== "" && country !== "TR";
  // TL fiyat KDV dahil gösterilir; ödeme akışı KDV'yi üstüne eklediği için net tutar gönderilir
  // (eskiden brüt gönderiliyordu → müşteri gösterilen fiyatın %20 fazlasını ödüyordu).
  const { currency: checkoutCurrency, amount: price } = topupCheckoutAmount(pack, isForeign);

  const session = await createPaymentCheckoutSession({
    userId,
    plan: placeholderPlan,
    billing: "monthly",
    clientIp: getPaymentClientIp(request),
    priceTryOverride: price,
    checkoutCurrency,
    topupCredits: pack.credits,
    purchaseConsent: { documentVersion, at: new Date() },
    purchasedByUserId: purchaser.onBehalf ? actorId : null,
    basketItemName: topupInvoiceLabel(pack),
  });

  response.status(200).json(session);
}

/** GET /api/payment/cv-passes — CV Geçişi seçenekleri (fiyatın tek kaynağı sunucudur). */
export async function listCvPassesController(request: Request, response: Response) {
  // Her geçişe, bu kullanıcıdan HANGİ para biriminde tahsil edileceği eklenir (ekran buna göre gösterir).
  const userId = request.authUser?.id;
  const user = userId
    ? await prisma.user.findUnique({ where: { id: userId }, select: { billingCountryCode: true } })
    : null;
  const chargeCurrency = chargeCurrencyForCountry(user?.billingCountryCode);
  response.status(200).json({ passes: CV_PASSES.map((p) => ({ ...p, chargeCurrency })) });
}

/**
 * POST /api/payment/cv-pass — CV Geçişi (tüm CV şablonlarını süreli açar; yenilenmez).
 * Abonelik checkout'unu yeniden kullanır; callback plan yerine User.cvPassUntil'i uzatır.
 * FREE kullanıcı da satın alabilir (e-posta doğrulaması createPaymentCheckoutSession'da zorunlu).
 */
export async function createCvPassCheckoutController(request: Request, response: Response) {
  const userId = request.authUser?.id;
  if (!userId) {
    throw new HttpError(401, "Authentication is required.");
  }
  // CV Geçişi kişiseldir; ekip hesabından alınamaz (Business'ta CV şablonları zaten açıktır).
  if ((await resolvePurchaser(userId)).onBehalf) {
    throw new HttpError(403, "Ekip hesabında CV Geçişi satın alınamaz.");
  }
  const passId = typeof request.body?.passId === "string" ? request.body.passId : "";
  const pass = cvPassById(passId);
  if (!pass) {
    throw new HttpError(400, "Geçersiz geçiş türü.");
  }
  // CV Geçişi hemen açılır ve iade edilmez; onay kredi paketiyle AYNI kuralla sunucuda aranır ve ödeme kaydına yazılır.
  const cvConsent = (request.body?.consent ?? {}) as { termsAccepted?: unknown; noRefundAccepted?: unknown; documentVersion?: unknown };
  const cvDocumentVersion = typeof cvConsent.documentVersion === "string" ? cvConsent.documentVersion : "";
  if (cvConsent.termsAccepted !== true || cvConsent.noRefundAccepted !== true || !/^\d{4}-\d{2}-\d{2}$/.test(cvDocumentVersion)) {
    throw new HttpError(
      403,
      "CV Geçişi satın almadan önce sözleşme onayı ile “geçiş hemen açılır; açıldıktan sonra cayma hakkım biter ve iade yapılmaz” onayını işaretlemeniz gerekir.",
    );
  }
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { plan: true, billingCountryCode: true },
  });
  // Plan yalnız PaymentCheckout kaydına yazılır; CV Geçişi'nde AKTİVE EDİLMEZ → geçerli placeholder.
  const placeholderPlan = user?.plan === "BUSINESS" ? "BUSINESS" : "PRO";
  const country = (user?.billingCountryCode ?? "").toUpperCase().trim();
  const isForeign = country !== "" && country !== "TR";
  const { currency: checkoutCurrency, amount: price } = cvPassCheckoutAmount(pass, isForeign);

  const session = await createPaymentCheckoutSession({
    userId,
    plan: placeholderPlan,
    billing: "monthly",
    clientIp: getPaymentClientIp(request),
    priceTryOverride: price,
    checkoutCurrency,
    cvPassHours: pass.hours,
    purchaseConsent: { documentVersion: cvDocumentVersion, at: new Date() },
    basketItemName: cvPassInvoiceLabel(pass),
  });

  response.status(200).json(session);
}

/** iyzico form POST (application/x-www-form-urlencoded); token ile ödeme sonucu alınır. */
export const paymentCallbackUrlencoded = express.urlencoded({ extended: true });

const IYZICO_CB_LOG = "[iyzico/callback]";

function summarizeCallbackBody(body: Record<string, unknown>): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(body)) {
    if (typeof v !== "string" || !v.length) {
      continue;
    }
    if (k === "token") {
      out[k] = v.length <= 8 ? `${v.slice(0, 4)}…` : `${v.slice(0, 6)}…${v.slice(-4)} (${v.length} chars)`;
      continue;
    }
    if (k === "conversationData" || k.includes("data")) {
      out[k] = `${v.slice(0, 24)}… (${v.length} chars)`;
      continue;
    }
    out[k] = v.length > 160 ? `${v.slice(0, 160)}…` : v;
  }
  return out;
}

function pickFirstString(raw: Record<string, unknown>, keys: string[]): string | undefined {
  for (const k of keys) {
    const v = raw[k];
    if (typeof v === "string" && v.trim()) {
      return v.trim();
    }
  }
  return undefined;
}

export async function paymentCallbackController(request: Request, response: Response) {
  const raw = request.body as Record<string, unknown>;
  logger.info("payment",`${IYZICO_CB_LOG} POST received (keys=${Object.keys(raw).join(",")})`, summarizeCallbackBody(raw));

  const token =
    typeof raw.token === "string"
      ? raw.token
      : typeof raw.Token === "string"
        ? raw.Token
        : "";

  const conversationIdFromPost = pickFirstString(raw, [
    "conversationId",
    "ConversationId",
    "conversation_id",
    "paymentConversationId",
    "payment_conversation_id",
  ]);

  logger.info("payment",`${IYZICO_CB_LOG} extracted token=${token ? `"len=${token.length}"` : "MISSING"}, conversationIdFromPost=${conversationIdFromPost ?? "none"}`);

  // Wrap fulfillment so PaymentFulfillmentDbError propagates; other errors resolve to failed-URL.
  const fulfil = processPaymentCallback(token, {
    conversationIdFromRedirect: conversationIdFromPost,
    rawCallbackKeys: Object.keys(raw),
  }).then((url) => ({ url, timedOut: false as const, dbError: null as null | PaymentFulfillmentDbError }))
    .catch((err: unknown) => {
      if (err instanceof PaymentFulfillmentDbError) {
        return { url: null as null, timedOut: false as const, dbError: err };
      }
      // Non-DB errors: log and fall through to failed redirect.
      logger.error("payment",`${IYZICO_CB_LOG} processPaymentCallback rejected unexpectedly`, err);
      return { url: paymentWorkspaceRedirectUrl(false), timedOut: false as const, dbError: null as null };
    });

  const timedOutFallback = new Promise<{ url: string; timedOut: true; dbError: null }>((resolve) => {
    setTimeout(
      () => resolve({ url: paymentWorkspaceRedirectUrl(false), timedOut: true, dbError: null }),
      CALLBACK_MAX_MS,
    );
  });

  const result = await Promise.race([fulfil, timedOutFallback]);

  if (result.timedOut) {
    logger.warn("payment",`${IYZICO_CB_LOG} processing exceeded ${CALLBACK_MAX_MS}ms → 303 Location (fallback failed state; check logs above)`);
  }

  // DB write failed: return 500 so iyzico retries the webhook automatically.
  if (result.dbError) {
    logger.error("payment",
      `${IYZICO_CB_LOG} returning 500 — DB fulfillment error; iyzico will retry`,
      result.dbError.message,
    );
    response.status(500).end();
    return;
  }

  const redirectUrl = result.url!;
  logger.info("payment",`${IYZICO_CB_LOG} sending 303, empty body, Location=${redirectUrl}`);

  // `res.redirect()` Express bazen küçük bir HTML "Redirecting…" gövdesi ekler — tarayıcı ekranda kalıyormuş gibi görünür; yalnız Location başlığı.
  response.writeHead(303, { Location: redirectUrl });
  response.end();
}
