import { getSaasApiBase } from "./saasBase";

export type AiQuota = {
  used: number;
  limit: number | null; // null = sınırsız (admin)
  remaining: number | null;
  /** Yalnızca plandan gelen AYLIK hakkın kalanı (kredi hariç); admin → null. */
  monthlyRemaining?: number | null;
  bonus?: number; // satın alınan kredi (kalıcı; ağır araçlar yalnız bunu kullanır)
  /** Yalnız demo hesabında: detaylı sözleşme denetimi için ayrılan kalan hak. */
  demo?: { deepRemaining: number };
  unlimited: boolean;
  resetAt: string;
  /** Bu ay araç bazında istek sayıları: { summarize: 5, chat: 3, ... } */
  byOp?: Record<string, number>;
  /** İlk 7 gün sınırı sürüyorsa: açılacağı an ve şu an kilitli duran aylık hak. */
  hold?: { openUnits: number; lockedUnits: number; unlocksAt: string } | null;
  /** Sözleşme Denetçisi bu kullanıcıya açık mı? (kapalıyken yalnızca admin) */
  contractReviewOpen?: boolean;
  /** Kapalı araçların kimlikleri ve admin'in yazdığı notlar. */
  closedTools?: string[];
  closedNotes?: Record<string, string>;
};

/** `chargeCurrency`: sunucunun bu kullanıcıdan HANGİ para biriminde tahsil edeceği (fatura ülkesine göre); ekran bunu göstermeli. */
export type TopupPack = { id: string; credits: number; priceUSD: number; priceTRY: number; popular?: boolean; chargeCurrency?: "TRY" | "USD" };

/** Ek AI kredisi paketleri. */
export async function fetchTopupPacks(token: string | null): Promise<TopupPack[]> {
  try {
    const res = await fetch(`${getSaasApiBase()}/api/ai/topup/packs`, { headers: authHeaders(token), credentials: "include" });
    if (!res.ok) return [];
    const data = (await res.json()) as { packs?: TopupPack[] };
    return data.packs ?? [];
  } catch { return []; }
}

/** ADMIN: paket kadar kredi ver (manuel/test). Ödeme açılınca callback grantAiCredits çağıracak. */
export async function topupGrant(packId: string, token: string | null): Promise<{ quota?: AiQuota }> {
  return postAi<{ quota?: AiQuota }>("topup/grant", { packId }, token);
}
export type AiError = Error & { status?: number; code?: string; quota?: AiQuota };
export type ChatTurn = { role: "user" | "assistant"; content: string };

function authHeaders(token: string | null): Record<string, string> {
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function handle<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const err = new Error(
      (data?.message as string) || "Yapay zekâ isteği başarısız.",
    ) as AiError;
    err.status = res.status;
    err.code = data?.error as string | undefined;
    if (data?.quota) err.quota = data.quota as AiQuota;
    throw err;
  }
  return data as T;
}

async function postAi<T>(path: string, body: unknown, token: string | null): Promise<T> {
  const res = await fetch(`${getSaasApiBase()}/api/ai/${path}`, {
    method: "POST",
    headers: authHeaders(token),
    credentials: "include",
    body: JSON.stringify(body),
  });
  return handle<T>(res);
}

/** Bu ayki AI kotası (kalan hak göstergesi). */
/** Kapalı AI araçları için admin notları (giriş gerekmez). Hata → boş. */
export async function fetchAiToolNotes(): Promise<Record<string, string>> {
  try {
    const res = await fetch(`${getSaasApiBase()}/api/ai/tool-status`, { credentials: "include" });
    if (!res.ok) return {};
    const data = (await res.json()) as { notes?: Record<string, string> };
    return data.notes ?? {};
  } catch {
    return {};
  }
}

export async function fetchAiQuota(token: string | null): Promise<AiQuota | null> {
  try {
    const res = await fetch(`${getSaasApiBase()}/api/ai/quota`, {
      headers: authHeaders(token),
      credentials: "include",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { quota?: AiQuota; contractReviewOpen?: boolean; closedTools?: string[]; closedNotes?: Record<string, string> };
    return data.quota
      ? { ...data.quota, contractReviewOpen: data.contractReviewOpen, closedTools: data.closedTools, closedNotes: data.closedNotes }
      : null;
  } catch {
    return null;
  }
}

/** Yapay zekâ hakkı değiştiğinde üst çubuğun beklemeden yenilenmesi için. */
export const AI_QUOTA_CHANGED_EVENT = "nb:ai-quota-changed";

/** İlk 7 gün sınırını kaldırır; o paket ödemesinin 7 günlük iade garantisi sona erer. */
export async function unlockAiRefundHold(token: string | null): Promise<AiQuota> {
  const res = await fetch(`${getSaasApiBase()}/api/ai/refund-hold/unlock`, {
    method: "POST",
    headers: { ...authHeaders(token), "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ accept: true }),
  });
  const data = (await res.json().catch(() => ({}))) as { quota?: AiQuota; message?: string; error?: string };
  if (!res.ok || !data.quota) throw new Error(data.message ?? data.error ?? "İşlem tamamlanamadı.");
  window.dispatchEvent(new Event(AI_QUOTA_CHANGED_EVENT));
  return data.quota;
}

/** PDF metnini özetler (Pro/Business/Admin). */
export async function aiSummarize(
  text: string,
  lang: "tr" | "en",
  token: string | null,
  /** Gönderilen belgenin sayfa sayısı (sunucu plan sayfa sınırını hak düşmeden önce denetler). */
  pageCount?: number,
): Promise<{ summary: string; quota?: AiQuota }> {
  const d = await postAi<{ summary?: string; quota?: AiQuota }>("summarize", { text, lang, pageCount }, token);
  return { summary: d.summary ?? "", quota: d.quota };
}

/** Yapılandırılmış veri çıkarma sonucu (backend ExtractedData ile aynı). */
export type ExtractedData = {
  docType: string;
  fields: Array<{ label: string; value: string }>;
  tables: Array<{ title?: string; columns: string[]; rows: string[][] }>;
  note?: string;
};

/** PDF'ten yapılandırılmış veri çıkarır (fatura/ihale/tablo → alanlar + kalemler). */
export async function aiExtract(
  text: string,
  lang: "tr" | "en",
  token: string | null,
  pageCount?: number,
): Promise<{ data: ExtractedData; quota?: AiQuota }> {
  const d = await postAi<{ data?: ExtractedData; quota?: AiQuota }>("extract", { text, lang, pageCount }, token);
  return {
    data: d.data ?? { docType: "", fields: [], tables: [] },
    quota: d.quota,
  };
}

/** Desteklenen çeviri hedef dilleri (kod → TR/EN görünen ad). */
export const TRANSLATE_TARGETS: Array<{ code: string; tr: string; en: string }> = [
  { code: "en", tr: "İngilizce", en: "English" },
  { code: "tr", tr: "Türkçe", en: "Turkish" },
  { code: "de", tr: "Almanca", en: "German" },
  { code: "fr", tr: "Fransızca", en: "French" },
  { code: "es", tr: "İspanyolca", en: "Spanish" },
  { code: "it", tr: "İtalyanca", en: "Italian" },
  { code: "pt", tr: "Portekizce", en: "Portuguese" },
  { code: "ru", tr: "Rusça", en: "Russian" },
  { code: "ar", tr: "Arapça", en: "Arabic" },
  { code: "zh", tr: "Çince", en: "Chinese" },
  { code: "ja", tr: "Japonca", en: "Japanese" },
  { code: "nl", tr: "Felemenkçe", en: "Dutch" },
];

/** PDF metnini hedef dile çevirir (yapı korunur). */
export async function aiTranslate(
  text: string,
  target: string,
  token: string | null,
  pageCount?: number,
): Promise<{ translation: string; quota?: AiQuota }> {
  const d = await postAi<{ translation?: string; quota?: AiQuota }>("translate", { text, target, pageCount }, token);
  return { translation: d.translation ?? "", quota: d.quota };
}

/** Konum-koruyan çeviri: PDF metin parçalarını (öğe metinleri) sırayla çevirir;
 * dönen dizi girdiyle AYNI uzunlukta olur → çağıran taraf her çeviriyi orijinal
 * konuma yerleştirir. */
export async function aiTranslateSegments(
  segments: string[],
  target: string,
  token: string | null,
  pageCount?: number,
): Promise<{ translations: string[]; quota?: AiQuota }> {
  const d = await postAi<{ translations?: string[]; quota?: AiQuota }>("translate-segments", { segments, target, pageCount }, token);
  const translations = Array.isArray(d.translations) ? d.translations.map((s) => String(s ?? "")) : segments;
  return { translations, quota: d.quota };
}

/** Hassas veri tespiti öğesi. */
export type SensitiveItem = { type: string; value: string };

/** Belgedeki hassas verileri (isim/adres vb.) yapay zekâ ile tespit eder. */
export async function aiDetectSensitive(
  text: string,
  lang: "tr" | "en",
  token: string | null,
  /** Belgenin parmak izi: bu aramanın hakkı, aynı belgenin bir kez gizlenmesini de kapsar. */
  docSha256?: string,
  pageCount?: number,
): Promise<{ items: SensitiveItem[]; quota?: AiQuota }> {
  const d = await postAi<{ items?: SensitiveItem[]; quota?: AiQuota }>("detect-sensitive", { text, lang, docSha256, pageCount }, token);
  return { items: Array.isArray(d.items) ? d.items : [], quota: d.quota };
}

/** İki belge karşılaştırma sonucu. */
export type CompareResult = {
  summary: string;
  changes: Array<{ type: "added" | "removed" | "changed"; title: string; detail: string }>;
};

/** İki PDF'i karşılaştırır (farkları çıkarır). */
export async function aiCompare(
  textA: string,
  textB: string,
  lang: "tr" | "en",
  token: string | null,
  pages?: { a?: number; b?: number },
): Promise<{ result: CompareResult; quota?: AiQuota }> {
  const d = await postAi<{ result?: CompareResult; quota?: AiQuota }>("compare", { textA, textB, lang, pageCountA: pages?.a, pageCountB: pages?.b }, token);
  return { result: d.result ?? { summary: "", changes: [] }, quota: d.quota };
}

/** Belge bağlamında soru yanıtlar. */
export async function aiChat(
  text: string,
  question: string,
  history: ChatTurn[],
  lang: "tr" | "en",
  token: string | null,
  pageCount?: number,
): Promise<{ answer: string; quota?: AiQuota }> {
  const d = await postAi<{ answer?: string; quota?: AiQuota }>(
    "chat",
    { text, question, history, lang, pageCount },
    token,
  );
  return { answer: d.answer ?? "", quota: d.quota };
}

/** Soru / test oluşturucu sonucu (backend quiz.service ile aynı). */
/** Matematik soruları için fonksiyon grafiği tarifi (çizimi istemci yapar). */
export type QuizGraph = { fns: string[]; xmin: number; xmax: number; ymin: number; ymax: number };
export type QuizQuestion =
  | { type: "mcq"; q: string; options: string[]; answer: number; explanation: string; evidence: string; graph?: QuizGraph }
  | { type: "tf"; q: string; answer: boolean; explanation: string; evidence: string; graph?: QuizGraph }
  | { type: "open"; q: string; answer: string; explanation: string; evidence: string; graph?: QuizGraph }
  | { type: "fill"; q: string; answer: string; explanation: string; evidence: string; graph?: QuizGraph };
export type QuizData = { questions: QuizQuestion[]; requested: number; dropped: number };
export type QuizType = "mcq" | "tf" | "open" | "fill";
export type QuizLevel = "easy" | "medium" | "hard";

/** Belge metninden çoktan seçmeli / doğru-yanlış soru üretir (her soru belgeden alıntıyla doğrulanır). */
export async function aiQuiz(
  text: string,
  opts: { count: number; types: QuizType[]; level: QuizLevel },
  lang: "tr" | "en",
  token: string | null,
  pageCount?: number,
): Promise<{ quiz: QuizData; quota?: AiQuota }> {
  const d = await postAi<{ quiz?: QuizData; quota?: AiQuota }>("quiz", { text, lang, ...opts, pageCount }, token);
  return { quiz: d.quiz ?? { questions: [], requested: opts.count, dropped: 0 }, quota: d.quota };
}
