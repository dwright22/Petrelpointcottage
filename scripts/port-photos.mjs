// Brings the Petrel Point photos over from the Astro build they were cut in:
// `node scripts/port-photos.mjs [astroDir]`.
//
// The Astro site cut every photo to a few widths as WebP and gave each file a
// hashed name. This script reads the built pages to learn which files the
// site shows and how wide each one is, then copies them here as
// public/photos/petrel-<photo>-<width>.<tag>.webp and writes the list to
// src/lib/photos.manifest.json. Nothing is cut again, so the photos are the
// same bytes the Astro site served.
//
// The tag is the first eight letters of the sha256 of the file's own bytes.
// A photo that changes gets a new address, so the host can tell browsers to
// keep every photo for a year (scripts/csp-headers.mjs).
//
// Only files a page names are copied. A photo no page shows (the hammock and
// the terrace) stays behind.
//
// The JPEG each photo was cut from is kept in assets/source/, outside the
// folder the site serves, so a photo can be cut again without the Astro
// project.

import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** Where the built Petrel Point pages are, inside the Astro project. */
const PAGES_DIR = 'dist/samples/petrel-point';
/** Where the Astro build put its hashed files. */
const FILES_DIR = 'dist/_astro';
/** Where the Astro project keeps the JPEG each photo was cut from. */
const SOURCES_DIR = 'src/assets/photos';

const PHOTOS_OUT = 'public/photos';
const SOURCES_OUT = 'assets/source';
const MANIFEST_OUT = 'src/lib/photos.manifest.json';

/** A Petrel Point image in the Astro build: petrel-<photo>.<hash>.<kind>. */
const PHOTO_URL = /\/_astro\/(petrel-([a-z0-9-]+)\.[\w-]+\.(webp|jpe?g|png|gif|avif))(?![\w.-])/g;

/** The eight letters a file's own bytes give its name. */
export function contentTag(bytes) {
  if (!(bytes instanceof Uint8Array)) throw new TypeError('contentTag needs the bytes of a file');
  return createHash('sha256').update(bytes).digest('hex').slice(0, 8);
}

const fourcc = (bytes, at) => String.fromCharCode(...bytes.subarray(at, at + 4));

/**
 * The size in pixels of a WebP file, read from its first bytes.
 * https://developers.google.com/speed/webp/docs/riff_container
 */
export function webpSize(bytes) {
  if (!(bytes instanceof Uint8Array)) throw new TypeError('webpSize needs the bytes of a file');
  const bad = () => new Error('not a WebP file this script can measure');
  if (bytes.length < 16 || fourcc(bytes, 0) !== 'RIFF' || fourcc(bytes, 8) !== 'WEBP') throw bad();
  const kind = fourcc(bytes, 12);
  if (kind === 'VP8 ') {
    // Lossy: a start code, then 14 bits of width and 14 of height, each beside two scaling bits.
    if (bytes.length < 30 || bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) throw bad();
    return { width: (bytes[26] | (bytes[27] << 8)) & 0x3fff, height: (bytes[28] | (bytes[29] << 8)) & 0x3fff };
  }
  if (kind === 'VP8L') {
    // Lossless: a signature byte, then width less one and height less one, 14 bits each.
    if (bytes.length < 25 || bytes[20] !== 0x2f) throw bad();
    const bits = (bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24)) >>> 0;
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (kind === 'VP8X') {
    // Extended: width less one and height less one, 24 bits each.
    if (bytes.length < 30) throw bad();
    const at = (start) => (bytes[start] | (bytes[start + 1] << 8) | (bytes[start + 2] << 16)) + 1;
    return { width: at(24), height: at(27) };
  }
  throw bad();
}

const attribute = (tag, name) => new RegExp(`(?:^|\\s)${name}\\s*=\\s*"([^"]*)"`, 'i').exec(tag)?.[1];
const byFile = (a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : 0);

/**
 * The Petrel Point photo files one built page names. `files` is each file
 * once, with the width its srcset gives it, or null when it is only linked
 * to. `sizes` is the size of the whole photo, from the width and height on
 * its tag.
 */
export function photoRefs(html) {
  if (typeof html !== 'string') throw new TypeError('photoRefs needs the text of a page');
  const widths = new Map();
  const sizes = new Map();

  // Every file named anywhere on the page, so that none is left behind.
  for (const [, file, id, kind] of html.matchAll(PHOTO_URL)) {
    if (kind !== 'webp') throw new Error(`${file} is not WebP, so it has no cut to name`);
    if (!widths.has(file)) widths.set(file, { id, width: null });
  }

  for (const [tag] of html.matchAll(/<[a-zA-Z][\w-]*(?:"[^"]*"|'[^']*'|[^'">])*>/g)) {
    const named = [...tag.matchAll(PHOTO_URL)];
    if (named.length === 0) continue;

    // The width of each file, from a srcset.
    for (const name of ['srcset', 'imagesrcset']) {
      for (const part of (attribute(tag, name) ?? '').split(',')) {
        const [url, descriptor] = part.trim().split(/\s+/);
        const found = [...(url ?? '').matchAll(PHOTO_URL)][0];
        if (!found) continue;
        const file = found[1];
        const width = /^(\d+)w$/.exec(descriptor ?? '')?.[1];
        if (!width) throw new Error(`${file} is listed as "${descriptor ?? ''}" in a srcset, which does not give its width`);
        const known = widths.get(file);
        if (known.width !== null && known.width !== Number(width)) throw new Error(`${file} is given two widths, ${known.width} and ${width}`);
        known.width = Number(width);
      }
    }

    // The size of the whole photo: width and height on an img or source, data-width and data-height on a link.
    const width = Number(attribute(tag, 'width') ?? attribute(tag, 'data-width'));
    const height = Number(attribute(tag, 'height') ?? attribute(tag, 'data-height'));
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) continue;
    for (const id of new Set(named.map((found) => found[2]))) {
      const known = sizes.get(id);
      if (known && (known.width !== width || known.height !== height)) {
        throw new Error(`the photo "${id}" is given two sizes, ${known.width} by ${known.height} and ${width} by ${height}`);
      }
      sizes.set(id, { width, height });
    }
  }

  return {
    files: [...widths].map(([file, { id, width }]) => ({ file, id, width })).sort(byFile),
    sizes: Object.fromEntries([...sizes].sort(([a], [b]) => (a < b ? -1 : 1))),
  };
}

/**
 * What to copy, and the list of photos to write down. `pages` is the built
 * pages as { name, html }; `read` gives the bytes of a file by its hashed
 * name. Nothing is read from or written to disk here.
 */
export function planPort(pages, read) {
  if (!Array.isArray(pages)) throw new TypeError('planPort needs a list of pages');
  if (typeof read !== 'function') throw new TypeError('planPort needs a function that reads a file');
  if (pages.length === 0) throw new Error('no pages to read');

  const widths = new Map();
  const sizes = new Map();
  for (const page of pages) {
    let refs;
    try {
      refs = photoRefs(page?.html);
    } catch (error) {
      error.message = `${page?.name}: ${error.message}`;
      throw error;
    }
    for (const { file, id, width } of refs.files) {
      const known = widths.get(file);
      if (known && known.width !== null && width !== null && known.width !== width) {
        throw new Error(`${page.name}: ${file} is given two widths, ${known.width} and ${width}`);
      }
      widths.set(file, { id, width: width ?? known?.width ?? null });
    }
    for (const [id, size] of Object.entries(refs.sizes)) {
      const known = sizes.get(id);
      if (known && (known.width !== size.width || known.height !== size.height)) {
        throw new Error(`${page.name}: the photo "${id}" is given two sizes, ${known.width} by ${known.height} and ${size.width} by ${size.height}`);
      }
      sizes.set(id, size);
    }
  }
  if (widths.size === 0) throw new Error('no Petrel Point photos on these pages');

  const byName = new Map();
  for (const [file, { id, width: listed }] of [...widths].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const whole = sizes.get(id);
    if (!whole) throw new Error(`the photo "${id}" has no size on any page`);
    const bytes = read(file);
    if (!(bytes instanceof Uint8Array)) throw new Error(`${file} could not be read`);
    const real = webpSize(bytes).width;
    // A file that is only linked to has no srcset, so its own bytes say how wide it is.
    const width = listed ?? real;
    if (real !== width) throw new Error(`${file}: its srcset says ${width} wide, the file is ${real} wide`);
    if (width > whole.width) throw new Error(`${file} is ${width} wide, wider than the photo it was cut from (${whole.width})`);

    const cut = `${id} ${width}`;
    const taken = byName.get(cut);
    if (!taken) byName.set(cut, { from: file, to: `petrel-${id}-${width}.${contentTag(bytes)}.webp`, id, width, bytes });
    else if (Buffer.compare(taken.bytes, bytes) !== 0) throw new Error(`the photo "${id}" has two different files for its ${width} cut: ${taken.from} and ${file}`);
  }

  const cuts = [...byName.values()].sort((a, b) => (a.id === b.id ? a.width - b.width : a.id < b.id ? -1 : 1));
  const copies = cuts.map(({ from, to, id, width }) => ({ from, to, id, width }));
  const photos = {};
  for (const { id, width, bytes } of cuts) {
    photos[id] ??= { ...sizes.get(id), cuts: [], tags: [] };
    photos[id].cuts.push(width);
    photos[id].tags.push(contentTag(bytes));
  }
  return { copies, manifest: { photos } };
}

/** The list of photos as the text of its file: one photo to a line. */
export function formatManifest(manifest) {
  const lines = Object.entries(manifest.photos).map(
    ([id, { width, height, cuts, tags }]) =>
      `    ${JSON.stringify(id)}: { "width": ${width}, "height": ${height}, "cuts": [${cuts.join(', ')}], "tags": [${tags.map((tag) => JSON.stringify(tag)).join(', ')}] }`,
  );
  return `{\n  "photos": {\n${lines.join(',\n')}\n  }\n}\n`;
}

/** Every index.html under a folder, as paths from that folder with forward slashes. */
function pagesUnder(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name === 'index.html')
    .map((entry) => relative(dir, join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
    .sort();
}

/** Our files in a folder that the plan no longer has. */
function stale(dir, ours, keep) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((name) => ours.test(name) && !keep.has(name));
}

/**
 * Copies the photos from the Astro project at `astroDir` into the project at
 * `repoDir`. Everything is read and checked first, so a mistake leaves
 * `repoDir` as it was.
 */
export function portPhotos(folders) {
  const { astroDir, repoDir } = folders ?? {};
  if (typeof astroDir !== 'string' || typeof repoDir !== 'string') throw new TypeError('portPhotos needs astroDir and repoDir');

  const pagesDir = join(astroDir, PAGES_DIR);
  if (!existsSync(pagesDir)) throw new Error(`no built pages at ${pagesDir}. Build the Astro site first, so it has a dist folder.`);
  const pages = pagesUnder(pagesDir).map((name) => ({ name, html: readFileSync(join(pagesDir, name), 'utf8') }));

  const cuts = new Map();
  const { copies, manifest } = planPort(pages, (file) => {
    const from = join(astroDir, FILES_DIR, file);
    if (!existsSync(from)) throw new Error(`${file} is named by a page but is not in ${join(astroDir, FILES_DIR)}`);
    cuts.set(file, readFileSync(from));
    return cuts.get(file);
  });

  const ids = Object.keys(manifest.photos);
  const sources = ids.map((id) => `petrel-${id}.jpg`);
  for (const name of sources) {
    if (!existsSync(join(astroDir, SOURCES_DIR, name))) throw new Error(`${name} is not in ${join(astroDir, SOURCES_DIR)}`);
  }

  // Everything has been read and checked. From here on, files are written.
  // The new files go in first and the old ones come out last, so a run that
  // stops half way never leaves the site with a photo missing.
  const photosOut = join(repoDir, PHOTOS_OUT);
  const sourcesOut = join(repoDir, SOURCES_OUT);
  const removed = [
    ...stale(sourcesOut, /^petrel-.*\.jpg$/, new Set(sources)).map((name) => `${SOURCES_OUT}/${name}`),
    ...stale(photosOut, /^petrel-.*\.webp$/, new Set(copies.map((copy) => copy.to))).map((name) => `${PHOTOS_OUT}/${name}`),
  ];

  mkdirSync(photosOut, { recursive: true });
  for (const { from, to } of copies) writeFileSync(join(photosOut, to), cuts.get(from));
  mkdirSync(sourcesOut, { recursive: true });
  for (const name of sources) copyFileSync(join(astroDir, SOURCES_DIR, name), join(sourcesOut, name));
  mkdirSync(dirname(join(repoDir, MANIFEST_OUT)), { recursive: true });
  writeFileSync(join(repoDir, MANIFEST_OUT), formatManifest(manifest));
  for (const file of removed) rmSync(join(repoDir, file));

  return { pages: pages.length, photos: ids.length, cuts: copies.length, sources: sources.length, removed };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const repoDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const astroDir = resolve(process.argv[2] ?? join(repoDir, '../paceline-site-petrel-wt'));
  const done = portPhotos({ astroDir, repoDir });
  console.log(`Read ${done.pages} pages.`);
  console.log(`Copied ${done.cuts} cuts of ${done.photos} photos to ${PHOTOS_OUT}/`);
  console.log(`Copied ${done.sources} source photos to ${SOURCES_OUT}/`);
  for (const file of done.removed) console.log(`Removed ${file}, which the site no longer shows`);
  console.log(`Wrote ${MANIFEST_OUT}`);
}
