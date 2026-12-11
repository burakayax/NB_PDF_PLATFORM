/** ALTYAZI — SRT ve VTT okuma/yazma, süre kaydırma. Saf fonksiyonlar. */
export type Cue = { start: number; end: number; text: string };

const TIME = /(?:(\d{1,3}):)?(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?/;

export function parseTime(s: string): number | null {
  const m = TIME.exec(s.trim());
  if (!m) return null;
  return Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number((m[4] ?? "0").padEnd(3, "0")) / 1000;
}

export function parseSubtitles(src: string): Cue[] {
  const lines = src.replace(/^\uFEFF/, "").replace(/\r/g, "").split("\n");
  const cues: Cue[] = [];
  for (let i = 0; i < lines.length; i++) {
    const arrow = lines[i]!.split("-->");
    if (arrow.length !== 2) continue;
    const start = parseTime(arrow[0]!);
    const end = parseTime(arrow[1]!);
    if (start == null || end == null) continue;
    const text: string[] = [];
    for (i++; i < lines.length && lines[i]!.trim() !== ""; i++) {
      // Boş satır unutulmuş dosyada bir sonraki zaman satırı metne karışmasın.
      if (lines[i]!.includes("-->")) { i--; break; }
      text.push(lines[i]!.replace(/<[^>]+>/g, "").replace(/\{\\[^}]*\}/g, ""));
    }
    while (text.length > 1 && /^\d+$/.test(text[text.length - 1]!.trim()) && lines[i]?.includes("-->")) text.pop();
    if (end > start && text.join("").trim()) cues.push({ start, end, text: text.join("\n").trim() });
  }
  return cues.sort((a, b) => a.start - b.start);
}

function stamp(t: number, sep: "," | "."): string {
  const ms = Math.max(0, Math.round(t * 1000));
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)}${sep}${p(ms % 1000, 3)}`;
}

export const toSrt = (cues: Cue[]) => cues.map((c, i) => `${i + 1}\n${stamp(c.start, ",")} --> ${stamp(c.end, ",")}\n${c.text}\n`).join("\n");
export const toVtt = (cues: Cue[]) => `WEBVTT\n\n${cues.map((c) => `${stamp(c.start, ".")} --> ${stamp(c.end, ".")}\n${c.text}\n`).join("\n")}`;
export const toPlainText = (cues: Cue[]) => cues.map((c) => c.text).join("\n") + "\n";

export function shiftCues(cues: Cue[], seconds: number): Cue[] {
  return cues
    .map((c) => ({ ...c, start: Math.max(0, c.start + seconds), end: c.end + seconds }))
    .filter((c) => c.end > c.start);
}

export const cueAt = (cues: Cue[], t: number) => cues.find((c) => t >= c.start && t < c.end) ?? null;

/** Dosya UTF-8 değilse (eski Türkçe altyazılar) Windows-1254 ile okunur. */
export function decodeSubtitleBytes(buf: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder("windows-1254").decode(buf);
  }
}
