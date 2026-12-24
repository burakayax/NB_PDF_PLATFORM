/**
 * ARAÇ BULUCU — cümleden araca. Tamamı tarayıcıda çalışır; yazılan metin hiçbir yere gönderilmez.
 */
import { TOOLS } from "../toolCatalog";
import { normalizeSearch } from "../toolSearch";
import { NOT_OFFERED, PHRASES, STOP_WORDS, TOPICS, type NotOfferedId, type TopicId } from "./lexicon";
import { SITUATIONS } from "./situations";

export type FinderResult =
  | { kind: "tools"; ids: string[] }
  /** Patron'un panelden yazdığı cevap ve/veya düğme hedefi ("page:signup", "path:/blog"). */
  | { kind: "taught"; ids: string[]; answer: string; target: string }
  | { kind: "convert-ask"; ids: string[] }
  | { kind: "not-offered"; id: NotOfferedId; ids: string[] }
  | { kind: "advice"; id: string; ids: string[] }
  | { kind: "guess"; ids: string[] }
  | { kind: "topic"; id: TopicId }
  | { kind: "none" };

// ── Metni hazırlama ─────────────────────────────────────────────────────────

function prepare(text: string): string {
  return normalizeSearch(text)
    .replace(/i ?love ?pdf|small ?pdf|pdf ?24|adobe|acrobat|canva/g, " ")
    .replace(/[’'`´]/g, "") // "PDF'yi" → "pdfyi", "Word'e" → "worde"
    .replace(/\be[ -](imza|devlet|basvuru)/g, "e-$1")
    .replace(/[^a-z0-9\-/;]+/g, " ")
    .trim();
}

/** "resmi sıkıştır" → resim (ünlü düşmesi); "resmi kurum" (resmî) ise olduğu gibi kalır. */
const IMAGE_ACTION = /^(sikistir|kucult|buyut|cevir|donustur|boyut|duzenle|kirp|dondur|pdf|jpg|png|jpeg|al|cikar|kaydet|indir|yap|sil|netles|olcu|kalite|cozunur|degistir|ekle|koy|birlestir|oku|gonder)/;
function tokenize(text: string): string[] {
  const tokens = prepare(text).split(" ").filter(Boolean);
  return tokens.map((t, i) => (/^resm(i|in|ini|ler)$/.test(t) && IMAGE_ACTION.test(tokens[i + 1] ?? "") ? "resim" + t.slice(4) : t));
}

/** Her aracın kendi adı (TR + EN) da bir ifadedir; yeni eklenen araç adıyla hemen bulunur. */
const ALL_PHRASES: Record<string, string[]> = Object.fromEntries(
  TOOLS.map((t) => [
    t.id,
    [...(PHRASES[t.id] ?? []), ...[t.tr.name, t.en.name].map((name) => tokenize(name).join(" "))],
  ]),
);

/** Sözlükte bilinen kökler: bunlardan biriyle başlayan kelime "yazım hatası" sayılmaz. */
const KNOWN_STEMS = [
  ...new Set(
    Object.values(PHRASES)
      .flat()
      .flatMap((p) => p.split(/[ |]/))
      .filter((w) => w.length >= 5 && !w.startsWith("=")),
  ),
];
const isKnownWord = (token: string): boolean => KNOWN_STEMS.some((stem) => token.startsWith(stem));

// ── Yazım hatası: tek harf eksik/fazla/yanlış ya da yan yana iki harf yer değiştirmiş ──
function oneEditApart(a: string, b: string): boolean {
  if (a === b) return true;
  const d = a.length - b.length;
  if (d > 1 || d < -1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (d === 0) {
    return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  }
  return d > 0 ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

/** Kelimenin ifadedeki köke uyumu: 1 = tam kök, 0.7 = yazım hatasıyla, 0 = uymuyor. */
function wordFit(token: string, alt: string): number {
  if (alt.startsWith("=")) return token === alt.slice(1) ? 1 : 0;
  // 3 harf ve altı kökler başka kelimelerin içine kolay kaçar ("al" → "almanca").
  if (alt.length <= 2) return token === alt ? 1 : 0;
  if (token.startsWith(alt)) return 1;
  // Yazım hatası yalnız uzun köklerde ve ilk harf tutuyorsa hoş görülür.
  if (alt.length >= 5 && token[0] === alt[0] && !STOP_WORDS.has(token) && !isKnownWord(token)) {
    const n = alt.length;
    if ([n - 1, n, n + 1].some((len) => oneEditApart(token.slice(0, len), alt))) return 0.7;
  }
  return 0;
}

/** İfade cümlede geçiyorsa puanı; her kelime ayrı bir cümle kelimesine denk gelmelidir. */
function phraseScore(tokens: string[], phrase: string): number {
  const parts = phrase.split(" ");
  const used = new Set<number>();
  let score = 0;
  for (const part of parts) {
    let best = 0;
    let at = -1;
    for (const alt of part.split("|")) {
      for (let i = 0; i < tokens.length; i++) {
        if (used.has(i)) continue;
        const fit = wordFit(tokens[i]!, alt);
        // "pdf" her cümlede geçer; ayırt edici değildir.
        // Eşitlikte uzun kök kazanır: "imzalat", "imzala"dan belirgindir.
        const weighted = fit * (alt === "pdf" ? 0.4 : 1 + alt.length / 1000);
        if (weighted > best) {
          best = weighted;
          at = i;
        }
      }
    }
    if (at < 0) return 0;
    used.add(at);
    score += best;
  }
  // Çok kelimeli ifade daha belirgindir: "foto küçült", yalnız "küçült"ü geçer.
  return score + Math.max(0, parts.length - 1) * 0.75;
}

function bestScore(tokens: string[], phrases: string[]): number {
  let best = 0;
  let extra = 0;
  for (const p of phrases) {
    const s = phraseScore(tokens, p);
    if (s > best) {
      extra += best * 0.15;
      best = s;
    } else extra += s * 0.15;
  }
  return best + Math.min(extra, 0.6);
}

// ── Dönüştürme: yön önemlidir ("pdf'yi word yap" ≠ "word'ü pdf yap") ─────────

type Format = "pdf" | "word" | "excel" | "ppt" | "image" | "udf" | "html" | "text" | "markdown" | "rtf" | "odt" | "epub" | "tiff";

const FORMAT_STEMS: [Format, RegExp][] = [
  ["pdf", /^pdf/],
  ["word", /^(word|wort|docx|doc(?=$|ye|dan))/],
  ["excel", /^(excel|exel|xlsx?)/],
  ["ppt", /^(powerpoint|power|pptx?|sunum|slayt|slide)/],
  ["image", /^(jpe?g|jpg|png|gif|webp|bmp|heic|resim|resm|foto|gorsel|image|picture|photo)/],
  ["udf", /^(udf|uyap)/],
  ["html", /^(html|website|webpage)/],
  ["text", /^(txt|metin|metn|text)/],
  ["markdown", /^(markdown|md(den|dan|ye|ya|yi|i|e|a)?$)/],
  ["rtf", /^rtf/],
  ["odt", /^odt/],
  ["epub", /^(epub|ekitap|ekitab|e-kitap|e-kitab)/],
  ["tiff", /^tiff?/],
];

const CONVERSIONS: Record<string, string> = {
  "pdf>word": "pdf-to-word",
  "word>pdf": "word-to-pdf",
  "pdf>excel": "pdf-to-excel",
  "excel>pdf": "excel-to-pdf",
  "pdf>ppt": "pdf-to-ppt",
  "ppt>pdf": "ppt-to-pdf",
  "pdf>image": "pdf-to-image",
  "image>pdf": "image-to-pdf",
  "html>pdf": "html-to-pdf",
  "pdf>text": "pdf-to-text",
  "text>pdf": "txt-to-pdf",
  "markdown>pdf": "markdown-to-pdf",
  "pdf>markdown": "pdf-to-markdown",
  "rtf>pdf": "rtf-to-pdf",
  "odt>pdf": "odt-to-pdf",
  "epub>pdf": "epub-to-pdf",
  "pdf>epub": "pdf-to-epub",
  "tiff>pdf": "tiff-to-pdf",
  "udf>pdf": "udf-to-pdf",
  "pdf>udf": "pdf-to-udf",
  "word>udf": "word-to-udf",
  "udf>word": "udf-to-word",
  "image>udf": "image-to-udf",
  "tiff>udf": "image-to-udf",
};

const CONVERT_VERB = /^(cevir|ceviri|donustur|donusum|yap(?:mak|ma|in|sam|iyim)?$|kaydet|aktar|olustur|getir|convert|turn|save|make)/;
/** Bu fiiller varsa cümle dönüştürme değil, başka bir iş anlatır ("pdf'ten resim çıkar"). */
const OTHER_VERB = /^(add|insert|attach|append|put|extract|cikar|cikart|karsilastir|compare|highlight|mirror|watermark)/;

type Mention = { format: Format; at: number; role: "from" | "to" | null };

function formatMentions(tokens: string[]): Mention[] {
  const out: Mention[] = [];
  tokens.forEach((token, at) => {
    const hit = FORMAT_STEMS.find(([, re]) => re.test(token));
    if (!hit) return;
    const [format, re] = hit;
    if (out.some((m) => m.format === format)) return;
    const suffix = token.replace(re, "");
    let role: Mention["role"] = null;
    if (/(den|dan|ten|tan)$/.test(suffix)) role = "from"; // wordden, pdften, resimden
    else if (/^(e|a|ye|ya|i?ne|une|ine)$/.test(suffix) || /^(x|l)?[ea]$/.test(suffix)) role = "to"; // worde, pdfe, pdfye
    const prev = tokens[at - 1];
    const next = tokens[at + 1];
    if (next === "e" || next === "a" || next === "ye" || next === "ya") role = "to"; // "udf ye"
    if (next === "olarak" || next === "formatinda" || next === "haline" || next === "as") role = "to"; // "pdf olarak kaydet" (yalnız iki biçim varsa; bkz. aşağısı)
    if (prev === "to" || prev === "into") role = "to"; // "convert x to pdf"
    if (prev === "from" || next === "to" || next === "into") role = "from";
    out.push({ format, at, role });
  });
  // Tek biçim varken "olarak" yön göstermez: "sayfayı pdf olarak kaydet" iki biçimli bir dönüştürme değildir.
  if (out.length === 1 && out[0]!.role === "to" && tokens[out[0]!.at + 1] === "olarak") out[0]!.role = null;
  return out;
}

function detectConversion(tokens: string[]): { id?: string; ask?: string[] } | null {
  if (tokens.some((t) => OTHER_VERB.test(t))) return null;
  const mentions = formatMentions(tokens);
  const hasVerb = tokens.some((t) => CONVERT_VERB.test(t) || t === "to");

  if (mentions.length >= 2) {
    let from = mentions.find((m) => m.role === "from");
    let to = mentions.find((m) => m.role === "to" && m !== from);
    // Ek yoksa Türkçe/İngilizce arama alışkanlığı: ilk yazılan kaynak, ikincisi hedef.
    if (!from) from = mentions.find((m) => m !== to);
    if (!to) to = mentions.find((m) => m !== from);
    if (!from || !to) return null;
    const id = CONVERSIONS[`${from.format}>${to.format}`];
    // Fiil de ek de yoksa yalnız çıplak "pdf word" gibi aramalar dönüştürme sayılır.
    const bare = tokens.every((t) => STOP_WORDS.has(t) || FORMAT_STEMS.some(([, re]) => re.test(t)));
    const marked = mentions.some((m) => m.role) || hasVerb || bare;
    return id && marked ? { id } : null;
  }

  if (mentions.length === 1 && hasVerb) {
    const only = mentions[0]!;
    // Tek biçim + "yap/çevir": "fotoğrafı pdf yap" iki biçimlidir; burada yalnız biri yazılmış.
    if (only.format === "pdf") {
      if (only.role === "to") return { ask: ["word-to-pdf", "image-to-pdf", "excel-to-pdf"] };
      const rest = tokens.filter((t) => !CONVERT_VERB.test(t) && !STOP_WORDS.has(t) && !t.startsWith("pdf"));
      if (rest.length === 0) return { ask: ["pdf-to-word", "pdf-to-excel", "pdf-to-image"] };
    }
  }
  return null;
}

// ── Tahmin: hiçbir ifade tutmadıysa araç adı/açıklamasıyla ortak kelime ara ──

const TOOL_WORDS = TOOLS.map((t) => ({
  id: t.id,
  words: tokenize(`${t.tr.name} ${t.tr.desc} ${t.en.name} ${t.en.desc}`).filter((w) => w.length >= 5 && !STOP_WORDS.has(w)),
}));

function guessTools(tokens: string[]): string[] {
  const useful = tokens.filter((t) => t.length >= 5 && !STOP_WORDS.has(t));
  return TOOL_WORDS.map(({ id, words }) => ({
    id,
    hits: useful.filter((t) => words.some((w) => w.slice(0, 5) === t.slice(0, 5))).length,
  }))
    .filter((x) => x.hits > 0)
    .sort((a, b) => b.hits - a.hits)
    .slice(0, 3)
    .map((x) => x.id);
}

// ── Kelime puanı: cümlenin KELİMELERİNİ araçların kelimeleriyle eşleştirir ────────────────
// Kalıp aramanın tamamlayıcısıdır. Bir kelime ne kadar az araçta geçiyorsa o kadar ayırt edicidir
// ("fotoğraf" birkaç araçta, "al" hemen hepsinde geçer). Cümlede bir aracın daha çok kelimesi
// geçiyorsa o araç öne çıkar: "içindeki fotoğrafları almak" → Görselleri Çıkar.

/** Her cümlede geçen genel fiiller/sözcükler ayırt edici değildir; kelime puanından çıkarılır. */
const GENERIC_WORD = /^(cevir|donustur|yap|kaydet|indir|nasil|okun|yazil|gonder|kullan|istiyor|almak|alma|etmek|edil|yapil|ucret|hizli|kolay|online|iphone|android|telefon|mobil|free|how|use|using|convert|make|want|need|file|veya|ya da|olarak|haline|hale|getir|ekle|eklen|olustur|dosyalar|belgeler|bilgisayar|program|uygulama|site|web|app|tool|cok|tum|her|hep|daha|bugun|yarin|simdi|lazim|gerek|bazi|biraz|sadece|artik|zaten|boyle|soyle|mumkun|olur|olmaz|var|yok|bana$|arac|many|much|all|every|some|just)/;
const isGeneric = (w: string): boolean => STOP_WORDS.has(w) || GENERIC_WORD.test(w);

const WORD_SOURCES = TOOLS.map((t) => {
  const own = new Map<string, number>();
  const add = (words: string[], weight: number) => {
    for (const w of words) if (w.length >= 3 && !isGeneric(w) && (own.get(w) ?? 0) < weight) own.set(w, weight);
  };
  add((ALL_PHRASES[t.id] ?? []).flatMap((p) => p.split(/[ |]/).map((w) => w.replace(/^=/, ""))), 1);
  add(tokenize(`${t.tr.name} ${t.en.name}`), 1);
  add(tokenize(`${t.tr.desc} ${t.en.desc}`).filter((w) => w.length >= 4), 0.55);
  return { id: t.id, words: own };
});

const WORD_DF = new Map<string, number>();
for (const { words } of WORD_SOURCES) for (const w of words.keys()) WORD_DF.set(w, (WORD_DF.get(w) ?? 0) + 1);
const WORD_IDF = (w: string) => Math.log(1 + WORD_SOURCES.length / (WORD_DF.get(w) ?? 1));

const wordMatches = (token: string, stem: string): boolean =>
  token === stem || (stem.length >= 4 && token.startsWith(stem)) || (token.length >= 5 && stem.length > token.length && stem.length - token.length <= 3 && stem.startsWith(token));

/** Puan + "aracın kendi kelimesi (kalıp/ad) de geçti mi" (yalnız açıklama kelimesi eşleşmesi zayıf sayılır). */
function wordScores(tokens: string[]): Map<string, { sum: number; core: boolean }> {
  const useful = [...new Set(tokens.filter((t) => t.length >= 2 && !isGeneric(t)))];
  const out = new Map<string, { sum: number; core: boolean }>();
  for (const { id, words } of WORD_SOURCES) {
    let sum = 0;
    let core = false;
    for (const token of useful) {
      let best = 0;
      let bestWeight = 0;
      for (const [stem, weight] of words) {
        if (weight * WORD_IDF(stem) > best && wordMatches(token, stem)) {
          best = weight * WORD_IDF(stem);
          bestWeight = weight;
        }
      }
      sum += best;
      if (bestWeight >= 1) core = true;
    }
    if (sum > 0) out.set(id, { sum, core });
  }
  return out;
}

// ── Dosya uzantısı: "udf", "docx dosyası", ".xlsx" → o türle çalışan araçlar ───────────────

const EXTENSIONS: { re: RegExp; ids: string[] }[] = [
  { re: /^(udf|uyap)[a-z]{0,4}$/, ids: ["udf-to-pdf", "udf-viewer", "pdf-to-udf", "udf-to-word", "word-to-udf"] },
  { re: /^(docx|doc|word|dokuman|docs)[a-z]{0,3}$/, ids: ["word-to-pdf", "pdf-to-word", "word-to-udf"] },
  { re: /^(xlsx|xls|excel|exel|csv)[a-z]{0,3}$/, ids: ["excel-to-pdf", "pdf-to-excel"] },
  { re: /^(pptx|ppt|powerpoint|sunum)[a-z]{0,4}$/, ids: ["ppt-to-pdf", "pdf-to-ppt"] },
  { re: /^(jpg|jpeg|png|gif|webp|bmp|heic|svg)[a-z]{0,3}$/, ids: ["image-to-pdf", "pdf-to-image", "gorsel-sikistir"] },
  { re: /^tiff?[a-z]{0,3}$/, ids: ["tiff-to-pdf", "image-to-udf"] },
  { re: /^(html|htm)[a-z]{0,3}$/, ids: ["html-to-pdf"] },
  { re: /^txt[a-z]{0,3}$/, ids: ["txt-to-pdf", "pdf-to-text"] },
  { re: /^(md|markdown)[a-z]{0,3}$/, ids: ["markdown-to-pdf", "pdf-to-markdown"] },
  { re: /^rtf[a-z]{0,3}$/, ids: ["rtf-to-pdf"] },
  { re: /^odt[a-z]{0,3}$/, ids: ["odt-to-pdf"] },
  { re: /^(epub|e-?kitap|e-?kitab)[a-z]{0,3}$/, ids: ["epub-to-pdf", "pdf-to-epub"] },
  { re: /^pdf-?\/?a[a-z]{0,3}$/, ids: ["pdf-to-pdfa"] },
  { re: /^(mp3|wav|ses)[a-z]{0,3}$/, ids: ["ses-donusturucu", "ses-kesme", "pdf-sesli-oku"] },
];
/** Uzantıyla birlikte geçebilen, işi belirtmeyen sözcükler ("udf dosyası nedir"). */
const EXTENSION_NOISE = /^(dosya|belge|evrak|format|uzanti|uzantili|nedir|nasil|olan|ne|icin|ile|bir$|bu$|var|lazim|gerek|istiyorum|dosyam|dosyasi)/;
const OPEN_VERB = /^(ac|acil|acmak|acmam|goruntule|gor|view|open|oku)/;

function extensionTools(tokens: string[]): string[] | null {
  const rest = tokens.filter((t) => !EXTENSION_NOISE.test(t) && !STOP_WORDS.has(t));
  if (rest.length === 0 || rest.length > 3) return null;
  const hits = rest.map((t) => EXTENSIONS.find((e) => e.re.test(t))).filter((e): e is (typeof EXTENSIONS)[number] => !!e);
  const verbs = rest.filter((t) => !EXTENSIONS.some((e) => e.re.test(t)));
  // Uzantı dışında kalan sözcükler yalnızca "aç/görüntüle" ise bu kısayol geçerlidir.
  if (hits.length === 0 || verbs.some((t) => !OPEN_VERB.test(t))) return null;
  // İki ayrı türden söz ediliyorsa bu bir dönüştürme cümlesidir ("udf'den word'e"); yön kuralı karar verir.
  if (new Set(hits).size > 1) return null;
  const ids = hits[0]!.ids;
  return verbs.length > 0 && ids.includes("udf-viewer") ? ["udf-viewer", ...ids.filter((i) => i !== "udf-viewer")].slice(0, 3) : ids.slice(0, 3);
}

// ── Ana giriş ───────────────────────────────────────────────────────────────

const MIN_SCORE = 0.95;
const WORD_WEIGHT = 0.5;
const WORD_MIN = 1.5;

// ── Panelden öğretilen kurallar: "bu cümle şu araca gitsin" ─────────────────
export type LearnedRule = { phrase: string; toolIds: string[]; answer?: string; target?: string };
let learned: { phrase: string; ids: string[]; answer: string; target: string }[] = [];

/** Sunucudan gelen kuralları hazırlar; silinmiş bir aracı gösteren kural atlanır. */
export function setLearnedRules(rules: LearnedRule[]): void {
  const known = new Set(TOOLS.map((t) => t.id));
  learned = rules
    .map((r) => ({
      phrase: tokenize(r.phrase).join(" "),
      ids: r.toolIds.filter((id) => known.has(id)),
      answer: (r.answer ?? "").trim(),
      target: (r.target ?? "").trim(),
    }))
    // Aracı silinmiş, cevabı ve sayfa hedefi de olmayan kural atlanır.
    .filter((r) => r.phrase && (r.ids.length > 0 || r.target !== "" || r.answer !== ""));
}

export function findTools(text: string): FinderResult {
  const tokens = tokenize(text);
  if (tokens.length === 0) return { kind: "none" };

  // Patron'un öğrettiği kural her şeyden önce gelir.
  const taught = learned.map((r) => ({ r, score: phraseScore(tokens, r.phrase) })).filter((x) => x.score > 0).sort((a, b) => b.score - a.score)[0];
  if (taught) {
    return taught.r.answer || taught.r.target
      ? { kind: "taught", ids: taught.r.ids, answer: taught.r.answer, target: taught.r.target }
      : { kind: "tools", ids: taught.r.ids };
  }

  for (const [id, entry] of Object.entries(NOT_OFFERED) as [NotOfferedId, (typeof NOT_OFFERED)[NotOfferedId]][]) {
    if (entry.phrases.some((p) => phraseScore(tokens, p) > 0)) return { kind: "not-offered", id, ids: entry.instead };
  }

  const byExtension = extensionTools(tokens);
  if (byExtension) return { kind: "tools", ids: byExtension };

  // Derdini anlatan cümle ("yazılar küçük") araç puanlamasından önce açıklamalı cevap alır.
  const situation = SITUATIONS.filter((s) => !s.unless?.some((u) => tokens.some((t) => t.startsWith(u))))
    .map((s) => ({ s, score: bestScore(tokens, s.phrases) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)[0]?.s;
  if (situation) return { kind: "advice", id: situation.id, ids: situation.tools };

  const scores = new Map<string, number>();
  for (const [id, phrases] of Object.entries(ALL_PHRASES)) {
    const s = bestScore(tokens, phrases);
    if (s >= MIN_SCORE * 0.7) scores.set(id, s);
  }

  // Kelime puanı kalıp puanına eklenir; kalıp tutmayan cümleyi de kelimeleri kurtarır.
  const conversion = detectConversion(tokens);
  if (conversion?.id) {
    scores.set(conversion.id, (scores.get(conversion.id) ?? 0) + 3.2);
    // Yön belliyse diğer dönüştürme araçları listeye karışmaz ("txt'den pdf'e", "resimden udf'ye").
    for (const other of new Set(Object.values(CONVERSIONS))) if (other !== conversion.id) scores.delete(other);
  }

  // Kelime puanı: kalıp tutmayan ya da zayıf kalan cümleyi kurtarır. Kalıp zaten güçlü sonuç verdiyse
  // (ya da yön belliyse: "pdf'ten word'e") sıralamaya karışmaz.
  const phraseTop = Math.max(0, ...scores.values());
  if (phraseTop < MIN_SCORE && !conversion?.id) {
    for (const [id, w] of wordScores(tokens)) {
      if (w.core && w.sum >= WORD_MIN) scores.set(id, (scores.get(id) ?? 0) + w.sum * WORD_WEIGHT);
    }
  }

  const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1]);
  const top = ranked[0]?.[1] ?? 0;

  if (conversion?.ask && top < 2) return { kind: "convert-ask", ids: conversion.ask };

  const topic = (Object.entries(TOPICS) as [TopicId, string[]][]).find(([, phrases]) =>
    phrases.some((p) => phraseScore(tokens, p) >= 1),
  )?.[0];
  // «Instagram adresiniz / hesabınız» bizi sorar; ağın adı araç sanılmasın.
  if (topic === "social" && tokens.some((t) => /^(adresiniz|adresleriniz|hesabiniz|hesaplariniz)/.test(t))) {
    return { kind: "topic", id: topic };
  }
  // Araç anlatan cümle önceliklidir; yalnız gizlilik sorusu zayıf bir araç eşleşmesinin önüne geçer.
  if (topic && (top < MIN_SCORE || (topic === "privacy" && top < 2))) {
    return { kind: "topic", id: topic };
  }

  if (top < MIN_SCORE * 0.7) {
    const guess = guessTools(tokens);
    // Tek bir ortak kelime tesadüf olabilir; en az bir iş fiili/dosya sözcüğü de geçmeli.
    const aboutFiles = tokens.some((t) => /^(pdf|dosya|belge|evrak|sayfa|file|document|page)/.test(t));
    return guess.length && aboutFiles ? { kind: "guess", ids: guess } : { kind: "none" };
  }
  // En iyiye yakın olanlar "bunlar da olabilir" diye gösterilir; en çok 3.
  const ids = ranked.filter(([, s]) => s >= top * 0.6).slice(0, 3).map(([id]) => id);
  // İki işi birden anlatan cümle ("resimleri çıkar ve birleştir"): ilk aracın açıklamadığı kelimelerde
  // başka bir aracın belirgin kelimesi varsa o da eklenir.
  const lead = WORD_SOURCES.find((w) => w.id === ids[0]);
  if (lead && ids.length < 3 && !conversion?.id) {
    const rest = tokens.filter((t) => !isGeneric(t) && ![...lead.words.keys()].some((stem) => wordMatches(t, stem)));
    if (rest.length > 0) {
      const extra = Object.entries(ALL_PHRASES)
        .filter(([id]) => !ids.includes(id))
        .map(([id, phrases]) => [id, bestScore(rest, phrases)] as const)
        .filter(([, sc]) => sc >= MIN_SCORE)
        .sort((x, y) => y[1] - x[1])
        .slice(0, 3 - ids.length);
      ids.push(...extra.map(([id]) => id));
    }
  }
  return { kind: "tools", ids };
}
