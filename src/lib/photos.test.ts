import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { contentTag, webpSize } from '../../scripts/port-photos.mjs';
import manifest from './photos.manifest.json';
import { PHOTO_IDS, WIDTHS, isPhotoId, photoSet, type PortedPhotoId } from './photos';

const dir = (path: string): string => fileURLToPath(new URL(`../../${path}/`, import.meta.url));
const PHOTOS_DIR = dir('public/photos');
const SOURCES_DIR = dir('assets/source');

const KB = 1024;
const bytesOf = (name: string): number => statSync(PHOTOS_DIR + name).size;

/** The file one cut of a photo is served from: its photo, its width and the tag of its bytes. */
function fileOf(id: PortedPhotoId, cut: number): string {
  const { cuts, tags } = manifest.photos[id];
  const tag = tags[cuts.indexOf(cut)];
  if (tag === undefined) throw new Error(`the photo "${id}" has no ${cut} cut`);
  return `petrel-${id}-${cut}.${tag}.webp`;
}
const address = (id: PortedPhotoId, cut: number): string => `/photos/${fileOf(id, cut)}`;

/**
 * Every photo the site shows, with the widest cut any place on the site asks
 * for. The home page top runs the full window (hero on wide windows, pool on
 * a phone), as do its two photo chapters (sea, way). A photo of a place opens
 * at up to 1200 from its gallery. The lounge and the path are only ever small.
 */
const WIDEST: Record<PortedPhotoId, number> = {
  hero: 1600,
  sea: 1600,
  way: 1600,
  table: 1200,
  'garden-bed': 1200,
  'garden-doors': 1200,
  'studio-living': 1200,
  'house-front': 1200,
  pool: 800,
  balcony: 800,
  'garden-bedside': 800,
  'garden-daybed': 800,
  'studio-bench': 800,
  'studio-chaise': 800,
  'almond-cottage': 800,
  'almond-porch': 800,
  'almond-living': 800,
  'house-deck': 800,
  'house-living': 800,
  lounge: 480,
  path: 480,
};
const USED = Object.keys(WIDEST) as PortedPhotoId[];

/** The photo at the top of the home page: `pool` on a phone, `hero` on a wide window. */
const TOP_PHONE: PortedPhotoId = 'pool';
const TOP_WIDE: PortedPhotoId = 'hero';

describe('the photos the site shows', () => {
  it('has every photo the site uses, and no other', () => {
    expect([...PHOTO_IDS].sort()).toEqual([...USED].sort());
    expect(Object.keys(manifest.photos)).toEqual([...PHOTO_IDS]);
  });

  it.each(USED)('%s has every cut up to the widest the site asks for', (id) => {
    const { width, cuts } = manifest.photos[id];
    expect(cuts).toEqual(WIDTHS.filter((cut) => cut <= WIDEST[id] && cut <= width));
  });

  it('has a 1600 cut of the three photos that run the full width of the window, and of no other', () => {
    const full = USED.filter((id) => manifest.photos[id].cuts.includes(1600));
    expect(full.sort()).toEqual(['hero', 'sea', 'way']);
  });

  it('leaves out the two photos no page shows', () => {
    for (const unused of ['hammock', 'terrace']) {
      expect(isPhotoId(unused)).toBe(false);
      for (const folder of ['public', 'assets']) {
        const found = readdirSync(dir(folder), { recursive: true }).filter((name) => String(name).includes(unused));
        expect(found).toEqual([]);
      }
    }
  });

  it('holds exactly the files in the list', () => {
    const listed = USED.flatMap((id) => manifest.photos[id].cuts.map((cut) => fileOf(id, cut)));
    expect(readdirSync(PHOTOS_DIR).sort()).toEqual(listed.sort());
    expect(listed).toHaveLength(72);
  });

  it.each(USED)('%s: each file is a WebP of the width in its name, in the shape of the photo', (id) => {
    const { width, height, cuts } = manifest.photos[id];
    for (const cut of cuts) {
      const size = webpSize(readFileSync(PHOTOS_DIR + fileOf(id, cut)));
      expect(size.width).toBe(cut);
      expect(Math.abs(size.height - (cut * height) / width)).toBeLessThanOrEqual(1);
    }
  });

  it.each(USED)('%s: each file carries the tag of its own bytes in its name, so a changed photo gets a new address', (id) => {
    const { cuts, tags } = manifest.photos[id];
    expect(tags).toHaveLength(cuts.length);
    for (const [index, cut] of cuts.entries()) {
      expect(tags[index]).toMatch(/^[0-9a-f]{8}$/);
      expect(contentTag(readFileSync(PHOTOS_DIR + fileOf(id, cut)))).toBe(tags[index]);
    }
  });

  it.each(USED)('%s: the photo it was cut from is kept, where the site does not serve it', (id) => {
    const source = readFileSync(`${SOURCES_DIR}petrel-${id}.jpg`);
    expect([source[0], source[1], source[2]]).toEqual([0xff, 0xd8, 0xff]);
  });

  it('keeps no other source photo, and serves no JPEG', () => {
    expect(readdirSync(SOURCES_DIR).sort()).toEqual(USED.map((id) => `petrel-${id}.jpg`).sort());
    const served = readdirSync(dir('public'), { recursive: true }).filter((name) => /\.jpe?g$/i.test(String(name)));
    expect(served).toEqual([]);
  });
});

describe('photo budgets', () => {
  it('the photo at the top of the home page is at most 150 KB on a phone', () => {
    for (const cut of manifest.photos[TOP_PHONE].cuts) {
      const bytes = bytesOf(fileOf(TOP_PHONE, cut));
      expect(bytes, `petrel-${TOP_PHONE}-${cut} is ${Math.round(bytes / KB)} KB`).toBeLessThanOrEqual(150 * KB);
    }
  });

  it('the photo at the top of the home page is at most 280 KB at its 1600 cut', () => {
    const bytes = bytesOf(fileOf(TOP_WIDE, 1600));
    expect(bytes, `petrel-${TOP_WIDE}-1600 is ${Math.round(bytes / KB)} KB`).toBeLessThanOrEqual(280 * KB);
  });

  it('every other photo file is at most 180 KB', () => {
    const others = readdirSync(PHOTOS_DIR).filter((name) => name !== fileOf(TOP_WIDE, 1600));
    expect(others).toHaveLength(71);
    const over = others.filter((name) => bytesOf(name) > 180 * KB).map((name) => `${name} is ${Math.round(bytesOf(name) / KB)} KB`);
    expect(over).toEqual([]);
  });

  it('no photo file is empty', () => {
    expect(readdirSync(PHOTOS_DIR).filter((name) => bytesOf(name) < 1 * KB)).toEqual([]);
  });
});

describe('photoSet', () => {
  it('gives a photo ready for an img tag: the widest cut, every cut by width, and the size of the whole photo', () => {
    expect(photoSet('table')).toEqual({
      src: address('table', 1200),
      srcset: `${address('table', 360)} 360w, ${address('table', 480)} 480w, ${address('table', 800)} 800w, ${address('table', 1200)} 1200w`,
      width: 1600,
      height: 1067,
    });
  });

  it('leaves out the cuts a small slot never needs', () => {
    expect(photoSet('lounge', 480)).toEqual({
      src: address('lounge', 480),
      srcset: `${address('lounge', 360)} 360w, ${address('lounge', 480)} 480w`,
      width: 1600,
      height: 1067,
    });
    expect(photoSet('garden-bed', 800).src).toBe(address('garden-bed', 800));
    expect(photoSet('garden-bed', 360).srcset).toBe(`${address('garden-bed', 360)} 360w`);
  });

  it('names every file with its tag, in the shape the host is told to keep for a year', () => {
    for (const id of USED) {
      for (const part of photoSet(id, WIDEST[id]).srcset.split(', ')) {
        expect(part.startsWith(`/photos/petrel-${id}-`)).toBe(true);
        expect(part.slice(`/photos/petrel-${id}-`.length)).toMatch(/^\d+\.[0-9a-f]{8}\.webp \d+w$/);
      }
    }
  });

  it('gives the 1600 cut only when asked', () => {
    expect(photoSet('hero').src).toBe(address('hero', 1200));
    expect(photoSet('hero', 1600).src).toBe(address('hero', 1600));
    expect(photoSet('hero', 1600).srcset.split(', ')).toHaveLength(5);
  });

  it('never gives a cut wider than the photo', () => {
    expect(photoSet('pool')).toEqual(photoSet('pool', 800));
    expect(photoSet('pool', 1600).src).toBe(address('pool', 800));
    expect(photoSet('almond-cottage').src).toBe(address('almond-cottage', 800));
  });

  it.each(USED)('%s: every file it names is in the folder the site serves', (id) => {
    const set = photoSet(id, WIDEST[id]);
    const named = set.srcset.split(', ').map((part) => part.split(' ')[0] ?? '');
    expect(named).toContain(set.src);
    for (const url of named) {
      expect(url.startsWith('/photos/')).toBe(true);
      expect(bytesOf(url.slice('/photos/'.length))).toBeGreaterThan(0);
    }
  });

  it('refuses a slot wider than the cuts that were ported, rather than showing a smaller photo unnoticed', () => {
    expect(() => photoSet('path')).toThrow(/path.*800/);
    expect(() => photoSet('lounge', 800)).toThrow(/lounge.*800/);
    expect(() => photoSet('garden-bed', 1600)).toThrow(/garden-bed.*1600/);
  });

  it.each([['hammock'], ['terrace'], [''], ['Hero'], ['toString'], ['__proto__']])('refuses "%s", which is not a photo on the site', (id) => {
    expect(() => photoSet(id as PortedPhotoId)).toThrow(/not a photo/);
  });

  it.each([[null], [undefined], [42], [{}]])('refuses %j as a photo', (id) => {
    expect(() => photoSet(id as unknown as PortedPhotoId)).toThrow(/not a photo/);
  });

  it.each([[0], [-800], [500], [801], [Number.NaN], [Number.POSITIVE_INFINITY], ['800'], [null]])('refuses %j as the widest cut', (upTo) => {
    expect(() => photoSet('hero', upTo as number)).toThrow(RangeError);
  });
});

describe('isPhotoId', () => {
  it('knows the photos on the site', () => {
    expect(USED.every(isPhotoId)).toBe(true);
  });

  it.each([['hammock'], ['constructor'], [''], [null], [undefined], [7]])('says no to %j', (value) => {
    expect(isPhotoId(value)).toBe(false);
  });
});

describe('WIDTHS', () => {
  it('is the five widths the photos were cut to, narrowest first', () => {
    expect(WIDTHS).toEqual([360, 480, 800, 1200, 1600]);
  });
});
