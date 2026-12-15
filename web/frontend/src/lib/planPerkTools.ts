/**
 * "Tüm ayrıcalıkları gör" penceresindeki araç cümleleri — ELLE YAZILMAZ, planın gerçek araç listesinden türetilir.
 *
 * Kaynak sırası: sunucunun canlı plan listesi (`/api/subscription/plans`; panelden yapılan araç erişimi dahil) →
 * yoksa kod varsayılanları (FREE_PLAN_TOOL_IDS / STARTER_TOOL_IDS; Plus ve üstü tüm kataloğu açar).
 * Bu yüzden bir araç başka pakete taşınınca pencere kendiliğinden doğru kalır.
 */
import type { PlanDefinition } from "../api/subscription";
import { FREE_PLAN_TOOL_IDS, STARTER_TOOL_IDS, type PlanId } from "./planConfig";

type Bi = { tr: string; en: string };

/** Sunucu araç kimliği → pencerede görünen kısa ad. */
const NAMES: Record<string, Bi> = {
  encrypt: { tr: "Şifreleme", en: "Encryption" },
  watermark: { tr: "Filigran", en: "Watermark" },
  "page-numbers": { tr: "Sayfa numarası", en: "Page numbers" },
  "extract-images": { tr: "Görsel çıkarma", en: "Image extraction" },
  "excel-to-pdf": { tr: "Excel'den PDF'e", en: "Excel to PDF" },
  "pdf-to-excel": { tr: "PDF'ten Excel'e", en: "PDF to Excel" },
  "pdf-to-ppt": { tr: "PDF'ten PowerPoint'e", en: "PDF to PowerPoint" },
  "ppt-to-pdf": { tr: "PowerPoint'ten PDF'e", en: "PowerPoint to PDF" },
  "html-to-pdf": { tr: "HTML'den PDF'e", en: "HTML to PDF" },
  "repair-pdf": { tr: "PDF Onar", en: "Repair PDF" },
  "pdf-to-pdfa": { tr: "PDF/A'ya dönüştür", en: "Convert to PDF/A" },
  "flatten-pdf": { tr: "PDF Düzleştir", en: "Flatten PDF" },
  "grayscale-pdf": { tr: "Siyah-Beyaz Yap", en: "Grayscale" },
  "deskew-pdf": { tr: "Eğriliği Düzelt", en: "Deskew" },
  "resize-pdf": { tr: "Sayfa Boyutlandır", en: "Resize pages" },
  "flip-pdf": { tr: "PDF Çevir (Ayna)", en: "Flip PDF (mirror)" },
  "alternate-mix-pdf": { tr: "PDF Sırayla Birleştir", en: "Alternate & Mix PDF" },
  "pdf-yatay-yap": { tr: "PDF Yatay Yap", en: "PDF to Landscape" },
  "pdf-tablo-buyut": { tr: "PDF Tablo Büyüt", en: "Enlarge PDF Table" },
};

const MARK_IDS = ["encrypt", "watermark", "page-numbers", "extract-images"];
const OFFICE_IDS = ["excel-to-pdf", "pdf-to-excel", "pdf-to-ppt", "ppt-to-pdf", "html-to-pdf"];
const ADVANCED_IDS = ["repair-pdf", "pdf-to-pdfa", "flatten-pdf", "grayscale-pdf", "deskew-pdf", "resize-pdf", "flip-pdf", "alternate-mix-pdf", "pdf-yatay-yap", "pdf-tablo-buyut"];

/** Kodda kayıtlı tüm sunucu araçları (Plus ve üstünün varsayılanı). */
export const ALL_SERVER_TOOL_IDS: string[] = Array.from(new Set<string>([...FREE_PLAN_TOOL_IDS, ...STARTER_TOOL_IDS, ...MARK_IDS, ...OFFICE_IDS, ...ADVANCED_IDS]));

function liveIds(plans: PlanDefinition[] | null, id: PlanId): string[] | null {
  const f = plans?.find((p) => String(p.name) === id)?.allowedFeatures;
  return f && f.length ? [...f] : null;
}

/** Bu paketin açtığı sunucu araçları (canlı liste varsa o; yoksa kod varsayılanı). */
export function planToolIds(plans: PlanDefinition[] | null, id: PlanId): string[] {
  const live = liveIds(plans, id);
  if (live) return live;
  if (id === "FREE") return [...FREE_PLAN_TOOL_IDS];
  if (id === "STARTER") return [...STARTER_TOOL_IDS];
  return [...ALL_SERVER_TOOL_IDS];
}

/** Hiçbir pakette olmayan kadar çok araç var mı: bu paket tüm kataloğu mu açıyor? */
export function planOpensEverything(plans: PlanDefinition[] | null, id: PlanId): boolean {
  const mine = planToolIds(plans, id).length;
  const most = Math.max(...(["FREE", "STARTER", "PLUS", "PRO", "BUSINESS"] as const).map((p) => planToolIds(plans, p).length));
  return mine >= most;
}

export type ToolPerk = { label: string; detail: string };

function join(list: string[], tr: boolean): string {
  if (list.length <= 1) return list.join("");
  return `${list.slice(0, -1).join(", ")}${tr ? " ve " : " and "}${list[list.length - 1]}`;
}

/**
 * Ücretsiz pakette olmayıp bu pakette açılan araçlar, üç grupta: işaretleme/güvenlik, Office ve HTML dönüşümleri, gelişmiş PDF.
 * Grup boşsa hiç döndürülmez (ör. Ücretsizde hiçbiri).
 */
export function unlockedToolPerks(plans: PlanDefinition[] | null, id: PlanId, tr: boolean): ToolPerk[] {
  const free = new Set(planToolIds(plans, "FREE"));
  const mine = new Set(planToolIds(plans, id));
  const pick = (ids: string[]) => ids.filter((t) => mine.has(t) && !free.has(t));
  const names = (ids: string[]) => ids.map((t) => NAMES[t][tr ? "tr" : "en"]);
  const out: ToolPerk[] = [];

  const mark = pick(MARK_IDS);
  if (mark.length) {
    out.push({
      label: join(names(mark).map((n, i) => (i === 0 ? n : n.toLocaleLowerCase(tr ? "tr" : "en"))), tr),
      detail: tr ? "Ücretsiz planda kapalı olan bu araçlar bu pakette açıktır." : "These tools are locked on the Free plan and open on this plan.",
    });
  }

  const office = pick(OFFICE_IDS);
  if (office.length) {
    const has = (a: string, b?: string) => office.includes(a) || (b ? office.includes(b) : false);
    const kinds: string[] = [];
    if (has("excel-to-pdf", "pdf-to-excel")) kinds.push("Excel");
    if (has("pdf-to-ppt", "ppt-to-pdf")) kinds.push("PowerPoint");
    if (has("html-to-pdf")) kinds.push("HTML");
    out.push({
      label: tr ? `${join(kinds, true)} dönüşümleri` : `${join(kinds, false)} conversions`,
      detail: join(names(office), tr) + ".",
    });
  }

  const adv = pick(ADVANCED_IDS);
  if (adv.length) {
    out.push({ label: tr ? "Gelişmiş PDF araçları" : "Advanced PDF tools", detail: join(names(adv), tr) + "." });
  }
  return out;
}
