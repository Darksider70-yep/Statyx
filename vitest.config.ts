import { resolve } from "node:path";
import { defineConfig } from "vitest/config";
import { LIB_NAME } from "./src/config.js";

export default defineConfig({
  resolve: {
    alias: {
      [`${LIB_NAME}/react`]: resolve(__dirname, "src/react/index.ts"),
      [LIB_NAME]: resolve(__dirname, "src/index.ts"),
    },
  },
  test: {
    environment: "jsdom",
    include: ["tests/**/*.test.{ts,tsx}"],
    typecheck: {
      enabled: false,
      include: ["type-tests/**/*.test-d.{ts,tsx}"],
    },
  },
});
