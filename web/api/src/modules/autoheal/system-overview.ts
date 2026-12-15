/**
 * "Her şey yolunda mı?" özeti — yalnız GERÇEKTEN ölçülen bilgilerden üretilir.
 * Saf fonksiyonlar (veritabanına dokunmaz) ki kurallar test edilebilsin.
 */
import type { Incident } from "./error-triage.js";

export type HealthLevel = "ok" | "warn" | "bad" | "unknown";

export type HealthCard = {
  id: "site" | "payment" | "email" | "errors";
  title: string;
  level: HealthLevel;
  /** Tek cümlelik sade durum. */
  headline: string;
  /** Neye bakılarak söylendi (uydurma olmadığını göstermek için). */
  basis: string;
};

export type ComponentWindow = { uptimePct: number | null; downMinutes: number; noSignalMinutes: number };

export type OverviewInput = {
  windowMinutes: number;
  dbOk: boolean;
  dbLatencyMs: number | null;
  api: ComponentWindow;
  pdf: ComponentWindow;
  paymentsEnabled: boolean;
  paymentErrors24h: number;
  emailConfigured: boolean;
  autoHealEnabled: boolean;
  lastRunAt: string | null;
  incidents: Incident[];
  now: Date;
};

const worst = (a: HealthLevel, b: HealthLevel): HealthLevel => {
  const rank: Record<HealthLevel, number> = { unknown: 0, ok: 1, warn: 2, bad: 3 };
  return rank[b] > rank[a] ? b : a;
};

function componentLevel(c: ComponentWindow): HealthLevel {
  if (c.downMinutes > 0) return "bad";
  if (c.noSignalMinutes >= 5) return "warn";
  if (c.uptimePct === null) return "unknown";
  return "ok";
}

export function visibleIncidents(incidents: Incident[]): Incident[] {
  return incidents.filter((i) => !(i as Incident & { hidden?: boolean }).hidden);
}

export function buildOverview(i: OverviewInput): { level: HealthLevel; cards: HealthCard[] } {
  const win = `son ${i.windowMinutes} dakika`;

  // 1) Site: veritabanı + sunucu + PDF servisi
  let site: HealthLevel = i.dbOk ? "ok" : "bad";
  site = worst(site, componentLevel(i.api));
  const pdfLevel = componentLevel(i.pdf);
  site = worst(site, pdfLevel === "unknown" ? "ok" : pdfLevel);
  const siteHead =
    !i.dbOk ? "Veritabanına ulaşılamıyor."
    : i.api.downMinutes > 0 ? `Sunucu ${win} içinde ${Math.round(i.api.downMinutes)} dk kapalı kaldı.`
    : i.pdf.downMinutes > 0 ? `PDF işleme servisi ${win} içinde ${Math.round(i.pdf.downMinutes)} dk kapalı kaldı.`
    : site === "warn" ? "Bir servisten düzenli sinyal gelmiyor." 
    : "Site açık, veritabanı ve PDF servisi çalışıyor.";
  const site0: HealthCard = {
    id: "site", title: "Site ve sunucu", level: site, headline: siteHead,
    basis: `Veritabanı yoklaması${i.dbLatencyMs !== null ? ` (${i.dbLatencyMs} ms)` : ""} + kendi sağlık kaydımız (${win}).`,
  };

  // 2) Ödeme
  const payLevel: HealthLevel = i.paymentErrors24h >= 5 ? "bad" : i.paymentErrors24h >= 1 ? "warn" : i.paymentsEnabled ? "ok" : "unknown";
  const payHead =
    i.paymentErrors24h > 0 ? `Ödeme adreslerinde son 24 saatte ${i.paymentErrors24h} sunucu hatası var.`
    : i.paymentsEnabled ? "Ödeme alma açık; ödeme hatası görülmedi."
    : "Ödeme alma kapalı (sitede satın alma yok).";
  const pay: HealthCard = {
    id: "payment", title: "Ödeme", level: payLevel, headline: payHead,
    basis: "Ayardaki ödeme anahtarı + ödeme adreslerinde son 24 saatte kayda geçen sunucu hataları.",
  };

  // 3) E-posta: yalnız ayarın tanımlı olduğu ölçülebilir
  const mail: HealthCard = {
    id: "email", title: "E-posta", level: i.emailConfigured ? "ok" : "bad",
    headline: i.emailConfigured ? "E-posta hesabı tanımlı." : "E-posta hesabı tanımlı değil; e-postalar gitmez.",
    basis: "Sunucudaki e-posta hesabı ayarı var mı diye bakılır. Her e-postanın ulaştığı ölçülmez.",
  };

  // 4) Hatalar
  const open = visibleIncidents(i.incidents).filter((x) => x.status === "open");
  const crit = open.filter((x) => x.severity === "critical" || x.severity === "high").length;
  const med = open.filter((x) => x.severity === "medium").length;
  const stale = i.autoHealEnabled && (!i.lastRunAt || i.now.getTime() - new Date(i.lastRunAt).getTime() > 30 * 60_000);
  let errLevel: HealthLevel = crit > 0 ? "bad" : med > 0 || stale ? "warn" : "ok";
  if (!i.autoHealEnabled) errLevel = worst(errLevel, "warn");
  const errHead =
    crit > 0 ? `${crit} ciddi hata açık duruyor.`
    : med > 0 ? `${med} orta önemde açık hata var.`
    : !i.autoHealEnabled ? "Hata izleme kapalı; hatalar toplanmıyor."
    : stale ? "Hata analizi 30 dakikadır çalışmadı."
    : open.length > 0 ? `${open.length} küçük açık hata var, acil değil.`
    : "Açık hata yok.";
  const err: HealthCard = {
    id: "errors", title: "Hatalar", level: errLevel, headline: errHead,
    basis: "Otomatik hata analizinin açık olayları ve son analiz zamanı.",
  };

  const cards = [site0, pay, mail, err];
  const level = cards.reduce<HealthLevel>((acc, c) => (c.level === "unknown" ? acc : worst(acc, c.level)), "ok");
  return { level, cards };
}

/** Bir hata olayı için sade "ne yapmalıyım" önerisi. */
export function adviceFor(inc: Pick<Incident, "severity" | "server" | "count" | "visitors">): string {
  if (inc.severity === "critical") return "Acil: sitenin önemli bir yeri bozulmuş olabilir. Yazılım birimine bu olayı bildir.";
  if (inc.severity === "high") return inc.server ? "Sunucu tarafında tekrarlayan hata. Yazılım birimine bildir." : "Birçok ziyaretçiyi etkiliyor olabilir. Sayfayı kendin açıp dene, bozuksa bildir.";
  if (inc.severity === "medium") return "Acil değil. Bir gün içinde yazılım birimine bildir; kendiliğinden geçerse “Çözüldü” de.";
  return "Önemsiz görünüyor. Eklenti ya da tarayıcı kaynaklıysa “Yoksay” de.";
}
