import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { viteSingleFile } from "vite-plugin-singlefile";

export default defineConfig(({ mode }) => {
  // npm run build:standalone -> um único index.html que abre com duplo clique (file://), sem service worker.
  if (mode === "standalone") {
    return {
      base: "./",
      plugins: [viteSingleFile()],
      build: { outDir: "dist-standalone" },
    };
  }

  // npm run build -> PWA instalável que funciona offline depois da 1.ª visita.
  return {
    base: "./",
    server: {
      proxy: {
        "/api": "http://127.0.0.1:3001",
      },
    },
    plugins: [
      VitePWA({
        registerType: "autoUpdate",
        injectRegister: "auto",
        includeAssets: ["favicon.svg"],
        manifest: {
          name: "SmartPantry",
          short_name: "SmartPantry",
          description: "Gestão da despensa, perfis e validades — funciona offline.",
          lang: "pt-PT",
          start_url: "./",
          scope: "./",
          display: "standalone",
          background_color: "#ffffff",
          theme_color: "#006d2b",
          icons: [
            { src: "favicon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
          ],
        },
        workbox: {
          globPatterns: ["**/*.{js,css,html,svg,png,ico,webmanifest}"],
          navigateFallback: "index.html",
          // As APIs externas (Open Food Facts, TheMealDB) ficam fora da cache:
          // sem rede, a app usa as alternativas que já tem (introdução manual / receitas locais).
        },
      }),
    ],
  };
});
