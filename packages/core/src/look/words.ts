/** The words for a business's logo and colour, the same on the web and the phone. Browser-safe. */
import { LOOK_MORE_LOGOS_MAX, LOOK_UPLOAD_MAX_BYTES } from './look';

const mb = Math.round(LOOK_UPLOAD_MAX_BYTES / (1024 * 1024));

/** A website's address as people say it: "lonestarhvac.com". */
export const siteNameOf = (url: string): string => {
  try {
    return new URL(url).host.replace(/^www\./, '');
  } catch {
    return url.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  }
};

export const LOOK_WORDS = {
  title: 'Your logo and colour',
  intro: 'They go on your booking page, website chat, invoices and emails.',
  logo: 'Logo',
  color: 'Colour',
  colorHint: 'For buttons and headings on your pages, and your website chat.',
  fromSite: (url: string) => `Found on ${siteNameOf(url)}.`,
  uploaded: 'Uploaded.',
  searching: (url: string) => `Looking for your logo on ${siteNameOf(url)}…`,
  notFound: (url: string) =>
    `We didn’t find a logo on ${siteNameOf(url)}. Upload one if you have it.`,
  noLogo: 'Upload your logo if you have one. Your initials stand in until you do.',
  making: 'Getting your logo ready…',
  upload: 'Upload a logo',
  change: 'Change',
  remove: 'Remove',
  removed: 'Logo removed',
  saved: 'Colour saved',
  logoReady: 'Logo saved',
  findAgain: (url: string) => `Look on ${siteNameOf(url)} again`,
  uploadHint: `A PNG, JPG, WebP, GIF or SVG, up to ${mb} MB. One with a see-through background looks best.`,
  fromLogo: 'From your logo',
  fromWebsite: 'From your website',
  anyColor: 'Any colour',
  pickColor: (hex: string) => `Use ${hex}`,
  /** "Any colour" typed on the phone, when it isn't one. */
  typeColor: 'Type a colour like #2d69d8.',
  preview: 'How it looks',
  previewButton: 'Book a time',
  /** Settings → Workspace. */
  settingsTitle: 'Brand kit',
  settingsHint:
    'Your logo, colour, font and corners: on your booking page, forms, website chat, invoices and the emails HandsFreeOS sends for you.',
  cantChange:
    'Your role can’t change the business’s logo and colour. Ask an owner of this business to change them.',
  /** The bigger kit (Design Studio's part 8), in Settings → Workspace → Brand kit. */
  more: {
    colors: 'More colours',
    colorsHint:
      'Your other brand colours. They’re offered wherever you pick a colour. Buttons stay in your main colour.',
    addColor: 'Add a colour',
    removeColor: (hex: string) => `Remove ${hex}`,
    colorAdded: 'Colour added',
    colorRemoved: 'Colour removed',
    colorsFull: (most: number) => `That’s all ${most}. Remove one to add another.`,
    colorThere: 'That colour is already in your brand kit.',
    /** Beside a colour picker on a form, a booking page or the website chat. */
    brandColors: 'Your brand colours',
    headingFont: 'Heading font',
    headingFontHint:
      'For headings on your forms, booking pages, invoices and designs. The rest stays in your font.',
    sameFont: 'Same as your font',
    headingFontSaved: 'Heading font saved',
    logos: 'More logos',
    logosHint:
      'Other versions of your logo, like a white one for dark backgrounds or a small mark. Design Studio offers them. Your pages and emails keep using your main logo.',
    addLogo: 'Add another logo',
    makingLogo: 'Getting it ready…',
    logoAdded: 'Logo added',
    logoRemoved: 'Logo removed',
    removeLogo: 'Remove',
    makeMain: 'Make it the main logo',
    madeMain: 'That’s your main logo now',
    logoAlt: (n: number) => `Logo ${n}`,
    needMain: 'Upload your main logo first, above. Then add more here.',
    /** The same, refused away from the screen. */
    needMainFirst:
      'Your brand kit has no main logo yet. Upload it in Settings → Workspace → Brand kit first, then add more logos.',
    /** Under a logo too light to show on white, where "Make it the main logo" would be. */
    forDark: 'For dark backgrounds',
    lightLogo:
      'That logo is too light to show on your pages and emails, which are white. Keep it for dark designs, and pick a darker one as your main logo.',
    logosFull: `You already have ${LOOK_MORE_LOGOS_MAX} more logos. Remove one in Settings → Workspace → Brand kit, then add this one.`,
    logoGone:
      'That logo isn’t in your brand kit any more. Open Settings → Workspace → Brand kit to see the ones you have.',
    busy: (name: string) =>
      `${name} is still being made ready. Wait a moment for it to finish, then upload this one.`,
  },
  /** The setup's summary line, once there's a logo or a colour. */
  summary: (logo: boolean) =>
    `Your ${logo ? 'logo and colour are' : 'colour is'} on your booking page, website chat, invoices and emails.`,
} as const;

/** Why an upload couldn't be used, said to the person who uploaded it. */
export const LOOK_PROBLEMS = {
  unreadable: 'That picture couldn’t be opened. Try a PNG or JPG of your logo.',
  tooSmall: 'That logo is too small to look sharp. Upload one at least 64 pixels across.',
  tooLight:
    'That logo is white, so it wouldn’t show on your white pages. Upload the one you use on light backgrounds.',
  tooBig: `That picture is over ${mb} MB. Upload a smaller one.`,
  unsafeSvg:
    'That SVG has parts we can’t show safely, like links to other files. Save your logo as a PNG and upload that.',
  missing: 'The picture didn’t finish uploading. Check your connection and upload it again.',
  failed: 'Your logo couldn’t be made ready just now. Upload it again in a minute.',
} as const;
