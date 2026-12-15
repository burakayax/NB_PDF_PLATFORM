import { MAIL_SITE } from "./campaignTemplates";

/**
 * E-POSTA ÖNİZLEME BELGESİ — panelde "gönderince alıcı ne görecek" sorusunun cevabı.
 * Gerçek e-postanın sarmalayıcısını (mavi üst bant, içerik, alt bilgi, abonelikten çık satırı) sadeleştirilmiş
 * hâliyle çizer; koyu istemci kuralları gerçek sarmalayıcıyla aynı sınıf adlarını kullanır.
 * Ekran görüntüleri canlı siteye henüz yüklenmemiş olabilir; önizlemede bulunduğumuz sitenin /email/ klasöründen okunur.
 */
const DARK_RULES = `
  .em-bg { background-color: #0b1220 !important; }
  .em-card { background-color: #111a2e !important; }
  .em-ink { color: #f1f5f9 !important; }
  .em-text { color: #cbd5e1 !important; }
  .em-muted { color: #94a3b8 !important; }
  .em-soft { background-color: #0f172a !important; border-color: #243047 !important; }
  .em-line { border-color: #243047 !important; }
  .em-link { color: #93c5fd !important; }
`;

export function sampleFill(text: string): string {
  return text.replace(/\{\{\s*name\s*\}\}/g, "Ayşe").replace(/\{\{\s*email\s*\}\}/g, "ayse@ornek.com").replace(/\{\{\s*credits\s*\}\}/g, "0");
}

export function buildEmailPreviewDoc(opts: { subject: string; html: string; dark: boolean; origin: string }): string {
  const body = sampleFill(opts.html).split(`${MAIL_SITE}/email/`).join(`${opts.origin}/email/`);
  const dark = opts.dark ? DARK_RULES : "";
  return `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  body{margin:0;padding:0;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;}
  @media (max-width: 620px){ .em-pad{padding-left:22px !important;padding-right:22px !important;} .em-outer{padding:12px 8px !important;} .em-btn-link{padding-left:12px !important;padding-right:12px !important;} }
  ${dark}
</style></head>
<body class="em-bg" style="margin:0;padding:0;background-color:#f1f5f9;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="em-bg" style="background-color:#f1f5f9;border-collapse:collapse;">
<tr><td align="center" class="em-outer" style="padding:20px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" class="em-card" style="max-width:600px;width:100%;background:#ffffff;border-radius:16px;border-collapse:separate;overflow:hidden;">
<tr><td class="em-pad" bgcolor="#1d4ed8" style="background-color:#1d4ed8;background-image:linear-gradient(135deg,#1e3a8a 0%,#1d4ed8 55%,#4f46e5 100%);padding:22px 36px 28px;">
  <div style="font-size:17px;font-weight:800;color:#ffffff;letter-spacing:0.02em;">PDF PLATFORM</div>
  <div style="margin:20px 0 0;font-size:12px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#bfdbfe;">Bülten</div>
  <div style="margin:8px 0 0;font-size:26px;font-weight:800;line-height:1.2;color:#ffffff;">Ekibimizden mesaj</div>
</td></tr>
<tr><td class="em-pad" style="padding:28px 36px 34px;font-size:15px;line-height:1.75;color:#334155;">${body}</td></tr>
<tr><td class="em-pad em-soft em-line" style="padding:20px 36px 24px;border-top:1px solid #e2e8f0;background-color:#f8fafc;">
  <div class="em-muted" style="font-size:12px;line-height:1.6;color:#64748b;">Bu e-postayı kayıtlı kullanıcı olarak alıyorsunuz.</div>
  <div class="em-muted" style="margin-top:10px;font-size:12px;line-height:1.6;color:#64748b;">Bu bir tanıtım e-postasıdır. <a class="em-link" href="#" style="color:#1d4ed8;font-weight:700;">E-posta aboneliğinden çık</a>.</div>
</td></tr>
</table></td></tr></table></body></html>`;
}
