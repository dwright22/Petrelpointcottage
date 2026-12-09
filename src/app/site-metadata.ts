import type { Metadata, Viewport } from 'next';

/** The line every page description ends with, so a search result or a shared link says what the site is. */
const SAMPLE_LINE = 'A sample guesthouse site by Paceline Studio.';

/**
 * The two font files every page asks for early, before the stylesheet that
 * names them has been read. The same addresses as the @font-face rules in
 * src/styles/petrel.css.
 */
export const FONT_PRELOADS: readonly string[] = ['/fonts/hanken-grotesk/HankenGrotesk-Variable.woff2', '/fonts/cormorant-garamond/CormorantGaramond-Variable.woff2'];

/** The colour of the browser bar: the page colour, --color-shell in the stylesheet. */
export const siteViewport: Viewport = { themeColor: '#faf5ec' };

/**
 * The head of one page. The site is a sample for a made-up business, so every
 * page stays out of search engines and every description says it is a sample.
 */
export function pageMetadata(title: string, description: string): Metadata {
  if (title.trim() === '') throw new Error('a page needs a title');
  if (!description.endsWith(SAMPLE_LINE)) throw new Error(`the description of "${title}" must end with "${SAMPLE_LINE}"`);
  return {
    title,
    description,
    robots: { index: false },
    icons: { icon: [{ url: '/favicon.svg', type: 'image/svg+xml' }] },
  };
}
