import { prisma } from "../../lib/prisma.js";

export function normalizeCouponCode(code: string): string {
  return code.trim().toUpperCase();
}

export async function countCouponUsesByUser(couponId: string, userId: string): Promise<number> {
  return prisma.couponUse.count({
    where: { couponId, userId },
  });
}

/** Kuponun tüm kullanıcılar tarafından toplam kaç kez kullanıldığı. */
export async function countCouponUsesTotal(couponId: string): Promise<number> {
  return prisma.couponUse.count({ where: { couponId } });
}

/**
 * Ödeme sayfası açık olan (bekleyen) kayıtlar kuponu bu süre boyunca ayırır. PayTR sayfası 30 dakikada
 * kapanır; pay bırakılır. Süre dolunca ya da ödeme başarısız olunca hak kendiliğinden serbest kalır.
 * Ayırma yalnız YENİ ödeme başlatmayı engeller; parası alınmış ödeme her durumda işlenir.
 */
export const COUPON_HOLD_MINUTES = 45;
export const COUPON_HELD_MESSAGE =
  `Bu promosyon kodu şu anda açık bir ödeme sayfasında kullanılıyor. Ödemeyi o sayfada tamamlayın ya da ${COUPON_HOLD_MINUTES} dakika sonra yeniden deneyin.`;

async function countCouponHolds(couponId: string, excludeConversationId?: string, userId?: string): Promise<number> {
  return prisma.paymentCheckout.count({
    where: {
      couponId,
      status: "pending",
      createdAt: { gte: new Date(Date.now() - COUPON_HOLD_MINUTES * 60 * 1000) },
      ...(userId ? { userId } : {}),
      ...(excludeConversationId ? { conversationId: { not: excludeConversationId } } : {}),
    },
  });
}

/**
 * Ödeme kaydı açıldıktan SONRA yeniden bakar: aynı anda başlayan iki ödemeden ikisi birden geçemez
 * (sonra yazılan, öncekini mutlaka görür). Kilit ya da veritabanına özel komut gerektirmez.
 */
export async function isCouponStillAvailable(couponId: string, userId: string, conversationId: string): Promise<boolean> {
  const coupon = await prisma.coupon.findUnique({ where: { id: couponId } });
  if (!coupon) return false;
  return (await couponLimitState(coupon, userId, conversationId)).blocked === null;
}

/**
 * Kullanım + açık ödemeler sınırı dolduruyor mu?
 * "limit": haklar gerçekten kullanılmış. "held": açık bir ödeme sayfası ayırmış (süre dolunca açılır).
 */
export async function couponLimitState(
  coupon: { id: string; usageLimitPerUser: number; usageLimitTotal: number | null },
  userId: string,
  excludeConversationId?: string,
): Promise<{ uses: number; blocked: "limit" | "held" | null }> {
  // Önce ayırmalar, sonra kullanımlar: arada tamamlanan bir ödeme eksik değil fazla sayılsın.
  const userHolds = await countCouponHolds(coupon.id, excludeConversationId, userId);
  const uses = await countCouponUsesByUser(coupon.id, userId);
  if (uses >= coupon.usageLimitPerUser) return { uses, blocked: "limit" };
  if (uses + userHolds >= coupon.usageLimitPerUser) return { uses, blocked: "held" };
  // Toplam kontenjan (varsa): tüm kullanıcılar. null → sınırsız. Kupon PASİFLEŞTİRİLMEZ.
  if (coupon.usageLimitTotal !== null && coupon.usageLimitTotal !== undefined) {
    const totalHolds = await countCouponHolds(coupon.id, excludeConversationId);
    const totalUses = await countCouponUsesTotal(coupon.id);
    if (totalUses >= coupon.usageLimitTotal) return { uses, blocked: "limit" };
    if (totalUses + totalHolds >= coupon.usageLimitTotal) return { uses, blocked: "held" };
  }
  return { uses, blocked: null };
}

export async function findActiveCouponByCode(code: string) {
  const normalized = normalizeCouponCode(code);
  return prisma.coupon.findFirst({
    where: { code: normalized, isActive: true },
  });
}

/**
 * @returns { ok: true, coupon, uses } or { ok: false, reason }
 */
export async function validateCouponForUser(
  code: string,
  userId: string,
): Promise<
  | {
      ok: true;
      coupon: { id: string; discountPercent: number; usageLimitPerUser: number; usageLimitTotal: number | null };
      uses: number;
    }
  | { ok: false; reason: string }
> {
  const coupon = await findActiveCouponByCode(code);
  if (!coupon) {
    return { ok: false, reason: "invalid" };
  }
  // Son kullanma tarihi geçmişse geçersiz (admin kupon oluştururken tarih girebilir).
  if (coupon.expiresAt && coupon.expiresAt.getTime() < Date.now()) {
    return { ok: false, reason: "expired" };
  }
  const { uses, blocked } = await couponLimitState(
    { id: coupon.id, usageLimitPerUser: coupon.usageLimitPerUser, usageLimitTotal: coupon.usageLimitTotal ?? null },
    userId,
  );
  if (blocked) {
    return { ok: false, reason: blocked };
  }
  return {
    ok: true,
    coupon: {
      id: coupon.id,
      discountPercent: coupon.discountPercent,
      usageLimitPerUser: coupon.usageLimitPerUser,
      usageLimitTotal: coupon.usageLimitTotal ?? null,
    },
    uses,
  };
}
