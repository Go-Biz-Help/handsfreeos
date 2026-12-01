/**
 * Design Studio in words (docs/designstudio.md): what its pages, its editor and its refusals say, the same wherever
 * they're said (the web now, the phone and the Assistant from the same lines). Browser-safe and pure.
 *
 * Sentence case, buttons are verbs, curly apostrophes, and nothing says what isn't built.
 */
import { fmtMonthDay, localDayOf } from '../../calendar/when';
import { DESIGN_LIMITS } from './doc';
import type { PageAlign } from './layout';
import { DESIGN_PAGES } from './pages';
import { DOWNLOAD_DPI, OWN_SIZE_LIMITS, type DesignGroup, type DesignUnit } from './sizes';

export { DESIGN_PAGES };

const count = (n: number, one: string, many: string) =>
  `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

export const DESIGN_GROUP_WORDS: Readonly<Record<DesignGroup, string>> = {
  post: 'To post',
  print: 'To print',
};

export const PAGE_ALIGN_WORDS: Readonly<Record<PageAlign, string>> = {
  left: 'Left edge',
  center: 'Center, side to side',
  right: 'Right edge',
  top: 'Top edge',
  middle: 'Middle, top to bottom',
  bottom: 'Bottom edge',
};

export const DESIGN_WORDS = {
  title: 'Design Studio',

  /** The Designs page. */
  designs: {
    title: DESIGN_PAGES.designs,
    sub: (business: string) => `Flyers, posts, cards and signs for ${business}`,
    newDesign: 'New design',
    templates: DESIGN_PAGES.templates,
    search: 'Search designs',
    filterLabel: 'Which designs to show',
    all: 'All',
    count: (n: number) => count(n, 'design', 'designs'),
    emptyTitle: 'No designs yet',
    empty:
      'Pick a size and start on a blank page. Your logo, color and font are waiting in the editor.',
    noMatchTitle: 'No designs match',
    noMatch: 'Try another word, or show all designs.',
    showAll: 'Show all designs',
    showMore: 'Show more',
    changed: (when: string) => `Changed ${when}`,
    noPicture: 'No picture yet',
    menuLabel: (name: string) => `More for ${name}`,
    open: 'Open',
    rename: 'Rename',
    copy: 'Make a copy',
    saveTemplate: 'Save as a template',
    remove: 'Remove',
  },

  /**
   * The Templates page: the ready-made ones, already in the business's logo, color and font, and under Your
   * templates the business's own, each a design saved to start from again.
   */
  templates: {
    title: DESIGN_PAGES.templates,
    sub: 'Pick one, change the words, and it’s yours.',
    /** The strip that says whose logo, color and font the ready-made ones are wearing. */
    kit: 'Shown in your brand kit',
    kitEmpty:
      'Shown in HandsFreeOS’s color and font until you add yours. Add your logo, color and font, and every one of these changes to match.',
    kitFont: (font: string) => `Font: ${font}`,
    kitColor: (hex: string) => `Color: ${hex.toUpperCase()}`,
    changeKit: 'Change your brand kit',
    filterLabel: 'Which templates to show',
    all: 'All',
    /** One chip for each kind of ready-made template, then the business's own. */
    kinds: {
      flyer: 'Flyers',
      newsletter: 'Newsletters',
      social: 'Social posts',
      card: 'Business cards',
      postcard: 'Postcards',
      sign: 'Signs',
    },
    yours: 'Your templates',
    yoursSub: 'Designs you saved to start from again: a monthly newsletter, a flyer, a post.',
    /** A small mark on the ones made for the business's line of work. */
    forYou: 'For your line of work',
    drawing: 'Drawing it…',
    drawFailed: 'This one’s picture didn’t draw. It still opens: choose Use this template.',
    loading: 'Getting the templates…',
    loadFailed: 'The templates didn’t load. Check your connection and reload the page.',
    starting: 'Starting your design…',
    search: 'Search templates',
    count: (n: number) => count(n, 'template', 'templates'),
    emptyTitle: 'No templates of your own yet',
    empty:
      'Make a design you’ll want again, like this month’s newsletter. Then open its ⋯ menu on Designs and choose Save as a template.',
    noMatchTitle: 'No templates match',
    noMatch: 'Try another word.',
    use: 'Use this template',
    change: 'Change the template',
    badge: 'Template',
    /** Said in the editor while a template is open. */
    changing: 'You’re changing a template. Designs already started from it stay as they are.',
    saved: (name: string) => `${name} is in Templates now. Your design is still in Designs.`,
    used: (name: string) => `${name} is in Designs, ready to change.`,
    goToDesigns: 'Go to Designs',
  },

  /** The New design box. */
  newDesign: {
    title: 'New design',
    sub: 'Pick a size. Each one is ready for where it’s going.',
    own: 'Your own size',
    width: 'Width',
    height: 'Height',
    unit: 'Measured in',
    units: { in: 'Inches', px: 'Pixels' },
    name: 'Name',
    nameHint: 'So you can find it again. You can change it later.',
    start: 'Start designing',
    cancel: 'Cancel',
    fromTemplate: 'Start from a template',
    toPost: DESIGN_GROUP_WORDS.post,
    toPrint: DESIGN_GROUP_WORDS.print,
    ownHint: (unit: DesignUnit) =>
      `From ${OWN_SIZE_LIMITS[unit].min} to ${OWN_SIZE_LIMITS[unit].max.toLocaleString('en-US')} ${unit === 'in' ? 'inches' : 'pixels'} each way.`,
    /** What a new design is called until someone names it: "Flyer", "Square post", "Design". */
    untitled: (sizeName: string | null) => sizeName ?? 'Design',
    created: (name: string) => `${name} is ready. Open it to add words, pictures and shapes.`,
  },

  rename: {
    title: 'Rename design',
    label: 'Name',
    save: 'Save',
    done: (name: string) => `It’s called ${name} now.`,
  },
  copy: {
    name: (name: string) => `Copy of ${name}`.slice(0, DESIGN_LIMITS.name),
    done: (name: string, template: boolean) =>
      `${name} is in ${template ? 'Templates' : 'Designs'}.`,
  },
  remove: {
    title: (name: string) => `Remove ${name}?`,
    body: 'It leaves Designs. It isn’t deleted: an owner or admin can bring it back by finding it in Search everything, under Archived, and pressing Restore.',
    confirm: 'Remove',
    done: (name: string) => `${name} was removed.`,
  },

  /** The editor. */
  editor: {
    back: 'Designs',
    nameLabel: 'Design name',
    saving: 'Saving…',
    saved: 'Saved',
    unsaved: 'Not saved yet',
    saveFailed: 'Couldn’t save',
    tryAgain: 'Try saving again',
    undo: 'Undo',
    redo: 'Redo',
    zoomOut: 'Zoom out',
    zoomIn: 'Zoom in',
    zoomFit: 'Fit the page',
    download: 'Download',
    leaveUnsaved: 'Your last changes aren’t saved yet.',
    reload: 'Reload the page',
    closePanel: 'Close this panel',
    /** Said in place of the editor on a screen too small to design on. */
    tooNarrow:
      'The editor needs a bigger screen. Open this design on a computer, or turn a tablet sideways.',
    opening: 'Opening the editor…',
    /** Said when another thing won't fit. */
    full: (most: number) => `A page holds up to ${most} things. Remove some to add more.`,
    renameFailed: 'The name couldn’t be saved. Check your connection and type it again.',

    /** The rail on the left, and each panel it opens. */
    rail: {
      words: 'Words',
      pictures: 'Pictures',
      shapes: 'Shapes',
      kit: 'Brand kit',
      layers: 'Layers',
    },
    words: {
      hint: 'Click one to add it to the page.',
      heading: 'Add a heading',
      subheading: 'Add a subheading',
      body: 'Add a line of body words',
      /** What each starts as, ready to type over. */
      headingText: 'Your heading',
      subheadingText: 'A line that says a little more',
      bodyText: 'A few words about what you do, when, and how to reach you.',
      details: 'Your details',
      detailsHint: 'Straight from your business settings, so there’s nothing to retype.',
      detailsNone:
        'Add your website and address in Settings → Workspace, and they show here. Your phone number shows once you have one in Settings → Texting & calls.',
      detail: {
        name: 'Business name',
        phone: 'Phone',
        website: 'Website',
        address: 'Address',
        license: 'License number',
      },
      add: (label: string) => `Add ${label.toLowerCase()}`,
    },
    pictures: {
      hint: 'Click a picture to add it to the page.',
      loading: 'Getting your pictures…',
      loadFailed: 'Your pictures didn’t load. Check your connection and open this panel again.',
      uploaded: (n: number) => (n === 1 ? 'Picture uploaded.' : `${n} pictures uploaded.`),
      upload: 'Upload pictures',
      empty: 'No pictures yet. Upload job photos, your team or your truck.',
      making: 'Getting it ready…',
      add: (name: string) => `Add ${name}`,
      manage: 'They’re kept in Your pictures, in Settings → Workspace.',
    },
    shapes: {
      hint: 'Click one to add it to the page.',
      rect: 'Box',
      rounded: 'Rounded box',
      ellipse: 'Circle',
      line: 'Line',
    },
    kit: {
      hint: 'Your logo, color and font, ready to use.',
      logo: 'Logo',
      addLogo: 'Add your logo',
      noLogo: 'No logo yet. Add one in Settings → Workspace → Brand kit.',
      color: 'Color',
      noColor: 'No brand color yet. Pick one in Settings → Workspace → Brand kit.',
      useColor: 'Use on what’s picked',
      font: 'Font',
      ownFont: 'HandsFreeOS’s own font, until you pick one in Settings → Workspace → Brand kit.',
      useFont: 'Use on the words picked',
      background: 'Page color',
      change: 'Change your brand kit',
    },
    layers: {
      hint: 'What’s on the page, the front first.',
      empty: 'Nothing on the page yet.',
      locked: 'Locked',
    },

    /** The panel on the right: what's picked, and what can be changed about it. */
    panel: {
      nothing: 'Nothing picked',
      nothingHint:
        'Click something on the page to change it, or add words, a picture or a shape from the left.',
      page: 'The page',
      text: 'Words',
      image: 'Picture',
      logo: 'Logo',
      shape: 'Shape',
      line: 'Line',
      font: 'Font',
      brandFont: 'Brand font',
      size: 'Size',
      weight: 'Weight',
      bold: 'Bold',
      italic: 'Italic',
      underline: 'Underline',
      alignLeft: 'Line up words on the left',
      alignCenter: 'Center the words',
      alignRight: 'Line up words on the right',
      lineHeight: 'Line spacing',
      color: 'Color',
      fill: 'Fill',
      noFill: 'No fill',
      outline: 'Outline',
      noOutline: 'No outline',
      thickness: 'Thickness',
      corners: 'Rounded corners',
      opacity: 'See-through',
      /** How see-through: "Solid", "40% see-through". */
      opacityValue: (percent: number) => (percent <= 0 ? 'Solid' : `${percent}% see-through`),
      letterSpacing: 'Letter spacing',
      brandColor: 'Your brand color',
      /** Said under a color or a font that follows the brand kit. */
      follows: 'Follows your brand kit: it changes when the kit does.',
      ownColor: 'Another color',
      ownColorHint: 'Like #2d69d8',
      brandFirst: 'Your brand color comes first.',
      lineUp: 'Line up on the page',
      order: 'In front or behind',
      forward: 'Bring forward',
      back: 'Send back',
      front: 'Bring to the front',
      toBack: 'Send to the back',
      lock: 'Lock',
      unlock: 'Unlock',
      copy: 'Copy',
      remove: 'Remove',
      editWords: 'Double-click the words on the page to type over them.',
    },
    guide: {
      centered: 'Centered on the page',
      centeredAcross: 'Centered side to side',
      centeredDown: 'Centered top to bottom',
    },
    pageLabel:
      'The page. Click a thing to pick it and drag to move it, or nudge it with the arrow keys. Double-click words, or press Enter, to type over them.',
    typeHere: 'Type your words',
  },

  /** The Download box. */
  download: {
    title: 'Download',
    sub: (name: string, size: string) => `${name} · ${size}`,
    kind: 'File type',
    png: 'PNG',
    pngHint: 'Sharpest. Best for posting and for print.',
    jpg: 'JPG',
    jpgHint: 'A smaller file. Best for email.',
    /** "2550 × 3300 pixels, 300 dots an inch" or "1080 × 1350 pixels". */
    comesOut: (width: number, height: number, dpi: number | null) =>
      `${width.toLocaleString('en-US')} × ${height.toLocaleString('en-US')} pixels${dpi ? `, ${dpi} dots an inch` : ''}`,
    lessSharp: (dpi: number) =>
      `A design this big downloads at ${dpi} dots an inch, not ${DOWNLOAD_DPI}, so the file opens everywhere. That’s still sharp from a few steps back.`,
    go: (kind: 'png' | 'jpg') => `Download ${kind === 'png' ? 'PNG' : 'JPG'}`,
    working: 'Drawing it…',
    done: (file: string) => `${file} is in your downloads.`,
    /** Keeping it in Your pictures, so it can go in a campaign email, a form or a booking page. */
    keep: 'Save to Your pictures',
    keepHint:
      'Then add it to a campaign email as a picture, above some words and a button: an email of only a picture often lands in spam.',
    keeping: 'Saving it…',
    kept: (name: string) => `${name} is in Your pictures.`,
    keepFailed: 'It couldn’t be saved to Your pictures. Check your connection and save it again.',
    keepNotYours:
      'Only people who can change the business’s pages can add to Your pictures. Download it, or ask an owner or admin to save it.',
    failed:
      'The file couldn’t be drawn. A picture in it may not have loaded: check your connection, reload the page and download again.',
  },
  /** Make it an email: the design as a campaign email's blocks, its words still words (./email.ts). */
  email: {
    open: 'Make it an email',
    title: 'Make it an email',
    sub: (name: string) =>
      `${name} becomes a campaign email you can still change: its words stay words and its buttons stay buttons.`,
    rows: 'An email shows things one under the other, so the design comes out in rows. Words laid over a photo stay part of the photo. iPhones and Apple Mail show its fonts; Gmail and Outlook show common ones like them.',
    which: 'Put it in',
    none: 'There’s no email campaign being written. Start one in Campaigns, then come back, or use Use a design in its email.',
    toCampaigns: 'Go to Campaigns',
    replaces: 'It takes the place of what that email says now. The subject stays.',
    links: 'Where each button goes',
    linkHint: 'A web address starting https://, a phone number as tel:, or an email as mailto:.',
    pictures: (n: number) =>
      n === 1
        ? 'One part becomes a picture, kept in Your pictures.'
        : `${n} parts become pictures, kept in Your pictures.`,
    noWords:
      'Nothing on this design can stay as words: it’s all pictures, or words laid over a photo. An email of only pictures often lands in spam. Add some words below the photo, then make it an email again.',
    cantKeep:
      'Parts of this design become pictures, and only people who can change the business’s pages can add to Your pictures. Ask an owner or admin to make it an email.',
    cantChange:
      'Only people who manage campaigns can change a campaign’s email. Ask an owner or admin of this business.',
    badLink: (label: string) =>
      `Type where “${label}” goes: a web address starting https://, tel: and a phone number, or mailto: and an email.`,
    go: 'Make the email',
    measuring: 'Reading the design…',
    drawing: (at: number, of: number) => `Drawing picture ${at} of ${of}…`,
    saving: 'Putting it in the email…',
    done: (campaign: string) => `It’s in the email for ${campaign}.`,
    open2: 'Open the campaign',
    failed:
      'The email couldn’t be made. A picture in the design may not have loaded: check your connection, reload the page and try again.',
    pictureSlow:
      'A picture is taking a long time to be ready in Your pictures. Try again in a minute.',
    /** The panel in a campaign's email, from Design Studio. */
    use: 'Use a design',
    useTitle: 'Use a design',
    useSub:
      'Pick a design from Design Studio. Its words stay words and its buttons stay buttons; it takes the place of the blocks below until you save.',
    useNone: 'There are no designs yet. Make one in Design Studio first.',
    using: 'Making it into blocks…',
    used: (name: string) => `${name} is in the email. Check each button’s web address, then save the email.`,
  },
} as const;

/** A downloaded design's file name: its own name, without what a file name can't hold. "Fall flyer.png". */
export function designFileName(name: string, kind: 'png' | 'jpg'): string {
  const base = name
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return `${base || 'Design'}.${kind}`;
}

const mb = (bytes: number) => Math.round(bytes / 1000);

/** Why something is refused, and what to do about it. Clients branch on the rule, never on these words. */
export const DESIGN_REFUSALS = {
  settingUp:
    'Design Studio is still setting up in this business. Give it a minute, then try again.',
  gone: 'That design isn’t here. It may have been removed: an owner or admin can bring a removed design back from Search everything, under Archived.',
  picturesNotYours:
    'Only people who can change the business’s pages can upload pictures. Pick one that’s already in Your pictures, or ask an owner or admin to upload it.',
  nameEmpty: 'Give the design a name.',
  sizeNeeded:
    'Pick a size for the design: a ready one, or your own width and height in inches or pixels.',
  notTemplate: 'That isn’t one of your templates. Open Templates in Design Studio and pick one.',
  starterGone:
    'That ready-made template isn’t here. Open Templates in Design Studio and pick one from the list.',
  alreadyTemplate: 'That’s already a template. To copy it, choose Make a copy.',
  changedElsewhere: (who: string | null, when: string) =>
    `${who ?? 'Someone'} changed this design ${when}, in another window or on another computer. Reload the page to get that version, then make your change again.`,
  tooBig: `This design is too big to save: its drawing is over ${mb(DESIGN_LIMITS.docBytes)} KB. Remove some of the things on it, or split it into two designs.`,
  notYourPicture: (what: 'picture' | 'logo') =>
    what === 'logo'
      ? 'That logo isn’t this business’s. Add your logo from Brand kit, on the left of the editor.'
      : 'That picture isn’t one of this business’s. Add it from Pictures, on the left of the editor.',
  previewTooBig:
    'The small picture of this design is too big to keep. The design itself is saved: nothing to do.',
  removeNotYours:
    'Only an owner or admin can remove a design. Ask one of them to remove it for you.',
} as const;

/** How long ago something changed, for the Designs page and a refusal: "just now", "5 minutes ago", "on Nov 24". */
export function agoWords(then: Date, now: Date, timeZone: string): string {
  const minutes = Math.floor((now.getTime() - then.getTime()) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return minutes === 1 ? 'a minute ago' : `${minutes} minutes ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? 'an hour ago' : `${hours} hours ago`;
  const day = (d: Date) => localDayOf(d.getTime(), timeZone);
  const yesterday = new Date(now.getTime() - 24 * 3_600_000);
  if (day(then) === day(yesterday)) return 'yesterday';
  return `on ${fmtMonthDay(day(then), Number(day(now).slice(0, 4)))}`;
}
