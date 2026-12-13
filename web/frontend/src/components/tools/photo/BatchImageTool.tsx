import { useState } from "react";
import { FileImage, Minimize2, Move, Stamp } from "lucide-react";
import type { Language } from "../../../i18n/landing";
import { baseName, drawWatermark, loadLogo, type WmPosition } from "../../../lib/imageEdit";
import { canvasToBlob, fileToCanvas } from "../../../lib/imageOps";
import { extForFormat, type OutputFormat } from "../../../lib/imageCompress";
import { outputQuality } from "../../../lib/outputQuality";
import { PhotoToolShell } from "./PhotoToolShell";
import { PopupSection } from "../../common/PopupSection";
import { Chips, ColorField, PosIcon, Slider, Warn } from "./fields";

/** TOPLU GÖRSEL İŞLEME — yüzlerce fotoğrafı aynı anda küçült, türünü değiştir, filigran ekle; ZIP olarak indir. */
export function BatchImageTool({ language }: { language: Language }) {
  const tr = language === "tr";
  const [maxSide, setMaxSide] = useState(2048);
  const [fmt, setFmt] = useState<OutputFormat>("image/jpeg");
  const [wm, setWm] = useState("");
  const [kind, setKind] = useState<"text" | "logo">("text");
  const [logo, setLogo] = useState<HTMLImageElement | null>(null);
  const [logoName, setLogoName] = useState("");
  const [logoPct, setLogoPct] = useState(16);
  const [pos, setPos] = useState<WmPosition>("br");
  const [wmSize, setWmSize] = useState(5);
  const [wmOpacity, setWmOpacity] = useState(55);
  const [wmColor, setWmColor] = useState("#ffffff");
  const [suffix, setSuffix] = useState("");

  return (
    <PhotoToolShell
      toolId="toplu-resim-boyutlandirma"
      language={language}
      multiple
      hidePreview
      note={{ tr: "Çok sayıda görsel ekleyebilirsiniz · hepsi cihazınızda işlenir", en: "Add as many images as you like · all processed on your device" }}
      runLabel={{ tr: "Hepsini işle (ZIP)", en: "Process all (ZIP)" }}
      busyLabel={{ tr: "İşleniyor…", en: "Processing…" }}
      run={async (file) => {
        const c = await fileToCanvas(file!, maxSide || undefined);
        const hasWm = kind === "logo" ? !!logo : !!wm.trim();
        if (hasWm) drawWatermark(c.getContext("2d")!, c.width, c.height, { text: wm, color: wmColor, opacity: wmOpacity / 100, sizePct: wmSize, angle: pos === "tile" ? -30 : 0, position: pos, logo: kind === "logo" ? logo : null, logoPct });
        const downscaled = maxSide > 0 && Math.max(c.width, c.height) === maxSide;
        const blob = await canvasToBlob(c, fmt, await outputQuality(file!, fmt, downscaled));
        return { blob, filename: `${baseName(file!.name)}${suffix}.${extForFormat(fmt)}` };
      }}
    >
      {(ctx) => (
        <>
          <p className="field--full text-[13px] text-slate-300">{tr ? `${ctx.files.length} görsel hazır.` : `${ctx.files.length} image(s) ready.`}</p>
          <Chips icon={Minimize2} label={tr ? "Fotoğraflar küçültülsün mü?" : "Shrink the photos?"} value={maxSide} onChange={setMaxSide} options={[{ id: 0, text: tr ? "Hayır, aynı kalsın" : "No, keep as is", hint: tr ? "Ölçüler değişmez" : "Size stays the same" }, { id: 1024, text: tr ? "Küçük" : "Small", hint: tr ? "1024 piksel · mesajla göndermek için" : "1024 px · for messaging" }, { id: 1600, text: tr ? "Orta" : "Medium", hint: tr ? "1600 piksel · web sitesi için" : "1600 px · for websites" }, { id: 2048, text: tr ? "Büyük" : "Large", hint: tr ? "2048 piksel · ekranda net görünür" : "2048 px · crisp on screens" }, { id: 3000, text: tr ? "Çok büyük" : "Extra large", hint: tr ? "3000 piksel · küçük boy baskı için" : "3000 px · for small prints" }]} hint={tr ? "Sayı, fotoğrafın uzun kenarını anlatır. Zaten küçük olan fotoğraf büyütülmez." : "The number is the long side of the photo. Small photos are not enlarged."} />
          <Chips icon={FileImage} label={tr ? "Hangi dosya türünde insin?" : "Which file type?"} value={fmt} onChange={setFmt} options={[{ id: "image/jpeg", text: "JPG", hint: tr ? "Her yerde açılır; çoğu kişi bunu seçer" : "Opens everywhere; the usual choice" }, { id: "image/png", text: "PNG", hint: tr ? "Şeffaf yerler korunur; dosya büyür" : "Keeps transparency; bigger file" }, { id: "image/webp", text: "WebP", hint: tr ? "İnternet sitesi için küçük dosya" : "Small file for websites" }]} />
          <div className="field--full">
            <PopupSection
              title={tr ? "Üzerine adınızı ya da logonuzu basın (isteğe bağlı)" : "Stamp your name or logo on them (optional)"}
              summary={kind === "logo" ? (logo ? `Logo · ${logoName}` : tr ? "Logo seçilmedi" : "No logo chosen") : wm.trim() ? wm : tr ? "Yok" : "None"}
            >
              <div className="grid gap-4">
                <Chips icon={Stamp}
                  label={tr ? "Ne basılsın?" : "What to stamp?"}
                  value={kind}
                  onChange={setKind}
                  options={[{ id: "text", text: tr ? "Yazı" : "Text", hint: tr ? "Adınız ya da kısa bir not" : "Your name or a short note" }, { id: "logo", text: "Logo", hint: tr ? "Kendi logo resminiz" : "Your own logo picture" }]}
                />
                {kind === "text" ? (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="field"><span>{tr ? "Basılacak yazı" : "Text to stamp"}</span><input value={wm} onChange={(e) => setWm(e.target.value)} maxLength={60} placeholder={tr ? "© Adınız" : "© Your name"} /></label>
                    <ColorField label={tr ? "Yazı rengi" : "Text colour"} value={wmColor} onChange={setWmColor} />
                    <Slider label={tr ? "Yazı boyutu" : "Text size"} value={wmSize} min={2} max={20} unit="%" onChange={setWmSize} />
                  </div>
                ) : (
                  <div className="field">
                    <span>{tr ? "Logo dosyası" : "Logo file"}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml,.heic,.heif"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        try { setLogo(await loadLogo(f)); setLogoName(f.name); } catch { setLogo(null); setLogoName(""); }
                      }}
                    />
                    <Slider label={tr ? "Logo boyutu" : "Logo size"} value={logoPct} min={4} max={50} unit="%" onChange={setLogoPct} />
                  </div>
                )}
                <Chips icon={Move}
                  label={tr ? "Nerede dursun?" : "Where should it go?"}
                  value={pos}
                  onChange={setPos}
                  options={[
                    { id: "br", text: tr ? "Sağ alt köşe" : "Bottom right", visual: <PosIcon pos="br" /> },
                    { id: "bl", text: tr ? "Sol alt köşe" : "Bottom left", visual: <PosIcon pos="bl" /> },
                    { id: "mc", text: tr ? "Tam orta" : "Centre", visual: <PosIcon pos="mc" /> },
                    { id: "tr", text: tr ? "Sağ üst köşe" : "Top right", visual: <PosIcon pos="tr" /> },
                    { id: "tl", text: tr ? "Sol üst köşe" : "Top left", visual: <PosIcon pos="tl" /> },
                    { id: "tile", text: tr ? "Her yere tekrar tekrar" : "Repeated everywhere", visual: <PosIcon pos="tile" /> },
                  ]}
                />
                <Slider label={tr ? "Ne kadar belirgin olsun?" : "How visible?"} value={wmOpacity} min={10} max={100} unit="%" onChange={setWmOpacity} />
              </div>
            </PopupSection>
          </div>
          <label className="field field--full"><span>{tr ? "Dosya adının sonuna eklenecek kelime (isteğe bağlı)" : "Word to add to the end of file names (optional)"}</span><input value={suffix} onChange={(e) => setSuffix(e.target.value)} placeholder="-kucuk" maxLength={20} /><span className="field-hint">{tr ? "Örnek: «-kucuk» yazarsanız tatil.jpg, tatil-kucuk.jpg olur." : "Example: with “-small”, trip.jpg becomes trip-small.jpg."}</span></label>
          <Warn>{tr ? "Fotoğraflar yeniden kaydedilir; içlerindeki konum ve çekim bilgileri silinir. Asıl dosyalarınızı saklayın." : "Photos are re-saved; their location and camera details are removed. Keep your originals."}</Warn>
        </>
      )}
    </PhotoToolShell>
  );
}
