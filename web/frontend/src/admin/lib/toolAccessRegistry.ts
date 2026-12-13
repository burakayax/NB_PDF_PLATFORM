/**
 * YÖNETİM PANELİ — TEK ARAÇ KAYNAĞI.
 *
 * Paketler sekmesi, "Araçlar ve haklar" ve panel araması aynı listeyi buradan okur; her ekran kendi
 * araç listesini TUTMAZ. Liste, sitedeki araç kataloğundan (lib/toolCatalog) gelir; sunucu kataloğundaki
 * (paket tablosuyla yönetilen) anahtarlar `serverKeys` ile işaretlenir.
 *
 * Her araç için "bugün gerçekte hangi kuralla açık" kısa etiketi burada üretilir. Bu etiketler kod
 * davranışını anlatır; davranışı DEĞİŞTİRMEZ.
 */
import { TOOLS, type Tool } from "../../lib/toolCatalog";
import { AI_MEMBER_SEO_TOOLS } from "../../lib/aiMemberTools";
import { AI_SCREEN_TOOL_IDS } from "../../lib/demoAccess";
import { isGuestPageTool, isClientCapableTool } from "../../lib/clientPdfFlag";
import { pdfToolLabelTr } from "./pdfToolLabels";

/** server: paket tablosu + sunucu denetler · ai: yapay zekâ (sunucu denetler, tabloda salt okunur) · device: tarayıcıda çalışır */
export type ToolAccessKind = "server" | "ai" | "device";

export type ToolAccessRow = {
  id: string;
  name: string;
  cat: string;
  kind: ToolAccessKind;
  /** Bugünkü durumun kısa etiketi. */
  label: string;
  /** Paket sütunları bu satırda değiştirilebilir mi? (yapay zekâ araçları değil) */
  planEditable: boolean;
  /** Misafir sütunu bu satırda değiştirilebilir mi? Üyelik isteyen araçta değil. */
  guestEditable: boolean;
  /** Misafir bugün bu aracı kullanabiliyor mu? */
  guestOpenToday: boolean;
  /** Sunucu yanında DOSYA SUNUCUYA GİTMEZ (kilit tarayıcıda uygulanır). */
  clientSideLock: boolean;
};

const AI_IDS = new Set<string>([...AI_MEMBER_SEO_TOOLS, ...AI_SCREEN_TOOL_IDS]);

/** Bazı araçların kuralı kodda özel; etiketleri elle yazıldı (kaynak: ilgili sunucu/ekran kodu). */
const SPECIAL_LABEL: Record<string, string> = {
  "pdf-duzenle": "cihazda + sunucu analizi · günlük hak sayacı (Sistem kontrolü > Editör limitleri)",
  compress: "sunucu · ortak hak · misafire günlük hak (Sistem kontrolü)",
  "imza-iste": "sunucu · aylık imza kontenjanı (pakete göre)",
  "cv-olustur": "cihazda · şablon kilidi ve CV Geçişi · yapay zekâ asistanı hak ister",
  "pdf-to-word": "sunucu · ortak hak · ücretsiz üyeye açık",
};

export function buildToolAccessRows(serverKeys: readonly string[]): ToolAccessRow[] {
  const server = new Set(serverKeys);
  const byId = new Map<string, Tool>(TOOLS.map((t) => [t.id, t]));
  const ids = [...TOOLS.map((t) => t.id), ...serverKeys.filter((k) => !byId.has(k))];
  return ids.map((id) => {
    const t = byId.get(id);
    const name = t?.tr.name ?? pdfToolLabelTr(id);
    const cat = t?.cat ?? "other";
    const isServer = server.has(id);
    const isAi = !isServer && (AI_IDS.has(id) || Boolean(t?.ai));
    const kind: ToolAccessKind = isServer ? "server" : isAi ? "ai" : "device";
    const guestClient = isClientCapableTool(id) || isGuestPageTool(id);
    const guestOpenToday = isServer ? guestClient || id === "compress" : isAi ? false : !t?.account;
    let label: string;
    if (SPECIAL_LABEL[id]) label = SPECIAL_LABEL[id];
    else if (isServer) label = guestClient ? "sunucu · ortak hak · misafir cihazda kullanır" : "sunucu · ortak günlük hak · üyelik ister";
    else if (isAi) label = "yapay zekâ · Başlangıç ve üstü; ücretsiz üyeye hediye hak · misafire kapalı";
    else if (t?.account) label = "cihazda · ücretsiz üye girişi ister";
    else if (t?.cat === "video") label = "cihazda · herkese açık · dosya boyutu pakete göre";
    else label = "cihazda · herkese açık";
    return {
      id,
      name,
      cat,
      kind,
      label,
      planEditable: kind !== "ai",
      guestEditable: guestOpenToday,
      guestOpenToday,
      clientSideLock: kind === "device" || guestClient,
    };
  });
}

export const CATEGORY_LABEL_TR: Record<string, string> = {
  ai: "Yapay Zekâ",
  edit: "Düzenle",
  scan: "Tara & Metin Tanıma",
  convert: "Dönüştür",
  legal: "Hukuk / UYAP",
  security: "Güvenlik",
  photo: "Fotoğraf",
  video: "Video ve Ses",
  other: "Diğer",
};
export const CATEGORY_ORDER = ["ai", "edit", "scan", "convert", "legal", "security", "photo", "video", "other"];

export function groupRows(rows: ToolAccessRow[]): Array<{ cat: string; label: string; rows: ToolAccessRow[] }> {
  const m = new Map<string, ToolAccessRow[]>();
  for (const r of rows) {
    if (!m.has(r.cat)) m.set(r.cat, []);
    m.get(r.cat)!.push(r);
  }
  return CATEGORY_ORDER.filter((c) => m.has(c)).map((c) => ({ cat: c, label: CATEGORY_LABEL_TR[c] ?? "Diğer", rows: m.get(c)! }));
}
