/**
 * Her sayfada duran zincir parçaları: yüzen "Sıradaki işlem" düğmesi (sonuç ekranı olmayan
 * araçlar ve adımlar arası için), adım penceresi ve "Hazır akışlar" penceresi.
 * Hepsi sabit konumludur; sayfanın yerleşimini kaydırmaz.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Check, ListChecks, Route, X } from "lucide-react";
import type { Language } from "../../i18n/landing";
import { FLOWS } from "../../lib/chain/flows";
import { openTool, slugFromPath } from "../../lib/chain/navigate";
import { resetChain, startFlow } from "../../lib/chain/store";
import { ChainHistory, ChainNext, FlowProgress, toolName, useChain } from "./ChainNext";

export const OPEN_FLOWS_EVENT = "nb:open-flows";
export const OPEN_CHAIN_EVENT = "nb:open-chain";
export const openFlows = () => window.dispatchEvent(new Event(OPEN_FLOWS_EVENT));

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
  const [sheet, setSheet] = useState<"chain" | "flows" | null>(null);
  const [toast, setToast] = useState<{ count: number; name: string; at: number } | null>(null);

  useEffect(() => {
    const open = () => setSheet("flows");
    const openChain = () => setSheet("chain");
    window.addEventListener(OPEN_FLOWS_EVENT, open);
    window.addEventListener(OPEN_CHAIN_EVENT, openChain);
    return () => {
      window.removeEventListener(OPEN_FLOWS_EVENT, open);
      window.removeEventListener(OPEN_CHAIN_EVENT, openChain);
    };
  }, []);
  useEffect(() => {
    if (!chain.notice) return;
    setToast(chain.notice);
    const t = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(t);
  }, [chain.notice]);

  const last = chain.steps[chain.steps.length - 1];
  const flow = chain.flow ? FLOWS.find((f) => f.id === chain.flow!.id) : undefined;
  const flowNext = flow ? flow.steps[chain.flow!.index] : undefined;
  const showPill = chain.panels === 0 && (!!last || !!flow) && !!slugFromPath();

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
      {showPill && !sheet && (
        <button
          type="button"
          data-testid="chain-pill"
          onClick={() => setSheet("chain")}
          className="fixed bottom-4 left-4 z-[48] flex max-w-[70vw] items-center gap-2 rounded-full border border-emerald-400/50 bg-slate-900 px-4 py-2.5 text-[13px] font-bold text-white shadow-[0_12px_30px_-10px_rgba(0,0,0,0.8)] hover:bg-slate-800"
        >
          <Route className="h-4 w-4 shrink-0 text-emerald-300" aria-hidden />
          <span className="truncate">
            {flow && flowNext
              ? `${(tr ? flow.tr : flow.en).name}: ${chain.flow!.index + 1}/${flow.steps.length}`
              : tr ? "Sıradaki işlem" : "Next step"}
          </span>
        </button>
      )}
      {sheet === "chain" && (
        <Sheet title={tr ? "İşlem zinciri" : "Your steps"} onClose={() => setSheet(null)}>
          {last ? (
            <>
              <FlowProgress language={language} />
              <ChainHistory language={language} onGo={() => setSheet(null)} />
              <ChainNext files={last.files} source={last.slug} language={language} onGo={() => setSheet(null)} history={false} />
            </>
          ) : (
            <>
              <FlowProgress language={language} />
              {flowNext && (
                <button type="button" onClick={() => { openTool(flowNext); setSheet(null); }} className="w-full rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 py-3 text-sm font-bold text-white">
                  {toolName(flowNext, tr)}
                </button>
              )}
            </>
          )}
          <button type="button" onClick={() => { resetChain(); setSheet(null); }} className="mx-auto mt-5 block text-[12.5px] font-semibold text-slate-400 hover:text-white">
            {tr ? "Zinciri temizle" : "Clear steps"}
          </button>
        </Sheet>
      )}
      {sheet === "flows" && (
        <Sheet title={tr ? "Hazır akışlar" : "Ready-made flows"} onClose={() => setSheet(null)}>
          <p className="-mt-2 mb-4 text-[13px] text-slate-400">
            {tr ? "Her adımın çıktısı bir sonrakine kendiliğinden taşınır." : "Each step's output carries over to the next."}
          </p>
          <div className="space-y-2.5">
            {FLOWS.map((f) => (
              <button
                key={f.id}
                type="button"
                data-flow={f.id}
                onClick={() => {
                  startFlow(f.id);
                  setSheet(null);
                  openTool(f.steps[0]!);
                }}
                className="w-full rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-left transition hover:border-white/30 hover:bg-white/[0.07]"
              >
                <span className="block text-[15px] font-bold text-white">{(tr ? f.tr : f.en).name}</span>
                <span className="mt-0.5 block text-[12.5px] leading-snug text-slate-400">{(tr ? f.tr : f.en).desc}</span>
                <span className="mt-2 block text-[11.5px] font-semibold text-sky-300">{f.steps.map((s) => toolName(s, tr)).join("  →  ")}</span>
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </>
  );
}

/** Ana sayfa ve kenar menüdeki "Hazır akışlar" düğmesi. */
export function FlowsButton({ language, className }: { language: Language; className?: string }) {
  return (
    <button type="button" data-testid="open-flows" onClick={openFlows} className={className ?? "mx-auto flex items-center gap-2 rounded-2xl border border-emerald-400/40 bg-emerald-500/10 px-5 py-2.5 text-sm font-bold text-emerald-200 hover:bg-emerald-500/20"}>
      <ListChecks className="h-4 w-4 shrink-0" aria-hidden />
      {language === "tr" ? "Hazır akışlar" : "Ready-made flows"}
    </button>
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
