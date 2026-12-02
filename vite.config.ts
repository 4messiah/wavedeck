import { defineConfig } from "vite";
import solid from "vite-plugin-solid";

// Tauri expects a fixed dev port and doesn't want Vite clearing its output.
export default defineConfig({
  plugins: [solid()],
  clearScreen: false,
  // Don't watch the Rust side: cargo's build output locks files and crashes the watcher.
  server: { port: 1420, strictPort: true, watch: { ignored: ["**/src-tauri/**"] } },
  envPrefix: ["VITE_", "TAURI_ENV_*"],
  build: { target: "es2022" },
});
