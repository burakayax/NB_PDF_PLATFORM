import { adminUserDisputeFileController, adminVerifyOutputFileController } from "./dispute.admin.js";
import { adminFinancialExportController } from "./financial-export.admin.js";
import { adminListPaymentsController } from "./payments-list.admin.js";
import { adminArchivePaymentsController, adminUnarchivePaymentsController } from "./payment-archive.admin.js";
import { adminPaymentsSummaryController } from "./payments-summary.admin.js";
import { adminPaytrStatusController } from "./payment-paytr-status.admin.js";
import { adminCardListStatusController } from "./payment-card-list-status.admin.js";
import { adminInvoiceActionController } from "./payment-invoice-action.admin.js";
import { getAdminMarketingStats, getAdminToday } from "./admin-today.service.js";
import { cmsVersionsController, mediaMetaListController, mediaMetaPutController } from "./content-admin.js";
import { adminServiceStatusController } from "./service-status.admin.js";
import { adminToolCallsController } from "./tool-calls.admin.js";
import { adminAuditSearchController } from "./audit-log-search.admin.js";
import { adminSystemOverviewController } from "../autoheal/system-overview.admin.js";
import express, { Router } from "express";
import multer from "multer";
import { asyncHandler } from "../../lib/async-handler.js";
import { requireAdmin } from "../../middleware/admin.middleware.js";
import {
  adminContractReviewProofController,
  adminListContractReviewsController,
  adminVerifyContractReviewController,
} from "../ai/contract-review.admin.js";
import {
  adminAddBlockedEmailController,
  adminAdjustCreditsController,
  adminAuditLogController,
  adminControlMetaController,
  adminCreateCouponController,
  adminListCampaignsController,
  adminCreateCampaignController,
  adminUpdateCampaignController,
  adminDeleteCampaignController,
  adminTestCampaignController,
  adminCreateUserController,
  adminDeleteUserController,
  adminDownloadLogProofController,
  adminGetAppSettingsController,
  adminGetCmsController,
  adminGetMarketingController,
  adminListCouponsController,
  adminGetSettingsController,
  adminGrantCreditsController,
  adminGrantBonusOpsController,
  adminSetCustomDailyLimitController,
  adminListBlockedEmailsController,
  adminListDownloadLogsController,
  adminListMediaController,
  adminListToolRegistryController,
  adminListUsersController,
  adminPostMarketingBroadcastController,
  adminGetBroadcastAudienceController,
  adminOverviewController,
  adminPatchCouponController,
  adminPatchSettingsController,
  adminPutAppSettingsController,
  adminPutMarketingAutomationController,
  adminPlansController,
  adminPutCmsController,
  adminPutPackagesMarketingController,
  adminPutPaymentPricesController,
  adminPutPlanLimitsController,
  adminPutTierBookController,
  adminPutPlansOverrideController,
  adminPutToolRegistryController,
  adminPutTOOLSController,
  adminRemoveBlockedEmailController,
  adminRollbackRevisionController,
  adminSettingRevisionsController,
  adminSystemResetController,
  adminTOOLSController,
  adminUpdateUserController,
  adminGrantTempPlanController,
  adminSetTeamSeatsController,
  adminUploadMediaController,
  adminUsageExportController,
  adminUsageSeriesController,
  adminGetUserDetailController,
  adminIssueRefundController,
  adminResetRateLimitController,
} from "./admin.controller.js";
import { adminJourneyInsightsController, adminJourneySessionsController, adminJourneySummaryController, adminLiveVisitorsController } from "./journey/journey.controller.js";
// SVG is intentionally excluded: SVG files can embed JavaScript and cause stored XSS.
const ALLOWED_MIME = /^image\/(png|jpeg|gif|webp)$|^application\/pdf$/;
const ALLOWED_EXT = /\.(png|jpe?g|gif|webp|pdf)$/i;

const mediaUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const okMime = ALLOWED_MIME.test(file.mimetype);
    const okExt = ALLOWED_EXT.test(file.originalname);
    if (okMime && okExt) {
      cb(null, true);
      return;
    }
    cb(new Error("Unsupported file type"));
  },
});

export const adminRouter = Router();

adminRouter.use(requireAdmin);

adminRouter.get("/overview", asyncHandler(adminOverviewController));
adminRouter.get("/marketing-stats", asyncHandler(async (_req, res) => {
  res.json(await getAdminMarketingStats());
}));
adminRouter.get("/today", asyncHandler(async (req, res) => {
  res.json(await getAdminToday(Number(req.query.days) || 1));
}));
adminRouter.get("/stats", asyncHandler(adminOverviewController));

adminRouter.get("/tool-calls", asyncHandler(adminToolCallsController));
adminRouter.get("/users", asyncHandler(adminListUsersController));
adminRouter.post("/users", asyncHandler(adminCreateUserController));
adminRouter.get("/users/:id/detail", asyncHandler(adminGetUserDetailController));
adminRouter.delete("/users/:id", asyncHandler(adminDeleteUserController));
adminRouter.patch("/users/:id", asyncHandler(adminUpdateUserController));
adminRouter.post("/users/:id/temp-plan", asyncHandler(adminGrantTempPlanController));
adminRouter.post("/users/:id/team-seats", asyncHandler(adminSetTeamSeatsController));

adminRouter.get("/coupons", asyncHandler(adminListCouponsController));
adminRouter.post("/coupons", asyncHandler(adminCreateCouponController));
adminRouter.patch("/coupons/:id", asyncHandler(adminPatchCouponController));

// Pazarlama e-posta kampanyaları (admin CMS)
adminRouter.get("/email-campaigns", asyncHandler(adminListCampaignsController));
adminRouter.post("/email-campaigns", asyncHandler(adminCreateCampaignController));
adminRouter.patch("/email-campaigns/:id", asyncHandler(adminUpdateCampaignController));
adminRouter.delete("/email-campaigns/:id", asyncHandler(adminDeleteCampaignController));
adminRouter.post("/email-campaigns/:id/test", asyncHandler(adminTestCampaignController));

adminRouter.get("/blocked-emails", asyncHandler(adminListBlockedEmailsController));
adminRouter.post("/blocked-emails", asyncHandler(adminAddBlockedEmailController));
adminRouter.delete("/blocked-emails", asyncHandler(adminRemoveBlockedEmailController));

adminRouter.get("/settings", asyncHandler(adminGetSettingsController));
adminRouter.put("/settings", asyncHandler(adminPatchSettingsController));

adminRouter.get("/app-settings", asyncHandler(adminGetAppSettingsController));
adminRouter.put("/app-settings", asyncHandler(adminPutAppSettingsController));

adminRouter.get("/tool-registry", asyncHandler(adminListToolRegistryController));
adminRouter.put("/tool-registry/:id", asyncHandler(adminPutToolRegistryController));

adminRouter.get("/control/meta", asyncHandler(adminControlMetaController));
adminRouter.get("/audit-log", asyncHandler(adminAuditLogController));
adminRouter.get("/audit-log/search", asyncHandler(adminAuditSearchController));
adminRouter.get("/system-overview", asyncHandler(adminSystemOverviewController));
adminRouter.get("/revisions", asyncHandler(adminSettingRevisionsController));
adminRouter.post("/revisions/rollback", asyncHandler(adminRollbackRevisionController));
adminRouter.post("/system/reset", asyncHandler(adminSystemResetController));

adminRouter.get("/cms", asyncHandler(adminGetCmsController));
adminRouter.put("/cms", asyncHandler(adminPutCmsController));
adminRouter.get("/cms/versions", asyncHandler(cmsVersionsController));
adminRouter.get("/media/meta", asyncHandler(mediaMetaListController));
adminRouter.put("/media/:id/meta", asyncHandler(mediaMetaPutController));

adminRouter.get("/plans", asyncHandler(adminPlansController));
adminRouter.put("/plans/pricing", asyncHandler(adminPutPaymentPricesController));
adminRouter.put("/plans/limits", asyncHandler(adminPutPlanLimitsController));
adminRouter.put("/plans/tiers", asyncHandler(adminPutTierBookController));
adminRouter.put("/plans/override", asyncHandler(adminPutPlansOverrideController));
adminRouter.put("/packages/marketing", asyncHandler(adminPutPackagesMarketingController));

adminRouter.post("/media", mediaUpload.single("file"), asyncHandler(adminUploadMediaController));
adminRouter.get("/media", asyncHandler(adminListMediaController));

adminRouter.get("/TOOLS", asyncHandler(adminTOOLSController));
adminRouter.put("/TOOLS/config", asyncHandler(adminPutTOOLSController));

adminRouter.get("/reports/usage-series", asyncHandler(adminUsageSeriesController));
adminRouter.get("/reports/usage-export", asyncHandler(adminUsageExportController));
adminRouter.get("/download-logs", asyncHandler(adminListDownloadLogsController));
adminRouter.get("/download-logs/:id/proof", asyncHandler(adminDownloadLogProofController));

// İtiraz/anlaşmazlık: kullanıcı dosyası (ödeme+kullanım+indirme+parmak izi) ve dosya doğrulama.
adminRouter.get("/users/:id/dispute-file", asyncHandler(adminUserDisputeFileController));
adminRouter.get("/financial-export", asyncHandler(adminFinancialExportController));
adminRouter.get("/service-status", asyncHandler(adminServiceStatusController));
adminRouter.post(
  "/output-records/verify",
  express.raw({ type: ["application/pdf", "application/octet-stream", "application/zip"], limit: "100mb" }),
  asyncHandler(adminVerifyOutputFileController),
);

// Sözleşme Denetçisi: kayıt defteri, delil çıktısı ve PDF doğrulama (anlaşmazlık/dava için).
adminRouter.get("/contract-reviews", asyncHandler(adminListContractReviewsController));
adminRouter.get("/contract-reviews/:id/proof", asyncHandler(adminContractReviewProofController));
adminRouter.post(
  "/contract-reviews/verify",
  express.raw({ type: ["application/pdf", "application/octet-stream"], limit: "40mb" }),
  asyncHandler(adminVerifyContractReviewController),
);

adminRouter.post("/credits/grant", asyncHandler(adminGrantCreditsController));
adminRouter.post("/credits/adjust", asyncHandler(adminAdjustCreditsController));

// Günlük kullanım hakkı: bugünlük bonus (+N) ve kullanıcıya özel kalıcı limit.
adminRouter.post("/usage/grant-today", asyncHandler(adminGrantBonusOpsController));
adminRouter.post("/usage/custom-daily-limit", asyncHandler(adminSetCustomDailyLimitController));

adminRouter.get("/payments", asyncHandler(adminListPaymentsController));
adminRouter.post("/payments/archive", asyncHandler(adminArchivePaymentsController));
adminRouter.post("/payments/unarchive", asyncHandler(adminUnarchivePaymentsController));
adminRouter.get("/payments/summary", asyncHandler(adminPaymentsSummaryController));
adminRouter.get("/payments/card-list-status", asyncHandler(adminCardListStatusController));
adminRouter.get("/payments/:conversationId/paytr-status", asyncHandler(adminPaytrStatusController));
adminRouter.post("/payments/:conversationId/refund", asyncHandler(adminIssueRefundController));
adminRouter.post("/payments/:conversationId/invoice-action", asyncHandler(adminInvoiceActionController));

adminRouter.post("/rate-limit/reset/:userId", asyncHandler(adminResetRateLimitController));

// Kullanıcı yolculuğu — misafir/üye huni takibi (bkz. journey/journey.service.ts)
adminRouter.get("/journeys", asyncHandler(adminJourneySessionsController));
adminRouter.get("/journeys/summary", asyncHandler(adminJourneySummaryController));
adminRouter.get("/journeys/insights", asyncHandler(adminJourneyInsightsController));
adminRouter.get("/journeys/live", asyncHandler(adminLiveVisitorsController));

adminRouter.get("/marketing", asyncHandler(adminGetMarketingController));
adminRouter.put("/marketing/automation", asyncHandler(adminPutMarketingAutomationController));
adminRouter.get("/marketing/audience", asyncHandler(adminGetBroadcastAudienceController));
adminRouter.post("/marketing/broadcast", asyncHandler(adminPostMarketingBroadcastController));
