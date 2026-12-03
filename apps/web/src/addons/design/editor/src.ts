/**
 * Where a design's pictures are shown from: one from Your pictures and the brand kit's logo from Storage, and a free
 * photo from the photo library's own address, as its rules ask, no wider than a printed page needs.
 */
import type { DesignPicture } from '@hfos/core/addons/design/doc';
import { STOCK_PHOTO_WIDEST, stockPhotoSrc } from '@hfos/core/addons/design/photos';
import { logoSrc, pictureSrc } from '@/lib/look';

export const srcOf = (picture: DesignPicture): string =>
  picture.from === 'logo'
    ? logoSrc(picture.path)
    : picture.from === 'stock'
      ? stockPhotoSrc(picture.url, STOCK_PHOTO_WIDEST)
      : pictureSrc(picture.path);
