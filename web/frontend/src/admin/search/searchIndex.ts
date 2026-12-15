import { PANEL_PAGES, type AdminTabId } from "../shell/panelNav";
import { buildToolAccessRows } from "../lib/toolAccessRegistry";

export type SearchTarget = { tab: AdminTabId; sub?: string; query?: string };
export type SearchEntry = {
  id: string;
  title: string;
  hint: string;
  group: "Ekran" | "Ayar" | "Araç" | "Paket" | "Kullanıcı" | "Kupon";
  keywords: string;
  target: SearchTarget;
};

/** Türkçe karakterleri ve büyük/küçük harf farkını yok sayar: İ/ı/i, Ş/s, Ğ/g, Ü/u, Ö/o, Ç/c. */
export function normalizeTr(s: string): string {
  return s
    .replace(/İ/g, "i")
    .replace(/I/g, "i")
    .toLocaleLowerCase("tr")
    .replace(/ı/g, "i")
    .replace(/ş/g, "s")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim();
}

const SETTINGS: Array<Omit<SearchEntry, "id" | "group">> = [
  { title: "Fiyatlar", hint: "Paket fiyatları (TL ve dolar)", keywords: "fiyat ucret tl dolar tutar kdv yillik aylik", target: { tab: "packages", sub: "prices" } },
  { title: "Limitler ve haklar", hint: "Günlük/aylık işlem, dosya boyutu, yapay zekâ hakkı", keywords: "limit hak kota gunluk aylik boyut toplu yapay zeka kredi", target: { tab: "packages", sub: "limits" } },
  { title: "Misafir dosya boyutu ve toplu sınırı", hint: "Üyeliksiz ziyaretçi: PDF, video, ses MB sınırı", keywords: "misafir uyeliksiz dosya boyut mb sinir toplu video ses pdf 80 100", target: { tab: "packages", sub: "access" } },
  { title: "Araç erişimi (misafir ve paketler)", hint: "Hangi araç kimde açık", keywords: "erisim arac kilit misafir uyeliksiz paket acik kapali", target: { tab: "packages", sub: "access" } },
  { title: "Ana sayfa fiyat kartları", hint: "Kartlardaki yazılar", keywords: "kart vitrin ana sayfa paket yazi", target: { tab: "packages", sub: "vitrin" } },
  { title: "Ek koltuk fiyatı", hint: "İşletme ekip havuzu", keywords: "koltuk ekip isletme business takim", target: { tab: "packages", sub: "prices" } },
  { title: "Bakım modu", hint: "Siteyi bakıma al", keywords: "bakim modu kapat site", target: { tab: "settings" } },
  { title: "Hız sınırı (dakikada en fazla işlem)", hint: "Bir kişi dakikada kaç işlem yapabilsin, aşarsa kaç dakika beklesin", keywords: "hiz siniri api guvenlik rate limit istek engel blok dakika", target: { tab: "settings-limits" } },
  { title: "Sitenin üstündeki duyuru (sistem duyurusu)", hint: "Duyuru şeridi, renk, bağlantı, Türkçe/İngilizce", keywords: "duyuru serit sistem bildirimi bakim uyari banner", target: { tab: "settings-announce" } },
  { title: "Yapay zekâ araçlarını aç / kapat", hint: "Çok yakında yazısı ve not", keywords: "yapay zeka ai arac ac kapat cok yakinda ozetle sohbet sozlesme", target: { tab: "settings-switches" } },
  { title: "Misafir PDF Sıkıştır ve PDF Düzenle hakları", hint: "Üyeliksiz ziyaretçi günlük hak, acil kapatma", keywords: "misafir ziyaretci siktir duzenle hak gunluk acil kapat", target: { tab: "settings-limits" } },
  { title: "Ayar geçmişi / eski hâle dön / fabrika ayarı", hint: "Yanlış kaydedilen ayarı geri al", keywords: "gecmis geri al sifirla reset fabrika varsayilan", target: { tab: "settings-history" } },
  { title: "Duyuru şeridi", hint: "Sitenin üstündeki duyuru", keywords: "duyuru serit banner", target: { tab: "content" } },
  { title: "Araç kapatma (bakım)", hint: "Aracı herkese kapat / yalnız yöneticiye aç", keywords: "arac kapat bakim yonetici pilot", target: { tab: "TOOLS" } },
  { title: "Masaüstü yükseltme mesajı", hint: "Masaüstü programında bekleme ekranı", keywords: "yukselt mesaj masaustu bekleme", target: { tab: "TOOLS" } },
  { title: "Araç kullanım istatistiği", hint: "Hangi araç ne kadar kullanılıyor", keywords: "arac kullanim istatistik ozet en cok", target: { tab: "analytics" } },
  { title: "İade", hint: "Ödemeler ve iade", keywords: "iade geri odeme", target: { tab: "payments" } },
  { title: "Fatura", hint: "Fatura kesme ve ödeme ayarları", keywords: "fatura odeme paytr", target: { tab: "payments" } },
  { title: "Toplu e-posta gönder", hint: "Üyelere duyuru e-postası, şablonlar, önizleme", keywords: "toplu eposta duyuru kampanya bulten gonder sablon yenilikler", target: { tab: "cmd-broadcast" } },
  { title: "Ana sayfaya yeni araç duyurusu / düğme koy", hint: "Duyuru kartı ve düğmenin gideceği yeri seç", keywords: "duyuru vitrin dugme buton yeni arac tanit ana sayfa hedef", target: { tab: "cmd-promo" } },
  { title: "İndirim kodları (kupon)", hint: "Kupon oluştur ve yönet", keywords: "kupon indirim kod promosyon", target: { tab: "cmd-coupons" } },
  { title: "Ücretsiz üyeye otomatik e-postalar", hint: "Karşılama, geri kazanım e-postaları", keywords: "otomatik eposta hosgeldin geri kazanim lifecycle", target: { tab: "cmd-mkt" } },
  { title: "Demo hesabı oluştur", hint: "Süreli deneme hesabı", keywords: "demo deneme hesap", target: { tab: "demo" } },
  { title: "Engellenen e-postalar", hint: "Kayıt olamayacak adresler", keywords: "engel bloke eposta yasakli", target: { tab: "blocked" } },
  { title: "Onay kayıtları (İYS, çerez)", hint: "Yasal onay kayıtları", keywords: "onay iys cerez kvkk yasal", target: { tab: "consents" } },
];

export function buildStaticIndex(): SearchEntry[] {
  const out: SearchEntry[] = [];
  for (const p of PANEL_PAGES) {
    for (const t of p.tabs) {
      out.push({ id: `tab:${t.id}`, title: t.label, hint: `${p.label} sayfası`, group: "Ekran", keywords: `${p.label} ${p.subtitle}`, target: { tab: t.id } });
    }
  }
  SETTINGS.forEach((s, i) => out.push({ ...s, id: `ayar:${i}`, group: "Ayar" }));
  for (const [name, label] of [["FREE", "Ücretsiz"], ["STARTER", "Başlangıç"], ["PLUS", "Plus"], ["PRO", "Pro"], ["BUSINESS", "İşletme"]] as const) {
    out.push({ id: `plan:${name}`, title: `${label} paketi`, hint: "Fiyat ve limitler", group: "Paket", keywords: `${name} paket plan`, target: { tab: "packages", sub: "prices" } });
  }
  return out;
}

/** Tüm araçlar: seçilince Araç erişimi tablosu o aracın satırına göre süzülür. */
export function buildToolIndex(serverKeys: readonly string[]): SearchEntry[] {
  return buildToolAccessRows(serverKeys).map((r) => ({
    id: `arac:${r.id}`,
    title: r.name,
    hint: `Araç hakkı · ${r.label}`,
    group: "Araç" as const,
    keywords: `${r.id} arac hak erisim`,
    target: { tab: "packages" as const, sub: "access", query: r.name },
  }));
}

export function searchEntries(entries: SearchEntry[], q: string, limit = 12): SearchEntry[] {
  const n = normalizeTr(q);
  if (!n) return [];
  const words = n.split(/\s+/).filter(Boolean);
  const scored: Array<{ e: SearchEntry; s: number }> = [];
  for (const e of entries) {
    const title = normalizeTr(e.title);
    const hay = `${title} ${normalizeTr(e.keywords)} ${normalizeTr(e.hint)}`;
    if (!words.every((w) => hay.includes(w))) continue;
    let s = 1;
    if (title === n) s = 100;
    else if (title.startsWith(n)) s = 50;
    else if (title.includes(n)) s = 30;
    else if (words.every((w) => title.includes(w))) s = 20;
    if (e.group === "Ayar" || e.group === "Ekran") s += 1;
    scored.push({ e, s });
  }
  scored.sort((a, b) => b.s - a.s);
  return scored.slice(0, limit).map((x) => x.e);
}
