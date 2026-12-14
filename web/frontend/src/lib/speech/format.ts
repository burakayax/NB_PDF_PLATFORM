/** Konuşma tanıma çıktısını okunur biçimlere çevirir (düz yazı, SRT, VTT). Ağır kütüphane içermez. */
export type Segment = { start: number; end: number; text: string };

const pad = (n: number, w = 2) => String(Math.floor(n)).padStart(w, "0");

/** 00:00:07,250 (SRT) / 00:00:07.250 (VTT) */
export function stamp(sec: number, sep: "," | "."): string {
  const ms = Math.max(0, Math.round(sec * 1000));
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  return `${pad(h)}:${pad(m)}:${pad(s)}${sep}${pad(ms % 1000, 3)}`;
}

/** Ekranda gösterilen kısa zaman: 1:07 ya da 1:02:07 */
export function shortStamp(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}

/** Çok uzun satırları, süreyi kelime sayısına göre paylaştırarak okunur altyazı parçalarına böler. */
export function toCues(segs: Segment[], maxChars = 84): Segment[] {
  const out: Segment[] = [];
  for (const s of segs) {
    const text = s.text.replace(/\s+/g, " ").trim();
    if (!text) continue;
    if (text.length <= maxChars) {
      out.push({ ...s, text });
      continue;
    }
    const words = text.split(" ");
    const groups: string[] = [];
    let cur = "";
    for (const w of words) {
      if (cur && (cur + " " + w).length > maxChars) {
        groups.push(cur);
        cur = w;
      } else cur = cur ? `${cur} ${w}` : w;
    }
    if (cur) groups.push(cur);
    const total = groups.reduce((n, g) => n + g.length, 0) || 1;
    let t = s.start;
    for (const g of groups) {
      const d = ((s.end - s.start) * g.length) / total;
      out.push({ start: t, end: t + d, text: g });
      t += d;
    }
  }
  return out;
}

export function toSrt(segs: Segment[]): string {
  return toCues(segs)
    .map((c, i) => `${i + 1}\n${stamp(c.start, ",")} --> ${stamp(c.end, ",")}\n${c.text}\n`)
    .join("\n");
}

export function toVtt(segs: Segment[]): string {
  return `WEBVTT\n\n${toCues(segs)
    .map((c) => `${stamp(c.start, ".")} --> ${stamp(c.end, ".")}\n${c.text}\n`)
    .join("\n")}`;
}

/** Düz metin: konuşma arasında uzun boşluk olunca yeni paragraf. `withTimes`: her satırın başına [0:07]. */
export function toPlainText(segs: Segment[], withTimes = false): string {
  if (withTimes) return segs.map((s) => `[${shortStamp(s.start)}] ${s.text}`).join("\n");
  const paras: string[] = [];
  let cur = "";
  let lastEnd = 0;
  for (const s of segs) {
    if (cur && s.start - lastEnd >= 2.5) {
      paras.push(cur);
      cur = "";
    }
    cur = cur ? `${cur} ${s.text}` : s.text;
    lastEnd = s.end;
  }
  if (cur) paras.push(cur);
  return paras.join("\n\n");
}
