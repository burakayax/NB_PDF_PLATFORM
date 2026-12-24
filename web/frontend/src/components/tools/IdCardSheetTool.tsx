import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { createLucideIcon, Crop, Eye, Loader2, Trash2, X, Stamp } from "lucide-react";
import type { Language } from "../../i18n/landing";
import { WorkspaceUploadField } from "../common/WorkspaceUploadField";
import { useToolPageContext } from "../common/toolPageContext";
import { ToolResultPanel } from "../common/ToolResultPanel";
import { ValueMomentNudge } from "./ValueMomentNudge";
import { IdCropDialog } from "./IdCropDialog";
import { DropMenu } from "./photo/fields";
import { OptionCard } from "../common/OptionCard";
import { alignmentsConflict, applyLook, buildIdSheetPdf, CARD_MM, CUSTOM_LIMITS, defaultAligns, drawWatermark, layoutSheet, sameAlign, sizeOf, type AlignH, type AlignV, type CardKind, type CardLook, type CardSize, type SheetAlign, type SheetAligns, type SheetMode } from "../../lib/idCardSheet";
import { isTiffFile } from "../../lib/tiffPages";
import { isHeic } from "../../lib/imageEdit";
import { OPEN_PHOTO_TOOL_EVENT, setPhotoHandoff } from "../../lib/photoNext";
import { useToolSizeLimit } from "../../lib/toolSizeLimit";
import { isPdfFile, pdfPagesToImages } from "../../lib/pdfPageImages";
import { stampPreview } from "../../lib/previewStamp";

/** `original`: kullanıcının yüklediği dosya (yeniden kırpmak için), `cropped`: kırpılmış hali. */
type Slot = { original: File; cropped: Blob; url: string; ratio: number } | null;

const revoke = (s: Slot) => {
  if (s) URL.revokeObjectURL(s.url);
};

/** `together`: ön ve arka aynı konumda = tek blok, arka yüz ön yüzün hemen altında. */
type Preset = { key: string; tr: string; en: string; front: SheetAlign; back: SheetAlign; together?: boolean };
const A = (h: AlignH, v: AlignV): SheetAlign => ({ h, v });

/** İki yüz için hazır düzenler (konuşulan tüm varyasyonlar). */
const TWO_PRESETS: Preset[] = [
  // 1. satır: alt alta, sayfanın üstünde — soldan sağa
  { key: "stack-l", tr: "Solda alt alta", en: "Stacked, left", front: A("left", "top"), back: A("left", "top"), together: true },
  { key: "stack-c", tr: "Ortada alt alta", en: "Stacked, centered", front: A("center", "top"), back: A("center", "top"), together: true },
  { key: "stack-r", tr: "Sağda alt alta", en: "Stacked, right", front: A("right", "top"), back: A("right", "top"), together: true },
  // 2. satır: yan yana — yukarıdan aşağıya
  { key: "side-top", tr: "Üstte yan yana", en: "Side by side, top", front: A("left", "top"), back: A("right", "top") },
  { key: "side-mid", tr: "Ortada yan yana", en: "Side by side, middle", front: A("left", "middle"), back: A("right", "middle") },
  { key: "side-bot", tr: "Altta yan yana", en: "Side by side, bottom", front: A("left", "bottom"), back: A("right", "bottom") },
  // 3. satır: ortalı — yukarıdan aşağıya
  { key: "top-bottom", tr: "Üstte ve altta", en: "Top and bottom", front: A("center", "top"), back: A("center", "bottom") },
  { key: "stack-mid", tr: "Sayfa ortasında alt alta", en: "Stacked, page middle", front: A("center", "middle"), back: A("center", "middle"), together: true },
  { key: "stack-bot", tr: "Altta alt alta", en: "Stacked, bottom", front: A("center", "bottom"), back: A("center", "bottom"), together: true },
];

/** Tek yüz için hazır konumlar. */
const ONE_PRESETS: Preset[] = [
  { key: "one-tl", tr: "Üstte solda", en: "Top, left", front: A("left", "top"), back: A("left", "top") },
  { key: "one-tc", tr: "Üstte ortada", en: "Top, center", front: A("center", "top"), back: A("center", "top") },
  { key: "one-tr", tr: "Üstte sağda", en: "Top, right", front: A("right", "top"), back: A("right", "top") },
  { key: "one-mc", tr: "Sayfanın ortası", en: "Page center", front: A("center", "middle"), back: A("center", "middle") },
  { key: "one-bc", tr: "Altta ortada", en: "Bottom, center", front: A("center", "bottom"), back: A("center", "bottom") },
];

/** A4 sayfanın küçük çizimi: ön yüz turkuaz, arka yüz yeşil. Konumlar gerçek yerleşim hesabından gelir. */
function PageThumb({ kind, mode, front, back, width: W = 44 }: { kind: CardKind; mode: SheetMode; front: SheetAlign; back: SheetAlign; width?: number }) {
  const { page, cards } = layoutSheet(kind, mode, { front, back });
  const k = W / page.w;
  /* Kâğıt her temada beyaz: açık tema paleti çizimi koyulaştırmasın. */
  return (
    <span className="relative block rounded-[3px] shadow-inner" style={{ width: W, height: page.h * k, background: "#fff", outline: "1px solid #94a3b8" }} aria-hidden>
      {cards.map((c, i) => (
        <span
          key={i}
          className={`absolute rounded-[1.5px] ${i === 0 ? "bg-cyan-500" : "bg-emerald-500"}`}
          style={{ left: c.x * k, top: c.y * k, width: c.w * k, height: c.h * k }}
        />
      ))}
    </span>
  );
}

type SectionId = "mode" | "kind" | "layout";

/** `size` yoksa standart ölçüsü bulunmayan belgedir: kenarlarını kullanıcı seçer, sayfaya o şekliyle yerleşir. */
type Doc = { id: string; tr: string; en: string; size?: CardSize; hintTr?: string; hintEn?: string; file: string };
const DOCS: Doc[] = [
  { id: "kimlik", tr: "Kimlik kartı", en: "ID card", size: CARD_MM.id1, file: "kimlik" },
  { id: "ehliyet", tr: "Ehliyet", en: "Driving licence", size: CARD_MM.id1, file: "ehliyet" },
  { id: "kart", tr: "Kredi kartı boyunda kart", en: "Credit-card size card", size: CARD_MM.id1, hintTr: "öğrenci, personel kartı vb.", hintEn: "student, staff card etc.", file: "kart" },
  { id: "pasaport", tr: "Pasaport", en: "Passport", size: CARD_MM.id3, file: "pasaport" },
  { id: "id2", tr: "Büyük boy kart", en: "Large card (ID-2)", size: CARD_MM.id2, file: "belge" },
  { id: "ruhsat", tr: "Araç ruhsatı", en: "Vehicle registration", file: "ruhsat" },
  { id: "evlilik", tr: "Evlilik cüzdanı", en: "Marriage booklet", file: "evlilik-cuzdani" },
  { id: "diger", tr: "Başka belge", en: "Other document", file: "belge" },
];
const num = (v: number, tr: boolean) => String(v).replace(".", tr ? "," : ".");

/** Seçilen kenarların en/boy oranı korunarak, iki yüz alt alta sığacak en büyük boy. */
const fitSize = (ratio: number): CardSize => {
  const w = Math.min(CUSTOM_LIMITS.maxW, CUSTOM_LIMITS.maxH * ratio);
  return { w, h: w / ratio };
};

/** Kimliğin ön yüzü: fotoğraf ve yazı satırları. */
const FrontFaceIcon = createLucideIcon("IdFront", [
  ["rect", { x: "2", y: "4", width: "20", height: "16", rx: "2.5", key: "card" }],
  ["circle", { cx: "8", cy: "10", r: "2", key: "head" }],
  ["path", { d: "M5 16c.4-1.8 1.6-2.6 3-2.6s2.6.8 3 2.6", key: "body" }],
  ["path", { d: "M14 9h5M14 12.5h5M14 16h3", key: "lines" }],
]);
/** Kimliğin arka yüzü: koyu şerit ve alttaki «<<<» okuma satırları. */
const BackFaceIcon = createLucideIcon("IdBack", [
  ["rect", { x: "2", y: "4", width: "20", height: "16", rx: "2.5", key: "card" }],
  ["path", { d: "M2.5 8.5h19", strokeWidth: "3.5", strokeLinecap: "butt", key: "stripe" }],
  ["path", { d: "M7 13l-1.5 1.2L7 15.4M11 13l-1.5 1.2L11 15.4M15 13l-1.5 1.2L15 15.4M19 13l-1.5 1.2L19 15.4", strokeWidth: "1.4", key: "mrz" }],
  ["path", { d: "M5.5 17.7h13", strokeWidth: "1.4", key: "line" }],
]);

const LOOKS: { id: CardLook; tr: string; en: string; hintTr: string; hintEn: string }[] = [
  { id: "color", tr: "Renkli", en: "Colour", hintTr: "Belgenin renkleri kalır", hintEn: "Colours stay" },
  { id: "copy", tr: "Fotokopi", en: "Photocopy", hintTr: "Gri, zemini açık", hintEn: "Grey, light background" },
];

/** Filigran için tek tıkla hazır metinler. */
const WM_PRESETS = [
  { tr: "Banka başvurusu", en: "Bank application" },
  { tr: "Kira sözleşmesi", en: "Rental contract" },
  { tr: "İş başvurusu", en: "Job application" },
  { tr: "Abonelik işlemi", en: "Subscription" },
];

/** Çıktı görünümünün küçük örneği: renkli belge ile aynı belgenin fotokopisi. */
function LookGlyph({ look }: { look: CardLook }) {
  const copy = look === "copy";
  return (
    <svg width={44} height={30} viewBox="0 0 44 30" aria-hidden>
      {/* Renkler sabit onaltılık: açık tema paleti örneği soldurmasın. */}
      <rect x={1} y={1} width={42} height={28} rx={4} fill={copy ? "#ffffff" : "#bae6fd"} stroke={copy ? "#6b7280" : "#0284c7"} strokeWidth={1.5} />
      <rect x={6} y={8} width={11} height={15} rx={2} fill={copy ? "#4b5563" : "#f59e0b"} />
      <path d="M22 10H37 M22 16H37 M22 22H31" fill="none" stroke={copy ? "#111827" : "#0369a1"} strokeWidth={2} strokeLinecap="round" />
    </svg>
  );
}

/** Belgenin küçük çizimi, gerçek en/boy oranında. Ölçüsü belli olmayanlarda kesik çizgili. */
function DocGlyph({ doc }: { doc: Doc }) {
  const r = doc.size ? doc.size.w / doc.size.h : 1.35;
  const w = 40;
  const h = w / r;
  const passport = doc.id === "pasaport";
  return (
    <svg width={w + 4} height={h + 4} viewBox={`-2 -2 ${w + 4} ${h + 4}`} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className="text-cyan-300" aria-hidden>
      <rect width={w} height={h} rx={4} fill="currentColor" fillOpacity={0.12} strokeDasharray={doc.size ? undefined : "4 3.5"} />
      {doc.size && (
        <>
          <rect x={5} y={passport ? h * 0.3 : h * 0.24} width={11} height={h * 0.48} rx={2} fill="currentColor" stroke="none" />
          <path d={`M21 ${h * 0.36}H34 M21 ${h * 0.54}H34 M21 ${h * 0.72}H29`} />
          {passport && <path d={`M5 ${h * 0.14}H35`} />}
        </>
      )}
    </svg>
  );
}

/** Basılacak yüzlerin çizimi: iki yüzde üst üste iki kart, tekte bir kart. */
function SidesGlyph({ two }: { two: boolean }) {
  return (
    <svg width={44} height={40} viewBox="0 0 44 40" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
      {two && (
        <g className="text-emerald-300">
          <rect x={11} y={4} width={30} height={20} rx={3.5} fill="currentColor" fillOpacity={0.18} />
          <path d="M16 10H36" />
        </g>
      )}
      <g className="text-cyan-300">
        <rect x={two ? 3 : 7} y={two ? 15 : 10} width={30} height={20} rx={3.5} className="fill-slate-900" />
        <rect x={two ? 8 : 12} y={two ? 20 : 15} width={7} height={9} rx={1.5} fill="currentColor" stroke="none" />
        <path d={two ? "M20 22H28 M20 28H26" : "M24 17H32 M24 23H30"} />
      </g>
    </svg>
  );
}

/** Kart yüzünün ekrandaki hali: filigran yazıldıkça üzerinde görünür. `url` yoksa boş örnek kart. */
function CardFace({ url, size, mark, look, empty }: { url?: string; size: CardSize; mark: string; look: CardLook; empty?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    setImg(null);
    if (!url) return;
    const i = new Image();
    i.onload = () => setImg(i);
    i.src = url;
  }, [url]);
  const W = 640;
  const H = Math.round((W * size.h) / size.w);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, W, H);
    if (img) {
      const k = Math.min(W / img.naturalWidth, H / img.naturalHeight);
      ctx.drawImage(img, (W - img.naturalWidth * k) / 2, (H - img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k);
    } else if (empty) {
      ctx.fillStyle = "#94a3b8";
      ctx.font = "bold 34px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(empty, W / 2, H / 2);
    }
    if (img) applyLook(ctx, W, H, look);
    drawWatermark(ctx, W, H, mark ? { text: mark } : undefined);
  }, [img, mark, look, H, empty]);
  return <canvas ref={ref} width={W} height={H} className="mx-auto block max-h-[300px] w-auto max-w-full" />;
}

/** Kimlik / Ehliyet / Pasaport → tek A4 sayfa. Görüntü cihazdan çıkmaz. */
export function IdCardSheetTool({ language }: { language: Language }) {
  const tr = language === "tr";
  const { describesTool } = useToolPageContext();
  const [docId, setDocId] = useState("kimlik");
  const doc = DOCS.find((d) => d.id === docId)!;
  const passport = docId === "pasaport";
  const [mode, setMode] = useState<SheetMode>("two");
  const [slots, setSlots] = useState<[Slot, Slot]>([null, null]);
  /** Ölçüsü belli olmayan belgede boy, ilk kırpılan fotoğrafın şeklinden gelir. */
  const firstRatio = (slots[0] ?? slots[1])?.ratio ?? 1.5;
  const kind = useMemo(() => doc.size ?? fitSize(firstRatio), [doc, firstRatio]);
  const [crop, setCrop] = useState<{ i: 0 | 1; file: File } | null>(null);
  const [aligns, setAligns] = useState<SheetAligns>(() => defaultAligns("id1"));
  const [look, setLook] = useState<CardLook>("color");
  const [wm, setWm] = useState(false);
  const [wmText, setWmText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Aynı anda tek bölüm açık kalır. */
  const [openSection, setOpenSection] = useState<SectionId | null>(null);
  const section = (id: SectionId) => ({ id: `id-opt-${id}`, open: openSection === id, onToggle: () => setOpenSection(id), onClose: () => closeSection(id), closeLabel: tr ? "Kapat" : "Close" });
  /** Seçim yapılınca pencere kapanır, odak kartına döner. */
  const closeSection = (id: SectionId) => {
    setOpenSection(null);
    document.getElementById(`id-opt-${id}`)?.focus({ preventScroll: true });
  };
  /** Tarayıcının açamadığı HEIC fotoğraf: kullanıcı Resim Dönüştürücü'ye bu dosyayla yönlendirilir. */
  const [heicFile, setHeicFile] = useState<File | null>(null);
  const [result, setResult] = useState<Blob | null>(null);
  // Sayfa resimleri: sitenin güvenlik ayarı (CSP frame-src) blob PDF çerçevesini engeller, Android de PDF'i çerçevede açamaz.
  const [previewPages, setPreviewPages] = useState<string[] | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);

  // Boy büyüyünce seçili düzende yüzler çakışıyorsa varsayılan düzene dönülür.
  useEffect(() => {
    if (mode === "two" && !sameAlign(aligns.front, aligns.back) && alignmentsConflict(kind, aligns.front, aligns.back)) setAligns(defaultAligns(kind));
  }, [kind, mode, aligns]);

  // Güncel değerleri ref'te tut: sayfadan çıkarken temizlik eski (boş) state'i yakalamasın.
  const previewRef = useRef<string[] | null>(null);
  previewRef.current = previewPages;
  const slotsRef = useRef<[Slot, Slot]>([null, null]);
  const secondPage = useRef<File | null>(null);
  slotsRef.current = slots;

  const closePreview = () => {
    previewRef.current?.forEach((u) => URL.revokeObjectURL(u));
    previewRef.current = null;
    setPreviewPages(null);
  };
  // Girdiler değişince eski önizleme geçersiz olur.
  useEffect(() => {
    closePreview();
  }, [slots, kind, mode, aligns, look, wm, wmText]);
  useEffect(() => () => { previewRef.current?.forEach((u) => URL.revokeObjectURL(u)); }, []);

  // Önizleme adresleri bellekten serbest bırakılır.
  useEffect(() => () => slotsRef.current.forEach(revoke), []);

  const count = mode === "two" ? 2 : 1;
  const labels = tr ? ["Ön yüz", "Arka yüz"] : ["Front", "Back"];

  const aspect = doc.size ? sizeOf(kind).w / sizeOf(kind).h : null;

  // Dosya seçilince doğrudan kırpma penceresi açılır.
  const sizeLimit = useToolSizeLimit(language, { paidCapMB: null });
  const pick = (i: 0 | 1, files: File[]) => {
    const f = files[0];
    if (!f) return;
    secondPage.current = null;
    const pdf = isPdfFile(f);
    if (!pdf && (isTiffFile(f) || !/^image\//.test(f.type || "image/x"))) {
      setError(tr ? "Lütfen JPG, PNG ya da PDF seçin." : "Please choose a JPG, PNG or PDF.");
      return;
    }
    const other = count === 2 ? slots[i === 0 ? 1 : 0]?.original : undefined;
    if (sizeLimit.reject(other ? [other, f] : [f])) return;
    setError(null);
    setHeicFile(null);
    if (!pdf) {
      setCrop({ i, file: f });
      return;
    }
    // Taranmış PDF: sayfa görsele çevrilip aynı kırpma penceresine verilir. İkinci sayfa arka yüz için bekler.
    pdfPagesToImages(f, 2).then(
      ([first, second]) => {
        if (!first) return;
        if (second && count === 2 && !slots[i === 0 ? 1 : 0]) secondPage.current = second;
        setCrop({ i, file: first });
      },
      () => setError(tr ? `«${f.name}» açılamadı. PDF şifreli ya da bozuk olabilir.` : `“${f.name}” could not be opened. The PDF may be password protected or damaged.`),
    );
  };
  const unreadable = () => {
    const name = crop?.file.name;
    const bad = crop?.file;
    setCrop(null);
    if (bad && isHeic(bad)) {
      setError(null);
      setHeicFile(bad);
      return;
    }
    setError(
      tr
        ? `${name ? `«${name}»` : "Bu fotoğraf"} açılamadı. Dosya bozuk olabilir ya da bu tür tarayıcıda açılmıyor (iPhone HEIC gibi). JPG veya PNG olarak kaydedip tekrar deneyin.`
        : `${name ? `“${name}”` : "This photo"} could not be opened. It may be damaged or a type the browser cannot open (such as iPhone HEIC). Save it as JPG or PNG and try again.`,
    );
  };
  const applyCrop = (blob: Blob, ratio: number) => {
    if (!crop) return;
    const { i, file } = crop;
    setSlots((prev) => {
      const n: [Slot, Slot] = [prev[0], prev[1]];
      revoke(n[i]);
      n[i] = { original: file, cropped: blob, url: URL.createObjectURL(blob), ratio };
      return n;
    });
    const next = secondPage.current;
    secondPage.current = null;
    setCrop(next ? { i: i === 0 ? 1 : 0, file: next } : null);
  };
  const clear = (i: 0 | 1) =>
    setSlots((p) => {
      const n: [Slot, Slot] = [p[0], p[1]];
      revoke(n[i]);
      n[i] = null;
      return n;
    });
  // Boy değişince kırpma oranı değişir → eski kırpmalar geçersiz, baştan alınır. Aynı boyda fotoğraflar kalır.
  const changeDoc = (id: string) => {
    const next = DOCS.find((d) => d.id === id)!.size;
    if (next?.w !== doc.size?.w || next?.h !== doc.size?.h) {
      setSlots((p) => {
        p.forEach(revoke);
        return [null, null];
      });
      setAligns(defaultAligns("id1"));
    }
    // Pasaportta ön/arka yok: yalnızca fotoğraflı bilgi sayfası kopyalanır → tek sayfa.
    if (id === "pasaport") setMode("one");
    else if (docId === "pasaport") setMode("two");
    setDocId(id);
  };

  const ready = slots.slice(0, count).every(Boolean);

  const buildPdf = async () => {
    const inputs = slots.slice(0, count).map((s) => ({ file: s!.cropped, rotation: 0 as const }));
    const bytes = await buildIdSheetPdf(kind, mode, inputs, wm ? { text: wmText.trim() } : undefined, aligns, look);
    return new Blob([bytes as BlobPart], { type: "application/pdf" });
  };

  const preview = async () => {
    setError(null);
    setPreviewBusy(true);
    try {
      const blob = await buildPdf();
      const pages = await pdfPagesToImages(new File([blob], "onizleme.pdf", { type: "application/pdf" }), 4);
      const stamped = await Promise.all(pages.map((f) => stampPreview(f, tr ? "ÖNİZLEMEDİR" : "PREVIEW ONLY")));
      previewRef.current?.forEach((u) => URL.revokeObjectURL(u));
      setPreviewPages(stamped.map((b) => URL.createObjectURL(b)));
    } catch {
      setError(tr ? "Önizleme oluşturulamadı. Fotoğraflar bozuk olabilir." : "Could not build the preview. The photos may be corrupt.");
    } finally {
      setPreviewBusy(false);
    }
  };

  /** İş bitti: fotoğraflar ve sonuç bellekten atılır (kimlik gibi hassas belge sayfada kalmasın). */
  const finish = () => {
    setSlots((p) => {
      p.forEach(revoke);
      return [null, null];
    });
    closePreview();
    setResult(null);
  };

  const run = async () => {
    setError(null);
    setBusy(true);
    try {
      setResult(await buildPdf());
    } catch {
      setError(tr ? "Sayfa oluşturulamadı. Fotoğraflar bozuk olabilir." : "Could not build the page. The photos may be corrupt.");
    } finally {
      setBusy(false);
    }
  };

  const presets = mode === "two" ? TWO_PRESETS : ONE_PRESETS;
  const isActive = (p: Preset) => sameAlign(p.front, aligns.front) && (mode === "one" || sameAlign(p.back, aligns.back));
  const current = presets.find(isActive);

  if (result) {
    return (
      <ToolResultPanel ratingToolSlug="kimlik-karti-tek-sayfa" blob={result} filename={passport || mode === "one" ? `${doc.file}.pdf` : `${doc.file}-on-arka.pdf`} language={language} processedOnDevice onClose={finish}>
        <p className="ph-result__note mt-4">
          {!doc.size ? (tr ? "Sayfanız hazır: belge tek A4 sayfada." : "Your page is ready: the document on one A4 page.") : tr ? "Sayfanız hazır: belge gerçek boyutunda tek A4 sayfada." : "Your page is ready: the document at real size on one A4 page."}
        </p>
        {/* Kimliğin kırpılmış ön yüzü sıradaki fotoğraf aracına gönderilebilir. */}
        <ValueMomentNudge language={language} source="idcard_success" />
      </ToolResultPanel>
    );
  }

  return (
    <div className="tool-form photo-skin">
      <div className="field--full grid gap-3 sm:grid-cols-3">
        <OptionCard
          {...section("kind")} standard
          visual={<DocGlyph doc={doc} />}
          title={tr ? "Belge türü" : "Document type"}
          summary={tr ? doc.tr : doc.en}
        >
          <DropMenu
            label={tr ? "Belge türü" : "Document type"}
            value={docId}
            onChange={(id) => {
              changeDoc(id);
              closeSection("kind");
            }}
            options={DOCS.map((d) => ({
              id: d.id,
              text: tr ? d.tr : d.en,
              visual: <DocGlyph doc={d} />,
              hint: d.size ? `${num(d.size.w, tr)} × ${num(d.size.h, tr)} mm${d.hintTr ? ` · ${tr ? d.hintTr : d.hintEn}` : ""}` : undefined,
            }))}
          />
        </OptionCard>
        <OptionCard
          {...section("mode")} standard
          visual={<SidesGlyph two={mode === "two" && !passport} />}
          title={tr ? "Basılacak yüz" : "Sides to print"}
          summary={passport ? (tr ? "Tek sayfa" : "Single page") : mode === "two" ? (tr ? "Ön + arka" : "Front + back") : tr ? "Tek yüz" : "One side"}
        >
          {!passport ? (
            <DropMenu
              label={tr ? "Basılacak yüz" : "Sides to print"}
              value={mode}
              onChange={(v) => {
                setMode(v);
                closeSection("mode");
              }}
              options={[
                { id: "two" as SheetMode, text: tr ? "Ön + arka" : "Front + back", visual: <SidesGlyph two /> },
                { id: "one" as SheetMode, text: tr ? "Tek yüz" : "One side", visual: <SidesGlyph two={false} /> },
              ]}
            />
          ) : (
            <p className="text-[13px] leading-snug text-slate-300">
              {tr ? "Pasaportta yalnızca fotoğraflı bilgi sayfası kopyalanır (tek sayfa). Ön/arka yüz yoktur." : "For a passport only the photo data page is copied (a single page). There is no front/back."}
            </p>
          )}
        </OptionCard>
        <OptionCard
          {...section("layout")} standard
          visual={<PageThumb width={30} kind={kind} mode={mode} front={aligns.front} back={aligns.back} />}
          title={tr ? "Sayfa düzeni" : "Page layout"}
          summary={current ? (tr ? current.tr : current.en) : ""}
        >
        <p className="text-[12px] leading-snug text-slate-400">
          {tr ? "Belgenin A4 sayfada nerede duracağını seçin. " : "Choose where the document goes on the A4 page. "}
          <span className="font-semibold text-cyan-300">{mode === "two" ? (tr ? "Turkuaz: ön yüz" : "Cyan: front") : tr ? "Turkuaz: belge" : "Cyan: document"}</span>
          {mode === "two" && (
            <>
              {" · "}
              <span className="font-semibold text-emerald-300">{tr ? "Yeşil: arka yüz" : "Green: back"}</span>
            </>
          )}
        </p>
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={tr ? "Sayfa düzeni" : "Page layout"}>
          {presets.map((p) => {
            const fits = mode === "one" || !!p.together || !alignmentsConflict(kind, p.front, p.back);
            const active = isActive(p);
            return (
              <button
                key={p.key}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={!fits}
                title={!fits ? (tr ? "Bu belge bu düzene sığmaz" : "This document does not fit this layout") : undefined}
                onClick={() => {
                  setAligns({ front: p.front, back: p.back });
                  closeSection("layout");
                }}
                className={`ph-tile ${active ? "ph-tile--on" : ""} ${fits ? "" : "ph-tile--off"}`}
              >
                <PageThumb kind={kind} mode={mode} front={p.front} back={p.back} />
                <span className={`text-[12px] font-semibold leading-tight ${active ? "text-cyan-100" : "text-slate-300"} ${fits ? "" : "line-through"}`}>{tr ? p.tr : p.en}</span>
              </button>
            );
          })}
        </div>
        </OptionCard>
      </div>

      <div className={`field--full grid gap-4 ${count === 2 ? "sm:grid-cols-2" : ""}`}>
      {([0, 1] as const).slice(0, count).map((i) => (
        <div key={`${docId}-${mode}-${i}`} className="field min-w-0">
          <span>{mode === "one" ? (passport ? (tr ? "Bilgi sayfası (fotoğraflı sayfa)" : "Data page (photo page)") : tr ? "Fotoğraf" : "Photo") : labels[i]}</span>
          {slots[i] ? (
            <div className="ph-card !p-0 overflow-hidden">
              <div className="bg-slate-900">
                <CardFace url={slots[i]!.url} size={kind} mark={wm ? wmText.trim() : ""} look={look} />
              </div>
              <div className="flex items-center gap-2 p-2.5">
                <p className="nb-file-name min-w-0 flex-1 truncate text-[13px] text-slate-200">{slots[i]!.original.name}</p>
                <button type="button" onClick={() => setCrop({ i, file: slots[i]!.original })} className="ph-btn">
                  <Crop className="h-4 w-4" />
                  {tr ? "Yeniden kırp" : "Re-crop"}
                </button>
                <button type="button" onClick={() => clear(i)} aria-label={tr ? "Kaldır" : "Remove"} className="ph-iconbtn ph-iconbtn--danger"><Trash2 className="h-4 w-4" /></button>
              </div>
            </div>
          ) : (
            <WorkspaceUploadField
              toolId="kimlik-karti-tek-sayfa"
              // Hangi yüzün istendiği simgeden de anlaşılsın.
              icon={i === 1 ? BackFaceIcon : FrontFaceIcon}
              limitMB={sizeLimit.limitMB}
              warning={i === (slots[0] ? 1 : 0) ? sizeLimit.message : null}
              language={language}
              accept="image/*,application/pdf,.pdf"
              disabled={busy}
              label={tr ? `${mode === "one" ? (passport ? "Bilgi sayfasının fotoğrafını" : "Fotoğrafı") : labels[i] + " fotoğrafını"} buraya sürükle` : passport ? "Drag the data-page photo here" : "Drag the photo here"}
              note={tr ? "JPG / PNG / PDF · cihazınızdan çıkmaz" : "JPG / PNG / PDF · stays on your device"}
              hideHeader={describesTool}
              hideBenefits
              onFiles={(f) => pick(i, f)}
            />
          )}
        </div>
      ))}
      </div>

      <div className="field--full grid grid-cols-2 gap-3" role="radiogroup" aria-label={tr ? "Çıktı görünümü" : "Output look"}>
        {LOOKS.map((l) => {
          const active = look === l.id;
          return (
            <button key={l.id} type="button" role="radio" aria-checked={active} onClick={() => setLook(l.id)} className={`ph-tile ${active ? "ph-tile--on" : ""}`}>
              <LookGlyph look={l.id} />
              <span className={`text-[14px] font-bold leading-tight ${active ? "text-cyan-100" : "text-slate-200"}`}>{tr ? l.tr : l.en}</span>
              <span className="text-center text-[12px] leading-snug text-slate-400">{tr ? l.hintTr : l.hintEn}</span>
            </button>
          );
        })}
      </div>

      <div className={`field--full overflow-hidden rounded-3xl border bg-gradient-to-br transition-colors ${wm ? "border-cyan-400/60 from-cyan-500/15 via-violet-500/5 to-transparent" : "border-white/10 from-white/[0.06] to-white/[0.02] hover:border-cyan-400/40"}`}>
        <label className="flex cursor-pointer items-center gap-3.5 p-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-400 to-violet-500 text-[#fff] shadow-lg shadow-cyan-500/25" aria-hidden>
            <Stamp className="h-6 w-6" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-bold text-white">{tr ? "Filigran ekle" : "Add a watermark"}</span>
            <span className="block text-[12px] leading-snug text-slate-400">{tr ? "Belgenin üzerine kime verdiğinizi yazın; başka işte kullanılması zorlaşsın." : "Write who it is for across the document, so it is harder to reuse."}</span>
          </span>
          <input type="checkbox" role="switch" className="peer sr-only" checked={wm} onChange={(e) => setWm(e.target.checked)} />
          <span className={`relative h-7 w-12 shrink-0 rounded-full transition-colors peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-cyan-400 ${wm ? "bg-cyan-500" : "bg-slate-600"}`} aria-hidden>
            <span className={`absolute left-0.5 top-0.5 h-6 w-6 rounded-full bg-[#fff] shadow transition-transform ${wm ? "translate-x-5" : ""}`} />
          </span>
        </label>
        {wm && (
          <div className="space-y-3 border-t border-white/10 p-4">
            {/* Düğmede ne yazıyorsa filigran odur; kullanıcı isterse değiştirir. */}
            <div className="flex flex-wrap gap-2" role="group" aria-label={tr ? "Hazır metinler" : "Ready texts"}>
              {WM_PRESETS.map((w) => {
                const text = tr ? w.tr : w.en;
                const on = wmText === text;
                return (
                  <button key={w.en} type="button" aria-pressed={on} onClick={() => setWmText(text)} className={`min-h-[36px] cursor-pointer rounded-full border px-3.5 text-[12px] font-bold transition-colors ${on ? "border-cyan-400 bg-cyan-500 text-slate-950" : "border-cyan-500/40 bg-cyan-500/10 text-cyan-200 hover:border-cyan-400 hover:bg-cyan-500/20"}`}>
                    {text}
                  </button>
                );
              })}
            </div>
            <div className="field">
              <div className="relative">
                <input
                  value={wmText}
                  onChange={(e) => setWmText(e.target.value)}
                  maxLength={60}
                  aria-label={tr ? "Filigran metni" : "Watermark text"}
                  placeholder={tr ? "Ya da kendiniz yazın" : "Or type your own"}
                  className="!pr-14"
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold tabular-nums text-slate-500" aria-hidden>{wmText.length}/60</span>
              </div>
            </div>
            {/* Fotoğraf eklenmeden de filigranın nasıl duracağı görünür. */}
            {!slots.slice(0, count).some(Boolean) && wmText.trim() && (
              <div className="mx-auto w-full max-w-xs overflow-hidden rounded-xl shadow-lg">
                <CardFace size={kind} mark={wmText.trim()} look={look} empty={tr ? "ÖRNEK GÖRÜNÜM" : "SAMPLE"} />
              </div>
            )}
            <p className="flex items-center gap-2.5 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-[12px] font-semibold leading-snug text-amber-200">
              <span className="flex h-6 w-6 shrink-0 animate-pulse items-center justify-center rounded-full bg-amber-400 text-[15px] font-black text-slate-950 motion-reduce:animate-none" aria-hidden>!</span>
              {tr ? "Bazı kurumlar filigranlı belgeyi kabul etmeyebilir; önce kuruma sorun." : "Some institutions may not accept a watermarked document; check first."}
            </p>
          </div>
        )}
      </div>

      <button
        type="button"
        className="ph-btn ph-btn--wide field--full disabled:cursor-not-allowed disabled:opacity-50"
        onClick={() => void preview()}
        disabled={busy || previewBusy || !ready || (wm && !wmText.trim())}
      >
        {previewBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eye className="h-4 w-4" />}
        {tr ? "Önizle (PDF çıktısını gör)" : "Preview (see the PDF output)"}
      </button>

      {previewPages && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/75 p-3" role="dialog" aria-modal="true" aria-label={tr ? "Çıktı önizlemesi" : "Output preview"} onClick={closePreview}>
          <div className="flex h-full max-h-[92vh] w-full max-w-3xl flex-col gap-3 rounded-2xl border border-white/10 bg-slate-900 p-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <p className="text-[15px] font-bold text-white">{tr ? "Çıktı önizlemesi (A4 PDF)" : "Output preview (A4 PDF)"}</p>
              <button type="button" onClick={closePreview} aria-label={tr ? "Kapat" : "Close"} className="rounded-md p-1.5 text-slate-300 hover:bg-white/10"><X className="h-5 w-5" /></button>
            </div>
            <div className="min-h-0 w-full flex-1 space-y-3 overflow-auto rounded-lg">
              {previewPages.map((url, i) => (
                <img key={url} src={url} alt={tr ? `PDF önizleme, sayfa ${i + 1}` : `PDF preview, page ${i + 1}`} className="mx-auto h-auto w-full rounded-lg bg-white" />
              ))}
            </div>
            <button type="button" onClick={closePreview} className="min-h-[44px] rounded-xl bg-cyan-500 px-6 text-[13px] font-bold text-slate-950 hover:bg-cyan-400">
              {tr ? "Kapat" : "Close"}
            </button>
          </div>
        </div>,
        document.body,
      )}

      {heicFile && (
        <p className="field--full ph-alert ph-alert--error" role="alert" data-testid="heic-yonlendirme">
          {tr ? "Bu fotoğraf HEIC türünde, tarayıcınız açamıyor. Önce " : "This photo is a HEIC file your browser cannot open. First convert it to JPG with "}
          <button
            type="button"
            className="tool-name tool-name--link"
            onClick={() => {
              setPhotoHandoff("resim-donusturucu", [heicFile]);
              window.dispatchEvent(new CustomEvent(OPEN_PHOTO_TOOL_EVENT, { detail: { slug: "resim-donusturucu", count: 1 } }));
            }}
          >
            {tr ? "Resim Dönüştürücü" : "Image Converter"}
          </button>
          {tr ? " ile JPG yapın. Fotoğrafınız yeniden yüklemeden oraya gider." : ". Your photo goes there without uploading again."}
        </p>
      )}
      {error && <p className="field--full ph-alert ph-alert--error" role="alert">{error}</p>}

      <button type="button" className="primary-action" data-busy={busy ? "true" : undefined} onClick={() => void run()} disabled={busy || !ready || (wm && !wmText.trim())}>
        {busy ? <span className="inline-flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />{tr ? "Hazırlanıyor…" : "Preparing…"}</span> : tr ? "PDF Oluştur" : "Create PDF"}
      </button>
      {crop && <IdCropDialog key={crop.i} file={crop.file} aspect={aspect} tr={tr} onCancel={() => { secondPage.current = null; setCrop(null); }} onDone={applyCrop} onUnreadable={unreadable} />}
      <p className="field--full text-center text-[12px] text-slate-400">
        {tr ? "Fotoğraflarınız tarayıcınızda işlenir — sunucumuza yüklenmez." : "Your photos are processed in your browser — never uploaded."}
      </p>
    </div>
  );
}
