import { useState } from "react";
import { FlipHorizontal2, FlipVertical2, RotateCcw, RotateCw } from "lucide-react";
import type { Language } from "../../../i18n/landing";
import { baseName, nextTurn, resolveOutFormat, transformImage, type Turn } from "../../../lib/imageEdit";
import { outputQuality } from "../../../lib/outputQuality";
import { PhotoToolShell } from "./PhotoToolShell";
import { PhotoPreview } from "./photoStage";

/** DÖNDÜR VE ÇEVİR — 90° adımlar, yatay/dikey ayna. Önizleme anında döner. */
export function ImageRotateTool({ language }: { language: Language }) {
  const tr = language === "tr";
  const [turn, setTurn] = useState<Turn>(0);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);

  const btn = "ph-btn";

  return (
    <PhotoToolShell
      toolId="fotograf-dondurme"
      language={language}
      hidePreview
      runLabel={{ tr: "Uygula", en: "Apply" }}
      busyLabel={{ tr: "Uygulanıyor…", en: "Applying…" }}
      run={async (file) => {
        const out = resolveOutFormat("auto", file!);
        const r = await transformImage(file!, { turn, flipH, flipV, format: out, quality: await outputQuality(file!, out), background: "#ffffff" });
        return { blob: r.blob, filename: `${baseName(file!.name)}-duzeltilmis.${r.ext}`, note: `${r.width} × ${r.height} px` };
      }}
    >
      {(ctx) => (
        <>
          <PhotoPreview>
          <div className="field field--full">
            <span>{tr ? "Önizleme" : "Preview"}</span>
            <div className="flex min-h-[220px] items-center justify-center overflow-hidden rounded-xl border border-white/[0.08] bg-[#0b0f1a] p-4">
              {ctx.previewUrl && (
                <img
                  src={ctx.previewUrl}
                  alt=""
                  className="max-h-[320px] max-w-full object-contain transition-transform duration-200"
                  style={{ transform: `rotate(${turn}deg) scale(${flipH ? -1 : 1}, ${flipV ? -1 : 1})` }}
                />
              )}
            </div>
          </div>
          </PhotoPreview>
          <div className="field field--full">
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btn} onClick={() => setTurn((t) => nextTurn(t, -1))}>
                <RotateCcw className="h-4 w-4" /> {tr ? "Sola 90°" : "Left 90°"}
              </button>
              <button type="button" className={btn} onClick={() => setTurn((t) => nextTurn(t, 1))}>
                <RotateCw className="h-4 w-4" /> {tr ? "Sağa 90°" : "Right 90°"}
              </button>
              <button type="button" className={`${btn} ${flipH ? "ph-btn--on" : ""}`} onClick={() => setFlipH((v) => !v)}>
                <FlipHorizontal2 className="h-4 w-4" /> {tr ? "Sağ-sol çevir" : "Mirror"}
              </button>
              <button type="button" className={`${btn} ${flipV ? "ph-btn--on" : ""}`} onClick={() => setFlipV((v) => !v)}>
                <FlipVertical2 className="h-4 w-4" /> {tr ? "Baş aşağı çevir" : "Flip upside down"}
              </button>
            </div>
          </div>
        </>
      )}
    </PhotoToolShell>
  );
}
