import { describe, it, expect, vi } from "vitest";
import { gizliAdresleriTemizle, gizliParametreleriAyikla } from "../lib/gizliAdres";

/**
 * Canlı testte görüldü: Google ile giriş sonrası kullanıcı
 * `/login-success?token=<erişim anahtarı>` adresine düşüyor ve sayfa görüntüleme
 * olayı adresi sorgu kısmıyla birlikte Google Analytics'e gönderiyordu — yani
 * geçerli bir oturum anahtarı üçüncü tarafa gidiyordu.
 */
describe("ölçüm adresinden gizli parametreleri ayıklama", () => {
  it("giriş anahtarını ölçüme göndermez", () => {
    const yol = gizliParametreleriAyikla("/login-success?token=eyJhbGciOiJIUzI1NiJ9.abc.def");
    expect(yol).not.toContain("eyJhbGciOiJIUzI1NiJ9");
    expect(yol).toContain("/login-success");
    expect(yol).toContain("token=gizlendi");
  });

  it("oturum ve doğrulama kodlarını da gizler", () => {
    const yol = gizliParametreleriAyikla("/fake-payment/success?sessionId=abc123&code=xyz789");
    expect(yol).not.toContain("abc123");
    expect(yol).not.toContain("xyz789");
  });

  it("zararsız parametrelere dokunmaz (ölçüm değeri kaybolmasın)", () => {
    const yol = gizliParametreleriAyikla("/tools/merge-pdf?utm_source=google&tour=1");
    expect(yol).toBe("/tools/merge-pdf?utm_source=google&tour=1");
  });

  it("sorgusuz adresi olduğu gibi bırakır", () => {
    expect(gizliParametreleriAyikla("/tools/split-pdf")).toBe("/tools/split-pdf");
  });
});

describe("ilk giriş adresi ve hata raporu", () => {
  it("Google Analytics'in ilk kaydına giriş anahtarı gitmez", async () => {
    vi.resetModules();
    vi.stubEnv("VITE_GA_MEASUREMENT_ID", "G-TEST12345");
    window.history.replaceState({}, "", "/login-success?token=GIZLIANAHTAR&utm_source=google");
    const { initializeGA } = await import("../lib/analytics");
    initializeGA();
    const kayit = JSON.stringify(window.dataLayer.map((a) => Array.from(a as ArrayLike<unknown>)));
    expect(kayit).toContain("/login-success");
    expect(kayit).toContain("utm_source=google");
    expect(kayit).not.toContain("GIZLIANAHTAR");
    vi.unstubAllEnvs();
  });

  it("yönetici girişinin ara anahtarını gizler", () => {
    expect(gizliParametreleriAyikla("/login-success?pending=ARA&cd=60")).not.toContain("ARA");
  });

  it("hata raporundaki adreslerden anahtarı siler, diğer yazılara dokunmaz", () => {
    const t = gizliAdresleriTemizle({ url: "https://x.co/a?token=SIR", headers: { Referer: "/b?code=SIR" }, not: "neden? token=yazı", n: 3 });
    expect(JSON.stringify(t)).not.toContain("SIR");
    expect(t).toMatchObject({ not: "neden? token=yazı", n: 3 });
  });
});
