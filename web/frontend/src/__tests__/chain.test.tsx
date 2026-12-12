import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { zipSync } from "fflate";
import { TOOL_IO, fileKind, toolAccepts } from "../lib/chain/toolIo";
import { expandOutputs, targetsFor } from "../lib/chain/targets";
import { FLOWS } from "../lib/chain/flows";
import { NEXT } from "../lib/chain/next";
import { addOutput, getChain, markSent, resetChain, startFlow } from "../lib/chain/store";
import { installChainCapture } from "../lib/chain/capture";
import { findToolInput, putFiles } from "../lib/chain/deliver";
import { ToolResultPanel } from "../components/common/ToolResultPanel";
import { TOOLS } from "../lib/toolCatalog";
import { WORKSPACE_TOOL_IDS } from "../lib/workspaceFeatures";
import { AI_TOOL_MODES, SPECIAL_TOOL_PANELS } from "../lib/appNavigation";
import { PHOTO_TOOL_META } from "../seo/photoTools.mjs";
import { TOOL_SLUGS } from "../seo/seoLight.mjs";
import { normalizeToolSlug } from "../lib/chain/navigate";

const ALL = [
  ...new Set(
    [
      ...TOOLS.map((t) => t.id),
      ...WORKSPACE_TOOL_IDS,
      ...PHOTO_TOOL_META.map((m: { slug: string }) => m.slug),
      ...TOOL_SLUGS,
      ...Object.keys(SPECIAL_TOOL_PANELS),
      ...Object.keys(AI_TOOL_MODES),
    ].map((s) => normalizeToolSlug(s as string)),
  ),
];
const file = (name: string) => new File(["abc"], name);

beforeEach(() => resetChain());
afterEach(() => cleanup());

describe("zincirleme: hiçbir araç eşlenmemiş kalmaz", () => {
  it("menü ve rota listesindeki her aracın girdi/çıktı kaydı vardır", () => {
    expect(ALL.filter((s) => !TOOL_IO[s])).toEqual([]);
    expect(Object.keys(TOOL_IO).filter((s) => !ALL.includes(s))).toEqual([]);
  });

  it("her aracın sıradaki işlem listesi tek tek yazılıdır ve her öneri o aracın çıktısını alabilir", () => {
    expect(Object.keys(TOOL_IO).filter((s) => TOOL_IO[s]!.out.length && !NEXT[s])).toEqual([]);
    const bad: string[] = [];
    for (const [slug, list] of Object.entries(NEXT)) {
      if (new Set(list).size !== list.length) bad.push(`${slug}: tekrar`);
      for (const to of list) {
        if (to === slug) bad.push(`${slug}: kendisi`);
        if (!TOOL_IO[slug]!.out.some((e) => e === "zip" || toolAccepts(to, `x.${e}`))) bad.push(`${slug} -> ${to}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("önerisi olmayan araçlar bilinçli olarak bellidir", () => {
    expect(Object.keys(NEXT).filter((s) => !NEXT[s]!.length).sort()).toEqual(
      ["altyazi-donusturucu", "encrypt", "exif-goruntuleyici", "pdf-to-epub", "pdf-to-excel", "pdf-to-markdown", "pdf-to-ppt", "pdf-to-text", "videodan-gif-yapma"],
    );
  });

  it("işi tekrarlatan ya da geri alan öneri yoktur", () => {
    const REVERSE = [
      ["pdf-to-word", "word-to-pdf"], ["pdf-to-excel", "excel-to-pdf"], ["pdf-to-ppt", "ppt-to-pdf"], ["pdf-to-image", "image-to-pdf"],
      ["pdf-to-udf", "udf-to-pdf"], ["pdf-to-epub", "epub-to-pdf"], ["pdf-to-markdown", "markdown-to-pdf"], ["pdf-to-text", "txt-to-pdf"],
      ["word-to-udf", "udf-to-word"], ["encrypt", "unlock-pdf"], ["videodan-gif-yapma", "gif-mp4-cevirme"],
    ];
    for (const [a, b] of REVERSE) {
      expect(NEXT[a!], `${a} -> ${b}`).not.toContain(b);
      expect(NEXT[b!], `${b} -> ${a}`).not.toContain(a);
    }
    expect(targetsFor("encrypt", [file("a.pdf")])).toEqual([]);
  });

  it("dosya alan her araca başka bir aracın önerisinden ulaşılır", () => {
    // Bu biçimleri üreten araç yoktur ya da tek üreten işin tersidir; kullanıcının kendi dosyasıyla çalışırlar.
    const onlyFromUser = ["rtf-to-pdf", "odt-to-pdf", "ppt-to-pdf", "epub-to-pdf", "markdown-to-pdf", "tiff-to-pdf", "raw-jpg-cevirme", "altyazi-donusturucu", "whatsapp-ses-mp3-cevirme", "repair-pdf", "unlock-pdf"];
    const offered = new Set(Object.values(NEXT).flat());
    const unreachable = Object.keys(TOOL_IO).filter((s) => TOOL_IO[s]!.in.length && !offered.has(s));
    expect(unreachable.filter((s) => !onlyFromUser.includes(s))).toEqual([]);
  });

  it("PDF ile fotoğraf araçları arasında iki yönde geçiş vardır", () => {
    expect(targetsFor("compress", [file("a.pdf")])).toContain("pdf-to-image");
    expect(targetsFor("pdf-to-image", [file("a.png")])).toContain("fotograf-kirpma");
    expect(targetsFor("fotograf-kirpma", [file("a.png")])).toContain("image-to-pdf");
  });

  it("birden çok dosya yalnız toplu çalışan araçlara gider", () => {
    for (const slug of targetsFor("split", [file("a.pdf"), file("b.pdf")])) expect(TOOL_IO[slug]!.multi, slug).toBe(true);
    expect(targetsFor("split", [file("a.pdf"), file("b.pdf")])).toContain("sayfa-duzeni");
  });

  it("ZIP çıktısı cihazda açılıp dosyalar tek tek taşınır", async () => {
    const zip = zipSync({ "1.png": new Uint8Array([1]), "alt/2.png": new Uint8Array([2]) });
    const out = await expandOutputs([new File([zip as Uint8Array<ArrayBuffer>], "s.zip")]);
    expect(out.map((f) => [f.name, f.type])).toEqual([["1.png", "image/png"], ["2.png", "image/png"]]);
  });

  it("hazır akışların her adımı bir öncekinin çıktısını alabilir", () => {
    expect(FLOWS.length).toBeGreaterThanOrEqual(4);
    for (const f of FLOWS) {
      f.steps.slice(1).forEach((to, i) => {
        const outs = TOOL_IO[f.steps[i]!]!.out;
        expect(outs.some((e) => toolAccepts(to, `x.${e}`)), `${f.id}: ${f.steps[i]} -> ${to}`).toBe(true);
      });
    }
  });
});

describe("zincirleme: adımlar", () => {
  it("taşınan dosyanın çıktısı yeni adım olur, ilgisiz çıktı zinciri baştan başlatır", () => {
    addOutput("compress", [file("a.pdf")]);
    markSent("watermark", [file("a.pdf")], 0);
    addOutput("watermark", [file("bb.pdf")]);
    expect(getChain().steps.map((s) => s.slug)).toEqual(["compress", "watermark"]);
    addOutput("watermark", [file("bb.pdf")]);
    expect(getChain().steps).toHaveLength(2);
    addOutput("split", [file("cccc.pdf")]);
    expect(getChain().steps.map((s) => s.slug)).toEqual(["split"]);
  });

  it("geri dönülüp aynı iş yeniden yapılınca sonuç aynı olsa da dal yazılır", () => {
    addOutput("compress", [file("a.pdf")]);
    markSent("watermark", [file("a.pdf")], 0);
    addOutput("watermark", [file("bb.pdf")]);
    markSent("watermark", [file("a.pdf")], 0);
    addOutput("watermark", [file("bb.pdf")]);
    addOutput("watermark", [file("bb.pdf")]);
    expect(getChain().steps.map((s) => s.slug)).toEqual(["compress", "watermark"]);
  });

  it("hazır akışta ilerleme tutulur", () => {
    startFlow("kimlik");
    addOutput("kimlik-karti-tek-sayfa", [file("k.pdf")]);
    expect(getChain().flow).toEqual({ id: "kimlik", index: 1 });
  });

  it("dosya aracın kendi alanına bırakılır", () => {
    document.body.innerHTML = '<input type="file" accept="image/*"><input type="file" accept=".pdf,application/pdf">';
    const f = new File(["x"], "a.pdf", { type: "application/pdf" });
    const input = findToolInput([f])!;
    expect(input.accept).toContain("pdf");
    expect(typeof putFiles).toBe("function");
    expect(fileKind(f.name)).toBe("pdf");
    document.body.innerHTML = "";
  });
});

describe("zincirleme indirme kurallarını aşmaz", () => {
  const sources = import.meta.glob(["../**/*.{ts,tsx}", "!../__tests__/**"], { query: "?raw", import: "default", eager: true }) as Record<string, string>;

  it("zincire çıktı yalnız sonuç ekranından ya da gerçek indirmeden girer", () => {
    const writers = Object.entries(sources)
      .filter(([path, code]) => /\baddOutput\(/.test(code) && !path.endsWith("chain/store.ts"))
      .map(([path]) => path.split("/").pop())
      .sort();
    expect(writers).toEqual(["ChainResult.tsx", "ToolResultPanel.tsx", "api.ts", "capture.ts"]);
  });

  it("önizleme ekranları zincire hiç dokunmaz", () => {
    const previews = Object.entries(sources).filter(([path]) => /Preview|SaasGated/.test(path));
    expect(previews.length).toBeGreaterThan(0);
    for (const [path, code] of previews) expect(code, path).not.toMatch(/lib\/chain|components\/chain|\.\/chain\//);
  });

  it("indirme düğmesi olmayan sonuç taşınmaz", () => {
    window.history.pushState({}, "", "/tools/compress");
    render(<ToolResultPanel blob={new Blob(["x"])} filename="a.pdf" language="tr" onClose={vi.fn()} hideFileActions />);
    expect(getChain().steps).toHaveLength(0);
    window.history.pushState({}, "", "/");
  });

  it("indirme olmayan bağlantı tıklaması zincire girmez, indirme girer", async () => {
    installChainCapture();
    window.history.pushState({}, "", "/tools/compress");
    vi.stubGlobal("fetch", vi.fn(async () => ({ blob: async () => new Blob(["abc"], { type: "application/pdf" }) })));
    const preview = document.createElement("a");
    preview.href = "blob:onizleme";
    preview.click();
    expect(getChain().steps).toHaveLength(0);
    const dl = document.createElement("a");
    dl.href = "blob:indirme";
    dl.download = "a.pdf";
    dl.click();
    await waitFor(() => expect(getChain().steps.map((s) => s.slug)).toEqual(["compress"]));
    vi.unstubAllGlobals();
    window.history.pushState({}, "", "/");
  });
});
