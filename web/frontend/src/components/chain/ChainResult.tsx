import { useEffect } from "react";
import type { Language } from "../../i18n/landing";
import { addOutput, trackPanel } from "../../lib/chain/store";
import { ChainNext } from "./ChainNext";

/** Ortak sonuç ekranı olmayan araçların sonuç alanına konan "Sıradaki işlem" bölümü. */
export function ChainResult({ file, source, language }: { file: File; source: string; language: Language }) {
  useEffect(() => addOutput(source, [file]), [file, source]);
  useEffect(() => {
    trackPanel(1);
    return () => trackPanel(-1);
  }, []);
  return <ChainNext files={[file]} source={source} language={language} />;
}
