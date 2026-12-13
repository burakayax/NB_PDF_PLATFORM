import type { Language } from "../../i18n/landing";
import { UdfToPdfTool } from "./UdfToPdfTool";
import { UdfConvertTool, type UdfMode } from "./UdfConvertTool";
import { PdfComplianceTool } from "./PdfComplianceTool";
import { PetitionTemplateTool } from "./PetitionTemplateTool";

export type UdfHubMode = "udf-to-pdf" | "e-basvuru-uyumluluk" | "dilekce-sablonlari" | UdfMode;

const TABS: { id: UdfHubMode; tr: string; en: string }[] = [
  { id: "udf-to-pdf", tr: "UDF'den PDF'e", en: "UDF to PDF" },
  { id: "pdf-to-udf", tr: "PDF'ten UDF'ye", en: "PDF to UDF" },
  { id: "word-to-udf", tr: "Word'den UDF'ye", en: "Word to UDF" },
  { id: "udf-to-word", tr: "UDF'den Word'e", en: "UDF to Word" },
  { id: "udf-viewer", tr: "UDF Görüntüleyici", en: "UDF Viewer" },
  { id: "image-to-udf", tr: "Görsel ve TIFF'ten UDF'ye", en: "Image and TIFF to UDF" },
  { id: "e-basvuru-uyumluluk", tr: "E-başvuru Uyumluluk Kontrolü", en: "Filing Compliance Check" },
  { id: "dilekce-sablonlari", tr: "Dilekçe Şablonları", en: "Petition Templates" },
];

/** Tek bir araç sayfası için doğru bileşeni verir (SEO sayfaları + panel ortak kullanır). */
export function UdfModeTool({ language, mode }: { language: Language; mode: UdfHubMode }) {
  if (mode === "e-basvuru-uyumluluk") return <PdfComplianceTool language={language} />;
  if (mode === "dilekce-sablonlari") return <PetitionTemplateTool language={language} />;
  return mode === "udf-to-pdf" ? (
    <UdfToPdfTool language={language} />
  ) : (
    <UdfConvertTool key={mode} language={language} mode={mode} />
  );
}

/** Panel içi: tüm UDF / UYAP araçları tek yerde, üstte sekmelerle. Açık sekme üst bileşende tutulur:
 *  kenar çubuğu, arama ve geri tuşu da sekmeyi değiştirebilsin. */
export function UdfHub({ language, mode, onMode }: { language: Language; mode: UdfHubMode; onMode: (m: UdfHubMode) => void }) {
  const tr = language === "tr";
  return (
    <div>
      <div role="tablist" className="nbs-tabs mb-4 flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={mode === t.id}
            type="button"
            onClick={() => onMode(t.id)}
            className={`rounded-full border px-3 py-1.5 text-[12.5px] font-semibold transition ${
              mode === t.id
                ? "border-amber-400/50 bg-amber-400/10 text-amber-200"
                : "border-white/10 text-slate-300 hover:bg-white/5"
            }`}
          >
            {tr ? t.tr : t.en}
          </button>
        ))}
      </div>
      <UdfModeTool language={language} mode={mode} />
    </div>
  );
}
