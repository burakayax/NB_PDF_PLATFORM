import { useState } from "react";
import { FileImage } from "lucide-react";
import type { Language } from "../../../i18n/landing";
import { baseName } from "../../../lib/imageEdit";
import { convertToTarget, type ConvertTargetId } from "../../../lib/imageFormats";
import { PhotoToolShell } from "./PhotoToolShell";
import { Chips } from "./fields";

/**
 * UZANTI DEĞİŞTİR — görselin türünü değiştirir: JPG, PNG, WebP, AVIF, GIF, BMP, TIFF, ICO.
 * Girdi: bunların hepsi + HEIC (iPhone), SVG. Kalite her zaman en yüksektir (kullanıcıya sorulmaz).
 * Şeffaf yerler JPG ve BMP'de beyaz olur. Birden çok dosya eklenirse hepsi çevrilir, ZIP olarak iner.
 */
export function ImageConvertTool({ language }: { language: Language }) {
  const tr = language === "tr";
  const [target, setTarget] = useState<ConvertTargetId>("jpg");

  return (
    <PhotoToolShell
      toolId="resim-donusturucu"
      language={language}
      multiple
      accept="image/*,.heic,.heif,.tif,.tiff,.svg,.avif,.ico,.bmp,.jfif"
      note={{
        tr: "JPG, PNG, WebP, AVIF, GIF, BMP, TIFF, SVG, ICO, HEIC · birden çok dosya olur",
        en: "JPG, PNG, WebP, AVIF, GIF, BMP, TIFF, SVG, ICO, HEIC · multiple files allowed",
      }}
      runLabel={{ tr: "Dönüştür", en: "Convert" }}
      busyLabel={{ tr: "Dönüştürülüyor…", en: "Converting…" }}
      run={async (file) => {
        const r = await convertToTarget(file!, target, "#ffffff");
        return { blob: r.blob, filename: `${baseName(file!.name)}.${r.ext}`, note: `${r.width} × ${r.height} px` };
      }}
    >
      {() => (
        <Chips icon={FileImage}
          label={tr ? "Hangi dosya türüne çevrilsin?" : "Convert to which file type?"}
          value={target}
          onChange={setTarget}
          options={[
            { id: "jpg" as ConvertTargetId, text: "JPG", hint: tr ? "Her yerde açılır" : "Opens everywhere" },
            { id: "png" as ConvertTargetId, text: "PNG", hint: tr ? "Arkası boş (şeffaf) resimler için" : "For images with a see-through background" },
            { id: "webp" as ConvertTargetId, text: "WebP", hint: tr ? "İnternet sitesi için küçük dosya" : "Small file for websites" },
            { id: "avif" as ConvertTargetId, text: "AVIF", hint: tr ? "Çok küçük dosya; eski cihazlar açamayabilir" : "Very small; old devices may not open it" },
            { id: "gif" as ConvertTargetId, text: "GIF", hint: tr ? "Az renkli basit çizimler için" : "For simple drawings with few colours" },
            { id: "bmp" as ConvertTargetId, text: "BMP", hint: tr ? "Eski programlar ister; dosya büyük olur" : "For old programs; large file" },
            { id: "tiff" as ConvertTargetId, text: "TIFF", hint: tr ? "Matbaa ve arşiv için; dosya büyük olur" : "For printers and archives; large file" },
            { id: "ico" as ConvertTargetId, text: "ICO", hint: tr ? "Program ya da site simgesi yapmak için" : "To make an app or site icon" },
          ]}
          hint={tr ? "Görüntü her zaman en yüksek kalitede kaydedilir. Şeffaf yerler JPG ve BMP'de beyaz olur." : "Images are always saved at the highest quality. Transparent areas turn white in JPG and BMP."}
        />
      )}
    </PhotoToolShell>
  );
}
