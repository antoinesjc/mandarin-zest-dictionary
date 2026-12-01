// @ts-check
import { defineConfig } from "astro/config";
import tailwindcss from "@tailwindcss/vite";

// Static site: every page is built as plain HTML (fast, fully indexable). Cloudflare Pages serves the folder.
export default defineConfig({
  site: "https://dictionary.mandarinzest.com",
  trailingSlash: "always",
  build: { format: "directory", concurrency: 4 },
  compressHTML: true,
  vite: { plugins: [tailwindcss()] },
});
