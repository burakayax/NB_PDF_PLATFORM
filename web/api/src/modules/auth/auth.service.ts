import { assertDemoMay } from "../demo/demo.guard.js";
import { demoSessionLimit, recordDemoLogin } from "../demo/demo.lifecycle.js";
import { PLAN_CHECKOUT_WHERE } from "../payment/subscription-period.js";
import { randomUUID } from "node:crypto";
import type {
  AuthProvider,
  EmailVerificationToken,
  Language,
  OrgRole,
  Plan,
  User,
  UserRole,
} from "@prisma/client";
import { logger } from "../../lib/file-log.js";
import { isEmailBlocked } from "../../lib/blocked-email.js";
import { authLog } from "../../lib/auth-log.js";
import { env } from "../../config/env.js";
import { HttpError } from "../../lib/http-error.js";
import {
  signAccessToken,
  signDesktopAccessToken,
  signStableRefreshToken,
  verifyRefreshToken,
} from "../../lib/jwt.js";
import { sendMail } from "../../lib/mailer.js";
import { hashPassword, verifyPassword } from "../../lib/password.js";
/** Var olmayan hesapta da bcrypt çalıştırmak için sahte (kullanılmayan) özet; maliyet 12 = gerçek özetlerle aynı. */
const TIMING_EQUALIZER_HASH = "$2b$12$zHQL83qwK4Ci6sQLTVbV.u5B0BmdigeeQgGoG8KHbYrfx.a8.F4.m";
import { prisma } from "../../lib/prisma.js";
import { resolveRoleFromEmail } from "../../lib/role-policy.js";
import { isAdminUser } from "../../lib/user-role.js";
import { adminPasswordLoginAllowed, hasValidProof, isAdmin2faEnabled } from "./admin-2fa.service.js";
import { getSettingDirect, setSetting } from "../../lib/site-config.service.js";
import { ensureDesktopDeviceAccess } from "../device/device.service.js";
import { normalizeEmailForStorage } from "../../lib/email-identity-normalize.js";
import { normalizeToE164 } from "../../lib/phone-e164.js";
import { createUrlSafeToken, hashToken } from "../../lib/token.js";
import { currentDeviceId } from "./device-context.js";
import { CEREZ_ANAHTAR_ONEKI, bilinenCihazAnahtarlari, sendNewDeviceAlert, yeniCihazUyarisiGerekli } from "./new-device-alert.js";
import {
  createAdminNotificationEmailTemplate,
  createVerificationEmailTemplate,
} from "./auth.email.js";
import type {
  AuthCredentialsInput,
  ChangePasswordInput,
  RegisterInput,
  UpdateProfileInput,
} from "./auth.schema.js";
import {
  GOOGLE_OAUTH_LOG,
  logGoogleOAuthJwtIssued,
  previewSecret,
} from "./google-oauth.console.js";
import { createOrganizationForUser } from "../organization/organization.service.js";
import { TERMS_VERSION, legalAcceptanceRows } from "../../lib/legal-version.js";
import { archiveFinancialRecordsBeforeDelete } from "../../lib/financial-archive.js";
import { purgeUserDataBeforeDelete } from "../../lib/account-purge.js";
import {
  SIGNUP_CONSENT_TEXT,
  recordMarketingConsent,
} from "../email/marketing-consent.service.js";
import { REFUND_WINDOW_DAYS } from "../payment/payment.service.js";

type PublicUser = {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  name: string | null;
  avatar: string | null;
  plan: Plan;
  role: UserRole;
  orgRole: OrgRole;
  organizationId: string | null;
  preferredLanguage: Language;
  timezone: string;
  isVerified: boolean;
  authProvider: AuthProvider;
  hasPassword: boolean;
  createdAt: string;
  phone: string | null;
  billingAddressLine: string | null;
  billingPostalCode: string | null;
  billingDistrict: string | null;
  city: string | null;
  country: string | null;
  refundEligible?: boolean;
  isTeamMember: boolean;
  teamOwnerId: string | null;
  teamMemberRole: "MEMBER" | "MANAGER" | null;
  /** CV Geçişi bitiş zamanı (ISO) — süresi dolmuşsa da dönebilir; istemci karşılaştırır. */
  cvPassUntil: string | null;
};

type EmailVerificationTokenWithUser = EmailVerificationToken & {
  user: User;
};

export type AuthSessionResult = {
  accessToken: string;
  refreshToken: string;
  user: PublicUser;
  /** Yenileme çerezinin nasıl yazılacağı: persistent=false → tarayıcı kapanınca biten çerez. */
  cookie: { persistent: boolean; expiresAt: Date };
};

/**
 * Oturum politikası ("Beni hatırla").
 *  - eski:        persistent, mutlak son yok → her yenilemede REFRESH_TOKEN_TTL_DAYS uzar
 *                 (Google girişi, masaüstü, "rememberMe" göndermeyen istemciler)
 *  - hatırla:     persistent, mutlak son = giriş + REMEMBER_ME_TTL_DAYS; yenilemeyle UZAMAZ
 *  - hatırlama:   persistent=false (oturum çerezi), boşta SESSION_IDLE_HOURS, mutlak son =
 *                 giriş + REFRESH_TOKEN_TTL_DAYS
 * Yenilemede politika eski kayıttan AYNEN devralınır; böylece kimse süreyi yenileyerek
 * seçtiği sınırın ötesine geçemez.
 */
export type OturumPolitikasi = { persistent: boolean; absoluteExpiresAt: Date | null };

const GUN_MS = 24 * 60 * 60 * 1000;

function yeniPolitika(rememberMe: boolean | undefined, simdi: Date): OturumPolitikasi {
  if (rememberMe === true) {
    return { persistent: true, absoluteExpiresAt: new Date(simdi.getTime() + env.REMEMBER_ME_TTL_DAYS * GUN_MS) };
  }
  if (rememberMe === false) {
    return { persistent: false, absoluteExpiresAt: new Date(simdi.getTime() + env.REFRESH_TOKEN_TTL_DAYS * GUN_MS) };
  }
  return { persistent: true, absoluteExpiresAt: null };
}

/** Politikaya göre bu andan itibaren oturumun biteceği an. */
export function oturumBitisi(p: OturumPolitikasi, simdi: Date): Date {
  const bosta = p.persistent
    ? p.absoluteExpiresAt
      ? Number.POSITIVE_INFINITY // hatırla: yalnız mutlak son geçerli
      : env.REFRESH_TOKEN_TTL_DAYS * GUN_MS
    : env.SESSION_IDLE_HOURS * 60 * 60 * 1000;
  const sinir = simdi.getTime() + bosta;
  const mutlak = p.absoluteExpiresAt ? p.absoluteExpiresAt.getTime() : Number.POSITIVE_INFINITY;
  return new Date(Math.min(sinir, mutlak));
}

export type RegistrationResult = {
  message: string;
  verificationRequired: true;
  user: PublicUser;
};

/** DB rolü ile e-posta politikası uyumsuzsa günceller (JWT oturumu doğru role ile üretilir). */
async function syncUserRoleFromEmail(user: User): Promise<User> {
  const expected = resolveRoleFromEmail(user.email);
  if (user.role === expected) {
    return user;
  }
  authLog.info("user role synced to email policy", {
    userId: user.id,
    from: user.role,
    to: expected,
  });
  return prisma.user.update({
    where: { id: user.id },
    data: { role: expected },
  });
}

function toPublicUser(user: User): PublicUser {
  return {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    name: user.name,
    avatar: user.avatar,
    plan: user.plan,
    role: user.role,
    orgRole: user.orgRole,
    organizationId: user.organizationId ?? null,
    preferredLanguage: user.preferredLanguage,
    timezone: user.timezone ?? "Europe/Istanbul",
    isVerified: user.isVerified,
    authProvider: user.authProvider,
    hasPassword: Boolean(user.passwordHash),
    createdAt: user.createdAt.toISOString(),
    phone: user.phone ?? null,
    billingAddressLine: user.billingAddressLine ?? null,
    billingPostalCode: user.billingPostalCode ?? null,
    billingDistrict: user.billingDistrict ?? null,
    city: user.city ?? null,
    country: user.country ?? null,
    isTeamMember: user.isTeamMember,
    teamOwnerId: user.teamOwnerId ?? null,
    teamMemberRole: (user.teamMemberRole as "MEMBER" | "MANAGER" | null) ?? null,
    cvPassUntil: user.cvPassUntil ? user.cvPassUntil.toISOString() : null,
  };
}

/**
 * Bir hesapta AYNI ANDA açık kalabilecek oturum sayısı.
 *
 * NEDEN 1 DEĞİL: Önceki kural "her yeni giriş öncekini kapatır" idi. Hesap
 * paylaşımını zorlaştırıyordu ama asıl bedeli dürüst kullanıcı ödüyordu:
 * telefonuyla bilgisayarını aynı anda kullanamıyor, biri diğerini dışarı
 * atıyordu. Ayrıca paylaşımı da gerçekte engellemiyor — paylaşan kişiler
 * genelde aynı anda değil, sırayla giriyor; eşzamanlılık sınırı bunu hiç
 * görmüyor. Güvenlik kılavuzlarının önerdiği yol: makul bir sınır koy, açık
 * oturumları kullanıcıya GÖSTER ve uzaktan kapatma imkânı ver.
 *
 * NEDEN SINIRSIZ DEĞİL: Sınır, tek şifreyle bir sınıfın/ekibin aynı hesabı
 * kullanmasını pratikte imkânsız kılar ve çalınan bir oturumun sessizce
 * yaşamasını engeller.
 */
const MAX_ACTIVE_SESSIONS = 4;

/** Ağ adresini AÇIK saklamayız; yalnız karşılaştırılabilir özetini tutarız. */
function ipOzeti(ip?: string | null): string | null {
  return ip ? hashToken(ip) : null;
}

/**
 * Cihazı temsil eden özet: tarayıcı kimliği + ağ özeti.
 *
 * Hesap paylaşımının gerçek işareti "aynı anda kaç oturum açık" değil, zaman
 * içinde hesapta kaç FARKLI cihazın göründüğüdür: normal kullanıcı aylar içinde
 * cihaz ekler, paylaşılan hesapta günler içinde çok sayıda farklı cihaz belirir.
 * Bu alan o sayımı mümkün kılar; içinde açık kişisel veri taşımaz.
 */
function cihazAnahtari(userAgent?: string | null, ip?: string | null): string | null {
  // Tarayıcı çerezindeki cihaz kimliği varsa cihaz ONA göre tanınır (IP değişse de aynı cihaz kalır).
  const cerez = currentDeviceId();
  if (cerez) return `${CEREZ_ANAHTAR_ONEKI}${hashToken(`dev|${cerez}`)}`;
  const ua = (userAgent ?? "").trim();
  if (!ua && !ip) return null;
  return hashToken(`${ua}|${ip ?? ""}`);
}

export type OturumBilgisi = {
  userAgent?: string | null;
  ip?: string | null;
  isDesktop?: boolean;
  /** Yenileme isteğindeki "yönetici kodu doğrulandı" kanıt çerezi (yalnız ADMIN için aranır). */
  adminProof?: string;
};

/**
 * ADMIN hesabı için ilk adım (Google/şifre) geçildi ama e-posta kodu henüz doğrulanmadı:
 * OTURUM AÇILMAZ. Çağıran kodu yollayıp "bekleyen doğrulama" yanıtı verir.
 */
export class AdminSecondFactorRequired extends Error {
  constructor(
    public readonly user: Pick<User, "id" | "email">,
    public readonly rememberMe: boolean,
  ) {
    super("Admin second factor required");
  }
}

function adminNeedsSecondFactor(user: Pick<User, "role" | "email">): boolean {
  return isAdmin2faEnabled() && (user.role === "ADMIN" || isAdminUser(user));
}

/**
 * Sınırı aşan EN ESKİ oturumları kapatır (en son kullanılana dokunmaz).
 * Yeni oturum açılmadan ÖNCE çağrılır, bu yüzden sınır-1 kadar yer bırakır.
 */
async function eskiOturumlariBudaOturum(userId: string) {
  const sinir = (await demoSessionLimit(userId)) ?? MAX_ACTIVE_SESSIONS;
  const acik = await prisma.refreshToken.findMany({
    where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { lastUsedAt: "desc" },
    select: { id: true },
  });
  const fazla = acik.slice(sinir - 1);
  if (fazla.length) {
    // Oturum sınırı yüzünden eski oturumlar kapanıyor: "neden düştüm" sorusu loglardan yanıtlanabilsin.
    authLog.info("oturum sınırı: en eski oturum(lar) kapatıldı", { userId, sinir, kapanan: fazla.length });
    await prisma.refreshToken.updateMany({
      where: { id: { in: fazla.map((t) => t.id) } },
      data: { revokedAt: new Date() },
    });
  }
}

/**
 * Yeni oturum açar. `rotateFrom` verilirse bu bir YENİLEMEdir: eski kayıt aynı işlemde
 * "yerine geçildi" diye işaretlenir. İki istek aynı anda aynı eski anahtarla gelirse
 * yalnız biri kazanır; kaybeden yazdığı kaydı geri alır ve `null` döner (çağıran,
 * kazananın verdiği anahtarı tekrar vermelidir) → kayıtlar çoğalmaz.
 */
async function issueSession(
  user: User,
  isDesktop: boolean,
  bilgi: OturumBilgisi,
  rotateFrom?: { id: string; persistent: boolean; absoluteExpiresAt: Date | null },
  rememberMe?: boolean,
  adminVerified = false,
): Promise<AuthSessionResult | null> {
  // Tek geçit: kod doğrulanmadan ADMIN için erişim belirteci / yenileme çerezi ÜRETİLMEZ.
  if (!adminVerified && !rotateFrom && adminNeedsSecondFactor(user)) {
    throw new AdminSecondFactorRequired(user, rememberMe ?? true);
  }
  // Yenileme: refreshSession kanıt çerezini zaten denetledi (rotateFrom varken buraya ancak oradan gelinir).
  // Yenileme oturum SAYISINI değiştirmez; yalnız yeni giriş sınırı zorlar.
  if (!rotateFrom) await eskiOturumlariBudaOturum(user.id);

  // Yeni cihaz uyarısı için bu giriş ÖNCESİNDEKİ bilinen cihazlar (yalnız yeni girişte; hata girişi bozmaz).
  const buCihaz = cihazAnahtari(bilgi.userAgent, bilgi.ip);
  let yeniCihazUyar = false;
  if (!rotateFrom && buCihaz) {
    try {
      yeniCihazUyar = yeniCihazUyarisiGerekli(await bilinenCihazAnahtarlari(user.id), buCihaz);
    } catch {
      /* uyarı opsiyonel */
    }
  }

  const payload = {
    sub: user.id,
    email: user.email,
    plan: user.plan,
    role: user.role,
    orgRole: user.orgRole,
    ...(user.organizationId ? { organizationId: user.organizationId } : {}),
  };

  const accessToken = isDesktop
    ? signDesktopAccessToken(payload)
    : signAccessToken(payload);

  // Saniye hassasiyeti: anahtar bu değerlerden yeniden üretilebilsin (bkz. signStableRefreshToken).
  const createdAt = new Date(Math.floor(Date.now() / 1000) * 1000);
  const politika: OturumPolitikasi = rotateFrom
    ? { persistent: rotateFrom.persistent, absoluteExpiresAt: rotateFrom.absoluteExpiresAt }
    : yeniPolitika(rememberMe, createdAt);
  const expiresAt = new Date(Math.floor(oturumBitisi(politika, createdAt).getTime() / 1000) * 1000);
  const sessionId = randomUUID();
  const refreshToken = signStableRefreshToken({
    userId: user.id,
    sessionId,
    createdAt,
    expiresAt,
  });

  await prisma.refreshToken.create({
    data: {
      id: sessionId,
      tokenHash: hashToken(refreshToken),
      createdAt,
      expiresAt,
      persistent: politika.persistent,
      absoluteExpiresAt: politika.absoluteExpiresAt,
      userId: user.id,
      userAgent: bilgi.userAgent ? bilgi.userAgent.slice(0, 500) : null,
      ipHash: ipOzeti(bilgi.ip),
      deviceKey: buCihaz,
      isDesktop: Boolean(isDesktop || bilgi.isDesktop),
    },
  });

  if (rotateFrom) {
    const talep = await prisma.refreshToken.updateMany({
      where: { id: rotateFrom.id, revokedAt: null },
      data: { revokedAt: new Date(), replacedById: sessionId },
    });
    if (talep.count === 0) {
      await prisma.refreshToken.deleteMany({ where: { id: sessionId } });
      return null;
    }
  }

  if (yeniCihazUyar) void sendNewDeviceAlert(user, bilgi.userAgent);

  return sessionResult(user, accessToken, refreshToken, { persistent: politika.persistent, expiresAt });
}

async function createSession(
  user: User,
  isDesktop = false,
  bilgi: OturumBilgisi = {},
  rememberMe?: boolean,
  adminVerified = false,
): Promise<AuthSessionResult> {
  return (await issueSession(user, isDesktop, bilgi, undefined, rememberMe, adminVerified))!;
}

/** İade hakkı hangi hesabın ödemesine bakar: ekip üyesinde yok, yöneticide paket sahibi. */
function refundAccountId(user: Pick<User, "id" | "isTeamMember" | "teamOwnerId" | "teamMemberRole">): string | null {
  if (!user.isTeamMember || !user.teamOwnerId) return user.id;
  return user.teamMemberRole === "MANAGER" ? user.teamOwnerId : null;
}

async function sessionResult(
  user: User,
  accessToken: string,
  refreshToken: string,
  cookie: { persistent: boolean; expiresAt: Date },
): Promise<AuthSessionResult> {
  const publicUser = toPublicUser(user);

  if (user.plan !== "FREE") {
    try {
      const lastCheckout = await prisma.paymentCheckout.findFirst({
        where: { userId: refundAccountId(user) ?? "", status: "completed", ...PLAN_CHECKOUT_WHERE },
        orderBy: { completedAt: "desc" },
        select: { completedAt: true, createdAt: true, aiFullAccessAt: true },
      });
      if (lastCheckout) {
        const completedAt = lastCheckout.completedAt ?? lastCheckout.createdAt;
        const ageMs = Date.now() - completedAt.getTime();
        publicUser.refundEligible = ageMs <= REFUND_WINDOW_DAYS * 24 * 60 * 60 * 1000 && !lastCheckout.aiFullAccessAt;
      } else {
        publicUser.refundEligible = false;
      }
    } catch {
      publicUser.refundEligible = false;
    }
  } else {
    publicUser.refundEligible = false;
  }

  return {
    accessToken,
    refreshToken,
    user: publicUser,
    cookie,
  };
}

function logGoogleOAuthSessionIssued(
  session: AuthSessionResult,
  flow: "google-login" | "google-register",
) {
  logGoogleOAuthJwtIssued({
    userId: session.user.id,
    email: session.user.email,
    accessTokenPreview: previewSecret(session.accessToken, 24),
    accessTokenLength: session.accessToken.length,
    refreshTokenPreview: previewSecret(session.refreshToken, 24),
    refreshTokenLength: session.refreshToken.length,
  });
  logger.info("auth",`${GOOGLE_OAUTH_LOG} session ready`, {
    flow,
    userId: session.user.id,
    email: session.user.email,
    plan: session.user.plan,
    role: session.user.role,
  });
}

/** E-postadaki tıklanabilir bağlantı: {APP_BASE_URL}/api/auth/verify-email?token=...
 *  APP_BASE_URL (API'nin kendi adresi) kullanılır. Üretimde SPA statik siteden sunulur ve
 *  /api/* orada YOKTUR; FRONTEND_ORIGIN kullanılırsa bağlantı SPA'nın ana sayfasına düşer ve
 *  doğrulama hiç yapılmaz. API doğruladıktan sonra kullanıcıyı giriş ekranına yönlendirir.
 */
export function buildEmailVerificationLink(rawToken: string) {
  const verifyUrl = new URL(
    "/api/auth/verify-email",
    env.APP_BASE_URL.replace(/\/$/, ""),
  );
  verifyUrl.searchParams.set("token", rawToken);
  return verifyUrl.toString();
}

async function createEmailVerificationToken(userId: string) {
  const rawToken = createUrlSafeToken(32);
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(
    Date.now() + env.EMAIL_VERIFICATION_TTL_HOURS * 60 * 60 * 1000,
  );

  await prisma.emailVerificationToken.create({
    data: {
      tokenHash,
      expiresAt,
      userId,
    },
  });

  return rawToken;
}

async function sendVerificationEmail(user: User, rawToken: string) {
  const verificationUrl = buildEmailVerificationLink(rawToken);
  const emailTemplate = createVerificationEmailTemplate({
    verificationUrl,
    productName: "PDF PLATFORM",
    expiresInHours: env.EMAIL_VERIFICATION_TTL_HOURS,
    locale: user.preferredLanguage === "tr" ? "tr" : "en",
  });

  await sendMail({
    to: user.email,
    subject: emailTemplate.subject,
    html: emailTemplate.html,
    text: emailTemplate.text,
  });
}

/** "Tekrar gönder" sınırları: aynı hesaba 60 sn'de bir, günde en çok 5 doğrulama e-postası. */
const RESEND_COOLDOWN_MS = 60_000;
const RESEND_DAILY_MAX = 5;

/**
 * Onaysız bir hesaba yeni doğrulama bağlantısı gönderir — SINIRLARLA. Sınır doluysa sessizce göndermez (false döner).
 * E-posta servisi hata verirse 503 fırlatır (kullanıcı kaydı silinmez).
 */
export async function sendVerificationWithLimits(user: User): Promise<boolean> {
  const now = Date.now();
  const [last, today] = await Promise.all([
    prisma.emailVerificationToken.findFirst({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
    prisma.emailVerificationToken.count({ where: { userId: user.id, createdAt: { gte: new Date(now - 24 * 3600 * 1000) } } }),
  ]);
  if ((last && now - last.createdAt.getTime() < RESEND_COOLDOWN_MS) || today >= RESEND_DAILY_MAX) {
    authLog.warn("verification resend skipped (cooldown or daily cap)", { userId: user.id, today });
    return false;
  }
  const rawToken = await createEmailVerificationToken(user.id);
  await prisma.user.update({ where: { id: user.id }, data: { verificationToken: rawToken } });
  try {
    await sendVerificationEmail(user, rawToken);
  } catch (error) {
    authLog.error("verification email resend failed (user kept)", { userId: user.id, error: String(error) });
    throw new HttpError(503, "We could not send the verification email. Please try again in a few minutes.");
  }
  authLog.info("verification email re-sent to unverified user", { userId: user.id });
  return true;
}

/** POST /api/auth/resend-verification: hesap yoksa/onaylıysa/Google hesabıysa hiçbir şey yapmaz; yanıt her durumda aynıdır. */
export async function resendVerificationEmail(email: string): Promise<void> {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || user.isVerified || user.authProvider !== "local") return;
  await sendVerificationWithLimits(user);
}

async function sendAdminNotificationEmail(user: User) {
  // Yönetici e-postasında toplam/bugünkü üye sayısı da görünsün (büyümeyi bir bakışta izlemek için).
  // Sayım hatası bildirimi engellemesin.
  let totalUsers: number | undefined;
  let todayUsers: number | undefined;
  try {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    [totalUsers, todayUsers] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { createdAt: { gte: startOfDay } } }),
    ]);
  } catch {
    /* sayım yoksa e-posta yine gider */
  }
  const notificationTemplate = createAdminNotificationEmailTemplate({
    userEmail: user.email,
    registeredAt: user.createdAt.toISOString(),
    productName: "PDF PLATFORM",
    fullName: user.name || [user.firstName, user.lastName].filter(Boolean).join(" ") || null,
    authProvider: user.authProvider,
    verified: user.isVerified,
    country: user.country,
    city: user.city,
    phone: user.phone,
    language: user.preferredLanguage,
    marketingConsent: user.marketingConsent,
    totalUsers,
    todayUsers,
    adminUrl: `${env.FRONTEND_ORIGIN.replace(/\/$/, "")}/admin`,
  });

  await sendMail({
    to: env.ADMIN_EMAIL,
    replyTo: user.email,
    subject: notificationTemplate.subject,
    html: notificationTemplate.html,
    text: notificationTemplate.text,
  });
}

function ensureVerificationTokenUsable(
  tokenRecord: EmailVerificationTokenWithUser | null,
): EmailVerificationTokenWithUser {
  if (!tokenRecord) {
    throw new HttpError(400, "Verification token is invalid.");
  }

  if (tokenRecord.usedAt) {
    throw new HttpError(400, "Verification token has already been used.");
  }

  if (tokenRecord.expiresAt < new Date()) {
    throw new HttpError(410, "Verification token has expired.");
  }

  return tokenRecord;
}

async function revokeRefreshToken(token: string) {
  const tokenHash = hashToken(token);

  await prisma.refreshToken.updateMany({
    where: {
      tokenHash,
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
    },
  });
}

/** Prefer Google given_name/family_name; else split display name. */
function deriveGoogleFirstLast(parts: {
  givenName: string | null;
  familyName: string | null;
  displayName: string | null;
}): { firstName: string | null; lastName: string | null } {
  const fn = parts.givenName?.trim() || null;
  const ln = parts.familyName?.trim() || null;
  if (fn && ln) {
    return { firstName: fn, lastName: ln };
  }

  const full = parts.displayName?.trim();
  if (full && fn && !ln) {
    if (full.startsWith(fn)) {
      const rest = full.slice(fn.length).trim();
      return { firstName: fn, lastName: rest || null };
    }
    const idx = full.indexOf(fn);
    if (idx >= 0) {
      const rest = full.slice(idx + fn.length).trim();
      if (rest) {
        return { firstName: fn, lastName: rest };
      }
    }
  }

  if (!fn && !ln && full) {
    const p = full.split(/\s+/).filter(Boolean);
    if (p.length >= 2) {
      return { firstName: p[0]!, lastName: p.slice(1).join(" ") };
    }
    return { firstName: full, lastName: null };
  }

  return { firstName: fn, lastName: ln };
}

async function ensureOrganizationForUser(user: User): Promise<void> {
  if (user.organizationId) return;
  const orgName = user.name ?? user.email.split("@")[0] ?? "My Workspace";
  await createOrganizationForUser(user.id, orgName, "FREE");
}

export async function registerUser(
  input: RegisterInput,
  options?: {
    skipEmailVerification?: boolean;
    /** Ticari ileti onayının kanıtı için bağlantı bilgisi (ispat yükümlülüğü). */
    consentContext?: { ip?: string | null; userAgent?: string | null };
  },
): Promise<RegistrationResult> {
  if (await isEmailBlocked(input.email)) {
    authLog.warn("register rejected: email blocked", { email: input.email });
    throw new HttpError(
      403,
      "This email address cannot be used to create an account.",
    );
  }

  const existingUser = await prisma.user.findUnique({
    where: { email: input.email },
  });

  // Doğrulama e-postası ulaşmadığı için onaysız kalmış hesap: şifre/ad DEĞİŞMEDEN yeni doğrulama bağlantısı gönderilir.
  // (Aynı adresle tekrar kayıt olmak "bağlantıyı tekrar gönder" işlevi görür; onaylı hesaplarda eski davranış: 409.)
  if (existingUser && !existingUser.isVerified && existingUser.authProvider === "local" && !options?.skipEmailVerification) {
    // Aynı sınırlar ("tekrar gönder" ile ortak): 60 sn bekleme + günde en çok 5 gönderim. Sınır doluysa e-posta GÖNDERİLMEZ
    // ama yanıt aynıdır (başkasının adresine posta yağdırmak da, hesabın var olup olmadığını sezmek de mümkün olmaz).
    await sendVerificationWithLimits(existingUser);
    return {
      message: "Verification email sent. Please verify your email before signing in.",
      verificationRequired: true,
      user: toPublicUser(existingUser),
    };
  }

  if (existingUser) {
    authLog.warn("register rejected: email already exists", {
      email: input.email,
    });
    // Gmail'de nokta/+etiket aynı kutuya gider; kullanıcı "noktalı adresim reddedildi" sanmasın.
    throw new HttpError(
      409,
      input.email.endsWith("@gmail.com")
        ? "An account with this email already exists. Gmail ignores dots and +tags in addresses, so this may match an account registered with a slightly different spelling."
        : "An account with this email already exists.",
    );
  }

  const firstName = input.firstName.trim();
  const lastName = input.lastName.trim();
  const displayName = `${firstName} ${lastName}`.trim() || null;

  let phoneE164: string | null = null;
  if (input.phone?.trim()) {
    try {
      phoneE164 = normalizeToE164(input.phone);
    } catch (e) {
      throw new HttpError(
        400,
        e instanceof Error ? e.message : "Invalid phone number.",
      );
    }
  }
  const cityTrim = input.city?.trim() ?? "";
  // Ülke: frontend `geoCountry.ts` ile IP'den çözdüğü ISO kodu gönderirse ONU
  // yaz (ör. "TR", "DE"). Önceden şehir girilince koşulsuz "Turkey" sabiti
  // yazılıyordu — gerçek bir dağılım değil, tek bir uydurma değerdi.
  const countryCode = input.country?.trim() || null;

  const passwordHash = await hashPassword(input.password);
  const resolvedRole = resolveRoleFromEmail(input.email);
  const user = await prisma.user.create({
    data: {
      email: input.email,
      firstName,
      lastName,
      name: displayName,
      phone: phoneE164,
      ...(cityTrim ? { city: cityTrim } : {}),
      ...(countryCode ? { country: countryCode } : {}),
      passwordHash,
      authProvider: "local",
      role: resolvedRole,
      // Hoş geldin hediyesi: tek seferlik ücretsiz AI işlemi (kayıt sırasında bir kez yazılır → tekrar verilmez).
      ...(env.AI_TRIAL_CREDITS > 0 ? { bonusAiCredits: env.AI_TRIAL_CREDITS } : {}),
      isVerified: options?.skipEmailVerification === true,
      preferredLanguage: input.preferredLanguage ?? "en",
      plan: resolvedRole === "ADMIN" ? "BUSINESS" : "FREE",
      termsAcceptedAt: new Date(),
      termsVersion: TERMS_VERSION,
      // Kayıt anındaki zorunlu kabuller (kanıt): şartlar+gizlilik, aydınlatma okundu — aynı işlemde yazılır.
      legalAcceptances: { create: legalAcceptanceRows("email", options?.consentContext) },
      // Pazarlama e-posta izni (opt-in) — yalnız kutu işaretlenmişse kaydedilir.
      ...(input.marketingConsent
        ? { marketingConsent: true, marketingConsentAt: new Date() }
        : {}),
    },
  });

  // Onayın KANITINI deftere yaz (Ticari İletişim Yönetmeliği — ispat yükü
  // gönderendedir; "izin vardı" demek yetmez, gösterilebilmelidir).
  if (input.marketingConsent) {
    await recordMarketingConsent({
      userId: user.id,
      email: user.email,
      granted: true,
      source: "signup",
      consentText: SIGNUP_CONSENT_TEXT[input.preferredLanguage === "tr" ? "tr" : "en"],
      ip: options?.consentContext?.ip ?? null,
      userAgent: options?.consentContext?.userAgent ?? null,
    });
  }

  // İstenen teşhis çıktıları (kayıt ve e-posta akışı)
  logger.info("auth","User created");

  authLog.info("register: user saved", {
    userId: user.id,
    email: user.email,
    isVerified: user.isVerified,
    preferredLanguage: user.preferredLanguage,
  });

  if (!options?.skipEmailVerification) {
    const rawToken = await createEmailVerificationToken(user.id);
    await prisma.user.update({
      where: { id: user.id },
      data: { verificationToken: rawToken },
    });

    logger.info("auth","Verification email sending...");
    try {
      await sendVerificationEmail(user, rawToken);
      logger.info("auth","Email sent successfully");
    } catch (error) {
      logger.error("auth","Verification email failed — full error:", error);
      if (error instanceof Error) {
        logger.error("auth",error.stack);
      }
      // Kullanıcı SİLİNMEZ: yönetim panelinde "E-posta onayı bekliyor" olarak görünür (kayıt kanıtı kalır) ve kişi
      // aynı adresle tekrar kayıt olarak yeni doğrulama bağlantısı alabilir (yukarıdaki dal).
      authLog.error("register: verification email failed (user kept as unverified)", {
        userId: user.id,
        email: user.email,
        error: String(error),
      });
      throw new HttpError(
        503,
        "Your account was created, but we could not send the verification email. Please register again with the same email in a few minutes to receive a new link.",
      );
    }
  }

  let persistedUser: User = user;
  try {
    await ensureOrganizationForUser(user);
    const refetched = await prisma.user.findUnique({ where: { id: user.id } });
    if (refetched) {
      persistedUser = refetched;
    }
  } catch (error) {
    authLog.warn("register: organization creation failed (user kept)", {
      userId: user.id,
      error: String(error),
    });
  }

  try {
    await sendAdminNotificationEmail(persistedUser);
  } catch (error) {
    authLog.warn("register: admin notification email failed (user kept)", {
      userId: user.id,
      error: String(error),
    });
  }

  void import("../marketing/email-automation.js")
    .then((m) =>
      m.trySendWelcomeAfterRegistration({
        id: persistedUser.id,
        email: persistedUser.email,
        firstName: persistedUser.firstName,
        lastName: persistedUser.lastName,
        name: persistedUser.name,
        role: persistedUser.role,
        preferredLanguage: persistedUser.preferredLanguage,
      }),
    )
    .catch(() => {
      /* optional marketing email */
    });

  return {
    message:
      "Verification email sent. Please verify your email before signing in.",
    verificationRequired: true,
    user: toPublicUser(persistedUser),
  };
}

export async function loginUser(
  input: AuthCredentialsInput,
  deviceId?: string,
  bilgi: OturumBilgisi = {},
): Promise<AuthSessionResult> {
  authLog.info("login: attempt", {
    email: input.email,
    desktop: Boolean(deviceId),
  });

  let user = await prisma.user.findUnique({
    where: { email: input.email },
  });

  if (!user) {
    // Zamanlama farkı e-posta var/yok bilgisini sızdırmasın: kayıtlı kullanıcıdaki bcrypt süresi kadar bekle.
    await verifyPassword(input.password, TIMING_EQUALIZER_HASH);
    authLog.warn("login failed: unknown email", { email: input.email });
    throw new HttpError(401, "Invalid email or password.");
  }

  // ADMIN hesabı yalnız Google ile girer (şifreyle giriş kapalı; yalnız geliştirmede bayrakla açılır).
  // Şifre kapısı 2FA acil anahtarından BAĞIMSIZDIR: ADMIN_2FA_DISABLED şifreyle girişi açmaz.
  if ((user.role === "ADMIN" || isAdminUser(user)) && !adminPasswordLoginAllowed()) {
    authLog.warn("login rejected: admin password login disabled", { userId: user.id });
    throw new HttpError(401, "Invalid email or password.");
  }

  if (!user.passwordHash) {
    authLog.warn("login failed: oauth-only account", {
      userId: user.id,
      email: input.email,
    });
    throw new HttpError(
      401,
      "This account uses Google sign-in. Please use Continue with Google.",
    );
  }

  const passwordMatches = await verifyPassword(
    input.password,
    user.passwordHash,
  );
  if (!passwordMatches) {
    authLog.warn("login failed: bad password", {
      userId: user.id,
      email: input.email,
    });
    throw new HttpError(401, "Invalid email or password.");
  }

  if (!user.isVerified) {
    authLog.warn("login rejected: email not verified", {
      userId: user.id,
      email: input.email,
    });
    throw new HttpError(
      403,
      "Please verify your email address before signing in.",
    );
  }

  user = await syncUserRoleFromEmail(user);

  if (isAdminUser(user) && user.plan !== "BUSINESS") {
    user = await prisma.user.update({
      where: { id: user.id },
      data: { plan: "BUSINESS" },
    });
  }

  if (deviceId) {
    await ensureDesktopDeviceAccess(user.id, deviceId, true, {
      bypassDeviceLimit: isAdminUser(user),
    });
  }

  user = await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  // Demo: süre "ilk girişte başlar" ise burada başlar.
  await recordDemoLogin(user.id);
  authLog.info("login: success", { userId: user.id, email: user.email });
  return createSession(user, Boolean(deviceId), bilgi, deviceId ? undefined : input.rememberMe);
}

const REFRESH_REUSE_GRACE_MS = 30_000;

export async function refreshSession(
  refreshToken: string,
  bilgi: OturumBilgisi = {},
): Promise<AuthSessionResult> {
  let payload;
  try {
    payload = verifyRefreshToken(refreshToken);
  } catch {
    throw new HttpError(401, "Session refresh token is invalid.");
  }

  const storedToken = await prisma.refreshToken.findUnique({
    where: {
      tokenHash: hashToken(refreshToken),
    },
  });

  if (!storedToken) {
    throw new HttpError(401, "Session refresh token has expired.");
  }

  // ADMIN: yenileme de kod doğrulanmış tarayıcı kanıtı ister; yoksa oturum kapatılır (çalıntı yenileme anahtarı işe yaramaz).
  {
    const sahip = await prisma.user.findUnique({ where: { id: storedToken.userId }, select: { role: true, email: true } });
    if (sahip && adminNeedsSecondFactor(sahip) && !hasValidProof(bilgi.adminProof, storedToken.userId)) {
      authLog.warn("refresh rejected: admin without 2fa proof", { userId: storedToken.userId });
      await prisma.refreshToken.updateMany({ where: { id: storedToken.id, revokedAt: null }, data: { revokedAt: new Date() } });
      throw new HttpError(401, "Session was ended. Please sign in again.");
    }
  }

  /**
   * ÇALINMIŞ OTURUM TESPİTİ: Her yenilemede oturum anahtarı değişir ve eskisi
   * iptal edilir. İptal edilmiş bir anahtar YİNE kullanılıyorsa, o anahtarın
   * bir kopyası başka birinin elinde olabilir. Bu durumda güvenlik kılavuzlarının
   * önerdiği davranış, o hesabın TÜM oturumlarını kapatıp yeniden giriş istemektir.
   *
   * İSTİSNA (meşru yarış): iki sekme aynı anda yenilerse ya da sayfa geçişinde
   * yanıt tarayıcıya ulaşmadan kesilirse çerezde bir önceki anahtar kalır. Eski
   * anahtar DÖNÜŞÜM yüzünden ve kısa süre önce iptal edildiyse, yerine geçen oturumun
   * anahtarı AYNEN tekrar verilir (yeni kayıt açılmaz). Çıkış / uzaktan kapatma /
   * cihaz sınırı iptallerinde "yerine geçen" yoktur → onlar kesin kapanır.
   */
  if (storedToken.revokedAt) {
    // "Yerine geçen" YOKSA anahtar dönüşümle değil; çıkış, uzaktan kapatma ya da OTURUM SINIRI yüzünden
    // iptal edilmiştir (ör. 5. cihaz girince en eski cihaz düşer). Bu bir çalıntı işareti DEĞİLDİR:
    // yalnız bu oturum kapanır, kullanıcının diğer cihazlarına ve "güvenlik" uyarısına dokunulmaz.
    if (!storedToken.replacedById) {
      authLog.info("refresh: oturum daha önce sonlandırılmıştı (çıkış, uzaktan kapatma veya oturum sınırı)", {
        userId: storedToken.userId,
      });
      throw new HttpError(401, "Session was ended. Please sign in again.");
    }
    const ardil = await yerineGecenOturum(storedToken);
    if (!ardil) {
      authLog.warn("refresh: iptal edilmiş oturum anahtarı yeniden kullanıldı", {
        userId: storedToken.userId,
      });
      await prisma.refreshToken.updateMany({
        where: { userId: storedToken.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new HttpError(401, "Session closed for security: refresh token was reused.");
    }
    return tekrarVer(ardil);
  }

  if (storedToken.expiresAt < new Date()) {
    throw new HttpError(401, "Session refresh token has expired.");
  }

  const user = await kullaniciyiDogrula(payload.sub);

  // Yenileme, oturumun DEVAMIDIR: cihaz kimliği ve masaüstü bilgisi korunur ki
  // kullanıcının oturum listesinde aynı cihaz yeni bir satır gibi görünmesin.
  const yeni = await issueSession(
    user,
    storedToken.isDesktop,
    {
      userAgent: bilgi.userAgent ?? storedToken.userAgent,
      ip: bilgi.ip,
      isDesktop: storedToken.isDesktop,
    },
    storedToken,
  );
  if (yeni) return yeni;

  // Aynı anahtarla gelen başka bir istek bizden önce yenilemeyi tamamladı.
  const guncel = await prisma.refreshToken.findUnique({ where: { id: storedToken.id } });
  const ardil = guncel ? await yerineGecenOturum(guncel) : null;
  if (!ardil) throw new HttpError(401, "Session refresh token has expired.");
  return tekrarVer(ardil);
}

async function kullaniciyiDogrula(userId: string) {
  let user = await prisma.user.findUnique({ where: { id: userId } });

  if (!user) {
    throw new HttpError(404, "User account could not be found.");
  }

  if (!user.isVerified) {
    throw new HttpError(
      403,
      "Please verify your email address before continuing.",
    );
  }

  user = await syncUserRoleFromEmail(user);
  return user;
}

type OturumKaydi = {
  id: string;
  userId: string;
  createdAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  replacedById: string | null;
  isDesktop: boolean;
  persistent: boolean;
  absoluteExpiresAt: Date | null;
};

/**
 * İptal edilmiş kaydın, tolerans süresi içinde DÖNÜŞÜMLE yerine geçen güncel
 * (iptal edilmemiş, süresi dolmamış) oturumunu bulur. Yoksa `null`.
 */
async function yerineGecenOturum(kayit: OturumKaydi): Promise<OturumKaydi | null> {
  let mevcut = kayit;
  for (let adim = 0; adim < 5; adim++) {
    if (!mevcut.revokedAt) {
      return mevcut.expiresAt >= new Date() ? mevcut : null;
    }
    if (!mevcut.replacedById) return null;
    if (Date.now() - mevcut.revokedAt.getTime() >= REFRESH_REUSE_GRACE_MS) return null;
    const sonraki = await prisma.refreshToken.findUnique({ where: { id: mevcut.replacedById } });
    if (!sonraki) return null;
    mevcut = sonraki;
  }
  return null;
}

/** Yerine geçen oturumun anahtarını (saklanmadan, kayıttan türeterek) yeniden verir. */
async function tekrarVer(ardil: OturumKaydi): Promise<AuthSessionResult> {
  const user = await kullaniciyiDogrula(ardil.userId);
  const payload = {
    sub: user.id,
    email: user.email,
    plan: user.plan,
    role: user.role,
    orgRole: user.orgRole,
    ...(user.organizationId ? { organizationId: user.organizationId } : {}),
  };
  const accessToken = ardil.isDesktop
    ? signDesktopAccessToken(payload)
    : signAccessToken(payload);
  const refreshToken = signStableRefreshToken({
    userId: ardil.userId,
    sessionId: ardil.id,
    createdAt: ardil.createdAt,
    expiresAt: ardil.expiresAt,
  });
  return sessionResult(user, accessToken, refreshToken, { persistent: ardil.persistent, expiresAt: ardil.expiresAt });
}

export async function logoutUser(refreshToken: string | undefined) {
  if (!refreshToken) {
    return;
  }

  await revokeRefreshToken(refreshToken);
}

export async function deleteUserAccount(userId: string, password?: string): Promise<{ email: string; preferredLanguage: Language }> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    throw new HttpError(404, "User account could not be found.");
  }

  // Şifreli (local) hesaplar için şifre doğrulaması zorunlu. Google/OAuth
  // hesaplarının şifresi yoktur; bu hesaplarda silme yetkisi, oturumu doğrulayan
  // requireAuth + istemci tarafındaki "DELETE" onay ifadesiyle sağlanır (GDPR
  // Madde 17 silme hakkını engellememek için). Şifre olmadan silmeye izin verilir.
  if (user.passwordHash) {
    if (!password) {
      throw new HttpError(400, "Password is required.");
    }
    const passwordOk = await verifyPassword(password, user.passwordHash);
    if (!passwordOk) {
      throw new HttpError(401, "Incorrect password.");
    }
  }

  await assertDemoMay(userId, "canDeleteAccount");

  // Explicitly delete refresh tokens before the user row so any in-flight
  // token rotation cannot race past the cascade (defensive; cascade covers it).
  await prisma.refreshToken.deleteMany({ where: { userId } });

  // Ödeme/fatura kayıtları yasal saklama yükümlülüğü altındadır: kullanıcıya bağlı olmayan arşive kopyala.
  // Kopya başarısız olursa hesap SİLİNMEZ (kayıt kaybı kabul edilemez).
  await archiveFinancialRecordsBeforeDelete(userId, "account_deleted");

  // Kullanıcıya ilişkiyle bağlı olmayan kişisel veriler (taranan belgeler, ekip üyeliği) cascade ile silinmez.
  await purgeUserDataBeforeDelete(userId);

  // Deleting the user cascades to: RefreshToken, DailyUsage, PaymentCheckout,
  // CreditTransaction, EmailVerificationToken, DeviceToken, CouponUsage,
  // UserEntitlement per schema onDelete: Cascade rules.
  await prisma.user.delete({ where: { id: userId } });

  return { email: user.email, preferredLanguage: user.preferredLanguage };
}

export async function getUserById(userId: string) {
  let user = await prisma.user.findUnique({
    where: { id: userId },
  });

  if (!user) {
    throw new HttpError(404, "User account could not be found.");
  }

  user = await syncUserRoleFromEmail(user);
  const publicUser = toPublicUser(user);

  if (user.plan !== "FREE") {
    const lastCheckout = await prisma.paymentCheckout.findFirst({
      where: { userId: refundAccountId(user) ?? "", status: "completed", ...PLAN_CHECKOUT_WHERE },
      orderBy: { completedAt: "desc" },
      select: { completedAt: true, createdAt: true, aiFullAccessAt: true },
    });
    if (lastCheckout) {
      const completedAt = lastCheckout.completedAt ?? lastCheckout.createdAt;
      const ageMs = Date.now() - completedAt.getTime();
      publicUser.refundEligible = ageMs <= REFUND_WINDOW_DAYS * 24 * 60 * 60 * 1000 && !lastCheckout.aiFullAccessAt;
    } else {
      publicUser.refundEligible = false;
    }
  } else {
    publicUser.refundEligible = false;
  }

  return publicUser;
}

export async function updatePreferredLanguage(
  userId: string,
  preferredLanguage: Language,
) {
  const user = await prisma.user.update({
    where: { id: userId },
    data: { preferredLanguage },
  });

  return toPublicUser(user);
}

export async function updateUserProfile(
  userId: string,
  input: UpdateProfileInput,
) {
  const firstName = input.firstName.trim();
  const lastName = input.lastName.trim();
  const displayName = `${firstName} ${lastName}`.trim() || null;

  const data: {
    firstName: string;
    lastName: string;
    name: string | null;
    phone?: string | null;
    billingAddressLine?: string | null;
    billingPostalCode?: string | null;
    billingDistrict?: string | null;
    city?: string | null;
    country?: string | null;
  } = {
    firstName,
    lastName,
    name: displayName,
  };

  if (input.phone !== undefined) {
    const trimmed = input.phone.trim();
    if (trimmed.length === 0) {
      data.phone = null;
    } else {
      try {
        data.phone = normalizeToE164(trimmed);
      } catch (e) {
        throw new HttpError(
          400,
          e instanceof Error ? e.message : "Invalid phone number.",
        );
      }
    }
  }
  if (input.billingAddressLine !== undefined) {
    const v = input.billingAddressLine.trim();
    data.billingAddressLine = v.length > 0 ? v : null;
  }
  if (input.billingPostalCode !== undefined) {
    const v = input.billingPostalCode.trim();
    data.billingPostalCode = v.length > 0 ? v : null;
  }
  if (input.billingDistrict !== undefined) {
    const v = input.billingDistrict.trim();
    data.billingDistrict = v.length > 0 ? v : null;
  }
  if (input.city !== undefined) {
    const v = input.city.trim();
    data.city = v.length > 0 ? v : null;
  }
  if (input.country !== undefined) {
    const v = input.country.trim();
    data.country = v.length > 0 ? v : null;
  }

  const user = await prisma.user.update({
    where: { id: userId },
    data,
  });

  return toPublicUser(user);
}

export async function changeUserPassword(
  userId: string,
  input: ChangePasswordInput,
  suAnkiRefreshToken?: string,
) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
  });

  if (!user) {
    throw new HttpError(404, "User account could not be found.");
  }

  if (!user.passwordHash) {
    throw new HttpError(
      400,
      "This account does not use a password. Use Google sign-in or contact support if you need access.",
    );
  }

  await assertDemoMay(userId, "canChangePassword");

  const currentMatches = await verifyPassword(
    input.currentPassword,
    user.passwordHash,
  );
  if (!currentMatches) {
    authLog.warn("password change rejected: wrong current password", {
      userId: user.id,
    });
    throw new HttpError(401, "Current password is incorrect.");
  }

  if (input.currentPassword === input.newPassword) {
    authLog.warn("password change rejected: new password same as current", {
      userId: user.id,
    });
    throw new HttpError(
      400,
      "New password must be different from your current password.",
    );
  }

  const passwordHash = await hashPassword(input.newPassword);
  const updated = await prisma.user.update({
    where: { id: userId },
    data: { passwordHash },
  });
  await prisma.demoAccount.updateMany({ where: { userId }, data: { mustChangePassword: false } });
  // Şifreyi ele geçiren kişi açık oturumuyla içeride kalmasın: bu cihaz dışındaki tüm oturumlar kapanır.
  await kapatDigerOturumlar(userId, suAnkiRefreshToken);

  authLog.info("security_event", {
    event: "password_changed",
    userId: updated.id,
    email: updated.email,
  });
  return toPublicUser(updated);
}

export async function setInitialPasswordForUser(
  userId: string,
  newPassword: string,
) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
  });

  if (!user) {
    throw new HttpError(404, "User account could not be found.");
  }

  if (user.passwordHash) {
    throw new HttpError(
      400,
      "A password is already set for this account. Use change password instead.",
    );
  }

  const passwordHash = await hashPassword(newPassword);
  const updated = await prisma.user.update({
    where: { id: userId },
    data: { passwordHash },
  });

  authLog.info("security_event", {
    event: "initial_password_set",
    userId: updated.id,
    email: updated.email,
  });
  return toPublicUser(updated);
}

/** Google ile gelen kişi yeni; hesap açmadan önce onay ekranı gösterilmeli. */
export class GoogleTermsRequiredError extends HttpError {
  constructor() {
    super(403, "Terms acceptance is required to create an account with Google.");
  }
}

export async function signInWithGoogle(params: {
  email: string;
  googleId: string;
  name: string | null;
  givenName: string | null;
  familyName: string | null;
  avatar: string | null;
  preferredLanguage: Language;
  /** Yeni hesap açılacaksa kullanıcının kayıt ekranında şartları kabul ettiği (OAuth başlangıcında alınır). */
  termsAccepted?: boolean;
  /** Onay ekranındaki pazarlama izni kutusu; hesap OLUŞTURULURKEN yazılır (yönetici bildirimi doğru görünsün). */
  marketingConsent?: boolean;
  consentContext?: { ip?: string | null; userAgent?: string | null };
}): Promise<AuthSessionResult> {
  const email = normalizeEmailForStorage(params.email);
  const googleId = params.googleId.trim();
  const derived = deriveGoogleFirstLast({
    givenName: params.givenName,
    familyName: params.familyName,
    displayName: params.name,
  });

  logger.info("auth",`${GOOGLE_OAUTH_LOG} signInWithGoogle: lookup`, {
    email,
    name: params.name ?? null,
    googleId,
    firstName: derived.firstName,
    lastName: derived.lastName,
  });

  // E-posta ile bulunamazsa googleId ile de ara: Google e-postası değişmiş olabilir.
  const existing =
    (await prisma.user.findUnique({ where: { email } })) ??
    (await prisma.user.findUnique({ where: { googleId } }));

  if (existing) {
    if (existing.authProvider !== "google") {
      logger.error("auth",
        `${GOOGLE_OAUTH_LOG} signInWithGoogle ERROR: email already used by local account`,
        {
          email,
          existingAuthProvider: existing.authProvider,
        },
      );
      authLog.warn("google oauth rejected: email registered locally", {
        email,
      });
      throw new HttpError(
        409,
        params.preferredLanguage === "tr"
          ? "Bu e-posta adresi ile kayıtlı bir hesap zaten var. E-posta ve şifrenizle giriş yapın veya farklı bir Google hesabı kullanın."
          : "An account with this email already exists. Sign in with your email and password, or use a different Google account.",
      );
    }

    let user = await prisma.user.update({
      where: { id: existing.id },
      data: {
        googleId,
        name: params.name,
        avatar: params.avatar,
        role: resolveRoleFromEmail(email),
        ...(derived.firstName != null ? { firstName: derived.firstName } : {}),
        ...(derived.lastName != null ? { lastName: derived.lastName } : {}),
        ...(existing.isVerified
          ? {}
          : {
              isVerified: true,
              verifiedAt: new Date(),
            }),
      },
    });

    logger.info("auth",
      `${GOOGLE_OAUTH_LOG} user record updated (existing Google user)`,
      {
        userId: user.id,
        email: user.email,
        googleId,
      },
    );
    authLog.info("google login: success", {
      userId: user.id,
      email: user.email,
    });
    const synced = await syncUserRoleFromEmail(user);
    if (isAdminUser(synced) && synced.plan !== "BUSINESS") {
      user = await prisma.user.update({
        where: { id: synced.id },
        data: { plan: "BUSINESS" },
      });
    }
    // Önceden yalnızca parolayla girişte yazılıyordu; Google ile giren kullanıcıda "son giriş" hep boştu.
    await prisma.user.update({ where: { id: synced.id }, data: { lastLoginAt: new Date() } }).catch(() => {});
    const session = await createSession(isAdminUser(synced) ? (synced.plan === "BUSINESS" ? synced : user) : synced);
    logGoogleOAuthSessionIssued(session, "google-login");
    return session;
  }

  if (await isEmailBlocked(email)) {
    authLog.warn("google oauth rejected: email blocked", { email });
    throw new HttpError(
      403,
      "This email address cannot be used to create an account.",
    );
  }

  // Yeni hesap: Hizmet Şartları/Gizlilik/aydınlatma onayı olmadan Google ile de hesap açılmaz.
  if (!params.termsAccepted) {
    throw new GoogleTermsRequiredError();
  }

  let persistedGoogleUser: User;
  try {
    persistedGoogleUser = await prisma.user.create({
    data: {
      email,
      googleId,
      firstName: derived.firstName,
      lastName: derived.lastName,
      name: params.name,
      avatar: params.avatar,
      passwordHash: null,
      authProvider: "google",
      role: resolveRoleFromEmail(email),
      ...(env.AI_TRIAL_CREDITS > 0 ? { bonusAiCredits: env.AI_TRIAL_CREDITS } : {}),
      isVerified: true,
      verifiedAt: new Date(),
      preferredLanguage: params.preferredLanguage,
      plan: resolveRoleFromEmail(email) === "ADMIN" ? "BUSINESS" : "FREE",
      termsAcceptedAt: new Date(),
      termsVersion: TERMS_VERSION,
      lastLoginAt: new Date(),
      legalAcceptances: { create: legalAcceptanceRows("google", params.consentContext) },
      ...(params.marketingConsent ? { marketingConsent: true, marketingConsentAt: new Date() } : {}),
    },
    });
  } catch (error) {
    // Çift tıklama / eşzamanlı istek: hesap az önce başka istek tarafından açıldı → giriş akışına dön.
    if ((error as { code?: string })?.code === "P2002") {
      const raced =
        (await prisma.user.findUnique({ where: { email } })) ??
        (await prisma.user.findUnique({ where: { googleId } }));
      if (raced) return signInWithGoogle(params);
    }
    throw error;
  }

  logger.info("auth",`${GOOGLE_OAUTH_LOG} user record created (new Google user)`, {
    userId: persistedGoogleUser.id,
    email: persistedGoogleUser.email,
    googleId,
    preferredLanguage: params.preferredLanguage,
  });
  authLog.info("google register: user created", {
    userId: persistedGoogleUser.id,
    email: persistedGoogleUser.email,
  });

  try {
    await ensureOrganizationForUser(persistedGoogleUser);
    const refetched = await prisma.user.findUnique({
      where: { id: persistedGoogleUser.id },
    });
    if (refetched) {
      persistedGoogleUser = refetched;
    }
  } catch (error) {
    authLog.warn("google register: organization creation failed (user kept)", {
      userId: persistedGoogleUser.id,
      error: String(error),
    });
  }

  try {
    await sendAdminNotificationEmail(persistedGoogleUser);
  } catch (error) {
    logger.warn("auth",
      `${GOOGLE_OAUTH_LOG} admin notification email failed (user kept)`,
      {
        userId: persistedGoogleUser.id,
        error: String(error),
      },
    );
    authLog.warn(
      "google register: admin notification email failed (user kept)",
      {
        userId: persistedGoogleUser.id,
        error: String(error),
      },
    );
  }

  void import("../marketing/email-automation.js")
    .then((m) =>
      m.trySendWelcomeAfterRegistration({
        id: persistedGoogleUser.id,
        email: persistedGoogleUser.email,
        firstName: persistedGoogleUser.firstName,
        lastName: persistedGoogleUser.lastName,
        name: persistedGoogleUser.name,
        role: persistedGoogleUser.role,
        preferredLanguage: persistedGoogleUser.preferredLanguage,
      }),
    )
    .catch(() => {});

  const session = await createSession(persistedGoogleUser);
  logGoogleOAuthSessionIssued(session, "google-register");
  return session;
}

export async function verifyEmailToken(rawToken: string) {
  const tokenHash = hashToken(rawToken);
  const found = await prisma.emailVerificationToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });
  // Bağlantı e-posta tarayıcısı (güvenlik taraması) tarafından önceden açılmış olabilir: hesap zaten
  // doğrulandıysa kullanılmış/süresi dolmuş bağlantı hata sayılmaz.
  if (found?.user.isVerified) {
    throw new HttpError(400, "Email address is already verified.");
  }
  const tokenRecord = ensureVerificationTokenUsable(found);

  if (tokenRecord.user.isVerified) {
    throw new HttpError(400, "Email address is already verified.");
  }

  await prisma.$transaction([
    prisma.user.update({
      where: { id: tokenRecord.userId },
      data: {
        isVerified: true,
        verifiedAt: new Date(),
        verificationToken: null,
      },
    }),
    prisma.emailVerificationToken.update({
      where: { id: tokenRecord.id },
      data: {
        usedAt: new Date(),
      },
    }),
  ]);

  authLog.info("verify-email: success", {
    userId: tokenRecord.userId,
    email: tokenRecord.user.email,
  });

  return {
    message: "Your email address has been verified successfully.",
    email: tokenRecord.user.email,
  };
}

/* ────────────────────────────────────────────────────────────────────────────
 * AÇIK OTURUMLAR — "hesabım nerelerde açık?"
 *
 * Güvenlik kılavuzlarının (OWASP) kullanıcıya sunulmasını istediği üç şey:
 * açık oturumları görebilmek, tek tek kapatabilmek ve hepsini birden
 * kapatabilmek. Bu, hem şifresi ele geçirilen kullanıcının kendini kurtarması
 * hem de hesabını paylaşan kişinin durumu görmesi için gerekir.
 * ──────────────────────────────────────────────────────────────────────────── */

export type AcikOturum = {
  id: string;
  cihaz: string;
  masaustu: boolean;
  suAnki: boolean;
  sonKullanim: string;
  acilis: string;
};

/** Tarayıcı kimlik metnini kullanıcının anlayacağı bir cihaz adına çevirir. */
export function cihazAdiCikar(userAgent?: string | null, masaustu = false): string {
  if (masaustu) return "Masaüstü uygulaması";
  const ua = userAgent ?? "";
  if (!ua) return "Bilinmeyen cihaz";
  const sistem = /iPhone/i.test(ua)
    ? "iPhone"
    : /iPad/i.test(ua)
      ? "iPad"
      : /Android/i.test(ua)
        ? "Android telefon"
        : /Windows/i.test(ua)
          ? "Windows bilgisayar"
          : /Macintosh|Mac OS/i.test(ua)
            ? "Mac"
            : /Linux/i.test(ua)
              ? "Linux bilgisayar"
              : "Bilinmeyen cihaz";
  const tarayici = /Edg\//i.test(ua)
    ? "Edge"
    : /OPR\//i.test(ua)
      ? "Opera"
      : /Chrome\//i.test(ua)
        ? "Chrome"
        : /Firefox\//i.test(ua)
          ? "Firefox"
          : /Safari\//i.test(ua)
            ? "Safari"
            : "";
  return tarayici ? `${sistem} · ${tarayici}` : sistem;
}

export async function listeleAcikOturumlar(
  userId: string,
  suAnkiRefreshToken?: string,
): Promise<AcikOturum[]> {
  const suAnkiHash = suAnkiRefreshToken ? hashToken(suAnkiRefreshToken) : null;
  const kayitlar = await prisma.refreshToken.findMany({
    where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
    orderBy: { lastUsedAt: "desc" },
  });
  return kayitlar.map((k) => ({
    id: k.id,
    cihaz: cihazAdiCikar(k.userAgent, k.isDesktop),
    masaustu: k.isDesktop,
    suAnki: Boolean(suAnkiHash && k.tokenHash === suAnkiHash),
    sonKullanim: k.lastUsedAt.toISOString(),
    acilis: k.createdAt.toISOString(),
  }));
}

/** Tek bir oturumu kapatır (yalnız kendi oturumunu kapatabilir). */
export async function kapatOturum(userId: string, oturumId: string): Promise<void> {
  const sonuc = await prisma.refreshToken.updateMany({
    where: { id: oturumId, userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (sonuc.count === 0) {
    throw new HttpError(404, "Session could not be found.");
  }
}

/** Şu anki hariç tüm oturumları kapatır ("diğer cihazlardan çık"). */
export async function kapatDigerOturumlar(
  userId: string,
  suAnkiRefreshToken?: string,
): Promise<number> {
  const suAnkiHash = suAnkiRefreshToken ? hashToken(suAnkiRefreshToken) : null;
  const sonuc = await prisma.refreshToken.updateMany({
    where: {
      userId,
      revokedAt: null,
      ...(suAnkiHash ? { tokenHash: { not: suAnkiHash } } : {}),
    },
    data: { revokedAt: new Date() },
  });
  return sonuc.count;
}

/** Kod doğrulandıktan sonra ADMIN için asıl oturumu açar (tek giriş noktası). */
export async function completeAdminLogin(
  userId: string,
  rememberMe: boolean,
  bilgi: OturumBilgisi = {},
): Promise<AuthSessionResult> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || !user.isVerified || !adminNeedsSecondFactor(user)) {
    throw new HttpError(401, "Doğrulama oturumunun süresi doldu. Lütfen yeniden giriş yapın.");
  }
  return createSession(user, false, bilgi, rememberMe, true);
}

const ADMIN_REVOKE_FLAG = "admin2fa.legacySessionsRevoked.v1";

/**
 * Tek seferlik geçiş: kod-öncesi dönemden kalan TÜM ADMIN yenileme anahtarlarını iptal eder.
 * Sunucu açılışında otomatik çalışır; bayrak yazıldığı için bir daha tekrarlamaz.
 */
export async function revokeLegacyAdminSessionsOnce(): Promise<number> {
  if (await getSettingDirect(ADMIN_REVOKE_FLAG)) return 0;
  const r = await prisma.refreshToken.updateMany({
    where: { revokedAt: null, user: { role: "ADMIN" } },
    data: { revokedAt: new Date() },
  });
  await setSetting(ADMIN_REVOKE_FLAG, { at: new Date().toISOString(), revoked: r.count });
  authLog.info("admin legacy sessions revoked", { count: r.count });
  return r.count;
}
