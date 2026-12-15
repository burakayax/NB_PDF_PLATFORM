import { ChevronDown } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { PANEL_PAGES, pageOfTab, type AdminTabId, type PanelPage, type PanelPageId } from "./panelNav";

/** Alt başlıkta gösterilecek rozetler (uyarı/bekleyen sayısı ya da "Yeni" gibi kısa yazı). */
export type NavBadges = Partial<Record<AdminTabId, number | string>>;

const LAST_SUB_KEY = "pv2.nav.sonAltSayfa";

function readLastSub(): Partial<Record<PanelPageId, AdminTabId>> {
  try {
    const raw = window.localStorage.getItem(LAST_SUB_KEY);
    const v = raw ? (JSON.parse(raw) as unknown) : null;
    return v && typeof v === "object" ? (v as Partial<Record<PanelPageId, AdminTabId>>) : {};
  } catch {
    return {};
  }
}

function writeLastSub(v: Partial<Record<PanelPageId, AdminTabId>>) {
  try {
    window.localStorage.setItem(LAST_SUB_KEY, JSON.stringify(v));
  } catch {
    /* gizli sekme: hatırlanmaz, sorun değil */
  }
}

function badgeTotal(page: PanelPage, badges: NavBadges): number {
  let n = 0;
  for (const t of page.tabs) {
    const b = badges[t.id];
    if (typeof b === "number") n += b;
  }
  return n;
}

function Badge({ value, tone = "ana" }: { value: number | string; tone?: "ana" | "sari" }) {
  if (value === 0 || value === "") return null;
  return (
    <span
      className={`ml-auto shrink-0 rounded-full px-1.5 py-px text-[11px] font-bold leading-4 ${
        tone === "sari" ? "bg-[var(--pv-sari-z)] text-[var(--pv-sari)]" : "bg-[var(--pv-ana-z)] text-[var(--pv-ana)]"
      }`}
    >
      {value}
    </span>
  );
}

/**
 * Soldaki açılır ağaç menü. Bir grup tıklanınca altında alt başlıkları açılır; alt başlık tıklanınca sağda o sayfa açılır.
 * Aynı anda tek grup açıktır; aktif sayfanın grubu sayfa değişince kendiliğinden açılır.
 * Menü verisi panelNav.ts'den gelir: yeni alt sekme eklenince burada otomatik görünür.
 */
export function NavTree({
  pages = PANEL_PAGES,
  activeTab,
  onSelect,
  badges = {},
  onPicked,
}: {
  pages?: PanelPage[];
  activeTab: AdminTabId;
  onSelect: (tab: AdminTabId) => void;
  badges?: NavBadges;
  /** Bir sayfa seçilince (mobil çekmecenin kapanması için). */
  onPicked?: () => void;
}) {
  const activePageId = pageOfTab(activeTab);
  const [openId, setOpenId] = useState<PanelPageId | null>(activePageId);
  const lastSub = useRef<Partial<Record<PanelPageId, AdminTabId>>>(readLastSub());
  const navRef = useRef<HTMLElement>(null);
  const uid = useId();

  // Adres/arama/kısayol ile başka gruba geçilirse o grup açılır.
  useEffect(() => {
    setOpenId(activePageId);
  }, [activePageId]);

  // Her grupta son bakılan alt sayfa hatırlanır.
  useEffect(() => {
    const page = pages.find((p) => p.id === activePageId);
    if (!page || page.tabs.length < 2 || !page.tabs.some((t) => t.id === activeTab)) return;
    lastSub.current = { ...lastSub.current, [page.id]: activeTab };
    writeLastSub(lastSub.current);
  }, [activeTab, activePageId, pages]);

  const target = useCallback(
    (page: PanelPage): AdminTabId => {
      const remembered = lastSub.current[page.id];
      return remembered && page.tabs.some((t) => t.id === remembered) ? remembered : page.tabs[0].id;
    },
    [],
  );

  const onGroup = (page: PanelPage) => {
    if (page.tabs.length < 2) {
      onSelect(page.tabs[0].id);
      onPicked?.();
      return;
    }
    if (openId === page.id) {
      setOpenId(null);
      return;
    }
    setOpenId(page.id);
    // Sağ taraf boş kalmasın: son bakılan (yoksa ilk) alt sayfa açılır.
    if (activePageId !== page.id) onSelect(target(page));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const root = navRef.current;
    if (!root) return;
    const items = Array.from(root.querySelectorAll<HTMLButtonElement>("button[data-nav]")).filter((b) => !b.closest("[inert]"));
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    const cur = items[i];
    let next: HTMLButtonElement | undefined;
    if (e.key === "ArrowDown") next = items[Math.min(i + 1, items.length - 1)];
    else if (e.key === "ArrowUp") next = items[Math.max(i - 1, 0)];
    else if (e.key === "Home") next = items[0];
    else if (e.key === "End") next = items[items.length - 1];
    else if (e.key === "ArrowRight" && cur.dataset.nav === "group" && cur.getAttribute("aria-expanded") === "false") {
      e.preventDefault();
      cur.click();
      return;
    } else if (e.key === "ArrowLeft" && cur.dataset.nav === "group" && cur.getAttribute("aria-expanded") === "true") {
      e.preventDefault();
      cur.click();
      return;
    }
    if (next) {
      e.preventDefault();
      next.focus();
    }
  };

  return (
    <nav ref={navRef} aria-label="Yönetim menüsü" onKeyDown={onKeyDown} className="flex flex-col gap-0.5">
      {pages.map((page) => {
        const Ic = page.icon;
        const single = page.tabs.length < 2;
        const groupActive = activePageId === page.id;
        const open = !single && openId === page.id;
        const total = badgeTotal(page, badges);
        const singleBadge = single ? badges[page.tabs[0].id] : undefined;
        const panelId = `${uid}-${page.id}`;
        return (
          <div key={page.id}>
            <button
              type="button"
              data-nav="group"
              data-group={page.id}
              onClick={() => onGroup(page)}
              aria-expanded={single ? undefined : open}
              aria-controls={single ? undefined : panelId}
              aria-current={single && groupActive ? "page" : undefined}
              className={`pv-nav-focus relative flex min-h-10 w-full items-center gap-3 rounded-[9px] px-3 py-2 text-left text-sm font-semibold leading-snug transition-colors ${
                groupActive && (single || !open) ? "bg-[var(--pv-ana-z)] text-[var(--pv-ana)]" : groupActive ? "text-[var(--pv-yazi)]" : "text-[var(--pv-soluk)] hover:bg-[var(--pv-yuzey2)] hover:text-[var(--pv-yazi)]"
              }`}
            >
              {groupActive ? <span className="absolute -left-3.5 top-2 h-6 w-[3px] rounded-r bg-[var(--pv-ana)]" aria-hidden /> : null}
              <Ic className={`h-[19px] w-[19px] shrink-0 ${groupActive ? "text-[var(--pv-ana)]" : ""}`} aria-hidden />
              <span className="min-w-0 flex-1">{page.label}</span>
              {single ? (
                singleBadge !== undefined ? <Badge value={singleBadge} /> : null
              ) : (
                <>
                  {total > 0 ? <Badge value={total} tone="sari" /> : null}
                  <ChevronDown className={`pv-nav-chevron h-4 w-4 shrink-0 ${open ? "pv-nav-open" : ""}`} aria-hidden />
                </>
              )}
            </button>
            {single ? null : (
              <div id={panelId} className={`pv-nav-panel ${open ? "pv-nav-open" : ""}`} inert={!open} aria-hidden={!open}>
                <div className="pv-nav-inner">
                  <ul className="ml-[21px] mt-0.5 flex flex-col gap-0.5 border-l border-[var(--pv-cizgi)] pb-1 pl-2.5">
                    {page.tabs.map((t) => {
                      const act = t.id === activeTab;
                      const b = badges[t.id];
                      return (
                        <li key={t.id}>
                          <button
                            type="button"
                            data-nav="item"
                            data-tab={t.id}
                            aria-current={act ? "page" : undefined}
                            onClick={() => {
                              onSelect(t.id);
                              onPicked?.();
                            }}
                            className={`pv-nav-focus relative flex min-h-9 w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] font-semibold leading-snug transition-colors ${
                              act ? "bg-[var(--pv-ana-z)] text-[var(--pv-ana)]" : "text-[var(--pv-soluk)] hover:bg-[var(--pv-yuzey2)] hover:text-[var(--pv-yazi)]"
                            }`}
                          >
                            {act ? <span className="absolute -left-[13px] top-1.5 h-5 w-[3px] rounded-r bg-[var(--pv-ana)]" aria-hidden /> : null}
                            <span className="min-w-0 flex-1">{t.label}</span>
                            {b !== undefined ? <Badge value={b} tone={typeof b === "number" ? "sari" : "ana"} /> : null}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}
