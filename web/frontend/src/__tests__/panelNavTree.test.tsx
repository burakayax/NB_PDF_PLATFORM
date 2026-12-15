import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it } from "vitest";
import { NavTree } from "../admin/shell/NavTree";
import { PANEL_PAGES, isAdminTabId, pageOfTab, type AdminTabId } from "../admin/shell/panelNav";

function Harness({ start = "dashboard", badges }: { start?: AdminTabId; badges?: Partial<Record<AdminTabId, number | string>> }) {
  const [tab, setTab] = useState<AdminTabId>(start);
  return (
    <>
      <NavTree activeTab={tab} onSelect={setTab} badges={badges} />
      <output data-testid="aktif">{tab}</output>
    </>
  );
}

const group = (label: string) =>
  screen.getAllByRole("button").find((b) => b.dataset.nav === "group" && (b.textContent ?? "").startsWith(label)) as HTMLButtonElement;
const aktif = () => screen.getByTestId("aktif").textContent;

describe("yönetim paneli ağaç menüsü", () => {
  beforeEach(() => window.localStorage.clear());

  it("aktif sayfanın grubu açık, diğerleri kapalı gelir (derin bağlantı)", () => {
    render(<Harness start="consents" />);
    expect(group("Sistem ve güvenlik").getAttribute("aria-expanded")).toBe("true");
    expect(group("Kullanıcılar").getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByRole("button", { name: "Yasal kayıtlar" }).getAttribute("aria-current")).toBe("page");
  });

  it("gruba tıklayınca açılır, ilk alt sayfa açılır ve tek grup açık kalır", () => {
    render(<Harness />);
    fireEvent.click(group("Kampanya"));
    expect(group("Kampanya").getAttribute("aria-expanded")).toBe("true");
    expect(aktif()).toBe("cmd-coupons");
    fireEvent.click(group("Kullanıcılar"));
    expect(group("Kullanıcılar").getAttribute("aria-expanded")).toBe("true");
    expect(group("Kampanya").getAttribute("aria-expanded")).toBe("false");
    expect(aktif()).toBe("users");
  });

  it("alt başlığa tıklayınca o sayfa açılır; gruba dönünce son bakılan sayfa hatırlanır", () => {
    render(<Harness />);
    fireEvent.click(group("Kampanya"));
    fireEvent.click(screen.getByRole("button", { name: "E-postalar" }));
    expect(aktif()).toBe("cmd-emails");
    fireEvent.click(group("Satış ve ödeme"));
    expect(aktif()).toBe("payments");
    fireEvent.click(group("Kampanya"));
    expect(aktif()).toBe("cmd-emails");
  });

  it("aktif grubun başlığına tıklayınca yalnız kapanır, sayfa değişmez", () => {
    render(<Harness start="users" />);
    fireEvent.click(group("Kullanıcılar"));
    expect(group("Kullanıcılar").getAttribute("aria-expanded")).toBe("false");
    expect(aktif()).toBe("users");
  });

  it("tek alt sayfalı grup açılır liste olmaz, doğrudan sayfaya gider", () => {
    render(<Harness />);
    const g = group("Sosyal medya");
    expect(g.getAttribute("aria-expanded")).toBeNull();
    fireEvent.click(g);
    expect(aktif()).toBe("cmd-social");
    expect(g.getAttribute("aria-current")).toBe("page");
  });

  it("oklarla gezinilir; kapalı grubun içindeki düğmelere ok tuşu uğramaz", () => {
    render(<Harness />);
    const bugun = group("Bugün");
    bugun.focus();
    fireEvent.keyDown(bugun, { key: "ArrowDown" });
    expect(document.activeElement).toBe(group("Kullanıcılar"));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    expect(group("Kullanıcılar").getAttribute("aria-expanded")).toBe("true");
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect((document.activeElement as HTMLElement).dataset.tab).toBe("users");
    fireEvent.keyDown(document.activeElement!, { key: "End" });
    expect(document.activeElement).toBe(group("Sistem ve güvenlik"));
  });

  it("rozetler alt başlıkta durur, grup satırında toplanır", () => {
    render(<Harness start="users" badges={{ blocked: 2, ratings: 3, assistant: "Yeni" }} />);
    expect(screen.getByRole("button", { name: /Engellenenler\s*2/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Robot soruları\s*Yeni/ })).toBeTruthy();
    expect(group("Kullanıcılar").textContent).toContain("5");
  });

  it("panelde tanımlı HER ekrana menüden ulaşılır ve her ekranın grubu doğrudur", () => {
    const menude = new Set<string>();
    for (const p of PANEL_PAGES) for (const t of p.tabs) {
      menude.add(t.id);
      expect(pageOfTab(t.id)).toBe(p.id);
    }
    const hepsi: AdminTabId[] = ["dashboard","users","payments","demo","cmd-mkt","cmd-coupons","cmd-emails","cmd-social","packages","TOOLS","content","media","settings","settings-advanced","analytics","ratings","assistant","blocked","journeys","consents","autoheal","audit"];
    for (const id of hepsi) expect(menude.has(id), id).toBe(true);
    expect(isAdminTabId("settings-hub")).toBe(true);
    expect(isAdminTabId("yok-boyle-bir-sey")).toBe(false);
  });
});
