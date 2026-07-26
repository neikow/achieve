import { defineConfig } from "vitest/config";
import path from "node:path";
import { TEST_DATABASE_URL, TEST_JWT_SECRET } from "./tests/env";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    environment: "node",
    globals: true,
    fileParallelism: false,
    globalSetup: "./tests/global-setup.ts",
    env: {
      NODE_ENV: "test",
      DATABASE_URL: TEST_DATABASE_URL,
      JWT_SECRET: TEST_JWT_SECRET,
      SMTP_HOST: "smtp.test.invalid",
      SMTP_PORT: "587",
      SMTP_USER: "test-user",
      SMTP_PASS: "test-pass",
      SMTP_FROM: "Achieve Test <no-reply@test.invalid>",
    },
    coverage: {
      provider: "v8",
      reporter: ["text", "html"],
      include: [
        "src/lib/**",
        "src/app/api/**",
        "src/proxy.ts",
        "src/app/tree/commands.ts",
        "src/app/tree/history.ts",
        "src/app/tree/dagreLayout.ts",
      ],
      exclude: ["src/generated/**"],
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 80,
        statements: 80,
      },
    },
  },
});
