/**
 * FİYAT SAYFASINDA SEÇİLEN PAKETİ ÜYELİKTEN SONRA HATIRLA.
 *
 * Misafir fiyat sayfasında bir pakete basar → kayıt/giriş açılır → hesap açılınca KULLANICI O PAKETİN ÖDEME ADIMINA
 * döner (baştan paket aramaz). Seçim tarayıcıda 24 saat tutulur (kayıtta e-posta doğrulaması yeni sekmede olabilir,
 * bu yüzden oturum belleği değil kalıcı depo). Yalnız paket kimliği saklanır; kişisel veri yok.
 */
export type PendingPlanId = "STARTER" | "PLUS" | "PRO" | "BUSINESS";
const KEY = "nb_pending_plan";
const TTL_MS = 24 * 60 * 60 * 1000;
const VALID: readonly string[] = ["STARTER", "PLUS", "PRO", "BUSINESS"];

export function rememberPendingPlan(planId: string, now: number = Date.now()): void {
  if (!VALID.includes(planId)) return;
  try {
    localStorage.setItem(KEY, JSON.stringify({ planId, at: now }));
  } catch {
    /* depo kapalıysa sessizce geç */
  }
}

/** Kayıtlı seçimi okur ve SİLER (bir kez kullanılır). Süresi dolmuş/bozuk kayıt null döner. */
export function consumePendingPlan(now: number = Date.now()): PendingPlanId | null {
  try {
    const raw = localStorage.getItem(KEY);
    localStorage.removeItem(KEY);
    // Eski sürümün oturum belleğindeki kaydı da temizlenir.
    sessionStorage.removeItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { planId?: unknown; at?: unknown };
    if (typeof v.planId !== "string" || !VALID.includes(v.planId)) return null;
    if (typeof v.at !== "number" || now - v.at > TTL_MS || now < v.at - 60_000) return null;
    return v.planId as PendingPlanId;
  } catch {
    return null;
  }
}
