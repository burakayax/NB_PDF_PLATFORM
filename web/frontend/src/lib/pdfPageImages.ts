/** Taranmış PDF'in ilk sayfalarını cihazda JPEG'e çevirir (kırpma penceresine fotoğraf gibi verilir). */

export function isPdfFile(file: { name: string; type: string }): boolean {
  return file.type === "application/pdf" || /\.pdf$/i.test(file.name);
}

/** Uzun kenar (piksel): A4 taramada yaklaşık 300 DPI. */
const LONG_SIDE = 3508;

export async function pdfPagesToImages(file: File, max: number): Promise<File[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/build/pdf.worker.mjs?url")).default;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false });
  try {
    const doc = await task.promise;
    const out: File[] = [];
    for (let n = 1; n <= Math.min(max, doc.numPages); n++) {
      const page = await doc.getPage(n);
      const size = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: LONG_SIDE / Math.max(size.width, size.height) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvasContext: canvas.getContext("2d")!, viewport }).promise;
      const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("pdf"))), "image/jpeg", 0.95));
      out.push(new File([blob], file.name.replace(/\.pdf$/i, "") + `-sayfa${n}.jpg`, { type: "image/jpeg" }));
    }
    return out;
  } finally {
    void task.destroy();
  }
}
