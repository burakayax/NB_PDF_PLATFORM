import { useState } from "react";
import { WandSparkles } from "lucide-react";
import type { Language } from "../../../i18n/landing";
import { baseName, resolveOutFormat } from "../../../lib/imageEdit";
import { ADJUST_DEFAULT, applyAdjust, canvasToBlob, fileToCanvas, type Adjust } from "../../../lib/imageOps";
import { extForFormat } from "../../../lib/imageCompress";
import { PhotoToolShell } from "./PhotoToolShell";
import { PhotoPreview } from "./photoStage";
import { Chips, LiveCanvas, Slider } from "./fields";

/** FOTOĞRAF DÜZENLE — parlaklık, kontrast, canlılık, sıcaklık, keskinlik, vinyet ve hazır filtreler. */
export function ImageAdjustTool({ language }: { language: Language }) {
  const tr = language === "tr";
  const [a, setA] = useState<Adjust>(ADJUST_DEFAULT);
  const [peek, setPeek] = useState(false);
  const set = <K extends keyof Adjust>(k: K, v: Adjust[K]) => setA((o) => ({ ...o, [k]: v }));

  return (
    <PhotoToolShell
      toolId="online-fotograf-duzenleme"
      language={language}
      hidePreview
      runLabel={{ tr: "Uygula ve kaydet", en: "Apply and save" }}
      busyLabel={{ tr: "Uygulanıyor…", en: "Applying…" }}
      run={async (file) => {
        const c = await fileToCanvas(file!);
        applyAdjust(c.getContext("2d", { willReadFrequently: true })!, c.width, c.height, a);
        const fmt = resolveOutFormat("auto", file!);
        return { blob: await canvasToBlob(c, fmt, 0.95), filename: `${baseName(file!.name)}-duzenli.${extForFormat(fmt)}`, note: `${c.width} × ${c.height} px` };
      }}
    >
      {(ctx) => (
        <>
          {ctx.previewUrl && (
            <PhotoPreview>
            <div className="field field--full">
              <span>{tr ? "Önizleme" : "Preview"}</span>
              <LiveCanvas url={ctx.previewUrl} maxSide={640} draw={(c, w, h, img) => { c.drawImage(img, 0, 0, w, h); if (!peek) applyAdjust(c, w, h, a); }} />
              <button
                type="button"
                onPointerDown={() => setPeek(true)}
                onPointerUp={() => setPeek(false)}
                onPointerLeave={() => setPeek(false)}
                onPointerCancel={() => setPeek(false)}
                className={`ph-btn mt-2 select-none ${peek ? "ph-btn--on" : ""}`}
              >
                {peek ? (tr ? "Orijinal gösteriliyor" : "Showing original") : (tr ? "Orijinali görmek için basılı tutun" : "Hold to see the original")}
              </button>
            </div>
            </PhotoPreview>
          )}
          <Chips icon={WandSparkles}
            label={tr ? "Tek dokunuşla hazır görünüm" : "One-tap look"}
            value={a.filter}
            onChange={(v) => set("filter", v)}
            options={[
              { id: "none", text: tr ? "Olduğu gibi" : "As it is", hint: tr ? "Renklere dokunulmaz" : "Colours untouched" },
              { id: "bw", text: tr ? "Siyah-beyaz" : "Black & white", hint: tr ? "Renkler tamamen gider" : "No colour at all" },
              { id: "sepia", text: tr ? "Eski fotoğraf" : "Sepia", hint: tr ? "Kahverengi tonlar (sepya)" : "Brown tones" },
              { id: "vintage", text: tr ? "Nostaljik" : "Vintage", hint: tr ? "Yıllanmış albüm havası" : "Old album feel" },
              { id: "warm", text: tr ? "Sıcak" : "Warm", hint: tr ? "Sarı-turuncu ışık" : "Yellow-orange light" },
              { id: "cool", text: tr ? "Serin" : "Cool", hint: tr ? "Mavimsi ışık" : "Bluish light" },
              { id: "fade", text: tr ? "Soluk" : "Faded", hint: tr ? "Yumuşak, açık renkler" : "Soft, light colours" },
            ]}
          />
          <div className="field--full grid gap-4 sm:grid-cols-2">
            <Slider label={tr ? "Parlaklık" : "Brightness"} value={a.brightness} min={-100} max={100} onChange={(v) => set("brightness", v)} />
            <Slider label={tr ? "Kontrast" : "Contrast"} value={a.contrast} min={-100} max={100} hint={tr ? "Açık ve koyu yerler arasındaki fark" : "Difference between light and dark"} onChange={(v) => set("contrast", v)} />
            <Slider label={tr ? "Renk canlılığı" : "Saturation"} value={a.saturation} min={-100} max={100} hint={tr ? "Sağa çektikçe renkler canlanır" : "Right makes colours stronger"} onChange={(v) => set("saturation", v)} />
            <Slider label={tr ? "Sıcaklık" : "Warmth"} value={a.warmth} min={-100} max={100} hint={tr ? "Sola mavimsi, sağa sarımsı" : "Left bluish, right yellowish"} onChange={(v) => set("warmth", v)} />
            <Slider label={tr ? "Keskinlik" : "Sharpness"} value={a.sharpen} min={0} max={100} hint={tr ? "Ayrıntıları belirginleştirir" : "Makes details crisper"} onChange={(v) => set("sharpen", v)} />
            <Slider label={tr ? "Kenarları koyulaştır" : "Darken the edges"} value={a.vignette} min={0} max={100} onChange={(v) => set("vignette", v)} />
          </div>
          <div className="field--full">
            <button type="button" onClick={() => setA(ADJUST_DEFAULT)} className="ph-btn">
              {tr ? "Her şeyi sıfırla" : "Reset all"}
            </button>
          </div>
        </>
      )}
    </PhotoToolShell>
  );
}
