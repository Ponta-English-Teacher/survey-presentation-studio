import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // Lets tests render the slide components to HTML.
  esbuild: { jsx: "automatic" },
  // Same "@/…" path alias as tsconfig.json, so tests can import app routes.
  resolve: { alias: { "@": fileURLToPath(new URL("./", import.meta.url)) } },
});
