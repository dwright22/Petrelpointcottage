import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { FONT_PRELOADS, siteViewport } from '../app/site-metadata';

// Vitest hands back an empty string for a stylesheet import, so the file is read from disk.
const css = readFileSync(new URL('./petrel.css', import.meta.url), 'utf8').replaceAll('\r', '');

const PUBLIC_DIR = fileURLToPath(new URL('../../public/', import.meta.url));
const FONTS_DIR = `${PUBLIC_DIR}fonts/`;
const KB = 1024;

/** The two fonts the site serves: the folder of each, its file, and the family the stylesheet names. */
const FONTS = [
  { folder: 'cormorant-garamond', file: 'CormorantGaramond-Variable.woff2', family: 'Cormorant Garamond' },
  { folder: 'hanken-grotesk', file: 'HankenGrotesk-Variable.woff2', family: 'Hanken Grotesk' },
] as const;

/** The value a theme token is given in the stylesheet. */
function token(name: string): string {
  const found = new RegExp(`--${name}:\\s*([^;]+);`).exec(css);
  if (!found?.[1]) throw new Error(`petrel.css has no --${name}`);
  return found[1].trim();
}

/** The declarations of every rule whose selector, or the last one in its list, is exactly this. */
function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const found = [...css.matchAll(new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`, 'g'))].map((match) => match[1] ?? '');
  if (found.length === 0) throw new Error(`petrel.css has no rule for ${selector}`);
  return found.join('\n');
}

/** WCAG relative luminance of a #rrggbb colour. */
function luminance(hex: string): number {
  const parts = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!parts) throw new Error(`not a six-digit colour: ${hex}`);
  const [r, g, b] = parts.slice(1).map((part) => {
    const value = Number.parseInt(part, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio of two #rrggbb colours. */
function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

const PALETTE = {
  shell: '#faf5ec',
  sand: '#efe4d0',
  ink: '#1b2b33',
  driftwood: '#5e5445',
  sea: '#0f4c5c',
  'sea-deep': '#0a3541',
  sun: '#f4c95d',
  line: '#d8c9ae',
} as const;

/** Every text-on-fill pair the stylesheet uses: [text, fill]. */
const TEXT_PAIRS: [string, string][] = [
  ['ink', 'shell'],
  ['ink', 'sand'],
  ['ink', 'white'],
  ['ink', 'sun'],
  ['driftwood', 'shell'],
  ['driftwood', 'sand'],
  ['driftwood', 'white'],
  ['sea', 'shell'],
  ['sea', 'sand'],
  ['sea', 'white'],
  ['white', 'sea'],
  ['white', 'sea-deep'],
  ['white', 'ink'],
  ['shell', 'sea-deep'],
  ['sand', 'sea-deep'],
  ['line', 'sea-deep'],
];

/** Things that are not words but must be seen: [mark, fill], 3 to 1. */
const MARK_PAIRS: [string, string][] = [
  ['sea', 'shell'], // focus ring on the page
  ['sea', 'sand'],
  ['sea', 'white'],
  ['sun', 'sea-deep'], // focus ring in the footer
  ['ink', 'sun'], // focus ring on the sun band
  ['driftwood', 'white'], // the edge of a text field
];

describe('Petrel Point theme: the CR-01 palette', () => {
  it.each(Object.entries(PALETTE))('--color-%s is %s', (name, value) => {
    expect(token(`color-${name}`).toLowerCase()).toBe(value);
  });

  it('has dropped the cool palette it replaces', () => {
    expect(css).not.toMatch(/--color-(paper|mist|slate|ultra)\b/);
    expect(css).not.toMatch(/14 30 63/);
  });

  it.each(TEXT_PAIRS)('%s text on %s is at least 4.5 to 1', (text, fill) => {
    expect(contrast(token(`color-${text}`), token(`color-${fill}`))).toBeGreaterThanOrEqual(4.5);
  });

  it.each(MARK_PAIRS)('%s marks on %s are at least 3 to 1', (mark, fill) => {
    expect(contrast(token(`color-${mark}`), token(`color-${fill}`))).toBeGreaterThanOrEqual(3);
  });

  it('never uses sun yellow as the colour of words, only as a fill', () => {
    expect(css).not.toMatch(/(?<![-\w])color:\s*var\(--color-sun\)/);
  });

  it('puts the footer on sea-deep', () => {
    expect(rule('.pp-footer')).toMatch(/background:\s*var\(--color-sea-deep\)/);
  });

  it('gives the browser bar the page colour', () => {
    // Next.js writes siteViewport.themeColor as <meta name="theme-color">. The browser tests read the tag itself.
    expect(siteViewport.themeColor).toBe(PALETTE.shell);
    expect(siteViewport.themeColor).toBe(token('color-shell').toLowerCase());
    expect(rule('body')).toMatch(/background:\s*var\(--color-shell\)/);
  });
});

describe('Petrel Point theme: where it looks for class names', () => {
  it('reads Tailwind class names from this site\'s pages and components, and nowhere else', () => {
    expect(css).toContain('@import "tailwindcss" source(none);');
    const sources = [...css.matchAll(/^@source\s+"([^"]+)";$/gm)].map((found) => found[1] ?? '');
    expect(sources).toEqual(['../app', '../components']);
    for (const source of sources) expect(existsSync(new URL(source, import.meta.url))).toBe(true);
  });

  it('has nothing left of the Astro project it came from', () => {
    expect(css).not.toMatch(/\.astro\b|samples\/petrel-point|\.\.\/pages|\.\.\/layouts/);
  });

  it('asks for no file from another site', () => {
    const urls = [...css.matchAll(/url\(\s*["']?([^"')]+)/g)].map((found) => found[1] ?? '');
    expect(urls.sort()).toEqual(FONTS.map(({ folder, file }) => `/fonts/${folder}/${file}`));
    expect(css).not.toMatch(/@import\s+(?!"tailwindcss")/);
  });
});

describe('Petrel Point theme: type', () => {
  it('declares Cormorant Garamond, self-hosted, swapped in, with its licence beside it', () => {
    expect(css).toMatch(
      /@font-face\s*\{\s*font-family:\s*"Cormorant Garamond";\s*src:\s*url\("\/fonts\/cormorant-garamond\/CormorantGaramond-Variable\.woff2"\)\s*format\("woff2"\);[^}]*font-display:\s*swap;/,
    );
    expect(readdirSync(`${FONTS_DIR}cormorant-garamond`).sort()).toEqual(['CormorantGaramond-Variable.woff2', 'OFL.txt']);
  });

  it('declares Hanken Grotesk the same way', () => {
    expect(css).toMatch(
      /@font-face\s*\{\s*font-family:\s*"Hanken Grotesk";\s*src:\s*url\("\/fonts\/hanken-grotesk\/HankenGrotesk-Variable\.woff2"\)\s*format\("woff2"\);[^}]*font-display:\s*swap;/,
    );
    expect(readdirSync(`${FONTS_DIR}hanken-grotesk`).sort()).toEqual(['HankenGrotesk-Variable.woff2', 'OFL.txt']);
  });

  it('serves those two fonts and no other', () => {
    expect(readdirSync(FONTS_DIR).sort()).toEqual(FONTS.map(({ folder }) => folder));
    expect(css.match(/@font-face/g)).toHaveLength(FONTS.length);
  });

  it.each(FONTS)('$family is a woff2 file of at most 45 KB', ({ folder, file }) => {
    const path = `${FONTS_DIR}${folder}/${file}`;
    expect(readFileSync(path).subarray(0, 4).toString('latin1')).toBe('wOF2');
    const bytes = statSync(path).size;
    expect(bytes, `${file} is ${Math.round(bytes / KB)} KB`).toBeLessThanOrEqual(45 * KB);
    expect(bytes).toBeGreaterThan(10 * KB);
  });

  it.each(FONTS)('$family comes with the SIL Open Font License 1.1, whole', ({ folder, family }) => {
    const licence = readFileSync(`${FONTS_DIR}${folder}/OFL.txt`, 'utf8');
    // The copyright line names the project in one word or two: "Cormorant", "Hanken Grotesk".
    expect(licence.split('\n')[0]).toMatch(new RegExp(`^Copyright \\d{4} (?:[Tt]he )?${family.split(' ')[0]}\\b.*Project Authors`));
    expect(licence).toContain('This Font Software is licensed under the SIL Open Font License, Version 1.1.');
    expect(licence).toContain('SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007');
    // The first and the last of its terms, so a cut-off copy fails.
    expect(licence).toContain('PERMISSION & CONDITIONS');
    expect(licence).toContain('OTHER DEALINGS IN THE FONT SOFTWARE.');
  });

  it('loads both fonts early', () => {
    // Every page asks for exactly the two files the stylesheet names, so neither is fetched twice or late.
    const named = [...css.matchAll(/url\(\s*["']?([^"')]+)/g)].map((found) => found[1] ?? '');
    expect([...FONT_PRELOADS].sort()).toEqual([...named].sort());
    expect([...FONT_PRELOADS].sort()).toEqual(FONTS.map(({ folder, file }) => `/fonts/${folder}/${file}`));
    for (const href of FONT_PRELOADS) expect(existsSync(`${PUBLIC_DIR}${href.slice(1)}`), href).toBe(true);
  });

  it('uses the serif for display and Hanken Grotesk for body', () => {
    expect(token('font-display')).toMatch(/^"Cormorant Garamond",.*serif$/);
    expect(token('font-body')).toMatch(/^"Hanken Grotesk",.*sans-serif$/);
  });

  it.each(['.pp-display', '.pp-title', '.pp-card-name', '.pp-footer-name', '.pp-logo'])('%s is set in the serif', (selector) => {
    expect(rule(selector)).toMatch(/font-family:\s*var\(--font-display\)/);
  });

  it('keeps the small headings in Hanken Grotesk', () => {
    expect(rule('.pp-subtitle')).not.toMatch(/font-family/);
    expect(rule('h1,\n  h2,\n  h3')).toMatch(/font-family:\s*var\(--font-body\)/);
  });

  it.each(['.pp-hero-name', '.pp-title-sm', '.pp-box > .pp-subtitle'])('%s is set in the serif, with figures that stand on the line', (selector) => {
    expect(rule(selector)).toMatch(/font-family:\s*var\(--font-display\)/);
    expect(css).toMatch(new RegExp(`${selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')},?\\s[^{}]*\\{[^}]*font-variant-numeric:\\s*lining-nums`));
  });

  it('sets the name at the top of the home page at the top step of the scale on wide windows', () => {
    expect(css).toMatch(/@media \(min-width: 60rem\) \{\s*\.pp-hero-name \{\s*font-size:\s*var\(--text-6xl\);/);
  });

  it.each(['.pp-display', '.pp-title', '.pp-title-sm', '.pp-hero-name', '.pp-subtitle', '.pp-card-name', '.pp-footer-name', '.pp-logo', '.pp-viewer-title'])(
    '%s has no tight negative tracking',
    (selector) => {
      expect(rule(selector)).not.toMatch(/letter-spacing:\s*-/);
    },
  );

  it('steps by 1.25, with one top step for the hero name', () => {
    const steps = ['base', 'lg', 'xl', '2xl', '3xl', '4xl', '5xl', '6xl'].map((step) => Number.parseFloat(token(`text-${step}`)));
    expect(steps[0]).toBe(1);
    for (let index = 1; index < steps.length; index += 1) {
      expect((steps[index] as number) / (steps[index - 1] as number)).toBeCloseTo(1.25, 2);
    }
    expect(steps.at(-1)).toBeCloseTo(4.77, 1);
  });
});

/** [r, g, b, alpha] of a colour written as rgb(r g b / a). */
function rgba(value: string): [number, number, number, number] {
  const found = /^rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)$/.exec(value);
  if (!found) throw new Error(`not an rgb(r g b / a) colour: ${value}`);
  return found.slice(1).map(Number) as [number, number, number, number];
}

const hex = (r: number, g: number, b: number): string => `#${[r, g, b].map((part) => Math.round(part).toString(16).padStart(2, '0')).join('')}`;

/** A see-through colour laid over a solid one. */
function over([r, g, b, alpha]: [number, number, number, number], under: string): string {
  const base = [1, 3, 5].map((at) => Number.parseInt(under.slice(at, at + 2), 16)) as [number, number, number];
  return hex(r * alpha + base[0] * (1 - alpha), g * alpha + base[1] * (1 - alpha), b * alpha + base[2] * (1 - alpha));
}

describe('Petrel Point theme: words on photos', () => {
  const seaDeep = [10, 53, 65];

  it('has one scrim for words on a photo: sea-deep, at 0.85 or more', () => {
    const scrim = rgba(token('pp-scrim'));
    expect(scrim.slice(0, 3)).toEqual(seaDeep);
    expect(scrim[3]).toBeGreaterThanOrEqual(0.85);
    expect(hex(10, 53, 65)).toBe(PALETTE['sea-deep']);
  });

  it('keeps white words readable on the scrim even over the brightest photo', () => {
    expect(contrast('#ffffff', over(rgba(token('pp-scrim')), '#ffffff'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(PALETTE.line, over(rgba(token('pp-scrim')), '#ffffff'))).toBeGreaterThanOrEqual(4.5);
  });

  it('has a lighter scrim for large words only, which still holds 3 to 1 over the brightest photo', () => {
    const soft = rgba(token('pp-scrim-soft'));
    expect(soft.slice(0, 3)).toEqual(seaDeep);
    expect(soft[3]).toBeLessThan(0.85);
    expect(contrast('#ffffff', over(soft, '#ffffff'))).toBeGreaterThanOrEqual(3);
    // The only words that stand on it are the name at the top of the home page.
    expect(rule('.pp-hero-fade')).toMatch(/var\(--pp-scrim-soft\)/);
    expect(css.match(/var\(--pp-scrim-soft\)/g)).toHaveLength(1);
  });

  it('writes the scrim colour in one place', () => {
    expect(css.match(/rgb\(10 53 65 \//g)).toHaveLength(3);
  });

  it.each(['.pp-hero-foot', '.pp-chapter-card', '.pp-overlay .pp-header'])('%s puts the scrim behind its words', (selector) => {
    expect(rule(selector)).toMatch(/var\(--pp-scrim\)/);
  });
});

describe('Petrel Point theme: the booking box and a place page', () => {
  it('keeps the calendar cues the browser tests measure', () => {
    expect(rule('.pp-day[data-role="between"]:hover')).toMatch(/background:\s*var\(--color-sand\)/);
    expect(rule('.pp-day[data-role="between"]:hover')).toMatch(/box-shadow:\s*inset 0 -3px 0 var\(--color-sea\)/);
    expect(rule('.pp-cal-swatch.is-stay')).toMatch(/background:\s*var\(--color-sea\)/);
    expect(rule('.pp-cal-swatch.is-booked')).toMatch(/repeating-linear-gradient|line-through/);
    expect(rule('.pp-day[data-role="in"]::after')).toMatch(/content:\s*"In"/);
    expect(rule('.pp-day[data-role="out"]::after')).toMatch(/content:\s*"Out"/);
  });

  it('edges the fields in driftwood', () => {
    expect(rule('.pp-input')).toMatch(/border:\s*1px solid var\(--color-driftwood\)/);
    expect(rule('.pp-step')).toMatch(/border:\s*1px solid var\(--color-driftwood\)/);
  });

  it('keeps the booking box beside the text only on a window tall enough to hold all of it', () => {
    expect(css).toMatch(/@media \(min-width: 60rem\) and \(min-height: 100rem\) \{\s*\.pp-unit-side \{\s*position:\s*sticky;/);
    expect(css.match(/position:\s*sticky/g)).toHaveLength(1);
  });

  it('takes the floating message button away on a phone page that has the booking bar, and shows it in the page instead', () => {
    expect(css).toMatch(/@media \(max-width: 59\.99rem\) \{\s*\.pp-has-bar \.pp-dock > \.pp-chat \{\s*display:\s*none;/);
    expect(css).toMatch(/@media \(min-width: 60rem\) \{\s*\.pp-chat-flow \{\s*display:\s*none;/);
  });
});

describe('Petrel Point theme: the map', () => {
  it('has a sea colour of its own, a light tint of sea', () => {
    expect(token('color-tide')).toMatch(/^#[0-9a-f]{6}$/);
    expect(rule('.pp-map-sea')).toMatch(/fill:\s*var\(--color-tide\)/);
    expect(rule('.pp-map-sea')).not.toMatch(/sand/);
  });

  it('keeps every word and mark on the map readable on the fill under it', () => {
    const tide = token('color-tide');
    // Words on the sea are ink, words on the land are driftwood.
    expect(rule('.pp-map-word-sea')).toMatch(/fill:\s*var\(--color-ink\)/);
    expect(contrast(PALETTE.ink, tide)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(PALETTE.driftwood, '#ffffff')).toBeGreaterThanOrEqual(4.5);
    // The walk, the pins and the waves cross the sea.
    expect(contrast(PALETTE.sea, tide)).toBeGreaterThanOrEqual(3);
    expect(contrast(PALETTE.ink, tide)).toBeGreaterThanOrEqual(3);
    // The sea is told apart from the land beside it by its edge line as well as its colour.
    expect(rule('.pp-map-land')).toMatch(/stroke:\s*var\(--color-driftwood\)/);
    expect(contrast(PALETTE.driftwood, tide)).toBeGreaterThanOrEqual(3);
  });
});

describe('Petrel Point theme: the icon in the browser tab', () => {
  it('is one small SVG that loads nothing and runs nothing', () => {
    const icon = readFileSync(`${PUBLIC_DIR}favicon.svg`, 'utf8');
    expect(icon.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(icon).not.toMatch(/<script|href=|url\(|on[a-z]+=/i);
    expect(Buffer.byteLength(icon)).toBeLessThanOrEqual(1 * KB);
  });
});
