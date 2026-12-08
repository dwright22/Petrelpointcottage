import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { contentTag, formatManifest, photoRefs, planPort, portPhotos, webpSize } from './port-photos.mjs';

const le16 = (n) => [n & 0xff, (n >> 8) & 0xff];
const le24 = (n) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff];
const riff = (kind, body) => Buffer.from([...Buffer.from('RIFF'), 0, 0, 0, 0, ...Buffer.from('WEBP'), ...Buffer.from(kind), 0, 0, 0, 0, ...body]);

/** The first bytes of a lossy WebP file of this size. `tail` makes two files of one size differ. */
const lossy = (width, height, tail = 0) => riff('VP8 ', [0, 0, 0, 0x9d, 0x01, 0x2a, ...le16(width), ...le16(height), tail]);
/** The first bytes of a lossless WebP file of this size. */
const lossless = (width, height) => {
  const bits = (width - 1) | ((height - 1) << 14);
  return riff('VP8L', [0x2f, bits & 0xff, (bits >>> 8) & 0xff, (bits >>> 16) & 0xff, (bits >>> 24) & 0xff]);
};
/** The first bytes of an extended WebP file of this size. */
const extended = (width, height) => riff('VP8X', [0, 0, 0, 0, ...le24(width - 1), ...le24(height - 1)]);

describe('webpSize', () => {
  it('reads the size of a lossy file', () => {
    expect(webpSize(lossy(800, 533))).toEqual({ width: 800, height: 533 });
  });

  it('reads the size of a lossless file', () => {
    expect(webpSize(lossless(1600, 900))).toEqual({ width: 1600, height: 900 });
  });

  it('reads the size of an extended file', () => {
    expect(webpSize(extended(1200, 800))).toEqual({ width: 1200, height: 800 });
  });

  it('leaves out the two scaling bits a lossy file keeps beside each number', () => {
    const bytes = lossy(360, 240);
    bytes[27] |= 0xc0;
    bytes[29] |= 0x40;
    expect(webpSize(bytes)).toEqual({ width: 360, height: 240 });
  });

  it('reads the largest sizes each kind can hold', () => {
    expect(webpSize(lossy(16383, 16383))).toEqual({ width: 16383, height: 16383 });
    expect(webpSize(lossless(16384, 16384))).toEqual({ width: 16384, height: 16384 });
    expect(webpSize(extended(16777216, 1))).toEqual({ width: 16777216, height: 1 });
  });

  it('refuses a file that is not WebP', () => {
    expect(() => webpSize(Buffer.from('\xff\xd8\xff\xe0 a JPEG file, long enough to read', 'latin1'))).toThrow(/not a WebP file/);
  });

  it('refuses a lossy file without its start code', () => {
    const bytes = lossy(800, 533);
    bytes[23] = 0;
    expect(() => webpSize(bytes)).toThrow(/not a WebP file/);
  });

  it('refuses a kind of WebP it does not know', () => {
    expect(() => webpSize(riff('ALPH', [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]))).toThrow(/not a WebP file/);
  });

  it('refuses a file cut short', () => {
    expect(() => webpSize(lossy(800, 533).subarray(0, 24))).toThrow(/not a WebP file/);
    expect(() => webpSize(Buffer.alloc(0))).toThrow(/not a WebP file/);
  });

  it.each([[null], [undefined], ['RIFF'], [42], [{}]])('refuses %j, which is not bytes', (value) => {
    expect(() => webpSize(value)).toThrow(TypeError);
  });
});

const HERO_SRCSET = '/_astro/petrel-hero.D26-VoMz_ZGi6fA.webp 360w, /_astro/petrel-hero.D26-VoMz_5Mlcx.webp 1600w';

describe('photoRefs', () => {
  it('reads the width of each file from a srcset', () => {
    const { files } = photoRefs(`<source srcset="${HERO_SRCSET}" sizes="100vw" width="1600" height="1067">`);
    expect(files).toEqual([
      { file: 'petrel-hero.D26-VoMz_5Mlcx.webp', id: 'hero', width: 1600 },
      { file: 'petrel-hero.D26-VoMz_ZGi6fA.webp', id: 'hero', width: 360 },
    ]);
  });

  it('keeps the whole name of a photo with a hyphen in it, and a hash with a hyphen or underscore', () => {
    const { files } = photoRefs('<img srcset="/_astro/petrel-garden-bed.D-QAGL1y_Z8un05.webp 800w, /_astro/petrel-lounge.BJ5DM4e-_2vmbpr.webp 360w" width="1" height="1">');
    expect(files.map(({ id, width }) => [id, width])).toEqual([
      ['garden-bed', 800],
      ['lounge', 360],
    ]);
  });

  it('lists a file that is only linked to, with no width', () => {
    const { files } = photoRefs('<a class="pp-shot" href="/_astro/petrel-garden-bed.D-QAGL1y_2h7jeE.webp" data-width="1600" data-height="1067">');
    expect(files).toEqual([{ file: 'petrel-garden-bed.D-QAGL1y_2h7jeE.webp', id: 'garden-bed', width: null }]);
  });

  it('lists a file once however many times a page names it', () => {
    const img = '<img src="/_astro/petrel-sea.BKMOXxwh_1cPzCU.webp" srcset="/_astro/petrel-sea.BKMOXxwh_1cPzCU.webp 1600w" width="1600" height="900">';
    expect(photoRefs(img + img).files).toEqual([{ file: 'petrel-sea.BKMOXxwh_1cPzCU.webp', id: 'sea', width: 1600 }]);
  });

  it('reads the size of the whole photo from an img, a source or a link', () => {
    const html = [
      '<img src="/_astro/petrel-pool.DgBubhDA_21mXx5.webp" width="1000" height="1500" alt="">',
      `<source srcset="${HERO_SRCSET}" width="1600" height="1067">`,
      '<a href="/_astro/petrel-balcony.CfJeyjzY_6boGh.webp" data-shot data-width="1000" data-height="1500">',
    ].join('\n');
    expect(photoRefs(html).sizes).toEqual({
      balcony: { width: 1000, height: 1500 },
      hero: { width: 1600, height: 1067 },
      pool: { width: 1000, height: 1500 },
    });
  });

  it('reads a tag that runs over several lines', () => {
    const html = '<img\n  class="pp-photo"\n  src="/_astro/petrel-way.Cwlq0foE_1iGywJ.webp"\n  width="1600"\n  height="900"\n>';
    expect(photoRefs(html).sizes).toEqual({ way: { width: 1600, height: 900 } });
  });

  it('ignores the photos of the other sample sites and photos that are not on the page', () => {
    const html = '<img src="/_astro/lantana-room.DgaLAZFR_wCrqI.webp" srcset="/_astro/plumber.IFwikb2k_1F1SRr.webp 480w" width="1" height="1"><p>petrel-hammock.jpg</p>';
    expect(photoRefs(html)).toEqual({ files: [], sizes: {} });
  });

  it('finds nothing on an empty page', () => {
    expect(photoRefs('')).toEqual({ files: [], sizes: {} });
  });

  it('refuses a file given two widths', () => {
    const html = '<img srcset="/_astro/petrel-sea.BKMOXxwh_1cPzCU.webp 800w" width="1" height="1"><img srcset="/_astro/petrel-sea.BKMOXxwh_1cPzCU.webp 1600w" width="1" height="1">';
    expect(() => photoRefs(html)).toThrow(/petrel-sea\.BKMOXxwh_1cPzCU\.webp.*800.*1600/);
  });

  it('refuses a srcset that sizes a photo by pixel density, which says nothing of its width', () => {
    expect(() => photoRefs('<img srcset="/_astro/petrel-sea.BKMOXxwh_1cPzCU.webp 2x" width="1" height="1">')).toThrow(/2x/);
  });

  it('refuses one photo given two sizes', () => {
    const html = '<img src="/_astro/petrel-pool.DgBubhDA_21mXx5.webp" width="1000" height="1500"><img src="/_astro/petrel-pool.DgBubhDA_2wIpz.webp" width="1600" height="1067">';
    expect(() => photoRefs(html)).toThrow(/pool.*1000.*1500.*1600.*1067/);
  });

  it('refuses a Petrel Point photo that is not WebP, which this script cannot name', () => {
    expect(() => photoRefs('<img src="/_astro/petrel-hammock.B4vOz36_.jpg" width="1" height="1">')).toThrow(/petrel-hammock\.B4vOz36_\.jpg/);
  });

  it('lists a photo named anywhere on the page, so that none is left behind', () => {
    const html = '<div data-full="/_astro/petrel-sea.BKMOXxwh_1cPzCU.webp"></div><style>.x{background:url(/_astro/petrel-way.Cwlq0foE_1iGywJ.webp)}</style>';
    expect(photoRefs(html).files).toEqual([
      { file: 'petrel-sea.BKMOXxwh_1cPzCU.webp', id: 'sea', width: null },
      { file: 'petrel-way.Cwlq0foE_1iGywJ.webp', id: 'way', width: null },
    ]);
  });

  it('takes no notice of a script whose name starts like a photo', () => {
    expect(photoRefs('<script type="module" src="/_astro/petrel-stay.DFaRuoSE.js"></script>')).toEqual({ files: [], sizes: {} });
  });

  it.each([[null], [undefined], [42], [{}]])('refuses %j, which is not a page', (value) => {
    expect(() => photoRefs(value)).toThrow(TypeError);
  });
});

/** The eight letters a file's own bytes give its name. */
const tag = (bytes) => createHash('sha256').update(bytes).digest('hex').slice(0, 8);
/** The name a cut is served under: its photo, its width, and the tag of its bytes. */
const named = (id, width, bytes) => `petrel-${id}-${width}.${tag(bytes)}.webp`;

describe('contentTag', () => {
  it('is the first eight letters of the sha256 of the bytes', () => {
    expect(contentTag(Buffer.from('abc'))).toBe('ba7816bf');
    expect(contentTag(new Uint8Array())).toBe('e3b0c442');
  });

  it('changes when one byte changes, and not otherwise', () => {
    expect(contentTag(lossy(800, 1200))).toBe(contentTag(lossy(800, 1200)));
    expect(contentTag(lossy(800, 1200))).not.toBe(contentTag(lossy(800, 1200, 7)));
  });

  it.each([[null], [undefined], ['abc'], [42], [{}]])('refuses %j, which is not bytes', (value) => {
    expect(() => contentTag(value)).toThrow(TypeError);
  });
});

/** A made-up site: two pages, three photos, and the bytes of every file by name. */
function site() {
  const pages = [
    {
      name: 'index.html',
      html: [
        '<picture>',
        '<source media="(min-width: 48rem)" srcset="/_astro/petrel-hero.aaa_1.webp 360w, /_astro/petrel-hero.aaa_2.webp 1600w" width="1600" height="1067">',
        '<img src="/_astro/petrel-pool.bbb_2.webp" srcset="/_astro/petrel-pool.bbb_1.webp 360w, /_astro/petrel-pool.bbb_2.webp 800w" width="1000" height="1500">',
        '</picture>',
      ].join(''),
    },
    {
      name: 'stay/garden-1/index.html',
      html: [
        '<a href="/_astro/petrel-garden-bed.ccc_3.webp" data-width="1600" data-height="1067">',
        '<img src="/_astro/petrel-garden-bed.ccc_2.webp" srcset="/_astro/petrel-garden-bed.ccc_1.webp 360w, /_astro/petrel-garden-bed.ccc_2.webp 800w" width="1600" height="1067">',
        '</a>',
      ].join(''),
    },
  ];
  const bytes = {
    'petrel-hero.aaa_1.webp': lossy(360, 240),
    'petrel-hero.aaa_2.webp': lossy(1600, 1067),
    'petrel-pool.bbb_1.webp': lossy(360, 540),
    'petrel-pool.bbb_2.webp': lossy(800, 1200),
    'petrel-garden-bed.ccc_1.webp': lossy(360, 240),
    'petrel-garden-bed.ccc_2.webp': lossy(800, 533),
    'petrel-garden-bed.ccc_3.webp': lossy(1200, 800),
  };
  return { pages, bytes, read: (file) => bytes[file] };
}

describe('planPort', () => {
  it('names each file by its photo, its width and the tag of its bytes, so a changed photo gets a new address', () => {
    const { pages, read, bytes } = site();
    expect(planPort(pages, read).copies).toEqual([
      { from: 'petrel-garden-bed.ccc_1.webp', to: named('garden-bed', 360, bytes['petrel-garden-bed.ccc_1.webp']), id: 'garden-bed', width: 360 },
      { from: 'petrel-garden-bed.ccc_2.webp', to: named('garden-bed', 800, bytes['petrel-garden-bed.ccc_2.webp']), id: 'garden-bed', width: 800 },
      { from: 'petrel-garden-bed.ccc_3.webp', to: named('garden-bed', 1200, bytes['petrel-garden-bed.ccc_3.webp']), id: 'garden-bed', width: 1200 },
      { from: 'petrel-hero.aaa_1.webp', to: named('hero', 360, bytes['petrel-hero.aaa_1.webp']), id: 'hero', width: 360 },
      { from: 'petrel-hero.aaa_2.webp', to: named('hero', 1600, bytes['petrel-hero.aaa_2.webp']), id: 'hero', width: 1600 },
      { from: 'petrel-pool.bbb_1.webp', to: named('pool', 360, bytes['petrel-pool.bbb_1.webp']), id: 'pool', width: 360 },
      { from: 'petrel-pool.bbb_2.webp', to: named('pool', 800, bytes['petrel-pool.bbb_2.webp']), id: 'pool', width: 800 },
    ]);
  });

  it('measures a file that is only linked to, since no srcset gives its width', () => {
    const { pages, read } = site();
    const linked = planPort(pages, read).copies.find((copy) => copy.from === 'petrel-garden-bed.ccc_3.webp');
    expect(linked?.width).toBe(1200);
  });

  it('writes down each photo, its size, its cuts and the tag of each cut, in order', () => {
    const { pages, read, bytes } = site();
    const { manifest } = planPort(pages, read);
    expect(manifest).toEqual({
      photos: {
        'garden-bed': { width: 1600, height: 1067, cuts: [360, 800, 1200], tags: ['ccc_1', 'ccc_2', 'ccc_3'].map((part) => tag(bytes[`petrel-garden-bed.${part}.webp`])) },
        hero: { width: 1600, height: 1067, cuts: [360, 1600], tags: ['aaa_1', 'aaa_2'].map((part) => tag(bytes[`petrel-hero.${part}.webp`])) },
        pool: { width: 1000, height: 1500, cuts: [360, 800], tags: ['bbb_1', 'bbb_2'].map((part) => tag(bytes[`petrel-pool.${part}.webp`])) },
      },
    });
    expect(Object.keys(manifest.photos)).toEqual(['garden-bed', 'hero', 'pool']);
  });

  it('leaves out a photo no page shows', () => {
    const { pages, read } = site();
    const files = { ...site().bytes, 'petrel-hammock.ddd_1.webp': lossy(360, 240) };
    const plan = planPort(pages, (file) => files[file] ?? read(file));
    expect(plan.copies.map((copy) => copy.id)).not.toContain('hammock');
    expect(Object.keys(plan.manifest.photos)).not.toContain('hammock');
  });

  it('refuses a file whose real width is not the one its srcset gives', () => {
    const { pages, bytes } = site();
    bytes['petrel-pool.bbb_2.webp'] = lossy(799, 1200);
    expect(() => planPort(pages, (file) => bytes[file])).toThrow(/petrel-pool\.bbb_2\.webp.*800.*799/);
  });

  it('refuses two different files for one cut of one photo', () => {
    const { pages, bytes } = site();
    pages.push({ name: 'rates/index.html', html: '<img srcset="/_astro/petrel-pool.zzz_9.webp 800w" width="1000" height="1500">' });
    bytes['petrel-pool.zzz_9.webp'] = lossy(800, 1200, 7);
    expect(() => planPort(pages, (file) => bytes[file])).toThrow(/pool.*800.*petrel-pool\.bbb_2\.webp.*petrel-pool\.zzz_9\.webp/);
  });

  it('takes two files for one cut when they are the same bytes', () => {
    const { pages, bytes } = site();
    pages.push({ name: 'rates/index.html', html: '<img srcset="/_astro/petrel-pool.zzz_9.webp 800w" width="1000" height="1500">' });
    bytes['petrel-pool.zzz_9.webp'] = lossy(800, 1200);
    const pool = planPort(pages, (file) => bytes[file]).copies.filter((copy) => copy.id === 'pool' && copy.width === 800);
    expect(pool).toEqual([{ from: 'petrel-pool.bbb_2.webp', to: named('pool', 800, bytes['petrel-pool.bbb_2.webp']), id: 'pool', width: 800 }]);
  });

  it('refuses a photo whose size no page gives', () => {
    const pages = [{ name: 'index.html', html: '<a href="/_astro/petrel-way.eee_1.webp">The way in</a>' }];
    expect(() => planPort(pages, () => lossy(1600, 900))).toThrow(/way.*size/);
  });

  it('refuses a cut wider than the photo it was cut from', () => {
    const pages = [{ name: 'index.html', html: '<img srcset="/_astro/petrel-pool.bbb_2.webp 1200w" width="1000" height="1500">' }];
    expect(() => planPort(pages, () => lossy(1200, 1800))).toThrow(/petrel-pool\.bbb_2\.webp.*1200.*1000/);
  });

  it('says which page a mistake is on', () => {
    const pages = [{ name: 'stay/index.html', html: '<img src="/_astro/petrel-hammock.B4vOz36_.jpg" width="1" height="1">' }];
    expect(() => planPort(pages, () => lossy(1, 1))).toThrow(/stay\/index\.html/);
  });

  it('refuses a site with no pages or no photos, rather than writing an empty list', () => {
    expect(() => planPort([], () => lossy(1, 1))).toThrow(/no pages/);
    expect(() => planPort([{ name: 'index.html', html: '<p>No photos here.</p>' }], () => lossy(1, 1))).toThrow(/no Petrel Point photos/);
  });

  it.each([[null], [undefined], ['index.html'], [{}]])('refuses %j, which is not a list of pages', (value) => {
    expect(() => planPort(value, () => lossy(1, 1))).toThrow(TypeError);
  });

  it('refuses a reader that is not a function', () => {
    expect(() => planPort(site().pages, null)).toThrow(TypeError);
  });
});

describe('formatManifest', () => {
  it('writes one photo to a line, ending with a line break', () => {
    const { pages, read } = site();
    const text = formatManifest({
      photos: {
        'garden-bed': { width: 1600, height: 1067, cuts: [360, 800, 1200], tags: ['0a1b2c3d', '4e5f6071', '8293a4b5'] },
        hero: { width: 1600, height: 1067, cuts: [360, 1600], tags: ['c6d7e8f9', '00112233'] },
        pool: { width: 1000, height: 1500, cuts: [360, 800], tags: ['44556677', '8899aabb'] },
      },
    });
    expect(text).toBe(
      [
        '{',
        '  "photos": {',
        '    "garden-bed": { "width": 1600, "height": 1067, "cuts": [360, 800, 1200], "tags": ["0a1b2c3d", "4e5f6071", "8293a4b5"] },',
        '    "hero": { "width": 1600, "height": 1067, "cuts": [360, 1600], "tags": ["c6d7e8f9", "00112233"] },',
        '    "pool": { "width": 1000, "height": 1500, "cuts": [360, 800], "tags": ["44556677", "8899aabb"] }',
        '  }',
        '}',
        '',
      ].join('\n'),
    );
    expect(formatManifest(planPort(pages, read).manifest)).toBe(formatManifest(JSON.parse(formatManifest(planPort(pages, read).manifest))));
  });
});

describe('portPhotos', () => {
  const made = [];
  afterEach(() => {
    for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  const put = (file, content) => {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  };

  /** The made-up site written out as an Astro project, and an empty folder to port it into. */
  function onDisk() {
    const root = mkdtempSync(join(tmpdir(), 'port-photos-'));
    made.push(root);
    const astroDir = join(root, 'astro');
    const repoDir = join(root, 'repo');
    const { pages, bytes } = site();
    for (const page of pages) put(join(astroDir, 'dist/samples/petrel-point', page.name), page.html);
    for (const [name, content] of Object.entries(bytes)) put(join(astroDir, 'dist/_astro', name), content);
    // Files the pages never name: a stale cut, the two unused photos, another sample's page and photo.
    put(join(astroDir, 'dist/_astro/petrel-garden-bed.ccc_old.webp'), lossy(800, 533, 9));
    put(join(astroDir, 'dist/_astro/petrel-hammock.B4vOz36_.jpg'), 'hammock');
    put(join(astroDir, 'dist/_astro/lantana-room.fff_1.webp'), lossy(480, 320));
    put(join(astroDir, 'dist/samples/lantana/index.html'), '<img src="/_astro/lantana-room.fff_1.webp" width="480" height="320">');
    for (const id of ['hero', 'pool', 'garden-bed', 'hammock', 'terrace']) put(join(astroDir, 'src/assets/photos', `petrel-${id}.jpg`), `jpeg of ${id}`);
    mkdirSync(repoDir);
    return { astroDir, repoDir, bytes };
  }

  it('copies the cuts under their new names, and nothing else', () => {
    const { astroDir, repoDir, bytes } = onDisk();
    portPhotos({ astroDir, repoDir });
    expect(readdirSync(join(repoDir, 'public/photos')).sort()).toEqual(
      [
        named('garden-bed', 1200, bytes['petrel-garden-bed.ccc_3.webp']),
        named('garden-bed', 360, bytes['petrel-garden-bed.ccc_1.webp']),
        named('garden-bed', 800, bytes['petrel-garden-bed.ccc_2.webp']),
        named('hero', 1600, bytes['petrel-hero.aaa_2.webp']),
        named('hero', 360, bytes['petrel-hero.aaa_1.webp']),
        named('pool', 360, bytes['petrel-pool.bbb_1.webp']),
        named('pool', 800, bytes['petrel-pool.bbb_2.webp']),
      ].sort(),
    );
    const big = bytes['petrel-garden-bed.ccc_3.webp'];
    expect(readFileSync(join(repoDir, 'public/photos', named('garden-bed', 1200, big)))).toEqual(big);
    expect(readFileSync(join(repoDir, 'public/photos', named('pool', 800, bytes['petrel-pool.bbb_2.webp'])))).toEqual(bytes['petrel-pool.bbb_2.webp']);
  });

  it('keeps the photo each cut was made from outside the folder the site serves, and only for photos in use', () => {
    const { astroDir, repoDir } = onDisk();
    portPhotos({ astroDir, repoDir });
    expect(readdirSync(join(repoDir, 'assets/source')).sort()).toEqual(['petrel-garden-bed.jpg', 'petrel-hero.jpg', 'petrel-pool.jpg']);
    expect(readFileSync(join(repoDir, 'assets/source/petrel-hero.jpg'), 'utf8')).toBe('jpeg of hero');
    expect(existsSync(join(repoDir, 'public/assets'))).toBe(false);
  });

  it('writes the list of photos', () => {
    const { astroDir, repoDir, bytes } = onDisk();
    portPhotos({ astroDir, repoDir });
    const text = readFileSync(join(repoDir, 'src/lib/photos.manifest.json'), 'utf8');
    expect(JSON.parse(text).photos.pool).toEqual({ width: 1000, height: 1500, cuts: [360, 800], tags: [tag(bytes['petrel-pool.bbb_1.webp']), tag(bytes['petrel-pool.bbb_2.webp'])] });
    expect(text).toBe(formatManifest(JSON.parse(text)));
  });

  it('says what it did', () => {
    const { astroDir, repoDir } = onDisk();
    expect(portPhotos({ astroDir, repoDir })).toEqual({ pages: 2, photos: 3, cuts: 7, sources: 3, removed: [] });
  });

  it('clears out photos left from an earlier run that the site no longer shows', () => {
    const { astroDir, repoDir } = onDisk();
    put(join(repoDir, 'public/photos/petrel-hammock-800.webp'), lossy(800, 533));
    put(join(repoDir, 'assets/source/petrel-hammock.jpg'), 'hammock');
    put(join(repoDir, 'public/photos/keep-me.txt'), 'not a photo of ours');
    const done = portPhotos({ astroDir, repoDir });
    expect(done.removed).toEqual(['assets/source/petrel-hammock.jpg', 'public/photos/petrel-hammock-800.webp']);
    expect(existsSync(join(repoDir, 'public/photos/petrel-hammock-800.webp'))).toBe(false);
    expect(existsSync(join(repoDir, 'assets/source/petrel-hammock.jpg'))).toBe(false);
    expect(existsSync(join(repoDir, 'public/photos/keep-me.txt'))).toBe(true);
  });

  it('clears out the earlier file of a photo that has changed, and files under the old plain names', () => {
    const { astroDir, repoDir, bytes } = onDisk();
    put(join(repoDir, 'public/photos/petrel-pool-800.webp'), bytes['petrel-pool.bbb_2.webp']);
    put(join(repoDir, 'public/photos/petrel-pool-800.00000000.webp'), lossy(800, 1200, 3));
    const done = portPhotos({ astroDir, repoDir });
    expect(done.removed).toEqual(['public/photos/petrel-pool-800.00000000.webp', 'public/photos/petrel-pool-800.webp']);
    expect(readdirSync(join(repoDir, 'public/photos')).filter((name) => name.startsWith('petrel-pool-800'))).toEqual([named('pool', 800, bytes['petrel-pool.bbb_2.webp'])]);
  });

  it('writes the new files before it takes any old one away', () => {
    const { astroDir, repoDir } = onDisk();
    put(join(repoDir, 'public/photos/petrel-hammock-800.webp'), lossy(800, 533));
    // The list cannot be written: a folder is in its place. The run fails after the photos are written.
    mkdirSync(join(repoDir, 'src/lib/photos.manifest.json'), { recursive: true });
    expect(() => portPhotos({ astroDir, repoDir })).toThrow();
    expect(existsSync(join(repoDir, 'public/photos/petrel-hammock-800.webp'))).toBe(true);
    expect(readdirSync(join(repoDir, 'public/photos'))).toHaveLength(8);
  });

  it('gives the same result when run twice', () => {
    const { astroDir, repoDir } = onDisk();
    portPhotos({ astroDir, repoDir });
    const first = readFileSync(join(repoDir, 'src/lib/photos.manifest.json'), 'utf8');
    expect(portPhotos({ astroDir, repoDir }).removed).toEqual([]);
    expect(readFileSync(join(repoDir, 'src/lib/photos.manifest.json'), 'utf8')).toBe(first);
  });

  it('writes nothing when a photo has no source file', () => {
    const { astroDir, repoDir } = onDisk();
    rmSync(join(astroDir, 'src/assets/photos/petrel-pool.jpg'));
    expect(() => portPhotos({ astroDir, repoDir })).toThrow(/petrel-pool\.jpg/);
    expect(existsSync(join(repoDir, 'public'))).toBe(false);
    expect(existsSync(join(repoDir, 'src'))).toBe(false);
  });

  it('writes nothing when a cut the pages name is missing', () => {
    const { astroDir, repoDir } = onDisk();
    rmSync(join(astroDir, 'dist/_astro/petrel-hero.aaa_2.webp'));
    expect(() => portPhotos({ astroDir, repoDir })).toThrow(/petrel-hero\.aaa_2\.webp/);
    expect(existsSync(join(repoDir, 'public'))).toBe(false);
  });

  it('refuses a folder with no built Petrel Point pages', () => {
    const { repoDir } = onDisk();
    const empty = mkdtempSync(join(tmpdir(), 'port-photos-empty-'));
    made.push(empty);
    expect(() => portPhotos({ astroDir: empty, repoDir })).toThrow(/dist/);
  });

  it.each([[undefined], [null], [{}], [{ astroDir: 'a' }], [{ repoDir: 'b' }], [{ astroDir: 1, repoDir: 2 }]])('refuses %j, which does not name both folders', (value) => {
    expect(() => portPhotos(value)).toThrow(TypeError);
  });
});
