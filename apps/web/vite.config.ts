import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      workbox: {
        clientsClaim: true,
        skipWaiting: true,
        // config.js est la configuration de déploiement (adresse API) : toujours
        // lu depuis le réseau pour qu'une modification s'applique sans vider le cache PWA.
        globIgnores: ["**/config.js"],
      },
      manifest: {
        name: "FideliSalon - Carte de fidélité",
        short_name: "FideliSalon",
        description: "Carte de fidélité digitale pour salons de coiffure et beauté à Libreville",
        theme_color: "#102A43",
        background_color: "#FFFFFF",
        display: "standalone",
        start_url: "/",
        icons: [
          {
            src: "/pwa-192x192.png",
            sizes: "192x192",
            type: "image/png",
          },
          {
            src: "/pwa-512x512.png",
            sizes: "512x512",
            type: "image/png",
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    outDir: "dist",
  },
});
