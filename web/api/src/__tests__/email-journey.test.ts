import { beforeEach, describe, expect, it, vi } from "vitest";

// Test kendi kendine yeten olsun: CI'da FRONTEND_ORIGIN tanımsızdır (varsayılan http://localhost:5173).
// Bağlantıların https olduğu doğrulandığı için genel adres burada verilir; import'lardan ÖNCE kurulur.
vi.hoisted(() => {
  process.env.FRONTEND_ORIGIN = "https://www.pdfplatform.app";
  process.env.APP_BASE_URL = "https://api.pdfplatform.app";
});

const countMock = vi.fn();
vi.mock("../lib/prisma.js", () => ({
  prisma: { adminAuditLog: { count: (...a: unknown[]) => countMock(...a) } },
}));
const getSettingMock = vi.fn();
vi.mock("../lib/site-config.service.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/site-config.service.js")>()),
  getSetting: (...a: unknown[]) => getSettingMock(...a),
}));

import {
  buildPaidWinbackEmail,
  buildPlanUpsellEmail,
  buildReengageEmail,
  withinWeeklyMarketingCap,
  WEEKLY_MARKETING_CAP,
  type JourneyMail,
} from "../modules/marketing/journey-emails.js";
import { buildCheckoutRecoveryEmail, buildLimitReachedEmail } from "../lib/email-service.js";
import { buildDefaultCampaigns, renderCampaign } from "../modules/email/emailCampaign.service.js";
import { readEmailAutomationConfig } from "../modules/marketing/email-automation.js";
import { htmlToPlainText } from "../lib/email-html.js";
import { PLAN_LIMITS } from "../lib/plan-catalogue.js";
import { findUnfilledPlaceholders, assertNoUnfilledPlaceholders } from "../lib/email-placeholders.js";

const UNSUB = "https://api.example.test/api/email/unsubscribe?token=abc";
const locales = ["tr", "en"] as const;

type Case = { name: string; mail: JourneyMail };
function allMails(): Case[] {
  const out: Case[] = [];
  for (const locale of locales) {
    const base = { name: "Ayşe", locale, unsubscribeUrl: UNSUB };
    out.push({ name: `plan-upsell-${locale}`, mail: buildPlanUpsellEmail({ ...base, used: 212, total: 250 }) });
    out.push({ name: `paid-winback-${locale}`, mail: buildPaidWinbackEmail({ ...base, planLabel: "Pro" }) });
    out.push({ name: `paid-winback-coupon-${locale}`, mail: buildPaidWinbackEmail({ ...base, planLabel: "Pro", couponCode: "ORNEK10" }) });
    out.push({ name: `reengage-${locale}`, mail: buildReengageEmail(base) });
    const lim = buildLimitReachedEmail({ name: "Ayşe", ctaUrl: "https://www.pdfplatform.app/workspace?upgrade=1", unsubscribeUrl: UNSUB, locale });
    out.push({ name: `limit-${locale}`, mail: { ...lim, ctaUrl: "https://www.pdfplatform.app/workspace?upgrade=1" } });
    const rec = buildCheckoutRecoveryEmail({ name: "Ayşe", planLabel: "Plus", ctaUrl: "https://www.pdfplatform.app/workspace?upgrade=1", unsubscribeUrl: UNSUB, locale });
    out.push({ name: `recovery-${locale}`, mail: { ...rec, ctaUrl: "https://www.pdfplatform.app/workspace?upgrade=1" } });
  }
  return out;
}

describe("yolculuk ve yeniden tasarlanan pazarlama e-postaları", () => {
  for (const { name, mail } of allMails()) {
    describe(name, () => {
      const isTr = name.endsWith("-tr");
      it("boş/bozuk değişken yok", () => {
        for (const bad of ["undefined", "NaN", "null", "{{", "[object"]) {
          expect(mail.html, bad).not.toContain(bad);
          expect(mail.text, bad).not.toContain(bad);
          expect(mail.subject, bad).not.toContain(bad);
        }
      });
      it("tek tıkla çıkış bağlantısı HTML ve düz metinde var", () => {
        expect(mail.html).toContain(UNSUB);
        expect(mail.text).toContain(UNSUB);
      });
      it("ana eylem bağlantısı https ve düz metinde de var; bütün bağlantılar mutlak", () => {
        const hrefs = [...mail.html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
        expect(hrefs.length).toBeGreaterThan(3);
        for (const h of hrefs) expect(h, h).toMatch(/^https:\/\//);
        expect(mail.text).toContain(mail.ctaUrl.split("?")[0]);
      });
      it("konuda ticari ibare var, uzunluk makul, spam kelimesi yok", () => {
        expect(mail.subject.startsWith(isTr ? "[Tanıtım] " : "[Promotion] ")).toBe(true);
        expect(mail.subject.length).toBeLessThanOrEqual(95);
        expect(mail.subject).not.toMatch(/!!|\$\$|%100|bedava|kazan(ç|dın)|acele|son şans|free!|act now|winner/i);
      });
      it("dil karışmaz: alt bilgi e-postanın dilinde", () => {
        if (isTr) {
          expect(mail.html).toContain("Bu bir tanıtım e-postasıdır");
          expect(mail.html).toContain('lang="tr"');
        } else {
          expect(mail.html).toContain("This is a promotional email");
          expect(mail.html).toContain('lang="en"');
          expect(mail.html).not.toContain("Bu bir tanıtım");
        }
      });
      it("tek ana düğme", () => {
        expect(mail.html.match(/class="em-btn-link"/g)?.length ?? 0).toBe(1);
      });
      it("telefon ve koyu mod için stil kuralları ile görsel kapalıyken okunur başlık/logo alt metni var", () => {
        expect(mail.html).toContain("@media only screen and (max-width: 620px)");
        expect(mail.html).toContain("prefers-color-scheme: dark");
        expect(mail.html).toMatch(/<img[^>]+alt="[^"]+"/);
      });
    });
  }

  it("Plus önerisi sayıları plan kataloğundan gelir", () => {
    const m = buildPlanUpsellEmail({ name: "A", locale: "tr", used: 200, total: PLAN_LIMITS.STARTER.monthlyOperationLimit, unsubscribeUrl: UNSUB });
    expect(m.html).toContain("200 / 250");
    expect(m.html).toContain(String(PLAN_LIMITS.PLUS.fileSizeLimitMB));
    expect(m.html).toContain("%80");
  });

  it("geri kazanım: kupon yoksa indirim sözü ve kupon bloğu YOK; varsa bağlantıya coupon eklenir", () => {
    const no = buildPaidWinbackEmail({ name: "A", locale: "tr", planLabel: "Pro", unsubscribeUrl: UNSUB });
    expect(no.html.toLowerCase()).not.toMatch(/indirim|kupon/);
    expect(no.ctaUrl).not.toContain("coupon=");
    const yes = buildPaidWinbackEmail({ name: "A", locale: "tr", planLabel: "Pro", couponCode: "ORNEK10", unsubscribeUrl: UNSUB });
    expect(yes.ctaUrl).toContain("coupon=ORNEK10");
    expect(yes.html).toContain("ORNEK10");
  });

  it("geri çağırma: yalnız cihazda çalışan araçlar anlatılır ve güven notu doğru koşulu söyler", () => {
    const m = buildReengageEmail({ name: "A", locale: "tr", unsubscribeUrl: UNSUB });
    expect(m.html).toContain("80 MB");
    expect(m.html).not.toMatch(/Word|Sıkıştır|Yapay zekâ/);
  });

  it("ad HTML'e kaçışlanmadan geçmez", () => {
    const m = buildReengageEmail({ name: "<script>x</script>", locale: "tr", unsubscribeUrl: UNSUB });
    expect(m.html).not.toContain("<script>x</script>");
  });
});

describe("haftalık pazarlama sınırı", () => {
  beforeEach(() => countMock.mockReset());
  it(`son 7 günde ${WEEKLY_MARKETING_CAP} e-posta aldıysa yenisi gitmez`, async () => {
    countMock.mockResolvedValue(WEEKLY_MARKETING_CAP);
    expect(await withinWeeklyMarketingCap("u1")).toBe(false);
  });
  it("sınırın altındaysa gider", async () => {
    countMock.mockResolvedValue(WEEKLY_MARKETING_CAP - 1);
    expect(await withinWeeklyMarketingCap("u1")).toBe(true);
  });
  it("yalnız pazarlama kayıtlarını sayar (karşılama/fatura/şifre sayılmaz) ve 7 günlük pencere kullanır", async () => {
    countMock.mockResolvedValue(0);
    const now = new Date("2026-12-13T10:00:00Z");
    await withinWeeklyMarketingCap("u1", now);
    const arg = countMock.mock.calls[0][0];
    const prefixes = arg.where.OR.map((o: { action: { startsWith: string } }) => o.action.startsWith);
    expect(prefixes).toEqual(expect.arrayContaining(["email.campaign.", "email.journey.", "email.limit_reached."]));
    expect(prefixes.some((p: string) => p.includes("welcome") || p.includes("invoice"))).toBe(false);
    expect(arg.where.createdAt.gte.toISOString()).toBe("2026-12-06T10:00:00.000Z");
  });
});

describe("panel anahtarları: yeni e-postalar varsayılan KAPALI, eskiler değişmez", () => {
  beforeEach(() => getSettingMock.mockReset());
  it("kayıt hiç yokken yeniler kapalı, eskiler açık", async () => {
    getSettingMock.mockResolvedValue(undefined);
    const c = await readEmailAutomationConfig();
    expect(c.planUpsellEnabled).toBe(false);
    expect(c.paidWinbackEnabled).toBe(false);
    expect(c.reengageEnabled).toBe(false);
    expect(c.welcomeEnabled).toBe(true);
    expect(c.lifecycleEnabled).toBe(true);
  });
  it("eski kayıtta (yeni alanlar yok) yeniler kapalı kalır, eski ayarlar korunur", async () => {
    getSettingMock.mockResolvedValue({ welcomeEnabled: true, lifecycleEnabled: false, upgradeCtaUrl: "", winbackCouponCode: "x1" });
    const c = await readEmailAutomationConfig();
    expect(c.lifecycleEnabled).toBe(false);
    expect(c.winbackCouponCode).toBe("X1");
    expect(c.planUpsellEnabled || c.paidWinbackEnabled || c.reengageEnabled).toBe(false);
  });
  it("yalnız açıkça true olan açılır", async () => {
    getSettingMock.mockResolvedValue({ planUpsellEnabled: true, reengageEnabled: "true" });
    const c = await readEmailAutomationConfig();
    expect(c.planUpsellEnabled).toBe(true);
    expect(c.reengageEnabled).toBe(false);
  });
});

describe("kampanya şablonu", () => {
  const camps = buildDefaultCampaigns() as Array<Record<string, any>>;
  for (const [i, c] of camps.entries()) {
    for (const locale of locales) {
      it(`kampanya ${i + 1} ${locale}: çıkış bağlantısı, düz metin ve ön izleme var, boş değişken yok`, () => {
        const r = renderCampaign({ ...c, id: "x", enabled: true, couponCode: null } as never, locale, { name: "Ayşe", unsubscribeUrl: UNSUB });
        expect(r.html).toContain(UNSUB);
        expect(r.text).toContain(UNSUB);
        expect(r.text.length).toBeGreaterThan(200);
        expect(r.html).toContain("display:none;max-height:0");
        for (const bad of ["undefined", "NaN", "{{"]) expect(r.html).not.toContain(bad);
        expect(r.html.match(/class="em-btn-link"/g)?.length ?? 0).toBe(1);
        // Rozet kodu (köşeli parantez) ham halde görünmemeli: araç kartına dönüşmüş olmalı.
        expect(r.html).not.toMatch(/>\s*\[[A-Za-zÇĞİÖŞÜçğıöşü]{1,5}\]\s*\*\*/);
        expect(r.html).not.toContain("**");
      });
    }
  }
  it("ilk e-postanın düğmesi doğrudan aracı açar; İngilizcede /en/ önekli", () => {
    const base = { ...camps[0], id: "x", enabled: true, couponCode: null } as never;
    const tr = renderCampaign(base, "tr", { name: "A", unsubscribeUrl: UNSUB });
    const en = renderCampaign(base, "en", { name: "A", unsubscribeUrl: UNSUB });
    expect(tr.html).toContain("/tools/merge-pdf?");
    expect(en.html).toContain("/en/tools/merge-pdf?");
  });
  it("kupon varsa butona taşınır (mevcut mekanizma bozulmadı)", () => {
    const r = renderCampaign({ ...camps[4], id: "x", enabled: true, couponCode: "ORNEK10" } as never, "tr", { name: "A", unsubscribeUrl: UNSUB });
    expect(r.html).toContain("coupon=ORNEK10");
  });
});

describe("htmlToPlainText", () => {
  it("bağlantıyı 'etiket (adres)' yapar, stil ve gizli özeti atar", () => {
    const t = htmlToPlainText(
      '<html><head><style>a{}</style></head><body><div style="display:none;max-height:0">GIZLI</div><p>Merhaba <a href="https://x.test/a">buraya</a></p><p>İkinci</p></body></html>',
    );
    expect(t).toContain("buraya (https://x.test/a)");
    expect(t).not.toContain("GIZLI");
    expect(t).not.toContain("a{}");
    expect(t.split("\n").length).toBeGreaterThanOrEqual(2);
  });
});

describe("yer tutucu bekçisi: varsayılan e-postaların hepsi geçer", () => {
  const camps = buildDefaultCampaigns() as Array<Record<string, any>>;

  it("6 varsayılan kampanya ve ay günleri 1,4,9,13,21,30", () => {
    expect(camps).toHaveLength(6);
    expect(camps.map((c) => c.triggerDays).sort((a, b) => a - b)).toEqual([1, 4, 9, 13, 21, 30]);
  });

  for (const [i, c] of camps.entries()) {
    it(`kampanya ${i + 1}: gönderimdeki ham alanlar bekçiden geçer (simgeler yer tutucu sayılmaz)`, () => {
      const fields = [c.subjectTr, c.subjectEn, c.titleTr, c.titleEn, c.introTr, c.introEn, c.bodyTr, c.bodyEn, c.ctaLabelTr, c.ctaLabelEn].map((x) => x ?? "");
      expect(findUnfilledPlaceholders(...fields)).toEqual([]);
      expect(() => assertNoUnfilledPlaceholders(...fields)).not.toThrow();
    });
    for (const locale of locales) {
      it(`kampanya ${i + 1} ${locale}: üretilen konu/HTML/metin de temiz`, () => {
        const r = renderCampaign({ ...c, id: "x", enabled: true, couponCode: null } as never, locale, { name: "Ayşe", unsubscribeUrl: UNSUB });
        expect(findUnfilledPlaceholders(r.subject, r.html, r.text)).toEqual([]);
      });
    }
  }

  for (const { name, mail } of allMails()) {
    it(`yolculuk e-postası ${name}: yer tutucu kalmaz`, () => {
      expect(findUnfilledPlaceholders(mail.subject, mail.html, mail.text)).toEqual([]);
    });
  }

  it("yeni bir simge eklenirse bekçi bozulmaz; yöneticinin yer tutucusu yine yakalanır", () => {
    expect(findUnfilledPlaceholders("[YENİ] **Başlık** — açıklama | etiket")).toEqual([]);
    expect(findUnfilledPlaceholders("[VID] **Video** — x\n[KUPON KODU] yaz")).toEqual(["[KUPON KODU]"]);
    expect(findUnfilledPlaceholders("Kod: [SON TARİH] **kalın**")).toEqual(["[SON TARİH]"]);
  });
});
