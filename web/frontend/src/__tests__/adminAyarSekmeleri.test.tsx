/**
 * Yönetim paneli: eski "Gelişmiş" sekmesi bölündü (Duyuru, Haklar ve sınırlar, Açıp kapatmalar, Ayar geçmişi).
 * Kaydedilen değerlerin ve kayıt yerlerinin DEĞİŞMEDİĞİ, hatalı girişin kaydedilemediği ve eski
 * sekme adının yeni yere yönlendiği doğrulanır.
 */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const settings: Record<string, unknown> = {};
const fetchSettings = vi.fn(async () => structuredClone(settings));
const putPatches = vi.fn(async () => undefined);
const fetchMeta = vi.fn();
const fetchRevs = vi.fn(async () => ({ items: [] as unknown[] }));
const rollback = vi.fn(async () => undefined);
const reset = vi.fn(async () => undefined);

vi.mock("../api/admin", () => ({
  fetchAdminSettings: () => fetchSettings(),
  putAdminSettingsPatches: (...a: unknown[]) => (putPatches as (...x: unknown[]) => Promise<void>)(...a),
  fetchAdminControlMeta: () => fetchMeta(),
  fetchAdminRevisions: () => fetchRevs(),
  postAdminRollbackRevision: (...a: unknown[]) => (rollback as (...x: unknown[]) => Promise<void>)(...a),
  postAdminSystemReset: (...a: unknown[]) => (reset as (...x: unknown[]) => Promise<void>)(...a),
  fetchGuestCompressSettings: vi.fn(),
  saveGuestCompressSettings: vi.fn(),
  fetchEditorLimits: vi.fn(),
  saveEditorLimits: vi.fn(),
}));

import { PANEL_PAGES, pageOfTab, resolveLegacyTab } from "../admin/shell/panelNav";
import { AnnouncementTab, announcementProblems, EMPTY_ANNOUNCEMENT } from "../admin/settings/AnnouncementTab";
import { RateLimitSettings, parseWhole } from "../admin/settings/RateLimitSettings";
import { SwitchesTab } from "../admin/settings/SwitchesTab";
import { HistoryTab, plainSummary } from "../admin/settings/HistoryTab";
import { SocialLinksSettings } from "../admin/settings/SocialLinksSettings";
import { confirmLeaveIfUnsaved, resetUnsavedGuard, hasUnsavedChanges } from "../admin/settings/unsavedGuard";

const META = {
  featureFlagCatalog: [{ key: "contactForm", label: "İletişim formu", description: "x" }],
  betaFlagCatalog: [{ key: "experimentalUi", label: "Deneysel arayüz", description: "y" }],
  aiToolCatalog: [
    { id: "pdf-ozetle", label: "PDF Özetle", description: "Özet çıkarır.", defaultOpen: true },
    { id: "sozlesme-denetci", label: "Sözleşme Denetçisi", description: "Risk bulur.", defaultOpen: false },
  ],
  resettableScopes: ["site.settings", "global.flags", "global.notifications"],
};

beforeEach(() => {
  for (const k of Object.keys(settings)) delete settings[k];
  fetchSettings.mockClear();
  putPatches.mockClear();
  fetchMeta.mockReset();
  fetchMeta.mockResolvedValue(META);
  fetchRevs.mockClear();
  reset.mockClear();
  resetUnsavedGuard();
});
afterEach(() => cleanup());

describe("panel sekmeleri", () => {
  it("Sistem ve güvenlik grubunda 'Gelişmiş' yok; dört yeni sekme var ve hepsi o gruba bağlı", () => {
    const sistem = PANEL_PAGES.find((p) => p.id === "sistem")!;
    const labels = sistem.tabs.map((t) => t.label);
    expect(labels).not.toContain("Gelişmiş");
    for (const l of ["Duyuru", "Haklar ve sınırlar", "Açıp kapatmalar", "Ayar geçmişi"]) expect(labels).toContain(l);
    for (const t of sistem.tabs) expect(pageOfTab(t.id)).toBe("sistem");
  });

  it("eski sekme kimlikleri yeni yere yönlenir", () => {
    expect(resolveLegacyTab("settings-advanced")).toBe("settings-limits");
    expect(resolveLegacyTab("settings-hub")).toBe("settings");
    expect(resolveLegacyTab("audit")).toBe("audit");
  });
});

describe("Duyuru", () => {
  it("bağlantı adresi güvenli değilse hata verir; boş ya da https / ile başlayan geçerlidir", () => {
    expect(announcementProblems({ ...EMPTY_ANNOUNCEMENT, linkUrl: "javascript:alert(1)" }).length).toBe(1);
    expect(announcementProblems({ ...EMPTY_ANNOUNCEMENT, linkUrl: "//kotu.example" }).length).toBe(1);
    expect(announcementProblems({ ...EMPTY_ANNOUNCEMENT, linkUrl: "https://pdfplatform.app/x" })).toEqual([]);
    expect(announcementProblems({ ...EMPTY_ANNOUNCEMENT, linkUrl: "/fiyatlar" })).toEqual([]);
    expect(announcementProblems(EMPTY_ANNOUNCEMENT)).toEqual([]);
  });

  it("kayıtlı değerleri aynen gösterir, önizleme çizer, aynı uca ve aynı alanlarla kaydeder", async () => {
    settings["global.notifications"] = { enabled: true, variant: "warning", messageEn: "Maintenance", messageTr: "Bakım var", linkUrl: "", linkLabelEn: "", linkLabelTr: "" };
    render(<AnnouncementTab accessToken="t" isAdmin />);
    const tr = (await screen.findByLabelText("Türkçe duyuru yazısı")) as HTMLTextAreaElement;
    await waitFor(() => expect(tr.value).toBe("Bakım var"));
    expect(screen.getByTestId("announcement-preview").textContent).toContain("Bakım var");
    const save = screen.getByRole("button", { name: "Duyuruyu kaydet" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(tr, { target: { value: "Yarın bakım var" } });
    expect(save.disabled).toBe(false);
    expect(hasUnsavedChanges()).toBe(true);
    expect(screen.getByText(/Kaydedilmedi: değişiklikler siteye henüz yansımadı/)).toBeTruthy();
    expect(screen.getByTestId("announcement-preview").textContent).toContain("Yarın bakım var");
    fireEvent.click(save);
    await waitFor(() => expect(putPatches).toHaveBeenCalledTimes(1));
    expect(putPatches).toHaveBeenCalledWith("t", {
      "global.notifications": { enabled: true, variant: "warning", messageEn: "Maintenance", messageTr: "Yarın bakım var", linkUrl: "", linkLabelEn: "", linkLabelTr: "" },
    });
    await waitFor(() => expect(hasUnsavedChanges()).toBe(false));
  });

  it("hatalı bağlantıyla kaydetmeyi engeller", async () => {
    render(<AnnouncementTab accessToken="t" isAdmin />);
    const url = await screen.findByLabelText("Düğme adresi");
    fireEvent.change(url, { target: { value: "javascript:alert(1)" } });
    expect((screen.getByRole("button", { name: "Duyuruyu kaydet" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole("alert").textContent).toMatch(/https:\/\//);
  });
});

describe("Hız sınırı", () => {
  it("yalnız tam sayı kabul eder", () => {
    expect(parseWhole("60")).toBe(60);
    expect(parseWhole("0")).toBeNull();
    expect(parseWhole("-3")).toBeNull();
    expect(parseWhole("6,5")).toBeNull();
    expect(parseWhole("abc")).toBeNull();
    expect(parseWhole("")).toBeNull();
    expect(parseWhole("100001")).toBeNull();
  });

  it("kayıtlı sayıları gösterir; kaydederken site ayarlarının diğer alanlarını ve diğer sınırları korur", async () => {
    settings["site.settings"] = { theme: "dark", socialLinks: ["https://x.com/a"], apiSecurity: { defaultPerMinute: 90, abuseThreshold: 4, abuseBlockMinutes: 30, authLoginPerMinute: 11 } };
    render(<RateLimitSettings accessToken="t" />);
    const per = (await screen.findByLabelText("Dakikada en fazla işlem sayısı")) as HTMLInputElement;
    expect(per.value).toBe("90");
    expect((screen.getByLabelText("Engellenmeden önce izin verilen aşım sayısı") as HTMLInputElement).value).toBe("4");
    fireEvent.change(per, { target: { value: "120" } });
    fireEvent.click(screen.getByRole("button", { name: "Sınırları kaydet" }));
    await waitFor(() => expect(putPatches).toHaveBeenCalled());
    const body = (putPatches.mock.calls[0] as unknown as [string, Record<string, Record<string, unknown>>])[1]["site.settings"];
    expect(body.socialLinks).toEqual(["https://x.com/a"]);
    expect(body.theme).toBe("dark");
    expect(body.apiSecurity).toEqual({ defaultPerMinute: 120, abuseThreshold: 4, abuseBlockMinutes: 30, authLoginPerMinute: 11 });
  });

  it("boş ya da harfli girişte kaydı kapatır ve kırmızı hata gösterir", async () => {
    render(<RateLimitSettings accessToken="t" />);
    const per = (await screen.findByLabelText("Dakikada en fazla işlem sayısı")) as HTMLInputElement;
    for (const bad of ["", "abc", "0", "5.5"]) {
      fireEvent.change(per, { target: { value: bad } });
      expect((screen.getByRole("button", { name: "Sınırları kaydet" }) as HTMLButtonElement).disabled).toBe(true);
    }
    expect(putPatches).not.toHaveBeenCalled();
  });

  it("çok düşük değerde sarı uyarı verir", async () => {
    render(<RateLimitSettings accessToken="t" />);
    const per = await screen.findByLabelText("Dakikada en fazla işlem sayısı");
    fireEvent.change(per, { target: { value: "5" } });
    expect(screen.getByText(/çok düşük/)).toBeTruthy();
  });
});

describe("Açıp kapatmalar", () => {
  it("yapay zekâ araçlarını gösterir; kaydederken fiyat/ödeme anahtarlarına dokunmaz", async () => {
    settings["global.flags"] = {
      featureFlags: { pricesHidden: false, paymentsDisabled: false, contactForm: true },
      betaFeatures: {},
      aiToolStates: { "pdf-ozetle": "open" },
      maintenanceMode: true,
    };
    render(<SwitchesTab accessToken="t" isAdmin onGo={() => undefined} />);
    const ozet = await screen.findByRole("switch", { name: /PDF Özetle/ });
    expect(ozet.getAttribute("aria-checked")).toBe("true");
    const soz = screen.getByRole("switch", { name: /Sözleşme Denetçisi/ });
    expect(soz.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(ozet);
    expect(screen.getByText(/Kaydedilmedi: değişiklikler/)).toBeTruthy();
    fireEvent.change(screen.getAllByPlaceholderText(/Şirketleşme/)[0] as HTMLTextAreaElement, { target: { value: "Yakında açılacak" } });
    fireEvent.click(screen.getByRole("button", { name: "Anahtarları kaydet" }));
    await waitFor(() => expect(putPatches).toHaveBeenCalled());
    const flags = (putPatches.mock.calls[0] as unknown as [string, Record<string, Record<string, unknown>>])[1]["global.flags"];
    expect(flags.featureFlags).toEqual({ pricesHidden: false, paymentsDisabled: false, contactForm: true });
    expect(flags.maintenanceMode).toBe(true);
    expect(flags.aiToolStates).toEqual({ "pdf-ozetle": "closed", "sozlesme-denetci": "closed" });
    expect(flags.aiToolNotes).toEqual({ "pdf-ozetle": "Yakında açılacak" });
  });

  it("satış anahtarları için Ödemeler ve iade sayfasına yönlendirir", async () => {
    const go = vi.fn();
    render(<SwitchesTab accessToken="t" isAdmin onGo={go} />);
    fireEvent.click(await screen.findByRole("button", { name: "Ödemeler ve iade" }));
    expect(go).toHaveBeenCalledWith("payments");
  });

  it("yönetici değilse içeriği göstermez", () => {
    render(<SwitchesTab accessToken="t" isAdmin={false} onGo={() => undefined} />);
    expect(screen.getByText(/yalnız tam yönetici/)).toBeTruthy();
    expect(fetchMeta).not.toHaveBeenCalled();
  });
});

describe("Ayar geçmişi", () => {
  it("sıfırlama için seçim ve RESET yazısı şart; onaydan sonra seçilen kapsamlar gider", async () => {
    render(<HistoryTab accessToken="t" isAdmin onGo={() => undefined} />);
    const btn = (await screen.findByRole("button", { name: "Seçilenleri fabrika ayarına döndür" })) as HTMLButtonElement;
    await screen.findByText("Duyuru şeridi", { selector: "label span span" });
    expect(btn.disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox", { name: /Duyuru şeridi/ }));
    fireEvent.change(screen.getByLabelText("Onay yazısı"), { target: { value: "reset" } });
    expect(btn.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Onay yazısı"), { target: { value: "RESET" } });
    expect(btn.disabled).toBe(false);
    fireEvent.click(btn);
    fireEvent.click(screen.getByRole("button", { name: "Evet, sıfırla" }));
    await waitFor(() => expect(reset).toHaveBeenCalledWith("t", ["global.notifications"]));
  });

  it("sunucunun İngilizce geri alma özetini Türkçeye çevirir", () => {
    expect(plainSummary("Rollback to snapshot before change at 2026-12-01T10:00:00.000Z")).toMatch(/değişiklikten önceki hâle dönüldü/);
    expect(plainSummary(null)).toBe("—");
  });
});

describe("Sosyal medya bağlantıları", () => {
  it("kaydederken site ayarlarının diğer alanlarını korur, boşları atar", async () => {
    settings["site.settings"] = { theme: "dark", apiSecurity: { defaultPerMinute: 60 }, socialLinks: ["https://instagram.com/a"] };
    render(<SocialLinksSettings accessToken="t" />);
    await screen.findByDisplayValue("https://instagram.com/a");
    fireEvent.click(screen.getByRole("button", { name: "+ Hesap ekle" }));
    fireEvent.change(screen.getByLabelText("Sosyal medya adresi 2"), { target: { value: "https://x.com/b" } });
    fireEvent.click(screen.getByRole("button", { name: "+ Hesap ekle" }));
    fireEvent.click(screen.getByRole("button", { name: "Sosyal medya bağlantılarını kaydet" }));
    await waitFor(() => expect(putPatches).toHaveBeenCalled());
    const body = (putPatches.mock.calls[0] as unknown as [string, Record<string, Record<string, unknown>>])[1]["site.settings"];
    expect(body.socialLinks).toEqual(["https://instagram.com/a", "https://x.com/b"]);
    expect(body.apiSecurity).toEqual({ defaultPerMinute: 60 });
  });
});

describe("kaydedilmemiş değişiklik uyarısı", () => {
  it("değişiklik varken sekme değişimi onay sorar; vazgeçilirse kalır", async () => {
    render(<AnnouncementTab accessToken="t" isAdmin />);
    fireEvent.change(await screen.findByLabelText("Türkçe duyuru yazısı"), { target: { value: "a" } });
    const conf = vi.spyOn(window, "confirm").mockReturnValue(false);
    expect(confirmLeaveIfUnsaved()).toBe(false);
    conf.mockReturnValue(true);
    expect(confirmLeaveIfUnsaved()).toBe(true);
    conf.mockRestore();
  });
});
