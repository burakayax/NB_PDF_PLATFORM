/**
 * ABONELİK DÖNEMİ KURALLARI — satın alma ve iadenin süre/koltuk etkisi.
 */
import type { Prisma } from "@prisma/client";
import { planOrgFields } from "../../lib/org-plan-limits.js";
import { SHORT_PASS } from "../../lib/plan-catalogue.js";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Bundan ileri tarihli bitişin (panelden verilen süresiz paket) üstüne süre eklenmez. */
const MAX_STACKABLE_REMAINING_DAYS = 400;

type PeriodOrg = {
  plan: string;
  subscriptionStatus: string | null;
  subscriptionExpiry: Date | null;
  overrideExpiresAt: Date | null;
};

/**
 * Yeni bitiş tarihi. Aynı paket süresi bitmeden yenilenirse süre KALAN GÜNLERİN ÜSTÜNE eklenir
 * (eskiden bugünden sayılıyor, erken yenileyen müşteri kalan günlerini kaybediyordu).
 */
export function nextSubscriptionExpiry(
  org: PeriodOrg | null,
  plan: string,
  days: number,
  now: number = Date.now(),
): Date {
  let start = now;
  const current = org?.subscriptionExpiry?.getTime() ?? 0;
  if (
    org &&
    org.plan === plan &&
    org.subscriptionStatus === "active" &&
    !org.overrideExpiresAt &&
    current > now &&
    current - now <= MAX_STACKABLE_REMAINING_DAYS * DAY_MS
  ) {
    start = current;
  }
  return new Date(start + days * DAY_MS);
}

export type RefundedCheckout = {
  conversationId: string;
  userId: string;
  organizationId: string | null;
  plan: string;
  seatsOnly: boolean;
  seatTerm?: string | null;
  extraSeats: number;
  subscriptionDays: number;
  cvPassHours: number | null;
  bonusAiCredits: number | null;
};

/** 7 Günlük Geçiş ödemesi mi? (plan = Plus ve süre = 7 gün; başka hiçbir ürün 7 gün değildir.) */
export function isShortPassCheckout(c: { plan: string; subscriptionDays: number; seatsOnly?: boolean | null; cvPassHours?: number | null; bonusAiCredits?: number | null }): boolean {
  return (
    c.plan === SHORT_PASS.plan &&
    c.subscriptionDays === SHORT_PASS.days &&
    !c.seatsOnly &&
    c.cvPassHours == null &&
    c.bonusAiCredits == null
  );
}

/**
 * Yalnız PAKET ödemeleri (ek koltuk, kredi paketi, CV Geçişi ve 7 Günlük Geçiş hariç). Müşterinin kendi iptal/iade düğmesi
 * yalnız bunlara bakar. Sonradan alınan ek koltuk tek başına iade edilmez; yalnız paket süresi içinde iade edilip
 * hesap Ücretsiz plana düşerse paketle birlikte iade edilir (package-refund-seats.service.ts).
 */
export const PLAN_CHECKOUT_WHERE = {
  seatsOnly: false,
  bonusAiCredits: null,
  cvPassHours: null,
  // İade garantisi OLMAYAN ödemeler (Başlangıç ve 7 Günlük Geçiş; ödeme anında `noRefund` yazılır) müşterinin
  // "iade et" düğmesine ve iade uygunluğuna girmez. Eski Başlangıç ödemeleri false kalır → o günkü söze bağlıdır.
  noRefund: false,
} as const;

/**
 * "Hesapta ödenmiş başka paket süresi var mı?" hesabı için: iade UYGUNLUĞUNDAN farklı olarak iade garantisi olmayan
 * ödemeleri (7 Günlük Geçiş, yeni Başlangıç) de sayar. Aksi halde aylık Plus iade edilince geçiş günleri silinirdi.
 */
export const PAID_PACKAGE_WHERE = {
  seatsOnly: false,
  bonusAiCredits: null,
  cvPassHours: null,
} as const;

/** Ek ürün: iadesi PLANI düşürmez. */
export function isAddOnCheckout(c: Pick<RefundedCheckout, "seatsOnly" | "cvPassHours" | "bonusAiCredits">): boolean {
  return c.seatsOnly || c.cvPassHours != null || c.bonusAiCredits != null;
}

/**
 * Daha az koltukla yapılan erken yenileme geri alınırsa, eski dönemden "bitişe kadar" taşınan koltuklar
 * yeniden paket koltuğu olur.
 */
async function restoreCarriedSeats(tx: Prisma.TransactionClient, conversationId: string): Promise<void> {
  const carried = await tx.teamSeatGrant.findUnique({ where: { checkoutConversationId: conversationId } });
  if (!carried) return;
  await tx.team.update({ where: { id: carried.teamId }, data: { extraSeats: { increment: carried.seats } } });
  await tx.teamSeatGrant.delete({ where: { id: carried.id } });
}

/**
 * İadenin hesaba etkisi (aynı transaction içinde; kayıt zaten "refunded" yapılmış olmalı):
 *  - Ek koltuk iadesi yalnız o koltukları geri alır (eskiden TÜM paketi iptal edip koltukları bırakıyordu).
 *  - Plan iadesi: üst üste yenilemede yalnız iade edilen dönemin günleri düşülür; geriye ödenmiş
 *    süre kalmıyorsa plan FREE olur.
 * Dönüş: kullanıcının planı FREE'ye düşürüldü mü.
 */
export async function applyRefundToAccount(
  tx: Prisma.TransactionClient,
  checkout: RefundedCheckout,
  now: number = Date.now(),
): Promise<{ downgraded: boolean }> {
  if (checkout.seatsOnly) {
    if (checkout.seatTerm === "MONTH") {
      // Süreli koltuk kendi kaydıyla silinir; paket koltuklarına dokunulmaz.
      await tx.teamSeatGrant.deleteMany({ where: { checkoutConversationId: checkout.conversationId } });
      return { downgraded: false };
    }
    const team = await tx.team.findUnique({ where: { ownerId: checkout.userId } });
    if (team) {
      await tx.team.update({
        where: { id: team.id },
        data: { extraSeats: Math.max(0, team.extraSeats - checkout.extraSeats) },
      });
    }
    return { downgraded: false };
  }
  if (isAddOnCheckout(checkout)) return { downgraded: false };

  // Eski ödeme kayıtlarında kurum alanı boştur: hesabın kurumu kullanılır (satın alma da öyle uygular).
  const orgId =
    checkout.organizationId ??
    (await tx.user.findUnique({ where: { id: checkout.userId }, select: { organizationId: true } }))?.organizationId ??
    null;
  const org = orgId ? await tx.organization.findUnique({ where: { id: orgId } }) : null;

  if (org && org.plan === checkout.plan && org.subscriptionExpiry) {
    const shortened = org.subscriptionExpiry.getTime() - checkout.subscriptionDays * DAY_MS;
    if (shortened > now + DAY_MS) {
      const otherPaid = await tx.paymentCheckout.count({
        where: {
          userId: checkout.userId,
          plan: org.plan,
          status: "completed",
          ...PAID_PACKAGE_WHERE,
          conversationId: { not: checkout.conversationId },
        },
      });
      if (otherPaid > 0) {
        await tx.organization.update({ where: { id: org.id }, data: { subscriptionExpiry: new Date(shortened) } });
        await restoreCarriedSeats(tx, checkout.conversationId);
        return { downgraded: false };
      }
    }
  }

  await tx.user.update({ where: { id: checkout.userId }, data: { plan: "FREE" } });
  if (orgId) {
    await tx.organization.update({
      where: { id: orgId },
      data: { plan: "FREE", ...(await planOrgFields(tx, "FREE")), subscriptionStatus: "canceled", subscriptionExpiry: null },
    });
  }
  return { downgraded: true };
}
