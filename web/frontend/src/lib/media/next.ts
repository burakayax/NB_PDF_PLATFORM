/**
 * ZİNCİRLEME — her aracın çıktısının gidebileceği sonraki araçlar.
 * Önce aracın kendi önerisi, sonra çıktı türüne uyan genel sıra; yalnız o türü AÇABİLEN araçlar.
 */
const VIDEO = ["video-sikistirma", "video-kesme", "videodan-ses-cikarma", "video-boyutlandirma", "videoya-yazi-ekleme", "videoya-muzik-ekleme", "videoya-altyazi-ekleme", "videodan-gif-yapma", "video-ses-kaldirma", "video-birlestirme"];
const AUDIO = ["ses-kesme", "ses-sikistirma", "ses-donusturucu", "gurultu-azaltma", "sessizlik-silme", "ses-yukseltme", "ses-birlestirme", "zil-sesi-yapma", "sesten-video-yapma"];

/** Dosya uzantısına göre: hangi araç bu türü giriş olarak alır. */
export const MEDIA_ACCEPTS: Record<string, RegExp> = (() => {
  const video = /\.(mp4|mov|mkv|webm|m4v|ts|3gp)$/i;
  const audio = /\.(mp3|wav|m4a|m4r|aac|ogg|opus|flac)$/i;
  const av = /\.(mp4|mov|mkv|webm|m4v|ts|3gp|mp3|wav|m4a|m4r|aac|ogg|opus|flac)$/i;
  const image = /\.(jpe?g|png|webp)$/i;
  const map: Record<string, RegExp> = {};
  const set = (re: RegExp, slugs: string[]) => slugs.forEach((s) => (map[s] = re));
  set(video, ["video-sikistirma", "video-donusturucu", "video-boyutlandirma", "video-fps-degistirme", "video-bilgi-silme", "video-kesme", "video-birlestirme", "video-bolme", "video-tekrarlama", "video-kirpma", "video-dondurme", "video-hizlandirma", "video-ters-cevirme", "video-renk-ayari", "videolari-yan-yana-koyma", "video-bulaniklastirma", "videoya-yazi-ekleme", "videoya-filigran-ekleme", "videoya-altyazi-ekleme", "videodan-ses-cikarma", "video-ses-kaldirma", "videoya-muzik-ekleme", "video-ses-yukseltme", "videodan-gif-yapma", "videodan-fotograf-alma"]);
  set(/\.(mov|m4v)$/i, ["mov-mp4-cevirme"]);
  set(/\.webm$/i, ["webm-mp4-cevirme"]);
  set(/\.mkv$/i, ["mkv-mp4-cevirme"]);
  set(audio, ["ses-donusturucu", "ses-sikistirma", "ses-kesme", "ses-birlestirme", "ses-yukseltme", "ses-hizi-degistirme", "ses-ters-cevirme", "sessizlik-silme", "sesten-video-yapma"]);
  set(/\.(m4a|m4r|aac)$/i, ["m4a-mp3-cevirme"]);
  set(/\.wav$/i, ["wav-mp3-cevirme"]);
  set(/\.(opus|ogg)$/i, ["whatsapp-ses-mp3-cevirme"]);
  set(av, ["zil-sesi-yapma", "ses-degistirici", "gurultu-azaltma", "video-bilgisi"]);
  set(/\.(srt|vtt)$/i, ["altyazi-donusturucu"]);
  set(/\.gif$/i, ["gif-mp4-cevirme"]);
  set(image, ["fotograftan-video-yapma"]);
  return map;
})();

const OWN: Record<string, string[]> = {
  "video-sikistirma": ["videodan-ses-cikarma", "video-kesme", "video-boyutlandirma", "video-bilgisi"],
  "video-kesme": ["video-sikistirma", "videodan-ses-cikarma", "videoya-yazi-ekleme", "videodan-gif-yapma"],
  "videodan-ses-cikarma": ["ses-kesme", "gurultu-azaltma", "ses-sikistirma", "zil-sesi-yapma"],
  "videodan-gif-yapma": ["gif-mp4-cevirme"],
  "videodan-fotograf-alma": ["fotograftan-video-yapma", "gorsel-sikistir", "fotograf-kirpma", "resme-yazi-ekleme"],
  "ekran-kaydi": ["video-kesme", "video-sikistirma", "videodan-gif-yapma", "video-kirpma"],
  "kamera-kaydi": ["video-kesme", "video-sikistirma", "videoya-yazi-ekleme", "videoya-muzik-ekleme"],
  "ses-kaydi": ["ses-kesme", "gurultu-azaltma", "sessizlik-silme", "ses-degistirici"],
  "ses-kesme": ["ses-sikistirma", "ses-yukseltme", "zil-sesi-yapma", "sesten-video-yapma"],
  "gurultu-azaltma": ["sessizlik-silme", "ses-yukseltme", "ses-kesme", "video-sikistirma"],
  "videoya-altyazi-ekleme": ["video-sikistirma", "video-boyutlandirma", "video-kesme"],
  "altyazi-donusturucu": ["altyazi-donusturucu"],
};

const PHOTO_IMAGE = new Set(["gorsel-sikistir", "fotograf-kirpma", "resme-yazi-ekleme"]);

export function nextMediaTools(toolId: string, filename: string, limit = 4): string[] {
  const generic = /\.(mp3|wav|m4a|m4r|aac|ogg|opus|flac)$/i.test(filename) ? AUDIO : /\.gif$/i.test(filename) ? ["gif-mp4-cevirme"] : /\.(jpe?g|png|webp)$/i.test(filename) ? ["fotograftan-video-yapma", "gorsel-sikistir", "fotograf-kirpma", "resme-yazi-ekleme"] : /\.(srt|vtt)$/i.test(filename) ? ["altyazi-donusturucu"] : /\.(mp4|mov|mkv|webm)$/i.test(filename) ? VIDEO : [];
  const ok = (s: string) => s !== toolId && (MEDIA_ACCEPTS[s]?.test(filename) || (PHOTO_IMAGE.has(s) && /\.(jpe?g|png|webp)$/i.test(filename)));
  return [...new Set([...(OWN[toolId] ?? []), ...generic])].filter(ok).slice(0, limit);
}
