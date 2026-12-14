/**
 * YÜKLEME SIRASINDA SINIR KONTROLÜ — dosya yüklenip "PDF kontrol ediliyor" aşamasında
 * sayfa sayısı bilindiği için, seçili araç için fazla uzun belge HEMEN dosya kartında
 * anlatılır; kullanıcı düğmeye basıp boşuna beklemez.
 *
 * Sınırların değeri sunucudan gelir (kontrol cevabındaki `page_limits`), böylece tek
 * kaynak sunucudadır; burada sabit sayı tutulmaz.
 */
export type PageLimits = Record<string, number>;

import { useSyncExternalStore } from "react";
import { DEVICE_FILE_SIZE_MB, subscribeTiers } from "./planTiers";
import { higherSizeText } from "./planLimitCopy";

type LimitCheckItem = {
  pageCount: number | null;
  pageLimits?: PageLimits | null;
};

const TOOL_NAME: Record<string, { tr: string; en: string }> = {
  "pdf-to-word": { tr: "Word'e dönüştürme", en: "Word conversion" },
  "pdf-to-ppt": { tr: "PowerPoint'e dönüştürme", en: "PowerPoint conversion" },
};

/**
 * Planın boyut sınırı (MB). 999999 = sınırsız. Birden çok dosya alan araçlarda bu sınır
 * eklenen TÜM dosyaların TOPLAMI içindir (sunucudaki kota denetimiyle aynı).
 *
 * Hesap bilgisi henüz gelmediyse bilinen planın sınırı, o da yoksa en düşük sınır (80)
 * kullanılır. Eskiden bu durumda 200 MB varsayılıyor, ücretsiz üyeye sınırı aşan dosya
 * kabul ettiriliyordu.
 */
export function planFileLimitMB(
  balanceLimitMB: number | null | undefined,
  planLimitMB: number | null | undefined,
  isAdmin: boolean,
): number {
  if (typeof balanceLimitMB === "number") return balanceLimitMB;
  if (isAdmin) return 999999;
  return planLimitMB ?? FREE_FILE_LIMIT_MB;
}

/**
 * Ücretsiz üyenin (ve plan bilgisi henüz gelmemiş hesabın) sınırı. SABİTTİR: panelden değişen
 * misafir sınırından etkilenmez; ücretsiz üye/Başlangıç sınırları plan tanımından gelir.
 */
export let FREE_FILE_LIMIT_MB = DEVICE_FILE_SIZE_MB.FREE;
subscribeTiers(() => {
  FREE_FILE_LIMIT_MB = DEVICE_FILE_SIZE_MB.FREE;
});

/** Üyeliksiz ziyaretçinin sınırı. Yalnız misafir içindir; panelden değişebilir. */
export let GUEST_FILE_LIMIT_MB = DEVICE_FILE_SIZE_MB.GUEST;

/**
 * Panelden (Paketler > Araç erişimi > Misafir sınırları) değiştirilebilen misafir PDF dosya sınırı.
 * Kayıt yoksa 80 MB (bugünkü değer). Geçersiz değer yok sayılır.
 */
export function applyGuestFileLimit(mb: number): void {
  if (!Number.isFinite(mb) || mb < 1 || mb > 1000 || mb === GUEST_FILE_LIMIT_MB) return;
  const was = GUEST_FILE_LIMIT_MB;
  GUEST_FILE_LIMIT_MB = mb;
  if (activeIsGuest && activeLimitMB === was) setFileLimitMB(mb, true);
}

/**
 * OTURUMDAKİ SINIR — plan bilgisini prop olarak almayan araçlar da (misafir sayfaları,
 * paneldeki cihaz araçları) doğru sınırı göstersin diye tek kaynak. App günceller.
 */
let activeLimitMB = GUEST_FILE_LIMIT_MB;
/** Oturumdaki sınır misafir sınırı mı (üyeliksiz ziyaretçi)? Üyede false. */
let activeIsGuest = true;
const limitListeners = new Set<() => void>();

export function setFileLimitMB(mb: number, guest = false): void {
  if (mb === activeLimitMB && guest === activeIsGuest) return;
  activeLimitMB = mb;
  activeIsGuest = guest;
  for (const l of limitListeners) l();
}

/** Oturumdaki ziyaretçi üyeliksiz mi? Araç kuralları misafir ile ücretsiz üyeyi ayırt etsin diye. */
export function useFileLimitIsGuest(): boolean {
  return useSyncExternalStore(
    (cb) => {
      limitListeners.add(cb);
      return () => limitListeners.delete(cb);
    },
    () => activeIsGuest,
    () => true,
  );
}

export function useFileLimitMB(): number {
  return useSyncExternalStore(
    (cb) => {
      limitListeners.add(cb);
      return () => limitListeners.delete(cb);
    },
    () => activeLimitMB,
    () => GUEST_FILE_LIMIT_MB,
  );
}

const MB = 1024 * 1024;

/** MB yazımı. `up` ile yukarı yuvarlanır: sınırı kıl payı aşan toplam "80.0 MB" görünmesin. */
function formatMB(bytes: number, up = true): string {
  const v = (bytes / MB) * 10;
  return `${((up ? Math.ceil(v - 1e-9) : Math.floor(v)) / 10).toFixed(1)} MB`;
}

/**
 * Listedeki dosyaların TOPLAMI sınırı aşıyorsa kullanıcıya gösterilecek açıklama; aşmıyorsa null.
 * Amaç: "dosyalarımın hiçbiri 80 MB değil, neden hata alıyorum?" sorusunu bırakmamak.
 * `toolCap`: sınır plandan değil aracın kendisinden geliyorsa plan önerisi yazılmaz.
 */
export function totalSizeLimitMessage(
  files: ReadonlyArray<{ name: string; size: number }>,
  limitMB: number,
  language: "tr" | "en",
  options: { toolCap?: boolean } = {},
): string | null {
  if (limitMB >= 999999 || files.length === 0) return null;
  const total = files.reduce((sum, f) => sum + f.size, 0);
  const excess = total - limitMB * MB;
  if (excess <= 0) return null;
  const tr = language === "tr";
  const tail = options.toolCap ? "" : upsell(limitMB, language);
  if (files.length === 1) {
    const name = files[0]!.name;
    return tr
      ? `${limitMB} MB sınırını aştınız: «${name}» dosyası ${formatMB(total)}. Devam etmek için daha küçük bir dosya ekleyin.${tail}`
      : `You have exceeded the ${limitMB} MB limit: “${name}” is ${formatMB(total)}. Add a smaller file to continue.${tail}`;
  }
  return tr
    ? `${limitMB} MB sınırını aştınız: eklediğiniz ${files.length} dosyanın toplamı ${formatMB(total)}. ${limitMB} MB sınırı her dosya için ayrı değil, tüm dosyaların toplamı içindir. Devam etmek için toplamı en az ${formatMB(excess)} azaltın (listeden dosya çıkarın).${tail}`
    : `You have exceeded the ${limitMB} MB limit: your ${files.length} files add up to ${formatMB(total)}. The ${limitMB} MB limit is not per file, it applies to all files combined. To continue, reduce the total by at least ${formatMB(excess)} (remove files from the list).${tail}`;
}

/** Yükleme alanındaki sınır ifadesi ("toplam 80 MB'a kadar"). Sınırsız planda null. */
export function limitHint(limitMB: number, multiple: boolean, language: "tr" | "en"): string | null {
  if (limitMB >= 999999) return null;
  const tr = language === "tr";
  // "MB" okunduğu için ek her sayıda aynıdır: "… MB'a kadar".
  const text = tr ? `${limitMB} MB'a kadar` : `up to ${limitMB} MB`;
  if (!multiple) return text;
  return tr ? `toplam ${text}` : `${text} in total`;
}

/**
 * Yükleme alanının sınır satırı: "80 MB'a kadar ücretsiz" / "toplam 80 MB'a kadar ücretsiz".
 * `free` yalnız araç ücretsizse VE kullanıcı misafir/ücretsiz üye düzeyindeyse true olmalı.
 * Aracın boyut sınırı yoksa (`limitMB === null`) MB uydurulmaz; yalnız "ücretsiz" yazılır.
 */
export function uploadAreaHint(limitMB: number | null, multiple: boolean, free: boolean, language: "tr" | "en"): string | null {
  const tr = language === "tr";
  const limit = limitMB === null ? null : limitHint(limitMB, multiple, language);
  if (!free) return limit;
  if (!limit) return tr ? "ücretsiz" : "free";
  return tr ? `${limit} ücretsiz` : `free ${limit}`;
}

/** Sınır uyarısının yanındaki plan önerisi: bir sonraki paketlerin dosya sınırı (tablodan; elle yazılmaz). En üst planda öneri yok. */
function upsell(limitMB: number, language: "tr" | "en"): string {
  const list = higherSizeText(limitMB, language);
  if (!list) return "";
  return language === "tr" ? ` Daha büyük dosya için: ${list}.` : ` For larger files: ${list}.`;
}

/** Dosya plan sınırını aşıyorsa satırda gösterilecek metin; aşmıyorsa null. */
export function sizeLimitMessage(
  bytes: number,
  limitMB: number,
  language: "tr" | "en",
): string | null {
  if (limitMB >= 999999 || bytes <= limitMB * 1024 * 1024) return null;
  return language === "tr"
    ? `${limitMB} MB sınırını aştınız.${upsell(limitMB, "tr")}`
    : `You have exceeded the ${limitMB} MB limit.${upsell(limitMB, "en")}`;
}

/** Seçili araç için belge çok uzunsa kullanıcıya gösterilecek mesaj; sorun yoksa null. */
export function uploadLimitMessage(
  item: LimitCheckItem,
  featureId: string,
  language: "tr" | "en",
): string | null {
  const limit = item.pageLimits?.[featureId];
  const pages = item.pageCount;
  if (!limit || !pages || pages <= limit) return null;
  const name = TOOL_NAME[featureId]?.[language] ?? featureId;
  return language === "tr"
    ? `Bu belge ${pages} sayfa. ${name} en fazla ${limit} sayfalık belgelerde yapılabiliyor. Belgeyi «PDF Böl» aracıyla ${limit} sayfalık parçalara ayırıp her parçayı ayrı ayrı dönüştürebilirsiniz.`
    : `This document has ${pages} pages. ${name} works on documents of up to ${limit} pages. Split it into ${limit}-page parts with the “Split PDF” tool and convert each part separately.`;
}
