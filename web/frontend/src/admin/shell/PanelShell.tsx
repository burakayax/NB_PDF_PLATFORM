import { LogOut, Menu as MenuIcon, X, ExternalLink } from "lucide-react";
import { useState, type ReactNode } from "react";
import { ThemeToggle } from "../../components/common/ThemeToggle";
import { PANEL_PAGES, type PanelPage, type PanelPageId } from "./panelNav";
import "./panel-v2.css";

type Props = {
  children: ReactNode;
  activePage: PanelPageId;
  onNavigate: (id: PanelPageId) => void;
  title: string;
  subtitle?: string;
  userEmail: string;
  onExit: () => void;
  onLogout: () => void;
  /** Başlığın sağına konan eylemler (ör. dönem seçici). */
  headerExtra?: ReactNode;
  /** Her ekranın üstünde sabit duran arama çubuğu. */
  searchSlot?: ReactNode;
};

/** Mobil alt çubukta görünen ilk dört grup; kalanlar "Menü" çekmecesinde. */
const MAIN_PAGES = PANEL_PAGES.filter((p) => ["bugun", "kullanicilar", "satis", "paketler"].includes(p.id));
const MORE_PAGES = PANEL_PAGES.filter((p) => !["bugun", "kullanicilar", "satis", "paketler"].includes(p.id));

function Brand() {
  return (
    <div className="flex items-center gap-3">
      <img src="/emblem.png" alt="" aria-hidden="true" className="h-9 w-9 shrink-0 object-contain" />
      <div className="min-w-0">
        <p className="whitespace-nowrap text-sm font-bold tracking-wider text-[var(--pv-yazi)]">PDF PLATFORM</p>
        <p className="text-xs text-[var(--pv-soluk)]">Yönetim paneli</p>
      </div>
    </div>
  );
}

function SideItem({ page, active, onClick }: { page: PanelPage; active: boolean; onClick: () => void }) {
  const Ic = page.icon;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={`relative flex min-h-10 w-full items-center gap-3 rounded-[9px] px-3 py-2 text-left text-sm font-semibold leading-snug transition ${
        active
          ? "bg-[var(--pv-ana-z)] text-[var(--pv-ana)]"
          : "text-[var(--pv-soluk)] hover:bg-[var(--pv-yuzey2)] hover:text-[var(--pv-yazi)]"
      }`}
    >
      {active ? <span className="absolute -left-3.5 top-2 h-6 w-[3px] rounded-r bg-[var(--pv-ana)]" aria-hidden /> : null}
      <Ic className="h-[19px] w-[19px] shrink-0" aria-hidden />
      <span>{page.label}</span>
    </button>
  );
}

export function PanelShell({ children, activePage, onNavigate, title, subtitle, userEmail, onExit, onLogout, headerExtra, searchSlot }: Props) {
  const [sheet, setSheet] = useState(false);
  const initials = (userEmail.split("@")[0] ?? "ad").slice(0, 2).toUpperCase();

  const bottomActive = MORE_PAGES.some((p) => p.id === activePage) ? "menu" : activePage;

  return (
    <div className="pv2 fixed inset-0 z-[60] flex font-sans antialiased">
      {/* Masaüstü yan menü */}
      <aside className="hidden w-60 shrink-0 flex-col gap-0.5 border-r border-[var(--pv-cizgi)] bg-[var(--pv-yan)] px-3.5 py-5 lg:flex">
        <div className="px-2 pb-6">
          <Brand />
        </div>
        {PANEL_PAGES.filter((p) => p.id !== "sistem").map((p) => (
          <SideItem key={p.id} page={p} active={activePage === p.id} onClick={() => onNavigate(p.id)} />
        ))}
        <div className="my-3 border-t border-[var(--pv-cizgi)]" />
        <SideItem page={PANEL_PAGES.find((p) => p.id === "sistem")!} active={activePage === "sistem"} onClick={() => onNavigate("sistem")} />
        <div className="mt-auto border-t border-[var(--pv-cizgi)] pt-3">
          <div className="flex items-center gap-2.5 px-1">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--pv-yuzey2)] text-xs font-bold text-[var(--pv-yazi)]">{initials}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-[var(--pv-yazi)]">{userEmail}</p>
              <p className="text-xs text-[var(--pv-soluk)]">
                <button type="button" onClick={onExit} className="hover:text-[var(--pv-ana)]">Siteye dön</button>
                {" · "}
                <button type="button" onClick={onLogout} className="hover:text-[var(--pv-ana)]">Çıkış</button>
              </p>
            </div>
            <ThemeToggle tr />
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobil üst çubuk */}
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-[var(--pv-cizgi)] bg-[var(--pv-yan)] px-4 lg:hidden">
          <Brand />
          <ThemeToggle tr />
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto pb-20 lg:pb-0">
          {searchSlot ? (
            <div className="sticky top-0 z-40 border-b border-[var(--pv-cizgi)] bg-[var(--pv-yan)]/95 px-4 py-2.5 backdrop-blur md:px-8">{searchSlot}</div>
          ) : null}
          <div className="px-4 pt-5 md:px-8 lg:pt-7">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h1 className="text-2xl font-bold tracking-tight text-[var(--pv-yazi)]">{title}</h1>
                {subtitle ? <p className="mt-0.5 text-sm text-[var(--pv-soluk)]">{subtitle}</p> : null}
              </div>
              {headerExtra}
            </div>
          </div>
          {children}
        </main>

        {/* Mobil alt menü */}
        <nav aria-label="Ana menü" className="fixed inset-x-0 bottom-0 z-[70] flex border-t border-[var(--pv-cizgi)] bg-[var(--pv-yan)] pb-[env(safe-area-inset-bottom)] lg:hidden">
          {MAIN_PAGES.map((p) => {
            const Ic = p.icon;
            const act = bottomActive === p.id;
            return (
              <button key={p.id} type="button" onClick={() => onNavigate(p.id)} aria-current={act ? "page" : undefined}
                className={`flex min-w-0 flex-1 flex-col items-center gap-1 px-1 pb-2 pt-2.5 text-[11px] font-semibold ${act ? "text-[var(--pv-ana)]" : "text-[var(--pv-soluk)]"}`}>
                <Ic className="h-[22px] w-[22px]" aria-hidden />
                <span>{p.label}</span>
              </button>
            );
          })}
          <button type="button" onClick={() => setSheet(true)} aria-expanded={sheet}
            className={`flex min-w-0 flex-1 flex-col items-center gap-1 px-1 pb-2 pt-2.5 text-[11px] font-semibold ${bottomActive === "menu" ? "text-[var(--pv-ana)]" : "text-[var(--pv-soluk)]"}`}>
            <MenuIcon className="h-[22px] w-[22px]" aria-hidden />
            <span>Menü</span>
          </button>
        </nav>

        {sheet ? (
          <div className="fixed inset-0 z-[80] lg:hidden" role="dialog" aria-modal="true" aria-label="Menü">
            <div className="absolute inset-0 bg-black/60" onClick={() => setSheet(false)} aria-hidden />
            <div className="absolute inset-x-0 bottom-0 rounded-t-2xl border-t border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-sm font-bold text-[var(--pv-yazi)]">Menü</p>
                <button type="button" onClick={() => setSheet(false)} aria-label="Kapat" className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--pv-soluk)]"><X className="h-5 w-5" /></button>
              </div>
              {MORE_PAGES.map((p) => {
                const Ic = p.icon;
                return (
                  <button key={p.id} type="button" onClick={() => { onNavigate(p.id); setSheet(false); }}
                    className="flex h-12 w-full items-center gap-3 rounded-lg px-2 text-left text-sm font-semibold text-[var(--pv-yazi)] hover:bg-[var(--pv-yuzey2)]">
                    <Ic className="h-5 w-5 text-[var(--pv-ana)]" aria-hidden />{p.label}
                  </button>
                );
              })}
              <div className="my-2 border-t border-[var(--pv-cizgi)]" />
              <button type="button" onClick={onExit} className="flex h-12 w-full items-center gap-3 rounded-lg px-2 text-left text-sm font-semibold text-[var(--pv-yazi)] hover:bg-[var(--pv-yuzey2)]">
                <ExternalLink className="h-5 w-5 text-[var(--pv-soluk)]" aria-hidden />Siteye dön
              </button>
              <button type="button" onClick={onLogout} className="flex h-12 w-full items-center gap-3 rounded-lg px-2 text-left text-sm font-semibold text-[var(--pv-kirmizi)] hover:bg-[var(--pv-yuzey2)]">
                <LogOut className="h-5 w-5" aria-hidden />Çıkış
              </button>
              <p className="mt-1 truncate px-2 text-xs text-[var(--pv-soluk)]">{userEmail}</p>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
