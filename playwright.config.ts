import { defineConfig } from '@playwright/test';

// E2E_BASE_URL runs the suite against an already running server, e.g. the built site under the
// production headers: npm run build && node scripts/deploy/serve-dist.mjs 5188
const base = process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 120_000,
  retries: 0,
  reporter: 'list',
  use: { baseURL: base ?? 'http://127.0.0.1:5173', viewport: { width: 1280, height: 800 }, trace: 'off', launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined } },
  webServer: base ? undefined : { command: 'npm run dev', url: 'http://127.0.0.1:5173', reuseExistingServer: true, timeout: 60_000 },
});
