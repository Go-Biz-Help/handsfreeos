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
const M = W.email;

const sizes = DESIGN_SIZES.map((s) => s.name).join(', ');
const kinds = Object.values(T.kinds).join(', ');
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
      `Start from a ready-made template instead of a blank page: ${D.templates} (or ${N.fromTemplate} in ${N.title}), then ${T.use} on one`,
      `Make a newsletter: ${NAME} → ${P.templates} → ${T.kinds.newsletter} has ready-made ones; or ${NAME} → ${P.designs} → ${D.newDesign} → Newsletter (a letter page) or Email header (the picture at the top of a campaign email) for a blank one`,
      `Use a design again next month: its ⋯ menu → ${D.saveTemplate}. It’s then on ${NAME} → ${P.templates} → ${T.yours}, where ${T.use} starts a new design from it`,
      `A design’s picture is blank for a moment: its small picture is being drawn again, after the brand kit changed or the Assistant made it`,
      `Bring back a removed design: an owner or admin finds it in Search everything, under Archived, and presses Restore`,
    ],
    canChange: [
      'start a blank design in a ready size or a size of your own, rename one, copy one, save one as a template, and remove one (owners and admins)',
    ],
    notHere: [
      'the Assistant can’t put words, pictures or shapes on a design yet: that’s done in the editor',
      'designs aren’t on the phone app yet: open HandsFreeOS on the web',
    ],
    path: '',
  },
  {
    label: P.templates,
    what: 'ready-made templates from HandsFreeOS, already in the business’s logo, color, font and details, and the business’s own saved ones',
    where: [NAME, P.templates],
    onScreen: [
      `A strip saying whose brand kit the templates are shown in (the logo, the color and the font), with ${T.changeKit} for people who may`,
      `${T.all}, ${kinds}, and ${T.yours}`,
      `Each ready-made template as its picture, name and size, the ones made for the business’s line of work first, marked ${T.forYou}; pressing one is ${T.use}`,
      `Under ${T.yours}: ${T.search}, and each of the business’s own with ${T.use} and a ⋯ menu with ${T.change}, ${D.rename}, ${D.copy} and ${D.remove}`,
    ],
    howTo: [
      `Start from a ready-made template: ${NAME} → ${P.templates}, pick a kind, then press one (${T.use}). A new design opens in the editor with the business’s logo, color, font, phone, website and address already on it; change the words to your own`,
      `Change the logo, color or font on all of them: ${T.changeKit} (Settings → Workspace → Brand kit). The templates, and every design that still follows the brand kit, change to match`,
      `Make a template of your own: on ${NAME} → ${P.designs}, a design’s ⋯ menu → ${D.saveTemplate}. It’s then under ${T.yours}`,
      `Change one of your own templates: ${T.yours}, its ⋯ menu → ${T.change}. Designs already started from it stay as they are`,
    ],
    canChange: [
      'start a new design from a ready-made template or one of the business’s own; rename, copy or remove one of the business’s own',
    ],
    notHere: [
      'the ready-made templates themselves can’t be changed, renamed or removed: use one, change the design it makes, and save that as a template of your own',
      'templates with stock photos, and templates with more than one page: not yet',
    ],
    path: 'templates',
  },
  {
    label: 'A design, in the editor',
    what: 'the page being designed, with everything to put on it and change about it',
    where: [NAME, P.designs],
    then: 'press the design',
    onScreen: [
      `Along the top: ${E.back}, the design’s name (press it to rename), whether it’s ${E.saved.toLowerCase()}, ${E.undo}, ${E.redo}, the zoom, ${M.open} and ${E.download}`,
      `On the left: ${rail}. ${E.rail.words} adds a heading, a subheading or body words, and the business’s own details (name, phone, website, address, license number); ${E.rail.pictures} adds one from Your pictures or uploads more; ${E.rail.shapes} adds a box, a rounded box, a circle or a line; ${E.rail.kit} has the logo, the brand color, the brand font and the page’s color; ${E.rail.layers} lists what’s on the page, the front first`,
      `In the middle: the page. Click a thing to pick it, drag to move it (it snaps to the page’s middle and edges and to other things), drag a corner to resize, the round handle to turn it, and double-click words, or press Enter, to type over them`,
      `On the right, for what’s picked: font, size, weight, bold, italic, underline, lining up, line spacing and color for words; fill, outline and rounded corners for shapes; rounded corners for pictures; and for everything ${E.panel.opacity.toLowerCase()}, ${E.panel.lineUp.toLowerCase()}, ${E.panel.order.toLowerCase()}, ${E.panel.lock}, ${E.panel.copy} and ${E.panel.remove}`,
      `${L.title}: ${L.png} or ${L.jpg}, and ${L.keep}`,
    ],
    howTo: [
      `Add the logo: ${E.rail.kit} → ${E.kit.addLogo}. The logo itself is set in Settings → Workspace → Brand kit`,
      `Put the brand color on something: pick it on the page, then ${E.rail.kit} → ${E.kit.useColor}; or its color on the right, where the brand color comes first`,
      `Why a color or font says “${E.panel.follows}”: it’s the brand kit’s own, and a design started from a ready-made template has many. Change the kit in Settings → Workspace → Brand kit and it changes here too; pick any other color or font and that thing stops following`,
      `Get a file to post or print: ${E.download} → ${L.png} (sharpest) or ${L.jpg} (smaller). A design to print comes out at 300 dots an inch`,
      `Send it as an email whose words stay words: ${M.open} along the top → pick an email campaign that’s still being written → say where each button goes → ${M.go}. Or from the campaign’s own email: ${M.use}, then save the email. It takes the place of what the email says, and the subject stays`,
      `How a design comes out as an email: in rows, one under the other. Words stay words and a filled box with a few words on it becomes a button; words laid over a photo, the logo and turned things become pictures, kept in Your pictures. iPhones and Apple Mail show its fonts; Gmail and Outlook show common ones like them`,
      `Why ${M.open} says it can’t: nothing on the design can stay as words (an email of only pictures often lands in spam, so add words below the photo); or parts become pictures and the person can’t add to Your pictures (an owner or admin can); or they don’t manage campaigns; or no email campaign is being written yet (start one in Campaigns)`,
      `Send it as one picture instead: ${E.download} → ${L.keep}, then add it to a campaign email above some words and a button`,
      `Undo a change: ${E.undo} along the top, or Ctrl+Z (⌘Z on a Mac)`,
    ],
    notHere: [
      'more than one page, PDF files, cropping a picture, icons, QR codes, stock photos and AI pictures: none of these yet',
      'two people changing one design at once: the second to save is asked to reload first',
      'the Assistant can’t change what’s on the page: it can open it, rename it, copy it and read its words',
      `the Assistant can’t run ${M.open} or ${M.use}: the person’s browser measures and draws the design. It can read a design’s words and write a campaign’s email in blocks itself`,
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
