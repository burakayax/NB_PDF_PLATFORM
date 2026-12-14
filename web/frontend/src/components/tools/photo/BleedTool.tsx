import { useState } from "react";
import { PaintBucket, Printer, Ruler, Scissors } from "lucide-react";
import type { Language } from "../../../i18n/landing";
import { baseName } from "../../../lib/imageEdit";
import { canvasToBlob, drawFit, fileToCanvas, makeCanvas } from "../../../lib/imageOps";
import { mmToPx, PAPERS, withDpi, customPaper, CUSTOM_PAPER_OPTION } from "../../../lib/printMeta";
import { PhotoToolShell } from "./PhotoToolShell";
import { Chips, SizeInput } from "./fields";

/** TAŞMA PAYI (BLEED) EKLE — matbaaya gidecek işler için kesim boyutunun dışına pay ekler. */
export function BleedTool({ language }: { language: Language }) {
  const tr = language === "tr";
  const [paper, setPaper] = useState("a5");
  const [bleed, setBleed] = useState(3);
  const [mode, setMode] = useState<"fill" | "mirror">("fill");
  const [dpi, setDpi] = useState(300);
  const [cw, setCw] = useState(100);
  const [chh, setChh] = useState(100);
  const p = paper === "custom" ? customPaper(cw, chh) : PAPERS.find((x) => x.id === paper)!;

  return (
    <PhotoToolShell
      toolId="tasma-payi-verme"
      language={language}
      hidePreview
      runLabel={{ tr: "Taşma payı ekle", en: "Add bleed" }}
      busyLabel={{ tr: "Ekleniyor…", en: "Adding…" }}
      run={async (file) => {
        const src = await fileToCanvas(file!, 9000);
        const land = src.width > src.height;
        const tw = land ? p.h : p.w, th = land ? p.w : p.h;
        const W = mmToPx(tw + 2 * bleed, dpi), H = mmToPx(th + 2 * bleed, dpi), b = mmToPx(bleed, dpi);
        const { c, ctx } = makeCanvas(W, H);
        if (mode === "fill") {
          drawFit(ctx, src, src.width, src.height, 0, 0, W, H, "cover");
        } else {
          const iw = W - 2 * b, ih = H - 2 * b;
          drawFit(ctx, src, src.width, src.height, b, b, iw, ih, "cover");
          // Kenarları aynala: payı fotoğrafın kendi kenar şeritleriyle doldur.
          const strip = (sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number, fx: number, fy: number) => {
            ctx.save(); ctx.translate(dx + dw / 2, dy + dh / 2); ctx.scale(fx, fy);
            ctx.drawImage(c, sx, sy, sw, sh, -dw / 2, -dh / 2, dw, dh); ctx.restore();
          };
          strip(b, b, iw, b, b, 0, iw, b, 1, -1); strip(b, H - 2 * b, iw, b, b, H - b, iw, b, 1, -1);
          strip(b, 0, b, H, 0, 0, b, H, -1, 1); strip(W - 2 * b, 0, b, H, W - b, 0, b, H, -1, 1);
        }
        const blob = await withDpi(await canvasToBlob(c, "image/jpeg", 0.95), dpi);
        return { blob, filename: `${baseName(file!.name)}-${p.id}-tasma${bleed}mm.jpg`, note: `${tw + 2 * bleed} × ${th + 2 * bleed} mm · ${W} × ${H} px` };
      }}
    >
      {() => (
        <>
          <Chips icon={Ruler} label={tr ? "Basılıp kesildikten sonra hangi boyda olacak?" : "What size after printing and trimming?"} value={paper} onChange={setPaper} options={[...PAPERS.map((x) => ({ id: x.id, text: tr ? x.tr : x.en })), { id: CUSTOM_PAPER_OPTION.id, text: tr ? CUSTOM_PAPER_OPTION.tr : CUSTOM_PAPER_OPTION.en }]} />
          {paper === "custom" && <SizeInput tr={tr} wMm={cw} hMm={chh} onChange={(w, h) => { setCw(w); setChh(h); }} />}
          <Chips icon={Scissors} label={tr ? "Kenardan ne kadar fazlalık bırakılsın? (taşma payı)" : "How much extra at the edges? (bleed)"} value={bleed} onChange={setBleed} options={[{ id: 2, text: "2 mm", hint: tr ? "Dar" : "Narrow" }, { id: 3, text: "3 mm", hint: tr ? "En yaygın olanı" : "Most common" }, { id: 5, text: "5 mm", hint: tr ? "Geniş" : "Wide" }]} hint={tr ? "Matbaanız farklı bir pay isteyebilir; önce onlara sorun." : "Your printer may want a different bleed; ask them first."} />
          <Chips icon={PaintBucket} label={tr ? "Fazlalık neyle doldurulsun?" : "Fill the extra with what?"} value={mode} onChange={setMode} options={[{ id: "fill", text: tr ? "Fotoğrafı biraz büyüt" : "Enlarge the photo a little", hint: tr ? "Kenardaki bir kısım kesimde gidebilir" : "A bit of the edge may be trimmed" }, { id: "mirror", text: tr ? "Kenarları yansıt" : "Mirror the edges", hint: tr ? "Fotoğrafın tamamı kalır, fazlalık ayna görüntüsüyle dolar" : "Whole photo stays; extra is a mirror image" }]} />
          <Chips icon={Printer} label={tr ? "Baskı netliği" : "Print sharpness"} value={dpi} onChange={setDpi} options={[{ id: 300, text: tr ? "Standart" : "Standard", hint: tr ? "300 DPI · matbaaların istediği" : "300 DPI · what printers ask for" }, { id: 600, text: tr ? "Çok ince" : "Extra fine", hint: tr ? "600 DPI · dosya büyür" : "600 DPI · bigger file" }]} />
        </>
      )}
    </PhotoToolShell>
  );
}
