import { useMemo, useState } from "react";
import { WORKSPACE_TOOL_IDS } from "../../lib/workspaceFeatures";
import { featureCopy } from "../../i18n/workspace";
import { Pill, PvInput, PvSelect } from "../shell/ui";
import { getAt, getStr, getToolField, setAt, setToolField, toolsWithOverrides, unsetAt, type Cms, type ToolField } from "./cmsDraft";

const TA =
  "w-full rounded-[10px] border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] px-3 py-2 text-sm text-[var(--pv-yazi)] outline-none placeholder:text-[var(--pv-soluk)] focus:border-[var(--pv-ana)]";

/** Giriş yapanların çalışma alanı: üst şerit + araç kartı yazıları. Bu yazılar tek dilde yazılır, iki dilde de geçerlidir. */
export function WorkspaceCard({ cms, onSet }: { cms: Cms; onSet: (next: Cms) => void }) {
  const enabled = getAt(cms, ["workspace", "bannerEnabled"]) === true;
  const text = getStr(cms, ["workspace", "bannerText"]);
  const overridden = useMemo(() => toolsWithOverrides(cms), [cms]);
  const [toolId, setToolId] = useState<string>(overridden[0] ?? WORKSPACE_TOOL_IDS[0] ?? "");
  const [q, setQ] = useState("");
  const tool = toolId as Parameters<typeof featureCopy>[0];
  const fb = toolId ? featureCopy(tool, "tr") : { title: "", description: "", button: "" };
  const options = useMemo(
    () =>
      WORKSPACE_TOOL_IDS.map((id) => ({ id, name: featureCopy(id, "tr").title })).filter((o) => !q.trim() || o.name.toLocaleLowerCase("tr").includes(q.trim().toLocaleLowerCase("tr")) || o.id.includes(q.trim().toLowerCase())),
    [q],
  );
  const fields: Array<{ f: ToolField; label: string; where: string; placeholder: string; multiline?: boolean }> = [
    { f: "title", label: "Kart başlığı", where: "Araç kartının adı (giriş yapanların araç listesinde).", placeholder: fb.title },
    { f: "description", label: "Kart açıklaması", where: "Adın altındaki kısa cümle.", placeholder: fb.description, multiline: true },
    { f: "button", label: "Düğme yazısı", where: "Araç sayfasındaki ana düğme.", placeholder: fb.button },
  ];

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <p className="text-sm font-semibold text-[var(--pv-yazi)]">Üst şerit (isteğe bağlı)</p>
        <p className="text-xs text-[var(--pv-soluk)]">Giriş yapmış üyelerin araç ekranında, üst menünün hemen altında çıkan ince bilgi şeridi. Kapalıyken hiç görünmez.</p>
        <label className="flex cursor-pointer items-center gap-3 text-sm text-[var(--pv-yazi)]">
          <input type="checkbox" checked={enabled} onChange={(e) => onSet(setAt(cms, ["workspace", "bannerEnabled"], e.target.checked))} className="h-4 w-4" />
          Şeridi göster
        </label>
        <textarea
          aria-label="Şerit yazısı"
          rows={2}
          maxLength={220}
          value={text}
          onChange={(e) => onSet(setAt(cms, ["workspace", "bannerText"], e.target.value))}
          placeholder="Örn. Bu hafta sonu bakım nedeniyle kısa kesinti olabilir."
          className={TA}
        />
        <p className="text-xs text-[var(--pv-soluk)]">{text.length} / 140 önerilen</p>
        {enabled && !text.trim() ? <p className="rounded-lg border border-[var(--pv-sari-c)] bg-[var(--pv-sari-z)] px-3 py-2 text-xs text-[var(--pv-sari)]">Şerit açık ama yazı boş; boşken şerit görünmez.</p> : null}
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-semibold text-[var(--pv-yazi)]">Araç kartı yazıları</p>
          <Pill tone="gray" dot={false}>
            {overridden.length} araçta değiştirilmiş
          </Pill>
        </div>
        <p className="text-xs text-[var(--pv-soluk)]">Önce aracı seçin. Boş bıraktığınız kutuda siteninki (gri örnek) görünür. Hangi aracın açık/kapalı olduğu bu ekranda değil, Paketler ve haklar bölümünde belirlenir.</p>
        <div className="grid gap-2 sm:grid-cols-[1fr_1fr]">
          <PvInput aria-label="Araç ara" placeholder="Araç ara (örn. birleştir)" value={q} onChange={(e) => setQ(e.target.value)} />
          <PvSelect aria-label="Araç seç" value={toolId} onChange={(e) => setToolId(e.target.value)}>
            {options.map((o) => (
              <option key={o.id} value={o.id} className="bg-slate-900">
                {o.name}
                {overridden.includes(o.id) ? " ●" : ""}
              </option>
            ))}
          </PvSelect>
        </div>
        {toolId ? (
          <div className="space-y-3 rounded-xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] p-3">
            {fields.map((x) => (
              <div key={x.f} className="space-y-1">
                <label className="text-xs font-semibold text-[var(--pv-yazi)]" htmlFor={`ws-${x.f}`}>
                  {x.label}
                </label>
                <p className="text-xs text-[var(--pv-soluk)]">{x.where}</p>
                {x.multiline ? (
                  <textarea id={`ws-${x.f}`} rows={2} maxLength={260} className={TA} placeholder={x.placeholder} value={getToolField(cms, toolId, x.f)} onChange={(e) => onSet(setToolField(cms, toolId, x.f, e.target.value))} />
                ) : (
                  <PvInput id={`ws-${x.f}`} maxLength={60} placeholder={x.placeholder} value={getToolField(cms, toolId, x.f)} onChange={(e) => onSet(setToolField(cms, toolId, x.f, e.target.value))} />
                )}
              </div>
            ))}
            {overridden.includes(toolId) ? (
              <button type="button" onClick={() => onSet(unsetAt(cms, ["workspace", "TOOLS", toolId]))} className="text-xs font-semibold text-[var(--pv-soluk)] hover:text-[var(--pv-yazi)]">
                Bu aracı varsayılana döndür
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
