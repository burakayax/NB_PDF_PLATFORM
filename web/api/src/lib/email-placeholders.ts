import { HttpError } from "./http-error.js";

/**
 * Doldurulmamış yer tutucu denetimi: büyük harfli köşeli parantez ([KUPON KODU], [SON TARİH]).
 * Panel şablonları bu yerleri yöneticinin gerçek değerle doldurması için bırakır; kalan bir yer
 * tutucu müşteriye giderse hem yanlış bilgi hem marka zararı olur, bu yüzden gönderim reddedilir.
 */
export function findUnfilledPlaceholders(...texts: string[]): string[] {
  const found = new Set<string>();
  for (const t of texts) for (const m of t.matchAll(/\[[A-ZÇĞİÖŞÜ][A-ZÇĞİÖŞÜ0-9 _-]{2,}\]/g)) found.add(m[0]);
  return [...found];
}

export function assertNoUnfilledPlaceholders(...texts: string[]): void {
  const left = findUnfilledPlaceholders(...texts);
  if (left.length > 0) {
    throw new HttpError(400, `Doldurulmamış yer var: ${left.join(", ")}. Gerçek değerlerle değiştirip yeniden deneyin.`);
  }
}
