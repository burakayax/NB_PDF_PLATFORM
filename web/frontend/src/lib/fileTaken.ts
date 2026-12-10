/** Kullanıcı sonuç dosyasını aldı (indirdi ya da paylaştı). Üyelik daveti yalnız bundan sonra çıkar. */
export const FILE_TAKEN_EVENT = "nb:file-downloaded";

export function notifyFileTaken(): void {
  window.dispatchEvent(new Event(FILE_TAKEN_EVENT));
}
