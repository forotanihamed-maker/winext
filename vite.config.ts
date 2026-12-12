import { plannerOffline } from "./scripts/planner-offline.js";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig(({ mode }) => ({
  base: "./",
  publicDir: mode === "android-practice" ? false : "web/public",
  server: {
    // Flutter regenerates and locks these trees during builds. The web app imports only mobile source assets.
    watch: { ignored: ["**/mobile/build/**", "**/mobile/.dart_tool/**", "**/mobile/android/.gradle/**", "**/mobile/android/build/**"] },
    fs: { deny: [".env", ".env.*", "*.{crt,pem,key,p12,pfx,cer,der}", ".npmrc", ".yarnrc.yml", "**/.git/**", "**/.local/**"] },
    proxy: { "/api/": { ws: true, target: process.env.WINEXT_API_ORIGIN ?? "http://127.0.0.1:3001", rewrite: path => path.slice(4) } },
  },
  plugins: [react(), tailwindcss(), plannerOffline()],
  build: { rollupOptions: { input: mode === "android-practice" ? ["practice.html", "sports.html", "help.html", "profile.html", "progress.html"] : { practice: "practice.html", app: "index.html", poseLab: "pose-lab.html" } } },
}));
