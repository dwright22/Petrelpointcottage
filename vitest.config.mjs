import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Unit tests only. Browser tests live in tests/e2e and run under Playwright.
export default defineConfig({
  // The same "@/" shorthand for src/ that tsconfig.json gives the build.
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: {
    include: ['scripts/**/*.test.mjs', 'src/**/*.test.{ts,tsx}'],
    environment: 'node',
    // next.config.ts sets trailingSlash. Next reads it from this variable, which its own build fills in.
    env: { __NEXT_TRAILING_SLASH: 'true' },
  },
});
