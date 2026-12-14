import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { type Picture, decodePng, encodePng } from './png';

// The picture-by-picture comparison with the earlier (Astro) site: every one
// of the ten pages, at 1440 and at 390 wide, is photographed the way the
// reference pictures were and laid over its reference.
//
// The reference pictures are not in this repo. They are in the folder named
// by PETREL_BASELINES, or ../petrel-point-baselines beside the repo, with a
// README that says how they were made. This test only ever reads them.
//
// How they were made, and so how the pictures here are made: the installed
// Google Chrome, reduced motion, the page clock fixed at 10:00 on Monday
// 7 December 2026 (local time), the whole page scrolled through once so every
// photo that waits is in, then one full-page picture.
//
// What counts as the same (risk R10 in the project pack): the reference
// pictures themselves differ a little from run to run inside photos, by up to
// 16 of 255 in one colour channel across tens of thousands of pixels. So a
// pixel inside a photo may differ by up to PHOTO_TOLERANCE, and a pixel
// anywhere else by up to TOLERANCE. What is left over is counted, and the
// count must stay inside the limits below.

const BASELINES = resolve(process.env.PETREL_BASELINES ?? join(process.cwd(), '..', 'petrel-point-baselines'));
// Where the new picture and the picture of the differences are saved, for a person to look at.
const SAVED = join(process.cwd(), 'test-results', 'parity');

/** How far one colour channel of a pixel may be from the reference, outside a photo. */
const TOLERANCE = 8;
/** The same, inside a photo. The reference pictures differ from each other by up to 16 there. */
const PHOTO_TOLERANCE = 32;
// Measured on 13 December 2026 in Chrome 158, the browser the reference pictures were taken in: on all twenty
// pictures no pixel outside a photo differed at all, and inside photos the largest difference was 16. So the
// limits are tight. A newer Chrome may draw letters a shade differently; if that is all a failure shows, the
// reference pictures need taking again in that Chrome, not these limits loosening.
/** The share of the pixels outside photos that may differ by more than TOLERANCE. */
const MOST_OUTSIDE = 0;
/** The share of the pixels inside photos that may differ by more than PHOTO_TOLERANCE. */
const MOST_IN_PHOTOS = 0.001;

// The reference pictures were taken in the installed Google Chrome with reduced motion on. A browser is chosen
// for a whole file, so the two small tests of the reader run in it too.
test.use({ channel: 'chrome', reducedMotion: 'reduce' });

const PAGES: [name: string, path: string][] = [
  ['home', '/'],
  ['stay', '/stay/'],
  ['garden-1', '/stay/garden-1/'],
  ['garden-2', '/stay/garden-2/'],
  ['studio-1', '/stay/studio-1/'],
  ['studio-2', '/stay/studio-2/'],
  ['almond', '/stay/almond/'],
  ['petrel-house', '/stay/petrel-house/'],
  ['rates', '/rates/'],
  ['location', '/location/'],
];

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface Compared {
  outside: number;
  inPhotos: number;
  pixelsOutside: number;
  pixelsInPhotos: number;
  /** The largest difference in one channel, outside photos and inside them. */
  worstOutside: number;
  worstInPhotos: number;
  /** The smallest box that holds every pixel outside a photo that differs. */
  where: Box | null;
  diff: Picture;
}

/** Lays one picture over the other. Both must be the same size. */
function compare(reference: Picture, now: Picture, photos: Box[]): Compared {
  const { width, height } = reference;
  const inPhoto = new Uint8Array(width * height);
  for (const box of photos) {
    for (let y = Math.max(0, box.top); y < Math.min(height, box.bottom); y += 1) inPhoto.fill(1, y * width + Math.max(0, box.left), y * width + Math.min(width, box.right));
  }
  const diff = new Uint8Array(width * height * 4);
  const found: Compared = { outside: 0, inPhotos: 0, pixelsOutside: 0, pixelsInPhotos: 0, worstOutside: 0, worstInPhotos: 0, where: null, diff: { width, height, data: diff } };
  for (let pixel = 0; pixel < width * height; pixel += 1) {
    const at = pixel * 4;
    const [r, g, b] = [now.data[at] ?? 0, now.data[at + 1] ?? 0, now.data[at + 2] ?? 0];
    const apart = Math.max(Math.abs(r - (reference.data[at] ?? 0)), Math.abs(g - (reference.data[at + 1] ?? 0)), Math.abs(b - (reference.data[at + 2] ?? 0)));
    const photo = inPhoto[pixel] === 1;
    if (photo) {
      found.pixelsInPhotos += 1;
      if (apart > found.worstInPhotos) found.worstInPhotos = apart;
    } else {
      found.pixelsOutside += 1;
      if (apart > found.worstOutside) found.worstOutside = apart;
    }
    const differs = apart > (photo ? PHOTO_TOLERANCE : TOLERANCE);
    if (differs && photo) found.inPhotos += 1;
    if (differs && !photo) {
      found.outside += 1;
      const [x, y] = [pixel % width, Math.floor(pixel / width)];
      const box = (found.where ??= { left: x, top: y, right: x + 1, bottom: y + 1 });
      box.left = Math.min(box.left, x);
      box.top = Math.min(box.top, y);
      box.right = Math.max(box.right, x + 1);
      box.bottom = Math.max(box.bottom, y + 1);
    }
    // The picture of the differences: the page washed out, red where it differs, orange where a photo does.
    const pale = 255 - Math.round((255 - (r * 0.3 + g * 0.59 + b * 0.11)) * 0.25);
    diff[at] = differs ? 255 : pale;
    diff[at + 1] = differs ? (photo ? 140 : 0) : pale;
    diff[at + 2] = differs ? 0 : pale;
    diff[at + 3] = 255;
  }
  return found;
}

/** The same steps the reference pictures were taken with (capture.mjs in the baselines folder). */
async function photograph(page: Page, path: string): Promise<{ picture: Buffer; photos: Box[] }> {
  await page.clock.setFixedTime(new Date('2026-12-07T10:00:00'));
  const response = await page.goto(path, { waitUntil: 'networkidle' });
  expect(response!.status()).toBe(200);
  await page.waitForTimeout(250);
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < height; y += 700) {
    await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), y);
    await page.waitForTimeout(60);
  }
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => [...document.images].filter((img) => img.getClientRects().length > 0 && (!img.complete || img.naturalWidth === 0)).map((img) => img.currentSrc || img.src))).toEqual([]);

  // Where the photos are, in the pixels of the picture.
  const photos = await page.evaluate(() => {
    const scale = window.devicePixelRatio;
    return [...document.images]
      .filter((img) => img.getClientRects().length > 0)
      .map((img) => {
        const edge = img.getBoundingClientRect();
        return {
          left: Math.floor((edge.left + window.scrollX) * scale),
          top: Math.floor((edge.top + window.scrollY) * scale),
          right: Math.ceil((edge.right + window.scrollX) * scale),
          bottom: Math.ceil((edge.bottom + window.scrollY) * scale),
        };
      });
  });
  return { picture: await page.screenshot({ fullPage: true }), photos };
}

test.describe('the PNG reader the comparison stands on', () => {
  test('reads back what it wrote, and reads a browser screenshot at its real size', async ({ page }) => {
    const small: Picture = { width: 3, height: 2, data: Uint8Array.from([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255, 1, 2, 3, 255, 250, 251, 252, 255, 9, 8, 7, 255]) };
    const back = decodePng(encodePng(small));
    expect([back.width, back.height, [...back.data]]).toEqual([3, 2, [...small.data]]);

    // A browser's own file (filtered rows, RGB or RGBA) reads to the size and the colours that were drawn.
    await page.goto('/rates/');
    const shot = decodePng(await page.locator('.sample-strip').screenshot());
    const edge = await page.locator('.sample-strip').boundingBox();
    const scale = await page.evaluate(() => window.devicePixelRatio);
    expect([shot.width, shot.height]).toEqual([Math.round(edge!.width * scale), Math.round(edge!.height * scale)]);
    const again = decodePng(encodePng(shot));
    expect(Buffer.from(again.data).equals(Buffer.from(shot.data))).toBe(true);
    expect(() => decodePng(Buffer.from('not a picture'))).toThrow('Not a PNG file');
  });

  test('the comparison finds a change outside a photo, and allows a small shift inside one', () => {
    const flat = (value: number): Picture => ({ width: 10, height: 10, data: new Uint8Array(400).fill(value) });
    const photo: Box = { left: 0, top: 0, right: 5, bottom: 10 };
    const same = compare(flat(100), flat(100 + TOLERANCE), [photo]);
    expect([same.outside, same.inPhotos, same.pixelsOutside, same.pixelsInPhotos, same.where]).toEqual([0, 0, 50, 50, null]);
    const shifted = compare(flat(100), flat(100 + PHOTO_TOLERANCE), [photo]);
    expect([shifted.outside, shifted.inPhotos, shifted.worstOutside]).toEqual([50, 0, PHOTO_TOLERANCE]);
    expect(shifted.where).toEqual({ left: 5, top: 0, right: 10, bottom: 10 });
    const changed = compare(flat(100), flat(100 + PHOTO_TOLERANCE + 1), [photo]);
    expect([changed.outside, changed.inPhotos]).toEqual([50, 50]);
  });
});

test.describe('the same look as the reference pictures', () => {
  for (const [name, path] of PAGES) {
    test(`${path} looks the same as its reference picture`, async ({ page }, testInfo) => {
      test.skip(!existsSync(BASELINES), `The reference pictures are not on this machine (looked in ${BASELINES}). Set PETREL_BASELINES to their folder.`);
      const width = testInfo.project.name === 'mobile' ? 390 : 1440;
      const file = `${name}-${width}.png`;
      const reference = decodePng(readFileSync(join(BASELINES, file)));

      const { picture, photos } = await photograph(page, path);
      const now = decodePng(picture);
      mkdirSync(SAVED, { recursive: true });
      writeFileSync(join(SAVED, `${name}-${width}-now.png`), picture);

      const size = `${now.width}x${now.height}`;
      const was = `${reference.width}x${reference.height}`;
      if (size !== was) {
        // Not the same size, so nothing lines up below the first place they part. Say so, and save both to look at.
        writeFileSync(join(SAVED, `${name}-${width}-reference.png`), readFileSync(join(BASELINES, file)));
      }
      expect(size, `${file}: the page is ${size} and its reference is ${was}. Both are saved in ${SAVED}`).toBe(was);

      const found = compare(reference, now, photos);
      const diffFile = join(SAVED, `${name}-${width}-diff.png`);
      const line =
        `${file}: ${found.outside} of ${found.pixelsOutside} pixels outside photos differ by more than ${TOLERANCE} (largest difference ${found.worstOutside}), ` +
        `${found.inPhotos} of ${found.pixelsInPhotos} inside photos by more than ${PHOTO_TOLERANCE} (largest ${found.worstInPhotos})` +
        (found.where ? `; outside photos they are within x ${found.where.left}-${found.where.right}, y ${found.where.top}-${found.where.bottom}` : '');
      testInfo.annotations.push({ type: 'parity', description: line });
      console.log(line);
      if (found.outside > 0 || found.inPhotos > 0) writeFileSync(diffFile, encodePng(found.diff));

      expect(found.outside / Math.max(1, found.pixelsOutside), `${line}. Picture of the differences: ${diffFile}`).toBeLessThanOrEqual(MOST_OUTSIDE);
      expect(found.inPhotos / Math.max(1, found.pixelsInPhotos), `${line}. Picture of the differences: ${diffFile}`).toBeLessThanOrEqual(MOST_IN_PHOTOS);
    });
  }
});
