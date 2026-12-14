import { useState } from "react";
import { Crop, Scaling } from "lucide-react";
import type { Language } from "../../../i18n/landing";
import { encodeGif } from "../../../lib/gifEncoder";
import { drawFit, fileToCanvas, makeCanvas } from "../../../lib/imageOps";
import { PhotoToolShell } from "./PhotoToolShell";
import { Chips, ColorField, Slider } from "./fields";

/** GIF OLUŞTUR — birkaç fotoğraftan döngülü animasyonlu GIF. */
export function GifMakerTool({ language }: { language: Language }) {
  const tr = language === "tr";
  const [delay, setDelay] = useState(600);
  const [side, setSide] = useState(480);
  const [fit, setFit] = useState<"cover" | "contain">("cover");
  const [bg, setBg] = useState("#000000");

  return (
    <PhotoToolShell
      toolId="fotograftan-gif-yapma"
      language={language}
      multiple
      combine
      note={{ tr: "2–30 fotoğraf · sıra, eklediğiniz sıradır", en: "2–30 photos · order is the order you add them" }}
      runLabel={{ tr: "GIF oluştur", en: "Create GIF" }}
      busyLabel={{ tr: "Oluşturuluyor…", en: "Creating…" }}
      run={async (_f, ctx) => {
        const files = ctx.files.slice(0, 30);
        if (files.length < 2) throw new Error(tr ? "user:GIF için en az 2 fotoğraf ekleyin." : "user:Add at least 2 photos for a GIF.");
        const first = await fileToCanvas(files[0]!, 2000);
        const asp = first.width / first.height;
        const W = asp >= 1 ? side : Math.round(side * asp), H = asp >= 1 ? Math.round(side / asp) : side;
        const frames: ImageData[] = [];
        for (const f of files) {
          const src = f === files[0] ? first : await fileToCanvas(f, 2000);
          const { ctx: g } = makeCanvas(W, H);
          g.fillStyle = bg; g.fillRect(0, 0, W, H);
          drawFit(g, src, src.width, src.height, 0, 0, W, H, fit);
          frames.push(g.getImageData(0, 0, W, H));
        }
        const bytes = encodeGif(frames, delay);
        return { blob: new Blob([bytes as BlobPart], { type: "image/gif" }), filename: "animasyon.gif", note: `${files.length} ${tr ? "kare" : "frames"} · ${W} × ${H} px` };
      }}
    >
      {() => (
        <>
          <div className="field--full">
            <Slider label={tr ? "Her fotoğraf ekranda ne kadar kalsın?" : "How long does each photo stay?"} value={delay} min={100} max={3000} step={100} format={(v) => `${(v / 1000).toLocaleString(tr ? "tr-TR" : "en-US")} ${tr ? "saniye" : "s"}`} onChange={setDelay} />
            </div>
          <Chips icon={Scaling} label={tr ? "Hareketli resim ne büyüklükte olsun?" : "How big should the animation be?"} value={side} onChange={setSide} options={[{ id: 320, text: tr ? "Küçük" : "Small", hint: tr ? "320 piksel · en hafif dosya" : "320 px · lightest file" }, { id: 480, text: tr ? "Orta" : "Medium", hint: tr ? "480 piksel · çoğu kişi için uygun" : "480 px · good for most" }, { id: 640, text: tr ? "Büyük" : "Large", hint: tr ? "640 piksel" : "640 px" }, { id: 800, text: tr ? "Çok büyük" : "Extra large", hint: tr ? "800 piksel · dosya ağırlaşır" : "800 px · heavy file" }]} />
          <Chips icon={Crop} label={tr ? "Fotoğrafların boyları farklıysa ne olsun?" : "If the photos differ in shape?"} value={fit} onChange={setFit} options={[{ id: "cover", text: tr ? "Kenarları kes" : "Crop the edges", hint: tr ? "Boşluk kalmaz, taşan yer gider" : "No gaps, overflow is cut" }, { id: "contain", text: tr ? "Tamamı görünsün" : "Show everything", hint: tr ? "Kalan boşluk renkle doldurulur" : "Gaps are filled with colour" }]} />
          {fit === "contain" && <div className="field--full"><ColorField label={tr ? "Boşluk rengi" : "Padding colour"} value={bg} onChange={setBg} /></div>}
          <p className="field--full text-[12px] text-slate-400">{tr ? "GIF az sayıda renk kullanır; bu yüzden fotoğraflarda renk geçişleri biraz bantlı görünebilir." : "GIF is limited to 256 colours; photos may show slight banding."}</p>
        </>
      )}
    </PhotoToolShell>
  );
}
