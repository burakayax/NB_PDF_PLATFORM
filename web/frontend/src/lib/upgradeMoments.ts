/**
 * YÜKSELTME ANLARI — kullanıcının işine yarayan TEK cümle + bir düğme.
 *
 * İLKE: engelleme yok, korkutma yok, geri sayım yok. Her cümle plan verisinden (planTiers.ts / planCopy.ts: kod
 * kataloğu + panel geçersiz kılması) üretilir; paket adı, sayı ve araç listesi elle yazılmaz. Aynı ekranda en çok
 * BİR yükseltme cümlesi gösterilir (çağıran sorumludur).
 *
 * Anlar: (2) dosya boyutu aşımı — uploadLimits.ts → higherSizeText; (3) kilitli araç; (4) günlük hak bitti;
 * (5) toplu araçta ikinci dosya — ProBatchNotice.tsx; (6) Plus'ta aylık hakkın %80'i.
 */
import { MONTHLY_TRIAL_TOOLS_LIVE, PLAN_OPS, TIER_ORDER, type CataloguePlanId, type TierId } from "./planTiers";
import { UNLIMITED_OPS_THRESHOLD, fillPlanTokens, firstNoDailyCapPlan, inPlan, planName } from "./planCopy";

type Lang = "tr" | "en";
const PAID: readonly CataloguePlanId[] = ["STARTER", "PLUS", "PRO", "BUSINESS"];

/** Aylık hakkın bu oranına gelince (yalnız Plus'ta) bir sonraki pakete geçiş cümlesi çıkar. */
export const NEAR_LIMIT_RATIO = 0.8;

/** Aracı içeren en düşük ücretli paket (plan listesi canlı olarak verilir: panel "Araç erişimi" dahil). */
export function lowestPlanWithTool(
  plans: ReadonlyArray<{ name: unknown; allowedFeatures?: readonly string[] }> | null | undefined,
  toolId: string,
): CataloguePlanId | null {
  if (!plans) return null;
  for (const id of PAID) {
    const p = plans.find((x) => String(x.name) === id);
    if (p?.allowedFeatures?.includes(toolId)) return id;
  }
  return null;
}

/** Bir paketin günlük sunucu hakkı yok mu (sınırsız) ya da mevcut kademeden fazla mı? */
function dailyOf(id: CataloguePlanId): number {
  const d = PLAN_OPS[id].daily;
  return d === null || d >= UNLIMITED_OPS_THRESHOLD ? Number.POSITIVE_INFINITY : d;
}

/**
 * Günlük hak bitince önerilecek İLK paket: kullanıcının kademesinin hemen üstündeki, günlük hakkı daha yüksek paket.
 * Ücretsiz/misafir için Başlangıç (en ucuz adım), Başlangıç için günlük sınırı olmayan paket. Yoksa null.
 */
export function dailyLimitNextPlan(tier: TierId): CataloguePlanId | null {
  const from = TIER_ORDER.indexOf(tier);
  const current = tier === "GUEST" || tier === "FREE" ? dailyOf("FREE") : dailyOf(tier as CataloguePlanId);
  for (const id of PAID) {
    if (TIER_ORDER.indexOf(id) <= from) continue;
    if (dailyOf(id) > current) return id;
  }
  return null;
}

export function dailyLimitSentence(o: { tier: TierId; language: Lang; priceText?: string | null }): string | null {
  const next = dailyLimitNextPlan(o.tier);
  if (!next) return null;
  const tr = o.language === "tr";
  const price = o.priceText ? ` (${o.priceText}${tr ? "/ay" : "/mo"})` : "";
  const ops = PLAN_OPS[next];
  const noCap = ops.daily === null || ops.daily >= UNLIMITED_OPS_THRESHOLD;
  if (tr) {
    return noCap
      ? `${inPlan(next, "tr")} günlük sınır yok${price}: ayda ${fillPlanTokens(`{monthly.${next}}`, "tr")} işlem.`
      : `${inPlan(next, "tr")} günde ${fillPlanTokens(`{daily.${next}}`, "tr")} işlem, ayda ${fillPlanTokens(`{monthly.${next}}`, "tr")}${price}.`;
  }
  return noCap
    ? `${planName(next, "en")} has no daily cap${price}: ${fillPlanTokens(`{monthly.${next}}`, "en")} operations a month.`
    : `${planName(next, "en")} gives ${fillPlanTokens(`{daily.${next}}`, "en")} operations a day, ${fillPlanTokens(`{monthly.${next}}`, "en")} a month${price}.`;
}

/** Kilitli araç: "Bu araç Başlangıç'ta (₺129/ay). Bu ay 1 kez deneyebilirsin." */
export function lockedToolSentence(o: { toolId: string; plan: CataloguePlanId | null; language: Lang; priceText?: string | null }): string | null {
  if (!o.plan) return null;
  const tr = o.language === "tr";
  const price = o.priceText ? ` (${o.priceText}${tr ? "/ay" : "/mo"})` : "";
  const trial = MONTHLY_TRIAL_TOOLS_LIVE.includes(o.toolId);
  if (tr) return `Bu araç ${inPlan(o.plan, "tr")}${price}.${trial ? " Bu ay 1 kez deneyebilirsin." : ""}`;
  return `This tool is ${inPlan(o.plan, "en")}${price}.${trial ? " You can try it once this month." : ""}`;
}

/** Plus'ta aylık hakkın %80'inde: "Bu ay 480/600 işlem kullandın. Pro'da ayda 1.000 işlem." */
export function nearMonthlyLimitSentence(o: { tier: TierId; used: number; limit: number; language: Lang }): string | null {
  if (o.tier !== "PLUS" || !(o.limit > 0) || o.used / o.limit < NEAR_LIMIT_RATIO || o.used >= o.limit) return null;
  const idx = PAID.indexOf("PLUS");
  const next = PAID.slice(idx + 1).find((id) => PLAN_OPS[id].monthly > PLAN_OPS.PLUS.monthly && id !== "BUSINESS");
  if (!next) return null;
  const tr = o.language === "tr";
  const monthly = fillPlanTokens(`{monthly.${next}}`, o.language);
  return tr
    ? `Bu ay ${o.used}/${o.limit} işlem kullandın. ${inPlan(next, "tr")} ayda ${monthly} işlem.`
    : `You have used ${o.used}/${o.limit} operations this month. ${planName(next, "en")} gives ${monthly} a month.`;
}

export { firstNoDailyCapPlan };
