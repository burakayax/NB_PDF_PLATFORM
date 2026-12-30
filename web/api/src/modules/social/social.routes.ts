/**
 * Sosyal medya otomasyonu — yönetim uçları (`/api/social/*`).
 *
 * Tamamı admin korumalı. Erişim anahtarları yalnızca YAZILIR; hiçbir uç bunları
 * geri döndürmez (bkz. AccountView).
 */

import { Router } from "express";
import { z } from "zod";
import { asyncHandler } from "../../lib/async-handler.js";
import { HttpError } from "../../lib/http-error.js";
import { prisma } from "../../lib/prisma.js";
import { requireAdmin } from "../../middleware/admin.middleware.js";
import { logAdminAudit } from "../admin/admin-audit.service.js";
import { env } from "../../config/env.js";
import { isGscConfigured } from "./gsc.service.js";
import {
  approveReplyDraft,
  collectReplyDrafts,
  generateWeeklyReport,
  listReplyDrafts,
  readWeeklyReport,
  rejectReplyDraft,
} from "./facebook-engagement.service.js";
import { fetchFeedItems, feedUrlFor } from "./rss.service.js";
import {
  buildTiktokAuthorizeUrl,
  createTiktokState,
  fetchTiktokPublishStatus,
  loadTiktokCreator,
  postTiktokVideo,
  tiktokRedirectUri,
} from "./platforms/tiktok.platform.js";
import {
  SANDBOX_NOTE,
  buildPinterestAuthorizeUrl,
  createPinterestBoard,
  createPinterestPin,
  createPinterestState,
  createPinterestVideoPin,
  fetchPinterestUsername,
  listPinterestBoards,
  pinterestRedirectUri,
  pinterestTokenMatches,
} from "./platforms/pinterest.platform.js";
import { ALL_PLATFORMS, PLATFORM_SPECS, PRIMARY_FEED_LANG } from "./social.types.js";
import { socialLink } from "./social-link.js";
import { buildPinAltText, buildPinDescription, buildPinTitle } from "./pinterest-content.js";
import { boardIdFor, chooseBoard } from "./pinterest-board.js";
import { envOf, inspectBoards, syncBoards } from "./pinterest-board-setup.js";
import {
  CATEGORY_RULES,
  DEFAULT_PIN_BOARD,
  KEYWORD_RULES,
  PIN_BOARDS,
  PIN_BOARD_KEYS,
  TOOL_BOARD,
} from "./pinterest-boards.config.js";
import { pinKeywordKey, resolvePinKeywords, suggestPinKeywords } from "./pinterest-keywords.js";
import { availableReelCover } from "./platforms/reel-cover.js";
import { assertOwnReelUrl } from "./reels.service.js";
import { TOOL_REEL_CATALOG } from "./tool-reel-catalog.js";
import { toolReelGuid } from "./tool-reels.service.js";
import { clearHistory, listPanelPosts, recentPublishedByPlatform } from "./social.history.js";
import { listExclusions, removeExclusion } from "./social-exclusions.js";
import {
  deletePost,
  excludePostPermanently,
  excludeToolReel,
  unsharePost,
  disconnectAccount,
  listAccounts,
  markPostShared,
  listToolReelsWithStatus,
  nextRunAt,
  postStats,
  publishNow,
  queueDailyPosts,
  queueNextToolReel,
  queueToolReel,
  readAccountSecrets,
  saveAccount,
  testAccount,
  readSocialConfig,
  updatePostBody,
  writeSocialConfig,
} from "./social.service.js";
import { discardToolVideos, findCatalogEntry } from "./tool-reels.service.js";

export const socialRouter = Router();
socialRouter.use(requireAdmin);

function actorOf(request: { authUser?: { id: string; email: string } }) {
  return { userId: request.authUser?.id ?? "", email: request.authUser?.email ?? "system" };
}

const platformSchema = z.enum(ALL_PLATFORMS as [string, ...string[]]);

/** Panelin ilk yüklemesi: platform künyeleri + hesap durumları + ayarlar. */
socialRouter.get(
  "/overview",
  asyncHandler(async (_request, response) => {
    const [accounts, config, stats] = await Promise.all([listAccounts(), readSocialConfig(), postStats()]);
    response.json({
      config,
      accounts,
      stats,
      nextRunAt: nextRunAt(config)?.toISOString() ?? null,
      // Gönderilerin panelde görüneceği an — admin'in düzeltme penceresi buradan başlar.
      nextPrepareAt: (() => {
        const run = nextRunAt(config);
        if (!run) return null;
        return new Date(run.getTime() - config.prepareLeadMinutes * 60_000).toISOString();
      })(),
      feedUrl: feedUrlFor(PRIMARY_FEED_LANG),
      /**
       * Anahtar kelimelerin hangi kaynaklardan beslendiği.
       *
       * NEDEN PANELDE: Search Console ve yapay zekâ araştırması, ayarları eksik
       * olduğunda SESSİZCE devre dışı kalır — otomasyon çalışmaya devam eder,
       * sadece zayıf terim üretir. Sessiz bir arıza, panelden görülmüyorsa
       * aylarca fark edilmez. Yalnızca "kurulu mu" bilgisi döner; hiçbir gizli
       * değer buradan dışarı çıkmaz.
       */
      keywordSources: {
        suggest: true,
        gsc: isGscConfigured(),
        // Mülk kimliği gizli değil (herkese açık bir adres) ama en sık hata
        // burada yapılıyor: www'lu ve www'suz hali Search Console'da AYRI
        // mülktür ve yanlışı 403 verir. Görünür olması teşhisi anında bitirir.
        gscSite: env.GSC_SITE_URL || null,
        research: Boolean(env.ANTHROPIC_API_KEY),
      },
      platforms: ALL_PLATFORMS.map((p) => ({
        platform: p,
        label: PLATFORM_SPECS[p].label,
        maxChars: PLATFORM_SPECS[p].maxChars,
        imageRequired: PLATFORM_SPECS[p].imageRequired,
        imageFormat: PLATFORM_SPECS[p].imageFormat,
        fields: PLATFORM_SPECS[p].secretFields,
      })),
    });
  }),
);

const configSchema = z.object({
  enabled: z.boolean().optional(),
  hour: z.number().int().min(0).max(23).optional(),
  minute: z.number().int().min(0).max(59).optional(),
  timeZone: z.string().min(1).max(64).optional(),
  recycleOldPosts: z.boolean().optional(),
  cadence: z.enum(["daily", "alternate", "thrice"]).optional(),
  prepareLeadMinutes: z.number().int().min(0).max(1440).optional(),
  bilingual: z.boolean().optional(),
  singleLang: z.enum(["tr", "en"]).optional(),
  researchKeywords: z.boolean().optional(),
  reelsAutoPublish: z.boolean().optional(),
  toolReelEveryDays: z.number().int().min(0).max(30).optional(),
  tiktokPublic: z.boolean().optional(),
  tiktokBrandOrganic: z.boolean().optional(),
  tiktokAutoPublish: z.boolean().optional(),
  pinterestAutoPublish: z.boolean().optional(),
  pinterestSandbox: z.boolean().optional(),
});

socialRouter.put(
  "/config",
  asyncHandler(async (request, response) => {
    const patch = configSchema.parse(request.body);
    const config = await writeSocialConfig(patch);
    await logAdminAudit(actorOf(request), "social.config", "social.automation", "Sosyal medya ayarları güncellendi", patch);
    response.json({ config });
  }),
);

const accountSchema = z.object({
  platform: platformSchema,
  displayName: z.string().max(120).optional(),
  enabled: z.boolean().optional(),
  secrets: z.record(z.string(), z.string().max(4000)).default({}),
});

socialRouter.put(
  "/accounts",
  asyncHandler(async (request, response) => {
    const body = accountSchema.parse(request.body);
    const accounts = await saveAccount({
      platform: body.platform as never,
      displayName: body.displayName,
      enabled: body.enabled,
      secrets: body.secrets,
    });
    // Denetim kaydına anahtar DEĞERLERİ değil, yalnızca hangi alanların
    // doldurulduğu yazılır.
    await logAdminAudit(
      actorOf(request),
      "social.account.save",
      body.platform,
      `${body.platform} hesabı güncellendi`,
      { fields: Object.keys(body.secrets) },
    );
    response.json({ accounts });
  }),
);

/**
 * TikTok: "TikTok ile bağlan". Kayıtlı Client Key ile TikTok izin ekranı adresini ve TikTok
 * geliştirici sayfasına yazılacak geri dönüş adresini verir. Panel adresi yeni sekmede açar;
 * dönüşü girişsiz `/api/auth/tiktok/callback` karşılar (bkz. tiktok.routes.ts).
 */
socialRouter.get(
  "/tiktok/connect",
  asyncHandler(async (_request, response) => {
    const redirectUri = tiktokRedirectUri();
    const secrets = await readAccountSecrets("TIKTOK");
    const clientKey = secrets?.clientKey?.trim();
    if (!clientKey || !secrets?.clientSecret?.trim()) {
      throw new HttpError(400, "Önce TikTok Client Key ve Client Secret değerlerini kaydedin.");
    }
    response.json({ url: buildTiktokAuthorizeUrl(clientKey, createTiktokState()), redirectUri });
  }),
);

/** Demo/önizleme ekranı: bağlı hesabın adı, fotoğrafı ve TikTok'un izin verdiği gizlilik seçenekleri. */
socialRouter.get(
  "/tiktok/creator",
  asyncHandler(async (_request, response) => {
    const secrets = await readAccountSecrets("TIKTOK");
    if (!secrets?.refreshToken) throw new HttpError(400, "TikTok bağlı değil. Önce “TikTok ile bağlan”ı tamamlayın.");
    try {
      const creator = await loadTiktokCreator(secrets);
      const config = await readSocialConfig();
      response.json({ creator, brandOrganic: config.tiktokBrandOrganic, publicAllowed: config.tiktokPublic });
    } catch (err) {
      throw new HttpError(502, err instanceof Error ? err.message : "TikTok hesabı okunamadı");
    }
  }),
);

const tiktokShareSchema = z.object({
  videoUrl: z.string().url().max(500),
  title: z.string().min(1).max(2200),
  privacy: z.string().min(1).max(40),
  brandOrganic: z.boolean(),
  brandContent: z.boolean().optional(),
  allowComment: z.boolean(),
  allowDuet: z.boolean(),
  allowStitch: z.boolean(),
});

/**
 * Elle paylaşım (kullanıcı videoyu izler, açıklamayı yazar, gizliliği KENDİ seçer, "Paylaş"a basar).
 * TikTok'un Direct Post kuralı: gizlilik varsayılanla verilmez, kullanıcı seçer.
 */
socialRouter.post(
  "/tiktok/share",
  asyncHandler(async (request, response) => {
    const body = tiktokShareSchema.parse(request.body);
    assertOwnReelUrl(body.videoUrl);
    const secrets = await readAccountSecrets("TIKTOK");
    if (!secrets?.refreshToken) throw new HttpError(400, "TikTok bağlı değil.");
    try {
      const result = await postTiktokVideo(secrets, {
        videoUrl: body.videoUrl,
        title: body.title,
        privacy: body.privacy,
        brandOrganic: body.brandOrganic,
        brandContent: body.brandContent === true,
        disableComment: !body.allowComment,
        disableDuet: !body.allowDuet,
        disableStitch: !body.allowStitch,
      });
      await logAdminAudit(
        actorOf(request),
        "social.tiktok.share",
        "TIKTOK",
        `TikTok'a elle paylaşıldı (${result.privacy}, ${result.status})`,
      );
      response.json(result);
    } catch (err) {
      throw new HttpError(502, err instanceof Error ? err.message : "TikTok paylaşımı başarısız");
    }
  }),
);

/** Elle paylaşılan videonun TikTok'taki işlenme durumu (panel birkaç saniyede bir sorar). */
socialRouter.get(
  "/tiktok/status",
  asyncHandler(async (request, response) => {
    const publishId = z.string().min(1).max(64).parse(request.query.publishId);
    const secrets = await readAccountSecrets("TIKTOK");
    if (!secrets?.refreshToken) throw new HttpError(400, "TikTok bağlı değil.");
    try {
      response.json(await fetchTiktokPublishStatus(secrets, publishId));
    } catch (err) {
      throw new HttpError(502, err instanceof Error ? err.message : "TikTok durumu okunamadı");
    }
  }),
);

// ───────────────────────── Pinterest ─────────────────────────

/** "Pinterest ile bağlan": kayıtlı App ID ile izin ekranı adresini ve Pinterest'e yazılacak geri dönüş adresini verir. */
socialRouter.get(
  "/pinterest/connect",
  asyncHandler(async (_request, response) => {
    const secrets = await readAccountSecrets("PINTEREST");
    const appId = secrets?.appId?.trim();
    if (!appId || !secrets?.appSecret?.trim()) {
      throw new HttpError(400, "Önce Pinterest App ID ve App Secret değerlerini kaydedin.");
    }
    response.json({ url: buildPinterestAuthorizeUrl(appId, createPinterestState()), redirectUri: pinterestRedirectUri() });
  }),
);

socialRouter.get(
  "/pinterest/redirect-uri",
  asyncHandler(async (_request, response) => {
    response.json({ redirectUri: pinterestRedirectUri() });
  }),
);

/** Demo ekranı: bağlı hesap adı, panolar, seçili pano ve kum havuzu durumu. */
socialRouter.get(
  "/pinterest/overview",
  asyncHandler(async (_request, response) => {
    const secrets = await readAccountSecrets("PINTEREST");
    if (!secrets?.refreshToken) throw new HttpError(400, "Pinterest bağlı değil. Önce “Pinterest ile bağlan”ı tamamlayın.");
    const cfg = await readSocialConfig();
    if (!pinterestTokenMatches(cfg.pinterestToken, cfg.pinterestSandbox)) {
      // Kutu değişti (ya da eski kayıt): kimlik bilgisi geçmez; panel “yeniden bağlan” uyarısı gösterir.
      response.json({ username: "", boards: [], boardId: "", sandbox: cfg.pinterestSandbox, needsReconnect: true });
      return;
    }
    try {
      const [username, boards, config] = await Promise.all([
        fetchPinterestUsername(secrets),
        listPinterestBoards(secrets),
        readSocialConfig(),
      ]);
      response.json({ username, boards, boardId: secrets.boardId ?? "", sandbox: config.pinterestSandbox, needsReconnect: false });
    } catch (err) {
      throw new HttpError(502, err instanceof Error ? err.message : "Pinterest hesabı okunamadı");
    }
  }),
);

/** Pano seçimi (ID elle yazılmaz): seçilen pano hesabın kayıtlı panosu olur. */
socialRouter.put(
  "/pinterest/board",
  asyncHandler(async (request, response) => {
    const body = z.object({ boardId: z.string().min(1).max(64) }).parse(request.body);
    const secrets = await readAccountSecrets("PINTEREST");
    if (!secrets?.refreshToken) throw new HttpError(400, "Pinterest bağlı değil.");
    const boards = await listPinterestBoards(secrets).catch((err) => {
      throw new HttpError(502, err instanceof Error ? err.message : "Panolar okunamadı");
    });
    if (!boards.some((b) => b.id === body.boardId)) throw new HttpError(400, "Bu pano hesabında bulunamadı.");
    await saveAccount({ platform: "PINTEREST", secrets: { boardId: body.boardId } });
    await logAdminAudit(actorOf(request), "social.pinterest.board", "PINTEREST", "Pinterest panosu seçildi");
    response.json({ ok: true });
  }),
);

/** Yeni pano açar (kum havuzunda hazır pano yoktur) ve seçer. */
socialRouter.post(
  "/pinterest/boards",
  asyncHandler(async (request, response) => {
    const body = z.object({ name: z.string().trim().min(1).max(100) }).parse(request.body);
    const secrets = await readAccountSecrets("PINTEREST");
    if (!secrets?.refreshToken) throw new HttpError(400, "Pinterest bağlı değil.");
    try {
      const board = await createPinterestBoard(secrets, body.name);
      await saveAccount({ platform: "PINTEREST", secrets: { boardId: board.id } });
      await logAdminAudit(actorOf(request), "social.pinterest.board-create", "PINTEREST", "Pinterest panosu oluşturuldu");
      response.json({ board });
    } catch (err) {
      throw new HttpError(502, err instanceof Error ? err.message : "Pano oluşturulamadı");
    }
  }),
);

/** Pano kurulumu: 6 hedef panonun durumu (kayıtlı / adla bulundu / eksik). Hiçbir şey oluşturmaz. */
socialRouter.get(
  "/pinterest/board-setup",
  asyncHandler(async (_request, response) => {
    const secrets = await readAccountSecrets("PINTEREST");
    if (!secrets?.refreshToken) throw new HttpError(400, "Pinterest bağlı değil.");
    const config = await readSocialConfig();
    if (!pinterestTokenMatches(config.pinterestToken, config.pinterestSandbox)) {
      throw new HttpError(409, "Pinterest bağlantısı yeniden kurulmalı (kum havuzu kutusu değişti).");
    }
    try {
      response.json(await inspectBoards(secrets, config));
    } catch (err) {
      throw new HttpError(502, err instanceof Error ? err.message : "Panolar okunamadı");
    }
  }),
);

/**
 * Panoları eşleştirir. `createMissing: false` → yalnız adla bulunanlar bağlanır (yeni pano açılmaz).
 * `createMissing: true` → eksikler de herkese açık olarak oluşturulur (panelde onay sonrası).
 */
socialRouter.post(
  "/pinterest/board-setup/sync",
  asyncHandler(async (request, response) => {
    const body = z.object({ createMissing: z.boolean().default(false) }).parse(request.body ?? {});
    const secrets = await readAccountSecrets("PINTEREST");
    if (!secrets?.refreshToken) throw new HttpError(400, "Pinterest bağlı değil.");
    const config = await readSocialConfig();
    if (!pinterestTokenMatches(config.pinterestToken, config.pinterestSandbox)) {
      throw new HttpError(409, "Pinterest bağlantısı yeniden kurulmalı (kum havuzu kutusu değişti).");
    }
    try {
      const result = await syncBoards(secrets, config, body.createMissing);
      // Başka ortamdan kalan eski kimlikler atılır; yalnız bu ortamın eşlemesi saklanır.
      await writeSocialConfig({ pinterestBoards: result.boards, pinterestBoardsEnv: envOf(config.pinterestSandbox) });
      await logAdminAudit(
        actorOf(request),
        "social.pinterest.board-setup",
        "PINTEREST",
        `Pinterest panoları eşleştirildi${result.created.length ? `; oluşturulan: ${result.created.join(", ")}` : ""}`,
      );
      response.json({ ...result.state, created: result.created });
    } catch (err) {
      throw new HttpError(502, err instanceof Error ? err.message : "Panolar eşleştirilemedi");
    }
  }),
);

/** Bir konunun panosunu elle değiştirir (hesapta var olan panolardan biri). */
socialRouter.put(
  "/pinterest/board-map",
  asyncHandler(async (request, response) => {
    const body = z.object({ key: z.enum(PIN_BOARD_KEYS), boardId: z.string().trim().min(1).max(64) }).parse(request.body);
    const secrets = await readAccountSecrets("PINTEREST");
    if (!secrets?.refreshToken) throw new HttpError(400, "Pinterest bağlı değil.");
    const config = await readSocialConfig();
    const known = await listPinterestBoards(secrets).catch((err) => {
      throw new HttpError(502, err instanceof Error ? err.message : "Panolar okunamadı");
    });
    if (!known.some((b) => b.id === body.boardId)) throw new HttpError(400, "Seçilen pano hesabında bulunamadı.");
    // Ortam değiştiyse eski kimlikler atılır, yalnız bu seçim kalır.
    const env = envOf(config.pinterestSandbox);
    const keep = config.pinterestBoardsEnv && config.pinterestBoardsEnv !== env ? {} : config.pinterestBoards;
    await writeSocialConfig({ pinterestBoards: { ...keep, [body.key]: body.boardId }, pinterestBoardsEnv: env });
    await logAdminAudit(actorOf(request), "social.pinterest.board-map", "PINTEREST", `Pinterest panosu değiştirildi: ${body.key}`);
    response.json({ ok: true });
  }),
);

/** Eşleştirme kuralları (araç → pano tablosu, kategori ve anahtar kelime kuralları): panelde kontrol için gösterilir. */
socialRouter.get(
  "/pinterest/board-rules",
  asyncHandler(async (_request, response) => {
    response.json({
      boards: PIN_BOARDS,
      defaultBoard: DEFAULT_PIN_BOARD,
      tools: Object.entries(TOOL_BOARD).map(([slug, board]) => ({ slug, board })),
      categoryRules: CATEGORY_RULES,
      keywordRules: KEYWORD_RULES,
    });
  }),
);

/**
 * Kapak dosyası (reel-covers/<araç>.jpg) sitede bulunamayan araçlar. Bunların video pininde kapak olarak
 * videonun başlık karesi kullanılır; doğru kapak için dosya elle eklenmeli.
 */
socialRouter.get(
  "/pinterest/missing-covers",
  asyncHandler(async (_request, response) => {
    const reels = await listToolReelsWithStatus();
    const checked = await Promise.all(
      reels.map(async (reel) => ({
        id: reel.id,
        title: reel.tr.title,
        hasVideo: Boolean(reel.video),
        covered: Boolean(await availableReelCover(reel.guid)),
      })),
    );
    response.json({
      missing: checked
        .filter((c) => !c.covered)
        .map((c) => ({ id: c.id, title: c.title, hasVideo: c.hasVideo, file: `web/frontend/public/reel-covers/${c.id}.jpg` })),
      checked: checked.length,
    });
  }),
);

/** Araç başına Pinterest anahtar kelimeleri: kayıtlı olan + otomatik öneri. */
socialRouter.get(
  "/pinterest/keywords",
  asyncHandler(async (_request, response) => {
    const config = await readSocialConfig();
    const tools = await Promise.all(
      TOOL_REEL_CATALOG.map(async (entry) => {
        const guid = toolReelGuid(entry.id);
        return {
          id: entry.id,
          title: entry.tr.title,
          saved: config.pinterestKeywords[pinKeywordKey(guid)] ?? null,
          suggested: await suggestPinKeywords({ guid, lang: "tr" }),
        };
      }),
    );
    response.json({ tools });
  }),
);

/**
 * Pin önizlemesi: bir aracın başlık / açıklama / alt metin / bağlantısını OTOMATİK yayıncının kullandığı
 * kurallarla (ana kelime başta, çağrı, en çok 3 etiket, Pinterest UTM'i) üretir.
 */
socialRouter.get(
  "/pinterest/preview/:toolId",
  asyncHandler(async (request, response) => {
    const toolId = z.string().trim().min(1).max(80).parse(request.params.toolId);
    const entry = TOOL_REEL_CATALOG.find((e) => e.id === toolId);
    if (!entry) throw new HttpError(404, "Araç bulunamadı.");
    const config = await readSocialConfig();
    const guid = toolReelGuid(toolId);
    const keywords = await resolvePinKeywords({ guid, lang: "tr" }, config.pinterestKeywords);
    response.json({
      title: buildPinTitle(entry.tr.title, keywords),
      description: buildPinDescription(entry.tr.summary),
      altText: buildPinAltText(entry.tr.title, keywords),
      link: socialLink("PINTEREST", entry.tr.link, "arac"),
      board: (() => {
        const c = chooseBoard({ guid, title: entry.tr.title, summary: entry.tr.summary, link: entry.tr.link });
        return { key: c.key, name: PIN_BOARDS[c.key].name, reason: c.reason };
      })(),
    });
  }),
);

const pinKeywordsSchema = z.object({
  /** Araç kimliği ya da yazı guid'i. */
  key: z.string().trim().min(1).max(200),
  /** Boş ana kelime = kaydı sil (otomatik öneriye dön). */
  main: z.string().trim().max(80),
  extra: z.array(z.string().trim().max(80)).max(4).default([]),
});

socialRouter.put(
  "/pinterest/keywords",
  asyncHandler(async (request, response) => {
    const body = pinKeywordsSchema.parse(request.body);
    const config = await readSocialConfig();
    const next = { ...config.pinterestKeywords };
    if (!body.main) delete next[body.key];
    else next[body.key] = { main: body.main, extra: body.extra.filter(Boolean) };
    await writeSocialConfig({ pinterestKeywords: next });
    await logAdminAudit(actorOf(request), "social.pinterest.keywords", "PINTEREST", "Pinterest anahtar kelimeleri güncellendi");
    response.json({ ok: true });
  }),
);

const pinterestPinSchema = z.object({
  /** Görsel pin için görsel; video pinde kapak görseli sunucuda bulunur. */
  imageUrl: z.string().url().max(500).optional(),
  /** Video pin: yalnız kendi sunucumuzdaki araç videosu (.mp4). */
  videoUrl: z.string().url().max(500).optional(),
  /** Video pinin kapağı için araç kimliği. */
  toolId: z.string().trim().max(80).optional(),
  title: z.string().trim().min(1).max(100),
  description: z.string().trim().min(1).max(800),
  link: z.string().url().max(2048),
  altText: z.string().trim().max(500).optional(),
  /** Bağlantının kampanya adı için: araç sayfası mı, blog yazısı mı. */
  kind: z.enum(["blog", "arac"]).default("arac"),
  /** Elle seçilen pano anahtarı; yoksa araç/başlıktan otomatik seçilir. */
  boardKey: z.enum(PIN_BOARD_KEYS).optional(),
});

/** Aynı pinin kısa sürede iki kez gönderilmesini önler (çift tıklama / yeniden deneme). */
const recentPins = new Map<string, number>();
const PIN_DEDUPE_MS = 10 * 60_000;

/** Elle pin: kullanıcı önizlemeyi görür, "Pinle"ye basar. */
socialRouter.post(
  "/pinterest/pin",
  asyncHandler(async (request, response) => {
    const body = pinterestPinSchema.parse(request.body);
    if (!body.imageUrl && !body.videoUrl) throw new HttpError(400, "Pin için görsel ya da video gerekli.");
    if (body.videoUrl) assertOwnReelUrl(body.videoUrl);
    const secrets = await readAccountSecrets("PINTEREST");
    if (!secrets?.refreshToken) throw new HttpError(400, "Pinterest bağlı değil.");
    const config = await readSocialConfig();
    const choice = chooseBoard(
      { guid: body.toolId ? toolReelGuid(body.toolId) : undefined, title: body.title, summary: body.description, link: body.link },
      body.boardKey,
    );
    const mapped = boardIdFor(choice.key, config.pinterestBoards, config.pinterestBoardsEnv, envOf(config.pinterestSandbox));
    const boardId = mapped ?? secrets.boardId?.trim();
    if (!boardId) throw new HttpError(400, "Önce bir pano seçin.");

    const now = Date.now();
    for (const [k, t] of recentPins) if (now - t > PIN_DEDUPE_MS) recentPins.delete(k);
    const key = JSON.stringify([boardId, body.videoUrl ?? body.imageUrl, body.title, body.description, body.link]);
    if (recentPins.has(key)) throw new HttpError(409, "Bu pin az önce zaten gönderildi; aynı pin iki kez gönderilmez.");
    recentPins.set(key, now);

    try {
      // Bağlantıya her zaman Pinterest'in UTM etiketi eklenir (başka ağın etiketi varsa düzeltilir).
      const common = {
        boardId,
        title: body.title,
        description: body.description,
        link: socialLink("PINTEREST", body.link, body.kind),
        ...(body.altText ? { altText: body.altText } : {}),
      };
      const pin = body.videoUrl
        ? await createPinterestVideoPin(secrets, {
            ...common,
            videoUrl: body.videoUrl,
            coverImageUrl: body.toolId ? await availableReelCover(toolReelGuid(body.toolId)) : null,
          })
        : await createPinterestPin(secrets, { ...common, imageUrl: body.imageUrl as string });
      await logAdminAudit(actorOf(request), "social.pinterest.pin", "PINTEREST", `Pinterest'e elle pin gönderildi${pin.sandbox ? " (kum havuzu)" : ""}`);
      const boardNote = mapped ? null : "Konuya ayrılmış pano eşleşmedi; seçili tek panoya gönderildi.";
      response.json({
        ...pin,
        board: { key: choice.key, name: PIN_BOARDS[choice.key].name, reason: choice.reason, matched: Boolean(mapped) },
        warning: [pin.sandbox ? SANDBOX_NOTE : null, boardNote].filter(Boolean).join(" ") || null,
      });
    } catch (err) {
      recentPins.delete(key); // Başarısız denemeyi yeniden denemeye izin ver.
      throw new HttpError(502, err instanceof Error ? err.message : "Pin gönderilemedi");
    }
  }),
);

socialRouter.get(
  "/tiktok/redirect-uri",
  asyncHandler(async (_request, response) => {
    response.json({ redirectUri: tiktokRedirectUri() });
  }),
);

socialRouter.post(
  "/accounts/:platform/test",
  asyncHandler(async (request, response) => {
    const platform = platformSchema.parse(request.params.platform);
    const result = await testAccount(platform as never);
    await logAdminAudit(
      actorOf(request),
      "social.account.test",
      platform,
      `${platform} bağlantısı sınandı: ${result.ok ? "başarılı" : "başarısız"}`,
    );
    response.json(result);
  }),
);

socialRouter.delete(
  "/accounts/:platform",
  asyncHandler(async (request, response) => {
    const platform = platformSchema.parse(request.params.platform);
    const accounts = await disconnectAccount(platform as never);
    await logAdminAudit(actorOf(request), "social.account.delete", platform, `${platform} bağlantısı kaldırıldı`);
    response.json({ accounts });
  }),
);

socialRouter.get(
  "/posts",
  asyncHandler(async (request, response) => {
    const limit = Number.parseInt(String(request.query.limit ?? "50"), 10);
    const [posts, recent] = await Promise.all([
      listPanelPosts(Number.isFinite(limit) ? limit : 50),
      recentPublishedByPlatform(),
    ]);
    // `recent`: her ağın son 5 paylaşımı (panelde ağ başına ayrı gösterilir).
    response.json({ posts, recent });
  }),
);

/**
 * Geçmişi temizler (yayınlanmış + atlanmış kayıtlar).
 * Varsayılan: panelden gizler, paylaşım sırası korunur. `?reset=1`: kayıtları siler,
 * sıra başa döner. Ağlardaki gerçek gönderilere dokunmaz.
 */
socialRouter.delete(
  "/posts-history",
  asyncHandler(async (request, response) => {
    const reset = String(request.query.reset ?? "") === "1";
    const cleared = await clearHistory(reset);
    await logAdminAudit(
      actorOf(request),
      "social.history.clear",
      "social.automation",
      reset
        ? `Sosyal medya geçmişi silindi (${cleared} kayıt; paylaşım sırası sıfırlandı)`
        : `Sosyal medya geçmişi panelden temizlendi (${cleared} kayıt; paylaşım sırası korundu)`,
      { cleared, resetRotation: reset },
    );
    response.json({ ok: true, cleared, resetRotation: reset });
  }),
);

/** Beslemenin gerçekten okunabildiğini ve görsellerin bulunduğunu doğrular. */
socialRouter.get(
  "/feed-check",
  asyncHandler(async (_request, response) => {
    const items = await fetchFeedItems(PRIMARY_FEED_LANG);
    response.json({
      count: items.length,
      latest: items.slice(0, 5).map((i) => ({
        title: i.title,
        link: i.link,
        publishedAt: i.publishedAt,
        images: i.images,
      })),
    });
  }),
);

/**
 * Bugünün gönderilerini hazırlar ama YAYINLAMAZ — metinler kuyrukta bekler,
 * admin görüp onaylayabilir (ya da "şimdi paylaş" der).
 */
socialRouter.post(
  "/queue",
  asyncHandler(async (request, response) => {
    // Varsayılan TASLAK: hazırlanan metin, admin onaylamadan hiçbir yere gitmez.
    const publishImmediately = (request.body as { publishNow?: unknown } | undefined)?.publishNow === true;
    const result = await queueDailyPosts(new Date(), !publishImmediately);
    await logAdminAudit(
      actorOf(request),
      "social.queue",
      null,
      `${result.queued.length} gönderi ${publishImmediately ? "yayına alındı" : "taslak olarak hazırlandı"}`,
    );
    response.json(result);
  }),
);

/** Araç tanıtım videoları: izlenebilir liste + hangi ağlarda gönderiye çevrildiği. */
socialRouter.get(
  "/tool-reels",
  asyncHandler(async (_request, response) => {
    response.json({ reels: await listToolReelsWithStatus() });
  }),
);

/** Sırası gelen, videosu hazır aracın Reels TASLAĞINI hazırlar ("Reels hazırla" düğmesi). */
socialRouter.post(
  "/tool-reels/queue-next",
  asyncHandler(async (request, response) => {
    const result = await queueNextToolReel();
    await logAdminAudit(
      actorOf(request),
      "social.tool-reel",
      result.toolId,
      `Reels hazırla: ${result.queued.length} taslak hazırlandı${result.toolId ? ` (${result.toolId})` : ""}`,
    );
    response.json(result);
  }),
);

/** Beğenilmeyen araç videosunu kaldırır; sonra aynı araç yeniden üretilebilir. */
socialRouter.delete(
  "/tool-reels/:id/video",
  asyncHandler(async (request, response) => {
    const toolId = String(request.params.id);
    if (!findCatalogEntry(toolId)) throw new HttpError(404, "Bilinmeyen araç.");
    const result = await discardToolVideos(toolId);
    await logAdminAudit(
      actorOf(request),
      "social.tool-reel",
      toolId,
      `Araç videosu kaldırıldı (${toolId}): ${result.videos} video, ${result.removedPosts} taslak silindi`,
    );
    response.json(result);
  }),
);

/** Bir araç videosunu Instagram + Facebook Reels, YouTube Shorts ve TikTok TASLAĞI olarak hazırlar (onay beklenir). */
socialRouter.post(
  "/tool-reels/:id/queue",
  asyncHandler(async (request, response) => {
    const toolId = String(request.params.id);
    // İsteğe bağlı: { platforms: ["FACEBOOK"] } yalnız o ağ için hazırlar. Elle istendiğinde aynı gün
    // ikinci kez de hazırlanabilir (ilk gönderi hatalıysa yeniden yayınlamak için).
    const parsed = z
      .object({ platforms: z.array(z.enum(["INSTAGRAM", "FACEBOOK", "YOUTUBE", "TIKTOK"])).max(4).optional() })
      .safeParse(request.body ?? {});
    const platforms = parsed.success ? parsed.data.platforms : undefined;
    const result = await queueToolReel(toolId, new Date(), true, undefined, { platforms, repeat: true });
    await logAdminAudit(
      actorOf(request),
      "social.tool-reel",
      toolId,
      `Araç videosu (${toolId}): ${result.queued.length} taslak hazırlandı`,
    );
    response.json(result);
  }),
);

socialRouter.post(
  "/posts/:id/publish",
  asyncHandler(async (request, response) => {
    const result = await publishNow(String(request.params.id));
    if (!result.ok) throw new HttpError(502, result.error ?? "Yayınlanamadı");
    await logAdminAudit(actorOf(request), "social.publish", String(request.params.id), "Gönderi elle yayınlandı");
    response.json({ ok: true });
  }),
);

/** Bekleyen bir Pinterest gönderisinin panosunu elle değiştirir (neden: "elle seçim"). */
socialRouter.put(
  "/posts/:id/pinterest-board",
  asyncHandler(async (request, response) => {
    const body = z.object({ boardKey: z.enum(PIN_BOARD_KEYS) }).parse(request.body);
    const id = String(request.params.id);
    const post = await prisma.socialPost.findUnique({ where: { id }, select: { platform: true, status: true } });
    if (!post || post.platform !== "PINTEREST") throw new HttpError(404, "Pinterest gönderisi bulunamadı.");
    if (post.status === "PUBLISHED" || post.status === "PUBLISHING") throw new HttpError(409, "Yayınlanmış gönderinin panosu değiştirilemez.");
    await prisma.socialPost.update({ where: { id }, data: { boardKey: body.boardKey, boardReason: "elle seçim" } });
    await logAdminAudit(actorOf(request), "social.pinterest.post-board", id, `Gönderi panosu: ${body.boardKey}`);
    response.json({ ok: true, boardKey: body.boardKey, boardName: PIN_BOARDS[body.boardKey].name });
  }),
);

/** Bağlı olmayan ağa elle atılan gönderinin "paylaştım" işareti. */
socialRouter.post(
  "/posts/:id/shared",
  asyncHandler(async (request, response) => {
    await markPostShared(String(request.params.id));
    await logAdminAudit(
      actorOf(request),
      "social.manual-shared",
      String(request.params.id),
      "Gönderi elle paylaşıldı olarak işaretlendi",
    );
    response.json({ ok: true });
  }),
);

/** Geçmişteki kaydı "paylaşılmadı" sayar: yazı bu ağda yeniden sıraya girer. */
socialRouter.post(
  "/posts/:id/unshare",
  asyncHandler(async (request, response) => {
    const removed = await unsharePost(String(request.params.id));
    if (!removed) throw new HttpError(404, "Geçmişte böyle bir paylaşım kaydı yok");
    await logAdminAudit(actorOf(request), "social.unshare", String(request.params.id), "Paylaşım kaydı geri alındı (paylaşılmadı sayıldı)");
    response.json({ ok: true });
  }),
);

socialRouter.patch(
  "/posts/:id",
  asyncHandler(async (request, response) => {
    const body = z.object({ body: z.string().min(1).max(5000) }).parse(request.body);
    await updatePostBody(String(request.params.id), body.body);
    response.json({ ok: true });
  }),
);

socialRouter.delete(
  "/posts/:id",
  asyncHandler(async (request, response) => {
    await deletePost(String(request.params.id));
    response.json({ ok: true });
  }),
);

/**
 * "Bir daha önerme": Sil'den farklı olarak içerik kalıcı olarak sıradan çıkar (silinen yine gelebilir, bu gelmez).
 * Yayınlanmış gönderi için reddedilir (409).
 */
socialRouter.post(
  "/posts/:id/exclude",
  asyncHandler(async (request, response) => {
    let result: Awaited<ReturnType<typeof excludePostPermanently>>;
    try {
      result = await excludePostPermanently(String(request.params.id));
    } catch (err) {
      throw new HttpError(409, err instanceof Error ? err.message : "Gönderi listeden çıkarılamadı.");
    }
    if (!result) throw new HttpError(404, "Gönderi bulunamadı.");
    await logAdminAudit(
      actorOf(request),
      "social.exclude",
      result.guid,
      `Bir daha önerme: "${result.title}" (${result.removedPosts} taslak, ${result.videos} video kaldırıldı)`,
    );
    response.json(result);
  }),
);

/** Araç videosunu doğrudan "bir daha önerme" listesine alır. */
socialRouter.post(
  "/tool-reels/:id/exclude",
  asyncHandler(async (request, response) => {
    const toolId = String(request.params.id);
    const result = await excludeToolReel(toolId);
    if (!result) throw new HttpError(404, "Bilinmeyen araç.");
    await logAdminAudit(
      actorOf(request),
      "social.exclude",
      toolReelGuid(toolId),
      `Bir daha önerme (araç videosu ${toolId}): ${result.removedPosts} taslak, ${result.videos} video kaldırıldı`,
    );
    response.json(result);
  }),
);

socialRouter.get(
  "/exclusions",
  asyncHandler(async (_request, response) => {
    response.json({ exclusions: await listExclusions() });
  }),
);

/** Geri al: içerik yeniden paylaşım sırasına girer. Kimlik adres olabildiği için gövdeden alınır. */
socialRouter.post(
  "/exclusions/restore",
  asyncHandler(async (request, response) => {
    const { guid } = z.object({ guid: z.string().min(1).max(600) }).parse(request.body);
    const ok = await removeExclusion(guid);
    if (!ok) throw new HttpError(404, "Bu içerik listede yok.");
    await logAdminAudit(actorOf(request), "social.exclude", guid, "Bir daha önerme listesinden geri alındı");
    response.json({ ok: true });
  }),
);

// ─── Facebook: yorum yanıt taslakları + haftalık rapor ────────────────────────

socialRouter.get(
  "/facebook/reply-drafts",
  asyncHandler(async (_request, response) => {
    response.json({ drafts: await listReplyDrafts() });
  }),
);

/** Yeni yorumları şimdi tara (cron her 2 saatte bir de yapar). */
socialRouter.post(
  "/facebook/reply-drafts/scan",
  asyncHandler(async (_request, response) => {
    response.json({ created: await collectReplyDrafts() });
  }),
);

socialRouter.post(
  "/facebook/reply-drafts/:id/approve",
  asyncHandler(async (request, response) => {
    const text = (request.body as { text?: unknown } | undefined)?.text;
    const result = await approveReplyDraft(String(request.params.id), typeof text === "string" ? text : undefined);
    if (!result.ok) throw new HttpError(400, result.error ?? "Yanıt gönderilemedi");
    response.json({ ok: true });
  }),
);

socialRouter.post(
  "/facebook/reply-drafts/:id/reject",
  asyncHandler(async (request, response) => {
    await rejectReplyDraft(String(request.params.id));
    response.json({ ok: true });
  }),
);

socialRouter.get(
  "/facebook/report",
  asyncHandler(async (_request, response) => {
    response.json({ report: await readWeeklyReport() });
  }),
);

socialRouter.post(
  "/facebook/report/run",
  asyncHandler(async (_request, response) => {
    const text = await generateWeeklyReport();
    if (text == null) throw new HttpError(400, "Facebook hesabı bağlı değil");
    response.json({ text });
  }),
);
