import { useState } from "react";
import { File, Ruler } from "lucide-react";
import type { Language } from "../../../i18n/landing";
import { baseName } from "../../../lib/imageEdit";
import { canvasToBlob, drawFit, fileToCanvas, makeCanvas } from "../../../lib/imageOps";
import { mmToPx, withDpi } from "../../../lib/printMeta";
import { PhotoToolShell } from "./PhotoToolShell";
import { PhotoPreview } from "./photoStage";
import { Chips, LiveCanvas, SizeInput, Slider, Warn } from "./fields";

const PHOTO = [
  { id: "45x60", tr: "4,5 × 6 cm (vesikalık)", en: "4.5 × 6 cm", w: 45, h: 60 },
  { id: "50x60", tr: "5 × 6 cm (biyometrik)", en: "5 × 6 cm", w: 50, h: 60 },
  { id: "35x45", tr: "3,5 × 4,5 cm (biyometrik)", en: "3.5 × 4.5 cm", w: 35, h: 45 },
  { id: "30x40", tr: "3 × 4 cm", en: "3 × 4 cm", w: 30, h: 40 },
  { id: "51x51", tr: "2 × 2 inç (51 × 51 mm)", en: "2 × 2 in (51 × 51 mm)", w: 51, h: 51 },
  { id: "25x35", tr: "2,5 × 3,5 cm", en: "2.5 × 3.5 cm", w: 25, h: 35 },
] as const;
const SHEET = [
  { id: "10x15", w: 100, h: 150, t: "10 × 15 cm" },
  { id: "13x18", w: 130, h: 180, t: "13 × 18 cm" },
  { id: "a4", w: 210, h: 297, t: "A4" },
] as const;

function layout(sw: number, sh: number, pw: number, ph: number, gap: number, margin: number) {
  const best = (landscape: boolean) => {
    const W = landscape ? sh : sw, H = landscape ? sw : sh;
    const cols = Math.max(0, Math.floor((W - 2 * margin + gap) / (pw + gap))), rows = Math.max(0, Math.floor((H - 2 * margin + gap) / (ph + gap)));
    return { W, H, cols, rows, n: cols * rows };
  };
  const a = best(false), b = best(true);
  return b.n > a.n ? b : a;
}

/** VESİKALIK / BİYOMETRİK FOTOĞRAF SAYFASI — tek fotoğrafı seçtiğiniz ebatta çoğaltıp 10×15, 13×18 ya da A4 kâğıda dizer. */
export function IdPhotoSheetTool({ language }: { language: Language }) {
  const tr = language === "tr";
  const [ph, setPh] = useState<string>("45x60");
  const [sh, setSh] = useState<string>("10x15");
  const [pcw, setPcw] = useState(40);
  const [pch, setPch] = useState(50);
  const [scw, setScw] = useState(150);
  const [sch, setSch] = useState(210);
  const [off, setOff] = useState(0);
  const [marks, setMarks] = useState(true);
  const P = ph === "custom" ? { id: "custom", tr: "", en: "", w: pcw, h: pch } : PHOTO.find((x) => x.id === ph)!;
  const S = sh === "custom" ? { id: "custom", w: scw, h: sch, t: `${scw / 10} × ${sch / 10} cm` } : SHEET.find((x) => x.id === sh)!;
  const gap = 2, margin = 5, DPI = 300;
  const L = layout(S.w, S.h, P.w, P.h, gap, margin);

  const paint = (ctx: CanvasRenderingContext2D, k: number, img: CanvasImageSource, iw: number, ih: number) => {
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, L.W * k, L.H * k);
    const totalW = L.cols * P.w + (L.cols - 1) * gap, totalH = L.rows * P.h + (L.rows - 1) * gap;
    const ox = (L.W - totalW) / 2, oy = (L.H - totalH) / 2;
    for (let r = 0; r < L.rows; r++) for (let c = 0; c < L.cols; c++) {
      const x = (ox + c * (P.w + gap)) * k, y = (oy + r * (P.h + gap)) * k, w = P.w * k, h = P.h * k;
      ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
      // dikey kaydırma: yüz çerçevede yukarı/aşağı
      const sc = Math.max(w / iw, h / ih), dw = iw * sc, dh = ih * sc;
      ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) * (0.5 + off / 200), dw, dh);
      ctx.restore();
      if (marks) { ctx.strokeStyle = "#9ca3af"; ctx.lineWidth = Math.max(1, k * 0.15); ctx.strokeRect(x, y, w, h); }
    }
  };

  return (
    <PhotoToolShell
      toolId="vesikalik-fotograf-baski-sayfasi"
      language={language}
      hidePreview
      runLabel={{ tr: "Sayfayı oluştur", en: "Create sheet" }}
      busyLabel={{ tr: "Oluşturuluyor…", en: "Creating…" }}
      run={async (file) => {
        if (!L.n) throw new Error(tr ? "user:Bu fotoğraf ebadı seçilen kâğıda sığmıyor." : "user:This photo size does not fit the chosen paper.");
        const src = await fileToCanvas(file!, 4000);
        const k = mmToPx(1, DPI);
        const { c, ctx } = makeCanvas(L.W * k, L.H * k);
        paint(ctx, k, src, src.width, src.height);
        const blob = await withDpi(await canvasToBlob(c, "image/jpeg", 0.95), DPI);
        return { blob, filename: `${baseName(file!.name)}-${ph}-${sh}.jpg`, note: `${L.n} ${tr ? "adet" : "pcs"} · ${S.t}` };
      }}
    >
      {(ctx) => (
        <>
          <Chips icon={Ruler} label={tr ? "Her bir fotoğraf kaç santim olsun?" : "How big is each photo?"} value={ph} onChange={setPh} options={[...PHOTO.map((x) => ({ id: x.id as string, text: tr ? x.tr : x.en })), { id: "custom", text: tr ? "Başka bir ölçü (siz yazın)" : "Another size (type it)" }]} hint={tr ? "Başvurduğunuz yer hangi ölçüyü istiyorsa onu seçin." : "Pick the size the office asks for."} />
          {ph === "custom" && <SizeInput tr={tr} wMm={pcw} hMm={pch} onChange={(w, h) => { setPcw(w); setPch(h); }} label={tr ? "Fotoğrafın ölçüsü" : "Photo size"} />}
          <Warn>{tr ? "Kurumların istediği ölçü zamanla değişebilir. Başvurmadan önce başvuru ekranındaki ya da kılavuzdaki şartı kontrol edin." : "Required sizes can change. Check the application screen or guide before you apply."}</Warn>
          <Chips icon={File} label={tr ? "Hangi kâğıda basacaksınız?" : "Which paper will you print on?"} value={sh} onChange={setSh} options={[...SHEET.map((x) => ({ id: x.id as string, text: x.t })), { id: "custom", text: tr ? "Başka bir ölçü (siz yazın)" : "Another size (type it)" }]} hint={L.n ? (tr ? `Sayfaya ${L.n} adet sığar.` : `${L.n} fit on the sheet.`) : tr ? "Sığmıyor." : "Does not fit."} />
          {sh === "custom" && <SizeInput tr={tr} wMm={scw} hMm={sch} onChange={(w, h) => { setScw(w); setSch(h); }} label={tr ? "Kâğıdın ölçüsü" : "Paper size"} />}
          <div className="field--full grid gap-4 sm:grid-cols-2">
            <Slider label={tr ? "Yüzü yukarı–aşağı kaydır" : "Move face up–down"} value={off} min={-100} max={100} onChange={setOff} />
            <label className="field"><span>{tr ? "Kesme kolaylığı" : "Easy cutting"}</span><label className="flex items-center gap-2 text-[13px] text-nb-muted"><input type="checkbox" checked={marks} onChange={(e) => setMarks(e.target.checked)} style={{ width: "1rem" }} />{tr ? "Her fotoğrafın etrafına ince çizgi çiz" : "Draw a thin line around each photo"}</label></label>
          </div>
          {ctx.previewUrl && L.n > 0 && (
            <PhotoPreview>
            <div className="field field--full">
              <span>{tr ? "Önizleme" : "Preview"}</span>
              <LiveCanvas url={ctx.previewUrl} maxSide={480} draw={(c, _w, _h, img) => {
                const k = 480 / Math.max(L.W, L.H);
                c.canvas.width = Math.round(L.W * k); c.canvas.height = Math.round(L.H * k);
                paint(c, k, img, img.naturalWidth, img.naturalHeight);
              }} />
            </div>
            </PhotoPreview>
          )}
        </>
      )}
    </PhotoToolShell>
  );
}
