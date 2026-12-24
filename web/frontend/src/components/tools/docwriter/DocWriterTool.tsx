/**
 * Yazı Editörü (PDF Oluştur) — Word benzeri tam donanımlı belge yazıcı; sonuç PDF.
 * Zengin metin, tablolar, grafikler, simgeler, resimler (sürükle-bırak, serbest konum), şekiller, metin kutuları,
 * sayfa düzeni, üst/alt bilgi, sayfa numarası, filigran. Hepsi cihazda çalışır.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import { createPortal } from "react-dom";
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, BarChart3, Bold, BringToFront, Circle, Code2, Copy, Download, Eraser, FileText, Highlighter, ImagePlus, IndentDecrease,
  IndentIncrease, Italic, Link2, List, ListChecks, ListOrdered, Minus, Omega,  Quote, Redo2, Scissors, SendToBack, Slash, Square, Strikethrough, Subscript as SubIcon,
  Superscript as SupIcon, Table2, BetweenHorizontalStart, BetweenHorizontalEnd, BetweenVerticalStart, BetweenVerticalEnd, TableCellsMerge, TableCellsSplit, TableProperties, CalendarDays, PaintBucket, Trash2, Type, Underline as UnderIcon, Undo2, Image as ImageIcon, Search, Loader2, ArrowLeft,
} from "lucide-react";
import type { Language } from "../../../i18n/landing";
import { ToolResultPanel } from "../../common/ToolResultPanel";
import { buildExtensions } from "./extensions";
import { FloatLayer } from "./FloatLayer";
import { ChartDialog, SymbolDialog } from "./dialogs";
import { Btn, ColorBtn, Field, Group, Menu, MenuItem, Sel, TableGrid, inputCls, useTooltips } from "./ui";
import { fileToImage } from "./imageUtil";
import { TIPS } from "./tips";
import { sanitizeFloats, sanitizeSettings } from "./sanitize";
import { buildPdfBlob } from "./pdfExport";
import { DEFAULT_CHART, sanitizeChart, type ChartSpec } from "./chartModel";
import {
  DEFAULT_SETTINGS, FONTS, FONT_SIZES, MARGIN_PRESETS, MM_TO_PT, PAGE_SIZES, contentHeightPt, newId, pageDims,
  type DocJson, type FloatKind, type FloatObj, type FontId, type PageNumberFormat, type PageSettings, type PageSizeId,
} from "./docModel";
import "./docwriter.css";

type Props = { language: Language; isSignedIn?: boolean; onLogin?: () => void; accessToken?: string | null; initialFile?: File | null };
type Tab = "home" | "insert" | "table" | "page";

const STORE = "docwriter:v1";
const LINE_HEIGHTS = [{ value: "1.2", label: "1,0" }, { value: "1.38", label: "1,15" }, { value: "1.8", label: "1,5" }, { value: "2.4", label: "2,0" }, { value: "3", label: "2,5" }];

type Saved = { doc: DocJson; settings: PageSettings; floats: FloatObj[] };
function loadSaved(): Saved | null {
  try {
    const raw = localStorage.getItem(STORE);
    if (!raw) return null;
    const v = JSON.parse(raw) as Saved;
    return v && v.doc && typeof v.doc === "object" ? { doc: v.doc, settings: sanitizeSettings(v.settings), floats: sanitizeFloats(v.floats) } : null;
  } catch { return null; }
}

function DocWriterEditor({ language, onClose }: { language: Language; onClose: () => void }) {
  const saved = useMemo(() => loadSaved(), []);
  const [settings, setSettings] = useState<PageSettings>(saved?.settings ?? DEFAULT_SETTINGS);
  const [floats, setFloats] = useState<FloatObj[]>(saved?.floats ?? []);
  const [selId, setSelId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("home");
  const [zoom, setZoomRaw] = useState(1);
  const autoFit = useRef(true);
  const setZoom = (v: number | ((z: number) => number)) => { autoFit.current = false; setZoomRaw(v); };
  const [chartDlg, setChartDlg] = useState<null | { target: "new-inline" | "new-float" | "inline" | { float: string } }>(null);
  const [symbolDlg, setSymbolDlg] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<{ blob: Blob; name: string } | null>(null);
  const [pages, setPages] = useState(1);
  const [showGuides, setShowGuides] = useState(true);
  const [find, setFind] = useState<null | { q: string; r: string }>(null);
  const tooltips = useTooltips(TIPS);
  const sheetRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const fileModeRef = useRef<"float" | "inline">("float");
  const replaceRef = useRef<string | null>(null);

  const editor = useEditor({
    extensions: buildExtensions("Yazmaya başlayın… (resim sürükleyip bırakabilir, Ekle sekmesinden tablo, grafik ve simge ekleyebilirsiniz)"),
    content: saved?.doc ?? { type: "doc", content: [{ type: "paragraph" }] },
    shouldRerenderOnTransaction: true,
    editorProps: { attributes: { class: "dw-prose", spellcheck: "true", lang: "tr" } },
  });

  const dims = pageDims(settings);
  const mt = settings.margins.top * MM_TO_PT;
  const ml = settings.margins.left * MM_TO_PT;
  const ch = contentHeightPt(settings);
  const cw = dims.w - (settings.margins.left + settings.margins.right) * MM_TO_PT;
  const sel = floats.find((f) => f.id === selId) ?? null;

  // Otomatik kayıt (resimler büyükse sessizce vazgeçer).
  const [saveTick, setSaveTick] = useState(0);
  useEffect(() => {
    if (!editor) return;
    const h = () => setSaveTick((n) => n + 1);
    editor.on("update", h);
    return () => { editor.off("update", h); };
  }, [editor]);
  useEffect(() => {
    if (!editor) return;
    const id = window.setTimeout(() => {
      try { localStorage.setItem(STORE, JSON.stringify({ doc: editor.getJSON(), settings, floats })); } catch { /* kota dolu: yok say */ }
    }, 700);
    return () => window.clearTimeout(id);
  }, [editor, settings, floats, saveTick]);

  // Sayfa sayısı: yazı yüksekliği + serbest nesnelerin sayfaları
  useEffect(() => {
    const el = sheetRef.current?.querySelector(".dw-prose") as HTMLElement | null;
    if (!el) return;
    const calc = () => {
      const h = el.scrollHeight * 0.75 / 1; // px → pt (zoom, scrollHeight'ı etkilemez: zoom kapsayıcıda)
      const textPages = Math.max(1, Math.ceil(h / ch - 0.001));
      const floatPages = floats.reduce((m, f) => Math.max(m, Math.floor(f.y / ch) + 1), 1);
      setPages(Math.max(textPages, floatPages));
    };
    calc();
    const ro = new ResizeObserver(calc);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ch, floats, editor, saveTick, settings.defaultSize, settings.defaultFont]);

  // Sayfa genişliğe sığsın (kullanıcı yakınlaştırmaya dokunana kadar)
  useEffect(() => {
    const sc = scrollRef.current;
    if (!sc) return;
    const fit = () => {
      if (!autoFit.current) return;
      const avail = sc.clientWidth - 32;
      if (avail <= 0) return;
      // Telefonda tüm sayfayı sığdırmak yazıyı okunmaz yapar (~%45): yazı alanının (kenar boşlukları
      // hariç) genişliğine sığdır, kenar boşlukları ekran dışında kalır.
      const narrow = sc.clientWidth < 640;
      const basis = narrow ? cw : dims.w;
      const z = Math.max(0.4, Math.min(1.25, Math.round((avail / (basis * (4 / 3))) * 100) / 100));
      setZoomRaw(z);
      if (narrow) requestAnimationFrame(() => { sc.scrollLeft = Math.max(0, ml * (4 / 3) * z); });
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(sc);
    return () => ro.disconnect();
  }, [dims.w, cw, ml]);

  const patchSettings = (p: Partial<PageSettings>) => setSettings((s) => ({ ...s, ...p }));
  const patchFloat = useCallback((id: string, p: Partial<FloatObj>) => setFloats((fs) => fs.map((f) => (f.id === id ? { ...f, ...p } : f))), []);
  const addFloat = (o: Omit<FloatObj, "id" | "front" | "opacity"> & Partial<FloatObj>) => {
    const f: FloatObj = { front: true, opacity: 1, ...o, id: newId() };
    setFloats((fs) => [...fs, f]);
    setSelId(f.id);
    return f;
  };

  /** Görünür alanın ortası (pt, yazı alanına göre). */
  const viewCenter = (w: number, h: number) => {
    const sc = scrollRef.current;
    const sheet = sheetRef.current;
    if (!sc || !sheet) return { x: 20, y: 20 };
    const sr = sc.getBoundingClientRect();
    const hr = sheet.getBoundingClientRect();
    const cx = (sr.left + sr.width / 2 - hr.left) * 0.75 / zoom;
    const cy = (sr.top + sr.height / 2 - hr.top) * 0.75 / zoom;
    return { x: Math.max(0, Math.min(cw - w, cx - ml - w / 2)), y: Math.max(0, cy - mt - h / 2) };
  };

  // ── Resim ekleme ──────────────────────────────────────────────────────────
  const addImages = async (files: File[], at?: { x: number; y: number }, mode: "float" | "inline" = "float") => {
    setErr(null);
    const imgs = files.filter((f) => f.type.startsWith("image/"));
    if (imgs.length === 0) { setErr("Yalnızca resim dosyaları eklenebilir."); return; }
    for (const [i, file] of imgs.entries()) {
      try {
        const im = await fileToImage(file);
        const ratio = im.h / im.w;
        const w = Math.min(im.w * 0.75, cw * 0.6, 320);
        const h = w * ratio;
        if (replaceRef.current) {
          patchFloat(replaceRef.current, { src: im.src });
          replaceRef.current = null;
        } else if (mode === "inline") {
          editor?.chain().focus().insertContent({ type: "image", attrs: { src: im.src, width: Math.round(w), ratio } }).run();
        } else {
          const p = at ?? viewCenter(w, h);
          addFloat({ kind: "image", src: im.src, x: Math.max(0, p.x - (at ? w / 2 : 0)) + i * 14, y: Math.max(0, p.y - (at ? h / 2 : 0)) + i * 14, w, h });
        }
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Resim eklenemedi.");
      }
    }
  };

  const onDrop = (e: React.DragEvent) => {
    const files = Array.from(e.dataTransfer?.files ?? []);
    if (files.length === 0) return;
    e.preventDefault();
    e.stopPropagation();
    const hr = sheetRef.current!.getBoundingClientRect();
    void addImages(files, { x: (e.clientX - hr.left) * 0.75 / zoom - ml, y: (e.clientY - hr.top) * 0.75 / zoom - mt });
  };
  const onPaste = (e: React.ClipboardEvent) => {
    const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith("image/"));
    if (files.length === 0) return;
    e.preventDefault();
    e.stopPropagation();
    void addImages(files);
  };

  // ── Grafik ────────────────────────────────────────────────────────────────
  const saveChart = (spec: ChartSpec) => {
    const t = chartDlg?.target;
    setChartDlg(null);
    if (!t || !editor) return;
    if (t === "new-inline") editor.chain().focus().insertContent({ type: "chart", attrs: { spec, width: 440 } }).run();
    else if (t === "inline") editor.chain().focus().updateAttributes("chart", { spec }).run();
    else if (t === "new-float") { const p = viewCenter(360, 208); addFloat({ kind: "chart", chart: spec, x: p.x, y: p.y, w: 360, h: 208 }); }
    else patchFloat(t.float, { chart: spec });
  };

  // ── Dışa aktarma ──────────────────────────────────────────────────────────
  const exportPdf = async () => {
    if (!editor) return;
    setBusy(true);
    setErr(null);
    try {
      const blob = await buildPdfBlob(editor.getJSON() as DocJson, settings, floats);
      const base = (settings.title || "belge").trim().replace(/[\\/:*?"<>|]+/g, "").slice(0, 60) || "belge";
      setResult({ blob, name: `${base}.pdf` });
    } catch (e) {
      setErr(`PDF oluşturulamadı: ${e instanceof Error ? e.message : "bilinmeyen hata"}`);
    } finally {
      setBusy(false);
    }
  };

  const newDoc = () => {
    if (!window.confirm("Mevcut belge silinecek. Yeni boş belge açılsın mı?")) return;
    editor?.commands.setContent({ type: "doc", content: [{ type: "paragraph" }] });
    setFloats([]);
    setSelId(null);
    setSettings(DEFAULT_SETTINGS);
    try { localStorage.removeItem(STORE); } catch { /* yok say */ }
  };

  // ── Bul / Değiştir ────────────────────────────────────────────────────────
  const findNext = () => {
    if (!editor || !find?.q) return;
    const q = find.q.toLowerCase();
    const { from } = editor.state.selection;
    let hit: number | null = null;
    let first: number | null = null;
    editor.state.doc.descendants((node, pos) => {
      if (!node.isText || !node.text) return;
      const t = node.text.toLowerCase();
      let i = t.indexOf(q);
      while (i !== -1) {
        const p = pos + i;
        if (first === null) first = p;
        if (hit === null && p >= from && !(p === from && editor.state.selection.to === p + q.length && false)) hit = hit ?? (p > from || editor.state.selection.empty ? p : null);
        i = t.indexOf(q, i + 1);
      }
    });
    const p = hit ?? first;
    if (p !== null) editor.chain().focus().setTextSelection({ from: p, to: p + q.length }).scrollIntoView().run();
  };
  const replaceAll = () => {
    if (!editor || !find?.q) return;
    const q = find.q.toLowerCase();
    const ranges: { from: number; to: number }[] = [];
    editor.state.doc.descendants((node, pos) => {
      if (!node.isText || !node.text) return;
      const t = node.text.toLowerCase();
      let i = t.indexOf(q);
      while (i !== -1) { ranges.push({ from: pos + i, to: pos + i + q.length }); i = t.indexOf(q, i + q.length); }
    });
    const tr = editor.state.tr;
    for (const r of ranges.reverse()) tr.insertText(find.r, r.from, r.to);
    editor.view.dispatch(tr);
  };

  // Klavye: seçili serbest nesne
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (e.target as HTMLElement | null)?.isContentEditable) {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") { e.preventDefault(); setFind((f) => f ?? { q: "", r: "" }); }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") { e.preventDefault(); setFind((f) => f ?? { q: "", r: "" }); return; }
      if (!selId) return;
      const step = e.shiftKey ? 10 : 1;
      const f = floats.find((x) => x.id === selId);
      if (!f) return;
      if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); setFloats((fs) => fs.filter((x) => x.id !== selId)); setSelId(null); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); patchFloat(selId, { x: f.x - step }); }
      else if (e.key === "ArrowRight") { e.preventDefault(); patchFloat(selId, { x: f.x + step }); }
      else if (e.key === "ArrowUp") { e.preventDefault(); patchFloat(selId, { y: Math.max(0, f.y - step) }); }
      else if (e.key === "ArrowDown") { e.preventDefault(); patchFloat(selId, { y: f.y + step }); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") { e.preventDefault(); addFloat({ ...f, x: f.x + 14, y: f.y + 14 }); }
      else if (e.key === "Escape") setSelId(null);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [selId, floats, patchFloat]);

  if (result) {
    return (
      <div className="h-full overflow-auto p-4"><ToolResultPanel
        ratingToolSlug="yazi-editoru"
        blob={result.blob}
        filename={result.name}
        language={language}
        processedOnDevice
        subtitle="Belgeniz PDF olarak hazır. Yazdıklarınız cihazınızdan çıkmadı."
        confirmClose={false}
        onClose={() => setResult(null)}
        extraActions={<button type="button" onClick={() => setResult(null)} className="rounded-lg bg-white/10 px-4 py-2 text-sm font-medium text-white hover:bg-white/15">Düzenlemeye dön</button>}
      /></div>
    );
  }
  if (!editor) return <div className="p-8 text-center text-sm text-slate-400">Editör yükleniyor…</div>;

  const e = editor;
  const ts = e.getAttributes("textStyle") as Record<string, string | undefined>;
  const inTable = e.isActive("table");
  const activeTab: Tab = tab;
  const curStyle = e.isActive("heading", { level: 1 }) ? "h1" : e.isActive("heading", { level: 2 }) ? "h2" : e.isActive("heading", { level: 3 }) ? "h3" : e.isActive("heading", { level: 4 }) ? "h4" : e.isActive("blockquote") ? "quote" : e.isActive("codeBlock") ? "code" : "p";
  const curFont = FONTS.find((f) => ts.fontFamily && ts.fontFamily.replace(/["']/g, "").toLowerCase().startsWith(f.id.toLowerCase()))?.id ?? settings.defaultFont;
  const curSize = ts.fontSize ? parseFloat(ts.fontSize) : settings.defaultSize;
  const inlineObj = e.isActive("image") ? "image" : e.isActive("chart") ? "chart" : null;
  const inlineAttrs = inlineObj ? (e.getAttributes(inlineObj) as { width?: number; align?: string }) : null;
  const words = e.storage.characterCount?.words?.() ?? 0;
  const chars = e.storage.characterCount?.characters?.() ?? 0;
  const run = e.chain().focus();
  const setLink = () => {
    const prev = (e.getAttributes("link").href as string | undefined) ?? "https://";
    const url = window.prompt("Bağlantı adresi (kaldırmak için boş bırakın):", prev);
    if (url === null) return;
    if (url.trim() === "" || url.trim() === "https://") { run.unsetLink().run(); return; }
    const safe = /^(https?:|mailto:|tel:)/i.test(url.trim()) ? url.trim() : `https://${url.trim()}`;
    run.extendMarkRange("link").setLink({ href: safe }).run();
  };
  const setStyle = (v: string) => {
    if (v === "p") run.setParagraph().run();
    else if (v === "quote") run.setBlockquote().run();
    else if (v === "code") run.toggleCodeBlock().run();
    else run.setHeading({ level: Number(v.slice(1)) as 1 | 2 | 3 | 4 }).run();
  };
  const shape = (kind: FloatKind) => {
    const sizes: Record<string, [number, number]> = { rect: [140, 80], ellipse: [120, 90], line: [160, 12], text: [180, 70] };
    const [w, h] = sizes[kind] ?? [120, 80];
    const p = viewCenter(w, h);
    addFloat({ kind, x: p.x, y: p.y, w, h, stroke: kind === "line" ? "#111827" : "#2563eb", fill: "", strokeW: kind === "line" ? 2 : 1.5, ...(kind === "text" ? { text: "Metin kutusu", fontSize: 14, color: "#111827", fill: "#fef9c3", stroke: "#ca8a04", strokeW: 1 } : {}) });
  };

  return (
    <div className="dw-root flex h-full w-full flex-col text-slate-100" {...tooltips.handlers}>
      {tooltips.bubble}
      <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(ev) => { const fs = Array.from(ev.target.files ?? []); ev.target.value = ""; void addImages(fs, undefined, replaceRef.current ? "float" : fileModeRef.current); }} />

      {/* Şerit */}
      <div className="relative z-30 flex-none border-b border-white/10 bg-slate-900">
        <div className="flex flex-wrap items-center gap-1 border-b border-white/10 px-2 pt-1.5">
          <button type="button" onClick={onClose} className="mr-2 mb-1 inline-flex items-center gap-1 rounded-md bg-white/10 px-2.5 py-1.5 text-xs font-medium text-slate-100 hover:bg-white/15" data-tip="Çık"><ArrowLeft className="h-3.5 w-3.5" />Çık</button>
          <span className="mr-3 hidden text-sm font-semibold text-white sm:inline">PDF Oluştur</span>
          {([["home", "Giriş"], ["insert", "Ekle"], ["table", "Tablo"], ["page", "Sayfa düzeni"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" onClick={() => setTab(id)} className={`rounded-t-md px-2.5 py-2 text-sm font-medium sm:px-4 ${activeTab === id ? "bg-slate-800 text-white" : "text-slate-400 hover:text-slate-200"}`}>{label}</button>
          ))}
          <div className="ml-auto flex items-center gap-1 pb-1 max-sm:order-first max-sm:w-full max-sm:justify-end">
            <Btn icon={<Search className="h-[18px] w-[18px]" />} title="Bul ve değiştir (Ctrl+F)" onClick={() => setFind((f) => (f ? null : { q: "", r: "" }))} active={!!find} />
            <button type="button" onClick={newDoc} className="rounded-md px-2 py-1.5 text-xs text-slate-300 hover:bg-white/10">Yeni belge</button>
            <button type="button" onClick={() => void exportPdf()} disabled={busy} className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-60">
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} PDF olarak indir
            </button>
          </div>
        </div>

        <div className="flex h-[92px] items-stretch overflow-x-auto overflow-y-hidden bg-slate-800/60 px-1 py-1.5">
          {activeTab === "home" && (
            <>
              <Group title="Geri al">
                <Btn icon={<Undo2 className="h-[18px] w-[18px]" />} title="Geri al (Ctrl+Z)" disabled={!e.can().undo()} onClick={() => run.undo().run()} />
                <Btn icon={<Redo2 className="h-[18px] w-[18px]" />} title="Yinele (Ctrl+Y)" disabled={!e.can().redo()} onClick={() => run.redo().run()} />
              </Group>
              <Group title="Yazı tipi">
                <Sel title="Stil" value={curStyle} onChange={setStyle} width="w-28" options={[{ value: "p", label: "Normal" }, { value: "h1", label: "Başlık 1" }, { value: "h2", label: "Başlık 2" }, { value: "h3", label: "Başlık 3" }, { value: "h4", label: "Başlık 4" }, { value: "quote", label: "Alıntı" }, { value: "code", label: "Kod" }]} />
                <Sel title="Yazı tipi" value={curFont} onChange={(v: FontId) => run.setFontFamily(v).run()} width="w-36" options={FONTS.map((f) => ({ value: f.id, label: f.label }))} />
                <Sel title="Yazı boyutu" value={String(curSize)} onChange={(v) => run.setFontSize(`${v}pt`).run()} width="w-16" options={[...new Set([...FONT_SIZES, curSize])].sort((a, b) => a - b).map((n) => ({ value: String(n), label: String(Math.round(n * 10) / 10) }))} />
                <Btn icon={<Bold className="h-[18px] w-[18px]" />} title="Kalın (Ctrl+B)" active={e.isActive("bold")} onClick={() => run.toggleBold().run()} />
                <Btn icon={<Italic className="h-[18px] w-[18px]" />} title="İtalik (Ctrl+I)" active={e.isActive("italic")} onClick={() => run.toggleItalic().run()} />
                <Btn icon={<UnderIcon className="h-[18px] w-[18px]" />} title="Altı çizili (Ctrl+U)" active={e.isActive("underline")} onClick={() => run.toggleUnderline().run()} />
                <Btn icon={<Strikethrough className="h-[18px] w-[18px]" />} title="Üstü çizili" active={e.isActive("strike")} onClick={() => run.toggleStrike().run()} />
                <Btn icon={<SubIcon className="h-[18px] w-[18px]" />} title="Alt simge" active={e.isActive("subscript")} onClick={() => run.toggleSubscript().run()} />
                <Btn icon={<SupIcon className="h-[18px] w-[18px]" />} title="Üst simge" active={e.isActive("superscript")} onClick={() => run.toggleSuperscript().run()} />
                <ColorBtn icon={<Type className="h-[18px] w-[18px]" />} title="Yazı rengi" value={ts.color} onPick={(c) => run.setColor(c).run()} onClear={() => run.unsetColor().run()} />
                <ColorBtn icon={<Highlighter className="h-[18px] w-[18px]" />} title="Vurgu rengi" value={(e.getAttributes("highlight").color as string | undefined) ?? undefined} onPick={(c) => run.setHighlight({ color: c }).run()} onClear={() => run.unsetHighlight().run()} />
                <Btn icon={<Eraser className="h-[18px] w-[18px]" />} title="Biçimi temizle" onClick={() => run.unsetAllMarks().clearNodes().run()} />
              </Group>
              <Group title="Paragraf">
                <Btn icon={<AlignLeft className="h-[18px] w-[18px]" />} title="Sola hizala" active={e.isActive({ textAlign: "left" })} onClick={() => run.setTextAlign("left").run()} />
                <Btn icon={<AlignCenter className="h-[18px] w-[18px]" />} title="Ortala" active={e.isActive({ textAlign: "center" })} onClick={() => run.setTextAlign("center").run()} />
                <Btn icon={<AlignRight className="h-[18px] w-[18px]" />} title="Sağa hizala" active={e.isActive({ textAlign: "right" })} onClick={() => run.setTextAlign("right").run()} />
                <Btn icon={<AlignJustify className="h-[18px] w-[18px]" />} title="İki yana yasla" active={e.isActive({ textAlign: "justify" })} onClick={() => run.setTextAlign("justify").run()} />
                <Btn icon={<List className="h-[18px] w-[18px]" />} title="Madde işaretli liste" active={e.isActive("bulletList")} onClick={() => run.toggleBulletList().run()} />
                <Btn icon={<ListOrdered className="h-[18px] w-[18px]" />} title="Numaralı liste" active={e.isActive("orderedList")} onClick={() => run.toggleOrderedList().run()} />
                <Btn icon={<ListChecks className="h-[18px] w-[18px]" />} title="Yapılacaklar listesi" active={e.isActive("taskList")} onClick={() => run.toggleTaskList().run()} />
                <Btn icon={<IndentDecrease className="h-[18px] w-[18px]" />} title="Girintiyi azalt" onClick={() => (e.isActive("taskItem") ? run.liftListItem("taskItem") : run.liftListItem("listItem")).run()} />
                <Btn icon={<IndentIncrease className="h-[18px] w-[18px]" />} title="Girintiyi artır" onClick={() => (e.isActive("taskItem") ? run.sinkListItem("taskItem") : run.sinkListItem("listItem")).run()} />
                <Sel title="Satır aralığı" value={ts.lineHeight ?? "1.2"} onChange={(v) => run.setLineHeight(v).run()} width="w-16" options={LINE_HEIGHTS} />
                <Btn icon={<Quote className="h-[18px] w-[18px]" />} title="Alıntı" active={e.isActive("blockquote")} onClick={() => run.toggleBlockquote().run()} />
                <Btn icon={<Code2 className="h-[18px] w-[18px]" />} title="Satır içi kod" active={e.isActive("code")} onClick={() => run.toggleCode().run()} />
              </Group>
            </>
          )}

          {activeTab === "insert" && (
            <>
              <Group title="Resimler ve grafikler">
                <Menu icon={<ImagePlus className="h-6 w-6" />} label="Resim">
                  {(close) => (
                    <>
                      <MenuItem icon={<ImageIcon className="h-[18px] w-[18px]" />} onClick={() => { fileModeRef.current = "float"; replaceRef.current = null; fileRef.current?.click(); close(); }}>Serbest (sürükleyip bırakılır)</MenuItem>
                      <MenuItem icon={<ImageIcon className="h-[18px] w-[18px]" />} onClick={() => { fileModeRef.current = "inline"; replaceRef.current = null; fileRef.current?.click(); close(); }}>Metin içine (satırda)</MenuItem>
                      <p className="px-2.5 pb-1 pt-1.5 text-xs text-slate-500">Dosyayı doğrudan sayfaya sürükleyebilir veya panodan yapıştırabilirsiniz.</p>
                    </>
                  )}
                </Menu>
                <Menu icon={<BarChart3 className="h-6 w-6" />} label="Grafik">
                  {(close) => (
                    <>
                      <MenuItem onClick={() => { setChartDlg({ target: "new-float" }); close(); }}>Serbest grafik</MenuItem>
                      <MenuItem onClick={() => { setChartDlg({ target: "new-inline" }); close(); }}>Metin içine grafik</MenuItem>
                    </>
                  )}
                </Menu>
                <Menu icon={<Square className="h-6 w-6" />} label="Şekil">
                  {(close) => (
                    <>
                      <MenuItem icon={<Square className="h-[18px] w-[18px]" />} onClick={() => { shape("rect"); close(); }}>Dikdörtgen</MenuItem>
                      <MenuItem icon={<Circle className="h-[18px] w-[18px]" />} onClick={() => { shape("ellipse"); close(); }}>Elips / daire</MenuItem>
                      <MenuItem icon={<Slash className="h-[18px] w-[18px]" />} onClick={() => { shape("line"); close(); }}>Çizgi</MenuItem>
                    </>
                  )}
                </Menu>
                <Btn wide icon={<FileText className="h-6 w-6" />} label="Metin kutusu" onClick={() => shape("text")} />
              </Group>
              <Group title="Simgeler ve öğeler">
                <Btn wide icon={<Omega className="h-6 w-6" />} label="Simge" onClick={() => setSymbolDlg(true)} />
                <Btn wide icon={<Link2 className="h-6 w-6" />} label="Bağlantı" active={e.isActive("link")} onClick={setLink} />
                <Btn wide icon={<Minus className="h-6 w-6" />} label="Çizgi" onClick={() => run.setHorizontalRule().run()} />
                <Btn wide icon={<Scissors className="h-6 w-6" />} label="Sayfa sonu" onClick={() => run.insertContent({ type: "pageBreak" }).run()} />
                <Btn wide icon={<CalendarDays className="h-6 w-6" />} label="Tarih" onClick={() => run.insertContent(new Date().toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" })).run()} />
              </Group>
            </>
          )}

          {activeTab === "table" && (
            <>
              <Group title="Tablo ekle">
                <Menu icon={<Table2 className="h-6 w-6" />} label="Tablo ekle">{(close) => <TableGrid onPick={(r, c) => { run.insertTable({ rows: r, cols: c, withHeaderRow: true }).run(); close(); }} />}</Menu>
              </Group>
              <Group title="Satır">
                <Btn wide icon={<BetweenHorizontalStart className="h-6 w-6" />} label="Üste ekle" disabled={!inTable} onClick={() => run.addRowBefore().run()} />
                <Btn wide icon={<BetweenHorizontalEnd className="h-6 w-6" />} label="Alta ekle" disabled={!inTable} onClick={() => run.addRowAfter().run()} />
                <Btn wide icon={<Trash2 className="h-6 w-6" />} label="Satırı sil" disabled={!inTable} onClick={() => run.deleteRow().run()} />
              </Group>
              <Group title="Sütun">
                <Btn wide icon={<BetweenVerticalStart className="h-6 w-6" />} label="Sola ekle" disabled={!inTable} onClick={() => run.addColumnBefore().run()} />
                <Btn wide icon={<BetweenVerticalEnd className="h-6 w-6" />} label="Sağa ekle" disabled={!inTable} onClick={() => run.addColumnAfter().run()} />
                <Btn wide icon={<Trash2 className="h-6 w-6" />} label="Sütunu sil" disabled={!inTable} onClick={() => run.deleteColumn().run()} />
              </Group>
              <Group title="Hücre">
                <Btn wide icon={<TableCellsMerge className="h-6 w-6" />} label="Birleştir" disabled={!inTable || !e.can().mergeCells()} onClick={() => run.mergeCells().run()} />
                <Btn wide icon={<TableCellsSplit className="h-6 w-6" />} label="Böl" disabled={!inTable || !e.can().splitCell()} onClick={() => run.splitCell().run()} />
                <Btn wide icon={<TableProperties className="h-6 w-6" />} label="Başlık satırı" disabled={!inTable} onClick={() => run.toggleHeaderRow().run()} />
                <ColorBtn wide label="Hücre rengi" icon={<PaintBucket className="h-6 w-6" />} title="Hücre arka plan rengi" value={undefined} onPick={(c) => run.setCellAttribute("backgroundColor", c).run()} onClear={() => run.setCellAttribute("backgroundColor", null).run()} />
              </Group>
              <Group title="Tablo">
                <Btn wide icon={<Trash2 className="h-5 w-5 text-red-300" />} label="Tabloyu sil" disabled={!inTable} onClick={() => run.deleteTable().run()} />
              </Group>
              {!inTable && <p className="w-64 shrink-0 self-center px-3 text-xs text-slate-400">Satır, sütun ve hücre araçları için bir tablonun içine tıklayın. Sütun genişliğini çizgiden sürükleyerek ayarlayın.</p>}
            </>
          )}

          {activeTab === "page" && (
            <>
              <Group title="Sayfa">
                <Sel title="Kâğıt" value={settings.size} onChange={(v: PageSizeId) => patchSettings({ size: v })} width="w-44" options={(Object.keys(PAGE_SIZES) as PageSizeId[]).map((k) => ({ value: k, label: PAGE_SIZES[k].label }))} />
                <Sel title="Yön" value={settings.orientation} onChange={(v) => patchSettings({ orientation: v })} width="w-24" options={[{ value: "portrait", label: "Dikey" }, { value: "landscape", label: "Yatay" }]} />
                <Sel title="Kenar boşlukları" value={MARGIN_PRESETS.find((p) => p.m.top === settings.margins.top && p.m.left === settings.margins.left)?.id ?? "custom"} onChange={(v) => { const p = MARGIN_PRESETS.find((x) => x.id === v); if (p) patchSettings({ margins: p.m }); }} width="w-36" options={[...MARGIN_PRESETS.map((p) => ({ value: p.id, label: p.label })), { value: "custom", label: "Özel" }]} />
              </Group>
              <Group title="Varsayılan yazı">
                <Sel title="Yazı tipi" value={settings.defaultFont} onChange={(v: FontId) => patchSettings({ defaultFont: v })} width="w-36" options={FONTS.map((f) => ({ value: f.id, label: f.label }))} />
                <Sel title="Boyut" value={String(settings.defaultSize)} onChange={(v) => patchSettings({ defaultSize: Number(v) })} width="w-16" options={[9, 10, 11, 12, 13, 14].map((n) => ({ value: String(n), label: String(n) }))} />
              </Group>
              <Group title="Üst / alt bilgi">
                <input className={`${inputCls} w-40`} placeholder="Üst bilgi metni" value={settings.headerText} onChange={(ev) => patchSettings({ headerText: ev.target.value })} />
                <input className={`${inputCls} w-40`} placeholder="Alt bilgi metni" value={settings.footerText} onChange={(ev) => patchSettings({ footerText: ev.target.value })} />
                <Sel title="Sayfa numarası" value={settings.pageNumbers} onChange={(v: PageNumberFormat) => patchSettings({ pageNumbers: v })} width="w-32" options={[{ value: "none", label: "Numara yok" }, { value: "n", label: "1" }, { value: "page-n", label: "Sayfa 1" }, { value: "n-of-m", label: "1 / 5" }, { value: "page-n-of-m", label: "Sayfa 1 / 5" }]} />
                <Sel title="Numara konumu" value={settings.pageNumberAlign} onChange={(v) => patchSettings({ pageNumberAlign: v })} width="w-20" options={[{ value: "left", label: "Sol" }, { value: "center", label: "Orta" }, { value: "right", label: "Sağ" }]} />
                <label className="flex items-center gap-1 text-xs text-slate-300"><input type="checkbox" checked={settings.skipFirstPage} onChange={(ev) => patchSettings({ skipFirstPage: ev.target.checked })} />İlk sayfada gösterme</label>
              </Group>
              <Group title="Belge">
                <input className={`${inputCls} w-32`} placeholder="Filigran (ör. TASLAK)" value={settings.watermark} onChange={(ev) => patchSettings({ watermark: ev.target.value })} />
                <input className={`${inputCls} w-36`} placeholder="Belge başlığı / dosya adı" value={settings.title} onChange={(ev) => patchSettings({ title: ev.target.value })} />
                <input className={`${inputCls} w-28`} placeholder="Yazar" value={settings.author} onChange={(ev) => patchSettings({ author: ev.target.value })} />
              </Group>
            </>
          )}
        </div>

        {find && (
          <div className="flex flex-wrap items-center gap-2 border-t border-white/10 bg-slate-800 px-3 py-2 text-xs">
            <input autoFocus className={`${inputCls} w-44`} placeholder="Bul" value={find.q} onChange={(ev) => setFind({ ...find, q: ev.target.value })} onKeyDown={(ev) => ev.key === "Enter" && findNext()} />
            <input className={`${inputCls} w-44`} placeholder="Şununla değiştir" value={find.r} onChange={(ev) => setFind({ ...find, r: ev.target.value })} />
            <button type="button" onClick={findNext} className="rounded-md bg-white/10 px-2.5 py-1.5 hover:bg-white/15">Sonrakini bul</button>
            <button type="button" onClick={replaceAll} className="rounded-md bg-white/10 px-2.5 py-1.5 hover:bg-white/15">Tümünü değiştir</button>
            <button type="button" onClick={() => setFind(null)} className="ml-auto text-slate-400 hover:text-white">Kapat</button>
          </div>
        )}
      </div>

      {err && <div className="flex-none border-b border-red-500/30 bg-red-500/10 px-4 py-2 text-xs text-red-200" role="alert">{err}</div>}

      {/* Çalışma alanı */}
      <div className="flex min-h-0 flex-1 bg-slate-950/70">
        <div ref={scrollRef} className="dw-scroll min-w-0 flex-1 overflow-auto p-4" onClick={(ev) => { if (ev.target === ev.currentTarget) setSelId(null); }}>
          <div style={{ zoom, width: `${dims.w}pt`, margin: "0 auto" }}>
            <div
              ref={sheetRef}
              className="dw-sheet"
              style={{ width: `${dims.w}pt`, minHeight: `${pages * ch + mt + settings.margins.bottom * MM_TO_PT}pt`, padding: `${mt}pt ${settings.margins.right * MM_TO_PT}pt ${settings.margins.bottom * MM_TO_PT}pt ${ml}pt`, fontFamily: `"${settings.defaultFont}", ${FONTS.find((f) => f.id === settings.defaultFont)?.generic ?? "sans-serif"}`, fontSize: `${settings.defaultSize}pt` }}
              onDrop={onDrop}
              onDragOver={(ev) => { if (ev.dataTransfer?.types.includes("Files")) ev.preventDefault(); }}
              onPasteCapture={onPaste}
              onMouseDown={(ev) => { if ((ev.target as HTMLElement).closest(".dw-prose")) setSelId(null); }}
            >
              {/* sayfa kılavuzları */}
              {Array.from({ length: pages }, (_, i) => (
                <div key={i} className="dw-guide" style={{ top: `${mt + (i + 1) * ch}pt` }}><span>Sayfa {i + 1} sonu</span></div>
              ))}
              {showGuides && <div className="dw-margins" style={{ left: `${ml}pt`, top: `${mt}pt`, width: `${cw}pt`, height: `${pages * ch}pt` }} aria-hidden />}
              <input
                className="dw-hf dw-hf-in"
                aria-label="Üst bilgi"
                placeholder="Üst bilgi eklemek için tıklayın"
                value={settings.headerText}
                maxLength={200}
                onChange={(ev) => patchSettings({ headerText: ev.target.value })}
                style={{ top: `${Math.max(8, mt / 2 - 8)}pt`, left: `${ml}pt`, width: `${cw}pt` }}
              />
              <input
                className="dw-hf dw-hf-in"
                aria-label="Alt bilgi"
                placeholder="Alt bilgi eklemek için tıklayın"
                value={settings.footerText}
                maxLength={200}
                onChange={(ev) => patchSettings({ footerText: ev.target.value })}
                style={{ top: `${mt + ch + Math.max(4, (settings.margins.bottom * MM_TO_PT) / 2 - 14)}pt`, left: `${ml}pt`, width: `${cw}pt` }}
              />
              {settings.pageNumbers !== "none" && (
                <div className="dw-hf" style={{ top: `${mt + ch + Math.max(4, (settings.margins.bottom * MM_TO_PT) / 2 - 14) + 14}pt`, left: `${ml}pt`, width: `${cw}pt`, textAlign: settings.pageNumberAlign }}>
                  {settings.pageNumbers === "n" ? "1" : settings.pageNumbers === "page-n" ? "Sayfa 1" : settings.pageNumbers === "n-of-m" ? `1 / ${pages}` : `Sayfa 1 / ${pages}`}
                </div>
              )}
              {settings.watermark.trim() && <div className="dw-watermark" style={{ top: `${mt + ch / 2}pt` }}>{settings.watermark}</div>}

              <div className="dw-layer" style={{ left: `${ml}pt`, top: `${mt}pt`, width: `${cw}pt`, zIndex: 0 }}>
                <FloatLayer floats={floats.filter((f) => !f.front)} selectedId={selId} zoom={zoom} onSelect={setSelId} onChange={patchFloat} onCommit={() => setSaveTick((n) => n + 1)} />
              </div>
              <div className="relative z-10" style={{ fontFamily: "inherit" }}>
                <EditorContent editor={e} />
              </div>
              <div className="dw-layer" style={{ left: `${ml}pt`, top: `${mt}pt`, width: `${cw}pt`, zIndex: 20 }}>
                <FloatLayer floats={floats.filter((f) => f.front)} selectedId={selId} zoom={zoom} onSelect={setSelId} onChange={patchFloat} onCommit={() => setSaveTick((n) => n + 1)} />
              </div>
            </div>
          </div>
        </div>

        {/* Seçili nesne paneli */}
        <aside className="hidden w-64 shrink-0 overflow-auto border-l border-white/10 bg-slate-900/70 p-4 text-[13px] lg:block" aria-label="Nesne özellikleri">
          {sel ? (
            <FloatPanel
              o={sel}
              onChange={(p) => patchFloat(sel.id, p)}
              onDelete={() => { setFloats((fs) => fs.filter((f) => f.id !== sel.id)); setSelId(null); }}
              onDup={() => addFloat({ ...sel, x: sel.x + 14, y: sel.y + 14 })}
              onEditChart={() => setChartDlg({ target: { float: sel.id } })}
              onReplaceImage={() => { replaceRef.current = sel.id; fileRef.current?.click(); }}
            />
          ) : inlineObj && inlineAttrs ? (
            <div className="space-y-3">
              <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-400">{inlineObj === "image" ? "Resim (metin içinde)" : "Grafik (metin içinde)"}</h4>
              <Field label={`Genişlik (${Math.round(inlineAttrs.width ?? 0)} pt)`}><input type="range" min={40} max={Math.round(cw)} value={inlineAttrs.width ?? 300} onChange={(ev) => run.updateAttributes(inlineObj, { width: Number(ev.target.value) }).run()} className="w-full" /></Field>
              <div className="flex gap-1">
                {(["left", "center", "right"] as const).map((a) => (
                  <Btn key={a} icon={a === "left" ? <AlignLeft className="h-[18px] w-[18px]" /> : a === "center" ? <AlignCenter className="h-[18px] w-[18px]" /> : <AlignRight className="h-[18px] w-[18px]" />} title={a === "left" ? "Sola" : a === "center" ? "Ortala" : "Sağa"} active={(inlineAttrs.align ?? (inlineObj === "chart" ? "center" : "left")) === a} onClick={() => run.updateAttributes(inlineObj, { align: a }).run()} />
                ))}
              </div>
              {inlineObj === "chart" && <button type="button" className="w-full rounded-md bg-white/10 py-1.5 hover:bg-white/15" onClick={() => setChartDlg({ target: "inline" })}>Grafik verisini düzenle</button>}
              <button type="button" className="w-full rounded-md bg-white/10 py-1.5 hover:bg-white/15" onClick={() => {
                const a = e.getAttributes(inlineObj) as Record<string, unknown>;
                const w = Number(a.width ?? 300);
                const ratio = inlineObj === "chart" ? 300 / 520 : Number(a.ratio ?? 0.7);
                const p = viewCenter(w, w * ratio);
                run.deleteSelection().run();
                addFloat(inlineObj === "image" ? { kind: "image", src: String(a.src), x: p.x, y: p.y, w, h: w * ratio } : { kind: "chart", chart: sanitizeChart(a.spec), x: p.x, y: p.y, w, h: w * ratio });
              }}>Serbest nesneye çevir (sürüklenebilir)</button>
              <button type="button" className="w-full rounded-md bg-red-500/20 py-1.5 text-red-200 hover:bg-red-500/30" onClick={() => run.deleteSelection().run()}>Sil</button>
            </div>
          ) : (
            <div className="space-y-3 text-slate-400">
              <h4 className="text-xs font-semibold uppercase tracking-wide">Nesneler</h4>
              <p>Resim eklemek için dosyayı sayfaya <b className="text-slate-200">sürükleyip bırakın</b> ya da panodan yapıştırın. Eklenen nesneyi tutup istediğiniz yere taşıyabilir, köşelerinden büyütebilirsiniz.</p>
              {floats.length > 0 ? (
                <ul className="space-y-1">
                  {floats.map((f, i) => (
                    <li key={f.id}><button type="button" onClick={() => setSelId(f.id)} className="w-full rounded-md bg-white/5 px-2 py-1.5 text-left text-slate-200 hover:bg-white/10">{i + 1}. {({ image: "Resim", chart: "Grafik", text: "Metin kutusu", rect: "Dikdörtgen", ellipse: "Elips", line: "Çizgi" } as const)[f.kind]} · sayfa {Math.floor(f.y / ch) + 1}</button></li>
                  ))}
                </ul>
              ) : <p className="text-slate-500">Henüz serbest nesne yok.</p>}
            </div>
          )}
        </aside>
      </div>

      {/* Durum çubuğu */}
      <div className="flex flex-wrap items-center gap-3 flex-none border-t border-white/10 bg-slate-900 px-4 py-2 text-xs text-slate-300">
        <span>{pages} sayfa</span>
        <span>{words} kelime</span>
        <span>{chars} karakter</span>
        <span className="hidden sm:inline">Kenar kılavuzları yaklaşıktır; kesin görünüm için PDF'i indirip açın.</span>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={showGuides} onChange={(ev) => setShowGuides(ev.target.checked)} />Kenar kılavuzları</label>
        <span className="ml-auto flex items-center gap-2">
          <button type="button" className="rounded px-1.5 hover:bg-white/10" onClick={() => setZoom((z) => Math.max(0.4, Math.round((z - 0.1) * 10) / 10))} aria-label="Uzaklaştır" data-tip="Uzaklaştır">−</button>
          <input type="range" min={40} max={200} value={Math.round(zoom * 100)} onChange={(ev) => setZoom(Number(ev.target.value) / 100)} className="w-28" aria-label="Yakınlaştırma" data-tip="Yakınlaştırma" />
          <button type="button" className="rounded px-1.5 hover:bg-white/10" onClick={() => setZoom((z) => Math.min(2, Math.round((z + 0.1) * 10) / 10))} aria-label="Yakınlaştır" data-tip="Yakınlaştır">+</button>
          <span className="w-9 text-right">{Math.round(zoom * 100)}%</span>
        </span>
      </div>

      {chartDlg && (
        <ChartDialog
          initial={chartDlg.target === "inline" ? sanitizeChart(e.getAttributes("chart").spec) : typeof chartDlg.target === "object" ? floats.find((f) => f.id === (chartDlg.target as { float: string }).float)?.chart : DEFAULT_CHART}
          onSave={saveChart}
          onClose={() => setChartDlg(null)}
        />
      )}
      {symbolDlg && <SymbolDialog onPick={(c) => run.insertContent(c).run()} onClose={() => setSymbolDlg(false)} />}
    </div>
  );
}

function FloatPanel({ o, onChange, onDelete, onDup, onEditChart, onReplaceImage }: { o: FloatObj; onChange: (p: Partial<FloatObj>) => void; onDelete: () => void; onDup: () => void; onEditChart: () => void; onReplaceImage: () => void }) {
  const num = (k: "x" | "y" | "w" | "h", label: string) => (
    <Field label={label}><input type="number" className={inputCls} value={Math.round(o[k] * 10) / 10} onChange={(ev) => onChange({ [k]: Number(ev.target.value) || 0 } as Partial<FloatObj>)} /></Field>
  );
  const isShape = o.kind === "rect" || o.kind === "ellipse" || o.kind === "line" || o.kind === "text";
  return (
    <div className="space-y-3">
      <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Seçili nesne</h4>
      <div className="grid grid-cols-2 gap-2">{num("x", "Soldan (pt)")}{num("y", "Yukarıdan (pt)")}{num("w", "Genişlik")}{num("h", "Yükseklik")}</div>
      <Field label={`Saydamlık (${Math.round((o.opacity ?? 1) * 100)}%)`}><input type="range" min={10} max={100} value={Math.round((o.opacity ?? 1) * 100)} onChange={(ev) => onChange({ opacity: Number(ev.target.value) / 100 })} className="w-full" /></Field>
      <div className="flex gap-1">
        <Btn wide icon={<BringToFront className="h-[18px] w-[18px]" />} label="Metnin önü" active={o.front} onClick={() => onChange({ front: true })} />
        <Btn wide icon={<SendToBack className="h-[18px] w-[18px]" />} label="Metnin arkası" active={!o.front} onClick={() => onChange({ front: false })} />
      </div>
      {o.kind === "chart" && <button type="button" className="w-full rounded-md bg-white/10 py-1.5 hover:bg-white/15" onClick={onEditChart}>Grafik verisini düzenle</button>}
      {o.kind === "image" && <button type="button" className="w-full rounded-md bg-white/10 py-1.5 hover:bg-white/15" onClick={onReplaceImage}>Resmi değiştir</button>}
      {o.kind === "text" && (
        <>
          <Field label="Metin"><textarea className={`${inputCls} h-20 py-1.5`} value={o.text ?? ""} onChange={(ev) => onChange({ text: ev.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Boyut (pt)"><input type="number" className={inputCls} value={o.fontSize ?? 12} onChange={(ev) => onChange({ fontSize: Math.max(6, Number(ev.target.value) || 12) })} /></Field>
            <Field label="Yazı rengi"><input type="color" className="h-8 w-full cursor-pointer rounded-md border border-white/10 bg-slate-800 p-0.5" value={o.color || "#111827"} onChange={(ev) => onChange({ color: ev.target.value })} /></Field>
          </div>
          <div className="flex gap-1">
            <Btn icon={<Bold className="h-[18px] w-[18px]" />} title="Kalın" active={o.bold} onClick={() => onChange({ bold: !o.bold })} />
            {(["left", "center", "right"] as const).map((a) => <Btn key={a} icon={a === "left" ? <AlignLeft className="h-[18px] w-[18px]" /> : a === "center" ? <AlignCenter className="h-[18px] w-[18px]" /> : <AlignRight className="h-[18px] w-[18px]" />} title={a} active={(o.align ?? "left") === a} onClick={() => onChange({ align: a })} />)}
          </div>
        </>
      )}
      {isShape && (
        <div className="grid grid-cols-2 gap-2">
          {o.kind !== "line" && (
            <Field label="Dolgu">
              <div className="flex items-center gap-1"><input type="color" className="h-8 w-10 cursor-pointer rounded-md border border-white/10 bg-slate-800 p-0.5" value={o.fill || "#ffffff"} onChange={(ev) => onChange({ fill: ev.target.value })} /><button type="button" className="text-xs text-slate-400 hover:text-white" onClick={() => onChange({ fill: "" })}>yok</button></div>
            </Field>
          )}
          <Field label="Çizgi">
            <div className="flex items-center gap-1"><input type="color" className="h-8 w-10 cursor-pointer rounded-md border border-white/10 bg-slate-800 p-0.5" value={o.stroke || "#2563eb"} onChange={(ev) => onChange({ stroke: ev.target.value })} />{o.kind === "text" && <button type="button" className="text-xs text-slate-400 hover:text-white" onClick={() => onChange({ stroke: "" })}>yok</button>}</div>
          </Field>
          <Field label="Kalınlık (pt)"><input type="number" min={0.5} step={0.5} className={inputCls} value={o.strokeW ?? 1.5} onChange={(ev) => onChange({ strokeW: Math.max(0.5, Number(ev.target.value) || 1) })} /></Field>
        </div>
      )}
      <div className="flex gap-2">
        <button type="button" onClick={onDup} className="flex flex-1 items-center justify-center gap-1 rounded-md bg-white/10 py-1.5 hover:bg-white/15"><Copy className="h-3.5 w-3.5" />Çoğalt</button>
        <button type="button" onClick={onDelete} className="flex flex-1 items-center justify-center gap-1 rounded-md bg-red-500/20 py-1.5 text-red-200 hover:bg-red-500/30"><Trash2 className="h-3.5 w-3.5" />Sil</button>
      </div>
      <p className="text-xs text-slate-500">İpucu: ok tuşları 1 pt, Shift+ok 10 pt oynatır. Alt tuşu oranı serbest bırakır.</p>
    </div>
  );
}


/** Giriş ekranı + tam ekran çalışma alanı (PDF Düzenle gibi: araç sayfasında başlatılır, ekranı kaplar). */
export function DocWriterTool({ language }: Props) {
  const [open, setOpen] = useState(false);
  const hasSaved = useMemo(() => loadSaved() !== null, [open]);
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [open]);
  const startNew = () => {
    try { localStorage.removeItem(STORE); } catch { /* yok say */ }
    setOpen(true);
  };
  return (
    <div className="w-full">
      <div className="tool-form !flex !w-full !max-w-none !flex-col">
        <div className="nb-dropzone nb-dropzone--orbit group relative w-full overflow-hidden rounded-3xl px-5 py-8 text-center sm:p-12">
          <div className="pointer-events-none absolute -top-16 left-1/2 h-40 w-40 -translate-x-1/2 rounded-full bg-violet-500/30 opacity-40 blur-3xl" />
          <div className="nb-dropzone__icon relative mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-violet-500/20 text-violet-200 ring-1 ring-violet-400/30 transition group-hover:scale-105 sm:h-20 sm:w-20">
            <FileText className="h-10 w-10" strokeWidth={2.25} />
          </div>
          <p className="nb-dropzone__title relative mt-4 text-lg sm:mt-5 sm:text-xl">Sıfırdan belge yazın</p>
          <p className="nb-dropzone__hint relative mt-1.5 text-sm">Tablo, grafik, simge ve resim ekleyin; her şeyi sayfada istediğiniz yere sürükleyin</p>
          <div className="relative mt-6 flex flex-wrap items-center justify-center gap-3">
            <button type="button" onClick={startNew} className="rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 px-7 py-3.5 text-sm font-bold text-white transition hover:from-violet-500 hover:to-indigo-500">Boş belgeyle başla</button>
            {hasSaved && <button type="button" onClick={() => setOpen(true)} className="rounded-2xl border border-white/15 bg-white/[0.06] px-7 py-3.5 text-sm font-bold text-white transition hover:bg-white/10">Kayıtlı belgeme devam et</button>}
          </div>
          <div className="relative mt-6 hidden flex-wrap items-center justify-center gap-2 text-[12px] font-semibold sm:flex">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-3 py-1.5 text-emerald-200">Cihazınızdan çıkmaz</span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/25 bg-cyan-500/10 px-3 py-1.5 text-cyan-200">Tablo · Grafik · Resim · Simge</span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-400/25 bg-violet-500/10 px-3 py-1.5 text-violet-200">PDF olarak indir</span>
          </div>
        </div>
      </div>
      {open && createPortal(<div className="fixed inset-0 z-[100] bg-[#0b1020]"><DocWriterEditor language={language} onClose={() => setOpen(false)} /></div>, document.body)}
    </div>
  );
}
