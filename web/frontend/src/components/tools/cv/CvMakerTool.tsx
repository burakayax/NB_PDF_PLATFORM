import { ToolText } from "../../common/ToolName";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, HelpCircle, LayoutTemplate, ListRestart, Download, Eye, FileDown, Loader2, Lock, PencilLine, Palette, ScanSearch, Upload, Sparkles, Trash2, Wand2, FileUser, FileText, FileType2, ListChecks } from "lucide-react";
import type { Language } from "../../../i18n/landing";
import { ToolRating } from "../../common/ToolRating";
import { hasCvPass, isPaidPlan, useCurrentPlan } from "../../../lib/currentPlan";
import { CvForm } from "./CvForm";
import { CvWizard } from "./CvWizard";
import { CvLiveScore } from "./CvLiveScore";
import { CvPopover } from "./CvPopover";
import { readCvFromPdf } from "./cvEmbed";
import { PROFESSIONS, professionSample } from "./cvPhrases";
import { isSingleColumnLayout } from "./cvAnalysis";
import { CvDesignPanel } from "./CvDesignPanel";
import { CvAnalysisPanel } from "./CvAnalysisPanel";
import { CvAiNudge } from "./CvAiNudge";
import { CvAiPanel } from "./CvAiPanel";
import { CvPassModal, remainingLabel } from "./CvPassModal";
import { CvPreviewModal } from "./CvPreviewModal";
import { buildCvDocx, cvToText } from "./cvExport";
import { buildModel, EMPTY_CV, isCvEmpty, normalizeCv, sampleCv, type CvData } from "./cvModel";
import { buildCvPdf, measureFit, paginate } from "./cvPdf";
import { MAX_FIT_STEP, MAX_TRIM, styleFromSettings, trimForFit } from "./cvStyle";
import { useCvDraft } from "./useCvDraft";
import { clearCvPhotoHandoff, listenCvPhoto, peekCvPhotoHandoff } from "../../../lib/cvPhotoHandoff";
import { CV_TEMPLATES, CvPage, PAGE_H, PAGE_W, ensureCvStyles, getTemplate, type CvTemplate } from "./cvTemplates";

type Props = {
  language: Language;
  accessToken: string | null;
  onLogin: () => void;
  onRegister: () => void;
  onUpgrade: () => void;
  isAdmin?: boolean;
  /** AI araçlarıyla aynı "Çok Yakında" kilidi (ödemeler kapalıyken yetkisiz kullanıcıda). */
  aiComingSoon?: boolean;
};

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

const slugify = (s: string) =>
  s.toLocaleLowerCase("tr").replace(/ğ/g, "g").replace(/ü/g, "u").replace(/ş/g, "s").replace(/ı/g, "i").replace(/ö/g, "o").replace(/ç/g, "c").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

// ── Şablon küçük resmi ─────────────────────────────────────────────────────

const THUMB_W = 132;
const SAMPLE = { tr: sampleCv("tr"), en: sampleCv("en") };

const TemplateThumb = memo(function TemplateThumb({ tpl, lang }: { tpl: CvTemplate; lang: "tr" | "en" }) {
  const m = useMemo(() => buildModel({ ...SAMPLE[lang], photo: null }, "export"), [lang]);
  const scale = THUMB_W / PAGE_W;
  return (
    <div className="pointer-events-none relative overflow-hidden bg-white" style={{ width: THUMB_W, height: Math.round(PAGE_H * scale * 0.72) }} aria-hidden>
      <div style={{ width: PAGE_W, transform: `scale(${scale})`, transformOrigin: "top left" }}>
        <CvPage m={m} tpl={tpl} size="m" accent={null} />
      </div>
    </div>
  );
});

type RightTab = "content" | "design" | "analysis" | "ai";

// ── Ana bileşen ────────────────────────────────────────────────────────────

/** Erişim jetonundan hesap kimliğini (sub) okur; jeton yenilense de değişmez. */
function userKeyFromToken(token: string | null): string {
  if (!token) return "guest";
  try {
    const part = token.split(".")[1];
    const json = JSON.parse(decodeURIComponent(escape(atob(part.replace(/-/g, "+").replace(/_/g, "/")))));
    return typeof json.sub === "string" && json.sub ? json.sub : "guest";
  } catch {
    return "guest";
  }
}

/** Hesap değişince tüm durum sıfırlansın (key) — önceki kişinin CV'si bellekte de kalmaz. */
export function CvMakerTool(props: Props) {
  const userKey = userKeyFromToken(props.accessToken);
  return <CvMakerInner key={userKey} {...props} userKey={userKey} />;
}

function CvMakerInner({ language, accessToken, onLogin, onRegister, onUpgrade, isAdmin, aiComingSoon }: Props & { userKey: string }) {
  const tr = language === "tr";
  const signedIn = !!accessToken;
  const store = useCvDraft(language);
  const { data, templateId, setData, setTemplateId } = store;
  // "Başvuru Fotoğrafı Hazırla" aracından gelen fotoğraf: aynı sekmede sessionStorage'dan,
  // CV başka sekmede açıkken kanaldan. Taslağın geri kalanına dokunulmaz.
  const dataRef = useRef(data);
  dataRef.current = data;
  const [photoToast, setPhotoToast] = useState(false);
  useEffect(() => {
    const apply = (src: string) => {
      setData({ ...dataRef.current, photo: { src, zoom: 1, x: 0, y: 0 }, showPhoto: true });
      setPhotoToast(true);
      window.setTimeout(() => setPhotoToast(false), 4500);
    };
    const h = peekCvPhotoHandoff();
    if (h) {
      clearCvPhotoHandoff();
      apply(h.src);
    }
    return listenCvPhoto(apply);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [tab, setTab] = useState<"edit" | "preview">("edit");
  const [rightTab, setRightTab] = useState<RightTab>("content");
  const [tplOpen, setTplOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  // Telefon/tablet: ikincil bloklar kapalı gelir (masaüstünde her zaman açık)
  const [dlOpen, setDlOpen] = useState(false);
  const [sampleOpen, setSampleOpen] = useState(false);
  const [tplFilter, setTplFilter] = useState<"all" | "new" | "free" | "ats" | "side" | "classic">("all");
  const uploadRef = useRef<HTMLInputElement>(null);
  const helpRef = useRef<HTMLButtonElement>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  const savedRef = useRef<string>("");
  const previewRef = useRef<HTMLDivElement>(null);
  const [formMode, setFormMode] = useState<"wizard" | "full">(() => (isCvEmpty(data) ? "wizard" : "full"));
  const pickFormMode = (m: "wizard" | "full") => setFormMode(m);
  const [ad, setAd] = useState("");
  const [busy, setBusy] = useState<null | "pdf" | "blank">(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pages, setPages] = useState(1);
  const tpl = getTemplate(templateId);
  const planState = useCurrentPlan();
  const [passOpen, setPassOpen] = useState(false);
  const [, setClock] = useState(0);
  const passActive = hasCvPass(planState);
  const paid = !!isAdmin || isPaidPlan(planState) || passActive;
  // CV Geçişi bitince sayfa yenilenmeden şablonlar yeniden kilitlensin
  useEffect(() => {
    if (!planState.cvPassUntil) return;
    const ms = Date.parse(planState.cvPassUntil) - Date.now();
    if (!(ms > 0) || ms > 2_000_000_000) return;
    const id = window.setTimeout(() => setClock((c) => c + 1), ms + 500);
    return () => window.clearTimeout(id);
  }, [planState.cvPassUntil]);
  const locked = !tpl.free && !paid;

  useEffect(() => {
    ensureCvStyles();
  }, []);

  // Kilitli şablonda kullanıcının verisi değil, örnek içerik gösterilir
  const shownData = useMemo(() => (locked ? sampleCv(data.settings.lang) : data), [locked, data]);

  // ── "Tek sayfaya sığdır": PDF'in (boş alanlar çıkarılmış) ölçüsü ekran dışında hesaplanır ──
  const fitOn = data.settings.fitOnePage && !locked;
  const [fitRes, setFitRes] = useState<{ step: number; pages: number; trim: number; hidden: number } | null>(null);
  useEffect(() => {
    if (!fitOn) { setFitRes(null); return; }
    let live = true;
    const id = window.setTimeout(() => {
      void measureFit(data, tpl.id).then((r) => live && setFitRes(r)).catch(() => undefined);
    }, 350);
    return () => { live = false; window.clearTimeout(id); };
  }, [fitOn, data, tpl.id]);
  const fitStep = fitOn ? fitRes?.step ?? 0 : 0;
  const fitTrim = fitOn ? fitRes?.trim ?? 0 : 0;
  const modelData = useMemo(() => (fitTrim ? trimForFit(shownData, fitTrim).data : shownData), [shownData, fitTrim]);
  const model = useMemo(() => buildModel(modelData, locked ? "export" : "draft"), [modelData, locked]);
  // Tam ekran önizleme: indirilecek PDF'in birebir görünümü (boş bölümler çıkarılmış)
  const exportModel = useMemo(() => (previewOpen ? buildModel(modelData, "export") : model), [previewOpen, modelData, model]);

  const styleOpts = useMemo(() => (locked ? undefined : styleFromSettings({ ...shownData.settings, fitOnePage: fitOn }, fitStep)), [locked, shownData.settings, fitOn, fitStep]);

  // ── Önizleme ölçeği ve sayfalama ──
  const wrapRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.8);

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const fitW = () => setScale(Math.min(1.3, Math.max(0.3, (el.clientWidth - 2) / PAGE_W)));
    fitW();
    const ro = new ResizeObserver(fitW);
    ro.observe(el);
    return () => ro.disconnect();
  }, [signedIn, tab]);

  const repaginate = useCallback(() => {
    const root = pageRef.current?.firstElementChild as HTMLElement | null;
    if (!root) return;
    setPages(paginate(root));
  }, []);
  useLayoutEffect(() => {
    repaginate();
  }, [model, tpl, styleOpts, data.settings.size, data.settings.accent, scale, repaginate, tab, fitStep]);
  useEffect(() => {
    void document.fonts.ready.then(repaginate);
    const t = window.setTimeout(repaginate, 400); // fotoğraf/yazı tipi geç yüklenirse
    return () => window.clearTimeout(t);
  }, [model, tpl, repaginate]);

  const fitFailed = fitOn && !!fitRes && fitRes.pages > 1 && fitRes.step >= MAX_FIT_STEP && (fitRes.trim >= MAX_TRIM || fitRes.hidden === 0);
  const fitTrimmed = fitOn && !!fitRes && fitRes.trim > 0 && fitRes.hidden > 0;

  /** Boş CV indirilmez: kullanıcıya (sarı uyarı) önce bilgi girmesi söylenir. */
  const [emptyNote, setEmptyNote] = useState(false);
  const emptyNoteText = tr ? "Boş CV indirilemez. Önce adınızı ve birkaç bilgi girin." : "An empty CV can’t be downloaded. Enter your name and a few details first.";

  async function makePdf(mode: "export" | "blank") {
    setError(null);
    setDone(null);
    setEmptyNote(false);
    if (mode === "export" && isCvEmpty(data)) { setEmptyNote(true); return; }
    setBusy(mode === "export" ? "pdf" : "blank");
    try {
      const { bytes, pages: n } = await buildCvPdf(data, templateId, mode);
      const base = mode === "blank" ? `cv-sablon-${tpl.id}` : `${slugify(data.name) ? `${slugify(data.name)}-cv` : "cv"}`;
      download(new Blob([bytes as BlobPart], { type: "application/pdf" }), `${base}.pdf`);
      if (mode === "export") savedRef.current = JSON.stringify(data);
      setDone(
        mode === "blank"
          ? tr ? "Boş şablon indirildi. Dilerseniz “PDF Düzenle” aracıyla üzerine yazabilirsiniz." : "Blank template downloaded. You can type over it with the Edit PDF tool."
          : tr ? `CV'niz indirildi (${n} sayfa). Boş bıraktığınız alanlar dosyaya eklenmedi. Bu PDF'i saklayın: daha sonra sayfanın üstündeki “Önceki CV'mi yükle” ile yükleyip düzenlemeye devam edebilirsiniz. Biz bilgilerinizi saklamıyoruz.` : `Your CV was downloaded (${n} page${n > 1 ? "s" : ""}). Fields you left empty were not included. Keep this PDF: later use “Upload my earlier CV” at the top to load it and keep editing. We don't store your details.`,
      );
    } catch {
      setError(tr ? "PDF oluşturulamadı. Sayfayı yenileyip tekrar deneyin." : "Couldn't build the PDF. Refresh the page and try again.");
    } finally {
      setBusy(null);
    }
  }

  async function makeOther(kind: "docx" | "txt") {
    setError(null);
    setDone(null);
    setEmptyNote(false);
    if (isCvEmpty(data)) { setEmptyNote(true); return; }
    try {
      const base = slugify(data.name) ? `${slugify(data.name)}-cv` : "cv";
      if (kind === "docx") {
        download(await buildCvDocx(data, templateId), `${base}.docx`);
        setDone(tr ? "Word dosyası indirildi. Word çıktısı sade ve tek sütunludur (başvuru sistemleri için en güvenli biçim); görsel tasarım için PDF'i kullanın." : "Word file downloaded. The Word output is plain and single-column (the safest format for hiring systems); use the PDF for the visual design.");
      } else {
        download(new Blob([cvToText(data)], { type: "text/plain;charset=utf-8" }), `${base}.txt`);
        setDone(tr ? "Düz metin indirildi: başvuru formlarına yapıştırmak için." : "Plain text downloaded: for pasting into application forms.");
      }
    } catch {
      setError(tr ? "Dosya oluşturulamadı. Sayfayı yenileyip tekrar deneyin." : "Couldn't build the file. Refresh and try again.");
    }
  }



  const emptyCv = isCvEmpty(data);
  const [sampleProf, setSampleProf] = useState("");
  const fillSample = () => {
    if (!emptyCv && !window.confirm(tr ? "Girdiğiniz bilgilerin yerine örnek içerik gelecek. Devam edilsin mi?" : "Sample content will replace what you entered. Continue?")) return;
    const lang = data.settings.lang;
    const base = sampleProf ? professionSample(sampleProf, lang) : sampleCv(lang);
    setData({ ...base, photo: data.photo, showPhoto: data.showPhoto, settings: data.settings });
  };
  const clearAll = () => {
    if (isCvEmpty(data) || window.confirm(tr ? "Girdiğiniz tüm veriler silinecek. Bu işlem geri alınamaz. Emin misiniz?" : "Everything you entered will be deleted. This cannot be undone. Are you sure?")) setData(normalizeCv({ ...EMPTY_CV, settings: data.settings }));
  };

  // ── Hiçbir şey saklanmaz: içeriği değiştirmeden önce (doluysa) onay al ──
  const adopt = (d: CvData, t?: string | null): boolean => {
    if (!isCvEmpty(data) && !window.confirm(tr ? "Şu anki CV'nizin içeriği değişecek. Devam edilsin mi?" : "The contents of your current CV will be replaced. Continue?")) return false;
    store.replace(d, t);
    savedRef.current = JSON.stringify(normalizeCv(d));
    return true;
  };

  // Yalnızca bizim araçla hazırlanmış PDF yüklenir; diğer dosyalar reddedilir.
  async function uploadPdf(f: File | undefined) {
    if (!f) return;
    setError(null); setDone(null);
    if (!f.name.toLowerCase().endsWith(".pdf") && f.type !== "application/pdf") {
      setError(tr ? "Yalnızca PDF yüklenebilir." : "Only PDF files can be uploaded.");
      return;
    }
    if (f.size > 25 * 1024 * 1024) { setError(tr ? "Dosya çok büyük." : "The file is too large."); return; }
    const own = await readCvFromPdf(new Uint8Array(await f.arrayBuffer()));
    if (!own) {
      setError(tr ? "Bu PDF bizim uygulamamızla hazırlanmış bir CV değil, bu yüzden yüklenemedi. Yalnızca «CV Oluştur» ile indirdiğiniz PDF'ler yüklenebilir." : "This PDF wasn't made with this tool, so it can't be loaded. Only PDFs downloaded from «CV Maker» can be uploaded.");
      return;
    }
    if (adopt(own.data, own.templateId)) {
      setRightTab("content");
      setDone(tr ? "CV yüklendi. Kaldığınız yerden düzenlemeye devam edebilirsiniz." : "CV loaded. You can keep editing where you left off.");
    }
  }

  // İndirilmemiş değişiklik varken sayfa kapanırsa uyar (hiçbir yerde saklanmadığı için)
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => {
      if (isCvEmpty(data) || JSON.stringify(data) === savedRef.current) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [data]);

  const pagesH = pages * PAGE_H;

  return (
    <div className="mx-auto w-full max-w-[1760px] pb-24 text-left lg:pb-0">
      {photoToast ? (
        <div role="status" className="fixed inset-x-4 top-4 z-[80] mx-auto max-w-md rounded-xl border border-emerald-400/40 bg-emerald-950/95 px-4 py-3 text-center text-[13px] font-semibold text-emerald-100 shadow-2xl">
          {tr ? "Hazırladığınız fotoğraf CV'nize eklendi." : "Your prepared photo was added to the CV."}
        </div>
      ) : null}
      <div className="mb-4 flex flex-wrap items-start gap-x-4 gap-y-3 sm:mb-5">
        <div className="flex h-11 w-11 shrink-0 sm:h-14 sm:w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-500/25 to-indigo-600/20 text-sky-200 ring-1 ring-sky-400/30">
          <FileUser className="h-6 w-6 sm:h-7 sm:w-7" />
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-black tracking-tight text-white sm:text-2xl">{tr ? "CV Oluştur" : "CV Maker"}</h1>
          <p className="mt-1 hidden text-sm text-slate-400 lg:block">{tr ? "Bir şablon seçin, bilgilerinizi sağa girin; CV'niz solda canlı olarak oluşsun. Hazır olunca PDF olarak indirin." : "Pick a template, enter your details on the right and watch your CV build live on the left. Download it as a PDF when ready."}</p>
          <p className="mt-0.5 text-[13px] text-slate-400 lg:hidden">{tr ? "Şablon seçin, bilgilerinizi girin, PDF indirin." : "Pick a template, enter your details, download the PDF."}</p>
          <p className="mt-2 hidden items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-500/[0.07] px-3 py-1 text-[12px] font-semibold text-emerald-200 sm:inline-flex">{tr ? "Bilgileriniz hiçbir yere kaydedilmez: sunucuya gitmez, tarayıcıda da saklanmaz. Sayfayı kapatmadan önce PDF'i indirin." : "Nothing is saved anywhere: it never reaches a server and isn't kept in the browser. Download your PDF before closing the page."}</p>
        </div>
        {signedIn ? (
          <div className="flex w-full shrink-0 items-center gap-1.5 sm:ml-auto sm:w-auto">
            <input ref={uploadRef} type="file" accept=".pdf,application/pdf" className="hidden" onChange={(e) => { void uploadPdf(e.target.files?.[0]); e.target.value = ""; }} />
            <button type="button" onClick={() => uploadRef.current?.click()} className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-3.5 py-2.5 text-[13px] font-semibold text-white hover:bg-white/10 sm:flex-none"><Upload className="h-4 w-4" />{tr ? "Önceki CV'mi yükle" : "Upload my earlier CV"}</button>
            <button ref={helpRef} type="button" onClick={() => setHelpOpen((o) => !o)} aria-expanded={helpOpen} aria-label={tr ? "Bu düğme ne işe yarar?" : "What does this button do?"} className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-slate-200 hover:bg-white/10"><HelpCircle className="h-4 w-4" /></button>
            <CvPopover anchor={helpRef} open={helpOpen} onClose={() => setHelpOpen(false)} width={330} label={tr ? "Önceki CV'mi yükle hakkında" : "About uploading your earlier CV"}>
              <p className="text-[13px] leading-relaxed text-slate-100">{tr ? "Daha önce bizim uygulamamızla CV hazırlayıp PDF olarak indirdiyseniz, o PDF'i buraya yükleyerek bilgilerinizi geri getirebilir ve kaldığınız yerden düzenlemeye devam edebilirsiniz." : "If you've already made a CV with our app and downloaded it as a PDF, upload that PDF here to bring your details back and keep editing where you left off."}</p>
              <p className="mt-2 text-[12px] leading-relaxed text-slate-400">{tr ? "Yalnızca bu uygulamayla hazırlanmış PDF'ler yüklenir. Dosya cihazınızda okunur, sunucuya gönderilmez." : "Only PDFs made with this app can be uploaded. The file is read on your device and never sent to a server."}</p>
            </CvPopover>
          </div>
        ) : null}
      </div>

      <p className="mb-4 flex items-start gap-2 rounded-xl border border-emerald-400/25 bg-emerald-500/[0.07] px-3 py-2 text-[12px] leading-snug text-emerald-200 sm:hidden"><span aria-hidden>🔒</span>{tr ? "Bilgileriniz hiçbir yere kaydedilmez. Sayfayı kapatmadan önce PDF'i indirin." : "Nothing is saved anywhere. Download your PDF before closing the page."}</p>

      {/* Şablon seçici */}
      <section aria-label={tr ? "Şablonlar" : "Templates"} className="mb-5 rounded-2xl border border-sky-400/30 bg-gradient-to-r from-sky-500/[0.09] to-indigo-500/[0.05] shadow-[0_18px_50px_-30px_rgba(56,189,248,0.6)]">
        <button type="button" onClick={() => setTplOpen((o) => !o)} aria-expanded={tplOpen} className="group flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left transition hover:bg-white/[0.03] sm:gap-3.5 sm:px-4 sm:py-3.5">
          <span className="relative shrink-0 overflow-hidden rounded-lg bg-white shadow-[0_8px_24px_-10px_rgba(0,0,0,0.8)] ring-1 ring-white/20" style={{ width: 52, height: 68 }} aria-hidden>
            <span className="pointer-events-none absolute left-0 top-0 block origin-top-left" style={{ width: PAGE_W, transform: `scale(${52 / PAGE_W})` }}><CvPage m={buildModel({ ...SAMPLE[data.settings.lang], photo: null }, "export")} tpl={tpl} size="m" accent={null} /></span>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[11px] font-bold uppercase tracking-wider text-sky-300 sm:text-[12px]">{tr ? `${CV_TEMPLATES.length} şablon` : `${CV_TEMPLATES.length} templates`}<span className="hidden sm:inline">{tr ? " arasından seçin" : " to choose from"}</span></span>
            <span className="mt-0.5 block truncate text-[15px] font-bold text-white">{tr ? tpl.tr : tpl.en}</span>
            {passActive && !isPaidPlan(planState) && planState.cvPassUntil ? <span className="mt-0.5 block text-[12px] font-semibold text-sky-200">{tr ? `CV Geçişi: ${remainingLabel(planState.cvPassUntil, true)} kaldı` : `CV pass: ${remainingLabel(planState.cvPassUntil, false)} left`}</span> : <span className="mt-0.5 hidden truncate text-[12px] text-slate-400 sm:block">{tr ? tpl.descTr : tpl.descEn}</span>}
          </span>
          <span className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 px-3 py-2.5 text-[13.5px] sm:px-4 font-bold text-white shadow-[0_10px_26px_-10px_rgba(59,130,246,0.85)] transition group-hover:brightness-110">
            <LayoutTemplate className="h-4 w-4" />
            <span className="hidden sm:inline">{tplOpen ? (tr ? "Kapat" : "Close") : (tr ? "Şablonu değiştir" : "Change template")}</span>
            <ChevronDown className={`h-4 w-4 transition ${tplOpen ? "rotate-180" : ""}`} />
          </span>
        </button>
        {locked ? (
          <div className="flex flex-wrap items-center gap-2.5 border-t border-amber-300/20 bg-gradient-to-r from-amber-400/[0.12] to-transparent px-4 py-3">
            <Lock className="h-4 w-4 shrink-0 text-amber-300" />
            <p className="min-w-0 flex-1 text-[12.5px] text-amber-50"><b>{tr ? "Bu şablon ücretli planlara özel." : "This template is for paid plans."}</b> {tr ? "Önizleme örnek içerikle gösteriliyor." : "The preview shows sample content."}</p>
            <button type="button" onClick={onUpgrade} className="rounded-lg bg-gradient-to-r from-amber-400 to-orange-500 px-3.5 py-2 text-[12.5px] font-bold text-slate-900 hover:brightness-105">{tr ? "Pro üye ol" : "Go Pro"}</button>
            <button type="button" onClick={() => setPassOpen(true)} className="rounded-lg bg-sky-500/20 px-3.5 py-2 text-[12.5px] font-bold text-sky-100 ring-1 ring-sky-400/40 hover:bg-sky-500/30">{tr ? "CV Geçişi" : "CV pass"}</button>
          </div>
        ) : null}
        {tplOpen ? (
          <div className="border-t border-white/10 px-4 pb-4 pt-3">
            {!paid ? <p className="mb-2 text-[12px] text-slate-400">{tr ? "4 şablon ücretsiz · diğerleri herhangi bir ücretli planla (Başlangıç ve üzeri) ya da CV Geçişi ile açılır" : "4 templates free · the rest unlock with any paid plan (Starter or higher) or a CV pass"}</p> : null}
            <div role="group" aria-label={tr ? "Şablon filtresi" : "Template filter"} className="mb-3 flex flex-wrap gap-1.5">
              {([["all", tr ? "Tümü" : "All"], ["new", tr ? "Yeni" : "New"], ["free", tr ? "Ücretsiz" : "Free"], ["ats", tr ? "ATS dostu (tek sütun)" : "ATS-friendly (single column)"], ["side", tr ? "Yan sütunlu" : "Sidebar"], ["classic", tr ? "Klasik (serif)" : "Classic (serif)"]] as const).map(([k, label]) => (
                <button key={k} type="button" aria-pressed={tplFilter === k} onClick={() => setTplFilter(k)} className={`rounded-full px-3 py-1.5 text-[12px] font-semibold transition ${tplFilter === k ? "bg-sky-500 text-white" : "bg-white/[0.06] text-slate-300 hover:bg-white/10 hover:text-white"}`}>{label}</button>
              ))}
            </div>
            <div role="radiogroup" aria-label={tr ? "CV şablonu" : "CV template"} className="flex gap-3 overflow-x-auto pb-3 [scrollbar-width:thin]">
              {[...CV_TEMPLATES].sort((x, y) => (x.free ? 0 : x.isNew ? 1 : 2) - (y.free ? 0 : y.isNew ? 1 : 2)).filter((t) => tplFilter === "all" || (tplFilter === "new" && !!t.isNew) || (tplFilter === "free" && t.free) || (tplFilter === "ats" && isSingleColumnLayout(t.layout)) || (tplFilter === "side" && t.layout === "sidebar") || (tplFilter === "classic" && ["caladea", "gelasio", "times"].includes(t.theme.font))).map((t) => {
                const on = t.id === templateId;
                const lockedT = !t.free && !paid;
                return (
                  <button key={t.id} type="button" role="radio" aria-checked={on} onClick={() => { setTemplateId(t.id); setTab("preview"); setTplOpen(false); window.setTimeout(() => previewRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60); }} className={`group relative shrink-0 rounded-xl p-1.5 text-left transition ${on ? "bg-sky-500/20 ring-2 ring-sky-400" : "bg-white/[0.04] ring-1 ring-white/10 hover:bg-white/[0.08]"}`} style={{ width: THUMB_W + 12 }}>
                    <div className="overflow-hidden rounded-lg"><TemplateThumb tpl={t} lang={data.settings.lang} /></div>
                    {lockedT ? <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-slate-900/85 px-1.5 py-0.5 text-[11px] font-bold text-amber-300"><Lock className="h-3 w-3" />{tr ? "ÜCRETLİ" : "PAID"}</span> : !t.free ? <span className="absolute right-3 top-3 rounded-full bg-slate-900/85 px-1.5 py-0.5 text-[11px] font-bold text-sky-300">{tr ? "ÜCRETLİ" : "PAID"}</span> : <span className="absolute right-3 top-3 rounded-full bg-emerald-500/90 px-1.5 py-0.5 text-[11px] font-bold text-white">{tr ? "ÜCRETSİZ" : "FREE"}</span>}
                    <div className="mt-1.5 flex items-center gap-1.5 truncate px-0.5 text-[12px] font-semibold text-white"><span className="truncate">{tr ? t.tr : t.en}</span>{t.isNew ? <span className="shrink-0 rounded bg-fuchsia-500/90 px-1 py-px text-[11px] font-bold text-white">{tr ? "YENİ" : "NEW"}</span> : null}</div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
      </section>

      {!signedIn ? (
        <div className="rounded-3xl border border-sky-400/25 bg-sky-500/[0.06] p-8 text-center">
          <p className="text-lg font-bold text-white">{tr ? "CV oluşturmak için ücretsiz üye olun" : "Create a free account to build your CV"}</p>
          <p className="mx-auto mt-2 max-w-lg text-[14px] text-slate-300">{tr ? "Üyelik ücretsiz. CV'niz tarayıcınızda hazırlanır, sunucuya gönderilmez ve hiçbir yerde saklanmaz. Hazır olunca PDF'i indirir, istediğiniz zaman o PDF'i yükleyip düzenlemeye devam edersiniz." : "Membership is free. Your CV is built in your browser, the draft is kept on this device and you can pick up where you left off."}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <button type="button" onClick={onRegister} className="rounded-2xl bg-gradient-to-r from-sky-500 to-indigo-600 px-6 py-3 text-sm font-bold text-white hover:brightness-110">{tr ? "Ücretsiz üye ol" : "Sign up free"}</button>
            <button type="button" onClick={onLogin} className="rounded-2xl border border-white/15 bg-white/[0.05] px-6 py-3 text-sm font-bold text-white hover:bg-white/10">{tr ? "Giriş yap" : "Log in"}</button>
          </div>
        </div>
      ) : (
        <>
          {/* Mobil sekmeler */}
          <div className="sticky top-0 z-30 -mx-1 mb-3 flex gap-2 bg-nb-bg/95 px-1 py-2 backdrop-blur lg:hidden" role="tablist">
            {([["edit", tr ? "Bilgilerim" : "My details", PencilLine], ["preview", tr ? "Önizleme" : "Preview", Eye]] as const).map(([k, label, Ico]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-[13px] font-semibold ${tab === k ? "bg-sky-500 text-white" : "bg-white/[0.06] text-slate-300"}`}><Ico className="h-4 w-4" />{label}</button>
            ))}
          </div>

          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,400px)] xl:grid-cols-[minmax(0,1fr)_430px]">
            {/* SOL: canlı önizleme */}
            <div ref={previewRef} className={`${tab === "preview" ? "block" : "hidden"} min-w-0 scroll-mt-3 lg:block`}>
              <div className="lg:sticky lg:top-16 lg:max-h-[calc(100vh-5rem)] lg:overflow-y-auto lg:overscroll-contain lg:pr-1 [scrollbar-width:thin]">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <button type="button" onClick={() => setPreviewOpen(true)} className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 px-4 py-2 text-[13px] font-bold text-white shadow-[0_10px_26px_-12px_rgba(59,130,246,0.85)] hover:brightness-110"><Eye className="h-4 w-4" />{tr ? "Önizle (tam ekran)" : "Preview (full screen)"}</button>
                  <span className="text-[12px] text-slate-400">{fitOn && fitRes ? `${fitRes.pages} ${tr ? "sayfa (PDF)" : "page(s) (PDF)"}` : `${pages} ${tr ? "sayfa" : pages > 1 ? "pages" : "page"}`}</span>
                </div>
                {!locked ? (
                  <p className="mb-3 hidden rounded-xl border border-sky-400/20 bg-sky-500/[0.06] px-3.5 py-2.5 text-[12.5px] leading-relaxed text-sky-100 sm:block">
                    {tr ? "Soluk ve kesik çizgili alanlar henüz doldurmadığınız yerlerdir. " : "Faded, dashed areas are the ones you haven't filled in. "}
                    <b>{tr ? "Boş bıraktığınız bölümler indirdiğiniz PDF'ten silinir." : "Anything you leave empty is removed from the PDF you download."}</b>
                    {tr ? " Son hâlini görmek için “Önizle”ye tıklayın." : " Click “Preview” to see the final result."}
                  </p>
                ) : null}
                {fitTrimmed && !fitFailed ? (
                  <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-sky-400/25 bg-sky-500/[0.07] px-3.5 py-2.5 text-[12.5px] leading-relaxed text-sky-100">
                    <p className="min-w-0 flex-1">{tr ? `Tek sayfaya sığması için PDF'te ${fitRes!.hidden} satır gösterilmiyor (en eski işlerin son satırları). Yazdığınız metin silinmedi.` : `To fit one page, ${fitRes!.hidden} line(s) are left out of the PDF (the last lines of your oldest jobs). Your text is not deleted.`}</p>
                    <button type="button" onClick={() => setData({ ...data, settings: { ...data.settings, fitOnePage: false } })} className="shrink-0 rounded-lg bg-white/10 px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-white/20">{tr ? "Hepsini göster (2 sayfa olsun)" : "Show everything (allow 2 pages)"}</button>
                  </div>
                ) : null}
                {fitFailed ? <p className="mb-3 rounded-xl border border-amber-400/25 bg-amber-500/[0.07] px-3.5 py-2.5 text-[12.5px] text-amber-100">{tr ? "İçerik, okunaklılığı bozmadan tek sayfaya sığmadı. Eski işlerinizin satırlarını azaltın, eğitim ya da beceri bölümünü kısaltın ya da bir bölümü gizleyin." : "The content doesn't fit on one page without hurting legibility. Trim the lines of your older jobs, shorten education or skills, or hide a section."}</p> : null}

                <div ref={wrapRef} className="w-full">
                  <div className="relative mx-auto select-none overflow-hidden rounded-lg bg-white shadow-[0_24px_70px_-24px_rgba(0,0,0,0.85)] ring-1 ring-white/15" style={{ width: PAGE_W * scale, height: pagesH * scale }} onContextMenu={locked ? (e) => e.preventDefault() : undefined}>
                    <div ref={pageRef} style={{ width: PAGE_W, transform: `scale(${scale})`, transformOrigin: "top left", opacity: locked ? 0.55 : 1 }}>
                      <CvPage m={model} tpl={tpl} size={shownData.settings.size} accent={locked ? null : shownData.settings.accent} style={styleOpts} />
                    </div>
                    {/* Sayfa sınırları */}
                    {Array.from({ length: pages - 1 }, (_, i) => (
                      <div key={i} className="pointer-events-none absolute left-0 right-0 border-t border-dashed border-sky-500/70" style={{ top: (i + 1) * PAGE_H * scale }}>
                        <span className="absolute right-2 top-1 rounded bg-sky-500/90 px-1.5 py-0.5 text-[11px] font-bold text-white">{tr ? `Sayfa ${i + 2}` : `Page ${i + 2}`}</span>
                      </div>
                    ))}
                    {locked ? (
                      <div className="absolute inset-0 flex items-center justify-center" style={{ background: "rgba(255,255,255,0.28)", backgroundImage: "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='260' height='170'><text x='20' y='110' transform='rotate(-24 130 85)' font-family='Arial' font-weight='700' font-size='26' fill='%23475569' fill-opacity='0.22'>PDF PLATFORM · ÜCRETLİ</text></svg>\")" }}>
                        <div className="mx-4 max-w-sm rounded-2xl bg-slate-900/92 p-5 text-center shadow-2xl ring-1 ring-white/15">
                          <Lock className="mx-auto h-7 w-7 text-amber-300" />
                          <p className="mt-2 text-[15px] font-bold text-white">{tr ? "Bu şablon ücretli planlara özel" : "This template is for paid plans"}</p>
                          <p className="mt-1 text-[12.5px] leading-relaxed text-slate-300">{tr ? "Önizleme örnek içerikle gösteriliyor. Ücretli bir planla (Başlangıç ve üzeri) tüm şablonları kullanın ya da ücretsiz şablonlardan birini seçin." : "The preview shows sample content. A paid plan (Starter or higher) unlocks every template — or pick one of the free ones."}</p>
                          <div className="mt-4 flex flex-col gap-2">
                            <button type="button" onClick={onUpgrade} className="rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-4 py-2.5 text-[13px] font-bold text-slate-900 hover:brightness-105">{tr ? "Pro'ya geç (süresiz)" : "Go Pro (permanent)"}</button>
                            <button type="button" onClick={() => setPassOpen(true)} className="rounded-xl bg-sky-500/20 px-4 py-2.5 text-[13px] font-bold text-sky-100 ring-1 ring-sky-400/40 hover:bg-sky-500/30">{tr ? "CV Geçişi al (tek seferlik)" : "Get a CV pass (one-off)"}</button>
                            <button type="button" onClick={() => setTemplateId("sade")} className="rounded-xl bg-white/10 px-4 py-2.5 text-[13px] font-semibold text-white hover:bg-white/15">{tr ? "Ücretsiz şablona dön" : "Back to a free template"}</button>
                          </div>
                        </div>
                      </div>
                    ) : null}
                  </div>
                </div>
                <p className="mt-3 text-center text-[12px] text-slate-400"><b className="text-slate-200">{tr ? tpl.tr : tpl.en}</b> — {tr ? tpl.descTr : tpl.descEn}</p>
              </div>
            </div>

            {/* SAĞ: CV'lerim + eylemler + sekmeler */}
            <div className={`${tab === "edit" ? "block" : "hidden"} min-w-0 space-y-4 lg:block`}>
              {/* İndirme: tek büyük düğme; diğer seçenekler açılır */}
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
                <button type="button" disabled={locked || !!busy} onClick={() => void makePdf("export")} className="flex w-full items-center justify-center rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 px-4 py-3 text-left text-[15px] font-bold text-white shadow-[0_10px_28px_-10px_rgba(59,130,246,0.7)] hover:brightness-110 disabled:opacity-40">
                  <span className="inline-flex w-[15rem] max-w-full items-center gap-3">{busy === "pdf" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}{tr ? "CV'yi PDF olarak indir" : "Download CV as PDF"}</span>
                </button>
                <button type="button" onClick={() => setDlOpen((o) => !o)} aria-expanded={dlOpen} className="mt-2 flex w-full items-center justify-center gap-1.5 py-1 text-[12.5px] font-semibold text-slate-300 hover:text-white sm:hidden">{tr ? "Word / TXT olarak indir" : "Download as Word / TXT"}<ChevronDown className={`h-3.5 w-3.5 transition ${dlOpen ? "rotate-180" : ""}`} /></button>
                <div className={`${dlOpen ? "block" : "hidden"} sm:block`}>
                <button type="button" disabled={locked || !!busy} onClick={() => void makeOther("docx")} className="mt-2 flex w-full items-center justify-center rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 px-4 py-3 text-left text-[15px] font-bold text-white shadow-[0_10px_28px_-10px_rgba(59,130,246,0.7)] hover:brightness-110 disabled:opacity-40"><span className="inline-flex w-[15rem] max-w-full items-center gap-3"><FileText className="h-4 w-4" />{tr ? "CV'yi Word olarak kaydet" : "Save CV as Word"}</span></button>
                <button type="button" disabled={locked || !!busy} onClick={() => void makeOther("txt")} className="mt-2 flex w-full items-center justify-center rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 px-4 py-3 text-left text-[15px] font-bold text-white shadow-[0_10px_28px_-10px_rgba(59,130,246,0.7)] hover:brightness-110 disabled:opacity-40"><span className="inline-flex w-[15rem] max-w-full items-center gap-3"><FileType2 className="h-4 w-4" />{tr ? "CV'yi TXT olarak kaydet" : "Save CV as TXT"}</span></button>
                <p className="mt-2 text-center text-[12px] leading-snug text-slate-400">{tr ? "Word ve TXT, başvuru sistemlerinin en güvenli okuduğu sade biçimdir (tek sütun, süssüz). Görsel tasarım için PDF'i kullanın." : "Word and TXT are the plain format hiring systems read most reliably (single column, no decoration). Use the PDF for the visual design."}</p>
                </div>
                <button type="button" onClick={() => setMoreOpen((o) => !o)} aria-expanded={moreOpen} className="mt-2 flex w-full items-center justify-center gap-1.5 text-[12.5px] font-semibold text-slate-300 hover:text-white">
                  {tr ? "Diğer seçenekler (boş şablon)" : "More options (blank template)"}<ChevronDown className={`h-3.5 w-3.5 transition ${moreOpen ? "rotate-180" : ""}`} />
                </button>
                {moreOpen ? (
                  <div className="mt-2 grid gap-2">
                    <button type="button" disabled={locked || !!busy} onClick={() => void makePdf("blank")} className="flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.05] px-3 py-2.5 text-[12.5px] font-semibold text-white hover:bg-white/10 disabled:opacity-40">
                      {busy === "blank" ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />}{tr ? "Boş şablon (PDF)" : "Blank template (PDF)"}
                    </button>
                  </div>
                ) : null}
                {emptyCv && !locked ? <p className="mt-2 text-[12px] text-amber-300/90">{tr ? "CV'niz henüz boş. Aşağıdaki alanları doldurun; CV'niz canlı oluşur." : "Your CV is still empty. Fill in the fields below; it builds live."}</p> : null}
                {emptyNote ? <p role="alert" className="mt-2 rounded-lg border border-amber-400/30 bg-amber-500/[0.08] px-3 py-2 text-[12.5px] text-amber-200">{emptyNoteText}</p> : null}
                {error ? <p className="mt-2 rounded-lg border border-red-500/25 bg-red-500/[0.07] px-3 py-2 text-[12.5px] text-red-300"><ToolText text={error} /></p> : null}
                {done ? <p className="mt-2 rounded-lg border border-emerald-400/25 bg-emerald-500/[0.07] px-3 py-2 text-[12.5px] text-emerald-200">{done}</p> : null}
                {done && !aiComingSoon && rightTab !== "ai" ? <div className="mt-2"><CvAiNudge compact title={tr ? "CV'niz hazır. Peki ilana özel mi?" : "Your CV is ready. Tailored to the job?"} text={tr ? "İlanı yapıştırın; yapay zekâ CV'nizi o ilana göre uyarlasın ve ön yazıyı da yazsın." : "Paste the job ad: AI tailors your CV to it and writes the cover letter too."} cta={tr ? "Dene" : "Try it"} onClick={() => setRightTab("ai")} /></div> : null}
              </div>

              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
                <button type="button" onClick={() => setSampleOpen((o) => !o)} aria-expanded={sampleOpen} className="flex w-full items-center gap-1.5 text-left text-[13px] font-bold text-white sm:pointer-events-none"><Wand2 className="h-4 w-4 text-amber-300" />{tr ? "Örnekle doldur" : "Fill with a sample"}<ChevronDown className={`ml-auto h-4 w-4 text-slate-400 transition sm:hidden ${sampleOpen ? "rotate-180" : ""}`} /></button>
                <div className={`${sampleOpen ? "block" : "hidden"} sm:block`}>
                <p className="mt-1 text-[12px] text-slate-400">{tr ? "Bir meslek seçin; CV'niz o mesleğe uygun örnek bilgilerle dolsun. Sonra üzerine kendi bilgilerinizi yazarsınız." : "Pick a profession and your CV fills with matching sample details. Then overwrite them with your own."}</p>
                <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                  <select value={sampleProf} onChange={(e) => setSampleProf(e.target.value)} disabled={locked} aria-label={tr ? "Meslek seçin" : "Choose a profession"} className="min-w-0 flex-1 rounded-xl border border-white/15 bg-slate-900 px-3 py-2.5 text-[13px] text-white outline-none focus:border-sky-400 disabled:opacity-40">
                    <option value="">{tr ? "Genel örnek (Proje Yöneticisi)" : "General sample (Project Manager)"}</option>
                    {PROFESSIONS.map((pr) => <option key={pr.id} value={pr.id}>{pr.label[data.settings.lang]}</option>)}
                  </select>
                  <button type="button" disabled={locked} onClick={fillSample} className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-300/40 bg-amber-400/15 px-4 py-2.5 text-[13px] font-bold text-amber-100 hover:bg-amber-400/25 disabled:opacity-40"><Wand2 className="h-4 w-4" />{tr ? "Örnekle doldur" : "Fill sample"}</button>
                </div>
                </div>
              </div>

              <CvLiveScore data={shownData} tr={tr} onDetails={() => setRightTab("analysis")} />

              <div role="tablist" aria-label={tr ? "Bölümler" : "Sections"} className="grid grid-cols-[repeat(3,minmax(0,1fr))_minmax(0,1.3fr)] gap-1 rounded-2xl bg-white/[0.05] p-1 [&>button]:whitespace-nowrap">
                {([["content", tr ? "Bilgilerim" : "My details", ListChecks], ["design", tr ? "Tasarım" : "Design", Palette], ["analysis", tr ? "Analiz" : "Analysis", ScanSearch], ["ai", tr ? "Yapay Zekâ" : "AI", Sparkles]] as const).map(([k, label, Ico]) => (
                  <button key={k} type="button" role="tab" aria-selected={rightTab === k} onClick={() => setRightTab(k)} className={`relative flex items-center justify-center gap-1.5 rounded-xl px-0.5 py-2.5 text-[12px] font-semibold transition sm:px-1 sm:text-[12.5px] ${k === "ai" ? (rightTab === k ? "bg-gradient-to-r from-fuchsia-500 to-amber-500 text-slate-950 shadow-[0_8px_22px_-8px_rgba(217,70,239,0.9)]" : "bg-gradient-to-r from-fuchsia-500/25 to-amber-400/20 text-amber-100 ring-1 ring-fuchsia-300/40 hover:from-fuchsia-500/35") : rightTab === k ? "bg-sky-500 text-white" : "text-slate-300 hover:text-white"}`}><Ico className={`h-4 w-4 ${k === "ai" ? "hidden sm:block" : "hidden sm:block"}`} />{label}{k === "ai" && rightTab !== "ai" && !aiComingSoon ? <span className="absolute -right-0.5 -top-0.5 flex h-2.5 w-2.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-300 opacity-70" /><span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-amber-300" /></span> : null}</button>
                ))}
              </div>

              <div className="relative">
                {locked ? (
                  <div className="absolute inset-0 z-10 flex items-start justify-center rounded-2xl bg-slate-950/55 p-6 backdrop-blur-[1px]">
                    <p className="inline-flex items-center gap-2 rounded-full bg-slate-900/90 px-4 py-2 text-[12.5px] font-semibold text-amber-200 ring-1 ring-amber-300/30"><Lock className="h-3.5 w-3.5" />{tr ? "Ücretli şablon — alanlar kilitli" : "Paid template — fields locked"}</p>
                  </div>
                ) : null}
                {rightTab === "content" ? (
                  formMode === "wizard" ? (
                    <CvWizard data={data} onChange={setData} tpl={tpl} tr={tr} aiComingSoon={aiComingSoon} aiLocked={!paid} onAiLocked={onUpgrade} disabled={locked} onFullForm={() => pickFormMode("full")} onDownload={() => void makePdf("export")} onOpenLinkedin={() => uploadRef.current?.click()} onOpenDesign={() => setRightTab("design")} onOpenAi={() => setRightTab("ai")} />
                  ) : (
                    <div className="space-y-3">
                      <button type="button" onClick={() => pickFormMode("wizard")} className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-sky-500/20 to-indigo-500/20 px-3.5 py-2 text-[12.5px] font-semibold text-sky-100 ring-1 ring-sky-400/30 hover:from-sky-500/30"><ListRestart className="h-4 w-4" />{tr ? "Adım adım sihirbaza dön" : "Back to the step-by-step guide"}</button>
                      <CvForm data={data} onChange={setData} tpl={tpl} disabled={locked} tr={tr} aiComingSoon={aiComingSoon} aiLocked={!paid} onAiLocked={onUpgrade} />
                    </div>
                  )
                ) : null}
                {rightTab === "design" ? <CvDesignPanel data={data} onChange={setData} disabled={locked} tr={tr} tpl={tpl} /> : null}
                {rightTab === "analysis" ? <CvAnalysisPanel data={data} tpl={tpl} tr={tr} disabled={locked} ad={ad} setAd={setAd} onOpenAi={() => setRightTab("ai")} /> : null}
                {rightTab === "ai" ? <CvAiPanel data={data} templateId={templateId} onChange={setData} onNewCv={(d) => { adopt(d); }} tr={tr} language={language} accessToken={accessToken} onLogin={onLogin} onUpgrade={onUpgrade} comingSoon={aiComingSoon} isAdmin={isAdmin} ad={ad} setAd={setAd} disabled={locked} /> : null}
              </div>

              <div className="flex justify-end">
                <button type="button" disabled={locked || emptyCv} onClick={clearAll} className="inline-flex items-center gap-1.5 rounded-xl border border-red-400/30 px-3.5 py-2 text-[12.5px] font-semibold text-red-300 hover:bg-red-500/10 disabled:opacity-40"><Trash2 className="h-3.5 w-3.5" />{tr ? "Tüm verileri temizle" : "Clear all data"}</button>
              </div>

              {done ? <ToolRating toolSlug="cv-olustur" language={language} /> : null}
              <p className="flex items-start gap-2 text-[12px] leading-relaxed text-slate-500"><Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" />{tr ? "İpucu: Başvuru sistemleri (ATS) düz metni sever. Bu araçla ürettiğiniz PDF'te yazılar seçilebilir metin olarak gömülüdür; “Analiz” sekmesindeki ATS röntgeniyle makinenin gördüğünü kendiniz kontrol edebilirsiniz." : "Tip: hiring systems (ATS) love plain text. In the PDF made here all text is selectable; use the ATS X-ray under “Analysis” to check what a machine sees."}</p>
            </div>
          </div>
        </>
      )}
      {signedIn ? (
        <button type="button" onClick={() => { setTab(tab === "edit" ? "preview" : "edit"); window.scrollTo(0, 0); document.querySelector(".app-shell__scroll")?.scrollTo({ top: 0 }); }} className="nb-above-cookie fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 z-40 inline-flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full bg-gradient-to-r from-sky-500 to-indigo-600 px-5 py-3 text-[14px] font-bold text-white shadow-[0_14px_34px_-8px_rgba(59,130,246,0.9)] ring-1 ring-white/20 lg:hidden">
          {tab === "edit" ? <><Eye className="h-4 w-4" />{tr ? "CV'mi gör" : "See my CV"}</> : <><PencilLine className="h-4 w-4" />{tr ? "Düzenlemeye dön" : "Back to editing"}</>}
        </button>
      ) : null}
      {previewOpen ? <CvPreviewModal model={exportModel} tpl={tpl} size={shownData.settings.size} accent={locked ? null : shownData.settings.accent} style={styleOpts} tr={tr} locked={locked} empty={emptyCv} busy={busy === "pdf"} onDownload={() => void makePdf("export")} onClose={() => setPreviewOpen(false)} /> : null}
      {passOpen ? <CvPassModal language={language} accessToken={accessToken} onClose={() => setPassOpen(false)} onUpgrade={onUpgrade} /> : null}
    </div>
  );
}
