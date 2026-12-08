import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

// The go/no-go for the whole build: the exported site must run under the
// strict policy with nothing inline allowed except scripts listed by hash.

const KB = 1024;
const OUT = join(process.cwd(), 'out');

// One page per root layout, one more for in-app navigation, and an address with no page.
const PAGES = [
  { path: '/', status: 200, bodyClass: 'pp pp-overlay', heading: 'Petrel Point Cottages' },
  { path: '/stay/', status: 200, bodyClass: 'pp', heading: 'Stay' },
  { path: '/rates/', status: 200, bodyClass: 'pp', heading: 'Rates and policies' },
  { path: '/stay/sea-cottage/', status: 200, bodyClass: 'pp pp-has-bar', heading: 'Sea Cottage' },
  { path: '/no-such-page/', status: 404, bodyClass: 'pp', heading: 'Page not found' },
  { path: '/stay/no-such-cottage/', status: 404, bodyClass: 'pp', heading: 'Page not found' },
];

const POLICY =
  /^default-src 'none'; script-src 'self'((?: 'sha256-[A-Za-z0-9+/]{43}=')*); style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'; upgrade-insecure-requests$/;

type Violation = { directive: string; blocked: string; sample: string };

// Chrome logs this once when the page itself is answered with 404. That is the
// 404 page doing its job, so it is the one console error a 404 address may have.
const DOCUMENT_404 = 'Failed to load resource: the server responded with a status of 404 (Not Found)';

/** Records policy violations, console errors, page errors and failed files from before the first byte loads. */
async function watch(page: Page) {
  const errors: string[] = [];
  const failedFiles: string[] = [];
  page.on('response', (response) => {
    const isThePage = response.request().isNavigationRequest();
    if (!isThePage && response.status() >= 400) failedFiles.push(`${response.status()} ${response.url()}`);
  });
  page.on('requestfailed', (request) => failedFiles.push(`failed ${request.url()}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.addInitScript(() => {
    const seen: Violation[] = [];
    Object.defineProperty(window, '__violations', { value: seen });
    document.addEventListener('securitypolicyviolation', (event) => {
      seen.push({ directive: event.effectiveDirective, blocked: event.blockedURI, sample: event.sample });
    });
  });
  return {
    errors,
    failedFiles,
    violations: () => page.evaluate(() => (window as unknown as { __violations: Violation[] }).__violations),
  };
}

async function hydrated(page: Page) {
  await expect(page.locator('[data-hydrated="true"]').first()).toBeVisible();
}

function exportedHtmlFiles(): string[] {
  return readdirSync(OUT, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.html'))
    .map((file) => join(OUT, file));
}

for (const { path, status, bodyClass, heading } of PAGES) {
  test.describe(`${path}`, () => {
    test('is served with exactly the approved policy, once', async ({ request }) => {
      const response = await request.get(path);
      expect(response.status()).toBe(status);
      const policies = response.headersArray().filter((h) => h.name.toLowerCase() === 'content-security-policy');
      expect(policies).toHaveLength(1);
      const policy = policies[0]!.value;
      expect(policy).toMatch(POLICY);
      // A comma would mean two policies were joined and both are enforced.
      expect(policy).not.toContain(',');
      expect(policy).not.toContain('unsafe');
      // The page does have inline scripts, so the policy must list hashes for them.
      expect(POLICY.exec(policy)![1]).not.toBe('');
    });

    test('is served with the other security headers', async ({ request }) => {
      const headers = (await request.get(path)).headers();
      expect(headers['x-content-type-options']).toBe('nosniff');
      expect(headers['x-frame-options']).toBe('DENY');
      expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
      expect(headers['permissions-policy']).toBe('camera=(), microphone=(), geolocation=(), payment=(), usb=()');
      expect(headers['cross-origin-opener-policy']).toBe('same-origin');
      expect(headers['strict-transport-security']).toBe('max-age=31536000');
      expect(headers['x-robots-tag']).toBe('noindex');
    });

    test('loads and hydrates with no policy violation and no console error', async ({ page }) => {
      const seen = await watch(page);
      const response = await page.goto(path, { waitUntil: 'networkidle' });
      expect(response!.status()).toBe(status);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
      await expect(page.locator('body')).toHaveClass(bodyClass);
      await hydrated(page);

      // React is really running: a click changes the page.
      const button = page.getByRole('button', { name: 'Add a guest' });
      await expect(page.getByTestId('guests')).toHaveText('Guests: 1');
      await button.click();
      await button.click();
      await expect(page.getByTestId('guests')).toHaveText('Guests: 3');

      expect(await seen.violations()).toEqual([]);
      // Every file the page asked for arrived, so on a 404 address the only error is the page's own status.
      expect(seen.failedFiles).toEqual([]);
      expect(seen.errors).toEqual(status === 404 ? [DOCUMENT_404] : []);
    });

    test('has no style attribute and no style tag once it is running, apart from the framework route announcer', async ({ page }) => {
      const seen = await watch(page);
      await page.goto(path, { waitUntil: 'networkidle' });
      await hydrated(page);
      await page.getByRole('button', { name: 'Add a guest' }).click();
      const found = await page.evaluate(() => {
        const describe = (el: Element) => el.outerHTML.slice(0, 160);
        const ours: string[] = [];
        const announcer: string[] = [];
        // Look inside shadow roots too.
        const visit = (root: Document | ShadowRoot, insideAnnouncer: boolean) => {
          for (const el of root.querySelectorAll('*')) {
            const isAnnouncer = insideAnnouncer || el.localName === 'next-route-announcer';
            if (el.hasAttribute('style') || el.localName === 'style') (isAnnouncer ? announcer : ours).push(describe(el));
            if (el.shadowRoot) visit(el.shadowRoot, isAnnouncer);
          }
        };
        visit(document, false);
        return { ours, announcer };
      });
      // Nothing in the page's own markup is styled inline.
      expect(found.ours).toEqual([]);
      // Next.js adds one element after hydration, <next-route-announcer>, which
      // tells screen readers about page changes. Its script hides it by setting
      // style properties directly, which the policy allows (only style
      // attributes in markup and style tags are blocked) and which reads back
      // as a style attribute. Exactly these two nodes, and no violation.
      expect(found.announcer).toHaveLength(2);
      expect(found.announcer[0]).toBe('<next-route-announcer style="position: absolute;"></next-route-announcer>');
      expect(found.announcer[1]).toMatch(/^<div aria-live="assertive" id="__next-route-announcer__" role="alert" style="/);
      expect(await seen.violations()).toEqual([]);
    });

    test('the policy really is enforced: an inline script added later is blocked and reported', async ({ page }) => {
      const seen = await watch(page);
      await page.goto(path, { waitUntil: 'networkidle' });
      await hydrated(page);
      await page.evaluate(() => {
        const script = document.createElement('script');
        script.textContent = 'window.__injected = true';
        document.body.append(script);
        const styled = document.createElement('p');
        styled.setAttribute('style', 'color: red');
        document.body.append(styled);
      });
      expect(await page.evaluate(() => '__injected' in window)).toBe(false);
      const directives = (await seen.violations()).map((v) => v.directive).sort();
      expect(directives).toEqual(['script-src-elem', 'style-src-attr']);
    });
  });
}

test.describe('exported files', () => {
  test('every exported page is covered and has no style attribute, style tag or inline handler', () => {
    const files = exportedHtmlFiles();
    expect(files.length).toBeGreaterThanOrEqual(5);
    const problems: string[] = [];
    for (const file of files) {
      // Drop script bodies first: they hold page data as text, not markup.
      const markup = readFileSync(file, 'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '<script></script>');
      if (/<style\b/i.test(markup)) problems.push(`${file}: <style> tag`);
      if (/<[^>]+\sstyle\s*=/i.test(markup)) problems.push(`${file}: style attribute`);
      if (/<[^>]+\son[a-z]+\s*=/i.test(markup)) problems.push(`${file}: inline event handler`);
      if (/(?:href|src|action)\s*=\s*["']?\s*javascript:/i.test(markup)) problems.push(`${file}: javascript: address`);
    }
    expect(problems).toEqual([]);
  });

  test('the headers file never allows unsafe-inline and stays inside the Cloudflare limits', () => {
    const lines = readFileSync(join(OUT, '_headers'), 'utf8').split('\n');
    expect(lines.join('\n')).not.toContain('unsafe');
    for (const line of lines) expect(line.length).toBeLessThanOrEqual(2000);
    const rules = lines.filter((line) => line.startsWith('/'));
    expect(rules.length).toBeLessThanOrEqual(100);
    expect(rules).toEqual(['/*', '/', '/rates/', '/stay/', '/stay/sea-cottage/', '/_next/static/*']);
  });

  test('the headers file itself is not served', async ({ request }) => {
    expect((await request.get('/_headers')).status()).toBe(404);
  });
});

test.describe('moving between pages', () => {
  test('a link inside one layout swaps the page without a reload and without a violation', async ({ page }) => {
    const seen = await watch(page);
    await page.goto('/stay/', { waitUntil: 'networkidle' });
    await hydrated(page);
    await page.evaluate(() => Object.assign(window, { __sameDocument: true }));
    await page.getByRole('link', { name: 'Rates and policies' }).click();
    await expect(page).toHaveURL(/\/rates\/$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Rates and policies');
    // Still the same document, so the page data came over fetch (connect-src 'self').
    expect(await page.evaluate(() => '__sameDocument' in window)).toBe(true);
    expect(await seen.violations()).toEqual([]);
    expect(seen.errors).toEqual([]);
  });

  test('a link to another layout loads that page under its own policy', async ({ page }) => {
    const seen = await watch(page);
    await page.goto('/', { waitUntil: 'networkidle' });
    await hydrated(page);
    await page.getByRole('link', { name: 'Stay', exact: true }).click();
    await expect(page).toHaveURL(/\/stay\/$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Stay');
    await expect(page.locator('body')).toHaveClass('pp');
    await hydrated(page);
    expect(await seen.violations()).toEqual([]);
    expect(seen.errors).toEqual([]);
  });

  test('an address without its trailing slash is sent to the one with it', async ({ page }) => {
    await page.goto('/stay');
    await expect(page).toHaveURL(/\/stay\/$/);
  });
});

test.describe('first load', () => {
  test('measures what a phone downloads for the home page, by kind', async ({ page, context }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile', 'A phone budget.');
    // Same method as the Astro reference build: bytes on the wire, cache off,
    // from a server that does not compress.
    const wire = await context.newCDPSession(page);
    await wire.send('Network.enable');
    await wire.send('Network.setCacheDisabled', { cacheDisabled: true });
    let bytes = 0;
    const kinds = new Map<string, string>();
    const byKind: Record<string, number> = {};
    wire.on('Network.responseReceived', (event) => kinds.set(event.requestId, event.type));
    wire.on('Network.loadingFinished', (event) => {
      bytes += event.encodedDataLength;
      const kind = kinds.get(event.requestId) ?? 'Other';
      byKind[kind] = (byKind[kind] ?? 0) + event.encodedDataLength;
    });
    await page.goto('/', { waitUntil: 'networkidle' });
    await hydrated(page);
    await page.waitForTimeout(500);
    const summary = Object.entries(byKind)
      .map(([kind, size]) => `${kind} ${(size / KB).toFixed(1)} KB`)
      .join(', ');
    const line = `home first load ${(bytes / KB).toFixed(1)} KB on the wire, uncompressed: ${summary}`;
    testInfo.annotations.push({ type: 'first-load', description: line });
    console.log(line);
    // A measurement, not a pass mark. The 450 KB phone budget also has to fit
    // two fonts and the photos, and how it is counted against this number
    // (as sent by a server that does not compress, or as the host sends it)
    // is the owner's decision. The budget test is ported with the real home page.
    expect(byKind.Script ?? 0, line).toBeGreaterThan(100 * KB);
    expect(byKind.Document ?? 0, line).toBeGreaterThan(0);
    expect(byKind.Stylesheet ?? 0, line).toBeGreaterThan(0);
    expect(byKind.Font ?? 0, line).toBe(0);
    expect(byKind.Image ?? 0, line).toBe(0);
  });
});
