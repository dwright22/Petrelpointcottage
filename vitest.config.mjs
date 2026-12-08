import { defineConfig } from 'vitest/config';

// Unit tests only. Browser tests live in tests/e2e and run under Playwright.
export default defineConfig({
  test: {
    include: ['scripts/**/*.test.mjs', 'src/**/*.test.{ts,tsx}'],
    environment: 'node',
  },
});
