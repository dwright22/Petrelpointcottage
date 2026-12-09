# Petrel Point Cottages

A sample guesthouse site by Paceline Studio. Petrel Point Cottages is a made-up business: the places to stay, prices, policies, reviews, address and phone number are samples, and no booking is taken.

Ten static pages built with Next.js (App Router), React and TypeScript, exported as plain files. Every page tells search engines not to list it.

## Run it

Node 22.12 or newer.

    npm ci
    npm run build       # writes out/ and out/_headers
    npm run serve       # serves out/ at http://127.0.0.1:4310 with the headers applied
    npm test            # unit tests (Vitest)
    npm run typecheck
    npm run test:e2e    # browser tests (Playwright), against the built site

## Fonts and photos

### Fonts

Two fonts, both served from this site (`public/fonts/`), each with its licence file beside it. Both are under the SIL Open Font License 1.1.

- Cormorant Garamond, for headings. Roman, weight 500 to 600, variable, 37 KB. The Latin woff2 file is from Google Fonts. The licence file is `ofl/cormorantgaramond/OFL.txt` from https://github.com/google/fonts. Its own figures are old-style, so the headings ask for lining figures. There is no italic.
- Hanken Grotesk, for body text and the booking box. Variable, 34 KB. The Latin woff2 file is from Google Fonts, and the licence file is from https://github.com/google/fonts.

The two font files have fixed names and browsers are told to keep them for a year. A changed font needs a new file name.

### Photos

21 photos, all by Ksu&Eli Studio on Pexels (https://www.pexels.com/@ksu-eli-studio-78564297/), used under the Pexels licence (https://www.pexels.com/license/), which allows free commercial use with no attribution needed. The Pexels page of each photo is listed beside its description in `src/lib/site.ts` (`PHOTOS`).

- Each photo was looked at before use. None shows a person, a reflection of a person or words that can be read.
- `sea` (https://www.pexels.com/photo/8680937/) and `way` (https://www.pexels.com/photo/8680941/) are not as the photographer made them. Each is a 1600 by 900 crop of a tall original (about 2,500px wide, so nothing was enlarged), warmed a little so it sits beside the villa photos, which are warmer. They were cut and warmed once with ffmpeg (`colortemperature=temperature=5600:mix=0.8:pl=1,eq=saturation=0.92`), not at build time.
- The other 19 were saved from Pexels at most 1600px wide.

The JPEG each photo was cut from is in `assets/source/`, which the site does not serve. The site serves 72 WebP cuts from `public/photos/`, at up to five widths a photo (360, 480, 800, 1200 and 1600). The cuts were made once, in the Astro version of this site, and brought over by `scripts/port-photos.mjs`. Nothing resizes a photo at build time, and `next/image` is not used.

Each cut is named `petrel-<photo>-<width>.<tag>.webp`. The tag is the first eight letters of the sha256 of the file's own bytes, so a photo that changes gets a new address and browsers can be told to keep every photo for a year. `src/lib/photos.manifest.json` lists each photo, its size, its cuts and their tags.
