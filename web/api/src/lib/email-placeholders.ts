import { HttpError } from "./http-error.js";

/**
 * Doldurulmamış yer tutucu denetimi: büyük harfli köşeli parantez ([KUPON KODU], [SON TARİH]).
 * Panel şablonları bu yerleri yöneticinin gerçek değerle doldurması için bırakır; kalan bir yer
 * tutucu müşteriye giderse hem yanlış bilgi hem marka zararı olur, bu yüzden gönderim reddedilir.
 */
/**
 * Araç kartı simgesi: satır başında, hemen ardından **Başlık** gelen kısa köşeli parantez
 * ("[PDF] **PDF Birleştir** — ..."). Bu bir yer tutucu DEĞİL, e-posta tasarımının rozetidir;
 * yeni bir simge eklenince bu kural değişmeden çalışır. Yöneticinin dolduracağı yer tutucular
 * ([KUPON KODU], [SON TARİH]) ise satır başında "**" ile devam etmez.
 */
const TILE_BADGE_RE = /^[ \t]*\[[^\]\n]{1,5}\](?=[ \t]*\*\*)/gm;

export function findUnfilledPlaceholders(...texts: string[]): string[] {
  const found = new Set<string>();
  for (const raw of texts) {
    const t = (raw ?? "").replace(TILE_BADGE_RE, "");
    for (const m of t.matchAll(/\[[A-ZÇĞİÖŞÜ][A-ZÇĞİÖŞÜ0-9 _-]{2,}\]/g)) found.add(m[0]);
  }
  return [...found];
}

export function assertNoUnfilledPlaceholders(...texts: string[]): void {
  const left = findUnfilledPlaceholders(...texts);
  if (left.length > 0) {
    throw new HttpError(400, `Doldurulmamış yer var: ${left.join(", ")}. Gerçek değerlerle değiştirip yeniden deneyin.`);
  }
}
