/**
 * Petrel Point Cottages: the one sum behind the photo viewer. It lives on its
 * own so the browser script can use it without loading the site's data.
 */

/**
 * The photo to show after stepping forwards (1) or back (-1) from this one,
 * going round at both ends. Anything that is not a photo in the gallery
 * starts again at the first one.
 */
export function stepPhoto(index: number, step: number, count: number): number {
  if (!Number.isInteger(count) || count < 1) return 0;
  if (!Number.isInteger(index) || index < 0 || index >= count || !Number.isInteger(step)) return 0;
  return (((index + step) % count) + count) % count;
}
