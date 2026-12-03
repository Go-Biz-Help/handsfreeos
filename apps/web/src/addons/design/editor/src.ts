/**
 * Where a design's pictures are shown from: one from Your pictures and the brand kit's logo from Storage, a free
 * photo from the photo library's own address, as its rules ask, no wider than a printed page needs, and a video
 * clip's still by its file (./clip-files.ts), which the drawing code looks up.
 */
import type { DesignPicture } from '@hfos/core/addons/design/doc';
import { STOCK_PHOTO_WIDEST, stockPhotoSrc } from '@hfos/core/addons/design/photos';
import { logoSrc, pictureSrc } from '@/lib/look';
import { clipStillSrc } from './clip-files';

export const srcOf = (picture: DesignPicture): string =>
  picture.from === 'logo'
    ? logoSrc(picture.path)
    : picture.from === 'stock'
      ? stockPhotoSrc(picture.url, STOCK_PHOTO_WIDEST)
      : picture.from === 'clip'
        ? clipStillSrc(picture)
        : pictureSrc(picture.path);
