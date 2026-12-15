import { env } from "../config/env.js";
import { escapeHtml, htmlToPlainText } from "./email-html.js";
import { renderCorporateEmail, ctaButton, commercialSubject, calloutBox, checkList, sectionTitle, para, toolTiles, progressMeter } from "./email-layout.js";
import { planDefinitions } from "../modules/subscription/subscription.config.js";
import { assertCommercialConsent } from "./commercial-email-gate.js";
import { sendMail } from "./mailer.js";
import { logAutomationEmailAudit } from "../modules/admin/admin-audit.service.js";
import { emailT, greetingHtml, type Locale } from "./email-i18n.js";
import { PLAN_LIMITS } from "./plan-catalogue.js";
import { unsubscribeUrlFor } from "../modules/email/email-unsubscribe.service.js";
import { senderIdentity } from "../modules/email/sender-identity.service.js";
import { emailUtm, withUtm } from "./utm.js";
import { fillPlanTokens } from "./live-plan-limits.js";

const product = () => env.SMTP_FROM_NAME;

export function applyTemplateVars(content: string, vars: Record<string, string | number>): string {
  return content.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, k: string) => {
    const v = vars[k];
    return v === undefined || v === null ? "" : String(v);
  });
}

function stripForText(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Hoş geldin e-postası içeriği (gönderimden ayrı → önizleme ve test edilebilir).
 *
 * HUKUK NOTU: Bu e-posta işlem/hizmet iletisidir (onay kapısı yok). Bu yüzden yalnızca hesabın GERÇEKTE
 * içerdiklerini (hediye AI işlemi, günlük hak, çalışma alanı) anlatır; ücretli plana çağrı (Pro/indirim)
 * içermez. Ücretli yönlendirme yalnız onaylı (marketingConsent) yaşam döngüsü e-postalarındadır.
 */
export function buildWelcomeEmail(vars: {
  name: string;
  locale?: Locale;
  giftCredits?: number;
  dailyLimit?: number;
}): { subject: string; html: string; text: string; ctaUrl: string } {
  const locale: Locale = vars.locale ?? "tr";
  const t = emailT[locale];
  const name = escapeHtml(vars.name);
  const gift = Math.max(0, vars.giftCredits ?? 0);
  const dailyLimit = vars.dailyLimit ?? (planDefinitions.FREE.dailyLimit ?? 3);
  const ctaUrl = withUtm(`${env.FRONTEND_ORIGIN.replace(/\/$/, "")}/workspace`, emailUtm("hosgeldin"));

  const bodyHtml = `
    ${para(t.greeting(name))}
    ${gift > 0 ? calloutBox(t.welcome_gift_title(gift), t.welcome_gift_body) : ""}
    ${sectionTitle(t.welcome_section)}
    ${checkList(t.welcome_points(dailyLimit))}
    ${ctaButton(ctaUrl, t.welcome_cta)}
  `;

  const html = renderCorporateEmail({
    eyebrow: t.welcome_eyebrow,
    title: t.welcome_title,
    intro: t.welcome_intro,
    bodyHtml,
    footerText: t.welcome_footer,
    productName: product(),
    preheader: t.welcome_preheader(gift),
    locale,
  });

  const text = [
    t.welcome_title,
    "",
    ...(gift > 0 ? [t.welcome_gift_title(gift), stripForText(t.welcome_gift_body), ""] : []),
    t.welcome_section,
    ...t.welcome_points(dailyLimit).map((p) => `- ${stripForText(p)}`),
    "",
    `${t.welcome_cta}: ${ctaUrl}`,
  ].join("\n");

  return { subject: t.welcome_subject(product(), gift), html, text, ctaUrl };
}

export async function sendWelcomeEmailToUser(
  toEmail: string,
  vars: { name: string; userId: string; locale?: Locale },
): Promise<void> {
  const locale: Locale = vars.locale ?? "tr";
  const mail = buildWelcomeEmail({ name: vars.name, locale, giftCredits: env.AI_TRIAL_CREDITS });
  await sendMail({ to: toEmail, subject: mail.subject, html: mail.html, text: mail.text });
  await logAutomationEmailAudit("email.welcome", vars.userId, `Welcome email → ${toEmail}`, { template: "welcome", to: toEmail, locale });
}

/** Lifecycle drip aşamaları — dönüşmeyen FREE kullanıcılara zamanlı gönderilir. */
export type LifecycleStage = "tips" | "value" | "winback";

export async function sendLifecycleEmail(
  toEmail: string,
  vars: {
    name: string;
    userId: string;
    stage: LifecycleStage;
    ctaUrl: string;
    couponCode?: string;
    locale?: Locale;
  },
): Promise<void> {
  // Ticari ileti → gönderim anında izin kapısı. Job katmanı da filtreliyor;
  // bu ikinci savunma, yeni bir çağıran filtreyi unutursa devreye girer.
  await assertCommercialConsent(vars.userId);

  const locale: Locale = vars.locale ?? "tr";
  const t = emailT[locale];
  const name = escapeHtml(vars.name);
  const ctaUrl = withUtm(
    vars.ctaUrl || `${env.FRONTEND_ORIGIN.replace(/\/$/, "")}/workspace`,
    emailUtm(`yasam-dongusu-${vars.stage}`),
  );
  const stage = vars.stage;
  const lc = t.lifecycle[stage] as {
    eyebrow: string;
    title: string;
    intro: string;
    body: string;
    bullets?: readonly string[];
    couponLabel?: string;
    cta: string;
    footer: string;
    subject: (product: string) => string;
  };

  // Win-back: kupon varsa indirim bloğu ekle, yoksa değer-odaklı kalır.
  const couponBlock =
    stage === "winback" && vars.couponCode
      ? calloutBox(lc.couponLabel ?? "", `<span style="font-size:22px;font-weight:700;letter-spacing:0.12em;color:#312e81;">${escapeHtml(vars.couponCode)}</span>`)
      : "";

  const bodyHtml = `
    ${para(t.greeting(name))}
    ${para(fillPlanTokens(lc.body, locale))}
    ${lc.bullets ? checkList(lc.bullets.map((b) => fillPlanTokens(b, locale))) : ""}
    ${couponBlock}
    ${ctaButton(ctaUrl, lc.cta)}
  `;
  // Pazarlama e-postası → hukuki olarak abonelikten çıkış yolu ZORUNLU
  // (GDPR/CASL/CAN-SPAM/6563). Token'lı gerçek https endpoint (tek-tık uyumlu).
  const unsubscribeUrl = unsubscribeUrlFor(vars.userId);
  const html = renderCorporateEmail({
    eyebrow: lc.eyebrow,
    title: lc.title,
    intro: lc.intro,
    bodyHtml,
    footerText: lc.footer,
    productName: product(),
    unsubscribeUrl,
    locale,
  });

  const subject = commercialSubject(lc.subject(product()), locale);
  await sendMail({ to: toEmail, subject, html, text: stripForText(`${vars.name} — ${ctaUrl}`), listUnsubscribeUrl: unsubscribeUrl });
  await logAutomationEmailAudit(`email.lifecycle.${stage}`, vars.userId, `Lifecycle ${stage} → ${toEmail}`, {
    template: `lifecycle_${stage}`,
    ctaUrl,
    couponCode: vars.couponCode ?? null,
    locale,
  });
}

/**
 * Checkout recovery — ödeme adımında yarıda kalmış yükseltmeyi geri kazanma.
 *
 * TİCARİ İLETİDİR, işlem e-postası DEĞİLDİR. Kodda daha önce "transactional"
 * diye nitelenmişti; gerekçe kullanıcının satın almayı kendi başlatmış
 * olmasıydı. Ticari İletişim Yönetmeliği md.6 buna izin vermiyor: devam eden
 * üyelik/tahsilat bildirimleri onaysız gönderilebilir, ANCAK içlerinde mal
 * veya hizmet özendirilemez. Bu e-posta "yükselttiğinde yapay zekâ araçları
 * açılır" diyor ve yükseltmeye çağırıyor — tanım gereği özendirme.
 *
 * Dedup: audit action'ı checkoutId içerir → aynı terk için tekrar gönderilmez.
 */
export function buildCheckoutRecoveryEmail(vars: {
  name: string;
  planLabel: string;
  ctaUrl: string;
  unsubscribeUrl: string;
  locale?: Locale;
}): { subject: string; html: string; text: string } {
  const unsubscribeUrl = vars.unsubscribeUrl;
  const locale: Locale = vars.locale ?? "tr";
  const t = emailT[locale];
  const tr = locale === "tr";
  const plan = escapeHtml(vars.planLabel);

  const eyebrow = tr ? "Yarım kalan ödeme" : "Unfinished payment";
  const title = tr ? "Plan geçişiniz yarım kaldı" : "Your plan change was left half-way";
  const intro = tr
    ? `${plan} planına geçişinizi tamamlamadınız.`
    : `You didn't finish switching to ${plan}.`;
  const p1 = tr
    ? `${plan} planına geçiş ödeme adımında yarıda kaldı. Hesabınızdan hiçbir ödeme alınmadı.`
    : `Your switch to ${plan} stopped at the payment step. Nothing was charged to you.`;
  const p2 = tr
    ? "Plan; dosya boyutu sınırını, aylık işlem hakkını ve yapay zekâ hakkını artırır. Ayrıntılar planlar sayfasındadır. Abonelik kendiliğinden yenilenmez."
    : "A plan raises your file size limit, monthly operations and AI allowance. Details are on the plans page. Subscriptions never renew automatically.";
  const cta = tr ? "Kaldığınız yerden devam edin" : "Pick up where you left off";

  const bodyHtml = `
    ${para(greetingHtml(locale, vars.name))}
    ${calloutBox(tr ? "Ödeme alınmadı" : "No payment was taken", p1)}
    <div style="height:14px;line-height:14px;font-size:0;">&nbsp;</div>
    ${para(p2)}
    ${ctaButton(vars.ctaUrl, cta)}
  `;
  const html = renderCorporateEmail({
    eyebrow,
    title,
    intro,
    bodyHtml,
    footerText: t.newsletter_footer,
    productName: product(),
    unsubscribeUrl,
    preheader: tr ? "Ödeme alınmadı. İsterseniz kaldığınız yerden devam edebilirsiniz." : "Nothing was charged. You can continue whenever you like.",
    locale,
  });
  const subject = commercialSubject(
    tr ? `${vars.planLabel} planına geçişiniz yarım kaldı` : `Your switch to ${vars.planLabel} was left half-way`,
    locale,
  );
  return { subject, html, text: htmlToPlainText(html) };
}

export async function sendCheckoutRecoveryEmail(
  toEmail: string,
  vars: { name: string; userId: string; checkoutId: string; planLabel: string; ctaUrl: string; locale?: Locale },
): Promise<void> {
  await assertCommercialConsent(vars.userId);
  const locale: Locale = vars.locale ?? "tr";
  const unsubscribeUrl = unsubscribeUrlFor(vars.userId);
  const { subject, html, text } = buildCheckoutRecoveryEmail({ name: vars.name, planLabel: vars.planLabel, ctaUrl: vars.ctaUrl, unsubscribeUrl, locale });
  await sendMail({ to: toEmail, subject, html, text, listUnsubscribeUrl: unsubscribeUrl });
  await logAutomationEmailAudit(`email.checkout_recovery.${vars.checkoutId}`, vars.userId, `Checkout recovery → ${toEmail}`, {
    template: "checkout_recovery",
    checkoutId: vars.checkoutId,
    planLabel: vars.planLabel,
    locale,
  });
}

/**
 * "Aylık limitine ulaştın" — FREE kullanıcı aylık ücretsiz işlem hakkını bitirdiğinde
 * (güçlü satın-alma sinyali) gönderilen davranış-tetikli yükseltme e-postası. Uygulamada
 * değilken onu geri getirir. Sıkı opt-in (job katmanında marketingConsent) + unsubscribe.
 */
export function buildLimitReachedEmail(vars: {
  name: string;
  ctaUrl: string;
  unsubscribeUrl: string;
  locale?: Locale;
}): { subject: string; html: string; text: string } {
  const unsubscribeUrl = vars.unsubscribeUrl;
  const locale: Locale = vars.locale ?? "tr";
  const t = emailT[locale];
  const tr = locale === "tr";

  const F = PLAN_LIMITS.FREE;
  const S = PLAN_LIMITS.STARTER;
  const P = PLAN_LIMITS.PLUS;
  const R = PLAN_LIMITS.PRO;
  const nf = (n: number) => n.toLocaleString(tr ? "tr-TR" : "en-US");
  const eyebrow = tr ? "Aylık hak" : "Monthly allowance";
  const title = tr ? "Bu ayki ücretsiz hakkınız doldu" : "Your free allowance for this month is used";
  const intro = tr
    ? "Cihazınızda çalışan araçlar açık kalmaya devam ediyor."
    : "The tools that run on your device stay available.";
  const meter = progressMeter({
    used: F.monthlyOperationLimit,
    total: F.monthlyOperationLimit,
    label: tr ? "Bu ay sunucu işlemi" : "Server operations this month",
    valueText: `${F.monthlyOperationLimit} / ${F.monthlyOperationLimit}`,
  });
  const p1 = tr
    ? "Hakkınız yeni ayda yenilenir. Birleştirme, bölme, döndürme, sayfa silme ve sıralama ile görselden PDF cihazınızda çalışır ve hak tüketmez; bunlara kaldığınız yerden devam edebilirsiniz."
    : "Your allowance renews next month. Merge, split, rotate, delete and reorder pages and image to PDF run on your device and use no allowance, so you can keep going with them.";
  const p2 = tr
    ? "Bu ay daha fazla sunucu işlemi gerekiyorsa seçenekler şunlar:"
    : "If you need more server operations this month, here are the options:";
  const tiles = toolTiles([
    {
      badge: tr ? "BAŞ" : "STR",
      title: tr ? "Başlangıç" : "Starter",
      text: tr
        ? `Ayda ${nf(S.monthlyOperationLimit)} sunucu işlemi, günde ${S.dailyOperationLimit}.`
        : `${nf(S.monthlyOperationLimit)} server operations a month, ${S.dailyOperationLimit} a day.`,
    },
    {
      badge: "PLUS",
      title: "Plus",
      text: tr
        ? `Ayda ${nf(P.monthlyOperationLimit)} sunucu işlemi, günlük sınır yok.`
        : `${nf(P.monthlyOperationLimit)} server operations a month, no daily limit.`,
    },
    {
      badge: "PRO",
      title: "Pro",
      text: tr
        ? `Ayda ${nf(R.monthlyOperationLimit)} sunucu işlemi, günlük sınır yok; toplu işlem ve API erişimi.`
        : `${nf(R.monthlyOperationLimit)} server operations a month, no daily limit; batch processing and API access.`,
    },
  ]);
  const cta = tr ? "Planları görün" : "View plans";

  const bodyHtml = `
    ${para(greetingHtml(locale, vars.name))}
    ${meter}
    ${para(p1)}
    ${para(p2)}
    ${tiles}
    ${para(tr ? "Abonelik kendiliğinden yenilenmez." : "Subscriptions never renew automatically.")}
    ${ctaButton(vars.ctaUrl, cta)}
  `;
  const html = renderCorporateEmail({
    eyebrow,
    title,
    intro,
    bodyHtml,
    footerText: t.newsletter_footer,
    productName: product(),
    unsubscribeUrl,
    preheader: tr
      ? "Hak yeni ayda yenilenir. Cihazınızda çalışan araçlar hak tüketmez, kullanmaya devam edebilirsiniz."
      : "Your allowance renews next month. Tools that run on your device use none of it.",
    locale,
  });
  const subject = commercialSubject(
    tr ? "Bu ayki ücretsiz işlem hakkınız doldu" : "Your free monthly allowance is used up",
    locale,
  );
  return { subject, html, text: htmlToPlainText(html) };
}

export async function sendLimitReachedEmail(
  toEmail: string,
  vars: { name: string; userId: string; periodKey: string; ctaUrl: string; locale?: Locale },
): Promise<void> {
  await assertCommercialConsent(vars.userId);
  const locale: Locale = vars.locale ?? "tr";
  const unsubscribeUrl = unsubscribeUrlFor(vars.userId);
  const { subject, html, text } = buildLimitReachedEmail({ name: vars.name, ctaUrl: vars.ctaUrl, unsubscribeUrl, locale });
  await sendMail({ to: toEmail, subject, html, text, listUnsubscribeUrl: unsubscribeUrl });
  await logAutomationEmailAudit(`email.limit_reached.${vars.periodKey}`, vars.userId, `Limit reached → ${toEmail}`, {
    template: "limit_reached",
    periodKey: vars.periodKey,
    locale,
  });
}

/**
 * Yönetim panelinden elle gönderilen toplu duyuru.
 *
 * TİCARİ İLETİDİR: İçeriğini yönetici yazar ve içinde tanıtım/kampanya olduğu
 * varsayılmalıdır. Bu yüzden alıcının onayı çağıran tarafta (yalnız izinli
 * listeye sorgu) VE burada (gönderim anında kapı) iki kez doğrulanır.
 *
 * NEDEN userId ZORUNLU: Önceden çıkış yolu olarak "bize e-posta atın" bağlantısı
 * konuyordu; ret elle işlenmek zorundaydı ve tek-tık çıkış başlığı hiç yoktu.
 * Kişiye özel token'lı çıkış için kullanıcı kimliği şart.
 */
export async function sendMassCampaignEmail(
  userId: string,
  toEmail: string,
  subject: string,
  bodyHtml: string,
  sampleVars: { name: string; credits: number; email: string },
  locale: Locale = "tr",
): Promise<void> {
  // Gönderim anındaki son kontrol: liste çekildikten sonra çıkmış olabilir.
  await assertCommercialConsent(userId);

  const t = emailT[locale];
  const safe = {
    name: escapeHtml(sampleVars.name),
    email: escapeHtml(sampleVars.email),
    credits: String(sampleVars.credits),
  };
  const safeSubject = applyTemplateVars(subject, safe);
  const inner = applyTemplateVars(bodyHtml, safe);
  const unsubscribeUrl = unsubscribeUrlFor(userId);
  const wrapped = renderCorporateEmail({
    eyebrow: t.newsletter_eyebrow,
    title: t.newsletter_title,
    intro: " ",
    bodyHtml: `<div style="font-size:15px;line-height:1.75;color:#334155;">${inner}</div>`,
    footerText: t.newsletter_footer,
    productName: product(),
    unsubscribeUrl,
    locale,
  });
  await sendMail({
    to: toEmail,
    subject: commercialSubject(safeSubject, locale),
    html: wrapped,
    text: htmlToPlainText(wrapped),
    listUnsubscribeUrl: unsubscribeUrl,
    // "Bu e-postayı yanıtlayın" cümlesi doğru olsun: yanıt, gönderen kimliğindeki iletişim adresine gider.
    ...(senderIdentity().contactEmail ? { replyTo: senderIdentity().contactEmail } : {}),
  });
}
