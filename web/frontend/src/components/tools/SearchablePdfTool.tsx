import { useEffect, useRef, useState } from "react";
import { FileListHead } from "../common/FileListHead";
import { ChainResult } from "../chain/ChainResult";
import { Check, Download, FileCheck2, FileText, Loader2, Lock, Search, Share2, Sparkles, Trash2 } from "lucide-react";
import type { Language } from "../../i18n/landing";
import { ToolRating } from "../common/ToolRating";
import { RunsWhereBadge } from "../common/RunsWhereBadge";
import { ToolUploadPanel } from "../common/ToolUploadPanel";
import { imagesToSearchablePdf, pdfBytesToBlob } from "../../lib/clientPdf";
import {
  getPdfPageCount,
  imageFileToCanvas,
  ocrImagesToWords,
  pdfAlreadyHasText,
  renderPdfToCanvases,
  type OcrWord,
} from "../../lib/ocr";
import { PlanLimitNotice } from "../common/PlanLimitNotice";
import { useCurrentTier } from "../../lib/currentPlan";
import { OCR_PAGE_LIMITS } from "../../lib/planTiers";
import { pageCapSentence } from "../../lib/planLimitCopy";
import { canvasToJpegBlob } from "../../lib/documentScan";
import { totalSizeLimitMessage, useFileLimitMB } from "../../lib/uploadLimits";
import { TotalSizeWarning } from "../common/TotalSizeWarning";


/**
 * ARANABİLİR PDF aracı (SEO araç sayfası çekirdeği). Taranmış PDF veya görselleri
 * cihazda OCR'lar (Türkçe + İngilizce) ve görüntünün üzerine görünmez metin katmanı
 * gömerek aranabilir/kopyalanabilir PDF üretir.
 *
 * ERİŞİM: Metin tanıma tamamen kullanıcının cihazında çalışır, sunucuya dosya
 * gitmez ve işletme maliyeti yoktur. Bu yüzden araç ÜCRETSİZ planda da açıktır;
 * yalnızca ÜYE GİRİŞİ ister (misafirde kayıt duvarı çıkar).
 */
export function SearchablePdfTool({
  language,
  isSignedIn,
  onUpgrade,
  onLogin,
  initialFile,
}: {
  language: Language;
  /** Üye girişi yapılmış mı? Araç ücretsizdir, yalnızca giriş ister. */
  isSignedIn?: boolean;
  /** Misafirde kayıt ekranına götürür. */
  onUpgrade?: () => void;
  onLogin?: () => void;
  /** Araçlar arası aktarım (Taramalarım / PDF Merkezi) ile gelen dosya. */
  initialFile?: File | null;
}) {
  const tr = language === "tr";
  const limitMB = useFileLimitMB();
  const [files, setFiles] = useState<File[]>([]);
  const [ocrPct, setOcrPct] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showJoin, setShowJoin] = useState(false);
  const [result, setResult] = useState<{ blob: Blob; filename: string; capped: boolean } | null>(null);
  const tier = useCurrentTier();
  // Belge başına sayfa sınırı (paket merdiveni; panelden değişir). 0 = üyelik ister (kayıt duvarı zaten çıkar).
  const pageCap = OCR_PAGE_LIMITS[tier] > 0 ? OCR_PAGE_LIMITS[tier] : Number.POSITIVE_INFINITY;
  const [pageCounts, setPageCounts] = useState<number[]>([]);
  const totalPages = pageCounts.reduce((a, b) => a + b, 0);
  useEffect(() => {
    let off = false;
    void Promise.all(files.map((f) => (f.type === "application/pdf" ? getPdfPageCount(f) : Promise.resolve(1)))).then((c) => {
      if (!off) setPageCounts(c);
    });
    return () => {
      off = true;
    };
  }, [files]);
  const capNotice = Number.isFinite(pageCap) && totalPages > pageCap ? pageCapSentence({ table: OCR_PAGE_LIMITS, tier, language, total: totalPages, done: false }) : null;

  function addFiles(list: FileList | File[]) {
    setError(null);
    const arr = Array.from(list).filter(
      (f) => f.type === "application/pdf" || f.type.startsWith("image/"),
    );
    if (arr.length === 0) {
      setError(tr ? "Lütfen PDF veya görsel ekleyin." : "Please add a PDF or images.");
      return;
    }
    setFiles((prev) => [...prev, ...arr]);
    setResult(null);
  }

  // Araçlar arası aktarım: dışarıdan gelen PDF/görseli bir kez listeye ekle.
  const loadedInitialRef = useRef<File | null>(null);
  useEffect(() => {
    if (initialFile && loadedInitialRef.current !== initialFile) {
      loadedInitialRef.current = initialFile;
      addFiles([initialFile]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- addFiles güncel closure'dan alınır
  }, [initialFile]);

  const removeFile = (i: number) => setFiles((prev) => prev.filter((_, k) => k !== i));
  const reset = () => {
    setFiles([]);
    setResult(null);
    setError(null);
    setOcrPct(null);
  };

  const totalSizeError = totalSizeLimitMessage(files, limitMB, language);

  async function run() {
    if (files.length === 0 || totalSizeError) return;
    if (!isSignedIn) {
      setShowJoin(true);
      return;
    }
    setError(null);
    // Yalnız PDF verildiyse ve her sayfasında zaten yazı katmanı varsa OCR gereksizdir:
    // sayfaları resme çevirmek kaliteyi ve dosya boyutunu bozar. Kullanıcıya nedenini söyle.
    if (files.every((f) => f.type === "application/pdf")) {
      const checks = await Promise.all(files.map((f) => pdfAlreadyHasText(f)));
      if (checks.every(Boolean)) {
        setError(
          tr
            ? "Bu PDF zaten aranabilir: bütün sayfalarındaki yazılar seçilebiliyor. Yazı tanımaya gerek yok, dosyayı olduğu gibi kullanabilirsin."
            : "This PDF is already searchable: every page has a selectable text layer. No OCR is needed — you can use the file as it is.",
        );
        return;
      }
    }
    setOcrPct(0);
    try {
      // Sayfalar PARÇA PARÇA işlenir (tümü aynı anda bellekte tutulmaz); plan sınırını aşan sayfalar işlenmez, sonuçta söylenir.
      const fontBytes = await fetch("/fonts/Roboto-Regular.ttf").then((r) => r.arrayBuffer());
      const counts = await Promise.all(files.map((f, i) => (pageCounts[i] ?? (f.type === "application/pdf" ? getPdfPageCount(f) : Promise.resolve(1)))));
      const grand = counts.reduce((a, b) => a + b, 0);
      const toDo = Math.max(1, Math.min(grand || 1, pageCap));
      const pages: Array<{ bytes: ArrayBuffer; mime: string; words: OcrWord[] }> = [];
      let remaining = pageCap;
      let capped = false;
      const CHUNK = 8;
      const doChunk = async (canvases: HTMLCanvasElement[]) => {
        const before = pages.length;
        const jpegs = await Promise.all(canvases.map((c) => canvasToJpegBlob(c, 0.9)));
        const words = await ocrImagesToWords(canvases, (p) => setOcrPct(Math.min(1, (before + p.ratio * canvases.length) / toDo)));
        const bufs = await Promise.all(jpegs.map((b) => b.arrayBuffer()));
        bufs.forEach((bytes, i) => pages.push({ bytes, mime: "image/jpeg", words: words[i] ?? [] }));
        for (const c of canvases) {
          c.width = 0;
          c.height = 0;
        }
      };
      for (let fi = 0; fi < files.length; fi++) {
        const f = files[fi]!;
        if (remaining <= 0) {
          capped = true;
          break;
        }
        if (f.type === "application/pdf") {
          const n = counts[fi] || 0;
          if (n === 0) {
            await doChunk(await renderPdfToCanvases(f, 2, Number.isFinite(remaining) ? remaining : 300));
            remaining -= 1;
            continue;
          }
          const take = Math.min(n, remaining);
          if (take < n) capped = true;
          for (let from = 1; from <= take; from += CHUNK) {
            await doChunk(await renderPdfToCanvases(f, 2, Math.min(CHUNK, take - from + 1), from));
          }
          remaining -= take;
        } else {
          await doChunk([await imageFileToCanvas(f)]);
          remaining -= 1;
        }
      }
      if (pages.length === 0) throw new Error("no pages");
      const outBytes = await imagesToSearchablePdf(pages, fontBytes);
      setResult({ blob: pdfBytesToBlob(outBytes), filename: "aranabilir.pdf", capped });
    } catch {
      setError(tr ? "Aranabilir PDF oluşturulamadı." : "Could not create the searchable PDF.");
    } finally {
      setOcrPct(null);
    }
  }

  function downloadBlob(blob: Blob, name: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 15000);
  }

  async function shareResult() {
    if (!result) return;
    const f = new File([result.blob], result.filename, { type: "application/pdf" });
    const nav = navigator as Navigator & {
      canShare?: (d: { files: File[] }) => boolean;
      share?: (d: { files: File[]; title?: string }) => Promise<void>;
    };
    try {
      if (nav.canShare?.({ files: [f] }) && nav.share) await nav.share({ files: [f], title: result.filename });
    } catch {
      /* iptal */
    }
  }
  const canShare =
    typeof navigator !== "undefined" &&
    typeof (navigator as Navigator & { canShare?: unknown }).canShare === "function";

  if (result) {
    return (
      <div className="overflow-hidden rounded-3xl border border-emerald-500/30 bg-gradient-to-b from-emerald-500/[0.08] to-transparent p-8 text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30">
          <Check className="h-8 w-8" />
        </div>
        <p className="mt-4 inline-flex items-center justify-center gap-2.5 text-xl font-bold text-white">
          {tr ? "Aranabilir PDF hazır" : "Searchable PDF ready"}
          <FileCheck2 className="h-5 w-5 text-emerald-400" aria-hidden />
        </p>
        <p className="mt-1 text-sm text-slate-400">
          {tr ? "Artık Ctrl+F ile arayabilir, metni kopyalayabilirsiniz." : "You can now search with Ctrl+F and copy text."}
        </p>
        {result.capped && <PlanLimitNotice language={language} source="ocr_pages" className="mx-auto mt-4 max-w-xl text-left" text={pageCapSentence({ table: OCR_PAGE_LIMITS, tier, language, total: 0, done: true })} />}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => downloadBlob(result.blob, result.filename)}
            className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 px-6 py-3 text-sm font-bold text-white transition hover:from-blue-500 hover:to-indigo-500"
          >
            <Download className="h-4 w-4" />
            {tr ? "İndir" : "Download"}
          </button>
          {canShare && (
            <button
              type="button"
              onClick={() => void shareResult()}
              className="inline-flex items-center gap-2 rounded-2xl border border-white/15 bg-white/[0.04] px-6 py-3 text-sm font-bold text-white transition hover:bg-white/[0.08]"
            >
              <Share2 className="h-4 w-4" />
              {tr ? "Paylaş" : "Share"}
            </button>
          )}
          <button
            type="button"
            onClick={reset}
            className="rounded-2xl border border-white/15 px-6 py-3 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.06]"
          >
            {tr ? "Yeni belge" : "New file"}
          </button>
        </div>
        <ToolRating toolSlug="aranabilir-pdf" language={language} />
        <ChainResult blob={result.blob} filename={result.filename} source="aranabilir-pdf" language={language} />
      </div>
    );
  }

  return (
    <div>
      <p className="mb-3 flex justify-end">
        <RunsWhereBadge onDevice language={language} />
      </p>
      <ToolUploadPanel
        toolId="aranabilir-pdf"
        language={language}
        accept="application/pdf,image/png,image/jpeg,image/jpg,image/webp"
        multiple
        compact={files.length > 0}
        showHeader={false}
        showBenefits={files.length === 0}
        onFiles={(fl) => addFiles(fl)}
        title={tr ? "PDF veya görselleri buraya sürükle" : "Drag a PDF or images here"}
        hint={[
          tr ? "ya da tıklayıp seç" : "or click to choose",
          tr ? "taranmış PDF, JPG, PNG" : "scanned PDF, JPG, PNG",
        ].filter(Boolean).join(" · ")}
        limitMB={limitMB}
      />

      {files.length > 0 && (
        <>
        <FileListHead count={files.length} language={language} />
        <ul className="space-y-2">
          {files.map((f, i) => (
            <li key={i} className="nb-file-card flex items-center gap-3 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2.5">
              <span className="nb-file-icon flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] text-cyan-300">
                <FileText className="h-4 w-4" />
              </span>
              <p className="nb-file-name min-w-0 flex-1 truncate text-[13px] font-medium text-slate-100">{f.name}</p>
              <button
                type="button"
                onClick={() => removeFile(i)}
                className="shrink-0 rounded-md p-1.5 text-slate-400 transition hover:bg-red-500/10 hover:text-red-400"
                aria-label={tr ? "Kaldır" : "Remove"}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
        </>
      )}

      {error && (
        <p className="mt-3 rounded-xl border border-red-500/20 bg-red-500/[0.06] px-4 py-2.5 text-[13px] text-red-300">
          {error}
        </p>
      )}

      <PlanLimitNotice language={language} source="ocr_pages" text={capNotice} className="mt-3" />

      {ocrPct !== null && (
        <div className="mt-4 rounded-2xl border border-violet-400/25 bg-violet-500/[0.08] px-5 py-3.5">
          <p className="flex items-center gap-2 text-[13px] font-semibold text-violet-100">
            <Loader2 className="h-4 w-4 animate-spin" />
            {tr ? "Metin taranıyor (OCR)…" : "Recognizing text (OCR)…"}
            <span className="ml-auto tabular-nums">{Math.round(ocrPct * 100)}%</span>
          </p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-violet-400 transition-[width] duration-300" style={{ width: `${Math.round(ocrPct * 100)}%` }} />
          </div>
        </div>
      )}

      {!isSignedIn && (
        <p className="mt-3 flex items-center justify-center gap-1.5 text-[12px] font-medium text-violet-300/90">
          <Sparkles className="h-3.5 w-3.5" />
          {tr
            ? "Ücretsiz — yalnızca üye girişi gerekir"
            : "Free — you only need to sign in"}
        </p>
      )}

      <TotalSizeWarning message={totalSizeError} className="mt-3" />

      <button
        type="button"
        onClick={() => void run()}
        disabled={ocrPct !== null || files.length === 0 || totalSizeError !== null}
        className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-6 py-4 text-[16px] font-bold text-white shadow-[0_18px_44px_-12px_rgba(124,58,237,0.7)] ring-1 ring-white/10 transition hover:from-violet-500 hover:to-fuchsia-500 disabled:pointer-events-none disabled:opacity-40"
      >
        {ocrPct !== null ? (
          <>
            <Loader2 className="h-5 w-5 animate-spin" />
            {tr ? "İşleniyor…" : "Processing…"}
          </>
        ) : (
          <>
            {isSignedIn ? <Search className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
            {tr ? "Aranabilir PDF Yap" : "Make searchable PDF"}
          </>
        )}
      </button>

      {/* Kayıt duvarı — araç ücretsiz, yalnızca giriş ister. */}
      {showJoin && !isSignedIn && (
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/65 p-4 sm:items-center" onClick={() => setShowJoin(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-3xl border border-violet-400/30 bg-[#0f1424] p-6 shadow-2xl">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500/25 to-fuchsia-500/25 text-fuchsia-300 ring-1 ring-fuchsia-400/30">
              <Search className="h-7 w-7" />
            </div>
            <p className="mt-4 text-center text-lg font-bold text-white">
              {tr ? "Aranabilir PDF — ücretsiz" : "Searchable PDF — free"}
            </p>
            <p className="mt-1 text-center text-[13px] text-slate-400">
              {tr
                ? "Belgelerinizi Ctrl+F ile aranabilir, kopyalanabilir yapın — metin cihazınızda tanınır, dosyanız yüklenmez. Ücretsiz üyelikle kullanabilirsiniz."
                : "Make documents searchable and copyable with Ctrl+F — text is recognized on your device, your file is not uploaded. Included with a free account."}
            </p>
            <button
              type="button"
              onClick={() => {
                setShowJoin(false);
                onUpgrade?.();
              }}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-6 py-3.5 text-sm font-bold text-white transition hover:from-violet-500 hover:to-fuchsia-500"
            >
              <Sparkles className="h-4 w-4" />
              {tr ? "Ücretsiz üye ol" : "Create a free account"}
            </button>
            {onLogin && (
              <button
                type="button"
                onClick={() => {
                  setShowJoin(false);
                  onLogin();
                }}
                className="mt-2 w-full py-1 text-[13px] font-medium text-slate-400 transition hover:text-slate-200"
              >
                {tr ? "Zaten üyeyim — giriş yap" : "I already have an account — log in"}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
