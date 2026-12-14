// A small static server with no dependencies, for local preview and browser
// tests: `node scripts/serve.mjs [outDir] [port]`.
//
// It stands in for Cloudflare Pages. It reads <outDir>/_headers and applies
// the rules the way the Pages documentation describes: every matching rule
// applies in file order, a header set twice is joined with a comma, and
// "! Name" removes what earlier rules added.
// https://developers.cloudflare.com/pages/configuration/headers/ (read 2026-12-08)
//
// It is a stand-in, not the real host. Placeholders and absolute URLs in
// _headers are refused rather than guessed at. The live Cloudflare host did
// NOT behave like this stand-in on 2026-12-14: on "/" the "! Name" detach did
// not hold and the page got two policies. So no rule here may depend on the
// order rules apply in; scripts/csp-headers.mjs gives each address one rule.

import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { LIMITS } from './csp-headers.mjs';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function requireText(value, name) {
  if (typeof value !== 'string') throw new TypeError(`${name} must be a string`);
}

/** The Content-Type for a file name. */
export function contentType(file) {
  return TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream';
}

/** Reads a _headers file into rules, in file order. */
export function parseHeadersFile(text) {
  requireText(text, '_headers text');
  const rules = [];
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    const where = `_headers line ${index + 1}`;
    if (line.length > LIMITS.maxLineLength) {
      throw new Error(`${where} is ${line.length} characters, over the limit of ${LIMITS.maxLineLength}`);
    }
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) continue;

    if (!/^\s/.test(line)) {
      const supported = trimmed.startsWith('/') && !/:[A-Za-z]/.test(trimmed) && trimmed.split('*').length <= 2;
      if (!supported) throw new Error(`${where}: this kind of rule is not supported by the local server: ${trimmed}`);
      rules.push({ path: trimmed, steps: [] });
      if (rules.length > LIMITS.maxRules) {
        throw new Error(`_headers has more than ${LIMITS.maxRules} rules, over the limit of ${LIMITS.maxRules}`);
      }
      continue;
    }

    const rule = rules.at(-1);
    if (!rule) throw new Error(`${where}: a header line must come after a path`);
    if (trimmed.startsWith('! ')) {
      rule.steps.push({ op: 'detach', name: trimmed.slice(2).trim() });
      continue;
    }
    const colon = trimmed.indexOf(':');
    const name = colon === -1 ? '' : trimmed.slice(0, colon).trim();
    if (name === '') throw new Error(`${where}: expected "Name: value"`);
    rule.steps.push({ op: 'set', name, value: trimmed.slice(colon + 1).trim() });
  }
  return rules;
}

/** Whether a rule's path (exact, or with one "*" splat) matches a request path. */
export function matchesPath(pattern, pathname) {
  const star = pattern.indexOf('*');
  if (star === -1) return pattern === pathname;
  const before = pattern.slice(0, star);
  const after = pattern.slice(star + 1);
  return pathname.length >= before.length + after.length && pathname.startsWith(before) && pathname.endsWith(after);
}

/** The response headers for a request path, after every matching rule has applied in order. */
export function headersFor(rules, pathname) {
  // Keyed by lower-case name so "x-a" and "X-A" are the same header.
  const headers = new Map();
  for (const rule of rules) {
    if (!matchesPath(rule.path, pathname)) continue;
    for (const step of rule.steps) {
      const key = step.name.toLowerCase();
      if (step.op === 'detach') headers.delete(key);
      else if (headers.has(key)) headers.get(key).value += `, ${step.value}`;
      else headers.set(key, { name: step.name, value: step.value });
    }
  }
  return Object.fromEntries([...headers.values()].map(({ name, value }) => [name, value]));
}

/**
 * What to answer for a request path. `hasFile` says whether a file exists,
 * given its path inside the folder with forward slashes.
 */
export function resolveRequest(pathname, hasFile) {
  requireText(pathname, 'pathname');
  const refused = { status: 400, file: null };
  if (!pathname.startsWith('/')) return refused;
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return refused;
  }
  if (decoded.includes('\0') || decoded.includes('\\') || decoded.split('/').includes('..')) return refused;

  const file = decoded.slice(1);
  const notFound = { status: 404, file: hasFile('404.html') ? '404.html' : null };
  if (file === '_headers') return notFound;
  if (file === '' || file.endsWith('/')) {
    return hasFile(`${file}index.html`) ? { status: 200, file: `${file}index.html` } : notFound;
  }
  if (hasFile(file)) return { status: 200, file };
  if (hasFile(`${file}/index.html`)) return { status: 308, location: `${pathname}/` };
  return notFound;
}

/** Starts the server and resolves with it once it is listening. */
export function serve({ outDir, port, log = console.log }) {
  const root = resolve(outDir);
  const rules = parseHeadersFile(readFileSync(join(root, '_headers'), 'utf8'));
  const hasFile = (file) => {
    try {
      return statSync(join(root, file)).isFile();
    } catch {
      return false;
    }
  };

  const server = createServer((request, response) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    const pathname = (request.url ?? '/').split(/[?#]/)[0];
    const answer = resolveRequest(pathname, hasFile);
    const headers = headersFor(rules, pathname);

    if (answer.status === 308) {
      response.writeHead(308, { ...headers, Location: answer.location }).end();
      return;
    }
    if (answer.file === null) {
      response.writeHead(answer.status, { ...headers, 'Content-Type': 'text/plain; charset=utf-8' });
      response.end(answer.status === 400 ? 'Bad request' : 'Not found');
      return;
    }
    const path = join(root, answer.file);
    response.writeHead(answer.status, {
      ...headers,
      'Content-Type': contentType(answer.file),
      'Content-Length': statSync(path).size,
    });
    if (request.method === 'HEAD') response.end();
    else createReadStream(path).pipe(response);
  });

  return new Promise((done, fail) => {
    server.once('error', fail);
    server.listen(port, '127.0.0.1', () => {
      log(`Serving ${root} at http://127.0.0.1:${port}/ with ${rules.length} header rules`);
      done(server);
    });
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const port = Number(process.argv[3] ?? process.env.PORT ?? 4310);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`Not a port number: ${process.argv[3]}`);
  await serve({ outDir: process.argv[2] ?? 'out', port });
}
