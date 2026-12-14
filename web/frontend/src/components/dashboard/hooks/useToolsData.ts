import { useMemo } from "react";
import type { FeatureKey } from "../../../api/subscription";
import type { Language } from "../../../i18n/landing";
import { useFreePlanToolSet } from "../../../lib/deviceToolAccess";
import { SIDEBAR_TOOL_ORDER, sidebarToolLabel, featureCopy } from "../../../i18n/workspace";

export interface ToolItem {
  id: FeatureKey;
  label: string;
  description: string;
  isPro: boolean;
}

/**
 * "Pro" rozeti: ücretsiz plan listesinde (FREE_PLAN_TOOL_IDS) OLMAYAN her sunucu aracı ücretli pakettendir.
 * Liste elle tutulmaz; Patron panelden bir aracı ücretsize ya da ücretliye alınca rozet kendiliğinden değişir
 * (varsayılanlar planConfig'tedir, sunucudaki plan tanımıyla birebir aynıdır).
 */

export function useToolsData(language: Language): ToolItem[] {
  const freeSet = useFreePlanToolSet();
  return useMemo(() => {
    return SIDEBAR_TOOL_ORDER.map((id) => {
      const copy = featureCopy(id, language);
      return {
        id,
        label: sidebarToolLabel(id, language),
        description: copy?.description ?? "",
        isPro: !freeSet.has(id),
      };
    });
  }, [language, freeSet]);
}
