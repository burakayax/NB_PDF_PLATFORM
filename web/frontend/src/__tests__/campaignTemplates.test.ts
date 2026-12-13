import { describe, expect, it } from "vitest";
import { CAMPAIGN_TEMPLATES } from "../admin/marketing/campaignTemplates";

const sen =
  /(?<![\p{L}])(seni|sana|senin|sen|dosyan|hesabın|istersen|görünmüyorsun|dene|gör|ver|kullan|ayırır mısın|kalman|canını|yükle|senden|kaldığın|görüşün|geçirirsen|küçültebilirsin|deneyebilirsin|denemediğin|olduğun)(?![\p{L}])/iu;

describe("toplu duyuru şablonları", () => {
  it("görünen metinlerde 'sen' dili yok (siz tonu)", () => {
    for (const t of CAMPAIGN_TEMPLATES) {
      const visible = (t.subject + " " + t.title + " " + t.bodyHtml.replace(/style="[^"]*"/g, "").replace(/href="[^"]*"/g, "").replace(/<[^>]+>/g, " "));
      const m = visible.match(sen);
      expect(m?.[0] ?? null, `${t.id}: ${visible.slice(Math.max(0, (m?.index ?? 0) - 30), (m?.index ?? 0) + 30)}`).toBeNull();
    }
  });

  it("'Yeni özellikler' şablonu hazır: konu, 4 madde, tek düğme, {{name}}, https bağlantı", () => {
    const t = CAMPAIGN_TEMPLATES.find((x) => x.id === "whats-new")!;
    expect(t.subject).toBe("PDF Platform'a yeni araçlar ve yenilikler geldi");
    expect(t.bodyHtml).toContain("{{name}}");
    expect(t.bodyHtml).toContain("50 video ve ses aracı");
    expect(t.bodyHtml).toContain("tek tıkla başka araca");
    expect(t.bodyHtml).toContain("Excel");
    expect(t.bodyHtml).toContain("sade");
    expect(t.bodyHtml.match(/<tr>/g)?.length).toBe(4);
    const links = [...t.bodyHtml.matchAll(/<a [^>]*href="([^"]+)"[^>]*>([^<]+)<\/a>/g)];
    expect(links).toHaveLength(1);
    expect(links[0][1]).toMatch(/^https:\/\//);
    expect(links[0][2]).toBe("Yenilikleri deneyin");
    expect(t.bodyHtml).not.toMatch(/undefined|<script/i);
  });

  it("şablon kimlikleri benzersiz", () => {
    const ids = CAMPAIGN_TEMPLATES.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
