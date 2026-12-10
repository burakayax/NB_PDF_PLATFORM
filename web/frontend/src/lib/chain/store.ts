/**
 * ZİNCİR DURUMU — yalnız bellekte tutulur (sunucuya ya da diske yazılmaz).
 *
 * ÖDEME KURALI: Buraya yalnız kullanıcının ZATEN indirebildiği çıktı girer — ortak sonuç ekranındaki
 * dosya ya da kullanıcının gerçekten indirdiği dosya. Önizleme (filigranlı kopya) hiçbir yoldan girmez;
 * taşıma yeni bir indirme hakkı üretmez, hedef araç kendi hak/plan kurallarını aynen uygular.
 */
import { FLOWS } from "./flows";
import { TOOL_IO } from "./toolIo";

export type ChainStep = { slug: string; files: File[]; inputs: File[]; at: number };
export type ChainState = {
  steps: ChainStep[];
  flow: { id: string; index: number } | null;
  /** Açık sonuç ekranı sayısı (varsa yüzen çubuk gizlenir). */
  panels: number;
  /** Hedefe yüklenen son dosya bildirimi. */
  notice: { count: number; name: string; at: number } | null;
  /** Araç henüz dosya adımında değil (önce bir seçim ister): taşınan dosyanın adı. */
  waiting: string | null;
};

let state: ChainState = { steps: [], flow: null, panels: 0, notice: null, waiting: null };
/** Hedef araca gönderilmiş, henüz çıktısı alınmamış aktarım. */
let sent: { slug: string; files: File[]; fromStep: number; used: boolean } | null = null;
const listeners = new Set<() => void>();

function set(patch: Partial<ChainState>): void {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export const subscribeChain = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const getChain = () => state;

const sig = (files: File[]) => files.map((f) => `${f.size}:${f.type}`).join("|");

export function addOutput(slug: string, files: File[]): void {
  if (!TOOL_IO[slug] || !files.length || files.some((f) => !f.size)) return;
  // Aynı çıktının yeniden indirilmesi / yeniden çizilmesi yeni adım değildir.
  // (Geri dönülüp aynı adım yeniden yapıldıysa sonuç aynı olsa da yeni dal yazılır.)
  const fresh = sent?.slug === slug && !sent.used;
  if (!fresh && state.steps.some((s) => s.slug === slug && sig(s.files) === sig(files))) return;
  const last = state.steps[state.steps.length - 1];
  let base: ChainStep[] = [];
  let inputs: File[] = [];
  if (sent && sent.slug === slug) {
    base = state.steps.slice(0, sent.fromStep + 1);
    inputs = sent.files;
    sent.used = true;
  } else if (last && last.slug === slug) {
    // Aynı araçta yeniden işlem: son adım güncellenir.
    base = state.steps.slice(0, -1);
    inputs = last.inputs;
  }
  let flow = state.flow;
  if (flow) {
    const f = FLOWS.find((x) => x.id === flow!.id);
    const i = f ? f.steps.indexOf(slug) : -1;
    if (i >= 0) flow = { ...flow, index: i + 1 };
  }
  set({ steps: [...base, { slug, files, inputs, at: Date.now() }], flow, notice: null });
}

export function markSent(slug: string, files: File[], fromStep: number): void {
  sent = { slug, files, fromStep, used: false };
}

export function markDelivered(count: number, name: string): void {
  set({ notice: { count, name, at: Date.now() }, waiting: null });
}

export function markWaiting(name: string | null): void {
  if (state.waiting !== name) set({ waiting: name });
}

/** Kullanıcı kendi eliyle dosya seçti: sıradaki çıktı eski zincire eklenmez. */
export function breakChain(currentSlug = ""): void {
  // Toplu araca (ör. birleştirme) taşınan dosyanın yanına yenisini eklemek zinciri koparmaz.
  if (!(sent && sent.slug === currentSlug && TOOL_IO[currentSlug]?.multi)) sent = null;
  if (state.notice) set({ notice: null });
}

export function startFlow(id: string): void {
  sent = null;
  set({ steps: [], flow: { id, index: 0 }, notice: null });
}

export function endFlow(): void {
  set({ flow: null });
}

export function resetChain(): void {
  sent = null;
  set({ steps: [], flow: null, notice: null });
}

export function trackPanel(delta: 1 | -1): void {
  set({ panels: Math.max(0, state.panels + delta) });
}
