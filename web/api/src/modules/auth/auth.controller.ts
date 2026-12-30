import { demoEditorAccess } from "../demo/demo.view.js";
import { demoStatus } from "../demo/demo.state.js";
import type { DemoAccount } from "@prisma/client";
import type { CookieOptions, NextFunction, Request, Response } from "express";
import { DEVICE_COOKIE_NAME, deviceCtx, newDeviceId, parseDeviceId } from "./device-context.js";
import { z } from "zod";
import { prisma } from "../../lib/prisma.js";
import { signGoogleSignupToken, verifyGoogleSignupToken } from "../../lib/google-signup-token.js";
import { recordMarketingConsent, SIGNUP_CONSENT_TEXT } from "../email/marketing-consent.service.js";
import {
  logGoogleOAuth,
  logLoginAttempt,
  logRegisterAttempt,
} from "../../lib/app-logger.js";
import { authLog } from "../../lib/auth-log.js";
import { logger } from "../../lib/file-log.js";
import { env } from "../../config/env.js";
import { tryNormalizeEmailForStorage } from "../../lib/email-identity-normalize.js";
import { ADMIN_2FA_COOKIE, maskEmail, notifyAdminSuspicious, startAdminChallenge } from "./admin-2fa.service.js";
import { ADMIN_EMAIL, normalizeEmail } from "../../lib/role-policy.js";
import { HttpError } from "../../lib/http-error.js";
import {
  captchaEnabled,
  captchaRequired,
  lockSecondsRemaining,
  registerFailure,
  registerSuccess,
  sendLockoutAlert,
  verifyCaptcha,
} from "./login-guard.js";
import { createSecureToken } from "../../lib/token.js";
import {
  authCredentialsSchema,
  changePasswordSchema,
  changePasswordSnakeSchema,
  setInitialPasswordSnakeSchema,
  deleteAccountSchema,
  preferredLanguageSchema,
  registerSchema,
  resendVerificationSchema,
  updateProfileSchema,
} from "./auth.schema.js";
import {
  buildGoogleAuthorizeUrl,
  assertGoogleOAuthConfigured,
  exchangeGoogleAuthorizationCode,
  fetchGoogleProfile,
  getGoogleRedirectUri,
} from "./auth.google.js";
import {
  GOOGLE_OAUTH_LOG,
  logGoogleCallbackQuery,
  logGoogleOAuthRedirect,
  maskRedirectUrlForLog,
} from "./google-oauth.console.js";
import {
  changeUserPassword,
  setInitialPasswordForUser,
  deleteUserAccount,
  getUserById,
  loginUser,
  logoutUser,
  refreshSession,
  registerUser,
  resendVerificationEmail,
  signInWithGoogle,
  GoogleTermsRequiredError,
  AdminSecondFactorRequired,
  type AuthSessionResult,
  updatePreferredLanguage,
  updateUserProfile,
  verifyEmailToken,
  listeleAcikOturumlar,
  kapatOturum,
  kapatDigerOturumlar,
} from "./auth.service.js";
import { inviteProvesEmail } from "../team/invite-proof.js";
import {
  getDesktopDeviceIdFromHeaders,
  isDesktopClient,
} from "../device/device.service.js";
import {
  acceptOAuthFrontendOriginFromRequest,
  resolveOAuthSpaRedirectBase,
} from "../../lib/oauth-frontend-origin.js";
import { logAdminAudit } from "../admin/admin-audit.service.js";
import { sendMail } from "../../lib/mailer.js";
import { createAccountDeletionEmailTemplate } from "./auth.email.js";

const REFRESH_COOKIE_NAME = "nbpdf_refresh_token";
const OAUTH_STATE_COOKIE = "nbpdf_google_oauth";

/** SPA (ör. Vercel) ve API (ör. Render) farklı site ise OAuth/ref oturum çerezleri için SameSite=None + Secure gerekir. */
function hostsDifferentProduction(): boolean {
  if (env.NODE_ENV !== "production") {
    return false;
  }
  try {
    const api = new URL(env.APP_BASE_URL);
    const fe = new URL(
      env.OAUTH_FRONTEND_REDIRECT_ORIGIN || env.FRONTEND_ORIGIN,
    );
    return api.host !== fe.host;
  } catch {
    return false;
  }
}

/**
 * COOKIE_DOMAIN bazen SPA alanına (pdfplatform.app) yazılı kalır; API başka hosttaysa
 * Tarayıcı Set-Cookie’yi reddeder. Yalnızca APP_BASE_URL hostnamesinin gerçekten bu Domain ile uyumu halinde kullanılır.
 */
function cookieDomainForApiHost(): string | undefined {
  const raw = env.COOKIE_DOMAIN?.trim();
  if (!raw) {
    return undefined;
  }
  const cookieHost = raw.startsWith(".") ? raw.slice(1) : raw;
  try {
    const apiHostname = new URL(env.APP_BASE_URL).hostname;
    const matches =
      apiHostname === cookieHost || apiHostname.endsWith(`.${cookieHost}`);
    if (!matches) {
      return undefined;
    }
    return raw.startsWith(".") ? raw : `.${cookieHost}`;
  } catch {
    return undefined;
  }
}

export function getCookieOptions(session?: { persistent: boolean; expiresAt: Date }): CookieOptions {
  const crossSiteSplit = hostsDifferentProduction();
  const opts: CookieOptions = {
    httpOnly: true,
    path: "/api/auth",
    secure: env.NODE_ENV === "production",
    sameSite: crossSiteSplit ? "none" : "lax",
    maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
  };
  if (session) {
    // "Beni hatırla": işaretsizse maxAge YOK → tarayıcı kapanınca çerez silinir;
    // işaretliyse çerez, sunucudaki kayıtla AYNI anda biter.
    if (session.persistent) {
      opts.maxAge = Math.max(0, session.expiresAt.getTime() - Date.now());
    } else {
      delete opts.maxAge;
    }
  }
  const domain = cookieDomainForApiHost();
  if (domain) {
    opts.domain = domain;
  }
  return opts;
}

/**
 * Güvenilir cihaz çerezi: yoksa üretip yazar (uzun ömürlü, HttpOnly). Bu istekte YENİ üretilen kimlik
 * cihaz tanımada kullanılmaz (çerez saklanmayan istemcilerde her istek "yeni cihaz" olmasın);
 * bir sonraki istekte çerezle geri geldiğinde kullanılır.
 */
export function deviceIdMiddleware(request: Request, response: Response, next: NextFunction) {
  const gelen = parseDeviceId((request.cookies as Record<string, unknown> | undefined)?.[DEVICE_COOKIE_NAME]);
  if (!gelen) {
    response.cookie(
      DEVICE_COOKIE_NAME,
      newDeviceId(),
      getCookieOptions({ persistent: true, expiresAt: new Date(Date.now() + 400 * 24 * 60 * 60 * 1000) }),
    );
  }
  deviceCtx.run({ deviceId: gelen }, next);
}

/**
 * Google OAuth CSRF state — host-only (Domain yok); API ile SPA farklı origin ise SameSite=None.
 */
function getOAuthStateCookieOptions(): CookieOptions {
  const crossSiteSplit = hostsDifferentProduction();
  return {
    httpOnly: true,
    path: "/api/auth",
    secure: env.NODE_ENV === "production",
    sameSite: crossSiteSplit ? "none" : "lax",
    maxAge: 10 * 60 * 1000,
  };
}

/** Express: clearCookie ile maxAge/expires geçmek kullanım dışı bırakıldı — silinince çerez özellikleri eşleşmeli. */
function clearCookieMatching(
  response: Response,
  name: string,
  options: CookieOptions,
) {
  const rest = { ...options } as CookieOptions & {
    maxAge?: number;
    expires?: Date;
  };
  delete rest.maxAge;
  delete rest.expires;
  response.clearCookie(name, rest);
}

/** Cookie: `csrf|lang` | … | `desktop|port` | … | `fe|encodeURIComponent(origin)` */
export function parseOAuthStateCookieValue(rawCookie: string): {
  csrfToken: string;
  preferredLanguage: "tr" | "en";
  desktopLocalPort: number | null;
  frontendOriginRaw: string | null;
} {
  const parts = rawCookie.split("|");
  const csrfToken = parts[0] ?? "";
  const preferredLanguage: "tr" | "en" = parts[1] === "tr" ? "tr" : "en";
  let idx = 2;
  let desktopLocalPort: number | null = null;

  if (parts[idx] === "desktop" && parts[idx + 1]) {
    const parsedPort = Number.parseInt(parts[idx + 1] ?? "", 10);
    if (
      !Number.isNaN(parsedPort) &&
      parsedPort >= 1024 &&
      parsedPort <= 65_535
    ) {
      desktopLocalPort = parsedPort;
    }
    idx += 2;
  }

  let frontendOriginRaw: string | null = null;
  if (parts[idx] === "fe" && parts[idx + 1]) {
    try {
      frontendOriginRaw = decodeURIComponent(parts[idx + 1] ?? "");
    } catch {
      frontendOriginRaw = null;
    }
  }

  return { csrfToken, preferredLanguage, desktopLocalPort, frontendOriginRaw };
}

function oauthRedirectBaseFromRequestCookie(request: Request): string {
  const raw = request.cookies[OAUTH_STATE_COOKIE] as string | undefined;
  if (!raw) {
    return resolveOAuthSpaRedirectBase(null);
  }
  const parsed = parseOAuthStateCookieValue(raw);
  return resolveOAuthSpaRedirectBase(parsed.frontendOriginRaw);
}

/** Google OAuth sonrası SPA yönlendirmeleri (JSON yok; yalnızca redirect). */
function oauthFrontendRedirect(
  path: "login-success" | "login-error" | "google-signup",
  query?: Record<string, string>,
  redirectOriginBase?: string,
) {
  const base = (
    redirectOriginBase ?? env.OAUTH_FRONTEND_REDIRECT_ORIGIN
  ).replace(/\/$/, "");
  const url = new URL(`${base}/${path}`);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      url.searchParams.set(k, v);
    }
  }
  return url.toString();
}

/** Callback’te HttpError dışı (Prisma, vb.) hatalar için kullanıcıya güvenli kısa metin. */
function userFacingOAuthCallbackError(error: unknown): string {
  if (error instanceof HttpError) {
    return error.message.slice(0, 500);
  }
  if (error instanceof Error) {
    const prisma = error as Error & {
      code?: string;
      meta?: { target?: string[] };
    };
    if (prisma.code === "P2002") {
      return "This Google account may already be linked to another profile, or a unique field conflicted. Try another Google account or contact support.";
    }
    const msg = (error.message || "").trim() || error.name;
    return msg.length > 450 ? `${msg.slice(0, 450)}…` : msg;
  }
  return "Google sign-in failed (unexpected error). Check the API terminal logs for details.";
}

export function writeAdminSession(response: Response, session: AuthSessionResult) {
  writeSession(response, session);
}

function writeSession(response: Response, session: AuthSessionResult) {
  response.cookie(
    REFRESH_COOKIE_NAME,
    session.refreshToken,
    getCookieOptions(session.cookie),
  );
  response.json({
    accessToken: session.accessToken,
    user: session.user,
  });
}

/** Yönetici hesabına şüpheli deneme: yönetici e-postasına bildirim (aynı IP için 15 dk'da en çok 1). Hata fırlatmaz. */
export function alertAdminAttempt(request: Request, reason: string): void {
  void notifyAdminSuspicious({
    reason,
    ip: request.ip || request.socket?.remoteAddress,
    headers: request.headers,
    to: ADMIN_EMAIL,
  }).catch(() => {});
}

export function isAdminAccountEmail(email: string | null | undefined): boolean {
  return typeof email === "string" && email.length > 0 && normalizeEmail(email) === ADMIN_EMAIL;
}

/** İlk adım geçildi ama oturum AÇILMADI: kod e-postaya gider, istemciye "bekleyen doğrulama" belirteci döner. */
async function startChallengeFor(request: Request, err: AdminSecondFactorRequired) {
  const c = await startAdminChallenge(err.user, err.rememberMe, request.ip);
  logger.info("auth", "admin-2fa: giriş için kod gönderildi", { userId: err.user.id, sent: c.sent });
  return {
    twoFactorRequired: true as const,
    pendingToken: c.pendingToken,
    email: maskEmail(err.user.email),
    cooldownSeconds: c.cooldownSeconds,
  };
}

async function respondAdminChallenge(request: Request, response: Response, err: AdminSecondFactorRequired) {
  // Masaüstü uygulaması yönetici girişini desteklemez (kod ekranı yok).
  if (isDesktopClient(request.headers)) {
    throw new HttpError(403, "Yönetici hesabıyla masaüstü uygulamasından giriş yapılamaz. Lütfen web sitesini kullanın.");
  }
  response.status(200).json(await startChallengeFor(request, err));
}

function clientRequestMeta(request: Request) {
  const ua = request.get("user-agent");
  return {
    ip: request.ip || request.socket?.remoteAddress,
    userAgent: typeof ua === "string" ? ua.slice(0, 500) : undefined,
    desktop: isDesktopClient(request.headers),
  };
}

function rawBodyEmail(request: Request) {
  if (
    !request.body ||
    typeof request.body !== "object" ||
    !("email" in request.body)
  ) {
    return undefined;
  }
  const v = (request.body as { email?: unknown }).email;
  if (typeof v !== "string") {
    return undefined;
  }
  const trimmed = v.trim().slice(0, 320);
  return tryNormalizeEmailForStorage(trimmed) ?? trimmed.toLowerCase();
}

export async function registerController(request: Request, response: Response) {
  const meta = clientRequestMeta(request);
  authLog.info("POST /api/auth/register: body keys", {
    keys:
      request.body && typeof request.body === "object"
        ? Object.keys(request.body as object)
        : [],
  });
  const parsed = registerSchema.safeParse(request.body);
  if (!parsed.success) {
    authLog.warn("POST /api/auth/register: validation failed", {
      issues: parsed.error.issues.map((i) => i.message),
    });
    logRegisterAttempt({
      outcome: "failure",
      email:
        typeof request.body === "object" &&
        request.body &&
        "email" in request.body
          ? String((request.body as { email?: unknown }).email)
          : null,
      reason: "validation",
      ...meta,
    });
    throw new HttpError(
      400,
      parsed.error.issues[0]?.message ?? "Registration data is invalid.",
    );
  }

  // Doğrulama yalnız bu adrese gönderilmiş geçerli bir ekip daveti koduyla atlanır; istemcinin
  // tek başına gönderdiği bayrak yeterli DEĞİLDİR (başkasının adresine doğrulanmış hesap açılırdı).
  const rawBody =
    typeof request.body === "object" && request.body !== null ? (request.body as Record<string, unknown>) : {};
  const skipEmailVerification =
    rawBody["skipEmailVerification"] === true &&
    (await inviteProvesEmail(rawBody["inviteToken"], parsed.data.email));

  try {
    const result = await registerUser(parsed.data, {
      skipEmailVerification,
      // Ticari ileti onayının kanıtı — yalnız onay kutusu işaretlendiyse yazılır.
      consentContext: {
        ip: request.ip ?? null,
        userAgent: request.get("user-agent") ?? null,
      },
    });
    authLog.info("POST /api/auth/register: created", {
      userId: result.user.id,
    });
    logRegisterAttempt({
      outcome: "success",
      email: result.user.email,
      userId: result.user.id,
      ...meta,
    });
    response.status(201).json(result);
  } catch (error) {
    if (error instanceof HttpError) {
      logRegisterAttempt({
        outcome: "failure",
        email: parsed.data.email,
        httpStatus: error.statusCode,
        reason: error.message,
        ...meta,
      });
    }
    throw error;
  }
}

export async function loginController(request: Request, response: Response) {
  const meta = clientRequestMeta(request);
  authLog.info("POST /auth/login: request", {
    desktop: isDesktopClient(request.headers),
    keys:
      request.body && typeof request.body === "object"
        ? Object.keys(request.body as object)
        : [],
  });
  const parsed = authCredentialsSchema.safeParse(request.body);
  if (!parsed.success) {
    authLog.warn("POST /auth/login: validation failed", {
      issues: parsed.error.issues.map((i) => i.message),
    });
    logLoginAttempt({
      outcome: "failure",
      reason: "validation",
      email: rawBodyEmail(request) ?? null,
      ...meta,
    });
    throw new HttpError(
      400,
      parsed.error.issues[0]?.message ?? "Login data is invalid.",
    );
  }

  const deviceId = isDesktopClient(request.headers)
    ? getDesktopDeviceIdFromHeaders(request.headers)
    : "";

  // Hesap bazlı koruma (IP sınırını VPN ile aşmaya karşı): kilit + bot doğrulaması.
  const lockedFor = lockSecondsRemaining(parsed.data.email);
  if (lockedFor > 0) {
    logLoginAttempt({ outcome: "failure", reason: "account_locked", email: parsed.data.email, httpStatus: 429, ...meta });
    if (isAdminAccountEmail(parsed.data.email)) alertAdminAttempt(request, "Yönetici hesabı çok sayıda hatalı denemeden sonra kilitlendi");
    response.setHeader("Retry-After", String(lockedFor));
    response.status(429).json({
      message: `Çok fazla hatalı deneme. Güvenliğiniz için giriş geçici olarak kapatıldı; ${Math.ceil(lockedFor / 60)} dakika sonra tekrar deneyin.`,
      code: "login_locked",
      retryAfterSeconds: lockedFor,
    });
    return;
  }
  // Masaüstü uygulamasında doğrulama kutusu yok; orada yalnızca hesap kilidi geçerlidir.
  if (!meta.desktop && captchaEnabled() && captchaRequired(parsed.data.email)) {
    const token = (request.body as { turnstileToken?: unknown } | undefined)?.turnstileToken;
    if (!(await verifyCaptcha(token, meta.ip))) {
      logLoginAttempt({
        outcome: "failure",
        reason: token ? "captcha_failed" : "captcha_missing",
        email: parsed.data.email,
        httpStatus: 428,
        ...meta,
      });
      response.status(428).json({
        message: token
          ? "Robot doğrulaması başarısız oldu. Lütfen kutuyu yeniden işaretleyip tekrar deneyin."
          : "Güvenliğiniz için lütfen “Robot değilim” kutusunu işaretleyin.",
        code: "captcha_required",
      });
      return;
    }
  }

  try {
    const session = await loginUser(parsed.data, deviceId || undefined, {
      userAgent: meta.userAgent,
      ip: meta.ip,
      isDesktop: meta.desktop,
    });
    registerSuccess(parsed.data.email);
    logLoginAttempt({
      outcome: "success",
      email: session.user.email,
      userId: session.user.id,
      ...meta,
    });
    writeSession(response, session);
  } catch (error) {
    if (error instanceof AdminSecondFactorRequired) {
      registerSuccess(parsed.data.email);
      logLoginAttempt({ outcome: "success", reason: "admin_pending_2fa", email: error.user.email, userId: error.user.id, ...meta });
      await respondAdminChallenge(request, response, error);
      return;
    }
    if (error instanceof HttpError) {
      if (isAdminAccountEmail(parsed.data.email)) alertAdminAttempt(request, "Yönetici hesabına şifreyle giriş denemesi (şifre girişi kapalı / yanlış şifre)");
      // Yalnızca kimlik bilgisi hatası (401) sayılır; doğrulanmamış e-posta (403) vb. sayılmaz.
      if (error.statusCode === 401) {
        const f = registerFailure(parsed.data.email);
        if (f.alert) void sendLockoutAlert(parsed.data.email, meta.ip);
      }
      logLoginAttempt({
        outcome: "failure",
        email: parsed.data.email,
        httpStatus: error.statusCode,
        reason: error.message,
        ...meta,
      });
    }
    throw error;
  }
}

export async function refreshController(request: Request, response: Response) {
  const refreshToken = request.cookies[REFRESH_COOKIE_NAME] as
    | string
    | undefined;
  if (!refreshToken) {
    throw new HttpError(401, "No active session found.");
  }

  const meta = clientRequestMeta(request);
  const session = await refreshSession(refreshToken, {
    userAgent: meta.userAgent,
    ip: meta.ip,
    isDesktop: meta.desktop,
    adminProof: (request.cookies as Record<string, string> | undefined)?.[ADMIN_2FA_COOKIE],
  });
  writeSession(response, session);
}

export async function logoutController(request: Request, response: Response) {
  const refreshToken = request.cookies[REFRESH_COOKIE_NAME] as
    | string
    | undefined;
  await logoutUser(refreshToken);

  clearCookieMatching(response, REFRESH_COOKIE_NAME, getCookieOptions());
  // Yönetici e-posta doğrulaması kanıtı da çıkışta silinir.
  clearCookieMatching(response, ADMIN_2FA_COOKIE, { ...getCookieOptions(), path: "/" });
  response.status(204).send();
}

export async function meController(request: Request, response: Response) {
  if (!request.authUser) {
    throw new HttpError(401, "Authentication is required.");
  }

  const user = await getUserById(request.authUser.id);
  // PDF sunucusu PDF Düzenle iznini buradan okur (yalnız demo hesaplarında alan vardır).
  const demoEditor = await demoEditorAccess(request.authUser.id);
  response.json({ user: demoEditor ? { ...user, demoEditor } : user });
}

export async function updatePreferredLanguageController(
  request: Request,
  response: Response,
) {
  if (!request.authUser) {
    throw new HttpError(401, "Authentication is required.");
  }

  const parsed = preferredLanguageSchema.safeParse(request.body);
  if (!parsed.success) {
    throw new HttpError(
      400,
      parsed.error.issues[0]?.message ?? "Preferred language is invalid.",
    );
  }

  const user = await updatePreferredLanguage(
    request.authUser.id,
    parsed.data.preferredLanguage,
  );
  response.json({ user });
}

export async function updateProfileController(
  request: Request,
  response: Response,
) {
  if (!request.authUser) {
    throw new HttpError(401, "Authentication is required.");
  }

  const parsed = updateProfileSchema.safeParse(request.body);
  if (!parsed.success) {
    throw new HttpError(
      400,
      parsed.error.issues[0]?.message ?? "Profile data is invalid.",
    );
  }

  const user = await updateUserProfile(request.authUser.id, parsed.data);
  response.json({ user });
}

export async function changePasswordController(
  request: Request,
  response: Response,
) {
  if (!request.authUser) {
    throw new HttpError(401, "Authentication is required.");
  }

  const parsed = changePasswordSchema.safeParse(request.body);
  if (!parsed.success) {
    throw new HttpError(
      400,
      parsed.error.issues[0]?.message ?? "Password data is invalid.",
    );
  }

  const user = await changeUserPassword(
    request.authUser.id,
    parsed.data,
    request.cookies?.[REFRESH_COOKIE_NAME] as string | undefined,
  );
  response.json({ user });
}

/** POST /api/auth/change-password — JSON body: current_password, new_password */
export async function changePasswordPostController(
  request: Request,
  response: Response,
) {
  if (!request.authUser) {
    throw new HttpError(401, "Authentication is required.");
  }

  const parsed = changePasswordSnakeSchema.safeParse(request.body);
  if (!parsed.success) {
    throw new HttpError(
      400,
      parsed.error.issues[0]?.message ?? "Password data is invalid.",
    );
  }

  const user = await changeUserPassword(
    request.authUser.id,
    {
      currentPassword: parsed.data.current_password,
      newPassword: parsed.data.new_password,
    },
    request.cookies?.[REFRESH_COOKIE_NAME] as string | undefined,
  );
  response.json({
    message: "Password has been updated successfully.",
    user,
  });
}

export async function setInitialPasswordPostController(
  request: Request,
  response: Response,
) {
  if (!request.authUser) {
    throw new HttpError(401, "Authentication is required.");
  }

  const parsed = setInitialPasswordSnakeSchema.safeParse(request.body);
  if (!parsed.success) {
    throw new HttpError(
      400,
      parsed.error.issues[0]?.message ?? "Password data is invalid.",
    );
  }

  const user = await setInitialPasswordForUser(
    request.authUser.id,
    parsed.data.new_password,
  );
  response.json({
    message: "Password has been set successfully.",
    user,
  });
}

const DELETE_ACCOUNT_LOG = "[auth/delete-account]";

/**
 * DELETE /api/auth/me — GDPR hesap silme.
 * Kullanıcı şifresini doğrular; eşleşirse tüm verileri siler, oturumu kapatır,
 * onay e-postası gönderir ve denetim kaydı bırakır.
 */
export async function deleteMyAccountController(
  request: Request,
  response: Response,
) {
  if (!request.authUser) {
    throw new HttpError(401, "Authentication is required.");
  }

  const parsed = deleteAccountSchema.safeParse(request.body ?? {});
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message ?? "Invalid request body.");
  }

  const { id: userId, email } = request.authUser;

  authLog.info(`${DELETE_ACCOUNT_LOG} deletion requested`, { userId, email });

  // deleteUserAccount verifies password and performs the delete atomically.
  const { email: deletedEmail, preferredLanguage } = await deleteUserAccount(
    userId,
    parsed.data.password,
  );

  const deletedAt = new Date().toISOString();
  authLog.info(`${DELETE_ACCOUNT_LOG} user deleted successfully`, { userId, email: deletedEmail, deletedAt });

  // Persist audit trail — userId set to null because the row no longer exists.
  try {
    await logAdminAudit(
      { userId: "deleted", email: deletedEmail },
      "USER_SELF_DELETE",
      deletedEmail,
      `User deleted own account (GDPR). deletedAt=${deletedAt}`,
      { userId, deletedAt },
    );
  } catch (auditErr) {
    // Non-fatal: account is already deleted; just log the audit failure.
    authLog.error(`${DELETE_ACCOUNT_LOG} audit log write failed (non-fatal)`, { detail: String(auditErr) });
  }

  // Clear refresh token cookie so the browser session is immediately invalidated.
  clearCookieMatching(response, REFRESH_COOKIE_NAME, getCookieOptions());

  // Send confirmation email asynchronously — don't block the response.
  const lang = preferredLanguage === "tr" ? "tr" : "en";
  const emailTemplate = createAccountDeletionEmailTemplate({
    email: deletedEmail,
    deletedAt,
    lang,
  });
  sendMail({ to: deletedEmail, ...emailTemplate }).catch((mailErr: unknown) => {
    authLog.error(`${DELETE_ACCOUNT_LOG} confirmation email failed (non-fatal)`, { detail: String(mailErr) });
  });

  response.status(200).json({ message: "Account deleted successfully." });
}

export async function googleOAuthStartController(
  request: Request,
  response: Response,
) {
  const meta = clientRequestMeta(request);
  try {
    assertGoogleOAuthConfigured();
  } catch (error) {
    if (error instanceof HttpError) {
      logGoogleOAuth({
        outcome: "failure",
        step: "start",
        reason: error.message,
        ...meta,
      });
      authLog.error(
        `${GOOGLE_OAUTH_LOG} start FAILED (not configured or misconfigured)`,
        {
          message: error.message,
          ...meta,
        },
      );
      const failUrl = oauthFrontendRedirect("login-error", {
        reason: error.message,
      });
      logGoogleOAuthRedirect({
        kind: "login-error",
        urlMasked: maskRedirectUrlForLog(failUrl),
      });
      response.redirect(failUrl);
      return;
    }
    throw error;
  }

  const langParam =
    typeof request.query.lang === "string" ? request.query.lang : "";
  const preferredLanguage = langParam === "tr" ? "tr" : "en";
  const desktopPortRaw =
    typeof request.query.desktop_port === "string"
      ? request.query.desktop_port.trim()
      : "";
  let desktopLocalPort: number | null = null;
  if (desktopPortRaw) {
    const parsed = Number.parseInt(desktopPortRaw, 10);
    if (!Number.isNaN(parsed) && parsed >= 1024 && parsed <= 65_535) {
      desktopLocalPort = parsed;
    }
  }
  const frontendOriginQuery =
    typeof request.query.frontend_origin === "string"
      ? request.query.frontend_origin.trim()
      : "";
  let trustedFrontendOrigin = "";
  if (
    frontendOriginQuery &&
    acceptOAuthFrontendOriginFromRequest(frontendOriginQuery)
  ) {
    trustedFrontendOrigin = frontendOriginQuery.replace(/\/$/, "");
  } else if (frontendOriginQuery) {
    authLog.warn("GET /auth/google: ignoring untrusted frontend_origin", {
      preview: frontendOriginQuery.slice(0, 120),
    });
  }
  const state = createSecureToken(24);
  let oauthCookieValue = `${state}|${preferredLanguage}`;
  if (desktopLocalPort !== null) {
    oauthCookieValue += `|desktop|${desktopLocalPort}`;
  }
  if (trustedFrontendOrigin) {
    oauthCookieValue += `|fe|${encodeURIComponent(trustedFrontendOrigin)}`;
  }
  response.cookie(
    OAUTH_STATE_COOKIE,
    oauthCookieValue,
    getOAuthStateCookieOptions(),
  );
  // Embed desktop port in Google `state` so redirect still works if the OAuth cookie is dropped
  // (browser privacy / cross-site edge cases). CSRF token is the hex prefix before ".d<port>".
  const stateForGoogle =
    desktopLocalPort !== null ? `${state}.d${desktopLocalPort}` : state;
  const authorizeUrl = buildGoogleAuthorizeUrl(stateForGoogle);
  authLog.info(`${GOOGLE_OAUTH_LOG} start → redirect to Google accounts`, {
    preferredLanguage,
    redirectUri: getGoogleRedirectUri(),
    statePreview: `${state.slice(0, 8)}…`,
    authorizeUrlLength: authorizeUrl.length,
  });
  authLog.info("GET /auth/google: redirect to Google", { preferredLanguage });
  response.redirect(authorizeUrl);
}

export async function googleOAuthCallbackController(
  request: Request,
  response: Response,
) {
  const meta = clientRequestMeta(request);
  const oauthErr =
    typeof request.query.error === "string" ? request.query.error : "";
  const code = typeof request.query.code === "string" ? request.query.code : "";
  const state =
    typeof request.query.state === "string" ? request.query.state : "";

  logGoogleCallbackQuery({
    hasError: Boolean(oauthErr),
    error: oauthErr || undefined,
    hasCode: Boolean(code),
    hasState: Boolean(state),
  });

  if (oauthErr) {
    const rdBase = oauthRedirectBaseFromRequestCookie(request);
    clearCookieMatching(
      response,
      OAUTH_STATE_COOKIE,
      getOAuthStateCookieOptions(),
    );
    const desc =
      typeof request.query.error_description === "string"
        ? request.query.error_description
        : oauthErr;
    logGoogleOAuth({
      outcome: "failure",
      step: "callback",
      reason: desc.slice(0, 500),
      ...meta,
    });
    authLog.error(
      `${GOOGLE_OAUTH_LOG} callback: Google returned error to redirect_uri`,
      {
        error: oauthErr,
        errorDescription: desc.slice(0, 500),
        ...meta,
      },
    );
    const url = oauthFrontendRedirect(
      "login-error",
      { reason: desc.slice(0, 500) },
      rdBase,
    );
    logGoogleOAuthRedirect({
      kind: "login-error",
      urlMasked: maskRedirectUrlForLog(url),
    });
    response.redirect(url);
    return;
  }

  if (!code || !state) {
    const rdBase = oauthRedirectBaseFromRequestCookie(request);
    clearCookieMatching(
      response,
      OAUTH_STATE_COOKIE,
      getOAuthStateCookieOptions(),
    );
    logGoogleOAuth({
      outcome: "failure",
      step: "callback",
      reason: "missing_code_or_state",
      ...meta,
    });
    authLog.error(`${GOOGLE_OAUTH_LOG} callback: missing code or state`, {
      ...meta,
    });
    const url = oauthFrontendRedirect(
      "login-error",
      { reason: "Missing authorization response from Google." },
      rdBase,
    );
    logGoogleOAuthRedirect({
      kind: "login-error",
      urlMasked: maskRedirectUrlForLog(url),
    });
    response.redirect(url);
    return;
  }

  const rawCookie = request.cookies[OAUTH_STATE_COOKIE] as string | undefined;
  clearCookieMatching(
    response,
    OAUTH_STATE_COOKIE,
    getOAuthStateCookieOptions(),
  );

  if (!rawCookie) {
    logGoogleOAuth({
      outcome: "failure",
      step: "callback",
      reason: "oauth_cookie_missing",
      ...meta,
    });
    authLog.error(
      `${GOOGLE_OAUTH_LOG} callback: OAuth state cookie missing (expired or blocked)`,
      { ...meta },
    );
    const url = oauthFrontendRedirect("login-error", {
      reason: "Sign-in session expired. Please try again.",
    });
    logGoogleOAuthRedirect({
      kind: "login-error",
      urlMasked: maskRedirectUrlForLog(url),
    });
    response.redirect(url);
    return;
  }

  const parsedOAuth = parseOAuthStateCookieValue(rawCookie);
  const oauthSpaRedirectBase = resolveOAuthSpaRedirectBase(
    parsedOAuth.frontendOriginRaw,
  );
  const expectedState = parsedOAuth.csrfToken;
  const preferredLanguage = parsedOAuth.preferredLanguage;
  let desktopLocalPort = parsedOAuth.desktopLocalPort;

  const stateFromQuery =
    typeof request.query.state === "string" ? request.query.state : "";
  let stateCsrf = stateFromQuery;
  let portFromEmbeddedState: number | null = null;
  const embeddedPort = /\.d(\d+)$/.exec(stateFromQuery);
  if (embeddedPort) {
    stateCsrf = stateFromQuery.slice(0, -embeddedPort[0].length);
    const p = Number.parseInt(embeddedPort[1] ?? "", 10);
    if (!Number.isNaN(p) && p >= 1024 && p <= 65_535) {
      portFromEmbeddedState = p;
    }
  }
  if (desktopLocalPort === null && portFromEmbeddedState !== null) {
    desktopLocalPort = portFromEmbeddedState;
  }

  if (!expectedState || stateCsrf !== expectedState) {
    logGoogleOAuth({
      outcome: "failure",
      step: "callback",
      reason: "state_mismatch",
      ...meta,
    });
    authLog.error(
      `${GOOGLE_OAUTH_LOG} callback: state mismatch (possible CSRF or stale session)`,
      {
        ...meta,
      },
    );
    const url = oauthFrontendRedirect(
      "login-error",
      { reason: "Invalid sign-in state. Please try again." },
      oauthSpaRedirectBase,
    );
    logGoogleOAuthRedirect({
      kind: "login-error",
      urlMasked: maskRedirectUrlForLog(url),
    });
    response.redirect(url);
    return;
  }

  try {
    authLog.info(
      `${GOOGLE_OAUTH_LOG} callback: exchanging authorization code for tokens`,
      {
        codeLength: code.length,
        statePreview: `${state.slice(0, 8)}…`,
        preferredLanguage,
      },
    );
    const googleAccess = await exchangeGoogleAuthorizationCode(code);
    authLog.info(
      `${GOOGLE_OAUTH_LOG} callback: fetching userinfo with access token`,
    );
    const profile = await fetchGoogleProfile(googleAccess);

    let session: AuthSessionResult;
    try {
      session = await signInWithGoogle({
        email: profile.email,
        googleId: profile.googleId,
        name: profile.name,
        givenName: profile.givenName,
        familyName: profile.familyName,
        avatar: profile.avatar,
        preferredLanguage,
        termsAccepted: false,
      });
    } catch (e) {
      if (e instanceof AdminSecondFactorRequired) {
        // Yönetici: oturum AÇILMAZ; kod e-postaya gider, kod ekranı /login-success?pending=… üzerinde.
        if (desktopLocalPort !== null) {
          response.redirect(
            oauthFrontendRedirect(
              "login-error",
              { reason: "Yönetici hesabıyla masaüstü uygulamasından giriş yapılamaz. Lütfen web sitesini kullanın." },
              oauthSpaRedirectBase,
            ),
          );
          return;
        }
        const ch = await startChallengeFor(request, e);
        logGoogleOAuth({ outcome: "success", step: "callback_pending_2fa", email: e.user.email, userId: e.user.id, ...meta });
        response.redirect(
          oauthFrontendRedirect(
            "login-success",
            { pending: ch.pendingToken, email: ch.email, cd: String(ch.cooldownSeconds) },
            oauthSpaRedirectBase,
          ),
        );
        return;
      }
      if (!(e instanceof GoogleTermsRequiredError)) throw e;
      // Yeni kişi: hesap AÇILMADAN önce onay ekranı (Hizmet Şartları, Gizlilik, KVKK aydınlatma).
      if (desktopLocalPort !== null) {
        const url = oauthFrontendRedirect(
          "login-error",
          { reason: "Please create your account on pdfplatform.app first, then sign in from the desktop app." },
          oauthSpaRedirectBase,
        );
        response.redirect(url);
        return;
      }
      const token = signGoogleSignupToken({
        email: profile.email,
        googleId: profile.googleId,
        name: profile.name,
        givenName: profile.givenName,
        familyName: profile.familyName,
        avatar: profile.avatar,
        preferredLanguage,
      });
      logGoogleOAuth({ outcome: "success", step: "callback", email: profile.email, ...meta });
      response.redirect(oauthFrontendRedirect("google-signup", { token }, oauthSpaRedirectBase));
      return;
    }

    response.cookie(
      REFRESH_COOKIE_NAME,
      session.refreshToken,
      getCookieOptions(session.cookie),
    );
    authLog.info("GET /auth/google/callback: session issued", {
      userId: session.user.id,
      email: session.user.email,
    });
    logGoogleOAuth({
      outcome: "success",
      step: "callback",
      email: session.user.email,
      userId: session.user.id,
      ...meta,
    });

    const redirectUrl =
      desktopLocalPort !== null
        ? `http://127.0.0.1:${desktopLocalPort}/oauth?token=${encodeURIComponent(session.accessToken)}`
        : oauthFrontendRedirect(
            "login-success",
            { token: session.accessToken },
            oauthSpaRedirectBase,
          );
    authLog.info(`${GOOGLE_OAUTH_LOG} callback: issuing HTTP redirect`, {
      redirectKind:
        desktopLocalPort !== null ? "desktop-localhost" : "login-success",
      maskedUrl: maskRedirectUrlForLog(redirectUrl),
    });
    logGoogleOAuthRedirect({
      kind: "login-success",
      urlMasked: maskRedirectUrlForLog(redirectUrl),
    });
    response.redirect(redirectUrl);
  } catch (error) {
    const message = userFacingOAuthCallbackError(error);
    const stack = error instanceof Error ? error.stack : undefined;
    authLog.warn("GET /auth/google/callback: failed", {
      message,
      raw: error instanceof Error ? error.message : String(error),
    });
    authLog.error(`${GOOGLE_OAUTH_LOG} callback: unhandled failure`, {
      userMessage: message,
      httpStatus: error instanceof HttpError ? error.statusCode : undefined,
      stack,
      rawError: error instanceof Error ? error.message : String(error),
      ...meta,
    });
    logGoogleOAuth({
      outcome: "failure",
      step: "callback",
      reason: message.slice(0, 500),
      httpStatus: error instanceof HttpError ? error.statusCode : undefined,
      ...meta,
    });
    const url = oauthFrontendRedirect(
      "login-error",
      { reason: message },
      oauthSpaRedirectBase,
    );
    logGoogleOAuthRedirect({
      kind: "login-error",
      urlMasked: maskRedirectUrlForLog(url),
    });
    response.redirect(url);
  }
}

export async function verifyEmailController(
  request: Request,
  response: Response,
) {
  const token =
    typeof request.query.token === "string" ? request.query.token.trim() : "";
  authLog.info("GET /verify-email", { hasToken: Boolean(token) });
  const loginUrl = (params: Record<string, string>) => {
    const url = new URL("/login", env.FRONTEND_ORIGIN.replace(/\/$/, ""));
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    return url.toString();
  };
  // Kullanıcıyı her durumda giriş ekranına döndür: başarıda "e-posta doğrulandı" bildirimi,
  // hatada (geçersiz/süresi dolmuş bağlantı) hata metni gösterilir.
  if (!token) {
    response.redirect(
      302,
      loginUrl({ oauth_error: "Doğrulama bağlantısı geçersiz. / Verification link is invalid." }),
    );
    return;
  }

  try {
    await verifyEmailToken(token);
    response.redirect(302, loginUrl({ email_verified: "1" }));
  } catch (error) {
    if (error instanceof HttpError) {
      // Zaten doğrulanmış hesap: kullanıcı için sonuç aynı — giriş yapabilir.
      if (/already verified/i.test(error.message)) {
        response.redirect(302, loginUrl({ email_verified: "1" }));
        return;
      }
      const linkText: Record<string, string> = {
        "Verification token is invalid.": "Doğrulama bağlantısı geçersiz. Aynı bilgilerle tekrar kayıt olarak yeni bağlantı isteyebilirsiniz. / Verification link is invalid.",
        "Verification token has already been used.": "Bu doğrulama bağlantısı daha önce kullanılmış. Giriş yapmayı deneyin. / This verification link was already used.",
        "Verification token has expired.": "Doğrulama bağlantısının süresi dolmuş. Aynı bilgilerle tekrar kayıt olarak yeni bağlantı isteyebilirsiniz. / The verification link has expired.",
      };
      response.redirect(302, loginUrl({ oauth_error: linkText[error.message] ?? error.message }));
      return;
    }
    throw error;
  }
}

const DEMO_EXPORT_NOTE_EN =
  "This account was opened by the service operator as a TIME-LIMITED DEMO account. The plan shown for the demo period was granted for evaluation only; it is not a paid subscription and does not create any right to continued service or to the features of that plan after the demo ended.";
const DEMO_EXPORT_NOTE_TR =
  "Bu hesap, hizmeti sağlayan tarafından SÜRELİ BİR DEMO hesabı olarak açılmıştır. Demo süresince görünen paket yalnızca deneme amacıyla verilmiştir; ücretli bir abonelik değildir ve demo bittikten sonra hizmetin ya da o paketin özelliklerinin sürdürüleceği yönünde bir hak doğurmaz.";

function demoEndTime(account: DemoAccount): number {
  const ends = [account.endsAt, account.endedAt, account.convertedAt]
    .filter((d): d is Date => d instanceof Date)
    .map((d) => d.getTime());
  return ends.length ? Math.min(...ends) : Date.now();
}

function buildDemoExport(account: DemoAccount) {
  const status = demoStatus(account);
  const state =
    status === "CONVERTED"
      ? "PURCHASED"
      : account.releasedAt || status === "EXPIRED" || status === "ENDED"
        ? "ENDED_NOW_FREE_ACCOUNT"
        : status;
  return {
    status: state,
    note: DEMO_EXPORT_NOTE_EN,
    noteTr: DEMO_EXPORT_NOTE_TR,
    grantedPlanForDemo: account.plan,
    startedAt: account.startsAt,
    endsAt: account.endsAt,
    endedEarlyAt: account.endedAt,
    becameFreeAccountAt: account.releasedAt,
    purchasedAt: account.convertedAt,
    purchasedPlan: account.convertedPlan,
  };
}

/** GDPR Madde 20 — Kullanıcı verilerini JSON olarak dışa aktarır. */
export async function exportMyDataController(request: Request, response: Response) {
  const userId = request.authUser?.id;
  if (!userId) throw new HttpError(401, "Authentication required.");

  const { prisma } = await import("../../lib/prisma.js");

  const [user, operationLogs, downloadLogs, demoAccount] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true, email: true, firstName: true, lastName: true, name: true,
        plan: true, preferredLanguage: true, timezone: true, country: true,
        city: true, authProvider: true, isVerified: true,
        createdAt: true, lastLoginAt: true,
        invoiceType: true, billingCountryCode: true, billingPostalCode: true, billingDistrict: true,
        companyName: true, taxOffice: true, isKvkkConsented: true,
        kvkkConsentedAt: true,
      },
    }),
    prisma.operationLog.findMany({
      where: { userId },
      select: { id: true, toolType: true, fileCount: true, totalFileSizeMB: true, status: true, createdAt: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.downloadLog.findMany({
      where: { userId },
      select: { id: true, toolId: true, status: true, createdAt: true, isDemo: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.demoAccount.findUnique({ where: { userId } }),
  ]);

  if (!user) throw new HttpError(404, "User not found.");

  // DEMO HESABI: dışa aktarma "bu hesap geçici demoydu" bilgisini açıkça taşır. Böylece belge,
  // demo süresince verilen paketin ücretli abonelik ya da süre taahhüdü olduğunu ima etmez.
  const demo = demoAccount ? buildDemoExport(demoAccount) : null;
  const demoWindow = demoAccount?.startsAt
    ? { from: demoAccount.startsAt.getTime(), to: demoEndTime(demoAccount) }
    : null;

  // Dışa aktarma isteğini denetim günlüğüne yaz
  await prisma.adminAuditLog.create({
    data: {
      userId,
      userEmail: user.email,
      action: "GDPR_DATA_EXPORT",
      summary: `User ${user.email} exported their personal data.`,
    },
  });

  const exportPayload = {
    exportedAt: new Date().toISOString(),
    gdprNote: "This export fulfils GDPR Article 20 (data portability). Sensitive fields (password hash, encryption keys) are excluded.",
    accountType: demo ? "DEMO" : "STANDARD",
    ...(demo ? { demoAccount: demo } : {}),
    profile: user,
    operationHistory: operationLogs.map((log) => ({
      ...log,
      ...(demoWindow ? { duringDemo: log.createdAt.getTime() >= demoWindow.from && log.createdAt.getTime() <= demoWindow.to } : {}),
    })),
    downloadHistory: downloadLogs.map(({ isDemo, ...log }) => ({ ...log, ...(demo ? { duringDemo: isDemo } : {}) })),
  };

  const filename = `nbpdf-data-export-${userId.slice(0, 8)}-${Date.now()}.json`;
  response.setHeader("Content-Type", "application/json");
  response.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  response.json(exportPayload);
}


/* ── AÇIK OTURUMLAR ── */

export async function listSessionsController(request: Request, response: Response) {
  const userId = request.authUser?.id;
  if (!userId) {
    throw new HttpError(401, "No active session found.");
  }
  const refreshToken = request.cookies[REFRESH_COOKIE_NAME] as string | undefined;
  response.json({ sessions: await listeleAcikOturumlar(userId, refreshToken) });
}

export async function revokeSessionController(request: Request, response: Response) {
  const userId = request.authUser?.id;
  if (!userId) {
    throw new HttpError(401, "No active session found.");
  }
  const id = String(request.params.id ?? "");
  if (!id) {
    throw new HttpError(400, "Session id is required.");
  }
  await kapatOturum(userId, id);
  response.status(204).send();
}

export async function revokeOtherSessionsController(request: Request, response: Response) {
  const userId = request.authUser?.id;
  if (!userId) {
    throw new HttpError(401, "No active session found.");
  }
  const refreshToken = request.cookies[REFRESH_COOKIE_NAME] as string | undefined;
  const kapatilan = await kapatDigerOturumlar(userId, refreshToken);
  response.json({ closed: kapatilan });
}

const googleSignupCompleteSchema = z.object({
  token: z.string().min(20).max(4000),
  termsAccepted: z.literal(true, { message: "You must accept the Terms of Service and Privacy Policy." }),
  privacyNoticeRead: z.literal(true, { message: "You must confirm that you have read the privacy notice." }),
  marketingConsent: z.boolean().optional(),
});

/**
 * POST /api/auth/google/complete — Google ile gelen YENİ kişi, onay ekranında zorunlu kutuları işaretledikten
 * sonra hesabı burada açılır. Jeton /google/callback'te üretilir (15 dk). Yanıt: { accessToken }.
 */
export async function googleSignupCompleteController(request: Request, response: Response) {
  const parsed = googleSignupCompleteSchema.safeParse(request.body);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message ?? "Invalid request.");
  }
  let profile;
  try {
    profile = verifyGoogleSignupToken(parsed.data.token);
  } catch {
    throw new HttpError(400, "The sign-up link has expired. Please try Google sign-in again.");
  }
  const ctx = { ip: request.ip ?? null, userAgent: request.get("user-agent") ?? null };
  const wantsMarketing = parsed.data.marketingConsent === true;
  let session: AuthSessionResult;
  try {
    session = await signInWithGoogle({ ...profile, termsAccepted: true, marketingConsent: wantsMarketing, consentContext: ctx });
  } catch (e) {
    if (e instanceof AdminSecondFactorRequired) {
      throw new HttpError(403, "Yönetici hesabı için lütfen Google ile yeniden giriş yapın.");
    }
    throw e;
  }
  if (wantsMarketing) {
    // İzin bayrağı hesap açılırken yazıldı; burada yalnız ispat defteri kaydı tutulur.
    await prisma.user.update({ where: { id: session.user.id }, data: { marketingConsent: true, marketingConsentAt: new Date() } });
    await recordMarketingConsent({
      userId: session.user.id,
      email: session.user.email,
      granted: true,
      source: "signup",
      consentText: SIGNUP_CONSENT_TEXT[profile.preferredLanguage],
      ip: ctx.ip,
      userAgent: ctx.userAgent,
    });
  }
  response.cookie(REFRESH_COOKIE_NAME, session.refreshToken, getCookieOptions(session.cookie));
  response.status(200).json({ accessToken: session.accessToken });
}

/** POST /api/auth/resend-verification — yanıt, hesabın var olup olmadığını belli etmez. */
export async function resendVerificationController(request: Request, response: Response) {
  const parsed = resendVerificationSchema.safeParse(request.body);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message ?? "Please enter a valid email address.");
  }
  await resendVerificationEmail(parsed.data.email);
  response.status(200).json({
    message: "If this address belongs to an account awaiting verification, a new verification email has been sent.",
  });
}
