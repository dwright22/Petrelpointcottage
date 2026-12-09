/**
 * The Petrel Point photo files. Each photo was cut to a few widths as WebP
 * and is served from /photos/ as petrel-<photo>-<width>.<tag>.webp, where the
 * tag comes from the file's own bytes. A photo that changes gets a new
 * address, so the host tells browsers to keep each one for a year. The list
 * of photos, their cuts and their tags is ./photos.manifest.json, written by
 * scripts/port-photos.mjs. The words that describe each photo are in ./site,
 * keyed by the same names.
 *
 * Every photo is by Ksu&Eli Studio on Pexels. None shows a person, a
 * reflection of a person or words that can be read. `sea` and `way` are 1600
 * by 900 crops of tall photos.
 */
import manifest from './photos.manifest.json';

/** A photo that has files to show. */
export type PortedPhotoId = keyof typeof manifest.photos;

interface Listed {
  /** The size of the whole photo, for the width and height of an img tag. */
  width: number;
  height: number;
  /** The widths it was cut to, narrowest first. */
  cuts: number[];
  /** The tag in the name of each cut's file, in the same order. */
  tags: string[];
}

const LISTED: Record<PortedPhotoId, Listed> = manifest.photos;

export const PHOTO_IDS = Object.keys(LISTED) as PortedPhotoId[];

/**
 * The widths the site's photos are cut to. A photo is never made wider than
 * its file. The 1600 cut is only for a photo that runs the full width of the
 * window (the top of the home page and its photo chapters), and is only given
 * when a slot asks for it with `upTo`.
 */
export const WIDTHS: readonly number[] = [360, 480, 800, 1200, 1600];

export interface PhotoSet {
  /** The widest cut, for browsers that do not read srcset and for the link to the big photo. */
  src: string;
  srcset: string;
  /** The size of the whole photo. */
  width: number;
  height: number;
}

export function isPhotoId(value: unknown): value is PortedPhotoId {
  return typeof value === 'string' && Object.hasOwn(LISTED, value);
}

function url(id: PortedPhotoId, cut: number): string {
  const { cuts, tags } = LISTED[id];
  const tag = tags[cuts.indexOf(cut)];
  if (tag === undefined) throw new Error(`the photo "${id}" has no tag for its ${cut} cut. Run scripts/port-photos.mjs again.`);
  return `/photos/petrel-${id}-${cut}.${tag}.webp`;
}

/**
 * One photo, ready for an img tag. `upTo` leaves out the widths a small slot
 * never needs. A slot that asks for a cut that was not brought over is an
 * error here, at build time, so a page never shows a smaller photo unnoticed.
 */
export function photoSet(id: PortedPhotoId, upTo = 1200): PhotoSet {
  if (!isPhotoId(id)) throw new Error(`${JSON.stringify(id)} is not a photo on the site`);
  if (!WIDTHS.includes(upTo)) throw new RangeError(`${JSON.stringify(upTo)} is not a width photos are cut to (${WIDTHS.join(', ')})`);
  const { width, height, cuts } = LISTED[id];
  const wanted = WIDTHS.filter((cut) => cut <= upTo && cut <= width);
  const missing = wanted.filter((cut) => !cuts.includes(cut));
  if (missing.length > 0) {
    throw new Error(`the photo "${id}" has no ${missing.join(' or ')} cut. Its cuts are ${cuts.join(', ')}. Ask for a smaller one with upTo, or cut it again from assets/source.`);
  }
  const widest = wanted.at(-1);
  if (widest === undefined) throw new Error(`the photo "${id}" is narrower than every cut`);
  return { src: url(id, widest), srcset: wanted.map((cut) => `${url(id, cut)} ${cut}w`).join(', '), width, height };
}
