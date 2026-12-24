/**
 * TARANMIŞ SAYFA TESPİTİ — Hassas Veri Gizle taranmış belge kabul etmez: sayfa bir fotoğraftır,
 * silinecek metin yoktur. Kontrol dosya seçilir seçilmez cihazda yapılır (hiçbir hak düşmeden).
 * Sunucudaki karşılığı: web/backend/app/core/redact_safety.py (aynı eşikler).
 */
import * as pdfjsLib from "pdfjs-dist";
import pdfjsWorker from "pdfjs-dist/build/pdf.worker.mjs?url";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

export const MIN_PAGE_TEXT_CHARS = 30;
export const MIN_IMAGE_SHARE = 0.5;

type Matrix = [number, number, number, number, number, number];
export type OpList = { fnArray: number[]; argsArray: unknown[] };
export type OpCodes = Record<
  "save" | "restore" | "transform" | "paintFormXObjectBegin" | "paintFormXObjectEnd" | "paintImageXObject" | "paintInlineImageXObject" | "paintImageMaskXObject",
  number
>;

const mul = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];

/** Çizim komutlarından görüntülerin kapladığı alan (nokta²). Görüntü, geçerli matrisin birim karesine basılır. */
export function paintedImageArea(list: OpList, ops: OpCodes): number {
  let m: Matrix = [1, 0, 0, 1, 0, 0];
  const stack: Matrix[] = [];
  let area = 0;
  list.fnArray.forEach((fn, i) => {
    const args = list.argsArray[i] as unknown[] | null;
    if (fn === ops.save) stack.push(m);
    else if (fn === ops.restore) m = stack.pop() ?? m;
    else if (fn === ops.transform && args) m = mul(m, args as unknown as Matrix);
    else if (fn === ops.paintFormXObjectBegin) {
      stack.push(m);
      const form = args?.[0] as ArrayLike<number> | null | undefined;
      if (form && form.length === 6) m = mul(m, Array.from(form) as Matrix);
    } else if (fn === ops.paintFormXObjectEnd) m = stack.pop() ?? m;
    else if (fn === ops.paintImageXObject || fn === ops.paintInlineImageXObject || fn === ops.paintImageMaskXObject) {
      area += Math.abs(m[0] * m[3] - m[1] * m[2]);
    }
  });
  return area;
}

export function isScannedPage(textChars: number, imageShare: number): boolean {
  return textChars < MIN_PAGE_TEXT_CHARS && imageShare >= MIN_IMAGE_SHARE;
}

/** Taranmış sayfaların numaraları (1'den başlar). */
export async function findScannedPages(file: File): Promise<number[]> {
  const task = pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false });
  const doc = await task.promise;
  const found: number[] = [];
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      const chars = content.items.reduce((sum, it) => sum + (("str" in it ? it.str : "").replace(/\s+/g, "").length), 0);
      if (chars >= MIN_PAGE_TEXT_CHARS) continue;
      const view = page.getViewport({ scale: 1 });
      const area = paintedImageArea((await page.getOperatorList()) as OpList, pdfjsLib.OPS as unknown as OpCodes);
      if (isScannedPage(chars, Math.min(1, area / (view.width * view.height)))) found.push(n);
    }
  } finally {
    await doc.destroy();
  }
  return found;
}

export function scannedRejectMessage(pages: number[], language: "tr" | "en"): string {
  const list = pages.slice(0, 10).join(", ") + (pages.length > 10 ? "…" : "");
  return language === "tr"
    ? `Bu PDF'i kabul edemiyoruz: ${list}. sayfa taranmış, yani sayfanın fotoğrafı. Fotoğraftaki yazıları güvenli biçimde silemiyoruz; bilgileriniz gizlenmeden kalabilirdi. Yazıları fareyle seçilebilen bir PDF yükleyin. Sizden herhangi bir ücret ya da hak düşülmedi.`
    : `We can't accept this PDF: page ${list} is scanned, meaning it is a photo of the page. We can't safely delete text inside a photo, so your information could stay visible. Please upload a PDF whose text you can select with the mouse. Nothing was charged and no allowance was used.`;
}

// ── Gizlemenin sınırları: yüklemede kullanıcıya söylenecekler ───────────────

export type RedactExtras = {
  /** Sayfalarda resim var: içlerindeki yazı gizlenemez. */
  hasImages: boolean;
  /** Belgeye eklenmiş dosya var: çıktıdan tamamen çıkarılır. */
  hasAttachments: boolean;
  /** Doldurulabilir alan ya da not var: alanlar sayfaya sabitlenir, notlar kaldırılır. */
  hasFormsOrNotes: boolean;
  /** Sayfada görünen ama sayfa metnine girmeyen yazılar (form değerleri, serbest metin notları). */
  fieldText: string;
};

type Annotation = { subtype?: string; fieldValue?: unknown; contentsObj?: { str?: string } };

/** Form alanlarında ve serbest metin notlarında GÖRÜNEN yazılar; bunlar da tespit listesine girmeli. */
export function annotationText(list: Annotation[]): string[] {
  const out: string[] = [];
  for (const a of list) {
    if (a.subtype === "Widget") {
      for (const v of Array.isArray(a.fieldValue) ? a.fieldValue : [a.fieldValue]) {
        if (typeof v === "string" && v.trim() && v !== "Off") out.push(v);
      }
    } else if (a.subtype === "FreeText" && a.contentsObj?.str?.trim()) out.push(a.contentsObj.str);
  }
  return out;
}

export async function inspectRedactExtras(file: File): Promise<RedactExtras> {
  const doc = await pdfjsLib.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false }).promise;
  const ops = pdfjsLib.OPS as unknown as OpCodes;
  const imageOps = new Set([ops.paintImageXObject, ops.paintInlineImageXObject, ops.paintImageMaskXObject]);
  const extras: RedactExtras = { hasImages: false, hasAttachments: false, hasFormsOrNotes: false, fieldText: "" };
  const texts: string[] = [];
  try {
    const attachments = (await doc.getAttachments()) as object | null;
    extras.hasAttachments = !!attachments && Object.keys(attachments).length > 0;
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const annots = (await page.getAnnotations()) as Annotation[];
      if (annots.some((a) => a.subtype !== "Link")) extras.hasFormsOrNotes = true;
      if (annots.some((a) => a.subtype === "FileAttachment")) extras.hasAttachments = true;
      texts.push(...annotationText(annots));
      if (!extras.hasImages) {
        extras.hasImages = (await page.getOperatorList()).fnArray.some((fn) => imageOps.has(fn));
      }
    }
  } finally {
    await doc.destroy();
  }
  extras.fieldText = texts.join("\n");
  return extras;
}

export function redactLimitWarnings(x: Pick<RedactExtras, "hasImages" | "hasAttachments" | "hasFormsOrNotes">, language: "tr" | "en"): string[] {
  const tr = language === "tr";
  const out: string[] = [];
  if (x.hasImages)
    out.push(
      tr
        ? "Küçük bir hatırlatma: belgenizde resim var. Resimlerin üzerindeki bilgileri (örneğin kimlik fotoğrafı, imza ya da ekran görüntüsü) gizleyemiyoruz. Dosyayı paylaşmadan önce bir kez göz atmanızı öneririz."
        : "A quick note: your document contains images. We can't hide information shown on images (such as an ID photo, a signature or a screenshot). Please take a quick look before sharing the file.",
    );
  if (x.hasAttachments)
    out.push(
      tr
        ? "Bu belgeye eklenmiş dosya var. İçindekileri gizleyemediğimiz için ekli dosyalar çıktıdan tamamen çıkarılır."
        : "This document has attached files. We can't redact inside them, so attachments are removed from the output.",
    );
  if (x.hasFormsOrNotes)
    out.push(
      tr
        ? "Çıktıda form alanları sayfaya sabitlenir (artık değiştirilemez) ve yorum notları kaldırılır."
        : "In the output, form fields are fixed onto the page (no longer editable) and comment notes are removed.",
    );
  return out;
}
