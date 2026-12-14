/**
 * Zincir taramasının geliştirme sunucusu: asıl vite.config.ts yerelde .env ister; tarama için sahte
 * sunucu zaten tüm /api yanıtlarını verdiği için .env'siz, sade bir yapılandırma yeterlidir.
 * Kullanım: npx vite --config e2e/vite.scan.config.ts --port 5217 --strictPort
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** public/ altındaki .mjs dosyaları dev sunucuda içe aktarılabilsin (asıl yapılandırmadaki gibi). */
function servePublicWasmModules(): Plugin {
  return {
    name: "serve-public-wasm-modules",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url ?? "").split("?")[0]!;
        if (!/^\/(scanic-ml|photo-ai\/ort|tts-tr\/ort)\/[\w.-]+\.mjs$/.test(url)) return next();
        const file = path.join(root, "public", url);
        if (!fs.existsSync(file)) return next();
        res.setHeader("Content-Type", "text/javascript");
        res.setHeader("Cache-Control", "no-cache");
        fs.createReadStream(file).pipe(res);
      });
    },
  };
}

export default defineConfig({
  root,
  envPrefix: ["VITE_", "NEXT_PUBLIC_"],
  resolve: { alias: { "@": path.resolve(root, "src") } },
  plugins: [react(), tailwindcss(), servePublicWasmModules()],
  define: { "import.meta.env.VITE_SENTRY_RELEASE": JSON.stringify("scan") },
});
