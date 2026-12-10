import { useState } from "react";
import { Maximize2 } from "lucide-react";
import type { Language } from "../../../i18n/landing";
import { baseName, resolveOutFormat } from "../../../lib/imageEdit";
import { resizeImage } from "../../../lib/imageResize";
import { extForFormat } from "../../../lib/imageCompress";
import { PhotoToolShell } from "./PhotoToolShell";
import { Chips, Warn } from "./fields";

/**
 * GÖRSELİ BÜYÜT — 2×/3×/4×, Lanczos ölçekleme + keskinleştirme.
 * DÜRÜSTLÜK: yapay zekâ değildir; kayıp ayrıntıyı geri getirmez, kenarları net tutarak büyütür.
 */
export function ImageUpscaleTool({ language }: { language: Language }) {
  const tr = language === "tr";
  const [factor, setFactor] = useState<2 | 3 | 4>(2);

  return (
    <PhotoToolShell
      toolId="resim-buyutme"
      language={language}
      runLabel={{ tr: "Büyüt", en: "Enlarge" }}
      busyLabel={{ tr: "Büyütülüyor…", en: "Enlarging…" }}
      run={async (file, ctx) => {
        const d = ctx.dims;
        if (!d) throw new Error(tr ? "user:Görselin ölçüsü okunamadı." : "user:Could not read the image size.");
        const w = d.w * factor, h = d.h * factor;
        if (w > 12000 || h > 12000 || w * h > 100_000_000) throw new Error(tr ? "user:Sonuç çok büyük olurdu. Daha küçük bir katsayı seçin." : "user:The result would be too large. Pick a smaller factor.");
        const fmt = resolveOutFormat("auto", file!);
        const r = await resizeImage(file!, { width: w, height: h, fit: "stretch", format: fmt, quality: 0.95, background: "transparent" });
        return { blob: r.blob, filename: `${baseName(file!.name)}-${factor}x.${extForFormat(fmt)}`, note: `${r.width} × ${r.height} px` };
      }}
    >
      {(ctx) => (
        <>
          <Chips icon={Maximize2}
            label={tr ? "Kaç kat büyüsün?" : "Enlarge by"}
            value={factor}
            onChange={setFactor}
            options={([2, 3, 4] as const).map((n) => ({ id: n, text: tr ? `${n} kat` : `${n}×`, hint: ctx.dims ? `${ctx.dims.w * n} × ${ctx.dims.h * n} ${tr ? "piksel" : "px"}` : undefined }))}
            hint={ctx.dims ? (tr ? `Şu an: ${ctx.dims.w} × ${ctx.dims.h} piksel` : `Now: ${ctx.dims.w} × ${ctx.dims.h} px`) : undefined}
          />
          <Warn>{tr
              ? "Not: Büyütme, olmayan ayrıntıyı yaratmaz. Kenarları net tutar ve keskinleştirir; çok küçük bir görselden mucize beklemeyin."
              : "Note: Enlarging cannot create missing detail. It keeps edges crisp and sharpens; do not expect miracles from a very small image."}</Warn>
        </>
      )}
    </PhotoToolShell>
  );
}
