import { useEffect, useState } from "react";
import { Palette } from "lucide-react";
import type { Language } from "../../../i18n/landing";
import { baseName } from "../../../lib/imageEdit";
import { canvasToBlob, extractPalette, fileToCanvas, makeCanvas } from "../../../lib/imageOps";
import { PhotoToolShell, type ShellCtx } from "./PhotoToolShell";
import { Chips } from "./fields";

function PaletteBody({ ctx, k, tr }: { ctx: ShellCtx; k: number; tr: boolean }) {
  const [pal, setPal] = useState<{ hex: string; share: number }[]>([]);
  const [copied, setCopied] = useState("");
  useEffect(() => {
    let alive = true;
    if (ctx.file) void fileToCanvas(ctx.file, 300).then((c) => { if (alive) setPal(extractPalette(c, k)); });
    return () => { alive = false; };
  }, [ctx.file, k]);
  return (
    <div className="field field--full">
      <span>{tr ? "Fotoğraftaki ana renkler (tıklayın, renk kodu kopyalansın)" : "Main colours (click to copy the code)"}</span>
      <div className="flex flex-wrap gap-3">
        {pal.map((p) => (
          <button key={p.hex} type="button" onClick={() => { void navigator.clipboard?.writeText(p.hex); setCopied(p.hex); }} className="w-24 overflow-hidden rounded-xl border border-white/10 bg-white/[0.04] text-center transition hover:border-cyan-400/50">
            <span className="block h-16" style={{ background: p.hex }} />
            <span className="block px-1 py-1.5 text-[12px] font-semibold text-slate-100">{copied === p.hex ? (tr ? "Kopyalandı" : "Copied") : p.hex.toUpperCase()}</span>
            <span className="block pb-1.5 text-[11px] text-slate-400">%{Math.round(p.share * 100)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** RENK PALETİ ÇIKAR — fotoğraftaki baskın renkleri bulur (HEX kodları); palet PNG olarak indirilir. */
export function PaletteTool({ language }: { language: Language }) {
  const tr = language === "tr";
  const [k, setK] = useState(6);
  return (
    <PhotoToolShell
      toolId="resimden-renk-bulma"
      language={language}
      runLabel={{ tr: "Paleti indir (PNG)", en: "Download palette (PNG)" }}
      busyLabel={{ tr: "Hazırlanıyor…", en: "Preparing…" }}
      run={async (file) => {
        const pal = extractPalette(await fileToCanvas(file!, 300), k);
        const w = 1200, h = 400;
        const { c, ctx } = makeCanvas(w, h);
        ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h);
        pal.forEach((p, i) => {
          const cw = w / pal.length;
          ctx.fillStyle = p.hex; ctx.fillRect(i * cw, 0, cw, 320);
          ctx.fillStyle = "#111"; ctx.font = "700 26px Arial"; ctx.textAlign = "center";
          ctx.fillText(p.hex.toUpperCase(), i * cw + cw / 2, 365);
        });
        return { blob: await canvasToBlob(c, "image/png", 1), filename: `${baseName(file!.name)}-palet.png`, note: `${pal.length} ${tr ? "renk" : "colours"}` };
      }}
    >
      {(ctx) => (
        <>
          <Chips icon={Palette} label={tr ? "Fotoğraftan kaç ana renk çıkarılsın?" : "How many main colours?"} value={k} onChange={setK} options={[3, 4, 5, 6, 8, 10].map((n) => ({ id: n, text: tr ? `${n} renk` : `${n} colours` }))} />
          <PaletteBody ctx={ctx} k={k} tr={tr} />
        </>
      )}
    </PhotoToolShell>
  );
}
