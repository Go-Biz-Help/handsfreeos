/**
 * Where Design Studio's pages are, for the Assistant (server half, `ai.places`): each the way there from the side
 * menu, in the screens' own words (./words.ts), what's on it and how to do what people ask about there. Its pages pop
 * out of its one row in the side menu. Said only in businesses it runs in. Browser-safe and pure.
 */
import type { AppPlace } from '../../assistant/places-map';
import { DESIGN_SIZES } from './sizes';
import { DESIGN_GROUP_WORDS, DESIGN_PAGES as P, DESIGN_WORDS as W } from './words';

const NAME = W.title;
const D = W.designs;
const T = W.templates;
const N = W.newDesign;
const E = W.editor;
const L = W.download;

const sizes = DESIGN_SIZES.map((s) => s.name).join(', ');
const rail = Object.values(E.rail).join(', ');

export const DESIGN_PLACES: readonly AppPlace[] = [
  {
    label: P.designs,
    what: 'every design the business has made, the last changed first',
    where: [NAME, P.designs],
    onScreen: [
      `${D.newDesign}, ${D.search}, and ${D.all}, ${DESIGN_GROUP_WORDS.post} or ${DESIGN_GROUP_WORDS.print}`,
      `Each design with its small picture, name, size and when it was last changed; its ⋯ menu has ${D.open}, ${D.rename}, ${D.copy}, ${D.saveTemplate} and ${D.remove}`,
      `${N.title}: the ready sizes (${sizes}), or ${N.own} in inches or pixels, and a name`,
    ],
    howTo: [
      `Start a design: ${NAME} → ${P.designs} → ${D.newDesign}, pick a size, then ${N.start}. It opens in the editor`,
      `Make a newsletter: ${NAME} → ${P.designs} → ${D.newDesign} → Newsletter (a letter page) or Email header (the picture at the top of a campaign email)`,
      `Use a design again next month: its ⋯ menu → ${D.saveTemplate}. It’s then on ${NAME} → ${P.templates}, where ${T.use} starts a new design from it`,
      `Bring back a removed design: an owner or admin finds it in Search everything, under Archived, and presses Restore`,
    ],
    canChange: [
      'start a blank design in a ready size or a size of your own, rename one, copy one, save one as a template, and remove one (owners and admins)',
    ],
    notHere: [
      'ready-made templates to pick from: the only templates are the ones the business saved itself',
      'the Assistant can’t put words, pictures or shapes on a design yet: that’s done in the editor',
      'designs aren’t on the phone app yet: open HandsFreeOS on the web',
    ],
    path: '',
  },
  {
    label: P.templates,
    what: 'the business’s own templates: designs saved to start new ones from',
    where: [NAME, P.templates],
    onScreen: [
      `${T.search}, and each template with its small picture, name and size`,
      `Each one’s ${T.use}, and its ⋯ menu with ${T.change}, ${D.rename}, ${D.copy} and ${D.remove}`,
    ],
    howTo: [
      `Start from a template: ${NAME} → ${P.templates} → ${T.use}. A copy opens in the editor, and the template stays as it is`,
      `Make a template: on ${NAME} → ${P.designs}, a design’s ⋯ menu → ${D.saveTemplate}`,
      `Change a template: its ⋯ menu → ${T.change}. Designs already started from it stay as they are`,
    ],
    canChange: ['start a new design from a template, rename, copy or remove a template'],
    notHere: ['ready-made templates from HandsFreeOS: only the ones saved here'],
    path: 'templates',
  },
  {
    label: 'A design, in the editor',
    what: 'the page being designed, with everything to put on it and change about it',
    where: [NAME, P.designs],
    then: 'press the design',
    onScreen: [
      `Along the top: ${E.back}, the design’s name (press it to rename), whether it’s ${E.saved.toLowerCase()}, ${E.undo}, ${E.redo}, the zoom, and ${E.download}`,
      `On the left: ${rail}. ${E.rail.words} adds a heading, a subheading or body words, and the business’s own details (name, phone, website, address, license number); ${E.rail.pictures} adds one from Your pictures or uploads more; ${E.rail.shapes} adds a box, a rounded box, a circle or a line; ${E.rail.kit} has the logo, the brand color, the brand font and the page’s color; ${E.rail.layers} lists what’s on the page, the front first`,
      `In the middle: the page. Click a thing to pick it, drag to move it (it snaps to the page’s middle and edges and to other things), drag a corner to resize, the round handle to turn it, and double-click words, or press Enter, to type over them`,
      `On the right, for what’s picked: font, size, weight, bold, italic, underline, lining up, line spacing and color for words; fill, outline and rounded corners for shapes; rounded corners for pictures; and for everything ${E.panel.opacity.toLowerCase()}, ${E.panel.lineUp.toLowerCase()}, ${E.panel.order.toLowerCase()}, ${E.panel.lock}, ${E.panel.copy} and ${E.panel.remove}`,
      `${L.title}: ${L.png} or ${L.jpg}, and ${L.keep}`,
    ],
    howTo: [
      `Add the logo: ${E.rail.kit} → ${E.kit.addLogo}. The logo itself is set in Settings → Workspace → Brand kit`,
      `Put the brand color on something: pick it on the page, then ${E.rail.kit} → ${E.kit.useColor}; or its color on the right, where the brand color comes first`,
      `Get a file to post or print: ${E.download} → ${L.png} (sharpest) or ${L.jpg} (smaller). A design to print comes out at 300 dots an inch`,
      `Send it in an email: ${E.download} → ${L.keep}, then add it to a campaign email as a picture, above some words and a button (an email of only a picture often lands in spam)`,
      `Undo a change: ${E.undo} along the top, or Ctrl+Z (⌘Z on a Mac)`,
    ],
    notHere: [
      'more than one page, PDF files, cropping a picture, icons, QR codes, stock photos and AI pictures: none of these yet',
      'two people changing one design at once: the second to save is asked to reload first',
      'the Assistant can’t change what’s on the page: it can open it, rename it, copy it and read its words',
    ],
    path: '[designId]',
  },
];

/** Words Design Studio shares with core's pages, said outright so the Assistant doesn't mix them up. */
export const DESIGN_LOOK_ALIKES: readonly string[] = [
  'Design Studio’s Templates are designs to start from. Settings → Templates are saved words for texts and emails: a different thing',
  'A form’s, a booking page’s or an email’s own Design tab changes how that page looks. Design Studio makes pictures: flyers, posts, newsletters, cards and signs',
  'Your pictures (Settings → Workspace) is the business’s photo library. Design Studio puts those pictures on a design, and can save a finished design back there',
];
