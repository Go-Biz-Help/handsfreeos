/**
 * Design Studio: its manifest (docs/designstudio.md, docs/addon-architecture.md). Browser-safe: the screens, the API,
 * the worker and the AI all read it, so it holds no server code. Everything it declares starts with its id, `design`.
 *
 * It's in `development`: offered nowhere and installable nowhere, until the owner says. `beta` lets HandsFreeOS staff
 * hand it to a business; `available` lets anyone who manages add-ons add it. It's free either way.
 */
import { defineAddon } from '../manifest';
import { DESIGN_PAGES } from './pages';

export const designAddon = defineAddon({
  id: 'design',
  name: 'Design Studio',
  summary: 'Make flyers, posts, newsletters, business cards and signs in your own brand.',
  description:
    'Design your own flyers, social posts, newsletters, business cards and signs, with your logo, color and font already there. Start from a ready-made template or a blank page, change the words, pictures and shapes, add free photos, icons and QR codes, make a picture with AI, take a photo’s background away, add pages, make any design another size, and download a picture to post or a PDF to print. Save any design as a template and start the next one from it. In the phone app, see a design, share it and change its words.',
  category: 'marketing',
  version: '0.22.0',
  // One more whenever its data changes shape; the worker brings each business's data up a step at a time
  // (apps/worker/src/addons/design/index.ts, `dataMigrations`).
  dataVersion: 1,
  catalog: {
    status: 'development',
    // The words someone uses when they need it: what recommendations and the AI's search match on.
    keywords: [
      'design',
      'flyer',
      'newsletter',
      'template',
      'social post',
      'business card',
      'poster',
      'yard sign',
      'graphic',
      'chart',
      'table',
      'price list',
      'canva',
      'qr code',
      'free photos',
      'ai picture',
      'remove background',
      'resize',
    ],
  },
  capabilities: [
    {
      id: 'design.use',
      label: 'Design Studio',
      description: 'Make flyers, posts, newsletters, business cards and signs in your own brand.',
      permission: 'design.use',
    },
  ],
  // Exist only while it runs in a business. Its migration registers the same list (the parity test checks).
  permissions: [
    {
      key: 'design.use',
      label: 'Use Design Studio',
      description:
        'See, make and change the business’s designs and templates. Removing one is for owners and admins.',
      defaultRoles: ['admin', 'member'],
    },
  ],
  billing: { model: 'free' },
  // A design is a record, so its timeline, tasks, files and search are core's. Its drawing is in the add-on's table.
  recordKinds: [
    {
      key: 'design_design',
      singular: 'Design',
      plural: 'Designs',
      nameLabel: 'Name',
      icon: 'file',
      writePermission: 'design.use',
    },
  ],
  tables: ['designs', 'design_versions', 'picture_asks'],
  // Search everything finds a design by its name or by the words written on it (ops/search.ts). Core leaves its own
  // group of designs out when this answered, and keeps it for anyone this doesn't run for.
  search: {
    query: 'design.search',
    kinds: [{ key: 'designs', singular: 'Design', plural: 'Designs', icon: 'file' }],
    covers: ['design_design'],
    permission: 'design.use',
  },
  // What it shares with other add-ons (HANDSFREEOS_ADDON_TEAMWORK_IMPLEMENTATION_PLAN.md): its brief, read first.
  shares: [
    {
      name: 'design.brief',
      what: 'What’s going on in Design Studio now: designs made and edited lately, and pictures the AI is making.',
    },
  ],
  // Its AI (docs/addon-architecture.md, "An add-on's AI"; the add-on teamwork plan, round 6): mostly the one other
  // add-ons' AIs hand a design to. It makes new designs only; one someone made is theirs to change.
  brain: {
    job: 'You make the business look sharp and the same everywhere: flyers, social posts, stories, cards, postcards, signs and email headers in its own logo, colors and font. When another add-on’s AI asks for a design (a Just Listed flyer, a finished-job post, a promotion), make it from the words you’re given, keep the words short, never invent prices, dates or claims, and say what you made and its name. On your own, look for designs started lately and left unfinished, and for a ready-made template that fits something coming up. Always make a new design: never change one someone on the team made. An AI picture costs money, so it waits for a person’s yes.',
    wakesOn: ['look.changed'],
    reads: ['design.design.list', 'design.starter.list'],
    doesAlone: ['design.design.make'],
    suggests: ['design.picture.make', 'design.picture.cut_out'],
  },
  events: {
    emits: [
      'design.design.created',
      'design.design.saved',
      'design.design.copied',
      'design.template.saved',
      'design.template.used',
      'design.starter.used',
      'design.design.made',
      'design.design.changed',
      'design.version.restored',
      'design.file.asked',
      'design.picture.asked',
      'design.photo.used',
      'design.design.resized',
      'design.aipicture.asked',
      'design.aipicture.finished',
      'design.review.made',
    ],
    consumes: [
      // The brand kit changed: every design that follows it catches up (design.brand.follow).
      'look.changed',
      // Someone put a design on a customer: the worker draws the file and keeps it there.
      'design.file.asked',
      // Someone asked for a design in Your pictures: the worker draws the page and keeps it there.
      'design.picture.asked',
      // A design gained a free stock photo: the worker tells the photo library, as its rules ask.
      'design.photo.used',
      // Someone asked the AI for a picture, or for a background taken away: the worker makes it.
      'design.aipicture.asked',
      // A customer left a new 5-star review (core's): drawn on the Customer review template when Content Creator
      // wants posts from reviews.
      'review.received',
      // A review was drawn: the worker draws each page into Your pictures and hands them to Content Creator.
      'design.review.made',
    ],
  },
  // Drawing a design's file or picture, one at a time (the worker module's `heavyJobs`), and making an AI picture.
  jobs: ['design.draw', 'design.aipicture'],
  // Its pages. The side menu shows the add-on as one row, named after it, that these pop out from, only while it
  // runs and to people who may open them.
  ui: {
    nav: [
      { key: 'designs', label: DESIGN_PAGES.designs, icon: 'palette', path: '' },
      {
        key: 'templates',
        label: DESIGN_PAGES.templates,
        icon: 'layout-template',
        path: 'templates',
      },
    ],
    // Use a design, in a campaign's email while it's written: the design made into the email's blocks.
    slots: [{ slot: 'campaign.email', permission: 'design.use' }],
    // On the phone (part 7): Designs, and one design to look at, share and reword. Templates and the editor's other
    // tools open the web there.
    phone: [
      { path: '', query: ['q'] },
      { path: ':designId', query: ['page'] },
    ],
  },
  ai: {
    directory:
      'make flyers, social posts, newsletters, business cards and signs in the business’s own brand, from ready-made templates or a blank page, with free photos, icons and QR codes, and keep templates to start the next one from',
  },
});
