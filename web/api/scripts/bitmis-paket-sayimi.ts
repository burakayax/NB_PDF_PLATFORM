/**
 * SAYIM — ücretli paketi bitmiş ama ücretli paketin sınırları üzerinde kalmış hesaplar.
 *
 * HİÇBİR KAYDI DEĞİŞTİRMEZ: tüm sorgular PostgreSQL'in SALT OKUNUR işleminde çalışır (veritabanının kendisi
 * yazmayı reddeder) ve sonunda işlem geri alınır. Ekrana yalnız SAYILAR yazılır; ad, e-posta, kimlik yazılmaz.
 *
 * Çalıştırma (web/api dizininde, DATABASE_URL hedef PostgreSQL'i göstermeli):
 *   npx tsx scripts/bitmis-paket-sayimi.ts
 */
import { pathToFileURL } from "node:url";
import pg from "pg";
import { PLAN_LIMITS } from "../src/lib/plan-catalogue.js";

type Limits = { daily: number | null; monthly: number; fileMb: number; batch: number };
export type Sayim = {
  ucretsizHesap: number;
  bitmisPaketliFazlaHak: number;
  digerFazlaHak: number;
  /** Bitmiş paketli fazla hak sahiplerinde hangi sınır fazla (bir hesap birden çok satırda sayılabilir). */
  ayrinti: { gunluk: number; aylik: number; dosyaBoyutu: number; topluIslem: number };
  suresiGecmisHalaUcretli: number;
  gecerliUcretsizSinir: Limits;
};

const isObj = (v: unknown): v is Record<string, unknown> => v != null && typeof v === "object" && !Array.isArray(v);
const parse = (s: string | undefined): Record<string, unknown> => {
  if (!s) return {};
  const v: unknown = JSON.parse(s);
  return isObj(v) ? v : {};
};

/** Panelde kayıtlı ücretsiz plan sınırları (packages-config.service.ts ile aynı öncelik). Kayıtlıysa hesap satırını ezer. */
function panelFree(settings: Map<string, string>): Partial<Limits> {
  const unified = parse(settings.get("packages.config"));
  const book = isObj(unified.limitBook) && isObj(unified.limitBook.FREE) ? unified.limitBook.FREE : {};
  const overrides = "plansOverride" in unified ? unified.plansOverride : parse(settings.get("plans.override"));
  const legacyDaily = isObj(overrides) && isObj(overrides.FREE) ? overrides.FREE.dailyLimit : undefined;
  const isDaily = (v: unknown): v is number | null => v === null || Number.isInteger(v);
  const out: Partial<Limits> = {};
  const daily = isDaily(book.dailyOperationLimit) ? book.dailyOperationLimit : legacyDaily;
  if (isDaily(daily)) out.daily = daily;
  if (Number.isInteger(book.monthlyOperationLimit)) out.monthly = book.monthlyOperationLimit as number;
  if (Number.isInteger(book.fileSizeLimitMB)) out.fileMb = book.fileSizeLimitMB as number;
  if (Number.isInteger(book.batchLimit)) out.batch = book.batchLimit as number;
  return out;
}

export async function say(connectionString: string): Promise<Sayim> {
  const client = new pg.Client({ connectionString, connectionTimeoutMillis: 15_000 });
  await client.connect();
  try {
    await client.query("BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
    const ro = await client.query<{ transaction_read_only: string }>("SHOW transaction_read_only");
    if (ro.rows[0]?.transaction_read_only !== "on") throw new Error("Salt okunur işlem açılamadı; sayım yapılmadı.");
    await client.query("SET LOCAL statement_timeout = '30s'");

    const set = await client.query<{ key: string; value: string }>(
      `SELECT key, value FROM "SiteSetting" WHERE key IN ('packages.config', 'plans.override')`,
    );
    const panel = panelFree(new Map(set.rows.map((r) => [r.key, r.value])));
    const cfg = await client.query<Limits>(
      `SELECT daily_operation_limit AS daily, monthly_operation_limit AS monthly, file_size_limit_mb AS "fileMb", batch_limit AS batch
         FROM plan_configs WHERE plan = 'FREE'`,
    );
    const c = PLAN_LIMITS.FREE;
    const free: Limits = {
      ...(cfg.rows[0] ?? { daily: c.dailyOperationLimit, monthly: c.monthlyOperationLimit, fileMb: c.fileSizeLimitMB, batch: c.batchLimit }),
      ...panel,
    };

    // Yönetici hesapları ve süren demo hesapları (kendi kuralları var) sayılmaz. Elle verilen özel günlük sınır fazlalık değildir.
    // Panelde kayıtlı bir sınır hesap satırını zaten ezdiği için o alan fazlalık sayılmaz.
    const res = await client.query<Record<string, number>>(
      `WITH hesap AS (
         SELECT o.*,
                (o.subscription_expiry IS NOT NULL OR o.subscription_status::text <> 'none'
                  OR EXISTS (SELECT 1 FROM "PaymentCheckout" p WHERE p.organization_id = o.id AND p.status IN ('completed', 'refunded'))) AS paket_gecmisi
           FROM organizations o
          WHERE EXISTS (SELECT 1 FROM "User" u WHERE u.organization_id = o.id)
            AND NOT EXISTS (SELECT 1 FROM "User" u WHERE u.organization_id = o.id AND u.role::text = 'ADMIN')
            AND NOT EXISTS (SELECT 1 FROM "User" u JOIN demo_accounts d ON d.user_id = u.id
                             WHERE u.organization_id = o.id AND d.converted_at IS NULL AND d.released_at IS NULL)
       ), f AS (
         SELECT plan::text AS plan, paket_gecmisi, subscription_expiry, override_expires_at,
                ($5 AND custom_daily_limit IS NULL AND $1::int IS NOT NULL AND (daily_operation_limit IS NULL OR daily_operation_limit > $1::int)) AS g,
                ($6 AND monthly_operation_limit > $2::int) AS a,
                ($7 AND file_size_limit_mb > $3::int) AS d,
                ($8 AND batch_limit > GREATEST($4::int, 1)) AS t
           FROM hesap
       )
       SELECT count(*) FILTER (WHERE plan = 'FREE')::int AS ucretsiz,
              count(*) FILTER (WHERE plan = 'FREE' AND paket_gecmisi AND (g OR a OR d OR t))::int AS bitmis,
              count(*) FILTER (WHERE plan = 'FREE' AND NOT paket_gecmisi AND (g OR a OR d OR t))::int AS diger,
              count(*) FILTER (WHERE plan = 'FREE' AND paket_gecmisi AND g)::int AS g,
              count(*) FILTER (WHERE plan = 'FREE' AND paket_gecmisi AND a)::int AS a,
              count(*) FILTER (WHERE plan = 'FREE' AND paket_gecmisi AND d)::int AS d,
              count(*) FILTER (WHERE plan = 'FREE' AND paket_gecmisi AND t)::int AS t,
              count(*) FILTER (WHERE plan <> 'FREE' AND COALESCE(override_expires_at, subscription_expiry) <= (now() AT TIME ZONE 'UTC'))::int AS gecmis
         FROM f`,
      [free.daily, free.monthly, free.fileMb, free.batch, !("daily" in panel), !("monthly" in panel), !("fileMb" in panel), !("batch" in panel)],
    );
    const r = res.rows[0]!;
    return {
      ucretsizHesap: r.ucretsiz!,
      bitmisPaketliFazlaHak: r.bitmis!,
      digerFazlaHak: r.diger!,
      ayrinti: { gunluk: r.g!, aylik: r.a!, dosyaBoyutu: r.d!, topluIslem: r.t! },
      suresiGecmisHalaUcretli: r.gecmis!,
      gecerliUcretsizSinir: free,
    };
  } finally {
    await client.query("ROLLBACK").catch(() => undefined);
    await client.end();
  }
}

async function main() {
  const url = process.env.DATABASE_URL ?? "";
  if (!/^postgres(ql)?:/i.test(url)) throw new Error("DATABASE_URL bir PostgreSQL adresi değil.");
  // Prisma'ya özgü ek parametreler pg tarafından tanınmaz.
  const u = new URL(url);
  for (const k of ["connection_limit", "pool_timeout", "schema"]) u.searchParams.delete(k);
  const s = await say(u.toString());
  console.log("SAYIM (salt okunur, hiçbir kayıt değişmedi)");
  console.log(`Ücretsiz hesap: ${s.ucretsizHesap}`);
  console.log(`Paketi bitmiş ama ücretli sınırları kalmış: ${s.bitmisPaketliFazlaHak}`);
  console.log(`  günlük: ${s.ayrinti.gunluk}, aylık: ${s.ayrinti.aylik}, dosya boyutu: ${s.ayrinti.dosyaBoyutu}, toplu işlem: ${s.ayrinti.topluIslem}`);
  console.log(`Paket geçmişi görünmeyen ama sınırı ücretsizden yüksek: ${s.digerFazlaHak}`);
  console.log(`Süresi geçmiş, hâlâ ücretli görünen: ${s.suresiGecmisHalaUcretli}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e: unknown) => {
    console.error("Sayım yapılamadı:", e instanceof Error ? e.message : "bilinmeyen hata");
    process.exit(1);
  });
}
