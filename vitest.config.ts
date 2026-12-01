import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "statyx/react": resolve(__dirname, "src/react/index.ts"),
      statyx: resolve(__dirname, "src/index.ts"),
    },
  },
  test: {
    environment: "jsdom",
    include: ["tests/**/*.test.{ts,tsx}"],
    typecheck: {
      enabled: true,
      include: ["type-tests/**/*.test-d.{ts,tsx}"],
    },
  },
});
