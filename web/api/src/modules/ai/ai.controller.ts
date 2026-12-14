import { isDemoUser, loadDemoContext } from "../demo/demo.state.js";
import { adminSecondFactorOk } from "../../middleware/admin.middleware.js";
import { createHash } from "node:crypto";
import { trackAiUsage, type AiUsage } from "./ai-usage.js";
import type { Request, Response } from "express";
import { prisma } from "../../lib/prisma.js";
import { chargeCurrencyForCountry, tierOf } from "../../lib/plan-catalogue.js";
import { getTierBook } from "../../lib/packages-config.service.js";
import { aiPageLimitMessage, checkAiDocPages } from "../../lib/ai-page-limit.js";
import { HttpError } from "../../lib/http-error.js";
import {
  summarizeDocument,
  chatWithDocument,
  extractData,
  translateDocument,
  translateSegments,
  compareDocuments,
  detectSensitive,
  translationCreditCost,
  totalSegmentChars,
  MAX_TRANSLATE_CHARS,
  AI_MAX_DOC_CHARS,
  AI_MAX_COMPARE_CHARS,
  docCreditUnits,
  translationTextCreditCost,
  type ChatTurn,
} from "./ai.service.js";
import {
  CV_LIMITS,
  improveBullets,
  parseCvText,
  suggestSummaries,
  tailorToJob,
  writeCoverLetter,
} from "./cv-assist.service.js";
import { grantRedactPass } from "./redact-access.js";
import { generateQuiz, quizCreditCost, parseQuizTypes, QUIZ_LIMITS, type QuizLevel } from "./quiz.service.js";
import { isContractReviewOpen } from "./contract-review.controller.js";
import { AI_TOOL_CATALOG, closedAiTools, closedAiToolNotes } from "./ai-tool-switch.js";
import { demoGrantsAiTool } from "../demo/demo.ai-access.js";
import { releasedDemoPlan } from "../demo/demo.release.js";
import { getAiQuota, reserveAiQuota, refundAiQuota, grantAiCredits, resolveAiAccount, aiHoldMessage, TOPUP_PACKS, topupPackById, type AiReceipt } from "./ai.quota.js";
import { waiveRefundForFullAiAccess } from "./ai-refund-hold.js";
import { resolvePurchaser } from "../../lib/purchaser.js";
import { logger } from "../../lib/file-log.js";

/** Soru üretiminde gönderilen ham metin üst sınırı (service ayrıca ilk bölümü kullanır). */
const MAX_TEXT = 200_000;

/** Sınırı aşan belge yarım işlenmez; hak düşülmeden reddedilir. */
function ensureReadable(chars: number, limit = AI_MAX_DOC_CHARS): void {
  if (chars <= limit) return;
  throw new HttpError(
    413,
    `Belge tek işlemde okunamayacak kadar uzun (${Math.round(chars / 1000)} bin karakter; üst sınır ` +
      `${limit / 1000} bin). Belgeyi bölüp parça parça işleyin. Hakkınız düşülmedi.`,
  );
}

/**
 * BELGE SAYFA SINIRI (plan merdiveni; panelden değişir): hak düşülmeden ÖNCE denetlenir, aşan belge reddedilir.
 * `declared`: istemcinin bildirdiği sayfa sayısı (ilk N sayfayı kesip gönderen istemci N bildirir); `chars`: metin uzunluğu.
 * Yönetici işletme kademesi sayılır.
 */
async function ensureDocPages(req: Request, declared: unknown, chars: number): Promise<void> {
  const u = req.authUser;
  if (!u) return;
  const book = await getTierBook();
  const limit = book.aiDocPageLimits[u.role === "ADMIN" ? "BUSINESS" : tierOf(u.plan)];
  const r = checkAiDocPages(limit, declared, chars);
  if (r.ok) return;
  const err = new HttpError(413, aiPageLimitMessage(r.pages, r.limit));
  (err as HttpError & { code?: string }).code = "doc_pages_exceeded";
  throw err;
}

function getLang(req: Request): "tr" | "en" {
  return req.body?.lang === "en" ? "en" : "tr";
}

/**
 * Hakkı İŞLEMDEN ÖNCE rezerve eder (kontrol + düşüm tek adımda). Hak yoksa 429
 * döner ve `true` verir — çağıran hemen `return` etmelidir.
 *
 * Rezervasyon başarılıysa çağıran, yapay zekâ isteği hata verdiğinde
 * `releaseQuota` ile hakkı iade etmekle yükümlüdür.
 */
async function reserveQuota(req: Request, res: Response, op: string, units = 1): Promise<AiReceipt | null> {
  const u = req.authUser;
  if (!u) {
    throw new HttpError(401, "Oturum gerekli.");
  }
  const reserved = await reserveAiQuota(u.id, u.plan, u.role, op, units);
  if (!reserved) {
    const quota = await getAiQuota(u.id, u.plan, u.role);
    res.status(429).json({
      error: "quota_exceeded",
      message: quota.demo
        ? "Demo hesabınızdaki yapay zekâ hakkı bu işlem için yetmiyor. Paket satın alabilir ya da bizimle iletişime geçebilirsiniz."
        : quota.hold
        ? aiHoldMessage(quota.hold, units)
        : "Aylık AI hakkın ve kredin bitti. Aylık hak ay başında yenilenir; dilersen ek kredi alabilirsin.",
      quota,
    });
    return null;
  }
  return reserved;
}

/** İstek başarısız olursa rezerve edilen hakkı iade eder. */
async function releaseQuota(req: Request, units = 1, receipt?: AiReceipt): Promise<void> {
  const u = req.authUser;
  if (!u) return;
  await refundAiQuota(u.id, u.plan, u.role, units, receipt);
}

/**
 * Hakkı rezerve eder, işi çalıştırır, iş hata verirse hakkı iade eder.
 * `ok: false` → 429 yanıtı zaten yazıldı, çağıran `return` etmeli.
 */
async function runWithQuota<T>(
  req: Request,
  res: Response,
  op: string,
  work: () => Promise<T>,
  units = 1,
  /** İşlem sonunda geri verilecek hak (ör. önbellekten yanıtlanan uzun belge sorusu). */
  refundAfter?: (usage: AiUsage) => number,
): Promise<{ ok: true; value: T } | { ok: false }> {
  const receipt = await reserveQuota(req, res, op, units);
  if (!receipt) {
    return { ok: false };
  }
  const logId = await openAiLedger(req, op, units);
  let usage: AiUsage | null = null;
  try {
    const value = await trackAiUsage(work, (u) => {
      usage = u;
    });
    await closeAiLedger(logId, "DONE", false, value, usage);
    const back = usage && refundAfter ? Math.min(units - 1, refundAfter(usage)) : 0;
    if (back > 0) {
      await releaseQuota(req, back, receipt);
      if (logId) await prisma.aiRequestLog.update({ where: { id: logId }, data: { units: units - back } }).catch(() => {});
    }
    return { ok: true, value };
  } catch (error) {
    await releaseQuota(req, units, receipt);
    await closeAiLedger(logId, "FAILED", true, undefined, usage);
    throw error;
  }
}

/** Defter yazımı HİÇBİR ZAMAN işi bozmaz: hata olursa sessizce atlanır. */
const sha = (v: unknown): string => createHash("sha256").update(typeof v === "string" ? v : JSON.stringify(v ?? null)).digest("hex");

async function openAiLedger(req: Request, op: string, units: number): Promise<string | null> {
  try {
    const u = req.authUser;
    if (!u) return null;
    const xff = req.headers["x-forwarded-for"];
    const ip = typeof xff === "string" && xff.trim() ? xff.split(",")[0]?.trim() ?? null : req.ip ?? null;
    const row = await prisma.aiRequestLog.create({
      data: { userId: u.id, isDemo: await isDemoUser(u.id), op, units, planAtTime: u.plan ?? null, inputSha256: sha(req.body), clientIp: ip },
      select: { id: true },
    });
    return row.id;
  } catch {
    return null;
  }
}

async function closeAiLedger(id: string | null, status: "DONE" | "FAILED", refunded: boolean, output?: unknown, usage?: AiUsage | null): Promise<void> {
  if (!id) return;
  try {
    await prisma.aiRequestLog.update({
      where: { id },
      data: {
        status,
        refunded,
        outputSha256: output === undefined ? null : sha(output),
        finishedAt: new Date(),
        ...(usage && usage.calls > 0 ? { model: usage.model, inputTokens: usage.inputTokens, outputTokens: usage.outputTokens } : {}),
      },
    });
  } catch {
    /* defter hatası işi etkilemez */
  }
}

/** GET /api/ai/topup/packs → { packs } — ek AI kredisi paketleri. */
export async function topupPacksController(req: Request, res: Response): Promise<void> {
  // Her pakete, bu kullanıcıdan HANGİ para biriminde tahsil edileceği eklenir (ekran buna göre gösterir).
  const userId = req.authUser?.id;
  const user = userId
    ? await prisma.user.findUnique({ where: { id: userId }, select: { billingCountryCode: true } })
    : null;
  const chargeCurrency = chargeCurrencyForCountry(user?.billingCountryCode);
  res.json({ packs: TOPUP_PACKS.map((p) => ({ ...p, chargeCurrency })) });
}

/** POST /api/ai/topup/grant → { userId?, packId } — ADMIN: kredi ver (manuel/test).
 * Ödeme entegrasyonu açılınca gerçek satın alma callback'i grantAiCredits'i çağıracak. */
export async function topupGrantController(req: Request, res: Response): Promise<void> {
  const u = req.authUser;
  if (!u) throw new HttpError(401, "Oturum gerekli.");
  if (u.role !== "ADMIN") throw new HttpError(403, "Bu işlem yalnız admin içindir.");
  // Kredi verme parayla ölçülür: yönetim paneliyle aynı e-posta kodu kapısından geçmeden yapılamaz.
  if (!adminSecondFactorOk(req)) throw new HttpError(403, "Yönetici e-posta doğrulaması gerekli. Yönetim panelini açıp kodu girin.");
  const packId = typeof req.body?.packId === "string" ? req.body.packId : "";
  const pack = topupPackById(packId);
  if (!pack) throw new HttpError(400, "Geçersiz paket.");
  const targetUserId = typeof req.body?.userId === "string" && req.body.userId ? req.body.userId : u.id;
  await grantAiCredits(targetUserId, pack.credits);
  const quota = await getAiQuota(targetUserId, u.plan, u.role);
  res.json({ granted: pack.credits, quota });
}

/** GET /api/ai/tool-status (herkese açık) → { notes: { [aracId]: not } } — kapalı araçlar için admin notları ("Çok Yakında" ekranı). */
export async function toolStatusController(_req: Request, res: Response): Promise<void> {
  res.json({ notes: await closedAiToolNotes(undefined) });
}

/**
 * POST /api/ai/refund-hold/unlock { accept: true } → { quota }
 * İlk 7 gün sınırını kaldırır; karşılığında o paket ödemesinin 7 günlük iade garantisi sona erer.
 * Yalnız paket sahibi ya da yöneticisi (para kararı).
 */
export async function unlockAiHoldController(req: Request, res: Response): Promise<void> {
  const u = req.authUser;
  if (!u) {
    throw new HttpError(401, "Oturum gerekli.");
  }
  if (req.body?.accept !== true) {
    throw new HttpError(400, "7 günlük iade garantisinden vazgeçtiğinizi onaylamanız gerekir.");
  }
  const purchaser = await resolvePurchaser(u.id);
  const payer = await prisma.user.findUnique({ where: { id: purchaser.payerId }, select: { plan: true } });
  const account = await resolveAiAccount(purchaser.payerId, payer?.plan, undefined);
  if (!account.hold) {
    throw new HttpError(409, "Hesabınızda ilk 7 gün sınırı bulunmuyor.");
  }
  await waiveRefundForFullAiAccess(account.usageUserId, purchaser.actorId);
  logger.info("ai", "ilk 7 gün sınırı kaldırıldı, iade garantisinden vazgeçildi", {
    userId: account.usageUserId,
    actorId: purchaser.actorId,
  });
  res.json({ quota: await getAiQuota(u.id, u.plan, u.role) });
}

/** GET /api/ai/quota → { quota } */
export async function quotaController(req: Request, res: Response): Promise<void> {
  const u = req.authUser;
  if (!u) {
    throw new HttpError(401, "Oturum gerekli.");
  }
  const demo = u.role === "ADMIN" ? null : await loadDemoContext(u.id);
  if (demo) {
    res.json({
      quota: await getAiQuota(u.id, u.plan, u.role),
      contractReviewOpen: demoGrantsAiTool(demo, "sozlesme-denetci"),
      closedTools: AI_TOOL_CATALOG.map((t) => t.id).filter((id) => !demoGrantsAiTool(demo, id)),
      closedNotes: {},
    });
    return;
  }
  const plan = (u.role === "ADMIN" ? null : await releasedDemoPlan(u.id)) ?? u.plan;
  const quota = await getAiQuota(u.id, plan, u.role);
  res.json({ quota, contractReviewOpen: await isContractReviewOpen(u.role), closedTools: await closedAiTools(u.role), closedNotes: await closedAiToolNotes(u.role) });
}

/** Modelin yarım ya da okunamayan yanıtı kullanıcıya anlaşılır hata olur; hak iade edilir. */
async function asAiResult<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (e) {
    if (e instanceof Error && e.message === "AI_OUTPUT_TRUNCATED") {
      throw new HttpError(422, "Sonuç tamamlanamadı: belge bu işlem için fazla yoğun. Belgeyi bölüp tekrar deneyin. Hakkınız düşülmedi.");
    }
    if (e instanceof Error && e.message === "AI_REDACT_PARSE") {
      throw new HttpError(422, "Tarama sonucu okunamadı. Hakkınız düşülmedi; lütfen tekrar deneyin.");
    }
    throw e;
  }
}

/** POST /api/ai/summarize — { text, lang? } → { summary, quota } */
export async function summarizeController(req: Request, res: Response): Promise<void> {
  const text = typeof req.body?.text === "string" ? req.body.text : "";
  if (!text.trim()) {
    throw new HttpError(400, "Özetlenecek metin boş. PDF'ten metin çıkarılamamış olabilir.");
  }
  ensureReadable(text.length);
  await ensureDocPages(req, req.body?.pageCount, text.length);
  const run = await runWithQuota(req, res, "summarize", () =>
    asAiResult(() => summarizeDocument(text, getLang(req))),
    docCreditUnits(text.length),
  );
  if (!run.ok) return;
  const u = req.authUser!;
  const quota = await getAiQuota(u.id, u.plan, u.role);
  res.json({ summary: run.value, quota });
}

/** POST /api/ai/extract — { text, lang? } → { data, quota } */
export async function extractController(req: Request, res: Response): Promise<void> {
  const text = typeof req.body?.text === "string" ? req.body.text : "";
  if (!text.trim()) {
    throw new HttpError(400, "Veri çıkarılacak metin boş. PDF'ten metin çıkarılamamış olabilir.");
  }
  ensureReadable(text.length);
  await ensureDocPages(req, req.body?.pageCount, text.length);
  const run = await runWithQuota(req, res, "extract", () => asAiResult(async () => {
    try {
      return await extractData(text, getLang(req));
    } catch (e) {
      if (e instanceof Error && e.message === "AI_EXTRACT_PARSE") {
        throw new HttpError(422, "Belgeden yapılandırılmış veri çıkarılamadı. Farklı bir belge deneyin.");
      }
      throw e;
    }
  }), docCreditUnits(text.length));
  if (!run.ok) return;
  const u = req.authUser!;
  const quota = await getAiQuota(u.id, u.plan, u.role);
  res.json({ data: run.value, quota });
}

function translateTooLong(chars: number): HttpError {
  return new HttpError(
    413,
    `Belge tek seferde çevrilemeyecek kadar uzun (${Math.round(chars / 1000)} bin karakter; ` +
      `üst sınır ${Math.round(MAX_TRANSLATE_CHARS / 1000)} bin). Belgeyi bölüp parça parça çevirin.`,
  );
}

/** POST /api/ai/translate — { text, target } → { translation, quota } */
export async function translateController(req: Request, res: Response): Promise<void> {
  const text = typeof req.body?.text === "string" ? req.body.text : "";
  const target = typeof req.body?.target === "string" ? req.body.target : "en";
  if (!text.trim()) {
    throw new HttpError(400, "Çevrilecek metin boş. PDF'ten metin çıkarılamamış olabilir.");
  }
  if (text.length > MAX_TRANSLATE_CHARS) throw translateTooLong(text.length);
  await ensureDocPages(req, req.body?.pageCount, text.length);
  const run = await runWithQuota(
    req,
    res,
    "translate",
    () => asAiResult(() => translateDocument(text, target)),
    translationTextCreditCost(text),
  );
  if (!run.ok) return;
  const u = req.authUser!;
  const quota = await getAiQuota(u.id, u.plan, u.role);
  res.json({ translation: run.value, quota });
}

/** POST /api/ai/translate-segments — { segments: string[], target } → { translations, quota }.
 * Konum-koruyan çeviri: her PDF metin parçası ayrı çevrilir; sıra/sayı korunur. */
export async function translateSegmentsController(req: Request, res: Response): Promise<void> {
  const segments = Array.isArray(req.body?.segments)
    ? (req.body.segments as unknown[]).map((s) => (typeof s === "string" ? s : String(s ?? "")))
    : [];
  const target = typeof req.body?.target === "string" ? req.body.target : "en";
  if (segments.length === 0) {
    throw new HttpError(400, "Çevrilecek metin bulunamadı. PDF'te metin katmanı olmayabilir.");
  }
  const chars = totalSegmentChars(segments);
  if (chars > MAX_TRANSLATE_CHARS) throw translateTooLong(chars);
  await ensureDocPages(req, req.body?.pageCount, chars);
  const cost = translationCreditCost(segments);
  const run = await runWithQuota(req, res, "translate", () => translateSegments(segments, target), cost);
  if (!run.ok) return;
  const u = req.authUser!;
  const quota = await getAiQuota(u.id, u.plan, u.role);
  res.json({ translations: run.value, quota });
}

/** POST /api/ai/compare — { textA, textB, lang? } → { result, quota } */
export async function compareController(req: Request, res: Response): Promise<void> {
  const textA = typeof req.body?.textA === "string" ? req.body.textA : "";
  const textB = typeof req.body?.textB === "string" ? req.body.textB : "";
  if (!textA.trim() || !textB.trim()) {
    throw new HttpError(400, "Karşılaştırmak için iki belge metni de gerekli.");
  }
  ensureReadable(textA.length, AI_MAX_COMPARE_CHARS);
  ensureReadable(textB.length, AI_MAX_COMPARE_CHARS);
  // Her belge kendi sayfa sınırına bakar.
  await ensureDocPages(req, req.body?.pageCountA, textA.length);
  await ensureDocPages(req, req.body?.pageCountB, textB.length);
  const run = await runWithQuota(req, res, "compare", () => asAiResult(async () => {
    try {
      return await compareDocuments(textA, textB, getLang(req));
    } catch (e) {
      if (e instanceof Error && e.message === "AI_COMPARE_PARSE") {
        throw new HttpError(422, "Belgeler karşılaştırılamadı. Farklı belgeler deneyin.");
      }
      throw e;
    }
  }), docCreditUnits(textA.length + textB.length));
  if (!run.ok) return;
  const u = req.authUser!;
  const quota = await getAiQuota(u.id, u.plan, u.role);
  res.json({ result: run.value, quota });
}

/** POST /api/ai/detect-sensitive — { text, lang? } → { items, quota } */
export async function detectSensitiveController(req: Request, res: Response): Promise<void> {
  const text = typeof req.body?.text === "string" ? req.body.text : "";
  if (!text.trim()) {
    throw new HttpError(400, "Metin boş.");
  }
  ensureReadable(text.length);
  await ensureDocPages(req, req.body?.pageCount, text.length);
  const run = await runWithQuota(req, res, "redact", () =>
    asAiResult(() => detectSensitive(text, getLang(req))),
    docCreditUnits(text.length),
  );
  if (!run.ok) return;
  const u = req.authUser!;
  // Bu hak, aranan belgenin bir kez gizlenmesini de kapsar.
  await grantRedactPass(u.id, req.body?.docSha256);
  const quota = await getAiQuota(u.id, u.plan, u.role);
  res.json({ items: run.value, quota });
}

/** POST /api/ai/chat — { text, question, history?, lang? } → { answer, quota } */
export async function chatController(req: Request, res: Response): Promise<void> {
  const text = typeof req.body?.text === "string" ? req.body.text : "";
  const question = typeof req.body?.question === "string" ? req.body.question : "";
  if (!text.trim()) {
    throw new HttpError(400, "Belge metni boş.");
  }
  if (!question.trim()) {
    throw new HttpError(400, "Soru boş.");
  }

  const rawHistory: unknown[] = Array.isArray(req.body?.history) ? req.body.history : [];
  const history: ChatTurn[] = [];
  for (const t of rawHistory) {
    if (t && typeof t === "object") {
      const role = (t as { role?: unknown }).role;
      const content = (t as { content?: unknown }).content;
      if ((role === "user" || role === "assistant") && typeof content === "string") {
        history.push({ role, content: content.slice(0, 4000) });
      }
    }
  }

  ensureReadable(text.length);
  await ensureDocPages(req, req.body?.pageCount, text.length);
  const units = docCreditUnits(text.length);
  const run = await runWithQuota(
    req,
    res,
    "chat",
    () => chatWithDocument(text, history, question.slice(0, 2000), getLang(req)),
    units,
    // Belge önbellekten okunduysa (peş peşe soru) maliyet 1 hakkın altındadır: fazlası geri verilir.
    (usage) => ((usage.cacheReadTokens ?? 0) > usage.inputTokens / 2 ? units - 1 : 0),
  );
  if (!run.ok) return;
  const u = req.authUser!;
  const quota = await getAiQuota(u.id, u.plan, u.role);
  res.json({ answer: run.value, quota });
}

// ── CV Yapay Zekâ Asistanı ─────────────────────────────────────────────────

const asStr = (v: unknown, max: number): string => (typeof v === "string" ? v.slice(0, max) : "");
const asStrList = (v: unknown, n: number, max: number): string[] => (Array.isArray(v) ? v.map((x) => asStr(x, max).trim()).filter(Boolean).slice(0, n) : []);

/**
 * POST /api/ai/cv/:mode — summary | bullets | tailor | coverLetter | parse
 * Her çağrı 1 hak sayar. İstemci kişisel iletişim bilgilerini (e-posta/telefon/adres) GÖNDERMEZ;
 * yalnızca `parse` kullanıcının yüklediği belgenin metnini alır.
 */
export async function cvAssistController(req: Request, res: Response): Promise<void> {
  const mode = String(req.params.mode ?? "");
  const lang = getLang(req);
  const b = (req.body ?? {}) as Record<string, unknown>;
  let work: () => Promise<unknown>;

  switch (mode) {
    case "summary": {
      const title = asStr(b.title, 160);
      const skills = asStrList(b.skills, 30, 80);
      const roles = asStrList(b.roles, 8, 160);
      const bullets = asStrList(b.bullets, 14, 400);
      if (!title && !roles.length && !bullets.length) throw new HttpError(400, "Özet için unvan ya da deneyim bilgisi gerekli.");
      const years = typeof b.years === "number" && Number.isFinite(b.years) ? Math.max(0, Math.min(60, b.years)) : null;
      const ad = asStr(b.ad, CV_LIMITS.adText) || undefined;
      work = () => suggestSummaries({ title, years, skills, roles, bullets, ad }, lang);
      break;
    }
    case "bullets": {
      const bullets = asStrList(b.bullets, 10, 500);
      if (!bullets.length) throw new HttpError(400, "Güçlendirilecek madde yok.");
      const ad = asStr(b.ad, CV_LIMITS.adText) || undefined;
      work = () => improveBullets(asStr(b.role, 160), asStr(b.company, 160), bullets, ad, lang);
      break;
    }
    case "tailor": {
      const cvText = asStr(b.cvText, CV_LIMITS.cvText);
      const ad = asStr(b.ad, CV_LIMITS.adText);
      if (cvText.trim().length < 80) throw new HttpError(400, "CV içeriği çok kısa; önce deneyim ve becerilerinizi girin.");
      if (ad.trim().length < 80) throw new HttpError(400, "İlan metni çok kısa; ilanın tamamını yapıştırın.");
      const years = typeof b.years === "number" && Number.isFinite(b.years) ? Math.max(0, Math.min(60, b.years)) : null;
      work = () => tailorToJob({ cvText, ad, years }, lang);
      break;
    }
    case "coverLetter": {
      const cvText = asStr(b.cvText, CV_LIMITS.cvText);
      if (cvText.trim().length < 80) throw new HttpError(400, "CV içeriği çok kısa; önce deneyim ve becerilerinizi girin.");
      const tone = b.tone === "warm" || b.tone === "direct" ? b.tone : "formal";
      work = () => writeCoverLetter({ cvText, ad: asStr(b.ad, CV_LIMITS.adText) || undefined, tone, company: asStr(b.company, 120), position: asStr(b.position, 120), name: asStr(b.name, 120) }, lang);
      break;
    }
    case "parse": {
      const text = asStr(b.text, CV_LIMITS.parseText);
      if (text.trim().length < 80) throw new HttpError(400, "Belgeden yeterli metin okunamadı. Taranmış bir belgeyse önce OCR ile metne çevirin.");
      work = () => parseCvText(text, lang);
      break;
    }
    default:
      throw new HttpError(404, "Bilinmeyen CV asistanı işlemi.");
  }

  // Belgeden içe aktarma uzun girdi + uzun çıktı üretir (tahmini maliyet ~1,3 hak): 2 hak.
  const run = await runWithQuota(req, res, `cv-${mode}`, async () => {
    try {
      return await work();
    } catch (e) {
      if (e instanceof Error && (e.message === "AI_CV_PARSE" || e.message === "AI_CV_EMPTY")) {
        throw new HttpError(422, "Yapay zekâ yanıtı işlenemedi. Lütfen tekrar deneyin.");
      }
      throw e;
    }
  }, mode === "parse" ? 2 : 1);
  if (!run.ok) return;
  const u = req.authUser!;
  const quota = await getAiQuota(u.id, u.plan, u.role);
  res.json({ result: run.value, quota });
}

/** POST /api/ai/quiz — { text, lang?, count?, types?, level? } → { quiz, quota } */
export async function quizController(req: Request, res: Response): Promise<void> {
  const text = typeof req.body?.text === "string" ? req.body.text : "";
  if (text.trim().length < QUIZ_LIMITS.minChars) {
    throw new HttpError(400, "Soru üretmek için belgede yeterli metin yok. Taranmış bir belgeyse önce metne çevrilmesi gerekir.");
  }
  await ensureDocPages(req, req.body?.pageCount, text.length);
  const rawCount = Number(req.body?.count);
  const count = Number.isFinite(rawCount)
    ? Math.max(QUIZ_LIMITS.minCount, Math.min(QUIZ_LIMITS.maxCount, Math.round(rawCount)))
    : QUIZ_LIMITS.defaultCount;
  const types = parseQuizTypes(req.body?.types);
  const level: QuizLevel = req.body?.level === "easy" || req.body?.level === "hard" ? req.body.level : "medium";
  const run = await runWithQuota(
    req,
    res,
    "quiz",
    async () => {
      try {
        return await generateQuiz(text.slice(0, MAX_TEXT), getLang(req), { count, types, level });
      } catch (e) {
        if (e instanceof Error && (e.message === "AI_QUIZ_PARSE" || e.message === "AI_QUIZ_EMPTY")) {
          throw new HttpError(422, "Bu belgeden güvenilir soru üretilemedi. Metin yeterince açık olmayabilir; tekrar deneyin ya da daha uzun bir bölüm seçin.");
        }
        throw e;
      }
    },
    quizCreditCost(count, text.length),
  );
  if (!run.ok) return;
  const u = req.authUser!;
  const quota = await getAiQuota(u.id, u.plan, u.role);
  res.json({ quiz: run.value, quota });
}
