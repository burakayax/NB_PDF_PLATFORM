import { BUSINESS_TEAM, SHORT_PASS } from "../../lib/plan-catalogue.js";
import { getPlanLimitsPublic, getTierBook } from "../../lib/packages-config.service.js";
import { getGuestClosedTools, getGuestLimits } from "./plan-runtime.js";
import { PLAN_CHECKOUT_WHERE } from "../payment/subscription-period.js";
import { refundSeatsBoughtAfterPackage } from "../payment/package-refund-seats.service.js";
import { resolvePurchaser } from "../../lib/purchaser.js";
import type { Request, Response } from "express";
import { logger } from "../../lib/file-log.js";
import { HttpError } from "../../lib/http-error.js";
import { prisma } from "../../lib/prisma.js";
import {
  getSubscriptionStatus,
  getSubscriptionSummary,
  listPlans,
} from "./subscription.service.js";
import {
  processRefund,
  REFUND_WINDOW_DAYS,
  issueIyzicoRefund,
  checkRefundAbuse,
} from "../payment/payment.service.js";
import { sendMail } from "../../lib/mailer.js";
import { createSubscriptionCancelledEmailTemplate } from "./subscription.email.js";

/** İptal nedeni (isteğe bağlı). Panelde okunur Türkçe etikete çevrilir (frontend admin/insights). */
export const CANCEL_REASONS = [
  "too_expensive",
  "not_using",
  "missing_feature",
  "found_alternative",
  "quality",
  "temporary",
  "other",
] as const;

/** İptal nedenini kaydeder. Başarısızlık iptali bozmaz (ölçüm ikincil). */
async function saveCancellationFeedback(
  request: Request,
  userId: string,
  plan: string,
  action: "refunded" | "cancel_pending",
): Promise<void> {
  try {
    const body = (request.body ?? {}) as { reason?: unknown; note?: unknown };
    const reason =
      typeof body.reason === "string" && (CANCEL_REASONS as readonly string[]).includes(body.reason)
        ? body.reason
        : "skipped";
    const note = typeof body.note === "string" && body.note.trim() ? body.note.trim().slice(0, 500) : null;
    await prisma.cancellationFeedback.create({ data: { userId, plan, reason, note, action } });
  } catch (err) {
    logger.error("subscription", "cancellation feedback kaydı başarısız (non-fatal)", { detail: String(err) });
  }
}

/*
 * Daily-quota HTTP surface (``/assert-feature`` and ``/record-usage``) has
 * been removed along with the legacy daily-limit system. All tool gating
 * now goes through the entitlement engine (``/api/entitlement/*``). The
 * remaining controllers are read-only surfaces for plan / status data.
 */

function requireUserId(request: Request) {
  const userId = request.authUser?.id;
  if (!userId) {
    throw new HttpError(401, "Authentication is required.");
  }
  return userId;
}

export async function listPlansController(_request: Request, response: Response) {
  response.json({
    plans: await listPlans(),
    guest: { closedDeviceTools: await getGuestClosedTools(), limits: await getGuestLimits() },
    // Plan merdiveni (dosya sayısı, sayfa, süre, deneme araçları): kod varsayılanı + panel geçersiz kılması.
    tierBook: await getTierBook(),
    planLimits: await getPlanLimitsPublic(),
    // İşletme ekip sayıları (koltuk, havuz): ön yüz metinleri bunlardan üretilir.
    team: BUSINESS_TEAM,
  });
}

export async function currentSubscriptionController(request: Request, response: Response) {
  const userId = requireUserId(request);
  const summary = await getSubscriptionSummary(userId);
  response.json(summary);
}

export async function subscriptionStatusController(request: Request, response: Response) {
  const userId = requireUserId(request);
  const status = await getSubscriptionStatus(userId);
  response.json(status);
}

/**
 * Self-service abonelik iptali.
 * - 7 gün içinde: tam iade + anında FREE'ye düşür
 * - 7 günden sonra: abonelik süresi dolana kadar aktif kalır, yenileme yapılmaz
 */
export async function cancelSubscriptionController(request: Request, response: Response) {
  // Ekipte iptal/iadeyi yalnız paket sahibi ya da yöneticisi yapar; işlem sahibin paketine uygulanır.
  const userId = (await resolvePurchaser(requireUserId(request))).payerId;

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new HttpError(404, "User not found.");
  if (user.plan === "FREE") {
    throw new HttpError(400, "Aktif ücretli bir aboneliğiniz bulunmamaktadır.");
  }

  // En son tamamlanmış PAKET ödemesi. Ek koltuk ve kredi paketi bu düğmeyle iade edilmez
  // (eskiden son ödeme neyse o iade ediliyor, "aboneliğiniz iptal edildi" deniyordu).
  const lastCheckout = await prisma.paymentCheckout.findFirst({
    where: { userId, status: "completed", ...PLAN_CHECKOUT_WHERE },
    orderBy: { completedAt: "desc" },
  });

  if (!lastCheckout) {
    // Yalnız 7 Günlük Geçiş varsa: iade edilmez ve yenilenmez; ne olacağı açıkça söylenir.
    const noRefundCheckout = await prisma.paymentCheckout.findFirst({
      where: { userId, status: "completed", noRefund: true, seatsOnly: false, bonusAiCredits: null, cvPassHours: null },
      orderBy: { completedAt: "desc" },
      select: { plan: true, subscriptionDays: true },
    });
    if (noRefundCheckout) {
      const isPass = noRefundCheckout.plan === SHORT_PASS.plan && noRefundCheckout.subscriptionDays === SHORT_PASS.days;
      throw new HttpError(
        400,
        isPass
          ? "7 Günlük Geçiş iade edilmez ve kendiliğinden yenilenmez. Süre dolunca hesabınız otomatik olarak Ücretsiz plana döner; yapmanız gereken bir şey yok."
          : "Başlangıç paketi iade edilmez (ödemede onayladığınız gibi) ve kendiliğinden yenilenmez. Süre dolunca hesabınız otomatik olarak Ücretsiz plana döner; yapmanız gereken bir şey yok.",
      );
    }
    throw new HttpError(404, "Paket ödemesi kaydı bulunamadı. Destek ekibiyle iletişime geçin.");
  }

  const completedAt = lastCheckout.completedAt ?? lastCheckout.createdAt;
  const ageMs = Date.now() - completedAt.getTime();
  // Yapay zekâ hakkının tamamını açan müşteride iade yok: iptal, süre sonuna kadar kullanımdır.
  // Bu karar para sağlayıcıya GÖNDERİLMEDEN verilmelidir.
  const withinWindow = ageMs <= REFUND_WINDOW_DAYS * 24 * 60 * 60 * 1000 && !lastCheckout.aiFullAccessAt;

  if (withinWindow) {
    // Kötüye kullanım koruması
    const abuseCheck = await checkRefundAbuse(userId);
    if (!abuseCheck.allowed) {
      const msg = abuseCheck.reason === "cooling_period"
        ? `İade talebiniz şu an işlenemez. Son iade işleminizden ${30} gün geçmesi gerekmektedir.`
        : "İade limitinize ulaştınız. Lütfen destek ekibiyle iletişime geçin.";
      throw new HttpError(429, msg);
    }

    // iyzico'ya iade isteği gönder
    const rawIp =
      (request.headers["x-forwarded-for"] as string | undefined)
        ?.split(",")[0]
        ?.trim() ??
      request.ip ??
      "127.0.0.1";

    const refundIssued = await issueIyzicoRefund(lastCheckout, rawIp);

    if (!refundIssued.ok) {
      logger.error("subscription","cancelSubscription: iyzico iade başarısız", {
        error: refundIssued.error,
        conversationId: lastCheckout.conversationId,
      });
      throw new HttpError(502, "İade işlemi sırasında bir hata oluştu. Lütfen destek ekibiyle iletişime geçin.");
    }

    if (refundIssued.requiresManualReview) {
      logger.warn("subscription","cancelSubscription: eski ödeme kaydı — iyzico manüel iade gerekiyor", {
        conversationId: lastCheckout.conversationId,
        userId,
      });
    }

    // DB güncelle + iade faturasını tetikle
    const refundReason = refundIssued.requiresManualReview
      ? "self_service_cancel_manual_review"
      : "self_service_cancel_refund";

    const result = await processRefund(lastCheckout.conversationId, refundReason);
    if (!result.ok) {
      if (result.reason === "already_refunded") {
        throw new HttpError(409, "Bu abonelik için zaten iade işlendi.");
      }
      throw new HttpError(500, "İade kaydı oluşturulamadı. Lütfen destek ekibiyle iletişime geçin.");
    }

    // Admin incelemesi gerekiyorsa kullanıcıyı işaretle (non-fatal)
    if (abuseCheck.requiresAdminReview) {
      prisma.user.update({
        where: { id: userId },
        data: { refundAbuseFlagged: true },
      }).catch((e) => logger.error("subscription","refundAbuseFlagged update hatası", e));
      logger.warn("subscription","cancelSubscription: kullanıcı admin incelemesi için işaretlendi", { userId });
    }

    // Hesap Ücretsiz plana düştüyse paketten sonra alınan ek koltuklar da iade edilir.
    const seats = result.downgraded
      ? await refundSeatsBoughtAfterPackage(lastCheckout.conversationId, (seat) => issueIyzicoRefund(seat, rawIp))
      : null;

    // İptal + iade bildirimi e-postası (non-fatal)
    void sendCancellationEmail(user.email, user.plan, user.preferredLanguage, true, undefined);
    void saveCancellationFeedback(request, userId, user.plan, "refunded");

    let message = "Aboneliğiniz iptal edildi ve ücret iade edildi.";
    if (seats && seats.failed.length > 0) {
      message += " Sonradan aldığınız ek koltukların bir kısmının iadesi otomatik tamamlanamadı; ekibimiz elle tamamlayacak.";
    } else if (seats && seats.refunded > 0) {
      message += " Sonradan aldığınız ek koltukların ücreti de iade edildi.";
    }
    response.json({ ok: true, action: "refunded", message });
  } else {
    // 7 günden sonra: yenilemeyi iptal et, süre dolana kadar aktif
    const orgId = lastCheckout.organizationId ?? user.organizationId;
    if (orgId) {
      await prisma.organization.update({
        where: { id: orgId },
        data: { subscriptionStatus: "canceled" },
      });
    }

    // İptal bildirimi e-postası — dönem sonu tarihiyle (non-fatal)
    let effective: string | undefined;
    if (orgId) {
      const org = await prisma.organization.findUnique({
        where: { id: orgId },
        select: { subscriptionExpiry: true },
      });
      if (org?.subscriptionExpiry) {
        effective = new Date(org.subscriptionExpiry).toLocaleDateString(
          user.preferredLanguage === "tr" ? "tr-TR" : "en-US",
          { dateStyle: "long" },
        );
      }
    }
    void sendCancellationEmail(user.email, user.plan, user.preferredLanguage, false, effective);
    void saveCancellationFeedback(request, userId, user.plan, "cancel_pending");

    response.json({
      ok: true,
      action: "cancel_pending",
      message: "Aboneliginiz iptal edildi. Mevcut donem sonunda FREE plana gececeksiniz.",
    });
  }
}

/** İptal bildirimi e-postası gönderir; başarısızlık akışı bozmaz (non-fatal). */
async function sendCancellationEmail(
  email: string,
  planName: string,
  lang: "tr" | "en",
  refunded: boolean,
  effectiveDate: string | undefined,
): Promise<void> {
  try {
    const tpl = createSubscriptionCancelledEmailTemplate({ planName, effectiveDate, refunded, lang });
    await sendMail({ to: email, ...tpl });
  } catch (err) {
    logger.error("subscription", "cancellation email failed (non-fatal)", { detail: String(err) });
  }
}
