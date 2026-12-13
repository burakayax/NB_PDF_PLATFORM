import { ToolText } from "../common/ToolName";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Briefcase,
  CheckCircle2,
  Compass,
  ExternalLink,
  FileImage,
  FileUser,
  GraduationCap,
  IdCard,
  Info,
  Loader2,
  Plane,
  RotateCcw,
  RotateCw,
  School,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  XCircle,
  ZoomIn,
  ZoomOut,
  type LucideIcon,
} from "lucide-react";
import type { Language } from "../../i18n/landing";
import { useToolStage } from "../ui/toolStage";
import { WorkspaceUploadField } from "../common/WorkspaceUploadField";
import { Collapsible } from "../common/Collapsible";
import { DropMenu } from "./photo/fields";
import { PickerButton, PickerDialog, type PickerGroup, type PickerItem } from "../common/PickerDialog";
import { useToolPageContext } from "../common/toolPageContext";
import { ToolResultPanel } from "../common/ToolResultPanel";
import { ValueMomentNudge } from "./ValueMomentNudge";
import { localizedPath } from "../../seo/enSlugs.mjs";
import {
  ASPECT_CHOICES,
  GROUP_LABEL,
  GROUP_ORDER,
  KB_CHIPS,
  RULES,
  ruleById,
  type AppPhotoRule,
  type RuleGroup,
  type Trust,
} from "../../lib/applicationPhoto/rules";
import {
  buildSpec,
  computeCropRect,
  fitToBytes,
  fmtBytes,
  insideRatio,
  outputFileName,
  overallStatus,
  runChecks,
  type Check,
  type CheckStatus,
  type Spec,
  type UserLimits,
} from "../../lib/applicationPhoto/engine";
import { loadSource, makeEncoder, measureBackground, releaseCanvas, type Rot, type SourceImage } from "../../lib/applicationPhoto/render";
import { PhotoResultSummary } from "./photo/photoKit";
import { blobToDataUrl, saveCvPhotoHandoff, sendPhotoToOpenCv } from "../../lib/cvPhotoHandoff";
import { trackFunnelEvent } from "../../lib/analytics";

/**
 * BAŞVURU FOTOĞRAFI HAZIRLA — sınav, vize, kimlik ve iş başvuruları için.
 *
 * Her şey cihazda: fotoğraf sunucuya gitmez. Kullanıcı nereye başvurduğunu seçer;
 * araç kırpar, ölçüler, KB sınırına sığdırır ve ÜRETTİĞİ dosyayı kurala karşı
 * denetleyip "uyuyor / uymuyor" listesini dürüstçe gösterir. Kurum piksel/KB
 * sınırını yayımlamıyorsa rakam UYDURMAZ: kullanıcı ekrandaki sınırı girer.
 */

const MAX_BYTES = 60 * 1024 * 1024;

const GROUP_ICON: Record<RuleGroup, LucideIcon> = {
  exam: GraduationCap,
  public: IdCard,
  visa: Plane,
  school: School,
  career: Briefcase,
  custom: SlidersHorizontal,
};

const TRUST_STYLE: Record<Trust, { dot: string; chip: string; tr: string; en: string }> = {
  official: { dot: "bg-emerald-400", chip: "border-emerald-400/30 bg-emerald-400/10 text-emerald-200", tr: "Resmî kural", en: "Official rule" },
  standard: { dot: "bg-sky-400", chip: "border-sky-400/30 bg-sky-400/10 text-sky-200", tr: "Yaygın ölçü", en: "Common size" },
  screen: { dot: "bg-amber-400", chip: "border-amber-400/30 bg-amber-400/10 text-amber-200", tr: "Boyut sınırını siz girersiniz", en: "You enter the size limit" },
};

const PICK_HINT: Record<Trust, { tr: string; en: string }> = {
  official: { tr: "Ölçüler hazır (resmî kural)", en: "Sizes ready (official rule)" },
  standard: { tr: "Ölçüler hazır (yaygın ölçü)", en: "Sizes ready (common size)" },
  screen: { tr: "Sınırı başvuru sayfasından siz yazarsınız", en: "You type the limit from the application page" },
};

const BG_CHOICES = [
  { id: "#ffffff", tr: "Beyaz", en: "White" },
  { id: "#e9ebee", tr: "Açık gri", en: "Light grey" },
];

type Prepared = {
  blob: Blob;
  url: string;
  w: number;
  h: number;
  checks: Check[];
  spec: Spec;
  quality: number;
};

type View = { zoom: number; cx: number; cy: number };

function num(v: string): number | undefined {
  const n = parseFloat(v.replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : undefined;
}

function dateTr(iso: string, tr: boolean): string {
  const [y, m, d] = iso.split("-");
  return tr ? `${d}.${m}.${y}` : iso;
}

export function ApplicationPhotoTool({ language }: { language: Language }) {
  const tr = language === "tr";
  const lang = tr ? "tr" : "en";
  const { describesTool } = useToolPageContext();

  // Adres çubuğundan ön seçim: ?kural=us-visa  ·  ?donus=cv (CV'den geldi)
  const initial = useMemo(() => {
    if (typeof window === "undefined") return { rule: "", back: "" };
    const q = new URLSearchParams(window.location.search);
    const k = q.get("kural") ?? "";
    return { rule: ruleById(k) ? k : "", back: q.get("donus") ?? "" };
  }, []);

  const [ruleId, setRuleId] = useState<string>(initial.rule || (initial.back === "cv" ? "cv-photo" : ""));
  const [pickerOpen, setPickerOpen] = useState(false);
  // "Başvuru sitesindeki sınırı biliyorum" seçimi. Varsayılan: bilmiyorum → araç güvenli genel ölçüde hazırlar.
  const [knowsLimit, setKnowsLimit] = useState(false);

  const [file, setFile] = useState<File | null>(null);
  const [rot, setRot] = useState<Rot>(0);
  const [src, setSrc] = useState<SourceImage | null>(null);
  const [view, setView] = useState<View>({ zoom: 1, cx: 0, cy: 0 });
  const [bg, setBg] = useState("#ffffff");
  const [guides, setGuides] = useState(true);
  const [loadErr, setLoadErr] = useState<string | null>(null);

  // Kullanıcı sınırları (ekran modu / isteğe bağlı KB)
  const [kbMax, setKbMax] = useState("");
  const [kbMin, setKbMin] = useState("");
  const [wPx, setWPx] = useState("");
  const [hPx, setHPx] = useState("");
  const [aspectId, setAspectId] = useState("3:4");

  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [working, setWorking] = useState(false);
  const [done, setDone] = useState(false);
  const [runErr, setRunErr] = useState<string | null>(null);
  const runToken = useRef(0);

  const rule = ruleId ? ruleById(ruleId) ?? null : null;
  const stageRef = useToolStage<HTMLDivElement>(Boolean(rule));
  const aspectChoice = ASPECT_CHOICES.find((a) => a.id === aspectId) ?? ASPECT_CHOICES[0];

  const useTypedLimits = !rule?.userLimits || knowsLimit;
  const user: UserLimits = useMemo(
    () =>
      useTypedLimits
        ? { aspect: aspectChoice.aspect, kbMax: num(kbMax), kbMin: num(kbMin), wPx: num(wPx), hPx: num(hPx) }
        : { aspect: aspectChoice.aspect },
    [useTypedLimits, aspectChoice.aspect, kbMax, kbMin, wPx, hPx],
  );
  const spec = useMemo(() => (rule ? buildSpec(rule, user) : null), [rule, user]);

  // Kural değişince: oran ve kırpma sıfırlanır; zemin kuralın isteğine göre.
  useEffect(() => {
    if (!rule) return;
    if (rule.userLimits) {
      const pick = ASPECT_CHOICES.find((a) => Math.abs(a.aspect - rule.aspect) < 0.002);
      if (pick) setAspectId(pick.id);
    }
    setBg("#ffffff");
  }, [rule]);

  // Dosyayı yükle (döndürme değişince yeniden)
  useEffect(() => {
    let alive = true;
    if (!file) {
      setSrc((old) => {
        if (old) releaseCanvas(old.canvas);
        return null;
      });
      return;
    }
    setLoadErr(null);
    loadSource(file, rot)
      .then((s) => {
        if (!alive) {
          releaseCanvas(s.canvas);
          return;
        }
        setSrc((old) => {
          if (old) releaseCanvas(old.canvas);
          return s;
        });
        setView({ zoom: 1, cx: s.w / 2, cy: s.h / 2 });
      })
      .catch(() => {
        if (alive) setLoadErr(tr ? "Bu fotoğraf açılamadı. JPG veya PNG deneyin." : "This photo couldn't be opened. Try a JPG or PNG.");
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file, rot]);

  // Canlı hazırlama: her değişiklikte (kısa gecikmeyle) gerçek sonucu üretip denetle.
  const prepare = useCallback(async (token: number): Promise<Prepared | null> => {
    if (!src || !rule || !spec) return null;
    const rect = computeCropRect({ w: src.w, h: src.h }, spec.aspect, view.zoom, view.cx, view.cy);
    const enc = makeEncoder(src, rect, bg);
    try {
      const fit = await fitToBytes(spec, enc.encode);
      const canvas = await enc.canvasFor(fit.w, fit.h);
      const bgStats = measureBackground(canvas);
      const checks = runChecks({
        rule,
        spec,
        result: { bytes: fit.blob.size, w: fit.w, h: fit.h, mime: fit.blob.type, shrunk: fit.shrunk, metMax: fit.metMax, metMin: fit.metMin },
        sourceCropW: rect.w,
        insideRatio: insideRatio({ w: src.w, h: src.h }, rect),
        bg: bgStats,
        lang,
      });
      if (token !== runToken.current) return null;
      return { blob: fit.blob, url: URL.createObjectURL(fit.blob), w: fit.w, h: fit.h, checks, spec, quality: fit.quality };
    } finally {
      enc.dispose();
    }
  }, [src, rule, spec, view, bg, lang]);

  useEffect(() => {
    if (!src || !rule || done) return;
    setWorking(true);
    setRunErr(null);
    const my = ++runToken.current;
    const t = window.setTimeout(() => {
      prepare(my)
        .then((p) => {
          if (!p || my !== runToken.current) return;
          setPrepared((old) => {
            if (old) URL.revokeObjectURL(old.url);
            return p;
          });
        })
        .catch(() => {
          if (my === runToken.current) setRunErr(tr ? "Fotoğraf hazırlanamadı. Başka bir fotoğrafla deneyin." : "The photo couldn't be prepared. Try another photo.");
        })
        .finally(() => {
          if (my === runToken.current) setWorking(false);
        });
    }, 380);
    return () => window.clearTimeout(t);
  }, [prepare, src, rule, done, tr]);

  // Temizlik
  useEffect(
    () => () => {
      setPrepared((old) => {
        if (old) URL.revokeObjectURL(old.url);
        return null;
      });
    },
    [],
  );

  const onFiles = useCallback(
    (files: File[]) => {
      const f = files[0];
      if (!f) return;
      if (f.size > MAX_BYTES) {
        setLoadErr(tr ? "Dosya çok büyük (en çok 60 MB)." : "The file is too large (60 MB max).");
        return;
      }
      setRot(0);
      setPrepared(null);
      setFile(f);
    },
    [tr],
  );

  const reset = useCallback(() => {
    setFile(null);
    setPrepared((old) => {
      if (old) URL.revokeObjectURL(old.url);
      return null;
    });
    setDone(false);
    setRot(0);
  }, []);

  const pickerGroups: PickerGroup[] = useMemo(
    () => GROUP_ORDER.map((g) => ({ id: g, label: GROUP_LABEL[g][lang], Icon: GROUP_ICON[g] })),
    [lang],
  );
  const pickerItems: PickerItem[] = useMemo(
    () =>
      RULES.map((r) => ({
        id: r.id,
        groupId: r.group,
        name: r[lang].name,
        // Seçim penceresinde tek ve sade bir cümle; ayrıntılı ölçüler seçince görünür.
        desc: PICK_HINT[r.trust][lang],
        Icon: GROUP_ICON[r.group],
      })),
    [lang],
  );

  const status: CheckStatus | null = prepared ? overallStatus(prepared.checks) : null;
  const needsLimits = !!rule?.userLimits;
  const limitsMissing = needsLimits && knowsLimit && !num(kbMax) && !num(wPx) && !num(hPx);

  // ── Sonuç ekranı ─────────────────────────────────────────────────────────
  if (done && prepared && rule) {
    return (
      <DoneView
        language={language}
        rule={rule}
        prepared={prepared}
        original={file}
        originalDims={src ? { w: src.originalW, h: src.originalH } : null}
        backToCv={initial.back === "cv"}
        onEdit={() => setDone(false)}
        onClose={reset}
      />
    );
  }

  return (
    <div ref={stageRef} className={`tool-form photo-skin${rule ? " nbs" : ""}`}>
      {/* 1) Nereye başvuruyorsunuz? — seçenekler açılır pencerede, gruplara ayrılmış */}
      <section className="field--full space-y-2" aria-labelledby="ap-where">
        <h2 id="ap-where" className="flex items-center text-[17px] font-extrabold tracking-tight text-white">
          <span className="ph-step">1</span>
          {tr ? "Fotoğrafı nerede kullanacaksınız?" : "Where will you use the photo?"}
        </h2>
        <p className="text-[13px] text-slate-400">
          {tr
            ? "Listeden birini seçin (ÖSYM, vize, kimlik, CV…). Ölçüyü biz ayarlarız."
            : "Pick one from the list (exam, visa, ID, CV…). We set the size for you."}
        </p>
        <PickerButton
          label=""
          value={rule ? rule[lang].name : ""}
          placeholder={tr ? "Seçmek için dokunun…" : "Tap to choose…"}
          Icon={rule ? GROUP_ICON[rule.group] : Compass}
          badge={rule ? <TrustBadge trust={rule.trust} lang={lang} /> : undefined}
          hint={rule ? (tr ? "Değiştirmek için dokunun" : "Tap to change") : undefined}
          onOpen={() => setPickerOpen(true)}
        />
        <PickerDialog
          open={pickerOpen}
          onClose={() => setPickerOpen(false)}
          groups={pickerGroups}
          items={pickerItems}
          value={ruleId}
          onPick={(id) => {
            setRuleId(id);
            setDone(false);
            setKnowsLimit(false);
          }}
          locale={tr ? "tr-TR" : "en-US"}
          labels={{
            title: tr ? "Fotoğrafı nerede kullanacaksınız?" : "Where will you use the photo?",
            subtitle: tr ? "Bir başlık seçin ya da yazarak arayın." : "Pick a heading or type to search.",
            searchPlaceholder: tr ? "Ara: ÖSYM, vize, LinkedIn…" : "Search: visa, LinkedIn…",
            all: tr ? "Tümü" : "All",
            empty: tr ? "Eşleşen seçenek yok. «Kendi sınırım» seçeneğini deneyin." : "No match. Try «My own limit».",
            close: tr ? "Kapat" : "Close",
          }}
        />
      </section>

      {rule && spec && (
        <>
          {/* 2) Kural özeti ve sınırlar */}
          <section className="field--full ph-card space-y-4" aria-labelledby="ap-rule">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 id="ap-rule" className="flex items-center text-[16px] font-extrabold text-white">
                  <span className="ph-step">2</span>
                  {rule[lang].name}
                </h2>
                <p className="mt-1 text-[13px] text-slate-400">{rule[lang].desc}</p>
              </div>
              <TrustBadge trust={rule.trust} lang={lang} />
            </div>

            <SpecChips rule={rule} spec={spec} lang={lang} />

            {needsLimits && (
              <LimitsForm
                tr={tr}
                rule={rule}
                kbMax={kbMax} setKbMax={setKbMax}
                kbMin={kbMin} setKbMin={setKbMin}
                wPx={wPx} setWPx={setWPx}
                hPx={hPx} setHPx={setHPx}
                aspectId={aspectId} setAspectId={setAspectId}
                knows={knowsLimit} setKnows={setKnowsLimit}
              />
            )}
            {!needsLimits && rule.trust === "standard" && (
              <Collapsible
                title={tr ? "Başvuru sayfası bir KB sınırı yazıyorsa buraya girin" : "If the application page states a KB limit, enter it here"}
                summary={kbMax ? `${tr ? "En fazla" : "At most"} ${kbMax} KB` : tr ? "Sınır girmediniz — gerekmiyorsa böyle bırakın" : "No limit entered — leave as is if not needed"}
              >
                <KbRow tr={tr} value={kbMax} onChange={setKbMax} />
              </Collapsible>
            )}

            <ul className="space-y-1.5 text-[13px] leading-relaxed text-slate-300">
              {rule[lang].tips.map((t) => (
                <li key={t} className="flex gap-2">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-teal-300" aria-hidden />
                  <span>{t}</span>
                </li>
              ))}
            </ul>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] text-slate-400">
              {rule.source && (
                <a href={rule.source.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-semibold text-teal-300 hover:underline">
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                  {rule.trust === "official" ? (tr ? "Resmî kaynak" : "Official source") : tr ? "Kontrol edeceğiniz resmî sayfa" : "Official page to check"}: {rule.source.label}
                </a>
              )}
              {rule.source && rule.trust === "official" && <span>{tr ? "Son kontrol" : "Last checked"}: {dateTr(rule.source.checked, tr)}</span>}
              {rule.source && rule.trust === "standard" && (
                <span className="text-amber-200/90">
                  {tr ? "Kurumlar şartlarını zaman zaman değiştirir. Başvurmadan önce başvuru sayfasındaki şartı kontrol edin." : "Requirements can change. Check the application page before you apply."}
                </span>
              )}
              <span className="text-amber-200/90">
                {tr ? "Kurum ekranındaki ya da kılavuzdaki güncel şart esastır; kurallar değişebilir." : "The current requirement on the institution's screen or guide governs; rules may change."}
              </span>
            </div>
          </section>

          {/* 3) Fotoğraf */}
          <section className="field--full space-y-4" aria-labelledby="ap-photo">
            <h2 id="ap-photo" className="text-[16px] font-extrabold text-white">
              <span className="ph-step">3</span>
              {tr ? "Fotoğrafınızı yükleyin ve ayarlayın" : "Upload and adjust your photo"}
            </h2>

            {!file && (
              <WorkspaceUploadField
                toolId="basvuru-fotografi-hazirla"
                language={language}
                accept="image/*"
                label={tr ? "Fotoğrafı buraya sürükleyin" : "Drag your photo here"}
                note={tr ? "JPG / PNG / WEBP · cihazınızdan çıkmaz" : "JPG / PNG / WEBP · stays on your device"}
                hideHeader={describesTool}
                hideBenefits
                onFiles={onFiles}
              />
            )}
            {loadErr && <p role="alert" className="ph-alert ph-alert--error">{loadErr}</p>}

            {file && src && spec && (
              <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
                <CropStage
                  tr={tr}
                  src={src}
                  aspect={spec.aspect}
                  bg={bg}
                  view={view}
                  onView={setView}
                  guides={guides ? rule.headGuide : undefined}
                  showGuideToggle={!!rule.headGuide}
                  guidesOn={guides}
                  onGuides={setGuides}
                  onRotate={(d) => setRot(((rot + d + 360) % 360) as Rot)}
                  onReset={() => setView({ zoom: 1, cx: src.w / 2, cy: src.h / 2 })}
                  onRemove={reset}
                  bgChoice={bg}
                  onBg={setBg}
                  fileName={file.name}
                />

                <ChecksPanel tr={tr} prepared={prepared} working={working} status={status} err={runErr} limitsMissing={limitsMissing} />
              </div>
            )}
          </section>

          {limitsMissing && file && (
            <p className="field--full ph-alert ph-alert--warn" role="status">
              {tr
                ? "«Sınırı biliyorum» dediniz ama rakam girmediniz. Fotoğraf şimdilik genel ölçüde hazırlanıyor; rakamı yukarıya yazarsanız ona göre hazırlanır."
                : "You chose «I know the limit» but entered no number. The photo is prepared at a general size for now; type the number above to match it."}
            </p>
          )}

          <button
            type="button"
            className="nbtn nbtn--primary nbtn--lg nbs-run"
            data-busy={working ? "true" : undefined}
            disabled={!file || !src || !prepared || working}
            onClick={() => {
              if (!prepared || !rule) return;
              trackFunnelEvent("application_photo_done", { rule: rule.id, status: status ?? "unknown" });
              setDone(true);
            }}
          >
            {working ? (
              <span className="inline-flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" />{tr ? "Hazırlanıyor…" : "Preparing…"}</span>
            ) : status === "fail" ? (
              tr ? "Yine de devam et (uymayan madde var)" : "Continue anyway (a check failed)"
            ) : (
              <span className="inline-flex items-center justify-center gap-2">{tr ? "Fotoğrafı hazırla" : "Prepare the photo"}<ArrowRight className="ph-cta-arrow h-4 w-4" aria-hidden /></span>
            )}
          </button>
        </>
      )}

      <p className="field--full flex items-center justify-center gap-2 text-center text-[12px] text-slate-400">
        <ShieldCheck className="h-4 w-4 text-emerald-300" aria-hidden />
        {tr ? "Fotoğrafınız tarayıcınızda işlenir — sunucumuza yüklenmez." : "Your photo is processed in your browser — never uploaded."}
      </p>
    </div>
  );
}

// ── Küçük bileşenler ────────────────────────────────────────────────────────

function TrustBadge({ trust, lang }: { trust: Trust; lang: "tr" | "en" }) {
  const s = TRUST_STYLE[trust];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold ${s.chip}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} aria-hidden />
      {s[lang]}
    </span>
  );
}

function SpecChips({ rule, spec, lang }: { rule: AppPhotoRule; spec: Spec; lang: "tr" | "en" }) {
  const tr = lang === "tr";
  // Her özet "Başlık: değer" biçimindedir; başlıklar büyük harfle başlar, birimler hep yazılır.
  const chips: { k: string; v: string }[] = [];
  const kbText = (kb: number) => (kb >= 1000 ? `${kb / 1000} MB` : `${kb} KB`);
  if (rule.userLimits) {
    chips.push({ k: tr ? "Ölçü" : "Size", v: tr ? "Girdiğiniz sınıra göre" : "Per the limit you enter" });
  } else {
    chips.push({ k: tr ? "Ölçü" : "Size", v: `${spec.outW}×${spec.outH} px` });
    if (rule.pxMin && (rule.pxMin.w !== spec.outW || rule.pxMin.h !== spec.outH)) chips.push({ k: tr ? "En az" : "Minimum", v: `${rule.pxMin.w}×${rule.pxMin.h} px` });
    if (rule.pxMax) chips.push({ k: tr ? "En çok" : "Maximum", v: `${rule.pxMax.w}×${rule.pxMax.h} px` });
    if (rule.mm) chips.push({ k: tr ? "Baskı ölçüsü" : "Print size", v: `${rule.mm.w}×${rule.mm.h} mm` });
  }
  chips.push({ k: tr ? "Biçim" : "Format", v: "JPEG" });
  if (rule.kb?.min != null && rule.kb?.max != null) chips.push({ k: tr ? "Dosya boyutu" : "File size", v: `${kbText(rule.kb.min)} – ${kbText(rule.kb.max)}` });
  else if (rule.kb?.max != null) chips.push({ k: tr ? "Dosya boyutu" : "File size", v: `${tr ? "En çok" : "At most"} ${kbText(rule.kb.max)}` });
  else if (rule.kb?.min != null) chips.push({ k: tr ? "Dosya boyutu" : "File size", v: `${tr ? "En az" : "At least"} ${kbText(rule.kb.min)}` });
  if (rule.mustBeSquare) chips.push({ k: tr ? "Şekil" : "Shape", v: tr ? "Kare" : "Square" });
  if (rule.bg === "white") chips.push({ k: tr ? "Zemin" : "Background", v: tr ? "Beyaz" : "White" });
  if (rule.bg === "light") chips.push({ k: tr ? "Zemin" : "Background", v: tr ? "Açık ve düz" : "Plain and light" });
  return (
    <ul className="flex flex-wrap gap-2" aria-label={tr ? "Kural özeti" : "Rule summary"}>
      {chips.map((c) => (
        <li key={c.k} className="rounded-lg border border-white/10 bg-slate-900/60 px-2.5 py-1 text-[12px] text-slate-100">
          <span className="text-slate-400">{c.k}:</span> <span className="font-bold">{c.v}</span>
        </li>
      ))}
    </ul>
  );
}

function KbRow({ tr, value, onChange }: { tr: boolean; value: string; onChange: (v: string) => void }) {
  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-2">
      {KB_CHIPS.map((kb) => {
        const active = value === String(kb);
        return (
          <button
            key={kb}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(active ? "" : String(kb))}
            className={`min-h-[36px] rounded-lg border px-3 text-[12px] font-bold transition ${
              active ? "border-teal-400/60 bg-teal-400/15 text-teal-100" : "border-white/10 bg-white/[0.04] text-slate-300 hover:border-white/30"
            }`}
          >
            {kb >= 1000 ? `${kb / 1000} MB` : `${kb} KB`}
          </button>
        );
      })}
      <label className="ml-1 inline-flex items-center gap-1.5 text-[12px] text-slate-400">
        {tr ? "veya" : "or"}
        <input
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/[^0-9.,]/g, ""))}
          aria-label={tr ? "KB sınırı" : "KB limit"}
          placeholder="KB"
          className="min-h-[36px] w-20 rounded-lg border border-white/10 bg-white/[0.04] px-2 text-center text-[13px] text-white focus:border-teal-400/60 focus:outline-none"
        />
        KB
      </label>
    </div>
  );
}

function LimitsForm(p: {
  tr: boolean;
  rule: AppPhotoRule;
  kbMax: string; setKbMax: (v: string) => void;
  kbMin: string; setKbMin: (v: string) => void;
  wPx: string; setWPx: (v: string) => void;
  hPx: string; setHPx: (v: string) => void;
  aspectId: string; setAspectId: (v: string) => void;
  knows: boolean; setKnows: (v: boolean) => void;
}) {
  const { tr, knows, setKnows } = p;
  const inp = "min-h-[40px] w-full rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-[13px] text-white placeholder:text-slate-500 focus:border-teal-400/60 focus:outline-none";
  const limitSummary = !knows
    ? tr ? "Bilmiyorum — güvenli varsayılan (600 piksel)" : "I don't know — safe default (600 px)"
    : p.kbMax ? `${tr ? "En fazla" : "At most"} ${p.kbMax} KB` : tr ? "Sınırı biliyorum — rakam girilmedi" : "I know the limit — no number entered";
  return (
    <Collapsible title={tr ? "Başvuru sitesi fotoğraf için bir sınır yazıyor mu?" : "Does the application site state a limit for the photo?"} summary={limitSummary}>
    <div className="space-y-3.5">
      <div>
        <p className="text-[13px] leading-relaxed text-slate-400">
          {tr
            ? "Fotoğrafı yükleyeceğiniz sayfada genellikle «en fazla 200 KB» ya da «600×800 piksel» gibi bir yazı olur. Bu kurum, ölçüyü önceden herkese açık yazmıyor; o yüzden sizin bakmanız gerekir. Göremiyorsanız sorun değil."
            : "The page where you upload the photo usually says something like “max 200 KB” or “600×800 pixels”. This institution doesn't publish the size in advance, so it's up to you to check. If you can't see one, that's fine."}
        </p>
      </div>
      <DropMenu
        value={knows ? "yes" : "no"}
        onChange={(v) => setKnows(v === "yes")}
        options={[
          { id: "no", text: tr ? "Bilmiyorum / göremiyorum" : "I don't know / can't see it", hint: tr ? "Sorun değil; güvenli ölçüde (600 piksel) hazırlanır" : "No problem; prepared at a safe size (600 px)" },
          { id: "yes", text: tr ? "Evet, sınırı biliyorum" : "Yes, I know the limit", hint: tr ? "Rakamı yazın; tam o sınıra göre hazırlanır" : "Type the number; prepared to match it" },
        ]}
      />
      {knows && (
        <div className="space-y-4 rounded-xl border border-teal-400/20 bg-teal-400/[0.04] p-3.5">
          <div>
            <p className="text-[13px] font-semibold text-slate-200">
              {tr ? "Dosya en fazla kaç KB olabilir?" : "How many KB can the file be at most?"}
            </p>
            <p className="text-[12px] text-slate-400">{tr ? "KB, dosyanın büyüklüğüdür. Bir rakam seçin ya da yazın." : "KB is the file's size. Pick a number or type one."}</p>
            <KbRow tr={tr} value={p.kbMax} onChange={p.setKbMax} />
          </div>
          <details className="group rounded-lg border border-white/10 bg-white/[0.02] px-3 py-2">
            <summary className="cursor-pointer text-[13px] font-semibold text-slate-200">
              {tr ? "Başvuru sayfası piksel ya da en az KB de yazıyorsa tıklayın" : "Click if the page also states pixels or a minimum KB"}
            </summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-4">
              <label className="block text-[12px] font-semibold text-slate-300">
                {tr ? "En az kaç KB?" : "Minimum KB"}
                <input className={`${inp} mt-1`} inputMode="decimal" value={p.kbMin} onChange={(e) => p.setKbMin(e.target.value.replace(/[^0-9.,]/g, ""))} placeholder="—" />
              </label>
              <label className="block text-[12px] font-semibold text-slate-300">
                {tr ? "Genişlik (piksel)" : "Width (px)"}
                <input className={`${inp} mt-1`} inputMode="numeric" value={p.wPx} onChange={(e) => p.setWPx(e.target.value.replace(/[^0-9]/g, ""))} placeholder="—" />
              </label>
              <label className="block text-[12px] font-semibold text-slate-300">
                {tr ? "Yükseklik (piksel)" : "Height (px)"}
                <input className={`${inp} mt-1`} inputMode="numeric" value={p.hPx} onChange={(e) => p.setHPx(e.target.value.replace(/[^0-9]/g, ""))} placeholder="—" />
              </label>
              <div className="col-span-full block text-[12px] font-semibold text-slate-300">
                {tr ? "Fotoğraf şekli" : "Photo shape"}
                <div className="mt-1">
                  <DropMenu value={p.aspectId} onChange={(v) => p.setAspectId(v)} options={ASPECT_CHOICES.map((a) => ({ id: a.id, text: tr ? a.tr : a.en }))} />
                </div>
              </div>
            </div>
            <p className="mt-2 text-[12px] text-slate-400">
              {tr
                ? "Boş bıraktıklarınız için araç güvenli bir ölçü seçer. KB sınırına sığmazsa fotoğraf biraz küçültülür; bunu sonuçta size söyleriz."
                : "If you don't type pixels, the short side is 600 px; with a KB limit the size is reduced step by step if needed."}
            </p>
          </details>
        </div>
      )}
    </div>
    </Collapsible>
  );
}

// ── Kırpma sahnesi ──────────────────────────────────────────────────────────

function CropStage(p: {
  tr: boolean;
  src: SourceImage;
  aspect: number;
  bg: string;
  view: View;
  onView: (v: View) => void;
  guides?: [number, number];
  showGuideToggle: boolean;
  guidesOn: boolean;
  onGuides: (v: boolean) => void;
  onRotate: (deg: number) => void;
  onReset: () => void;
  onRemove: () => void;
  bgChoice: string;
  onBg: (v: string) => void;
  fileName: string;
}) {
  const { tr, src, aspect, view } = p;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [cssW, setCssW] = useState(340);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; zoom: number } | null>(null);

  // Genişlik: kapsayıcıya sığar, yükseklik 460 px'i aşmaz.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      // Kartın iç boşluğu (padding) düşülür; yoksa tuval karttan taşar, sağ taraf kesilir
      // ve kişi çerçevenin görünmeyen kısmını bilmeden yüzünü hizalar.
      const card = (el.firstElementChild as HTMLElement | null) ?? el;
      const cs = window.getComputedStyle(card);
      const avail = Math.floor(el.clientWidth - 2 - parseFloat(cs.paddingLeft || "0") - parseFloat(cs.paddingRight || "0"));
      setCssW(Math.max(200, Math.min(avail, Math.round(460 * aspect), 380)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [aspect]);

  const cssH = Math.round(cssW / aspect);

  const rect = useMemo(() => computeCropRect({ w: src.w, h: src.h }, aspect, view.zoom, view.cx, view.cy), [src, aspect, view]);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(cssW * dpr);
    c.height = Math.round(cssH * dpr);
    const g = c.getContext("2d");
    if (!g) return;
    g.fillStyle = p.bg;
    g.fillRect(0, 0, c.width, c.height);
    const k = c.width / rect.w;
    g.imageSmoothingQuality = "high";
    const sx = Math.max(0, rect.x);
    const sy = Math.max(0, rect.y);
    const ex = Math.min(src.w, rect.x + rect.w);
    const ey = Math.min(src.h, rect.y + rect.h);
    if (ex > sx && ey > sy) g.drawImage(src.canvas, sx, sy, ex - sx, ey - sy, (sx - rect.x) * k, (sy - rect.y) * k, (ex - sx) * k, (ey - sy) * k);

    if (p.guides) {
      const [lo, hi] = p.guides;
      const headH = ((lo + hi) / 2) * c.height;
      const headW = headH * 0.72;
      const top = c.height * 0.09;
      g.save();
      g.strokeStyle = "rgba(45,212,191,0.95)";
      g.lineWidth = Math.max(1.5, dpr * 1.5);
      g.setLineDash([8 * dpr, 6 * dpr]);
      g.beginPath();
      g.ellipse(c.width / 2, top + headH / 2, headW / 2, headH / 2, 0, 0, Math.PI * 2);
      g.stroke();
      g.setLineDash([]);
      g.strokeStyle = "rgba(45,212,191,0.45)";
      g.beginPath();
      g.moveTo(c.width * 0.18, top + headH * 0.42);
      g.lineTo(c.width * 0.82, top + headH * 0.42);
      g.stroke();
      g.restore();
    }
  }, [src, rect, cssW, cssH, p.bg, p.guides]);

  const setZoom = useCallback((z: number) => p.onView({ ...view, zoom: Math.max(0.5, Math.min(4, z)) }), [p, view]);

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), zoom: view.zoom };
    }
  };
  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch.current.d > 0) setZoom(pinch.current.zoom * (d / pinch.current.d));
      return;
    }
    const k = rect.w / cssW; // kaynak piksel / ekran px
    p.onView({ ...view, cx: view.cx - (e.clientX - prev.x) * k, cy: view.cy - (e.clientY - prev.y) * k });
  };
  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  };
  const onWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    setZoom(view.zoom * Math.exp(-e.deltaY * 0.0014));
  };
  const onKey = (e: React.KeyboardEvent<HTMLCanvasElement>) => {
    const step = rect.w * 0.03;
    if (e.key === "ArrowLeft") p.onView({ ...view, cx: view.cx - step });
    else if (e.key === "ArrowRight") p.onView({ ...view, cx: view.cx + step });
    else if (e.key === "ArrowUp") p.onView({ ...view, cy: view.cy - step });
    else if (e.key === "ArrowDown") p.onView({ ...view, cy: view.cy + step });
    else if (e.key === "+" || e.key === "=") setZoom(view.zoom * 1.08);
    else if (e.key === "-") setZoom(view.zoom / 1.08);
    else return;
    e.preventDefault();
  };

  const btn = "ph-btn";

  return (
    <div className="min-w-0 space-y-3" ref={wrapRef}>
      <div className="ph-stage">
        <canvas
          ref={canvasRef}
          style={{ width: cssW, height: cssH, touchAction: "none" }}
          className="mx-auto block cursor-grab rounded-lg bg-white shadow-inner active:cursor-grabbing"
          role="img"
          tabIndex={0}
          aria-label={tr ? "Fotoğraf kırpma alanı. Sürükleyerek kaydırın, tekerlek veya + ve - ile yakınlaştırın." : "Photo crop area. Drag to move, use the wheel or + and - to zoom."}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onWheel={onWheel}
          onKeyDown={onKey}
        />
        <p className="mt-2 text-center text-[11px] text-slate-500">
          {tr ? "Sürükleyerek kaydırın · tekerlek veya iki parmakla yakınlaştırın" : "Drag to move · wheel or two fingers to zoom"}
        </p>
      </div>

      <div className="flex items-center gap-2">
        <ZoomOut className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
        <input
          type="range"
          min={0.5}
          max={4}
          step={0.01}
          value={view.zoom}
          onChange={(e) => setZoom(Number(e.target.value))}
          aria-label={tr ? "Yakınlaştırma" : "Zoom"}
          className="ph-range" style={{ ["--pct" as string]: `${((view.zoom - 0.5) / 3.5) * 100}%` }}
        />
        <ZoomIn className="h-4 w-4 shrink-0 text-slate-400" aria-hidden />
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" className={btn} onClick={() => p.onRotate(270)}><RotateCcw className="h-4 w-4" aria-hidden />{tr ? "Sola çevir" : "Rotate left"}</button>
        <button type="button" className={btn} onClick={() => p.onRotate(90)}><RotateCw className="h-4 w-4" aria-hidden />{tr ? "Sağa çevir" : "Rotate right"}</button>
        <button type="button" className={btn} onClick={p.onReset}>{tr ? "Ortala" : "Reset"}</button>
        {p.showGuideToggle && (
          <button type="button" className={`${btn} ${p.guidesOn ? "ph-btn--on" : ""}`} aria-pressed={p.guidesOn} onClick={() => p.onGuides(!p.guidesOn)}>
            {tr ? "Yüz çerçevesini göster" : "Show face frame"}
          </button>
        )}
        <button type="button" className={`${btn} ph-btn--danger`} onClick={p.onRemove} aria-label={tr ? "Fotoğrafı kaldır" : "Remove photo"}>
          <Trash2 className="h-4 w-4" aria-hidden />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-[12px] text-slate-400">
        <span className="font-semibold">{tr ? "Boş kalan yerin rengi" : "Colour of empty areas"}:</span>
        {BG_CHOICES.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={p.bgChoice === c.id}
            onClick={() => p.onBg(c.id)}
            className="ph-pill"
          >
            <span className="h-3.5 w-3.5 rounded-sm ring-1 ring-white/30" style={{ background: c.id }} aria-hidden />
            {tr ? c.tr : c.en}
          </button>
        ))}
      </div>
      <p className="truncate text-[11px] text-slate-500" title={p.fileName}>{p.fileName}</p>
      {p.guides && (
        <p className="text-[11px] leading-snug text-slate-500">
          {tr ? "Yüz çerçevesi yalnızca yüzü ortalamanıza yardım eder; kurumun şartı değildir." : "The head guide only helps alignment; it is not part of the rule."}
        </p>
      )}
    </div>
  );
}

// ── Denetim paneli ──────────────────────────────────────────────────────────

const STATUS_STYLE: Record<CheckStatus, { icon: LucideIcon; cls: string; ring: string }> = {
  ok: { icon: CheckCircle2, cls: "text-emerald-300", ring: "border-emerald-400/25 bg-emerald-400/[0.06]" },
  warn: { icon: AlertTriangle, cls: "text-amber-300", ring: "border-amber-400/25 bg-amber-400/[0.07]" },
  fail: { icon: XCircle, cls: "text-red-300", ring: "border-red-400/30 bg-red-500/[0.08]" },
};

function CheckRows({ checks }: { checks: Check[] }) {
  return (
    <ul className="space-y-2">
      {checks.map((c) => {
        const s = STATUS_STYLE[c.status];
        const Icon = s.icon;
        return (
          <li key={c.id} className={`flex items-start gap-2.5 rounded-xl border px-3 py-2.5 ${s.ring}`}>
            <Icon className={`mt-0.5 h-[18px] w-[18px] shrink-0 ${s.cls}`} aria-hidden />
            <div className="min-w-0">
              <p className="text-[13px] font-bold text-white">{c.label}</p>
              <p className="text-[12px] leading-snug text-slate-300">{c.detail}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function ChecksPanel({ tr, prepared, working, status, err, limitsMissing }: { tr: boolean; prepared: Prepared | null; working: boolean; status: CheckStatus | null; err: string | null; limitsMissing: boolean }) {
  const head =
    status === "ok"
      ? { cls: "text-emerald-200", txt: tr ? "Kontrol edilen maddelere uyuyor" : "Meets the checked items" }
      : status === "warn"
        ? { cls: "text-amber-200", txt: tr ? "Dikkat edilecek ya da kontrol edilemeyen madde var" : "Some items need attention or could not be checked" }
        : status === "fail"
          ? { cls: "text-red-200", txt: tr ? "Kurala uymayan madde var" : "A requirement is not met" }
          : { cls: "text-slate-300", txt: tr ? "Denetleniyor…" : "Checking…" };
  return (
    <div className="min-w-0 space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4" aria-live="polite">
      <div className="flex items-center justify-between gap-3">
        <p className={`text-[15px] font-extrabold ${head.cls}`}>{head.txt}</p>
        {working && <Loader2 className="h-4 w-4 animate-spin text-teal-300" aria-label={tr ? "Hazırlanıyor" : "Working"} />}
      </div>
      {err && <p role="alert" className="text-[13px] text-red-300">{err}</p>}
      {prepared && (
        <div className="flex items-start gap-4">
          <img src={prepared.url} alt={tr ? "Hazırlanan fotoğrafın önizlemesi" : "Preview of the prepared photo"} className="h-36 w-auto max-w-[45%] rounded-lg border border-white/10 bg-white object-contain" />
          <div className="min-w-0 text-[12px] leading-relaxed text-slate-300">
            <p className="font-bold text-white">{prepared.w}×{prepared.h} px</p>
            <p>{fmtBytes(prepared.blob.size)}</p>
            <p className="text-slate-400">JPEG · {tr ? "kalite" : "quality"} {Math.round(prepared.quality * 100)}</p>
          </div>
        </div>
      )}
      {prepared && <CheckRows checks={prepared.checks} />}
      {!prepared && !working && !err && <p className="text-[13px] text-slate-400">{tr ? "Fotoğrafı ayarladıkça sonuç burada canlı denetlenir." : "The result is checked here live as you adjust the photo."}</p>}
      {prepared && status === "fail" && !limitsMissing && (
        <p className="rounded-lg border border-red-400/25 bg-red-500/[0.07] px-3 py-2 text-[12px] leading-snug text-red-200">
          {tr
            ? "Uymayan madde için daha yakın bir kadraj, daha sade bir fotoğraf ya da daha geniş bir sınır deneyin. Kuralı aşan bir dosyayı «uygun» göstermeyiz."
            : "For a failed check, try a tighter crop, a simpler photo or a looser limit. We never present a file that breaks the rule as valid."}
        </p>
      )}
    </div>
  );
}

// ── Sonuç ───────────────────────────────────────────────────────────────────

function DoneView({ language, rule, prepared, original, originalDims, backToCv, onEdit, onClose }: { language: Language; rule: AppPhotoRule; prepared: Prepared; original: File | null; originalDims: { w: number; h: number } | null; backToCv: boolean; onEdit: () => void; onClose: () => void }) {
  const tr = language === "tr";
  const lang = tr ? "tr" : "en";
  const status = overallStatus(prepared.checks);
  const [origUrl, setOrigUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!original) return;
    const u = URL.createObjectURL(original);
    setOrigUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [original]);
  const [handoffBusy, setHandoffBusy] = useState(false);
  const [handoffErr, setHandoffErr] = useState(false);
  const [sentToTab, setSentToTab] = useState(false);

  const goCv = useCallback(async () => {
    setHandoffBusy(true);
    try {
      const url = await blobToDataUrl(prepared.blob);
      if (backToCv && (await sendPhotoToOpenCv(url))) {
        trackFunnelEvent("application_photo_to_cv", { rule: rule.id, saved: true, via: "open_tab" });
        setSentToTab(true);
        setHandoffBusy(false);
        return;
      }
      const ok = saveCvPhotoHandoff(url);
      trackFunnelEvent("application_photo_to_cv", { rule: rule.id, saved: ok });
      if (!ok) {
        setHandoffErr(true);
        setHandoffBusy(false);
        return;
      }
      window.location.assign(localizedPath("/tools/cv-olustur", lang));
    } catch {
      setHandoffErr(true);
      setHandoffBusy(false);
    }
  }, [prepared.blob, rule.id, lang, backToCv]);

  const link = (slug: string) => localizedPath(`/tools/${slug}`, lang);
  type Next = { key: string; icon: LucideIcon; title: string; desc: string; href?: string; onClick?: () => void; primary?: boolean };
  const next: Next[] = [];
  if (rule.group === "career" || backToCv) {
    next.push({
      key: "cv",
      icon: FileUser,
      primary: true,
      title: backToCv ? (tr ? "CV'ne dön ve fotoğrafı ekle" : "Back to your CV and add the photo") : tr ? "CV'mde kullan" : "Use in my CV",
      desc: tr ? "Fotoğraf CV'nin fotoğraf alanına otomatik yerleşir; bilgilerin kaybolmaz." : "The photo drops into your CV's photo slot; nothing you wrote is lost.",
      onClick: goCv,
    });
  } else {
    next.push({
      key: "cv",
      icon: FileUser,
      title: tr ? "Bu fotoğrafla CV hazırla" : "Build a CV with this photo",
      desc: tr ? "22 şablonlu «CV Oluştur» aracına fotoğraf yerleşmiş olarak geçin." : "Open the CV maker with the photo already placed.",
      onClick: goCv,
    });
  }
  return (
    <ToolResultPanel
      blob={prepared.blob}
      filename={outputFileName(rule.id)}
      language={language}
      processedOnDevice
      heading={tr ? "Fotoğrafınız hazır" : "Your photo is ready"}
      ratingToolSlug="basvuru-fotografi-hazirla"
      onClose={onClose}
      extraActions={
        <button type="button" onClick={onEdit} className="ph-btn !min-h-[44px]">
          {tr ? "Yeniden ayarla" : "Adjust again"}
        </button>
      }
    >
      <PhotoResultSummary tr={tr} beforeUrl={origUrl} afterBlob={prepared.blob} beforeBytes={original?.size ?? prepared.blob.size} beforeDims={originalDims}>
        <p className="ph-result__note">{rule[lang].name}</p>
      </PhotoResultSummary>
      <div className="mt-5 min-w-0 space-y-3 text-left">
        <p className={`text-[14px] font-extrabold ${status === "fail" ? "ph-warn-text" : status === "warn" ? "ph-warn-text" : "text-emerald-200"}`}>
          {status === "ok" ? (tr ? "Kontrol edilen maddelere uyuyor" : "Meets the checked items") : status === "warn" ? (tr ? "Dikkat edilecek ya da kontrol edilemeyen madde var" : "Some items need attention or could not be checked") : tr ? "Kurala uymayan madde var" : "A requirement is not met"}
        </p>
        <CheckRows checks={prepared.checks} />
        <p className="text-[12px] leading-snug text-slate-400">
          {tr ? "Bu denetim bizim ürettiğimiz dosyayı ölçer. Kurumun kendi sistemi son sözü söyler; yükleme ekranındaki mesajı esas alın." : "This check measures the file we produced. The institution's own system has the final say; follow its upload message."}
        </p>
      </div>

      {next.length > 0 && <div className="mt-6 text-left">
        <p className="text-[13px] font-bold uppercase tracking-wide text-slate-400">{tr ? "Sıradaki adım" : "Next step"}</p>
        <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
          {next.map((n) => {
            const Icon = n.icon;
            const cls = `group flex items-start gap-3 rounded-xl border p-3.5 text-left transition ${
              n.primary ? "border-teal-400/50 bg-teal-400/[0.09] hover:bg-teal-400/[0.15]" : "border-white/10 bg-white/[0.03] hover:border-white/30 hover:bg-white/[0.06]"
            }`;
            const inner = (
              <>
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${n.primary ? "bg-teal-400/20 text-teal-200" : "bg-white/[0.06] text-slate-300"}`}>
                  {n.key === "cv" && handoffBusy ? <Loader2 className="h-[18px] w-[18px] animate-spin" aria-hidden /> : <Icon className="h-[18px] w-[18px]" aria-hidden />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-bold text-white">{n.title}</span>
                  <span className="mt-0.5 block text-[12px] leading-snug text-slate-400"><ToolText text={n.desc} /></span>
                </span>
                <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-slate-500 transition group-hover:translate-x-0.5 group-hover:text-slate-200" aria-hidden />
              </>
            );
            return n.onClick ? (
              <button key={n.key} type="button" className={cls} onClick={() => void n.onClick!()} disabled={handoffBusy}>{inner}</button>
            ) : (
              <a key={n.key} href={n.href} className={cls}>{inner}</a>
            );
          })}
        </div>
        {sentToTab && (
          <p role="status" className="ph-alert ph-alert--ok mt-2.5">
            {tr ? "Fotoğraf açık CV sekmenize eklendi. Bu sekmeyi kapatıp CV'nize dönebilirsiniz." : "The photo was added to your open CV tab. You can close this tab and return to your CV."}
          </p>
        )}
        {handoffErr && (
          <p role="alert" className="ph-alert ph-alert--warn mt-2.5">
            <ToolText text={tr ? "Fotoğraf CV'ye otomatik aktarılamadı. Önce «İndir» ile kaydedin, sonra «CV Oluştur» aracında fotoğraf alanından ekleyin." : "The photo couldn't be passed to the CV automatically. Download it first, then add it from the CV photo slot."} />
          </p>
        )}
      </div>}
      <ValueMomentNudge language={language} source="application_photo_success" />
    </ToolResultPanel>
  );
}
