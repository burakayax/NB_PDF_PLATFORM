import { randomUUID } from "node:crypto";
import type { OrgRole, Plan, UserRole } from "@prisma/client";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";

type UserTokenPayload = {
  sub: string;
  email: string;
  plan: Plan;
  role?: UserRole;
  orgRole?: OrgRole;
  organizationId?: string;
  type: "access" | "refresh";
};

export type AuthUserPayload = {
  sub: string;
  email: string;
  plan: Plan;
  role: UserRole;
  orgRole: OrgRole;
  organizationId?: string;
};

function createPayload(
  payload: AuthUserPayload,
  type: "access" | "refresh",
): UserTokenPayload {
  return { ...payload, type };
}

export function signAccessToken(payload: AuthUserPayload) {
  return jwt.sign(createPayload(payload, "access"), env.JWT_ACCESS_SECRET, {
    expiresIn: `${env.ACCESS_TOKEN_TTL_MINUTES}m`,
  });
}

export function signDesktopAccessToken(payload: AuthUserPayload) {
  return jwt.sign(createPayload(payload, "access"), env.JWT_ACCESS_SECRET, {
    expiresIn: `${env.DESKTOP_ACCESS_TOKEN_TTL_DAYS}d`,
  });
}

export function signRefreshToken(payload: AuthUserPayload) {
  // jwtid (jti): rastgele benzersiz kimlik. JWT'ler iat/exp'i SANİYE hassasiyetinde
  // tuttuğundan, aynı saniyede (çift tık / çoklu sekme / retry) aynı kullanıcı için
  // signRefreshToken BİREBİR AYNI token üretiyordu → aynı hashToken → refreshToken
  // tablosundaki `tokenHash` unique kısıtı çakışıp /api/auth/refresh 500 veriyordu.
  // jti her token'ı benzersiz kılar; doğrulama/rotasyon jti'ye bakmadığından şeffaftır.
  return jwt.sign(createPayload(payload, "refresh"), env.JWT_REFRESH_SECRET, {
    expiresIn: `${env.REFRESH_TOKEN_TTL_DAYS}d`,
    jwtid: randomUUID(),
  });
}

/**
 * Yenileme anahtarını oturum kaydından YENİDEN ÜRETİLEBİLİR biçimde imzalar.
 *
 * NEDEN: Sayfa geçişinde yanıtı tarayıcıya ulaşmayan yenilemeden sonra çerezde bir
 * önceki anahtar kalır. Onu geri çevirmek kullanıcıyı atar; yeni oturum açmak kayıtları
 * çoğaltır. Doğrusu "yerine geçen" anahtarı tekrar vermek — ama sunucu ham anahtarı
 * SAKLAMAZ (yalnız özetini). Çözüm: anahtarı yalnız kayıttaki değerlerden (kimlik,
 * oluşturma ve bitiş zamanı, kullanıcı) türetmek. Aynı girdi + aynı gizli anahtar =
 * birebir aynı metin; yani saklamadan tekrar üretilir. Taşıdığı bilgi yalnız kullanıcı
 * kimliğidir (plan/rol yok), böylece sonradan değişen alanlar metni bozmaz.
 */
export function signStableRefreshToken(input: {
  userId: string;
  sessionId: string;
  createdAt: Date;
  expiresAt: Date;
}) {
  return jwt.sign(
    {
      sub: input.userId,
      type: "refresh",
      iat: Math.floor(input.createdAt.getTime() / 1000),
      exp: Math.floor(input.expiresAt.getTime() / 1000),
      jti: input.sessionId,
    },
    env.JWT_REFRESH_SECRET,
  );
}

export function verifyAccessToken(token: string) {
  const payload = jwt.verify(
    token,
    env.JWT_ACCESS_SECRET,
    { algorithms: ["HS256"] }, // algoritma sabit: 'none' / başka algoritma ile sahte token kabul edilmez
  ) as UserTokenPayload;
  if (payload.type !== "access") {
    throw new Error("Invalid access token.");
  }
  return payload;
}

export function verifyRefreshToken(token: string) {
  const payload = jwt.verify(
    token,
    env.JWT_REFRESH_SECRET,
    { algorithms: ["HS256"] }, // algoritma sabit: 'none' / başka algoritma ile sahte token kabul edilmez
  ) as UserTokenPayload;
  if (payload.type !== "refresh") {
    throw new Error("Invalid refresh token.");
  }
  return payload;
}

type PasswordResetJwtPayload = {
  sub: string;
  typ: "pwd_reset";
  /** Parolanın parmak izi: parola değişince aynı jeton ikinci kez kullanılamaz. */
  pf?: string;
};

export function signPasswordResetJwt(userId: string, passwordFingerprint?: string) {
  const payload: PasswordResetJwtPayload = { sub: userId, typ: "pwd_reset", ...(passwordFingerprint ? { pf: passwordFingerprint } : {}) };
  return jwt.sign(payload, env.JWT_ACCESS_SECRET, { expiresIn: "25m" });
}

export function passwordResetFingerprintOf(token: string): string | undefined {
  const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET);
  return typeof decoded === "object" && decoded && typeof (decoded as PasswordResetJwtPayload).pf === "string"
    ? (decoded as PasswordResetJwtPayload).pf
    : undefined;
}

export function verifyPasswordResetJwt(token: string): string {
  const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET);
  if (typeof decoded === "string" || !decoded || typeof decoded !== "object") {
    throw new Error("Invalid password reset token.");
  }
  const payload = decoded as PasswordResetJwtPayload;
  if (payload.typ !== "pwd_reset" || typeof payload.sub !== "string") {
    throw new Error("Invalid password reset token.");
  }
  return payload.sub;
}
