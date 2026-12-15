import { describe, expect, it } from "vitest";
import { CAMPAIGN_TEMPLATES, findUnfilledPlaceholders } from "../admin/marketing/campaignTemplates";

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

  it("'Yeni özellikler' şablonu: onaylı yön, tek düğme, gerçek resimler, taranmış-PDF-Excel yok", () => {
    const t = CAMPAIGN_TEMPLATES.find((x) => x.id === "whats-new")!;
    expect(t.subject).toBe("PDF'den fazlasını yapıyoruz artık");
    for (const metin of [
      "{{name}}",
      "PDF'den fazlasını yapıyoruz artık.",
      "Video çok büyük, gönderemiyorum",
      "Toplantı kaydını kim yazacak?",
      "Fotoğrafı baskıya nasıl hazırlarım?",
      "Hepsi birbirine bağlı",
      "Hemen deneyin",
      "Üyelik olmadan, dakikalar içinde.",
      "her mesajı okuyoruz",
    ]) expect(t.bodyHtml).toContain(metin);
    // gizlilik cümlesi yalnız video/ses bloklarında (iki kez), fotoğraf bloğunda yok
    expect(t.bodyHtml.match(/sunucuya yüklenmez/g)?.length).toBe(2);
    expect(t.bodyHtml).not.toMatch(/Excel|OCR/);
    const links = [...t.bodyHtml.matchAll(/<a [^>]*href="([^"]+)"[^>]*>([^<]+)<\/a>/g)];
    expect(links).toHaveLength(1);
    expect(links[0][1]).toMatch(/^https:\/\//);
    expect(links[0][2]).toBe("Hemen deneyin");
    const imgs = [...t.bodyHtml.matchAll(/<img [^>]*src="([^"]+)"[^>]*alt="([^"]+)"/g)];
    expect(imgs).toHaveLength(4);
    imgs.forEach((m) => expect(m[2].length).toBeGreaterThan(10));
    expect(t.bodyHtml).not.toMatch(/undefined|<script/i);
  });

  it("şablon kimlikleri benzersiz", () => {
    const ids = CAMPAIGN_TEMPLATES.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("doğrulanamayan sabit iddia yok: kullanıcı sayısı, %20, bugün 23:59", () => {
    for (const t of CAMPAIGN_TEMPLATES) {
      const all = t.subject + t.bodyHtml;
      expect(all, t.id).not.toMatch(/50\.000|%\s?20|23:59|3 katına|orijinal biçimlendirme/);
    }
  });

  it("indirim şablonu kupon ve tarih için yer tutucu bırakır; doldurulmadan gönderilemez", () => {
    const t = CAMPAIGN_TEMPLATES.find((x) => x.id === "promo-discount")!;
    expect(findUnfilledPlaceholders(t.subject, t.bodyHtml).sort()).toEqual(["[KUPON KODU]", "[SON TARİH]"]);
    const filled = (t.subject + t.bodyHtml).replace("[KUPON KODU]", "ABC").replace(/\[SON TARİH\]/g, "31 Aralık");
    expect(findUnfilledPlaceholders(filled)).toEqual([]);
  });

  it("diğer şablonlarda yer tutucu yok (doğrudan gönderilebilir)", () => {
    for (const t of CAMPAIGN_TEMPLATES.filter((x) => x.id !== "promo-discount")) {
      expect(findUnfilledPlaceholders(t.subject, t.bodyHtml), t.id).toEqual([]);
    }
  });
});
