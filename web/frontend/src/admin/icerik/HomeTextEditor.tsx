import { ChevronDown, Clock, History, Save, Undo2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fetchAdminCms, putAdminCms } from "../../api/admin";
import { notifyRuntimeRefresh } from "../../lib/runtimeRefreshEvents";
import { useToolCount } from "../../lib/useToolCount";
import { ConfirmModal } from "../mosaic/adminPrimitives";
import { SlideOver } from "../mosaic/SlideOver";
import { ErrorBox, PvBtn, Pill, Segmented, SkeletonRows } from "../shell/ui";
import { fetchCmsVersions, type CmsVersion } from "./contentApi";
import { cloneCms, diffCount, getAt, isSame, migrateLegacy, type Cms, type Lang } from "./cmsDraft";
import { ListEditor, TextRow } from "./FieldEditors";
import { HelpBox } from "./HelpBox";
import { HomePreview } from "./HomePreview";
import { AUTOMATIC_PARTS, HOME_SECTIONS, type SectionDef } from "./homeSections";
import { PageSchematic } from "./PageSchematic";
import { WorkspaceCard } from "./WorkspaceCard";

type LangMode = Lang | "both";

/** Sekme değişince yazılmış ama kaydedilmemiş taslak kaybolmasın (yalnız bellekte, sayfa yenilenince gider). */
let heldDraft: { draft: Cms; baseline: Cms } | null = null;

function sectionPaths(s: SectionDef): string[][] {
  const out: string[][] = [];
  for (const lang of ["tr", "en"] as const) {
    s.fields.forEach((f) => out.push(f.path(lang)));
    if (s.list) out.push(s.list.path(lang));
  }
  return out;
}
const WORKSPACE_PATHS = [["workspace", "bannerEnabled"], ["workspace", "bannerText"], ["workspace", "TOOLS"]];

function fmtDate(iso: string) {
  try {
    return new Date(iso).toLocaleString("tr-TR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  } catch {
    return iso;
  }
}

/** Kaydetmeden önce yanlış biten durumları yakalar (örn. yarım soru). */
function validate(cms: Cms): string[] {
  const errs: string[] = [];
  for (const lang of ["tr", "en"] as const) {
    const faq = getAt(cms, ["landing", lang, "faq"]);
    if (Array.isArray(faq)) {
      faq.forEach((r, i) => {
        const q = String((r as Record<string, unknown>)?.question ?? "").trim();
        const a = String((r as Record<string, unknown>)?.answer ?? "").trim();
        if (!!q !== !!a) errs.push(`${lang === "tr" ? "Türkçe" : "İngilizce"} sorular, ${i + 1}. satır: soru ve cevap birlikte dolu olmalı.`);
      });
    }
  }
  return errs;
}

/** Boş soru satırları kaydedilmeden temizlenir. */
function cleanForSave(cms: Cms): Cms {
  const next = cloneCms(cms);
  for (const lang of ["tr", "en"] as const) {
    const land = (next.landing as Record<string, Record<string, unknown>> | undefined)?.[lang];
    if (land && Array.isArray(land.faq)) {
      const rows = (land.faq as Array<Record<string, string>>).filter((r) => (r.question ?? "").trim() || (r.answer ?? "").trim());
      if (rows.length === 0) delete land.faq;
      else land.faq = rows;
    }
  }
  return next;
}

export function HomeTextEditor({ accessToken }: { accessToken: string }) {
  const [baseline, setBaseline] = useState<Cms | null>(null);
  const [draft, setDraft] = useState<Cms | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [restored, setRestored] = useState(false);
  const [mode, setMode] = useState<LangMode>("tr");
  const [previewLang, setPreviewLang] = useState<Lang>("tr");
  const [open, setOpen] = useState<string>("hero");
  const [anchor, setAnchor] = useState("hero");
  const [nonce, setNonce] = useState(0);
  const [view, setView] = useState<"edit" | "preview">("edit");
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<{ tone: "green" | "red"; text: string } | null>(null);
  const [versions, setVersions] = useState<CmsVersion[]>([]);
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [confirmSection, setConfirmSection] = useState<SectionDef | null>(null);
  const toolCount = useToolCount();
  const draftRef = useRef<Cms | null>(null);
  draftRef.current = draft;

  const load = useCallback(async () => {
    setLoadErr(null);
    try {
      const raw = (await fetchAdminCms(accessToken)) as Cms;
      const migrated = migrateLegacy(raw);
      setBaseline(migrated);
      setDraft(cloneCms(migrated));
      heldDraft = null;
    } catch {
      setLoadErr("Yazılar sunucudan alınamadı. Bağlantınızı kontrol edip yeniden deneyin.");
    }
  }, [accessToken]);

  const loadVersions = useCallback(async () => {
    try {
      setVersions(await fetchCmsVersions(accessToken, 20));
    } catch {
      setVersions([]);
    }
  }, [accessToken]);

  useEffect(() => {
    if (heldDraft) {
      setBaseline(heldDraft.baseline);
      setDraft(heldDraft.draft);
      setRestored(true);
    } else {
      void load();
    }
    void loadVersions();
  }, [load, loadVersions]);

  const dirty = !!baseline && !!draft && !isSame(baseline, draft);

  // Sekme değişince taslağı bellekte sakla; sayfadan çıkarken uyar.
  useEffect(() => {
    return () => {
      const d = draftRef.current;
      heldDraft = d && baseline && !isSame(baseline, d) ? { draft: d, baseline } : null;
    };
  }, [baseline]);
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const errors = useMemo(() => (draft ? validate(draft) : []), [draft]);

  const sectionDirtyCount = (paths: string[][]) => (baseline && draft ? diffCount(baseline, draft, paths) : 0);

  const save = async () => {
    if (!draft || errors.length) return;
    setSaving(true);
    setSaveMsg(null);
    try {
      const toSave = cleanForSave(draft);
      await putAdminCms(accessToken, toSave);
      setBaseline(cloneCms(toSave));
      setDraft(cloneCms(toSave));
      heldDraft = null;
      setRestored(false);
      notifyRuntimeRefresh();
      setSaveMsg({ tone: "green", text: "Kaydedildi. Değişiklikler sitede yayında." });
      void loadVersions();
    } catch (e) {
      setSaveMsg({ tone: "red", text: e instanceof Error && e.message && e.message.length < 160 ? `Kaydedilemedi: ${e.message}` : "Kaydedilemedi. Bağlantıyı kontrol edip yeniden deneyin." });
    } finally {
      setSaving(false);
    }
  };

  const resetSection = (s: SectionDef) => {
    if (!draft) return;
    let next = cloneCms(draft);
    for (const p of sectionPaths(s)) {
      let cur: unknown = next;
      for (let i = 0; i < p.length - 1; i++) cur = (cur as Record<string, unknown> | undefined)?.[p[i]];
      if (cur && typeof cur === "object") delete (cur as Record<string, unknown>)[p[p.length - 1]];
    }
    setDraft(next);
  };

  const loadVersion = (v: CmsVersion) => {
    setDraft(migrateLegacy(v.content));
    setVersionsOpen(false);
    setSaveMsg({ tone: "green", text: `${fmtDate(v.createdAt)} sürümü taslağa yüklendi. Beğenirseniz Kaydet'e basın; vazgeçmek için Vazgeç.` });
  };

  const focusSection = (id: string, anchorId: string, lang?: Lang) => {
    setOpen(id);
    setAnchor(anchorId);
    setNonce((n) => n + 1);
    if (lang) setPreviewLang(lang);
  };

  if (loadErr && !draft) {
    return <ErrorBox title="Yazılar alınamadı" text={loadErr} onRetry={() => void load()} />;
  }
  if (!draft || !baseline) {
    return <SkeletonRows n={6} />;
  }

  const langs: Lang[] = mode === "both" ? ["tr", "en"] : [mode];
  const last = versions[0];
  const edit = (next: Cms) => setDraft(next);

  const editor = (
    <div className="space-y-4">
      <HelpBox
        storageKey="nb.panel.help.content"
        steps={[
          "Bir bölümü açın; yazının sitede tam nerede çıktığı kutuda yazar.",
          "Yazıyı değiştirin: sağdaki önizleme anında güncellenir, site değişmez.",
          "Beğenince alttaki Kaydet'e basın. Vazgeçerseniz Vazgeç yeter.",
        ]}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <Segmented<LangMode>
            label="Düzenlenen dil"
            value={mode}
            onChange={(m) => {
              setMode(m);
              if (m !== "both") setPreviewLang(m);
            }}
            options={[
              { id: "tr", label: "Türkçe" },
              { id: "en", label: "English" },
              { id: "both", label: "Yan yana" },
            ]}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--pv-soluk)]">
          <Clock className="h-3.5 w-3.5" aria-hidden />
          {last ? `Son kaydedilme: ${fmtDate(last.createdAt)} · ${last.userEmail}` : "Henüz kaydedilmiş bir değişiklik yok"}
          <PvBtn onClick={() => setVersionsOpen(true)} className="h-8 px-2.5 text-xs">
            <History className="h-3.5 w-3.5" aria-hidden /> Eski sürümler
          </PvBtn>
        </div>
      </div>

      {restored ? (
        <p className="rounded-xl border border-[var(--pv-sari-c)] bg-[var(--pv-sari-z)] px-4 py-2.5 text-sm text-[var(--pv-sari)]">
          Başka sekmeye geçmeden önce kaydetmediğiniz değişiklikler geri getirildi. Kaydetmezseniz sayfayı yenilediğinizde kaybolur.
        </p>
      ) : null}

      {HOME_SECTIONS.map((s, idx) => {
        const isOpen = open === s.id;
        const n = sectionDirtyCount(sectionPaths(s));
        return (
          <section key={s.id} className="rounded-2xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)]" data-section-card={s.id}>
            <button type="button" onClick={() => focusSection(isOpen ? "" : s.id, s.anchor)} aria-expanded={isOpen} className="flex w-full items-center gap-4 p-4 text-left">
              <PageSchematic active={s.schematic} />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-bold text-[var(--pv-yazi)]">
                    {idx + 1}. {s.title}
                  </span>
                  {n > 0 ? <Pill tone="amber">{n} kaydedilmemiş</Pill> : null}
                </span>
                <span className="mt-1 block text-sm text-[var(--pv-soluk)]">
                  <span className="font-semibold text-[var(--pv-yazi)]">Sitede: </span>
                  {s.where}
                </span>
              </span>
              <ChevronDown className={`h-5 w-5 shrink-0 text-[var(--pv-soluk)] transition ${isOpen ? "rotate-180" : ""}`} aria-hidden />
            </button>
            {isOpen ? (
              <div className="space-y-5 border-t border-[var(--pv-cizgi)] p-4">
                <div className={`grid gap-6 ${langs.length === 2 ? "lg:grid-cols-2" : ""}`}>
                  {langs.map((lang) => (
                    <div key={lang} className="space-y-4">
                      {langs.length === 2 ? <p className="text-xs font-bold uppercase tracking-wide text-[var(--pv-ana)]">{lang === "tr" ? "Türkçe" : "English"}</p> : null}
                      {s.fields.map((f) => (
                        <TextRow key={f.id} field={f} lang={lang} cms={draft} onSet={edit} onFocusLang={() => focusSection(s.id, s.anchor, lang)} />
                      ))}
                      {s.list ? <ListEditor section={s} lang={lang} cms={draft} onSet={edit} onFocusLang={() => focusSection(s.id, s.anchor, lang)} /> : null}
                    </div>
                  ))}
                </div>
                {s.note ? <p className="rounded-lg border border-[var(--pv-sari-c)] bg-[var(--pv-sari-z)] px-3 py-2 text-xs text-[var(--pv-sari)]">{s.note}</p> : null}
                <div className="flex flex-wrap justify-end">
                  <PvBtn onClick={() => setConfirmSection(s)} className="h-9 text-xs">
                    <Undo2 className="h-3.5 w-3.5" aria-hidden /> Bu bölümü varsayılana döndür
                  </PvBtn>
                </div>
              </div>
            ) : null}
          </section>
        );
      })}

      <section className="rounded-2xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)]">
        <button type="button" onClick={() => setOpen(open === "workspace" ? "" : "workspace")} aria-expanded={open === "workspace"} className="flex w-full items-center gap-4 p-4 text-left">
          <PageSchematic active="workspace" />
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-base font-bold text-[var(--pv-yazi)]">{HOME_SECTIONS.length + 1}. Giriş yapanların çalışma alanı</span>
              {sectionDirtyCount(WORKSPACE_PATHS) > 0 ? <Pill tone="amber">kaydedilmemiş değişiklik</Pill> : null}
            </span>
            <span className="mt-1 block text-sm text-[var(--pv-soluk)]">
              <span className="font-semibold text-[var(--pv-yazi)]">Sitede: </span>Giriş yapmış üyelerin gördüğü araç ekranı. Ana sayfada değil; bu yüzden sağdaki önizlemede görünmez.
            </span>
          </span>
          <ChevronDown className={`h-5 w-5 shrink-0 text-[var(--pv-soluk)] transition ${open === "workspace" ? "rotate-180" : ""}`} aria-hidden />
        </button>
        {open === "workspace" ? (
          <div className="border-t border-[var(--pv-cizgi)] p-4">
            <WorkspaceCard cms={draft} onSet={edit} />
          </div>
        ) : null}
      </section>

      <section className="rounded-2xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] p-4">
        <p className="text-sm font-bold text-[var(--pv-yazi)]">Bu ekrandan değişmeyenler</p>
        <p className="mt-1 text-xs text-[var(--pv-soluk)]">Bunlar otomatiktir; yanlış sayı ya da eski bilgi kalmasın diye elle yazılmaz.</p>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {AUTOMATIC_PARTS.map((a) => (
            <li key={a.title} className="rounded-xl bg-[var(--pv-yuzey2)] p-3">
              <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[var(--pv-yazi)]">
                {a.title} <Pill tone="green" dot={false}>Otomatik</Pill>
              </p>
              <p className="mt-1 text-xs text-[var(--pv-soluk)]">{a.text}</p>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-[var(--pv-soluk)]">
          Şu an sitede <strong className="text-[var(--pv-yazi)]">{toolCount}</strong> araç var (bu sayı otomatik, buradan değişmez).
        </p>
      </section>
    </div>
  );

  return (
    <div>
      <div className="mb-4 flex gap-2 xl:hidden">
        <Segmented<"edit" | "preview"> label="Görünüm" value={view} onChange={setView} options={[{ id: "edit", label: "Yazılar" }, { id: "preview", label: "Önizleme" }]} />
      </div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(380px,0.8fr)] xl:items-start">
        <div className={view === "preview" ? "hidden xl:block" : ""}>{editor}</div>
        <div className={`${view === "edit" ? "hidden xl:block" : ""} xl:sticky xl:top-4 xl:h-[calc(100vh-7rem)]`}>
          <HomePreview draft={draft} lang={previewLang} anchor={anchor} nonce={nonce} />
        </div>
      </div>

      <div className="sticky bottom-[72px] z-30 mt-6 rounded-2xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)]/95 px-4 py-3 shadow-lg backdrop-blur lg:bottom-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0 text-sm" aria-live="polite">
            {errors.length > 0 ? (
              <span className="font-semibold text-[var(--pv-kirmizi)]">{errors[0]}</span>
            ) : saveMsg ? (
              <span className={saveMsg.tone === "green" ? "font-semibold text-[var(--pv-yesil)]" : "font-semibold text-[var(--pv-kirmizi)]"}>{saveMsg.text}</span>
            ) : dirty ? (
              <span className="font-semibold text-[var(--pv-sari)]">Kaydedilmemiş değişiklikleriniz var. Kaydedene kadar sitede görünmez.</span>
            ) : (
              <span className="text-[var(--pv-soluk)]">Tüm değişiklikler kaydedildi.</span>
            )}
          </div>
          <div className="flex gap-2">
            <PvBtn disabled={!dirty || saving} onClick={() => setConfirmDiscard(true)}>
              Vazgeç
            </PvBtn>
            <PvBtn tone="primary" disabled={!dirty || saving || errors.length > 0} onClick={() => void save()}>
              <Save className="h-4 w-4" aria-hidden /> {saving ? "Kaydediliyor…" : "Kaydet"}
            </PvBtn>
          </div>
        </div>
      </div>

      <ConfirmModal
        open={confirmDiscard}
        title="Değişikliklerden vazgeçilsin mi?"
        message="Kaydetmediğiniz tüm değişiklikler silinir; yazılar en son kaydedilen haline döner."
        confirmLabel="Evet, vazgeç"
        variant="danger"
        onClose={() => setConfirmDiscard(false)}
        onConfirm={() => {
          setDraft(cloneCms(baseline));
          setSaveMsg(null);
          setRestored(false);
          setConfirmDiscard(false);
        }}
      />
      <ConfirmModal
        open={!!confirmSection}
        title={`"${confirmSection?.title ?? ""}" varsayılana dönsün mü?`}
        message="Bu bölümdeki bütün yazılar (iki dilde) sitenin kendi varsayılanına döner. Kaydet'e basana kadar sitede değişmez."
        confirmLabel="Varsayılana döndür"
        onClose={() => setConfirmSection(null)}
        onConfirm={() => {
          if (confirmSection) resetSection(confirmSection);
          setConfirmSection(null);
        }}
      />
      <SlideOver open={versionsOpen} onClose={() => setVersionsOpen(false)} title="Eski sürümler" description="Her kaydetmeden önceki hal burada durur. Seçtiğiniz sürüm yalnız taslağa yüklenir; Kaydet demeden sitede değişmez." widthClassName="max-w-lg">
        {versions.length === 0 ? (
          <p className="text-sm text-[var(--pv-soluk)]">Henüz eski sürüm yok. İlk kaydetmenizden sonra burada görünür.</p>
        ) : (
          <ul className="space-y-2">
            {versions.map((v) => {
              const d = diffCount(migrateLegacy(v.content), baseline, HOME_SECTIONS.flatMap(sectionPaths));
              return (
                <li key={v.id} className="flex items-center justify-between gap-3 rounded-xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] p-3">
                  <span className="min-w-0 text-sm">
                    <span className="block font-semibold text-[var(--pv-yazi)]">{fmtDate(v.createdAt)}</span>
                    <span className="block truncate text-xs text-[var(--pv-soluk)]">
                      {v.userEmail} · şimdikinden {d} alan farklı
                    </span>
                  </span>
                  <PvBtn onClick={() => loadVersion(v)} className="h-9 text-xs">
                    Taslağa yükle
                  </PvBtn>
                </li>
              );
            })}
          </ul>
        )}
      </SlideOver>
    </div>
  );
}
