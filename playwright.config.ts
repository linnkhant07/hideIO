import { defineConfig } from "@playwright/test";

const PORT = 5199;
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 120_000,
  reporter: "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    headless: true,
    viewport: { width: 1280, height: 720 },
    launchOptions: { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] },
  },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
  webServer: { command: `npx vite --port ${PORT} --strictPort --bypass-lock`, url: `http://localhost:${PORT}`, reuseExistingServer: true, timeout: 60_000 },
});
