import { env } from "../config/env.js";
import { senderIdentity } from "../modules/email/sender-identity.service.js";

/**
 * TİCARİ ELEKTRONİK İLETİDE ZORUNLU KİMLİK BİLGİLERİ.
 *
 * Ticari İletişim ve Ticari Elektronik İletiler Hakkında Yönetmelik md.7,
 * tanıtım içeren her e-postada şunları arıyor:
 *   - Şirketse: ticaret unvanı + MERSİS numarası
 *   - Esnaf/şahıs işletmesiyse: ad soyad + vergi kimlik numarası
 *   - Erişilebilir iletişim bilgilerinden EN AZ BİRİ (telefon / e-posta)
 *
 * Değerler yönetim panelinden girilir (E-postalar → Gönderen kimliği) ve
 * veritabanında saklanır. Eksikse ticari e-posta HİÇ gönderilmez — gönderim
 * yolları `assertSenderIdentityComplete` ile korunuyor.
 */
const ZWSP = "&#8203;";

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * Altbilgideki adres/numara metni Gmail ve Apple Mail tarafından kendiliğinden
 * bağlantıya çevrilir ve çoğu zaman yarısı mavi, yarısı düz görünür. Görünmez
 * sıfır genişlikli boşluk, sayı gruplarının ve sözcüklerin arasına konarak
 * bu otomatik algılamayı bozar; gözle görünen metin değişmez.
 */
function plainText(s: string): string {
  return escapeHtml(s)
    .replace(/(\d)(?=\d)/g, `$1${ZWSP}`)
    .replace(/ /g, ` ${ZWSP}`);
}

function commercialIdentityLines(): string[] {
  const id = senderIdentity();
  const lines: string[] = [];

  // Kimlik satırı: şirketse unvan + MERSİS, esnafsa ad soyad + vergi kimlik no.
  if (id.legalName && id.entityType === "company" && id.mersisNo) {
    lines.push(plainText(`${id.legalName} · MERSİS: ${id.mersisNo}`));
  } else if (id.legalName && id.entityType === "sole" && id.taxNo) {
    lines.push(plainText(`${id.legalName} · Vergi Kimlik No: ${id.taxNo}`));
  } else if (id.legalName) {
    lines.push(plainText(id.legalName));
  }

  // İletişim satırı: en az biri yeterli, ikisi varsa ikisi de yazılır.
  const contact = [id.phone && plainText(id.phone), id.contactEmail && escapeHtml(id.contactEmail)]
    .filter(Boolean)
    .join(" · ");
  if (contact) lines.push(contact);

  return lines;
}

/**
 * Ticari iletinin konu satırı — niteliği belirleyici ibare eklenir.
 *
 * Yönetmelik md.7: iletinin ticari niteliği içeriğinden açıkça anlaşılmıyorsa,
 * e-postalarda KONU BÖLÜMÜNDE "tanıtım", "kampanya" gibi bir ibare bulunmalı.
 * "Anlaşılıyor mu?" değerlendirmesini her konu için tek tek yapmak yerine
 * ibare her ticari iletiye ekleniyor: yanlış tarafta olmanın maliyeti, konu
 * satırında dört karakter yer kaplamaktan çok daha yüksek.
 */
export function commercialSubject(subject: string, locale: "tr" | "en"): string {
  const tag = locale === "tr" ? "[Tanıtım]" : "[Promotion]";
  // Zaten etiketliyse ikinci kez eklenmez (test gönderimi, yeniden deneme).
  return subject.startsWith(tag) ? subject : `${tag} ${subject}`;
}

type CorporateEmailLayoutInput = {
  eyebrow: string;
  title: string;
  intro: string;
  bodyHtml: string;
  footerText: string;
  productName: string;
  /** Logo resim URL'i — boşsa varsayılan marka amblemi kullanılır. */
  logoUrl?: string;
  /** Verilirse footer'da "Ticari e-postalardan çık" bağlantısı gösterilir (pazarlama e-postaları için hukuki gereklilik). */
  unsubscribeUrl?: string;
  /** Gelen kutusu listesinde konu satırının yanında görünen gizli özet metin (e-posta içinde görünmez). */
  preheader?: string;
  /** Alt bilgi dili (yasal bağlantılar, tanıtım/çıkış cümlesi). Varsayılan "tr". */
  locale?: "tr" | "en";
};

/** Marka renkleri — e-posta istemcileri CSS değişkenini bilmediği için sabit değerlerle satır içi yazılır. */
export const EMAIL_COLORS = {
  ink: "#0f172a",
  body: "#334155",
  muted: "#64748b",
  faint: "#94a3b8",
  line: "#e2e8f0",
  page: "#e8eef7",
  soft: "#f8fafc",
  brand: "#1d4ed8",
  brandDark: "#1e3a8a",
  brandSoft: "#eff6ff",
  /** Ana eylem düğmesi — mavi zeminde en çok göze çarpan renk. */
  accent: "#ea580c",
  ok: "#047857",
} as const;

const FONT = "-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

/**
 * Tüm e-posta şablonları için ortak KURUMSAL layout (açık tema).
 *
 * Tasarım ilkeleri: sade ve ölçülü (emoji/gölge/gradyan yok — Outlook'ta bozulmaz), güçlü tipografik
 * hiyerarşi, tek vurgu rengi (lacivert-indigo), tek ana eylem düğmesi, kurumsal alt bilgi (unvan,
 * adres, iletişim, yasal bağlantılar). Yalnızca tablo + satır içi CSS (e-posta istemcisi uyumu).
 */
export function renderCorporateEmail({
  eyebrow,
  title,
  intro,
  bodyHtml,
  footerText,
  productName,
  logoUrl,
  unsubscribeUrl,
  preheader,
  locale = "tr",
}: CorporateEmailLayoutInput): string {
  const en = locale === "en";
  const origin = (env as any).FRONTEND_ORIGIN?.replace(/\/$/, "") ?? "";
  const siteUrl = origin || "https://www.pdfplatform.app";
  const resolvedLogo = logoUrl ?? `${siteUrl}/emblem.png`;
  const c = EMAIL_COLORS;

  const logoImg = resolvedLogo
    ? `<img src="${resolvedLogo}" width="44" height="44" alt="${productName}" style="display:block;width:44px;height:44px;border:0;color:#ffffff;font-size:11px;font-family:Arial,sans-serif;" />`
    : `<div style="width:44px;height:44px;border-radius:11px;background:#ffffff;text-align:center;line-height:44px;font-size:12px;font-weight:700;letter-spacing:0.06em;color:${c.brand};">PDF</div>`;

  // Fiziksel posta adresi — CAN-SPAM (ABD) ve CASL (Kanada) tanıtım e-postalarında
  // ZORUNLU. Yönetim panelinden girilir; boşsa satır gizlenir (ve ticari gönderim
  // zaten durur, çünkü eksik sayılıyor).
  const postalAddress = senderIdentity().postalAddress;
  const addressLine = unsubscribeUrl && postalAddress
    ? `<div style="margin-top:6px;font-size:11px;line-height:1.6;color:${c.faint};">${plainText(postalAddress)}</div>`
    : "";

  // Ticari iletide zorunlu kimlik bilgileri (Yönetmelik md.7) — unvan/MERSİS
  // veya ad-soyad/T.C. no ve en az bir iletişim bilgisi. Yalnız tanıtım
  // e-postalarında gösterilir; işlem e-postalarında gerekmez.
  const identityLine = unsubscribeUrl
    ? commercialIdentityLines()
        .map(
          (line) =>
            `<div style="margin-top:4px;font-size:11px;line-height:1.6;color:${c.faint};">${line}</div>`,        )
        .join("")
    : "";

  const unsubscribeLine = unsubscribeUrl
    ? `<div class="em-muted" style="margin-top:12px;font-size:12px;line-height:1.6;color:${c.muted};">${en ? "This is a promotional email." : "Bu bir tanıtım e-postasıdır."} <a class="em-link" href="${unsubscribeUrl}" style="color:${c.brand};font-weight:700;text-decoration:underline;">${en ? "Unsubscribe" : "E-posta aboneliğinden çık"}</a>.</div>${identityLine}${addressLine}`
    : "";

  const preheaderHtml = preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;font-size:1px;line-height:1px;color:#ffffff;">${preheader}${"&nbsp;&zwnj;".repeat(40)}</div>`
    : "";

  const legalLinks = [
    { href: `${siteUrl}/terms`, label: en ? "Terms" : "Hizmet Şartları" },
    { href: `${siteUrl}/privacy`, label: en ? "Privacy" : "Gizlilik" },
    { href: `${siteUrl}/kvkk`, label: "KVKK" },
  ]
    .map((l) => `<a href="${l.href}" target="_blank" style="color:${c.muted};text-decoration:none;">${l.label}</a>`)
    .join(`<span style="color:${c.line};padding:0 8px;">|</span>`);

  return `<!DOCTYPE html>
<html lang="${locale}" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta http-equiv="Content-Type" content="text/html; charset=UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="x-apple-disable-message-reformatting" />
  <meta name="color-scheme" content="light dark" />
  <meta name="supported-color-schemes" content="light dark" />
  <meta name="format-detection" content="telephone=no, date=no, address=no, email=no" />
  <title>${productName}</title>
  <style>
    a[x-apple-data-detectors] { color: inherit !important; text-decoration: none !important; font-size: inherit !important; font-family: inherit !important; font-weight: inherit !important; line-height: inherit !important; }
    @media only screen and (max-width: 620px) {
      .em-outer { padding: 12px 8px !important; }
      .em-pad { padding-left: 22px !important; padding-right: 22px !important; }
      .em-title { font-size: 24px !important; line-height: 1.25 !important; }
      .em-btn-table { width: 100% !important; }
      .em-btn-link { display: block !important; padding-left: 12px !important; padding-right: 12px !important; text-align: center !important; }
    }
    @media (prefers-color-scheme: dark) {
      .em-bg { background-color: #0b1220 !important; }
      .em-card { background-color: #111a2e !important; }
      .em-ink { color: #f1f5f9 !important; }
      .em-text { color: #cbd5e1 !important; }
      .em-muted { color: #94a3b8 !important; }
      .em-soft { background-color: #0f172a !important; border-color: #243047 !important; }
      .em-line { border-color: #243047 !important; }
      .em-note { background-color: #172554 !important; }
      .em-link { color: #93c5fd !important; }
    }
  </style>
</head>
<body class="em-bg" style="margin:0;padding:0;background-color:${c.page};font-family:${FONT};-webkit-text-size-adjust:100%;">
${preheaderHtml}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="em-bg" style="background-color:${c.page};border-collapse:collapse;">
  <tr>
    <td align="center" class="em-outer" style="padding:28px 12px;">

      <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" class="em-card"
        style="max-width:600px;width:100%;background:#ffffff;border-radius:16px;border-collapse:separate;overflow:hidden;">

        <!-- Üst bant: marka + başlık (mavi zemin; gradyan desteklemeyen istemcide düz mavi) -->
        <tr>
          <td class="em-pad" bgcolor="${c.brand}" style="background-color:${c.brand};background-image:linear-gradient(135deg,${c.brandDark} 0%,${c.brand} 55%,#4f46e5 100%);padding:24px 36px 34px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td style="vertical-align:middle;width:52px;">
                  <a href="${siteUrl}" target="_blank" style="text-decoration:none;">${logoImg}</a>
                </td>
                <td style="vertical-align:middle;">
                  <a href="${siteUrl}" target="_blank" style="text-decoration:none;">
                    <div style="font-family:${FONT};font-size:17px;font-weight:800;color:#ffffff;letter-spacing:0.02em;">${productName}</div>
                  </a>
                </td>
              </tr>
            </table>
            <div style="margin:26px 0 0;font-family:${FONT};font-size:12px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#bfdbfe;">${eyebrow}</div>
            <h1 class="em-title" style="margin:8px 0 10px;font-family:${FONT};font-size:28px;font-weight:800;line-height:1.2;color:#ffffff;">${title}</h1>
            <p style="margin:0;font-family:${FONT};font-size:16px;line-height:1.6;color:#dbeafe;">${intro}</p>
          </td>
        </tr>

        <!-- İçerik -->
        <tr>
          <td class="em-pad" style="padding:30px 36px 38px;font-family:${FONT};">
            ${bodyHtml}
          </td>
        </tr>

        <!-- Alt bilgi -->
        <tr>
          <td class="em-pad em-soft em-line" style="padding:22px 36px 26px;border-top:1px solid ${c.line};background-color:${c.soft};">
            <div class="em-text" style="font-family:${FONT};font-size:12px;font-weight:700;letter-spacing:0.06em;color:${c.body};">NB GLOBAL STUDIO</div>
            <div class="em-muted" style="margin-top:4px;font-family:${FONT};font-size:12px;line-height:1.6;color:${c.muted};">${footerText}</div>
            <div style="margin-top:10px;font-family:${FONT};font-size:12px;line-height:1.6;">${legalLinks}</div>
            ${unsubscribeLine}
            <div style="margin-top:12px;font-family:${FONT};font-size:11px;line-height:1.5;color:${c.faint};">© ${new Date().getFullYear()} ${productName} · NB Global Studio</div>
          </td>
        </tr>

      </table>

    </td>
  </tr>
</table>

</body>
</html>`;
}

/**
 * Ana eylem düğmesi — "bulletproof": arka plan renkli tablo hücresinde, bu yüzden görsel engellense ya da
 * Outlook gibi CSS'i kısıtlayan istemcilerde de düğme görünür kalır. Düğme turuncu (vurgu), üst bant mavi (marka).
 * Telefonda tam genişliğe yayılır (em-btn-* sınıfları).
 */
export function ctaButton(url: string, label: string): string {
  const c = EMAIL_COLORS;
  return `<table role="presentation" class="em-btn-table" cellpadding="0" cellspacing="0" border="0" style="margin:26px 0 6px;">
    <tr>
      <td align="center" bgcolor="${c.accent}" style="background-color:${c.accent};border-radius:10px;">
        <a class="em-btn-link" href="${url}" target="_blank"
          style="display:inline-block;padding:16px 34px;font-family:${FONT};font-size:16px;font-weight:800;line-height:1;color:#ffffff;text-decoration:none;border-radius:10px;">${label} &rarr;</a>
      </td>
    </tr>
  </table>`;
}

/** Detay tablosu (hesap/fatura bilgileri) — etiket solda, değer sağda; sıralı ince çizgiler. */
export function detailTable(rows: Array<{ label: string; value: string }>): string {
  const c = EMAIL_COLORS;
  const rowsHtml = rows
    .map(
      ({ label, value }, i) => `
    <tr>
      <td class="em-muted em-line" style="padding:12px 16px;width:38%;font-family:${FONT};font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:${c.muted};vertical-align:top;${i < rows.length - 1 ? `border-bottom:1px solid ${c.line};` : ""}">${label}</td>
      <td class="em-ink em-line" style="padding:12px 16px;font-family:${FONT};font-size:15px;line-height:1.5;color:${c.ink};vertical-align:top;${i < rows.length - 1 ? `border-bottom:1px solid ${c.line};` : ""}">${value}</td>
    </tr>`,
    )
    .join("");

  return `
    <table role="presentation" cellpadding="0" cellspacing="0" border="0" class="em-soft"
      style="width:100%;border-collapse:separate;border:1px solid ${c.line};border-radius:10px;background:${c.soft};">
      <tbody>${rowsHtml}</tbody>
    </table>`;
}

/** Vurgu kutusu — soldaki kalın şerit ve açık zemin; tek önemli duyuru için (hediye, uyarı, kupon). */
export function calloutBox(title: string, bodyHtml: string): string {
  const c = EMAIL_COLORS;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin:6px 0 4px;border-collapse:separate;">
    <tr>
      <td style="width:4px;background-color:${c.brand};border-radius:4px 0 0 4px;font-size:0;line-height:0;">&nbsp;</td>
      <td class="em-note" style="padding:16px 20px;background-color:${c.brandSoft};border-radius:0 10px 10px 0;">
        <div class="em-ink" style="font-family:${FONT};font-size:15px;font-weight:700;line-height:1.4;color:${c.brandDark};">${title}</div>
        <div class="em-text" style="margin-top:6px;font-family:${FONT};font-size:14px;line-height:1.65;color:${c.body};">${bodyHtml}</div>
      </td>
    </tr>
  </table>`;
}

/** Onay işaretli madde listesi (özellikler/kazanımlar). */
export function checkList(items: readonly string[]): string {
  const c = EMAIL_COLORS;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin:10px 0 4px;">
    ${items
      .map(
        (it) => `<tr>
      <td style="width:26px;padding:6px 0;vertical-align:top;font-family:${FONT};font-size:15px;font-weight:700;color:${c.ok};">&#10003;</td>
      <td class="em-text" style="padding:6px 0;font-family:${FONT};font-size:15px;line-height:1.6;color:${c.body};">${it}</td>
    </tr>`,
      )
      .join("")}
  </table>`;
}

/** Bölüm başlığı (küçük, harf aralıklı) — içerik bloklarını ayırır. */
export function sectionTitle(text: string): string {
  return `<div class="em-muted" style="margin:26px 0 6px;font-family:${FONT};font-size:12px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:${EMAIL_COLORS.muted};">${text}</div>`;
}

/** Normal gövde paragrafı. */
export function para(html: string): string {
  return `<p class="em-text" style="margin:0 0 14px;font-family:${FONT};font-size:15px;line-height:1.75;color:${EMAIL_COLORS.body};">${html}</p>`;
}

/**
 * Numaralı özellik satırları — "araç + ne işe yarar + koşulu" listeleri için.
 * Her satır: renkli numara rozeti, kalın başlık, altında açıklama. Düz tablo + satır içi CSS.
 */
export function featureRows(items: ReadonlyArray<{ title: string; text: string }>): string {
  const c = EMAIL_COLORS;
  const tints: ReadonlyArray<[string, string]> = [
    ["#dbeafe", "#1d4ed8"],
    ["#e0e7ff", "#4338ca"],
    ["#ffedd5", "#c2410c"],
  ];
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin:8px 0 6px;">
    ${items
      .map((it, i) => {
        const [bg, fg] = tints[i % tints.length];
        return `<tr>
      <td style="width:46px;padding:10px 0;vertical-align:top;">
        <div style="width:34px;height:34px;border-radius:10px;background-color:${bg};text-align:center;line-height:34px;font-family:${FONT};font-size:15px;font-weight:800;color:${fg};">${i + 1}</div>
      </td>
      <td class="em-line" style="padding:10px 0;vertical-align:top;border-bottom:1px solid ${c.line};">
        <div class="em-ink" style="font-family:${FONT};font-size:16px;font-weight:700;line-height:1.35;color:${c.ink};">${it.title}</div>
        <div class="em-text" style="margin-top:3px;font-family:${FONT};font-size:14px;line-height:1.65;color:${c.body};">${it.text}</div>
      </td>
    </tr>`;
      })
      .join("")}
  </table>`;
}

/** Araç kartı etiketi: cihazda çalışan araç yeşil, diğerleri nötr gri. */
function tagPill(tag: string): string {
  const device = /cihaz|device/i.test(tag);
  const bg = device ? "#dcfce7" : "#e2e8f0";
  const fg = device ? "#166534" : "#334155";
  return `<div style="margin-top:8px;"><span style="display:inline-block;padding:3px 10px;border-radius:10px;line-height:1.5;background-color:${bg};font-family:${FONT};font-size:11px;font-weight:700;letter-spacing:0.02em;color:${fg};">${tag}</span></div>`;
}

/**
 * Araç kartları — her satırda markanın kare simgelerini anımsatan mavi bir rozet
 * (2-3 harflik kısa yazı; görsel gerektirmez, görseller kapalıyken de görünür),
 * başlık, tek cümlelik açıklama ve isteğe bağlı küçük etiket ("Cihazında çalışır").
 */
export function toolTiles(
  items: ReadonlyArray<{ badge: string; title: string; text: string; tag?: string }>,
): string {
  const c = EMAIL_COLORS;
  const shades = ["#1e40af", "#1d4ed8", "#2563eb"];
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin:10px 0 4px;border-collapse:separate;border-spacing:0 10px;">
    ${items
      .map(
        (it, i) => `<tr>
      <td class="em-soft" style="padding:14px 16px;background-color:${c.soft};border:1px solid ${c.line};border-radius:12px;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:100%;">
          <tr>
            <td style="width:56px;vertical-align:top;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
                <td align="center" bgcolor="${shades[i % shades.length]}" style="width:44px;height:44px;background-color:${shades[i % shades.length]};border-radius:12px;font-family:${FONT};font-size:13px;font-weight:800;letter-spacing:0.02em;color:#ffffff;">${it.badge}</td>
              </tr></table>
            </td>
            <td style="vertical-align:top;">
              <div class="em-ink" style="font-family:${FONT};font-size:16px;font-weight:800;line-height:1.35;color:${c.ink};">${it.title}</div>
              <div class="em-text" style="margin-top:3px;font-family:${FONT};font-size:14px;line-height:1.6;color:${c.body};">${it.text}</div>
              ${it.tag ? tagPill(it.tag) : ""}
            </td>
          </tr>
        </table>
      </td>
    </tr>`,
      )
      .join("")}
  </table>`;
}

/**
 * Doluluk çubuğu — "Bu ay 212 / 250 işlem" gibi bir sayacı gösterir.
 * Çubuk iki hücreli tablo olarak çizilir (genişlik yüzdesi); görsel/CSS desteği gerektirmez.
 */
export function progressMeter(opts: { used: number; total: number; label: string; valueText: string }): string {
  const c = EMAIL_COLORS;
  const pct = Math.max(2, Math.min(100, Math.round((opts.used / Math.max(1, opts.total)) * 100)));
  const rest = 100 - pct;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" class="em-soft" style="width:100%;margin:6px 0 10px;border-collapse:separate;background-color:${c.soft};border:1px solid ${c.line};border-radius:12px;">
    <tr><td style="padding:16px 18px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:100%;">
        <tr>
          <td class="em-muted" style="font-family:${FONT};font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:${c.muted};">${opts.label}</td>
          <td align="right" class="em-ink" style="font-family:${FONT};font-size:16px;font-weight:800;color:${c.ink};">${opts.valueText}</td>
        </tr>
      </table>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin-top:10px;border-collapse:separate;">
        <tr>
          <td width="${pct}%" height="10" bgcolor="${c.accent}" style="width:${pct}%;height:10px;line-height:10px;font-size:0;background-color:${c.accent};border-radius:6px;">&nbsp;</td>
          ${rest > 0 ? `<td width="${rest}%" height="10" bgcolor="#e2e8f0" style="width:${rest}%;height:10px;line-height:10px;font-size:0;background-color:#e2e8f0;border-radius:6px;">&nbsp;</td>` : ""}
        </tr>
      </table>
    </td></tr>
  </table>`;
}

/** Güven notu (ör. "Dosyan cihazından çıkmaz") — küçük, ikincil; YALNIZ doğru olan araçlar için kullanılır. */
export function trustNote(text: string): string {
  return `<p class="em-muted em-line" style="margin:18px 0 0;padding-top:14px;border-top:1px solid ${EMAIL_COLORS.line};font-family:${FONT};font-size:13px;line-height:1.65;color:${EMAIL_COLORS.muted};">${text}</p>`;
}
