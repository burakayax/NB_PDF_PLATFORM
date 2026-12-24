/**
 * PDF ön kontrolü KULLANICININ CİHAZINDA: şifreli mi, kaç sayfa.
 *
 * Eskiden her dosya (248 MB'a kadar) yalnızca bunu öğrenmek için sunucuya
 * yükleniyordu; yükleme dakikalar sürüyor, sunucuyu da boşuna meşgul ediyordu.
 * Burada dosya belleğe tümüyle alınmaz: pdf.js dosyayı parça parça (blob adresi
 * üzerinden) okur. Herhangi bir belirsizlikte `null` döner ve çağıran sunucuya
 * düşer. Sunucunun boyut/sayfa/tür denetimi dönüşüm sırasında aynen sürer.
 */

export type LocalInspectResult = {
  encrypted: boolean;
  page_count: number | null;
};

const LOCAL_TIMEOUT_MS = 30_000;

export async function inspectPdfLocally(
  file: File,
  password?: string,
): Promise<LocalInspectResult | null> {
  let url: string | null = null;
  let loadingTask: { destroy: () => Promise<void> } | null = null;
  try {
    const pdfjs = await import("pdfjs-dist");
    const worker = (await import("pdfjs-dist/build/pdf.worker.mjs?url")).default;
    pdfjs.GlobalWorkerOptions.workerSrc = pdfjs.GlobalWorkerOptions.workerSrc || worker;
    url = URL.createObjectURL(file);
    const task = pdfjs.getDocument({
      url,
      password: password?.trim() || undefined,
      disableAutoFetch: true,
      disableStream: false,
      isEvalSupported: false,
    });
    loadingTask = task;
    const doc = await Promise.race([
      task.promise,
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error("local_timeout")), LOCAL_TIMEOUT_MS)),
    ]);
    const pages = doc.numPages;
    await doc.destroy();
    return { encrypted: false, page_count: pages > 0 ? pages : null };
  } catch (e) {
    const name = (e as { name?: string } | null)?.name;
    // Parola gerekli (veya yanlış): sayfa sayısı parolasız bilinemez.
    if (name === "PasswordException") {
      return { encrypted: true, page_count: null };
    }
    return null; // bozuk/okunamadı/zaman aşımı: sunucu karar versin
  } finally {
    try {
      await loadingTask?.destroy();
    } catch {
      /* yoksay */
    }
    if (url) URL.revokeObjectURL(url);
  }
}
