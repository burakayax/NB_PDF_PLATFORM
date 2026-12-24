import { useToolSizeLimit } from "../../lib/toolSizeLimit";
import { useCallback, useEffect, useRef, useState } from "react";
import { useToolStage } from "../ui/toolStage";
import { useBodyScrollLock } from "../../hooks/useBodyScrollLock";
import { createPortal } from "react-dom";
import * as pdfjsLib from "pdfjs-dist";
import pdfjsWorker from "pdfjs-dist/build/pdf.worker.mjs?url";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Crop,
  Download,
  FileArchive,
  FileText,
  FileType2,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";
import type { Language } from "../../i18n/landing";
import { WorkspaceUploadField } from "../common/WorkspaceUploadField";
import { useToolPageContext } from "../common/toolPageContext";
import { ToolRating } from "../common/ToolRating";
import { notifyFileTaken } from "../../lib/fileTaken";
import { ValueMomentNudge } from "./ValueMomentNudge";
import { zipStore } from "../../lib/zipStore";
import { DropMenu } from "./photo/fields";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

/**
 * PDF'TEN KESİT AL — sayfanın bir bölgesini seçip yüksek çözünürlüklü görsel
 * olarak dışarı aktarır. Seçilen kesitler bir "sepette" birikir; hepsi birden
 * ZIP ya da tek PDF olarak indirilebilir.
 *
 * BELLEK NOTU: kesit alınırken sayfanın tamamı büyük ölçekte çizilmez; pdf.js'e
 * `transform` verilerek YALNIZCA seçilen bölge, seçilen çözünürlükte çizilir.
 * Böylece 3x çözünürlükte bile tuval yalnızca kesit kadar yer kaplar.
 */

type Rect = { x: number; y: number; w: number; h: number }; // 0..1, sol-üst köşe
type Handle = "move" | "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw" | "new";
type Snip = {
  id: string;
  blob: Blob;
  url: string;
  width: number;
  height: number;
  page: number;
  mime: string;
};

const DEFAULT_RECT: Rect = { x: 0.12, y: 0.12, w: 0.76, h: 0.3 };
const MAX_SNIPS = 60;
/** Tek bir kesitin en fazla kaç piksel olabileceği (bellek emniyeti). */
const MAX_SNIP_PIXELS = 24_000_000;

const uid = () => `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

function humanSize(b: number): string {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`;
  return `${(b / 1024 / 1024).toFixed(1)} MB`;
}

const ZOOM_LEVELS = [25, 50, 75, 100] as const;

const L = {
  tr: {
    hint: "Dosyanız cihazınızda işlenir, sunucuya yüklenmez.",
    page: "Sayfa",
    zoom: "Yakınlaştır",
    newFile: "Yeni PDF",
    dragHint: "Sayfada sürükleyerek alan seçin · kutuyu taşıyın, köşelerden boyutlandırın",
    add: "Kesiti Ekle",
    adding: "Alınıyor…",
    basket: "Kesitler",
    empty: "Henüz kesit yok. Sayfada bir alan seçip «Kesiti Ekle» deyin.",
    clear: "Tümünü sil",
    output: "Nasıl kaydedilsin?",
    saveAs: "Dosya biçimi",
    fmtPdf: "PDF",
    fmtPng: "PNG",
    fmtJpeg: "JPEG",
    layout: "Sayfa düzeni",
    sheet: "Hepsi arka arkaya",
    sheetHint: "Kesitler A4 sayfalara sırayla dizilir — yazdırmaya hazır bir çalışma kâğıdı olur.",
    perPage: "Her kesit ayrı sayfa",
    perPageHint: "Her kesit kendi sayfasında, kendi ölçüsünde durur — poster ya da tek tek kullanım için.",
    separate: "Her kesit ayrı PDF dosyası",
    separateHint: "Her kesit kendi PDF dosyası olur; birden çok olduğu için hepsi tek ZIP içinde iner.",
    separateOneHint: "Tek kesit olduğu için doğrudan PDF olarak iner.",
    columns: "Sütun",
    col1: "Tek sütun",
    col2: "İki sütun",
    colHint: "Tek sütun: her kesit sayfa genişliğinde, alt alta. İki sütun: kesitler ikişerli yan yana — dar kesitlerde (tek soru, küçük tablo) kâğıt israfını önler.",
    imgOneHint: "Tek kesit doğrudan görsel olarak iner.",
    imgManyHint: "Kesitler ayrı ayrı görsel olur; birden çok olduğu için ZIP içinde iner.",
    download: "İndir",
    downloadOne: "İndir",
    up: "Yukarı taşı",
    down: "Aşağı taşı",
    settings: "Kesit ayarları",
    imgFormat: "Görsel biçimi",
    imgFormatHint: "Kesitin görsel biçimi. PDF çıktısı aşağıdaki «Çıktı» bölümünden alınır.",
    qualityHint: "Bastıracaksanız net olanı seçin.",
    dlOne: "Bu kesiti görsel olarak indir",
    rmOne: "Bu kesiti listeden çıkar",
    quality: "Resim ne kadar net olsun?",
    format: "Biçim",
    failed: "İşlem başarısız oldu. Lütfen tekrar deneyin.",
    encrypted: "Bu PDF şifre korumalı; önce kilidini kaldırın.",
    tooMany: (n: number) => `En fazla ${n} kesit ekleyebilirsiniz.`,
    fmtPdfNote: "Kesit tek sayfalık bir PDF olarak iner.",
    fmtPngNote: "Keskin — metin ve grafik için",
    fmtJpegNote: "Daha küçük dosya — fotoğraf için",
    qLow: "Küçük dosya",
    qLowHint: "Ekranda bakmak için",
    qMid: "Net",
    qMidHint: "Çoğu iş için (önerilen)",
    qHigh: "En net",
    qHighHint: "Dosya büyür",
  },
  en: {
    hint: "Your file is processed on your device, never uploaded.",
    page: "Page",
    zoom: "Zoom",
    newFile: "New PDF",
    dragHint: "Drag on the page to select an area · move the box, resize from the corners",
    add: "Add snip",
    adding: "Capturing…",
    basket: "Snips",
    empty: "No snips yet. Select an area on the page and click «Add snip».",
    clear: "Clear all",
    output: "How should it be saved?",
    saveAs: "File format",
    fmtPdf: "PDF",
    fmtPng: "PNG",
    fmtJpeg: "JPEG",
    layout: "Page layout",
    sheet: "All one after another",
    sheetHint: "Snips are laid out in order on A4 pages — a worksheet that is ready to print.",
    perPageHint: "Each snip sits on its own page at its own size — for posters or one-off use.",
    separate: "Each snip as a separate PDF file",
    separateHint: "Each snip becomes its own PDF file; since there is more than one they all arrive in one ZIP.",
    separateOneHint: "With a single snip it downloads straight as a PDF.",
    columns: "Columns",
    col1: "One column",
    col2: "Two columns",
    colHint: "One column: each snip spans the page width, stacked. Two columns: snips sit side by side in pairs — saves paper with narrow snips (a single question, a small table).",
    imgOneHint: "A single snip downloads straight as an image.",
    imgManyHint: "Each snip becomes its own image; since there is more than one they arrive in a ZIP.",
    download: "Download",
    perPage: "One snip per page",
    downloadOne: "Download",
    up: "Move up",
    down: "Move down",
    settings: "Snip settings",
    imgFormat: "Image format",
    imgFormatHint: "The format of each snip image. PDF output is in the «Output» section below.",
    qualityHint: "Higher resolution prints sharper but makes a bigger file.",
    dlOne: "Save this snip as an image",
    rmOne: "Remove this snip from the list",
    quality: "Resolution",
    format: "Format",
    failed: "Something went wrong. Please try again.",
    encrypted: "This PDF is password-protected; unlock it first.",
    tooMany: (n: number) => `You can add up to ${n} snips.`,
    fmtPdfNote: "The snip downloads as a one-page PDF.",
    fmtPngNote: "Sharp — for text and graphics",
    fmtJpegNote: "Smaller file — for photos",
    qLow: "Small file",
    qLowHint: "For viewing on screen",
    qMid: "Sharp",
    qMidHint: "For most uses (recommended)",
    qHigh: "Sharpest",
    qHighHint: "Bigger file",
  },
};

export function PdfSnipTool({ language, initialFile }: { language: Language; initialFile?: File | null }) {
  const t = L[language] ?? L.tr;
  const tr = language === "tr";
  // Araç zaten anlatılmış bir sayfanın (GuestSeoToolPage) ya da Hero'nun kendi
  // tanıtım şeridinin İÇİNDEYSE, yükleme panelinin kendi başlığı tekrar etmesin.
  const { describesTool } = useToolPageContext();

  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  useToolStage(bytes !== null);
  const [fileName, setFileName] = useState("belge.pdf");
  const [pageCount, setPageCount] = useState(0);
  const [pageIndex, setPageIndex] = useState(0);
  const [thumbs, setThumbs] = useState<string[]>([]);
  const [rect, setRect] = useState<Rect>(DEFAULT_RECT);
  const [dragging, setDragging] = useState(false);
  const [snips, setSnips] = useState<Snip[]>([]);
  const [scaleMul, setScaleMul] = useState(2);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState<"zip" | "pdf" | "sheet" | null>(null);
  const [columns, setColumns] = useState<1 | 2>(1);
  /**
   * Kesitlerin nasıl kaydedileceği. VARSAYILAN PDF: kullanıcıların çoğu kesitleri
   * tek bir belgede topluyor; görsel isteyen azınlık biçimi değiştirir.
   *
   * Eskiden ekranda üç ayrı indirme düğmesi vardı (çalışma kâğıdı A4 / her kesit
   * ayrı sayfa / görselleri ZIP) ve hangisinin ne ürettiği düğme adından
   * anlaşılmıyordu. Artık önce biçim, sonra (PDF ise) düzen seçilir; indirme tek
   * düğmedir.
   */
  const [saveAs, setSaveAs] = useState<"pdf" | "png" | "jpeg">("pdf");
  /** PDF düzeni: hepsi arka arkaya (çalışma kâğıdı) ya da her kesit ayrı sayfa. */
  const [pdfLayout, setPdfLayout] = useState<"sheet" | "perPage" | "separate">("sheet");
  /** "Yeni PDF" doğrudan dosya seçiciyi açsın diye. */
  const newFileInputRef = useRef<HTMLInputElement>(null);
  const summaryFileInputRef = useRef<HTMLInputElement>(null);

  /**
   * Kesitin İÇ görüntü biçimi. Çıktı JPEG istenmişse JPEG, aksi halde PNG:
   * PDF'e gömülen görselde PNG daha keskin durur, JPEG dosyayı küçültür.
   * Ayrı bir "görsel biçimi" seçtirmek kullanıcıya aynı soruyu iki kez soruyordu.
   */
  const mime: "image/png" | "image/jpeg" = saveAs === "jpeg" ? "image/jpeg" : "image/png";
  const [error, setError] = useState<string | null>(null);
  /** Pencere yeniden boyutlandığında sayfayı yeniden çizmek için sayaç. */
  const [viewportTick, setViewportTick] = useState(0);
  // Misafir/tanıtım sayfalarında düzenleyici, diğer araçlardaki görsel seçici gibi
  // ayrı tam ekran pencerede açılır.
  const [modalOpen, setModalOpen] = useState(false);
  /** Tam ekran pencerede sayfa, boş alanın tamamını dolduracak biçimde ölçeklenir. */
  const fill = describesTool && modalOpen;
  /** Tam ekran penceredeki yakınlaştırma (% = boş alan genişliğinin yüzdesi). */
  const [zoom, setZoom] = useState<number>(50);
  useBodyScrollLock(fill);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const docRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
  const dragRef = useRef<{ handle: Handle; start: Rect; px: number; py: number } | null>(null);
  const snipsRef = useRef<Snip[]>([]);

  useEffect(() => {
    snipsRef.current = snips;
  }, [snips]);

  // Bileşen kaldırılırken önizleme adreslerini serbest bırak.
  useEffect(
    () => () => {
      for (const s of snipsRef.current) URL.revokeObjectURL(s.url);
    },
    [],
  );

  const sizeLimit = useToolSizeLimit(language, { paidCapMB: null });
  const loadFile = useCallback(
    async (file: File) => {
      setError(null);
      if (sizeLimit.reject([file])) return;
      try {
        const buf = new Uint8Array(await file.arrayBuffer());
        const doc = await pdfjsLib.getDocument({ data: buf.slice(), isEvalSupported: false }).promise;
        docRef.current = doc;
        setBytes(buf);
        setFileName(file.name.replace(/\.pdf$/i, "") + ".pdf");
        setPageCount(doc.numPages);
        setPageIndex(0);
        setRect(DEFAULT_RECT);
        setThumbs([]);
        setModalOpen(true);
      } catch (err) {
        setError(err instanceof Error && /password/i.test(err.message) ? t.encrypted : t.failed);
      }
    },
    [t.failed, t.encrypted],
  );

  // Araçlar arası aktarım: dışarıdan gelen PDF'i bir kez yükle.
  const loadedInitialRef = useRef<File | null>(null);
  useEffect(() => {
    if (initialFile && loadedInitialRef.current !== initialFile) {
      loadedInitialRef.current = initialFile;
      void loadFile(initialFile);
    }
  }, [initialFile, loadFile]);

  // Sol şerit önizlemeleri.
  useEffect(() => {
    const doc = docRef.current;
    if (!doc || !bytes) return;
    let alive = true;
    (async () => {
      const out: string[] = [];
      for (let i = 1; i <= Math.min(doc.numPages, 60); i++) {
        if (!alive) return;
        try {
          const page = await doc.getPage(i);
          const vp = page.getViewport({ scale: 0.2 });
          const c = document.createElement("canvas");
          c.width = Math.ceil(vp.width);
          c.height = Math.ceil(vp.height);
          const ctx = c.getContext("2d");
          if (ctx) {
            await page.render({ canvasContext: ctx, viewport: vp }).promise;
            out[i - 1] = c.toDataURL("image/jpeg", 0.6);
          }
          if (alive) setThumbs([...out]);
        } catch { /* atla */ }
      }
    })();
    return () => { alive = false; };
  }, [bytes]);

  // Aktif sayfayı ekrana çiz.
  useEffect(() => {
    let cancelled = false;
    const doc = docRef.current;
    if (!doc || !bytes) return;
    (async () => {
      const page = await doc.getPage(pageIndex + 1);
      if (cancelled) return;
      const stage = stageRef.current;
      const canvas = canvasRef.current;
      if (!stage || !canvas) return;
      const base = page.getViewport({ scale: 1 });
      const area = areaRef.current;
      let cssScale: number;
      if (fill && area && area.clientWidth > 0) {
        // Tam ekran pencere: sayfa ayrılan boş alanın genişliğini sonuna kadar doldurur;
        // aşağısı yalnızca pencerenin kendi içinde kaydırılır.
        cssScale = (area.clientWidth * zoom) / 100 / base.width;
      } else {
        const cssW = Math.min(stage.clientWidth || 680, 1100);
        // Sayfayı olabildiğince büyük göster: ekrana sığmıyorsa kullanıcı kaydırır.
        const maxH = Math.max(680, window.innerHeight - 120);
        cssScale = Math.min(cssW / base.width, maxH / base.height);
      }
      // Tuval EKRAN PİKSELİ kadar çizilir (retina/125-150% ölçekte 1 CSS pikseli
      // 2-3 gerçek piksel eder). Yalnızca CSS ölçüsünde çizersek tarayıcı görüntüyü
      // büyütür ve sayfa bulanık görünür. Üst sınır: aşırı büyük tuval açmayalım.
      // Alt sınır 1.5: normal ekranda bile sayfayı bir miktar fazla çizip
      // tarayıcıya küçülterek gösteriyoruz — yazılar belirgin biçimde netleşiyor.
      const dpr = Math.min(3, Math.max(1.5, window.devicePixelRatio || 1));
      const vp = page.getViewport({ scale: cssScale * dpr });
      canvas.width = Math.ceil(vp.width);
      canvas.height = Math.ceil(vp.height);
      canvas.style.width = `${Math.round(base.width * cssScale)}px`;
      canvas.style.height = `${Math.round(base.height * cssScale)}px`;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
    })();
    return () => { cancelled = true; };
  }, [bytes, pageIndex, viewportTick, modalOpen, fill, zoom]);

  // Pencere boyutu değişince sayfayı yeni ölçüde yeniden çiz (sabit kalıp
  // küçücük görünmesin). Sık tetiklenmesin diye gecikmeli.
  useEffect(() => {
    let timer: number | undefined;
    const onResize = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setViewportTick((n) => n + 1), 200);
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  // ── Seçim kutusu etkileşimi ────────────────────────────────────────────────
  const pointFromEvent = (e: React.PointerEvent) => {
    const r = canvasRef.current?.getBoundingClientRect();
    if (!r) return { px: 0, py: 0 };
    const clamp = (v: number) => Math.max(0, Math.min(1, v));
    return { px: clamp((e.clientX - r.left) / r.width), py: clamp((e.clientY - r.top) / r.height) };
  };

  const onPointerDown = (handle: Handle) => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    const { px, py } = pointFromEvent(e);
    if (handle === "new") {
      // Boş alandan başlayan sürükleme: sıfırdan yeni kutu çiz.
      dragRef.current = { handle: "se", start: { x: px, y: py, w: 0, h: 0 }, px, py };
      setRect({ x: px, y: py, w: 0, h: 0 });
    } else {
      dragRef.current = { handle, start: { ...rect }, px, py };
    }
    setDragging(true);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const { px, py } = pointFromEvent(e);
    const MIN = 0.02;
    let { x, y, w, h } = d.start;
    if (d.handle === "move") {
      x = Math.max(0, Math.min(1 - w, d.start.x + (px - d.px)));
      y = Math.max(0, Math.min(1 - h, d.start.y + (py - d.py)));
    } else {
      if (d.handle.includes("w")) {
        const right = d.start.x + d.start.w;
        x = Math.min(px, right - MIN);
        w = right - x;
      }
      if (d.handle.includes("e")) w = Math.max(MIN, Math.min(1 - x, px - x));
      if (d.handle.includes("n")) {
        const bottom = d.start.y + d.start.h;
        y = Math.min(py, bottom - MIN);
        h = bottom - y;
      }
      if (d.handle.includes("s")) h = Math.max(MIN, Math.min(1 - y, py - y));
    }
    setRect({ x, y, w, h });
  };

  const onPointerUp = (e: React.PointerEvent) => {
    (e.target as HTMLElement).releasePointerCapture?.(e.pointerId);
    dragRef.current = null;
    setDragging(false);
    // Kazara tıklamada kutu kaybolmasın.
    setRect((r) => (r.w < 0.02 || r.h < 0.02 ? DEFAULT_RECT : r));
  };

  const goToPage = (next: number) => {
    const clamped = Math.max(0, Math.min(pageCount - 1, next));
    if (clamped !== pageIndex) setPageIndex(clamped);
  };

  // ── Kesit alma ─────────────────────────────────────────────────────────────
  const addSnip = async () => {
    const doc = docRef.current;
    if (!doc) return;
    if (snips.length >= MAX_SNIPS) {
      setError(t.tooMany(MAX_SNIPS));
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const page = await doc.getPage(pageIndex + 1);
      // Ölçek PENCERE BOYUTUNDAN BAĞIMSIZ: belgenin kendi ölçüsü esas alınır, böylece
      // aynı seçim her ekranda aynı piksel ölçüsünü verir. 1x≈108, 2x≈216, 3x≈324 DPI.
      let scale = scaleMul * 1.5;
      const vpFull = page.getViewport({ scale });
      let w = Math.round(rect.w * vpFull.width);
      let h = Math.round(rect.h * vpFull.height);
      // Bellek emniyeti: çok büyük kesitte ölçeği geri çek.
      if (w * h > MAX_SNIP_PIXELS) {
        const f = Math.sqrt(MAX_SNIP_PIXELS / (w * h));
        scale *= f;
        w = Math.max(1, Math.round(w * f));
        h = Math.max(1, Math.round(h * f));
      }
      const vp = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, w);
      canvas.height = Math.max(1, h);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("canvas 2d context yok");
      if (mime === "image/jpeg") {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      // YALNIZCA seçilen bölgeyi çiz — sayfanın tamamı için dev tuval açılmaz.
      const offsetX = rect.x * vp.width;
      const offsetY = rect.y * vp.height;
      await page.render({
        canvasContext: ctx,
        viewport: vp,
        transform: [1, 0, 0, 1, -offsetX, -offsetY],
        intent: "print",
      }).promise;

      const blob = await new Promise<Blob | null>((res) =>
        canvas.toBlob(res, mime, mime === "image/jpeg" ? 0.92 : undefined),
      );
      canvas.width = 0;
      canvas.height = 0;
      if (!blob) throw new Error("toBlob null");
      setSnips((prev) => [
        ...prev,
        {
          id: uid(),
          blob,
          url: URL.createObjectURL(blob),
          width: w,
          height: h,
          page: pageIndex + 1,
          mime,
        },
      ]);
    } catch {
      setError(t.failed);
    } finally {
      setBusy(false);
    }
  };

  const removeSnip = (id: string) =>
    setSnips((prev) => {
      const it = prev.find((s) => s.id === id);
      if (it) URL.revokeObjectURL(it.url);
      return prev.filter((s) => s.id !== id);
    });

  const clearSnips = () =>
    setSnips((prev) => {
      for (const s of prev) URL.revokeObjectURL(s.url);
      return [];
    });

  function downloadBlob(blob: Blob, name: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 15000);
    notifyFileTaken();
  }

  const baseName = fileName.replace(/\.pdf$/i, "");
  const snipName = (s: Snip, i: number) =>
    `${baseName}-s${s.page}-kesit${i + 1}.${s.mime === "image/png" ? "png" : "jpg"}`;

  const downloadZip = async () => {
    if (snips.length === 0) return;
    setExporting("zip");
    try {
      const entries = await Promise.all(
        snips.map(async (s, i) => ({
          name: snipName(s, i),
          data: new Uint8Array(await s.blob.arrayBuffer()),
        })),
      );
      downloadBlob(new Blob([zipStore(entries) as BlobPart], { type: "application/zip" }), `${baseName}-kesitler.zip`);
    } catch {
      setError(t.failed);
    } finally {
      setExporting(null);
    }
  };

  /** Sepetteki sırayı değiştir — çalışma kâğıdındaki sıra budur. */
  const moveSnip = (index: number, dir: -1 | 1) =>
    setSnips((prev) => {
      const next = [...prev];
      const target = index + dir;
      if (target < 0 || target >= next.length) return prev;
      [next[index], next[target]] = [next[target]!, next[index]!];
      return next;
    });

  /**
   * Kesitleri PDF olarak indir.
   * `sheet` → A4 sayfalara sırayla dizer (çalışma kâğıdı);
   * `perPage` → her kesit kendi sayfasında (eski davranış, poster/tek görsel için).
   */
  /**
   * TEK İNDİRME DÜĞMESİ — seçilen biçime göre doğru çıktıyı üretir.
   *   pdf   → düzene göre tek belge
   *   png/jpeg → tek kesitse doğrudan görsel, birden çoksa ZIP
   */
  const downloadOutput = async () => {
    if (snips.length === 0) return;
    if (saveAs === "pdf") {
      await downloadAsPdf(pdfLayout);
      return;
    }
    if (snips.length === 1) {
      const only = snips[0]!;
      setExporting("zip");
      try {
        downloadBlob(only.blob, snipName(only, 0));
      } finally {
        setExporting(null);
      }
      return;
    }
    await downloadZip();
  };

  const downloadAsPdf = async (mode: "sheet" | "perPage" | "separate") => {
    if (snips.length === 0) return;
    setExporting(mode === "sheet" ? "sheet" : "pdf");
    try {
      // pdf-lib yalnızca burada yüklenir (ana paket şişmesin).
      const { imagesToPdf, imagesToSheets, pdfBytesToBlob } = await import("../../lib/clientPdfWorker");
      const images = await Promise.all(
        snips.map(async (s) => ({ bytes: await s.blob.arrayBuffer(), mime: s.mime })),
      );
      if (mode === "separate") {
        // Her kesit kendi tek sayfalık PDF'i; birden çoksa tek ZIP.
        const pdfs = await Promise.all(images.map((img) => imagesToPdf([img], "original")));
        if (pdfs.length === 1) {
          downloadBlob(pdfBytesToBlob(pdfs[0]!), `${baseName}-kesit1.pdf`);
        } else {
          const entries = pdfs.map((p, i) => ({
            name: `${baseName}-s${snips[i]!.page}-kesit${i + 1}.pdf`,
            data: p instanceof Uint8Array ? p : new Uint8Array(p as ArrayBuffer),
          }));
          downloadBlob(
            new Blob([zipStore(entries) as BlobPart], { type: "application/zip" }),
            `${baseName}-kesitler-pdf.zip`,
          );
        }
        return;
      }
      const out =
        mode === "sheet"
          ? await imagesToSheets(images, { columns })
          // Kesitler keyfi ölçülerde; A4'e yerleştirmek kocaman boşluk bırakırdı.
          : await imagesToPdf(images, "original");
      downloadBlob(
        pdfBytesToBlob(out),
        mode === "sheet" ? `${baseName}-calisma-kagidi.pdf` : `${baseName}-kesitler.pdf`,
      );
    } catch {
      setError(t.failed);
    } finally {
      setExporting(null);
    }
  };

  // ── Yükleme durumu ─────────────────────────────────────────────────────────
  if (!bytes) {
    return (
      <div className="mx-auto w-full max-w-2xl">
        <div className="tool-form">
          <WorkspaceUploadField
            toolId="pdf-kesit-al"
            limitMB={sizeLimit.limitMB}
            warning={sizeLimit.message}
            language={language}
            accept="application/pdf,.pdf"
            label={tr ? "PDF'i buraya sürükle" : "Drag your PDF here"}
            note={t.hint}
            hideHeader={describesTool}
            onFiles={(files) => { void loadFile(files[0]!); }}
          />
        </div>
        {error && <p className="mt-3 text-[13px] text-rose-300">{error}</p>}
      </div>
    );
  }

  const pct = (v: number) => Math.round(v * 100);
  const bracket = "absolute h-6 w-6 border-cyan-400";
  const edgeBar = "absolute rounded-full bg-cyan-400 shadow ring-2 ring-slate-900/40";

  const editor = (
    <div className="flex flex-col gap-4">
      {/* Üst bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.03] px-3 py-2">
        <div className="flex min-w-0 items-center gap-2 rounded-lg bg-white/[0.05] px-3 py-1.5">
          <FileText className="h-4 w-4 shrink-0 text-cyan-300" />
          <span className="nb-file-name truncate text-[13px] font-medium text-slate-200">{fileName}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={pageIndex === 0}
            onClick={() => goToPage(pageIndex - 1)}
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/[0.06] text-white transition hover:bg-white/[0.12] disabled:opacity-30"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[74px] text-center text-[13px] font-semibold text-slate-300">
            {t.page} {pageIndex + 1} / {pageCount}
          </span>
          <button
            type="button"
            disabled={pageIndex >= pageCount - 1}
            onClick={() => goToPage(pageIndex + 1)}
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/[0.06] text-white transition hover:bg-white/[0.12] disabled:opacity-30"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        {fill ? (
          <div className="flex items-center gap-1">
            <span className="hidden text-[11px] font-medium uppercase tracking-wide text-slate-400 sm:inline">{t.zoom}</span>
            <span className="flex items-center gap-0.5 rounded-md border border-white/10 bg-black/35 p-px">
              {ZOOM_LEVELS.map((z) => (
                <button
                  key={z}
                  type="button"
                  onClick={() => setZoom(z)}
                  aria-pressed={zoom === z}
                  className={`rounded px-1.5 py-1 text-[11px] font-semibold tabular-nums transition sm:px-2 sm:text-xs ${
                    zoom === z
                      ? "border border-cyan-400/45 bg-cyan-500/25 text-cyan-50"
                      : "border border-transparent text-slate-400 hover:border-cyan-500/25 hover:bg-white/5 hover:text-slate-200"
                  }`}
                >
                  {tr ? `%${z}` : `${z}%`}
                </button>
              ))}
            </span>
          </div>
        ) : null}
        {/* "Yeni PDF" belgeyi kapatıp boş yükleme ekranına dönüyordu; kullanıcı
            araca yeni girmiş gibi oluyor, bir de dosya seçme düğmesini aramak
            zorunda kalıyordu. Artık doğrudan dosya seçici açılır — vazgeçerse
            üzerinde çalıştığı belge de yerinde kalır. */}
        <input
          ref={newFileInputRef}
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            clearSnips();
            void loadFile(f);
          }}
        />
        <button
          type="button"
          onClick={() => newFileInputRef.current?.click()}
          className="rounded-lg px-3 py-1.5 text-[13px] font-medium text-slate-400 transition hover:bg-white/[0.06] hover:text-white"
        >
          {t.newFile}
        </button>
      </div>

      {/* Sol şerit · sayfa · sağ panel */}
      <div className={`flex flex-col gap-3 lg:flex-row lg:items-start`}>
        {pageCount > 1 ? (
          <div className="flex max-h-[24vh] shrink-0 gap-2 overflow-x-auto rounded-2xl border border-white/[0.07] bg-black/20 p-2 lg:sticky lg:top-2 lg:max-h-[76vh] lg:w-24 lg:flex-col lg:overflow-y-auto lg:overflow-x-hidden">
            {Array.from({ length: pageCount }).map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => goToPage(i)}
                aria-current={pageIndex === i}
                className={`relative block w-16 shrink-0 overflow-hidden rounded-lg border-2 transition lg:w-full ${
                  pageIndex === i ? "border-cyan-400" : "border-transparent hover:border-white/20"
                }`}
              >
                {thumbs[i] ? (
                  <img src={thumbs[i]} alt={`${i + 1}`} className="w-full bg-white" />
                ) : (
                  <div className="flex h-20 w-full items-center justify-center bg-white/5 text-[11px] text-slate-400">{i + 1}</div>
                )}
                {snips.some((s) => s.page === i + 1) ? (
                  <span className="absolute right-1 top-1 rounded-md bg-cyan-500/90 px-1 py-px text-[11px] font-bold text-white shadow" aria-hidden>
                    {snips.filter((s) => s.page === i + 1).length}
                  </span>
                ) : null}
                <span className={`block py-0.5 text-center text-[11px] ${pageIndex === i ? "text-cyan-300" : "text-slate-400"}`}>{i + 1}</span>
              </button>
            ))}
          </div>
        ) : null}

        {/* Sayfa + seçim */}
        <div ref={stageRef} className="min-w-0 flex-1 select-none">
          <div ref={areaRef} className={fill ? "flex w-full min-w-0 justify-center" : ""}>
          <div className="relative mx-auto inline-block overflow-hidden rounded-xl bg-slate-950/40 shadow-2xl ring-1 ring-white/10">
            <canvas ref={canvasRef} className="block max-w-full" />
            <div
              className="absolute inset-0 cursor-crosshair"
              onPointerDown={onPointerDown("new")}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
            >
              {/* dışarısı karartma */}
              <div
                className="pointer-events-none absolute inset-0 bg-slate-950/55 transition-opacity"
                style={{
                  clipPath: `polygon(0 0, 100% 0, 100% 100%, 0 100%, 0 ${pct(rect.y)}%, ${pct(rect.x)}% ${pct(rect.y)}%, ${pct(rect.x)}% ${pct(rect.y + rect.h)}%, ${pct(rect.x + rect.w)}% ${pct(rect.y + rect.h)}%, ${pct(rect.x + rect.w)}% ${pct(rect.y)}%, 0 ${pct(rect.y)}%)`,
                }}
              />
              {/* seçim kutusu */}
              <div
                className="absolute cursor-move ring-1 ring-white/70"
                style={{
                  left: `${pct(rect.x)}%`,
                  top: `${pct(rect.y)}%`,
                  width: `${pct(rect.w)}%`,
                  height: `${pct(rect.h)}%`,
                }}
                onPointerDown={onPointerDown("move")}
              >
                <div className="pointer-events-none absolute -top-7 left-0 rounded-md bg-slate-900/85 px-2 py-0.5 text-[12px] font-semibold text-cyan-200 ring-1 ring-white/10">
                  {pct(rect.w)}% × {pct(rect.h)}%
                </div>
                <div className={`${bracket} rounded-tl-md border-l-[3px] border-t-[3px]`} style={{ left: -2, top: -2, cursor: "nwse-resize" }} onPointerDown={onPointerDown("nw")} />
                <div className={`${bracket} rounded-tr-md border-r-[3px] border-t-[3px]`} style={{ right: -2, top: -2, cursor: "nesw-resize" }} onPointerDown={onPointerDown("ne")} />
                <div className={`${bracket} rounded-bl-md border-l-[3px] border-b-[3px]`} style={{ left: -2, bottom: -2, cursor: "nesw-resize" }} onPointerDown={onPointerDown("sw")} />
                <div className={`${bracket} rounded-br-md border-r-[3px] border-b-[3px]`} style={{ right: -2, bottom: -2, cursor: "nwse-resize" }} onPointerDown={onPointerDown("se")} />
                <div className={`${edgeBar} h-1.5 w-7`} style={{ top: -3, left: "calc(50% - 14px)", cursor: "ns-resize" }} onPointerDown={onPointerDown("n")} />
                <div className={`${edgeBar} h-1.5 w-7`} style={{ bottom: -3, left: "calc(50% - 14px)", cursor: "ns-resize" }} onPointerDown={onPointerDown("s")} />
                <div className={`${edgeBar} h-7 w-1.5`} style={{ left: -3, top: "calc(50% - 14px)", cursor: "ew-resize" }} onPointerDown={onPointerDown("w")} />
                <div className={`${edgeBar} h-7 w-1.5`} style={{ right: -3, top: "calc(50% - 14px)", cursor: "ew-resize" }} onPointerDown={onPointerDown("e")} />
              </div>
            </div>
          </div>
          </div>
          <p className={`mt-2.5 text-center text-[12px] transition-colors ${dragging ? "text-cyan-300" : "text-slate-400"}`}>
            {t.dragHint}
          </p>
        </div>

        {/* Sağ panel: ayarlar · sepet · çıktı */}
        <aside className="w-full shrink-0 space-y-3 lg:sticky lg:top-2 lg:max-h-[86vh] lg:w-[320px] lg:self-start lg:overflow-y-auto lg:pr-1">
          <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3">
            <p className="mb-2 text-[12px] font-bold uppercase tracking-wide text-slate-400">{t.settings}</p>
            <div className="grid grid-cols-1 gap-2">
              <div className="flex flex-col gap-1">
                <span className="text-[12px] font-medium text-slate-400">{t.quality}</span>
                <DropMenu
                  narrow
                  label={t.quality}
                  value={String(scaleMul)}
                  onChange={(v) => setScaleMul(Number(v))}
                  options={[
                    { id: "1", text: t.qLow, hint: t.qLowHint },
                    { id: "2", text: t.qMid, hint: t.qMidHint },
                    { id: "3", text: t.qHigh, hint: t.qHighHint },
                  ]}
                />
              </div>
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">{t.qualityHint}</p>
            <button
              type="button"
              onClick={() => void addSnip()}
              disabled={busy}
              className="nbs-stick mt-3 hidden lg:flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-500 px-4 py-3 text-sm font-bold text-white shadow-lg shadow-cyan-500/25 transition hover:brightness-110 disabled:opacity-60"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              {busy ? t.adding : t.add}
            </button>
          </div>

          {/* Sepet */}
          <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-[12px] font-bold uppercase tracking-wide text-slate-400">
                {t.basket} {snips.length > 0 ? `(${snips.length})` : ""}
              </span>
              {snips.length > 0 && (
                <button
                  type="button"
                  onClick={clearSnips}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-semibold text-slate-400 transition hover:bg-red-500/10 hover:text-red-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {t.clear}
                </button>
              )}
            </div>

            {snips.length === 0 ? (
              <p className="py-3 text-center text-[12px] leading-relaxed text-slate-400">{t.empty}</p>
            ) : (
              <ul className="space-y-1.5">
                {snips.map((s, i) => (
                  <li key={s.id} className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] px-2 py-1.5">
                    <span className="w-4 shrink-0 text-center text-[12px] font-bold text-slate-400">{i + 1}</span>
                    <img src={s.url} alt="" className="h-9 w-12 shrink-0 rounded bg-white object-contain" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12px] font-medium text-slate-200">
                        {t.page} {s.page}
                      </p>
                      <p className="text-[11px] text-slate-400">{s.width}×{s.height} · {humanSize(s.blob.size)}</p>
                    </div>
                    <div className="flex shrink-0 flex-col">
                      <button type="button" onClick={() => moveSnip(i, -1)} disabled={i === 0} aria-label={t.up} title={t.up}
                        className="rounded p-0.5 text-slate-400 transition hover:bg-cyan-500/15 hover:text-cyan-200 disabled:opacity-25">
                        <ChevronUp className="h-3.5 w-3.5" />
                      </button>
                      <button type="button" onClick={() => moveSnip(i, 1)} disabled={i === snips.length - 1} aria-label={t.down} title={t.down}
                        className="rounded p-0.5 text-slate-400 transition hover:bg-cyan-500/15 hover:text-cyan-200 disabled:opacity-25">
                        <ChevronDown className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => downloadBlob(s.blob, snipName(s, i))}
                      aria-label={`${t.dlOne} (${s.mime === "image/png" ? "PNG" : "JPG"})`}
                      title={`${t.dlOne} (${s.mime === "image/png" ? "PNG" : "JPG"})`}
                      className="shrink-0 rounded-lg border border-cyan-400/30 bg-cyan-500/[0.12] p-1.5 text-cyan-300 transition hover:bg-cyan-500/25 hover:text-cyan-100"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeSnip(s.id)}
                      aria-label={t.rmOne}
                      title={t.rmOne}
                      className="shrink-0 rounded-lg border border-rose-400/30 bg-rose-500/[0.10] p-1.5 text-rose-300 transition hover:bg-rose-500/25 hover:text-rose-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Çıktı — önce biçim, sonra (PDF ise) düzen, en sonda tek indirme
              düğmesi. Eskiden üç ayrı düğme vardı ve adlarından hangisinin ne
              ürettiği anlaşılmıyordu. */}
          {snips.length > 0 && (
            <div className="rounded-2xl border border-cyan-400/20 bg-cyan-500/[0.05] p-3">
              <p className="mb-2 text-[12px] font-bold uppercase tracking-wide text-cyan-300/90">{t.output}</p>

              <span className="mb-1.5 block text-[12px] font-medium text-slate-400">{t.saveAs}</span>
              <div className="grid grid-cols-3 gap-1.5">
                {(["pdf", "png", "jpeg"] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setSaveAs(f)}
                    className={`rounded-lg px-2 py-2 text-[12px] font-bold transition ${
                      saveAs === f
                        ? "bg-cyan-500/25 text-cyan-100 ring-1 ring-cyan-400/40"
                        : "bg-white/[0.04] text-slate-400 hover:text-white"
                    }`}
                  >
                    {f === "pdf" ? t.fmtPdf : f === "png" ? t.fmtPng : t.fmtJpeg}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">
                {saveAs === "png"
                  ? t.fmtPngNote
                  : saveAs === "jpeg"
                    ? t.fmtJpegNote
                    : snips.length > 1
                      ? t.sheetHint
                      : t.fmtPdfNote}
              </p>

              {saveAs === "pdf" ? (
                <>
                  <span className="mb-1.5 mt-3 block text-[12px] font-medium text-slate-400">{t.layout}</span>
                  <div className="grid grid-cols-1 gap-1.5">
                    {(["sheet", "perPage", "separate"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setPdfLayout(m)}
                        className={`rounded-lg px-2.5 py-2 text-left text-[12px] font-semibold transition ${
                          pdfLayout === m
                            ? "bg-cyan-500/20 text-cyan-100 ring-1 ring-cyan-400/35"
                            : "bg-white/[0.04] text-slate-300 hover:text-white"
                        }`}
                      >
                        {m === "sheet" ? t.sheet : m === "perPage" ? t.perPage : t.separate}
                        <span className="mt-0.5 block text-[11px] font-normal leading-relaxed text-slate-400">
                          {m === "sheet"
                            ? t.sheetHint
                            : m === "perPage"
                              ? t.perPageHint
                              : snips.length === 1
                                ? t.separateOneHint
                                : t.separateHint}
                        </span>
                      </button>
                    ))}
                  </div>

                  {/* Sütun yalnızca "hepsi arka arkaya" düzeninde anlamlı. */}
                  {pdfLayout === "sheet" && (
                    <div className="mt-3">
                      <div className="flex items-center gap-2">
                        <span className="text-[12px] font-medium text-slate-400">{t.columns}</span>
                        <div className="flex items-center gap-1 rounded-lg bg-slate-950/40 p-0.5 ring-1 ring-white/[0.06]">
                          {([1, 2] as const).map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setColumns(c)}
                              className={`rounded-md px-2.5 py-1 text-[12px] font-semibold transition ${
                                columns === c ? "bg-cyan-500/25 text-cyan-100" : "text-slate-400 hover:text-white"
                              }`}
                            >
                              {c === 1 ? t.col1 : t.col2}
                            </button>
                          ))}
                        </div>
                      </div>
                      <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">{t.colHint}</p>
                    </div>
                  )}
                </>
              ) : (
                <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
                  {snips.length === 1 ? t.imgOneHint : t.imgManyHint}
                </p>
              )}

              <button
                type="button"
                onClick={() => void downloadOutput()}
                disabled={exporting !== null}
                className="nbs-stick mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 px-4 py-3 text-sm font-bold text-white transition hover:brightness-110 disabled:opacity-50"
              >
                {exporting !== null ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : saveAs === "pdf" ? (
                  <FileType2 className="h-4 w-4" />
                ) : snips.length > 1 ? (
                  <FileArchive className="h-4 w-4" />
                ) : (
                  <FileText className="h-4 w-4" />
                )}
                {t.download}
              </button>
            </div>
          )}

        </aside>
        <button
          type="button"
          onClick={() => void addSnip()}
          disabled={busy}
          className="nbs-stick flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-500 px-4 py-3 text-sm font-bold text-white transition hover:brightness-110 disabled:opacity-60 lg:hidden"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          {busy ? t.adding : t.add}
        </button>
      </div>

      {error && <p className="text-center text-[13px] text-rose-300">{error}</p>}

      {snips.length > 0 && <ToolRating toolSlug="pdf-kesit-al" language={language} />}
      {snips.length > 0 && <ValueMomentNudge language={language} source="snip_success" />}

      <p className="text-center text-[12px] text-slate-400">
        <Crop className="mr-1 inline h-3 w-3" aria-hidden />
        {tr
          ? "Kesitler yalnızca seçtiğiniz bölge çizilerek alınır — belgeniz cihazınızdan çıkmaz."
          : "Only the area you select is rendered — your document never leaves your device."}
      </p>
    </div>
  );

  if (!describesTool) return editor;

  return (
    <div className="mx-auto w-full max-w-2xl">
      <div className="tool-form flex flex-col gap-3">
        <div className="flex items-center gap-2 rounded-xl bg-white/[0.05] px-3 py-2">
          <FileText className="h-4 w-4 shrink-0 text-cyan-300" />
          <span className="nb-file-name truncate text-[13px] font-medium text-slate-200">{fileName}</span>
          <span className="nb-file-meta ml-auto shrink-0 text-[12px] text-slate-400">
            {snips.length > 0 ? `${t.basket} (${snips.length})` : `${pageCount} ${t.page.toLowerCase()}`}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="nbs-stick flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-500 to-blue-500 px-5 py-4 text-sm font-bold text-white shadow-lg shadow-cyan-500/25 transition hover:brightness-110"
        >
          <Crop className="h-4 w-4" />
          {tr ? "Kesit seçiciyi aç" : "Open snip editor"}
        </button>
        <input
          ref={summaryFileInputRef}
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            clearSnips();
            void loadFile(f);
          }}
        />
        <button
          type="button"
          onClick={() => summaryFileInputRef.current?.click()}
          className="text-[13px] font-medium text-slate-400 transition hover:text-white"
        >
          {t.newFile}
        </button>
      </div>
      {modalOpen &&
        createPortal(
          <div className="fixed inset-0 z-[11000] flex items-center justify-center p-1 sm:p-1.5" role="presentation">
            <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-md" onClick={() => setModalOpen(false)} />
            <div
              role="dialog"
              aria-modal="true"
              className="relative z-10 flex h-[min(94vh,100dvh)] w-[min(96vw,100vw)] max-w-[96vw] flex-col overflow-hidden rounded-xl border border-cyan-500/20 bg-gradient-to-b from-slate-900/[0.98] via-slate-950/[0.99] to-[#070b12]"
            >
              <div className="flex shrink-0 items-center justify-between border-b border-cyan-500/15 bg-slate-950/50 px-3 py-2">
                <h2 className="text-sm font-semibold text-slate-50">{tr ? "Kesit al" : "Snip"}</h2>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-md border border-cyan-400/40 bg-cyan-500/15 px-3 py-1 text-xs font-semibold text-cyan-50 transition hover:bg-cyan-400/20"
                >
                  {tr ? "Tamam" : "Done"}
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3">{editor}</div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
