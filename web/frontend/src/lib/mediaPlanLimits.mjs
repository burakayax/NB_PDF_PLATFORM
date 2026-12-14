/**
 * Video/ses araçları: dosya başına MB ve tek seferde dosya sayısı — VARSAYILAN değerler (kod).
 * Tek ön yüz kaynağı; `planConfig.ts` buradan yeniden dışa verir, SEO metinleri (node ile üretilir) buradan okur.
 * Sunucu kopyası: web/api/src/lib/plan-catalogue.ts (`plan-limits-sync.test.ts` ikisini karşılaştırır).
 * Plan merdiveni (2026-12-14): Başlangıç 500 MB (Plus ile aynı 1 GB'tı), Plus 1 GB + toplu 5.
 */
export const MEDIA_PLAN_LIMITS = {
  GUEST: { fileSizeLimitMB: 100, batchLimit: 1 },
  FREE: { fileSizeLimitMB: 200, batchLimit: 1 },
  STARTER: { fileSizeLimitMB: 500, batchLimit: 1 },
  PLUS: { fileSizeLimitMB: 1024, batchLimit: 5 },
  PRO: { fileSizeLimitMB: 2048, batchLimit: 25 },
  BUSINESS: { fileSizeLimitMB: 2048, batchLimit: 50 },
};

/** Telefon/tablet ve az bellekli cihazlarda tek video/ses dosyası üst sınırı (MB). Cihaz sınırıdır, paket sınırı değil; tek kaynak burası. */
export const MEDIA_MOBILE_INPUT_MB = 500;

/** 100 → "100 MB", 1024 → "1 GB", 2048 → "2 GB" (GB yalnız tam katlarda). */
export function formatMediaSize(mb) {
  return mb >= 1024 && mb % 1024 === 0 ? `${mb / 1024} GB` : `${mb} MB`;
}

/**
 * Plan başına video/ses boyut cümlesi. Aynı değere sahip ardışık paketler tek ifadede birleşir
 * ("Pro ve İşletme'de 2 GB"); sayı tablodan geldiği için panel/katalog değişince metin kendiliğinden doğru olur.
 */
export function mediaSizeSentence(tr, L = MEDIA_PLAN_LIMITS) {
  const names = tr
    ? { GUEST: "Üyeliksiz", FREE: "ücretsiz üyelikte", STARTER: "Başlangıç", PLUS: "Plus", PRO: "Pro", BUSINESS: "İşletme" }
    : { GUEST: "without an account", FREE: "with a free account", STARTER: "Starter", PLUS: "Plus", PRO: "Pro", BUSINESS: "Business" };
  const order = ["GUEST", "FREE", "STARTER", "PLUS", "PRO", "BUSINESS"];
  const groups = [];
  for (const id of order) {
    const mb = L[id].fileSizeLimitMB;
    const last = groups[groups.length - 1];
    if (last && last.mb === mb && id !== "FREE" && last.ids[0] !== "GUEST" && last.ids[0] !== "FREE") last.ids.push(id);
    else groups.push({ mb, ids: [id] });
  }
  const parts = groups.map((g) => {
    const label = g.ids.map((i) => names[i]).join(tr ? " ve " : " and ");
    const size = formatMediaSize(g.mb);
    if (g.ids[0] === "GUEST" || g.ids[0] === "FREE") return tr ? `${label} ${size}` : `${size} ${label}`;
    const suffix = { STARTER: "'ta", PLUS: "'ta", PRO: "'da", BUSINESS: "'de" }[g.ids[g.ids.length - 1]];
    return tr ? `${label}${suffix} ${size}` : `${size} on ${label}`;
  });
  return parts.join(", ");
}
