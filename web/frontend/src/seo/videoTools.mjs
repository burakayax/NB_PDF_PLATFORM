/**
 * VİDEO VE SES ARAÇLARI KAYDI — tek kaynak (photoTools.mjs ile aynı biçim).
 *
 * Katalog, SEO içeriği, İngilizce adresler, "nasıl çalışır" adımları, ana sayfa ızgarası, kenar çubuğu
 * ve gizlilik listesi buradan ÜRETİLİR. Yeni araç: videoToolsData.mjs / audioToolsData.mjs kaydı
 * + bileşeni `components/tools/video/videoToolHost.tsx`'e bağlanır.
 */
import { MEDIA_PLAN_LIMITS, MEDIA_MOBILE_INPUT_MB, formatMediaSize, mediaSizeSentence } from "../lib/mediaPlanLimits.mjs";
import { VIDEO_RAW } from "./videoToolsData.mjs";
import { AUDIO_RAW } from "./audioToolsData.mjs";
import { VIDEO_EXTRA_FAQ } from "./videoToolsExtra.mjs";

export const VIDEO_GROUPS = [
  { id: "vd-size", tr: "Küçült & Dönüştür", en: "Shrink & Convert", items: ["video-sikistirma", "video-donusturucu", "mov-mp4-cevirme", "webm-mp4-cevirme", "mkv-mp4-cevirme", "video-boyutlandirma"] },
  { id: "vd-cut", tr: "Kes & Birleştir", en: "Cut & Join", items: ["video-kesme", "video-birlestirme", "video-bolme", "video-tekrarlama"] },
  { id: "vd-edit", tr: "Görüntü Düzenle", en: "Edit Picture", items: ["video-kirpma", "video-dondurme", "video-hizlandirma", "video-ters-cevirme", "video-renk-ayari", "videolari-yan-yana-koyma"] },
  { id: "vd-text", tr: "Yazı & Gizleme", en: "Text & Hide", items: ["videoya-yazi-ekleme", "videoya-filigran-ekleme", "videoya-altyazi-ekleme", "altyazi-donusturucu", "video-bulaniklastirma"] },
  { id: "vd-sound", tr: "Videonun Sesi", en: "Video Sound", items: ["videodan-ses-cikarma", "video-ses-kaldirma", "videoya-muzik-ekleme", "video-ses-yukseltme"] },
  { id: "vd-gif", tr: "GIF & Fotoğraf", en: "GIF & Photos", items: ["videodan-gif-yapma", "gif-mp4-cevirme", "videodan-fotograf-alma", "fotograftan-video-yapma", "sesten-video-yapma"] },
  { id: "vd-rec", tr: "Kayıt", en: "Record", items: ["ekran-kaydi", "kamera-kaydi", "ses-kaydi"] },
  { id: "vd-aconv", tr: "Ses Dönüştür", en: "Convert Audio", items: ["ses-donusturucu", "m4a-mp3-cevirme", "wav-mp3-cevirme", "whatsapp-ses-mp3-cevirme", "ses-sikistirma"] },
  { id: "vd-aedit", tr: "Ses Kes", en: "Cut Audio", items: ["ses-kesme", "zil-sesi-yapma", "ses-birlestirme", "sessizlik-silme", "ses-ters-cevirme"] },
  { id: "vd-stt", tr: "Yazıya Çevir", en: "Transcribe", items: ["ses-yaziya-cevirme"] },
  { id: "vd-afx", tr: "Ses Efektleri", en: "Audio Effects", items: ["ses-yukseltme", "ses-hizi-degistirme", "ses-degistirici", "gurultu-azaltma"] },
  { id: "vd-priv", tr: "Bilgi & Ayar", en: "Info & Settings", items: ["video-bilgi-silme", "video-bilgisi", "video-fps-degistirme"] },
];

const faqCommon = (tr) =>
  tr
    ? [
        ["Dosyam sunucuya yüklenir mi?", "Hayır. İşlem tarayıcınızda, cihazınızda yapılır; dosyanız internete gönderilmez."],
        ["Ücretsiz mi, boyut sınırı var mı?", `Üyeliksiz dosya başına ${formatMediaSize(MEDIA_PLAN_LIMITS.GUEST.fileSizeLimitMB)}'a kadar ücretsizdir; ${mediaSizeSentence(true).replace(/^Üyeliksiz [^,]+, /, "")}. Telefonda cihaz sınırı ${formatMediaSize(MEDIA_MOBILE_INPUT_MB)}'tır. Filigran eklenmez.`],
      ]
    : [
        ["Is my file uploaded to a server?", "No. Everything runs in your browser on your device; your file is never sent over the internet."],
        ["Is it free, is there a size limit?", `Free without an account up to ${formatMediaSize(MEDIA_PLAN_LIMITS.GUEST.fileSizeLimitMB)} per file; ${mediaSizeSentence(false).replace(/^[^,]+, /, "")}. Phones are limited to ${formatMediaSize(MEDIA_MOBILE_INPUT_MB)} by the device. No watermark is added.`],
      ];

const faq = (tr, own, extra) => [...own, extra, ...faqCommon(tr)].map(([q, a]) => ({ q, a }));
const T = (c) => ({ title: c.title, description: c.meta, h1: c.h1, intro: c.intro, keywords: c.kw });

const RAW = [...VIDEO_RAW, ...AUDIO_RAW];

export const VIDEO_TOOL_SEO_RAW = Object.fromEntries(
  RAW.map((r) => [r.slug, { tr: { ...T(r.tr), faq: faq(true, r.tr.qa, VIDEO_EXTRA_FAQ[r.slug].slice(0, 2)) }, en: { ...T(r.en), faq: faq(false, r.en.qa, VIDEO_EXTRA_FAQ[r.slug].slice(2)) } }]),
);
export const VIDEO_TOOL_SLUGS = RAW.map((r) => r.slug);
export const VIDEO_TOOL_EN_SLUGS = Object.fromEntries(RAW.map((r) => [r.slug, r.enSlug]));
export const VIDEO_TOOL_STEPS = Object.fromEntries(
  RAW.map((r) => [r.slug, { tr: r.steps.tr.map(([title, detail]) => ({ title, detail })), en: r.steps.en.map(([title, detail]) => ({ title, detail })) }]),
);
export const VIDEO_TOOL_RELATED = Object.fromEntries(RAW.map((r) => [r.slug, r.related]));
export const VIDEO_TOOL_META = RAW.map((r) => ({ slug: r.slug, icon: r.icon, grad: r.grad, trName: r.tr.name, enName: r.en.name, trDesc: r.tr.desc, enDesc: r.en.desc }));
