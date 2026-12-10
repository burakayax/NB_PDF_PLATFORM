/** İş bitti ekranında "bu dosyayla sırada ne yapabilirsiniz" kartları (yeniden yüklemeden). */
import { ArrowRight } from "lucide-react";
import type { Language } from "../../../i18n/landing";
import { TOOLS } from "../../../lib/toolCatalog";
import { toolVisual } from "../../common/ToolUploadPanel";
import { OPEN_PHOTO_TOOL_EVENT, setPhotoHandoff } from "../../../lib/photoNext";
import { nextMediaTools } from "../../../lib/media/next";
import type { ShellOut } from "./MediaShell";

export function MediaNextSteps({ toolId, language, output }: { toolId: string; language: Language; output: ShellOut }) {
  const tr = language === "tr";
  const items = nextMediaTools(toolId, output.filename).flatMap((slug) => {
    const tool = TOOLS.find((t) => t.id === slug);
    return tool ? [{ slug, copy: tr ? tool.tr : tool.en }] : [];
  });
  if (!items.length) return null;
  const go = (slug: string) => {
    setPhotoHandoff(slug, [new File([output.blob], output.filename, { type: output.blob.type })]);
    window.dispatchEvent(new CustomEvent(OPEN_PHOTO_TOOL_EVENT, { detail: { slug, count: 1 } }));
  };
  return (
    <div className="mt-7 border-t border-white/10 pt-5 text-left" data-testid="media-next">
      <p className="text-center text-[15px] font-bold text-white">{tr ? "Bu dosyayla devam edin" : "Continue with this file"}</p>
      <p className="mt-0.5 text-center text-[12.5px] text-slate-400">{tr ? "Yeniden yüklemeniz gerekmez." : "No need to upload again."}</p>
      <div className="mt-3.5 grid gap-2.5 sm:grid-cols-2">
        {items.map(({ slug, copy }) => {
          const { Icon, tile, icon } = toolVisual(slug);
          return (
            <button key={slug} type="button" data-next={slug} onClick={() => go(slug)} className="group flex items-start gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3.5 text-left transition hover:border-white/30 hover:bg-white/[0.07]">
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tile}`}><Icon className={`h-[18px] w-[18px] ${icon}`} aria-hidden /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-bold text-white">{copy.name}</span>
                <span className="mt-0.5 line-clamp-2 block text-[12px] leading-snug text-slate-400">{copy.desc}</span>
              </span>
              <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-slate-500 transition group-hover:translate-x-0.5" aria-hidden />
            </button>
          );
        })}
      </div>
    </div>
  );
}
