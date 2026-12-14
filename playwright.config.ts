import { defineConfig } from '@playwright/test';

// Browser tests run against the built site (npm run build first), served by
// scripts/serve.mjs so the real out/_headers file is applied to every response.
const PORT = 4310;

// Set LIVE_BASE_URL to run a spec against a deployed copy instead, for example
//   LIVE_BASE_URL=https://example.workers.dev npx playwright test csp.spec.ts
// No local server is started then. Specs that read files still read ./out, so
// build the same commit first. Left unset, nothing here changes.
const LIVE = process.env.LIVE_BASE_URL?.trim().replace(/\/+$/, '') || undefined;
if (LIVE !== undefined && !/^https?:\/\/[^/\s]+$/.test(LIVE)) {
  throw new Error(`LIVE_BASE_URL must be an origin such as https://example.com, with no path: ${LIVE}`);
}

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: true,
  reporter: [['list']],
  use: {
    baseURL: LIVE ?? `http://127.0.0.1:${PORT}`,
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 900 } } },
    {
      name: 'mobile',
      use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 },
    },
  ],
  webServer: LIVE
    ? undefined
    : {
        command: `node scripts/serve.mjs out ${PORT}`,
        url: `http://127.0.0.1:${PORT}/`,
        reuseExistingServer: false,
        timeout: 30_000,
      },
});
