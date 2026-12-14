import type { PlanName } from "../api/entitlement";
import type { Language } from "./landing";
import { fillPlanTokens } from "../lib/planCopy";

const DESCRIPTIONS: Record<PlanName, { tr: string; en: string }> = {
  FREE: {
    tr: "Temel belge iş akışlarını denemek için günlük limitli başlangıç erişimi.",
    en: "Starter access for trying core document workflows with a daily limit.",
  },
  STARTER: {
    tr: "Günlük {daily.STARTER} işlem hakkıyla temel araçlara erişim.",
    en: "Access to core tools with {daily.STARTER} daily operations.",
  },
  PLUS: {
    tr: "Tüm araçlara erişim; günlük sınır yok, aylık {monthly.PLUS} işlem.",
    en: "Access to every tool with no daily cap and {monthly.PLUS} operations a month.",
  },
  PRO: {
    tr: "Tam araç seti; günlük kota yok, aylık {monthly.PRO} işlem.",
    en: "The full toolkit, no daily cap and {monthly.PRO} operations a month.",
  },
  BUSINESS: {
    tr: "Ekipler için tam araç seti: {team.seats} kişi dahil, ayda {monthly.BUSINESS} sunucu işlemi ortak havuzu (ek koltukla büyür).",
    en: "Full toolkit for teams: {team.seats} seats included and a shared pool of {monthly.BUSINESS} server operations a month (grows with extra seats).",
  },
};

const DISPLAY: Record<PlanName, { tr: string; en: string }> = {
  FREE: { tr: "Ücretsiz", en: "Free" },
  STARTER: { tr: "Başlangıç", en: "Starter" },
  PLUS: { tr: "Plus", en: "Plus" },
  PRO: { tr: "Pro", en: "Pro" },
  BUSINESS: { tr: "İşletme", en: "Business" },
};

export function localizedPlanDisplayName(name: PlanName, language: Language): string {
  return DISPLAY[name][language];
}

export function localizedPlanDescription(name: PlanName, language: Language): string {
  return fillPlanTokens(DESCRIPTIONS[name][language], language);
}
