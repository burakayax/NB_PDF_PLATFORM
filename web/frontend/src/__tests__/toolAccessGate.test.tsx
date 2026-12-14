import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { act } from "react";
import { TOOLS } from "../lib/toolCatalog";
import { setCurrentPlan } from "../lib/currentPlan";
import { __setDeviceToolPlans, gatePlanKey, isDeviceToolClosed } from "../lib/deviceToolAccess";
import { ToolPlanGate } from "../components/tools/ToolPlanGate";
import { buildToolAccessRows } from "../admin/lib/toolAccessRegistry";
import type { PlanDefinition } from "../api/subscription";

const KEYS = ["FREE", "STARTER", "PLUS", "PRO", "BUSINESS"];
const plansWith = (closed: Record<string, string[]>): PlanDefinition[] =>
  KEYS.map((name) => ({ name, displayName: name, description: "", allowedFeatures: [], multiUser: false, closedDeviceTools: closed[name] ?? [] }) as unknown as PlanDefinition);

afterEach(() => {
  cleanup();
  __setDeviceToolPlans(null);
  setCurrentPlan(null);
});

describe("cihaz aracı paket kilidi", () => {
  it("varsayılan (kayıt yok): hiçbir araç hiçbir grup için kapalı değil (bugünkü davranış)", () => {
    const plans = plansWith({});
    for (const t of TOOLS) {
      for (const k of [...KEYS, "GUEST"]) expect(isDeviceToolClosed(plans, k, t.id, [])).toBe(false);
    }
    expect(isDeviceToolClosed(null, "FREE", "pdf-imzala", [])).toBe(false);
  });

  it("yalnız seçilen paket kapanır; diğerleri etkilenmez; misafir ayrı listeden okur", () => {
    const plans = plansWith({ FREE: ["pdf-imzala"] });
    expect(isDeviceToolClosed(plans, "FREE", "pdf-imzala", [])).toBe(true);
    expect(isDeviceToolClosed(plans, "PRO", "pdf-imzala", [])).toBe(false);
    expect(isDeviceToolClosed(plans, "GUEST", "pdf-imzala", [])).toBe(false);
    expect(isDeviceToolClosed(plans, "GUEST", "video-kesme", ["video-kesme"])).toBe(true);
  });

  it("kural paketi: giriş yok → GUEST, ekip üyesi → BUSINESS, bilinmeyen plan → FREE", () => {
    expect(gatePlanKey(null, false)).toBe("GUEST");
    expect(gatePlanKey("PRO", true)).toBe("BUSINESS");
    expect(gatePlanKey("XYZ", false)).toBe("FREE");
  });

  it("çerçeve: açıkken içeriği çizer, kapatılınca bilgi kartı gösterir, yönetici/demo muaf", () => {
    __setDeviceToolPlans(plansWith({ FREE: ["pdf-imzala"] }));
    act(() => setCurrentPlan("FREE"));
    const { rerender } = render(<ToolPlanGate slug="pdf-imzala" language="tr"><p>ARAÇ</p></ToolPlanGate>);
    expect(screen.queryByText("ARAÇ")).toBeNull();
    expect(screen.getByTestId("tool-plan-closed")).toBeTruthy();
    rerender(<ToolPlanGate slug="gorsel-sikistir" language="tr"><p>ARAÇ</p></ToolPlanGate>);
    expect(screen.getByText("ARAÇ")).toBeTruthy();
    act(() => setCurrentPlan("FREE", false, null, true));
    rerender(<ToolPlanGate slug="pdf-imzala" language="tr"><p>ARAÇ</p></ToolPlanGate>);
    expect(screen.getByText("ARAÇ")).toBeTruthy();
  });
});

describe("panel araç kaydı", () => {
  it("katalogdaki her araç ve her sunucu anahtarı listede; yapay zekâ araçları paket tablosunda değiştirilemez", () => {
    const server = ["merge", "compress", "form-doldur", "imza-iste", "pdf-to-word"];
    const rows = buildToolAccessRows(server);
    for (const t of TOOLS) expect(rows.some((r) => r.id === t.id)).toBe(true);
    for (const k of server) expect(rows.find((r) => r.id === k)?.kind).toBe("server");
    for (const id of ["pdf-ozetle", "pdf-sohbet", "sozlesme-denetci"]) {
      const r = rows.find((x) => x.id === id)!;
      expect(r.kind).toBe("ai");
      expect(r.planEditable).toBe(false);
      expect(r.guestEditable).toBe(false);
    }
    expect(rows.find((r) => r.id === "pdf-duzenle")?.kind).toBe("device");
    expect(rows.find((r) => r.id === "pdf-imzala")?.planEditable).toBe(true);
  });
});
