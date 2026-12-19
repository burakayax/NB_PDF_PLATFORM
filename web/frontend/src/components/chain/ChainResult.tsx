import { useEffect, useMemo } from "react";
import type { Language } from "../../i18n/landing";
import { addOutput, trackPanel } from "../../lib/chain/store";
import { ChainNext } from "./ChainNext";

/** Ortak sonuç ekranı olmayan araçların sonuç alanına konan "Sıradaki işlem" bölümü. */
export function ChainResult({ blob, filename, source, language }: { blob: Blob; filename: string; source: string; language: Language }) {
  const files = useMemo(() => [new File([blob], filename, { type: blob.type })], [blob, filename]);
  useEffect(() => addOutput(source, files), [files, source]);
  useEffect(() => {
    trackPanel(1);
    return () => trackPanel(-1);
  }, []);
  return <ChainNext files={files} source={source} language={language} closable />;
}
