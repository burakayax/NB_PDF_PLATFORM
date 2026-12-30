import fs from "node:fs";
import type { ServerResponse } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import JavaScriptObfuscator from "javascript-obfuscator";
import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { sentryVitePlugin } from "@sentry/vite-plugin";

const MISSING_ENV_MSG =
  ".env dosyası bulunamadı. Lütfen SETUP.md dosyasını kontrol edin.";

const frontendRoot = path.dirname(fileURLToPath(import.meta.url));

/** Uretim çıktısında ek sıkıştırma (gerçek güvenlik değil; caydırıcı). */
function productionObfuscatePlugin(): Plugin {
  return {
    name: "nb-js-obfuscate",
    apply: "build",
    enforce: "post",
    renderChunk(code, chunk) {
      if (!chunk.fileName.endsWith(".js")) {
        return null;
      }
      try {
        const result = JavaScriptObfuscator.obfuscate(code, {
          compact: true,
          simplify: true,
          stringArray: true,
          stringArrayEncoding: ["base64"],
          stringArrayThreshold: 0.5,
          identifierNamesGenerator: "hexadecimal",
          renameGlobals: false,
          controlFlowFlattening: false,
          deadCodeInjection: false,
          selfDefending: false,
          debugProtection: false,
        });
        return { code: result.getObfuscatedCode(), map: null };
      } catch (err) {
        console.warn("[nb-js-obfuscate] chunk skipped:", chunk.fileName, err);
        return null;
      }
    },
  };
}

/**
 * Kök `npm run dev` pdf/api/ui süreçlerini paralel başlatır; ilk saniyelerde sağlık uçları henüz yanıt vermeyebilir.
 * Tek deneme kısa zaman aşımıyla yanlış uyarı üretir; bir süre yeniden deneyip yalnızca sürekli başarısızsa uyarı verilir.
 */
function warnIfBackendHealthUnreachable(opts: {
  pluginName: string;
  label: string;
  target: string;
  failureBanner: string;
}): Plugin {
  const base = opts.target.replace(/\/$/, "");
  const url = `${base}/api/health`;
  const initialDelayMs = 1200;
  const attemptTimeoutMs = 8000;
  const retryIntervalMs = 2000;
  const maxAttempts = 30;
  // Deneme
  return {
    name: opts.pluginName,
    configureServer(server) {
      server.httpServer?.once("listening", () => {
        let attempt = 0;

        const tryOnce = async () => {
          attempt++;
          const ac = new AbortController();
          const timer = setTimeout(() => ac.abort(), attemptTimeoutMs);
          try {
            const res = await fetch(url, { signal: ac.signal });
            clearTimeout(timer);
            if (res.ok) {
              return;
            }
            console.warn(
              `[vite] ${opts.label} beklenmiyor: ${url} → HTTP ${res.status}`,
            );
          } catch {
            clearTimeout(timer);
          }

          if (attempt >= maxAttempts) {
            console.warn(opts.failureBanner);
            return;
          }
          setTimeout(() => {
            void tryOnce();
          }, retryIntervalMs);
        };

        setTimeout(() => {
          void tryOnce();
        }, initialDelayMs);
      });
    },
  };
}

/** PDF FastAPI (:8000); yalnızca frontend çalışıyorsa veya uvicorn geç açılıyorsa uyarır. */
function warnIfPdfApiUnreachable(pdfTarget: string): Plugin {
  return warnIfBackendHealthUnreachable({
    pluginName: "nb-warn-pdf-api",
    label: "PDF API",
    target: pdfTarget,
    failureBanner:
      "\n[vite] ─────────────────────────────────────────────────────\n" +
      "[vite] PDF API'ye ulaşılamıyor (" +
      pdfTarget +
      "). Bu pencerede yalnızca Vite çalışıyor olabilir veya `[pdf]` sürecinde Python hatası vardır.\n" +
      "[vite] PDF araçları için: proje kökünde `npm run dev` veya `node scripts/run-pdf-api.mjs`; `web/.venv` ve `pip install -r web/backend/requirements.txt` kontrol edin.\n" +
      "[vite] ─────────────────────────────────────────────────────\n",
  });
}

/** Kimlik Express API (:4000); paralel başlatmada gecikmeli dinlenebilir. */
function warnIfSaasApiUnreachable(saasTarget: string): Plugin {
  return warnIfBackendHealthUnreachable({
    pluginName: "nb-warn-saas-api",
    label: "Kimlik API",
    target: saasTarget,
    failureBanner:
      "\n[vite] ─────────────────────────────────────────────────────\n" +
      "[vite] Kimlik API'ye ulaşılamıyor (" +
      saasTarget +
      ").\n" +
      "[vite] `/api/auth/google` ve diğer kimlik istekleri bu yüzden proxy hatası verir.\n" +
      "[vite] Çözüm: `web/api` içinde `npm run dev` veya proje kökünde `npm run dev` (api+ui birlikte); `[api]` çıktısına bakın.\n" +
      "[vite] ─────────────────────────────────────────────────────\n",
  });
}

function saasProxyOptions(saasProxyTarget: string) {
  const target = saasProxyTarget;
  return {
    target,
    changeOrigin: true,
    configure(proxy: {
      on: (ev: string, fn: (...args: unknown[]) => void) => void;
    }) {
      proxy.on("error", (err: unknown, _req: unknown, res: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        console.error("\n[vite] Kimlik API proxy hatası:", message);
        console.error(`[vite] Hedef: ${target}`);
        console.error(
          "[vite] Google girişi için Express API çalışmalı: `web/api` → `npm run dev` veya kökte `npm run dev`.\n",
        );
        const sr = res as ServerResponse | undefined;
        if (sr && typeof sr.writeHead === "function" && !sr.headersSent) {
          const body =
            '<!DOCTYPE html><html><head><meta charset="utf-8"><title>Kimlik API</title></head><body>' +
            "<h1>Kimlik API'ye ulaşılamıyor</h1>" +
            `<p>Vite bu isteği <code>${target}</code> adresine iletemedi (ör. bağlantı reddedildi).</p>` +
            "<p><strong>Çözüm:</strong> Terminalde proje kökünde <code>npm run dev</code> çalıştırın veya ayrı bir pencerede <code>web/api</code> klasöründe <code>npm run dev</code> (varsayılan port 4000).</p>" +
            "<p><code>VITE_SAAS_PROXY_TARGET</code> farklı bir adrese işaret ediyorsa .env ile hedefi API’nin gerçek adresiyle eşleştirin.</p>" +
            "</body></html>";
          sr.writeHead(502, { "Content-Type": "text/html; charset=utf-8" });
          sr.end(body);
        }
      });
    },
  };
}

/**
 * GELİŞTİRME: scanic-ml kendi ONNX `.mjs` dosyasını çalışma anında `import()` ile yükler.
 * Vite dev sunucusu public/ altındaki dosyayı modül olarak dönüştürmeyi reddeder
 * ("should not be imported from source code"). Bu dosyaları olduğu gibi sunarız.
 * Üretim derlemesinde sorun yok (dosya olduğu gibi kopyalanır).
 */
function servePublicWasmModules(root: string): Plugin {
  return {
    name: "serve-public-wasm-modules",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url ?? "").split("?")[0];
        if (!/^\/(scanic-ml|photo-ai\/ort|tts-tr\/ort)\/[\w.\-]+\.mjs$/.test(url)) return next();
        const file = path.join(root, "public", url);
        if (!fs.existsSync(file)) return next();
        res.setHeader("Content-Type", "text/javascript");
        res.setHeader("Cache-Control", "no-cache");
        fs.createReadStream(file).pipe(res);
      });
    },
  };
}

export default defineConfig(({ command, mode, isPreview }) => {
  // `vite preview` de command === "serve" ile çalışır; ancak preview yalnızca
  // önceden derlenmiş dist/'i servis eder ve .env'e ihtiyaç duymaz. CI'da .env
  // bulunmadığından bu kontrol preview'ı process.exit(1) ile öldürüyordu
  // (E2E'de ERR_CONNECTION_REFUSED'ın kök nedeni). Sadece gerçek dev server'a uygula.
  if (
    command === "serve" &&
    !isPreview &&
    !fs.existsSync(path.join(frontendRoot, ".env"))
  ) {
    console.error(MISSING_ENV_MSG);
    process.exit(1);
  }

  const env = loadEnv(mode, frontendRoot, "");
  const pdfProxyTarget = (
    env.VITE_PDF_PROXY_TARGET || "http://127.0.0.1:8000"
  ).replace(/\/$/, "");
  const saasProxyTarget = (
    env.VITE_SAAS_PROXY_TARGET || "http://127.0.0.1:4000"
  ).replace(/\/$/, "");
  /** Kimlik / abonelik Express API; `/api` PDF’e gitmeden önce eşleşmeli. */
  const saasProxy = saasProxyOptions(saasProxyTarget);
  const apiProxy = {
    target: pdfProxyTarget,
    changeOrigin: true,
    /** Büyük PDF indirmelerinde ve yavaş bağlantılarda proxy’nin erken kesmesini önler. */
    timeout: 900_000,
    proxyTimeout: 900_000,
  };
  const saasApiPrefixes = [
    "auth",
    "admin",
    "subscription",
    "payment",
    "fake-payment",
    "credit-checkout",
    "entitlement",
    "access",
    "contact",
    "analytics",
    "user",
    "device",
    "license",
    "errors",
    "public",
    "media",
    "billing",
    "ai",
    "team",
    // Imza istekleri (oturumlu) ve imzalayan baglantisi (herkese acik).
    "signatures",
    "sign",
    "org",
    "email",
    "payments",
    // Arac puanlama — misafire acik, kimlik API'sinde.
    "tool-rating",
    // Araç asistanı (robot) — anlayamadığı soruları yazar, öğretilmiş kuralları okur.
    "assistant",
  ];
  // "org" düz önek olursa "/api/organize-pdf" de üyelik sunucusuna gider; yalnız tam yol eşleşsin.
  const saasKey = (p: string) => (p === "org" ? "^/api/org([/?]|$)" : `/api/${p}`);

  const isProd = mode === "production";
  // Obfuscation removed: caused ~30% bundle size increase, broke source maps, provided zero real security
  // To opt-in to obfuscation set VITE_DISABLE_OBFUSCATION=false
  const disableObfuscation = env.VITE_DISABLE_OBFUSCATION !== "false";
  // Render her deploy'da RENDER_GIT_COMMIT verir; yerelde "dev" kalır.
  const sentryRelease = `nb-pdf-frontend@${process.env.RENDER_GIT_COMMIT || "dev"}`;

  return {
    envPrefix: ["VITE_", "NEXT_PUBLIC_"],
    resolve: {
      alias: {
        "@": path.resolve(frontendRoot, "src"),
      },
    },
    plugins: [
      react(),
      tailwindcss(),
      servePublicWasmModules(frontendRoot),
      ...(command === "serve"
        ? [
            warnIfPdfApiUnreachable(pdfProxyTarget),
            warnIfSaasApiUnreachable(saasProxyTarget),
          ]
        : []),
      ...(isProd && !disableObfuscation ? [productionObfuscatePlugin()] : []),
      // Sentry: kaynak haritalarını yükler, release oluşturur, "production" deploy'unu işaretler.
      // SENTRY_AUTH_TOKEN yoksa (yerel, CI testleri) hiç çalışmaz → build'i etkilemez.
      ...(isProd && process.env.SENTRY_AUTH_TOKEN
        ? [
            sentryVitePlugin({
              org: "nb-global-studio-cv",
              project: "nb-pdf-frontend",
              authToken: process.env.SENTRY_AUTH_TOKEN,
              release: {
                name: sentryRelease,
                setCommits: { auto: true, ignoreMissing: true, ignoreEmpty: true },
                deploy: { env: "production" },
              },
              // Yüklemeden sonra .map dosyaları yayından silinir (kaynak kod ifşa olmasın).
              sourcemaps: { filesToDeleteAfterUpload: ["./dist/**/*.map"] },
              // Sentry'ye ulaşılamazsa site yayını bozulmasın; sadece uyarı yaz.
              errorHandler: (err) => console.warn("[sentry] yükleme atlandı:", err.message),
              telemetry: false,
            }),
          ]
        : []),
    ],
    define: {
      // Tarayıcıdaki Sentry bu değeri "release" olarak kullanır (kaynak haritasıyla eşleşir).
      "import.meta.env.VITE_SENTRY_RELEASE": JSON.stringify(sentryRelease),
    },
    server: {
      port: 5173,
      proxy: {
        ...Object.fromEntries(
          saasApiPrefixes.map((p) => [saasKey(p), saasProxy]),
        ),
        "/api": apiProxy,
      },
    },
    preview: {
      port: 4173,
      proxy: {
        ...Object.fromEntries(
          saasApiPrefixes.map((p) => [saasKey(p), saasProxy]),
        ),
        "/api": apiProxy,
      },
    },
    build: {
      minify: "esbuild",
      // Modern temel; eski tarayıcılar için gereksiz polyfill/transform üretmez (Lighthouse "legacy JS").
      target: "es2020",
      // 'hidden': üretim için kaynak haritası üretir ama public olarak ifşa etmez (Best Practices).
      sourcemap: "hidden",
      chunkSizeWarningLimit: 900,
      cssMinify: true,
      rollupOptions: {
        output: {
          manualChunks(id) {
            // Derleyici yardımcıları (ör. defineProperty) ana pakette de kullanılır; kuralsız bırakılınca
            // 350 KB'lık pdfjs parçasının içine düşüp ana sayfaya pdfjs'i de yüklettiriyordu.
            if (/@oxc-project[+/]runtime/.test(id)) {
              return "oxc-helpers";
            }
            if (id.includes("node_modules/pdfjs-dist")) {
              return "pdfjs";
            }
            if (id.includes("node_modules/react-dom")) {
              return "react-dom";
            }
            if (id.includes("node_modules/react/")) {
              return "react";
            }
            // Ağır, yalnızca belirli görünümlerde gereken kütüphaneleri ayrı vendor chunk'larına böl:
            // başlangıç paketini küçültür ve daha iyi önbellekleme sağlar.
            if (
              id.includes("node_modules/framer-motion") ||
              id.includes("node_modules/motion")
            ) {
              return "motion";
            }
            if (id.includes("node_modules/recharts")) {
              return "recharts";
            }
            if (id.includes("node_modules/@sentry")) {
              return "sentry";
            }
            if (id.includes("node_modules/@hello-pangea")) {
              return "dnd";
            }
            // Cihaz-içi PDF motoru bağımlılıkları — ana pakette DEĞİL, ayrı chunk:
            // yalnız bir araç açılınca yüklenir (lazy tool chunk'ları paylaşır).
            if (
              id.includes("node_modules/pdf-lib") ||
              id.includes("node_modules/@pdf-lib/fontkit")
            ) {
              return "pdf-lib";
            }
            // fflate (ZIP, ~10 KB) açılışta gereken zincir çubuğunda da kullanılır. pdf-lib parçasına konunca
            // 500 KB'lık PDF motoru HER sayfanın açılışında iniyordu (mobil LCP ~11 sn ölçüldü).
            if (id.includes("node_modules/fflate")) {
              return "fflate";
            }
            if (id.includes("node_modules/tesseract.js")) {
              return "tesseract";
            }
            // HEIC çözücü (heic-to / libheif, LGPL-3.0): LGPL gereği ayrı, değiştirilebilir bir
            // dosya olarak kalır; ana pakete karışmaz ve yalnız HEIC dosyası eklenince yüklenir.
            if (id.includes("node_modules/heic-to")) {
              return "heic-decoder";
            }
          },
        },
      },
      ...(isProd
        ? {
            esbuild: {
              drop: ["console", "debugger"],
              legalComments: "none",
            },
          }
        : {}),
    },
  };
});
