import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  base: process.env.GITHUB_PAGES === "true" ? "/erzhan/" : "/",
  test: {
    environment: "jsdom",
    setupFiles: ["./src/tests/setup.ts"],
    css: true
  }
});
