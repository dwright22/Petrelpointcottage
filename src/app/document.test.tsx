import { describe, expect, it } from 'vitest';
import { Document } from './document';
import { FONT_PRELOADS, pageMetadata, siteViewport } from './site-metadata';
import { html, tags } from '@/test/render';

describe('Document', () => {
  const page = html(
    <Document bodyClass="pp pp-overlay">
      <p>Hello</p>
    </Document>,
  );

  it('is an English page with the body classes its layout asks for', () => {
    expect(page.startsWith('<html lang="en">')).toBe(true);
    expect(page).toContain('<body class="pp pp-overlay"><p>Hello</p></body></html>');
  });

  it('asks for each font once, at the top of the head, before the stylesheet that names it is read', () => {
    const links = tags(page, 'link');
    expect(links).toHaveLength(2);
    for (const [index, href] of FONT_PRELOADS.entries()) {
      for (const part of ['rel="preload"', `href="${href}"`, 'as="font"', 'type="font/woff2"', 'crossorigin=""']) expect(links[index]).toContain(part);
    }
    expect(FONT_PRELOADS).toEqual(['/fonts/hanken-grotesk/HankenGrotesk-Variable.woff2', '/fonts/cormorant-garamond/CormorantGaramond-Variable.woff2']);
    expect(page.indexOf('<link')).toBeLessThan(page.indexOf('<body'));
  });

  it('has no inline style or script of its own', () => {
    expect(page).not.toMatch(/<style|<script|style=/);
  });

  it.each([['pp'], ['pp pp-has-bar']])('takes the body classes "%s"', (bodyClass) => {
    expect(html(<Document bodyClass={bodyClass}>x</Document>)).toContain(`<body class="${bodyClass}">`);
  });
});

describe('pageMetadata', () => {
  const meta = pageMetadata('Rates and policies | Petrel Point Cottages', 'Example rates. A sample guesthouse site by Paceline Studio.');

  it('gives a page its title and description', () => {
    expect(meta.title).toBe('Rates and policies | Petrel Point Cottages');
    expect(meta.description).toBe('Example rates. A sample guesthouse site by Paceline Studio.');
  });

  it('keeps every page out of search engines', () => {
    expect(meta.robots).toEqual({ index: false });
  });

  it('names the tab icon', () => {
    expect(meta.icons).toEqual({ icon: [{ url: '/favicon.svg', type: 'image/svg+xml' }] });
  });

  it('refuses a description that does not say the site is a sample', () => {
    expect(() => pageMetadata('Stay', 'Six places to stay.')).toThrow(/sample guesthouse site by Paceline Studio/);
    expect(() => pageMetadata('', 'A sample guesthouse site by Paceline Studio.')).toThrow(/title/);
  });
});

describe('siteViewport', () => {
  it('gives the browser bar the colour of the page', () => {
    expect(siteViewport).toEqual({ themeColor: '#faf5ec' });
  });
});
