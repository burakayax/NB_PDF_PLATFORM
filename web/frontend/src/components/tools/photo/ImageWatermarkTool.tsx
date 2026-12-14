import { useEffect, useRef, useState } from "react";
import { Move, Stamp } from "lucide-react";
import type { Language } from "../../../i18n/landing";
import { baseName, drawWatermark, loadLogo, resolveOutFormat, watermarkImage, type WmPosition } from "../../../lib/imageEdit";
import { outputQuality } from "../../../lib/outputQuality";
import { PhotoToolShell } from "./PhotoToolShell";
import { PhotoPreview } from "./photoStage";
import { Chips, PosIcon, Slider, Warn } from "./fields";


/** Seçilen görselin üzerinde filigranı canlı gösteren küçük tuval. */
function LivePreview({ url, draw }: { url: string; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const drawRef = useRef(draw);
  drawRef.current = draw;
  const [ready, setReady] = useState(0);

  useEffect(() => {
    const img = new Image();
    img.onload = () => { imgRef.current = img; setReady((n) => n + 1); };
    img.src = url;
  }, [url]);

  useEffect(() => {
    const c = ref.current;
    const img = imgRef.current;
    if (!c || !img) return;
    const s = Math.min(1, 720 / Math.max(img.naturalWidth, img.naturalHeight));
    c.width = Math.round(img.naturalWidth * s);
    c.height = Math.round(img.naturalHeight * s);
    const ctx = c.getContext("2d")!;
    ctx.drawImage(img, 0, 0, c.width, c.height);
    drawRef.current(ctx, c.width, c.height);
  });

  void ready;
  return <canvas ref={ref} className="mx-auto max-h-[340px] max-w-full rounded-lg" />;
}

/** FİLİGRAN EKLE — yazı filigranı: konum, tekrarlı desen, açı, saydamlık. Canlı önizleme. */
export function ImageWatermarkTool({ language }: { language: Language }) {
  const tr = language === "tr";
  const [kind, setKind] = useState<"text" | "logo">("text");
  const [logo, setLogo] = useState<HTMLImageElement | null>(null);
  const [logoName, setLogoName] = useState("");
  const [logoPct, setLogoPct] = useState(18);
  const [logoErr, setLogoErr] = useState("");
  const [text, setText] = useState("");
  const [color, setColor] = useState("#ffffff");
  const [opacity, setOpacity] = useState(55);
  const [sizePct, setSizePct] = useState(7);
  const [angle, setAngle] = useState(0);
  const [position, setPosition] = useState<WmPosition>("br");

  const wm = { text, color, opacity: opacity / 100, sizePct, angle, position, logo: kind === "logo" ? logo : null, logoPct };

  return (
    <PhotoToolShell
      toolId="resme-filigran-ekleme"
      language={language}
      multiple
      hidePreview
      note={{ tr: "JPG, PNG, WebP, HEIC · birden çok görsele aynı anda eklenir", en: "JPG, PNG, WebP, HEIC · applies to many images at once" }}
      runLabel={{ tr: "Filigranı ekle", en: "Add watermark" }}
      busyLabel={{ tr: "Ekleniyor…", en: "Adding…" }}
      run={async (file) => {
        if (kind === "text" && !text.trim()) throw new Error(tr ? "user:Önce basılacak yazıyı yazın." : "user:Enter the watermark text first.");
        if (kind === "logo" && !logo) throw new Error(tr ? "user:Önce logo dosyasını seçin." : "user:Choose the logo file first.");
        const out = resolveOutFormat("auto", file!);
        const r = await watermarkImage(file!, { ...wm, format: out, quality: await outputQuality(file!, out), background: "#ffffff" });
        return { blob: r.blob, filename: `${baseName(file!.name)}-filigranli.${r.ext}`, note: `${r.width} × ${r.height} px` };
      }}
    >
      {(ctx) => (
        <>
          <Chips icon={Stamp}
            label={tr ? "Fotoğrafın üstüne ne basılsın?" : "What to stamp on the photo?"}
            value={kind}
            onChange={setKind}
            options={[
              { id: "text", text: tr ? "Yazı" : "Text", hint: tr ? "Adınız ya da «© 2026» gibi bir not" : "Your name or a note like © 2026" },
              { id: "logo", text: "Logo", hint: tr ? "Kendi logo resminiz (arkası boş olursa en iyisi)" : "Your logo (best with a see-through background)" },
            ]}
          />
          {kind === "text" ? (
            <label className="field field--full">
              <span>{tr ? "Basılacak yazı" : "Text to stamp"}</span>
              <input value={text} maxLength={80} onChange={(e) => setText(e.target.value)} placeholder={tr ? "Örn. © Adınız 2026" : "e.g. © Your name 2026"} />
              {!text.trim() && <span className="field-hint">{tr ? "Önce bir yazı girin." : "Enter some text first."}</span>}
            </label>
          ) : (
            <div className="field field--full">
              <span>{tr ? "Logo dosyası" : "Logo file"}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml,.heic,.heif"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  setLogoErr("");
                  try { setLogo(await loadLogo(f)); setLogoName(f.name); } catch { setLogo(null); setLogoName(""); setLogoErr(tr ? "Bu logo dosyası açılamadı. PNG ya da JPG deneyin." : "This logo file could not be opened. Try PNG or JPG."); }
                }}
              />
              {logoName && <span className="field-hint">{logoName}</span>}
              {logoErr && <Warn>{logoErr}</Warn>}
              <Slider label={tr ? "Logo boyutu" : "Logo size"} value={logoPct} min={4} max={50} unit="%" onChange={setLogoPct} hint={tr ? "Sayı büyüdükçe logo fotoğrafta daha geniş yer kaplar." : "Higher means a wider logo."} />
            </div>
          )}

          {ctx.previewUrl && (
            <PhotoPreview>
            <div className="field field--full">
              <span>{tr ? "Önizleme" : "Preview"}</span>
              <div className="rounded-xl border border-white/[0.08] bg-[#0b0f1a] p-3">
                <LivePreview url={ctx.previewUrl} draw={(c, w, h) => drawWatermark(c, w, h, wm)} />
              </div>
            </div>
            </PhotoPreview>
          )}

          <Chips icon={Move}
            label={tr ? "Nerede dursun?" : "Where should it go?"}
            value={position}
            onChange={(v) => { setPosition(v); if (v === "tile" && angle === 0) setAngle(-30); }}
            options={[
              { id: "br" as WmPosition, text: tr ? "Sağ alt" : "Bottom right", visual: <PosIcon pos="br" /> },
              { id: "bl" as WmPosition, text: tr ? "Sol alt" : "Bottom left", visual: <PosIcon pos="bl" /> },
              { id: "bc" as WmPosition, text: tr ? "Alt orta" : "Bottom centre", visual: <PosIcon pos="bc" /> },
              { id: "tr" as WmPosition, text: tr ? "Sağ üst" : "Top right", visual: <PosIcon pos="tr" /> },
              { id: "tl" as WmPosition, text: tr ? "Sol üst" : "Top left", visual: <PosIcon pos="tl" /> },
              { id: "tc" as WmPosition, text: tr ? "Üst orta" : "Top centre", visual: <PosIcon pos="tc" /> },
              { id: "mc" as WmPosition, text: tr ? "Tam orta" : "Centre", visual: <PosIcon pos="mc" /> },
              { id: "ml" as WmPosition, text: tr ? "Sol orta" : "Middle left", visual: <PosIcon pos="ml" /> },
              { id: "mr" as WmPosition, text: tr ? "Sağ orta" : "Middle right", visual: <PosIcon pos="mr" /> },
              { id: "tile" as WmPosition, text: tr ? "Her yere tekrar tekrar" : "Repeated everywhere", visual: <PosIcon pos="tile" /> },
            ]}
          />

          <div className="grid gap-4 sm:grid-cols-2 field--full">
            {kind === "text" && <label className="field">
              <span>{tr ? "Yazı boyutu" : "Text size"}: <span className="text-nb-accent">%{sizePct}</span></span>
              <input type="range" min={2} max={30} value={sizePct} onChange={(e) => setSizePct(Number(e.target.value))} className="accent-cyan-500" style={{ padding: 0, border: 0, background: "transparent" }} />
            </label>}
            <label className="field">
              <span>{tr ? "Ne kadar belirgin olsun?" : "How visible?"}: <span className="text-nb-accent">%{opacity}</span></span>
              <input type="range" min={10} max={100} value={opacity} onChange={(e) => setOpacity(Number(e.target.value))} className="accent-cyan-500" style={{ padding: 0, border: 0, background: "transparent" }} />
            </label>
            <label className="field">
              <span>{tr ? "Yazı ne kadar yatık olsun?" : "How tilted?"}: <span className="text-nb-accent">{angle}°</span></span>
              <input type="range" min={-90} max={90} step={5} value={angle} onChange={(e) => setAngle(Number(e.target.value))} className="accent-cyan-500" style={{ padding: 0, border: 0, background: "transparent" }} />
            </label>
            {kind === "text" && <label className="field">
              <span>{tr ? "Yazı rengi" : "Text colour"}</span>
              <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-[46px] cursor-pointer p-1" />
            </label>}
          </div>

        </>
      )}
    </PhotoToolShell>
  );
}
