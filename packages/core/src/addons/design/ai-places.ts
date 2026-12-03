/**
 * Where Design Studio's pages are, for the Assistant (server half, `ai.places`): each the way there from the side
 * menu, in the screens' own words (./words.ts), what's on it and how to do what people ask about there. Its pages pop
 * out of its one row in the side menu. Said only in businesses it runs in. Browser-safe and pure.
 */
import type { AppPlace } from '../../assistant/places-map';
import { AI_PICTURE_PRICE, AI_PICTURE_SHAPE_NAMES, CUTOUT_PRICE } from './aipictures';
import { DESIGN_BLANKS, DESIGN_MANY } from './blanks';
import { CHART_KINDS, CHART_NAMES, CHART_POINTS_MOST } from './charts';
import { MOST_WAVES } from './curve';
import { TABLE_COLS_MOST, TABLE_LOOKS, TABLE_ROWS_MOST } from './drawn-tables';
import { DESIGN_LIMITS, QR_LINK_MOST } from './doc';
import { DESIGN_GRAPHIC_GROUP_NAMES } from './graphics';
import { WORD_LOOKS } from './looks';
import { MOCKUPS } from './mockups';
import { MOTION_RAMP_NAMES, MOTION_RAMPS, PAGE_SECONDS_MOST } from './motion';
import { STOCK_LIBRARY } from './photos';
import { STOCK_MEDIA, stockSongCredit, stockVideoCredit } from './stock';
import { DESIGN_SIZES } from './sizes';
import { CROP_SHAPE_NAMES, TEXT_EFFECT_NAMES } from './things';
import { VIDEO_SECONDS_MOST } from './video';
import { DESIGN_GROUP_WORDS, DESIGN_PAGES as P, DESIGN_WORDS as W } from './words';

const NAME = W.title;
const D = W.designs;
const T = W.templates;
const N = W.newDesign;
const E = W.editor;
const L = W.download;
const M = W.email;
const V = W.versions;
const A = W.attach;
const G = E.pages;
const I = E.aiWords;
const hows = Object.values(I.hows).join(', ');
const R = E.panel;
const C = E.crop;
const S = E.sound;
const K = E.clip;
const F = E.stock;
const effects = Object.values(TEXT_EFFECT_NAMES).join(', ');
const looks = WORD_LOOKS.map((l) => l.name).join(', ');
const cropShapes = Object.values(CROP_SHAPE_NAMES).join(', ');
const graphicKinds = Object.values(DESIGN_GRAPHIC_GROUP_NAMES).join(', ').toLowerCase();
const chartKinds = CHART_KINDS.map((k) => CHART_NAMES[k].toLowerCase()).join(', ');
const tableLooks = TABLE_LOOKS.map((l) => l.name.toLowerCase()).join('; ');
const X = E.aiPictures;
const Z = W.resize;
const pictureShapes = Object.values(AI_PICTURE_SHAPE_NAMES).join(', ');
const PH = W.phone;
const Y = W.many;
const blanks = DESIGN_BLANKS.filter((b) => b.offered)
  .map((b) => b.label.toLowerCase())
  .join(', ');

const O = W.mockup;
const products = MOCKUPS.map((m) => m.name.toLowerCase()).join(', ');
const productKeys = MOCKUPS.map((m) => m.key).join(', ');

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
      `Each design with its small picture (its first page), name, size, how many pages when it has more than one, and when someone last changed it; its ⋯ menu has ${D.open}, ${D.rename}, ${D.copy}, ${D.saveTemplate} and ${D.remove}`,
      `${N.title}: the ready sizes (${sizes}), or ${N.own} in inches or pixels, and a name`,
      `On the phone it’s More → ${NAME}: each design with its small picture, and ${PH.search}. Opening one shows a page of it as a picture (${PH.pageBefore} and ${PH.pageNext} when it has more), ${PH.share}, and ${PH.words.title}: each box of words on the page to type over, with ${PH.words.save}. It needs signal`,
    ],
    howTo: [
      `Start a design: ${NAME} → ${P.designs} → ${D.newDesign}, pick a size, then ${N.start}. It opens in the editor`,
      `Start from a ready-made template instead of a blank page: ${D.templates} (or ${N.fromTemplate} in ${N.title}), then ${T.use} on one`,
      `Make a newsletter: ${NAME} → ${P.templates} → ${T.kinds.newsletter} has ready-made ones; or ${NAME} → ${P.designs} → ${D.newDesign} → Newsletter (a letter page) or Email header (the picture at the top of a campaign email) for a blank one`,
      `Use a design again next month: its ⋯ menu → ${D.saveTemplate}. It’s then on ${NAME} → ${P.templates} → ${T.yours}, where ${T.use} starts a new design from it`,
      `A design’s picture is blank for a moment: its small picture is being drawn again, after the brand kit changed or the Assistant made it`,
      `Bring back a removed design: an owner or admin finds it in Search everything, under Archived, and presses Restore`,
      `Find a design by what it says: Search everything (Ctrl+K, or ⌘K on a Mac) finds a design or a template by its name and by the words written on it, on any page, and says “Words on it” with the line that found it`,
      `Fix a typo or change a price from the phone: More → ${NAME}, open the design, type over the words under ${PH.words.title}, then ${PH.words.save}. Only the words change and everything stays where it is; ${PH.words.undo} on the note that follows puts them back, and the design as it was is kept in ${V.title}. A locked box is unlocked in the editor on the web first`,
      `Send a design to someone from the phone: More → ${NAME}, open it, then ${PH.share}. The page on screen goes as a picture through the phone’s own share sheet: a text, an email, Photos or a printer. For a PDF, use ${E.download} on the web`,
    ],
    canChange: [
      'start a blank design in a ready size or a size of your own, rename one, copy one, save one as a template, bring back an earlier version of one, put one on a customer as a PDF or a PNG, and remove one (owners and admins)',
      'the Assistant can make a whole design from what it should say (design_make_design): a size, then for each page a headline and, as wanted, a line above it, a line under it, up to six points, an offer, what to do next and a picture from Your pictures. It comes out in the brand kit’s logo, color and font, with the business’s phone and website at the bottom, and opens in the editor to finish by eye',
    ],
    notHere: [
      `on the phone: starting a design, adding or moving things, pictures, pages, templates, earlier versions and a PDF. Those are in ${NAME} on the web. The phone shows a design, shares a page of it as a picture and changes its words`,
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
      'templates with stock photos: not yet. The ready-made ones are one page each; add pages in the editor',
    ],
    path: 'templates',
  },
  {
    label: 'A design, in the editor',
    what: 'the page being designed, with everything to put on it and change about it',
    where: [NAME, P.designs],
    then: 'press the design',
    onScreen: [
      `Along the top: ${E.back}, the design’s name (press it to rename), whether it’s ${E.saved.toLowerCase()}, ${E.undo}, ${E.redo}, the zoom, ${E.motion.play} (the design plays on the page, from the page that’s showing; Esc stops it), ${M.open}, ${E.download}, and a ⋯ menu (${E.more}) with ${V.open}, ${Z.action}, ${A.open} and ${Y.open}`,
      `On the left: ${rail}. ${E.rail.words} adds a heading, a subheading or body words, under ${E.words.looks} words in a look where a font, a color and an effect go together (${looks}), the business’s own details (name, phone, website, address, license number), and under ${E.words.blanks} a blank for a customer’s own (${blanks}, or ${E.words.mailing}); ${E.rail.pictures} adds one from Your pictures or uploads more, makes one with AI (${X.title}), and under ${E.pictures.free} finds a free photo from ${STOCK_LIBRARY}; ${E.rail.videos} adds a video clip and ${E.rail.music} the design’s one sound, each from the computer or a free one from ${STOCK_MEDIA}; ${E.rail.shapes} adds a box, a rounded box, a circle or a line; ${E.rail.icons} adds a simple line icon (a phone, a star, a house, a wrench…); ${E.rail.graphics} adds a small drawing to dress the page with, in up to three colors (${graphicKinds}); ${E.rail.frames} adds a frame, which is a shape that holds a picture (a box, a circle, a star, a heart and the other shapes), or under ${E.frames.grids} several frames laid out together; ${E.rail.charts} adds a chart drawn from names and numbers typed in (${chartKinds}); ${E.rail.tables} adds a table, rows and columns of words for a price list, opening hours or a schedule, in a ready-made look (${tableLooks}); ${E.rail.qr} adds a QR code for a link; ${E.rail.kit} has the logo and any more logos, the brand color and any more colors, the brand font, the heading font and the page’s color; ${E.rail.layers} lists what’s on the page, the front first`,
      `In the middle: the page. Click a thing to pick it, drag to move it (it snaps to the page’s middle and edges and to other things), drag a corner to resize, the round handle to turn it, and double-click words, or press Enter, to type over them. Shift and a click picks several things, which then move, resize and turn as one; a group is picked whole with one click; double-clicking a picture opens ${C.title}`,
      `On the right, for a box of words, first ${I.title}: a box to say what the words should be with ${I.write}, and ${hows} for the words already there. Up to three ways come back, and pressing one puts it in the box`,
      `On the right, a panel with two tabs along its top: ${E.side.look} for how what’s picked looks, and ${E.side.motion} for how it moves. The tab stays as the person left it while they pick other things`,
      `On the right under ${E.side.look}, for what’s picked: font, size, weight, bold, italic, underline, lining up, line spacing and color for words; ${R.effect} for words too, each on a tile that shows it on two letters (${effects}); ${R.curve} and ${R.wave} for words, two sliders under it; fill, outline and rounded corners for shapes; ${R.threeD} for words and for any shape but a line (${R.threeDOn}, then ${R.threeDDepth}, ${R.threeDTurn}, ${R.threeDTilt}, ${R.threeDColor} and ${R.threeDShadow}); ${R.crop}, ${X.cutOutTitle} (for one from Your pictures), ${R.frame} (${R.frameBox}, ${R.frameOval} or a drawn shape like a star or a heart) and rounded corners for pictures, with who took a free photo; ${R.frameChoose} and its shape for an empty frame; ${R.frameAnother}, ${R.framePart} and ${R.frameTakeOut} for a picture in a frame; color for an icon; for a graphic its color, ${R.color2.toLowerCase()} and ${R.color3.toLowerCase()} where it has them; for a chart ${R.chartKind.toLowerCase()}, ${R.chartData.toLowerCase()} (a row each, up to ${CHART_POINTS_MOST}, and rows pasted from a spreadsheet fill them all), ${R.chartOf.toLowerCase()} for a progress bar, ring or dots, ${R.chartShow.toLowerCase()} (${R.chartNames.toLowerCase()}, ${R.chartNumbers.toLowerCase()}, and what’s written before and after a number, like $ or %), its color and ${R.chartMany.toLowerCase()}, ${R.chartInk.toLowerCase()}, its font and ${R.chartScale.toLowerCase()}; for a table ${R.tableRows.toLowerCase()} and ${R.tableCols.toLowerCase()} (up to ${TABLE_ROWS_MOST} by ${TABLE_COLS_MOST}), ${R.tableHeader.toLowerCase()} (${Object.values(R.tableHeaders).join(', ').toLowerCase()}), ${R.tableSide.toLowerCase()}, ${R.tableStripes.toLowerCase()}, ${R.tableLines.toLowerCase()} (${Object.values(R.tableLinesOf).join(', ').toLowerCase()}), ${R.tableAligns.toLowerCase()}, its color, ${R.tableInk.toLowerCase()}, its font and ${R.tableSize.toLowerCase()}; ${R.link.toLowerCase()}, color and ${R.behind.toLowerCase()} for a QR code; ${R.group} and ${R.ungroup} with several things picked; and for everything ${E.panel.opacity.toLowerCase()}, ${E.panel.lineUp.toLowerCase()}, ${E.panel.order.toLowerCase()}, ${E.panel.lock}, ${E.panel.copy} and ${E.panel.remove}`,
      `On the right under ${E.side.motion}: how what’s picked moves when the design plays (${E.motion.comesIn.toLowerCase()}, ${E.motion.whileShown.toLowerCase()}, ${E.motion.goesOut.toLowerCase()}, when each starts and how long it takes, its ${E.motion.ramp.toLowerCase()} and its ${E.motion.pace.toLowerCase()}), each way on a tile that plays itself under the pointer, and with nothing picked how long the page shows, ${E.motion.pageAll.toLowerCase()} one after another, how it goes to the next page, and under ${S.title} how the design’s one sound plays (the sound itself is added under ${E.rail.music} on the left)`,
      `Under the page: ${G.label}, a strip with a small picture of each page. Press one to work on it; beside them, ${G.earlier}, ${G.later}, ${G.copy}, ${G.remove} and ${G.add}. A design holds up to ${DESIGN_LIMITS.pages} pages. They start all one size, and any page can be given a size of its own`,
      `On the right, with nothing picked: the page’s color, and under ${Z.sizeLabel} the size of the page that’s showing, with ${Z.action}`,
      `${L.title}: ${L.png}, ${L.jpg} or ${L.pdf}; on a design with more than one page, every page or the one showing; ${L.clear} for a PNG; ${L.edges} for a PDF of a design to print; and ${L.keep}`,
      `${V.title}: the design as each sitting left it, the newest first, each with when and who, shown as a picture, with ${V.restore}`,
      `${A.title}: search for a customer or a company and pick one, then ${A.pdf} or ${A.png}, then ${A.go}`,
      `${Z.title}: the ready sizes, or a size of your own; then ${Z.what}: the design itself (every page), only the page that’s showing when there’s more than one, or ${Z.copy}; then ${Z.confirmHere}, or ${Z.confirm} for a copy`,
      `${Y.title}: which blanks the design fills in; ${Y.search}, ${Y.everyone}, ${Y.clients} or ${Y.leads}, and a tag, to find customers to tick (up to ${DESIGN_MANY.most}); ${Y.preview}, a picture of each ticked customer’s copy, one at a time; who has nothing on file for a blank; and ${Y.get}: ${Y.pdf}, ${Y.zip} or ${Y.files}`,
    ],
    howTo: [
      `Add the logo: ${E.rail.kit} → ${E.kit.addLogo}. The logo itself is set in Settings → Workspace → Brand kit`,
      `Put the brand color on something: pick it on the page, then ${E.rail.kit} → ${E.kit.useColor}; or its color on the right, where the brand color comes first`,
      `Use another of the brand kit’s colors or logos: ${E.rail.kit} → ${E.kit.moreColors} (click one with a thing picked) or ${E.kit.moreLogos} (click one to add it). They’re kept in Settings → Workspace → Brand kit; a color picked from them stays as picked, and only the main logo changes on a design when the kit’s logo changes`,
      `Put a heading in the brand kit’s heading font: pick the words, then ${E.rail.kit} → ${E.kit.headingFont} → ${E.kit.useFont}. New headings and subheadings start in it, and a ready-made template’s bold words are in it; pick the heading font in Settings → Workspace → Brand kit and they all change to match`,
      `Why a color or font says “${E.panel.follows}”: it’s the brand kit’s own, and a design started from a ready-made template has many. Change the kit in Settings → Workspace → Brand kit and it changes here too; pick any other color or font and that thing stops following`,
      `Get a file to post or print: ${E.download} → ${L.png} (sharpest), ${L.jpg} (smaller) or ${L.pdf} (every page in one file, at its real size). A design to print comes out at 300 dots an inch`,
      `Make both sides of a card, a carousel’s slides or a newsletter of several pages: ${G.add} under the page. Each page is its own picture; ${E.download} → ${L.png} or ${L.jpg} with every page picked hands them over in one zip file, and ${L.pdf} puts them in one file`,
      `Send it to a print shop: ${E.download} → ${L.pdf}, and tick ${L.edges} if the shop asks for bleed and crop marks: the picture runs an eighth of an inch past the cut on every side, with marks where to cut. Only a design measured in inches has them`,
      `Get a logo or a sticker with nothing behind it: ${E.download} → ${L.png} → ${L.clear}. The page’s own color is left out`,
      `Go back to how a design was: ⋯ → ${V.open}, pick one, then ${V.restore}. What’s there now is kept as a version first, so nothing is lost. One is kept each time someone comes back to a design after half an hour away or picks it up from someone else, and the newest ${DESIGN_LIMITS.versions} are kept`,
      `Put a design on a customer’s page, as a proof say: ⋯ → ${A.open}, pick who, then ${A.pdf} (every page) or ${A.png} (the first page), then ${A.go}. HandsFreeOS draws the file, and in about a minute it’s under Files on their page and on their timeline. Changing the design later doesn’t change that file. It needs someone who can add and edit customers. The box picks a customer or a company; the Assistant can also put one on a lead or a record, a job say`,
      `Put a customer’s name or address on a design: ${E.rail.words} → ${E.words.blanks}, then press one (${blanks}), or ${E.words.mailing} for a postcard’s back. Or pick a box of words and use ${R.addBlank} on the right to add one to its words. It shows as typed, like {{person.first_name}}, until the design is made for somebody`,
      `Make one design for each of many customers (thank-you cards, certificates, postcards with each address): ⋯ → ${Y.open}, tick who gets one, look at each one’s copy under ${Y.preview}, then ${Y.pdf} (a page for each, to print), ${Y.zip} (a JPG for each, named for them) or ${Y.files} (a PDF under Files on each customer’s page). Up to ${DESIGN_MANY.most} customers at a time, and ${DESIGN_MANY.pages} pages in one download`,
      `What a blank says for someone with nothing on file: nothing, and the space closes up, so an address with no street has no empty line. To write something instead, type it like {{person.first_name | default:"neighbor"}}. ${Y.title} says who has nothing for which blank before anything is made`,
      `A blank on a design that’s put on one customer (⋯ → ${A.open}) is filled for that customer too. ${E.download} and ${L.keep} leave blanks as typed; a design made into an email keeps the ones a campaign fills (first name, last name, full name, email, phone, city) and leaves the others out`,
      `Send it as an email whose words stay words: ${M.open} along the top → pick an email campaign that’s still being written → say where each button goes → ${M.go}. Or from the campaign’s own email: ${M.use}, then save the email. It takes the place of what the email says, and the subject stays`,
      `How a design comes out as an email: in rows, one under the other. Words stay words and a filled box with a few words on it becomes a button; words laid over a photo, words with an effect, curved or wavy words, the logo and turned things become pictures, kept in Your pictures. iPhones and Apple Mail show its fonts; Gmail and Outlook show common ones like them`,
      `Why ${M.open} says it can’t: nothing on the design can stay as words (an email of only pictures often lands in spam, so add words below the photo); or parts become pictures and the person can’t add to Your pictures (an owner or admin can); or they don’t manage campaigns; or no email campaign is being written yet (start one in Campaigns)`,
      `Send it as one picture instead: ${E.download} → ${L.keep}, then add it to a campaign email above some words and a button`,
      `Use a free photo: ${E.rail.pictures} → ${E.pictures.free}, type what it should show, press ${E.photos.go}, then click one. They come from ${STOCK_LIBRARY}: free to use on anything the business makes, with no credit needed on the design. Who took it shows on the right when the photo is picked. If ${E.pictures.free} isn’t there, free photos aren’t set up on this HandsFreeOS yet: use one of Your pictures`,
      `Make a picture with AI: ${E.rail.pictures} → ${X.title}, say what it should show, pick a shape (${pictureShapes}), then press the button, which says its price (${AI_PICTURE_PRICE}, from the business’s balance, charged once it’s made). It takes about a minute while the person keeps working, then it’s on the page and in Your pictures. It comes without words: type those on the page. It’s for people who can change the business’s pages; if ${X.title} isn’t there for them, AI pictures aren’t set up on this HandsFreeOS yet`,
      `Take a picture’s background away: pick a picture from Your pictures on the page, then ${X.cutOutTitle} on the right (${CUTOUT_PRICE}). In about half a minute the picture on the page is swapped for one with nothing behind what it shows, kept in Your pictures beside the first; ${E.undo} puts the first one back. It works best on a picture of one clear thing: a person, a product, a truck. Not for a free photo or the logo`,
      `Change a design’s size, a post into a story say: ⋯ → ${Z.action}, pick a ready size or type one, leave ${Z.what} on the design itself, then ${Z.confirmHere}. Every page changes at once: everything keeps its place and is made bigger or smaller to fit, and backgrounds stretch to the new edges. A very different shape leaves room to move things into. ${E.undo} takes it back`,
      `Keep the design and get it in another size too, a flyer as a square post say: ⋯ → ${Z.action}, pick the size, pick ${Z.copy}, then ${Z.confirm}. The copy opens in the new size, named for it, and the first design stays as it is`,
      `Give one page a size of its own, a story after a square post say: press the page in the strip, click an empty part of the page so nothing is picked, then ${Z.action} under ${Z.sizeLabel} on the right. It starts on only that page; pick the size, then ${Z.confirmHere}. The other pages stay as they are, each page downloads at its own size (a PDF’s pages are each their own size), and Designs shows the design at its first page’s size. A page added from the strip is the size of the page it comes after`,
      `Crop a picture: pick it, then ${R.crop} on the right (or double-click it on the page). Drag the box to the part to show, drag a corner to change its size, or pick a shape (${cropShapes}), then ${C.done}. The picture stays as big on the page; ${R.showAll} brings the rest back`,
      `Put a picture in a circle: pick it, then ${R.frame} → ${R.frameOval}. A square picture comes out a circle, any other an oval. The list under it cuts it to a star, a heart, a hexagon and the other shapes`,
      `Put a picture in a frame: ${E.rail.frames}, click a shape, then ${R.frameChoose} on the right (or double-click the frame) and click a picture. The frame keeps its place and its shape and shows as much of the picture as fits; make the frame any shape and the picture is never stretched. ${R.framePart} picks another part of it, ${R.frameAnother} swaps it, and ${R.frameTakeOut} leaves the empty frame`,
      `Make a photo collage: ${E.rail.frames} → ${E.frames.grids}, click a layout (two side by side, one big with two beside it, four, nine and more), then open ${E.rail.pictures} and click pictures: each goes in the grid’s next empty frame. Double-click one frame to change only its picture or its part. The grid is a group, so it moves and resizes as one`,
      `Add an icon: ${E.rail.icons}, find one by a plain word (phone, star, house) or its kind, and click it. It comes in the brand color when there is one, and its color is on the right`,
      `Add a graphic, a seal behind a price or a ribbon behind a heading say: ${E.rail.graphics}, find one by a plain word (ribbon, seal, arrow, line) or press its kind, and click it. It comes in the brand color when there is one; its colors are on the right, and ${E.panel.order.toLowerCase()} puts it behind the words`,
      `Add a chart: ${E.rail.charts}, click a kind (${chartKinds}), then on the right type your own names and numbers over ours under ${R.chartData}, a row each; ${R.chartAdd} adds one, and rows copied from a spreadsheet can be pasted into a ${R.chartName} box to fill them all. A progress bar, ring or dots shows one number: type what it’s out of under ${R.chartOf}, or leave that empty for a percent`,
      `Add a table, a price list or opening hours say: ${E.rail.tables}, click a look, then double-click a cell on the page and type your own words over ours. Tab goes to the next cell, Shift+Tab goes back, and Esc is done. On the right, ${R.tableRows} and ${R.tableCols} add and take out rows and columns (while typing in a cell, a row or column goes in right there), and rows copied from a spreadsheet can be pasted into a cell to fill the cells from it on. Each column is as wide as its words need, and long words go onto a second line`,
      `Add a QR code: ${E.rail.qr}, type or paste the link under ${E.qr.link}, then ${E.qr.add}; or press ${E.qr.website} or ${E.qr.phone} under ${E.qr.yours}. For a booking page, a form or a review page, copy its link where it’s shared and paste it. Keep the link under ${QR_LINK_MOST} letters; with ${R.noBehind.toLowerCase()} it only scans on a pale page; and point a phone’s camera at it on screen before printing`,
      `Make words stand out on a photo: pick the words, then ${R.effect} on the right: ${effects}, each with ${R.effectAmount.toLowerCase()} and, but for ${TEXT_EFFECT_NAMES.hollow} and ${TEXT_EFFECT_NAMES.neon} (which are in the words’ own color), a color of its own`,
      `Curve words into an arch, a dip or a ring round a logo: pick the words, then slide ${R.curve} on the right. Right arches them, left dips them, and all the way either side is a full ring; anywhere in between works. The box stays where it is. ${R.curveStraight} makes them straight again`,
      `Make words wavy: pick them, then slide ${R.wave} on the right: right for waves that rise first, left for waves that fall first. ${R.waves} sets how many cross the box, 1 to ${MOST_WAVES}; more waves are lower ones. Words are curved or wavy, never both: each slider takes the other off`,
      `Give a shape or words depth: pick it, then ${R.threeD} on the right → ${R.threeDOn}. ${R.threeDDepth} is how thick it is; ${R.threeDTurn} and ${R.threeDTilt} are which way it faces, so which of its sides show (seen straight on, none does); ${R.threeDColor} is a shade of its own color until another is picked; and ${R.threeDShadow} is the soft shadow below. Words in 3D show without an effect: picking an effect makes them flat again. A line, a picture and an empty frame have no 3D`,
      `Start with words that already stand out: ${E.rail.words} → ${E.words.looks}, then press one (${looks}). It adds its own sample words; double-click them to type over them, and change the font, color or effect like any other words`,
      `Move several things together: Shift and a click on each (or Ctrl+A, ⌘A on a Mac, for everything on the page), then drag any of them. ${R.group} (Ctrl+G) keeps them together from then on: one click picks the group, a second click picks one thing in it, and ${R.ungroup} (Ctrl+Shift+G) lets them go`,
      `See sizes in inches in place of pixels, or the other way round: pick a thing, then ${R.showIn} at the foot of its sizes on the right → ${R.units.in} or ${R.units.px}. With nothing picked it’s under ${Z.sizeLabel}. An inch is 96 pixels. It changes what’s read and typed and the size said beside a thing as it’s resized, never the design, and each person’s pick is kept in their own browser: one for designs to post and one for designs to print`,
      `Make something move: pick it on the page, then ${E.side.motion} at the top of the panel on the right and a tile under ${E.motion.comesIn} (${E.motion.goesOut} and ${E.motion.whileShown} are under it). The tile plays itself under the pointer, and pressing it plays that part of the page once. ${E.motion.startsAfter} makes it wait, so things come in one after another`,
      `Set exactly when something moves and for how long: pick it, then ${E.side.motion} at the top of the panel on the right. Under ${E.motion.comesIn}, ${E.motion.startsAfter} is how many seconds after its page starts and ${E.motion.takes} is how long coming in lasts. Under ${E.motion.goesOut}, ${E.motion.startsAfter} is when it starts to leave (left alone, it’s gone just as the page ends) and ${E.motion.takes} is how long that lasts. The small round arrow beside a time puts it back. ${E.motion.ramp} is how its speed changes on the way: ${MOTION_RAMPS.map((k) => MOTION_RAMP_NAMES[k]).join(', ')}, or ${E.motion.rampOwn}`,
      `Make a whole page come in: click an empty part of the page so nothing is picked, then ${E.side.motion} at the top of the panel on the right → ${E.motion.pageAll} and a tile. Everything on the page comes in that way, one after another from the top down. ${E.motion.none} takes it off again`,
      `Set how long a page shows and how it goes to the next: with nothing picked, ${E.side.motion} at the top of the panel on the right → ${E.motion.pageShows} (1 second to ${PAGE_SECONDS_MOST / 60} minutes), and a tile under ${E.motion.turn}`,
      `Watch the design move: ${E.motion.play} along the top plays it on the page from the page that’s showing, with its sound when it has one (the speaker button on the bar turns the sound off and on); drag the bar to go through it, and Esc or ${E.motion.stop} goes back to changing it. A ${L.png}, a ${L.jpg} or a ${L.pdf} from ${E.download} is a still picture: everything is in its place`,
      `Get a video of the design to post as a reel or a story: ${E.download} → ${L.video}. It’s the design playing, as an MP4, made in the person’s browser: every page one after another, or the page that’s showing alone. It comes out at the page’s own shape, up to full HD, and can be up to ${VIDEO_SECONDS_MOST / 60} minutes long. A sound on the design is in the video: the dialog says “${L.videoWithSound}” when it will be, and says first when a browser can’t put it in. The dialog says how far along it is, and ${L.videoStop} gives it up. Where a browser can’t make an MP4 the dialog says so first: Chrome and Edge on a computer can`,
      `Put a sound on a design, music or a voice: ${E.rail.music} on the left → ${S.add}, and pick a file from the computer. ${S.kinds} One sound plays under the whole design, in ${E.motion.play} and in a video. How it plays is on the right: ${S.plays} under ${E.rail.music} opens it, or click an empty part of the page so nothing is picked, then ${E.side.motion} at the top of the panel on the right → ${S.title}. There: ${S.volume}; ${S.at} (when in the design it starts); under ${S.part}, ${S.from} and ${S.to} (where in the sound itself it begins and stops); under ${S.fades}, ${S.fadeIn} and ${S.fadeOut}, each in seconds, where 0 is no fade; and for a sound shorter than the design ${S.again}. Under ${E.rail.music}, ${S.another} swaps it for another file and ${S.remove} takes it off; the file stays with the design’s files`,
      `Time things to the beat of the music: a song’s beat is found by listening as the sound is added, and marked as thin lines down the timeline. Under ${S.title} → ${S.beat}: ${S.bpm} and ${S.beatFirst} (where in the sound the first one falls) put it right when the marks are off the music, ${S.beatHalf} and ${S.beatDouble} for a beat heard at twice or half its speed, ${S.beatFind} for a sound that has none marked (${S.beatMine} to type it instead), and ${S.beatOff}. On the timeline a drag lands on a beat that’s near, and says “on the beat”: a thing’s block, an end of it, a page’s right edge (so the page gives way on the beat), and the sound’s own edges and fades. The beat only marks time: nothing about how the sound is heard changes`,
      `Put a video clip on a page: ${E.rail.videos} on the left → ${K.add}, and pick a file from the computer. ${K.kinds} It goes on the page that’s showing, or into a frame that’s picked, and it’s moved, sized, cropped and layered like a picture. It starts when its page starts, and a page shorter than the clip is made as long as it, so all of it is seen. It plays in ${E.motion.play} and in a video from ${E.download}; a ${L.png}, a ${L.jpg} or a ${L.pdf} shows its first picture. Under ${K.inDesign} are the clips the design already holds: a click puts one on another page. A clip plays without its own sound for now: music or a voice is a sound on the design`,
      `Cut a clip to the part that matters: pick it on the page, then ${E.side.motion} at the top of the panel on the right → ${K.title}. ${K.from} and ${K.to} are where in the clip itself it starts and stops, in seconds; the small round arrow beside ${K.to} puts it back to the clip’s own end. Under them it says what happens against the page: the clip is cut short by its page (a button there shows the page for as long as the clip), or it runs out first and holds its last picture, and ${K.again} makes it start over until the page ends`,
      `Use a free video: ${E.rail.videos} on the left → ${F.videos}. The ones picked most show at once; or type what it should show, pick a shape, press ${F.go}, then click one. It’s copied into the design (a moment for a big one) and goes on the page that’s showing, or into a frame that’s picked, and from then on it’s a clip like any other: cut, moved, cropped and played the same. They come from ${STOCK_MEDIA}: free to use on anything the business makes, with nothing owed; “${stockVideoCredit}” shows under ${K.title} when one is picked. One over 25 MB or 3 minutes can’t be kept: pick a shorter one. If ${F.videos} isn’t there, free videos aren’t set up on this HandsFreeOS yet: add a clip from the computer`,
      `Use free music: ${E.rail.music} on the left → ${F.music}. The ones picked most show at once; or type a mood, a kind of music or an instrument and press ${F.go}. Press the play button on a song to hear it, then ${F.use} beside it. It’s copied into the design and plays under all of it, its beat is found and marked on the timeline, and everything under ${S.title} on the right works on it as on a sound from the computer. It comes from ${STOCK_MEDIA}: free to use, with nothing owed; “${stockSongCredit}” shows under its name. If ${F.music} isn’t there, free music isn’t set up on this HandsFreeOS yet: add a sound from the computer`,
      `See and drag when everything happens: ${E.timeline.open} along the top, beside ${E.motion.play}, opens the timeline under the page. It has a ruler, a row for the pages, a row for the sound, and a row for each thing on the page that’s showing. Drag a thing’s block to change when it comes in or goes out, or an end of the block to change how long that takes. Drag the right edge of a page’s block to change how long the page shows. Drag the sound’s block to change when it starts, its edges to cut its start or its end, and the two round handles on its top to set how long it fades in and out. A drag lines up with whatever is near (hold Alt to put it anywhere), and one drag is one step for ${E.undo}. Click or drag along the ruler to see the design at any moment. Each of these is the same number as its box under ${E.side.motion} on the right, and a click on a thing’s row opens it`,
      `Show a design on a product, to show a customer before anything is printed: ⋯ → ${O.open}, press a product (${products}), pick its color and slide ${O.size}, then ${O.go} (a PNG) or ${L.keep}. It’s the page that’s showing, or the one picked under ${O.page}, on a drawing of the product: a yard sign, a framed poster and business cards take the page’s own shape, and on the others the page sits whole in the part that’s printed. Nothing in the design changes`,
      `Undo a change: ${E.undo} along the top, or Ctrl+Z (⌘Z on a Mac)`,
      `Get words written, or written again: pick a box of words, then ${I.title} at the top of the right-hand panel. Type what they should say and press ${I.write}, or press one of ${hows}. Press one of the ways that come back to put it in the box; ${E.undo} brings the old words back. Each ask counts toward the business’s daily AI limit`,
      `Have the Assistant change the design while it’s open: ${E.assistant.open} along the top (Ctrl+J, or ⌘J on a Mac). The editor moves over for it; say what to change, press Confirm on its card, and the page shows it at once. ${E.undo} takes it back, and the design as it was is kept in ${V.title}`,
    ],
    canChange: [
      'the Assistant can change a design a step at a time (design_change_design, after reading it with design_get_design): add words, a shape, a picture from Your pictures, the logo, an icon (by what it shows), a graphic (add_graphic, by its key or a word for what it shows: a seal, a ribbon, a wavy line, a blob, sparkles, a wreath), a chart (add_chart, with its kind and the person’s own names and numbers in data: never made-up ones), a table (add_table, with the person’s own words in cells, a list of rows each a list of its cells: never made-up prices, hours or dates), a QR code for a link, or a free photo; add a frame that holds a picture (add_frame, empty or with pictureId or photo) or a photo grid for a collage (add_grid, with pictureIds and photos to fill it in reading order); put a picture in a frame, swap it or take it out (change with pictureId, photo or takeOut); add words in a ready-made look (add_words with look); change a thing’s words, font, size, color, place, size on the page, turn, see-through, lock and what it’s in front of; put an effect on words; make words, or any shape but a line or a frame, 3D or flat again (threeD, with threeDDepth, threeDTurn and threeDTilt in degrees, threeDColor and threeDShadow), which takes words’ effect off; curve words into an arch, a dip or a full ring (curve, from -1 to 1), or make them wavy (wave, with waves for how many); crop a picture to a square, tall, wide or story shape around its middle, or cut it to a circle or a drawn shape (frame); change a chart’s kind, its names and numbers, what it’s out of, its colors, font and what shows; change a table’s words (cells, all of them at once), its look (table, or header, side, stripes and lines one at a time), how its columns line up (aligns), its colors, font and the size of its words; group things or let a group go; copy or remove a thing; make a thing move when the design plays (comeIn, whileShown and goOut, each a way or none; startAt and comeInFor for when it comes in and for how long, goOutAt and goOutFor for when it leaves and for how long, all in seconds; ramp for how its speed changes; pace); change a page’s color, how long it shows (seconds), how it gives way to the next page (turn) and everything on it coming in one after another (comeIn on change_page); put a free song under the design (add_sound, with the sound that design_bring_in_free_media answered) and change the design’s sound (change_sound: volume from 0 to 100; soundAt for when in the design it starts; soundFrom and soundTo for the part of it that plays; fadeInSeconds and fadeOutSeconds; playAgain; bpm and firstBeat for its beat, which is marked on the editor’s timeline) or take it off (remove_sound); say which part of a video clip plays (change with clipFrom and clipTo, in seconds from the clip’s own start, where clipTo 0 is its own end) and whether it starts again when it runs out (clipAgain), put a free video on a page (add_clip with clip, as design_bring_in_free_media answered it), put a clip the design already holds on another page as well (add_clip with clipOf, the clip’s id) or either in a frame (add_frame, or change on a frame, with clip or clipOf), where a page shorter than the clip is made as long as it, and move, size, crop, copy or remove a clip like a picture; and add, copy, move or remove a page. Up to 40 steps go on one card, and all of them happen or none',
      'the Assistant can write up to three ways to say a box’s words (design_write_words), then put the one the person picks on the design with design_change_design',
      `the Assistant can look for free photos (design_search_photos: a few words, a shape, and a page of results), say who took each, and put the one the person picks on a design with design_change_design add_photo`,
      `the Assistant can look for free videos and free music from ${STOCK_MEDIA} (design_search_videos: a few words, a shape and a page of results; design_search_music: a mood, a kind of music or an instrument), bring the one the person picks into the design as its own copy on a Confirm card (design_bring_in_free_media, one at a time), then put the video on a page or in a frame (design_change_design add_clip, or add_frame or change on a frame, with clip) or the song under the design (add_sound with sound). It can’t show a video or play a song: it says what each is called and how long it is`,
      `the Assistant can ask for a picture made with AI (design_make_picture) or for the background of one of Your pictures to be removed (design_remove_background), each on a Confirm card that says the cost (${AI_PICTURE_PRICE} for a picture made, ${CUTOUT_PRICE} for a background removed). design_can_make_pictures says whether each is set up here; design_read_ai_pictures says when one is ready or why it wasn’t made; then design_change_design puts it on a design`,
      `the Assistant can keep one page of a design in Your pictures as a picture (design_keep_as_picture, on a Confirm card): the page as it is, or with onProduct the page shown on a product (${productKeys}), in productColor (hex, white, black or brand), with the design as big as designSize says. HandsFreeOS draws it, and it’s in Your pictures in about a minute`,
      'the Assistant can change the size of a design or a template (design_resize_design): a copy in the new size, or with copy false the design itself, every page or only the page named. What the design was is kept in Earlier versions first',
      `the Assistant can put a blank in a box’s words with design_change_design (typed like {{person.first_name}}), and put one design on each of up to ${DESIGN_MANY.most} customers, companies, leads or records as a file of their own, filled for each (design_put_on_each). It’s told which blanks the design has: with none, every copy is the same`,
    ],
    notHere: [
      'changing part of a picture with AI (taking one thing out of a photo, or making a photo wider): not yet. A whole picture can be made, and a background taken away',
      'the Assistant can’t see an AI picture: it knows what was asked for, never how it came out. Look at it before it goes on something to print',
      'a QR code’s link isn’t picked from a list of booking pages or forms yet: copy the link where it’s shared and paste it in',
      'pictures inside other shapes (a star, a letter): only its own box or a circle',
      'the Assistant can’t see a free photo or crop by eye: it picks a photo by what the library says is in it, and crops to a shape around the picture’s middle. The Crop box picks any part',
      'a template can’t be put on a customer: start a design from it first',
      `${Y.title} ticks customers only. For companies, leads or records, ask the Assistant, which puts a file on each one’s page. It can’t hand over the one PDF or the pictures: those are drawn in the person’s browser`,
      'a blank is for words only: a picture or a QR code of each customer’s own isn’t offered yet. And a blank is filled from what’s on file when the copy is made, never from a spreadsheet',
      'on the phone a blank shows as typed: making one for each customer is on the web',
      'two people changing one design at once: the second to save is asked to reload first',
      `the Assistant can’t flip ${R.showIn}: it’s how one person reads sizes in their own browser, and it changes nothing in the design. The Assistant works in the page’s own units, 96 to an inch, and can say a size either way`,
      'the Assistant places things by numbers, never by eye: it can’t see the page. After it changes a design, look at the page and move what needs it',
      `a change made in the editor in the second or two before the Assistant’s own change lands may not be saved yet: the editor then says the design changed somewhere else and asks to reload, and that last change is made again. The top says ${E.saved} when it’s safe`,
      'the Assistant can’t download a file to the person’s computer: that’s the editor’s Download. It can put the PDF or PNG on a customer’s page instead',
      `a product is a drawing HandsFreeOS makes, never a photo of a real one: one product to a picture, seen from the front, with no person wearing or holding it and no choice of room. It shows roughly how a design would look, not a printer’s proof. The Assistant can’t see the picture it asks for: ${O.open} in the editor shows it`,
      'the Assistant can’t make a video of a design: a video is made in the person’s own browser, from the editor’s Download. It sets how the design moves, and says where Video is',
      `the Assistant can’t add a sound of the person’s own to a design: that file is picked from their computer, under ${E.rail.music} on the left → ${S.add}. A free song it can add (see above). It can change how loud the sound is, where it starts, its fade and whether it starts again, and take it off, and it can’t hear it, so it can’t find a song’s beat: the editor does that by listening (${S.beatFind}), and the Assistant sets one only from how many beats a minute the person says`,
      `the Assistant can’t add a video clip of the person’s own: that file is picked from their computer, under ${E.rail.videos} on the left → ${K.add}. A free video it can add (see above). It reads a clip that’s there (its name, how long it is and which part plays), sets which part plays and whether it starts again, puts a clip the design holds on another page or in a frame, and can’t watch it, so it can’t say what’s in it or pick the best part by eye`,
      'a clip’s own sound isn’t played yet, a clip has no row of its own on the timeline yet (its part is set under Motion), and a still picture of a clip is always its first picture, wherever it starts playing',
      'free videos and music can’t be looked through by who made them, kept as favorites or cut before they’re brought in; a free video comes without sound; and the library’s paid ones aren’t offered',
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
