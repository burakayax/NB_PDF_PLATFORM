import { useState } from "react";
import { Crop, FileImage, FlipHorizontal2, Package, Printer, Scissors, Type } from "lucide-react";
import type { Language } from "../../../i18n/landing";
import { PopupSection } from "../../common/PopupSection";
import { baseName } from "../../../lib/imageEdit";
import { canvasToBlob, fileToCanvas, makeCanvas } from "../../../lib/imageOps";
import { mmToPx, PRODUCTS, withDpi } from "../../../lib/printMeta";
import { PhotoToolShell } from "./PhotoToolShell";
import { PhotoPreview } from "./photoStage";
import { Chips, ColorField, LiveCanvas, Slider, Warn, SizeInput } from "./fields";

type P = {
  W: number; H: number; // mm, taşma payı dahil
  bleed: number; fit: "cover" | "contain"; zoom: number; offX: number; offY: number; bg: string;
  text: string; textColor: string; textSize: number; textPos: "top" | "center" | "bottom";
  trimW: number; trimH: number; safe: number;
};

/** Tuvale tasarımı çizer. k = mm başına piksel. Görsel + yazı; kılavuzlar ayrıdır. */
function paint(ctx: CanvasRenderingContext2D, k: number, img: CanvasImageSource, iw: number, ih: number, p: P) {
  const Wp = p.W * k, Hp = p.H * k;
  ctx.fillStyle = p.bg;
  ctx.fillRect(0, 0, Wp, Hp);
  const base = p.fit === "cover" ? Math.max(Wp / iw, Hp / ih) : Math.min(Wp / iw, Hp / ih);
  const sc = base * p.zoom;
  const dw = iw * sc, dh = ih * sc;
  const dx = (Wp - dw) / 2 - (p.fit === "cover" ? (p.offX / 100) * Math.max(0, dw - Wp) / 2 : -(p.offX / 100) * Wp / 2);
  const dy = (Hp - dh) / 2 - (p.fit === "cover" ? (p.offY / 100) * Math.max(0, dh - Hp) / 2 : -(p.offY / 100) * Hp / 2);
  ctx.drawImage(img, dx, dy, dw, dh);
  const t = p.text.trim();
  if (t) {
    const font = Math.max(6, (Math.min(p.trimW, p.trimH) * p.textSize) / 100) * k;
    ctx.font = `700 ${font}px "Segoe UI", Arial, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const inset = (p.bleed + p.safe) * k + font / 2;
    const y = p.textPos === "top" ? inset : p.textPos === "bottom" ? Hp - inset : Hp / 2;
    ctx.lineJoin = "round";
    ctx.lineWidth = Math.max(2, font / 8);
    ctx.strokeStyle = "rgba(0,0,0,0.45)";
    ctx.strokeText(t, Wp / 2, y, Wp - 2 * inset);
    ctx.fillStyle = p.textColor;
    ctx.fillText(t, Wp / 2, y, Wp - 2 * inset);
  }
}

/** KİŞİYE ÖZEL ÜRÜN BASKISI — kupa, magnet, rozet, yastık vb. için fotoğrafı ürünün baskı ölçüsüne hazırlar. */
export function ProductPrintTool({ language }: { language: Language }) {
  const tr = language === "tr";
  const [prod, setProd] = useState("mug");
  const [cw, setCw] = useState(100);
  const [ch, setCh] = useState(100);
  const [bleed, setBleed] = useState(3);
  const [fit, setFit] = useState<"cover" | "contain">("cover");
  const [zoom, setZoom] = useState(1);
  const [offX, setOffX] = useState(0);
  const [offY, setOffY] = useState(0);
  const [bg, setBg] = useState("#ffffff");
  const [mirror, setMirror] = useState(false);
  const [dpi, setDpi] = useState(300);
  const [fmt, setFmt] = useState<"image/png" | "image/jpeg">("image/png");
  const [text, setText] = useState("");
  const [textColor, setTextColor] = useState("#ffffff");
  const [textSize, setTextSize] = useState(12);
  const [textPos, setTextPos] = useState<"top" | "center" | "bottom">("bottom");

  const custom = prod === "custom";
  const pr = PRODUCTS.find((x) => x.id === prod);
  const trimW = custom ? Math.min(1500, Math.max(10, cw)) : pr!.w;
  const trimH = custom ? Math.min(1500, Math.max(10, ch)) : pr!.h;
  const safe = custom ? 4 : pr!.safe;
  const sideSafe = custom ? 0 : pr?.sideSafe ?? 0;
  const circle = !custom && !!pr?.circle;
  const params: P = { W: trimW + 2 * bleed, H: trimH + 2 * bleed, bleed, fit, zoom, offX, offY, bg, text, textColor, textSize, textPos, trimW, trimH, safe };

  const effDpi = (iw: number, ih: number) => {
    const Wp = mmToPx(params.W, dpi), Hp = mmToPx(params.H, dpi);
    const base = fit === "cover" ? Math.max(Wp / iw, Hp / ih) : Math.min(Wp / iw, Hp / ih);
    return Math.round(dpi / (base * zoom));
  };

  return (
    <PhotoToolShell
      toolId="kupa-baski-hazirlama"
      language={language}
      hidePreview
      runLabel={{ tr: "Baskı dosyasını hazırla", en: "Prepare print file" }}
      busyLabel={{ tr: "Hazırlanıyor…", en: "Preparing…" }}
      run={async (file) => {
        const src = await fileToCanvas(file!, 12000);
        const k = mmToPx(1, dpi);
        const { c, ctx } = makeCanvas(params.W * k, params.H * k);
        paint(ctx, k, src, src.width, src.height, params);
        let out = c;
        if (mirror) {
          const m = makeCanvas(c.width, c.height);
          m.ctx.translate(c.width, 0);
          m.ctx.scale(-1, 1);
          m.ctx.drawImage(c, 0, 0);
          out = m.c;
        }
        const blob = await withDpi(await canvasToBlob(out, fmt, 0.95, bg), dpi);
        const name = custom ? `${trimW}x${trimH}mm` : prod;
        return { blob, filename: `${baseName(file!.name)}-${name}-baski${mirror ? "-ayna" : ""}.${fmt === "image/png" ? "png" : "jpg"}`, note: `${params.W} × ${params.H} mm · ${c.width} × ${c.height} px · ${dpi} DPI` };
      }}
    >
      {(ctx) => (
        <>
          <Chips icon={Package}
            label={tr ? "Hangi ürüne basılacak?" : "Which product?"}
            value={prod}
            onChange={setProd}
            options={[...PRODUCTS.map((x) => ({ id: x.id, text: tr ? x.tr : x.en })), { id: "custom", text: tr ? "Başka bir ölçü" : "Another size", hint: tr ? "En ve boyu siz yazın" : "Type width and height" }]}
          />
          {custom && <SizeInput tr={tr} wMm={cw} hMm={ch} onChange={(w, h) => { setCw(w); setCh(h); }} />}
          <Warn>{tr ? "Baskı firmaları farklı ölçü kullanabilir. Siparişten önce firmanızın istediği ölçüyü sorun; onunki geçerlidir." : "Print shops may use different sizes. Ask yours before ordering; their size applies."}</Warn>

          {ctx.previewUrl && (
            <PhotoPreview>
            <div className="field field--full">
              <span>{tr ? "Önizleme" : "Preview"} — {trimW} × {trimH} mm{bleed ? (tr ? ` (+${bleed} mm taşma payı)` : ` (+${bleed} mm bleed)`) : ""}</span>
              <LiveCanvas
                url={ctx.previewUrl}
                maxSide={560}
                draw={(c, _w, _h, img) => {
                  const k = 560 / Math.max(params.W, params.H);
                  c.canvas.width = Math.round(params.W * k);
                  c.canvas.height = Math.round(params.H * k);
                  paint(c, k, img, img.naturalWidth, img.naturalHeight, params);
                  // Kılavuzlar yalnız önizlemede; çıktıya girmez.
                  c.save();
                  c.lineWidth = 1.5;
                  c.setLineDash([6, 4]);
                  c.strokeStyle = "rgba(34,211,238,.95)";
                  const bx = bleed * k, by = bleed * k, tw = trimW * k, th = trimH * k;
                  if (circle) { c.beginPath(); c.arc(bx + tw / 2, by + th / 2, Math.min(tw, th) / 2, 0, Math.PI * 2); c.stroke(); }
                  else c.strokeRect(bx, by, tw, th);
                  c.strokeStyle = "rgba(250,204,21,.95)";
                  const sx = bx + (safe + sideSafe) * k;
                  const sy = by + safe * k;
                  const sw = tw - 2 * (safe + sideSafe) * k;
                  const sh = th - 2 * safe * k;
                  if (circle) { c.beginPath(); c.arc(bx + tw / 2, by + th / 2, Math.max(1, Math.min(tw, th) / 2 - safe * k), 0, Math.PI * 2); c.stroke(); }
                  else if (sw > 0 && sh > 0) c.strokeRect(sx, sy, sw, sh);
                  c.restore();
                }}
              />
              <span className="field-hint">{tr ? "Mavi çizginin dışı kesilir. Yüz ve yazılar sarı çizginin içinde kalsın." : "Blue line: trim size. Yellow line: keep important faces and text inside it."}{sideSafe ? (tr ? " Kupada kulp tarafındaki uçlara ek boşluk bırakılmıştır." : " Extra space is kept at the handle ends of the mug.") : ""}</span>
              {ctx.dims && (() => {
                const e = effDpi(ctx.dims.w, ctx.dims.h);
                return e < 200 ? (
                  <Warn>{tr ? `Bu fotoğraf bu ürün boyutunda yaklaşık ${e} DPI verir; baskı bulanık ya da kırık çıkabilir. Daha büyük (yüksek çözünürlüklü) bir fotoğraf isteyin ya da ölçüyü küçültün.` : `At this product size the photo gives about ${e} DPI; the print may look blurry or blocky. Ask for a larger, higher-resolution photo or use a smaller size.`}</Warn>
                ) : (
                  <span className="field-hint text-emerald-300">{tr ? `Yaklaşık ${e} DPI — ${e >= 300 ? "baskı için net." : "fotoğraf baskısı için yeterli; ince yazılarda 300 DPI daha güvenli."}` : `About ${e} DPI — ${e >= 300 ? "sharp for print." : "fine for photo prints; 300 DPI is safer for thin text."}`}</span>
                );
              })()}
            </div>
            </PhotoPreview>
          )}

          <Chips icon={Crop} label={tr ? "Fotoğraf ürünün şekline uymazsa ne olsun?" : "If the photo does not match the product shape?"} value={fit} onChange={setFit} options={[{ id: "cover", text: tr ? "Kenarları kes" : "Crop the edges", hint: tr ? "Boşluk kalmaz" : "No gaps" }, { id: "contain", text: tr ? "Tamamı görünsün" : "Show it all", hint: tr ? "Kalan yer seçtiğiniz renge boyanır" : "The rest is filled with your colour" }]} />
          <div className="field--full grid gap-4 sm:grid-cols-3">
            <Slider label={tr ? "Yakınlaştır" : "Zoom"} value={Math.round(zoom * 100)} min={100} max={300} unit="%" onChange={(v) => setZoom(v / 100)} />
            <Slider label={tr ? "Sağa–sola" : "Left–right"} value={offX} min={-100} max={100} onChange={setOffX} />
            <Slider label={tr ? "Yukarı–aşağı" : "Up–down"} value={offY} min={-100} max={100} onChange={setOffY} />
          </div>
          {fit === "contain" && <div className="field--full"><ColorField label={tr ? "Boşluk rengi" : "Margin colour"} value={bg} onChange={setBg} /></div>}

          <Chips icon={Scissors} label={tr ? "Kenardan ne kadar fazlalık bırakılsın? (taşma payı)" : "Extra at the edges (bleed)"} value={bleed} onChange={setBleed} options={[{ id: 0, text: tr ? "Yok" : "None" }, { id: 2, text: "2 mm" }, { id: 3, text: tr ? "3 mm (yaygın)" : "3 mm (common)" }, { id: 5, text: "5 mm" }]} hint={tr ? "Kesimde kenarda beyaz çizgi kalmasın diye resim biraz taşar. Firmanız istemiyorsa «Yok» seçin." : "The picture extends past the trim so no white edge shows after cutting. Choose None if your shop does not want it."} />

          <div className="field--full">
            <PopupSection title={tr ? "Kişiye özel yazı (isim, tarih, mesaj)" : "Personal text (name, date, message)"} summary={text.trim() ? text : tr ? "Yazı yok" : "No text"}>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="field field--full"><span>{tr ? "Yazı" : "Text"}</span><input value={text} maxLength={60} onChange={(e) => setText(e.target.value)} placeholder={tr ? "Örn. Ayşe & Ali · 14.08.2026" : "e.g. Anna & Tom · 14.08.2026"} /></label>
                <ColorField label={tr ? "Yazı rengi" : "Text colour"} value={textColor} onChange={setTextColor} />
                <Slider label={tr ? "Yazı boyutu" : "Text size"} value={textSize} min={4} max={30} unit="%" onChange={setTextSize} />
                <Chips icon={Type} label={tr ? "Yazı nerede dursun?" : "Where should the text go?"} value={textPos} onChange={setTextPos} options={[{ id: "bottom", text: tr ? "Altta" : "Bottom" }, { id: "center", text: tr ? "Ortada" : "Centre" }, { id: "top", text: tr ? "Üstte" : "Top" }]} />
              </div>
            </PopupSection>
          </div>

          <div className="field--full">
            <PopupSection title={tr ? "Baskıcı özel bir şey isterse (isteğe bağlı)" : "If your print shop asks (optional)"} summary={`${dpi} DPI · ${fmt === "image/png" ? "PNG" : "JPG"}${mirror ? (tr ? " · ayna" : " · mirrored") : ""}`}>
              <div className="grid gap-4">
                <Chips icon={FlipHorizontal2} label={tr ? "Resim ters (ayna görüntüsü) hazırlansın mı?" : "Prepare mirrored?"} value={mirror ? "yes" : "no"} onChange={(v) => setMirror(v === "yes")} options={[{ id: "no", text: tr ? "Hayır" : "No" }, { id: "yes", text: tr ? "Evet" : "Yes", hint: tr ? "Kâğıda basılıp ütü ya da presle ürüne geçirilecekse" : "If printed on paper and heat-pressed onto the item" }]} hint={tr ? "Emin değilseniz baskı firmasına sorun; yanlış seçilirse yazılar ters çıkar." : "If unsure, ask your print shop; wrong choice gives reversed text."} />
                <Chips icon={Printer} label={tr ? "Baskı netliği" : "Print sharpness"} value={dpi} onChange={setDpi} options={[{ id: 300, text: tr ? "En net" : "Sharpest", hint: tr ? "300 DPI · önerilen" : "300 DPI · recommended" }, { id: 200, text: tr ? "İyi" : "Good", hint: "200 DPI" }, { id: 150, text: tr ? "Orta" : "Fair", hint: "150 DPI" }]} />
                <Chips icon={FileImage} label={tr ? "Dosya türü" : "File type"} value={fmt} onChange={setFmt} options={[{ id: "image/png", text: "PNG", hint: tr ? "En net hâli; baskı için önerilir" : "Sharpest; recommended for print" }, { id: "image/jpeg", text: "JPG", hint: tr ? "Daha küçük dosya; gönderimi kolay" : "Smaller; easy to send" }]} />
              </div>
            </PopupSection>
          </div>
        </>
      )}
    </PhotoToolShell>
  );
}
