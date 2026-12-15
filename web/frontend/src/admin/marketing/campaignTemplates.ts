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
  /** Düğmenin varsayılan hedefi (TargetPicker biçimi) — panelde değiştirilebilir. */
  ctaTarget?: string;
};

const ctaButton = (label: string, href: string) =>
  `<a href="${href}" style="display:inline-block;margin-top:8px;padding:12px 26px;border-radius:10px;background:#ea580c;color:#ffffff;font-weight:700;text-decoration:none;">${label}</a>`;

const featureRow = (title: string, text: string) =>
  `<tr><td style="padding:10px 0;border-bottom:1px solid #e2e8f0;"><div style="font-size:16px;font-weight:700;line-height:1.35;color:#0f172a;">${title}</div><div style="margin-top:3px;font-size:14px;line-height:1.65;color:#334155;">${text}</div></td></tr>`;

/* ── "Yeni özellikler" e-postası: tablo tabanlı, satır içi stil, tek sütun ──────────────────────────
 * Ekran görüntüleri sitede /email/ altında durur (e-posta istemcisi uzak resmi oradan çeker). Resim
 * yüklenmese de her blokta başlık + cümle + madde var; yani metin tek başına anlaşılır.
 * em-* sınıfları sarmalayıcı e-postanın koyu-tema kurallarına bağlanır (koyu istemcide okunur kalır). */
export const MAIL_SITE = "https://www.pdfplatform.app";
const MAIL_FONT = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;";

const mailChips = (items: string[]) =>
  items
    .map(
      (t) =>
        `<span style="display:inline-block;margin:0 6px 6px 0;padding:5px 11px;border-radius:999px;background:#e0f2fe;color:#075985;font-size:12.5px;font-weight:700;line-height:1.3;">${t}</span>`,
    )
    .join("");

const mailBlock = (o: { label: string; color: string; title: string; text: string; chips: string[]; img?: { src: string; alt: string }; note?: string }) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="em-soft em-line" style="margin:0 0 18px;border:1px solid #e2e8f0;border-radius:16px;border-collapse:separate;background-color:#f8fafc;overflow:hidden;">` +
  (o.img
    ? `<tr><td style="padding:0;line-height:0;font-size:0;background-color:#0f172a;"><img src="${MAIL_SITE}/email/${o.img.src}" width="528" alt="${o.img.alt}" style="display:block;width:100%;max-width:528px;height:auto;border:0;color:#ffffff;font-size:13px;line-height:1.4;${MAIL_FONT}" /></td></tr>`
    : "") +
  `<tr><td style="padding:18px 20px 16px;${MAIL_FONT}">` +
  `<div style="margin:0 0 8px;font-size:11px;font-weight:800;letter-spacing:0.14em;color:${o.color};">${o.label}</div>` +
  `<div class="em-ink" style="margin:0 0 6px;font-size:21px;font-weight:800;line-height:1.25;color:#0f172a;">${o.title}</div>` +
  `<div class="em-text" style="margin:0 0 12px;font-size:15px;line-height:1.6;color:#334155;">${o.text}</div>` +
  `<div>${mailChips(o.chips)}</div>` +
  (o.note ? `<div class="em-muted" style="margin:6px 0 0;font-size:12.5px;line-height:1.5;color:#64748b;">${o.note}</div>` : "") +
  `</td></tr></table>`;

function whatsNewBody(): string {
  const hero =
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;border-radius:18px;border-collapse:separate;background-color:#0f172a;background-image:linear-gradient(135deg,#0f172a 0%,#1e3a8a 100%);">` +
    `<tr><td style="padding:26px 22px 24px;${MAIL_FONT}">` +
    `<div style="margin:0 0 10px;font-size:30px;font-weight:800;line-height:1.15;color:#ffffff;">PDF'den fazlasını yapıyoruz artık.</div>` +
    `<div style="margin:0;font-size:16px;line-height:1.55;color:#cbd5e1;">Büyük videoyu küçültün, toplantı kaydını yazıya çevirin, fotoğrafı baskıya hazırlayın. Hepsi PDF PLATFORM'da, tek yerde.</div>` +
    `</td></tr></table>`;

  const privacy = "Video ve ses dosyalarınız tarayıcınızda işlenir, sunucuya yüklenmez.";
  const blocks =
    mailBlock({
      label: "VİDEO",
      color: "#0369a1",
      title: "Video çok büyük, gönderemiyorum",
      text: "Videoyu e-postaya ya da mesaj uygulamasına sığacak boyuta küçültün. İsterseniz kesin, başka biçime çevirin, altyazı ekleyin.",
      chips: ["Video küçült", "Video çevir", "Video kes", "Altyazı ekle"],
      img: { src: "yeni-video-kucult.jpg", alt: "Video Sıkıştırma aracı: videoyu sürükleyip bırakın, boyutu küçülsün" },
      note: privacy,
    }) +
    mailBlock({
      label: "SES",
      color: "#7c3aed",
      title: "Toplantı kaydını kim yazacak?",
      text: "Konuşmayı yazıya çevirin; yazıyı kopyalayın ya da indirin. WhatsApp'tan gelen sesi MP3 yapın, sevdiğiniz bir sesten zil sesi hazırlayın.",
      chips: ["Konuşmayı yazıya çevir", "WhatsApp sesi MP3", "Zil sesi yap"],
      img: { src: "yeni-ses-yaziya.jpg", alt: "Ses Dosyasını Yazıya Çevir aracı: toplantı, ders ya da sesli mesajı metne dökün" },
      note: privacy,
    }) +
    mailBlock({
      label: "FOTOĞRAF",
      color: "#047857",
      title: "Fotoğrafı baskıya nasıl hazırlarım?",
      text: "Vesikalık ve kimlik fotoğraflarını baskı sayfasına dizin. Görseli Instagram için parçalara bölün, kolaj yapın, belge fotoğrafını düzeltin.",
      chips: ["Vesikalık / kimlik baskı sayfası", "Instagram bölme", "Kolaj", "Belge fotoğrafı düzeltme"],
      img: { src: "yeni-fotograf-baski.jpg", alt: "Fotoğraf araçları: başvuru fotoğrafı, kimlik ön-arka tek sayfa, belge fotoğrafı düzeltme" },
    }) +
    mailBlock({
      label: "HEPSİ BAĞLI",
      color: "#b45309",
      title: "Hepsi birbirine bağlı",
      text: "Bir aracın sonucunu indirip yeniden yüklemeniz gerekmez. Tek tıkla başka araca gönderin ve işinize devam edin.",
      chips: ["Sonucu tek tıkla başka araca gönder"],
      img: { src: "yeni-zincir.jpg", alt: "Sıradaki işlem: sonucu yeniden yüklemeden Video Kes, Videodan Ses Çıkar gibi araçlara gönderin" },
    });

  const button =
    `<table role="presentation" class="em-btn-table" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 12px;">` +
    `<tr><td align="center" bgcolor="#ea580c" style="border-radius:14px;background-color:#ea580c;">` +
    `<a class="em-btn-link" href="${MAIL_SITE}/video" target="_blank" style="display:block;padding:18px 28px;border-radius:14px;${MAIL_FONT}font-size:19px;font-weight:800;line-height:1.2;color:#ffffff;text-decoration:none;text-align:center;">Hemen deneyin</a>` +
    `</td></tr></table>`;

  const foot =
    `<div class="em-text" style="margin:0 0 6px;text-align:center;font-size:15px;font-weight:700;line-height:1.5;color:#334155;${MAIL_FONT}">Üyelik olmadan, dakikalar içinde.</div>` +
    `<div class="em-muted" style="margin:0;text-align:center;font-size:13.5px;line-height:1.6;color:#64748b;${MAIL_FONT}">Eksik gördüğünüz ya da aklınıza takılan bir şey mi var? Bu e-postayı yanıtlayın, her mesajı okuyoruz.</div>`;

  return `<p class="em-text" style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#334155;">Merhaba {{name}},</p>` + hero + blocks + button + foot;
}

export const CAMPAIGN_TEMPLATES: CampaignTemplate[] = [
  {
    id: "whats-new",
    title: "Yeni özellikler duyurusu",
    useCase:
      "Video, ses ve fotoğraf araçlarını tanıtan hazır e-posta: gerçek ekran görüntüleri, kısa bloklar, tek büyük düğme. Otomatik GÖNDERİLMEZ; yalnız siz seçip gönderirseniz gider.",
    subject: "PDF'den fazlasını yapıyoruz artık",
    ctaTarget: "page:video",
    bodyHtml: whatsNewBody(),
  },
  {
    id: "feature-announce",
    title: "Yeni özellik / araç duyurusu",
    useCase: "Yeni bir PDF aracı veya özellik çıktığında kullanın.",
    subject: "Yeni: PDF'den Word'e artık tek tıkla ✨",
    ctaTarget: "page:home",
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
    ctaTarget: "page:pricing",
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
    ctaTarget: "page:home",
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
    ctaTarget: "tool:compress",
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
    ctaTarget: "page:home",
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
    ctaTarget: "page:contact",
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
