/** Where a design's pictures are in Storage: one from Your pictures, or the brand kit's logo. */
import type { DesignPicture } from '@hfos/core/addons/design/doc';
import { logoSrc, pictureSrc } from '@/lib/look';

export const srcOf = (picture: DesignPicture): string =>
  picture.from === 'logo' ? logoSrc(picture.path) : pictureSrc(picture.path);
