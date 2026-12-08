// How many bytes a set of files costs to download:
// `node scripts/wire-size.mjs <file> [file...]`.
//
// Page-weight budgets on this site are counted in compressed bytes, the bytes
// a phone downloads, not the bytes on disk. A host compresses text (pages,
// styles, scripts) as it sends it, with gzip or brotli. Photos and fonts
// (WebP, woff2) are compressed already and are sent as they are.
//
// The sizes here are of the files alone. Response headers are not counted.
// The host's own settings decide how hard it squeezes; the settings used here
// are zlib's own defaults unless told otherwise, so a real download can differ
// a little.

import { readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { brotliCompressSync, constants, gzipSync } from 'node:zlib';

/** The kinds of file a host compresses on the way out: text. */
const TEXT_KINDS = new Set(['html', 'css', 'js', 'mjs', 'json', 'svg', 'txt', 'xml', 'map']);

/** zlib's default for gzip. */
const GZIP_LEVEL = 6;
/** zlib's default for brotli, which is also its most. */
const BROTLI_QUALITY = 11;

/**
 * Whether a file of this name is compressed as it is sent. A kind that is not
 * known counts as sent as it is, which is the larger guess.
 */
export function isCompressedKind(name) {
  if (typeof name !== 'string') throw new TypeError('isCompressedKind needs a file name');
  const dot = name.lastIndexOf('.');
  return dot > -1 && TEXT_KINDS.has(name.slice(dot + 1).toLowerCase());
}

function whole(value, least, most, name) {
  if (!Number.isInteger(value) || value < least || value > most) throw new RangeError(`${name} must be a whole number from ${least} to ${most}`);
  return value;
}

/**
 * The size of each file as stored (`raw`) and as sent with gzip and with
 * brotli, and the totals. `files` is a list of { name, bytes }. A file that
 * is sent as it is has the same three numbers.
 */
export function wireSizes(files, options = {}) {
  if (!Array.isArray(files)) throw new TypeError('wireSizes needs a list of files');
  const level = whole(options?.gzipLevel ?? GZIP_LEVEL, 1, 9, 'gzipLevel');
  const quality = whole(options?.brotliQuality ?? BROTLI_QUALITY, 0, 11, 'brotliQuality');

  const total = { raw: 0, gzip: 0, brotli: 0 };
  const sized = files.map((file) => {
    if (typeof file?.name !== 'string' || !(file.bytes instanceof Uint8Array)) throw new TypeError('each file needs a name and its bytes');
    const { name, bytes } = file;
    const raw = bytes.length;
    const squeezed = isCompressedKind(name);
    const gzip = squeezed ? gzipSync(bytes, { level }).length : raw;
    const brotli = squeezed
      ? brotliCompressSync(bytes, { params: { [constants.BROTLI_PARAM_QUALITY]: quality, [constants.BROTLI_PARAM_SIZE_HINT]: raw } }).length
      : raw;
    total.raw += raw;
    total.gzip += gzip;
    total.brotli += brotli;
    return { name, raw, gzip, brotli };
  });
  return { files: sized, total };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const paths = process.argv.slice(2);
  if (paths.length === 0) throw new Error('Name the files to measure: node scripts/wire-size.mjs <file> [file...]');
  const { files, total } = wireSizes(paths.map((path) => ({ name: path, bytes: readFileSync(path) })));
  const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`.padStart(10);
  const row = (name, size) => `${kb(size.raw)} ${kb(size.gzip)} ${kb(size.brotli)}  ${name}`;
  console.log(`${'stored'.padStart(10)} ${'gzip'.padStart(10)} ${'brotli'.padStart(10)}`);
  for (const file of files) console.log(row(basename(file.name), file));
  console.log(row(`total of ${files.length} files`, total));
}
