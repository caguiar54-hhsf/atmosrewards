import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["icon.svg", "icon-180.png"],
      // The PDF reader is big and rarely needed, so it only downloads when a PDF receipt is opened.
      workbox: { globIgnores: ["**/pdf*"], globPatterns: ["**/*.{js,css,html}", "**/*-latin-wght-normal-*.woff2", "**/{unbounded,funnel-sans}-latin-ext-wght-normal-*.woff2", "**/{stars,clouds}-*.svg"] },
      manifest: {
        name: "Kōlea",
        short_name: "Kōlea",
        description: "Points, status and trips in one place. Not affiliated with any airline.",
        start_url: "/",
        display: "standalone",
        background_color: "#0a1830",
        theme_color: "#0a1830",
        icons: [
          { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
    }),
  ],
});
