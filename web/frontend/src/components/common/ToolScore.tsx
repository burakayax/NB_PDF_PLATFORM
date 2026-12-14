import { useCallback, useEffect, useState } from "react";
import { Star } from "lucide-react";
import type { Language } from "../../i18n/landing";
import { buildSaasApiUrl } from "../../api/saasHttp";
import { hasUsedTool, myRatingFor, rememberVote, TOOL_USED_EVENT } from "../../lib/toolRatingMemory";
import { PUBLIC_RATINGS_ENABLED } from "../../seo/ratingsPublic.mjs";
import { COMMENT_ASKED_BELOW } from "./ToolRating";
import { FeedbackContactFields, ratingRequestHeaders, useFeedbackContact } from "./FeedbackContact";

/**
 * Araç sayfasındaki KALICI puan satırı — ortalama + yıldızlar + oy sayısı.
 *
 * NEDEN İŞ BİTİMİNDEKİ SORUYA EK OLARAK VAR:
 *
 * 1) PUAN DEĞİŞEBİLMELİ. Bugün tökezleyen araç yarın düzelebilir, iyi çalışan
 *    araç bozulabilir. Google Play, Trustpilot ve Amazon'un üçü de aynı çözümü
 *    kullanıyor: kişi başına TEK oy, ama sahibi istediği zaman güncelleyebilir.
 *    Sunucu zaten böyle davranıyor (oy eklenmez, güncellenir); eksik olan tek
 *    şey kişinin oyuna geri dönebileceği bir yerdi — burası o yer.
 *
 * 2) GOOGLE'IN GÖRÜNÜRLÜK KURALI. Yapısal veri kuralları, sayfada görünmeyen
 *    içeriğin işaretlenmesini yasaklıyor: puan bilgisinin ziyaretçiye o sayfada
 *    görünür olması gerekiyor. Arama sonucunda yıldız çıkarmanın ön koşulu bu
 *    satırın varlığı.
 *
 * NEDEN ASIL TOPLAMA BURADA DEĞİL: Sayfada öylece duran geri bildirim alanları
 * ~%5-15 yanıt alıyor; işin hemen ardından sorulan tek soru ~%25-40. Oyun büyük
 * kısmı iş bitiminde toplanır (bkz. ToolRating), burası düzeltme kapısıdır.
 *
 * UYDURMA PUAN YOK: Hiç oy yoksa ortalama uydurulmaz, "ilk puanı sen ver"
 * denir. Sunucu da eşiği geçmeyen aracın ortalamasını yayınlamaz.
 */

const L = {
  tr: {
    none: "Bu araca ilk puanı sen ver",
    countOne: "1 değerlendirme",
    count: (n: number) => `${n} değerlendirme`,
    mine: "Senin puanın",
    change: "Puanını değiştir",
    star: (n: number) => `${n} yıldız ver`,
    saving: "Kaydediliyor…",
    placeholder: "Eksik ya da öneriniz var mı? (isteğe bağlı)",
    send: "Gönder",
    skip: "Vazgeç",
    thanksLow: "Teşekkürler — bakacağız.",
    thanksReply: "Teşekkürler — düzelince size haber vereceğiz.",
  },
  en: {
    none: "Be the first to rate this tool",
    countOne: "1 rating",
    count: (n: number) => `${n} ratings`,
    mine: "Your rating",
    change: "Change your rating",
    star: (n: number) => `Rate ${n} stars`,
    saving: "Saving…",
    placeholder: "Anything missing, or a suggestion? (optional)",
    send: "Send",
    skip: "Cancel",
    thanksLow: "Thanks — we'll look into it.",
    thanksReply: "Thanks — we'll let you know once it's fixed.",
  },
} as const;

type Summary = { ratingValue: number; ratingCount: number };

/**
 * Ekrandaki görünüm, HANGİ araca ait olduğuyla birlikte tutulur.
 *
 * Tek sayfa uygulamada araç değişince aynı bileşen yeniden kullanılıyor; slug
 * ile birlikte saklanmasaydı bir an önceki aracın puanı yeni aracın başlığı
 * altında görünürdü. Sıfırlamayı çizim sırasında yapmak, "araç değişti"
 * bilgisini ayrıca temizlemekten hem daha kısa hem daha güvenli.
 */
type View = {
  slug: string;
  summary: Summary | null;
  /** Sunucuya ulaşılamadı — bozuk bir puan satırı hiç olmamasından kötü. */
  failed: boolean;
  /** Bu ziyaretçinin kendi oyu (tarayıcı hafızasından). */
  mine: number | null;
};

export function ToolScore({
  slug,
  language,
  className,
}: {
  slug: string;
  language: Language;
  className?: string;
}) {
  const t = L[language === "tr" ? "tr" : "en"];
  const [view, setView] = useState<View>(() => ({
    slug,
    summary: null,
    failed: false,
    mine: myRatingFor(slug),
  }));
  const [hover, setHover] = useState(0);
  const [saving, setSaving] = useState(false);
  /** Dokunulan ama HENÜZ GÖNDERİLMEMİŞ puan. Yalnız «Gönder» ile kaydedilir. */
  const [draft, setDraft] = useState<number | null>(null);
  /** Aracı kullanmamış ziyaretçi puan veremez. */
  const [, setUsedTick] = useState(0);
  useEffect(() => {
    const onUsed = () => setUsedTick((n) => n + 1);
    window.addEventListener(TOOL_USED_EVENT, onUsed);
    return () => window.removeEventListener(TOOL_USED_EVENT, onUsed);
  }, []);
  const used = hasUsedTool(slug);
  const [comment, setComment] = useState("");
  const [commentSent, setCommentSent] = useState(false);
  const contact = useFeedbackContact();
  const [replyPromised, setReplyPromised] = useState(false);

  const load = useCallback(
    async (target: string, signal?: AbortSignal) => {
      try {
        const res = await fetch(buildSaasApiUrl(`/api/tool-rating/${encodeURIComponent(target)}`), {
          signal,
        });
        if (!res.ok) throw new Error(String(res.status));
        const data: Summary = await res.json();
        setView({
          slug: target,
          summary: { ratingValue: data.ratingValue, ratingCount: data.ratingCount },
          failed: false,
          mine: myRatingFor(target),
        });
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setView({ slug: target, summary: null, failed: true, mine: myRatingFor(target) });
      }
    },
    [],
  );

  useEffect(() => {
    const ac = new AbortController();
    void load(slug, ac.signal);
    return () => ac.abort();
  }, [slug, load]);

  const submit = async () => {
    const value = draft;
    if (value === null) return;
    const text = comment.trim();
    setSaving(true);
    try {
      const res = await fetch(buildSaasApiUrl(`/api/tool-rating/${encodeURIComponent(slug)}`), {
        method: "POST",
        headers: ratingRequestHeaders(),
        // Geri dönüş bilgisi yalnızca yorumla birlikte gider.
        body: JSON.stringify(text ? { value, comment: text, ...contact.extra() } : { value }),
      });
      if (!res.ok) throw new Error(String(res.status));
      const data: { summary?: Summary } = await res.json();
      // `fromPrompt: false` — buradan oy vermek iş bitimindeki soruyu
      // SUSTURMAZ. Kullanıcı buraya fikrini değiştirmeye gelir; bu,
      // "bir dahaki işlemde bana sorma" demek değildir.
      rememberVote(slug, value, { fromPrompt: false });
      setReplyPromised(Boolean(text) && contact.wantsReply());
      setCommentSent(true);
      setDraft(null);
      if (data.summary) {
        setView({
          slug,
          summary: { ratingValue: data.summary.ratingValue, ratingCount: data.summary.ratingCount },
          failed: false,
          mine: value,
        });
      } else {
        await load(slug);
      }
    } catch {
      // Puan verememek kullanıcının işini bölmemeli; sessizce geçilir.
    } finally {
      setSaving(false);
    }
  };

  // Görünüm başka bir araca aitse (slug yeni değişti) henüz çizilmez.
  const current = view.slug === slug ? view : null;
  const summary = current?.summary ?? null;
  const mine = current?.mine ?? null;

  if (current?.failed || !summary) {
    return null;
  }

  const hasVotes = summary.ratingCount > 0;
  // Yıldızlar: kendi oyu varsa onu gösterir (kullanıcı kendi kararını görmeli),
  // yoksa ortalamayı.
  // Kullanmamış kişiye yıldız gösterilmez; yayınlanmış ortalama varsa o salt okunur durur.
  if (!used && !(PUBLIC_RATINGS_ENABLED && hasVotes)) {
    return null;
  }

  const shown = hover || draft || mine || (PUBLIC_RATINGS_ENABLED && hasVotes ? Math.round(summary.ratingValue) : 0);
  const average = summary.ratingValue.toLocaleString(language === "tr" ? "tr-TR" : "en-US", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });

  return (
    <div className={`flex flex-wrap items-center gap-x-2.5 gap-y-1 ${className ?? ""}`}>
      <div className="flex items-center gap-0.5" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            aria-label={t.star(n)}
            title={mine ? t.change : t.star(n)}
            disabled={saving || !used}
            onMouseEnter={() => setHover(n)}
            onFocus={() => setHover(n)}
            onBlur={() => setHover(0)}
            onClick={() => {
              setDraft(n);
              setCommentSent(false);
            }}
            className="-mx-0.5 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded p-0 transition disabled:opacity-50 sm:mx-0 sm:min-h-0 sm:min-w-0 sm:p-0.5 [@media(pointer:coarse)]:min-h-[44px] [@media(pointer:coarse)]:min-w-[44px]"
          >
            <Star
              className={`h-4 w-4 transition ${
                n <= shown ? "fill-amber-400 text-amber-400" : "text-slate-400"
              }`}
            />
          </button>
        ))}
      </div>

      {!PUBLIC_RATINGS_ENABLED ? null : hasVotes ? (
        <span className="text-[13px] text-slate-300">
          <span className="font-semibold text-slate-200">{average}</span>{" "}
          <span className="text-slate-400">·</span>{" "}
          {summary.ratingCount === 1 ? t.countOne : t.count(summary.ratingCount)}
        </span>
      ) : (
        <span className="text-[13px] text-slate-300">{t.none}</span>
      )}

      {saving ? <span className="text-[12px] text-slate-400">{t.saving}</span> : null}
      {!saving && mine ? (
        <span className="text-[12px] font-medium text-emerald-300">
          {t.mine}: {mine}
        </span>
      ) : null}

      {/* Yıldıza dokununca onay ve isteğe bağlı açıklama. `w-full` sayesinde esnek satırda
          kendi satırına iner ve satırın hizasını (ör. ortalı) korur. */}
      {draft !== null ? (
        <div className="flex w-full flex-col gap-2 pt-1">
         <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center">
          <input
            type="text"
            value={comment}
            maxLength={300}
            autoFocus
            onChange={(e) => setComment(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void submit();
              if (e.key === "Escape") setDraft(null);
            }}
            placeholder={t.placeholder}
            className="min-w-0 flex-1 rounded-lg border border-white/[0.15] bg-black/30 px-3 py-2 text-[13px] text-slate-100 outline-none placeholder:text-slate-400 focus:border-cyan-400/60"
          />
          <div className="flex shrink-0 gap-2">
            <button
              type="button"
              onClick={() => void submit()}
              disabled={saving}
              className="rounded-lg bg-gradient-to-r from-cyan-600 to-blue-600 px-4 py-2 text-[13px] font-semibold text-white transition hover:brightness-110 disabled:opacity-50"
            >
              {t.send}
            </button>
            <button
              type="button"
              onClick={() => setDraft(null)}
              className="rounded-lg px-3 py-2 text-[13px] text-slate-300 transition hover:text-white"
            >
              {t.skip}
            </button>
          </div>
         </div>
         {comment.trim() ? <FeedbackContactFields language={language} state={contact} /> : null}
        </div>
      ) : null}

      {commentSent ? (
        <span className="w-full pt-0.5 text-[12px] text-slate-300">
          {replyPromised ? t.thanksReply : t.thanksLow}
        </span>
      ) : null}
    </div>
  );
}
