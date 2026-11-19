import { isIP } from "node:net";
import { timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { verifyAccessToken } from "../lib/jwt.js";
import { logSuspiciousActivity } from "../lib/app-logger.js";
import { appendLogLine } from "../lib/file-log.js";
import { resolveRoleFromEmail } from "../lib/role-policy.js";
import {
  apiRateLimitForRequest,
  getApiSecurityResolved,
  logicalApiPath,
  isSessionRefreshRequest,
  rateLimitCountsTowardAbuseBlock,
  rateLimitTierForRequest,
} from "../lib/api-security-settings.js";
import { requireAuth } from "./auth.middleware.js";

/** Express req.ip / socket; proxy güvenilirse X-Forwarded-For ile uyumludur. */
/**
 * Ödeme sağlayıcısına (PayTR) bildirilecek gerçek ziyaretçi IP'si.
 * NEDEN: Site Cloudflare arkasında; TRUST_PROXY=1 iken `request.ip` Cloudflare kenar adresi çıkar.
 * PayTR canlı modda ödeme sayfasını bildirilen IP ile açılana kadar bağlar, uyuşmazsa "sayfa geçersiz" der.
 * Cloudflare'in eklediği `CF-Connecting-IP` varsa o kullanılır (geçerli IP biçimindeyse); yoksa `request.ip`.
 */
export function getPaymentClientIp(request: Request): string {
  const cf = request.headers["cf-connecting-ip"];
  const v = typeof cf === "string" ? cf.trim() : "";
  if (v && isIP(v) !== 0) return v;
  return getClientIp(request);
}

export function getClientIp(request: Request): string {
  const raw = request.ip || request.socket?.remoteAddress || "";
  return String(raw).replace(/^::ffff:/, "") || "unknown";
}

/**
 * PDF API'den (nb-pdf-api) gelen sunucular arası çağrı mı?
 *
 * NEDEN: `saas_gate.py` kullanıcının token'ını doğrulamak için Node'a HTTP atar.
 * Bu istek tarayıcıdan değil PDF API sürecinden çıktığı için `getClientIp` TÜM
 * kullanıcılar için AYNI adresi görür (Render çıkış IP'si). IP başına dakikalık
 * limit böylece kullanıcı başına değil, tüm platform için ortak bir tavana
 * dönüşüyordu; eşik aşılınca `abuseBlockMiddleware` o IP'yi 60 dakika bloklayıp
 * giriş yapmış HERKESİN işlemini düşürüyordu.
 *
 * IP allowlist ÇÖZÜM DEĞİL: Render çıkış adresleri müşteriler arasında paylaşılan
 * bir /24 aralığından dağıtılır ve hangi adresten çıkılacağı garanti edilmez
 * (bkz. Render "Outbound IP Addresses" dokümanı).
 *
 * Sır TANIMLI DEĞİLSE her zaman false döner — yani yapılandırma eksikse muafiyet
 * de yoktur (fail-closed). Karşılaştırma zamanlama saldırılarına karşı
 * `timingSafeEqual` ile sabit zamanlıdır.
 */
export function requestHasInternalServiceSecret(request: Request): boolean {
  const expected = (process.env.INTERNAL_SERVICE_SECRET ?? "").trim();
  if (!expected) {
    return false;
  }
  const raw = request.headers["x-internal-secret"];
  const provided = (Array.isArray(raw) ? raw[0] : raw ?? "").trim();
  if (!provided) {
    return false;
  }
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  // timingSafeEqual uzunluklar farklıysa fırlatır; önce uzunluğu eşitle ki
  // "yanlış uzunluk" ile "yanlış içerik" ayırt edilemesin.
  if (a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(a, b);
}

/** Bearer JWT ile gelen gerçek ADMIN istekleri dakikalık limitten muaf (panel / geliştirme). */
async function requestHasAdminBearer(request: Request): Promise<boolean> {
  const header = request.headers.authorization ?? "";
  if (!header.startsWith("Bearer ")) {
    return false;
  }
  const token = header.slice("Bearer ".length).trim();
  if (!token) {
    return false;
  }
  try {
    const payload = verifyAccessToken(token);
    return resolveRoleFromEmail(payload.email) === "ADMIN";
  } catch {
    return false;
  }
}

/**
 * Hız sınırı / kötüye kullanım kimliği: geçerli erişim anahtarı varsa KULLANICI (`u:<id>`),
 * yoksa (misafir, giriş, kayıt) IP. Böylece ortak IP'den (ofis, mobil operatör) giren giriş
 * yapmış kullanıcılar birbirinin kotasını yemez; IP sayacı yalnız misafire uygulanır.
 */
export function rateLimitIdentity(request: Request): { id: string; authed: boolean } {
  const header = request.headers.authorization ?? "";
  if (header.startsWith("Bearer ")) {
    const token = header.slice("Bearer ".length).trim();
    if (token) {
      try {
        const payload = verifyAccessToken(token);
        if (payload.sub) {
          return { id: `u:${payload.sub}`, authed: true };
        }
      } catch {
        /* geçersiz anahtar → misafir sayılır */
      }
    }
  }
  return { id: getClientIp(request), authed: false };
}

// ══════════════════════════════════════════════════════════════════════════════
// Redis-backed abuse store (falls back to in-memory when REDIS_URL is not set)
// ══════════════════════════════════════════════════════════════════════════════

const ABUSE_VIOLATION_WINDOW_MS = 60 * 60 * 1000; // 1 hour
const REDIS_KEY_PREFIX = "abuse:";

// Lazy Redis client — initialised once on first use.
let _redisClient: any = null;
let _redisAvailable: boolean | null = null;

async function getRedis(): Promise<any | null> {
  if (_redisAvailable === false) return null;
  if (_redisClient !== null) return _redisClient;

  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl) {
    _redisAvailable = false;
    return null;
  }

  try {
    const { createClient } = await import("redis");
    const client = createClient({ url: redisUrl });
    client.on("error", (err: Error) => {
      appendLogLine(JSON.stringify({ ts: new Date().toISOString(), kind: "security", level: "warn", message: "abuse-store Redis error", detail: err.message }));
    });
    await client.connect();
    _redisClient = client;
    _redisAvailable = true;
    appendLogLine(JSON.stringify({ ts: new Date().toISOString(), kind: "startup", level: "info", message: "abuse-store Redis connected — abuse tracking is persistent" }));
    return _redisClient;
  } catch (err: any) {
    _redisAvailable = false;
    appendLogLine(JSON.stringify({ ts: new Date().toISOString(), kind: "startup", level: "warn", message: "abuse-store Redis unavailable — falling back to in-memory abuse tracking", detail: err?.message }));
    return null;
  }
}

// ─── In-memory fallback ────────────────────────────────────────────────────────

type AbuseState = {
  rateLimitHits: number;
  windowStart: number;
  blockedUntil: number;
};

const abuseByIp = new Map<string, AbuseState>();

function pruneAbuseMap() {
  if (abuseByIp.size < 5000) return;
  const now = Date.now();
  for (const [ip, s] of abuseByIp) {
    if (s.blockedUntil < now && now - s.windowStart > ABUSE_VIOLATION_WINDOW_MS) {
      abuseByIp.delete(ip);
    }
  }
}

// ─── Storage abstraction ───────────────────────────────────────────────────────

async function readAbuseState(ip: string): Promise<AbuseState | null> {
  const redis = await getRedis();
  if (redis) {
    try {
      const raw = await redis.get(`${REDIS_KEY_PREFIX}${ip}`);
      if (!raw) return null;
      return JSON.parse(raw) as AbuseState;
    } catch {
      // Redis read failure — degrade to in-memory
    }
  }
  return abuseByIp.get(ip) ?? null;
}

async function writeAbuseState(ip: string, state: AbuseState): Promise<void> {
  const redis = await getRedis();
  if (redis) {
    try {
      // Keep the Redis key alive for 2× the violation window so it auto-expires.
      const ttlSeconds = Math.ceil((ABUSE_VIOLATION_WINDOW_MS * 2) / 1000);
      await redis.set(`${REDIS_KEY_PREFIX}${ip}`, JSON.stringify(state), { EX: ttlSeconds });
      return;
    } catch {
      // Redis write failure — fall through to in-memory
    }
  }
  pruneAbuseMap();
  abuseByIp.set(ip, state);
}

async function readBlockedUntil(ip: string): Promise<number> {
  const s = await readAbuseState(ip);
  return s?.blockedUntil ?? 0;
}

// ═══════════════════════════════════════════════════════════════════════════════
// Public abuse tracking API
// ═══════════════════════════════════════════════════════════════════════════════

async function recordRateLimitViolation(ip: string, abuseThreshold: number, abuseBlockMinutes: number) {
  const now = Date.now();
  let s = await readAbuseState(ip);
  if (!s || now - s.windowStart > ABUSE_VIOLATION_WINDOW_MS) {
    s = { rateLimitHits: 0, windowStart: now, blockedUntil: 0 };
  }
  s.rateLimitHits += 1;
  if (s.rateLimitHits >= abuseThreshold) {
    s.blockedUntil = now + abuseBlockMinutes * 60 * 1000;
    logSuspiciousActivity({
      type: "ip_blocked",
      ip,
      detail: `rate_limit_hits=${s.rateLimitHits} window_hours=1`,
    });
  }
  await writeAbuseState(ip, s);
}

/** Tekrarlı rate limit ihlallerinden sonra IP geçici blok. */
export async function abuseBlockMiddleware(request: Request, response: Response, next: NextFunction) {
  // Sunucular arası çağrılar bloğa TAKILMAZ. Blok IP bazlı olduğu ve PDF API
  // tek bir IP'den çıktığı için, aksi halde tek bir taşkın kullanıcı giriş
  // yapmış tüm kullanıcıları 60 dakika dışarıda bırakabiliyordu.
  if (requestHasInternalServiceSecret(request)) {
    next();
    return;
  }
  // Oturum yenileme bloktan muaf: geçerli imzalı çerez ister, ucuzdur; blok yüzünden
  // kullanıcıyı sessizce oturumdan düşürmek (ortak IP'de herkesi) kabul edilemez.
  if (isSessionRefreshRequest(request)) {
    next();
    return;
  }
  const ip = getClientIp(request);
  const blockedUntil = await readBlockedUntil(rateLimitIdentity(request).id);
  const now = Date.now();
  if (blockedUntil > now) {
    logSuspiciousActivity({
      type: "blocked_request",
      ip,
      path: request.originalUrl?.split("?")[0],
      method: request.method,
      detail: "abuse_block_active",
    });
    response.status(429).json({ message: "Çok fazla istek. Lütfen daha sonra tekrar deneyin." });
    return;
  }
  next();
}

export const globalApiLimiter = rateLimit({
  windowMs: 60 * 1000,
  // `skip` express-rate-limit'in allowlist için önerdiği mekanizmadır.
  // Sunucular arası çağrılar IP sayacından muaf: aksi halde tek paylaşılan
  // çıkış IP'si tüm kullanıcıları ortak tavana sokuyor (bkz.
  // requestHasInternalServiceSecret). Kullanıcı bazlı koruma kaybolmaz —
  // kota/entitlement kontrolleri token üzerinden ayrıca uygulanır.
  // DİKKAT: her iki kontrol de AWAIT edilmeli. `a() || b()` biçiminde yazılırsa
  // `b()` bir Promise döndürdüğü için ifade `a()` false olduğunda bile HER ZAMAN
  // truthy olur ve limit tüm istekler için sessizce devre dışı kalır.
  skip: async (request) => {
    if (requestHasInternalServiceSecret(request)) {
      return true;
    }
    return await requestHasAdminBearer(request);
  },
  limit: async (req) => {
    const cfg = await getApiSecurityResolved();
    return apiRateLimitForRequest(req, cfg);
  },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    const who = rateLimitIdentity(req);
    const base = who.authed ? who.id : ipKeyGenerator(who.id);
    return `${base}:${rateLimitTierForRequest(req)}`;
  },
  message: { message: "Çok fazla istek gönderildi. Lütfen kısa süre sonra tekrar deneyin." },
  handler: async (request, response, _next, options) => {
    const cfg = await getApiSecurityResolved();
    const ip = getClientIp(request);
    logSuspiciousActivity({
      type: "rate_limit_exceeded",
      ip,
      path: request.originalUrl?.split("?")[0],
      method: request.method,
      userAgent: request.headers["user-agent"] as string | undefined,
      detail: `limit=${options.limit}`,
    });
    if (rateLimitCountsTowardAbuseBlock(request)) {
      await recordRateLimitViolation(rateLimitIdentity(request).id, cfg.abuseThreshold, cfg.abuseBlockMinutes);
    }
    response.status(options.statusCode ?? 429).json(options.message ?? { message: "Too many requests." });
  },
});

/**
 * Giriş yapmış kullanıcılar için IP başına YÜKSEK tavan (güvenlik ağı).
 *
 * Kullanıcı kimlikli sayım normal kullanıcıyı korur; ama çok sayıda hesap açan biri her hesapta ayrı
 * kota alır. Bu tavan tek bir IP'den gelen TOPLAM giriş yapmış trafiği sınırlar. Değer, ortak IP'li
 * (ofis/okul/operatör) çok kullanıcıyı da rahatça taşıyacak kadar yüksektir. Misafirler zaten IP ile
 * sayıldığı için burada atlanır.
 */
export const IP_CEILING_PER_MINUTE = 1000;

export const authedIpCeilingLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: IP_CEILING_PER_MINUTE,
  standardHeaders: false,
  legacyHeaders: false,
  skip: async (request) => {
    if (requestHasInternalServiceSecret(request)) return true;
    if (!rateLimitIdentity(request).authed) return true;
    return await requestHasAdminBearer(request);
  },
  keyGenerator: (req) => `ip-ceiling:${ipKeyGenerator(getClientIp(req))}`,
  handler: (request, response) => {
    logSuspiciousActivity({
      type: "rate_limit_exceeded",
      ip: getClientIp(request),
      path: request.originalUrl?.split("?")[0],
      method: request.method,
      userAgent: request.headers["user-agent"] as string | undefined,
      detail: `ip_ceiling=${IP_CEILING_PER_MINUTE}`,
    });
    response.status(429).json({ message: "Bu ağdan çok fazla istek geliyor. Lütfen kısa süre sonra tekrar deneyin." });
  },
});

/** iyzico callback uçları için ayrı rate limit: 60 istek/dakika/IP (HMAC doğrulaması CPU'ya pahalı). */
export const paymentCallbackLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => ipKeyGenerator(getClientIp(req)),
  message: { message: "Çok fazla ödeme callback isteği. Lütfen kısa süre sonra tekrar deneyin." },
});

/** Kimlik gerektirmeyen uçlar (auth akışı, sağlık, plan listesi, iletişim). */
export function isPublicApiPath(method: string, path: string): boolean {
  const p = path.replace(/\/+$/, "") || "/";
  if (p === "/health" || p === "/health/db") return true;
  if (p === "/subscription/plans" && method === "GET") return true;
  if (p.startsWith("/public/") && method === "GET") return true;
  // Araç videosu üretim iş akışı: oturum yok, TOOL_REEL_FACTORY_KEY ile kendi yetkisini denetler.
  if (p.startsWith("/tool-reel-factory/")) return true;
  if (p === "/analytics/page-view" && method === "POST") return true;
  // Kullanıcı yolculuğu olayları (üye-ol daveti, kota duvarı, ödeme adımları) —
  // misafirin JWT'si yoktur; page-view ile aynı istisna gerekir, yoksa her
  // misafir olayı bu global kapıda 401 ile sessizce düşer (attachOptionalAuth
  // route seviyesinde doğruydu ama bu global liste ayrı ve öncelikliydi).
  if (p === "/analytics/event" && method === "POST") return true;
  /**
   * Araç puanlama — puan verenlerin cogu uye DEGIL, araci kullanip cikan
   * ziyaretci. Uyelik sarti toplanacak veriyi yok ederdi. Kotuye kullanim
   * oy basina tekillestirme ve saatlik hiz siniriyla kisitlanir.
   */
  if (p.startsWith("/tool-rating")) return true;
  // Araç asistanı: ziyaretçi robotu — anlayamadığı cümleyi yazar, öğretilmiş kuralları okur.
  if (p === "/assistant/miss" && method === "POST") return true;
  if (p === "/assistant/rules" && method === "GET") return true;
  if (p === "/contact" && method === "POST") return true;
  // Abonelikten çıkış — token ile yetkilendirilir (JWT gerekmez; e-postadan tıklanır).
  if (p === "/email/unsubscribe") return true;
  // PDF Düzenle indirme sayacı — dahili FastAPI çağrısı; X-Internal-Secret ile
  // yetkilenir (kullanıcı JWT'si yok, misafir de sayılır). Controller secret'ı doğrular.
  if (p === "/entitlement/internal/editor-download" && method === "POST") return true;
  if (p === "/entitlement/internal/output-record" && method === "POST") return true;
  // Misafir PDF Sıkıştır köprüsü (FastAPI → Node): kendi X-Internal-Secret kontrolü controller'da.
  if (p === "/entitlement/internal/guest-compress/config" && method === "GET") return true;
  if (p === "/entitlement/internal/guest-compress/usage" && method === "POST") return true;
  if (p === "/entitlement/internal/service-event" && method === "POST") return true;
  // Gecelik özet (GitHub Actions): JWT yok; kendi Bearer token (NIGHTLY_SUMMARY_TOKEN) kontrolü controller'da.
  if (p === "/internal/nightly-summary" && method === "GET") return true;
  // Yapay zekâ ajanları (GitHub Actions): JWT yok; kendi Bearer token (AGENT_DATA_TOKEN) kontrolü controller'da.
  if ((p === "/internal/agent/gsc" || p === "/internal/agent/social-posts") && method === "GET") return true;
  if (p === "/internal/agent/mail" && method === "POST") return true;
  if (p.startsWith("/auth/")) {
    if (p === "/auth/register" && method === "POST") return true;
    if ((p === "/auth/login" || p === "/auth/nbadmin") && method === "POST") return true;
    if (p === "/auth/refresh" && method === "POST") return true;
    // Yönetici girişinin 2. adımı: oturum henüz yok; "bekleyen doğrulama" belirteci + e-posta kodu ile çalışır.
    if ((p === "/auth/admin-2fa/verify" || p === "/auth/admin-2fa/resend") && method === "POST") return true;
    if (p === "/auth/logout" && method === "POST") return true;
    if (p === "/auth/google" && method === "GET") return true;
    if (p === "/auth/google/callback" && method === "GET") return true;
    if (p === "/auth/google/complete" && method === "POST") return true;
    // TikTok bağlantısının geri dönüşü: tarayıcı TikTok'tan yönetici anahtarı olmadan gelir.
    // Koruma imzalı, 10 dakikalık `state` ile yapılır (bkz. tiktok.routes.ts).
    if (p === "/auth/tiktok/callback" && method === "GET") return true;
    // Pinterest bağlantısının geri dönüşü: aynı şekilde imzalı state ile korunur.
    if (p === "/auth/pinterest/callback" && method === "GET") return true;
    if (p === "/auth/verify-email" && method === "GET") return true;
    if (p.startsWith("/auth/forgot-password/") && method === "POST") return true;
  }
  if (p === "/payment/callback" && method === "POST") return true;
  if (p === "/payment/paytr-notify" && method === "POST") return true;
  if (p === "/payments/callback" && method === "POST") return true;
  if (p === "/payments/pricing" && method === "GET") return true;
  if (p === "/team/invite/preview" && method === "GET") return true;
  /**
   * İmza bağlantısı — imzalayacak kişinin hesabı YOKTUR; kimlik, e-postasına
   * giden tahmin edilemez tek kullanımlık anahtarla kurulur. Anahtarın kendisi
   * saklanmaz, yalnız özeti tutulur; rota ayrıca hız sınırlıdır.
   */
  if (p.startsWith("/sign/")) return true;
  return false;
}

/**
 * /api altında JWT zorunluluğu; istisnalar `isPublicApiPath` ile.
 * Sıra: abuseBlock → globalApiLimiter → requireJwtUnlessPublic → rotalar.
 */
export function requireJwtUnlessPublic(request: Request, response: Response, next: NextFunction) {
  const path = logicalApiPath(request);
  if (isPublicApiPath(request.method, path)) {
    next();
    return;
  }
  requireAuth(request, response, next);
}
