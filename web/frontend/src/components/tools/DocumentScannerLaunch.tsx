import { ToolName } from "../common/ToolName";
import { useState, Suspense } from "react";
import { AnimatePresence } from "framer-motion";
import { Camera, Image as ImageIcon, ShieldCheck, Smartphone, Sparkles } from "lucide-react";
import type { Language } from "../../i18n/landing";
import { lazyWithRetry } from "../../lib/lazyWithRetry";

// Tarayıcı bileşeni ağırdır; yalnızca pencere açıldığında indirilir. Doğrudan
// içe aktarım, bu sayfanın ilk açılışını gereksiz yere yavaşlatıyordu.
const DocumentScanner = lazyWithRetry(() =>
  import("./DocumentScanner").then((m) => ({ default: m.DocumentScanner })),
);

/**
 * «Belge Tara» SEO araç sayfasının çalışan çekirdeği. Kamerayla belge tarayıp
 * cihazda PDF üretir (DocumentScanner). Her cihazda çalışır; en iyi deneyim
 * telefonda (arka kamera). Aranabilir PDF / gölge temizleme / sınırsız sayfa Pro.
 */
export function DocumentScannerLaunch({
  language,
  isPro,
  onUpgrade,
  onUseInTools,
  isDesktop,
  accessToken,
  onLogin,
}: {
  language: Language;
  isPro?: boolean;
  onUpgrade?: () => void;
  onUseInTools?: (file: File, toolId: string) => void;
  isDesktop?: boolean;
  accessToken?: string | null;
  /** Misafirde "Hesabıma kaydet" → giriş akışı. */
  onLogin?: () => void;
}) {
  const tr = language === "tr";
  // PWA kısayolundan (?scan=1) gelindiyse tarayıcıyı doğrudan aç.
  const [open, setOpen] = useState(
    () => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("scan") === "1",
  );

  return (
    <div className="rounded-3xl border border-white/[0.08] bg-white/[0.02] p-6 sm:p-8">
      <div className="mx-auto max-w-md text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-500/20 to-blue-500/20 text-cyan-300 ring-1 ring-cyan-400/30">
          <Camera className="h-8 w-8" />
        </div>
        <p className="mt-4 text-lg font-bold text-white">
          {tr ? "Belgeni kamerayla tara" : "Scan your document with the camera"}
        </p>
        <p className="mt-1 text-[13px] leading-relaxed text-slate-400">
          {tr
            ? isPro
              ? "Kamerayı belgeye doğrult — kenarlar canlı bulunur, belge sabitlenince kendiliğinden çekilir ve PDF olur."
              : "Kamerayı belgeye doğrult, fotoğrafı çek — kenarlar otomatik bulunur, perspektif düzelir ve PDF olur. (Sabitlenince kendiliğinden çekme ücretli planlarda.)"
            : isPro
              ? "Point the camera at the document — edges are tracked live, it captures when steady and becomes a PDF."
              : "Point the camera and take the shot — edges are detected for you, perspective is fixed and you get a PDF. (Hands-free auto capture is on Pro.)"}
        </p>

        <button
          type="button"
          onClick={() => setOpen(true)}
          // Zincirden taşınan fotoğraf için tarayıcı kendiliğinden açılır (lib/chain/deliver.ts).
          data-chain-open="belge-tara"
          className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-600 to-blue-600 px-6 py-4 text-[16px] font-bold text-white shadow-[0_18px_44px_-12px_rgba(6,182,212,0.7)] ring-1 ring-white/10 transition hover:from-cyan-500 hover:to-blue-500"
        >
          <Camera className="h-5 w-5" />
          {tr ? "Belge Tara" : "Scan document"}
        </button>

        <p className="mt-3 inline-flex items-center gap-1.5 text-[12px] text-slate-400">
          <Smartphone className="h-3.5 w-3.5" />
          {tr ? "En iyi deneyim telefonda (arka kamera)" : "Best experience on a phone (rear camera)"}
        </p>

        <div className="mt-6 grid grid-cols-1 gap-2 text-left sm:grid-cols-3">
          {[
            { icon: <ShieldCheck className="h-4 w-4" />, t: tr ? "Cihazında işlenir" : "Runs on your device" },
            { icon: <Sparkles className="h-4 w-4" />, t: tr ? "Otomatik kenar + düzeltme" : "Auto edges + correction" },
            { icon: <ImageIcon className="h-4 w-4" />, t: tr ? "Çok sayfalı → tek PDF" : "Multi-page → one PDF" },
          ].map((b, i) => (
            <div key={i} className="flex items-center gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-[12px] text-slate-300">
              <span className="text-cyan-300">{b.icon}</span>
              {b.t}
            </div>
          ))}
        </div>

        <p className="mt-5 text-[12px] text-slate-400">
          {tr ? "Elinizde hazır fotoğraflar mı var? " : "Already have photos? "}
          <ToolName name={tr ? "Görselden PDF'e" : "Image to PDF"} href="/tools/image-to-pdf" />
        </p>
      </div>

      <AnimatePresence>
        {open && (
          <Suspense fallback={null}>
            <DocumentScanner
              open={open}
              language={language}
              onClose={() => setOpen(false)}
              isPro={isPro}
              isDesktop={isDesktop}
              onUpgrade={onUpgrade}
              onUseInTools={onUseInTools}
              accessToken={accessToken}
              onLogin={onLogin}
            />
          </Suspense>
        )}
      </AnimatePresence>
    </div>
  );
}
