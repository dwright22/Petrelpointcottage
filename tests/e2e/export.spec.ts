import { createHash } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { SITE_PAGES } from './helpers';

// The headers, on everything the build wrote. csp.spec.ts checks the ten
// pages by name. This file does not know the pages: it reads the export
// folder, so a page added later, or a file the framework writes beside the
// pages, is checked without anyone remembering to list it.
//
// Every page asked for by its own address has exactly one policy, in a
// header. 404.html is the page the host sends for any address with no page,
// so no header rule can name it and it carries its policy in a meta tag
// instead. Files that are not pages carry the other security headers and no
// policy: a policy on the catch-all rule is what gave the home page two.

const OUT = join(process.cwd(), 'out');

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

const SECURITY_HEADERS: Record<string, string> = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'cross-origin-opener-policy': 'same-origin',
  'strict-transport-security': 'max-age=31536000',
  'x-robots-tag': 'noindex',
};
const KEPT_A_YEAR = 'public, max-age=31536000, immutable';

/** Every file in the export, as a path with forward slashes. The headers file itself is never served. */
const FILES = readdirSync(OUT, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => join(entry.parentPath, entry.name).slice(OUT.length + 1).replaceAll('\\', '/'))
  .filter((file) => file !== '_headers')
  .sort();

/** The address a visitor asks for to get a file. A page is asked for by its folder. */
const addressOf = (file: string): string => {
  const path = file === 'index.html' ? '' : file.endsWith('/index.html') ? file.slice(0, -'index.html'.length) : file;
  return `/${path.split('/').map(encodeURIComponent).join('/')}`;
};

const HTML = FILES.filter((file) => file.endsWith('.html'));

test('the export has the ten pages, the 404 page, and nothing a page was not expected to be', () => {
  const addresses = HTML.map(addressOf);
  for (const { path } of SITE_PAGES) expect(addresses).toContain(path);
  // Besides the ten: the page for an address with no page, three ways the framework writes it.
  expect(addresses.filter((address) => !SITE_PAGES.some((page) => page.path === address)).sort()).toEqual(['/404.html', '/404/', '/_not-found/']);
});

for (const file of HTML) {
  const address = addressOf(file);
  // The one page whose policy is in the page itself, not in a header.
  const inMeta = file === '404.html';
  test.describe(`${address} (${file})`, () => {
    test(`is served with one policy, in a ${inMeta ? 'meta tag' : 'header'}, that lists exactly the inline scripts in the page, and with every other security header`, async ({ browser, request }, testInfo) => {
      const response = await request.get(address);
      expect(response.status()).toBe(200);
      expect(response.headers()['content-type']).toBe('text/html; charset=utf-8');

      const headerPolicies = response.headersArray().filter((header) => header.name.toLowerCase() === 'content-security-policy');
      const html = await response.text();
      const metaPolicies = [...html.matchAll(META_POLICY)].map((tag) => tag[1]!);
      // One policy in all, in one place. Two would both be enforced.
      expect(headerPolicies).toHaveLength(inMeta ? 0 : 1);
      expect(metaPolicies).toHaveLength(inMeta ? 1 : 0);
      if (inMeta) expect(html).toMatch(META_AT_TOP);
      const policy = inMeta ? metaPolicies[0]! : headerPolicies[0]!.value;
      const shape = inMeta ? POLICY_IN_META : POLICY;
      expect(policy).toMatch(shape);
      expect(policy.includes('frame-ancestors')).toBe(!inMeta);
      expect(policy).not.toContain(',');
      expect(policy).not.toContain('unsafe');
      for (const [name, value] of Object.entries(SECURITY_HEADERS)) expect(response.headers()[name], name).toBe(value);
      // A page is always asked for again.
      expect(response.headers()['cache-control']).toBeUndefined();

      // The inline scripts as a browser reads them out of the page, with its own scripts off so nothing is added
      // or taken away. This does not go through the script that wrote the headers, so it checks that script too.
      const context = await browser.newContext({ ...testInfo.project.use, javaScriptEnabled: false });
      const page = await context.newPage();
      await page.goto(address);
      const inline = await page.evaluate(() =>
        [...document.scripts]
          .filter((script) => !script.src && script.textContent !== '' && ['', 'module', 'text/javascript'].includes(script.type.toLowerCase()))
          .map((script) => script.textContent ?? ''),
      );
      await context.close();
      expect(inline.length).toBeGreaterThan(0);
      const inPage = [...new Set(inline.map((text) => `'sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}'`))].sort();
      const inPolicy = (shape.exec(policy)![1] ?? '').trim().split(' ').sort();
      expect(inPolicy).toEqual(inPage);
    });
  });
}

test('every other file in the export is served with the security headers and no policy, and only build files, photos and fonts are kept', async ({ request }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'The files are the same on every window size.');
  const others = FILES.filter((file) => !file.endsWith('.html'));
  expect(others.length).toBeGreaterThan(50);
  const wrong: string[] = [];
  for (const file of others) {
    const response = await request.get(addressOf(file));
    const headers = response.headers();
    if (response.status() !== 200) wrong.push(`${file}: status ${response.status()}`);
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) if (headers[name] !== value) wrong.push(`${file}: ${name} is ${headers[name]}`);
    // A policy belongs to a page. A file that is not a page has none, so no address is ever given two.
    const policies = response.headersArray().filter((header) => header.name.toLowerCase() === 'content-security-policy');
    if (policies.length !== 0) wrong.push(`${file}: policy ${policies.map((header) => header.value).join(' | ')}`);
    const kept = /^(?:_next\/static|photos|fonts)\//.test(file);
    if (headers['cache-control'] !== (kept ? KEPT_A_YEAR : undefined)) wrong.push(`${file}: cache-control is ${headers['cache-control']}`);
  }
  expect(wrong).toEqual([]);
});
