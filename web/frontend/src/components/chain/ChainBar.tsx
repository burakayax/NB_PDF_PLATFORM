/**
 * Her sayfada duran zincir parçaları: "dosyanız taşındı" bildirimleri ve sonuç ekranı olmayan
 * araçlarda indirmeden sonra açılan (kapatılabilir) "sıradaki işlem" penceresi.
 * Sayfada kalıcı duran düğme yoktur. Hepsi sabit konumludur; yerleşimi kaydırmaz.
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Check, X } from "lucide-react";
import type { Language } from "../../i18n/landing";
import { slugFromPath } from "../../lib/chain/navigate";
import { getChain, resetChain } from "../../lib/chain/store";
import { expandOutputs, targetsFor } from "../../lib/chain/targets";
import { ChainHistory, ChainNext, useChain } from "./ChainNext";

export const OPEN_CHAIN_EVENT = "nb:open-chain";

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  return createPortal(
    <div className="fixed inset-0 z-[120] flex items-end justify-center bg-black/65 sm:items-center sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()} className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-white/15 bg-slate-900 p-5 sm:rounded-3xl">
        <div className="mb-4 flex items-center justify-between gap-3">
          <p className="text-lg font-extrabold text-white">{title}</p>
          <button type="button" onClick={onClose} aria-label="×" className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10">
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function ChainBar({ language }: { language: Language }) {
  const tr = language === "tr";
  const chain = useChain();
  const [sheet, setSheet] = useState(false);
  const [toast, setToast] = useState<{ count: number; name: string; at: number } | null>(null);

  useEffect(() => {
    const open = () => setSheet(true);
    window.addEventListener(OPEN_CHAIN_EVENT, open);
    return () => window.removeEventListener(OPEN_CHAIN_EVENT, open);
  }, []);
  // Ekranda sonuç bölümü olmayan araçta yeni bir çıktı oluşunca öneriler bir kez pencere olarak açılır.
  const latest = chain.steps[chain.steps.length - 1];
  const seen = useRef(latest?.at);
  useEffect(() => {
    if (!latest || seen.current === latest.at) return;
    // Sonuç bölümü çıktıdan hemen sonra çizilebilir: kısa bir süre beklenir.
    const t = window.setTimeout(async () => {
      seen.current = latest.at;
      if (getChain().panels > 0 || latest.slug !== slugFromPath()) return;
      if (targetsFor(latest.slug, await expandOutputs(latest.files)).length) setSheet(true);
    }, 800);
    return () => window.clearTimeout(t);
  }, [latest]);
  useEffect(() => {
    if (!chain.notice) return;
    setToast(chain.notice);
    const t = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(t);
  }, [chain.notice]);

  const last = chain.steps[chain.steps.length - 1];
  return (
    <>
      {toast && (
        <div role="status" className="pointer-events-none fixed left-1/2 top-20 z-[110] flex w-max max-w-[92vw] -translate-x-1/2 items-center gap-2 rounded-xl border border-emerald-400/50 bg-slate-900 px-4 py-2.5 text-[13px] font-semibold text-emerald-200 shadow-xl">
          <Check className="h-4 w-4 shrink-0" aria-hidden />
          <span className="truncate">
            {tr
              ? `${toast.count > 1 ? `${toast.count} dosya` : toast.name} bu araca taşındı`
              : `${toast.count > 1 ? `${toast.count} files` : toast.name} moved to this tool`}
          </span>
        </div>
      )}
      {chain.waiting && (
        <div role="status" data-testid="chain-waiting" className="pointer-events-none fixed left-1/2 top-20 z-[110] w-max max-w-[92vw] -translate-x-1/2 rounded-xl border border-amber-400/50 bg-slate-900 px-4 py-2.5 text-center text-[13px] font-semibold text-amber-200 shadow-xl">
          {tr ? "Dosyanız bekliyor: aracın dosya adımına gelince kendiliğinden yüklenir." : "Your file is waiting: it loads by itself once you reach the upload step."}
        </div>
      )}
      {sheet && last && (
        <Sheet title={tr ? "İşlem zinciri" : "Your steps"} onClose={() => setSheet(false)}>
          <ChainHistory language={language} onGo={() => setSheet(false)} />
          <ChainNext files={last.files} source={last.slug} language={language} onGo={() => setSheet(false)} history={false} />
          <button type="button" onClick={() => { resetChain(); setSheet(false); }} className="mx-auto mt-5 block text-[12.5px] font-semibold text-slate-400 hover:text-white">
            {tr ? "Zinciri temizle" : "Clear steps"}
          </button>
        </Sheet>
      )}
    </>
  );
}

const subscribeLang = (l: () => void) => {
  const o = new MutationObserver(l);
  o.observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  return () => o.disconnect();
};
const htmlLang = (): Language => (document.documentElement.lang === "en" ? "en" : "tr");

export function ChainBarHost() {
  return <ChainBar language={useSyncExternalStore(subscribeLang, htmlLang, htmlLang)} />;
}
