import { useEffect, useState, useSyncExternalStore } from "react";
import { ArrowRight, ChevronDown, CornerUpLeft, Download, Lock, RotateCcw, X } from "lucide-react";
import type { Language } from "../../i18n/landing";
import { TOOLS } from "../../lib/toolCatalog";
import { toolAccessBadge } from "../../lib/toolAccess";
import { toolVisual } from "../common/ToolUploadPanel";
import { isOnDeviceTool } from "../../lib/onDeviceTools";
import { expandOutputs, targetsFor } from "../../lib/chain/targets";
import { chainHost, openTool, sendToTool } from "../../lib/chain/navigate";
import { getChain, subscribeChain, type ChainStep } from "../../lib/chain/store";

export const useChain = () => useSyncExternalStore(subscribeChain, getChain, getChain);

export const toolName = (slug: string, tr: boolean) => {
  const t = TOOLS.find((x) => x.id === slug);
  return t ? (tr ? t.tr.name : t.en.name) : slug;
};

function saveFile(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.dataset.chainSkip = "";
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 15000);
}

const SHOWN = 6;

/** "Sıradaki işlem": bu dosya(lar) yeniden yüklenmeden hangi araca gidebilir. */
export function ChainNext({
  files, source, language, fromStep, onGo, history = true, closable = false,
}: {
  files: File[];
  /** Dosyayı üreten araç. */
  source: string;
  language: Language;
  /** Zincirde hangi adımdan devam ediliyor (verilmezse son adım). */
  fromStep?: number;
  onGo?: () => void;
  history?: boolean;
  /** Sonuç ekranında: kullanıcı önerileri istemiyorsa kapatır. */
  closable?: boolean;
}) {
  const tr = language === "tr";
  const chain = useChain();
  const [ready, setReady] = useState<File[]>([]);
  const [all, setAll] = useState(false);
  const key = files.map((f) => `${f.name}:${f.size}`).join("|");
  const [closed, setClosed] = useState("");
  useEffect(() => {
    let alive = true;
    void expandOutputs(files).then((x) => alive && setReady(x));
    return () => void (alive = false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- dosya listesi imzasıyla izlenir
  }, [key]);

  const targets = targetsFor(source, ready);
  const shown = all ? targets : targets.slice(0, SHOWN);
  const many = ready.length > 1;

  const go = async (slug: string) => {
    const at = fromStep ?? getChain().steps.length - 1;
    if (await sendToTool(slug, ready, at)) onGo?.();
  };

  if (closed === key || (!targets.length && !(history && chain.steps.length > 1))) return null;

  return (
    <div className="relative mt-6 border-t border-white/10 pt-5 text-left" data-testid="chain-next">
      {closable && (
        <button type="button" data-testid="chain-close" onClick={() => setClosed(key)} aria-label={tr ? "Önerileri kapat" : "Close suggestions"} className="absolute right-0 top-3 flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white">
          <X className="h-4 w-4" aria-hidden />
        </button>
      )}
      {history && chain.steps.length > 1 && <ChainHistory language={language} onGo={onGo} />}
      {targets.length > 0 && (
        <>
          <p className="px-10 text-center text-[15px] font-bold text-white">{tr ? "Sıradaki işlem" : "Next step"}</p>
          <p className="mt-0.5 text-center text-[12.5px] text-slate-400">
            {many
              ? tr ? `${ready.length} dosya yeniden yüklenmeden taşınır.` : `${ready.length} files move over, no re-upload.`
              : tr ? "Dosya yeniden yüklenmeden taşınır." : "The file moves over, no re-upload."}
          </p>
          <div className="mt-3.5 grid gap-2 sm:grid-cols-2">
            {shown.map((slug) => {
              const tool = TOOLS.find((t) => t.id === slug);
              const { Icon, tile, icon } = toolVisual(slug);
              const locked = chainHost()?.locked(slug) ?? false;
              const account = (chainHost()?.needsAccount(slug) ?? false) && tool && toolAccessBadge(tool, true).tone !== "guest";
              const leavesDevice = isOnDeviceTool(source) && !isOnDeviceTool(slug);
              return (
                <button
                  key={slug}
                  type="button"
                  data-next={slug}
                  onClick={() => void go(slug)}
                  className="group flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left transition hover:border-white/30 hover:bg-white/[0.07]"
                >
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tile}`}>
                    <Icon className={`h-[18px] w-[18px] ${icon}`} aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13.5px] font-bold leading-tight text-white">{toolName(slug, tr)}</span>
                    {(account || leavesDevice) && (
                      <span className="mt-0.5 block text-[11.5px] leading-snug text-amber-300">
                        {[
                          account ? (tr ? "Üyelik gerekir" : "Account required") : "",
                          leavesDevice ? (tr ? "Sunucuda işlenir" : "Processed on server") : "",
                        ].filter(Boolean).join(" · ")}
                      </span>
                    )}
                  </span>
                  {locked ? <Lock className="h-4 w-4 shrink-0 text-amber-300" aria-hidden /> : <ArrowRight className="h-4 w-4 shrink-0 text-slate-500 transition group-hover:translate-x-0.5" aria-hidden />}
                </button>
              );
            })}
          </div>
          {targets.length > SHOWN && (
            <button type="button" data-testid="chain-all" onClick={() => setAll((v) => !v)} className="mx-auto mt-3 flex items-center gap-1.5 text-[12.5px] font-semibold text-slate-300 hover:text-white">
              {all ? (tr ? "Daha az göster" : "Show fewer") : tr ? `Tüm uygun araçlar (${targets.length})` : `All matching tools (${targets.length})`}
              <ChevronDown className={`h-4 w-4 ${all ? "rotate-180" : ""}`} aria-hidden />
            </button>
          )}
        </>
      )}
    </div>
  );
}

/** Zincirde yapılan adımlar: her biri indirilebilir, oradan devam edilebilir ya da yeniden yapılabilir. */
export function ChainHistory({ language, onGo }: { language: Language; onGo?: () => void }) {
  const tr = language === "tr";
  const { steps } = useChain();
  const [branch, setBranch] = useState<number | null>(null);
  if (!steps.length) return null;
  const redo = async (s: ChainStep, i: number) => {
    if (s.inputs.length ? await sendToTool(s.slug, s.inputs, i - 1) : openTool(s.slug)) onGo?.();
  };
  const btn = "inline-flex items-center gap-1 rounded-lg border border-white/15 px-2 py-1 text-[11.5px] font-semibold text-slate-200 hover:bg-white/10";
  return (
    <div className="mb-4" data-testid="chain-history">
      <p className="text-[12px] font-semibold uppercase tracking-wide text-slate-400">{tr ? "Yapılan adımlar" : "Steps so far"}</p>
      <ol className="mt-2 space-y-1.5">
        {steps.map((s, i) => (
          <li key={`${s.slug}-${s.at}`} className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2" data-step={s.slug}>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <span className="min-w-0 basis-full sm:flex-1 sm:basis-0">
                <span className="block text-[13px] font-bold text-white">{i + 1}. {toolName(s.slug, tr)}</span>
                <span className="block truncate text-[11.5px] text-slate-400">
                  {s.files.length > 1 ? (tr ? `${s.files.length} dosya` : `${s.files.length} files`) : s.files[0]!.name}
                </span>
              </span>
              <button type="button" className={btn} data-act="download" onClick={() => s.files.forEach(saveFile)}>
                <Download className="h-3.5 w-3.5" aria-hidden /> {tr ? "İndir" : "Download"}
              </button>
              {i < steps.length - 1 && (
                <button type="button" className={btn} data-act="branch" aria-expanded={branch === i} onClick={() => setBranch(branch === i ? null : i)}>
                  <CornerUpLeft className="h-3.5 w-3.5" aria-hidden /> {tr ? "Buradan devam et" : "Continue from here"}
                </button>
              )}
              {i > 0 && (
                <button type="button" className={btn} data-act="redo" onClick={() => void redo(s, i)}>
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden /> {tr ? "Yeniden yap" : "Redo"}
                </button>
              )}
            </div>
            {branch === i && i < steps.length - 1 && <ChainNext files={s.files} source={s.slug} language={language} fromStep={i} onGo={onGo} history={false} />}
          </li>
        ))}
      </ol>
    </div>
  );
}
