import { useCallback, useState } from "react";
import { FREE_FILE_LIMIT_MB, GUEST_FILE_LIMIT_MB, totalSizeLimitMessage, useFileLimitIsGuest, useFileLimitMB } from "./uploadLimits";

/**
 * Kendi dosyasını kendisi alan tek araçların boyut kuralı.
 *
 *  • `paidCapMB`: misafir ve ücretsiz üye 80 MB; ücretli plan aracın önceki sınırını korur
 *    (80'den azsa 80'e çıkar). `null` = ücretlide sınır yok.
 *  • `fixedMB`: sınır sunucudan gelir ve herkes için aynıdır (PDF Düzenle, İmza İste).
 */
export type ToolSizeRule = { paidCapMB: number | null } | { fixedMB: number; approxPages?: number };

/**
 * Metin → PDF sınırı. 2026-12-01 ölçümü (satır satır dizgi + arka plan): 10 MB = 3.329 sayfa,
 * bilgisayarda 32 sn. Ekranda MB yerine sayfa yazılır; sayfa sayısı metne göre değiştiği için "yaklaşık".
 */
export const TXT_TO_PDF_MAX_MB = 10;
export const TXT_TO_PDF_APPROX_PAGES = 3000;
/** Telefonda bu boyutun üstünde "uzun sürebilir" notu çıkar (benzetim: 1 MB ≈ 17 sn, 2 MB ≈ 32 sn). */
export const TXT_PHONE_NOTE_BYTES = 1024 * 1024;

/** Yükleme alanındaki sayfa cinsinden sınır yazısı. */
export function pageLimitLabel(pages: number, free: boolean, language: "tr" | "en"): string {
  if (language === "tr") return `yaklaşık ${pages.toLocaleString("tr-TR")} sayfaya kadar${free ? " ücretsiz" : ""}`;
  return `${free ? "free " : ""}up to about ${pages.toLocaleString("en-US")} pages`;
}

/** PDF Düzenle sunucu sınırı — kaynak: backend/app/api/tool_routes_extra.py (/pdf-analyze, /edit-text). */
export const EDITOR_SERVER_MAX_MB = 50;
/** İmza İste sunucu sınırı — kaynak: api/src/modules/signature/signature.service.ts → EN_BUYUK_BELGE. */
export const SIGNATURE_REQUEST_MAX_MB = 15;

/**
 * Metin tabanlı dönüştürücüler (txt/md/rtf/odt/epub → PDF) 80 MB'a YÜKSELTİLMEDİ: 2026-11-30
 * ölçümünde düz metin 5 MB'da 53 sn sürdü, 15 MB 150 sn'de bitmedi.
 */
export const TEXT_CONVERT_MAX_MB = 60;

/**
 * Misafirin sınırı panelden değişebilir; ücretsiz üyeninki (80) değişmez. Bu yüzden ikisi ayrı
 * tutulur: `guest` true ise misafir sınırı, değilse ve kullanıcı ücretsiz düzeydeyse sabit 80 uygulanır.
 */
function freeTierLimitMB(userLimitMB: number, guest: boolean): number | null {
  if (guest) return GUEST_FILE_LIMIT_MB;
  return userLimitMB <= FREE_FILE_LIMIT_MB ? FREE_FILE_LIMIT_MB : null;
}

export function toolSizeLimitMB(userLimitMB: number, rule: ToolSizeRule, guest = false): number | null {
  if ("fixedMB" in rule) return rule.fixedMB;
  const free = freeTierLimitMB(userLimitMB, guest);
  if (free !== null) return free;
  return rule.paidCapMB === null ? null : Math.max(FREE_FILE_LIMIT_MB, rule.paidCapMB);
}

/** Sınır aşılmışsa gösterilecek uyarı; aşılmamışsa null. */
export function toolSizeMessage(
  files: ReadonlyArray<{ name: string; size: number }>,
  userLimitMB: number,
  rule: ToolSizeRule,
  language: "tr" | "en",
  guest = false,
): string | null {
  const limit = toolSizeLimitMB(userLimitMB, rule, guest);
  if (limit === null) return null;
  if ("fixedMB" in rule && rule.approxPages) {
    const big = files.find((f) => f.size > limit * 1024 * 1024);
    if (!big) return null;
    const mb = (Math.ceil((big.size / (1024 * 1024)) * 10 - 1e-9) / 10).toFixed(1);
    return language === "tr"
      ? `«${big.name}» dosyası ${mb} MB. En fazla ${limit} MB (yaklaşık ${rule.approxPages.toLocaleString("tr-TR")} sayfa) çevrilebiliyor. Dosyayı bölüp parçaları ayrı ayrı çevirebilirsiniz.`
      : `“${big.name}” is ${mb} MB. Up to ${limit} MB (about ${rule.approxPages.toLocaleString("en-US")} pages) can be converted. You can split the file and convert the parts separately.`;
  }
  // Plan önerisi yalnız ücretli planda bu araçta gerçekten daha büyük dosya açılıyorsa yazılır.
  const freeLimit = freeTierLimitMB(userLimitMB, guest);
  const paidGetsMore =
    "paidCapMB" in rule &&
    freeLimit !== null &&
    (rule.paidCapMB === null || rule.paidCapMB > freeLimit);
  return totalSizeLimitMessage(files, limit, language, { toolCap: !paidGetsMore });
}

export function useToolSizeLimit(language: "tr" | "en", rule: ToolSizeRule) {
  const userLimitMB = useFileLimitMB();
  const guest = useFileLimitIsGuest();
  const [message, setMessage] = useState<string | null>(null);
  const paidCapMB = "paidCapMB" in rule ? rule.paidCapMB : undefined;
  const fixedMB = "fixedMB" in rule ? rule.fixedMB : undefined;
  const approxPages = "fixedMB" in rule ? rule.approxPages : undefined;

  /** Dosya(lar) sınırı aşıyorsa uyarıyı açar ve true döner; aşmıyorsa uyarıyı kapatır. */
  const reject = useCallback(
    (files: ReadonlyArray<{ name: string; size: number }>) => {
      const r: ToolSizeRule = fixedMB !== undefined ? { fixedMB, approxPages } : { paidCapMB: paidCapMB ?? null };
      const next = toolSizeMessage(files, userLimitMB, r, language, guest);
      setMessage(next);
      return next !== null;
    },
    [userLimitMB, guest, language, paidCapMB, fixedMB, approxPages],
  );

  return { limitMB: toolSizeLimitMB(userLimitMB, rule, guest), message, reject };
}
