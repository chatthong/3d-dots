import { defineConfig } from "vite"
import { fileURLToPath } from "node:url"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  // the app is built with React, Tailwind and shadcn
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)).replace(/\/$/, "") } },
  server: { port: 2200, strictPort: true },
  preview: { port: 2201, strictPort: true },
  build: { outDir: "../dist-playground", emptyOutDir: true },
})
