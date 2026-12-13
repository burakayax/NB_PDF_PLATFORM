import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, any>;
let rows: Row[] = [];
let seq = 0;
vi.mock("../lib/prisma.js", () => ({
  prisma: {
    emailCampaign: {
      findFirst: async ({ where }: { where: { name: string } }) => rows.find((r) => r.name === where.name) ?? null,
      update: async ({ where, data }: { where: { id: string }; data: Row }) => {
        const r = rows.find((x) => x.id === where.id)!;
        Object.assign(r, data);
        return r;
      },
      create: async ({ data }: { data: Row }) => {
        const r = { id: `new${++seq}`, ...data };
        rows.push(r);
        return r;
      },
    },
  },
}));

import { buildDefaultCampaigns, renderCampaign, seedDefaultCampaigns } from "../modules/email/emailCampaign.service.js";
import { buildCheckoutRecoveryEmail, buildLimitReachedEmail } from "../lib/email-service.js";
import { buildPaidWinbackEmail, buildPlanUpsellEmail, buildReengageEmail } from "../modules/marketing/journey-emails.js";
import { resolveUpgradeUrl } from "../modules/marketing/email-automation.js";
import oldBodies from "./fixtures/old-campaign-bodies.json";

const OLD: Array<[string, number]> = [
  ["Hoş geldin — ilk adımlar (1. gün)", 1],
  ["İpuçları (2. gün)", 2],
  ["Özellik keşfi — bilmediklerin (4. gün)", 4],
  ["Yükseltme / AI (6. gün)", 6],
  ["Geri kazanım + indirim (13. gün)", 13],
  ["Kilometre taşı — 1 ay (30. gün)", 30],
];

describe("seri yeniden zamanlama", () => {
  beforeEach(() => {
    rows = OLD.map(([name, d], i) => ({
      id: `old${i}`, name, triggerDays: d, bodyTr: (oldBodies as Record<string, string>)[name], ctaUrl: "", couponCode: i === 4 ? "PANELKUPON" : null, enabled: true,
    }));
    seq = 0;
  });

  it("ilk 7 günde (ve herhangi bir 7 günlük pencerede) en çok 2 seri e-postası düşer", () => {
    const days = buildDefaultCampaigns().map((c: any) => c.triggerDays as number).sort((a, b) => a - b);
    for (let start = 0; start <= 31; start++) {
      const inWindow = days.filter((d) => d >= start && d < start + 7).length;
      expect(inWindow, `gün ${start}-${start + 6}`).toBeLessThanOrEqual(2);
    }
  });

  it("mevcut kayıtlar aynı kimlikle yeni ada ve güne taşınır; yeni satır oluşmaz (çift gönderim/atlama olmaz)", async () => {
    const before = rows.map((r) => r.id);
    await seedDefaultCampaigns();
    expect(rows.map((r) => r.id)).toEqual(before);
    expect(rows).toHaveLength(6);
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
    expect(byId.old1.triggerDays).toBe(4);
    expect(byId.old2.triggerDays).toBe(9);
    expect(byId.old3.triggerDays).toBe(13);
    expect(byId.old4.triggerDays).toBe(21);
    expect(byId.old5.triggerDays).toBe(30);
    expect(byId.old1.name).toBe("İpuçları (4. gün)");
  });

  it("yeni günler eskilerden yalnız GEÇ: eski günde e-posta almış biri yeni günde yeniden almaz, hiçbiri atlanmaz", () => {
    const next = Object.fromEntries(buildDefaultCampaigns().map((c: any) => [c.name, c.triggerDays]));
    const oldDay: Record<string, number> = Object.fromEntries(OLD);
    const renamed: Record<string, string> = {
      "İpuçları (4. gün)": "İpuçları (2. gün)",
      "Özellik keşfi — bilmediklerin (9. gün)": "Özellik keşfi — bilmediklerin (4. gün)",
      "Yükseltme / AI (13. gün)": "Yükseltme / AI (6. gün)",
      "Geri kazanım (21. gün)": "Geri kazanım + indirim (13. gün)",
    };
    for (const [n, d] of Object.entries(next)) {
      const o = oldDay[renamed[n] ?? n];
      expect(d as number, n).toBeGreaterThanOrEqual(o);
    }
  });

  it("panelden girilmiş kupon koduna ve elle değiştirilmiş güne dokunulmaz; elle düzenlenmiş metin korunur", async () => {
    rows[1].triggerDays = 3; // yönetici elle değiştirmiş
    rows[2].bodyTr = "Yönetici elle yazdı";
    await seedDefaultCampaigns();
    expect(rows[4].couponCode).toBe("PANELKUPON");
    expect(rows[1].triggerDays).toBe(3);
    expect(rows[1].name).toBe("İpuçları (4. gün)");
    expect(rows[2].bodyTr).toBe("Yönetici elle yazdı");
  });

  it("eski metinler yeni 'siz' tonlu metinle değişir", async () => {
    await seedDefaultCampaigns();
    expect(rows[0].bodyTr).toContain("seçin");
    expect(rows[0].ctaUrl).toBe("/tools/merge-pdf");
  });
});

describe("Türkçe e-postalar 'siz' tonunda", () => {
  const U = "https://example.test/u";
  const sen = /(?<![\p{L}])(dosyan|dosyanı|hesabın|hesabını|cihazında|cihazından|hakkın|hakkından|kullandın|yapabilirsin|edebilirsin|bulabilirsin|dönebilirsin|planın|işin|sana|senin|seni|istersen|ihtiyacın|aç|dene|gör|bak|çevir|seç|indir)(?![\p{L}])/iu;
  const texts: Record<string, string> = {};
  buildDefaultCampaigns().forEach((c: any, i: number) => {
    texts[`kampanya${i + 1}`] = [c.subjectTr, c.titleTr, c.introTr, c.bodyTr, c.ctaLabelTr].join("\n");
    texts[`kampanya${i + 1}-html`] = renderCampaign({ ...c, id: "x", enabled: true, couponCode: null } as never, "tr", { name: "A", unsubscribeUrl: U }).html;
  });
  const b = { name: "A", locale: "tr" as const, unsubscribeUrl: U };
  texts.limit = (() => { const m = buildLimitReachedEmail({ name: "A", ctaUrl: U, unsubscribeUrl: U, locale: "tr" }); return m.subject + m.text; })();
  texts.terk = (() => { const m = buildCheckoutRecoveryEmail({ name: "A", planLabel: "Plus", ctaUrl: U, unsubscribeUrl: U, locale: "tr" }); return m.subject + m.text; })();
  for (const [k, m] of Object.entries({
    upsell: buildPlanUpsellEmail({ ...b, used: 200, total: 250 }),
    winback: buildPaidWinbackEmail({ ...b, planLabel: "Pro", couponCode: "X1" }),
    reengage: buildReengageEmail(b),
  })) texts[k] = m.subject + m.text;

  for (const [k, t] of Object.entries(texts)) {
    it(`${k}: tekil ikinci kişi ('sen') kalıbı yok`, () => {
      // HTML etiketleri ve bağlantılar ayıklanır; yalnız görünen metin denetlenir.
      const visible = t.replace(/<[^>]+>/g, " ").replace(/https?:\/\/\S+/g, " ");
      const m = visible.match(sen);
      expect(m?.[0] ?? null, visible.slice(Math.max(0, (m?.index ?? 0) - 40), (m?.index ?? 0) + 40)).toBeNull();
    });
  }
});

describe("Yükselt düğmesi bağlantısı ayarı", () => {
  it("boşsa varsayılan yükseltme paneli", () => {
    expect(resolveUpgradeUrl({ upgradeCtaUrl: "" })).toMatch(/\/workspace\?upgrade=1$/);
  });
  it("göreli yol siteye eklenir, tam adres aynen kullanılır, bozuk değer yok sayılır", () => {
    expect(resolveUpgradeUrl({ upgradeCtaUrl: "/pricing" })).toMatch(/^https?:\/\/[^/]+\/pricing$/);
    expect(resolveUpgradeUrl({ upgradeCtaUrl: "https://pdfplatform.app/#pricing" })).toBe("https://pdfplatform.app/#pricing");
    expect(resolveUpgradeUrl({ upgradeCtaUrl: "javascript:alert(1)" })).toMatch(/\/workspace\?upgrade=1$/);
    expect(resolveUpgradeUrl({ upgradeCtaUrl: "//evil.test" })).toMatch(/\/workspace\?upgrade=1$/);
  });
  it("Başlangıç → Plus düğmesi ayardaki adrese gider", () => {
    const m = buildPlanUpsellEmail({ name: "A", locale: "tr", used: 200, total: 250, unsubscribeUrl: "https://e.test/u", upgradeUrl: "https://pdfplatform.app/#pricing" });
    expect(m.ctaUrl).toContain("https://pdfplatform.app/");
    expect(m.ctaUrl).toContain("#pricing");
    expect(m.ctaUrl).toContain("utm_campaign=baslangic-plus");
  });
});
