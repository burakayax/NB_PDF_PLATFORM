import { pdfToolLabelTr } from "./pdfToolLabels";

/**
 * Kullanıcı detayındaki "Araç kullanımı" için okunur Türkçe araç adı.
 *
 * Aynı araç kayıtlarda iki biçimde gelir: sunucu kaydında araç kimliği ("merge"), cihaz kaydında sayfa adresinin
 * son parçası ("merge-pdf"). Önce eş adlar birleştirilir, sonra bilinen Türkçe ad, o da yoksa kimlik okunur hâle getirilir.
 */
const ALIASES: Record<string, string> = {
  "merge-pdf": "merge",
  "split-pdf": "split",
  "compress-pdf": "compress",
  "encrypt-pdf": "encrypt",
  "watermark-pdf": "watermark",
  "image-to-pdf": "image-to-pdf",
  "jpg-to-pdf": "image-to-pdf",
  "delete-pdf-pages": "delete-pages",
  "remove-pages": "delete-pages",
  "page-numbers-pdf": "page-numbers",
};

const EXTRA_LABELS: Record<string, string> = {
  "gorsel-sikistir": "Fotoğraf Sıkıştır",
  "gorsel-boyutlandir": "Fotoğraf Boyutlandır",
  "video-sikistirma": "Video Sıkıştır",
  "video-birlestirme": "Video Birleştir",
  "ses-sikistirma": "Ses Sıkıştır",
  "ses-birlestirme": "Ses Birleştir",
  "udf-to-pdf": "UDF'den PDF'e",
  "pdf-kesit-al": "PDF'ten Kesit Al",
  summarize: "Yapay zekâ: PDF özetle",
  chat: "Yapay zekâ: PDF ile sohbet",
  extract: "Yapay zekâ: Veri çıkar",
  translate: "Yapay zekâ: PDF çeviri",
  compare: "Yapay zekâ: PDF karşılaştır",
  redact: "Yapay zekâ: Veri gizle",
  quiz: "Yapay zekâ: Soru / test oluştur",
  "redact-pass": "Yapay zekâ: Veri gizleme hakkı verildi",
  "redact-use": "Yapay zekâ: Veri gizleme hakkı kullanıldı",
};

const AI_PREFIX = "Yapay zekâ:";

/** Aynı önek iki kez yazılmasın ("Yapay zekâ: Yapay zekâ: ...") — kimlik zaten okunur bir ad olarak gelse de tek önek kalır. */
function collapseAiPrefix(label: string): string {
  let out = label.trim();
  let prefixed = false;
  while (out.toLowerCase().startsWith(AI_PREFIX.toLowerCase())) {
    out = out.slice(AI_PREFIX.length).trim();
    prefixed = true;
  }
  return prefixed ? `${AI_PREFIX} ${out}` : out;
}

/** Yapay zekâ satırında tür rozeti zaten "Yapay zekâ" yazdığı için önek atılmış ad. */
export function toolUsageLabelNoAiPrefix(id: string): string {
  const l = toolUsageLabel(id);
  return l.startsWith(AI_PREFIX) ? l.slice(AI_PREFIX.length).trim() : l;
}

/** Ortak anahtar: aynı aracın sunucu ve cihaz kayıtlarını tek satırda toplamak için. */
export function toolUsageKey(id: string): string {
  return ALIASES[id] ?? id;
}

export function toolUsageLabel(id: string): string {
  if (id.trim().toLowerCase().startsWith(AI_PREFIX.toLowerCase())) return collapseAiPrefix(id);
  const key = toolUsageKey(id);
  const batch = key.startsWith("batch-");
  const base = batch ? key.slice("batch-".length) : key;
  const known = pdfToolLabelTr(base);
  let label: string;
  if (known !== base) label = known;
  else if (EXTRA_LABELS[base]) label = EXTRA_LABELS[base];
  else {
    const cleaned = base.replace(/[-_]+/g, " ").trim();
    label = cleaned ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1) : id;
  }
  return collapseAiPrefix(batch ? `${label} (toplu)` : label);
}

export const TOOL_KIND_LABEL: Record<"server" | "device" | "ai", { title: string; hint: string }> = {
  server: { title: "Sunucuda işlendi", hint: "İşlem hakkından (günlük/aylık) düştü" },
  device: { title: "Cihazında işlendi", hint: "Dosya sunucuya gitmedi; hak düşmedi" },
  ai: { title: "Yapay zekâ", hint: "Yapay zekâ hakkından düştü" },
};
