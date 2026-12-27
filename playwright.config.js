import { defineConfig } from "@playwright/test";

const url = "http://localhost:4180/binwick/";

export default defineConfig({
  testDir: "tests/browser",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  timeout: 20000,
  expect: { timeout: 3000 },
  use: {
    baseURL: url,
    viewport: { width: 1440, height: 950 },
    // Uses the Edge already on Windows. CI installs Chromium instead.
    channel: process.env.CI ? undefined : "msedge",
  },
  webServer: {
    command: "npm run build && npx vite preview --port 4180 --strictPort",
    env: { BASE_PATH: "/binwick/" },
    url,
    reuseExistingServer: false,
  },
});
