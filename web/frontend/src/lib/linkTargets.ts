/**
 * HEDEF SEÇİCİ — "bu düğmeye basınca nereye gitsin?" sorusunun tek cevabı.
 *
 * Yönetim panelinde (vitrin duyurusu, robot kuralları) seçilen hedef, sunucuya şu biçimde yazılır:
 *   "tool:<araç kodu>"  araç sayfası — liste TOOLS kataloğundan gelir, yeni araç eklenince kendiliğinden düşer
 *   "page:<anahtar>"    site sayfası (kayıt, giriş, fiyatlar, blog…) — aşağıdaki SITE_PAGES
 *   "path:/adres"       sitede özel adres
 *   "url:https://…"     dış adres
 * Ziyaretçi tarafında aynı metin `targetHref` ile gerçek adrese çevrilir; yani araç adresi değişirse kayıt bozulmaz.
 */
import { withLangPrefix } from "../hooks/usePreferredLanguage";
import type { Language } from "../i18n/landing";
import { toolSlugForFeature } from "./toolRoutes";
import { TOOLS } from "./toolCatalog";
import type { FeatureKey } from "../api/subscription";

export type SitePage = { key: string; tr: string; en: string; path: string };

export const SITE_PAGES: SitePage[] = [
  { key: "home", tr: "Ana sayfa", en: "Home", path: "/" },
  { key: "signup", tr: "Üye ol (kayıt sayfası)", en: "Sign up", path: "/register" },
  { key: "login", tr: "Giriş yap", en: "Log in", path: "/login" },
  { key: "pricing", tr: "Fiyatlar ve paketler", en: "Pricing", path: "/pricing" },
  { key: "tools", tr: "Tüm araçlar listesi", en: "All tools", path: "/#tools" },
  { key: "blog", tr: "Blog", en: "Blog", path: "/blog" },
  { key: "contact", tr: "İletişim formu", en: "Contact", path: "/#contact" },
  { key: "photo", tr: "Fotoğraf araçları", en: "Photo tools", path: "/fotograf" },
  { key: "video", tr: "Video ve ses araçları", en: "Video & audio tools", path: "/video" },
  { key: "api", tr: "PDF API (geliştiriciler)", en: "PDF API", path: "/pdf-api" },
];

const TOOL_BY_ID = new Map(TOOLS.map((t) => [t.id, t] as const));

/** Açılır listede görünecek araçlar: ada göre sıralı, bir kez hesaplanır. */
export function toolTargetOptions(): { value: string; label: string }[] {
  return [...TOOLS]
    .sort((a, b) => a.tr.name.localeCompare(b.tr.name, "tr"))
    .map((t) => ({ value: `tool:${t.id}`, label: t.tr.name }));
}

export function pageTargetOptions(): { value: string; label: string }[] {
  return SITE_PAGES.map((p) => ({ value: `page:${p.key}`, label: p.tr }));
}

export type TargetKind = "tool" | "page" | "path" | "url";

export function targetKind(target: string): TargetKind | null {
  const k = target.split(":", 1)[0];
  return k === "tool" || k === "page" || k === "path" || k === "url" ? k : null;
}

/** Bu hedef şu an geçerli mi (silinmiş araç ya da bilinmeyen sayfa ise değil)? */
export function isKnownTarget(target: string): boolean {
  const kind = targetKind(target);
  const rest = target.slice(target.indexOf(":") + 1);
  if (kind === "tool") return TOOL_BY_ID.has(rest);
  if (kind === "page") return SITE_PAGES.some((p) => p.key === rest);
  if (kind === "path") return rest.startsWith("/");
  if (kind === "url") return /^https:\/\//.test(rest);
  return false;
}

/** Panelde gösterilen sade ad: "Araç: PDF Sıkıştır", "Sayfa: Üye ol". */
export function describeTarget(target: string): string {
  const kind = targetKind(target);
  const rest = target.slice(target.indexOf(":") + 1);
  if (kind === "tool") return `Araç: ${TOOL_BY_ID.get(rest)?.tr.name ?? rest}`;
  if (kind === "page") return `Sayfa: ${SITE_PAGES.find((p) => p.key === rest)?.tr ?? rest}`;
  if (kind === "path") return `Adres: ${rest}`;
  if (kind === "url") return `Dış bağlantı: ${rest}`;
  return "Seçilmedi";
}

/** Hedefin gerçek adresi; bilinmeyen ya da boş hedefte null. */
export function targetHref(target: string, language: Language): string | null {
  if (!isKnownTarget(target)) return null;
  const kind = targetKind(target);
  const rest = target.slice(target.indexOf(":") + 1);
  if (kind === "tool") return withLangPrefix(`/tools/${toolSlugForFeature(rest as FeatureKey)}`, language);
  if (kind === "page") {
    const path = SITE_PAGES.find((p) => p.key === rest)!.path;
    const [base, hash] = path.split("#");
    return withLangPrefix(base || "/", language) + (hash ? `#${hash}` : "");
  }
  if (kind === "path") return withLangPrefix(rest, language);
  return rest;
}

/** Sayfa hedefi "tools"/"contact" gibi bölüm bağlantısı mı (aynı sayfada kaydırılır)? */
export function targetSectionId(target: string): string | null {
  const m = /^page:(tools|contact|pricing)$/.exec(target);
  return m ? m[1]! : null;
}
