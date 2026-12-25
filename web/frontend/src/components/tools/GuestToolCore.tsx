import { ToolText } from "../common/ToolName";
import { type Dispatch, type SetStateAction, useCallback, useEffect, useRef, useState } from "react";
import { motion, AnimatePresence, Reorder, useDragControls } from "framer-motion";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  FileText,
  GripVertical,
  Image as ImageIcon,
  Loader2,
  Lock,
  Trash2,
  FilePlus2,
  Combine,
  ArrowRight,
  MonitorSmartphone,
  ShieldCheck,
  FileCheck2,
} from "lucide-react";
import type { Language } from "../../i18n/landing";
import { ToolUploadPanel } from "../common/ToolUploadPanel";
import { ToolResultPanel } from "../common/ToolResultPanel";
import { Button, IconButton } from "../ui/button";
import { FilePickButton, fileDrop, useToolStage } from "../ui/toolStage";
import { ValueMomentNudge } from "./ValueMomentNudge";
import { TotalSizeWarning } from "../common/TotalSizeWarning";
import { sizeLimitMessage, totalSizeLimitMessage, useFileLimitMB } from "../../lib/uploadLimits";
import { savePendingTool } from "../../lib/appNavigation";
import { PlanLimitNotice } from "../common/PlanLimitNotice";
import { useCurrentTier } from "../../lib/currentPlan";
import { IMAGE_TO_PDF_LIMITS, MERGE_FILE_LIMITS } from "../../lib/planTiers";
import { overLimitSentence } from "../../lib/planLimitCopy";
import { filesToImageInputs, isTiffFile } from "../../lib/tiffPages";
import { isHeic } from "../../lib/heic";
import {
  mergePdfs,
  imagesToPdf,
  pdfBytesToBlob,
  getPdfPageCount,
  PdfEncryptedError,
} from "../../lib/clientPdfWorker";

export type GuestToolId = "merge" | "image-to-pdf";

/** Dosya durumu — kullanıcıya net geri bildirim için. */
type FileStatus = "checking" | "ok" | "empty" | "corrupt" | "locked" | "toobig";
export type Picked = { id: string; file: File; status: FileStatus; pages?: number };
const uid = () => `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
function humanSize(b: number): string {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`;
  return `${(b / 1024 / 1024).toFixed(1)} MB`;
}

/** Bir PDF'i cihazda denetler: boş / bozuk / şifreli / kaç sayfa. */
async function inspectPdf(file: File, maxBytes: number): Promise<{ status: FileStatus; pages?: number }> {
  if (file.size === 0) return { status: "empty" };
  if (file.size > maxBytes) return { status: "toobig" };
  try {
    const buf = await file.arrayBuffer();
    const pages = await getPdfPageCount(new Uint8Array(buf));
    if (!pages || pages < 1) return { status: "corrupt" };
    return { status: "ok", pages };
  } catch (e) {
    if (e instanceof PdfEncryptedError) return { status: "locked" };
    return { status: "corrupt" };
  }
}

type Props = {
  /** Başlangıç aracı. */
  tool: GuestToolId;
  language: Language;
  /** true → bırakılan dosya türüne göre araç otomatik seçilir (PDF→birleştir, görsel→PDF). */
  autoDetect?: boolean;
  /** Sonuç sonrası "üye ol" nazik yönlendirmesi (verilmezse gizlenir). */
  onRegister?: () => void;
  /** Dışarıdan kontrollü dosya durumu — araç değiştirince dosyalar korunsun diye
   *  (verilmezse bileşen kendi iç state'ini kullanır). */
  filesState?: [Picked[], Dispatch<SetStateAction<Picked[]>>];
};

/**
 * Dosya satırı — framer-motion'ın `Reorder.Item`'ı üzerine kurulu.
 *
 * Önceki sürüm `document.elementFromPoint` ile satır sırasını elle hesaplıyordu;
 * sürüklenen kart imleci TAKİP ETMİYORDU, yalnız üstünden geçilen satırla yer
 * değiştiriyordu — bu da "kaydırma" hissi yerine sıçramalı bir animasyona
 * yol açıyordu. `Reorder.Group`/`Reorder.Item` framer-motion'ın kendi drag
 * motoru üzerinde çalışır: kart parmağı/imleci gerçekten takip eder, listenin
 * geri kalanı spring ile kayar, dokunmatikte de native gibi akar.
 * https://motion.dev/docs/react-reorder
 */
function FileRow({
  f,
  i,
  isImages,
  filesLength,
  limitMB,
  tr,
  onMove,
  onRemove,
}: {
  f: Picked;
  i: number;
  isImages: boolean;
  filesLength: number;
  limitMB: number;
  tr: boolean;
  onMove: (i: number, dir: -1 | 1) => void;
  onRemove: (id: string) => void;
}) {
  const controls = useDragControls();
  const bad = f.status !== "ok" && f.status !== "checking";
  const statusText =
    f.status === "checking" ? (tr ? "Denetleniyor…" : "Checking…")
    : f.status === "ok" ? (f.pages ? `${f.pages} ${tr ? "sayfa" : "pages"} · ${humanSize(f.file.size)}` : humanSize(f.file.size))
    : f.status === "empty" ? (tr ? "Boş dosya (0 KB) — kullanılamaz" : "Empty file (0 KB) — unusable")
    : f.status === "corrupt" ? (tr ? "Bozuk/okunamayan PDF" : "Corrupt/unreadable PDF")
    : f.status === "toobig" ? `${humanSize(f.file.size)} · ${sizeLimitMessage(f.file.size, limitMB, tr ? "tr" : "en") ?? ""}`
    : (tr ? "Şifre korumalı — cihazda açılamıyor" : "Password-protected — can't open on device");

  return (
    <Reorder.Item
      as="li"
      value={f}
      dragListener={false}
      dragControls={controls}
      style={{ position: "relative" }}
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      whileDrag={{
        boxShadow: "0 10px 30px -12px rgba(34,211,238,0.6)",
        cursor: "grabbing",
      }}
      className={`nb-file-card flex items-center gap-2 rounded-xl border bg-white/[0.03] px-3 py-2.5 ${bad ? "border-amber-400/30 bg-amber-500/[0.06]" : "border-white/[0.08]"}`}
    >
      {!isImages && filesLength > 1 && (
        <button
          type="button"
          onPointerDown={(e) => controls.start(e)}
          className="shrink-0 cursor-grab touch-none rounded-md p-1 text-slate-400 transition hover:text-white active:cursor-grabbing"
          aria-label={tr ? "Sürükleyip sırala" : "Drag to reorder"}
          title={tr ? "Sürükleyip sırala" : "Drag to reorder"}
        >
          <GripVertical className="h-4 w-4" />
        </button>
      )}
      <span className={`nb-file-icon h-9 w-9 shrink-0 items-center justify-center rounded-lg ${bad ? "flex" : "flex max-sm:hidden"} ${f.status === "locked" ? "bg-amber-500/10 text-amber-300" : bad ? "bg-red-500/10 text-red-300" : "bg-white/[0.06] text-cyan-300"}`}>
        {f.status === "checking" ? <Loader2 className="h-4 w-4 animate-spin" /> : f.status === "locked" ? <Lock className="h-4 w-4" /> : bad ? <AlertTriangle className="h-4 w-4" /> : isImages ? <ImageIcon className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="nb-file-name truncate text-[13px] font-medium text-slate-100">{f.file.name}</p>
        <p className={`nb-file-meta text-[12px] ${bad ? "text-amber-300 font-medium" : "text-slate-400"}`}>
          {f.status === "locked" ? (
            <>
              {tr ? "Şifre korumalı — " : "Password-protected — "}
              <button
                type="button"
                onClick={() => {
                  // Doğrudan tanıtım sayfasına değil, üyelik/giriş akışına gönder —
                  // oturum açılınca/üye olunca kullanıcı "PDF Kilidini Aç" aracına
                  // otomatik düşsün (bkz. lib/appNavigation savePendingTool).
                  savePendingTool("unlock-pdf");
                  window.location.assign("/register");
                }}
                className="underline decoration-amber-400/50 underline-offset-2 hover:text-amber-100"
              >
                <ToolText text={tr ? "«PDF Kilidini Aç» aracını kullanın" : "use the «Unlock PDF» tool"} />
              </button>
              {/* Tıklamadan önce nereye gideceğini netleştirir: "üyelik gerekir" tek
                  başına ücretli izlenimi verebiliyordu; yanına "ücretsiz" eklendi. */}
              <span className="ml-1.5 inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-1.5 py-[1px] align-middle text-[11px] font-semibold text-slate-400">
                {tr ? "Ücretsiz · Hesap gerekir" : "Free · Account required"}
              </span>
            </>
          ) : statusText}
        </p>
      </div>
      {!isImages && filesLength > 1 && (
        <span className="flex shrink-0 items-center gap-1.5">
          <IconButton variant="secondary" label={tr ? "Yukarı taşı" : "Move up"} onClick={() => onMove(i, -1)} disabled={i === 0}>
            <ArrowUp aria-hidden />
          </IconButton>
          <IconButton variant="secondary" label={tr ? "Aşağı taşı" : "Move down"} onClick={() => onMove(i, 1)} disabled={i === filesLength - 1}>
            <ArrowDown aria-hidden />
          </IconButton>
        </span>
      )}
      <IconButton variant="danger" label={tr ? "Kaldır" : "Remove"} onClick={() => onRemove(f.id)}>
        <Trash2 aria-hidden />
      </IconButton>
    </Reorder.Item>
  );
}

/**
 * Çalışan misafir araç ÇEKİRDEĞİ — dropzone + dosya listesi + işleme + sonuç.
 * Dosyalar SUNUCUYA GİTMEDEN cihazda işlenir (pdf-lib). Hem ana sayfa hero'sunda
 * hem tam araç sayfasında (GuestPdfTool) kullanılır → kod tekrarı yok.
 */
export function GuestToolCore({ tool, language, autoDetect, onRegister, filesState }: Props) {
  const tr = language === "tr";
  const limitMB = useFileLimitMB();
  const maxBytes = limitMB >= 999999 ? Infinity : limitMB * 1024 * 1024;
  const [activeTool, setActiveTool] = useState<GuestToolId>(tool);
  const internalFiles = useState<Picked[]>([]);
  const [files, setFiles] = filesState ?? internalFiles;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ blob: Blob; filename: string } | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  // Son kaydetme yeri — "Tekrar indir" aynı konuma yazsın (yeni işleme dek hafızada).

  // Dosya eklenince listeyi görünüme kaydır — kullanıcı "bir şey olmadı" sanmasın
  // (liste dropzone'un altında kaldığı için ekran dışında kalabiliyordu).
  useEffect(() => {
    // Birleştirme sahnesi kendi konumunu kendisi ayarlar (useToolStage); liste ortalaması onu bozar.
    if (files.length > 0 && activeTool !== "merge") listRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [files.length, activeTool]);

  const isImages = activeTool === "image-to-pdf";
  const accept = autoDetect
    ? "application/pdf,image/png,image/jpeg,image/jpg,image/webp,.heic,.heif"
    : isImages
      ? "image/png,image/jpeg,image/jpg,image/webp,image/heic,image/heif,.heic,.heif"
      : "application/pdf";
  const minFiles = isImages ? 1 : 2;
  const ctaLabel = isImages
    ? tr ? "PDF'e Çevir" : "Convert to PDF"
    : tr ? "PDF'i Birleştir" : "Merge PDF";
  const outName = isImages ? (tr ? "Görseller.pdf" : "Images.pdf") : tr ? "Birleştirilmiş.pdf" : "Merged.pdf";

  // Zengin özet — kullanıcıya her şeyi anlat: kaç dosya, kaçı geçerli, toplam sayfa/boyut,
  // sonuçta ne oluşacak.
  const tier = useCurrentTier();
  const itemCap = (isImages ? IMAGE_TO_PDF_LIMITS : MERGE_FILE_LIMITS)[tier];
  const okAll = files.filter((f) => f.status === "ok");
  // Plan sınırı ENGELLEMEZ: ilk N dosya işlenir, yanında sade bir bilgi çıkar.
  const okList = okAll.slice(0, itemCap);
  const overCapNotice = okAll.length > itemCap
    ? overLimitSentence({ table: isImages ? IMAGE_TO_PDF_LIMITS : MERGE_FILE_LIMITS, tier, language, nounTr: isImages ? "görsel" : "dosya", nounEn: isImages ? "images" : "files", verbTr: isImages ? "PDF'e konur" : "birleştirilir", verbEn: isImages ? "put into one PDF" : "merged" })
    : null;
  const badCount = files.filter((f) => f.status !== "ok" && f.status !== "checking").length;
  const checkingCount = files.filter((f) => f.status === "checking").length;
  const totalPages = okList.reduce((s, f) => s + (f.pages ?? 0), 0);
  // Boyutu aşan dosya da toplama girer: kullanıcı uyarıdaki rakamı listeyle tutturabilsin.
  const sizeCounted = files.filter((f) => f.status === "ok" || f.status === "checking" || f.status === "toobig");
  const totalSize = sizeCounted.reduce((s, f) => s + f.file.size, 0);
  const totalSizeError = totalSizeLimitMessage(sizeCounted.map((f) => f.file), limitMB, language);

  const addFiles = useCallback(
    (incoming: FileList | File[]) => {
      setError(null);
      const list = Array.from(incoming);
      // TIFF bu araca değil «TIFF'ten PDF'e» aracına aittir; burada kabul edilmez, kullanıcı oraya yönlendirilir.
      const tiffs = list.filter(isTiffFile);
      const imgs = list.filter((f) => (f.type.startsWith("image/") || isHeic(f)) && !isTiffFile(f));
      const pdfs = list.filter((f) => f.type === "application/pdf");

      let next = activeTool;
      if (autoDetect && files.length === 0) {
        // İlk parti: türe göre aracı seç (görsel ağırlıklıysa görsel→PDF).
        next = imgs.length > pdfs.length ? "image-to-pdf" : "merge";
        setActiveTool(next);
      }
      // Reddedilen türler hakkında bilgilendir (sessizce yutma).
      const rejected = list.filter((f) => !imgs.includes(f) && !pdfs.includes(f));
      const tiffHint = tiffs.length > 0;
      const wantImages = next === "image-to-pdf";
      const accepted = wantImages ? imgs : pdfs;
      const wrongType = wantImages ? pdfs : imgs; // aracın istemediği ama bilinen tür
      if (accepted.length === 0 && tiffHint) {
        setError(tr ? "TIFF dosyaları için «TIFF'ten PDF'e» aracını kullanın." : "For TIFF files use the «TIFF to PDF» tool.");
        return;
      }
      if (accepted.length === 0) {
        setError(
          tr
            ? wantImages
              ? "Lütfen görsel (JPG, PNG ya da WebP) ekleyin — PDF bu araca uymaz."
              : "Lütfen PDF dosyası ekleyin — görseller «Görselden PDF'e» aracına uyar."
            : wantImages
              ? "Please add image files."
              : "Please add PDF files.",
        );
        return;
      }
      if (rejected.length || wrongType.length) {
        setError(tr
          ? `${rejected.length + wrongType.length} dosya atlandı — bu araç yalnız ${wantImages ? "görsel (JPG, PNG, WebP)" : "PDF"} kabul eder.${tiffHint ? " TIFF için «TIFF'ten PDF'e» aracını kullanın." : ""}`
          : `${rejected.length + wrongType.length} file(s) skipped — this tool only accepts ${wantImages ? "images (JPG, PNG, WebP)" : "PDF"}.${tiffHint ? " For TIFF use the «TIFF to PDF» tool." : ""}`);
      }
      // Görseller: hafif kontrol (0 bayt engelle). PDF'ler: cihazda denetle (boş/bozuk/şifreli/sayfa).
      const fresh: Picked[] = accepted.map((file) => ({
        id: uid(), file, status: (file.size === 0 ? "empty" : wantImages ? "ok" : "checking") as FileStatus,
      }));
      setFiles((prev) => [...prev, ...fresh]);
      if (!wantImages) {
        for (const p of fresh) {
          if (p.status !== "checking") continue;
          void inspectPdf(p.file, maxBytes).then((res) => {
            setFiles((prev) => prev.map((x) => (x.id === p.id ? { ...x, status: res.status, pages: res.pages } : x)));
          });
        }
      }
    },
    [activeTool, autoDetect, files.length, tr, setFiles, maxBytes],
  );

  const move = (i: number, dir: -1 | 1) =>
    setFiles((prev) => {
      const n = [...prev];
      const j = i + dir;
      if (j < 0 || j >= n.length) return prev;
      [n[i]!, n[j]!] = [n[j]!, n[i]!];
      return n;
    });

  const remove = (id: string) => setFiles((prev) => prev.filter((f) => f.id !== id));
  const clearAll = () => { setFiles([]); setError(null); };
  const reset = () => {
    setFiles([]);
    setResult(null);
    setError(null);
    if (autoDetect) setActiveTool(tool);
  };

  const run = async () => {
    setError(null);
    // Yalnız GEÇERLİ (ok) dosyalarla işle; kusurluları net anlat.
    const okFiles = files.filter((f) => f.status === "ok").slice(0, itemCap);
    const bad = files.filter((f) => f.status !== "ok" && f.status !== "checking");
    if (totalSizeError) return;
    if (files.some((f) => f.status === "checking")) {
      setError(tr ? "Dosyalar denetleniyor, birkaç saniye…" : "Checking files, a moment…");
      return;
    }
    if (bad.length) {
      setError(tr
        ? `${bad.length} dosya kullanılamıyor (boş/bozuk/şifreli). Listeden çıkarın ya da düzeltin.`
        : `${bad.length} file(s) can't be used (empty/corrupt/locked). Remove or fix them.`);
      return;
    }
    if (okFiles.length < minFiles) {
      setError(
        tr
          ? isImages ? "En az 1 görsel ekleyin." : "Birleştirmek için en az 2 geçerli PDF gerekli."
          : isImages ? "Add at least 1 image." : "Add at least 2 valid PDFs to merge.",
      );
      return;
    }
    // NOT: Kaydetme yeri burada SORULMAZ. Kullanıcı "hazırla" dediğinde daha
    // sonucu görmeden bir "Farklı kaydet" penceresiyle karşılaşıyordu. Dosya
    // önce hazırlanır ve ekranda gösterilir; kaydetme yeri yalnızca "İndir"e
    // basıldığında sorulur.
    try {
      setBusy(true);
      let bytes: Uint8Array;
      if (isImages) {
        // WebP PNG'ye çevrilir; JPG/PNG olduğu gibi kalır.
        const imgs = await filesToImageInputs(okFiles.map((f) => f.file));
        bytes = await imagesToPdf(imgs);
      } else {
        bytes = await mergePdfs(await Promise.all(okFiles.map((f) => f.file.arrayBuffer())));
      }
      const blob = pdfBytesToBlob(bytes);
      setResult({ blob, filename: outName });
      // Dosya listesi ana sayfada araçlar arası geçişte korunuyor (toolFiles); sonuç hazır olunca
      // eklenenler artık işe yaramaz — başka araca gidip dönünce eski dosyalar karşıya çıkmasın.
      setFiles([]);
    } catch (e) {
      setError(
        e instanceof PdfEncryptedError
          ? tr
            ? "Bu PDF şifre korumalı. Şifreli dosyalar için giriş yapın."
            : "This PDF is password-protected. Log in to process it."
          : tr
            ? "İşlem sırasında bir hata oluştu."
            : "Something went wrong.",
      );
    } finally {
      setBusy(false);
    }
  };


  // PDF birleştirme: dosya eklenince yeni çalışma sahnesi (görselden PDF'e onaydan sonra geçecek).
  const staged = files.length > 0;
  const stageRef = useToolStage(staged);

  if (result) {
    return (
      <motion.div
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
      >
        <ToolResultPanel
          blob={result.blob}
          filename={result.filename}
          language={language}
          processedOnDevice
          onClose={reset}
          ratingToolSlug={activeTool === "merge" ? "merge-pdf" : "image-to-pdf"}
        >
          <ValueMomentNudge
            language={language}
            source={activeTool === "merge" ? "merge_success" : "image_to_pdf_success"}
          />
        </ToolResultPanel>
      </motion.div>
    );
  }

  if (staged) {
    const ready = okList.length >= minFiles && !totalSizeError;
    return (
      <div ref={stageRef} className="nbs space-y-2.5" {...fileDrop(addFiles, busy)}>
        <div className="nbs-bar nbs-bar--wide nbs-bar--sum">
          <div className="nbs-bar__text">
            <p className="nbs-bar__name">
              <span className="nb-count">{files.length}</span> {tr ? "Dosya Eklendi" : "Files Added"}
              {badCount > 0 && <span className="text-amber-300"> · {badCount} {tr ? "sorunlu" : "with issues"}</span>}
              {checkingCount > 0 && <span className="nbs-bar__meta"> · {tr ? "denetleniyor…" : "checking…"}</span>}
            </p>
            <p className={`nbs-bar__meta ${totalSizeError ? "!text-amber-300" : ""}`}>
              {tr ? "Toplam" : "Total"} {humanSize(totalSize)}{limitMB < 999999 && ` / ${limitMB} MB`}
            </p>
          </div>
          <FilePickButton accept={accept} multiple disabled={busy} onFiles={addFiles} icon={<FilePlus2 />}>
            {tr ? "Dosya ekle" : "Add files"}
          </FilePickButton>
          <Button variant="danger" size="sm" icon={<Trash2 />} onClick={clearAll} disabled={busy} aria-label={tr ? "Tümünü sil" : "Clear all"}>
            {tr ? "Tümünü sil" : "Clear all"}
          </Button>
        </div>

        <Reorder.Group as="ul" ref={listRef} axis="y" values={files} onReorder={setFiles} className="nbs-list space-y-1.5">
          {files.map((f, i) => (
            <FileRow key={f.id} f={f} i={i} isImages={isImages} filesLength={files.length} limitMB={limitMB} tr={tr} onMove={move} onRemove={remove} />
          ))}
        </Reorder.Group>

        {error && (
          <p role="alert" className="rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-2.5 text-[13px] text-amber-200">
            <ToolText text={error} />
          </p>
        )}
        <TotalSizeWarning message={totalSizeError} />
        <PlanLimitNotice language={language} text={overCapNotice} source={isImages ? "image_to_pdf_count" : "merge_count"} />

        <div className="nbs-actions">
          <div className="min-w-0 max-sm:w-full max-sm:text-center">
            <p className="text-[14px] font-bold text-white">
              {ready
                ? isImages
                  ? tr ? `Sonuç: ${okList.length} sayfalık tek PDF` : `Result: one ${okList.length}-page PDF`
                  : tr ? `Sonuç: ${totalPages || "?"} sayfalık tek PDF` : `Result: one ${totalPages || "?"}-page PDF`
                : isImages
                  ? tr ? "En az 1 geçerli görsel ekleyin" : "Add at least 1 valid image"
                  : tr ? "En az 2 geçerli PDF ekleyin" : "Add at least 2 valid PDFs"}
            </p>
            <p className="mt-0.5 inline-flex items-center gap-1.5 text-[12px] font-semibold text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden />{tr ? "Cihazında işlenir, gizli" : "Processed on your device, private"}
            </p>
          </div>
          <Button variant="primary" size="lg" className="nbs-run" data-run loading={busy} icon={isImages ? undefined : <Combine />} iconAfter={<ArrowRight />} onClick={() => void run()} disabled={totalSizeError !== null || okList.length < minFiles}>
            {busy ? (tr ? "İşleniyor…" : "Processing…") : ctaLabel}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <ToolUploadPanel
        toolId={activeTool}
        language={language}
        accept={accept}
        multiple
        busy={busy}
        quietBusy
        compact={files.length > 0}
        showHeader={false}
        showBenefits={files.length === 0}
        onFiles={(fl) => addFiles(fl)}
        title={
          tr
            ? isImages ? "Görselleri buraya sürükle" : "PDF'leri buraya sürükle"
            : isImages ? "Drag your images here" : "Drag your PDFs here"
        }
        hint={[
          tr ? "ya da tıklayıp seç" : "or click to choose",
          autoDetect ? "PDF, JPG, PNG" : isImages ? "JPG, PNG, HEIC" : null,
        ].filter(Boolean).join(" · ")}
        limitMB={limitMB}
      />

      {files.length > 0 && (
        <>
        <div className="mt-4 mb-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5">
          <div className="grid grid-cols-1 items-center justify-items-center gap-2 sm:grid-cols-[1fr_auto_1fr]">
            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[12px] sm:justify-start sm:justify-self-start">
              <span className="flex items-center gap-2 text-[17px] font-bold text-white"><span className="nb-count">{files.length}</span>{language === "tr" ? "Dosya Eklendi" : "Files Added"}</span>
              {okList.length > 0 && (
                <span className="inline-flex items-center gap-1 text-emerald-300"><Check className="h-3.5 w-3.5" />{okList.length} {tr ? "geçerli" : "valid"}</span>
              )}
              {badCount > 0 && (
                <span className="inline-flex items-center gap-1 text-amber-300"><AlertTriangle className="h-3.5 w-3.5" />{badCount} {tr ? "sorunlu" : "with issues"}</span>
              )}
              {checkingCount > 0 && (
                <span className="inline-flex items-center gap-1 text-cyan-300"><Loader2 className="h-3.5 w-3.5 animate-spin" />{tr ? "denetleniyor" : "checking"}</span>
              )}
              {totalSize > 0 && (
                <span className={`basis-full text-center sm:text-left ${totalSizeError ? "font-semibold text-amber-300" : "text-slate-400"}`}>
                  {tr ? "Eklenen dosyaların toplam boyutu" : "Total size of added files"}: {humanSize(totalSize)}
                  {limitMB < 999999 && ` / ${limitMB} MB`}
                </span>
              )}
            </div>
            {/* Ana vaadimiz: düz yazıda kaybolmasın. Düğme görünümünde ama tıklanmaz; güven versin diye yavaşça yanıp söner. */}
            {okList.length >= minFiles && !isImages && !totalSizeError && (
              <motion.div
                className="flex items-center justify-center gap-2 sm:col-start-2"
                animate={{ opacity: [1, 0.45, 1] }}
                transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
              >
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-emerald-400/50 bg-emerald-500/15 px-3 py-1.5 text-[12.5px] font-bold text-emerald-300">
                  <MonitorSmartphone className="h-4 w-4" aria-hidden="true" />{tr ? "Cihazında işlenir" : "Processed on your device"}
                </span>
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-emerald-400/50 bg-emerald-500/15 px-3 py-1.5 text-[12.5px] font-bold text-emerald-300">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />{tr ? "Gizli" : "Private"}
                </span>
              </motion.div>
            )}
            <button type="button" onClick={clearAll}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-semibold text-slate-400 transition sm:col-start-3 sm:justify-self-end hover:bg-red-500/10 hover:text-red-300">
              <Trash2 className="h-3.5 w-3.5" />{tr ? "Tümünü sil" : "Clear all"}
            </button>
          </div>
          {/* Sonuç önizlemesi — ne oluşacağını önceden söyle */}
          {okList.length >= minFiles && isImages && !totalSizeError && (
            <p className="mt-1.5 flex items-center gap-1.5 border-t border-white/[0.05] pt-1.5 text-[12px] text-slate-400">
              <ArrowDown className="h-3.5 w-3.5 -rotate-90 text-cyan-400" />
              {tr ? `${okList.length} görsel tek PDF'e dönüşecek (${okList.length} sayfa)` : `${okList.length} images → one PDF (${okList.length} pages)`}
            </p>
          )}
        </div>
        <Reorder.Group
          as="ul"
          ref={listRef}
          axis="y"
          values={files}
          onReorder={setFiles}
          className="space-y-2"
        >
          {files.map((f, i) => (
            <FileRow
              key={f.id}
              f={f}
              i={i}
              isImages={isImages}
              filesLength={files.length}
              limitMB={limitMB}
              tr={tr}
              onMove={move}
              onRemove={remove}
            />
          ))}
        </Reorder.Group>
        </>
      )}

      {error && (
        <p className="mt-3 rounded-xl border border-red-500/20 bg-red-500/[0.06] px-4 py-2.5 text-[13px] text-red-300">
          <ToolText text={error} />
        </p>
      )}

      <TotalSizeWarning message={totalSizeError} className="mt-3" />
      <PlanLimitNotice language={language} text={overCapNotice} source={isImages ? "image_to_pdf_count" : "merge_count"} className="mt-3" />

      <button
        type="button"
        onClick={() => void run()}
        disabled={busy || totalSizeError !== null || files.filter((f) => f.status === "ok").length < minFiles}
        className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 px-6 py-4 text-[16px] font-bold text-white shadow-[0_18px_44px_-12px_rgba(79,70,229,0.7)] ring-1 ring-white/10 transition hover:from-blue-500 hover:to-indigo-500 disabled:pointer-events-none disabled:opacity-70 disabled:saturate-50"
      >
        {busy ? (
          <>
            <Loader2 className="h-5 w-5 animate-spin" />
            {tr ? "İşleniyor…" : "Processing…"}
          </>
        ) : (
          <>{ctaLabel} →</>
        )}
      </button>

      {/* Sonuç önizlemesi: düğmeye basınca ne oluşacağı, hemen altında. */}
      {!isImages && okList.length >= minFiles && !totalSizeError && (
        <div className="mt-4 flex justify-center">
          <p className="inline-flex items-center gap-3 rounded-2xl border border-indigo-400/35 bg-gradient-to-r from-cyan-500/10 via-blue-500/10 to-indigo-500/15 py-2.5 pl-2.5 pr-5 shadow-[0_12px_32px_-16px_rgba(79,70,229,0.8)]">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500 to-indigo-600">
              <FileCheck2 className="h-5 w-5 text-white" aria-hidden="true" />
            </span>
            <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[15px] font-semibold tracking-tight text-white">
              {tr ? (
                <>
                  Birleşince <span className="rounded-lg bg-gradient-to-r from-cyan-500 to-indigo-500 px-2.5 py-0.5 text-[15px] font-extrabold text-white shadow-sm">{totalPages || "?"} sayfalık</span> tek PDF oluşacak
                </>
              ) : (
                <>
                  Merges into one <span className="rounded-lg bg-gradient-to-r from-cyan-500 to-indigo-500 px-2.5 py-0.5 text-[15px] font-extrabold text-white shadow-sm">{totalPages || "?"}-page</span> PDF
                </>
              )}
            </span>
          </p>
        </div>
      )}
    </div>
  );
}
