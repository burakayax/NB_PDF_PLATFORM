import type { Request, Response, NextFunction } from "express";
import { getSetting } from "../../lib/site-config.service.js";
import { SITE_SETTING_KEYS } from "../../lib/site-setting-keys.js";

/**
 * Geliştirici API'si kill-switch'i — `global.flags.featureFlags.apiDisabled`.
 *
 *   === false  → API AÇIK (yönetici bilinçle açmış).
 *   true / yok / hata → API KAPALI (güvenli varsayılan; kod silinmedi, kenarda bekliyor).
 *
 * Okuma, site-config'in kısa ömürlü (15 sn) bellek önbelleğinden geçer: her istek DB'ye gitmez,
 * yönetici değiştirince en geç ~15 sn içinde etkili olur (aynı süreçte anında).
 */
export async function isApiEnabled(): Promise<boolean> {
  try {
    const raw = await getSetting(SITE_SETTING_KEYS.GLOBAL_FLAGS);
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
      const ff = (raw as Record<string, unknown>).featureFlags;
      if (ff && typeof ff === "object" && !Array.isArray(ff)) {
        return (ff as Record<string, unknown>).apiDisabled === false;
      }
    }
  } catch {
    /* okuma hatası → kapalı */
  }
  return false;
}

/**
 * `/v1` yolunun EN ÖNÜNE konur (IP bloğu, gövde ayrıştırma, dosya yükleme, anahtar doğrulama,
 * openapi.json hiçbirinden önce). Kapalıyken yalnız bayrak okunur; başka hiçbir iş yapılmaz.
 * Yanıt bilgi sızdırmayan kısa 404 — "burada bir API var" ipucu vermez, tarayıcı botlarına
 * rastgele bir bulunamadı yolu gibi görünür.
 */
export async function requireApiEnabled(_req: Request, res: Response, next: NextFunction): Promise<void> {
  if (await isApiEnabled()) {
    next();
    return;
  }
  res.status(404).type("application/json").send('{"error":"not_found"}');
}

/** Anahtar OLUŞTURMA kapıdan geçer; liste/iptal serbest (var olan anahtarlar iptal edilebilsin). */
export async function requireApiEnabledForKeyCreation(_req: Request, res: Response, next: NextFunction): Promise<void> {
  if (await isApiEnabled()) {
    next();
    return;
  }
  res.status(503).json({ error: "api_disabled", message: "API erişimi şu anda kapalı." });
}
