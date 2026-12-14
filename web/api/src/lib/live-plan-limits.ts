/**
 * ÇALIŞMA ANINDAKİ PLAN SAYILARI (e-posta ve sunucu metinleri için).
 *
 * E-postalarda plan sayısı elle yazılmaz: metin `{daily.STARTER}` gibi yer tutucular taşır ve GÖNDERİLİRKEN bu dosyadaki
 * çözümlenmiş değerlerle (kod kataloğu + panel geçersiz kılması) doldurulur. Ön yüzdeki `planCopy.ts` ile AYNI sözdizimi.
 *
 * `livePlanLimits()` eşzamanlıdır: sunucu açılışında, her e-posta gönderiminden önce (`refreshLivePlanLimits`) ve
 * 5 dakikada bir tazelenir; okunamazsa kod varsayılanı kalır.
 */
import { AI_MONTHLY_CREDITS, BUSINESS_TEAM, PLAN_LIMITS, SIGNATURE_MONTHLY_QUOTA, UNLIMITED_MONTHLY_OPS, type CataloguePlanId } from "./plan-catalogue.js";
import { getPlanLimitsPublic, type PublicPlanLimit } from "./packages-config.service.js";

export type LivePlanLimits = Record<CataloguePlanId, PublicPlanLimit>;

function defaults(): LivePlanLimits {
  const out = {} as LivePlanLimits;
  for (const id of ["FREE", "STARTER", "PLUS", "PRO", "BUSINESS"] as const) {
    out[id] = {
      fileSizeLimitMB: PLAN_LIMITS[id].fileSizeLimitMB,
      batchLimit: PLAN_LIMITS[id].batchLimit,
      dailyOperationLimit: PLAN_LIMITS[id].dailyOperationLimit,
      monthlyOperationLimit: PLAN_LIMITS[id].monthlyOperationLimit,
      aiMonthlyCredits: AI_MONTHLY_CREDITS[id],
      signatureRequests: id === "BUSINESS" ? BUSINESS_TEAM.signatureRequestsBase : (SIGNATURE_MONTHLY_QUOTA[id] ?? 0),
    };
  }
  return out;
}

let current: LivePlanLimits = defaults();

/** Kod kataloğundaki varsayılan değerler (panel geçersiz kılması OLMADAN). */
export function livePlanLimitsDefaults(): LivePlanLimits {
  return defaults();
}

export function livePlanLimits(): LivePlanLimits {
  return current;
}

export async function refreshLivePlanLimits(): Promise<LivePlanLimits> {
  try {
    current = await getPlanLimitsPublic();
  } catch {
    /* okunamazsa son bilinen değer kalır */
  }
  return current;
}

let timer: ReturnType<typeof setInterval> | null = null;
/** Sunucu açılışında bir kez çağrılır: ilk tazeleme + 5 dakikalık yenileme (testlerde çağrılmaz). */
export function startLivePlanLimitsRefresh(): void {
  if (timer) return;
  void refreshLivePlanLimits();
  timer = setInterval(() => void refreshLivePlanLimits(), 5 * 60 * 1000);
  timer.unref?.();
}

const nf = (n: number, lang: "tr" | "en") => n.toLocaleString(lang === "tr" ? "tr-TR" : "en-US");
const fmtMb = (mb: number) => (mb >= 1000 && mb % 1000 === 0 ? `${mb / 1000} GB` : `${mb} MB`);

/**
 * Metindeki `{anahtar.PLAN}` yer tutucularını doldurur. Anahtarlar: daily, monthly, ai, sig, file, batch;
 * ayrıca {team.seats} {team.maxSeats} {team.extraOps} {team.sigBase} {team.extraSig}. Bilinmeyene dokunulmaz.
 */
export function fillPlanTokens(text: string, lang: "tr" | "en", limits: LivePlanLimits = current): string {
  if (!text.includes("{")) return text;
  return text.replace(/\{([a-zA-Z]+)\.([A-Za-z]+)\}/g, (m, key: string, id: string) => {
    if (key === "team") {
      const t = BUSINESS_TEAM;
      const v: Record<string, number> = { seats: t.includedSeats, maxSeats: t.maxTotalSeats, extraOps: t.extraSeatMonthlyOps, sigBase: t.signatureRequestsBase, extraSig: t.extraSeatSignatureRequests };
      return id in v ? nf(v[id]!, lang) : m;
    }
    const row = limits[id as CataloguePlanId];
    if (!row) return m;
    switch (key) {
      case "daily": return row.dailyOperationLimit === null ? (lang === "tr" ? "sınırsız" : "unlimited") : nf(row.dailyOperationLimit, lang);
      case "monthly": return row.monthlyOperationLimit >= UNLIMITED_MONTHLY_OPS ? (lang === "tr" ? "sınırsız" : "unlimited") : nf(row.monthlyOperationLimit, lang);
      case "ai": return String(row.aiMonthlyCredits);
      case "sig": return String(row.signatureRequests);
      case "file": return fmtMb(row.fileSizeLimitMB);
      case "batch": return String(row.batchLimit);
      default: return m;
    }
  });
}

/** Cihazda işleme TEKNİK üst sınırı (MB): bellek koruması, plan sınırı DEĞİL (ön yüz planTiers.ts → DEVICE_PROCESSING_MAX_MB ile aynı). */
export { DEVICE_PROCESSING_MAX_MB } from "./plan-catalogue.js";
