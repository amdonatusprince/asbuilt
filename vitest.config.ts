import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const path = (file: string) => fileURLToPath(new URL(file, import.meta.url));

export default defineConfig({
  resolve: { alias: { "server-only": path("./tests/empty.ts"), "@": path(".") } },
  test: {
    include: ["tests/**/*.test.ts"],
    // Each file gets its own new database, so tests never touch the app's.
    setupFiles: ["./tests/setup.ts"],
    env: {
      SESSION_SECRET: "test-only-secret-test-only-secret-000",
    },
  },
});
