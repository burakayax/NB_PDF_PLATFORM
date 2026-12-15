import { Ticket } from "lucide-react";
import type { Language } from "../../i18n/landing";
import { formatShortPassPrice, shortPassAllowedForPlan, shortPassDays, type ShortPassInfo } from "../../lib/shortPass";

type Props = {
  language: Language;
  /** Sunucudan gelen bilet bilgisi (fiyat/süre elle yazılmaz). */
  info: ShortPassInfo;
  /** Giriş yapmış kullanıcının planı (yoksa/ücretsizse alabilir). */
  currentPlan?: string | null;
  onSelect: () => void;
};

/**
 * 7 Günlük Geçiş kartı — fiyat kartlarının altında ince bir şerit. Kuralları (yenilenmez, iade edilmez,
 * kupon yok) açıkça yazar; Başlangıç/Pro/İşletme sahipleri için düğme kapalıdır ve nedeni söylenir.
 */
export function ShortPassCard({ language, info, currentPlan, onSelect }: Props) {
  const tr = language === "tr";
  const price = formatShortPassPrice(info, language);
  const days = shortPassDays(info);
  if (!price) return null;
  const allowed = shortPassAllowedForPlan(currentPlan);
  return (
    <div
      data-testid="short-pass-card"
      className="mx-auto mt-6 flex max-w-3xl flex-col items-center gap-4 rounded-2xl border border-sky-400/25 bg-sky-500/[0.06] p-5 text-center sm:flex-row sm:text-left"
    >
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-200 ring-1 ring-sky-400/30">
        <Ticket className="h-6 w-6" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-base font-bold text-white">
          {tr ? `${days} Günlük Geçiş` : `${days}-Day Pass`}
          <span className="ml-2 text-sky-200">{price}</span>
        </p>
        <p className="mt-1 text-[12.5px] leading-relaxed text-slate-300">
          {tr
            ? `Plus'ın tüm özellikleri ${days} gün boyunca. Tek seferlik ödeme: kendiliğinden yenilenmez, ücret iade edilmez (7 günlük iade garantisi bu geçişe uygulanmaz) ve kupon geçmez. Süre dolunca hesabınız otomatik Ücretsiz plana döner.`
            : `Everything in Plus for ${days} days. One-time payment: it does not renew automatically, is non-refundable (the 7-day refund guarantee does not apply to this pass) and coupons do not apply. When it ends your account returns to Free automatically.`}
        </p>
        {!allowed ? (
          <p className="mt-1.5 text-[12px] font-medium text-amber-300" data-testid="short-pass-blocked">
            {tr
              ? "Aktif Başlangıç, Pro veya İşletme paketiniz olduğu için bu geçiş alınamaz (kalan süreniz boşa gitmesin diye)."
              : "You have an active Starter, Pro or Business plan, so this pass is not available (so your remaining time is not lost)."}
          </p>
        ) : null}
      </div>
      <button
        type="button"
        data-testid="short-pass-cta"
        disabled={!allowed}
        onClick={onSelect}
        className="shrink-0 rounded-xl bg-sky-500 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-slate-500"
      >
        {tr ? `${days} Günlük Geçişi Al` : `Get the ${days}-Day Pass`}
      </button>
    </div>
  );
}
