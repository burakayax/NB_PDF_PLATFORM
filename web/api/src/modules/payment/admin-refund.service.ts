import { HttpError } from "../../lib/http-error.js";
import { refundSeatsBoughtAfterPackage, type SeatRefundSummary } from "./package-refund-seats.service.js";
import { processRefund, refundPaytrCheckoutIfApplicable, REFUND_WINDOW_DAYS } from "./payment.service.js";

/**
 * Yönetici iadesinin ÇEKİRDEĞİ: PayTR'ye iade gönderir, kaydı "iade edildi" yapar, planı FREE'ye düşürür.
 * Hem yönetici butonu (normal) hem de gelen iade faturası yakalanınca otomatik iade bunu kullanır.
 * Başarısızsa kayıt DEĞİŞMEZ ve HttpError fırlatır.
 */
export async function executeAdminRefund(
  conversationId: string,
  reason: string,
  forceOverrideWindow: boolean,
  /** İadenin istendiği an; kurumsal alıcıda iade faturasının İSTENDİĞİ tarih. */
  requestedAt?: Date,
): Promise<{ userId: string; planBefore: string; providerRefunded: boolean; seatRefunds: SeatRefundSummary | null }> {
  let providerRefunded = false;
  const result = await processRefund(
    conversationId,
    `${forceOverrideWindow ? "[admin-force]" : "admin:"} ${reason}`,
    async (checkout) => {
      const gw = await refundPaytrCheckoutIfApplicable(checkout);
      if (gw === null) return { ok: true }; // PayTR ödemesi değil: eski akış (iade elle yapılır)
      providerRefunded = true;
      return gw;
    },
    { ignoreWindow: forceOverrideWindow, allowUsedCredits: forceOverrideWindow },
  );
  if (!result.ok) {
    if (result.reason === "provider_failed") throw new HttpError(502, `PayTR iadesi başarısız, kayıt değiştirilmedi: ${result.detail}`);
    const statusMap: Record<string, number> = { not_found: 404, already_refunded: 409, window_expired: 422, not_completed: 400, credit_pack_final: 422, no_refund_final: 422, ai_unlocked: 422 };
    const reasonMsg: Record<string, string> = {
      not_found: "Payment record not found.",
      already_refunded: "This payment has already been refunded.",
      window_expired: `Refund window of ${REFUND_WINDOW_DAYS} days has expired. Use forceOverrideWindow: true to override.`,
      not_completed: "Cannot refund a payment that has not been completed.",
      ai_unlocked:
        "Müşteri yapay zekâ hakkının tamamını açtı ve 7 günlük iade garantisinden vazgeçti. Yine de iade etmek istiyorsanız zorlayarak iade edin.",
      no_refund_final:
        "Bu ödeme (Başlangıç paketi / 7 Günlük Geçiş) iade garantisi dışındadır; müşteri ödemede onayladı. Bizden kaynaklanan bir hata (ör. çift çekim) için zorlayarak iade edin.",
      credit_pack_final:
        "Kredi paketi iade edilmez. Bizden kaynaklanan bir hata (ör. çift çekim) için zorlayarak iade edin; hesapta kalan paket kredisi silinir.",
    };
    throw new HttpError(statusMap[result.reason] ?? 400, reasonMsg[result.reason] ?? "Refund failed.");
  }
  // Paket iadesi hesabı Ücretsiz plana düşürdüyse, sonradan alınan ek koltuklar da iade edilir.
  const seatRefunds = result.downgraded
    ? await refundSeatsBoughtAfterPackage(
        conversationId,
        async (seat) => (await refundPaytrCheckoutIfApplicable(seat)) ?? { ok: true, requiresManualReview: true },
        { requestedAt, corporateWaitsForInvoice: true },
      )
    : null;
  return { userId: result.userId, planBefore: result.planBefore, providerRefunded, seatRefunds };
}
