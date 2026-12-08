import '@/styles/site.css';
import { BuildCheck } from '@/components/BuildCheck';
import { siteMetadata } from './site-metadata';

export const metadata = { ...siteMetadata, title: 'Page not found | Petrel Point Cottages' };

/**
 * The 404 page for the whole site. It sits outside the three root layouts,
 * so it brings its own html and body and imports the stylesheet itself.
 */
export default function GlobalNotFound() {
  return (
    <html lang="en">
      <body className="pp">
        <BuildCheck heading="Page not found">
          <p className="mt-2">There is no page at this address.</p>
        </BuildCheck>
      </body>
    </html>
  );
}
