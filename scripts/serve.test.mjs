import { describe, expect, it } from 'vitest';
import { buildHeadersFile } from './csp-headers.mjs';
import { contentType, headersFor, matchesPath, parseHeadersFile, resolveRequest } from './serve.mjs';

const FILE = `# A comment
/*
  Content-Security-Policy: default-src 'none'
  X-Robots-Tag: noindex

/stay/
  ! Content-Security-Policy
  Content-Security-Policy: default-src 'none'; script-src 'self'

/_next/static/*
\tCache-Control: public, max-age=31536000, immutable
  X-Robots-Tag: nosnippet
`;

describe('parseHeadersFile', () => {
  it('reads rules in file order, with set and detach steps', () => {
    expect(parseHeadersFile(FILE)).toEqual([
      {
        path: '/*',
        steps: [
          { op: 'set', name: 'Content-Security-Policy', value: "default-src 'none'" },
          { op: 'set', name: 'X-Robots-Tag', value: 'noindex' },
        ],
      },
      {
        path: '/stay/',
        steps: [
          { op: 'detach', name: 'Content-Security-Policy' },
          { op: 'set', name: 'Content-Security-Policy', value: "default-src 'none'; script-src 'self'" },
        ],
      },
      {
        path: '/_next/static/*',
        steps: [
          { op: 'set', name: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
          { op: 'set', name: 'X-Robots-Tag', value: 'nosnippet' },
        ],
      },
    ]);
  });

  it('keeps colons inside a header value', () => {
    const [rule] = parseHeadersFile('/*\n  Report-To: a:b:c\n');
    expect(rule.steps).toEqual([{ op: 'set', name: 'Report-To', value: 'a:b:c' }]);
  });

  it('accepts Windows line endings and an empty file', () => {
    expect(parseHeadersFile('/*\r\n  X-A: 1\r\n')).toEqual([{ path: '/*', steps: [{ op: 'set', name: 'X-A', value: '1' }] }]);
    expect(parseHeadersFile('')).toEqual([]);
    expect(parseHeadersFile('# only a comment\n\n')).toEqual([]);
  });

  it('refuses a header line that comes before any path', () => {
    expect(() => parseHeadersFile('  X-A: 1\n')).toThrow(/line 1/);
  });

  it('refuses a header line with no colon or no name', () => {
    expect(() => parseHeadersFile('/*\n  nonsense\n')).toThrow(/line 2/);
    expect(() => parseHeadersFile('/*\n  : value\n')).toThrow(/line 2/);
  });

  it('refuses rule kinds this stand-in does not copy, rather than guessing', () => {
    expect(() => parseHeadersFile('https://example.com/*\n  X-A: 1\n')).toThrow(/not supported/i);
    expect(() => parseHeadersFile('/movies/:title\n  X-A: 1\n')).toThrow(/not supported/i);
    expect(() => parseHeadersFile('/a/*/b/*\n  X-A: 1\n')).toThrow(/not supported/i);
  });

  it('refuses a file over the Cloudflare limits, as the real host would not apply it', () => {
    const long = `/*\n  X-A: ${'a'.repeat(2000)}\n`;
    expect(() => parseHeadersFile(long)).toThrow(/2000/);
    const many = Array.from({ length: 101 }, (_, i) => `/p${i}/\n  X-A: 1\n`).join('\n');
    expect(() => parseHeadersFile(many)).toThrow(/100/);
  });

  it('rejects anything that is not text', () => {
    expect(() => parseHeadersFile(null)).toThrow(TypeError);
    expect(() => parseHeadersFile(undefined)).toThrow(TypeError);
  });
});

describe('matchesPath', () => {
  it('matches an exact path only', () => {
    expect(matchesPath('/stay/', '/stay/')).toBe(true);
    expect(matchesPath('/stay/', '/stay')).toBe(false);
    expect(matchesPath('/stay/', '/stay/sea-cottage/')).toBe(false);
    expect(matchesPath('/', '/')).toBe(true);
    expect(matchesPath('/', '/stay/')).toBe(false);
  });

  it('lets a splat match any run of characters, including none and slashes', () => {
    expect(matchesPath('/*', '/')).toBe(true);
    expect(matchesPath('/*', '/a/b/c.js')).toBe(true);
    expect(matchesPath('/_next/static/*', '/_next/static/chunks/a.js')).toBe(true);
    expect(matchesPath('/_next/static/*', '/_next/static/')).toBe(true);
    expect(matchesPath('/_next/static/*', '/_next/other/a.js')).toBe(false);
    expect(matchesPath('/*.jpg', '/photos/a.jpg')).toBe(true);
    expect(matchesPath('/*.jpg', '/photos/a.png')).toBe(false);
  });

  it('treats dots and other pattern characters as plain text', () => {
    expect(matchesPath('/a.b/', '/axb/')).toBe(false);
    expect(matchesPath('/a+b/', '/a+b/')).toBe(true);
    expect(matchesPath('/a+b/', '/aab/')).toBe(false);
  });
});

describe('headersFor', () => {
  const rules = parseHeadersFile(FILE);

  it('gives a path the headers of every rule it matches', () => {
    expect(headersFor(rules, '/_next/static/a.js')).toEqual({
      'Content-Security-Policy': "default-src 'none'",
      'X-Robots-Tag': 'noindex, nosnippet',
      'Cache-Control': 'public, max-age=31536000, immutable',
    });
  });

  it('replaces a header when a later rule detaches it and sets it again', () => {
    expect(headersFor(rules, '/stay/')).toEqual({
      'Content-Security-Policy': "default-src 'none'; script-src 'self'",
      'X-Robots-Tag': 'noindex',
    });
  });

  it('joins with a comma when a header is set twice without a detach', () => {
    const joined = parseHeadersFile('/*\n  Content-Security-Policy: a\n\n/\n  Content-Security-Policy: b\n');
    expect(headersFor(joined, '/')).toEqual({ 'Content-Security-Policy': 'a, b' });
  });

  it('ignores a detach that comes before the rule it is meant to undo', () => {
    const early = parseHeadersFile('/\n  ! X-A\n\n/*\n  X-A: 1\n');
    expect(headersFor(early, '/')).toEqual({ 'X-A': '1' });
  });

  it('matches header names whatever their letter case', () => {
    const mixed = parseHeadersFile('/*\n  x-a: 1\n\n/\n  ! X-A\n  X-A: 2\n');
    expect(Object.values(headersFor(mixed, '/'))).toEqual(['2']);
  });

  it('gives an unmatched path nothing', () => {
    expect(headersFor(parseHeadersFile('/stay/\n  X-A: 1\n'), '/')).toEqual({});
  });

  it('gives every generated page exactly one policy, its own, and nothing else a policy', () => {
    const hash = (c) => `sha256-${c.repeat(43)}=`;
    const file = buildHeadersFile({
      pages: [
        { route: '/', hashes: [hash('a')] },
        { route: '/stay/', hashes: [hash('b')] },
      ],
    });
    const generated = parseHeadersFile(file);
    const csp = (path) => headersFor(generated, path)['Content-Security-Policy'];
    expect(csp('/')).toContain(hash('a'));
    expect(csp('/stay/')).toContain(hash('b'));
    expect(csp('/stay/')).not.toContain(hash('a'));
    for (const path of ['/', '/stay/']) {
      expect(csp(path)).not.toContain(',');
      expect(csp(path).startsWith("default-src 'none'; script-src 'self'")).toBe(true);
    }
    // An address with no page is answered with 404.html, which carries its policy in a meta tag.
    for (const path of ['/no-such-page/', '/_next/static/a.js']) {
      expect(csp(path)).toBeUndefined();
      expect(headersFor(generated, path)['X-Frame-Options']).toBe('DENY');
    }
  });
});

describe('resolveRequest', () => {
  const files = new Set(['index.html', '404.html', 'stay/index.html', '_next/static/a.js', '_headers', 'favicon.ico']);
  const has = (file) => files.has(file);

  it('serves the index file of a folder', () => {
    expect(resolveRequest('/', has)).toEqual({ status: 200, file: 'index.html' });
    expect(resolveRequest('/stay/', has)).toEqual({ status: 200, file: 'stay/index.html' });
  });

  it('serves a plain file', () => {
    expect(resolveRequest('/_next/static/a.js', has)).toEqual({ status: 200, file: '_next/static/a.js' });
  });

  it('sends a folder asked for without its slash to the address with the slash', () => {
    expect(resolveRequest('/stay', has)).toEqual({ status: 308, location: '/stay/' });
  });

  it('answers an unknown address with the 404 page', () => {
    expect(resolveRequest('/nope/', has)).toEqual({ status: 404, file: '404.html' });
    expect(resolveRequest('/nope.js', has)).toEqual({ status: 404, file: '404.html' });
  });

  it('answers 404 with no body when there is no 404 page', () => {
    expect(resolveRequest('/nope/', () => false)).toEqual({ status: 404, file: null });
  });

  it('never serves the headers file itself', () => {
    expect(resolveRequest('/_headers', has)).toEqual({ status: 404, file: '404.html' });
  });

  it('decodes percent escapes', () => {
    const spaced = (file) => file === 'a b.txt';
    expect(resolveRequest('/a%20b.txt', spaced)).toEqual({ status: 200, file: 'a b.txt' });
  });

  it('refuses paths that try to leave the folder', () => {
    for (const path of ['/../secret', '/a/../../secret', '/%2e%2e/secret', '/..%2fsecret', '/a\\..\\b', '/a%00b', '/%zz', 'no-slash']) {
      expect(resolveRequest(path, () => true), path).toEqual({ status: 400, file: null });
    }
  });

  it('rejects anything that is not text', () => {
    expect(() => resolveRequest(null, has)).toThrow(TypeError);
  });
});

describe('contentType', () => {
  it('knows the file kinds the site ships', () => {
    expect(contentType('index.html')).toBe('text/html; charset=utf-8');
    expect(contentType('a/b.js')).toBe('text/javascript; charset=utf-8');
    expect(contentType('a.css')).toBe('text/css; charset=utf-8');
    expect(contentType('a.txt')).toBe('text/plain; charset=utf-8');
    expect(contentType('a.json')).toBe('application/json; charset=utf-8');
    expect(contentType('a.svg')).toBe('image/svg+xml');
    expect(contentType('a.webp')).toBe('image/webp');
    expect(contentType('a.woff2')).toBe('font/woff2');
    expect(contentType('favicon.ico')).toBe('image/x-icon');
  });

  it('falls back to a download type for anything else, whatever the letter case', () => {
    expect(contentType('a.unknown')).toBe('application/octet-stream');
    expect(contentType('noextension')).toBe('application/octet-stream');
    expect(contentType('A.HTML')).toBe('text/html; charset=utf-8');
  });
});
