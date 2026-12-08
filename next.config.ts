import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // A fully static site: `next build` writes plain files to out/.
  output: 'export',
  // Every page is a folder with an index.html, so addresses end in a slash.
  trailingSlash: true,
  experimental: {
    // The site has three root layouts (route groups), so no single layout can
    // wrap a 404 page. app/global-not-found.tsx is the 404 page for all of them.
    globalNotFound: true,
  },
};

export default nextConfig;
