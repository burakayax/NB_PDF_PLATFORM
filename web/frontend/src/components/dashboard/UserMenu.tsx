import { useEffect, useRef, useState } from "react";
import type { AuthUser } from "../../api/auth";
import type { Language } from "../../i18n/landing";
import { userGreetingLine } from "./userDisplayName";
import { ThemeToggle } from "../common/ThemeToggle";

type UserMenuProps = {
  user: AuthUser;
  language: Language;
  onProfile: () => void;
  onPassword: () => void;
  onApi?: () => void;
  onLogout: () => void;
  /** Telefonda üst çubukta yer olmadığı için kredi bilgisi hesap menüsünde gösterilir. */
  creditsLabel?: string;
  onTopUp?: () => void;
};

export function UserMenu({
  user,
  language,
  onProfile,
  onPassword,
  onApi,
  onLogout,
  creditsLabel,
  onTopUp,
}: UserMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const tr = language === "tr";
  const greeting = userGreetingLine(user, language);

  useEffect(() => {
    function handlePointerDown(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, []);

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="nb-transition flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-2 rounded-xl border border-white/[0.08] bg-nb-panel/75 p-2 sm:min-h-0 sm:min-w-0 sm:px-3 sm:py-1.5 text-left shadow-sm hover:border-nb-primary/35 hover:bg-nb-panel focus:outline-none focus-visible:ring-2 focus-visible:ring-nb-primary/45"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={tr ? "Hesap menüsü" : "Account menu"}
      >
        {/* 1. MOBİL/TABLET: modern hamburger (3 çizgi) — açıkken X'e döner */}
        <svg
          className="h-5 w-5 shrink-0 text-nb-text lg:hidden"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          {open ? (
            <path d="M18 6 6 18M6 6l12 12" />
          ) : (
            <path d="M4 7h16M4 12h16M4 17h16" />
          )}
        </svg>

        {/* 2. MASAÜSTÜ: karşılama yazısı */}
        <span className="hidden lg:block max-w-[260px] truncate text-sm font-medium text-nb-text">
          {greeting}
        </span>

        {/* 3. MASAÜSTÜ: chevron */}
        <svg
          className={`hidden lg:block h-4 w-4 shrink-0 text-nb-muted transition duration-200 ${open ? "rotate-180" : ""}`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
          aria-hidden
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M19 9l-7 7-7-7"
          />
        </svg>
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute right-0 z-[60] mt-2 w-56 overflow-hidden rounded-xl border border-white/[0.08] bg-nb-bg-elevated/98 py-1.5 shadow-[0_20px_50px_-12px_rgba(0,0,0,0.65),0_0_0_1px_rgba(255,255,255,0.05)_inset] backdrop-blur-md"
        >
          {creditsLabel ? (
            <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] px-4 py-2.5 lg:hidden">
              <span className="text-sm font-semibold text-nb-text">{creditsLabel}</span>
              {onTopUp ? (
                <button
                  type="button"
                  role="menuitem"
                  className="min-h-[36px] rounded-full border border-fuchsia-400/40 bg-fuchsia-500/20 px-3 text-xs font-bold text-fuchsia-100"
                  onClick={() => {
                    setOpen(false);
                    onTopUp();
                  }}
                >
                  {tr ? "Yükle" : "Add"}
                </button>
              ) : null}
            </div>
          ) : null}
          <button
            type="button"
            role="menuitem"
            className="block w-full px-4 py-2.5 text-left text-sm text-nb-text transition duration-200 hover:bg-nb-primary/10"
            onClick={() => {
              setOpen(false);
              onProfile();
            }}
          >
            Profilim
          </button>
          <button
            type="button"
            role="menuitem"
            className="block w-full px-4 py-2.5 text-left text-sm text-nb-text transition duration-200 hover:bg-nb-primary/10"
            onClick={() => {
              setOpen(false);
              onPassword();
            }}
          >
            Şifre Değiştir
          </button>
          {onApi ? (
            <button
              type="button"
              role="menuitem"
              className="block w-full px-4 py-2.5 text-left text-sm text-nb-text transition duration-200 hover:bg-nb-primary/10"
              onClick={() => {
                setOpen(false);
                onApi();
              }}
            >
              {tr ? "API Erişimi" : "API Access"}
            </button>
          ) : null}
          {/* Dar telefonda üst çubukta tema düğmesi yok (yer yok): buradan değişir. */}
          <div className="flex items-center justify-between px-4 py-2 min-[480px]:hidden">
            <span className="text-sm text-nb-text">{tr ? "Tema" : "Theme"}</span>
            <ThemeToggle tr={tr} className="h-11 w-11" />
          </div>
          <div className="my-1 h-px bg-white/[0.08]" />
          <button
            type="button"
            role="menuitem"
            className="block w-full px-4 py-2.5 text-left text-sm text-rose-300/95 transition hover:bg-rose-950/50"
            onClick={() => {
              setOpen(false);
              onLogout();
            }}
          >
            Çıkış Yap
          </button>
        </div>
      ) : null}
    </div>
  );
}
