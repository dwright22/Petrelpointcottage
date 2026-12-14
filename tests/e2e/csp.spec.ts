import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { DOCUMENT_404, MISSING_PAGES, SITE_PAGES, hydrated, watch } from './helpers';

// The exported site must run under the strict policy with nothing inline
// allowed except scripts listed by hash. Checked on all ten pages and on two
// addresses with no page.
//
// A page gets its policy in a response header, from the rule for its exact
// address. An address with no page is answered with 404.html, which no rule
// can name, so that page carries the same kind of policy in a meta tag, at
// the top of its head, straight after the charset tag.
//
// Runs against the local server, or against a deployed copy when
// LIVE_BASE_URL is set (see playwright.config.ts).

const OUT = join(process.cwd(), 'out');

const PAGES = [...SITE_PAGES.map((page) => ({ ...page, status: 200 })), ...MISSING_PAGES.map((page) => ({ ...page, status: 404 }))];

const POLICY =
  /^default-src 'none'; script-src 'self'((?: 'sha256-[A-Za-z0-9+/]{43}=')*); style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'; upgrade-insecure-requests$/;

// Any Content-Security-Policy meta tag, whatever its quoting or letter case. The first group is the policy.
const META_POLICY = /<meta\s+http-equiv\s*=\s*["']?content-security-policy["']?\s+content\s*=\s*"([^"]*)"\s*\/?>/gi;

// The same policy as a meta tag may hold it: without frame-ancestors, which a browser ignores in a meta tag
// and reports as a console error. X-Frame-Options: DENY, sent with every response, is what stops framing there.
const POLICY_IN_META =
  /^default-src 'none'; script-src 'self'((?: 'sha256-[A-Za-z0-9+/]{43}=')*); style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'self'; form-action 'self'; object-src 'none'; upgrade-insecure-requests$/;
// The tag sits straight after the charset tag, which opens the head, and so before every script.
const META_AT_TOP = /<head(?:\s[^>]*)?><meta charset="utf-8"\s*\/?><meta http-equiv="Content-Security-Policy" content="/i;

function exportedHtmlFiles(): string[] {
  return readdirSync(OUT, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.html'))
    .map((file) => join(OUT, file));
}

for (const { path, status, bodyClass, heading } of PAGES) {
  test.describe(`${path}`, () => {
    test(`is served with exactly the approved policy, once, ${status === 404 ? 'in a meta tag at the top of the head' : 'in a header'}`, async ({ request }) => {
      const response = await request.get(path);
      expect(response.status()).toBe(status);
      const inHeaders = response.headersArray().filter((h) => h.name.toLowerCase() === 'content-security-policy');
      const html = await response.text();
      const inMeta = [...html.matchAll(META_POLICY)].map((tag) => tag[1]!);
      // One policy in all, in one place. Two would both be enforced.
      expect(inHeaders).toHaveLength(status === 404 ? 0 : 1);
      expect(inMeta).toHaveLength(status === 404 ? 1 : 0);
      if (status === 404) {
        expect(html).toMatch(META_AT_TOP);
        expect(html.indexOf('<meta http-equiv="Content-Security-Policy"')).toBeLessThan(html.search(/<script/i));
      }
      const policy = status === 404 ? inMeta[0]! : inHeaders[0]!.value;
      const shape = status === 404 ? POLICY_IN_META : POLICY;
      expect(policy).toMatch(shape);
      // frame-ancestors only works in a header, so a header policy has it and the meta policy never does.
      expect(policy.includes('frame-ancestors')).toBe(status !== 404);
      // A comma would mean two policies were joined and both are enforced.
      expect(policy).not.toContain(',');
      expect(policy).not.toContain('unsafe');
      // The page does have inline scripts, so the policy must list hashes for them.
      expect(shape.exec(policy)![1]).not.toBe('');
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
      // A page is always asked for again. Only photos, fonts and build files are kept.
      expect(headers['cache-control']).toBeUndefined();
    });

    test('loads and hydrates with no policy violation and no console error', async ({ page }) => {
      const seen = await watch(page);
      const response = await page.goto(path, { waitUntil: 'networkidle' });
      expect(response!.status()).toBe(status);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
      await expect(page.locator('body')).toHaveClass(bodyClass);
      await hydrated(page);

      expect(await seen.violations()).toEqual([]);
      // Every file the page asked for arrived, so on a 404 address the only error is the page's own status.
      expect(seen.failedFiles).toEqual([]);
      expect(seen.errors).toEqual(status === 404 ? [DOCUMENT_404] : []);
    });

    test('has no style attribute and no style tag once it is running, apart from the framework route announcer', async ({ page }) => {
      const seen = await watch(page);
      await page.goto(path, { waitUntil: 'networkidle' });
      await hydrated(page);
      // Open the message note, so the page has been used as well as loaded. On a phone a place page shows it in the page, not in the dock.
      await page.locator('.pp-chat > summary:visible').first().click();
      await expect(page.locator('.pp-chat[open] .pp-chat-note:visible')).toHaveCount(1);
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
    expect(files.length).toBeGreaterThanOrEqual(SITE_PAGES.length + 1);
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
    // The catch-all, the ten pages and the two copies of the 404 page in address order, then what a browser may keep for a year.
    const pages = [...SITE_PAGES.map((page) => page.path), '/404/', '/_not-found/'].sort();
    expect(rules).toEqual(['/*', ...pages, '/_next/static/*', '/photos/*', '/fonts/*']);
    // A policy is set only by a rule for one exact address, once, so no address can be given two, whatever
    // order the host applies the rules in. Nothing is detached, because a detach only works in one order.
    let rule = '';
    const withPolicy: string[] = [];
    for (const line of lines) {
      if (line.startsWith('/')) rule = line;
      else if (/^\s+content-security-policy\s*:/i.test(line)) withPolicy.push(rule);
      expect(line.trim().startsWith('!'), line).toBe(false);
    }
    expect(withPolicy).toEqual(pages);
  });

  test('404.html carries one policy, at the top of its head and without frame-ancestors, that lists exactly its own inline scripts', () => {
    const html = readFileSync(join(OUT, '404.html'), 'utf8');
    const policies = [...html.matchAll(META_POLICY)].map((tag) => tag[1]!);
    expect(policies).toHaveLength(1);
    expect(policies[0]).toMatch(POLICY_IN_META);
    expect(policies[0]).not.toContain('frame-ancestors');
    expect(html).toMatch(META_AT_TOP);
    // Next.js writes these scripts with no type, so every script tag without a src is one the policy checks.
    const inline = [...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map((tag) => tag[1]!).filter((body) => body !== '');
    expect(inline.length).toBeGreaterThan(0);
    const inPage = [...new Set(inline.map((body) => `'sha256-${createHash('sha256').update(body, 'utf8').digest('base64')}'`))].sort();
    expect(POLICY_IN_META.exec(policies[0]!)![1]!.trim().split(' ').sort()).toEqual(inPage);
    // Every other exported page gets its policy from a header, so none of them has the tag.
    for (const file of exportedHtmlFiles().filter((other) => other !== join(OUT, '404.html'))) {
      expect([...readFileSync(file, 'utf8').matchAll(META_POLICY)], file).toHaveLength(0);
    }
  });

  test('the headers file itself is not served', async ({ request }) => {
    expect((await request.get('/_headers')).status()).toBe(404);
  });

  test('no page asks another site for anything: every file it names is on this site', () => {
    const outside: string[] = [];
    for (const file of exportedHtmlFiles()) {
      const markup = readFileSync(file, 'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '<script></script>');
      // Things a browser fetches by itself. Links a visitor may follow (<a href>) are not fetched.
      for (const [tag] of markup.matchAll(/<(?:img|source|script|link|iframe|video|audio|object|embed)\b[^>]*>/gi)) {
        if (/(?:src|href|srcset|imagesrcset)\s*=\s*"(?:[^"]*\s)?(?:https?:)?\/\//i.test(tag)) outside.push(`${file}: ${tag.slice(0, 120)}`);
      }
    }
    expect(outside).toEqual([]);
  });
});

test.describe('moving between pages', () => {
  test('a link inside one layout swaps the page without a reload and without a violation', async ({ page }) => {
    const seen = await watch(page);
    await page.goto('/stay/', { waitUntil: 'networkidle' });
    await hydrated(page);
    await page.evaluate(() => Object.assign(window, { __sameDocument: true }));
    await page.locator('.pp-pagehead').getByRole('link', { name: 'Rates and policies' }).click();
    await expect(page).toHaveURL(/\/rates\/$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Rates and policies');
    await expect(page).toHaveTitle('Rates and policies | Petrel Point Cottages');
    // Still the same document, so React is running and the page data came over fetch (connect-src 'self').
    expect(await page.evaluate(() => '__sameDocument' in window)).toBe(true);
    expect(await seen.violations()).toEqual([]);
    expect(seen.failedFiles).toEqual([]);
    expect(seen.errors).toEqual([]);
  });

  test('a link to another layout loads that page under its own policy', async ({ page }) => {
    const seen = await watch(page);
    await page.goto('/', { waitUntil: 'networkidle' });
    await hydrated(page);
    await page.locator('.pp-hero').getByRole('link', { name: 'Check dates' }).click();
    await expect(page).toHaveURL(/\/stay\/$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Places to stay');
    await expect(page.locator('body')).toHaveClass('pp');
    await hydrated(page);
    expect(await seen.violations()).toEqual([]);
    expect(seen.errors).toEqual([]);
  });

  test('a link from the list of places to a place loads it with the booking bar class on the body', async ({ page }) => {
    const seen = await watch(page);
    await page.goto('/stay/', { waitUntil: 'networkidle' });
    await hydrated(page);
    await page.getByRole('link', { name: 'See Almond Cottage' }).click();
    await expect(page).toHaveURL(/\/stay\/almond\/$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Almond Cottage');
    await expect(page.locator('body')).toHaveClass('pp pp-has-bar');
    await hydrated(page);
    expect(await seen.violations()).toEqual([]);
    expect(seen.errors).toEqual([]);
  });

  test('an address without its trailing slash is sent to the one with it', async ({ page }) => {
    await page.goto('/stay');
    await expect(page).toHaveURL(/\/stay\/$/);
  });
});
