import { env } from "../../config/env.js";
import { prisma } from "../../lib/prisma.js";
import { escapeHtml, htmlToPlainText } from "../../lib/email-html.js";
import {
  renderCorporateEmail,
  ctaButton,
  commercialSubject,
  calloutBox,
  detailTable,
  progressMeter,
  toolTiles,
  trustNote,
  para,
} from "../../lib/email-layout.js";
import { assertCommercialConsent } from "../../lib/commercial-email-gate.js";
import { sendMail } from "../../lib/mailer.js";
import { greetingHtml, type Locale } from "../../lib/email-i18n.js";
import { DEVICE_PROCESSING_MAX_MB } from "../../lib/plan-catalogue.js";
import { livePlanLimits } from "../../lib/live-plan-limits.js";
import { unsubscribeUrlFor } from "../email/email-unsubscribe.service.js";
import { logAutomationEmailAudit } from "../admin/admin-audit.service.js";
import { emailUtm, withUtm } from "../../lib/utm.js";

/**
 * KULLANICI YOLCULUĞU E-POSTALARI (yeni, panelde varsayılan KAPALI).
 *
 *  - plan_upsell : Başlangıç planında ayın %80'ine ulaşana "Plus ne verir" (karşılaştırma tablosu)
 *  - paid_winback: ücretli planı bitip ücretsize dönene, 7 gün sonra tek e-posta
 *  - reengage    : 45 gündür girmeyene tek seferlik geri çağırma
 *
 * Üçü de TİCARİ İLETİDİR: yalnız izinli ve çıkmamış kullanıcıya (tek kapı:
 * commercial-email-gate), tek tıkla çıkış bağlantısı + RFC 8058 başlıkları ile gider.
 * Her cümle plan kataloğundaki gerçek sayılardan üretilir; olmayan indirim/vaat yazılmaz.
 */

export type JourneyKind = "plan_upsell" | "paid_winback" | "reengage";

/** Pazarlama sayılan denetim kaydı önekleri (haftalık sıklık sınırı bunları sayar). */
export const MARKETING_AUDIT_PREFIXES = [
  "email.campaign.",
  "email.lifecycle.",
  "email.limit_reached.",
  "email.checkout_recovery.",
  "email.journey.",
] as const;

/** Aynı kişiye 7 günde en çok bu kadar pazarlama e-postası (yeni yolculuk e-postaları için). */
export const WEEKLY_MARKETING_CAP = 2;

/** Bu kullanıcıya şimdi yeni bir pazarlama e-postası gidebilir mi? (son 7 gün < sınır) */
export async function withinWeeklyMarketingCap(userId: string, now = new Date()): Promise<boolean> {
  const since = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  const count = await prisma.adminAuditLog.count({
    where: {
      targetKey: userId,
      createdAt: { gte: since },
      OR: MARKETING_AUDIT_PREFIXES.map((p) => ({ action: { startsWith: p } })),
    },
  });
  return count < WEEKLY_MARKETING_CAP;
}

export type JourneyMail = { subject: string; html: string; text: string; ctaUrl: string };

type Common = { name: string; locale: Locale; unsubscribeUrl: string };

const site = () => env.FRONTEND_ORIGIN.replace(/\/$/, "");
const nf = (n: number, tr: boolean) => n.toLocaleString(tr ? "tr-TR" : "en-US");

function shell(args: {
  tr: boolean;
  eyebrow: string;
  title: string;
  intro: string;
  preheader: string;
  body: string;
  footer: string;
  unsubscribeUrl: string;
  locale: Locale;
}): string {
  return renderCorporateEmail({
    eyebrow: args.eyebrow,
    title: args.title,
    intro: args.intro,
    bodyHtml: args.body,
    footerText: args.footer,
    productName: env.SMTP_FROM_NAME,
    unsubscribeUrl: args.unsubscribeUrl,
    preheader: escapeHtml(args.preheader),
    locale: args.locale,
  });
}

/** Başlangıç → Plus: aylık işlem hakkının büyük kısmını kullanana. */
export function buildPlanUpsellEmail(v: Common & { used: number; total: number; upgradeUrl?: string }): JourneyMail {
  const tr = v.locale === "tr";
  const S = livePlanLimits().STARTER;
  const P = livePlanLimits().PLUS;
  const ctaUrl = withUtm(v.upgradeUrl || `${site()}/workspace?upgrade=1`, emailUtm("baslangic-plus"));
  const pct = Math.round((v.used / Math.max(1, v.total)) * 100);
  const compare = detailTable([
    {
      label: tr ? "Aylık sunucu işlemi" : "Monthly server operations",
      value: `${nf(S.monthlyOperationLimit, tr)} <span style="color:#94a3b8;">&rarr;</span> <strong>${nf(P.monthlyOperationLimit, tr)}</strong>`,
    },
    {
      label: tr ? "Günlük sınır" : "Daily limit",
      value: `${S.dailyOperationLimit ?? (tr ? "yok" : "none")} <span style="color:#94a3b8;">&rarr;</span> <strong>${tr ? "yok" : "none"}</strong>`,
    },
    {
      label: tr ? "Dosya boyutu" : "File size",
      value: `${S.fileSizeLimitMB} MB <span style="color:#94a3b8;">&rarr;</span> <strong>${P.fileSizeLimitMB} MB</strong>`,
    },
    {
      label: tr ? "Yapay zekâ işlemi" : "AI operations",
      value: `${S.aiMonthlyCredits} <span style="color:#94a3b8;">&rarr;</span> <strong>${P.aiMonthlyCredits}</strong> ${tr ? "/ ay" : "/ month"}`,
    },
  ]);
  const body = `
    ${para(greetingHtml(v.locale, v.name))}
    ${progressMeter({
      used: v.used,
      total: v.total,
      label: tr ? "Bu ay sunucu işlemi" : "Server operations this month",
      valueText: `${v.used} / ${v.total}`,
    })}
    ${para(
      tr
        ? `Bu ayki Başlangıç hakkınızın %${pct}'ini kullandınız. Hak yeni ayda yenilenir; ihtiyacınız bunu aşıyorsa Plus'ta neyin değiştiğini aşağıda sayılarla yazdık:`
        : `You have used ${pct}% of this month's Starter allowance. It renews next month; if you need more, here is exactly what changes with Plus:`,
    )}
    ${compare}
    <div style="height:10px;line-height:10px;font-size:0;">&nbsp;</div>
    ${para(tr ? "Abonelik kendiliğinden yenilenmez; fiyat planlar sayfasındadır." : "Subscriptions never renew automatically; the price is on the plans page.")}
    ${ctaButton(ctaUrl, tr ? "Plus'u inceleyin" : "See Plus")}
  `;
  const html = shell({
    tr,
    eyebrow: tr ? "Aylık hak" : "Monthly allowance",
    title: tr ? "Başlangıç hakkınız dolmak üzere" : "Your Starter allowance is almost used",
    intro: tr ? `Bu ay ${v.used} / ${v.total} işlem kullandınız.` : `You have used ${v.used} of ${v.total} operations this month.`,
    preheader: tr ? `Plus'ta ayda ${nf(P.monthlyOperationLimit, tr)} işlem var, günlük sınır yok.` : `Plus has ${nf(P.monthlyOperationLimit, tr)} operations a month and no daily limit.`,
    body,
    footer: tr ? "Bu e-postayı kayıtlı kullanıcı olarak alıyorsunuz." : "You are receiving this as a registered user.",
    unsubscribeUrl: v.unsubscribeUrl,
    locale: v.locale,
  });
  return {
    subject: commercialSubject(
      tr ? `Bu ay ${v.used} / ${v.total} işlem kullandınız: Plus ne veriyor?` : `You've used ${v.used} / ${v.total} operations: what does Plus add?`,
      v.locale,
    ),
    html,
    text: htmlToPlainText(html),
    ctaUrl,
  };
}

/** Ücretli plan bittikten ~7 gün sonra, tek seferlik geri dönüş e-postası. */
export function buildPaidWinbackEmail(
  v: Common & { planLabel: string; couponCode?: string },
): JourneyMail {
  const tr = v.locale === "tr";
  const F = livePlanLimits().FREE;
  const plan = escapeHtml(v.planLabel);
  const coupon = (v.couponCode ?? "").trim();
  const base = `${site()}/workspace?upgrade=1`;
  const ctaUrl = withUtm(coupon ? `${base}&coupon=${encodeURIComponent(coupon)}` : base, emailUtm("geri-kazanim-ucretli"));
  const tiles = toolTiles([
    {
      badge: "PDF",
      title: tr ? "Cihazınızda çalışan araçlar" : "Tools that run on your device",
      text: tr
        ? "Birleştirme, bölme, döndürme, sayfa silme ve sıralama, görselden PDF: ücretsiz hesapta da sınırsız."
        : "Merge, split, rotate, delete and reorder pages, image to PDF: unlimited on a free account too.",
      tag: tr ? "Cihazınızda çalışır" : "Runs on your device",
    },
    {
      badge: "MB",
      title: tr ? "Sunucu işlemleri" : "Server operations",
      text: tr
        ? `Günde ${F.dailyOperationLimit}, ayda ${F.monthlyOperationLimit} işlem; dosya boyutu ${F.fileSizeLimitMB} MB'a kadar.`
        : `${F.dailyOperationLimit} a day, ${F.monthlyOperationLimit} a month; files up to ${F.fileSizeLimitMB} MB.`,
    },
    {
      badge: "AI",
      title: tr ? "Yapay zekâ araçları" : "AI tools",
      text: tr
        ? "Plan ya da satın alınmış kredi gerekir; ücretsiz hesapta kayıtta tanımlanan hediye işlemler dışında kapalıdır."
        : "These need a plan or purchased credits; on a free account only the gift operations given at sign-up are available.",
    },
  ]);
  const couponHtml = coupon
    ? calloutBox(
        tr ? "Kupon kodunuz hazır" : "Your coupon code",
        `<span style="font-size:20px;font-weight:800;letter-spacing:0.12em;">${escapeHtml(coupon)}</span><br>${tr ? "Butona basınca ödeme ekranında kendiliğinden uygulanır." : "It is applied automatically on the payment screen when you use the button."}`,
      )
    : "";
  const body = `
    ${para(greetingHtml(v.locale, v.name))}
    ${para(
      tr
        ? `${plan} planınız sona erdi ve hesabınız ücretsiz plana döndü. Hesabınız ve araçlar yerinde; şu an ücretsiz planda olanlar şunlar:`
        : `Your ${plan} plan has ended and your account is back on the free plan. Your account and tools are still here; this is what the free plan includes:`,
    )}
    ${tiles}
    ${couponHtml}
    ${coupon ? '<div style="height:14px;line-height:14px;font-size:0;">&nbsp;</div>' : ""}
    ${para(tr ? "İhtiyacınız artarsa planlara dönebilirsiniz. Abonelik kendiliğinden yenilenmez." : "If your needs grow you can come back to a plan. Subscriptions never renew automatically.")}
    ${ctaButton(ctaUrl, tr ? "Planlara bakın" : "See the plans")}
  `;
  const html = shell({
    tr,
    eyebrow: tr ? "Hesap" : "Account",
    title: tr ? `${v.planLabel} planınız sona erdi` : `Your ${v.planLabel} plan has ended`,
    intro: tr ? "Hesabınız ücretsiz planda devam ediyor." : "Your account continues on the free plan.",
    preheader: tr ? "Cihazınızda çalışan araçlar sınırsız kalıyor. İsterseniz planlara dönebilirsiniz." : "Tools that run on your device stay unlimited. You can return to a plan if you like.",
    body,
    footer: tr ? "Bu e-postayı kayıtlı kullanıcı olarak alıyorsunuz." : "You are receiving this as a registered user.",
    unsubscribeUrl: v.unsubscribeUrl,
    locale: v.locale,
  });
  return {
    subject: commercialSubject(
      tr ? `${v.planLabel} planınız sona erdi: hesabınızda neler kaldı?` : `Your ${v.planLabel} plan ended: what is still on your account?`,
      v.locale,
    ),
    html,
    text: htmlToPlainText(html),
    ctaUrl,
  };
}

/** 45 gündür girmeyen kullanıcıya tek seferlik, ticari baskısız geri çağırma. */
export function buildReengageEmail(v: Common): JourneyMail {
  const tr = v.locale === "tr";
  const path = (p: string) => `${site()}${tr ? "" : "/en"}${p}`;
  const ctaUrl = withUtm(path("/tools/merge-pdf"), emailUtm("geri-cagirma"));
  const tiles = toolTiles([
    {
      badge: "PDF",
      title: tr ? "Birleştir" : "Merge",
      text: tr ? "Birden çok dosyayı tek PDF'te toplayın." : "Combine several files into one PDF.",
      tag: tr ? "Cihazınızda çalışır" : "Runs on your device",
    },
    {
      badge: tr ? "BÖL" : "CUT",
      title: tr ? "Böl, sayfa sil ve sırala" : "Split, delete and reorder pages",
      text: tr ? "Gereksiz sayfaları atın, sırayı düzeltin, parçalara ayırın." : "Drop pages you don't need, fix the order, break a file into parts.",
      tag: tr ? "Cihazınızda çalışır" : "Runs on your device",
    },
    {
      badge: "IMG",
      title: tr ? "Görselden PDF" : "Image to PDF",
      text: tr ? "Fotoğrafları ve taramaları tek bir PDF'e çevirin." : "Turn photos and scans into a single PDF.",
      tag: tr ? "Cihazınızda çalışır" : "Runs on your device",
    },
  ]);
  const body = `
    ${para(greetingHtml(v.locale, v.name))}
    ${para(
      tr
        ? "Bir süredir uğramadınız. Elinizde bir PDF varsa hesabınız hazır; aşağıdaki araçlar ücretsiz hesapta da sınırsız ve hak harcamıyor:"
        : "It has been a while. If you have a PDF to deal with, your account is ready; the tools below are unlimited on a free account and use no allowance:",
    )}
    ${tiles}
    ${ctaButton(ctaUrl, tr ? "PDF Birleştir'i açın" : "Open Merge PDF")}
    ${trustNote(
      tr
        ? `Bu araçlarda dosyanız cihazınızdan çıkmaz (${DEVICE_PROCESSING_MAX_MB} MB üstü ve parolalı dosyalarda sunucu kullanılır).`
        : `With these tools your file stays on your device (files over ${DEVICE_PROCESSING_MAX_MB} MB or password-protected use the server).`,
    )}
  `;
  const html = shell({
    tr,
    eyebrow: tr ? "Sizi bekliyoruz" : "We kept your spot",
    title: tr ? "PDF işiniz mi var? Hesabınız hazır" : "Got a PDF to handle? Your account is ready",
    intro: tr ? "Üç hızlı araç, hesabınızda sizi bekliyor." : "Three quick tools are waiting in your account.",
    preheader: tr ? "Bu araçlar cihazınızda çalışır, hak harcamaz, dosyanız yüklenmez." : "These tools run on your device, use no allowance and upload nothing.",
    body,
    footer: tr ? "Bu e-postayı kayıtlı kullanıcı olarak alıyorsunuz." : "You are receiving this as a registered user.",
    unsubscribeUrl: v.unsubscribeUrl,
    locale: v.locale,
  });
  return {
    subject: commercialSubject(
      tr ? "PDF işiniz mi var? Hesabınız hazır, dosyanız cihazınızdan çıkmaz" : "Got a PDF to handle? Your account is ready, your file stays on your device",
      v.locale,
    ),
    html,
    text: htmlToPlainText(html),
    ctaUrl,
  };
}

/** Hazırlanmış e-postayı gönderir; izin kapısı + denetim kaydı (tekrar gönderimi engeller). */
export async function sendJourneyEmail(
  kind: JourneyKind,
  userId: string,
  toEmail: string,
  mail: JourneyMail,
  dedupKey: string,
): Promise<void> {
  await assertCommercialConsent(userId);
  const unsubscribeUrl = unsubscribeUrlFor(userId);
  await sendMail({ to: toEmail, subject: mail.subject, html: mail.html, text: mail.text, listUnsubscribeUrl: unsubscribeUrl });
  await logAutomationEmailAudit(`email.journey.${kind}.${dedupKey}`, userId, `Journey ${kind} → ${toEmail}`, {
    template: kind,
    dedupKey,
  });
}
