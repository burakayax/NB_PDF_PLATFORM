/** Demo yönetim ekranının kuralları: araç satırları, hazır şablonlar, süzgeçler, form → istek. */
import type { DemoConfig, DemoDraftInput, DemoListStatus, DemoMeta, DemoRow, DemoStartMode } from "../../api/demoAdmin";
import type { DemoPlanName } from "../../api/demo";
import { AI_SCREEN_TOOL_IDS, DEMO_TOOL_GROUPS } from "../../lib/demoAccess";
import { TOOLS, type CategoryId } from "../../lib/toolCatalog";

export const CATEGORY_LABELS: Record<CategoryId, string> = {
  ai: "Yapay zekâ ekranları",
  edit: "Düzenleme",
  scan: "Tarama ve metin tanıma",
  convert: "Dönüştürme",
  security: "Güvenlik",
  legal: "Hukuk / UYAP",
  photo: "Fotoğraf",
  video: "Video ve ses",
};

export const PLAN_LABELS: Record<DemoPlanName, string> = {
  FREE: "Ücretsiz",
  STARTER: "Başlangıç",
  PLUS: "Plus",
  PRO: "Pro",
  BUSINESS: "İşletme",
};

export type ToolRow = {
  key: string;
  label: string;
  cat: CategoryId;
  /** Bu satırın açıp kapattığı araç kimlikleri (gruplarda birden fazla). */
  ids: string[];
  /** Sunucuda da kapatılabilir mi? Değilse kilit yalnız ekrandadır. */
  server: boolean;
  closed: boolean;
};

/** Yapay zekâ ekranları burada listelenmez: onları "Yapay zekâ" bölümü yönetir. */
export function buildToolRows(meta: Pick<DemoMeta, "serverTools" | "closedForEveryone">): ToolRow[] {
  const rows: ToolRow[] = [];
  const done = new Set<string>();
  for (const tool of TOOLS) {
    if (done.has(tool.id) || AI_SCREEN_TOOL_IDS.includes(tool.id)) continue;
    const group = DEMO_TOOL_GROUPS.find((g) => g.ids.includes(tool.id));
    const ids = group ? group.ids : [tool.id];
    ids.forEach((id) => done.add(id));
    rows.push({
      key: group ? group.key : tool.id,
      label: group ? group.label : tool.tr.name,
      cat: tool.cat,
      ids,
      server: ids.some((id) => meta.serverTools.includes(id)),
      closed: ids.every((id) => meta.closedForEveryone.includes(id)),
    });
  }
  return rows;
}

export const isRowOpen = (config: DemoConfig, row: ToolRow) => row.ids.some((id) => config.tools.open.includes(id));

export function setRowsOpen(config: DemoConfig, rows: ToolRow[], open: boolean): DemoConfig {
  const ids = new Set(rows.flatMap((r) => r.ids));
  const rest = config.tools.open.filter((id) => !ids.has(id));
  return { ...config, tools: { ...config.tools, open: open ? [...rest, ...ids] : rest } };
}

/**
 * Paket seçilince başlangıç ayarı. Sunucu yalnız sunucu araçlarının paket varsayılanını bilir;
 * tarayıcıda çalışan araçlar burada açık olarak eklenir (yoksa demoda kilitli görünürlerdi).
 */
export function configForPlan(meta: DemoMeta, plan: DemoPlanName): DemoConfig {
  const base = structuredClone(meta.defaults[plan]);
  const deviceIds = buildToolRows(meta)
    .filter((r) => !r.server)
    .flatMap((r) => r.ids);
  base.tools.open = [...new Set([...base.tools.open, ...deviceIds])];
  return base;
}

export type DurationUnit = "day" | "hour";

export type DemoForm = {
  email: string;
  firstName: string;
  lastName: string;
  company: string;
  note: string;
  passwordMode: "auto" | "manual";
  password: string;
  forcePasswordChange: boolean;
  sendEmail: boolean;
  emailLanguage: "tr" | "en";
  startMode: DemoStartMode;
  startsAt: string;
  endMode: "duration" | "date";
  duration: number;
  unit: DurationUnit;
  endsAt: string;
  firstLoginDeadline: string;
  plan: DemoPlanName;
  config: DemoConfig;
};

export function emptyForm(meta: DemoMeta): DemoForm {
  return {
    email: "",
    firstName: "",
    lastName: "",
    company: "",
    note: "",
    passwordMode: "auto",
    password: "",
    forcePasswordChange: false,
    sendEmail: true,
    emailLanguage: "tr",
    startMode: "FIRST_LOGIN",
    startsAt: "",
    endMode: "duration",
    duration: 7,
    unit: "day",
    endsAt: "",
    firstLoginDeadline: "",
    plan: "PRO",
    config: configForPlan(meta, "PRO"),
  };
}

export type DemoPreset = { key: string; label: string; hint: string; apply: (meta: DemoMeta, form: DemoForm) => DemoForm };

function preset(
  form: DemoForm,
  meta: DemoMeta,
  plan: DemoPlanName,
  days: number,
  tune: (config: DemoConfig) => void,
): DemoForm {
  const config = configForPlan(meta, plan);
  tune(config);
  return { ...form, plan, config, startMode: "FIRST_LOGIN", endMode: "duration", duration: days, unit: "day" };
}

export const DEMO_PRESETS: DemoPreset[] = [
  {
    key: "quick",
    label: "3 gün hızlı deneme",
    hint: "Pro · 30 işlem · 10 yapay zekâ hakkı",
    apply: (meta, form) =>
      preset(form, meta, "PRO", 3, (c) => {
        c.ops.total = 30;
        c.ai.totalCredits = 10;
      }),
  },
  {
    key: "corporate",
    label: "14 gün kurumsal",
    hint: "İşletme · 500 işlem · 50 yapay zekâ hakkı · 3 oturum",
    apply: (meta, form) =>
      preset(form, meta, "BUSINESS", 14, (c) => {
        c.ops.total = 500;
        c.ai.totalCredits = 50;
        c.security.maxSessions = 3;
      }),
  },
  {
    key: "tender",
    label: "İhale müşterisi",
    hint: "İşletme · 7 gün · Sözleşme Denetçisi açık · 80 detaylı denetim kredisi",
    apply: (meta, form) =>
      preset(form, meta, "BUSINESS", 7, (c) => {
        c.ops.total = 100;
        c.ai.totalCredits = 20;
        c.ai.tools = [...new Set([...c.ai.tools, "sozlesme-denetci"])];
        c.ai.contractQuick = true;
        c.ai.contractDeep = true;
        c.ai.deepCredits = 80;
      }),
  },
];

/** `datetime-local` değeri → ISO. Boşsa null. */
export const localToIso = (value: string): string | null => (value ? new Date(value).toISOString() : null);

export function toDraftInput(form: DemoForm): DemoDraftInput {
  const usesDate = form.startMode !== "FIRST_LOGIN" && form.endMode === "date";
  return {
    email: form.email.trim(),
    firstName: form.firstName.trim(),
    lastName: form.lastName.trim(),
    plan: form.plan,
    startMode: form.startMode,
    startsAt: form.startMode === "SCHEDULED" ? localToIso(form.startsAt) : null,
    endsAt: usesDate ? localToIso(form.endsAt) : null,
    durationHours: usesDate ? null : Math.max(1, Math.round(form.duration * (form.unit === "day" ? 24 : 1))),
    firstLoginDeadline: form.startMode === "FIRST_LOGIN" ? localToIso(form.firstLoginDeadline) : null,
    forcePasswordChange: form.forcePasswordChange,
    password: form.passwordMode === "manual" ? form.password : null,
    emailLanguage: form.emailLanguage,
    config: form.config,
  };
}

export type SectionId = "person" | "time" | "package" | "tools" | "ai" | "payment" | "security";

/** "granted": izin vermiş · "iys": izni/reddi İYS'ye henüz yüklenmemiş. */
export type MarketingFilter = "" | "granted" | "iys";

export function matchesMarketing(row: Pick<DemoRow, "marketing">, filter: MarketingFilter): boolean {
  if (filter === "granted") return row.marketing.permission === "granted";
  if (filter === "iys") return row.marketing.iys === "pending";
  return true;
}

export function marketingText(m: DemoRow["marketing"]): string {
  const permission = m.permission === "granted" ? "İzin verdi" : m.permission === "revoked" ? "İznini geri aldı" : "İzin yok";
  if (!m.iys) return permission;
  return `${permission} · ${m.iys === "pending" ? "İYS'ye yüklenmeyi bekliyor" : "İYS'ye yüklendi"}`;
}

/** İlk eksik alan ve ait olduğu bölüm; form tamamsa null. Kesin denetim sunucudadır. */
export function firstFormProblem(form: DemoForm, now: number = Date.now()): { section: SectionId; message: string } | null {
  const bad = (section: SectionId, message: string) => ({ section, message });
  if (!form.firstName.trim()) return bad("person", "Ad yazın.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) return bad("person", "Geçerli bir e-posta adresi yazın.");
  if (form.passwordMode === "manual" && form.password.length < 10) return bad("person", "Şifre en az 10 karakter olmalı.");
  const future = (v: string) => !!v && new Date(v).getTime() > now;
  if (form.startMode === "SCHEDULED" && !future(form.startsAt)) return bad("time", "Gelecekte bir başlangıç tarihi seçin.");
  if (form.startMode !== "FIRST_LOGIN" && form.endMode === "date") {
    if (!future(form.endsAt)) return bad("time", "Gelecekte bir bitiş tarihi seçin.");
  } else if (!Number.isFinite(form.duration) || form.duration < 1) {
    return bad("time", "Süre en az 1 olmalı.");
  }
  if (form.startMode === "FIRST_LOGIN" && form.firstLoginDeadline && !future(form.firstLoginDeadline)) {
    return bad("time", "Son ilk giriş tarihi gelecekte olmalı.");
  }
  return null;
}

export type StatusFilter = "all" | "active" | "ending" | "waiting" | "finished" | "mailFailed" | "suspended" | "converted" | "deleted";

export const STATUS_FILTERS: Array<{ key: StatusFilter; label: string }> = [
  { key: "all", label: "Tümü" },
  { key: "active", label: "Aktif" },
  { key: "ending", label: "Yakında bitiyor" },
  { key: "waiting", label: "Başlamayı bekliyor" },
  { key: "finished", label: "Süresi bitti" },
  { key: "mailFailed", label: "E-posta gitmedi" },
  { key: "suspended", label: "Durduruldu" },
  { key: "converted", label: "Müşteri oldu" },
  { key: "deleted", label: "Silindi" },
];

export function matchesStatus(row: Pick<DemoRow, "status" | "endingSoon" | "emailStatus">, filter: StatusFilter): boolean {
  switch (filter) {
    case "all":
      return row.status !== "DELETED";
    case "active":
      return row.status === "ACTIVE";
    case "ending":
      return row.endingSoon;
    case "waiting":
      return row.status === "AWAITING_LOGIN" || row.status === "SCHEDULED";
    case "finished":
      return row.status === "EXPIRED" || row.status === "ENDED";
    case "mailFailed":
      return row.emailStatus === "FAILED" && row.status !== "DELETED";
    case "suspended":
      return row.status === "SUSPENDED";
    case "converted":
      return row.status === "CONVERTED";
    case "deleted":
      return row.status === "DELETED";
  }
}

export type ListQuery = {
  status: StatusFilter;
  search: string;
  plan: DemoPlanName | "";
  marketing: MarketingFilter;
  sort: "newest" | "ending";
};

export function filterDemos(rows: DemoRow[], q: ListQuery): DemoRow[] {
  const needle = q.search.trim().toLocaleLowerCase("tr");
  const out = rows.filter(
    (r) =>
      matchesStatus(r, q.status) &&
      (!q.plan || r.plan === q.plan) &&
      matchesMarketing(r, q.marketing) &&
      (!needle || [r.email, r.name, r.company].some((v) => v?.toLocaleLowerCase("tr").includes(needle))),
  );
  if (q.sort === "ending") {
    const end = (r: DemoRow) => (r.endsAt ? new Date(r.endsAt).getTime() : Number.MAX_SAFE_INTEGER);
    return [...out].sort((a, b) => end(a) - end(b));
  }
  return out;
}

export const STATUS_BADGE: Record<DemoListStatus, { label: string; className: string }> = {
  ACTIVE: { label: "Aktif", className: "border-emerald-400/35 bg-emerald-500/12 text-emerald-200" },
  AWAITING_LOGIN: { label: "İlk giriş bekleniyor", className: "border-sky-400/35 bg-sky-500/12 text-sky-200" },
  SCHEDULED: { label: "Tarihi bekliyor", className: "border-sky-400/35 bg-sky-500/12 text-sky-200" },
  SUSPENDED: { label: "Durduruldu", className: "border-amber-400/40 bg-amber-500/12 text-amber-200" },
  EXPIRED: { label: "Süresi doldu", className: "border-rose-400/45 bg-rose-500/15 text-rose-200" },
  ENDED: { label: "Sonlandırıldı", className: "border-rose-400/45 bg-rose-500/15 text-rose-200" },
  CONVERTED: { label: "Müşteri oldu", className: "border-violet-400/40 bg-violet-500/15 text-violet-200" },
  DELETED: { label: "Silindi", className: "border-slate-700 bg-slate-800/60 text-slate-400" },
};

/** Listedeki kaydın süre rengi: bitmiş (kırmızı), 24 saatten az kalan (turuncu), 48 saatten az kalan (sarı). */
export type RowTone = "ended" | "urgent" | "soon";
export const URGENT_MS = 24 * 3_600_000;
export const SOON_MS = 48 * 3_600_000;

export function rowTone(row: Pick<DemoRow, "status" | "endsAt" | "endingSoon">, now: number = Date.now()): RowTone | null {
  if (row.status === "EXPIRED" || row.status === "ENDED") return "ended";
  if (row.status !== "ACTIVE" || !row.endsAt) return null;
  const left = new Date(row.endsAt).getTime() - now;
  if (left <= 0) return "ended";
  if (left <= URGENT_MS) return "urgent";
  if (row.endingSoon || left <= SOON_MS) return "soon";
  return null;
}

export const TONE_STYLE: Record<RowTone, { card: string; badge: string; label: string; text: string }> = {
  ended: {
    card: "border-rose-500/35 bg-rose-500/[0.06] hover:border-rose-400/55 hover:bg-rose-500/10",
    badge: "border-rose-400/45 bg-rose-500/15 text-rose-200",
    label: "Süresi bitti",
    text: "text-rose-200",
  },
  urgent: {
    card: "border-orange-500/45 bg-orange-500/[0.08] hover:border-orange-400/65 hover:bg-orange-500/[0.12]",
    badge: "border-orange-400/50 bg-orange-500/15 text-orange-200",
    label: "24 saatten az kaldı",
    text: "text-orange-200",
  },
  soon: {
    card: "border-amber-400/40 bg-amber-500/[0.06] hover:border-amber-300/60 hover:bg-amber-500/10",
    badge: "border-amber-400/40 bg-amber-500/12 text-amber-200",
    label: "Yakında bitiyor",
    text: "text-amber-200",
  },
};

/** Yalnız bitmiş ya da silinmiş kayıt listeden kaldırılabilir. */
export const canRemoveFromList = (row: Pick<DemoRow, "status">): boolean =>
  row.status === "EXPIRED" || row.status === "ENDED" || row.status === "DELETED";

export const adminDate = (value: string | null): string =>
  value
    ? new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(value))
    : "—";

export function toolName(id: string): string {
  return TOOLS.find((t) => t.id === id)?.tr.name ?? id;
}
