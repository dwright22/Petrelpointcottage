import type { Metadata } from 'next';

/** Shared by every root layout. The site is a sample, so it stays out of search engines. */
export const siteMetadata: Metadata = {
  title: 'Petrel Point Cottages',
  description: 'A sample guesthouse site by Paceline Studio.',
  robots: { index: false, follow: false },
};
