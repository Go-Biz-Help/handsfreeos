'use client';
/** The calls that change a business's logo and colour (core's look commands), from the browser. */
import {
  LOOK_UPLOAD_TYPES,
  type BusinessLook,
  type LookEmailLayout,
  type LookUploadType,
} from '@hfos/core';
import { apiBrowser, unwrap } from '@/lib/api/client';
import { workerPost } from '@/lib/api/worker';
import { supabaseBrowser } from '@/lib/supabase/client';

/** The pictures a logo can be, for the file picker. */
export const LOOK_ACCEPT = Object.keys(LOOK_UPLOAD_TYPES).join(',');

/** Some systems hand over a picture without its type: worked out from its ending. */
const BY_ENDING: Record<string, LookUploadType> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
};

export function lookActions(workspaceId: string) {
  // Made when first used: the screens create these while they render, on the server too.
  const api = () => apiBrowser();
  return {
    /**
     * Uploads a picture of the logo where `look.begin_upload` says, then hands it to the worker, which makes it
     * ready (`look.upload_ready`). The look comes back waiting for it. `as: 'more'` is one more logo beside the main
     * one.
     */
    upload: async (file: File, as: 'logo' | 'more' = 'logo'): Promise<BusinessLook> => {
      const ending = file.name.split('.').pop()?.toLowerCase() ?? '';
      const mimeType = file.type || BY_ENDING[ending] || 'application/octet-stream';
      const begun = unwrap(
        await api().POST('/v1/commands/look.begin_upload', {
          body: {
            workspaceId,
            name: file.name,
            mimeType,
            sizeBytes: file.size,
            // Left out for the main logo, as it always was.
            ...(as === 'more' ? { as } : {}),
          },
        }),
      );
      const { error } = await supabaseBrowser()
        .storage.from(begun.bucket)
        .upload(begun.objectPath, file, { contentType: mimeType, upsert: false });
      if (error)
        throw new Error(`${file.name} didn’t upload. Check your connection and upload it again.`);
      return unwrap(
        await api().POST('/v1/commands/look.use_upload', {
          body: { workspaceId, objectPath: begun.objectPath },
        }),
      ).look as BusinessLook;
    },
    /** The colour picked, kept as it is. */
    setColor: async (color: string): Promise<BusinessLook> =>
      unwrap(await api().POST('/v1/commands/look.set', { body: { workspaceId, color } }))
        .look as BusinessLook,
    /** Takes the logo off: the initials stand in again. */
    removeLogo: async (): Promise<BusinessLook> =>
      unwrap(await api().POST('/v1/commands/look.set', { body: { workspaceId, removeLogo: true } }))
        .look as BusinessLook,
    /** The brand kit's font, corners or both (null goes back to HandsFreeOS's own, or slight corners). */
    setKit: async (kit: {
      font?: string | null;
      corners?: 'square' | 'slight' | 'round' | null;
      color?: string;
      matchedSite?: string;
      /** How emails look (Settings → Email); null goes back to the usual look. */
      email?: LookEmailLayout | null;
      /** Every social link, as typed; none takes them all off. */
      socials?: string[];
      /** The license number at the bottom of customers' pages; null takes it off. */
      license?: string | null;
      /** Every colour beside the main one; none takes them all off. */
      moreColors?: string[];
      /** The font of headings; null goes back to the kit's font. */
      headingFont?: string | null;
      /** Takes one of the more logos off, by where it's kept. */
      removeMoreLogo?: string;
      /** Makes one of the more logos the main one. */
      mainLogo?: string;
    }): Promise<BusinessLook> =>
      unwrap(await api().POST('/v1/commands/look.set', { body: { workspaceId, ...kit } }))
        .look as BusinessLook,
    /** Match my website: the worker reads the site's button colour, font and corners (nothing is kept there). */
    readWebsite: (site: string | null) =>
      workerPost<{
        site: string;
        color: string | null;
        font: string | null;
        corners: 'square' | 'slight' | 'round' | null;
        fontNote: string | null;
      }>('/v1/look/website-style', { workspaceId, ...(site ? { site } : {}) }),
    /** "Look on lonestarhvac.com again". */
    find: async (): Promise<BusinessLook> =>
      unwrap(await api().POST('/v1/commands/look.find', { body: { workspaceId } }))
        .look as BusinessLook,
  };
}

export type LookActions = ReturnType<typeof lookActions>;
