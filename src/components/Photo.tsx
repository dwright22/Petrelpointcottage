import { photoSet } from '@/lib/photos';
import { PHOTOS, type PhotoId } from '@/lib/site';

interface PhotoProps {
  id: PhotoId;
  /** How wide the photo is shown, so the browser can pick the smallest file that fits. */
  sizes: string;
  /** The widest file this slot ever needs. */
  upTo?: number;
  /** Load straight away. Only for the one photo at the top of a page. */
  eager?: boolean;
  /** Words that replace the usual description, for a photo that only repeats the text beside it. */
  alt?: string;
}

/**
 * One photo, already cut to a few widths as WebP (src/lib/photos.ts). The
 * words that describe it come from the site data.
 */
export function Photo({ id, sizes, upTo, eager = false, alt }: PhotoProps) {
  const photo = photoSet(id, upTo);
  return (
    <img
      className="pp-photo"
      src={photo.src}
      srcSet={photo.srcset}
      sizes={sizes}
      width={photo.width}
      height={photo.height}
      alt={alt ?? PHOTOS[id].alt}
      loading={eager ? 'eager' : 'lazy'}
      fetchPriority={eager ? 'high' : undefined}
      decoding="async"
    />
  );
}
