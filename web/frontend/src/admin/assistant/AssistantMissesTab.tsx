import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { ArrowRight, Bot, Check, Loader2, MessageSquareText, Pencil, Plus, RefreshCw } from "lucide-react";

import { saasFetch } from "../../api/saasHttp";
import { describeTarget, SITE_PAGES } from "../../lib/linkTargets";
import { TOOLS } from "../../lib/toolCatalog";
import { TargetPicker } from "../mosaic/TargetPicker";

/**
 * Robot soruları — robotun anlayamadığı cümleler ve "bu soru şu cevabı versin, şuraya götürsün" kuralları.
 *
 * AKIŞ: Ziyaretçi robota bir şey yazar, robot anlayamaz → cümle buraya düşer (en çok sorulan üstte).
 * Burada (1) robotun söyleyeceği cevap yazılır, (2) düğmenin gideceği yer seçilir (araç ya da site sayfası: üye ol, giriş, fiyatlar…),
 * "Robota öğret" denir. O andan itibaren robot o cümleyi (ve benzerlerini) o cevapla yanıtlar ve düğmeyle oraya götürür.
 * Robotun hiç duymadığı bir soru için "Yeni kural ekle" ile baştan da yazılabilir.
 * Kimse tanınmaz: yalnız isimsiz cümle ve kaç kez sorulduğu tutulur.
 */

type Row = { id: string; text: string; count: number; phrase: string; toolIds: string[]; answer: string; target: string; lastAt: string };
type Payload = { open: Row[]; mapped: Row[]; ignoredCount: number };

const toolName = (id: string) => TOOLS.find((t) => t.id === id)?.tr.name ?? id;

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("tr-TR", { day: "numeric", month: "short" });
}

/** Kaydın tek bir "gideceği yer" değerine çevrilmiş hâli (araç ya da sayfa). */
function destinationOf(row: Pick<Row, "toolIds" | "target">): string {
  if (row.target) return row.target;
  return row.toolIds[0] ? `tool:${row.toolIds[0]}` : "";
}

const INPUT =
  "mt-1 w-full rounded-lg border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey2)] px-2.5 py-2 text-[13px] text-[var(--pv-yazi)] placeholder:text-[var(--pv-soluk)] focus:border-[var(--pv-ana)] focus:outline-none";

/** Robotun ziyaretçiye göstereceği cevabın küçük önizlemesi. */
function RobotPreview({ answer, destination }: { answer: string; destination: string }) {
  const isTool = destination.startsWith("tool:");
  const page = SITE_PAGES.find((p) => `page:${p.key}` === destination);
  const buttonLabel = isTool
    ? `${toolName(destination.slice(5))} · Araca git`
    : page
      ? `${page.tr} sayfasına git`
      : destination
        ? "Sayfayı aç"
        : "";
  return (
    <div className="rounded-xl border border-[var(--pv-cizgi)] bg-slate-950/60 p-3" aria-label="Ziyaretçinin göreceği cevap">
      <p className="mb-2 flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[var(--pv-soluk)]">
        <Bot className="h-3 w-3" aria-hidden /> Ziyaretçi robotta bunu görecek
      </p>
      <p className="w-fit max-w-full whitespace-pre-line break-words rounded-2xl rounded-tl-sm bg-white/[0.07] px-3 py-2 text-[13px] leading-snug text-slate-100">
        {answer.trim() || "Memnuniyetle! İşte aradığınız:"}
      </p>
      {buttonLabel ? (
        <span className="mt-2 inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/[0.05] px-3 py-2 text-[12.5px] font-bold text-cyan-300">
          {buttonLabel} <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </span>
      ) : (
        <p className="mt-2 text-[11.5px] text-[var(--pv-sari)]">Düğme yok: “Gideceği yer” seçerseniz cevabın altında düğme çıkar.</p>
      )}
    </div>
  );
}

type RuleDraft = { phrase: string; answer: string; destination: string };

/** Hem bekleyen soru, hem yeni kural, hem düzenleme için ortak form. */
function RuleForm({
  draft,
  onDraft,
  busy,
  err,
  submitLabel,
  onSubmit,
  onCancel,
  extra,
}: {
  draft: RuleDraft;
  onDraft: (d: RuleDraft) => void;
  busy: boolean;
  err: string | null;
  submitLabel: string;
  onSubmit: () => void;
  onCancel?: () => void;
  extra?: ReactNode;
}) {
  const set = (patch: Partial<RuleDraft>) => onDraft({ ...draft, ...patch });
  const ready = draft.phrase.trim().length >= 3 && (draft.destination !== "" || draft.answer.trim() !== "");
  return (
    <div className="space-y-3">
      <label className="block text-[12px] font-semibold text-[var(--pv-yazi)]">
        1. Robot hangi sözleri duyunca devreye girsin?
        <span className="mt-0.5 block text-[11px] font-normal text-[var(--pv-soluk)]">
          Kısa yazın (ör. “hesap nasıl açarım”); benzer cümleler de yakalanır. Kişisel bilgi yazmayın.
        </span>
        <input
          value={draft.phrase}
          onChange={(e) => set({ phrase: e.target.value })}
          maxLength={160}
          placeholder="Örn. hesap nasıl açarım"
          className={INPUT}
        />
      </label>
      <label className="block text-[12px] font-semibold text-[var(--pv-yazi)]">
        2. Robot ne cevap versin?
        <span className="mt-0.5 block text-[11px] font-normal text-[var(--pv-soluk)]">Boş bırakırsanız robot “Memnuniyetle! İşte aradığınız:” der.</span>
        <textarea
          value={draft.answer}
          onChange={(e) => set({ answer: e.target.value })}
          maxLength={400}
          rows={3}
          placeholder="Örn. Üye olmak ücretsiz ve 30 saniye sürer; e-postanız ya da Google hesabınızla kayıt olabilirsiniz."
          className={INPUT}
        />
        <span className="mt-0.5 block text-right text-[10.5px] font-normal text-[var(--pv-soluk)]">{draft.answer.length}/400</span>
      </label>
      <div className="text-[12px] font-semibold text-[var(--pv-yazi)]">
        3. Cevabın altındaki düğme nereye götürsün?
        <span className="mt-0.5 block text-[11px] font-normal text-[var(--pv-soluk)]">Bir araç ya da üye ol / giriş / fiyatlar gibi bir site sayfası seçin.</span>
        <div className="mt-1">
          <TargetPicker value={draft.destination} onChange={(v) => set({ destination: v })} allowExternal={false} placeholder="Araç ya da sayfa seçin" />
        </div>
      </div>
      <RobotPreview answer={draft.answer} destination={draft.destination} />
      {extra}
      {err ? <p className="text-[12px] text-[var(--pv-kirmizi)]">{err}</p> : null}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={!ready || busy}
          onClick={onSubmit}
          className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-cyan-600 to-blue-600 px-3.5 py-2 text-[12.5px] font-semibold text-white disabled:opacity-40"
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Check className="h-3.5 w-3.5" aria-hidden />}
          {submitLabel}
        </button>
        {onCancel ? (
          <button type="button" onClick={onCancel} className="rounded-lg border border-[var(--pv-cizgi)] px-3 py-2 text-[12.5px] font-semibold text-[var(--pv-soluk)] hover:text-[var(--pv-yazi)]">
            Vazgeç
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** Sunucuya gidecek gövde: seçilen yer araçsa araç listesine, sayfaysa hedefe yazılır. */
function bodyOf(d: RuleDraft) {
  const tool = d.destination.startsWith("tool:") ? d.destination.slice(5) : "";
  return {
    phrase: d.phrase.trim(),
    answer: d.answer.trim(),
    toolIds: tool ? [tool] : [],
    target: tool || !d.destination ? "" : d.destination,
  };
}

function useCall(accessToken: string, onChanged: () => void) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const call = async (path: string, init: RequestInit) => {
    setBusy(true);
    setErr(null);
    try {
      const res = await saasFetch(`/api/admin/assistant${path}`, {
        ...init,
        headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
      });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.message ?? "İşlem yapılamadı.");
      onChanged();
      return true;
    } catch (e) {
      setErr(e instanceof Error ? e.message : "İşlem yapılamadı.");
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, err, call };
}

function OpenRow({ row, accessToken, onChanged }: { row: Row; accessToken: string; onChanged: () => void }) {
  const [draft, setDraft] = useState<RuleDraft>({ phrase: row.text, answer: "", destination: "" });
  const { busy, err, call } = useCall(accessToken, onChanged);

  return (
    <li className="rounded-xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] p-3">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 break-words text-[14px] font-semibold text-[var(--pv-yazi)]">“{row.text}”</p>
        <span className="shrink-0 rounded-full bg-[var(--pv-ana-z)] px-2 py-0.5 text-[11px] font-bold text-[var(--pv-ana)]">
          {row.count} kez · {formatDate(row.lastAt)}
        </span>
      </div>
      <div className="mt-3">
        <RuleForm
          draft={draft}
          onDraft={setDraft}
          busy={busy}
          err={err}
          submitLabel="Robota öğret"
          onSubmit={() => void call(`/${encodeURIComponent(row.id)}/map`, { method: "POST", body: JSON.stringify(bodyOf(draft)) })}
          extra={
            <button
              type="button"
              disabled={busy}
              onClick={() => void call(`/${encodeURIComponent(row.id)}/ignore`, { method: "POST" })}
              className="rounded-lg border border-[var(--pv-cizgi)] px-3 py-1.5 text-[12px] font-semibold text-[var(--pv-soluk)] hover:text-[var(--pv-yazi)] disabled:opacity-40"
              title="Anlamsız ya da alakasız bir soru; listeden kalkar."
            >
              Bu soruyu yok say
            </button>
          }
        />
      </div>
    </li>
  );
}

function NewRuleCard({ accessToken, onChanged }: { accessToken: string; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<RuleDraft>({ phrase: "", answer: "", destination: "" });
  const [done, setDone] = useState(false);
  const { busy, err, call } = useCall(accessToken, onChanged);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          setDone(false);
        }}
        className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--pv-ana)] bg-[var(--pv-ana-z)] px-4 py-2.5 text-[13px] font-semibold text-[var(--pv-ana)] hover:brightness-110"
      >
        <Plus className="h-4 w-4" aria-hidden /> Yeni kural ekle (soruyu ben yazarım)
        {done ? <span className="ml-1 text-[var(--pv-yesil)]">· Eklendi</span> : null}
      </button>
    );
  }
  return (
    <section className="rounded-2xl border border-[var(--pv-ana)] bg-[var(--pv-yuzey)] p-4">
      <h3 className="mb-3 flex items-center gap-2 text-[14px] font-bold text-[var(--pv-yazi)]">
        <MessageSquareText className="h-4 w-4 text-[var(--pv-ana)]" aria-hidden /> Yeni robot kuralı
      </h3>
      <RuleForm
        draft={draft}
        onDraft={setDraft}
        busy={busy}
        err={err}
        submitLabel="Kuralı kaydet"
        onCancel={() => setOpen(false)}
        onSubmit={() =>
          void call("", { method: "POST", body: JSON.stringify(bodyOf(draft)) }).then((ok) => {
            if (ok) {
              setDraft({ phrase: "", answer: "", destination: "" });
              setOpen(false);
              setDone(true);
            }
          })
        }
      />
    </section>
  );
}

function MappedRow({ row, accessToken, onChanged, onUndo }: { row: Row; accessToken: string; onChanged: () => void; onUndo: () => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<RuleDraft>({ phrase: row.phrase || row.text, answer: row.answer, destination: destinationOf(row) });
  const { busy, err, call } = useCall(accessToken, () => {
    setEditing(false);
    onChanged();
  });
  const dest = destinationOf(row);
  const extraTools = row.toolIds.slice(1).map(toolName);

  if (editing) {
    return (
      <li className="px-3 py-3">
        <RuleForm
          draft={draft}
          onDraft={setDraft}
          busy={busy}
          err={err}
          submitLabel="Değişikliği kaydet"
          onCancel={() => setEditing(false)}
          onSubmit={() => void call(`/${encodeURIComponent(row.id)}/map`, { method: "POST", body: JSON.stringify(bodyOf(draft)) })}
        />
      </li>
    );
  }
  return (
    <li className="flex flex-wrap items-start justify-between gap-2 px-3 py-2.5 text-[13px]">
      <div className="min-w-0 flex-1">
        <p className="break-words font-semibold text-[var(--pv-yazi)]">“{row.phrase || row.text}”</p>
        {row.answer ? <p className="mt-0.5 break-words text-[12px] text-[var(--pv-soluk)]">Cevap: {row.answer}</p> : null}
        <p className="mt-0.5 text-[12px] text-[var(--pv-ana)]">
          → {dest ? (dest.startsWith("tool:") ? toolName(dest.slice(5)) : describeTarget(dest)) : "Yalnız cevap (düğme yok)"}
          {extraTools.length ? <span className="text-[var(--pv-soluk)]"> + {extraTools.join(", ")}</span> : null}
        </p>
      </div>
      <div className="flex shrink-0 gap-1.5">
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="inline-flex items-center gap-1 rounded-lg border border-[var(--pv-cizgi)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pv-soluk)] hover:text-[var(--pv-yazi)]"
        >
          <Pencil className="h-3 w-3" aria-hidden /> Düzenle
        </button>
        <button
          type="button"
          onClick={onUndo}
          className="rounded-lg border border-[var(--pv-cizgi)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pv-soluk)] hover:text-[var(--pv-yazi)]"
        >
          Geri al
        </button>
      </div>
    </li>
  );
}

export function AssistantMissesTab({ accessToken }: { accessToken: string }) {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await saasFetch("/api/admin/assistant", { headers: { authorization: `Bearer ${accessToken}` } });
      if (!res.ok) throw new Error("Liste okunamadı.");
      setData((await res.json()) as Payload);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Liste okunamadı.");
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const undo = async (id: string) => {
    await saasFetch(`/api/admin/assistant/${encodeURIComponent(id)}/reopen`, {
      method: "POST",
      headers: { authorization: `Bearer ${accessToken}` },
    });
    void load();
  };

  const totalAsked = useMemo(() => data?.open.reduce((n, r) => n + r.count, 0) ?? 0, [data]);

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-[18px] font-bold text-[var(--pv-yazi)]">
            <Bot className="h-5 w-5 text-[var(--pv-ana)]" aria-hidden /> Robot soruları
          </h2>
          <p className="mt-1 max-w-2xl text-[13px] text-[var(--pv-soluk)]">
            Sitedeki araç robotuna ziyaretçilerin yazdığı, robotun anlayamadığı sorular burada birikir. Siz cevabı yazarsınız, düğmenin gideceği yeri seçersiniz; robot
            o soruyu (ve benzerlerini) öyle yanıtlar. Kimse tanınmaz; yalnız isimsiz cümle saklanır, karar verilmeyenler 90 gün sonra silinir.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pv-cizgi)] px-3 py-1.5 text-[12px] font-semibold text-[var(--pv-yazi)]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden /> Yenile
        </button>
      </header>

      <ol className="grid gap-2 text-[12.5px] text-[var(--pv-yazi)] sm:grid-cols-3" aria-label="Nasıl kullanılır">
        {[
          ["1", "Soruyu seçin", "Aşağıdaki listeden bir soru seçin ya da “Yeni kural ekle” ile kendi sorunuzu yazın."],
          ["2", "Cevabı yazın, yeri seçin", "Robotun diyeceği cümleyi yazın; düğmenin götüreceği araç ya da sayfayı (üye ol, giriş, fiyatlar…) seçin."],
          ["3", "“Robota öğret” deyin", "Kaydedince robot hemen öğrenir. Sitede robota aynı soruyu yazıp sınayabilirsiniz."],
        ].map(([n, t, d]) => (
          <li key={n} className="rounded-xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)] p-3">
            <p className="flex items-center gap-2 font-bold">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--pv-ana-z)] text-[11px] text-[var(--pv-ana)]">{n}</span>
              {t}
            </p>
            <p className="mt-1 text-[11.5px] leading-snug text-[var(--pv-soluk)]">{d}</p>
          </li>
        ))}
      </ol>

      <NewRuleCard accessToken={accessToken} onChanged={() => void load()} />

      {error ? <p className="text-[13px] text-[var(--pv-kirmizi)]">{error}</p> : null}
      {!data && loading ? <Loader2 className="h-5 w-5 animate-spin text-[var(--pv-soluk)]" aria-hidden /> : null}

      {data ? (
        <>
          <section>
            <h3 className="mb-2 text-[14px] font-bold text-[var(--pv-yazi)]">
              Karar bekleyen sorular <span className="font-normal text-[var(--pv-soluk)]">({data.open.length} cümle, toplam {totalAsked} soru)</span>
            </h3>
            {data.open.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[var(--pv-cizgi)] p-4 text-[13px] text-[var(--pv-soluk)]">
                Şu an bekleyen soru yok; robot gelen her cümleyi anlıyor. Yine de “Yeni kural ekle” ile kendi sorularınızı öğretebilirsiniz.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {data.open.map((row) => (
                  <OpenRow key={row.id} row={row} accessToken={accessToken} onChanged={() => void load()} />
                ))}
              </ul>
            )}
            {data.ignoredCount > 0 ? (
              <p className="mt-2 text-[11px] text-[var(--pv-soluk)]">{data.ignoredCount} soru “yok say” ile gizlendi; 90 gün sonra silinir.</p>
            ) : null}
          </section>

          <section>
            <h3 className="mb-2 text-[14px] font-bold text-[var(--pv-yazi)]">
              Robota öğretilenler <span className="font-normal text-[var(--pv-soluk)]">({data.mapped.length})</span>
            </h3>
            {data.mapped.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[var(--pv-cizgi)] p-4 text-[13px] text-[var(--pv-soluk)]">
                Henüz öğretilmiş bir kural yok. Öğrettiklerinizi burada görür, düzenler ya da geri alırsınız.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--pv-cizgi)] rounded-xl border border-[var(--pv-cizgi)] bg-[var(--pv-yuzey)]">
                {data.mapped.map((row) => (
                  <MappedRow key={row.id} row={row} accessToken={accessToken} onChanged={() => void load()} onUndo={() => void undo(row.id)} />
                ))}
              </ul>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
