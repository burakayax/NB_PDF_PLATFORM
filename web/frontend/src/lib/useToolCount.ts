import { useOptionalSettings } from "../contexts/SettingsContext";
import { TOOLS } from "./toolCatalog";
import { ARAC_SAYISI, TOPLAM_ARAC_SAYISI, TOOL_SLUGS } from "../seo/seoLight.mjs";
import { PHOTO_TOOL_SLUGS } from "../seo/photoTools.mjs";
import { VIDEO_TOOL_SLUGS } from "../seo/videoTools.mjs";

/**
 * Sitede şu an kullanılabilir araç sayısı — ekranda ÇALIŞMA ANINDA hesaplanır.
 *
 * Araç listesinden (yapay zekâ araçları DAHİL) şu düşülür:
 *  - panelden kapatılan araçlar (TOOLS.config.disabledFeatures, veritabanındaki ayar);
 * Panelden bir aracı kapatınca sayı yeniden yayın yapmadan değişir.
 * Ayar henüz gelmediyse / SettingsProvider yoksa derleme zamanı değeri (ARAC_SAYISI) gösterilir.
 */
const PHOTO_SET = new Set<string>([...PHOTO_TOOL_SLUGS, ...VIDEO_TOOL_SLUGS]);

function countSlugs(disabled: Set<string> | null, onlyNonPhoto: boolean): number {
  return TOOL_SLUGS.filter((s) => !(onlyNonPhoto && PHOTO_SET.has(s)) && !(disabled && disabled.has(s))).length;
}

function useDisabled(): Set<string> | null {
  const settings = useOptionalSettings();
  if (!settings || !settings.runtimeHydrated || settings.error) return null;
  return new Set(settings.TOOLSPublic.disabledFeatures);
}

/**
 * TOPLAM araç sayısı (fotoğraf araçları dahil): "toplam X araç" diyen yerler bunu kullanır.
 * Ayar gelmeden önceki değer (derleme zamanı) ile gelen değer aynı kaynaktan türer; kapatılan araç
 * yokken sayı değişmez (sayfada atlama olmaz).
 */
export function useToolCount(): number {
  const disabled = useDisabled();
  return disabled ? countSlugs(disabled, false) : TOPLAM_ARAC_SAYISI;
}

/** PDF aracı sayısı (fotoğraf araçları hariç): "PDF Aracı" yazan yerler bunu kullanır. */
export function usePdfToolCount(): number {
  const disabled = useDisabled();
  return disabled ? countSlugs(disabled, true) : ARAC_SAYISI;
}

/** Ana sayfadaki grup etiketleri: PDF ve belge / fotoğraf / video ve ses. Üçünün toplamı `useToolCount`. */
export function useToolGroupCounts(): { pdf: number; photo: number; video: number } {
  const disabled = useDisabled();
  const open = (slugs: readonly string[]) => slugs.filter((s) => !disabled?.has(s)).length;
  return { pdf: usePdfToolCount(), photo: open(PHOTO_TOOL_SLUGS), video: open(VIDEO_TOOL_SLUGS) };
}

/**
 * Üyeliksiz (misafirin kullanabildiği) araç sayısı — katalogdaki `free` işaretinden, panelden
 * kapatılanlar düşülerek çalışma anında hesaplanır. Ayar gelmediyse kapatılan yok sayılır.
 */
export function useGuestToolCount(): number {
  const disabled = new Set(useOptionalSettings()?.TOOLSPublic.disabledFeatures ?? []);
  return TOOLS.filter((t) => t.free && !disabled.has(t.id)).length;
}

/** Metindeki `{toolCount}` ve `{freeCount}` yer tutucularını gerçek sayıyla değiştirir. */
export const fillToolCount = (text: string, n: number, freeCount?: number): string =>
  text.replace(/\{toolCount\}/g, String(n)).replace(/\{freeCount\}/g, String(freeCount ?? ""));
