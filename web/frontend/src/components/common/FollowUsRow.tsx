import type { Language } from "../../i18n/landing";
import { useOptionalSettings } from "../../contexts/SettingsContext";
import { BRAND_SOCIAL_LINKS } from "../../lib/socialLinks";
import { SocialIcon, socialLabelFromUrl, socialPlatformFromUrl } from "./socialIcons";

/**
 * İşlem sonuç ekranında "bizi takip edin" kartı. Pencere/üst katman değil; sonuç kutusunun altında
 * kendi çerçevesi olan, markanın renginde logolu düğmeli sakin bir kart (küçük simge satırı fark edilmiyordu).
 * Adresler alt bilgiyle aynı kaynaktan gelir (yönetim paneli + markanın resmi profilleri).
 */
const SHOWN = ["instagram", "youtube", "tiktok", "facebook", "linkedin"];
/** Robot «sosyal medya» sorusunda bütün resmî hesapları gösterir. */
const ALL_SHOWN = [...SHOWN, "x", "pinterest"];

/** Her ağın kendi rengi (resmî marka renkleri); logo beyaz, zemin markanın rengi. */
const BRAND_BG: Record<string, string> = {
  instagram: "linear-gradient(45deg,#f09433 0%,#e6683c 25%,#dc2743 50%,#cc2366 75%,#bc1888 100%)",
  youtube: "#ff0000",
  tiktok: "#000000",
  facebook: "#1877f2",
  linkedin: "#0a66c2",
  x: "#000000",
  pinterest: "#e60023",
};

/**
 * «Takip et» düğmesinin gideceği adres. Hiçbir ağ, dışarıdan tek tıkla takip ettirmez (hesap sahibinin kendi
 * onayı gerekir); ama bazıları takip penceresini doğrudan açar:
 *  - X: x.com/intent/follow → «Takip et» penceresi hazır gelir.
 *  - YouTube: ?sub_confirmation=1 → «Abone ol» onay penceresi hazır gelir.
 * Diğerlerinde profil açılır, tek dokunuşla takip edilir.
 */
export function followUrl(profileUrl: string): string {
  const platform = socialPlatformFromUrl(profileUrl);
  try {
    const u = new URL(profileUrl);
    if (platform === "x") {
      const handle = u.pathname.split("/").filter(Boolean)[0];
      if (handle) return `https://x.com/intent/follow?screen_name=${encodeURIComponent(handle)}`;
    }
    if (platform === "youtube") {
      u.searchParams.set("sub_confirmation", "1");
      return u.toString();
    }
  } catch {
    /* geçersiz adres: olduğu gibi aç */
  }
  return profileUrl;
}

export function FollowUsRow({ language, showAll = false }: { language: Language; showAll?: boolean }) {
  const settings = useOptionalSettings();
  const all = settings?.site.socialLinks?.length ? settings.site.socialLinks : [...BRAND_SOCIAL_LINKS];
  const links = (showAll ? ALL_SHOWN : SHOWN).map((p) => all.find((url) => socialPlatformFromUrl(url) === p)).filter((u): u is string => Boolean(u));
  if (links.length === 0) return null;
  const tr = language === "tr";
  return (
    <nav
      aria-label={tr ? "Bizi takip edin" : "Follow us"}
      data-testid="follow-us"
      className="mt-5 rounded-2xl border border-cyan-400/30 bg-cyan-500/[0.06] px-3 pb-3 pt-4 text-center sm:px-4 sm:pb-4"
    >
      <p className="text-[15px] font-bold text-cyan-100">{tr ? "Bizi takip edin" : "Follow us"}</p>
      <p className="mt-1 text-[13px] text-slate-300">
        {tr ? "Yeni araçlar ve pratik PDF ipuçları için." : "For new tools and handy PDF tips."}
      </p>
      <ul className="mt-3 flex flex-wrap items-stretch justify-center gap-2">
        {links.map((url) => {
          const platform = socialPlatformFromUrl(url);
          const label = socialLabelFromUrl(url);
          return (
            <li key={url} className="relative flex h-[100px] w-[96px] flex-col items-center justify-between rounded-xl border border-white/10 bg-slate-950/40 px-1.5 pb-2 pt-2">
              <span
                aria-hidden
                style={{ background: BRAND_BG[platform], backgroundClip: "border-box", color: "#fff" }}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white"
              >
                <SocialIcon platform={platform} className="h-5 w-5" />
              </span>
              <span className="block max-w-full truncate text-[11px] font-bold leading-none text-white">{label}</span>
              <a
                href={followUrl(url)}
                target="_blank"
                rel="me noopener noreferrer"
                aria-label={tr ? `${label} hesabını takip et` : `Follow us on ${label}`}
                data-follow={platform}
                style={{ background: BRAND_BG[platform], backgroundClip: "border-box", color: "#fff" }}
                className="inline-flex h-6 w-full items-center justify-center rounded-md border-0 !px-0 text-[11px] font-bold !text-white transition after:absolute after:inset-0 after:rounded-xl after:content-[''] hover:brightness-110"
              >
                <span style={{ color: "#fff" }}>{tr ? "Takip et" : "Follow"}</span>
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
