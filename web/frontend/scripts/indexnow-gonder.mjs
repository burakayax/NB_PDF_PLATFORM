/**
 * IndexNow: yeni/değişen adresleri Bing, Yandex ve diğer katılımcı arama motorlarına bildirir.
 * Anahtar dosyası public/5058d48e87a8edd2acf558899166b5cb.txt olarak sitede yayında olmalıdır.
 * Adres listesi sitemap'ten gelir; video/ses/fotoğraf araçları kayıttan türediği için yayına
 * girdiklerinde kendiliğinden listeye düşer.
 *
 * Kullanım (build + yayın SONRASI, elle veya CI'dan):
 *   node scripts/indexnow-gonder.mjs                     # prova: kaç adres gideceğini yazar (gönderilmez)
 *   node scripts/indexnow-gonder.mjs --yerel             # canlı yerine yerel public/sitemap.xml'i okur
 *   node scripts/indexnow-gonder.mjs --son=3             # yalnız lastmod'u son 3 günde olanlar (yeni/değişen)
 *   node scripts/indexnow-gonder.mjs --uygula --son=3    # gerçekten gönderir
 *   node scripts/indexnow-gonder.mjs --uygula https://www.pdfplatform.app/tools/x  # yalnız verilen adresler
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ANAHTAR = "5058d48e87a8edd2acf558899166b5cb";
const SITE = "https://www.pdfplatform.app";
const UCLAR = ["https://api.indexnow.org/indexnow", "https://yandex.com/indexnow"];
const PARTI = 10000; // IndexNow tek istekte en çok 10.000 adres kabul eder

const argv = process.argv.slice(2);
const uygula = argv.includes("--uygula");
const yerel = argv.includes("--yerel");
const sonGun = Number((argv.find((a) => a.startsWith("--son=")) || "").slice(6)) || 0;
const verilen = argv.filter((a) => a.startsWith("http"));

/** Sitemap metninden adresleri çıkarır; gün verilirse yalnız lastmod'u o kadar yeni olanları alır. */
export function adresleriAyikla(xml, gun = 0, simdi = Date.now()) {
  const blok = [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => m[1]);
  const sinir = gun ? simdi - gun * 86400000 : 0;
  return blok
    .map((b) => ({
      loc: (b.match(/<loc>([^<]+)<\/loc>/) || [])[1],
      son: (b.match(/<lastmod>([^<]+)<\/lastmod>/) || [])[1],
    }))
    .filter((u) => u.loc && (!sinir || (u.son && Date.parse(u.son) >= sinir)))
    .map((u) => u.loc);
}

export function govdeHazirla(adresler) {
  return {
    host: new URL(SITE).host,
    key: ANAHTAR,
    keyLocation: SITE + "/" + ANAHTAR + ".txt",
    urlList: adresler,
  };
}

async function calistir() {
  let adresler = verilen;
  if (!adresler.length) {
    const xml = yerel
      ? readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "public", "sitemap.xml"), "utf8")
      : await (await fetch(SITE + "/sitemap.xml", { headers: { "User-Agent": "Mozilla/5.0" } })).text();
    adresler = adresleriAyikla(xml, sonGun);
  }
  console.log(adresler.length + " adres" + (uygula ? " gönderiliyor" : " (prova, gönderilmedi)"));
  if (!uygula || !adresler.length) return;

  for (const uc of UCLAR) {
    for (let i = 0; i < adresler.length; i += PARTI) {
      const yanit = await fetch(uc, {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify(govdeHazirla(adresler.slice(i, i + PARTI))),
      });
      console.log(new URL(uc).host, "yanıt:", yanit.status, yanit.statusText);
    }
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await calistir();
