import { demoAdminRouter } from "../modules/demo/demo.admin.routes.js";
import { Router } from "express";
import { accessRouter } from "../modules/access/access.routes.js";
import { asyncHandler } from "../lib/async-handler.js";
import { nightlySummaryController } from "../modules/nightly-summary/nightly-summary.js";
import { agentGscController, agentSocialPostsController, agentMailController } from "../modules/agent-data/agent-data.js";
import { adminRouter } from "../modules/admin/admin.routes.js";
import { analyticsRouter } from "../modules/analytics/analytics.routes.js";
import { authRouter } from "../modules/auth/auth.routes.js";
import { contactRouter } from "../modules/contact/contact.routes.js";
import { deviceRouter } from "../modules/device/device.routes.js";
import { entitlementRouter } from "../modules/entitlement/entitlement.routes.js";
import { licenseRouter } from "../modules/license/license.routes.js";
import { monitoringRouter } from "../modules/monitoring/monitoring.routes.js";
import { env } from "../config/env.js";
import { paymentsDisabledRouter } from "../modules/payment/no-op.routes.js";
import { paymentRouter } from "../modules/payment/payment.routes.js";
import { paymentsRouter } from "../modules/payment/payments.routes.js";
import { publicRouter } from "../modules/public/public.routes.js";
import { subscriptionRouter } from "../modules/subscription/subscription.routes.js";
import { userRouter } from "../modules/user/user.routes.js";
import { signatureRouter, publicSignRouter } from "../modules/signature/signature.routes.js";
import orgRouter from "../modules/organization/organization.routes.js";
import billingRouter from "../modules/billing/billing.routes.js";
import teamRouter from "../modules/team/team.controller.js";
import { creditCheckoutRouter } from "../modules/credit-checkout/credit-checkout.routes.js";
import { aiRouter } from "../modules/ai/ai.routes.js";
import { apiKeysRouter } from "../modules/api-keys/api-keys.routes.js";
import { emailRouter } from "../modules/email/email.routes.js";
import { assistantAdminRouter } from "../modules/assistant/assistant.admin.routes.js";
import { assistantRouter } from "../modules/assistant/assistant.routes.js";
import { promoAdminRouter, promoPublicRouter } from "../modules/promo/promo.routes.js";
import { toolRatingAdminRouter } from "../modules/tool-rating/tool-rating.admin.routes.js";
import { emailComplianceAdminRouter } from "../modules/email/email-compliance.admin.routes.js";
import { toolRatingRouter } from "../modules/tool-rating/tool-rating.routes.js";
import { socialRouter } from "../modules/social/social.routes.js";
import { tiktokCallbackRouter } from "../modules/social/tiktok.routes.js";
import { pinterestCallbackRouter } from "../modules/social/pinterest.routes.js";
import { toolReelFactoryRouter, toolReelMediaRouter } from "../modules/social/tool-reel-factory.routes.js";
import { guestCompressAdminRouter } from "../modules/guest-compress/guest-compress.admin.routes.js";
import { autoHealAdminRouter } from "../modules/autoheal/autoheal.admin.routes.js";
import { editorLimitsAdminRouter } from "../modules/editor-limits/editor-limits.admin.routes.js";
import { prisma } from "../lib/prisma.js";
import {
  abuseBlockMiddleware,
  globalApiLimiter,
  authedIpCeilingLimiter,
  requireJwtUnlessPublic,
} from "../middleware/api-security.middleware.js";

export const apiRouter = Router();

// Sıra: kötüye kullanım bloku → dakikalık sınır → JWT (public istisnaları hariç).
apiRouter.use(abuseBlockMiddleware);
apiRouter.use(globalApiLimiter);
apiRouter.use(authedIpCeilingLimiter);
apiRouter.use(requireJwtUnlessPublic);

// Kimlik doğrulama ve ödeme endpoint'lerinin tarayıcı tarafından cache'lenmesini engelle.
apiRouter.use((req, res, next) => {
  const p = req.path;
  if (p.startsWith("/auth") || p.startsWith("/payment") || p.startsWith("/user") || p.startsWith("/admin")) {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    res.setHeader("Pragma", "no-cache");
  }
  next();
});

// NOT: Liveness `/api/health` artık app.ts'te apiRouter'dan ÖNCE mount ediliyor
// (DB'ye dokunan globalApiLimiter/site-config middleware'ini bypass eder) → DB
// koptuğunda bile 200 kalır. Aşağıdaki readiness ucu DB durumunu ayrıca raporlar.

// Readiness — DB'ye hafif `SELECT 1` atar. DB koparsa 503 döner ki dış izleme
// (UptimeRobot) DB kesintisini de yakalasın. Express GET rotası HEAD'e de yanıt
// verir → ücretsiz HEAD monitörü çalışır. Timeout ile hızlı 503 (asla asılı kalmaz).
apiRouter.get("/health/db", async (_request, response) => {
  const DB_PING_TIMEOUT_MS = 5000;
  try {
    await Promise.race([
      prisma.$queryRaw`SELECT 1`,
      new Promise((_resolve, reject) =>
        setTimeout(() => reject(new Error("db_ping_timeout")), DB_PING_TIMEOUT_MS),
      ),
    ]);
    response.json({ status: "ok", service: "nb-pdf-TOOLS-auth-api", db: "up" });
  } catch {
    response.status(503).json({ status: "error", service: "nb-pdf-TOOLS-auth-api", db: "down" });
  }
});

// Araç videosu: herkese açık adres (Instagram/Facebook indirir) ve üretim iş akışının uçları.
apiRouter.use("/public/tool-reels", toolReelMediaRouter);
apiRouter.use("/public/promo", promoPublicRouter);
apiRouter.use("/tool-reel-factory", toolReelFactoryRouter);
apiRouter.use("/public", publicRouter);
apiRouter.use("/access", accessRouter);
// Sosyal medya otomasyonu admin yolunun ALTINDA duruyor: hem Vite vekili
// (/api/admin* → auth API) hem de paneldeki admin istemcisi bu önekle çalışıyor.
apiRouter.use("/admin/tool-ratings", toolRatingAdminRouter);
apiRouter.use("/admin/assistant", assistantAdminRouter);
apiRouter.use("/admin/promo", promoAdminRouter);
apiRouter.use("/admin/email-compliance", emailComplianceAdminRouter);
apiRouter.use("/admin/social", socialRouter);
apiRouter.use("/admin/guest-compress", guestCompressAdminRouter);
apiRouter.use("/admin/autoheal", autoHealAdminRouter);
apiRouter.use("/admin/editor-limits", editorLimitsAdminRouter);
apiRouter.use("/admin/demo", demoAdminRouter);
apiRouter.use("/admin", adminRouter);
// Gecelik özet: yalnız Bearer token ile (NIGHTLY_SUMMARY_TOKEN tanımlı değilse uç kapalı/404). Kişisel veri yok.
apiRouter.get("/internal/nightly-summary", asyncHandler(nightlySummaryController));
// Yapay zekâ ajanları: salt-okunur veri + yönetici e-postası; yalnız AGENT_DATA_TOKEN ile (yoksa 404).
apiRouter.get("/internal/agent/gsc", asyncHandler(agentGscController));
apiRouter.get("/internal/agent/social-posts", asyncHandler(agentSocialPostsController));
apiRouter.post("/internal/agent/mail", asyncHandler(agentMailController));
apiRouter.use("/analytics", analyticsRouter);
// TikTok geri dönüşü girişsizdir (imzalı state ile korunur); genel /auth'tan ÖNCE bağlanmalı.
apiRouter.use("/auth/tiktok", tiktokCallbackRouter);
apiRouter.use("/auth/pinterest", pinterestCallbackRouter);
apiRouter.use("/auth", authRouter);
apiRouter.use("/contact", contactRouter);
apiRouter.use("/email", emailRouter);
apiRouter.use("/device", deviceRouter);
apiRouter.use("/entitlement", entitlementRouter);
apiRouter.use("/errors", monitoringRouter);
// Payments: iyzico rotaları her zaman mount edilir.
// Anahtarlar eksikse 503, service katmanında (payment.service.ts) döner — route
// varlığını key availability'den ayırıyoruz ki webhook endpoint'leri de erişilebilir kalsın.
apiRouter.use("/payment", paymentRouter);
apiRouter.use("/payments", paymentsRouter);
apiRouter.use("/license", licenseRouter);
apiRouter.use("/subscription", subscriptionRouter);
apiRouter.use("/tool-rating", toolRatingRouter);
apiRouter.use("/assistant", assistantRouter);
apiRouter.use("/user", userRouter);
// İmza istekleri: /signatures oturum ister, /sign bağlantı anahtarıyla gelir.
apiRouter.use("/signatures", signatureRouter);
apiRouter.use("/sign", publicSignRouter);
apiRouter.use("/org", orgRouter);
apiRouter.use("/billing", billingRouter);
apiRouter.use("/team", teamRouter);
apiRouter.use("/credit-checkout", creditCheckoutRouter);
apiRouter.use("/ai", aiRouter);
apiRouter.use("/api-keys", apiKeysRouter);
