import { describe, it, expect } from "vitest";
import { createRenewalReminderEmailTemplate } from "../modules/subscription/subscription.email.js";

describe("yenileme hatırlatma e-postası", () => {
  it("paketler ekranına götüren 'Paketi yenile' düğmesi taşır ve plan kodunu göstermez", () => {
    const tpl = createRenewalReminderEmailTemplate({ planName: "BUSINESS", renewalDate: "20 Aralık 2026", lang: "tr" });
    expect(tpl.html).toContain("/workspace?upgrade=1");
    expect(tpl.html).toContain("Paketi yenile");
    expect(tpl.text).toContain("Paketi yenile: ");
    expect(tpl.text).toContain("Plan: İşletme");
    expect(tpl.html).not.toContain("BUSINESS");
    expect(tpl.html).not.toContain("onay verebilirsiniz");
  });
});
