import { photoSet } from '@/lib/photos';
import { PHOTOS, type Shot } from '@/lib/site';
import { Photo } from './Photo';

interface GalleryProps {
  /** The name of the place. The photo viewer will use it for its label. */
  name: string;
  shots: readonly Shot[];
}

const FIRST = '(min-width: 76rem) 36rem, (min-width: 52rem) 50vw, 100vw';
const WIDE = '(min-width: 76rem) 36rem, 50vw';
const SMALL = '(min-width: 76rem) 18rem, (min-width: 52rem) 25vw, 50vw';

/**
 * The photos of one place to stay, each named by the space it shows. Every
 * photo is a link to its big file, so it opens with no script. The viewer
 * that shows it in the page instead is built on this markup in a later slice.
 */
export function Gallery({ shots }: GalleryProps) {
  // On wide windows the first photo is a big square of four cells. With three photos the other two are each two cells wide; with four, only the second is.
  const wide = (index: number): boolean => (shots.length === 3 ? index > 0 : index === 1);
  return (
    <div className={`pp-gallery pp-gallery-${shots.length}`}>
      {shots.map((shot, index) => {
        const big = photoSet(shot.photo);
        return (
          <a
            key={shot.photo}
            className="pp-shot"
            href={big.src}
            data-shot=""
            data-space={shot.space}
            data-alt={PHOTOS[shot.photo].alt}
            data-width={big.width}
            data-height={big.height}
          >
            <Photo id={shot.photo} sizes={index === 0 ? FIRST : wide(index) ? WIDE : SMALL} upTo={800} eager={index === 0} />
            <span className="pp-shot-space">{shot.space}</span>
          </a>
        );
      })}
    </div>
  );
}
