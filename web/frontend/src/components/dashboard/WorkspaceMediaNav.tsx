import { useState, type ComponentType } from "react";
import { ChevronRight, FileText, Image as ImageIcon, ImageDown, Scaling, ScanFace, Sparkles, Video, type LucideIcon, IdCard } from "lucide-react";
import type { Language } from "../../i18n/landing";
import { PHOTO_GROUPS, PHOTO_TOOL_META } from "../../seo/photoTools.mjs";
import { PHOTO_ICONS } from "../../lib/photoToolIcons";
import { VIDEO_GROUPS, VIDEO_TOOL_META } from "../../seo/videoTools.mjs";
import { VIDEO_ICONS } from "../../lib/videoToolIcons";
import { matchesSearch } from "../../lib/toolSearch";

export type WorkspaceMedia = "pdf" | "photo" | "video";

const MEDIA_KEY = "nb.workspaceMedia";
const PHOTO_KEY = "nb.lastPhotoTool";
/**
 * "En son hangi bölümdeydi" yalnız bu SEKME boyunca hatırlanır (sessionStorage): yeni açılışta
 * çalışma alanı PDF Araçları ile başlar; fotoğraftan ana sayfaya çıkıp dönen yine fotoğrafta kalır.
 */
function read(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, v: string) {
  try {
    sessionStorage.setItem(key, v);
  } catch {
    /* gizli mod */
  }
}
export function loadWorkspaceMedia(): WorkspaceMedia {
  const v = read(MEDIA_KEY);
  return v === "photo" || v === "video" ? v : "pdf";
}
export function saveWorkspaceMedia(m: WorkspaceMedia) {
  write(MEDIA_KEY, m);
}
export function loadLastPhotoTool(): string {
  return read(PHOTO_KEY) || "resim-donusturucu";
}
export function saveLastPhotoTool(slug: string) {
  write(PHOTO_KEY, slug);
}
const VIDEO_KEY = "nb.lastVideoTool";
export function loadLastVideoTool(): string {
  return read(VIDEO_KEY) || "video-sikistirma";
}
export function saveLastVideoTool(slug: string) {
  write(VIDEO_KEY, slug);
}

/** Çalışma alanı üstünde PDF / Fotoğraflar / Video geçişi. */
export function MediaSwitch({ media, onChange, language, compact }: { media: WorkspaceMedia; onChange: (m: WorkspaceMedia) => void; language: Language; compact?: boolean }) {
  const tr = language === "tr";
  const items: { id: WorkspaceMedia; Icon: LucideIcon; label: string; on: string; off: string }[] = [
    { id: "pdf", Icon: FileText, label: "PDF", on: "bg-gradient-to-br from-rose-500 to-red-600 shadow-[0_6px_18px_-6px_rgba(244,63,94,0.8)]", off: "text-rose-300/60 hover:text-rose-200" },
    { id: "photo", Icon: ImageIcon, label: tr ? "Fotoğraf" : "Photo", on: "bg-gradient-to-br from-emerald-400 to-teal-600 shadow-[0_6px_18px_-6px_rgba(16,185,129,0.8)]", off: "text-emerald-300/60 hover:text-emerald-200" },
    { id: "video", Icon: Video, label: "Video", on: "bg-gradient-to-br from-violet-500 to-fuchsia-600 shadow-[0_6px_18px_-6px_rgba(139,92,246,0.8)]", off: "text-violet-300/60 hover:text-violet-200" },
  ];
  return (
    <div role="tablist" aria-label={tr ? "Araç türü" : "Tool type"} data-nb-keep-sidebar className={`grid grid-cols-3 gap-1.5 rounded-2xl border border-white/10 bg-black/25 p-1.5 ${compact ? "" : ""}`}>
      {items.map(({ id, Icon, label, on: onCls, off }) => {
        const on = media === id;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={on}
            aria-label={`${label} ${tr ? "Araçları" : "Tools"}`}
            title={`${label} ${tr ? "Araçları" : "Tools"}`}
            data-nb-keep-sidebar
            onClick={() => onChange(id)}
            className={`flex flex-col items-center justify-center gap-1 rounded-xl px-1 py-2 transition ${on ? `${onCls} text-white ring-2 ring-white/80 scale-[1.03]` : `${off} bg-white/[0.03] hover:bg-white/[0.08] opacity-80 hover:opacity-100`}`}
          >
            <Icon className="h-5 w-5 shrink-0" aria-hidden />
            <span className="flex max-w-full flex-col items-center leading-tight">
              <span className="max-w-full truncate text-[12px] font-bold">{label}</span>
              <span className="text-[10px] font-semibold opacity-80">{tr ? "Araçları" : "Tools"}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

const EXISTING: Record<string, { Icon: LucideIcon; tr: string; en: string }> = {
  "gorsel-sikistir": { Icon: ImageDown, tr: "Fotoğraf Sıkıştır", en: "Compress Photo" },
  "gorsel-boyutlandir": { Icon: Scaling, tr: "Fotoğraf Boyutlandır", en: "Resize Photo" },
  "basvuru-fotografi-hazirla": { Icon: ScanFace, tr: "Başvuru Fotoğrafı Hazırla", en: "Application Photo Maker" },
  "kimlik-karti-tek-sayfa": { Icon: IdCard, tr: "Kimlik Ön–Arka Tek Sayfa", en: "ID Front+Back on One Page" },
  "ai-fotograf-studyosu": { Icon: Sparkles, tr: "AI Fotoğraf Stüdyosu", en: "AI Photo Studio" },
};

const GROUP_COLOR: Record<string, { dot: string; text: string; icon: string; chip: string }> = {
  "ph-ai": { dot: "bg-fuchsia-400", text: "text-fuchsia-300", icon: "text-fuchsia-300", chip: "bg-fuchsia-500/15 ring-fuchsia-400/25" },
  "ph-size": { dot: "bg-sky-400", text: "text-sky-300", icon: "text-sky-300", chip: "bg-sky-500/15 ring-sky-400/25" },
  "ph-edit": { dot: "bg-violet-400", text: "text-violet-300", icon: "text-violet-300", chip: "bg-violet-500/15 ring-violet-400/25" },
  "ph-privacy": { dot: "bg-rose-400", text: "text-rose-300", icon: "text-rose-300", chip: "bg-rose-500/15 ring-rose-400/25" },
  "ph-social": { dot: "bg-fuchsia-400", text: "text-fuchsia-300", icon: "text-fuchsia-300", chip: "bg-fuchsia-500/15 ring-fuchsia-400/25" },
  "ph-pro": { dot: "bg-amber-400", text: "text-amber-300", icon: "text-amber-300", chip: "bg-amber-500/15 ring-amber-400/25" },
  "ph-print": { dot: "bg-orange-400", text: "text-orange-300", icon: "text-orange-300", chip: "bg-orange-500/15 ring-orange-400/25" },
  "ph-gift": { dot: "bg-pink-400", text: "text-pink-300", icon: "text-pink-300", chip: "bg-pink-500/15 ring-pink-400/25" },
  "ph-apply": { dot: "bg-teal-400", text: "text-teal-300", icon: "text-teal-300", chip: "bg-teal-500/15 ring-teal-400/25" },
  "ph-fav": { dot: "bg-amber-400", text: "text-amber-300", icon: "text-amber-300", chip: "bg-amber-500/15 ring-amber-400/25" },
  "ph-shop": { dot: "bg-emerald-400", text: "text-emerald-300", icon: "text-emerald-300", chip: "bg-emerald-500/15 ring-emerald-400/25" },
};

const VIDEO_GROUP_COLOR: typeof GROUP_COLOR = {
  "vd-size": GROUP_COLOR["ph-size"]!,
  "vd-cut": GROUP_COLOR["ph-edit"]!,
  "vd-edit": GROUP_COLOR["ph-social"]!,
  "vd-text": GROUP_COLOR["ph-pro"]!,
  "vd-sound": GROUP_COLOR["ph-apply"]!,
  "vd-gif": GROUP_COLOR["ph-gift"]!,
  "vd-rec": GROUP_COLOR["ph-privacy"]!,
  "vd-aconv": GROUP_COLOR["ph-shop"]!,
  "vd-aedit": GROUP_COLOR["ph-print"]!,
  "vd-priv": GROUP_COLOR["ph-size"]!,
  "vd-afx": GROUP_COLOR["ph-social"]!,
};

type Row = { slug: string; Icon: LucideIcon; label: string };
function rowOf(slug: string, tr: boolean): Row | null {
  const v = VIDEO_TOOL_META.find((x) => x.slug === slug);
  if (v) return { slug, Icon: VIDEO_ICONS[v.icon] ?? Video, label: tr ? v.trName : v.enName };
  const e = EXISTING[slug];
  if (e) return { slug, Icon: e.Icon, label: tr ? e.tr : e.en };
  const m = PHOTO_TOOL_META.find((x) => x.slug === slug);
  if (!m) return null;
  return { slug, Icon: PHOTO_ICONS[m.icon] ?? ImageIcon, label: tr ? m.trName : m.enName };
}

/** Fotoğraf ve video araçları — PDF'teki gibi kategori başlıkları altında. */
export function PhotoToolsNav({
  language, query, activeSlug, onOpen, onOpenAi, bigRows, fav, video,
}: {
  /** true: video ve ses araçlarının listesi. */
  video?: boolean;
  /** Favori yıldızı: PDF listesiyle aynı depo ve bileşen (kenar çubuğundan verilir). */
  fav?: {
    isFavorite: (id: string) => boolean;
    toggle: (id: string) => void;
    Star: ComponentType<{ active: boolean; label: string; onToggle: () => void; alwaysVisible?: boolean }>;
  };
  language: Language;
  query: string;
  activeSlug: string | null;
  onOpen: (slug: string) => void;
  onOpenAi?: () => void;
  bigRows?: boolean;
}) {
  const tr = language === "tr";
  const [open, setOpen] = useState<Set<string>>(() => new Set(["ph-fav"]));
  const SOURCE = video ? VIDEO_GROUPS : PHOTO_GROUPS;
  const COLORS: typeof GROUP_COLOR = video ? { ...VIDEO_GROUP_COLOR, "ph-fav": GROUP_COLOR["ph-fav"]! } : GROUP_COLOR;
  const q = query.trim();
  const favId = (slug: string) => `${video ? "video" : "photo"}-${slug}`;
  const base = SOURCE.map((g) => ({
    id: g.id,
    label: tr ? g.tr : g.en,
    rows: g.items
      .map((s) => rowOf(s, tr))
      .filter((r): r is Row => !!r)
      .filter((r) => !q || matchesSearch(q, r.label) || matchesSearch(q, tr ? g.tr : g.en)),
  })).filter((g) => g.rows.length > 0);
  const favRows = fav
    ? SOURCE.flatMap((g) => g.items)
        .filter((s) => fav.isFavorite(favId(s)))
        .map((s) => rowOf(s, tr))
        .filter((r): r is Row => !!r)
        .filter((r) => !q || matchesSearch(q, r.label))
    : [];
  const groups = favRows.length > 0 ? [{ id: "ph-fav", label: tr ? "★ Favoriler" : "★ Favorites", rows: favRows }, ...base] : base;
  const toggle = (id: string) =>
    setOpen((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  if (groups.length === 0) {
    return <p className="px-2 py-6 text-center text-[13px] text-nb-muted">{tr ? `“${q}” için araç bulunamadı.` : `No tools found for “${q}”.`}</p>;
  }
  return (
    <div className="flex flex-col gap-3">
      {groups.map((g) => {
        const c = COLORS[g.id] ?? GROUP_COLOR["ph-size"]!;
        const isOpen = !!q || open.has(g.id);
        return (
          <section key={g.id}>
            <button type="button" data-nb-keep-sidebar onClick={() => toggle(g.id)} aria-expanded={isOpen} className="mb-1.5 flex w-full items-center gap-2 px-2">
              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${c.dot}`} aria-hidden />
              <h3 className={`text-[11px] font-bold uppercase tracking-wider ${c.text}`}>{g.label}</h3>
              <span className="ml-1 h-px flex-1 bg-gradient-to-r from-white/[0.08] to-transparent" />
              <svg className={`h-3.5 w-3.5 shrink-0 text-nb-muted/70 transition-transform ${isOpen ? "rotate-180" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5} aria-hidden>
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
              </svg>
            </button>
            {isOpen ? (
              <div className="flex flex-col gap-1">
                {g.rows.map((r) => {
                  const on = r.slug === activeSlug;
                  return (
                    <button
                      key={`${g.id}-${r.slug}`}
                      type="button"
                      onClick={() => (r.slug === "ai-fotograf-studyosu" ? onOpenAi?.() : onOpen(r.slug))}
                      aria-current={on ? "page" : undefined}
                      className={`group nb-transition flex w-full items-center gap-3 rounded-2xl ${bigRows ? "p-2.5" : "p-2"} text-left text-sm font-medium ${
                        on ? "border border-nb-primary/45 bg-nb-primary/14 text-nb-accent" : "border border-transparent text-nb-muted hover:bg-white/[0.06] hover:text-nb-text"
                      }`}
                    >
                      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ring-1 ${c.chip}`}>
                        <r.Icon className={`h-5 w-5 ${c.icon}`} aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1 text-[13.5px] leading-snug [overflow-wrap:anywhere]">{r.label}</span>
                      {fav ? <fav.Star alwaysVisible active={fav.isFavorite(favId(r.slug))} label={r.label} onToggle={() => fav.toggle(favId(r.slug))} /> : <ChevronRight className="h-4 w-4 shrink-0 text-nb-muted/50" aria-hidden />}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
