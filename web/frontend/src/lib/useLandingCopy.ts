import { useMemo } from "react";
import { useOptionalSettings } from "../contexts/SettingsContext";
import { landingTranslations, type LandingTranslation, type Language } from "../i18n/landing";
import { getHeroHeadlineOverride, mergeLandingWithCms } from "./landingCmsMerge";

/**
 * Ana sayfa yazıları: koddaki varsayılan metin + yönetim panelinde (İçerik ve görseller) yazılan değişiklikler.
 * Panelde hiçbir şey yazılmamışsa dönen metin, koddaki varsayılanla birebir aynıdır.
 * Ayar sağlayıcısı yoksa (test, izole önizleme) yalnız varsayılan döner.
 */
export function useLandingCopy(language: Language): LandingTranslation {
  const cms = useOptionalSettings()?.cms;
  return useMemo(() => mergeLandingWithCms(landingTranslations[language], cms, language), [cms, language]);
}

/** Büyük başlık için panelde yazılmış metin (yoksa null → kodlu başlık gösterilir). */
export function useHeroHeadlineOverride(language: Language): string | null {
  const cms = useOptionalSettings()?.cms;
  return useMemo(() => getHeroHeadlineOverride(cms, language), [cms, language]);
}
