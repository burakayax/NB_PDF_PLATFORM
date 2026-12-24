import type { EmailCampaign } from "@prisma/client";
import { prisma } from "../../lib/prisma.js";
import { env } from "../../config/env.js";
import { escapeHtml } from "../../lib/email-html.js";
import { renderCorporateEmail, ctaButton, commercialSubject, featureRows, toolTiles, trustNote } from "../../lib/email-layout.js";
import { htmlToPlainText } from "../../lib/email-html.js";
import { assertNoUnfilledPlaceholders } from "../../lib/email-placeholders.js";
import { assertCommercialConsent } from "../../lib/commercial-email-gate.js";
import { sendMail } from "../../lib/mailer.js";
import { emailT, type Locale } from "../../lib/email-i18n.js";
import { unsubscribeUrlFor } from "./email-unsubscribe.service.js";
import { emailUtm, withUtm } from "../../lib/utm.js";
import { DEVICE_PROCESSING_MAX_MB } from "../../lib/plan-catalogue.js";
import { fillPlanTokens, livePlanLimitsDefaults, refreshLivePlanLimits } from "../../lib/live-plan-limits.js";
import { greetingHtml } from "../../lib/email-i18n.js";

/** Satır içi biçim: **kalın** (önce kaçışlanır, sonra işaretlenir). */
function inlineMd(raw: string): string {
  return escapeHtml(raw).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
}

/**
 * Admin gövdesini güvenli HTML'e çevirir. Çift satır = yeni blok. Blok türleri:
 *  - "[PDF] **Başlık** — açıklama | etiket" satırları → araç kartları (rozet + başlık + açıklama + etiket)
 *  - "**Başlık** — açıklama" satırları (2+ satır) → numaralı özellik satırları
 *  - "> metin" → küçük güven notu
 *  - diğerleri → paragraf
 */
function bodyToHtml(body: string): string {
  const tileRe = /^\[(.{1,5})\]\s*\*\*(.+?)\*\*\s*[—-]\s*(.+?)(?:\s*\|\s*(.+))?$/;
  return body
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
      if (lines.every((l) => l.startsWith("> "))) {
        return trustNote(inlineMd(lines.map((l) => l.slice(2)).join(" ")));
      }
      const tiles = lines.map((l) => tileRe.exec(l));
      if (tiles.every(Boolean)) {
        return toolTiles(
          tiles.map((m) => ({
            badge: escapeHtml(m![1]),
            title: escapeHtml(m![2]),
            text: inlineMd(m![3]),
            tag: m![4] ? escapeHtml(m![4]) : undefined,
          })),
        );
      }
      const parsed = lines.map((l) => /^\*\*(.+?)\*\*\s*[—-]\s*(.+)$/.exec(l));
      if (lines.length >= 2 && parsed.every(Boolean)) {
        return featureRows(parsed.map((m) => ({ title: escapeHtml(m![1]), text: inlineMd(m![2]) })));
      }
      const safe = inlineMd(block).replace(/\n/g, "<br>");
      return `<p class="em-text" style="margin:0 0 14px;font-size:15px;line-height:1.75;color:#334155;">${safe}</p>`;
    })
    .join("");
}

function couponBlock(code: string, label: string): string {
  return `<div style="margin:18px 0 4px;padding:16px 18px;border:1px solid rgba(16,185,129,0.35);border-radius:14px;background:rgba(16,185,129,0.08);">
    <p style="margin:0 0 6px;font-size:13px;font-weight:700;letter-spacing:0.04em;color:#047857;text-transform:uppercase;">${escapeHtml(label)}</p>
    <p style="margin:0;font-size:22px;font-weight:800;letter-spacing:0.12em;color:#065f46;">${escapeHtml(code)}</p>
  </div>`;
}

/** Kampanyayı bir kullanıcı için HTML'e dönüştürür (dile göre). */
export function renderCampaign(
  c: EmailCampaign,
  locale: Locale,
  vars: { name: string; unsubscribeUrl: string },
): { subject: string; html: string; text: string } {
  const t = emailT[locale];
  const tr = locale === "tr";
  // Plan sayıları metne YER TUTUCU olarak yazılır ({daily.STARTER}...); gönderilirken çalışma anındaki (panel dahil) değerle dolar.
  const fill = (x: string): string => fillPlanTokens(x, locale);
  const subject = fill(tr ? c.subjectTr : c.subjectEn);
  const eyebrow = fill((tr ? c.eyebrowTr : c.eyebrowEn) || (tr ? "Bülten" : "Newsletter"));
  const title = fill(tr ? c.titleTr : c.titleEn);
  const intro = fill(tr ? c.introTr : c.introEn);
  const body = fill(tr ? c.bodyTr : c.bodyEn);
  const ctaLabel = fill(tr ? c.ctaLabelTr : c.ctaLabelEn);
  const origin = env.FRONTEND_ORIGIN.replace(/\/$/, "");
  // CTA hedefi: boşsa /workspace; göreli yol (/ ile başlar) siteye eklenir; tam URL
  // (http…) aynen kullanılır. Böylece kampanyada env-bağımsız göreli yol saklanabilir
  // (ör. "/workspace?upgrade=1" → yükseltme paneli).
  let rawCta = (c.ctaUrl || "").trim() || "/workspace";
  // Araç sayfası bağlantısı: İngilizce alıcı İngilizce sayfaya gider (/tools/x → /en/tools/x).
  if (!tr && /^\/tools\//.test(rawCta)) rawCta = `/en${rawCta}`;
  let ctaUrl = /^https?:\/\//i.test(rawCta)
    ? rawCta
    : `${origin}${rawCta.startsWith("/") ? "" : "/"}${rawCta}`;
  // Kupon varsa butonun linkine taşı → ödeme özetinde OTOMATİK uygulanır (elle yazma yok).
  // Görünen kupon bloğu manuel yedek olarak kalır.
  if (c.couponCode) {
    ctaUrl += `${ctaUrl.includes("?") ? "&" : "?"}coupon=${encodeURIComponent(c.couponCode)}`;
  }

  ctaUrl = withUtm(ctaUrl, emailUtm("kampanya"));

  const coupon = c.couponCode ? couponBlock(c.couponCode, tr ? "İndirim kodunuz" : "Your discount code") : "";
  const cta = ctaLabel ? ctaButton(ctaUrl, ctaLabel) : "";
  const bodyHtml = `
    <p class="em-ink" style="margin:0 0 14px;font-size:16px;line-height:1.75;color:#0f172a;">${greetingHtml(locale, vars.name)}</p>
    ${bodyToHtml(body)}
    ${coupon}
    ${cta}
  `;
  const html = renderCorporateEmail({
    eyebrow,
    title,
    intro,
    bodyHtml,
    footerText: t.newsletter_footer,
    productName: env.SMTP_FROM_NAME,
    unsubscribeUrl: vars.unsubscribeUrl,
    preheader: escapeHtml(intro),
    locale,
  });
  return { subject, html, text: htmlToPlainText(html) };
}

/**
 * Tek kullanıcıya kampanya gönderir (pazarlama → tek-tık unsubscribe başlıklı).
 *
 * İzin, çağıran işin liste sorgusunda filtrelenmiş olsa bile burada yeniden
 * doğrulanır: liste ile gönderim arasında dakikalar geçer ve kullanıcı o
 * aralıkta listeden çıkmış olabilir.
 */
export async function sendCampaignToUser(
  c: EmailCampaign,
  user: { id: string; email: string; name: string | null; firstName: string | null; preferredLanguage: string },
): Promise<void> {
  await assertCommercialConsent(user.id);
  await refreshLivePlanLimits();
  // Yer tutucusu doldurulmamış kampanya hiçbir müşteriye gitmez.
  assertNoUnfilledPlaceholders(c.subjectTr, c.subjectEn, c.titleTr, c.titleEn, c.introTr, c.introEn, c.bodyTr, c.bodyEn, c.ctaLabelTr, c.ctaLabelEn);

  const locale: Locale = user.preferredLanguage === "tr" ? "tr" : "en";
  const name = (user.firstName || user.name || "").trim();
  const unsubscribeUrl = unsubscribeUrlFor(user.id);
  const { subject, html, text } = renderCampaign(c, locale, { name, unsubscribeUrl });
  await sendMail({
    to: user.email,
    subject: commercialSubject(subject, locale),
    html,
    text,
    listUnsubscribeUrl: unsubscribeUrl,
  });
}

/** Admin'e test önizlemesi gönderir. */
export async function sendCampaignTest(c: EmailCampaign, toEmail: string, locale: Locale): Promise<void> {
  await refreshLivePlanLimits();
  const unsubscribeUrl = unsubscribeUrlFor("test");
  const { subject, html, text } = renderCampaign(c, locale, { name: "Burak", unsubscribeUrl });
  await sendMail({ to: toEmail, subject: `[TEST] ${subject}`, html, text, listUnsubscribeUrl: unsubscribeUrl });
}

type CampaignSeed = Parameters<typeof prisma.emailCampaign.create>[0]["data"];


/**
 * Varsayılan e-posta kampanyaları.
 *
 * İLKE: Her cümle koddaki gerçek kuralı söyler (plan-catalogue.ts, subscription.config.ts,
 * toolProcessing.mjs, toolAccess.ts). Sayılar sabitlerden üretilir — limit değişirse metin de
 * değişir. Kullanıcıyı çekmek için abartı, eksik koşul ya da olmayan indirim vaadi YOKTUR.
 * Hangi aracın nerede işlendiği (cihaz/sunucu) ve neyin ücretli olduğu açıkça yazılır.
 */
export function buildDefaultCampaigns(): CampaignSeed[] {
  const serverTr = "Ücretsiz hesapta sunucu işlemleri günde {daily.FREE}, ayda {monthly.FREE} ile sınırlıdır";
  const serverEn = "On a free account, server operations are limited to {daily.FREE} a day and {monthly.FREE} a month";
  const plansTr =
    "[BAŞ] **Başlangıç** — Günde {daily.STARTER}, ayda {monthly.STARTER} sunucu işlemi; ayda {ai.STARTER} yapay zekâ işlemi.\n" +
    "[PLUS] **Plus** — Günlük sınır yok, ayda {monthly.PLUS} sunucu işlemi; ayda {ai.PLUS} yapay zekâ işlemi.\n" +
    "[PRO] **Pro** — Günlük sınır yok, ayda {monthly.PRO} sunucu işlemi; ayda {ai.PRO} yapay zekâ işlemi, toplu işlem (en çok {batch.PRO} dosya).";
  const plansEn =
    "[STR] **Starter** — {daily.STARTER} a day, {monthly.STARTER} a month server operations; {ai.STARTER} AI operations a month.\n" +
    "[PLUS] **Plus** — No daily limit, {monthly.PLUS} a month server operations; {ai.PLUS} AI operations a month.\n" +
    "[PRO] **Pro** — No daily limit, {monthly.PRO} a month server operations; {ai.PRO} AI operations a month, batch processing (up to {batch.PRO} files).";
  const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

  const devTr = "Cihazınızda çalışır";
  const devEn = "Runs on your device";
  return [
    {
      name: "Hoş geldin — ilk adımlar (1. gün)",
      triggerDays: 1,
      subjectTr: "İlk işiniz: birkaç PDF'i tek dosyada birleştirin",
      subjectEn: "Your first task: merge a few PDFs into one file",
      eyebrowTr: "İlk adım", eyebrowEn: "First step",
      titleTr: "İlk işinizi birlikte yapalım", titleEn: "Let's get your first task done",
      introTr: "Üç araç, üç farklı kullanım. Hangisinin cihazınızda çalıştığını da yazdık.",
      introEn: "Three tools, three uses. We also say which ones run on your device.",
      bodyTr:
        "En kolay başlangıç birleştirme: dosyaları seçin, sıralayın, tek PDF olarak indirin.\n\n" +
        `[PDF] **PDF Birleştir** — Birden çok dosyayı tek PDF'te toplayın. | ${devTr} · hak harcamaz\n` +
        "[MB] **PDF Sıkıştır** — Dosyayı e-postaya sığacak boyuta indirin. | Sunucuda işlenir · günlük hakkınızdan düşer\n" +
        "[DOC] **PDF → Word** — PDF'i düzenlenebilir belgeye çevirin. | Sunucuda işlenir · günlük hakkınızdan düşer\n\n" +
        `${serverTr}. Cihazınızda çalışan araçlarda bu sınır yoktur.\n\n` +
        `> Birleştirmede dosyanız yüklenmez (${DEVICE_PROCESSING_MAX_MB} MB üstü ve parolalı dosyalarda sunucu kullanılır). Sunucuya yüklenen dosya işlem biter bitmez silinir; sonuç dosyası indirebilmeniz için en fazla 24 saat saklanır.`,
      bodyEn:
        "Merging is the easiest place to start: pick your files, put them in order, download one PDF.\n\n" +
        `[PDF] **Merge PDF** — Combine several files into one PDF. | ${devEn} · uses no allowance\n` +
        "[MB] **Compress PDF** — Shrink a file so it fits in an email. | Processed on our server · uses your daily allowance\n" +
        "[DOC] **PDF → Word** — Turn a PDF into an editable document. | Processed on our server · uses your daily allowance\n\n" +
        `${serverEn}. Tools that run on your device have no such limit.\n\n` +
        `> Merging does not upload your file (files over ${DEVICE_PROCESSING_MAX_MB} MB or password-protected use the server). A file uploaded to the server is deleted as soon as processing ends; the result is kept for at most 24 hours so you can download it.`,
      ctaLabelTr: "PDF Birleştir'i açın", ctaLabelEn: "Open Merge PDF",
      ctaUrl: "/tools/merge-pdf",
    },
    {
      name: "İpuçları (4. gün)",
      triggerDays: 4,
      subjectTr: "Hakkınızdan düşmeyen araçlar: hangileri?",
      subjectEn: "Which PDF Platform tools use none of your allowance?",
      eyebrowTr: "İpuçları", eyebrowEn: "Tips",
      titleTr: "Hangi araç ne kadar hak harcar?", titleEn: "Which tool uses how much allowance?",
      introTr: "Cihazınızda çalışanlar ile sunucuda çalışanlar arasındaki fark.",
      introEn: "The difference between tools that run on your device and on our server.",
      bodyTr:
        "Aşağıdaki araçlar cihazınızda çalışır ve işlem hakkınızdan hiç düşmez:\n\n" +
        `[BÖL] **PDF Böl** — Bir PDF'i parçalara ayırın, istediğiniz sayfaları ayrı dosya yapın. | ${devTr}\n` +
        `[SİL] **Sayfa Sil & Sırala** — İstemediğiniz sayfayı atın, sırayı düzeltin. | ${devTr}\n` +
        `[IMG] **Görselden PDF** — Fotoğrafları tek bir PDF'e çevirin. | ${devTr}\n\n` +
        `**Sıkıştır, Word ↔ PDF ve PDF → JPG** sunucuda işlenir ve işlem hakkınızdan düşer. ${serverTr}.\n\n` +
        "İhtiyacınız olan aracı çalışma alanındaki arama kutusundan bulabilirsiniz.",
      bodyEn:
        "The tools below run on your device and never use your allowance:\n\n" +
        `[CUT] **Split PDF** — Break a PDF into parts, save the pages you want as separate files. | ${devEn}\n` +
        `[DEL] **Delete & Reorder pages** — Drop unwanted pages, fix the order. | ${devEn}\n` +
        `[IMG] **Image to PDF** — Turn photos into a single PDF. | ${devEn}\n\n` +
        `**Compress, Word ↔ PDF and PDF → JPG** are processed on our server and use your allowance. ${serverEn}.\n\n` +
        "You can find any tool with the search box in your workspace.",
      ctaLabelTr: "PDF Böl'ü açın", ctaLabelEn: "Open Split PDF",
      ctaUrl: "/tools/split-pdf",
    },
    {
      name: "Özellik keşfi — bilmediklerin (9. gün)",
      triggerDays: 9,
      subjectTr: "Çalışma alanında belki görmediğiniz 3 araç",
      subjectEn: "3 tools in your workspace you may have missed",
      eyebrowTr: "İpucu", eyebrowEn: "Tip",
      titleTr: "Muhtemelen kaçırdığınız 3 araç", titleEn: "3 tools you may have missed",
      introTr: "Her birinin kimlere açık olduğunu da yazdık.",
      introEn: "We also wrote who each one is open to.",
      bodyTr:
        `[OCR] **Taranmış PDF → Metin** — Fotoğraf ya da taramadaki yazıyı gerçek metne çevirir. | ${devTr} · ücretsiz hesapla açık\n` +
        `[SİL] **Sayfa Sil / Sırala** — İstemediğiniz sayfaları atın, sırayı düzeltin. | ${devTr} · üyeliksiz de kullanılır\n` +
        "[Aa] **PDF Düzenle** — Metin, imza ve damga ekleyip çıkarırsınız. | Sunucuda işlenir\n\n" +
        "PDF Düzenle'de kaydetme ve indirme günlük sınırlıdır; Plus ve üzerinde sınırsızdır. Günlük sayı pakete göre değişir, çalışma alanında görünür.",
      bodyEn:
        `[OCR] **Scanned PDF → Text** — Turns the text in a photo or scan into real text. | ${devEn} · works with a free account\n` +
        `[DEL] **Delete / Reorder pages** — Drop unwanted pages, fix the order. | ${devEn} · works without an account too\n` +
        "[Aa] **Edit PDF** — Add or remove text, signatures and stamps. | Processed on our server\n\n" +
        "In Edit PDF, saving and downloading is limited per day and unlimited on Plus and above. The daily number depends on your plan and is shown in the workspace.",
      ctaLabelTr: "Taranmış PDF'i metne çevirin", ctaLabelEn: "Convert a scan to text",
      ctaUrl: "/tools/taranmis-pdf-ocr",
    },
    {
      name: "Yükseltme / AI (13. gün)",
      triggerDays: 13,
      subjectTr: "Yapay zekâ araçları ücretli: hangi plan ne veriyor?",
      subjectEn: "AI tools are paid: what does each plan give you?",
      eyebrowTr: "Plan bilgisi", eyebrowEn: "Plan info",
      titleTr: "Yapay zekâ araçları hakkında", titleEn: "About the AI tools",
      introTr: "Neyin ücretli olduğunu baştan açık yazalım.",
      introEn: "Let's be upfront about what is paid.",
      bodyTr:
        "PDF Özetle, PDF ile Sohbet, Çeviri, Karşılaştırma ve Veri Çıkar yapay zekâ araçlarıdır ve **ücretlidir**: Başlangıç ya da üzeri bir plan veya satın alınmış işlem kredisi gerekir. Ücretsiz hesaba kayıtta bir kez 3 hediye işlem tanımlanır; bittiğinde devam etmek için plan ya da kredi şarttır.\n\n" +
        `${plansTr}\n\n` +
        `Dosya boyutu sınırı ücretsiz hesapta {file.FREE}, Başlangıç'ta {file.STARTER}, Plus'ta {file.PLUS}, Pro'da {file.PRO}. Cihazınızda çalışan araçlar plan gerektirmeden kullanılmaya devam eder. Abonelik kendiliğinden yenilenmez; fiyatlar planlar sayfasındadır.`,
      bodyEn:
        "Summarize PDF, Chat with PDF, Translate, Compare and Extract Data are AI tools and they are **paid**: they need a Starter-or-higher plan or purchased credits. A free account gets 3 free operations once, at sign-up; after that you need a plan or credits.\n\n" +
        `${plansEn}\n\n` +
        `The file size limit is {file.FREE} on a free account, {file.STARTER} on Starter, {file.PLUS} on Plus, {file.PRO} on Pro. Tools that run on your device stay available without a plan. Subscriptions never renew automatically; prices are on the plans page.`,
      ctaLabelTr: "Planları görün", ctaLabelEn: "View plans",
      ctaUrl: "/workspace?upgrade=1",
    },
    {
      name: "Geri kazanım (21. gün)",
      triggerDays: 21,
      subjectTr: "Ücretsiz hesabınız böyle kalabilir — ya da büyüyebilir",
      subjectEn: "Your free account can stay as it is — or grow",
      eyebrowTr: "Hesap", eyebrowEn: "Account",
      titleTr: "Ücretsiz hesabınız böyle kalabilir", titleEn: "Your free account can stay as it is",
      introTr: "Şimdiki hali size yetiyorsa hiçbir şey yapmanız gerekmiyor.",
      introEn: "If it covers what you need today, there is nothing to do.",
      bodyTr:
        `Ücretsiz hesapta cihazınızda çalışan araçlar sınırsızdır; ${lower(serverTr)}. Bu size yetiyorsa bir şey yapmanız gerekmiyor.\n\n` +
        `İhtiyacınız bunu aşıyorsa:\n\n${plansTr}\n\nAbonelik kendiliğinden yenilenmez; fiyatlar planlar sayfasındadır.`,
      bodyEn:
        `On a free account the tools that run on your device are unlimited; ${lower(serverEn)}. If that is enough for you, there is nothing to do.\n\n` +
        `If you need more:\n\n${plansEn}\n\nSubscriptions never renew automatically; prices are on the plans page.`,
      ctaLabelTr: "Planları görün", ctaLabelEn: "View plans",
      ctaUrl: "/workspace?upgrade=1",
      couponCode: null,
    },
    {
      name: "Kilometre taşı — 1 ay (30. gün)",
      triggerDays: 30,
      subjectTr: "Hesabınız bir aylık oldu",
      subjectEn: "Your account is one month old",
      eyebrowTr: "Hesap", eyebrowEn: "Account",
      titleTr: "Bir ay geride kaldı", titleEn: "One month in",
      introTr: "Hesabınızı bir ay önce açtınız.",
      introEn: "You opened your account a month ago.",
      bodyTr:
        "Cihazınızda çalışan araçlar plan gerektirmeden kullanılmaya devam ediyor. Yapay zekâ araçları (özetleme, veri çıkarma, çeviri) ücretlidir: Başlangıç ya da üzeri bir plan veya satın alınmış kredi gerekir.\n\n" +
        "Bir sorun yaşarsanız bu e-postanın altındaki iletişim adresine yazabilirsiniz.",
      bodyEn:
        "The tools that run on your device remain available without a plan. AI tools (summarize, extract data, translate) are paid: they need a Starter-or-higher plan or purchased credits.\n\n" +
        "If you run into a problem, write to the contact address at the bottom of this email.",
      ctaLabelTr: "Çalışma alanını açın", ctaLabelEn: "Open workspace",
      ctaUrl: "",
    },
  ];
}

/**
 * Eski varsayılan metinler. Veritabanındaki satır HÂLÂ bunlardan birine eşitse (yönetici
 * elle değiştirmemişse) yeni, doğrulanmış metinle değiştirilir; elle yazılmış metne dokunulmaz.
 */
const LEGACY_BODY_TR: Record<string, string[]> = {
  "İpuçları (2. gün)": [
    "**Birleştir & Böl** — Cihazında çalışır; sayfaları düzenlersin, hak tüketmez.\n**Sayfa Sil & Sırala** — Cihazında çalışır; hak tüketmez.\n**Görselden PDF** — Cihazında çalışır; hak tüketmez.\n\n**Sıkıştır, Word ↔ PDF ve PDF → JPG** sunucuda işlenir ve işlem hakkından düşer. Ücretsiz hesapta sunucu işlemleri günde 3, ayda 30 ile sınırlıdır.\n\nİhtiyacın olan aracı çalışma alanındaki arama kutusundan bulabilirsin.",
    "Çoğu kullanıcı ilk haftada şu araçlarla zaman kazanıyor:\n\n**Birleştir & Böl** — sayfaları saniyeler içinde düzenleyin.\n**Sıkıştır** — e-postaya sığması için dosya boyutunu küçültün.\n**PDF → Word / Görsel** — düzenlenebilir formata dönüştürün.\n\nBirleştirme gibi araçlar tamamen tarayıcınızda çalışır; dosyanız yüklenmez.",
  ],
  "Yükseltme / AI (6. gün)": [
    "PDF Özetle, PDF ile Sohbet, Çeviri, Karşılaştırma ve Veri Çıkar yapay zekâ araçlarıdır ve **ücretlidir**: Başlangıç ya da üzeri bir plan veya satın alınmış işlem kredisi gerekir. Ücretsiz hesaba kayıtta bir kez 3 hediye işlem tanımlanır; bittiğinde devam etmek için plan ya da kredi şarttır.\n\n**Başlangıç** — Günde 25, ayda 250 sunucu işlemi; ayda 5 yapay zekâ işlemi.\n**Plus** — Günlük sınır yok, ayda 600 sunucu işlemi; ayda 15 yapay zekâ işlemi.\n**Pro** — Günlük sınır yok, ayda 1.000 sunucu işlemi; ayda 40 yapay zekâ işlemi, toplu işlem (en çok 25 dosya) ve API erişimi.\n\nDosya boyutu sınırı ücretsiz hesapta 80 MB, Başlangıç'ta 100, Plus'ta 250, Pro'da 500 MB. Cihazınızda çalışan araçlar plan gerektirmeden kullanılmaya devam eder. Abonelik kendiliğinden yenilenmez; fiyatlar planlar sayfasındadır.",
    "Pro'ya geçen kullanıcılar şu yapay zekâ araçlarını açıyor:\n\n**PDF Özetle** — uzun sözleşme ve raporları saniyeler içinde özetleyin.\n**Veri Çıkar** — fatura ve tablolardan Excel'e hazır veri.\n**Çeviri & Karşılaştırma** — belgeleri çevirin, iki sürümün farkını bulun.\n**Toplu işlem, daha büyük dosyalar ve API erişimi.**",
  ],
  "Geri kazanım + indirim (13. gün)": [
    "Ücretsiz hesapta cihazında çalışan araçlar sınırsızdır; ücretsiz hesapta sunucu işlemleri günde 3, ayda 30 ile sınırlıdır. Bu sana yetiyorsa bir şey yapman gerekmiyor.\n\nİhtiyacın bunu aşıyorsa:\n\n**Başlangıç** — Günde 25, ayda 250 sunucu işlemi; ayda 5 yapay zekâ işlemi.\n**Plus** — Günlük sınır yok, ayda 600 sunucu işlemi; ayda 15 yapay zekâ işlemi.\n**Pro** — Günlük sınır yok, ayda 1.000 sunucu işlemi; ayda 40 yapay zekâ işlemi, toplu işlem (en çok 25 dosya) ve API erişimi.\n\nAbonelik kendiliğinden yenilenmez; fiyatlar planlar sayfasındadır.",
    "Yükseltmeyi düşünüyorsanız, bu size özel indirim tam zamanı. PDF özetleme, faturadan veri çıkarma, çeviri ve toplu işlem — yapay zekâ araçlarının tamamı sizi bekliyor.",
  ],
  "Hoş geldin — ilk adımlar (1. gün)": [
    "**PDF Birleştir** — Cihazında çalışır, dosyan yüklenmez, günlük hakkından düşmez. (80 MB üstü ya da parolalı dosyada sunucu kullanılır.)\n**PDF Sıkıştır** — Sunucuda işlenir; günlük işlem hakkından düşer.\n**PDF → Word** — Sunucuda işlenir; ücretsiz hesapla açıktır, günlük işlem hakkından düşer.\n\nÜcretsiz hesapta sunucu işlemleri günde 3, ayda 30 ile sınırlıdır. Cihazında çalışan araçlarda bu sınır yoktur. Sunucuya yüklenen dosya işlem biter bitmez silinir; sonuç dosyası indirebilmen için en fazla 24 saat saklanır.",
    "En popüler 3 araçla saniyeler içinde sonuç al:\n\n**PDF Birleştir** — birden çok dosyayı tek PDF yap.\n**PDF Sıkıştır** — e-postaya sığması için küçült.\n**PDF → Word** — düzenlenebilir belgeye çevir.\n\nBirleştirme gibi araçlar tamamen tarayıcında çalışır; dosyan yüklenmez.",
  ],
  "Özellik keşfi — bilmediklerin (4. gün)": [
    "**Taranmış PDF → Metin (OCR)** — Fotoğraf ya da taramadaki yazıyı metne çevirir. Cihazında çalışır; ücretsiz hesapla kullanılır.\n**Sayfa Sil / Sırala** — İstemediğin sayfaları at, sırayı düzelt. Cihazında çalışır; üyeliksiz de kullanılır.\n**PDF Düzenle** — Metin, imza ve damga ekleyip çıkarırsın. Sunucuda işlenir; kaydetme ve indirme günlük sınırlıdır: ücretsiz hesapta günde 2, Başlangıç'ta 5, Plus ve üzerinde sınırsız.",
    "**PDF Düzenle** — metni, imzayı, damgayı doğrudan tarayıcıda ekle/çıkar.\n**Taranmış PDF → Metin (OCR)** — fotoğraf/taranmış belgedeki yazıyı gerçek metne çevir.\n**Sayfa Sil / Sırala** — istemediğin sayfaları at, sırayı düzelt.\n\nHepsi ücretsiz ve çoğu cihazında çalışır.",
  ],
  "Kilometre taşı — 1 ay (30. gün)": [
    "Cihazınızda çalışan araçlar plan gerektirmeden kullanılmaya devam ediyor. Yapay zekâ araçları (özetleme, veri çıkarma, çeviri) ücretlidir: Başlangıç ya da üzeri bir plan veya satın alınmış kredi gerekir.\n\nBir sorun yaşarsan bu e-postanın altındaki iletişim adresine yazabilirsin.",
    "Daha da ileri gitmek istersen: yapay zekâ araçlarımız uzun belgeleri özetliyor, faturalardan Excel'e veri çıkarıyor ve belgeleri çeviriyor. Bir dahaki büyük işinde denemeye değer.\n\nBir sorunun mu var? Bu e-postayı yanıtla, yardımcı olalım.",
  ],
};

/**
 * 2026-12: seri yeniden zamanlandı (1,2,4,6,13,30 → 1,4,9,13,21,30) ki ilk 7 günde en çok 2 pazarlama e-postası gitsin.
 * Eski adla kayıtlı satır, yönetici silmediyse yeni ada/güne taşınır. Kampanya kimliği (id) AYNI kaldığı için
 * "bu kullanıcıya gitti mi" kaydı (email.campaign.{id}) korunur: yeni günler eskilerden yalnız GEÇ olduğundan
 * kimse atlanmaz, hiç kimse aynı e-postayı ikinci kez almaz. Gün sayısı yönetici tarafından değiştirilmişse ellenmez.
 */
const RENAMED_CAMPAIGNS: Record<string, { oldName: string; oldDays: number }> = {
  "İpuçları (4. gün)": { oldName: "İpuçları (2. gün)", oldDays: 2 },
  "Özellik keşfi — bilmediklerin (9. gün)": { oldName: "Özellik keşfi — bilmediklerin (4. gün)", oldDays: 4 },
  "Yükseltme / AI (13. gün)": { oldName: "Yükseltme / AI (6. gün)", oldDays: 6 },
  "Geri kazanım (21. gün)": { oldName: "Geri kazanım + indirim (13. gün)", oldDays: 13 },
};

/**
 * Geliştirici API'si kapatıldı (2026-12-24): varsayılan metinlerden "API erişimi" çıkarıldı. Veritabanında hâlâ
 * eski (API'li) varsayılan duran ve elle değiştirilmemiş bir gövde, bu ayıklamadan sonra yeni varsayılana
 * eşitse yenisiyle değiştirilir; elle yazılmış metne dokunulmaz.
 */
export function stripApiMentions(body: string): string {
  return body.replace(/ ve API erişimi\./g, ".").replace(/ and API access\./g, ".");
}

/** Varsayılan lifecycle kampanyalarını ekler — İSME GÖRE idempotent. Elle düzenlenmiş satıra DOKUNMAZ. */
export async function seedDefaultCampaigns(): Promise<void> {
  for (const data of buildDefaultCampaigns()) {
    const select = { id: true, ctaUrl: true, bodyTr: true } as const;
    let exists = await prisma.emailCampaign.findFirst({ where: { name: data.name }, select });
    let legacyName = data.name;
    if (!exists) {
      const ren = RENAMED_CAMPAIGNS[data.name];
      const old = ren ? await prisma.emailCampaign.findFirst({ where: { name: ren.oldName }, select: { ...select, triggerDays: true } }) : null;
      if (ren && old) {
        legacyName = ren.oldName;
        await prisma.emailCampaign.update({
          where: { id: old.id },
          data: { name: data.name, ...(old.triggerDays === ren.oldDays ? { triggerDays: data.triggerDays as number } : {}) },
        });
        exists = old;
      }
    }
    if (!exists) {
      await prisma.emailCampaign.create({ data });
      continue;
    }
    // Yönetici elle düzenlemediyse (gövde eski varsayılanla birebir aynı) metni doğrulanmış yenisiyle değiştir.
    // Yer tutuculu yeni metin, eski "sayısı yazılı" varsayılanla birebir aynı olan (elle değiştirilmemiş) satırın yerini alır.
    const literalDefault = fillPlanTokens(String((data as { bodyTr?: unknown }).bodyTr ?? ""), "tr", livePlanLimitsDefaults());
    if (exists.bodyTr === literalDefault || stripApiMentions(exists.bodyTr) === literalDefault || (LEGACY_BODY_TR[legacyName] ?? []).includes(exists.bodyTr)) {
      // Kupon kodu yönetici tarafından panelden girilir; metin yenilenirken ASLA silinmez.
      const { name: _n, triggerDays: _t, couponCode: _c, ...text } = data as Record<string, unknown>;
      await prisma.emailCampaign.update({ where: { id: exists.id }, data: text as never });
      continue;
    }
    // Buton boşsa ve varsayılan hedef tanımlıysa yalnız onu doldur (admin'in girdiği CTA'yı ASLA ezme).
    const defCta = (typeof data.ctaUrl === "string" ? data.ctaUrl : "").trim();
    if (defCta && !(exists.ctaUrl ?? "").trim()) {
      await prisma.emailCampaign.update({ where: { id: exists.id }, data: { ctaUrl: defCta } });
    }
  }
}
