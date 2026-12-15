import { describe, expect, it } from "vitest";
import { getPerks } from "../components/pricing/PlanPerksModal";
import { DEFAULT_EDITOR_LIMITS } from "../lib/editorLimits";
import { fillPlanTokens } from "../lib/planCopy";
import { AUDIO_DURATION_LIMITS, VIDEO_DURATION_LIMITS } from "../lib/planTiers";
import { MEDIA_PLAN_LIMITS, formatMediaSize } from "../lib/mediaPlanLimits.mjs";
import { CV_TEMPLATES } from "../components/tools/cv/cvTemplates";
import type { PlanDefinition } from "../api/subscription";

const IDS = ["STARTER", "PLUS", "PRO", "BUSINESS"] as const;
const text = (plan: (typeof IDS)[number], lang: "tr" | "en", plans: PlanDefinition[] | null = null) =>
  getPerks(plan, lang, DEFAULT_EDITOR_LIMITS as never, plans)
    .flatMap((c) => [c.title, ...c.perks.flatMap((p) => [p.label, p.detail])])
    .map((t) => fillPlanTokens(t, lang))
    .join("\n");

const live = (name: string, allowed: string[]) => ({ name, allowedFeatures: allowed }) as unknown as PlanDefinition;

describe("Tüm ayrıcalıkları gör penceresi", () => {
  it("video, ses, fotoğraf, OCR ve birleştirme bölümleri her pakette var ve yer tutucu kalmaz", () => {
    for (const id of IDS) for (const lang of ["tr", "en"] as const) {
      const t = text(id, lang);
      expect(t).not.toMatch(/\{[a-zA-Z]+\.[A-Za-z]+\}/);
      expect(t).toContain(lang === "tr" ? "Video & Ses Araçları" : "Video & Audio Tools");
      expect(t).toContain(lang === "tr" ? "Fotoğraf Araçları" : "Photo Tools");
      expect(t).toContain(lang === "tr" ? "OCR" : "OCR");
      expect(t).toContain(formatMediaSize(MEDIA_PLAN_LIMITS[id].fileSizeLimitMB));
    }
  });

  it("video ve ses süre sınırı tablodan gelir", () => {
    expect(text("STARTER", "tr")).toContain("Video: en çok 1 saat");
    expect(text("PLUS", "tr")).toContain("Video: en çok 2 saat, çıktı 4K (2160p)");
    expect(text("PRO", "tr")).toContain("Video: süre sınırı yok");
    expect(text("STARTER", "tr")).toContain("Ses: en çok 2 saat");
    expect(text("PLUS", "tr")).toContain("Ses: süre sınırı yok");
    expect(VIDEO_DURATION_LIMITS.STARTER.maxMinutes).toBe(60);
    expect(AUDIO_DURATION_LIMITS.STARTER.maxMinutes).toBe(120);
  });

  it("araç cümleleri planın gerçek listesinden türer", () => {
    // Varsayılan: Başlangıç'ta Excel var, PowerPoint/HTML yok; Plus'ta hepsi var.
    const st = text("STARTER", "tr");
    expect(st).toContain("Excel dönüşümleri");
    expect(st).not.toContain("PowerPoint");
    expect(st).not.toContain("HTML'den PDF'e");
    expect(st).not.toContain("Tüm PDF araçları");
    const plus = text("PLUS", "tr");
    expect(plus).toContain("Excel, PowerPoint ve HTML dönüşümleri");
    expect(plus).toContain("Tüm PDF araçları");
    // Panelden değişiklik: Plus'tan PowerPoint ve HTML alınırsa cümle de değişir.
    const free = live("FREE", ["merge", "split"]);
    const plus2 = live("PLUS", ["merge", "split", "excel-to-pdf", "repair-pdf", "grayscale-pdf"]);
    const pro2 = live("PRO", ["merge", "split", "excel-to-pdf", "repair-pdf", "grayscale-pdf", "pdf-to-ppt", "html-to-pdf", "encrypt"]);
    const t = text("PLUS", "tr", [free, plus2, pro2]);
    expect(t).toContain("Excel dönüşümleri");
    expect(t).not.toContain("PowerPoint");
    expect(t).toContain("PDF Onar");
    expect(t).toContain("5 PDF aracı");
    expect(t).not.toContain("Tüm PDF araçları");
  });

  it("iade vaadi içermez", () => {
    for (const id of IDS) for (const lang of ["tr", "en"] as const) expect(text(id, lang).toLowerCase()).not.toMatch(/iade|refund|money-back/);
  });

  it("CV şablon sayısı metindeki 30 / 4 / 26 ile uyumlu", () => {
    expect(CV_TEMPLATES.length).toBe(30);
    expect(CV_TEMPLATES.filter((t) => t.free).length).toBe(4);
    expect(text("PLUS", "tr")).toContain("30 şablonun tamamı");
  });
});
