import { useEffect, useState } from "react";
import { Check, Copy } from "lucide-react";
import type { Language } from "../../../i18n/landing";
import { baseName } from "../../../lib/imageEdit";
import { fileToCanvas } from "../../../lib/imageOps";
import type { OcrLine } from "../../../lib/ocr";
import { PhotoToolShell, type ShellOut } from "./PhotoToolShell";
import { PlanLimitNotice } from "../../common/PlanLimitNotice";
import { useCurrentTier } from "../../../lib/currentPlan";
import { OCR_PAGE_LIMITS } from "../../../lib/planTiers";
import { pageCapSentence } from "../../../lib/planLimitCopy";

/** OCR satırlarını düz metne çevirir: satır sonları korunur, belirgin boşluklu yerde boş satır konur. */
export function textFromLines(lines: OcrLine[]): string {
  const out: string[] = [];
  let prevBottom: number | null = null;
  let prevH = 0;
  for (const ln of lines) {
    const t = ln.words.map((w) => w.text).join(" ").trim();
    if (!t) continue;
    const top = ln.bbox.y0;
    const h = Math.max(1, ln.bbox.y1 - ln.bbox.y0);
    if (prevBottom !== null && top - prevBottom > Math.max(prevH, h) * 0.9) out.push("");
    out.push(t);
    prevBottom = ln.bbox.y1;
    prevH = h;
  }
  return out.join("\n");
}

function ResultText({ out, tr }: { out: ShellOut; tr: boolean }) {
  const [text, setText] = useState("");
  const [done, setDone] = useState(false);
  useEffect(() => { void out.blob.text().then(setText); }, [out.blob]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); } catch { /* izin yoksa seçip kopyalanır */ }
    setDone(true);
    setTimeout(() => setDone(false), 1800);
  };
  return (
    <div className="ph-result">
      <div className="field field--full">
        <span>{tr ? "Okunan yazı" : "Recognised text"}</span>
        <textarea readOnly value={text} rows={10} className="w-full" style={{ resize: "vertical", fontFamily: "inherit" }} onFocus={(e) => e.currentTarget.select()} />
        <button type="button" className="ph-iconbtn mt-2 inline-flex w-auto items-center gap-2 px-4" onClick={() => void copy()}>
          {done ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          <span className="text-[13px] font-bold">{done ? (tr ? "Kopyalandı" : "Copied") : tr ? "Yazıyı kopyala" : "Copy text"}</span>
        </button>
      </div>
    </div>
  );
}

/** RESİMDEN YAZIYA ÇEVİR — fotoğraf, ekran görüntüsü ya da belge fotoğrafındaki yazıyı cihazda okur (OCR). */
export function ImageTextExtractTool({ language }: { language: Language }) {
  const tr = language === "tr";
  const tier = useCurrentTier();
  // Her görsel bir sayfa sayılır; sınırı aşan görseller işlenmez, sonuçta söylenir (panelden değişir).
  const cap = OCR_PAGE_LIMITS[tier] > 0 ? OCR_PAGE_LIMITS[tier] : Number.POSITIVE_INFINITY;
  return (
    <PhotoToolShell
      toolId="resimden-yaziya-cevir"
      language={language}
      multiple
      combine
      plainResult
      note={{ tr: "Fotoğraf, ekran görüntüsü, belge · birden çok olabilir", en: "Photo, screenshot, document · several allowed" }}
      runLabel={{ tr: "Yazıyı oku", en: "Read the text" }}
      busyLabel={{ tr: "Yazı okunuyor…", en: "Reading text…" }}
      extraBelowPreview={<p className="field-hint">{tr ? "Türkçe ve İngilizce okunur. İlk seferde dil dosyası indiği için birkaç saniye sürebilir." : "Turkish and English are read. The first run may take a few seconds while the language file downloads."}</p>}
      run={async (_f, ctx) => {
        const { ocrImagesToLines } = await import("../../../lib/ocr");
        // Sırayla: her görsel okunup bırakılır, hepsi aynı anda bellekte tutulmaz.
        const pages: OcrLine[][] = [];
        const used = ctx.files.slice(0, cap);
        for (const f of used) {
          const c = await fileToCanvas(f);
          pages.push(...(await ocrImagesToLines([c])));
          c.width = 0;
          c.height = 0;
        }
        const text = pages.map(textFromLines).filter(Boolean).join("\n\n");
        if (!text.trim()) throw new Error(tr ? "user:Bu görselde okunabilir yazı bulunamadı. Daha net ve yazısı daha büyük bir fotoğraf deneyin." : "user:No readable text was found. Try a sharper photo with larger text.");
        const words = text.split(/\s+/).filter(Boolean).length;
        return {
          blob: new Blob(["﻿", text], { type: "text/plain;charset=utf-8" }),
          filename: `${ctx.files.length === 1 ? baseName(ctx.files[0]!.name) : "yazi"}.txt`,
          note: `${words} ${tr ? "kelime" : "words"}`,
        };
      }}
      resultExtra={(out, ctx) => (
        <>
          <ResultText out={out} tr={tr} />
          {ctx.files.length > cap && <PlanLimitNotice language={language} source="ocr_pages" className="mt-3" text={pageCapSentence({ table: OCR_PAGE_LIMITS, tier, language, total: 0, done: true })} />}
        </>
      )}
    >
      {(ctx) => (ctx.files.length > cap ? <PlanLimitNotice className="field--full" language={language} source="ocr_pages" text={pageCapSentence({ table: OCR_PAGE_LIMITS, tier, language, total: ctx.files.length, done: false })} /> : null)}
    </PhotoToolShell>
  );
}
