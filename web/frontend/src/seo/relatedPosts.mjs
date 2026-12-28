/**
 * Konu bazlı "ilgili yazılar" — hem React blog sayfası hem prerender (Google'ın gördüğü HTML)
 * aynı sırayı kullanır. Eskiden iki yerde de "en yeni 2 yazı" gösteriliyordu: konuyla ilgisiz
 * ve her yazıda aynı iki bağlantı. Artık ortak araç / aynı ana araç / ortak etiket sayısına göre
 * sıralanır; böylece iç bağlantı gücü konuca yakın yazılara akar.
 */
import { BLOG_POSTS } from "../blog/blogContent.mjs";
import { BLOG_RELATED_TOOLS } from "./seoContent.mjs";
import { PHOTO_TOOL_SLUGS } from "./photoTools.mjs";

const PHOTO = new Set(PHOTO_TOOL_SLUGS.map((s) => `/tools/${s}`));

function overlap(a, b) {
  const set = new Set(b);
  return a.filter((x) => set.has(x)).length;
}

/**
 * @param {string} slug     Yazı slug'ı
 * @param {number} max      Puana göre en fazla kaç yazı (buna bir "sıradaki komşu" eklenebilir)
 * @param {(p: object) => boolean} [available]  Bu dilde yayınlanıyor mu (örn. EN slug'ı var mı)
 * @returns {object[]}      BLOG_POSTS girdileri
 */
export function relatedBlogPosts(slug, max = 3, available = () => true) {
  const self = BLOG_POSTS.find((p) => p.slug === slug);
  if (!self) return [];
  const selfTools = BLOG_RELATED_TOOLS[slug] ?? [];
  const scored = BLOG_POSTS.filter((p) => p.slug !== slug && available(p)).map((p) => {
    const score =
      overlap(selfTools, BLOG_RELATED_TOOLS[p.slug] ?? []) * 3 +
      (p.tool === self.tool ? 2 : 0) +
      overlap(self.tags.tr, p.tags.tr);
    return { p, score };
  });
  const byScore = (x, y) => y.score - x.score || String(y.p.date).localeCompare(String(x.p.date));
  const close = scored.filter((x) => x.score > 0);
  const related = [...close].sort(byScore).slice(0, max).map((x) => x.p);
  if (related.length) {
    // Sıradaki komşu: aynı ana aracın yazıları halka gibi birbirine bağlanır. Yalnız puana bakılınca
    // kalabalık gruplarda (ör. CV örnekleri) hep aynı üç yazı öne çıkıyor, ötekilere hiç bağlantı gitmiyordu.
    // Aracının tek yazısı olanlar da kendi aralarında (fotoğraf ayrı, ötekiler ayrı), konu etiketine göre dizilmiş bir halka kurar.
    const shown = BLOG_POSTS.filter((p) => p.slug === slug || available(p));
    const sameTool = shown.filter((p) => p.tool === self.tool);
    const ring =
      sameTool.length > 1
        ? sameTool
        : shown
            .filter((p) => PHOTO.has(p.tool) === PHOTO.has(self.tool) && shown.filter((q) => q.tool === p.tool).length === 1)
            .sort((x, y) => x.tags.tr[0].localeCompare(y.tags.tr[0], "tr"));
    const next = ring[(ring.findIndex((p) => p.slug === slug) + 1) % ring.length];
    if (next.slug !== slug && !related.includes(next)) related.push(next);
    return related;
  }
  // Hiçbir ortaklık yoksa (nadir) en yeni yazılar — boş bölüm bırakmaktan iyi.
  return scored.sort((x, y) => String(y.p.date).localeCompare(String(x.p.date))).slice(0, max).map((x) => x.p);
}
