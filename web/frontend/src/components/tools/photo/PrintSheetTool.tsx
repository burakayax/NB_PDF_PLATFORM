import { useState } from "react";
import { BetweenVerticalStart, Crop, File, FileDown, Ruler, Scissors } from "lucide-react";
import { PDFDocument } from "pdf-lib";
import type { Language } from "../../../i18n/landing";
import { baseName } from "../../../lib/imageEdit";
import { canvasToBlob, drawFit, fileToCanvas, makeCanvas } from "../../../lib/imageOps";
import { customPaper, CUSTOM_PAPER_OPTION, mmToPx, PAPERS, PRODUCTS, withDpi } from "../../../lib/printMeta";
import { PhotoToolShell } from "./PhotoToolShell";
import { PhotoPreview } from "./photoStage";
import { Chips, LiveCanvas, Warn, SizeInput } from "./fields";

function layout(sw: number, sh: number, pw: number, ph: number, gap: number, margin: number) {
  const best = (landscape: boolean) => {
    const W = landscape ? sh : sw, H = landscape ? sw : sh;
    const cols = Math.max(0, Math.floor((W - 2 * margin + gap) / (pw + gap))), rows = Math.max(0, Math.floor((H - 2 * margin + gap) / (ph + gap)));
    return { W, H, cols, rows, n: cols * rows };
  };
  const a = best(false), b = best(true);
  return b.n > a.n ? b : a;
}

type Sheet = { W: number; H: number; cols: number; rows: number; n: number };

/** Hücreleri çizer: k = mm başına piksel; imgs sırayla dağıtılır. */
function paintSheet(ctx: CanvasRenderingContext2D, k: number, L: Sheet, pw: number, ph: number, gap: number, marks: "none" | "frame" | "corner", fit: "cover" | "contain", imgs: { s: CanvasImageSource; w: number; h: number }[]) {
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, L.W * k, L.H * k);
  const totalW = L.cols * pw + (L.cols - 1) * gap, totalH = L.rows * ph + (L.rows - 1) * gap;
  const ox = (L.W - totalW) / 2, oy = (L.H - totalH) / 2;
  let i = 0;
  for (let r = 0; r < L.rows; r++) for (let c = 0; c < L.cols; c++, i++) {
    const x = (ox + c * (pw + gap)) * k, y = (oy + r * (ph + gap)) * k, w = pw * k, h = ph * k;
    const im = imgs[i % imgs.length]!;
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    drawFit(ctx, im.s, im.w, im.h, x, y, w, h, fit);
    ctx.restore();
    ctx.strokeStyle = "#6b7280";
    ctx.lineWidth = Math.max(1, k * 0.12);
    if (marks === "frame") ctx.strokeRect(x, y, w, h);
    if (marks === "corner") {
      const o = k * 1, len = k * 3;
      const seg = (x1: number, y1: number, x2: number, y2: number) => { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); };
      for (const [cx, cy, sx, sy] of [[x, y, -1, -1], [x + w, y, 1, -1], [x, y + h, -1, 1], [x + w, y + h, 1, 1]] as const) {
        seg(cx + sx * o, cy, cx + sx * (o + len), cy);
        seg(cx, cy + sy * o, cx, cy + sy * (o + len));
      }
    }
  }
}

/** BASKI SAYFASI DİZ — aynı tasarımı (ya da birkaç fotoğrafı) kâğıda sığabildiği kadar çoğaltır; magnet, etiket, rozet için. */
export function PrintSheetTool({ language }: { language: Language }) {
  const tr = language === "tr";
  const [item, setItem] = useState("magnet-6x9");
  const [cw, setCw] = useState(60);
  const [ch, setCh] = useState(90);
  const [paper, setPaper] = useState("a4");
  const [gap, setGap] = useState(4);
  const [margin, setMargin] = useState(8);
  const [marks, setMarks] = useState<"none" | "frame" | "corner">("corner");
  const [fit, setFit] = useState<"cover" | "contain">("cover");
  const [out, setOut] = useState<"jpg" | "pdf">("pdf");
  const DPI = 300;

  const custom = item === "custom";
  const pr = PRODUCTS.find((x) => x.id === item);
  const pw = custom ? Math.min(400, Math.max(8, cw)) : pr!.w;
  const ph = custom ? Math.min(400, Math.max(8, ch)) : pr!.h;
  const [pcw, setPcw] = useState(200);
  const [pch, setPch] = useState(300);
  const p = paper === "custom" ? customPaper(pcw, pch) : PAPERS.find((x) => x.id === paper)!;
  const L = layout(p.w, p.h, pw, ph, gap, margin);

  return (
    <PhotoToolShell
      toolId="magnet-baski-sayfasi"
      language={language}
      multiple
      combine
      hidePreview
      note={{ tr: "Bir fotoğraf ekleyin: hepsi aynı olur. Birkaç tane ekleyin: sırayla dağıtılır.", en: "Add one photo: all cells are the same. Add several: they are spread in turn." }}
      runLabel={{ tr: "Baskı sayfasını oluştur", en: "Create print sheet" }}
      busyLabel={{ tr: "Hazırlanıyor…", en: "Preparing…" }}
      run={async (_f, ctx) => {
        if (!L.n) throw new Error(tr ? "user:Bu ölçü seçilen kâğıda sığmıyor. Daha büyük kâğıt ya da daha küçük ölçü seçin." : "user:This size does not fit the chosen paper. Pick bigger paper or a smaller size.");
        const imgs: { s: CanvasImageSource; w: number; h: number }[] = [];
        for (const f of ctx.files) { const c = await fileToCanvas(f, 3500); imgs.push({ s: c, w: c.width, h: c.height }); }
        const k = mmToPx(1, DPI);
        const { c, ctx: g } = makeCanvas(L.W * k, L.H * k);
        paintSheet(g, k, L, pw, ph, gap, marks, fit, imgs);
        const jpg = await withDpi(await canvasToBlob(c, "image/jpeg", 0.95), DPI);
        const base = `${baseName(ctx.files[0]!.name)}-${custom ? `${pw}x${ph}mm` : item}-${p.id}`;
        const note = `${L.n} ${tr ? "adet" : "pcs"} · ${L.W} × ${L.H} mm`;
        if (out === "jpg") return { blob: jpg, filename: `${base}.jpg`, note };
        const pdf = await PDFDocument.create();
        const img = await pdf.embedJpg(new Uint8Array(await jpg.arrayBuffer()));
        const pt = (mm: number) => (mm / 25.4) * 72;
        const page = pdf.addPage([pt(L.W), pt(L.H)]);
        page.drawImage(img, { x: 0, y: 0, width: pt(L.W), height: pt(L.H) });
        return { blob: new Blob([(await pdf.save()) as BlobPart], { type: "application/pdf" }), filename: `${base}.pdf`, note };
      }}
    >
      {(ctx) => (
        <>
          <Chips icon={Ruler}
            label={tr ? "Her bir magnet ya da etiket kaç santim olsun?" : "How big is each magnet or sticker?"}
            value={item}
            onChange={setItem}
            options={[...PRODUCTS.filter((x) => x.w <= 150 && x.h <= 150).map((x) => ({ id: x.id, text: tr ? x.tr : x.en })), { id: "custom", text: tr ? "Kendi ölçüm (cm ya da mm)" : "My own size (cm or mm)" }]}
          />
          {custom && <SizeInput tr={tr} wMm={cw} hMm={ch} onChange={(w, h) => { setCw(w); setCh(h); }} />}
          <Chips icon={File} label={tr ? "Hangi kâğıda basacaksınız?" : "Which paper will you print on?"} value={paper} onChange={setPaper} options={PAPERS.filter((x) => ["10x15", "13x18", "a5", "a4", "a3"].includes(x.id)).map((x) => ({ id: x.id, text: tr ? x.tr : x.en })).concat([{ id: CUSTOM_PAPER_OPTION.id, text: tr ? CUSTOM_PAPER_OPTION.tr : CUSTOM_PAPER_OPTION.en }])} hint={L.n ? (tr ? `Sayfaya ${L.n} adet sığar (${L.cols} × ${L.rows}).` : `${L.n} fit on the sheet (${L.cols} × ${L.rows}).`) : tr ? "Sığmıyor." : "Does not fit."} />
          {paper === "custom" && <SizeInput tr={tr} wMm={pcw} hMm={pch} onChange={(w, h) => { setPcw(w); setPch(h); }} label={tr ? "Kâğıdın ölçüsü" : "Paper size"} />}
          <Chips icon={Scissors} label={tr ? "Keserken yol gösterecek çizgi olsun mu?" : "Guide lines for cutting?"} value={marks} onChange={setMarks} options={[{ id: "corner", text: tr ? "Köşelere kısa çizgi" : "Short corner lines", hint: tr ? "Resmin üstüne iz düşmez" : "Nothing printed on the picture" }, { id: "frame", text: tr ? "Etrafına ince çizgi" : "Thin outline", hint: tr ? "Çizginin üzerinden kesersiniz" : "Cut along the line" }, { id: "none", text: tr ? "Çizgi olmasın" : "No lines" }]} />
          <Chips icon={BetweenVerticalStart} label={tr ? "Resimlerin arasında ne kadar boşluk kalsın?" : "Space between pictures?"} value={gap} onChange={setGap} options={[{ id: 0, text: tr ? "Bitişik" : "No gap" }, { id: 3, text: "3 mm" }, { id: 4, text: "4 mm" }, { id: 6, text: "6 mm" }]} hint={marks === "corner" && gap < 3 ? (tr ? "Köşe çizgilerinin görünmesi için en az 3 mm boşluk bırakın." : "Leave at least 3 mm so corner lines show.") : undefined} />
          <div className="field--full">
            <Chips icon={Crop} label={tr ? "Fotoğraf kutunun şekline uymazsa ne olsun?" : "If the photo does not match the shape?"} value={fit} onChange={setFit} options={[{ id: "cover", text: tr ? "Kenarları kes" : "Crop the edges", hint: tr ? "Boşluk kalmaz" : "No gaps" }, { id: "contain", text: tr ? "Tamamı görünsün" : "Show it all", hint: tr ? "Kenarda beyaz boşluk kalabilir" : "White margins may remain" }]} />
          </div>
          <Chips icon={FileDown} label={tr ? "Sayfa hangi dosya olarak insin?" : "Download the sheet as?"} value={out} onChange={setOut} options={[{ id: "pdf", text: "PDF", hint: tr ? "Yazıcıdan ya da baskıcıda basmak için (önerilir)" : "For printing (recommended)" }, { id: "jpg", text: "JPG", hint: tr ? "Resim dosyası olarak" : "As a picture file" }]} />
          <Warn>{tr ? "Bir baskı firmasına verecekseniz, istedikleri ölçü ve kesim düzenini önceden sorun." : "If a print shop will produce it, ask for their size and cutting layout first."}</Warn>
          {ctx.previewUrl && L.n > 0 && (
            <PhotoPreview>
            <div className="field field--full">
              <span>{tr ? "Önizleme" : "Preview"} — {L.W} × {L.H} mm</span>
              <LiveCanvas url={ctx.previewUrl} maxSide={520} draw={(c, _w, _h, img) => {
                const k = 520 / Math.max(L.W, L.H);
                c.canvas.width = Math.round(L.W * k); c.canvas.height = Math.round(L.H * k);
                paintSheet(c, k, L, pw, ph, gap, marks, fit, [{ s: img, w: img.naturalWidth, h: img.naturalHeight }]);
              }} />
              {ctx.files.length > 1 && <span className="field-hint">{tr ? "Önizlemede ilk fotoğraf görünür; dosyada hepsi sırayla dağıtılır." : "The preview shows the first photo; the file spreads all of them in turn."}</span>}
            </div>
            </PhotoPreview>
          )}
        </>
      )}
    </PhotoToolShell>
  );
}
