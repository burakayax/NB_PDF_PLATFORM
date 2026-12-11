import { assertDemoMay } from "../demo/demo.guard.js";
import crypto from "node:crypto";
import type { Language } from "@prisma/client";
import { HttpError } from "../../lib/http-error.js";
import { passwordResetFingerprintOf, signPasswordResetJwt, verifyPasswordResetJwt } from "../../lib/jwt.js";
import { sendMail } from "../../lib/mailer.js";
import { hashPassword } from "../../lib/password.js";
import { prisma } from "../../lib/prisma.js";
import { hashToken } from "../../lib/token.js";
import { normalizeEmailForStorage } from "../../lib/email-identity-normalize.js";
import { createPasswordResetCodeEmailTemplate } from "./auth.email.js";
import { strongNewPasswordField } from "./auth.schema.js";

const CODE_TTL_MS = 15 * 60 * 1000;
const MAX_CODES_PER_HOUR = 5;

function genericSuccessMessage(lang: Language): string {
  return lang === "tr"
    ? "Bu e-posta ile kayıtlı bir hesap varsa, kısa süre içinde şifre sıfırlama kodu gönderildi."
    : "If an account exists for this email, we sent a password reset code shortly.";
}

export async function requestPasswordResetCode(email: string, preferredLanguage: Language): Promise<{ message: string }> {
  const normalized = normalizeEmailForStorage(email);
  const user = await prisma.user.findUnique({ where: { email: normalized } });

  if (!user?.passwordHash || user.authProvider !== "local") {
    return { message: genericSuccessMessage(preferredLanguage) };
  }

  const since = new Date(Date.now() - 60 * 60 * 1000);
  const recentCount = await prisma.passwordResetCode.count({
    where: { userId: user.id, createdAt: { gte: since } },
  });
  if (recentCount >= MAX_CODES_PER_HOUR) {
    return { message: genericSuccessMessage(preferredLanguage) };
  }

  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
  const codeHash = hashToken(code);
  const expiresAt = new Date(Date.now() + CODE_TTL_MS);

  await prisma.$transaction([
    prisma.passwordResetCode.updateMany({
      where: { userId: user.id, consumedAt: null },
      data: { consumedAt: new Date() },
    }),
    prisma.passwordResetCode.create({
      data: {
        userId: user.id,
        codeHash,
        expiresAt,
      },
    }),
  ]);
  // Yeni kod yeni deneme hakkıyla gelir; eski koddaki yanlışlar yeni kodu erken iptal etmesin.
  failedCodeAttempts.delete(user.id);

  const lang = user.preferredLanguage === "tr" ? "tr" : preferredLanguage === "tr" ? "tr" : "en";
  const tpl = createPasswordResetCodeEmailTemplate({ code, lang });

  try {
    await sendMail({
      to: user.email,
      subject: tpl.subject,
      html: tpl.html,
      text: tpl.text,
    });
  } catch {
    await prisma.passwordResetCode.deleteMany({
      where: { userId: user.id, codeHash, consumedAt: null },
    });
    throw new HttpError(503, "We could not send the email. Please try again later.");
  }

  return { message: genericSuccessMessage(preferredLanguage) };
}

function passwordFingerprint(passwordHash: string): string {
  return crypto.createHash("sha256").update(passwordHash).digest("hex").slice(0, 24);
}

/** Kod tahminine karşı: bu kadar yanlıştan sonra bekleyen kodlar iptal edilir. */
const MAX_CODE_ATTEMPTS = 5;
const failedCodeAttempts = new Map<string, number>();

export async function verifyPasswordResetCode(email: string, code: string): Promise<{ resetToken: string }> {
  const normalized = normalizeEmailForStorage(email);
  const user = await prisma.user.findUnique({ where: { email: normalized } });

  if (!user || !user.passwordHash || user.authProvider !== "local") {
    throw new HttpError(400, "Invalid or expired code.");
  }

  const digits = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(digits)) {
    throw new HttpError(400, "Invalid or expired code.");
  }

  const expectedHash = hashToken(digits);
  const record = await prisma.passwordResetCode.findFirst({
    where: {
      userId: user.id,
      consumedAt: null,
      expiresAt: { gt: new Date() },
      codeHash: expectedHash,
    },
    orderBy: { createdAt: "desc" },
  });

  if (!record) {
    const failed = (failedCodeAttempts.get(user.id) ?? 0) + 1;
    if (failed >= MAX_CODE_ATTEMPTS) {
      // Silinmez, iptal edilir: kayıtlar saatlik kod sınırında (MAX_CODES_PER_HOUR) sayılmaya devam etsin.
      await prisma.passwordResetCode.updateMany({
        where: { userId: user.id, consumedAt: null },
        data: { consumedAt: new Date() },
      });
      failedCodeAttempts.delete(user.id);
    } else {
      failedCodeAttempts.set(user.id, failed);
    }
    throw new HttpError(400, "Invalid or expired code.");
  }
  failedCodeAttempts.delete(user.id);

  await prisma.passwordResetCode.update({
    where: { id: record.id },
    data: { consumedAt: new Date() },
  });

  const resetToken = signPasswordResetJwt(user.id, passwordFingerprint(user.passwordHash));
  return { resetToken };
}

export async function completePasswordResetWithToken(resetToken: string, newPassword: string): Promise<void> {
  let userId: string;
  try {
    userId = verifyPasswordResetJwt(resetToken);
  } catch {
    throw new HttpError(401, "Reset session expired. Please start again from Forgot password.");
  }

  const parsed = strongNewPasswordField.safeParse(newPassword);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message ?? "Invalid password.");
  }

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user?.passwordHash || user.authProvider !== "local") {
    throw new HttpError(400, "This account cannot reset password here.");
  }
  // Parola bu jetonla zaten değiştirildiyse (ya da başka yoldan değiştiyse) jeton geçersizdir.
  const fp = passwordResetFingerprintOf(resetToken);
  if (fp && fp !== passwordFingerprint(user.passwordHash)) {
    throw new HttpError(401, "Reset session expired. Please start again from Forgot password.");
  }

  await assertDemoMay(userId, "canChangePassword");
  await prisma.demoAccount.updateMany({ where: { userId }, data: { mustChangePassword: false } });

  const passwordHash = await hashPassword(parsed.data);

  await prisma.$transaction([
    prisma.user.update({
      where: { id: userId },
      data: { passwordHash },
    }),
    prisma.refreshToken.deleteMany({ where: { userId } }),
    prisma.passwordResetCode.deleteMany({ where: { userId } }),
  ]);
}
