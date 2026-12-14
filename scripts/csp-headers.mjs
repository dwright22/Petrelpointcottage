// Builds out/_headers after `next build`, and writes the 404 page's policy
// into out/404.html.
//
// A static export has inline scripts (React's hydration data) and a static
// host cannot issue nonces. So each page gets its own Content-Security-Policy
// listing the sha256 hash of every inline script on that page. Nothing else
// inline is allowed: no 'unsafe-inline', no inline styles.
//
// No address may match two rules that set a policy. A host that applies two
// sends both, the browser enforces both, and each blocks the scripts only the
// other lists. So the result must not depend on the order the host applies
// the rules in:
//   - the catch-all rule carries the other security headers and no policy;
//   - each page has one rule, on its exact address, with its own policy;
//   - there are no "! Name" detach lines, which only work in one order.
// An address with no page is answered with 404.html, and no exact rule can
// name every such address, so that page carries its policy itself, in a
// <meta http-equiv> tag at the top of its head: straight after the charset
// tag, which must stay first, and before everything else. That policy leaves
// out frame-ancestors. A browser ignores it in a meta tag and logs an error
// for it, so the catch-all's X-Frame-Options: DENY is what stops that page
// being framed. The header policies keep frame-ancestors.
//
// Files that are not pages (scripts, styles, photos, fonts) get the other
// security headers and no policy.
//
// The functions that build text are pure and tested in csp-headers.test.mjs.
// The file only touches the disk in writeHeaders, which runs when the file is
// run directly: `node scripts/csp-headers.mjs [outDir]`.

import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Cloudflare Pages limits for a _headers file: "You may define up to 100
// header rules. Each line in the _headers file has a 2,000 character limit.
// The entire line, including spacing, header name, and value, counts towards
// this limit."
// https://developers.cloudflare.com/pages/configuration/headers/ (read 2026-12-08)
export const LIMITS = Object.freeze({ maxRules: 100, maxLineLength: 2000 });

const SECURITY_HEADERS = [
  'X-Content-Type-Options: nosniff',
  'X-Frame-Options: DENY',
  'Referrer-Policy: strict-origin-when-cross-origin',
  'Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy: same-origin',
  'Strict-Transport-Security: max-age=31536000',
  // A sample site for a made-up business: keep it out of search engines.
  'X-Robots-Tag: noindex',
];

// Files whose address changes when their bytes change can be kept for a year.
// Build files carry a fingerprint from Next.js and photos carry a tag from
// scripts/port-photos.mjs. The two font files have fixed names: a changed
// font must be given a new file name, or returning visitors keep the old one.
const KEEP_A_YEAR = 'Cache-Control: public, max-age=31536000, immutable';
const CACHE_RULES = ['/_next/static/*', '/photos/*', '/fonts/*'].map((path) => ({ path, lines: [KEEP_A_YEAR] }));

const CATCH_ALL = '/*';
const INDENT = '  ';

// One <script ...>...</script> element. Attributes may be bare, or quoted with
// either quote, and a quoted value may contain ">".
const SCRIPT_ELEMENT = /<script((?:\s+[^\s"'>=/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*\/?>([\s\S]*?)<\/script\s*>/gi;
const ATTRIBUTE = /([^\s"'>=/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

// Script types a browser checks against script-src. Everything else is a data
// block that never runs (application/json, application/ld+json, and so on).
const CHECKED_TYPES = new Set([
  '',
  'module',
  'importmap',
  'speculationrules',
  'text/javascript',
  'application/javascript',
  'text/ecmascript',
  'application/ecmascript',
  'application/x-javascript',
  'text/jscript',
  'text/livescript',
  'text/x-javascript',
  'text/x-ecmascript',
  'application/x-ecmascript',
  'text/javascript1.0',
  'text/javascript1.1',
  'text/javascript1.2',
  'text/javascript1.3',
  'text/javascript1.4',
  'text/javascript1.5',
]);

const HASH = /^sha256-[A-Za-z0-9+/]{43}=$/;
// A plain path: starts with "/", no wildcard, no placeholder, no spaces.
const ROUTE = /^\/[A-Za-z0-9\-._~/]*$/;

function requireText(value, name) {
  if (typeof value !== 'string') throw new TypeError(`${name} must be a string`);
}

function parseAttributes(source) {
  const attributes = new Map();
  for (const [, name, double, single, bare] of source.matchAll(ATTRIBUTE)) {
    const key = name.toLowerCase();
    // As in a browser, the first of two attributes with the same name wins.
    if (!attributes.has(key)) attributes.set(key, double ?? single ?? bare ?? '');
  }
  return attributes;
}

/** The body of every inline script in the page that the policy will check, in document order. */
export function extractInlineScripts(html) {
  requireText(html, 'html');
  // A browser turns CRLF and lone CR into LF before it reads the page.
  const page = html.replace(/\r\n?/g, '\n');
  const scripts = [];
  for (const [, attributeSource, body] of page.matchAll(SCRIPT_ELEMENT)) {
    const attributes = parseAttributes(attributeSource);
    if (attributes.has('src')) continue;
    if (!CHECKED_TYPES.has((attributes.get('type') ?? '').trim().toLowerCase())) continue;
    if (body === '') continue;
    scripts.push(body);
  }
  return scripts;
}

/** The CSP hash source for one inline script body, without quotes: sha256-<base64>. */
export function hashScript(text) {
  requireText(text, 'script text');
  return `sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}`;
}

/** One hash per distinct inline script in the page, first seen first. */
export function inlineScriptHashes(html) {
  return [...new Set(extractInlineScripts(html).map(hashScript))];
}

/** The approved policy, with this page's script hashes added to script-src and nowhere else. */
export function buildCsp(hashes) {
  if (!Array.isArray(hashes)) throw new TypeError('hashes must be an array');
  for (const hash of hashes) {
    if (typeof hash !== 'string' || !HASH.test(hash)) {
      throw new Error(`Not a sha256 hash source: ${JSON.stringify(hash)}`);
    }
  }
  const scriptSrc = ["'self'", ...hashes.map((hash) => `'${hash}'`)].join(' ');
  return [
    "default-src 'none'",
    `script-src ${scriptSrc}`,
    "style-src 'self'",
    "img-src 'self'",
    "font-src 'self'",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
    'upgrade-insecure-requests',
  ].join('; ');
}

// Browsers ignore frame-ancestors when a policy arrives in a meta tag, and Chrome logs "The Content Security
// Policy directive 'frame-ancestors' is ignored when delivered via a <meta> element" as a console error.
// Leaving it out loses no protection: X-Frame-Options: DENY in the catch-all rule is what stops framing.
const IGNORED_IN_META = 'frame-ancestors';

/** The policy for those hashes as a meta tag, for a page whose address no header rule can name. */
export function buildCspMeta(hashes) {
  const policy = buildCsp(hashes)
    .split('; ')
    .filter((directive) => directive.split(' ')[0] !== IGNORED_IN_META)
    .join('; ');
  // buildCsp only lets sha256 hashes in, so the value holds no quote mark, "<", ">" or "&".
  return `<meta http-equiv="Content-Security-Policy" content="${policy}">`;
}

// The tag exactly as buildCspMeta writes it, so a second run finds the first run's tag.
const CSP_META = /<meta http-equiv="Content-Security-Policy" content="[^"]*">/g;
const HEAD_OPEN = /<head(?:\s[^>]*)?>/i;
// A charset tag at the very start of what follows, which is where Next.js writes it: <meta charSet="utf-8"/>.
const CHARSET_FIRST = /^\s*<meta\s+charset\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>/]+)\s*\/?>/i;

/**
 * The page with its policy at the top of the head, so it is in force before
 * the browser reads a script or anything else it could fetch. When the head
 * opens with a charset tag the policy goes straight after it, because a
 * browser only looks for the charset in the first 1024 bytes of the page.
 * With no charset tag there, the policy is the first thing in the head. A tag
 * from an earlier run is replaced, never added to.
 */
export function addCspMeta(html, hashes) {
  requireText(html, 'html');
  const meta = buildCspMeta(hashes);
  const page = html.replace(CSP_META, '');
  const head = HEAD_OPEN.exec(page);
  if (head === null) throw new Error('The page has no <head> to put its policy in');
  const headStart = head.index + head[0].length;
  const charset = CHARSET_FIRST.exec(page.slice(headStart));
  const at = headStart + (charset === null ? 0 : charset[0].length);
  return `${page.slice(0, at)}${meta}${page.slice(at)}`;
}

/** The address a visitor asks for, from a file path inside the export folder. */
export function routeForFile(file) {
  requireText(file, 'file');
  const path = file.replaceAll('\\', '/');
  if (!path.endsWith('.html') || path.startsWith('/') || path.split('/').includes('..')) {
    throw new Error(`Not an html file inside the export folder: ${JSON.stringify(file)}`);
  }
  if (path === 'index.html') return '/';
  if (path.endsWith('/index.html')) return `/${path.slice(0, -'index.html'.length)}`;
  return `/${path}`;
}

/**
 * The text of the _headers file.
 *
 * The catch-all rule carries the security headers every response gets and no
 * policy. Each page rule names one exact address and sets that page's policy.
 * So no address matches two rules that set a policy, and the host may apply
 * the rules in any order. The page for an address with no page is not here:
 * see addCspMeta.
 */
export function buildHeadersFile({ pages } = {}) {
  if (!Array.isArray(pages)) throw new TypeError('pages must be an array');

  const seen = new Set();
  for (const page of pages) {
    if (page === null || typeof page !== 'object') throw new TypeError('each page must be an object');
    requireText(page.route, 'page.route');
    if (!Array.isArray(page.hashes)) throw new TypeError(`hashes for ${page.route} must be an array`);
    if (!ROUTE.test(page.route)) throw new Error(`Not a plain page address: ${JSON.stringify(page.route)}`);
    if (seen.has(page.route)) throw new Error(`Duplicate page address: ${page.route}`);
    seen.add(page.route);
  }

  const rules = [
    { path: CATCH_ALL, lines: [...SECURITY_HEADERS] },
    ...pages
      .map((page) => ({ path: page.route, lines: [`Content-Security-Policy: ${buildCsp(page.hashes)}`] }))
      .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)),
    ...CACHE_RULES,
  ];

  if (rules.length > LIMITS.maxRules) {
    throw new Error(`${rules.length} header rules, but Cloudflare Pages allows ${LIMITS.maxRules} rules`);
  }

  const out = [
    '# Generated by scripts/csp-headers.mjs after every build. Do not edit by hand.',
    '# Each page lists the sha256 hash of its own inline scripts. Nothing else inline may run.',
  ];
  for (const rule of rules) {
    out.push('', rule.path);
    for (const line of rule.lines) out.push(`${INDENT}${line}`);
  }
  for (const [index, line] of out.entries()) {
    if (line.length > LIMITS.maxLineLength) {
      const owner = out.slice(0, index).findLast((earlier) => earlier.startsWith('/'));
      throw new Error(
        `The header line for ${owner} is ${line.length} characters, over the Cloudflare Pages line limit of ${LIMITS.maxLineLength}`,
      );
    }
  }
  return `${out.join('\n')}\n`;
}

async function htmlFiles(dir) {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.html'))
    .map((entry) => join(entry.parentPath, entry.name));
}

/**
 * Reads every exported page, writes <outDir>/_headers, puts the 404 page's
 * policy into <outDir>/404.html, and returns a summary. Running it again on
 * the same folder changes nothing.
 */
export async function writeHeaders(outDir) {
  const pages = [];
  let notFound = null;
  for (const file of (await htmlFiles(outDir)).sort()) {
    const html = await readFile(file, 'utf8');
    const hashes = inlineScriptHashes(html);
    const route = routeForFile(relative(outDir, file));
    // The host answers any address with no page with 404.html, under that address. No header rule can name it.
    if (route === '/404.html') notFound = { file, html, hashes };
    else pages.push({ route, hashes });
  }
  if (notFound === null) throw new Error(`No 404.html in ${outDir}. Run the build first.`);
  const withPolicy = addCspMeta(notFound.html, notFound.hashes);
  if (withPolicy !== notFound.html) await writeFile(notFound.file, withPolicy, 'utf8');
  await writeFile(join(outDir, '_headers'), buildHeadersFile({ pages }), 'utf8');
  return { pages, notFoundHashes: notFound.hashes };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const outDir = resolve(process.argv[2] ?? 'out');
  const { pages, notFoundHashes } = await writeHeaders(outDir);
  for (const page of pages) console.log(`${page.route}  ${page.hashes.length} inline script hashes`);
  console.log(`(any other address)  ${notFoundHashes.length} inline script hashes, in a meta tag in 404.html`);
  console.log(`Wrote ${join(outDir, '_headers')} and the policy in ${join(outDir, '404.html')}`);
}
