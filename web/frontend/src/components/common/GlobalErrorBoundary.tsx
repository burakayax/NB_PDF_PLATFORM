import { Component, createRef, type ErrorInfo, type ReactNode } from "react";
import { canRememberReload } from "../../lib/safeStorage";
import { reportErrorToSentry } from "../../lib/sentry";

/**
 * Yeni deploy sonrası eski sayfayı açık tutan kullanıcı, hash'i değişmiş bir lazy
 * chunk'a gitmeye çalışınca "dynamically imported module" hatası alır. Bu, kod
 * hatası değil — sadece eski asset yok. Bir kez otomatik yenilemek kullanıcıyı
 * beyaz ekran/manuel tıklamadan kurtarır.
 */
function isChunkLoadError(error: unknown): boolean {
  const e = error as { name?: string; message?: string } | null;
  const s = `${e?.name ?? ""} ${e?.message ?? ""}`.toLowerCase();
  return (
    s.includes("chunkloaderror") ||
    s.includes("loading chunk") ||
    s.includes("dynamically imported module") ||
    s.includes("failed to fetch dynamically imported") ||
    s.includes("importing a module script failed")
  );
}

/** Döngü koruması: en fazla 10 saniyede bir otomatik yenile. Kalıcı bozuksa
 * bir denemeden sonra manuel yeniden-yükle UI'sine düşer. */
function maybeReloadForChunkError(error: unknown): boolean {
  if (!isChunkLoadError(error) || !canRememberReload()) return false;
  try {
    const KEY = "nb_chunk_reload_ts";
    const last = Number(window.sessionStorage.getItem(KEY) || 0);
    if (Date.now() - last > 10_000) {
      window.sessionStorage.setItem(KEY, String(Date.now()));
      window.location.reload();
      return true;
    }
  } catch {
    /* sessionStorage yoksa yoksay */
  }
  return false;
}

interface Props {
  children: ReactNode;
  language?: "tr" | "en";
}

interface State {
  hasError: boolean;
  eventId: string | null;
  /** Kısa teknik ayrıntı (hata adı + mesaj): eski cihazlardaki sorunu telefondan okuyup teşhis edebilmek için. */
  detail: string;
}

export class GlobalErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, eventId: null, detail: "" };

  /** Hata kapsayıcısına odaklanmak için ref — ekran okuyucular için erişilebilirlik. */
  private containerRef = createRef<HTMLDivElement>();

  static getDerivedStateFromError(error: unknown): Partial<State> {
    const e = error as { name?: string; message?: string } | null;
    const detail = `${e?.name ?? "Error"}: ${e?.message ?? String(error)}`.slice(0, 200);
    return { hasError: true, detail };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Eski deploy'un lazy chunk'ı yüklenemediyse (kod hatası değil) bir kez
    // otomatik yenile — Sentry'yi gürültüyle doldurma, kullanıcıyı kurtar.
    if (maybeReloadForChunkError(error)) return;
    reportErrorToSentry(error, {
      componentStack: info.componentStack ?? undefined,
    });
    // Sadece geliştirme ortamında konsola yaz; üretimde Sentry zaten yakalar
    if (import.meta.env.DEV) {
      console.error("[GlobalErrorBoundary]", error, info);
    }
  }

  componentDidUpdate(_prevProps: Props, prevState: State) {
    // Hata yeni oluştuysa kapsayıcıya odaklan — ekran okuyucu bildirim alır
    if (!prevState.hasError && this.state.hasError) {
      this.containerRef.current?.focus();
    }
  }

  render() {
    const lang = this.props.language ?? "tr";

    if (!this.state.hasError) return this.props.children;

    const copy =
      lang === "tr"
        ? {
            badge: "PDF Platform",
            title: "Beklenmedik bir hata oluştu",
            body: "Bir şeyler ters gitti. Sayfayı yenileyerek tekrar deneyin. Sorun devam ederse lütfen bizimle iletişime geçin.",
            reload: "Sayfayı Yenile",
          }
        : {
            badge: "PDF Platform",
            title: "Something went wrong",
            body: "An unexpected error occurred. Please reload the page to try again. If the issue persists, feel free to contact us.",
            reload: "Reload Page",
          };

    return (
      <div
        ref={this.containerRef}
        role="alert"
        aria-live="assertive"
        tabIndex={-1}
        className="fixed inset-0 z-[9999] flex min-h-[100dvh] items-center justify-center bg-[#05080f] px-6 py-12 font-sans text-nb-text antialiased outline-none"
      >
        <div className="mx-auto flex max-w-md flex-col items-center justify-center rounded-[28px] border border-white/[0.08] bg-nb-panel/55 px-10 py-16 text-center shadow-[0_50px_100px_-24px_rgba(0,0,0,0.6),0_0_0_1px_rgba(255,255,255,0.04)_inset] backdrop-blur-xl">
          <p className="text-sm font-semibold uppercase tracking-[0.3em] text-cyan-300">
            {copy.badge}
          </p>
          <div className="mt-5 flex h-14 w-14 items-center justify-center rounded-full border border-red-500/25 bg-red-500/10">
            <svg
              className="h-7 w-7 text-red-400"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.75"
              aria-hidden
            >
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
          </div>
          <h1 className="mt-5 text-xl font-semibold tracking-tight text-white">
            {copy.title}
          </h1>
          <p className="mt-3 text-sm leading-7 text-nb-muted">{copy.body}</p>
          {this.state.detail ? (
            <p className="mt-4 break-words text-[12px] leading-5 text-nb-muted/70">{this.state.detail}</p>
          ) : null}
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-8 rounded-xl border border-cyan-400/30 bg-cyan-500/10 px-6 py-2.5 text-sm font-semibold text-cyan-100 transition hover:bg-cyan-500/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            {copy.reload}
          </button>
        </div>
      </div>
    );
  }
}
