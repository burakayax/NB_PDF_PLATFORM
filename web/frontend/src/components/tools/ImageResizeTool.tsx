import { ToolName } from "../common/ToolName";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight, BadgeCheck, CircleUserRound, Clapperboard, Facebook, GraduationCap, IdCard, Image as ImageIcon, Instagram, Link2,
  Linkedin, Loader2, Monitor, PanelTop, PencilRuler, Plane, RectangleVertical, Ruler, Smartphone, Square,
  Check, LayoutGrid, Lock, LockOpen, Twitter, Youtube, type LucideIcon,
  X,
} from "lucide-react";
import type { Language } from "../../i18n/landing";
import { WorkspaceUploadField } from "../common/WorkspaceUploadField";
import { PickerDialog, type PickerGroup, type PickerItem } from "../common/PickerDialog";
import { useToolPageContext } from "../common/toolPageContext";
import { PhotoFileCard } from "./photo/photoKit";
import { ToolResultPanel } from "../common/ToolResultPanel";
import { ValueMomentNudge } from "./ValueMomentNudge";
import { extForFormat, ImageDamagedError, type OutputFormat } from "../../lib/imageCompress";
import { planGeometry, resizeImage, SIZE_PRESETS, type FitMode, type SizePreset } from "../../lib/imageResize";
import { localizedPath } from "../../seo/enSlugs.mjs";
import { PhotoNextSteps } from "./photo/PhotoNextSteps";
import { usePhotoHandoff } from "../../lib/usePhotoHandoff";
import { isHeic, normalizeForPreview } from "../../lib/heic";
import { damagedMessage } from "../../lib/imageCheck";

const PRESET_GROUPS: { id: SizePreset["group"] | "custom"; tr: string; en: string }[] = [
  { id: "custom", tr: "Kendi ölçüm", en: "My own size" },
  { id: "belge", tr: "Başvuru belgeleri", en: "Application documents" },
  { id: "instagram", tr: "Instagram", en: "Instagram" },
  { id: "facebook", tr: "Facebook", en: "Facebook" },
  { id: "x", tr: "X (Twitter)", en: "X (Twitter)" },
  { id: "linkedin", tr: "LinkedIn", en: "LinkedIn" },
  { id: "youtube", tr: "YouTube", en: "YouTube" },
  { id: "web", tr: "Web", en: "Web" },
];

const GROUP_ICONS: Record<string, LucideIcon> = {
  custom: PencilRuler, belge: IdCard, instagram: Instagram, facebook: Facebook, x: Twitter, linkedin: Linkedin, youtube: Youtube, web: Monitor,
};
/** Hazır ölçü kartlarındaki simge: ne için olduğunu okumadan anlatsın. */
const PRESET_ICONS: Record<string, LucideIcon> = {
  custom: PencilRuler,
  osym: GraduationCap, "biyometrik-50x60": IdCard, "vize-35x45": Plane, "vesikalik-45x60": CircleUserRound,
  "ig-square": Square, "ig-portrait": RectangleVertical, "ig-tall": RectangleVertical, "ig-story": Smartphone,
  "fb-shared": ImageIcon, "fb-cover": PanelTop, "fb-story": Smartphone,
  "x-post": ImageIcon, "x-header": PanelTop,
  "li-post": ImageIcon, "li-cover": PanelTop, "li-profile": CircleUserRound,
  "yt-thumb": Clapperboard, "yt-banner": PanelTop,
  "web-fullhd": Monitor, "web-og": Link2,
};

/** Sayfada tek tıkla seçilen sık ölçüler (id → kutudaki kısa ad). Gerisi "Tüm ölçüler" penceresinde. */
const QUICK_PRESETS: { id: string; tr: string; en: string }[] = [
  { id: "ig-square", tr: "Instagram kare", en: "Instagram square" },
  { id: "ig-story", tr: "Hikâye / Reels", en: "Story / Reels" },
  { id: "biyometrik-50x60", tr: "Biyometrik", en: "Biometric" },
  { id: "vize-35x45", tr: "Vize fotoğrafı", en: "Visa photo" },
  { id: "yt-thumb", tr: "YouTube resmi", en: "YouTube thumbnail" },
  { id: "fb-shared", tr: "Facebook paylaşım", en: "Facebook share" },
  { id: "web-fullhd", tr: "Web (Full HD)", en: "Web (Full HD)" },
];

/**
 * GÖRSEL BOYUTLANDIR — çalışma alanındaki diğer araçlarla AYNI kabuk:
 * standart yükleme alanı (WorkspaceUploadField) + `.tool-form` ayar alanları +
 * `.primary-action` düğmesi + ortak sonuç ekranı (ToolResultPanel).
 * Ölçekleme pica (Lanczos/mks2013) ile tamamen CİHAZDA yapılır.
 */

type Result = {
  blob: Blob;
  filename: string;
  width: number;
  height: number;
  inBytes: number;
  outBytes: number;
  upscaled: boolean;
};

const MAX_BYTES = 80 * 1024 * 1024;

function humanSize(b: number): string {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`;
  return `${(b / 1024 / 1024).toFixed(1)} MB`;
}

/** Çıktı, yüklenen dosyanın türündedir; tür değiştirmek Resim Dönüştürücü'nün işi. */
function resolveFormat(file: File): OutputFormat {
  const t = (file.type || "").toLowerCase();
  if (t === "image/webp") return "image/webp";
  if (t === "image/png" || t === "image/gif") return "image/png";
  return "image/jpeg";
}

export function ImageResizeTool({ language }: { language: Language }) {
  const tr = language === "tr";
  // Araç zaten anlatılmış bir sayfanın (GuestSeoToolPage) ya da Hero'nun kendi
  // tanıtım şeridinin İÇİNDEYSE, yükleme panelinin kendi başlığı tekrar etmesin.
  const { describesTool } = useToolPageContext();
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [srcDims, setSrcDims] = useState<{ w: number; h: number } | null>(null);
  const [width, setWidth] = useState(1080);
  const [height, setHeight] = useState(1080);
  const [lockRatio, setLockRatio] = useState(true);
  const [preset, setPreset] = useState("custom");
  const [presetOpen, setPresetOpen] = useState(false);
  const [fit, setFit] = useState<FitMode>("cover");
  const [fitHelp, setFitHelp] = useState(false);
  const [background, setBackground] = useState("#ffffff");
  const quality = 100; // kullanıcıya sorulmaz: her zaman en iyi kalite
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const settingsRef = useRef<HTMLDivElement>(null);
  const helpRef = useRef<HTMLDivElement>(null);
  // Açıklama kutusu dışarı tıklayınca ya da Esc ile kapanır.
  useEffect(() => {
    if (!fitHelp) return;
    // Kutu ekranın altında kalırsa tamamı görünecek kadar kaydır.
    helpRef.current?.querySelector('[role="dialog"]')?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    const onDown = (e: PointerEvent) => { if (!helpRef.current?.contains(e.target as Node)) setFitHelp(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setFitHelp(false); };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey); };
  }, [fitHelp]);


  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  const addFiles = useCallback(async (incoming: File[]) => {
    setError(null);
    const img = incoming.find((f) => f.type.startsWith("image/") || isHeic(f));
    if (!img) {
      setError(tr ? "Lütfen görsel (JPG/PNG/WebP/HEIC) ekleyin." : "Please add an image (JPG/PNG/WebP/HEIC).");
      return;
    }
    if (img.size > MAX_BYTES) {
      setError(tr ? "Görsel 80 MB'ı aşıyor." : "The image exceeds 80 MB.");
      return;
    }
    // HEIC tarayıcıda görünmez: önizleme ve ölçü okuma JPEG'e çevrilmiş kopyadan yapılır.
    let shown: Blob;
    try {
      shown = await normalizeForPreview(img);
    } catch {
      setError(damagedMessage([img], tr));
      return;
    }
    setPreviewUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return URL.createObjectURL(shown);
    });
    setFile(img);
    setResult(null);
    // Kaynak ölçüsünü oku → varsayılan hedef olarak kendi ölçüsünü öner.
    const probe = new Image();
    const probeUrl = URL.createObjectURL(shown);
    probe.onload = () => {
      setSrcDims({ w: probe.naturalWidth, h: probe.naturalHeight });
      setWidth(probe.naturalWidth);
      setHeight(probe.naturalHeight);
      setPreset("custom");
      URL.revokeObjectURL(probeUrl);
    };
    probe.src = probeUrl;
  }, [tr]);

  usePhotoHandoff("gorsel-boyutlandir", addFiles);

  useEffect(() => {
    if (file) settingsRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [file]);

  const reset = () => {
    setPreviewUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return null;
    });
    setFile(null);
    setSrcDims(null);
    setResult(null);
    setError(null);
  };

  // Gerçek büyütme oranı (kırpma/boşluk hesaba katılır): yalnız fotoğraf gözle görülür esneyecekse uyarılır.
  const plan = srcDims && width > 0 && height > 0 ? planGeometry(srcDims.w, srcDims.h, { width, height, fit, format: "image/jpeg", quality: 1, background }) : null;
  const enlargeFactor = plan ? Math.max(plan.draw.w / plan.crop.w, plan.draw.h / plan.crop.h) : 1;

  const presetGroups: PickerGroup[] = useMemo(
    () => PRESET_GROUPS.map((g) => ({ id: g.id, label: tr ? g.tr : g.en, Icon: GROUP_ICONS[g.id] })),
    [tr],
  );
  const presetItems: PickerItem[] = useMemo(
    () => [
      { id: "custom", groupId: "custom", Icon: PRESET_ICONS.custom, name: tr ? "Özel ölçü" : "Custom size", desc: tr ? "Genişlik ve yüksekliği kendiniz yazarsınız." : "You type the width and height yourself." },
      ...SIZE_PRESETS.map((p) => ({
        id: p.id,
        groupId: p.group,
        Icon: PRESET_ICONS[p.id] ?? GROUP_ICONS[p.group] ?? BadgeCheck,
        name: tr ? p.tr : p.en,
        desc: `${p.w} × ${p.h} ${tr ? "piksel" : "px"}`,
      })),
    ],
    [tr],
  );
  const applyPreset = (id: string) => {
    setPreset(id);
    const p = SIZE_PRESETS.find((x) => x.id === id);
    if (p) {
      lastSide.current = "w";
      setWidth(p.w);
      setHeight(p.h);
      setLockRatio(false);
    }
  };

  /** Kullanıcının en son yazdığı kenar: "Orantılı" açılınca o korunur, diğeri hesaplanır. */
  const lastSide = useRef<"w" | "h">("w");
  const toggleRatio = (on: boolean) => {
    setLockRatio(on);
    if (!on || !srcDims) return;
    if (lastSide.current === "h" && height > 0) {
      const w = Math.max(1, Math.round((height * srcDims.w) / srcDims.h));
      if (w !== width) { setPreset("custom"); setWidth(w); }
    } else if (width > 0) {
      const h = Math.max(1, Math.round((width * srcDims.h) / srcDims.w));
      if (h !== height) { setPreset("custom"); setHeight(h); }
    }
  };

  const onWidth = (v: number) => {
    lastSide.current = "w";
    setPreset("custom");
    setWidth(v);
    if (lockRatio && srcDims && v > 0) setHeight(Math.max(1, Math.round((v * srcDims.h) / srcDims.w)));
  };
  const onHeight = (v: number) => {
    lastSide.current = "h";
    setPreset("custom");
    setHeight(v);
    if (lockRatio && srcDims && v > 0) setWidth(Math.max(1, Math.round((v * srcDims.w) / srcDims.h)));
  };

  const run = async () => {
    setError(null);
    if (!file) {
      setError(tr ? "Önce bir görsel ekleyin." : "Add an image first.");
      return;
    }
    if (width < 1 || height < 1 || width > 12000 || height > 12000) {
      setError(tr ? "Genişlik ve yükseklik 1–12000 piksel arasında olmalı." : "Width and height must be between 1 and 12000 pixels.");
      return;
    }
    const outFormat = resolveFormat(file);
    try {
      setBusy(true);
      const out = await resizeImage(file, {
        width,
        height,
        fit,
        format: outFormat,
        quality: Math.min(0.95, Math.max(0.2, quality / 100)),
        background: fit === "contain" ? background : "transparent",
      });
      setResult({
        blob: out.blob,
        filename: `${(file.name || "gorsel").replace(/\.[^.]+$/, "")}-${out.width}x${out.height}.${extForFormat(outFormat)}`,
        width: out.width,
        height: out.height,
        inBytes: file.size,
        outBytes: out.blob.size,
        upscaled: out.upscaled,
      });
    } catch (e) {
      if (e instanceof ImageDamagedError) {
        setError(
          tr
            ? "Görsel dosyası bozuk ya da yarım inmiş. Dosyayı yeniden indirip tekrar deneyin."
            : "The image file is damaged or incomplete. Download it again and retry.",
        );
      } else {
        setError(tr ? "İşlem sırasında bir hata oluştu." : "Something went wrong.");
      }
    } finally {
      setBusy(false);
    }
  };

  // ── Sonuç — TÜM araçlarla ortak panel ─────────────────────────────────────
  if (result) {
    return (
      <ToolResultPanel
        ratingToolSlug="gorsel-boyutlandir"
        blob={result.blob}
        filename={result.filename}
        language={language}
        processedOnDevice
        onClose={() => setResult(null)}
      >
        {result.upscaled && (
          <p className="ph-alert ph-alert--warn mt-4 text-left">
            {tr
              ? "Fotoğrafınız büyütüldü; yakından bakınca biraz bulanık görünebilir."
              : "Your photo was enlarged; up close it may look a little blurry."}
          </p>
        )}
        <PhotoNextSteps toolId="gorsel-boyutlandir" language={language} outputs={[new File([result.blob], result.filename, { type: result.blob.type })]} originals={file ? [file] : []} />
        <ValueMomentNudge language={language} source="resize_success" />
      </ToolResultPanel>
    );
  }

  /** Hedefin şekli fotoğrafınkinden farklı mı? Aynıysa "ne yapalım" sorusu hiç sorulmaz. */
  const shapeDiffers = !!srcDims && width > 0 && height > 0 && Math.abs((width / height) / (srcDims.w / srcDims.h) - 1) > 0.01;
  const shapeName = (w: number, h: number) => (w > h * 1.01 ? (tr ? "yatay" : "landscape") : h > w * 1.01 ? (tr ? "dikey" : "portrait") : tr ? "kare" : "square");
  const fitChoices: { id: FitMode; title: string; text: string; img: string }[] = [
    { id: "cover", title: tr ? "Kenarları kes" : "Crop the edges", text: tr ? "Boşluk kalmaz, kenarlardan biraz gider. Önerilen." : "No gaps; a bit is lost at the edges. Recommended.", img: "object-cover" },
    { id: "contain", title: tr ? "Boşluk ekle" : "Add bands", text: tr ? "Fotoğrafın tamamı görünür, kalan yer boyanır." : "The whole photo shows; the rest is filled with colour.", img: "object-contain" },
    { id: "stretch", title: tr ? "Esneterek sığdır" : "Stretch", text: tr ? "Hiçbir yer kesilmez; görüntünün oranı bozulur, basık ya da uzun görünebilir." : "Nothing is cut, but faces get distorted.", img: "object-fill" },
  ];

  return (
    <div className="photo-skin">
      <div className="tool-form">
        <WorkspaceUploadField
            toolId="gorsel-boyutlandir"
          language={language}
          accept="image/png,image/jpeg,image/jpg,image/webp,image/heic,image/heif,.heic,.heif"
          disabled={busy}
          appendMode={!!file}
          label={tr ? "Görseli buraya sürükle" : "Drag your image here"}
          note="JPG, PNG, WebP, HEIC"
          limitMB={MAX_BYTES / (1024 * 1024)}
          hideHeader={describesTool}
          onFiles={addFiles}
        />

        {file && (
          <>
            {/* Seçilen görsel */}
            <div className="field field--full" ref={settingsRef}>
              <span>{tr ? "Seçilen görsel" : "Selected image"}</span>
              {/* BÜYÜK ÖNİZLEME. Tırnak büyüklüğünde bir kare, vesikalık hazırlayan
                  kullanıcıya hiçbir şey söylemiyordu: yüzün ortada olup olmadığı,
                  fotoğrafın doğru fotoğraf olup olmadığı görülemiyordu. Önizleme
                  seçilen hedef ORANINDA gösterilir; kullanıcı daha düğmeye basmadan
                  çıktının biçimini görür. */}
              <PhotoFileCard tr={tr} previewUrl={previewUrl} name={file.name} dims={srcDims} bytes={file.size} onRemove={reset} />
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[12.5px] font-semibold text-slate-300">{tr ? "Çıkacak ölçü" : "Output size"}</span>
                <span className="ph-chip ph-chip--accent">{width} × {height} px</span>
              </div>
            </div>

            <div className="field--full space-y-2">
              <p className="text-[14px] font-extrabold text-slate-100">{tr ? "Hazır ölçü seçin" : "Pick a ready-made size"}</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label={tr ? "Hazır ölçüler" : "Ready-made sizes"}>
                {[
                  ...QUICK_PRESETS,
                  // Pencereden seçilen ölçü hızlı listede yoksa burada da seçili görünsün.
                  ...SIZE_PRESETS.filter((x) => x.id === preset && !QUICK_PRESETS.some((q) => q.id === preset)),
                ].map((q) => {
                  const p = SIZE_PRESETS.find((x) => x.id === q.id)!;
                  const on = preset === q.id;
                  const QIcon = PRESET_ICONS[q.id] ?? Ruler;
                  return (
                    <button
                      key={q.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => applyPreset(q.id)}
                      className={`flex min-h-[60px] cursor-pointer items-center gap-2.5 rounded-xl border-2 px-2.5 py-2 text-left transition ${
                        on ? "border-teal-300 bg-teal-400/20" : "border-white/15 bg-white/[0.06] hover:border-teal-300/60 hover:bg-white/[0.12]"
                      }`}
                    >
                      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${on ? "bg-gradient-to-br from-teal-300 to-sky-500 text-slate-950" : "bg-white/10 text-teal-300"}`}>
                        {on ? <Check className="h-5 w-5" aria-hidden /> : <QIcon className="h-5 w-5" aria-hidden />}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[13px] font-bold leading-tight text-slate-100">{tr ? q.tr : q.en}</span>
                        <span className="block text-[11.5px] text-slate-400">{p.w} × {p.h}</span>
                      </span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => setPresetOpen(true)}
                  className="flex min-h-[60px] cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-teal-300/60 px-2.5 py-2 text-[13px] font-bold text-teal-300 transition hover:bg-teal-400/10"
                >
                  <LayoutGrid className="h-5 w-5 shrink-0" aria-hidden />
                  {tr ? `Tüm ölçüler (${SIZE_PRESETS.length})` : `All sizes (${SIZE_PRESETS.length})`}
                </button>
              </div>
              <span className="field-hint block">{tr ? "Aradığınız yoksa aşağıya kendi ölçünüzü yazın." : "Not listed? Type your own size below."}</span>
              <PickerDialog
                open={presetOpen}
                onClose={() => setPresetOpen(false)}
                groups={presetGroups}
                items={presetItems}
                value={preset}
                onPick={applyPreset}
                locale={tr ? "tr-TR" : "en-US"}
                labels={{
                  title: tr ? "Ne için kullanacaksınız?" : "What is it for?",
                  subtitle: tr ? "Ölçü kendiliğinden yazılır; sonradan değiştirebilirsiniz." : "The size is filled in for you; you can change it afterwards.",
                  searchPlaceholder: tr ? "Ara: Instagram, vize, YouTube…" : "Search: Instagram, visa, YouTube…",
                  all: tr ? "Tümü" : "All",
                  empty: tr ? "Eşleşen ölçü yok. Kendi ölçünüzü aşağıya yazabilirsiniz." : "No match. You can type your own size below.",
                  close: tr ? "Kapat" : "Close",
                }}
              />
              <span className="field-hint">
                {tr
                  ? "Resmî başvuruda kurumun güncel şartı esastır; bu araç yalnızca ölçüyü ayarlar, arka planı değiştirmez."
                  : "For official applications the institution's current requirement governs; this tool only sets the size, it does not change the background."}{" "}
                {tr ? "Sınav, vize ve iş başvurusu için şu aracı deneyin:" : "For exams, visas and job applications, try:"}{" "}
                <ToolName name={tr ? "Başvuru Fotoğrafı Hazırla" : "Application Photo Maker"} href={localizedPath("/tools/basvuru-fotografi-hazirla", tr ? "tr" : "en")} />
              </span>
            </div>

            {/* Küçük, yan yana iki kutu: rakam 5 haneyi geçmez, tam genişlik gerekmez. */}
            <div className="field field--full">
              <span>{tr ? "Ölçü (piksel)" : "Size (pixels)"}</span>
              <div className="flex flex-wrap items-end gap-2.5">
                {([
                  [tr ? "Genişlik" : "Width", width, onWidth],
                  [tr ? "Yükseklik" : "Height", height, onHeight],
                ] as const).map(([label, value, onChange], i) => (
                  <Fragment key={label}>
                    {i === 1 && <span className="pb-2.5 text-[15px] font-bold text-slate-400" aria-hidden>×</span>}
                    <label className="flex flex-col gap-1">
                      <span className="text-[12px] font-semibold text-slate-400">{label}</span>
                      <input
                        type="number"
                        aria-label={`${label} (${tr ? "piksel" : "pixels"})`}
                        min={1}
                        max={12000}
                        value={value}
                        onChange={(e) => onChange(Number(e.target.value))}
                        style={{ width: "7.5rem", minHeight: "2.5rem" }}
                        className="text-center"
                      />
                    </label>
                  </Fragment>
                ))}
                <label
                  title={tr ? "Birini yazınca diğeri kendiliğinden hesaplanır; fotoğraf yamulmaz." : "Typing one side computes the other, so the photo is not distorted."}
                  className={`flex min-h-[2.5rem] cursor-pointer items-center gap-2 rounded-xl border-2 px-3 text-[13px] font-bold transition ${
                    lockRatio ? "border-teal-300 bg-teal-400/20 text-teal-200" : "border-white/15 bg-white/[0.06] text-slate-300 hover:border-teal-300/60"
                  }`}
                >
                  <input type="checkbox" checked={lockRatio} onChange={(e) => toggleRatio(e.target.checked)} className="sr-only" />
                  {lockRatio ? <Lock className="h-4 w-4" aria-hidden /> : <LockOpen className="h-4 w-4" aria-hidden />}
                  {tr ? "Orantılı" : "Proportional"}
                </label>
              </div>
            </div>

            {shapeDiffers && previewUrl ? (
              <div className="field--full space-y-2">
                <div ref={helpRef} className="relative flex w-fit max-w-full items-center gap-2">
                  <p className="text-[14px] font-extrabold text-slate-100">{tr ? "Fotoğrafınız bu ölçüye tam sığmıyor. Nasıl olsun?" : "Your photo does not fit this size exactly. How should it look?"}</p>
                  <button
                    type="button"
                    onClick={() => setFitHelp((v) => !v)}
                    aria-expanded={fitHelp}
                    aria-label={tr ? "Bu ne demek?" : "What does this mean?"}
                    className={`flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full border-2 border-teal-300/60 text-[14px] font-extrabold transition ${fitHelp ? "bg-teal-300 text-slate-900" : "text-teal-300 hover:bg-teal-400/15"}`}
                  >
                    ?
                  </button>
                  {fitHelp && srcDims ? (
                    <div role="dialog" aria-label={tr ? "Neden soruyoruz?" : "Why are we asking?"} className="absolute right-0 top-full z-30 mt-3 w-[20rem] max-w-full rounded-2xl border border-teal-300/30 bg-slate-900 p-4 text-left shadow-[0_24px_60px_-12px_rgba(0,0,0,0.75)]">
                      <span aria-hidden className="absolute -top-[7px] right-2 h-3 w-3 rotate-45 border-l border-t border-teal-300/30 bg-slate-900" />
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-[14px] font-extrabold text-teal-300">{tr ? "Neden soruyoruz?" : "Why are we asking?"}</p>
                        <button type="button" onClick={() => setFitHelp(false)} aria-label={tr ? "Kapat" : "Close"} className="-m-1 cursor-pointer rounded-lg p-1 text-slate-400 transition hover:bg-white/10 hover:text-white">
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                      <div className="mt-3 grid grid-cols-2 gap-2">
                        {[
                          { title: tr ? "Fotoğrafınız" : "Your photo", w: srcDims.w, h: srcDims.h },
                          { title: tr ? "İstediğiniz" : "You want", w: width, h: height },
                        ].map((box) => (
                          <div key={box.title} className="flex flex-col items-center gap-1.5 rounded-xl bg-white/[0.05] px-2 py-3">
                            <div className="flex h-10 items-center justify-center">
                              <div aria-hidden className="rounded-[3px] border-2 border-teal-300/80 bg-teal-300/15" style={box.w >= box.h ? { width: 40, height: Math.max(8, (40 * box.h) / box.w) } : { height: 40, width: Math.max(8, (40 * box.w) / box.h) }} />
                            </div>
                            <p className="text-[12px] font-bold text-slate-100">{box.title}</p>
                            <p className="text-[11.5px] text-slate-400">{shapeName(box.w, box.h)} · {box.w} × {box.h}</p>
                          </div>
                        ))}
                      </div>
                      <p className="mt-3 text-[13px] leading-relaxed text-slate-200">
                        {tr ? "İkisinin biçimi farklı. Bir resmi, kendisine uymayan bir çerçeveye koymak gibi: olduğu gibi oturmaz." : "The two shapes differ. Like putting a picture into a frame that does not match: it will not sit as it is."}
                      </p>
                      <p className="mt-2.5 text-[13px] leading-relaxed text-slate-200">
                        {tr ? "Alttaki üç küçük resim, sonucu sizin fotoğrafınızla gösteriyor. Beğendiğinize tıklamanız yeterli." : "The three small pictures below show the result with your own photo. Just tap the one you like."}
                      </p>
                      <p className="mt-3 border-t border-white/10 pt-3 text-[12.5px] font-semibold leading-relaxed text-amber-300">
                        {tr ? "Emin değilseniz «Kenarları kes» seçili kalsın." : "Not sure? Keep “Crop the edges”."}
                      </p>
                    </div>
                  ) : null}
                </div>
                <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={tr ? "Fotoğraf ölçüye nasıl uysun" : "How the photo fits"}>
                  {fitChoices.map((ch) => {
                    const on = fit === ch.id;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() => setFit(ch.id)}
                        className={`flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 p-2.5 text-center transition ${
                          on ? "border-teal-300 bg-teal-400/20" : "border-white/15 bg-white/[0.06] hover:border-teal-300/60"
                        }`}
                      >
                        {/* Kendi fotoğrafı, seçtiği ölçünün şeklinde: sonucu okumadan görür. */}
                        <span className="flex h-28 w-full items-center justify-center">
                          <img
                            src={previewUrl}
                            alt=""
                            className={`rounded-md ring-1 ring-white/30 ${ch.img}`}
                            style={{
                              aspectRatio: `${width} / ${height}`,
                              ...(width >= height ? { width: "100%", maxWidth: `${Math.min(170, (112 * width) / height)}px` } : { height: "100%" }),
                              backgroundColor: ch.id === "contain" ? background : undefined,
                            }}
                          />
                        </span>
                        <span className="text-[13px] font-bold leading-tight text-slate-100">{ch.title}</span>
                        <span className="text-[11.5px] leading-snug text-slate-400">{ch.text}</span>
                      </button>
                    );
                  })}
                </div>
                {fit === "contain" ? (
                  <label className="flex items-center gap-2 text-[13px] font-semibold text-slate-300">
                    {tr ? "Boşluk rengi" : "Band colour"}
                    <input type="color" value={background} onChange={(e) => setBackground(e.target.value)} style={{ width: "3.5rem", height: "2.25rem" }} className="cursor-pointer p-1" />
                  </label>
                ) : null}
              </div>
            ) : null}

            {srcDims && enlargeFactor > 1.1 ? (
              <p role="note" className="field--full ph-alert ph-alert--warn">
                {tr
                  ? `Fotoğrafınız bu ölçü için küçük kalıyor, büyütülünce bulanık görünebilir. Net olsun istiyorsanız daha küçük bir ölçü seçin ya da daha büyük bir fotoğraf yükleyin. (Sizin fotoğrafınız: ${srcDims.w} × ${srcDims.h})`
                  : `Your photo is small for this size, so it may look blurry when enlarged. For a sharp result pick a smaller size or upload a larger photo. (Your photo: ${srcDims.w} × ${srcDims.h})`}
              </p>
            ) : null}
          </>
        )}

        {error && (
          <p role="alert" className="field--full ph-alert ph-alert--error">
            {error}
          </p>
        )}

        <button type="button" className="primary-action" data-busy={busy ? "true" : undefined} onClick={() => void run()} disabled={busy || !file}>
          {busy ? (
            <span className="inline-flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              {tr ? "Boyutlandırılıyor…" : "Resizing…"}
            </span>
          ) : (
            <span className="inline-flex items-center justify-center gap-2">
              {tr ? "Boyutlandır" : "Resize"}
              <ArrowRight className="ph-cta-arrow h-4 w-4" aria-hidden />
            </span>
          )}
        </button>
      </div>
    </div>
  );
}
