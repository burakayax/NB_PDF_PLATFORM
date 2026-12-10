/**
 * Tarayıcı çevirisi (Google Translate vb.) metin düğümlerini <font> içine taşır.
 * React eski düğümü yerinde sanıp removeChild/insertBefore çağırınca NotFoundError
 * fırlar ve sayfa hata ekranına düşer (Sentry, 2026-12-10, /tools/image-to-pdf ve /en/fotograf).
 * Çeviriyi kapatmak yerine bu iki işlem, düğüm taşınmışsa sessizce toparlanır.
 */
export function installTranslateGuard(): void {
  if (typeof Node !== "function" || !Node.prototype) return;

  const kaldir = Node.prototype.removeChild;
  Node.prototype.removeChild = function <T extends Node>(this: Node, child: T): T {
    if (child.parentNode !== this) return child;
    return kaldir.call(this, child) as T;
  };

  const ekle = Node.prototype.insertBefore;
  Node.prototype.insertBefore = function <T extends Node>(this: Node, node: T, ref: Node | null): T {
    // Referans düğüm çeviri yüzünden başka yerdeyse sona ekle: içerik kaybolmaz.
    return ekle.call(this, node, ref && ref.parentNode !== this ? null : ref) as T;
  };
}
