/**
 * Tarayıcıda "tüm çerezleri engelle" açıkken `window.localStorage` okumak bile hata fırlatır ve sitenin
 * tamamı "Beklenmedik bir hata oluştu" ekranına düşer. Depolama kapalıysa sekme açık kaldığı sürece
 * çalışan bellek içi bir kopya konur: tercihler kalıcı olmaz ama site ve araçlar çalışır.
 *
 * Uygulamanın İLK import'u olmalı: bazı modüller yüklenirken depolamayı okur.
 */
class MemoryStorage implements Storage {
  private readonly items = new Map<string, string>();
  get length(): number {
    return this.items.size;
  }
  clear(): void {
    this.items.clear();
  }
  getItem(key: string): string | null {
    return this.items.get(String(key)) ?? null;
  }
  key(index: number): string | null {
    return [...this.items.keys()][index] ?? null;
  }
  removeItem(key: string): void {
    this.items.delete(String(key));
  }
  setItem(key: string, value: string): void {
    this.items.set(String(key), String(value));
  }
}

/** Depolama kapalıysa "az önce yeniledim" bilgisi yenilemede silinir; otomatik yenileme sonsuz döngüye girer. */
export function canRememberReload(target: Window = window): boolean {
  try {
    return !(target.sessionStorage instanceof MemoryStorage);
  } catch {
    return false;
  }
}

export function installSafeStorage(target: Window = window): void {
  for (const name of ["localStorage", "sessionStorage"] as const) {
    let usable = false;
    try {
      usable = Boolean(target[name]);
    } catch {
      /* erişim engelli */
    }
    if (usable) continue;
    try {
      Object.defineProperty(target, name, { value: new MemoryStorage(), configurable: true });
    } catch {
      /* tarayıcı izin vermiyorsa eski davranış */
    }
  }
}

if (typeof window !== "undefined") installSafeStorage();
