import { describe, expect, it } from "vitest";
import { canRememberReload, installSafeStorage } from "../lib/safeStorage";

function blockedWindow(): Window {
  const w = {} as Window;
  for (const name of ["localStorage", "sessionStorage"]) {
    Object.defineProperty(w, name, {
      configurable: true,
      get() {
        throw new Error("SecurityError");
      },
    });
  }
  return w;
}

describe("safeStorage", () => {
  it("depolama engelliyken bellek içi kopya koyar", () => {
    const w = blockedWindow();
    expect(canRememberReload(w)).toBe(false);
    installSafeStorage(w);
    expect(canRememberReload(w)).toBe(false); // yenilemede silinir: otomatik yenileme yapılmasın
    expect(w.localStorage.getItem("yok")).toBeNull();
    w.localStorage.setItem("a", "1");
    w.sessionStorage.setItem("b", "2");
    expect(w.localStorage.getItem("a")).toBe("1");
    expect(w.localStorage.length).toBe(1);
    expect(w.localStorage.key(0)).toBe("a");
    w.localStorage.removeItem("a");
    expect(w.localStorage.getItem("a")).toBeNull();
    expect(w.sessionStorage.getItem("b")).toBe("2");
  });

  it("çalışan depolamaya dokunmaz", () => {
    const store = { getItem: () => "x" } as unknown as Storage;
    const w = { localStorage: store, sessionStorage: store } as unknown as Window;
    installSafeStorage(w);
    expect(w.localStorage).toBe(store);
    expect(canRememberReload(w)).toBe(true);
  });
});
