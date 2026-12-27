import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Browsers keep saved work per address, port included. Always using the same port
// means a BOM never seems to disappear because the app started on another one.
const address = { port: 5173, strictPort: true };

export default defineConfig({
  server: address,
  preview: address,
  // GitHub Pages serves a project site from /<repo name>/. Set BASE_PATH=/ for a
  // custom domain.
  base: process.env.BASE_PATH ?? "/binwick/",
  plugins: [react()],
  // Pre-bundling would break wa-sqlite's path to its .wasm file.
  optimizeDeps: { exclude: ["wa-sqlite"] },
});
