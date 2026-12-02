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
    'Design your own flyers, social posts, newsletters, business cards and signs, with your logo, color and font already there. Start from a ready-made template or a blank page, change the words, pictures and shapes, add free photos, icons and QR codes, add pages, and download a picture to post or a PDF to print. Save any design as a template and start the next one from it.',
  category: 'marketing',
  version: '0.5.0',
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
      'canva',
      'qr code',
      'free photos',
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
  tables: ['designs', 'design_versions'],
  // Search everything finds a design by its name or by the words written on it (ops/search.ts). Core leaves its own
  // group of designs out when this answered, and keeps it for anyone this doesn't run for.
  search: {
    query: 'design.search',
    kinds: [{ key: 'designs', singular: 'Design', plural: 'Designs', icon: 'file' }],
    covers: ['design_design'],
    permission: 'design.use',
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
    ],
  },
  // Drawing a design's file or picture, one at a time (the worker module's `heavyJobs`).
  jobs: ['design.draw'],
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
  },
  ai: {
    directory:
      'make flyers, social posts, newsletters, business cards and signs in the business’s own brand, from ready-made templates or a blank page, with free photos, icons and QR codes, and keep templates to start the next one from',
  },
});
