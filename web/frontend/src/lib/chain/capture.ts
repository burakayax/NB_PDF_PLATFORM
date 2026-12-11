/**
 * Ortak sonuç ekranını kullanmayan araçlarda (yorumlama, kesit alma, yapay zekâ araçları, tarayıcı…)
 * çıktı, kullanıcının İNDİRDİĞİ anda zincire girer. İndirilmeyen (önizlenen) hiçbir şey alınmaz.
 */
import { slugFromPath } from "./navigate";
import { cancelDelivery } from "./deliver";
import { addOutput, breakChain } from "./store";

let installed = false;

async function take(anchor: HTMLAnchorElement): Promise<void> {
  if (!anchor.download || !anchor.href.startsWith("blob:") || anchor.dataset.chainSkip !== undefined) return;
  const slug = slugFromPath();
  if (!slug) return;
  try {
    const blob = await (await fetch(anchor.href)).blob();
    addOutput(slug, [new File([blob], anchor.download, { type: blob.type })]);
  } catch {
    /* adres kapatılmışsa zincire eklenmez */
  }
}

export function installChainCapture(): void {
  if (installed) return;
  installed = true;
  // Sayfaya eklenmeden tıklanan bağlantılar belge düzeyine ulaşmaz; click() de dinlenir.
  const original = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function click(this: HTMLAnchorElement) {
    if (!this.isConnected) void take(this);
    original.call(this);
  };
  document.addEventListener(
    "click",
    (e) => {
      const a = (e.target as Element | null)?.closest?.("a[download]");
      if (a) void take(a as HTMLAnchorElement);
    },
    true,
  );
  const manual = (e: Event) => {
    const input = e.target as HTMLInputElement | null;
    const picked = e.type === "drop" ? (e as DragEvent).dataTransfer?.files.length : input?.type === "file";
    if (e.isTrusted && picked) {
      cancelDelivery();
      breakChain(slugFromPath());
    }
  };
  document.addEventListener("change", manual, true);
  document.addEventListener("drop", manual, true);
}
