import { ToolName } from "../common/ToolName";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight, BadgeCheck, CircleUserRound, Clapperboard, Facebook, GraduationCap, IdCard, Image as ImageIcon, Instagram, Link2,
  Linkedin, Loader2, Monitor, PanelTop, PencilRuler, Plane, RectangleVertical, Ruler, Smartphone, Square,
  FilePlus2, Lock, LockOpen, Trash2, Twitter, Youtube, type LucideIcon,
} from "lucide-react";
import type { Language } from "../../i18n/landing";
import { WorkspaceUploadField } from "../common/WorkspaceUploadField";
import { OptionCard } from "../common/OptionCard";
import { PickerDialog, type PickerGroup, type PickerItem } from "../common/PickerDialog";
import { useToolPageContext } from "../common/toolPageContext";
import { PhotoPreview, PhotoStageLayout } from "./photo/photoStage";
import { Button } from "../ui/button";
import { FilePickButton } from "../ui/toolStage";
import { ToolResultPanel } from "../common/ToolResultPanel";
import { ValueMomentNudge } from "./ValueMomentNudge";
import { extForFormat, ImageDamagedError, type OutputFormat } from "../../lib/imageCompress";
import { planGeometry, resizeImage, SIZE_PRESETS, type FitMode, type SizePreset } from "../../lib/imageResize";
import { localizedPath } from "../../seo/enSlugs.mjs";
import { usePhotoHandoff } from "../../lib/usePhotoHandoff";
import { isHeic, normalizeForPreview } from "../../lib/heic";
import { useFileLimitMB } from "../../lib/uploadLimits";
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
  // Sınır oturumdaki plandan gelir (misafir/ücretsiz/üye); sayı koda yazılmaz.
  const limitMB = useFileLimitMB();
  const MAX_BYTES = limitMB * 1024 * 1024;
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
  const [fitOpen, setFitOpen] = useState(false);
  const [fit, setFit] = useState<FitMode>("cover");
  const [background, setBackground] = useState("#ffffff");
  const quality = 100; // kullanıcıya sorulmaz: her zaman en iyi kalite
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const settingsRef = useRef<HTMLDivElement>(null);
  // Açıklama kutusu dışarı tıklayınca ya da Esc ile kapanır.


  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  const addFiles = useCallback(async (incoming: File[]) => {
    setError(null);
    const img = incoming.find((f) => f.type.startsWith("image/") || isHeic(f));
    if (!img) {
      setError(tr ? "Lütfen görsel (JPG/PNG/WebP/HEIC) ekleyin." : "Please add an image (JPG/PNG/WebP/HEIC).");
      return;
    }
    if (img.size > MAX_BYTES) {
      setError(tr ? `Görsel ${limitMB} MB'ı aşıyor.` : `The image exceeds ${limitMB} MB.`);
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
  }, [tr, limitMB, MAX_BYTES]);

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
        <ValueMomentNudge language={language} source="resize_success" />
      </ToolResultPanel>
    );
  }

  /** Hedefin şekli fotoğrafınkinden farklı mı? Aynıysa "ne yapalım" sorusu hiç sorulmaz. */
  const shapeDiffers = !!srcDims && width > 0 && height > 0 && Math.abs((width / height) / (srcDims.w / srcDims.h) - 1) > 0.01;
  const fitChoices: { id: FitMode; title: string; text: string; img: string }[] = [
    { id: "cover", title: tr ? "Kenarları kes" : "Crop the edges", text: tr ? "Boşluk kalmaz, kenarlardan biraz gider. Önerilen." : "No gaps; a bit is lost at the edges. Recommended.", img: "object-cover" },
    { id: "contain", title: tr ? "Boşluk ekle" : "Add bands", text: tr ? "Fotoğrafın tamamı görünür, kalan yer boyanır." : "The whole photo shows; the rest is filled with colour.", img: "object-contain" },
    { id: "stretch", title: tr ? "Esneterek sığdır" : "Stretch", text: tr ? "Hiçbir yer kesilmez; görüntünün oranı bozulur, basık ya da uzun görünebilir." : "Nothing is cut, but faces get distorted.", img: "object-fill" },
  ];

  const bar = file ? (
    <div className="nbs-bar nbs-bar--wide">
      <div className="nbs-bar__thumb">{previewUrl ? <img src={previewUrl} alt="" className="h-full w-full object-cover" /> : null}</div>
      <div className="nbs-bar__text">
        <p className="nbs-bar__name">{file.name}</p>
        <p className="nbs-bar__meta">{srcDims ? `${srcDims.w} × ${srcDims.h} px · ` : ""}{humanSize(file.size)}</p>
      </div>
      <FilePickButton accept="image/png,image/jpeg,image/jpg,image/webp,image/heic,image/heif,.heic,.heif" disabled={busy} onFiles={addFiles} icon={<FilePlus2 />}>
        {tr ? "Değiştir" : "Change"}
      </FilePickButton>
      <Button variant="danger" size="sm" icon={<Trash2 />} disabled={busy} onClick={reset}>
        {tr ? "Kaldır" : "Remove"}
      </Button>
    </div>
  ) : null;

  return (
    <PhotoStageLayout
      staged={!!file}
      bar={bar}
      upload={
        <WorkspaceUploadField
            toolId="gorsel-boyutlandir"
          language={language}
          accept="image/png,image/jpeg,image/jpg,image/webp,image/heic,image/heif,.heic,.heif"
          disabled={busy}
          appendMode={!!file}
          label={tr ? "Görseli buraya sürükle" : "Drag your image here"}
          note="JPG, PNG, WebP, HEIC"
          limitMB={limitMB}
          hideHeader={describesTool}
          onFiles={addFiles}
        />
      }
    >
        {file && (
          <>
            {/* Seçilen görsel */}
            <PhotoPreview>
              <div className="field field--full" ref={settingsRef}>
                <span>{tr ? "Çıkacak görsel" : "Result"} — {width} × {height} px</span>
                <div className="flex min-h-[220px] items-center justify-center overflow-hidden rounded-xl border border-white/[0.08] bg-[#0b0f1a] p-3">
                  {previewUrl ? (
                    <div className="overflow-hidden rounded-md ring-1 ring-white/20" style={{ aspectRatio: `${width} / ${height}`, maxWidth: "100%", maxHeight: "min(56dvh, 520px)", ...(width >= height ? { width: "100%" } : { height: "min(56dvh, 520px)" }), backgroundColor: fit === "contain" ? background : undefined }}>
                      <img src={previewUrl} alt="" className="block h-full w-full" style={{ objectFit: fit === "cover" ? "cover" : fit === "contain" ? "contain" : "fill", maxHeight: "none" }} />
                    </div>
                  ) : null}
                </div>
              </div>
            </PhotoPreview>

            <div className="field--full space-y-2">
              <OptionCard
                visual={(() => { const I = PRESET_ICONS[preset] ?? Ruler; return <I className="h-7 w-7" />; })()}
                title={tr ? "Hazır ölçü" : "Ready-made size"}
                summary={(() => { const x = SIZE_PRESETS.find((v) => v.id === preset); return x ? `${tr ? x.tr : x.en} · ${x.w} × ${x.h}` : tr ? "Kendi ölçünüz" : "Your own size"; })()}
                open={false}
                onToggle={() => setPresetOpen(true)}
                onClose={() => setPresetOpen(false)}
                closeLabel={tr ? "Kapat" : "Close"}
              >{null}</OptionCard>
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
                  className={`flex !min-h-[50px] cursor-pointer items-center gap-2 rounded-xl border-2 px-3 text-[13px] font-bold transition ${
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
              <div className="field--full">
                <OptionCard
                  visual={<img src={previewUrl} alt="" className={`max-h-full max-w-full ${fitChoices.find((c) => c.id === fit)?.img ?? ""}`} style={{ aspectRatio: `${width} / ${height}`, ...(width >= height ? { width: "100%" } : { height: "100%" }), backgroundColor: fit === "contain" ? background : undefined }} />}
                  title={tr ? "Fotoğraf bu ölçüye tam sığmıyor" : "The photo does not fit this size"}
                  summary={fitChoices.find((c) => c.id === fit)?.title ?? ""}
                  open={fitOpen}
                  onToggle={() => setFitOpen(true)}
                  onClose={() => setFitOpen(false)}
                  closeLabel={tr ? "Kapat" : "Close"}
                >
                <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={tr ? "Fotoğraf ölçüye nasıl uysun" : "How the photo fits"}>
                  {fitChoices.map((ch) => {
                    const on = fit === ch.id;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() => { setFit(ch.id); setFitOpen(false); }}
                        className={`flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 p-2.5 text-center transition ${
                          on ? "border-teal-300 bg-teal-400/20" : "border-white/15 bg-white/[0.06] hover:border-teal-300/60"
                        }`}
                      >
                        <span className="text-[13px] font-bold leading-tight text-slate-100">{ch.title}</span>
                        <span className="text-[11.5px] leading-snug text-slate-400">{ch.text}</span>
                      </button>
                    );
                  })}
                </div>
                </OptionCard>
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

        <button type="button" className="nbtn nbtn--primary nbtn--lg nbs-run" data-busy={busy ? "true" : undefined} onClick={() => void run()} disabled={busy || !file}>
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
    </PhotoStageLayout>
  );
}
