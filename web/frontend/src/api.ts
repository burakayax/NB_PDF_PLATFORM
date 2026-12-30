import { addOutput } from "./lib/chain/store";
import { slugFromPath } from "./lib/chain/navigate";
import { envHttpUrlIsLoopback, isNonLocalDeployedHost } from "./lib/runtimeApiOrigin";
import type { SaaSGating } from "./lib/saasGating";
import { createPollGuard } from "./lib/pollGuard";
import { connectionLostMessage } from "./lib/userFacingErrors";

/**
 * Streaming PDF responses cannot embed JSON bodies, so the Python backend
 * relays the entitlement decision as a base64-encoded JSON header named
 * `X-SaaS-Gating`. We decode it here and hand the structured object back to
 * the caller. Non-200 responses omit the header.
 *
 * The legacy `X-NB-SaaS-Friction` / `X-NB-Processing-Tier` headers (daily-
 * limit system) are no longer parsed — the backend stopped emitting them
 * when tool gating moved to the credit-based engine.
 */
function parseSaasGatingFromResponse(response: Response): SaaSGating | null {
  const raw = response.headers.get("X-SaaS-Gating");
  if (!raw?.trim()) {
    return null;
  }
  try {
    const binary = atob(raw.trim());
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const text = new TextDecoder("utf-8").decode(bytes);
    return normaliseSaasGating(JSON.parse(text));
  } catch {
    return null;
  }
}

/** FastAPI PDF sunucusu (yerelde :8000); `VITE_PDF_PROXY_TARGET` ile uyumlu. */
function defaultPdfBackendOrigin(): string {
  const raw = import.meta.env.VITE_PDF_PROXY_TARGET || "http://127.0.0.1:8000";
  return raw.replace(/\/$/, "");
}

/**
 * Kimlik Express’i `:4000` ile verilen `VITE_API_BASE`; PDF `/api/pdf/…` için FastAPI gerekir.
 */
function looksLikeLocalSsaasApiUrl(trimmed: string): boolean {
  try {
    const withProto = trimmed.includes("://") ? trimmed : `http://${trimmed}`;
    const u = new URL(withProto);
    if (u.hostname !== "localhost" && u.hostname !== "127.0.0.1") {
      return false;
    }
    return u.port === "4000";
  } catch {
    return false;
  }
}

/**
 * PDF API kök adresi.
 * - `npm run dev`: boş string → istekler `/api/...` (Vite aynı origin + proxy → :8000). Tarayıcı doğrudan :8000’e gitmez, CORS gerekmez.
 * - `vite build` / önizleme: VITE_API_BASE (ör. tam URL) veya boş → göreli /api (aynı site / kendi domain’i).
 * - Üretimde derlemeye localhost gömülmüş olsa bile gerçek sitede açılınca göreli /api kullanılır.
 */
function getPdfApiBase(): string {
  if (import.meta.env.DEV) {
    return "";
  }
  // Yerel tarayıcı (dev veya herhangi bir portta `vite preview`) → göreli `/api`,
  // istek Vite preview proxy üzerinden FastAPI'ye gider; mutlak localhost:8000 ile CORS olmaz.
  if (typeof window !== "undefined") {
    const h = window.location.hostname;
    if (h === "localhost" || h === "127.0.0.1") {
      return "";
    }
  }
  const raw = import.meta.env.VITE_API_BASE;
  if (typeof raw === "string" && raw.trim() !== "") {
    const trimmed = raw.trim();
    if (isNonLocalDeployedHost() && envHttpUrlIsLoopback(trimmed)) {
      return "";
    }
    if (looksLikeLocalSsaasApiUrl(trimmed)) {
      const fb = defaultPdfBackendOrigin();
      console.warn(
        "[pdfApi] VITE_API_BASE kimlik API’sine (:4000) benziyor; PDF uçları FastAPI’de (:8000).",
        `"${trimmed.replace(/\/$/, "")}" → "${fb}"`,
      );
      return fb;
    }
    return trimmed.replace(/\/$/, "");
  }
  return "";
}

const API_BASE = getPdfApiBase();

/** Geliştirmede Vite proxy takılırsa aynı yolu doğrudan PDF API köküne denemek için (örn. 127.0.0.1:8000). */
function devPdfApiDirectOrigin(): string | null {
  if (!import.meta.env.DEV) {
    return null;
  }
  return defaultPdfBackendOrigin();
}

/** Ağ hatası (Failed to fetch) için anlaşılır mesaj üretir. */
/** PDF API (FastAPI) SaaS oturumu: plan/kota sunucuda doğrulanır. */
function saasAuthHeaders(accessToken: string | null | undefined): HeadersInit | undefined {
  if (!accessToken?.trim()) {
    return undefined;
  }
  return { Authorization: `Bearer ${accessToken.trim()}` };
}

function appendSaasAccessToken(formData: FormData, accessToken: string | null | undefined) {
  if (accessToken?.trim()) {
    formData.set("access_token", accessToken.trim());
  }
}

export type PdfFontKey = "sans" | "serif" | "mono" | "lato" | "montserrat" | "merriweather" | "oswald"
  | "carlito" | "caladea" | "lsans" | "lserif" | "lmono" | "gelasio"
  | "opensans" | "poppins" | "playfair" | "lora" | "ptserif" | "dancing" | "greatvibes" | "pacifico" | "anton";

export type PdfTextEdit = {
  /** Yeni eklenen yazı: sunucu altındaki içeriği silmez. */
  added?: boolean;
  page: number;
  bbox: [number, number, number, number];
  /** Yazılacak metin (html op'unda gerekmez — HTML stil taşır). */
  text?: string;
  /** Font boyutu (pt). html op'unda CSS içinde tanımlıdır. */
  size?: number;
  color?: string;
  font?: PdfFontKey;
  /** Kalın (sentetik: fill+stroke). */
  bold?: boolean;
  /** İtalik (sentetik: yatay shear). */
  italic?: boolean;
  /** Altı çizili. */
  underline?: boolean;
  /** Üstü çizili. */
  strike?: boolean;
  /** Hizalama (orijinal kutu içinde): sol/orta/sağ. */
  align?: "left" | "center" | "right";
  /** Fontu kutuya sığdırmak için KÜÇÜLTME (komşu sağa kaydırıldığında taşmaya izin ver). */
  noshrink?: boolean;
  /** Silinecek (redaction) bölge — kaydırmada ORİJİNAL konumu temizlemek için. Yoksa bbox. */
  clear?: [number, number, number, number];
  /** Silinen bölgenin arka plan rengi (#RRGGBB) — redaction fill; boşsa beyaz. */
  bg?: string;
  /** Gerçek taban çizgisi (origin.y, PDF pt) — export'u orijinaliyle hizalar. */
  by?: number;
  /** Öğe TAŞINDIYSA orijinal taban çizgisi (`by` yeni konumdur) — vektör yazıyı doğru şeritle silmek için. */
  oby?: number;
  /** VEKTÖR yazı (OCR/görünmez katman değil): sunucu yalnız harfleri taban çizgisi şeridiyle
   * siler — dolgu yok, altındaki görsel/çizgi korunur, komşu satır silinmez. */
  vt?: boolean;
  /** Orijinal font boyutu (pt) — silme şeridinin yüksekliği buna göre (size düzenlenmiş olabilir). */
  osz?: number;
  /** Dönük yazının açısı — bbox/clear/by bu açının yerel düzlemindedir. */
  angle?: number;
  /** Orijinalin yatay ölçeği (Tz; 1 = normal), harf aralığı (Tc, pt), kelime aralığı (Tw, pt). */
  hs?: number;
  cs?: number;
  ws?: number;
  /** Orijinal gömülü fontun anahtarı — tüm harfler belgede bu fontla doğrulanmışsa sunucu onunla yazar. */
  ofont?: string;
  /** Yedek font için genişlik uydurma oranı (orijinal font kullanılırsa sunucu uygulamaz). */
  fit?: number;
  /** Orijinal fontta satır genişliğini koruyan ek harf aralığı (pt) — yalnız orijinal fontta. */
  ocs?: number;
  /** Silinen öğe bir GÖRSEL (logo/amblem): sunucu boyamadan çizim komutunu kaldırır (zemin korunur). */
  img?: boolean;
  /** `img` ile birlikte: öğe VEKTÖR çizimli amblem (piksel görsel değil) — çizim komutları kaldırılır. */
  vec?: boolean;
  /** Mevcut görselin xref'i + yeni kutusu → görsel silinip YENİ konuma aynen yerleştirilir (taşıma). */
  xref?: number;
  move?: [number, number, number, number];
  /** Yalnız altı/üstü çizgi: yazı silinip yeniden yazılmaz (orijinal font/ölçü bozulmaz), sadece çizgi çekilir. */
  deco?: boolean;
  /** Resim EKLEME op'u: base64 data URL. Doluysa bu op bir görsel yerleştirmedir
   * (altındaki içerik silinmez); bbox konum/boyut, rotate serbest açı (derece). */
  image?: string;
  rotate?: number;
  /** Sarmalı (çok satırlı) yazım: metni bbox'a kelime-kaydırmayla sar (insert_textbox).
   * Konum-koruyan çeviride PARAGRAF bloğunu orijinal alanına yeniden akıtmak için. */
  wrap?: boolean;
  /** ZENGİN yazım: bbox'a stil taşıyan HTML (kalın/renk/hizalama) yerleştir (insert_htmlbox).
   * Konum-koruyan çeviride orijinalin kalın/renk/justify düzenini korumak için. */
  html?: string;
};

export type PdfElement = {
  id: string;
  type: "text" | "image";
  bbox: [number, number, number, number];
  text?: string;
  size?: number;
  color?: string;
  /** Metin span'inin gerçek taban çizgisi (origin.y). */
  by?: number;
  /** Orijinal fonta en yakın gömülü font anahtarı (serif/sans/mono…). */
  font?: PdfFontKey;
  /** Orijinal metin kalın mı. */
  bold?: boolean;
  /** Orijinal metin italik mi. */
  italic?: boolean;
  /** Satır grubu id'si (sayfa:blok:satır) — aynı satırdaki span'ları gruplamak için. */
  line?: string;
  /** Görünmez metin katmanı (aranabilir taranmış PDF) — yazı aslında görüntüde. */
  inv?: boolean;
  /** Cihazda OCR ile tanınan metin — yazı görüntüde. */
  ocr?: boolean;
  /** Yatay ölçek (Tz), harf aralığı (Tc, pt), kelime aralığı (Tw, pt) — yalnız anlamlıysa gelir. */
  hs?: number;
  cs?: number;
  ws?: number;
  /** Yeniden kullanılabilir orijinal gömülü font (PdfAnalysis.fonts anahtarı). */
  ofont?: string;
  /** Yedek (ölçü-uyumsuz) font orijinal genişliğe bu yatay oranla uydurulur; orijinal fontta 1. */
  fit?: number;
  /** Orijinal font kullanılırken satır genişliğini koruyan ek harf aralığı (pt). */
  ocs?: number;
  /** Görüntüdeki yazının (OCR/görünmez katman) GERÇEK mürekkep sınırı — silme/örtme bunu kapsar. */
  ink?: [number, number, number, number];
  /** Görsel öğe: VEKTÖR çizimli amblem (taşınamaz; yalnız silinir). */
  vec?: boolean;
  /** Görsel öğe: tek başına ÇİZGİ veya DİKDÖRTGEN (ayraç, kutu, alt çizgi) — yalnız silinir. */
  shape?: boolean;
  /** Görsel öğe: PDF içindeki görsel nesne numarası (taşıma için). */
  xref?: number;
  /** Dönük yazının açısı (ekranda saat yönü, derece). Varsa bbox/by, sayfa merkezi etrafında
   * -angle döndürülmüş (yazının yatay olduğu) düzlemdedir. */
  angle?: number;
};
export type PdfAnalysis = {
  /** turn: yazısı yan/ters olduğu için düz çevrilerek okunan sayfaya eklenen dönüş (derece). */
  pages: { width: number; height: number; elements: PdfElement[]; turn?: number }[];
  /** Orijinal gömülü fontlar (onarılmış TTF, base64) + belgede doğrulanmış harfleri. */
  fonts?: Record<string, { b64: string; chars: string }>;
};

/** PDF'in her sayfasındaki öğeleri (metin+görsel, bbox/renk/boyut) döndürür.
 * ocr=true: taranmış (metin katmanı olmayan) sayfalarda Tesseract OCR ile düzenlenebilir
 * metin çıkarır (yavaş; kullanıcı isteğiyle çağrılır). */
export async function analyzePdf(
  file: File,
  accessToken?: string | null,
  ocr = false,
  turns?: Record<number, number>,
): Promise<PdfAnalysis> {
  const formData = new FormData();
  formData.append("file", file);
  if (ocr) formData.append("ocr", "1");
  if (turns) formData.append("turns", JSON.stringify(turns));
  appendSaasAccessToken(formData, accessToken);
  const response = await pdfFetch(`${API_BASE}/api/pdf-analyze`, {
    method: "POST",
    body: formData,
    headers: saasAuthHeaders(accessToken),
  });
  if (!response.ok) {
    let msg = "PDF analizi başarısız oldu.";
    try {
      const j = await response.json();
      // 429 hız sınırından da gelebilir → yalnız «daily_limit» gövdesi hak hatasıdır.
      if (j?.error === "daily_limit") {
        throw new EditDailyLimitError(Number(j.used ?? 0), Number(j.limit ?? 0), j.resetAt ? String(j.resetAt) : null, !!j.guest);
      }
      if (j?.detail) msg = String(j.detail);
    } catch (e) {
      if (e instanceof EditDailyLimitError) throw e;
      /* JSON değilse varsayılan mesaj */
    }
    throw new Error(msg);
  }
  return response.json();
}

export type EditQuotaStatus =
  | { unlimited: true; allowed: true }
  | { unlimited: false; allowed: boolean; used: number; limit: number; resetAt: string | null; guest: boolean };

/** PDF Düzenle hak durumu — dosya GÖNDERMEDEN sorulur. Sorulamazsa null (asıl kontrol analizde sunucuda). */
export async function fetchEditQuota(accessToken?: string | null): Promise<EditQuotaStatus | null> {
  try {
    const response = await pdfFetch(`${API_BASE}/api/edit-text/quota`, {
      method: "GET",
      cache: "no-store",
      headers: saasAuthHeaders(accessToken),
    });
    if (!response.ok) return null;
    const j = await response.json();
    return typeof j?.unlimited === "boolean" ? (j as EditQuotaStatus) : null;
  } catch {
    return null;
  }
}

/** Günlük limit dolunca fırlatılan özel hata — çağıran dostça mesaj + sıfırlama saati gösterir. */
export class EditDailyLimitError extends Error {
  used: number;
  limit: number;
  resetAt: string | null;
  guest: boolean;
  constructor(used: number, limit: number, resetAt: string | null, guest: boolean) {
    super("daily_limit");
    this.name = "EditDailyLimitError";
    this.used = used;
    this.limit = limit;
    this.resetAt = resetAt;
    this.guest = guest;
  }
}

/** PDF Düzenle — HAZIRLAMA adımı. Dosya SUNUCUYA yüklenir; sonuç sunucuda saklanır ve
 * `{ resultId, dl, quota }` döner (bytes DÖNMEZ). Günlük hak (misafir 1, ücretsiz 2, Başlangıç 5)
 * BU adımda düşer; dolmuşsa `EditDailyLimitError` fırlatır. İndirme (`downloadEditedPdf`) hak düşmez. */
/** Hazırlama yanıtındaki günlük hak durumu (hak bu adımda düşer). */
export type EditQuota =
  | { unlimited: true }
  | { unlimited: false; used: number; limit: number; resetAt: string | null; guest: boolean };

export async function editPdfTextPrepare(
  file: File,
  edits: PdfTextEdit[],
  accessToken?: string | null,
  turns?: Record<number, number>,
): Promise<{ resultId: string; dl: string; quota: EditQuota }> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("edits", JSON.stringify(edits));
  if (turns && Object.keys(turns).length) formData.append("turns", JSON.stringify(turns));
  formData.append("store", "1"); // sunucuda sakla → result_id/dl dön
  appendSaasAccessToken(formData, accessToken);
  const response = await pdfFetch(`${API_BASE}/api/edit-text`, {
    method: "POST",
    body: formData,
    headers: saasAuthHeaders(accessToken),
  });
  if (response.status === 429) {
    let used = 0, limit = 0, resetAt: string | null = null, guest = true;
    try {
      const j = await response.json();
      used = Number(j.used ?? 0); limit = Number(j.limit ?? 0);
      resetAt = j.resetAt ? String(j.resetAt) : null; guest = !!j.guest;
    } catch { /* ignore */ }
    throw new EditDailyLimitError(used, limit, resetAt, guest);
  }
  if (!response.ok) {
    let msg = "Düzenleme başarısız oldu.";
    try {
      const j = await response.json();
      if (j?.detail) msg = String(j.detail);
    } catch {
      /* JSON değilse varsayılan mesaj */
    }
    throw new Error(msg);
  }
  const j = await response.json();
  const q = j?.quota;
  const quota: EditQuota = q && q.unlimited === false
    ? { unlimited: false, used: Number(q.used ?? 0), limit: Number(q.limit ?? 0), resetAt: q.resetAt ? String(q.resetAt) : null, guest: !!q.guest }
    : { unlimited: true };
  return { resultId: String(j.result_id), dl: String(j.dl), quota };
}

/** Sunucu tarafı GERÇEK metin düzenleme (bytes döner) — AI çeviri gibi doğrudan blob
 * isteyen akışlar için. Oturum GEREKİR; ücretli plan sınırsız, ücretsiz üye PDF Düzenle'nin
 * günlük hakkından düşer (bu yol sınırı atlatmak için kullanılamasın). */
export async function editPdfText(
  file: File,
  edits: PdfTextEdit[],
  accessToken?: string | null,
): Promise<Blob> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("edits", JSON.stringify(edits));
  appendSaasAccessToken(formData, accessToken);
  const response = await pdfFetch(`${API_BASE}/api/edit-text`, {
    method: "POST",
    body: formData,
    headers: saasAuthHeaders(accessToken),
  });
  if (!response.ok) {
    let msg = "Düzenleme başarısız oldu.";
    try {
      const j = await response.json();
      if (j?.detail) msg = String(j.detail);
      else if (j?.error === "daily_limit") msg = `Bugünkü ücretsiz düzenleme hakkınız doldu (${j.limit}/gün). Pro ile sınırsız kullanabilirsiniz.`;
    } catch { /* varsayılan */ }
    throw new Error(msg);
  }
  return response.blob();
}

/** PDF Düzenle — İNDİRME adımı. Hak burada DÜŞMEZ (hazırlamada düştü); hazırlayan jetonuyla indirilir. */
export async function downloadEditedPdf(
  resultId: string,
  dl: string,
  accessToken?: string | null,
): Promise<Blob> {
  const url = `${API_BASE}/api/edit-text/download/${encodeURIComponent(resultId)}?dl=${encodeURIComponent(dl)}`;
  const response = await pdfFetch(url, {
    method: "GET",
    headers: saasAuthHeaders(accessToken),
  });
  if (response.status === 429) {
    let used = 0, limit = 0, resetAt: string | null = null, guest = true;
    try {
      const j = await response.json();
      used = Number(j.used ?? 0); limit = Number(j.limit ?? 0);
      resetAt = j.resetAt ? String(j.resetAt) : null; guest = !!j.guest;
    } catch { /* ignore */ }
    throw new EditDailyLimitError(used, limit, resetAt, guest);
  }
  if (!response.ok) {
    let msg = "İndirme başarısız oldu.";
    try {
      const j = await response.json();
      if (j?.detail) msg = String(j.detail);
    } catch { /* varsayılan */ }
    throw new Error(msg);
  }
  return response.blob();
}

/** Verilen metin parçalarını PDF'te bulup GERÇEKTEN karartır (redaction). */
export async function redactPdf(
  file: File,
  terms: string[],
  accessToken?: string | null,
): Promise<Blob> {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("terms", JSON.stringify(terms));
  appendSaasAccessToken(formData, accessToken);
  const response = await pdfFetch(`${API_BASE}/api/redact-pdf`, {
    method: "POST",
    body: formData,
    headers: saasAuthHeaders(accessToken),
  });
  if (!response.ok) {
    let msg = "Gizleme başarısız oldu.";
    try {
      const j = await response.json();
      if (j?.detail) msg = String(j.detail);
    } catch { /* JSON değilse varsayılan */ }
    throw Object.assign(new Error(msg), { status: response.status });
  }
  return response.blob();
}

async function pdfFetch(url: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") {
      throw e;
    }
    if (!(e instanceof TypeError)) {
      throw e instanceof Error ? e : new Error(String(e));
    }
    // Teknik ayrıntı yalnız geliştirmede; ziyaretçi "FastAPI" gibi bir metin görmez.
    throw new Error(
      import.meta.env.DEV
        ? "PDF sunucusuna ulaşılamadı. Vite /api → 127.0.0.1:8000. Proje kökünde `npm run dev` veya `node scripts/run-pdf-api.mjs` çalıştırın."
        : connectionLostMessage(),
    );
  }
}

/** Ağ kopması / geçici proxy hatalarında (Failed to fetch) birkaç kez dener; dev’de proxy sonrası doğrudan PDF API. */
async function pdfFetchWithRetry(
  url: string,
  init?: RequestInit,
  retries = 4,
  baseDelayMs = 380,
): Promise<Response> {
  const direct = devPdfApiDirectOrigin();
  const candidates: string[] = [url];
  if (direct && url.startsWith("/")) {
    candidates.push(`${direct}${url}`);
  }

  let last: unknown;
  for (const candidate of candidates) {
    const isCrossOrigin = /^https?:\/\//i.test(candidate);
    for (let attempt = 0; attempt < retries; attempt++) {
      try {
        return await pdfFetch(candidate, {
          cache: "no-store",
          mode: isCrossOrigin ? "cors" : "same-origin",
          ...init,
        });
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") {
          throw e;
        }
        if (init?.signal?.aborted) {
          throw e;
        }
        last = e;
        if (attempt < retries - 1) {
          await new Promise((r) => setTimeout(r, baseDelayMs * (attempt + 1)));
        }
      }
    }
  }
  throw last;
}

/** Sunucu yeniden başlayınca veya süre dolunca job kaybolabilir — `fetchMergeJob` 404 atar. */
export class MergeJobNotFoundError extends Error {
  readonly status = 404;
  constructor() {
    super("merge_job_not_found");
    this.name = "MergeJobNotFoundError";
  }
}

export type MergeJobStatus = {
  id: string;
  status: "queued" | "running" | "completed" | "failed" | "cancelled";
  message: string;
  where: string;
  current: number;
  total: number;
  percent: number;
  elapsed_seconds: number;
  error?: string | null;
  ready: boolean;
  /** Dönüştürme işleri bitince çıktının kimliği (birleştirmede boştur). */
  result_id?: string | null;
  filename?: string | null;
  mime?: string | null;
  size_bytes?: number | null;
  /** Motorun işlem sırasında bildirdiği ek bilgi (ör. plan sınırı yüzünden okunmayan taranmış sayfalar). */
  extra?: { ocr_sayfa_islenen?: number; ocr_sayfa_toplam?: number } | null;
};

function extractFilename(response: Response, fallback: string) {
  const disposition = response.headers.get("content-disposition") ?? "";
  const utfMatch = disposition.match(/filename\*=UTF-8''([^;]+)/i);
  if (utfMatch?.[1]) {
    return decodeURIComponent(utfMatch[1]);
  }
  const match = disposition.match(/filename="?([^"]+)"?/i);
  return match?.[1] ?? fallback;
}

function detailToMessage(detail: unknown): string {
  if (detail == null) {
    return "";
  }
  if (typeof detail === "string") {
    return detail;
  }
  if (Array.isArray(detail)) {
    return detail
      .map((item) => {
        if (item && typeof item === "object" && "msg" in item) {
          return String((item as { msg: string }).msg);
        }
        return JSON.stringify(item);
      })
      .filter(Boolean)
      .join("; ");
  }
  if (typeof detail === "object") {
    const o = detail as Record<string, unknown>;
    if (typeof o.msg === "string") {
      return o.msg;
    }
    if (typeof o.message === "string") {
      return o.message;
    }
    try {
      return JSON.stringify(detail);
    } catch {
      return String(detail);
    }
  }
  return String(detail);
}

/** Vite proxy 502 vb. boş/HTML gövde; kullanıcıya gerçek nedeni söyler. */
function gatewayUnreachableHint(status: number): string {
  if (status !== 502 && status !== 503 && status !== 504) {
    return "";
  }
  if (!import.meta.env.DEV) {
    return "Sunucu şu an yanıt vermiyor. Lütfen birkaç saniye sonra tekrar deneyin.";
  }
  return "PDF API kapalı veya 127.0.0.1:8000 yanıt vermiyor. Önerilen: proje kökünde (NB_PDF_TOOLS) `npm run dev` veya `node scripts/run-pdf-api.mjs`. Alternatif: `cd web\\backend` → `python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000`.";
}

async function ensureOk(response: Response, defaultMessage: string) {
  if (response.ok) {
    return;
  }
  const status = response.status;
  const hint = gatewayUnreachableHint(status);
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    let payload: { detail?: unknown };
    try {
      payload = (await response.json()) as { detail?: unknown };
    } catch {
      throw new Error(hint || defaultMessage);
    }
    const msg = detailToMessage(payload.detail);
    const busyMsg =
      status === 503 && (payload as { error?: string }).error === "server_busy"
        ? "Sunucu şu an büyük dosyanızı işleyemiyor, lütfen birkaç saniye sonra tekrar deneyin."
        : "";
    throw new Error(busyMsg || msg || hint || defaultMessage);
  }
  const errorText = (await response.text()).trim();
  const looksLikeHtml = errorText.startsWith("<") || errorText.toLowerCase().includes("<!doctype");
  if (!errorText || looksLikeHtml) {
    throw new Error(hint || defaultMessage);
  }
  throw new Error(errorText);
}

function buildToolApiUrl(endpoint: string): string {
  const ep = endpoint.replace(/^\/+/, "");
  const base = API_BASE.replace(/\/$/, "");
  if (base === "") {
    return `/api/${ep}`;
  }
  return `${base}/api/${ep}`;
}

function shouldUseBrowserNativeDownload(urlPathOrFull: string): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  if (urlPathOrFull.startsWith("/")) {
    return true;
  }
  try {
    return new URL(urlPathOrFull).origin === window.location.origin;
  } catch {
    return false;
  }
}

function parsePossibleJsonError(text: string): string | null {
  const t = text.trim();
  if (!t.startsWith("{") || (t.length > 8000 && !t.startsWith('{"'))) {
    return null;
  }
  try {
    const o = JSON.parse(t) as { detail?: unknown; message?: string };
    if (typeof o.message === "string" && o.message.trim()) {
      return o.message.trim();
    }
    if (o.detail != null) {
      if (typeof o.detail === "string") {
        return o.detail;
      }
      if (Array.isArray(o.detail) && o.detail[0] && typeof o.detail[0] === "object" && "msg" in o.detail[0]) {
        return String((o.detail[0] as { msg: string }).msg);
      }
    }
  } catch {
    return null;
  }
  return null;
}

/** iframe içinde API/HTTP hata sayfası var mı (başarılı dosya indirmesinde genelde boş veya ikili). */
function probeIframeForError(doc: Document | null | undefined): string | null {
  try {
    if (!doc?.body) {
      return null;
    }
    const text = doc.body.innerText?.trim() ?? "";
    if (text.length === 0 || text.length >= 12_000) {
      return null;
    }
    const errMsg = parsePossibleJsonError(text);
    if (errMsg) {
      return errMsg;
    }
    if (
      text.includes("502 Bad Gateway") ||
      text.includes("503 Service Unavailable") ||
      text.includes("504 Gateway Timeout")
    ) {
      return gatewayUnreachableHint(502) || "PDF API geçici olarak yanıt vermiyor.";
    }
    if (/internal\s+server\s+error/i.test(text) || /\b500\b\s+Internal\s+Server\s+Error/i.test(text)) {
      return "Sunucuda bir hata oluştu. Lütfen birazdan yeniden deneyin.";
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * POST sonucu dosyayı fetch+blob yerine iframe + form ile alır; büyük PDF çıktılarında akışın kesilmesini önler.
 * Content-Disposition: attachment ile bazı tarayıcılarda iframe `load` hiç tetiklenmez; PerformanceObserver ile tamamlanma yakalanır.
 */
function postFormDataForFileDownload(actionPath: string, formData: FormData): Promise<void> {
  const actionUrl = actionPath.startsWith("http")
    ? actionPath
    : `${window.location.origin}${actionPath.startsWith("/") ? actionPath : `/${actionPath}`}`;

  const target = new URL(actionUrl, window.location.href);
  const targetPathname = target.pathname;

  return new Promise((resolve, reject) => {
    /** form.submit() anından önceki kaynak zamanlamalarını yok say (önceki indirmeler /api/compress vb. ile karışmasın). */
    let submitPerfMark = 0;

    function resourceMatchesApiRequest(entry: PerformanceResourceTiming): boolean {
      try {
        const u = new URL(entry.name);
        if (u.pathname !== targetPathname) {
          return false;
        }
        if (submitPerfMark > 0 && entry.startTime > 0 && entry.startTime < submitPerfMark - 2000) {
          return false;
        }
        return true;
      } catch {
        return false;
      }
    }

    const iframe = document.createElement("iframe");
    const frameName = `nbpdf-dl-${Date.now()}`;
    iframe.name = frameName;
    iframe.setAttribute("name", frameName);
    iframe.style.cssText = "position:fixed;width:0;height:0;border:0;opacity:0;pointer-events:none";
    iframe.setAttribute("aria-hidden", "true");

    let settled = false;
    let perfObs: PerformanceObserver | null = null;
    let pollId: number | null = null;
    let finalizeTimer: number | null = null;
    let finalizeScheduled = false;

    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        cleanup();
        resolve();
      }
    }, 900_000);

    function cleanup() {
      window.clearTimeout(timer);
      if (finalizeTimer != null) {
        window.clearTimeout(finalizeTimer);
        finalizeTimer = null;
      }
      if (pollId != null) {
        window.clearInterval(pollId);
        pollId = null;
      }
      try {
        perfObs?.disconnect();
      } catch {
        /* ignore */
      }
      perfObs = null;
      iframe.removeEventListener("load", onBlankReady);
      iframe.removeEventListener("load", onResponseLoad);
      window.setTimeout(() => iframe.remove(), 90_000);
    }

    function finishReject(msg: string) {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      reject(new Error(msg));
    }

    function finishOk() {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      resolve();
    }

    /** Yanıt gövdesi iframe’e yazıldıktan sonra hata / başarı ayrımı (tek sefer). */
    function scheduleFinalize() {
      if (settled || finalizeScheduled) {
        return;
      }
      finalizeScheduled = true;
      finalizeTimer = window.setTimeout(() => {
        finalizeTimer = null;
        if (settled) {
          return;
        }
        const err = probeIframeForError(iframe.contentDocument ?? undefined);
        if (err) {
          finishReject(err);
          return;
        }
        finishOk();
      }, 280);
    }

    function scanPerformanceForCompletedRequest(): boolean {
      try {
        const entries = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
        for (let i = entries.length - 1; i >= 0; i--) {
          const e = entries[i];
          if (!resourceMatchesApiRequest(e)) {
            continue;
          }
          if (e.responseEnd > 0) {
            return true;
          }
        }
      } catch {
        /* ignore */
      }
      return false;
    }

    function onResponseLoad() {
      if (settled) {
        return;
      }
      try {
        const err = probeIframeForError(iframe.contentDocument ?? undefined);
        if (err) {
          finishReject(err);
          return;
        }
      } catch {
        /* boş veya ikili gövde */
      }
      scheduleFinalize();
    }

    function buildSubmitForm(): HTMLFormElement {
      const form = document.createElement("form");
      form.method = "POST";
      form.action = actionUrl;
      form.target = frameName;
      form.enctype = "multipart/form-data";
      form.style.display = "none";

      for (const [key, value] of formData.entries()) {
        if (typeof value === "string") {
          const input = document.createElement("input");
          input.type = "hidden";
          input.name = key;
          input.value = value;
          form.appendChild(input);
        } else {
          const input = document.createElement("input");
          input.type = "file";
          input.name = key;
          const dt = new DataTransfer();
          dt.items.add(value);
          input.files = dt.files;
          form.appendChild(input);
        }
      }
      return form;
    }

    function onBlankReady() {
      iframe.removeEventListener("load", onBlankReady);
      iframe.addEventListener("load", onResponseLoad);

      try {
        perfObs = new PerformanceObserver((list) => {
          for (const e of list.getEntries()) {
            if (e.entryType !== "resource") {
              continue;
            }
            const r = e as PerformanceResourceTiming;
            if (r.responseEnd <= 0 || !resourceMatchesApiRequest(r)) {
              continue;
            }
            scheduleFinalize();
          }
        });
        perfObs.observe({ type: "resource", buffered: true } as PerformanceObserverInit);
      } catch {
        /* PerformanceObserver yoksa yalnızca load + yoklama */
      }

      pollId = window.setInterval(() => {
        if (settled) {
          return;
        }
        if (scanPerformanceForCompletedRequest()) {
          scheduleFinalize();
        }
      }, 250);

      const form = buildSubmitForm();
      document.body.appendChild(form);
      submitPerfMark = performance.now();
      form.submit();
      form.remove();
    }

    iframe.addEventListener("load", onBlankReady);
    document.body.appendChild(iframe);
    iframe.src = "about:blank";
  });
}

export type ToolDownloadResult = {
  /** Tekrar indir; yalnızca blob ile tamamlanan yanıtlarda. */
  replay?: () => void;
  /** Bellekteki object URL’yi serbest bırakır; panel kapanırken çağrılmalı. */
  dispose?: () => void;
  /**
   * The delivered file content — only present when `retainBlob` was requested.
   * Lets callers re-use the already-downloaded bytes (e.g. Web Share) without a
   * second server round-trip / entitlement charge.
   */
  blob?: Blob;
  /** Final file name used for the download (client override or server-derived). */
  filename?: string;
  /**
   * Entitlement decision the Node engine produced for this run, relayed by
   * the Python backend via the `X-SaaS-Gating` response header. `null` when
   * the header is absent (older backends, third-party-origin responses that
   * strip custom headers, or anonymous flows).
   */
  saasGating?: SaaSGating | null;
};

type ShowSavePickerWindow = Window &
  typeof globalThis & {
    showSaveFilePicker?: (options: {
      suggestedName?: string;
      types?: Array<{ description: string; accept: Record<string, string[]> }>;
    }) => Promise<FileSystemFileHandle>;
  };

/**
 * "Farklı kaydet" penceresi indirmelerde KAPALI: tek tıkla doğrudan tarayıcının
 * indirme klasörüne iner (iLovePDF/Smallpdf gibi araçların alışkanlığı; dosya
 * tarayıcının indirilenler listesinde de görünür). Pencere yalnızca Chrome/Edge'de
 * var, Firefox/Safari'de zaten yoktu — davranış her tarayıcıda aynı olsun.
 * Düzenle-ve-aynı yere-kaydet akışları (Belge Tarayıcı, PDF Merkezi) kendi
 * seçicilerini kullanmaya devam eder.
 */
export const NATIVE_SAVE_DIALOG = false;

export function showSavePickerTypesFor(filename: string, blob?: Blob) {
  const extMatch = filename.match(/(\.[a-z0-9]+)$/i);
  const ext = extMatch?.[1]?.toLowerCase() ?? ".bin";
  const mime =
    blob?.type?.trim() ||
    (ext === ".pdf"
      ? "application/pdf"
      : ext === ".zip"
        ? "application/zip"
        : "application/octet-stream");
  return [
    {
      description: "Download",
      accept: { [mime]: [ext] },
    },
  ];
}

/**
 * Pre-acquired save handle: set via `setPendingSaveHandle` BEFORE async API calls
 * (while user activation is still valid), consumed once by `deliverBlobAsDownload`.
 */
let _pendingSaveHandle: FileSystemFileHandle | null = null;

export function setPendingSaveHandle(handle: FileSystemFileHandle | null): void {
  _pendingSaveHandle = handle;
}

/** True when a save handle was pre-acquired (via `setPendingSaveHandle`) and
 *  not yet consumed. Lets a later download path skip re-prompting the user. */
export function hasPendingSaveHandle(): boolean {
  return _pendingSaveHandle !== null;
}

/**
 * "Nereye kaydedilsin?" sorusu — uzun işlemlerden ÖNCE sorulması gereken tek yer.
 *
 * Tarayıcı bu pencereyi yalnızca kullanıcının tıklamasının hemen ardından
 * açmaya izin verir; araya bir bekleme girerse sessizce reddeder ve dosya
 * kullanıcıya sorulmadan indirilir. Bu yüzden tüm akışlar aynı anda ve aynı
 * şekilde sormalı — dört ayrı yerde kopyalanmış hâldeydi.
 *
 * Dönüş:
 *   "secildi"       kullanıcı yer seçti, kayıt işlemi hazır
 *   "vazgecildi"    kullanıcı pencereyi kapattı — işlem başlatılmamalı
 *   "desteklenmiyor" tarayıcı bu pencereyi açamıyor; klasik indirmeye düşülür
 */
export async function askSaveLocation(
  suggestedName: string,
): Promise<"secildi" | "vazgecildi" | "desteklenmiyor"> {
  const win = window as unknown as {
    showSaveFilePicker?: (o: {
      suggestedName?: string;
      types?: Array<{ description: string; accept: Record<string, string[]> }>;
    }) => Promise<FileSystemFileHandle>;
  };
  if (!NATIVE_SAVE_DIALOG || typeof win.showSaveFilePicker !== "function") {
    return "desteklenmiyor";
  }
  try {
    const handle = await win.showSaveFilePicker({
      suggestedName,
      types: showSavePickerTypesFor(suggestedName),
    });
    setPendingSaveHandle(handle);
    return "secildi";
  } catch (e: unknown) {
    if (e instanceof DOMException && e.name === "AbortError") {
      return "vazgecildi";
    }
    // Güvenli bağlam değil / izin yok gibi durumlar: klasik indirme devreye girer.
    return "desteklenmiyor";
  }
}


/**
 * Delivers an in-memory blob (client-side/device-processed results) to the user.
 * Consumes a pre-acquired save handle when present (native "Save as…" dialog),
 * otherwise prompts via `showSaveFilePicker`, and finally falls back to an
 * `<a download>` anchor. Mirrors the delivery used for server responses.
 */
export async function saveBlobToUser(blob: Blob, filename: string): Promise<string> {
  const delivered = await deliverBlobAsDownload(blob, filename, false);
  // Yerel kaydetme penceresi bağlantı tıklamaz; indirilen çıktı zincire burada girer.
  addOutput(slugFromPath(), [new File([blob], delivered.filename ?? filename, { type: blob.type })]);
  return delivered.filename ?? filename;
}

/**
 * Delivers a blob to the user: uses a pre-acquired FileSystemFileHandle when available
 * (ensures native save dialog appears even after long async operations), otherwise
 * falls back to `URL.createObjectURL` + `<a download>`.
 */
async function deliverBlobAsDownload(
  blob: Blob,
  filename: string,
  retainForReplay: boolean,
): Promise<Pick<ToolDownloadResult, "replay" | "dispose" | "blob" | "filename">> {
  const w = window as ShowSavePickerWindow;
  let objectUrl: string | null = null;
  const storedBlob = blob;

  // 1. Pre-acquired handle (chosen within user activation before the API call).
  // The user may have RENAMED the file in that native dialog, so `handle.name`
  // is the authoritative filename — honour it for the write AND for any anchor
  // fallback, so a browser that shows the picker but blocks the write (Brave,
  // some enterprise/PWA contexts) never silently saves under the default name.
  const preHandle = _pendingSaveHandle;
  _pendingSaveHandle = null;
  const effectiveName = preHandle?.name?.trim() || filename;
  const storedName = effectiveName;

  const anchorDownload = () => {
    const u = URL.createObjectURL(blob);
    objectUrl = u;
    const anchor = document.createElement("a");
    anchor.href = u;
    anchor.download = effectiveName;
    anchor.rel = "noopener";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  };

  let usedNativeSave = false;

  if (preHandle) {
    try {
      const writable = await preHandle.createWritable();
      await writable.write(blob);
      await writable.close();
      usedNativeSave = true;
    } catch {
      usedNativeSave = false;
    }
  }

  // 2. Fallback: try showSaveFilePicker directly (works if user activation still valid)
  if (!usedNativeSave) {
    try {
      if (NATIVE_SAVE_DIALOG && typeof w.showSaveFilePicker === "function") {
        const handle = await w.showSaveFilePicker({
          suggestedName: filename,
          types: showSavePickerTypesFor(filename, blob),
        });
        usedNativeSave = true;
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
      }
    } catch (e: unknown) {
      const name =
        e && typeof e === "object" && "name" in e
          ? String((e as { name: unknown }).name)
          : "";
      if (name === "AbortError") {
        throw e instanceof DOMException
          ? e
          : new DOMException("The user aborted a request.", "AbortError");
      }
      usedNativeSave = false;
    }
  }

  if (!usedNativeSave) {
    anchorDownload();
  }

  if (!retainForReplay) {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
    return { filename: storedName };
  }

  const replay = () => {
    void deliverBlobAsDownload(storedBlob, storedName, false);
  };
  const dispose = () => {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  };
  return { replay, dispose, blob: storedBlob, filename: storedName };
}

async function triggerDownloadFromResponse(
  response: Response,
  fallbackName: string,
  options?: {
    retainBlob?: boolean;
    clientDownloadName?: string;
    /**
     * Sonucu HEMEN diske yazma (varsayılan: yazar).
     *
     * `false` verildiğinde dosya yalnızca bellekte hazırlanır ve çağırana
     * döndürülür; kaydetme yeri sorusu, kullanıcı sonuç ekranındaki "İndir"e
     * bastığında sorulur. İş bitince kullanıcıya sormadan diske yazmak
     * şaşırtıcıydı: kişi daha sonucu görmeden bir "Farklı kaydet" penceresiyle
     * karşılaşıyordu.
     */
    deliver?: boolean;
  },
): Promise<ToolDownloadResult> {
  const saasGating = parseSaasGatingFromResponse(response);
  let blob: Blob;
  try {
    blob = await response.blob();
  } catch {
    try {
      const buf = await response.arrayBuffer();
      const ct = response.headers.get("content-type") || "application/octet-stream";
      blob = new Blob([buf], { type: ct });
    } catch (e) {
      const msg =
        e instanceof TypeError
          ? "İndirme yarıda kesildi. İnternet bağlantınızı kontrol edip yeniden deneyin."
          : e instanceof Error
            ? e.message
            : String(e);
      throw new Error(msg);
    }
  }
  const filename = options?.clientDownloadName?.trim()
    ? options.clientDownloadName.trim()
    : extractFilename(response, fallbackName);
  const retain = !!options?.retainBlob;
  if (options?.deliver === false) {
    // Diske yazılmadı: çağıran sonucu ekranda gösterir, indirme kullanıcının
    // "İndir" tıklamasıyla (replay) yapılır.
    return {
      blob,
      filename,
      replay: () => {
        void deliverBlobAsDownload(blob, filename, false);
      },
      dispose: () => {},
      saasGating,
    };
  }
  const delivered = await deliverBlobAsDownload(blob, filename, retain);
  if (!retain) {
    return { saasGating };
  }
  return { ...delivered, saasGating };
}

export async function fetchCapabilities() {
  const response = await pdfFetch(`${API_BASE}/api/capabilities`);
  await ensureOk(response, "API yetenekleri okunamadı.");
  return response.json();
}

let pageLimitsCache: Record<string, number> | null = null;

/** Araç başına sayfa sınırları (cihazda kontrol edilen büyük dosyalarda uyarı için). */
export async function fetchPageLimits(): Promise<Record<string, number> | null> {
  if (pageLimitsCache) return pageLimitsCache;
  try {
    const caps = (await fetchCapabilities()) as { page_limits?: Record<string, number> };
    pageLimitsCache = caps.page_limits ?? null;
  } catch {
    pageLimitsCache = null;
  }
  return pageLimitsCache;
}

export async function inspectPdf(
  file: File,
  password?: string,
  accessToken?: string | null,
  options?: { signal?: AbortSignal },
) {
  // PDF kontrolü (inspect) hızlı bir işlemdir; ama takılan istek veya Render free
  // soğuk başlatma (~50sn) yüzünden eskiden "PDF kontrol ediliyor"da kilitleniyordu
  // (pdfFetch'in zaman aşımı yok). Her denemeye zaman aşımı koyup yeniden deneriz:
  // ilk deneme uyuyan sunucuyu uyandırır, sonraki deneme hızlı döner.
  const PER_ATTEMPT_TIMEOUT_MS = 60000;
  const MAX_ATTEMPTS = 3;
  let lastErr: unknown;
  let lastTimeoutDuringUpload = false;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const formData = new FormData();
    formData.append("file", file);
    if (password?.trim()) {
      formData.append("password", password.trim());
    }
    appendSaasAccessToken(formData, accessToken);

    const timeoutCtrl = new AbortController();
    // Süre YÜKLEME ilerledikçe yenilenir: ilerleyen bir yükleme (büyük dosya,
    // yavaş hat) 60 sn'de kesilmesin; yalnızca ilerleme durunca ya da sunucu
    // yüklemeden sonra 60 sn cevap vermezse kesilir.
    let uploadDone = false;
    let stalledDuringUpload = false;
    const arm = () =>
      setTimeout(() => {
        stalledDuringUpload = !uploadDone;
        timeoutCtrl.abort();
      }, PER_ATTEMPT_TIMEOUT_MS);
    let timer = arm();
    // Dış sinyal (kullanıcı iptali) ile zaman aşımı sinyalini birleştir.
    const onExternalAbort = () => timeoutCtrl.abort();
    if (options?.signal) {
      if (options.signal.aborted) {
        timeoutCtrl.abort();
      } else {
        options.signal.addEventListener("abort", onExternalAbort, {
          once: true,
        });
      }
    }

    try {
      const response = await postWithUploadProgress(
        `${API_BASE}/api/inspect-pdf`,
        formData,
        saasAuthHeaders(accessToken),
        (loaded, total) => {
          clearTimeout(timer);
          uploadDone = loaded >= total;
          timer = arm();
        },
        timeoutCtrl.signal,
      );
      if (!response.ok) {
        // 4xx (sayfa limiti aşıldı, bozuk dosya vb.) kalıcı bir reddir; yeniden
        // denemek sunucuyu boşuna meşgul eder ve gerçek hata mesajını geciktirir.
        // Yalnızca 408/429 ve 5xx geçici sayılır.
        const s = response.status;
        const permanent = s >= 400 && s < 500 && s !== 408 && s !== 429;
        try {
          await ensureOk(response, "PDF bilgisi okunamadı.");
        } catch (err) {
          if (permanent && err instanceof Error) {
            (err as Error & { permanent?: boolean }).permanent = true;
            (err as Error & { status?: number }).status = s;
          }
          throw err;
        }
      }
      const data = (await response.json()) as {
        filename: string;
        encrypted: boolean;
        page_count: number | null;
        /** Dosyanın görüntü olan oranı (0-1). Sıkıştırma beklentisi bundan çıkar. */
        image_ratio?: number;
        /** Araç başına sayfa sınırları (ör. "pdf-to-word": 150); yüklenirken uyarı için. */
        page_limits?: Record<string, number>;
        inspect_error?: string | null;
        inspect_diagnostic?: Record<string, unknown>;
      };
      // Tanılama kaydı YALNIZCA geliştirmede. Canlıda her dosya için konsola
      // iç işleyiş dökülüyordu; kullanıcıya faydası yok, teknik bilgisi olan
      // birine sistemin içini gösteriyordu.
      if (
        import.meta.env.DEV &&
        typeof data.inspect_diagnostic !== "undefined" &&
        typeof console !== "undefined" &&
        typeof console.debug === "function"
      ) {
        console.debug(
          "[inspect-pdf]",
          data.filename ?? "?",
          data.inspect_diagnostic,
        );
      }
      return data;
    } catch (e) {
      lastErr = e;
      lastTimeoutDuringUpload = stalledDuringUpload;
      // Kullanıcı gerçekten iptal ettiyse (dış sinyal) yeniden deneme.
      if (options?.signal?.aborted) {
        throw e;
      }
      // 4xx kalıcı reddi: hemen yüzeye çıkar, retry döngüsüne girme.
      if (e instanceof Error && (e as Error & { permanent?: boolean }).permanent) {
        throw e;
      }
      if (attempt < MAX_ATTEMPTS) {
        await new Promise((r) => setTimeout(r, 800 * attempt));
      }
    } finally {
      clearTimeout(timer);
      options?.signal?.removeEventListener("abort", onExternalAbort);
    }
  }

  if (lastErr instanceof DOMException && lastErr.name === "AbortError") {
    throw new Error(
      lastTimeoutDuringUpload
        ? "Dosya yüklenirken bağlantı durdu. İnternet bağlantınızı kontrol edip yeniden deneyin."
        : "Dosya sunucuya ulaştı ama kontrol beklenenden uzun sürdü. Sunucu yoğun olabilir; biraz sonra yeniden deneyin.",
    );
  }
  throw lastErr instanceof Error
    ? lastErr
    : new Error("PDF bilgisi okunamadı.");
}

export async function createMergeJob(
  formData: FormData,
  accessToken?: string | null,
  options?: { signal?: AbortSignal },
) {
  appendSaasAccessToken(formData, accessToken);
  const response = await pdfFetch(`${API_BASE}/api/merge`, {
    method: "POST",
    body: formData,
    headers: saasAuthHeaders(accessToken),
    signal: options?.signal,
  });
  await ensureOk(response, "Birleştirme başlatılamadı.");
  const raw = (await response.json()) as {
    job_id: string;
    saasGating?: unknown;
  };
  return {
    job_id: raw.job_id,
    saasGating: normaliseSaasGating(raw.saasGating),
  };
}

export async function fetchMergeJob(
  jobId: string,
  accessToken?: string | null,
  options?: { signal?: AbortSignal },
) {
  const id = encodeURIComponent(jobId);
  const response = await pdfFetchWithRetry(
    `${API_BASE}/api/jobs/${id}`,
    { headers: saasAuthHeaders(accessToken), cache: "no-store", signal: options?.signal },
    5,
    320,
  );
  if (response.status === 404) {
    try {
      await response.text();
    } catch {
      /* ignore */
    }
    throw new MergeJobNotFoundError();
  }
  if (!response.ok) {
    const status = response.status;
    await ensureOk(response, "İşlem durumu okunamadı.").catch((e: unknown) => {
      throw Object.assign(e instanceof Error ? e : new Error(String(e)), { status });
    });
  }
  return response.json() as Promise<MergeJobStatus>;
}

/**
 * UZUN SÜREN dönüştürmeyi arka planda başlatır ve iş numarasını döndürür.
 *
 * NEDEN: Bu işlemler dakikalar sürebiliyor. Cevabı bekleyen tek bir istekte
 * bağlantı koparsa (mobil ağ, ara sunucu zaman aşımı, sekmenin uykuya geçmesi)
 * yapılan iş boşa gidiyor ve kullanıcı ilerleme çubuğunun sonunda takılı
 * kalıyordu. Arka plan işinde istek anında yanıtlanır, işlem sunucuda sürer.
 */
/** Yükleme yüzdesini bildiren POST (fetch yükleme ilerlemesi vermez). Sonucu Response olarak döner. */
function postWithUploadProgress(
  url: string,
  body: FormData,
  headers: HeadersInit | undefined,
  onProgress: (loaded: number, total: number) => void,
  signal?: AbortSignal,
): Promise<Response> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    new Headers(headers ?? {}).forEach((v, k) => xhr.setRequestHeader(k, v));
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded, e.total);
    };
    xhr.onload = () =>
      resolve(
        new Response(xhr.responseText, {
          status: xhr.status,
          headers: { "content-type": xhr.getResponseHeader("content-type") ?? "application/json" },
        }),
      );
    xhr.onerror = () => reject(new Error(connectionLostMessage()));
    const onAbort = () => xhr.abort();
    xhr.onabort = () => reject(new DOMException("Aborted", "AbortError"));
    if (signal) {
      if (signal.aborted) {
        reject(new DOMException("Aborted", "AbortError"));
        return;
      }
      signal.addEventListener("abort", onAbort, { once: true });
    }
    xhr.send(body);
  });
}

export async function startToolJob(
  endpoint: string,
  formData: FormData,
  accessToken?: string | null,
  options?: {
    signal?: AbortSignal;
    errorMessage?: string;
    /** Yükleme ilerledikçe çağrılır (gönderilen / toplam bayt). */
    onUploadProgress?: (loaded: number, total: number) => void;
  },
): Promise<{ job_id: string; saasGating: SaaSGating | null }> {
  const path = endpoint.replace(/^\//, "");
  appendSaasAccessToken(formData, accessToken);
  // Tek deneme: yükleme tekrarlanırsa sunucuda ikinci bir iş başlar.
  const response = options?.onUploadProgress
    ? await postWithUploadProgress(
        `${API_BASE}/api/${path}`,
        formData,
        saasAuthHeaders(accessToken),
        options.onUploadProgress,
        options.signal,
      )
    : await pdfFetchWithRetry(
        `${API_BASE}/api/${path}`,
        {
          method: "POST",
          body: formData,
          headers: saasAuthHeaders(accessToken),
          signal: options?.signal,
        },
        1,
      );
  await ensureOk(response, options?.errorMessage ?? "İşlem başlatılamadı.");
  const raw = (await response.json()) as { job_id: string; saasGating?: unknown };
  return { job_id: raw.job_id, saasGating: normaliseSaasGating(raw.saasGating) };
}

/**
 * İş bitene kadar durumu sorar. Her durum değişiminde `onProgress` çağrılır ki
 * kullanıcı GERÇEK ilerlemeyi görsün (tahmini bir çubuk değil).
 *
 * Sorgu aralığı bilerek 1,5 saniye: daha sık sormak sunucuya yük bindirir,
 * daha seyrek sormak ilerlemeyi donuk gösterir.
 */
export async function waitForToolJob(
  jobId: string,
  accessToken?: string | null,
  options?: {
    signal?: AbortSignal;
    onProgress?: (status: MergeJobStatus) => void;
    intervalMs?: number;
    /** Her sorguda GÜNCEL erişim anahtarı: uzun işte (15 dk'yı aşan) anahtar sessizce yenilenir; başlangıçtaki
     *  eski anahtarla sormaya devam etmek 401 verip işi "koptu" gösteriyordu (canlı, 2026-12-02). */
    getAccessToken?: () => string | null | undefined;
  },
): Promise<MergeJobStatus> {
  const interval = options?.intervalMs ?? 1500;
  const guard = createPollGuard();
  for (;;) {
    if (options?.signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    let status: MergeJobStatus;
    try {
      status = await fetchMergeJob(jobId, options?.getAccessToken?.() ?? accessToken, {
        signal: options?.signal,
      });
      guard.ok();
    } catch (e) {
      // İş sunucuda sürüyor: kısa kopmada (mobil ağ, anlık 502) "başarısız" denmez, sorulmaya devam edilir.
      if (options?.signal?.aborted || !guard.tolerate(e)) {
        throw e;
      }
      await new Promise((r) => setTimeout(r, interval));
      continue;
    }
    options?.onProgress?.(status);
    if (status.status === "completed") {
      return status;
    }
    if (status.status === "failed") {
      throw new Error(status.error || "İşlem başarısız oldu.");
    }
    if (status.status === "cancelled") {
      throw new DOMException("Aborted", "AbortError");
    }
    await new Promise((r) => setTimeout(r, interval));
  }
}

/** İstemci merge işlemini bırakınca sunucu tarafında işi kooperatif iptal eder. */
export async function requestMergeJobCancel(
  jobId: string,
  accessToken?: string | null,
  options?: { signal?: AbortSignal },
): Promise<void> {
  const id = encodeURIComponent(jobId);
  const base = API_BASE.replace(/\/$/, "");
  const path = base === "" ? `/api/jobs/${id}/cancel` : `${base}/api/jobs/${id}/cancel`;
  const response = await pdfFetch(path, {
    method: "POST",
    headers: { ...saasAuthHeaders(accessToken) },
    signal: options?.signal,
  });
  if (response.status === 404) {
    return;
  }
  await ensureOk(response, "İptal isteği gönderilemedi.");
}

function mergeJobDownloadUrl(jobId: string): string {
  const id = encodeURIComponent(jobId);
  const base = API_BASE.replace(/\/$/, "");
  if (base === "") {
    return `/api/jobs/${id}/download`;
  }
  return `${base}/api/jobs/${id}/download`;
}

function shouldUseNativeMergeDownload(href: string): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  if (href.startsWith("/")) {
    return true;
  }
  try {
    return new URL(href).origin === window.location.origin;
  } catch {
    return false;
  }
}

/**
 * Birleştirilmiş PDF: aynı kökende tarayıcının doğrudan indirmesini kullanır (fetch+blob akışı büyük dosyalarda kesilebiliyor).
 * PDF API farklı kökende ise fetch + blob yedeği kullanılır.
 * Bearer ile çağrıda yeniden deneme yapılmaz — her yeniden istek çift indirme tetikleyebilir.
 */
export async function downloadMergeJob(
  jobId: string,
  fallbackName = "birleştirilmiş.pdf",
  accessToken?: string | null,
  options?: {
    signal?: AbortSignal;
    onBeforeReadBody?: () => void | Promise<void>;
    /** `false` → sonuç diske yazılmaz, yalnızca çağırana döndürülür. */
    deliver?: boolean;
  },
): Promise<ToolDownloadResult> {
  if (options?.signal?.aborted) {
    throw new DOMException("The operation was aborted.", "AbortError");
  }
  const href = mergeJobDownloadUrl(jobId);
  const fetchInit: RequestInit = {
    cache: "no-store",
    signal: options?.signal,
  };

  if (accessToken?.trim()) {
    const response = await pdfFetch(href, {
      headers: saasAuthHeaders(accessToken),
      ...fetchInit,
    });
    await throwIfEntitlementPaymentRequired(response);
    await ensureOk(response, "Birleştirilmiş dosya indirilemedi.");
    await options?.onBeforeReadBody?.();
    return triggerDownloadFromResponse(response, fallbackName, {
      retainBlob: true,
      deliver: options?.deliver,
    });
  }

  if (shouldUseNativeMergeDownload(href) && !options?.signal) {
    const a = document.createElement("a");
    a.href = href;
    a.download = fallbackName;
    a.rel = "noopener";
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return {};
  }

  const response = await pdfFetch(href, fetchInit);
  await throwIfEntitlementPaymentRequired(response);
  await ensureOk(response, "Birleştirilmiş dosya indirilemedi.");
  await options?.onBeforeReadBody?.();
  return triggerDownloadFromResponse(response, fallbackName, {
    retainBlob: true,
    deliver: options?.deliver,
  });
}

/**
 * Gated merge GET that returns the raw blob WITHOUT writing it to disk — used by
 * the "Paylaş" (Web Share API) flow, where the file is handed to the OS share
 * sheet instead of being saved. Consumes entitlement server-side exactly like a
 * download (same endpoint), so callers should treat it as one paid delivery.
 */
export async function fetchMergeJobBlob(
  jobId: string,
  fallbackName = "birleştirilmiş.pdf",
  accessToken?: string | null,
  options?: {
    signal?: AbortSignal;
    onBeforeReadBody?: () => void | Promise<void>;
  },
): Promise<{ blob: Blob; suggestedName: string }> {
  const href = mergeJobDownloadUrl(jobId);
  const response = await pdfFetch(href, {
    headers: accessToken?.trim() ? saasAuthHeaders(accessToken) : undefined,
    cache: "no-store",
    signal: options?.signal,
  });
  await throwIfEntitlementPaymentRequired(response);
  await ensureOk(response, "Birleştirilmiş dosya indirilemedi.");
  await options?.onBeforeReadBody?.();
  const blob = await response.blob();
  return { blob, suggestedName: extractFilename(response, fallbackName) };
}

/**
 * Gated result GET that returns the raw blob WITHOUT writing it to disk — the
 * result-store counterpart of `fetchMergeJobBlob`, used by the "Paylaş" (Web
 * Share API) flow for every non-merge tool. Hits the same gated download
 * endpoint, so it consumes entitlement server-side exactly like a download and
 * callers should treat it as one paid delivery. Throws
 * `EntitlementPaymentRequiredError` on 402 so the caller can open the upgrade modal.
 */
export async function fetchResultBlob(
  resultId: string,
  fallbackName: string,
  accessToken?: string | null,
  options?: {
    signal?: AbortSignal;
    onBeforeReadBody?: () => void | Promise<void>;
  },
): Promise<{ blob: Blob; suggestedName: string }> {
  const id = encodeURIComponent(resultId);
  const response = await pdfFetch(`${API_BASE}/api/pdf/result/${id}/download`, {
    headers: saasAuthHeaders(accessToken),
    cache: "no-store",
    signal: options?.signal,
  });
  await throwIfEntitlementPaymentRequired(response);
  await ensureOk(response, "Dosya indirilemedi.");
  await options?.onBeforeReadBody?.();
  const blob = await response.blob();
  return { blob, suggestedName: extractFilename(response, fallbackName) };
}

/**
 * Aynı kökende iframe + POST ile tamamlanma bazı tarayıcılarda hiç resolve olmuyor.
 * Bu sınıra kadar fetch + blob ile indirilir (çubuk kapanır, dosya gelir). Çok büyük çıktılarda bellek sınırına dikkat.
 */
const MAX_SAME_ORIGIN_FETCH_BYTES = 220 * 1024 * 1024;

function getPrimaryUploadFile(formData: FormData): File | null {
  const v = formData.get("file");
  return v instanceof File ? v : null;
}

export async function downloadFromApi(
  endpoint: string,
  formData: FormData,
  fallbackName: string,
  accessToken?: string | null,
  options?: {
    signal?: AbortSignal;
    onBeforeReadBody?: () => void | Promise<void>;
    /** `false` → sonuç diske yazılmaz, yalnızca çağırana döndürülür. */
    deliver?: boolean;
  },
): Promise<ToolDownloadResult> {
  if (options?.signal?.aborted) {
    throw new DOMException("The operation was aborted.", "AbortError");
  }
  appendSaasAccessToken(formData, accessToken);
  const url = buildToolApiUrl(endpoint);
  const upload = getPrimaryUploadFile(formData);
  const authInit = { headers: saasAuthHeaders(accessToken) };
  const preferFetch =
    shouldUseBrowserNativeDownload(url) &&
    (upload === null || (upload.size > 0 && upload.size <= MAX_SAME_ORIGIN_FETCH_BYTES));

  if (preferFetch) {
    const response = await pdfFetch(url, {
      method: "POST",
      body: formData,
      ...authInit,
      signal: options?.signal,
    });
    await throwIfEntitlementPaymentRequired(response);
    await ensureOk(response, "İşlem başarısız oldu.");
    await options?.onBeforeReadBody?.();
    return triggerDownloadFromResponse(response, fallbackName, {
      retainBlob: true,
      deliver: options?.deliver,
    });
  }

  if (shouldUseBrowserNativeDownload(url) && !options?.signal) {
    try {
      await postFormDataForFileDownload(url, formData);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      throw new Error(msg || "İşlem başarısız oldu.");
    }
    return {};
  }

  const response = await pdfFetch(url, {
    method: "POST",
    body: formData,
    ...authInit,
    signal: options?.signal,
  });
  await throwIfEntitlementPaymentRequired(response);
  await ensureOk(response, "İşlem başarısız oldu.");
  await options?.onBeforeReadBody?.();
  return triggerDownloadFromResponse(response, fallbackName, {
    retainBlob: true,
    deliver: options?.deliver,
  });
}

// ---------------------------------------------------------------------------
// Result store: POST → result_id; kredi düşümü GET /api/pdf/result/{id}/download başında (sunucu).
// GET /api/pdf/result/{id}/preview/… , thumbnail, hero, pdf
// ---------------------------------------------------------------------------

export type CompressResult = {
  result_id: string;
  filename: string;
  mime: string;
  size_bytes: number;
  has_thumbnail: boolean;
  /**
   * Entitlement decision produced by the Node-side entitlement engine and
   * relayed to the client verbatim. Optional so older backends that have not
   * been rolled forward yet keep returning a valid payload; the UI falls back
   * to the 402/403 gating on the download endpoint in that case.
   */
  saasGating?: SaaSGating | null;
};

export type ResultPreview = {
  result_id: string;
  filename: string;
  mime: string;
  size_bytes: number;
  has_thumbnail: boolean;
  thumbnail_url: string | null;
  /** @deprecated Ham epoch — tercihen `created_at_iso` */
  created_at?: number;
  created_at_iso?: string | null;
};

/** POST /api/compress — returns a result_id; no blob in this response. */
export async function compressToResult(
  formData: FormData,
  accessToken?: string | null,
  options?: { signal?: AbortSignal },
): Promise<CompressResult> {
  return postToolToResult("compress", formData, accessToken, {
    ...options,
    errorMessage: "Sıkıştırma başarısız oldu.",
  });
}

/** POST /api/split — same result-store shape as compress. */
export async function splitToResult(
  formData: FormData,
  accessToken?: string | null,
  options?: { signal?: AbortSignal },
): Promise<CompressResult> {
  return postToolToResult("split", formData, accessToken, {
    ...options,
    errorMessage: "PDF ayıklama başarısız oldu.",
  });
}

/**
 * Result-store JSON uç noktaları (`/api/{tool}`) — yanıt `result_id` taşır;
 * kredi indirimi indirme anında uygulanır.
 */
export async function postToolToResult(
  endpoint: string,
  formData: FormData,
  accessToken?: string | null,
  options?: { signal?: AbortSignal; errorMessage?: string },
): Promise<CompressResult> {
  const path = endpoint.replace(/^\//, "");
  appendSaasAccessToken(formData, accessToken);
  // TEK DENEME (retries = 1). Bu istek bir dosya yükleyip sunucuda PAHALI ve
  // TEKRARLANAMAZ bir dönüşüm başlatır: sonuç kaydı oluşturur, kotaya dokunur.
  //
  // Varsayılan 4 denemeyle, uzun süren bir dönüşümde bağlantı düşerse istemci
  // sessizce dosyayı baştan yükleyip dönüşümü YENİDEN başlatıyordu. Sunucu aynı
  // anda tek ağır işlem çalıştırdığı için denemeler birbirini bekliyor, kullanıcı
  // ilerleme çubuğunun sonunda dört kat uzun süre takılı kalıyor ve sunucu
  // gereksiz yere aynı işi dört kez yapıyordu.
  //
  // Tek denemeyle hata artık gizlenmiyor: kullanıcı net bir mesaj görüyor ve
  // isterse kendisi tekrar deniyor.
  const response = await pdfFetchWithRetry(
    `${API_BASE}/api/${path}`,
    {
      method: "POST",
      body: formData,
      headers: saasAuthHeaders(accessToken),
      signal: options?.signal,
    },
    1,
  );
  await ensureOk(response, options?.errorMessage ?? "İşlem başarısız oldu.");
  const data = (await response.json()) as CompressResult;
  return {
    result_id: data.result_id,
    filename: data.filename,
    mime: data.mime,
    size_bytes: data.size_bytes,
    has_thumbnail: data.has_thumbnail,
    saasGating: normaliseSaasGating(data.saasGating),
  };
}

/**
 * Shallow-validate an entitlement payload coming off the wire. Guards against
 * fields being absent (partial rollout) without leaking `undefined` into the
 * rest of the UI layer.
 */
function normaliseSaasGating(raw: unknown): SaaSGating | null {
  if (!raw || typeof raw !== "object") return null;
  const candidate = raw as Partial<SaaSGating>;
  if (typeof candidate.allowed !== "boolean" || typeof candidate.reason !== "string") {
    return null;
  }
  return {
    allowed: candidate.allowed,
    reason: candidate.reason as SaaSGating["reason"],
    remainingOps: typeof (candidate as Record<string, unknown>).remainingOps === "number" ? (candidate as Record<string, unknown>).remainingOps as number : 0,
  };
}

/** 402 with JSON body from the PDF worker (entitlement engine relay). */
export class EntitlementPaymentRequiredError extends Error {
  readonly saasGating: SaaSGating | null;

  constructor(saasGating: SaaSGating | null) {
    super("payment_required");
    this.name = "EntitlementPaymentRequiredError";
    this.saasGating = saasGating;
  }
}

/** PDF worker returns 402 + JSON; map to a typed error for the workspace UI. */
async function throwIfEntitlementPaymentRequired(response: Response): Promise<void> {
  if (response.status !== 402 && response.status !== 403) {
    return;
  }
  let g: SaaSGating | null = null;
  try {
    // 403 yalnız "araç planda kilitli" ise yükseltme akışına çevrilir (başka 403'ler olduğu gibi kalır).
    const j = (await response.clone().json()) as { saasGating?: unknown; error?: unknown };
    if (response.status === 403 && j.error !== "tool_not_allowed_on_plan") {
      return;
    }
    g = normaliseSaasGating(j.saasGating);
  } catch {
    if (response.status === 403) return;
  }
  throw new EntitlementPaymentRequiredError(g);
}

/** GET /api/pdf/result/{id}/preview — JSON metadata. Does not call checkAccess. */
export async function fetchResultPreview(
  resultId: string,
  accessToken?: string | null,
  options?: { signal?: AbortSignal },
): Promise<ResultPreview> {
  const id = encodeURIComponent(resultId);
  const response = await pdfFetch(`${API_BASE}/api/pdf/result/${id}/preview`, {
    headers: saasAuthHeaders(accessToken),
    cache: "no-store",
    signal: options?.signal,
  });
  await ensureOk(response, "Önizleme okunamadı.");
  return (await response.json()) as ResultPreview;
}

/**
 * GET /api/pdf/result/{id}/preview/thumbnail — returns an object URL for the
 * blurred PNG. Same-origin Bearer headers can't be attached to a plain
 * `<img src>`, so we fetch the image and wrap it in a blob URL. The caller
 * is responsible for revoking the URL with `URL.revokeObjectURL`.
 */
export async function fetchResultThumbnailBlobUrl(
  resultId: string,
  accessToken?: string | null,
  options?: { signal?: AbortSignal },
): Promise<string> {
  const id = encodeURIComponent(resultId);
  const response = await pdfFetchWithRetry(`${API_BASE}/api/pdf/result/${id}/preview/thumbnail`, {
    headers: saasAuthHeaders(accessToken),
    cache: "no-store",
    signal: options?.signal,
  });
  await ensureOk(response, "Önizleme görseli okunamadı.");
  const blob = await response.blob();
  return URL.createObjectURL(blob);
}

/** Large watermarked first-page PNG for gated-download preview modal. */
export async function fetchResultHeroPreviewBlobUrl(
  resultId: string,
  accessToken?: string | null,
  options?: { signal?: AbortSignal },
): Promise<string> {
  const id = encodeURIComponent(resultId);
  const response = await pdfFetchWithRetry(`${API_BASE}/api/pdf/result/${id}/preview/hero`, {
    headers: saasAuthHeaders(accessToken),
    cache: "no-store",
    signal: options?.signal,
  });
  await ensureOk(response, "Önizleme yüklenemedi.");
  const blob = await response.blob();
  return URL.createObjectURL(blob);
}

/** Tam çıktı PDF (inline, kota düşmez) — yalnızca PDF mime için; Word/Excel vb. 404 döner. */
export async function fetchResultPdfBlobUrl(
  resultId: string,
  accessToken?: string | null,
  options?: { signal?: AbortSignal },
): Promise<string> {
  const id = encodeURIComponent(resultId);
  const response = await pdfFetchWithRetry(`${API_BASE}/api/pdf/result/${id}/preview/pdf`, {
    headers: saasAuthHeaders(accessToken),
    cache: "no-store",
    signal: options?.signal,
  });
  await ensureOk(response, "Önizleme PDF okunamadı.");
  const blob = await response.blob();
  return URL.createObjectURL(blob);
}

export async function fetchMergeJobHeroPreviewBlobUrl(
  jobId: string,
  accessToken?: string | null,
  options?: { signal?: AbortSignal },
): Promise<string> {
  const id = encodeURIComponent(jobId);
  const response = await pdfFetchWithRetry(`${API_BASE}/api/jobs/${id}/preview/hero`, {
    headers: saasAuthHeaders(accessToken),
    cache: "no-store",
    signal: options?.signal,
  });
  await ensureOk(response, "Önizleme görseli okunamadı.");
  const blob = await response.blob();
  return URL.createObjectURL(blob);
}

export async function fetchMergeJobPdfBlobUrl(
  jobId: string,
  accessToken?: string | null,
  options?: { signal?: AbortSignal },
): Promise<string> {
  const id = encodeURIComponent(jobId);
  const response = await pdfFetchWithRetry(`${API_BASE}/api/jobs/${id}/preview/pdf`, {
    headers: saasAuthHeaders(accessToken),
    cache: "no-store",
    signal: options?.signal,
  });
  await ensureOk(response, "Önizleme PDF okunamadı.");
  const blob = await response.blob();
  return URL.createObjectURL(blob);
}

export type DownloadResultOutcome =
  | { status: "ok"; download: ToolDownloadResult }
  | { status: "payment_required"; saasGating?: SaaSGating | null }
  | { status: "forbidden" };

/**
 * GET /api/pdf/result/{id}/download — the first access-gated call in the
 * product. We handle the three outcomes the gate can produce and let the
 * caller translate them into UI (alert, modal, upgrade CTA, etc.).
 *
 * GET öncesi sunucu ``entitlement_consume`` ile kotayı düşürür.
 *
 *   200 → file stream, triggers a browser download.
 *   402 → access denied; UI shows `alert("Upgrade required")` for now.
 *   403 → foreign owner (or server-side ownership mismatch); UI alerts.
 */
export async function downloadResult(
  resultId: string,
  fallbackName: string,
  accessToken?: string | null,
  options?: {
    signal?: AbortSignal;
    clientDownloadName?: string;
    /** After 200 OK, before reading the response body — used to create a pending `download_logs` row at stream start. */
    onBeforeReadBody?: () => void | Promise<void>;
    /** `false` → sonuç diske yazılmaz, yalnızca çağırana döndürülür. */
    deliver?: boolean;
  },
): Promise<DownloadResultOutcome> {
  const id = encodeURIComponent(resultId);
  const response = await pdfFetch(`${API_BASE}/api/pdf/result/${id}/download`, {
    headers: saasAuthHeaders(accessToken),
    cache: "no-store",
    signal: options?.signal,
  });
  if (response.status === 402) {
    let g: SaaSGating | null = null;
    try {
      const j = (await response.json()) as { saasGating?: unknown };
      g = normaliseSaasGating(j.saasGating);
    } catch {
      /* ignore */
    }
    return { status: "payment_required", saasGating: g };
  }
  if (response.status === 403) {
    try {
      await response.text();
    } catch {
      /* ignore */
    }
    return { status: "forbidden" };
  }
  await ensureOk(response, "Dosya indirilemedi.");
  await options?.onBeforeReadBody?.();
  const download = await triggerDownloadFromResponse(response, fallbackName, {
    retainBlob: true,
    clientDownloadName: options?.clientDownloadName,
    deliver: options?.deliver,
  });
  return { status: "ok", download };
}

// ─── Misafir PDF Sıkıştır (üye olmayan: günde 1 hak) ──────────────────────────────
// Üyelerin akışı (`/api/compress/start`) oturum jetonu ister; misafirin oturumu yok. Sunucu
// işlemi maliyetli olduğundan hak BAŞLANGIÇTA düşer, işlem hata verirse iade edilir.
// Sonuç, hazırlayana özel `dl` jetonuyla saklanır (PDF Düzenle'nin misafir modeliyle aynı).

export type GuestCompressAllowance = {
  used: number;
  limit: number;
  remaining: number;
  resetAt: string;
  maxMB: number;
};

/** Misafirin günlük hakkı doldu (`daily_limit`) ya da bugünkü toplam misafir kapasitesi doldu (`capacity`). */
export class GuestCompressLimitError extends Error {
  readonly reason: "daily_limit" | "capacity";
  readonly allowance: GuestCompressAllowance | null;
  constructor(reason: "daily_limit" | "capacity", allowance: GuestCompressAllowance | null, message: string) {
    super(message);
    this.name = "GuestCompressLimitError";
    this.reason = reason;
    this.allowance = allowance;
  }
}

export type GuestCompressJob = {
  status: string;
  message: string;
  percent: number;
  ready: boolean;
  error: string | null;
  result_id: string | null;
  filename: string | null;
  size_bytes: number | null;
};

export async function getGuestCompressAllowance(): Promise<GuestCompressAllowance | null> {
  try {
    const response = await fetch(`${API_BASE}/api/guest-compress/allowance`);
    if (!response.ok) return null;
    return (await response.json()) as GuestCompressAllowance;
  } catch {
    return null;
  }
}

export async function startGuestCompress(
  file: File,
  opts: { quality: "auto" | "low" | "medium"; targetKb: number; allowRasterize: boolean },
): Promise<{ jobId: string; dl: string; allowance: GuestCompressAllowance }> {
  const form = new FormData();
  form.append("file", file);
  form.append("quality", opts.quality);
  if (opts.targetKb > 0) {
    form.append("target_kb", String(opts.targetKb));
    if (opts.allowRasterize) form.append("allow_rasterize", "1");
  }
  const response = await pdfFetch(`${API_BASE}/api/guest-compress/start`, { method: "POST", body: form });
  if (response.status === 429) {
    let body: Record<string, unknown> = {};
    try {
      body = await response.json();
    } catch {
      /* ignore */
    }
    const reason = body.error === "capacity" ? "capacity" : "daily_limit";
    const allowance = typeof body.limit === "number" ? (body as unknown as GuestCompressAllowance) : null;
    throw new GuestCompressLimitError(reason, allowance, String(body.detail ?? "Günlük hak doldu."));
  }
  if (!response.ok) {
    let msg = "Sıkıştırma başlatılamadı.";
    try {
      const j = await response.json();
      if (j?.detail) msg = String(j.detail);
    } catch {
      /* varsayılan */
    }
    throw new Error(msg);
  }
  const j = (await response.json()) as { job_id: string; dl: string; allowance: GuestCompressAllowance };
  return { jobId: j.job_id, dl: j.dl, allowance: j.allowance };
}

export async function getGuestCompressJob(jobId: string, dl: string): Promise<GuestCompressJob> {
  const response = await pdfFetch(
    `${API_BASE}/api/guest-compress/jobs/${encodeURIComponent(jobId)}?dl=${encodeURIComponent(dl)}`,
  );
  if (!response.ok) throw Object.assign(new Error("İşlem durumu okunamadı."), { status: response.status });
  return (await response.json()) as GuestCompressJob;
}

export async function downloadGuestCompress(resultId: string, dl: string): Promise<Blob> {
  const response = await pdfFetch(
    `${API_BASE}/api/guest-compress/result/${encodeURIComponent(resultId)}/download?dl=${encodeURIComponent(dl)}`,
  );
  if (!response.ok) throw new Error("Sonuç indirilemedi.");
  return response.blob();
}
