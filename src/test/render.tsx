import type { ReactElement } from 'react';
import { renderToStaticMarkup, renderToString } from 'react-dom/server';

/** The HTML a server component gives, as one string, for the unit tests. */
export function html(element: ReactElement): string {
  return renderToStaticMarkup(element);
}

/** How many times a piece of text is in a string. */
export function count(text: string, piece: string): number {
  return text.split(piece).length - 1;
}

/** Every opening tag of one kind, with its attributes. */
export function tags(text: string, name: string): string[] {
  return [...text.matchAll(new RegExp(`<${name}(?=[\\s>])[^>]*>`, 'g'))].map((found) => found[0]);
}

/** The words of a page with the tags taken out and runs of space made one. */
export function words(text: string): string {
  return text
    .replace(/<[^>]+>/g, ' ')
    .replaceAll('&amp;', '&')
    .replaceAll('&#x27;', "'")
    .replaceAll('&quot;', '"')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * The places where a run of words was written as more than one piece of text.
 * React keeps each piece as its own text node, and a browser can shape the
 * letters either side of the join a hair differently from one unbroken run,
 * so pages write each run as one string. Each place is given with the words
 * around it.
 */
export function splitText(element: ReactElement): string[] {
  const text = renderToString(element);
  return [...text.matchAll(/<!-- -->/g)].map((found) => text.slice(Math.max(0, found.index - 50), found.index + 50));
}
