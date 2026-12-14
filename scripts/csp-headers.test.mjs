import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  LIMITS,
  addCspMeta,
  buildCsp,
  buildCspMeta,
  buildHeadersFile,
  extractInlineScripts,
  hashScript,
  inlineScriptHashes,
  routeForFile,
  writeHeaders,
} from './csp-headers.mjs';
import { headersFor, parseHeadersFile } from './serve.mjs';

const sha = (text) => `sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}`;
const fakeHash = (n) => sha(`script ${n}`);
// The policy a meta tag holds: the approved one without frame-ancestors, which a browser ignores there.
const metaCsp = (hashes) => buildCsp(hashes).replace(" frame-ancestors 'none';", '');

describe('extractInlineScripts', () => {
  it('returns the body of each inline script, in document order', () => {
    const html = '<html><body><script>one()</script><p>x</p><script>two()</script></body></html>';
    expect(extractInlineScripts(html)).toEqual(['one()', 'two()']);
  });

  it('skips scripts loaded from a file', () => {
    const html = '<script src="/_next/static/a.js" async=""></script><script>inline()</script>';
    expect(extractInlineScripts(html)).toEqual(['inline()']);
  });

  it('skips a script with a src even when it also has a body', () => {
    expect(extractInlineScripts('<script src="/a.js">ignored()</script>')).toEqual([]);
  });

  it('keeps inline scripts that carry other attributes', () => {
    const html = '<script id="_R_" nonce="" data-x=\'a>b\'>run()</script>';
    expect(extractInlineScripts(html)).toEqual(['run()']);
  });

  it('keeps module, import map and speculation rules scripts, which the policy also checks', () => {
    const html = [
      '<script type="module">m()</script>',
      '<script type="importmap">{"imports":{}}</script>',
      '<script type="speculationrules">{"prerender":[]}</script>',
      '<script type="text/javascript">j()</script>',
    ].join('');
    expect(extractInlineScripts(html)).toEqual(['m()', '{"imports":{}}', '{"prerender":[]}', 'j()']);
  });

  it('skips data blocks the browser never runs', () => {
    const html =
      '<script type="application/json">{"a":1}</script><script type="application/ld+json">{}</script>';
    expect(extractInlineScripts(html)).toEqual([]);
  });

  it('skips empty scripts', () => {
    expect(extractInlineScripts('<script></script>')).toEqual([]);
  });

  it('matches tags whatever their letter case', () => {
    expect(extractInlineScripts('<SCRIPT>a()</SCRIPT><Script SRC="/x.js"></Script>')).toEqual(['a()']);
  });

  it('keeps the body byte for byte, including spaces and line breaks', () => {
    expect(extractInlineScripts('<script>\n  a();\n</script>')).toEqual(['\n  a();\n']);
  });

  it('reads line endings the way a browser does (CRLF and CR become LF)', () => {
    expect(extractInlineScripts('<script>a();\r\nb();\rc();</script>')).toEqual(['a();\nb();\nc();']);
  });

  it('does not treat words that only start with "script" as scripts', () => {
    expect(extractInlineScripts('<scripted>no()</scripted>')).toEqual([]);
  });

  it('does not treat a data-src attribute as a file source', () => {
    expect(extractInlineScripts('<script data-src="/a.js">run()</script>')).toEqual(['run()']);
  });

  it('returns nothing for a page with no scripts or for an empty page', () => {
    expect(extractInlineScripts('<html><body><p>Hello</p></body></html>')).toEqual([]);
    expect(extractInlineScripts('')).toEqual([]);
  });

  it('rejects anything that is not text', () => {
    for (const bad of [null, undefined, 42, {}, ['<script>a()</script>']]) {
      expect(() => extractInlineScripts(bad)).toThrow(TypeError);
    }
  });

  it('handles a large page with thousands of scripts', () => {
    const html = Array.from({ length: 10_000 }, (_, i) => `<script>s(${i})</script>`).join('<p>x</p>');
    const scripts = extractInlineScripts(html);
    expect(scripts).toHaveLength(10_000);
    expect(scripts[9_999]).toBe('s(9999)');
  });
});

describe('hashScript', () => {
  it('gives the known sha256 of a known script', () => {
    // Worked example from the CSP specification family: the script body alert('Hello, world.');
    expect(hashScript("alert('Hello, world.');")).toBe('sha256-qznLcsROx4GACP2dm0UCKCzCG+HiZ1guq6ZZDob/Tng=');
  });

  it('hashes the UTF-8 bytes, so accents and emoji are stable', () => {
    const text = 'say("Café ☀ 🌴")';
    expect(hashScript(text)).toBe(sha(text));
  });

  it('gives different hashes for scripts that differ by one space', () => {
    expect(hashScript('a()')).not.toBe(hashScript('a() '));
  });

  it('rejects anything that is not text', () => {
    expect(() => hashScript(null)).toThrow(TypeError);
    expect(() => hashScript(undefined)).toThrow(TypeError);
  });
});

describe('inlineScriptHashes', () => {
  it('returns one hash per distinct inline script, first seen first', () => {
    const html = '<script>a()</script><script>b()</script><script>a()</script>';
    expect(inlineScriptHashes(html)).toEqual([sha('a()'), sha('b()')]);
  });

  it('returns nothing for a page with no inline scripts', () => {
    expect(inlineScriptHashes('<script src="/a.js"></script>')).toEqual([]);
  });
});

describe('buildCsp', () => {
  it('is exactly the approved policy when the page has no inline scripts', () => {
    expect(buildCsp([])).toBe(
      "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; " +
        "connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; " +
        "object-src 'none'; upgrade-insecure-requests",
    );
  });

  it('adds each page hash, quoted, to script-src and nowhere else', () => {
    const [h1, h2] = [fakeHash(1), fakeHash(2)];
    expect(buildCsp([h1, h2])).toBe(
      `default-src 'none'; script-src 'self' '${h1}' '${h2}'; style-src 'self'; img-src 'self'; ` +
        "font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; " +
        "form-action 'self'; object-src 'none'; upgrade-insecure-requests",
    );
  });

  it('never loosens the policy', () => {
    const csp = buildCsp([fakeHash(1)]);
    for (const banned of ['unsafe-inline', 'unsafe-eval', 'unsafe-hashes', 'strict-dynamic', 'data:', 'blob:', 'http:', 'https:', '*']) {
      expect(csp).not.toContain(banned);
    }
  });

  it('rejects anything that is not a sha256 hash, so nothing else can be smuggled in', () => {
    for (const bad of ["'unsafe-inline'", 'unsafe-inline', 'sha256-abc; img-src *', 'sha1-abc=', '', 'sha256-', "sha256-abc' *", null, 7]) {
      expect(() => buildCsp([bad])).toThrow();
    }
    expect(() => buildCsp('sha256-abc')).toThrow(TypeError);
    expect(() => buildCsp(undefined)).toThrow(TypeError);
  });
});

describe('routeForFile', () => {
  it('maps exported files to the address a visitor asks for', () => {
    expect(routeForFile('index.html')).toBe('/');
    expect(routeForFile('stay/index.html')).toBe('/stay/');
    expect(routeForFile('stay/sea-cottage/index.html')).toBe('/stay/sea-cottage/');
  });

  it('accepts Windows separators', () => {
    expect(routeForFile('stay\\sea-cottage\\index.html')).toBe('/stay/sea-cottage/');
  });

  it('maps a loose html file to its own address', () => {
    expect(routeForFile('404.html')).toBe('/404.html');
  });

  it('rejects paths that are not html or that climb out of the folder', () => {
    expect(() => routeForFile('photo.webp')).toThrow();
    expect(() => routeForFile('../index.html')).toThrow();
    expect(() => routeForFile('')).toThrow();
    expect(() => routeForFile(null)).toThrow(TypeError);
  });
});

describe('buildHeadersFile', () => {
  const pages = [
    { route: '/', hashes: [fakeHash(1), fakeHash(2)] },
    { route: '/stay/', hashes: [fakeHash(3)] },
  ];
  const fallbackHashes = [fakeHash(9)];
  const text = () => buildHeadersFile({ pages });
  const blocks = (file) =>
    file
      .split('\n')
      .filter((line) => line && !line.startsWith('#'))
      .reduce((all, line) => {
        if (/^\s/.test(line)) all.at(-1).lines.push(line.trim());
        else all.push({ path: line, lines: [] });
        return all;
      }, []);

  it('starts with a catch-all rule carrying the seven fixed security headers and no policy', () => {
    const [first] = blocks(text());
    expect(first.path).toBe('/*');
    expect(first.lines.filter((line) => /content-security-policy/i.test(line))).toEqual([]);
    expect(first.lines).toEqual([
      'X-Content-Type-Options: nosniff',
      'X-Frame-Options: DENY',
      'Referrer-Policy: strict-origin-when-cross-origin',
      'Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()',
      'Cross-Origin-Opener-Policy: same-origin',
      'Strict-Transport-Security: max-age=31536000',
      'X-Robots-Tag: noindex',
    ]);
  });

  it('gives each page its own policy and nothing else', () => {
    const all = blocks(text());
    expect(all.find((b) => b.path === '/').lines).toEqual([`Content-Security-Policy: ${buildCsp(pages[0].hashes)}`]);
    expect(all.find((b) => b.path === '/stay/').lines).toEqual([`Content-Security-Policy: ${buildCsp(pages[1].hashes)}`]);
  });

  it('sets a policy in page rules only, one each, so no address can match two', () => {
    const withPolicy = blocks(text()).filter((b) => b.lines.some((line) => /^content-security-policy/i.test(line)));
    expect(withPolicy.map((b) => b.path)).toEqual(['/', '/stay/']);
    for (const block of withPolicy) expect(block.path).not.toContain('*');
  });

  it('writes no detach line anywhere', () => {
    for (const line of text().split('\n')) expect(line.trim().startsWith('!'), line).toBe(false);
    expect(text()).not.toContain('!');
  });

  it('gives every address the same headers whatever order the host applies the rules in, and never two policies', () => {
    const rules = parseHeadersFile(text());
    const orders = {
      'file order': rules,
      'reversed order': [...rules].reverse(),
      'sorted-path order': [...rules].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)),
    };
    // In sorted-path order "/" comes before "/*", which is the order that broke the live home page.
    expect(orders['sorted-path order'].map((rule) => rule.path).slice(0, 2)).toEqual(['/', '/*']);

    const expected = { '/': buildCsp(pages[0].hashes), '/stay/': buildCsp(pages[1].hashes), '/no-such-page/': undefined };
    for (const [path, policy] of Object.entries(expected)) {
      const inFileOrder = headersFor(rules, path);
      for (const [name, ordered] of Object.entries(orders)) {
        const headers = headersFor(ordered, path);
        const where = `${path} in ${name}`;
        expect(headers, where).toEqual(inFileOrder);
        expect(headers['Content-Security-Policy'], where).toBe(policy);
        // Two policies joined by the host would show as a comma and a second default-src.
        const policies = (headers['Content-Security-Policy'] ?? '').match(/default-src/g) ?? [];
        expect(policies.length, where).toBeLessThanOrEqual(1);
        expect(headers['Content-Security-Policy'] ?? '', where).not.toContain(',');
        expect(headers['X-Frame-Options'], where).toBe('DENY');
        expect(Object.keys(headers).length, where).toBe(policy === undefined ? 7 : 8);
      }
    }
  });

  it.each([['/_next/static/*'], ['/photos/*'], ['/fonts/*']])('tells browsers to keep the files under %s for a year', (path) => {
    const rules = blocks(text()).filter((b) => b.path === path);
    expect(rules).toHaveLength(1);
    expect(rules[0].lines).toEqual(['Cache-Control: public, max-age=31536000, immutable']);
  });

  it('sets no cache rule for pages, so a page is always asked for again', () => {
    const cached = blocks(text()).filter((b) => b.lines.some((line) => /^cache-control/i.test(line)));
    expect(cached.map((b) => b.path)).toEqual(['/_next/static/*', '/photos/*', '/fonts/*']);
  });

  it('writes pages in a stable order whatever order they arrive in', () => {
    const reversed = buildHeadersFile({ pages: [...pages].reverse() });
    expect(reversed).toBe(text());
  });

  it('indents header lines with two spaces and ends with a single newline', () => {
    const file = text();
    expect(file.endsWith('\n')).toBe(true);
    expect(file.endsWith('\n\n')).toBe(false);
    expect(file).not.toContain('\r');
    expect(file).not.toContain('\t');
    expect(file).toContain("\n  Content-Security-Policy: default-src 'none';");
  });

  it('never writes unsafe-inline', () => {
    expect(text()).not.toContain('unsafe-inline');
  });

  it('documents the Cloudflare Pages limits it enforces', () => {
    expect(LIMITS).toEqual({ maxRules: 100, maxLineLength: 2000 });
  });

  it('keeps every line within the Cloudflare line limit, counting the indent', () => {
    for (const line of text().split('\n')) expect(line.length).toBeLessThanOrEqual(LIMITS.maxLineLength);
  });

  it('accepts a page whose policy line lands exactly on the limit and refuses one character more', () => {
    // Each extra hash adds a fixed number of characters, so find the largest count that fits.
    const lineLength = (count) =>
      `  Content-Security-Policy: ${buildCsp(Array.from({ length: count }, (_, i) => fakeHash(i)))}`.length;
    let fits = 0;
    while (lineLength(fits + 1) <= LIMITS.maxLineLength) fits += 1;
    expect(fits).toBeGreaterThan(20);
    const page = (count) => [{ route: '/', hashes: Array.from({ length: count }, (_, i) => fakeHash(i)) }];
    expect(() => buildHeadersFile({ pages: page(fits) })).not.toThrow();
    expect(() => buildHeadersFile({ pages: page(fits + 1) })).toThrow(/2000|line/i);
  });

  it('names the page when a line is too long', () => {
    const hashes = Array.from({ length: 60 }, (_, i) => fakeHash(i));
    expect(() => buildHeadersFile({ pages: [{ route: '/stay/', hashes }] })).toThrow('/stay/');
  });

  it('accepts exactly 100 rules and refuses 101', () => {
    // Four rules are fixed: the catch-all, and one cache rule each for build files, photos and fonts.
    const many = (count) => Array.from({ length: count }, (_, i) => ({ route: `/p${i}/`, hashes: [] }));
    const ok = buildHeadersFile({ pages: many(LIMITS.maxRules - 4) });
    expect(blocks(ok)).toHaveLength(LIMITS.maxRules);
    expect(() => buildHeadersFile({ pages: many(LIMITS.maxRules - 3) })).toThrow(/100|rules/i);
  });

  it('writes a rule for every page, the copies of the 404 page included', () => {
    // The export holds copies of the 404 page (404/index.html, _not-found/index.html). They are asked for by
    // their own address, so they need a header like any page.
    const withCopies = [...pages, { route: '/404/', hashes: [...fallbackHashes] }, { route: '/_not-found/', hashes: [...fallbackHashes] }];
    const all = blocks(buildHeadersFile({ pages: withCopies }));
    expect(all.map((b) => b.path)).toEqual(['/*', '/', '/404/', '/_not-found/', '/stay/', '/_next/static/*', '/photos/*', '/fonts/*']);
    expect(all.find((b) => b.path === '/404/').lines).toEqual([`Content-Security-Policy: ${buildCsp(fallbackHashes)}`]);
  });

  it('works with no pages at all', () => {
    const file = buildHeadersFile({ pages: [] });
    expect(blocks(file).map((b) => b.path)).toEqual(['/*', '/_next/static/*', '/photos/*', '/fonts/*']);
  });

  it('refuses two pages with the same address', () => {
    const twice = [
      { route: '/', hashes: [] },
      { route: '/', hashes: [] },
    ];
    expect(() => buildHeadersFile({ pages: twice })).toThrow(/duplicate/i);
  });

  it('refuses addresses that would change the meaning of the file', () => {
    for (const route of ['stay/', '/*', '/stay/*', '/:name/', '/a b/', '/a\nb/', '# /', '', null]) {
      expect(() => buildHeadersFile({ pages: [{ route, hashes: [] }] })).toThrow();
    }
  });

  it('rejects missing or malformed input', () => {
    expect(() => buildHeadersFile()).toThrow(TypeError);
    expect(() => buildHeadersFile({ pages: null })).toThrow(TypeError);
    expect(() => buildHeadersFile({})).toThrow(TypeError);
    expect(() => buildHeadersFile({ pages: [{ route: '/' }] })).toThrow(TypeError);
  });
});

describe('buildCspMeta', () => {
  it('is one meta tag holding the approved policy for those hashes, less frame-ancestors', () => {
    const [h1, h2] = [fakeHash(1), fakeHash(2)];
    expect(buildCspMeta([h1, h2])).toBe(
      `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' '${h1}' '${h2}'; style-src 'self'; ` +
        "img-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'self'; form-action 'self'; object-src 'none'; " +
        'upgrade-insecure-requests">',
    );
    expect(buildCspMeta([h1, h2])).toBe(`<meta http-equiv="Content-Security-Policy" content="${metaCsp([h1, h2])}">`);
  });

  it('never holds frame-ancestors, which a browser ignores in a meta tag and reports as an error', () => {
    for (const hashes of [[], [fakeHash(1)], Array.from({ length: 20 }, (_, i) => fakeHash(i))]) {
      expect(buildCspMeta(hashes)).not.toContain('frame-ancestors');
    }
    // The header policy keeps it.
    expect(buildCsp([])).toContain("frame-ancestors 'none'");
  });

  it('differs from the header policy in that one directive only', () => {
    const hashes = [fakeHash(1)];
    const inMeta = /content="([^"]*)"/.exec(buildCspMeta(hashes))[1].split('; ');
    const inHeader = buildCsp(hashes).split('; ');
    expect(inHeader.filter((directive) => !inMeta.includes(directive))).toEqual(["frame-ancestors 'none'"]);
    expect(inMeta.filter((directive) => !inHeader.includes(directive))).toEqual([]);
  });

  it('holds nothing that could end the attribute or the tag early', () => {
    const content = /^<meta http-equiv="Content-Security-Policy" content="([^"]*)">$/.exec(buildCspMeta([fakeHash(1)]))[1];
    for (const banned of ['"', '<', '>', '&', '\n']) expect(content).not.toContain(banned);
    expect(content).not.toContain('unsafe');
  });

  it('rejects anything that is not a sha256 hash', () => {
    expect(() => buildCspMeta(['"><script>x()</script>'])).toThrow();
    expect(() => buildCspMeta(null)).toThrow(TypeError);
  });
});

describe('addCspMeta', () => {
  const hashes = [fakeHash(1)];
  const page = '<!DOCTYPE html><html lang="en"><head><meta charSet="utf-8"/><title>x</title></head><body><script>a()</script></body></html>';
  const metas = (html) => html.match(/<meta[^>]*http-equiv\s*=\s*["']?content-security-policy[^>]*>/gi) ?? [];

  const bare = '<!DOCTYPE html><html lang="en"><head><title>x</title></head><body><script>a()</script></body></html>';

  it('puts the policy straight after the charset tag, so the charset stays first in the head', () => {
    const out = addCspMeta(page, hashes);
    expect(out).toBe(page.replace('<meta charSet="utf-8"/>', `<meta charSet="utf-8"/>${buildCspMeta(hashes)}`));
    expect(out.startsWith('<!DOCTYPE html><html lang="en"><head><meta charSet="utf-8"/><meta http-equiv="Content-Security-Policy"')).toBe(true);
  });

  it('puts the policy first in the head when the page has no charset tag', () => {
    const out = addCspMeta(bare, hashes);
    expect(out).toBe(bare.replace('<head>', `<head>${buildCspMeta(hashes)}`));
    expect(out.indexOf(buildCspMeta(hashes))).toBe(out.indexOf('<head>') + '<head>'.length);
  });

  it('knows a charset tag however it is written', () => {
    for (const charset of ['<meta charset="utf-8">', "<META CHARSET='UTF-8' />", '<meta charset=utf-8>', '<meta  charSet = "utf-8"/>']) {
      const html = `<html><head>${charset}<title>x</title></head></html>`;
      expect(addCspMeta(html, hashes), charset).toBe(`<html><head>${charset}${buildCspMeta(hashes)}<title>x</title></head></html>`);
    }
  });

  it('only follows a charset tag that is in the head, and comes before every script there', () => {
    const inBody = '<html><head><title>x</title></head><body><meta charset="utf-8"></body></html>';
    expect(addCspMeta(inBody, hashes)).toBe(inBody.replace('<head>', `<head>${buildCspMeta(hashes)}`));
    // A charset tag that comes after a script is not followed: the policy must be in force before any script.
    const late = '<html><head><script>a()</script><meta charset="utf-8"></head></html>';
    expect(addCspMeta(late, hashes)).toBe(late.replace('<head>', `<head>${buildCspMeta(hashes)}`));
  });

  it('adds no second tag when run again on a page with no charset tag', () => {
    const once = addCspMeta(bare, hashes);
    expect(addCspMeta(addCspMeta(once, hashes), hashes)).toBe(once);
    expect(metas(once)).toHaveLength(1);
  });

  it('changes nothing else in the page', () => {
    expect(addCspMeta(page, hashes).replace(buildCspMeta(hashes), '')).toBe(page);
  });

  it('adds no second tag when run again', () => {
    const once = addCspMeta(page, hashes);
    const twice = addCspMeta(once, hashes);
    expect(twice).toBe(once);
    expect(metas(twice)).toHaveLength(1);
    expect(addCspMeta(addCspMeta(twice, hashes), hashes)).toBe(once);
  });

  it('replaces an older policy of its own with the new one', () => {
    const old = addCspMeta(page, [fakeHash(7), fakeHash(8)]);
    const out = addCspMeta(old, hashes);
    expect(out).toBe(addCspMeta(page, hashes));
    expect(metas(out)).toHaveLength(1);
    expect(out).not.toContain(fakeHash(7));
  });

  it('finds a head tag with attributes or capital letters', () => {
    expect(addCspMeta('<html><HEAD data-x="1"><title>x</title></HEAD></html>', hashes)).toBe(
      `<html><HEAD data-x="1">${buildCspMeta(hashes)}<title>x</title></HEAD></html>`,
    );
  });

  it('is not fooled by a header element or by the word head in the text', () => {
    const html = '<html><head></head><body><header>head <head></header></body></html>';
    expect(addCspMeta(html, hashes)).toBe(html.replace('<head>', `<head>${buildCspMeta(hashes)}`));
    expect(() => addCspMeta('<html><body><header>x</header></body></html>', hashes)).toThrow(/head/i);
  });

  it('refuses a page with no head rather than leave it without a policy', () => {
    expect(() => addCspMeta('<p>no head</p>', hashes)).toThrow(/head/i);
    expect(() => addCspMeta('', hashes)).toThrow(/head/i);
  });

  it('rejects anything that is not text, and bad hashes', () => {
    expect(() => addCspMeta(null, hashes)).toThrow(TypeError);
    expect(() => addCspMeta(page, ['nope'])).toThrow();
    expect(() => addCspMeta(page, null)).toThrow(TypeError);
  });
});

describe('writeHeaders', () => {
  const html = (...scripts) =>
    `<!DOCTYPE html><html lang="en"><head><meta charSet="utf-8"/><script src="/_next/static/a.js" async=""></script></head><body>${scripts
      .map((body) => `<script>${body}</script>`)
      .join('')}</body></html>`;
  const notFound = html('nf(1)', 'nf(2)');

  async function withExport(run) {
    const dir = await mkdtemp(join(tmpdir(), 'csp-headers-'));
    try {
      await mkdir(join(dir, 'stay'));
      await mkdir(join(dir, '404'));
      await writeFile(join(dir, 'index.html'), html('home(1)', 'home(2)', 'home(3)'));
      await writeFile(join(dir, 'stay', 'index.html'), html('stay(1)'));
      await writeFile(join(dir, '404', 'index.html'), notFound);
      await writeFile(join(dir, '404.html'), notFound);
      return await run(dir);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
  const read = (dir, ...file) => readFile(join(dir, ...file), 'utf8');
  const metaPolicies = (page) => [...page.matchAll(/<meta http-equiv="Content-Security-Policy" content="([^"]*)">/g)].map((m) => m[1]);

  it('gives 404.html a policy of its own, straight after the charset tag, listing exactly its own inline scripts', async () => {
    await withExport(async (dir) => {
      await writeHeaders(dir);
      const page = await read(dir, '404.html');
      const policies = metaPolicies(page);
      expect(policies).toHaveLength(1);
      const listed = [...policies[0].matchAll(/'(sha256-[^']+)'/g)].map((m) => m[1]);
      expect(listed).toEqual([sha('nf(1)'), sha('nf(2)')]);
      // The same hashes read back out of the page as it now stands.
      expect(listed).toEqual(inlineScriptHashes(page));
      expect(policies[0]).toBe(metaCsp(inlineScriptHashes(page)));
      expect(policies[0]).not.toContain('frame-ancestors');
      expect(page.startsWith('<!DOCTYPE html><html lang="en"><head><meta charSet="utf-8"/><meta http-equiv="Content-Security-Policy" content="')).toBe(true);
      expect(page.replace(buildCspMeta(listed), '')).toBe(notFound);
    });
  });

  it('adds no second tag and changes no byte when the build step runs again', async () => {
    await withExport(async (dir) => {
      const first = await writeHeaders(dir);
      const [page1, headers1] = [await read(dir, '404.html'), await read(dir, '_headers')];
      const second = await writeHeaders(dir);
      await writeHeaders(dir);
      const [page3, headers3] = [await read(dir, '404.html'), await read(dir, '_headers')];
      expect(page3).toBe(page1);
      expect(headers3).toBe(headers1);
      expect(metaPolicies(page3)).toHaveLength(1);
      expect(second).toEqual(first);
    });
  });

  it('leaves every other page as the build wrote it', async () => {
    await withExport(async (dir) => {
      await writeHeaders(dir);
      expect(await read(dir, 'index.html')).toBe(html('home(1)', 'home(2)', 'home(3)'));
      expect(await read(dir, '404', 'index.html')).toBe(notFound);
    });
  });

  it('writes a headers file with a rule for each page, none for 404.html, and no policy on the catch-all', async () => {
    await withExport(async (dir) => {
      const summary = await writeHeaders(dir);
      const rules = parseHeadersFile(await read(dir, '_headers'));
      expect(rules.map((rule) => rule.path)).toEqual(['/*', '/', '/404/', '/stay/', '/_next/static/*', '/photos/*', '/fonts/*']);
      expect(headersFor(rules, '/')['Content-Security-Policy']).toBe(buildCsp([sha('home(1)'), sha('home(2)'), sha('home(3)')]));
      expect(headersFor(rules, '/404/')['Content-Security-Policy']).toBe(buildCsp([sha('nf(1)'), sha('nf(2)')]));
      expect(headersFor(rules, '/no-such-page/')['Content-Security-Policy']).toBeUndefined();
      expect(headersFor(rules, '/404.html')['Content-Security-Policy']).toBeUndefined();
      expect(summary.fallbackHashes).toEqual([sha('nf(1)'), sha('nf(2)')]);
      expect(summary.pages.map((page) => page.route).sort()).toEqual(['/', '/404/', '/stay/']);
    });
  });

  it('stops when the export has no 404.html', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'csp-headers-'));
    try {
      await writeFile(join(dir, 'index.html'), html('home(1)'));
      await expect(writeHeaders(dir)).rejects.toThrow(/404\.html/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
