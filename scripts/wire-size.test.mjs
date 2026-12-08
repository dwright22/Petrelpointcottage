import { brotliCompressSync, constants, gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { isCompressedKind, wireSizes } from './wire-size.mjs';

const text = (words) => Buffer.from(words, 'utf8');
/** A page long enough to compress well. */
const PAGE = text(`<!doctype html><html><body>${'<p class="pp-muted">Six places to stay in Port Maren.</p>'.repeat(200)}</body></html>`);
/** Bytes that do not compress, standing in for a photo or a font. */
const noise = (length) => Buffer.from(Array.from({ length }, (_, index) => (index * 7919 + (index >> 3) * 104729) % 251));

describe('isCompressedKind', () => {
  it.each(['index.html', 'a/b/page.css', 'chunk.js', 'worker.mjs', 'data.json', 'favicon.svg', 'OFL.txt', 'sitemap.xml', 'chunk.js.map'])('%s is text, which a host compresses on the way out', (name) => {
    expect(isCompressedKind(name)).toBe(true);
  });

  it.each(['petrel-hero-1600.webp', 'CormorantGaramond-Variable.woff2', 'photo.jpg', 'photo.jpeg', 'shot.png', 'icon.ico', 'clip.avif', 'old.gif', 'font.woff'])(
    '%s is already compressed, and is sent as it is',
    (name) => {
      expect(isCompressedKind(name)).toBe(false);
    },
  );

  it('goes by the end of the name, whatever its letter case', () => {
    expect(isCompressedKind('INDEX.HTML')).toBe(true);
    expect(isCompressedKind('PHOTO.WEBP')).toBe(false);
    expect(isCompressedKind('html.webp')).toBe(false);
  });

  it('counts a file of a kind it does not know as sent as it is, the larger guess', () => {
    expect(isCompressedKind('_headers')).toBe(false);
    expect(isCompressedKind('archive.bin')).toBe(false);
    expect(isCompressedKind('')).toBe(false);
  });

  it.each([[null], [undefined], [42], [{}]])('refuses %j, which is not a file name', (value) => {
    expect(() => isCompressedKind(value)).toThrow(TypeError);
  });
});

describe('wireSizes', () => {
  it('gives the size of a text file as stored, as gzip and as brotli', () => {
    const { files } = wireSizes([{ name: 'index.html', bytes: PAGE }]);
    expect(files).toEqual([
      {
        name: 'index.html',
        raw: PAGE.length,
        gzip: gzipSync(PAGE, { level: 6 }).length,
        brotli: brotliCompressSync(PAGE, { params: { [constants.BROTLI_PARAM_QUALITY]: 11 } }).length,
      },
    ]);
    expect(files[0].gzip).toBeLessThan(PAGE.length / 10);
    expect(files[0].brotli).toBeLessThan(files[0].gzip);
  });

  it('counts a photo and a font at their full size, since a host sends them as they are', () => {
    const photo = noise(5000);
    const font = noise(3000);
    expect(wireSizes([{ name: 'petrel-pool-800.webp', bytes: photo }, { name: 'Font.woff2', bytes: font }]).files).toEqual([
      { name: 'petrel-pool-800.webp', raw: 5000, gzip: 5000, brotli: 5000 },
      { name: 'Font.woff2', raw: 3000, gzip: 3000, brotli: 3000 },
    ]);
  });

  it('does not shrink a photo even when its bytes would compress', () => {
    const blank = Buffer.alloc(4000);
    expect(wireSizes([{ name: 'blank.webp', bytes: blank }]).total).toEqual({ raw: 4000, gzip: 4000, brotli: 4000 });
  });

  it('adds the files up', () => {
    const photo = noise(5000);
    const { files, total } = wireSizes([
      { name: 'index.html', bytes: PAGE },
      { name: 'site.css', bytes: text('.pp-muted { color: #5e5445; }\n'.repeat(100)) },
      { name: 'petrel-pool-800.webp', bytes: photo },
    ]);
    expect(total).toEqual({
      raw: files[0].raw + files[1].raw + 5000,
      gzip: files[0].gzip + files[1].gzip + 5000,
      brotli: files[0].brotli + files[1].brotli + 5000,
    });
    expect(total.raw).toBeGreaterThan(total.gzip);
    expect(total.gzip).toBeGreaterThan(total.brotli);
  });

  it('keeps the files in the order given', () => {
    const names = ['z.js', 'a.css', 'm.html'];
    expect(wireSizes(names.map((name) => ({ name, bytes: PAGE }))).files.map((file) => file.name)).toEqual(names);
  });

  it('gives nothing for no files', () => {
    expect(wireSizes([])).toEqual({ files: [], total: { raw: 0, gzip: 0, brotli: 0 } });
  });

  it('gives a compressed file its real compressed size even when that is more than it started with', () => {
    const tiny = text('export{};');
    const [file] = wireSizes([{ name: 'tiny.js', bytes: tiny }]).files;
    expect(file.raw).toBe(9);
    expect(file.gzip).toBe(gzipSync(tiny, { level: 6 }).length);
    expect(file.gzip).toBeGreaterThan(file.raw);
  });

  it('measures an empty file', () => {
    const [file] = wireSizes([{ name: 'empty.css', bytes: Buffer.alloc(0) }]).files;
    expect(file).toEqual({ name: 'empty.css', raw: 0, gzip: gzipSync(Buffer.alloc(0), { level: 6 }).length, brotli: 1 });
  });

  it('takes bytes that are not a Buffer', () => {
    const bytes = new Uint8Array(PAGE);
    expect(wireSizes([{ name: 'index.html', bytes }])).toEqual(wireSizes([{ name: 'index.html', bytes: PAGE }]));
  });

  it('counts text that is not English by its bytes, not its letters', () => {
    const words = 'Café ☀ 海 🌊 '.repeat(50);
    const [file] = wireSizes([{ name: 'words.txt', bytes: text(words) }]).files;
    expect(file.raw).toBe(Buffer.byteLength(words, 'utf8'));
    expect(file.raw).toBeGreaterThan(words.length);
    expect(file.gzip).toBeLessThan(file.raw);
  });

  it('gives the same answer every time', () => {
    const files = [{ name: 'index.html', bytes: PAGE }, { name: 'photo.webp', bytes: noise(999) }];
    expect(wireSizes(files)).toEqual(wireSizes(files));
  });

  it('leaves the files it was given untouched', () => {
    const before = Buffer.from(PAGE);
    const files = [{ name: 'index.html', bytes: PAGE }];
    wireSizes(files);
    expect(PAGE.equals(before)).toBe(true);
    expect(files).toEqual([{ name: 'index.html', bytes: before }]);
  });

  it('can be told how hard to squeeze, since a host squeezing as it sends does less than the most', () => {
    const files = [{ name: 'index.html', bytes: Buffer.concat([PAGE, text(Array.from({ length: 3000 }, (_, n) => `row ${n * 7919} of the list`).join('\n'))]) }];
    const light = wireSizes(files, { gzipLevel: 1, brotliQuality: 1 }).total;
    const hard = wireSizes(files, { gzipLevel: 9, brotliQuality: 11 }).total;
    expect(light.raw).toBe(hard.raw);
    expect(light.gzip).toBeGreaterThan(hard.gzip);
    expect(light.brotli).toBeGreaterThan(hard.brotli);
    expect(wireSizes(files)).toEqual(wireSizes(files, { gzipLevel: 6, brotliQuality: 11 }));
  });

  it('measures many files', () => {
    const files = Array.from({ length: 2000 }, (_, index) => ({ name: `chunk-${index}.js`, bytes: text(`export const n${index} = ${index};`) }));
    const { files: sized, total } = wireSizes(files, { brotliQuality: 4 });
    expect(sized).toHaveLength(2000);
    expect(total.raw).toBe(files.reduce((sum, file) => sum + file.bytes.length, 0));
  });

  it.each([[null], [undefined], ['index.html'], [{}], [42]])('refuses %j, which is not a list of files', (value) => {
    expect(() => wireSizes(value)).toThrow(TypeError);
  });

  it.each([[null], ['index.html'], [{ name: 'a.js' }], [{ bytes: Buffer.alloc(1) }], [{ name: 7, bytes: Buffer.alloc(1) }], [{ name: 'a.js', bytes: 'text' }], [{ name: 'a.js', bytes: [1, 2] }]])(
    'refuses %j as a file',
    (file) => {
      expect(() => wireSizes([file])).toThrow(TypeError);
    },
  );

  it.each([[{ gzipLevel: 0 }], [{ gzipLevel: 10 }], [{ gzipLevel: 2.5 }], [{ gzipLevel: '6' }], [{ brotliQuality: -1 }], [{ brotliQuality: 12 }], [{ brotliQuality: Number.NaN }]])(
    'refuses %j as how hard to squeeze',
    (options) => {
      expect(() => wireSizes([{ name: 'index.html', bytes: PAGE }], options)).toThrow(RangeError);
    },
  );
});
