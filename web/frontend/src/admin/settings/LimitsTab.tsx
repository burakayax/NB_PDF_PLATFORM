import { GuestCompressSettings } from "../GuestCompressSettings";
import { EditorLimitsSettings } from "../EditorLimitsSettings";
import { GoLinkCard, TabIntro, WarnBox, type GoTab } from "./ui";
import { RateLimitSettings } from "./RateLimitSettings";

/**
 * HAKLAR VE SINIRLAR — ziyaretçilerin ne kadar kullanabileceği ve sitenin yük sınırı.
 * Paket bazlı limitler (günlük işlem sayısı, dosya boyutu) Paketler ve haklar sayfasındadır; burada çoğaltılmadı.
 */
export function LimitsTab({ accessToken, isAdmin, onGo }: { accessToken: string; isAdmin: boolean; onGo: GoTab }) {
  return (
    <div className="space-y-6">
      <TabIntro title="Haklar ve sınırlar">
        Üyeliği olmayan ziyaretçilerin hangi araçlarda günde kaç kez işlem yapabileceğini ve sitenin aşırı yüklenmesine karşı koyduğu sınırı buradan ayarlarsınız. Her bölüm kendi Kaydet düğmesiyle çalışır; kaydedene kadar sitede hiçbir şey değişmez.
      </TabIntro>

      <GoLinkCard
        title="Paketlerin günlük işlem sayısı ve dosya boyutu sınırı burada değil"
        text="Ücretsiz, Başlangıç, Pro ve İşletme paketlerinin limitleri ile araç erişimi tek yerde yönetilir; çift yönetim karışıklık yaratmasın diye burada tekrar edilmedi."
        action="Paketler ve haklar sayfasına git"
        onGo={() => onGo("packages")}
      />

      {isAdmin ? (
        <>
          <GuestCompressSettings accessToken={accessToken} />
          <EditorLimitsSettings accessToken={accessToken} />
        </>
      ) : (
        <WarnBox>Ziyaretçi hakları yalnız tam yönetici hesabında görünür.</WarnBox>
      )}

      <RateLimitSettings accessToken={accessToken} />
    </div>
  );
}
