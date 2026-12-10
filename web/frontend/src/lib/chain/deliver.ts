/**
 * Taşınan dosyayı hedef aracın KENDİ dosya seçme alanına bırakır. Böylece her araç dosyayı kullanıcı
 * elle seçmiş gibi alır: tür, boyut, plan ve hak denetimlerinin hiçbiri atlanmaz.
 *
 * Hedefte alan henüz yoksa (araç yükleniyor, ya da misafir önce üye oluyor) dosya bellekte bekler.
 */
import { slugFromPath } from "./navigate";
import { markDelivered, markWaiting } from "./store";

const WAIT_MS = 10 * 60 * 1000;
const SETTLE_MS = 500;
let timer = 0;

export function cancelDelivery(): void {
  window.clearInterval(timer);
  timer = 0;
  markWaiting(null);
}

export const deliveryPending = () => timer !== 0;

function acceptsFile(accept: string, file: File): boolean {
  const list = accept.toLowerCase().split(",").map((s) => s.trim()).filter(Boolean);
  if (!list.length || list.includes("*/*") || list.includes("*")) return true;
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();
  return list.some((a) => (a.startsWith(".") ? name.endsWith(a) : a.endsWith("/*") ? type.startsWith(a.slice(0, -1)) : type === a));
}

function visible(el: Element): boolean {
  // Alanın kendisi her araçta gizlidir; kapsayıcıları görünür olmalı.
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (window.getComputedStyle(p).display === "none") return false;
  }
  return true;
}

export function findToolInput(files: File[], root: ParentNode = document): HTMLInputElement | null {
  const inputs = [...root.querySelectorAll<HTMLInputElement>('input[type="file"]')].filter(
    (i) => !i.disabled && !i.hasAttribute("capture") && acceptsFile(i.accept, files[0]!) && visible(i),
  );
  return (files.length > 1 ? inputs.find((i) => i.multiple) : undefined) ?? inputs[0] ?? null;
}

export function putFiles(input: HTMLInputElement, files: File[]): number {
  const dt = new DataTransfer();
  const take = input.multiple ? files.filter((f) => acceptsFile(input.accept, f)) : files.slice(0, 1);
  take.forEach((f) => dt.items.add(f));
  input.files = dt.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
  return take.length;
}

export function deliverWhenReady(slug: string, files: File[]): void {
  cancelDelivery();
  const started = Date.now();
  let seen: HTMLInputElement | null = null;
  let seenAt = 0;
  let arrivedAt = 0;
  let opened = false;
  timer = window.setInterval(() => {
    if (Date.now() - started > WAIT_MS) return cancelDelivery();
    const here = slugFromPath();
    if (here !== slug) {
      // Giriş/kayıt ekranında beklenir; başka araca geçildiyse vazgeçilir.
      if (arrivedAt && here) cancelDelivery();
      return;
    }
    arrivedAt ||= Date.now();
    const input = findToolInput(files);
    if (!input) {
      // Dosya alanı bir düğmeyle açılan araçlar (belge tarayıcı) bir kez açılır.
      const opener = opened ? null : document.querySelector<HTMLElement>(`[data-chain-open="${slug}"]`);
      if (opener) {
        opened = true;
        opener.click();
      } else if (Date.now() - arrivedAt > 2500) {
        // Araç önce bir seçim istiyor: kullanıcıya dosyanın beklediği söylenir.
        markWaiting(files[0]!.name);
      }
    }
    if (input !== seen) {
      seen = input;
      seenAt = Date.now();
      return;
    }
    // Araç açılırken kendi sıfırlamalarını yapar; alan bir süre yerinde kalınca bırakılır.
    if (!input || Date.now() - seenAt < SETTLE_MS) return;
    cancelDelivery();
    const n = putFiles(input, files);
    if (n) markDelivered(n, files[0]!.name);
  }, 150);
}
