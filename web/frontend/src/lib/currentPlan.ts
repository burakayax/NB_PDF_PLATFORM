import { useSyncExternalStore } from "react";
import { DEVICE_BATCH_LIMITS, getTierVersion, subscribeTiers, tierOf, type TierId } from "./planTiers";

/**
 * OTURUMDAKİ KULLANICININ PLANI — uygulama genelinde tek kaynak.
 *
 * Neden ayrı bir modül? Sonuç ekranındaki üyelik daveti (ValueMomentNudge) hem
 * misafir araç sayfalarında hem panel içindeki araçlarda görünüyor; bu araçların
 * çoğu kimlik bilgisini prop olarak almıyor. Plan burada tutulunca her render
 * yerinde tek satırla doğru karar verilir — ücretli aboneye "ücretsiz yaptın"
 * daveti ASLA çıkmaz.
 */

type PlanState = { plan: string | null; teamMember: boolean; /** CV Geçişi bitiş zamanı (ISO) */ cvPassUntil: string | null; /** Yönetici ya da demo: paket kilidi uygulanmaz (demoyu demo ayarı belirler). */ gateExempt?: boolean; /** Yönetici: bakım/yalnız-yönetici kapatmaları da uygulanmaz. */ isAdmin?: boolean };

let state: PlanState = { plan: null, teamMember: false, cvPassUntil: null, gateExempt: false };
const listeners = new Set<() => void>();

export function setCurrentPlan(plan: string | null | undefined, teamMember = false, cvPassUntil: string | null = null, gateExempt = false, isAdmin = false): void {
  const next: PlanState = { plan: plan ?? null, teamMember, cvPassUntil, gateExempt, isAdmin };
  if (next.plan === state.plan && next.teamMember === state.teamMember && next.cvPassUntil === state.cvPassUntil && next.gateExempt === state.gateExempt && next.isAdmin === state.isAdmin) return;
  state = next;
  for (const l of listeners) l();
}

export function getCurrentPlan(): PlanState {
  return state;
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

const SERVER_STATE: PlanState = { plan: null, teamMember: false, cvPassUntil: null, gateExempt: false };

export function useCurrentPlan(): PlanState {
  // Plan merdiveni tabloları sunucudan geç gelebilir (panel geçersiz kılma): gelince bu hook'u kullanan ekranlar yenilenir.
  useSyncExternalStore(subscribeTiers, getTierVersion, () => 0);
  return useSyncExternalStore(subscribe, getCurrentPlan, () => SERVER_STATE);
}

/** Ücretli erişimi olan kullanıcı mı? (FREE ve misafir → false) */
export function isPaidPlan(s: PlanState = state): boolean {
  if (s.teamMember) return true;
  const p = (s.plan ?? "").toUpperCase();
  return p !== "" && p !== "FREE";
}

/**
 * Plan kademesi (misafir…işletme). Yönetici İşletme sayılır, ekip üyesi İşletme'dir.
 * Plan merdiveni sınırlarının (planTiers.ts) hepsi bu kademeden okunur.
 */
export function currentTier(s: PlanState = state): TierId {
  if (s.isAdmin) return "BUSINESS";
  return tierOf(s.plan, s.teamMember);
}

export function useCurrentTier(): TierId {
  return currentTier(useCurrentPlan());
}

/** Cihaz araçlarında tek seferde işlenecek dosya sayısı (ücretsiz/Başlangıç 1, Plus 5, Pro 25, İşletme 50). */
export function deviceBatchCap(s: PlanState = state): number {
  return DEVICE_BATCH_LIMITS[currentTier(s)];
}

/** Toplu işlem (birden çok dosyayı tek seferde): Plus ve üstü. */
export function canBatchProcess(s: PlanState = state): boolean {
  return deviceBatchCap(s) > 1;
}

/** CV Geçişi hâlâ geçerli mi? (süre dolduysa false — şablonlar yeniden kilitlenir) */
export function hasCvPass(s: PlanState = state, now: number = Date.now()): boolean {
  if (!s.cvPassUntil) return false;
  const t = Date.parse(s.cvPassUntil);
  return Number.isFinite(t) && t > now;
}

/** Tüm CV şablonlarına erişim: ücretli plan VEYA geçerli CV Geçişi. */
export function hasFullCvAccess(s: PlanState = state, now: number = Date.now()): boolean {
  return isPaidPlan(s) || hasCvPass(s, now);
}
