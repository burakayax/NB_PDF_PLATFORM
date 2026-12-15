import { fetchAdminSettings, putAdminSettingsPatches } from "../../api/admin";

/** "site.settings" kaydı hiç yoksa kullanılan başlangıç (Site ayarları sekmesiyle aynı). */
export const SITE_SETTINGS_BASE = {
  theme: "dark",
  defaultLanguage: "en",
  analyticsEnabled: true,
  freeDailyLimitDisplay: 5,
  betaFeatures: {} as Record<string, boolean>,
};

export function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

/** Sunucudan gelen ham hata metnini Patron'un okuyacağı bir cümleye çevirir. */
export function plainError(e: unknown, fallback = "Kaydedilemedi. Birkaç saniye sonra tekrar deneyin."): string {
  const raw = e instanceof Error ? e.message : "";
  if (!raw) return fallback;
  try {
    const j = JSON.parse(raw) as { message?: unknown; error?: unknown };
    const m = typeof j.message === "string" ? j.message : typeof j.error === "string" ? j.error : "";
    if (m) return m;
  } catch {
    /* ham metin */
  }
  return raw.length > 160 || raw.startsWith("<") ? fallback : raw;
}

/** Taze "site.settings" okur (başka sekmelerin yazdığını ezmemek için her kayıttan önce). */
export async function readSiteSettingsFresh(accessToken: string): Promise<Record<string, unknown>> {
  const all = await fetchAdminSettings(accessToken);
  return { ...SITE_SETTINGS_BASE, ...asRecord(all["site.settings"]) };
}

export async function writeSiteSettings(accessToken: string, next: Record<string, unknown>): Promise<void> {
  await putAdminSettingsPatches(accessToken, { "site.settings": next });
}

/** Taze "global.flags" okur. */
export async function readFlagsFresh(accessToken: string): Promise<Record<string, unknown>> {
  const all = await fetchAdminSettings(accessToken);
  return { ...asRecord(all["global.flags"]) };
}
