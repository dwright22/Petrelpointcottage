import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  LIMITS,
  buildCsp,
  buildHeadersFile,
  extractInlineScripts,
  hashScript,
  inlineScriptHashes,
  routeForFile,
} from './csp-headers.mjs';

const sha = (text) => `sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}`;
const fakeHash = (n) => sha(`script ${n}`);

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
  const text = () => buildHeadersFile({ pages, fallbackHashes });
  const blocks = (file) =>
    file
      .split('\n')
      .filter((line) => line && !line.startsWith('#'))
      .reduce((all, line) => {
        if (/^\s/.test(line)) all.at(-1).lines.push(line.trim());
        else all.push({ path: line, lines: [] });
        return all;
      }, []);

  it('starts with a catch-all rule carrying the fallback policy and the fixed security headers', () => {
    const [first] = blocks(text());
    expect(first.path).toBe('/*');
    expect(first.lines).toEqual([
      `Content-Security-Policy: ${buildCsp(fallbackHashes)}`,
      'X-Content-Type-Options: nosniff',
      'X-Frame-Options: DENY',
      'Referrer-Policy: strict-origin-when-cross-origin',
      'Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()',
      'Cross-Origin-Opener-Policy: same-origin',
      'Strict-Transport-Security: max-age=31536000',
      'X-Robots-Tag: noindex',
    ]);
  });

  it('gives each page its own policy, replacing the fallback rather than adding to it', () => {
    const all = blocks(text());
    expect(all.find((b) => b.path === '/').lines).toEqual([
      '! Content-Security-Policy',
      `Content-Security-Policy: ${buildCsp(pages[0].hashes)}`,
    ]);
    expect(all.find((b) => b.path === '/stay/').lines).toEqual([
      '! Content-Security-Policy',
      `Content-Security-Policy: ${buildCsp(pages[1].hashes)}`,
    ]);
  });

  it('puts every page rule after the catch-all, because a detach only removes what came before', () => {
    const paths = blocks(text()).map((b) => b.path);
    expect(paths.indexOf('/*')).toBe(0);
    expect(paths.indexOf('/')).toBeGreaterThan(0);
    expect(paths.indexOf('/stay/')).toBeGreaterThan(0);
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
    const reversed = buildHeadersFile({ pages: [...pages].reverse(), fallbackHashes });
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
    expect(() => buildHeadersFile({ pages: page(fits), fallbackHashes: [] })).not.toThrow();
    expect(() => buildHeadersFile({ pages: page(fits + 1), fallbackHashes: [] })).toThrow(/2000|line/i);
  });

  it('names the page when a line is too long', () => {
    const hashes = Array.from({ length: 60 }, (_, i) => fakeHash(i));
    expect(() => buildHeadersFile({ pages: [{ route: '/stay/', hashes }], fallbackHashes: [] })).toThrow('/stay/');
  });

  it('accepts exactly 100 rules and refuses 101', () => {
    // Four rules are fixed: the catch-all, and one cache rule each for build files, photos and fonts.
    const many = (count) => Array.from({ length: count }, (_, i) => ({ route: `/p${i}/`, hashes: [] }));
    const ok = buildHeadersFile({ pages: many(LIMITS.maxRules - 4), fallbackHashes });
    expect(blocks(ok)).toHaveLength(LIMITS.maxRules);
    expect(() => buildHeadersFile({ pages: many(LIMITS.maxRules - 3), fallbackHashes })).toThrow(/100|rules/i);
  });

  it('writes no rule for a page whose policy is the same as the fallback', () => {
    // The export holds copies of the 404 page (404/index.html, _not-found/index.html).
    const withCopies = [...pages, { route: '/404/', hashes: [...fallbackHashes] }, { route: '/_not-found/', hashes: [...fallbackHashes] }];
    expect(buildHeadersFile({ pages: withCopies, fallbackHashes })).toBe(text());
  });

  it('still writes a page that differs from the fallback only in hash order', () => {
    const [a, b] = [fakeHash(1), fakeHash(2)];
    const file = buildHeadersFile({ pages: [{ route: '/', hashes: [b, a] }], fallbackHashes: [a, b] });
    expect(blocks(file).map((block) => block.path)).toEqual(['/*', '/', '/_next/static/*', '/photos/*', '/fonts/*']);
  });

  it('works with no pages at all', () => {
    const file = buildHeadersFile({ pages: [], fallbackHashes: [] });
    expect(blocks(file).map((b) => b.path)).toEqual(['/*', '/_next/static/*', '/photos/*', '/fonts/*']);
  });

  it('refuses two pages with the same address', () => {
    const twice = [
      { route: '/', hashes: [] },
      { route: '/', hashes: [] },
    ];
    expect(() => buildHeadersFile({ pages: twice, fallbackHashes: [] })).toThrow(/duplicate/i);
  });

  it('refuses addresses that would change the meaning of the file', () => {
    for (const route of ['stay/', '/*', '/stay/*', '/:name/', '/a b/', '/a\nb/', '# /', '', null]) {
      expect(() => buildHeadersFile({ pages: [{ route, hashes: [] }], fallbackHashes: [] })).toThrow();
    }
  });

  it('rejects missing or malformed input', () => {
    expect(() => buildHeadersFile()).toThrow(TypeError);
    expect(() => buildHeadersFile({ pages: null, fallbackHashes: [] })).toThrow(TypeError);
    expect(() => buildHeadersFile({ pages: [], fallbackHashes: null })).toThrow(TypeError);
    expect(() => buildHeadersFile({ pages: [{ route: '/' }], fallbackHashes: [] })).toThrow(TypeError);
  });
});
