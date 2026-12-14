import type { Language } from "../../i18n/landing";

/** Taranmış PDF'ten Excel'e: sütun yapısının korunamayacağını dönüştürmeden önce söyler. */
export function ScannedExcelNote({ language }: { language: Language }) {
  const text =
    language === "tr"
      ? "Bu belge taranmış (görüntü). Yazıları tanıyıp Excel'e satır satır aktarırız; tablo sütunları korunamaz, her satırın metni tek hücrede gelir. Sonucu kontrol etmenizi öneririz."
      : "This document is scanned (image-only). We recognize the text and place it in Excel line by line; table columns cannot be preserved and each line comes in a single cell. Please review the result.";
  return (
    <div role="note" className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs leading-relaxed text-amber-200">
      {text}
    </div>
  );
}
