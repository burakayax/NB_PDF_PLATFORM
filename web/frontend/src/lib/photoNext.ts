/**
 * FOTOĞRAF ARAÇLARI ARASI DEVAM — işi biten fotoğraf, yeniden yüklenmeden sıradaki araca gider.
 *
 * Dosya yalnız bellekte durur (sunucuya ya da diske yazılmaz), hedef araç açılınca bir kez
 * alınır; hedef açılmazsa 60 saniye sonra geçersizdir.
 */

export const OPEN_PHOTO_TOOL_EVENT = "nb:open-photo-tool";

const SIKISTIR = "gorsel-sikistir";
const BOYUT = "gorsel-boyutlandir";
const CEVIR = "resim-donusturucu";
const KIRP = "fotograf-kirpma";
const DUZENLE = "online-fotograf-duzenleme";
const YAZI = "resme-yazi-ekleme";
const CERCEVE = "resme-cerceve-ekleme";
const FILIGRAN = "resme-filigran-ekleme";
const KONUM_SIL = "exif-silme";
const BULANIK = "fotograf-bulaniklastirma";
const KALITE = "resim-baski-kalitesi-kontrol";
const BASKI = "fotograf-baski-boyutu";
const DPI = "resim-dpi-degistirme";

/** Her araç için o işten sonra anlamlı olan araçlar (sıra önemlidir, en çok 5 gösterilir). */
export const PHOTO_NEXT: Record<string, string[]> = {
  [CEVIR]: [BOYUT, SIKISTIR, KIRP, DUZENLE, KONUM_SIL],
  [BOYUT]: [SIKISTIR, KIRP, CEVIR, FILIGRAN, KALITE],
  [SIKISTIR]: [BOYUT, CEVIR, KONUM_SIL, FILIGRAN, KIRP],
  "resim-buyutme": [DUZENLE, KALITE, KIRP, SIKISTIR],
  "toplu-resim-boyutlandirma": ["toplu-dosya-adi-degistirme", FILIGRAN, CEVIR, "kontak-sayfasi", "fotograf-kolaji-yapma"],
  [KIRP]: [BOYUT, DUZENLE, YAZI, SIKISTIR, "fotografi-yuvarlak-yapma"],
  "fotograf-dondurme": [KIRP, DUZENLE, BOYUT, SIKISTIR],
  [DUZENLE]: [KIRP, YAZI, CERCEVE, BOYUT, SIKISTIR],
  [YAZI]: [CERCEVE, BOYUT, FILIGRAN, SIKISTIR],
  [CERCEVE]: [YAZI, BOYUT, SIKISTIR, BASKI],
  [FILIGRAN]: [SIKISTIR, BOYUT, KONUM_SIL, KIRP],
  "fotografa-telif-hakki-ekleme": [FILIGRAN, SIKISTIR, BOYUT, "toplu-dosya-adi-degistirme"],
  "kupa-baski-hazirlama": [KALITE, DPI, CEVIR, SIKISTIR],
  "magnet-baski-sayfasi": [KALITE, CEVIR, SIKISTIR],
  [KONUM_SIL]: [SIKISTIR, BOYUT, BULANIK, FILIGRAN, "exif-goruntuleyici"],
  [BULANIK]: [KONUM_SIL, SIKISTIR, KIRP, BOYUT],
  "exif-goruntuleyici": [KONUM_SIL, BULANIK, FILIGRAN, SIKISTIR],
  "youtube-kucuk-resim-yapma": [SIKISTIR, CEVIR, FILIGRAN, DUZENLE],
  "fotograf-kolaji-yapma": [YAZI, CERCEVE, SIKISTIR, BOYUT],
  "instagram-fotograf-bolme": [DUZENLE, FILIGRAN, KIRP, YAZI],
  "fotografi-yuvarlak-yapma": [BOYUT, SIKISTIR, YAZI, CEVIR],
  "fotograftan-gif-yapma": ["fotograf-kolaji-yapma", "fotograflari-birlestirme", "toplu-resim-boyutlandirma", "kontak-sayfasi"],
  "qr-kod-olusturma": [YAZI, CERCEVE, BOYUT, CEVIR],
  "toplu-dosya-adi-degistirme": ["toplu-resim-boyutlandirma", FILIGRAN, "kontak-sayfasi", CEVIR],
  "raw-jpg-cevirme": [DUZENLE, KIRP, BOYUT, SIKISTIR],
  "resimden-renk-bulma": [DUZENLE, YAZI, CERCEVE, KIRP],
  "kontak-sayfasi": [SIKISTIR, CEVIR, YAZI],
  [BASKI]: [KALITE, KIRP, DPI, SIKISTIR],
  [DPI]: [KALITE, BASKI, KIRP, SIKISTIR],
  "vesikalik-fotograf-baski-sayfasi": [KALITE, SIKISTIR, CEVIR],
  "tasma-payi-verme": [DPI, KALITE, CEVIR, SIKISTIR],
  [KALITE]: ["resim-buyutme", BASKI, KIRP, DPI],
  "urun-fotografi-hazirlama": [FILIGRAN, SIKISTIR, CEVIR, KONUM_SIL, DUZENLE],
  "seffaf-imza-yapma": [BOYUT, SIKISTIR, KIRP, DUZENLE],
  "belge-fotografi-duzeltme": ["resimden-yaziya-cevir", SIKISTIR, BULANIK, FILIGRAN],
  "fotograflari-birlestirme": [YAZI, CERCEVE, SIKISTIR, BOYUT],
  "resimden-yaziya-cevir": ["belge-fotografi-duzeltme", BULANIK, SIKISTIR, KIRP],
  "basvuru-fotografi-hazirla": ["vesikalik-fotograf-baski-sayfasi", SIKISTIR, KALITE, CEVIR],
  "kimlik-karti-tek-sayfa": ["belge-fotografi-duzeltme", FILIGRAN, BULANIK, SIKISTIR],
  "ai-fotograf-studyosu": [BOYUT, KIRP, SIKISTIR, "fotografi-yuvarlak-yapma"],
};

const TTL_MS = 60_000;
let pending: { slug: string; files: File[]; at: number } | null = null;

export function setPhotoHandoff(slug: string, files: File[]): void {
  pending = { slug, files, at: Date.now() };
}

export function takePhotoHandoff(slug: string, now = Date.now()): File[] | null {
  if (!pending || pending.slug !== slug) return null;
  const { files, at } = pending;
  pending = null;
  return now - at > TTL_MS ? null : files;
}
