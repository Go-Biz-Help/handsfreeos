/** A business's logo and colour (HANDSFREEOS_ONBOARDING_QUICK_SETUP_IMPLEMENTATION_PLAN.md §4): the commands. */
import { z } from 'zod';
import { isLookColor } from '../look/colour';
import { FONT_NAME } from '../look/fonts';
import {
  BusinessLookSchema,
  LOOK_CORNERS,
  LOOK_LICENSE_MOST,
  LOOK_LOGO_PATH,
  LOOK_MORE_COLORS_MAX,
  LOOK_SOCIALS_MAX,
  LOOK_UPLOAD_AS,
  LOOK_UPLOAD_BUCKET,
  LOOK_UPLOAD_PATH,
  LookEmailLayout,
  socialUrlOf,
} from '../look/look';
import { uuid } from './common';

const hex = z
  .string()
  .trim()
  .toLowerCase()
  .refine(isLookColor, { error: 'Pick a colour like #2d69d8.' });

export const LookBeginUploadInput = z.object({
  workspaceId: uuid,
  /** The picture's own name, as picked. */
  name: z.string().trim().min(1, 'Pick a picture of your logo.').max(200),
  mimeType: z.string().trim().max(100),
  sizeBytes: z.int().min(1),
  /** What it's for: the main logo (left out), or one more beside it. */
  as: z.enum(LOOK_UPLOAD_AS).optional(),
});
export const LookBeginUploadOutput = z.object({
  bucket: z.literal(LOOK_UPLOAD_BUCKET),
  objectPath: z.string().regex(LOOK_UPLOAD_PATH),
});

export const LookUseUploadInput = z.object({
  workspaceId: uuid,
  objectPath: z.string().regex(LOOK_UPLOAD_PATH, 'Upload the logo again.'),
});
export const LookUseUploadOutput = z.object({ look: BusinessLookSchema });

export const LookSetInput = z
  .object({
    workspaceId: uuid,
    /** The colour picked. */
    color: hex.optional(),
    /** Takes the logo off: the initials stand in again. */
    removeLogo: z.literal(true).optional(),
    /** The brand kit's font, a Google font's name; null goes back to HandsFreeOS's own. */
    font: z
      .string()
      .trim()
      .max(60)
      .regex(FONT_NAME, { error: 'Pick a font from the list.' })
      .nullable()
      .optional(),
    /** The brand kit's corners; null goes back to slight. */
    corners: z.enum(LOOK_CORNERS).nullable().optional(),
    /** The website Match my website read these from, kept to say so. */
    matchedSite: z.string().trim().min(1).max(300).optional(),
    /** How its emails look (Settings → Email); null goes back to the look they had before. */
    email: LookEmailLayout.nullable().optional(),
    /** Its social links, all of them, as typed ("facebook.com/acme"); none takes them all off. */
    socials: z
      .array(
        z
          .string()
          .trim()
          .max(300)
          .refine((s) => socialUrlOf(s) !== null, {
            error: 'Type a web address, like facebook.com/yourbusiness.',
          }),
      )
      .max(LOOK_SOCIALS_MAX, { error: `Keep it to ${LOOK_SOCIALS_MAX} links.` })
      .optional(),
    /** Its license number, as it writes it; blank or null takes it off. */
    license: z
      .string()
      .trim()
      .max(LOOK_LICENSE_MOST, {
        error: `Keep the license number under ${LOOK_LICENSE_MOST} characters.`,
      })
      .nullable()
      .optional(),
    /** Its colours beside the main one, all of them; none takes them all off. */
    moreColors: z
      .array(hex)
      .max(LOOK_MORE_COLORS_MAX, {
        error: `Keep it to ${LOOK_MORE_COLORS_MAX} more colours. Take one off to add another.`,
      })
      .optional(),
    /** The font its headings are in, a Google font's name; null goes back to the brand kit's font. */
    headingFont: z
      .string()
      .trim()
      .max(60)
      .regex(FONT_NAME, { error: 'Pick a font from the list.' })
      .nullable()
      .optional(),
    /** Takes one of its more logos off, by where it's kept. */
    removeMoreLogo: z.string().regex(LOOK_LOGO_PATH, 'Pick one of the logos shown.').optional(),
    /** Makes one of its more logos the main one; the main one takes its place among the others. */
    mainLogo: z.string().regex(LOOK_LOGO_PATH, 'Pick one of the logos shown.').optional(),
  })
  .refine(
    (v) =>
      v.color !== undefined ||
      v.removeLogo ||
      v.font !== undefined ||
      v.corners !== undefined ||
      v.email !== undefined ||
      v.socials !== undefined ||
      v.license !== undefined ||
      v.moreColors !== undefined ||
      v.headingFont !== undefined ||
      v.removeMoreLogo !== undefined ||
      v.mainLogo !== undefined,
    { error: 'Nothing to change.' },
  );
export const LookSetOutput = z.object({ look: BusinessLookSchema, changed: z.boolean() });

export const LookFindInput = z.object({ workspaceId: uuid });
export const LookFindOutput = z.object({ look: BusinessLookSchema, url: z.string() });

/** A logo the worker made, as kept. */
const madeLogo = z.object({
  path: z.string().regex(LOOK_LOGO_PATH),
  width: z.int().min(1).max(4000),
  height: z.int().min(1).max(4000),
});

export const LookNoteWebsiteInput = z.object({
  workspaceId: uuid,
  /** The website looked at: nothing is kept when it has changed since. */
  url: z.string().max(500),
  /** The logo found there, made into a PNG; null when there wasn't one. */
  logo: madeLogo.nullable(),
  /** The colour it stands for: the logo's, else the website's own; null when neither has one. */
  color: z.object({ hex, from: z.enum(['logo', 'website']) }).nullable(),
});
export const LookNoteWebsiteOutput = z.object({ kept: z.boolean() });

export const LookNoteUploadInput = z.object({
  workspaceId: uuid,
  /** The upload this is about: nothing changes when it's no longer the one waiting. */
  objectPath: z.string().regex(LOOK_UPLOAD_PATH),
  logo: madeLogo.nullable(),
  color: hex.nullable(),
  /** Why it couldn't be used, in words for the person; null when it could. */
  problem: z.string().max(500).nullable(),
  /** One more logo that's too light to show on white: kept for dark designs, never as the main logo. */
  light: z.boolean().optional(),
});
export const LookNoteUploadOutput = z.object({ kept: z.boolean() });
