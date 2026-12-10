import { useState } from "react";
import { LayoutGrid } from "lucide-react";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { Language } from "../../../i18n/landing";
import { fileToCanvas, canvasToBlob } from "../../../lib/imageOps";
import { PhotoToolShell } from "./PhotoToolShell";
import { Chips, GridIcon } from "./fields";

const ascii = (s: string) =>
  s.replace(/ç/g, "c").replace(/Ç/g, "C").replace(/ğ/g, "g").replace(/Ğ/g, "G").replace(/ı/g, "i").replace(/İ/g, "I").replace(/ö/g, "o").replace(/Ö/g, "O").replace(/ş/g, "s").replace(/Ş/g, "S").replace(/ü/g, "u").replace(/Ü/g, "U").replace(/[^\x20-\x7e]/g, "");

/** KONTAK SAYFASI — çok sayıda fotoğrafı dosya adlarıyla birlikte A4 PDF'e dizer (müşteriye seçtirmek için). */
export function ContactSheetTool({ language }: { language: Language }) {
  const tr = language === "tr";
  const [cols, setCols] = useState(4);
  const [names, setNames] = useState(true);

  return (
    <PhotoToolShell
      toolId="kontak-sayfasi"
      language={language}
      multiple
      combine
      hidePreview
      note={{ tr: "Yüzlerce fotoğraf ekleyebilirsiniz", en: "Add hundreds of photos" }}
      runLabel={{ tr: "Kontak sayfası oluştur (PDF)", en: "Create contact sheet (PDF)" }}
      busyLabel={{ tr: "Hazırlanıyor…", en: "Preparing…" }}
      run={async (_f, ctx) => {
        const pdf = await PDFDocument.create();
        const font = await pdf.embedFont(StandardFonts.Helvetica);
        const PW = 595.28, PH = 841.89, M = 28, G = 8;
        const cw = (PW - 2 * M - G * (cols - 1)) / cols;
        const ch = cw * 0.75 + (names ? 14 : 0);
        const rows = Math.max(1, Math.floor((PH - 2 * M + G) / (ch + G)));
        let page = pdf.addPage([PW, PH]);
        for (let i = 0; i < ctx.files.length; i++) {
          const slot = i % (cols * rows);
          if (i > 0 && slot === 0) page = pdf.addPage([PW, PH]);
          const col = slot % cols, row = Math.floor(slot / cols);
          const x = M + col * (cw + G), yTop = PH - M - row * (ch + G);
          const f = ctx.files[i]!;
          const c = await fileToCanvas(f, 600);
          const jpg = await pdf.embedJpg(new Uint8Array(await (await canvasToBlob(c, "image/jpeg", 0.8)).arrayBuffer()));
          const boxH = cw * 0.75, k = Math.min(cw / jpg.width, boxH / jpg.height);
          const w = jpg.width * k, h = jpg.height * k;
          page.drawRectangle({ x, y: yTop - boxH, width: cw, height: boxH, color: rgb(0.95, 0.95, 0.95) });
          page.drawImage(jpg, { x: x + (cw - w) / 2, y: yTop - boxH + (boxH - h) / 2, width: w, height: h });
          if (names) page.drawText(ascii(f.name).slice(0, Math.floor(cw / 4.2)), { x, y: yTop - boxH - 10, size: 7.5, font, color: rgb(0.2, 0.2, 0.2) });
        }
        const bytes = await pdf.save();
        return { blob: new Blob([bytes as BlobPart], { type: "application/pdf" }), filename: "kontak-sayfasi.pdf", note: `${ctx.files.length} ${tr ? "fotoğraf" : "photos"} · ${pdf.getPageCount()} ${tr ? "sayfa" : "page(s)"}` };
      }}
    >
      {(ctx) => (
        <>
          <p className="field--full text-[13px] text-slate-300">{tr ? `${ctx.files.length} fotoğraf` : `${ctx.files.length} photos`}</p>
          <Chips icon={LayoutGrid} label={tr ? "Bir satırda kaç fotoğraf olsun?" : "Photos in each row?"} value={cols} onChange={setCols} options={[3, 4, 5, 6].map((n, i) => ({ id: n, text: tr ? `${n} fotoğraf` : `${n} photos`, hint: (tr ? ["Büyük görünür", "Orta boy", "Küçük", "Çok küçük, sayfa az"] : ["Large", "Medium", "Small", "Tiny, fewer pages"])[i], visual: <GridIcon cols={n} rows={3} /> }))} />
          <label className="field--full flex items-center gap-2 text-[13px] text-nb-muted"><input type="checkbox" checked={names} onChange={(e) => setNames(e.target.checked)} style={{ width: "1rem" }} />{tr ? "Her fotoğrafın altına dosya adını yaz" : "Write the file name under each photo"}</label>
        </>
      )}
    </PhotoToolShell>
  );
}
