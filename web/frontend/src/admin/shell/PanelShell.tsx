import { LogOut, Menu as MenuIcon, X, ExternalLink } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { ThemeToggle } from "../../components/common/ThemeToggle";
import { NavTree, type NavBadges } from "./NavTree";
import type { AdminTabId } from "./panelNav";
import "./panel-v2.css";

type Props = {
  children: ReactNode;
  /** Açık olan sayfanın kimliği; soldaki ağaç menü buna göre grubu açar ve satırı vurgular. */
  activeTab: AdminTabId;
  onSelectTab: (id: AdminTabId) => void;
  /** Başlığın üstünde küçük yazı (hangi gruptayız). */
  eyebrow?: string;
  /** Alt başlık rozetleri (uyarı sayısı, "Yeni" vb.). */
  badges?: NavBadges;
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

export function PanelShell({ children, activeTab, onSelectTab, eyebrow, badges, title, subtitle, userEmail, onExit, onLogout, headerExtra, searchSlot }: Props) {
  const [drawer, setDrawer] = useState(false);
  const initials = (userEmail.split("@")[0] ?? "ad").slice(0, 2).toUpperCase();

  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawer(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawer]);

  const userBlock = (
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
  );

  return (
    <div className="pv2 fixed inset-0 z-[60] flex font-sans antialiased">
      {/* Masaüstü yan menü: açılır ağaç */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-[var(--pv-cizgi)] bg-[var(--pv-yan)] py-5 lg:flex">
        <div className="px-5 pb-5">
          <Brand />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-3.5 pb-3">
          <NavTree activeTab={activeTab} onSelect={onSelectTab} badges={badges} />
        </div>
        <div className="border-t border-[var(--pv-cizgi)] px-3.5 pt-3">{userBlock}</div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobil üst çubuk: menü düğmesi */}
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-[var(--pv-cizgi)] bg-[var(--pv-yan)] px-3 lg:hidden">
          <button
            type="button"
            onClick={() => setDrawer(true)}
            aria-label="Menüyü aç"
            aria-expanded={drawer}
            className="pv-nav-focus flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[var(--pv-yazi)] hover:bg-[var(--pv-yuzey2)]"
          >
            <MenuIcon className="h-5 w-5" aria-hidden />
          </button>
          <div className="min-w-0 flex-1"><Brand /></div>
          <ThemeToggle tr />
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto">
          {searchSlot ? (
            <div className="sticky top-0 z-40 border-b border-[var(--pv-cizgi)] bg-[var(--pv-yan)]/95 px-4 py-2.5 backdrop-blur md:px-8">{searchSlot}</div>
          ) : null}
          <div className="px-4 pt-5 md:px-8 lg:pt-7">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                {eyebrow ? <p className="mb-0.5 text-xs font-semibold uppercase tracking-wider text-[var(--pv-soluk)]">{eyebrow}</p> : null}
                <h1 className="text-2xl font-bold tracking-tight text-[var(--pv-yazi)]">{title}</h1>
                {subtitle ? <p className="mt-0.5 text-sm text-[var(--pv-soluk)]">{subtitle}</p> : null}
              </div>
              {headerExtra}
            </div>
          </div>
          {children}
        </main>

        {/* Mobil çekmece: masaüstündeki ağacın aynısı; bir sayfa seçilince kapanır */}
        <div className={`fixed inset-0 z-[80] lg:hidden ${drawer ? "" : "pointer-events-none"}`} role="dialog" aria-modal={drawer} aria-label="Menü" inert={!drawer}>
          <div
            className={`absolute inset-0 bg-black/60 transition-opacity duration-200 motion-reduce:transition-none ${drawer ? "opacity-100" : "opacity-0"}`}
            onClick={() => setDrawer(false)}
            aria-hidden
          />
          <div
            className={`pv-drawer absolute inset-y-0 left-0 flex w-[min(20rem,85vw)] flex-col border-r border-[var(--pv-cizgi)] bg-[var(--pv-yan)] py-4 ${drawer ? "translate-x-0" : "-translate-x-full"}`}
          >
            <div className="flex items-center justify-between px-4 pb-4">
              <Brand />
              <button type="button" onClick={() => setDrawer(false)} aria-label="Kapat" className="pv-nav-focus flex h-9 w-9 items-center justify-center rounded-lg text-[var(--pv-soluk)] hover:bg-[var(--pv-yuzey2)]"><X className="h-5 w-5" /></button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-3.5 pb-3">
              <NavTree activeTab={activeTab} onSelect={onSelectTab} badges={badges} onPicked={() => setDrawer(false)} />
            </div>
            <div className="border-t border-[var(--pv-cizgi)] px-3.5 pb-[env(safe-area-inset-bottom)] pt-3">
              <button type="button" onClick={onExit} className="pv-nav-focus flex h-10 w-full items-center gap-3 rounded-lg px-2 text-left text-sm font-semibold text-[var(--pv-yazi)] hover:bg-[var(--pv-yuzey2)]">
                <ExternalLink className="h-5 w-5 text-[var(--pv-soluk)]" aria-hidden />Siteye dön
              </button>
              <button type="button" onClick={onLogout} className="pv-nav-focus flex h-10 w-full items-center gap-3 rounded-lg px-2 text-left text-sm font-semibold text-[var(--pv-kirmizi)] hover:bg-[var(--pv-yuzey2)]">
                <LogOut className="h-5 w-5" aria-hidden />Çıkış
              </button>
              <p className="mt-1 truncate px-2 text-xs text-[var(--pv-soluk)]">{userEmail}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
