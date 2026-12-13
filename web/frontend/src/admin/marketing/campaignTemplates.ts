/**
 * KAMPANYA ŞABLONLARI — araştırmaya dayalı.
 *
 * Kaynaklar (kısa uygulanan ilkelerle):
 *  - Mailchimp (mailchimp.com/resources/email-marketing-trends): konu satırında
 *    sayı kullanmak açılma oranını yükseltir; gövdede TEK net başlık + net
 *    hiyerarşi (kalabalık değil).
 *  - Userpilot / Appcues (özellik duyurusu formülü): tek cümlelik sorun
 *    tanımı → 2-3 cümlelik özellik açıklaması → tek, belirgin CTA düğmesi.
 *  - Encharge / OptinMonster / ConstantContact (promosyon e-postaları):
 *    teklifi konu satırında açıkça söyle, indirim miktarını net yaz, gerçek
 *    bir bitiş tarihiyle aciliyet ver — abartılı aciliyet güveni azaltır.
 *  - HubSpot (geri-kazanım/"We miss you" e-postaları): suçlayıcı değil, sıcak
 *    ve insani ton; markanın faydasına odaklan, kullanıcının pasifliğine değil.
 *  - SurveyMonkey / Hiver (geri bildirim daveti): 300 kelimenin altı, tek net
 *    soru/istek, neden sorulduğunu şeffafça söyle, tek CTA.
 *  - Moosend / Stripo / Brevo (CTA best practice): CTA'yı düğme yap, kısa ve
 *    eylem fiili kullan ("Şimdi Deneyin", "İndirimi Kullanın").
 *
 * NOT: Bu HTML, gönderim anında otomatik olarak marka header/footer ve
 * abonelikten-çıkma linkiyle SARILIYOR (bkz. web/api/src/lib/email-service.ts
 * `sendMassCampaignEmail` → `renderCorporateEmail`). Bu yüzden şablonlar tam
 * bir HTML doküman DEĞİL, yalnızca gövde içeriğidir.
 *
 * DÜĞME HEDEFLERİ CANLIDA TEK TEK DOĞRULANDI (2026-09-30):
 *  - `/tools/compress` gerçek, çalışan bir araç sayfası — "Şimdi Sıkıştırın"
 *    artık genel anasayfa yerine doğrudan oraya gidiyor.
 *  - `/#pricing`, `/#faq`, `/#contact` — tarayıcının "sayfa açılınca #id'ye
 *    kaydır" davranışı React içeriği DOM'a yazılmadan bir kez denenip
 *    vazgeçiyordu; canlıda "İndirimi Kullanın" (#pricing) bazen kullanıcıyı
 *    sayfanın en tepesinde bırakıyordu. `LandingPage.tsx`'teki retry mantığı
 *    bu üç hash'i de kapsayacak şekilde genişletildi (bkz. o dosyadaki not).
 *  - "Geri Bildirim Verin" ÖNCEDEN `/#faq`'a gidiyordu — orası Sık Sorulan
 *    Sorular, bir geri bildirim FORMU değil. Sitede gerçek geri bildirim yolu
 *    üstteki "İletişim" düğmesinin açtığı formdur; artık `/#contact`'a
 *    gidiyor ve o hash sayfa açılınca bu formu otomatik açıyor.
 */

export type CampaignTemplate = {
  id: string;
  title: string;
  useCase: string;
  subject: string;
  bodyHtml: string;
};

const ctaButton = (label: string, href: string) =>
  `<a href="${href}" style="display:inline-block;margin-top:8px;padding:12px 26px;border-radius:10px;background:#ea580c;color:#ffffff;font-weight:700;text-decoration:none;">${label}</a>`;

const featureRow = (title: string, text: string) =>
  `<tr><td style="padding:10px 0;border-bottom:1px solid #e2e8f0;"><div style="font-size:16px;font-weight:700;line-height:1.35;color:#0f172a;">${title}</div><div style="margin-top:3px;font-size:14px;line-height:1.65;color:#334155;">${text}</div></td></tr>`;

export const CAMPAIGN_TEMPLATES: CampaignTemplate[] = [
  {
    id: "whats-new",
    title: "Yeni özellikler duyurusu (hazır, gösterime uygun)",
    useCase:
      "Toplu duyuru için hazır \"Yenilikler\" e-postası: dört madde ve tek düğme. Otomatik GÖNDERİLMEZ; yalnız siz seçip gönderirseniz gider. Göndermeden önce maddelerin hâlâ doğru olduğunu kontrol edin.",
    subject: "PDF Platform'a yeni araçlar ve yenilikler geldi",
    bodyHtml:
      `<p>Merhaba {{name}},</p>` +
      `<p>Son dönemde PDF Platform'a eklenenleri kısaca özetliyoruz:</p>` +
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 14px;">` +
      featureRow("50 video ve ses aracı", "Dönüştürme, sıkıştırma, birleştirme ve daha fazlası. Dosyanız cihazınızda işlenir, sunucuya yüklenmez.") +
      featureRow("Sonucu tek tıkla başka araca gönderin", "Bir aracın çıktısını indirip yeniden yüklemeden bir sonraki araca aktarabilirsiniz.") +
      featureRow("Taranmış PDF'ten Excel'e", "Taranmış PDF'i OCR ile satır satır okuyup Excel dosyasına çevirir.") +
      featureRow("Daha sade araç ekranları", "Ayarlar ve sonuç ekranları sadeleşti; işinizi daha az adımda bitirirsiniz.") +
      `</table>` +
      `<p>${ctaButton("Yenilikleri deneyin", "https://pdfplatform.app/workspace")}</p>`,
  },
  {
    id: "feature-announce",
    title: "Yeni özellik / araç duyurusu",
    useCase: "Yeni bir PDF aracı veya özellik çıktığında kullanın.",
    subject: "Yeni: PDF'den Word'e artık tek tıkla ✨",
    bodyHtml:
      `<p>Merhaba {{name}},</p>` +
      `<p>Dosyanızı doğru formatta paylaşmak için uğraşmak zorunda kalmanız canınızı sıkıyordu, biliyoruz.</p>` +
      `<p>Artık <strong>PDF Platform</strong>'da bu tamamen otomatik: dosyanızı yükleyin, birkaç saniye içinde düzenlenebilir Word belgeniz hazır olsun.</p>` +
      `<p>${ctaButton("Şimdi Deneyin", "https://pdfplatform.app")}</p>`,
  },
  {
    id: "promo-discount",
    title: "İndirim / promosyon kampanyası",
    useCase:
      "Sınırlı süreli bir indirim için. Köşeli parantezli [KUPON KODU] ve [SON TARİH] yerlerini panelde tanımlı GERÇEK kupon ve bitiş tarihiyle doldurmadan gönderilemez.",
    subject: "PRO planda indirim: [SON TARİH] tarihine kadar geçerli",
    bodyHtml:
      `<p>Merhaba {{name}},</p>` +
      `<p><strong>PRO plana geçenlere indirim.</strong> Günlük sınır yok ve yapay zekâ araçları açık. Ödeme ekranında şu kupon kodunu kullanabilirsiniz:</p>` +
      `<p style="font-size:20px;font-weight:800;letter-spacing:0.12em;color:#0f172a;">[KUPON KODU]</p>` +
      `<p>Bu teklif yalnızca <u>[SON TARİH]</u> tarihine kadar geçerli — sonra normal fiyata döner.</p>` +
      `<p>${ctaButton("İndirimi Kullanın", "https://pdfplatform.app/#pricing")}</p>`,
  },
  {
    id: "winback-manual",
    title: "Geri kazanım — \"sizi özledik\"",
    useCase: "Bir süredir siteye girmemiş kullanıcılara sıcak bir hatırlatma için kullanın (otomatik 13-gün e-postasından ayrı, manuel/elle gönderim).",
    subject: "Sizi özledik 👋",
    bodyHtml:
      `<p>Merhaba {{name}},</p>` +
      `<p>Bir süredir PDF Platform'da görünmüyorsunuz — umarız her şey yolundadır.</p>` +
      `<p>Siz yokken biz boş durmadık: birkaç araç hızlandı, yeni özellikler eklendi. Kaldığınız yerden devam etmek ister misiniz?</p>` +
      `<p>${ctaButton("Tekrar Göz Atın", "https://pdfplatform.app")}</p>`,
  },
  {
    id: "tips-newsletter",
    title: "İpucu / haber bülteni",
    useCase: "Kullanıcılara ürünle ilgili kısa, değerli bir ipucu paylaşmak için kullanın.",
    subject: "PDF'lerinizi e-postaya sığacak boyuta küçültmenin yolu",
    bodyHtml:
      `<p>Merhaba {{name}},</p>` +
      `<p>Kısa bir ipucu: Büyük PDF'leri e-postayla göndermeden önce <strong>Sıkıştır</strong> aracımızdan geçirirseniz, dosya boyutunu belirgin ölçüde küçültebilirsiniz.</p>` +
      `<p>Bir sonraki e-postanız geri dönmesin diye deneyebilirsiniz:</p>` +
      `<p>${ctaButton("Şimdi Sıkıştırın", "https://pdfplatform.app/tools/compress")}</p>`,
  },
  {
    id: "milestone-social-proof",
    title: "Teşekkür / birlikte büyüyoruz",
    useCase: "Kullanıcılara teşekkür etmek ve araçları hatırlatmak için kullanın. Sabit sayı veya rakam içermez.",
    subject: "Sizinle birlikte büyüyoruz",
    bodyHtml:
      `<p>Merhaba {{name}},</p>` +
      `<p>PDF Platform'u kullandığınız için teşekkür ederiz. Araçlarımızı sizin geri bildirimlerinizle geliştiriyor, sizinle birlikte büyüyoruz.</p>` +
      `<p>Henüz denemediğiniz bir araç varsa şimdi tam zamanı.</p>` +
      `<p>${ctaButton("Araçları Görün", "https://pdfplatform.app")}</p>`,
  },
  {
    id: "feedback-survey",
    title: "Anket / geri bildirim daveti",
    useCase: "Kullanıcı görüşü toplamak için kısa bir anket daveti göndermek üzere kullanın.",
    subject: "30 saniyenizi ayırır mısınız?",
    bodyHtml:
      `<p>Merhaba {{name}},</p>` +
      `<p>PDF Platform'u nasıl daha iyi yapabileceğimizi sizden dinlemek istiyoruz — 30 saniyenizi alacak tek bir soru.</p>` +
      `<p>Görüşünüz doğrudan yol haritamıza yansıyor.</p>` +
      `<p>${ctaButton("Geri Bildirim Verin", "https://pdfplatform.app/#contact")}</p>`,
  },
];

/**
 * Doldurulmamış yer tutucular: büyük harfli köşeli parantez ([KUPON KODU], [SON TARİH]).
 * Gönderimde bunlardan biri kalmışsa duyuru gönderilemez (sunucu da aynı kuralı uygular).
 */
export function findUnfilledPlaceholders(...texts: string[]): string[] {
  const found = new Set<string>();
  for (const t of texts) for (const m of t.matchAll(/\[[A-ZÇĞİÖŞÜ][A-ZÇĞİÖŞÜ0-9 _-]{2,}\]/g)) found.add(m[0]);
  return [...found];
}
