import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  base: "./",
  publicDir: "web/public",
  plugins: [react(), tailwindcss()],
  build: { rollupOptions: { input: { app: "index.html", poseLab: "pose-lab.html" } } },
});
