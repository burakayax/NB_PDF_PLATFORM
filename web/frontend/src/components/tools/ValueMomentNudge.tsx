import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { X, Zap } from "lucide-react";
import type { Language } from "../../i18n/landing";
import { trackFunnelEvent } from "../../lib/analytics";
import { useCurrentPlan } from "../../lib/currentPlan";
import { FILE_TAKEN_EVENT } from "../../lib/fileTaken";
import { fillPlanTokens } from "../../lib/planCopy";

/**
 * ÜYELİK DAVETİ — misafir bir işi bitirip dosyasını aldıktan sonra çıkan küçük kutu.
 *
 * Kutu, o araçla ilgili SOMUT bir sebep söyler (ör. birleştirmede dosya sayısı, imzada kayıtlı imza).
 *
 * ⚠ VAAT = GERÇEK. Metinlerdeki sayılar plan tablolarından okunur (`fillPlanTokens`), araç adları
 * `__tests__/signupPromise.test.ts` ile ücretsiz planın araç listesine karşı doğrulanır.
 *
 * Yalnızca MİSAFİRE çıkar. Sayfanın içinde belirir (pencere ya da perde yok), indirme düğmesinin
 * altında yumuşakça açılır; yalnız dosya indirildiğinde/paylaşıldığında (`FILE_TAKEN_EVENT`) görünür.
 * Kapatılınca 24 saat çıkmaz (localStorage).
 *
 * `source` → hangi araçtan dönüştüğünü ayırmak için (ör. "crop_success").
 */
const SNOOZE_KEY = "nb_value_nudge_snooze_until";
const SNOOZE_MS = 24 * 60 * 60 * 1000;
/** İndirme olduktan sonra kartın belirmesi için kısa bir nefes payı. */
const AFTER_DOWNLOAD_DELAY_MS = 900;
/** Deney etiketi: ölçüm olaylarına `variant` olarak eklenir (kişisel veri yok). */
export const NUDGE_VARIANT = "after_download_contextual";
function isSnoozed(): boolean {
  try {
    const v = parseInt(localStorage.getItem(SNOOZE_KEY) || "0", 10);
    return Number.isFinite(v) && Date.now() < v;
  } catch {
    return false;
  }
}

/**
 * Yeni üyeye tanımlanan hoş geldin yapay zekâ işlemi sayısı (GÖSTERİM). Sunucudaki gerçek değer
 * `AI_TRIAL_CREDITS` ortam değişkenidir (varsayılan 3); değiştirirsen burayı da güncelle.
 */
export const AI_WELCOME_CREDITS_DISPLAY = 3;

type Offer = {
  /** Metnin dayandığı ücretsiz plan araçları (test doğrular). */
  features: string[];
  tr: [title: string, body: string];
  en: [title: string, body: string];
};

/** Araca göre davet metni. `{daily.FREE}` gibi yer tutucular gösterilirken plan tablosundan dolar. */
export const SIGNUP_OFFERS = {
  merge: {
    features: ["merge", "compress", "pdf-to-word"],
    tr: ["Daha çok dosya birleştir", "Ücretsiz hesapla tek seferde {merge.FREE} dosya (üyeliksiz {merge.GUEST}). Sonra küçült ya da Word'e çevir: günde {daily.FREE} işlem."],
    en: ["Merge more files at once", "A free account merges {merge.FREE} files at once ({merge.GUEST} without one). Then compress or convert to Word: {daily.FREE} operations a day."],
  },
  imageToPdf: {
    features: ["image-to-pdf", "compress"],
    tr: ["Daha çok görseli tek PDF yap", "Ücretsiz hesapla tek PDF'e {img.FREE} görsel (üyeliksiz {img.GUEST}). PDF büyük çıkarsa sıkıştır: günde {daily.FREE} işlem."],
    en: ["Put more images in one PDF", "A free account fits {img.FREE} images in one PDF ({img.GUEST} without one). Too large? Compress it: {daily.FREE} operations a day."],
  },
  sign: {
    features: ["imza-iste"],
    tr: ["İmzanı bir daha çizme", "Ücretsiz hesapla imzanı bu cihaza kaydedip sonraki belgelerde tek dokunuşla eklersin. Başkasından imza da isteyebilirsin."],
    en: ["Never redraw your signature", "A free account saves your signature on this device so you can add it in one tap. You can also request signatures from others."],
  },
  compress: {
    features: ["compress", "pdf-to-word", "pdf-to-image"],
    tr: ["Sıkıştırmaya devam et", "Ücretsiz hesapla günde {daily.FREE} işlem: sıkıştır, PDF'i Word'e ya da JPG'ye çevir."],
    en: ["Keep compressing", "A free account gives you {daily.FREE} operations a day: compress, or convert PDF to Word or JPG."],
  },
  image: {
    features: ["image-to-pdf"],
    tr: ["Görsellerinden PDF mi lazım?", "Ücretsiz hesapla tek PDF'e {img.FREE} görsel koyar, taranmış sayfaları içinde arama yapılabilir hâle getirirsin."],
    en: ["Need a PDF from your images?", "A free account puts {img.FREE} images in one PDF and makes scanned pages searchable."],
  },
  pdf: {
    features: ["pdf-to-word", "pdf-to-image", "compress"],
    tr: ["Sırada çevirmek ya da küçültmek mi var?", "Ücretsiz hesapla günde {daily.FREE} işlem: PDF'i Word'e ya da JPG'ye çevir, sıkıştır."],
    en: ["Need to convert or shrink it next?", "A free account gives you {daily.FREE} operations a day: convert PDF to Word or JPG, or compress it."],
  },
} satisfies Record<string, Offer>;

export function offerFor(source: string): keyof typeof SIGNUP_OFFERS {
  const key = source.replace(/_success$/, "");
  if (key === "merge") return "merge";
  if (key === "image_to_pdf") return "imageToPdf";
  if (key === "sign") return "sign";
  if (key === "compress") return "compress";
  if (["image_compress", "resize", "photo", "application_photo", "snip"].includes(key)) return "image";
  return "pdf";
}

type Props = {
  language: Language;
  source?: string;
  /** Dosya, bu kart çizilmeden önce zaten indirildiyse. */
  fileTaken?: boolean;
};

export function ValueMomentNudge({ language, source = "value_nudge", fileTaken = false }: Props) {
  const tr = language === "tr";
  const planState = useCurrentPlan();
  const reduceMotion = useReducedMotion();
  const variant = NUDGE_VARIANT;
  const [hidden, setHidden] = useState(() => isSnoozed());

  // Yalnızca MİSAFİR görür. Giriş yapmış kullanıcıda `plan` doludur (ücretsizde
  // "FREE"); ona "ücretsiz hesap aç" demek yanlış ve rahatsız edici olur.
  const misafir = planState.plan === null && !planState.teamMember;
  const gosterilir = misafir && !hidden;

  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!gosterilir) return;
    let timer: number | null = null;
    const onTaken = () => {
      timer = window.setTimeout(() => setVisible(true), AFTER_DOWNLOAD_DELAY_MS);
    };
    window.addEventListener(FILE_TAKEN_EVENT, onTaken);
    if (fileTaken) onTaken();
    return () => {
      if (timer) window.clearTimeout(timer);
      window.removeEventListener(FILE_TAKEN_EVENT, onTaken);
    };
  }, [gosterilir, fileTaken]);

  const dismiss = () => {
    trackFunnelEvent("sign_up_cta_dismissed", { source, variant });
    try {
      localStorage.setItem(SNOOZE_KEY, String(Date.now() + SNOOZE_MS));
    } catch {
      /* private mode */
    }
    setHidden(true);
    setVisible(false);
  };

  /**
   * GÖSTERİM ÖLÇÜMÜ.
   *
   * Kart yalnızca TIKLAMAYI bildiriyordu. Tıklama tek başına işe yaramaz: kaç
   * kişiye gösterildiği bilinmeden "kimse görmüyor" ile "herkes görüyor ama
   * ilgilenmiyor" ayırt edilemez — ve bu ikisinin çözümü birbirinin zıddıdır
   * (biri gösterim mantığını, diğeri teklifin kendisini düzeltmeyi gerektirir).
   * Gösterim bir kez bildirilir; her yeniden çizimde değil. Kart GERÇEKTEN
   * ekrana geldiğinde (visible) sayılır — mount anında değil.
   */
  const bildirildiRef = useRef(false);
  useEffect(() => {
    // `gosterilir` şart: oturum bilgisi geç yüklenen (zaten üye) kullanıcıda kart çizilmez; çizilmeyen kart
    // "gösterildi" diye sayılmamalı (yönetim ekranında üye kişiye "üye olma ekranı gösterildi" yazıyordu).
    if (!visible || !gosterilir || bildirildiRef.current) return;
    bildirildiRef.current = true;
    trackFunnelEvent("sign_up_cta_shown", { source, variant });
  }, [visible, gosterilir, source, variant]);

  if (!gosterilir || !visible) return null;

  const onRegister = () => trackFunnelEvent("sign_up_cta_click", { source, variant });

  const [title, body] = SIGNUP_OFFERS[offerFor(source)][tr ? "tr" : "en"];
  return (
    // Yükseklik sıfırdan açılır: kutu bir anda belirip altındakileri sıçratmasın.
    <motion.div
      initial={reduceMotion ? false : { height: 0, opacity: 0 }}
      animate={{ height: "auto", opacity: 1 }}
      transition={{ duration: 0.45, ease: "easeOut" }}
      className="overflow-hidden"
    >
      <div
        role="region"
        aria-label={tr ? "Ücretsiz hesap daveti" : "Free account invite"}
        className="relative mx-auto mt-5 w-full max-w-md rounded-2xl border border-indigo-400/30 bg-[#0f172a] p-4 text-left"
      >
        <button
          type="button"
          onClick={dismiss}
          aria-label={tr ? "Kapat" : "Dismiss"}
          className="absolute right-1.5 top-1.5 rounded-lg p-2 text-slate-400 transition hover:bg-white/[0.06] hover:text-slate-200"
        >
          <X className="h-4 w-4" />
        </button>
        <p className="pr-8 text-[15px] font-bold leading-snug text-white">{title}</p>
        <p className="mt-1.5 text-[13px] leading-relaxed text-slate-300">{fillPlanTokens(body, language)}</p>
        <a
          href="/register"
          onClick={onRegister}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-fuchsia-600 px-5 py-3 text-[14px] font-bold text-white transition hover:from-indigo-500 hover:to-fuchsia-500"
        >
          <Zap className="h-4 w-4" aria-hidden />
          {tr ? "Ücretsiz hesap aç" : "Create free account"}
        </a>
        <p className="mt-2 text-center text-[12px] text-slate-400">
          {tr
            ? `Kart gerekmez · ${AI_WELCOME_CREDITS_DISPLAY} yapay zekâ işlemi hediye`
            : `No card needed · ${AI_WELCOME_CREDITS_DISPLAY} free AI operations`}
        </p>
      </div>
    </motion.div>
  );
}
