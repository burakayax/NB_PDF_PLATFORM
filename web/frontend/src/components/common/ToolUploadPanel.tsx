import { touchifyDropText } from "../../lib/touchCopy";
import { useId, useRef, useState } from "react";
import { Lock, Loader2, ShieldCheck, Trash2, UploadCloud, Zap, type LucideIcon } from "lucide-react";
import type { Language } from "../../i18n/landing";
import { TOOLS, TOOL_HUE, HUES } from "../../lib/toolCatalog";
import { isOnDeviceTool } from "../../lib/onDeviceTools";
import { toolAccessBadge } from "../../lib/toolAccess";
import { FREE_FILE_LIMIT_MB, uploadAreaHint, useFileLimitIsGuest, useFileLimitMB } from "../../lib/uploadLimits";
import { getToolBenefits } from "./toolBenefits";
import { TotalSizeWarning } from "./TotalSizeWarning";
import { useToolPageContext } from "./toolPageContext";

/**
 * ARAÇLARIN ORTAK YÜKLEME EKRANI.
 *
 * Her araç kendi yükleme alanını ayrı çiziyordu: sekiz ücretsiz araçta geniş,
 * renkli, rozetli bir alan vardı; geri kalan otuzdan fazla araçta ise küçük bir
 * "Dosya Seç" kutusu. Aynı siteyi gezen kullanıcı araç değiştirdikçe başka bir
 * ürün kullanıyormuş gibi hissediyordu. Artık hepsi bu panelden geçer.
 *
 * Panel üç parçadan oluşur, üçü de isteğe bağlıdır:
 *   1. Başlık şeridi — aracın adı, tek cümlelik işi ve nerede çalıştığı
 *   2. Bırakma alanı — büyük, renkli; dosya seçilince şeride küçülür
 *   3. Üç fayda kutusu — aracın ne kazandırdığı (yalnızca dosya yokken)
 *
 * ⚠ GİZLİLİK İDDİASI: rozet ve çipler `lib/onDeviceTools.ts` listesine bakar.
 * Sunucuya iş gönderen araçta "cihazından çıkmaz" YAZMAZ; onun yerine şifreli
 * aktarım ve işlem sonrası silme anlatılır. Listeye yanlış araç eklenirse
 * `__tests__/onDeviceClaims.test.ts` düşer.
 */

type Props = {
  /** Katalogdaki araç kimliği (ör. "merge", "pdf-to-word"). */
  toolId: string;
  /** Bu alan için aracın simgesi yerine başka simge (ör. kimliğin arka yüzü). */
  icon?: LucideIcon;
  language: Language;
  accept: string;
  multiple?: boolean;
  busy?: boolean;
  /** true: işlem sürerken bu alanda "İşleniyor…" yazılmaz (durum başka yerde, ör. ana düğmede, gösteriliyor); tıklama yine kilitli. */
  quietBusy?: boolean;
  disabled?: boolean;
  /** Dosya zaten seçili → alan ince bir "dosya ekle / değiştir" şeridine iner. */
  compact?: boolean;
  /** Üstteki araç adı + açıklama + çalışma yeri rozeti. */
  showHeader?: boolean;
  /** Altındaki üç fayda kutusu (dosya yokken anlamlı). */
  showBenefits?: boolean;
  /** Bırakma alanının başlığı — verilmezse araca göre standart metin. */
  title?: string;
  /** Başlığın altındaki ince satır (ör. kabul edilen biçimler). Boyut sınırını buraya yazma. */
  hint?: string;
  /** Aracın uyguladığı boyut sınırı (MB). Panel bunu ve ücretsizse «ücretsiz»i satıra ekler. */
  limitMB?: number | null;
  /** Sınır MB yerine başka birimle anlatılacaksa (ör. sayfa); verilirse `limitMB` yazısının yerine geçer. */
  limitLabel?: (free: boolean) => string;
  /** Dosya kabul edilmediyse alanın altında sarı uyarı. */
  warning?: string | null;
  /** Kök öğeye eklenecek sınıf — araç formlarının ızgarasında tam satır kaplaması için. */
  className?: string;
  onFiles: (files: File[]) => void;
};

/** Katalogda karşılığı olmayan araçlar için nötr görünüm. */
const FALLBACK_HUE = "violet" as const;

export function toolVisual(toolId: string): { Icon: LucideIcon; tile: string; icon: string } {
  const tool = TOOLS.find((t) => t.id === toolId);
  const hue = HUES[TOOL_HUE[toolId] ?? FALLBACK_HUE];
  return { Icon: tool?.Icon ?? UploadCloud, tile: hue.tile, icon: hue.icon };
}

export function ToolUploadPanel({
  toolId,
  icon: ownIcon,
  language,
  accept,
  multiple,
  busy,
  quietBusy,
  disabled,
  compact,
  showHeader = true,
  showBenefits = true,
  title,
  hint,
  limitMB = null,
  limitLabel,
  warning,
  className,
  onFiles,
}: Props) {
  const tr = language === "tr";
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const tool = TOOLS.find((t) => t.id === toolId);
  const copy = tool ? (tr ? tool.tr : tool.en) : null;
  const { Icon: toolIcon, tile, icon } = toolVisual(toolId);
  const Icon = ownIcon ?? toolIcon;
  const onDevice = isOnDeviceTool(toolId);
  const benefits = getToolBenefits(toolId);
  // «Ücretsiz» yalnız ücretsiz araçta ve misafir/ücretsiz üye düzeyinde yazılır.
  const userLimitMB = useFileLimitMB();
  const isGuestLimit = useFileLimitIsGuest();
  const tone = tool ? toolAccessBadge(tool, true).tone : null;
  const isFree = (isGuestLimit || userLimitMB <= FREE_FILE_LIMIT_MB) && (tone === "guest" || tone === "account");
  const limitText = limitLabel ? limitLabel(isFree) : uploadAreaHint(limitMB, Boolean(multiple), isFree, tr ? "tr" : "en");
  // Araç zaten kendini anlatan bir sayfanın içindeyse (misafir araç sayfası)
  // başlık şeridi ve fayda kutuları aynı şeyi üçüncü kez söylemiş olur.
  const { describesTool, showBenefitsAnyway } = useToolPageContext();

  const pick = () => {
    if (!busy && !disabled) inputRef.current?.click();
  };

  const take = (list: FileList | null) => {
    const files = Array.from(list ?? []);
    if (!files.length) return;
    onFiles(multiple ? files : files.slice(0, 1));
  };

  const chipColors = [
    { box: "border-sky-400/40 bg-sky-500/15 text-sky-100", icon: "text-sky-300" },
    { box: "border-violet-400/40 bg-violet-500/15 text-violet-100", icon: "text-violet-300" },
    { box: "border-fuchsia-400/40 bg-fuchsia-500/15 text-fuchsia-100", icon: "text-fuchsia-300" },
  ];

  const chips: { Icon: LucideIcon; label: string }[] = onDevice
    ? [
        { Icon: Zap, label: tr ? "Saniyeler içinde" : "In seconds" },
        { Icon: Lock, label: tr ? "Cihazında, gizli" : "On-device, private" },
        { Icon: ShieldCheck, label: tr ? "Sunucuya yüklenmez" : "Never uploaded" },
      ]
    : [
        { Icon: Zap, label: tr ? "Saniyeler içinde" : "In seconds" },
        { Icon: Lock, label: tr ? "Şifreli aktarım" : "Encrypted transfer" },
        { Icon: Trash2, label: tr ? "İşlem sonrası silinir" : "Deleted after processing" },
      ];

  return (
    <div className={`w-full ${className ?? ""}`}>
      <div
        role="button"
        tabIndex={0}
        aria-disabled={disabled || (busy && quietBusy)}
        onDragOver={(e) => {
          if (disabled) return;
          e.preventDefault();
          if (!dragOver) setDragOver(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget.contains(e.relatedTarget as Node)) return;
          setDragOver(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          if (disabled) return;
          take(e.dataTransfer.files);
        }}
        onClick={pick}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            pick();
          }
        }}
        data-over={dragOver}
        className={`nb-dropzone group relative cursor-pointer overflow-hidden rounded-3xl text-center ${
          compact ? "p-5" : "nb-dropzone--orbit px-5 py-8 sm:p-12"
        } ${disabled || (busy && quietBusy) ? "pointer-events-none opacity-50" : ""}`}
      >
        {!compact && <OrbitBorder />}
        <div className={`pointer-events-none absolute -top-16 left-1/2 h-40 w-40 -translate-x-1/2 rounded-full opacity-40 blur-3xl ${tile}`} />

        <input
          ref={inputRef}
          type="file"
          accept={accept}
          multiple={multiple}
          disabled={disabled}
          className="hidden"
          onChange={(e) => {
            take(e.target.files);
            e.target.value = "";
          }}
        />

        {compact ? (
          <div className="relative flex items-center justify-center gap-2.5 text-slate-300">
            <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ring-1 ${tile} ${icon}`}>
              {busy && !quietBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Icon className="h-4 w-4" />}
            </span>
            <span className="text-[13px] font-semibold text-white">
              {busy && !quietBusy
                ? tr ? "İşleniyor…" : "Processing…"
                : multiple
                  ? tr ? "+ Dosya ekle" : "+ Add file"
                  : tr ? "Dosya değiştir" : "Replace file"}
            </span>
          </div>
        ) : (
          <>
            <div className={`nb-dropzone__icon relative mx-auto flex h-16 w-16 items-center justify-center rounded-3xl sm:h-20 sm:w-20 ring-1 transition group-hover:scale-105 ${tile} ${icon}`}>
              {busy && !quietBusy ? <Loader2 className="h-9 w-9 animate-spin" /> : <Icon className="h-10 w-10" strokeWidth={2.25} />}
            </div>
            <p className="nb-dropzone__title relative mt-4 text-lg sm:mt-5 sm:text-xl">
              {busy && !quietBusy
                ? tr ? "İşleniyor…" : "Processing…"
                : touchifyDropText(title ??
                  (multiple
                    ? tr ? "Dosyaları buraya sürükle" : "Drag your files here"
                    : tr ? "Dosyayı buraya sürükle" : "Drag your file here"))}
            </p>
            <p className="nb-dropzone__hint relative mt-1.5 text-sm">
              {[hint ?? (tr ? "ya da tıklayıp seç" : "or click to choose"), limitText].filter(Boolean).join(" · ")}
            </p>
            <div className="relative mt-6 hidden flex-wrap items-center justify-center gap-2 text-[12px] font-semibold sm:flex">
              {chips.map((c, i) => {
                const ChipIcon = c.Icon;
                return (
                  <span
                    key={c.label}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 ${chipColors[i % chipColors.length].box}`}
                  >
                    <ChipIcon className={`h-3 w-3 ${chipColors[i % chipColors.length].icon}`} />
                    {c.label}
                  </span>
                );
              })}
            </div>
          </>
        )}
      </div>

      <TotalSizeWarning message={warning ?? null} className="mt-3" />

      {showBenefits && !compact && (!describesTool || showBenefitsAnyway) && (
        <div className="mt-4 grid grid-cols-3 gap-2 sm:gap-3">
          {benefits.map((b) => {
            const BIcon = b.icon;
            return (
              <div
                key={b.en}
                className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-2.5 transition sm:p-4 hover:border-white/15 hover:bg-white/[0.03]"
              >
                <span className={`flex h-9 w-9 items-center justify-center rounded-xl ring-1 ${tile} ${icon}`}>
                  <BIcon className="h-4 w-4" />
                </span>
                <p className="mt-2 text-[12px] font-bold leading-tight text-white sm:mt-2.5 sm:text-[13px]">{tr ? b.tr : b.en}</p>
                <p className="mt-1 hidden text-[12px] leading-relaxed text-slate-400 sm:block">{tr ? b.trDesc : b.enDesc}</p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Büyük yükleme alanının kesik çizgili çerçevesi: gri kesik çizgilerin üstünden SAAT YÖNÜNDE
 * ilerleyen parlak bir dilim geçer (eski "kalp atışı" halkasının yerine).
 * Kesik çizgiyi CSS kenarlığı değil bu SVG çizer (kenarlık şeffaf), böylece çizgi ve ışık hizalı kalır.
 * Geri almak: ToolUploadPanel'de "nb-dropzone--orbit" → "nb-heartbeat" yap ve <OrbitBorder /> satırını sil.
 */
function OrbitBorder() {
  const maskId = useId().replace(/:/g, "");
  return (
    <svg className="nb-orbit" aria-hidden focusable="false">
      <defs>
        <mask id={maskId}>
          <rect className="nb-orbit-rect nb-orbit-dashes" stroke="#fff" />
        </mask>
      </defs>
      <rect className="nb-orbit-rect nb-orbit-dashes nb-orbit-base" />
      <g mask={`url(#${maskId})`}>
        <rect className="nb-orbit-rect nb-orbit-glow" pathLength={100} />
      </g>
    </svg>
  );
}
