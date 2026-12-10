import { useEffect, useState } from "react";
import { Star, X } from "lucide-react";
import type { Language } from "../../i18n/landing";
import { buildSaasApiUrl } from "../../api/saasHttp";
import { FeedbackContactFields, ratingRequestHeaders, useFeedbackContact } from "./FeedbackContact";
import { markToolUsed, promptAlreadyUsed, rememberPromptDismissed, rememberVote } from "../../lib/toolRatingMemory";

/**
 * "Bu araç işini gördü mü?" — işlem biter bitmez sorulan tek soru.
 *
 * NEDEN BURADA SORULUYOR: Araştırma, uygulama içinde ve işin hemen ardından
 * sorulan mikro anketlerin, sayfada öylece duran geri bildirim bileşenlerine
 * göre yaklaşık iki katı yanıt aldığını gösteriyor. Kullanıcı sonucu tam o an
 * görmüştür; bir hafta sonra sorulan aynı soru hem hatırlanmaz hem cevaplanmaz.
 *
 * NEDEN 5 YILDIZ, BAŞPARMAK DEĞİL: Başparmak (olumlu/olumsuz) daha çok oy
 * topluyor — Netflix'in kendi geçişi bunu gösterdi. Ama sayısal bir ortalama
 * üretmiyor ve Google'ın arama sonuçlarındaki yıldızlar için gereken şey tam
 * olarak o ortalama. Dereceli yoğunluk gerektiğinde 5 puanlık ölçek doğru araç.
 *
 * NEDEN AÇIKLAMA YALNIZ DÜŞÜK PUANDA: Teşhis değeri orada. Memnun kullanıcıya
 * ek bir kutu göstermek, hiçbir şey kazandırmadan sürtünme ekler.
 *
 * TEK SORU: Yanıt oranı soru sayısı arttıkça düşüyor; burada ikinci bir soru yok.
 *
 * ARAÇ BAŞINA BİR KEZ: Aynı soruyu her işlemde yeniden sormak oy sayısını
 * artırmaz — sunucu aynı kişinin oyunu günceller, yenisini eklemez — ama aracı
 * sık kullanan kişiyi yorar. Cevap veren ya da soruyu kapatan bir daha görmez.
 * Fikrini değiştirmek isteyen, araç sayfasındaki kalıcı puan satırından
 * (ToolScore) oyunu güncelleyebilir.
 */

const L = {
  tr: {
    ask: "Bu araç işini gördü mü?",
    thanks: "Teşekkürler.",
    thanksLow: "Teşekkürler — yazdıklarınız bize ulaştı.",
    thanksReply: "Teşekkürler — düzelince size haber vereceğiz.",
    placeholder: "Eksik ya da öneriniz var mı? (isteğe bağlı)",
    send: "Gönder",
    failed: "Puan kaydedilemedi.",
    star: (n: number) => `${n} yıldız`,
    dismiss: "Sorma",
  },
  en: {
    ask: "Did this tool do the job?",
    thanks: "Thanks.",
    thanksLow: "Thanks — your note reached us.",
    thanksReply: "Thanks — we'll let you know once it's fixed.",
    placeholder: "Anything missing, or a suggestion? (optional)",
    send: "Send",
    failed: "Couldn't save your rating.",
    star: (n: number) => `${n} stars`,
    dismiss: "Don't ask",
  },
} as const;

/** Bu puanın altında kısa açıklama sorulur — sunucudaki eşikle aynı. 6 = her puanda sorulur.
 *  Kalıcı puan satırı (ToolScore) da aynı eşiği kullanır; iki yerde ayrı sayı
 *  durmasın diye buradan paylaşılıyor. */
export const COMMENT_ASKED_BELOW = 6;

export function ToolRating({ toolSlug, language }: { toolSlug: string; language: Language }) {
  const t = L[language === "tr" ? "tr" : "en"];
  // İlk render'da karar verilir; sonradan gizlemek soruyu bir an gösterip
  // kaybettirirdi.
  const [asked, setAsked] = useState(() => promptAlreadyUsed(toolSlug));
  const [hover, setHover] = useState(0);
  const [value, setValue] = useState(0);
  const [comment, setComment] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  const contact = useFeedbackContact();
  const [replied, setReplied] = useState(false);

  // Bu soru yalnız sonuç ekranında çizilir: görünmesi, aracın kullanıldığının işaretidir.
  useEffect(() => {
    markToolUsed(toolSlug);
  }, [toolSlug]);

  const send = async (rating: number, text?: string) => {
    setState("sending");
    try {
      // Kimlik API'si uretimde AYRI bir adreste; duz "/api/..." yazmak PDF
      // servisine giderdi. Proje genelinde kullanilan taban yardimcisi sart.
      const res = await fetch(buildSaasApiUrl(`/api/tool-rating/${encodeURIComponent(toolSlug)}`), {
        method: "POST",
        headers: ratingRequestHeaders(),
        // Geri dönüş bilgisi yalnızca yorumla birlikte gider.
        body: JSON.stringify({ value: rating, comment: text, ...(text?.trim() ? contact.extra() : {}) }),
      });
      if (!res.ok) throw new Error(String(res.status));
      setReplied(Boolean(text?.trim()) && contact.wantsReply());
      // `fromPrompt: true` — soruyu susturan tek şey, sorunun KENDİSİNDE
      // verilen oydur. Kalıcı satırdan verilen oy burayı susturmaz.
      rememberVote(toolSlug, rating, { fromPrompt: true });
      setState("done");
    } catch {
      // Puan verememek kullanıcının işini bölmemeli; sessizce geçilir.
      setState("error");
    }
  };

  const pick = (rating: number) => {
    setValue(rating);
    // Dokunmak göndermez; puan yalnız «Gönder» ile gider.
  };

  if (asked) {
    return null;
  }

  if (state === "done") {
    return (
      <p className="mt-4 text-center text-[13px] text-slate-300">
        {replied ? t.thanksReply : comment.trim() ? t.thanksLow : t.thanks}
      </p>
    );
  }

  const askComment = value > 0 && value < COMMENT_ASKED_BELOW && state !== "sending";
  const sendComment = () => {
    // Geçersiz adres yazıldıysa adres atlanır, yorum yine gider.
    void send(value, comment);
  };

  return (
    <div className="nb-rating-glow relative mt-5 rounded-2xl border border-amber-400/30 bg-amber-500/[0.05] px-4 pb-3 pt-4">
      {/* Soruyu bir daha görmemenin yolu. "Araç başına bir kez" kuralının
          karşılığı: cevap vermek istemeyen de bir kez karar verebilmeli. */}
      <button
        type="button"
        aria-label={t.dismiss}
        title={t.dismiss}
        onClick={() => {
          rememberPromptDismissed(toolSlug);
          setAsked(true);
        }}
        className="absolute right-1 top-2 rounded-lg p-1.5 text-slate-400 transition hover:bg-white/[0.06] hover:text-white"
      >
        <X className="h-3.5 w-3.5" />
      </button>
      <p className="text-center text-[14px] font-bold text-amber-100">{t.ask}</p>

      <div className={`mt-2 flex items-center justify-center gap-1 ${value === 0 ? "nb-star-wave" : ""}`}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            aria-label={t.star(n)}
            disabled={state === "sending"}
            onMouseEnter={() => setHover(n)}
            onMouseLeave={() => setHover(0)}
            onClick={() => pick(n)}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded p-1 transition disabled:opacity-50"
          >
            <Star
              className={`h-6 w-6 transition ${
                n <= (hover || value) ? "fill-amber-400 text-amber-400" : "text-slate-400"
              }`}
            />
          </button>
        ))}
      </div>

      {askComment ? (
        <div className="mt-3 flex flex-col gap-2">
         <div className="flex flex-col gap-2 sm:flex-row">
          <input
            type="text"
            value={comment}
            maxLength={300}
            onChange={(e) => setComment(e.target.value)}
            placeholder={t.placeholder}
            className="min-w-0 flex-1 rounded-lg border border-white/[0.15] bg-black/30 px-3 py-2 text-[13px] text-slate-100 outline-none placeholder:text-slate-400 focus:border-cyan-400/60"
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={sendComment}
              className="rounded-lg bg-gradient-to-r from-cyan-600 to-blue-600 px-4 py-2 text-[13px] font-semibold text-white"
            >
              {t.send}
            </button>
          </div>
         </div>
         {comment.trim() ? <FeedbackContactFields language={language} state={contact} /> : null}
        </div>
      ) : null}

      {state === "error" ? (
        <p className="mt-2 text-center text-[12px] text-rose-300">{t.failed}</p>
      ) : null}
    </div>
  );
}
