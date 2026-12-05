# Design Studio

An add-on (`design`) where a business makes its own flyers, social posts, newsletters, business cards, postcards,
posters and signs, in its own brand. A person picks a size, puts words, pictures, shapes, icons, graphics, frames,
photo grids, charts, tables, QR codes and free photos on the page, and downloads a picture or a PDF to post or print. Or they start from a ready-made template that already wears their logo, color,
font and details. A design holds up to 12 pages, keeps its earlier versions, and goes on a customer's page as a
file. Any design can be saved as a template of their own, and the next one started from it. One design can be made
for each of many customers, with their own name and address in its blanks.

The owner's decisions and the build order are in `HANDSFREEOS_DESIGN_STUDIO_IMPLEMENTATION_PLAN.md`. Built: part 1,
the editor; part 2, the ready-made templates and following the brand kit; part 3, pages, PDF, earlier versions
and files the worker draws; part 4, the Assistant making and changing designs, and AI words; part 5, icons,
QR codes, cropping, groups, word effects, free photos and finding a design by its words; part 6, AI pictures,
Remove background and a copy in another size; part 7, the phone app: see a design, share it and change its
words; part 8, the bigger brand kit: more colors, a font for headings and more logos, kept in core; part 9,
one for each customer: blanks in a design's words, filled for each of many; part 10, size and place: the size
and the angle said on the page and typed in the panel, Keep shape, a lock for X, Y and the angle, and Fit box to
words; part 11, picking, locking, shapes and fonts: a box dragged on the page to pick several things, a
right-click menu, a locked thing that's picked and unlocked on the page, 16 more shapes, and a font list that tries
a font on the page before it's kept; part 12, sizes: Change size changes the design itself, every page or
only one, so one design holds pages of different sizes; part 13, more for words: eight more word effects,
each on a tile that shows it, and twelve ready-made looks; part 13b, curved and wavy words; part 14, graphics:
59 small drawings of our own (seals, ribbons, lines, backdrops, doodles and borders) in up to three colors;
part 14b, frames and photo grids: a shape that waits for a picture and cuts it to itself, and 14 layouts of them;
part 15, charts: ten kinds, drawn from the names and numbers a person types or pastes in; and part 15b, tables:
rows and columns of words typed on the page, in ten ready-made looks.
The add-on is in
`development`, offered to nobody; staff give it to a business from Admin → Businesses. It is free, and nothing adds it for a
business.

## Where things are

| What                                                            | Where                                                                                |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| The manifest: permission, kind of record, events, menu          | `packages/core/src/addons/design/manifest.ts`                                        |
| The tables (and their Drizzle mirror)                           | `supabase/migrations/…_addon_design.sql`, `…_design_pages_versions.sql`, `tables.ts` |
| The table of AI picture asks                                    | `supabase/migrations/…_design_ai_pictures.sql`                                       |
| The ready sizes, a size typed in, and how big a file comes out  | `sizes.ts` (pure; the web, the server and the worker all use it)                     |
| The drawing: its shape, its limits, fonts and a thing's name    | `doc.ts` (pure)                                                                      |
| Lining up, snapping, where a new picture goes, and zoom         | `layout.ts` (pure)                                                                   |
| New words, pictures, shapes and pages, and changing a drawing   | `things.ts` (pure)                                                                   |
| Drawing a thing, and laying a page out off-screen               | `nodes.ts` (pure; whoever draws hands the engine in)                                 |
| The drawn shapes: a star, an arrow, a heart and the rest        | `shapes.ts` (pure)                                                                   |
| The ready-made looks for words                                  | `looks.ts` (pure)                                                                    |
| The graphics: every one's drawing, colors, and finding one      | `graphics.ts` (pure; drawn by its own sums, nothing brought in)                      |
| Frames and photo grids: filling, emptying, and what one shows   | `frames.ts` (pure)                                                                   |
| The charts: laying one out, its colors, and numbers typed in    | `charts.ts` (pure; drawn by its own sums, nothing brought in)                        |
| The tables a page draws: cells, laying one out, and its looks   | `drawn-tables.ts` (pure; not `tables.ts`, which is the add-on's database tables)     |
| The icons, and finding one by a word                            | `icons.ts` (pure; written by `scripts/design-icons.mjs`, never by hand)              |
| Free photos: the library's addresses, credits and search shapes | `photos.ts` (pure)                                                                   |
| A design as a PDF, with a print shop's edges                    | `pdf.ts` (pure; whoever makes the file hands the writer in)                          |
| Following the brand kit: its colors, and catching a drawing up  | `brand.ts` (pure)                                                                    |
| The bigger brand kit itself: more colors, heading font, logos   | core's `look/look.ts`, `commands/look.ts`; Settings: `look/brand-kit.tsx`            |
| The ready-made templates, and their words by line of work       | `starters/` (pure; read only by the server)                                          |
| The pages' words, and every refusal's                           | `words.ts`                                                                           |
| Show sizes in: the person's pick of inches or pixels            | the web's `editor/units.ts` (kept in the browser, `lib/device-store.ts`)             |
| The pages' names in the side menu                               | `pages.ts`                                                                           |
| Shapes and limits of what's sent                                | `schemas.ts`                                                                         |
| Starting, renaming, saving, copying, templates, removing        | `ops/commands.ts`                                                                    |
| Bringing an earlier version back, and putting one on a record   | `ops/commands.ts`                                                                    |
| Reading: the lists, one design, its versions, the kit           | `ops/queries.ts`                                                                     |
| What they share (loading a design, the kit, checking)           | `ops/common.ts`                                                                      |
| Its answer to Search everything                                 | `ops/search.ts`                                                                      |
| A design made from words: the three looks, and what fits        | `compose.ts` (pure; read only by the server)                                         |
| Changing a drawing a step at a time, and reading it as a list   | `steps.ts` (pure; read only by the server)                                           |
| AI words: what's asked of the model, and what's offered back    | `write.ts` (pure)                                                                    |
| AI pictures: names, shapes, limits, refusals, what's sent       | `aipictures.ts` (pure), `ops/aipictures.ts`                                          |
| Change size: laying a drawing out for another page              | `resize.ts` (pure)                                                                   |
| A customer's details on a design: the blanks, and filling them  | `blanks.ts` (pure; the editor, the server and the worker all fill with it)           |
| What each customer, company, lead or record fills a blank with  | `ops/fill.ts`                                                                        |
| A design's sound: its kinds, what's heard when, and how loud    | `sound.ts` (pure; the player and a video both ask it)                                |
| Finding a song's beat by listening                              | `beat.ts` (pure; handed the sound as numbers, by a browser)                          |
| The sound's file: adding one, getting one back, and its beat    | the web's `editor/sound.ts` (core's files, on the design's record)                   |
| A video clip: its kinds, which part plays, what shows when      | `clips.ts` (pure; the player and a video both ask it)                                |
| A clip's file: adding one, its still, and playing it            | the web's `editor/clip.ts`, `editor/clip-files.ts` (core's files, on the design)     |
| Free videos and music: the library's rules, searches, one kept  | `stock.ts` (pure)                                                                    |
| Free videos and free music in the editor                        | the web's `editor/stock.tsx`                                                         |
| Music, on the left: adding the design's sound, and swapping it  | the web's `editor/music-panel.tsx`                                                   |
| On a product: the products, where a design goes, drawing one    | `mockups.ts` (pure; whoever draws hands the canvas in)                               |
| See it on a product in the editor                               | the web's `editor/mockup-dialog.tsx`                                                 |
| 3D: a turned face, where its back is, its sides and its shadow  | `threed.ts` (pure; `nodes.ts` draws from it)                                         |
| Where the Assistant finds each page                             | `ai-places.ts`                                                                       |
| The phone: how a page is drawn for it, and its words as a list  | `phone.ts` (pure; the phone's screens and the worker share it)                       |
| The worker's half: the kit's catch-up, drawing, and AI words    | `apps/worker/src/addons/design/` (`draw.ts`, `files.ts`, `words.ts`)                 |
| The worker's free photo search, and telling the library         | `apps/worker/src/addons/design/photos.ts`                                            |
| The worker's free video and music search, and bringing one in   | `apps/worker/src/addons/design/stock.ts`, `media.ts`, `stock-stand-ins.ts`           |
| The worker's AI picture job, and the cut-out service            | `apps/worker/src/addons/design/aipictures.ts`, `cutouts.ts`                          |
| The worker drawing a page for a phone                           | `apps/worker/src/addons/design/phone.ts`                                             |
| The phone's screens: Designs, and one design                    | `apps/mobile/src/addons/design/`, routes under `(more)/a/design/`                    |
| The Designs and Templates pages, and New design                 | `apps/web/src/addons/design/`, routes under `a/design/`                              |
| Drawing a small picture outside the editor                      | `apps/web/src/addons/design/draw.ts`                                                 |
| The editor, its pages strip, AI words, Download and its dialogs | `apps/web/src/addons/design/editor/`                                                 |
| The Crop box, and where a picture is shown from                 | `editor/crop-dialog.tsx`, `editor/src.ts`                                            |
| The right-click menu, and the font list                         | `editor/page-menu.tsx`, `editor/font-pick.tsx`                                       |
| Small pictures of words, for an effect's tile and a look's      | `editor/shots.ts` (drawn by `wordsShots` in `editor/stage.ts`)                       |
| Make a picture, Remove background, and Change size              | `editor/ai-pictures.tsx`, `editor/resize-dialog.tsx`, `size-picker.tsx`              |
| Make one for each customer, and handing a file to the browser   | `editor/many-dialog.tsx`, `editor/save-file.ts`                                      |
| The Assistant's checklist for its screens                       | `packages/core/src/assistant/ledger/design.json`                                     |
| The screen boards the owner reviewed                            | `design/designstudio/`                                                               |

## How it works

- **A design is a record.** Each is a record of the add-on's kind `design_design`, so its name, timeline, tasks,
  files and search are core's. One row in `addon_design.designs` holds the rest: its size, its drawing (`doc`), its
  `revision`, its small picture, who made and last changed it, and when a person last changed it (`changed_at`).
  Its earlier versions are rows in `addon_design.design_versions`.
- **A template of the business's own is a design with `template` set.** It's listed on Templates under Your
  templates, not on Designs. **Save as a template** makes a copy that is a template, and **Use this template** makes
  a copy that is a design, so a template never changes under a design started from it. **Change the template** opens
  the template itself in the editor.
- **A ready-made template is code, not a row.** See "Ready-made templates" below.
- **One permission, `design.use`** (admins and members by default; owners always). It covers seeing, making and
  changing every design and template in the business. Removing one is for people who may archive records
  (`records.archive`), which the handler checks (`design_remove_forbidden`).
- **Remove archives.** An add-on's records are never deleted. Remove archives the design's record, and an owner or
  admin restores it from Search everything, under Archived.
- **The drawing.** `doc` is `{ v, pages: [{ id, background, layers }] }`, one to twelve pages. A layer is words, a
  picture, a shape, an icon or a QR code (`kind`: `text`, `image`, `shape`, `icon`, `qr`), each with a place, a
  size, a turn, how see-through it is, whether it's locked, and the group it's in when it's in one. The first
  layer is at the back. Every page and every thing has an id of its own across the whole drawing. `DesignDoc` (zod)
  is the only shape a save accepts, and it's checked again on the server.
- **Units.** A design to post is measured in pixels, and the page is exactly that many units. A design to print is
  measured in inches, and the page is 96 units an inch, so type sizes read like a document's.
- **Pictures.** A picture layer points at a picture in Your pictures, or at the brand kit's logo, by its path in
  Storage, or at a free photo by its address at the photo library (see "Free photos"). A save refuses a path that
  isn't under the business's own id (`design_picture_not_yours`), and an address that isn't the library's own. Uploading a
  new one in the editor is core's Your pictures upload, shown only to people who may add pictures there.
- **Fonts.** The brand kit's Google fonts. The editor asks Google for a font once, and draws the words again when
  it arrives.

## Sizes

New design offers the ready sizes in `DESIGN_SIZES`, in two groups.

| To post (pixels)         | To print (inches)      |
| ------------------------ | ---------------------- |
| Post, 1080 × 1350        | Flyer, 8.5 × 11        |
| Square post, 1080 × 1080 | Newsletter, 8.5 × 11   |
| Story, 1080 × 1920       | Business card, 3.5 × 2 |
| Wide post, 1200 × 630    | Postcard, 6 × 4        |
| Email header, 1200 × 600 | Poster, 18 × 24        |
|                          | Yard sign, 24 × 18     |

- **A size's key is kept on each design**, so a key is never reused or renamed.
- **Newsletter is a letter page**, the same as Flyer. It has its own name because that is what people look for when
  they start one each month. **Email header** is the picture at the top of a campaign email, twice as sharp as the
  600 pixels an email is wide.
- **Your own size** is typed in inches (1 to 48) or pixels (100 to 5,000). Inches keep two decimals.
- **A new design is named after its size** ("Newsletter") when no name is typed, and "Design" in a size of its own.
- **A design's size is its first page's.** Every page starts that size, and any page can be given another ("Pages
  of different sizes"). Designs, Search everything and the phone's list show the first page's size.

## Following the brand kit

A color, a font or a logo on a design can be the brand kit's own. Then it changes when the kit changes.

- **A mark beside the value.** Words carry `colorFrom` and `fontFrom`, a shape `fillFrom` and `strokeFrom`, a logo
  `pictureFrom`, and the page `backgroundFrom`. The value itself is always kept too, as it last came out, so a
  drawing draws without asking anything. The marks are optional, so drawings saved before them are still valid and
  the drawing's `version` stays 1.
- **Six colors come from the one brand color** (`brandColor` in `brand.ts`): `brand` is the color itself, `soft` a
  near-white tint, `deep` a dark shade, `text` the color deepened until it reads as words on white, and `onBrand`
  and `onDeep` are white or ink, whichever reads on that color. A pale yellow gets dark words on it by itself.
- **Until a business picks a color or font,** what follows the kit comes out in HandsFreeOS's blue and its own
  font, and still follows. It changes the day the business picks one.
- **In the editor,** a color set to the kit's own color starts following, and so do words set in the kit's font.
  Any other color or font stops following (`patchWithMarks`). New shapes and new words start in the kit's color and
  font, following. The panel says "Follows your brand kit" under one that does.
- **A new logo takes the old one's place** at the same size on the page (the same area, in its own shape), lined up
  where the old one was: centered, on the left or on the right. Taking the logo off the kit leaves the one on a
  design.
- **Catching up.** When the kit changes (`look.changed`), the worker runs `design.brand.follow`, which rewrites
  every stored drawing in the business that follows the kit. It also runs when the add-on turns on, because an
  add-on hears no events while it's off. And `design.design.get` answers with the drawing brought up to the kit as
  it is now, so the editor is never behind even if the worker is.
- **A catch-up isn't an edit.** It leaves the design's `revision` and who changed it last, and tells no event, so
  an open editor's next save is not a conflict. It clears the small picture, which is drawn again the next time the
  design is on screen.
- **Its "Changed" time does move.** `private.addon_table_policies` gives the table a trigger that stamps
  `updated_at` on every write, so a catch-up, and keeping a small picture, each read as "Changed just now" on
  Designs. See "Not yet".

## The bigger brand kit

Part 8. A brand kit holds more than one color, font and logo. All of it is core's, in `workspaces.settings.look`,
written by `look.set` and shown under **Settings → Workspace → Brand kit**, so forms, booking pages and the
customer's pages use it too. No migration: the look is read forgivingly (`lookOf`), and a kit saved before this
simply has none of it.

- **More colors** (`look.moreColors`, up to 6). They're offered wherever a color is picked: in the editor's color
  pickers and its Brand kit panel, and beside the color pickers of a form's and a booking page's design ("Your
  brand colours"). `look.set` takes the whole list (`moreColors`), keeps each once and never the main color again.
  **Nothing follows them.** A color picked from them is kept as picked; buttons and everything that follows the
  kit stay in the main color.
- **A font for headings** (`look.headingFont`; null is the kit's font). Words carry `fontFrom: 'heading'` instead of
  `'brand'` and follow it (`brandFontFor`). A new heading or subheading starts that way (`wordsStart`), and so do a
  ready-made template's and a design from words' bold words (`sketch.ts`: weight 700 and up, or `heading: true`).
  With no heading font they come out in the kit's font, still marked, and change the day one is picked. Outside
  Design Studio, the headings of forms, booking pages and the customer's pages take it (`--form-heading-font`,
  `--kit-heading-font`), while the form or page has no font of its own.
- **More logos** (`look.moreLogos`, up to 4). One is uploaded like the main logo, with `as: 'more'` on
  `look.begin_upload`; the worker makes it the same way and `look.note_upload` keeps it beside the main one, leaving
  the business's color alone. The editor's Brand kit panel offers them. **Only the main logo is followed:** one of
  the others put on a design carries no `pictureFrom` and stays as it is. Pages and emails keep the main logo.
- **A white logo is welcome there, and only there.** The main logo stands on white pages and emails, so the worker
  still turns a too-light one down. As one more it's kept and marked `light`. A light one is never made the main
  logo (`look_logo_light`), and never stands in when the main one is taken off.
- **Make it the main logo** (`mainLogo`) swaps one of the others with the main one. **Remove** (`removeMoreLogo`)
  takes one off. Taking the main logo off (`removeLogo`) lets the first of the others that shows on white stand in.
  A logo's file stays in the `brand` bucket, because a design may still show it.
- **One upload waits at a time.** A logo of the other kind sent while one is being made is refused
  (`look_upload_busy`) rather than dropping the first. More logos need a main one first (`look_needs_main_logo`),
  and a fifth is refused (`look_more_logos_full`).
- **The Assistant** sets the colors and the heading font, takes a logo off and makes one the main logo
  (`do_look_set`). It can't upload a logo. On a design, a step's `font` takes "heading", or either of the kit's
  fonts by name.

## Ready-made templates

Templates opens on 42 starters from HandsFreeOS: 8 flyers, 7 newsletters and email headers, 18 social posts, 3
business cards, 3 postcards, and a poster and 2 yard signs.

- **Each is drawn by code** (`starters/flyers.ts`, `news.ts`, `social.ts`, `print.ts`), from scratch, with the
  small drawing kit in `starters/sketch.ts`: boxes, circles, lines, words and the logo, placed in thousandths of the
  page's shorter side, so one drawing suits a card and a poster.
- **Filled on the server for the business asking** (`design.starter.list`): its logo (or its name where it has
  none), its color and font, its phone, website and address, and words for its line of work from
  `starters/lines.ts`. A plumber's special is a drain cleaning and a salon's is a first visit. Every word, price
  and name is made up as a place to start. A detail the business hasn't set says so ("Your phone number").
- **Everything in the brand's color or font is marked as following the kit,** so a design started from one keeps up
  with the kit like any other. A test draws every template in one color, catches it up to another, and expects the
  same drawing as starting in that color.
- **The business's own line of work comes first** (`startersFor`), marked "For your line of work", then the ones
  for everyone, then the rest. Only the job-site yard sign is for one group today.
- **Words are placed by a careful guess.** Only a browser can measure words, so `sketch.ts` guesses how wide each
  font runs (`RUNS`, measured in a browser) and shrinks a line until it's guessed to fit, a little on the safe side.
  A font it doesn't know is given extra room.
- **Use this template** (`design.starter.use`) makes an ordinary design from the filled drawing and opens it. The
  event `design.starter.used` keeps the template's key.
- **The Templates page** asks for the list after it arrives, and draws each picture in the browser as its card
  nears the screen, one at a time. Nothing is stored for a ready-made template.
- **Your templates** (`?show=yours`) is the business's own, as in part 1. One kind of ready-made ones is
  `?kind=flyer`.

## The editor

Opens full screen from a design. It is one client component, loaded with `next/dynamic` and `ssr: false`, because
the drawing engine (Konva) needs the browser.

- **Along the top:** back to Designs (or Templates), the name (press it to rename), whether it's saved, Undo, Redo,
  the zoom, Ask HandsFreeOS, Make it an email, Download, and a ⋯ menu with Earlier versions and Put on a customer.
  Where there's little room the buttons keep only their pictures.
- **Under the page:** the pages strip (see "Pages").
- **On the left:** Words (a heading, a subheading, body words, and the business's own details: name, phone,
  website, address, license number), Pictures (Your pictures, upload, and Free photos where they're set up),
  Videos (a clip: see "Video clips"), Music (the design's sound: see "Sound"), Shapes (a box, a rounded box, a
  circle, a line and 16 drawn ones: see "Shapes"), Icons, QR code, Brand kit (the logo, the brand color, the brand
  font, the page's color) and Layers, where each thing has a lock of its own.
- **In the middle:** the page. Click a thing to pick it. Drag to move it; it snaps to the page's middle and edges
  and to other things, and so do several things dragged together, as the one box they fill. Drag a corner to resize, and the round handle to turn. Double-click words, or press Enter,
  to type over them. Double-click a picture to crop it. Shift and a click, or a box dragged on empty paper, picks
  several things (see "Picking several things, and groups"). A right-click opens a menu for what's picked (see
  "The right-click menu").
- **On the right:** one panel with two tabs along its top (`side.tsx`). **Look** is what can change about the
  thing picked, or the page's color when nothing is (`props.tsx`). One thing picked starts with its size, place
  and angle (see "Size and place"); a box of words has AI words next (see "AI words"). Several things picked, or
  a group, have the same Size and place, for the box they fill together. **Motion** is how what's picked moves
  when the design plays, and with nothing picked the page's own motion and the design's sound (see "Motion").
  The tab stays as the person left it while they pick other things, and a new editor starts on Look. On a tab,
  the arrow keys go to the other tab and move nothing on the page. Where the API reached keeps no motion there
  are no tabs, and the panel is Look.
- **Keys:** arrows nudge (Shift for a bigger step), Delete removes, Ctrl or ⌘ with Z, Y, C, V and D undo, redo,
  copy, paste and copy in place, with A pick everything on the page, with G group and with Shift and G ungroup,
  Escape lets go. They act on everything picked.
- **New words go under the lowest words already on the page**, so a heading, a subheading and body words added one
  after another don't land on top of each other.
- **Undo is the drawing before.** Every change answers a new drawing (`things.ts`), and the editor keeps the last 100. Changes to one thing within 1.2 seconds are one step, so dragging a slider is one undo.
- **The Assistant beside the editor.** Ask HandsFreeOS (or Ctrl+J, ⌘J on a Mac) opens the Assistant. From 1024
  pixels wide its panel docks, and the editor moves over for it rather than covering it; on a smaller screen the
  left panel folds away to leave the page room. As the Assistant starts on a question the editor saves what isn't
  saved yet. When something the Assistant did finishes, the editor reads the design again: a new drawing takes the
  place of the one showing as one change, so Undo takes it back, and a new name shows too. With changes here still
  unsaved at that moment the drawing is left alone, and the save's own refusal (`design_changed_elsewhere`) offers
  a reload. Keys pressed in the Assistant's panel, or in an open menu, never move or remove what's picked.

`stage.ts` is the only file in the web app that talks to Konva. The code that makes each thing into a shape and
dresses it is core's (`nodes.ts`), handed the engine, so the editor's page, a download, a small picture and a file
the worker draws all come from one place. That is why a file matches the screen.

## Pages

A design holds up to 12 pages: both sides of a card, a carousel's slides, a newsletter's pages. They start all
one size, and any page can be given a size of its own ("Pages of different sizes").

- **The strip under the page** shows each page as a small picture in its own shape, with its number. Pressing one
  shows it. Beside
  them: move earlier, move later, copy, remove (never the last one) and Add a page.
- **A new page starts on the paper of the one it comes after,** at its size, still following the brand kit where
  that one does. A copy has ids of its own.
- **A thing is added to the page that's showing.** Changing, moving and removing a thing find its page on their own
  (`things.ts`), so the rest of the editor never asks which page.
- **Undo covers pages too.** Removing a page says so, and Undo brings it back.
- **The small picture on Designs is the first page.** The card says how many pages when there's more than one.
- **The ready-made templates are one page each.**

## Picking several things, and groups

- **Shift and a click adds a thing to what's picked,** or takes it out. Ctrl or ⌘ with A picks everything on the
  page that isn't locked. Clicking empty paper lets go, unless Shift is held.
- **A box dragged on empty paper picks everything it touches,** however little of it (`boxesTouch`, on each
  thing's box as it sits on the page, turned or not), as the box is drawn. It can start beside the page too. A
  group comes whole. With Shift held it adds to what was picked. A drag that starts on a locked thing draws the box
  as well, so a locked background never gets in the way of picking what's on it. A press that moves less than 4
  pixels is a click, not a box.
- **Several things move, resize and turn as one.** They resize by their corners only, keeping their shape, so a
  turned thing never skews. Every thing's change lands as one step, so one Undo takes the whole move back.
- **Dragged together they snap as one.** The box they fill meets the page's middle and edges and the other
  things', with the same guide lines as one thing dragged, and every one of them takes the same nudge
  (`snapTogether`, in `stage.ts`). Before the owner's note of 2 Dec 2026 only a thing dragged alone snapped, so a
  group never showed a guide. One of them held a way keeps the lot from snapping that way.
- **The right-hand panel says how many are picked,** with their size, place and angle to type (see "Size and place
  for several things"), Group, Ungroup, Line up on the page (the block of them moves as one), Lock, Copy and
  Remove.
- **A group is a mark on each thing,** not a thing of its own: `group`, an id the things share, all on one page
  (`withGroup`, `withoutGroup`). So layers, saving, drawing and the Assistant's steps need nothing new for it.
- **One click picks the whole group. A second click picks the one thing inside it,** to change its words or its
  color. Layers picks a thing alone too, and marks each grouped thing.
- **A copy of a group is a group of its own.** Removing things leaves the rest of their group together; a group
  left with one thing is no group.
- **A locked thing stays put.** It's left out when several are picked on the page, and a move of its group leaves
  it where it is. A group locked whole is one locked thing. See "Locked things".

## The right-click menu

A right-click on the page (or the keyboard's menu key, with the page in focus) opens a short menu where the pointer
is. Part 11, from the owner's notes of 2 Dec 2026. It does nothing the right-hand panel and the keys don't: it's a
shorter way to Group and Lock.

- **A right-click picks what it's on first,** unless that's already among the things picked: then they all stay
  picked. On a thing in a group it picks the group. On empty paper it lets go of everything. On a handle of what's
  picked, or on a locked thing's lock, the pick stays as it is.
- **With one thing picked:** Copy, Lock, Bring to the front, Bring forward, Send back, Send to the back, Remove.
- **With several:** Copy, Group or Ungroup (whichever can be done), Lock, Remove. Lock locks every one. One whole
  group stays picked, as the one locked thing it now is; things that aren't a group are let go, since locked
  things aren't picked together.
- **On a locked thing:** Unlock and Copy.
- **On empty paper:** Pick everything on the page, and Paste, once something was copied with Ctrl or ⌘ and C.
- **Copy is the panel's Copy:** a copy lands beside the thing. Ctrl or ⌘ with C still copies to paste later.
- **It's a menu like any other** (`page-menu.tsx`, core's dropdown, opened from a spot with no size where the
  pointer was). Arrow keys, Enter and Escape work in it, and its keys never reach the page.

## Locked things

Lock is at the foot of the right-hand panel, in the right-click menu and on each row of Layers. A locked thing
can't be moved, resized, turned, typed over or cropped until it's unlocked.

- **A click picks a locked thing, alone.** Before part 11 it could only be picked from Layers, and nothing on the
  page said why it wouldn't move. Now it shows its frame with no handles, and a small lock at its top right corner.
- **Pressing that lock unlocks it.** So do Unlock in the right-click menu, the notice at the top of the right-hand
  panel ("Locked: it can't be moved, resized or turned."), the Unlock button at the panel's foot and its row in
  Layers.
- **It's never picked with other things.** Shift and a click on one does nothing, a dragged box and Ctrl or ⌘ with
  A leave it out, and a drag that starts on it draws the picking box instead of moving it. The one exception is
  its own group: picked through another thing of the group it comes along, and stays where it is when they move.
- **A group locked whole is one locked thing.** Lock on a group, from the panel's foot or the right-click menu,
  locks every thing in it and leaves it picked. A click on any of them picks them all, in one frame with no
  handles and one lock at its corner; that lock, the panel's notice ("Locked: they can't be moved, resized or
  turned.") and Unlock in the menu unlock them all. With only some of a group locked, a click on a locked one
  still picks it alone.
- **Layers shows a closed lock on a locked thing's row always,** and an open one on the other rows as the pointer
  or the keyboard reaches them. Pressing it locks or unlocks without picking the thing.
- **Its colors and words can still be set from the panel,** as before: Lock is about where it sits.

## Shapes

The Shapes panel has a box, a rounded box, a circle and a line, and from part 11 sixteen drawn shapes: a triangle,
a right triangle, a diamond, a pentagon, a hexagon, an octagon, a star, a burst, an arrow, a two-way arrow, a
chevron, a heart, a speech bubble, a plus, a slanted box and a trapezoid.

- **Each is an outline on a square one unit to a side** (`shapes.ts`, `DRAWN_SHAPES`): moves, lines and curves,
  drawn by hand here. It's stretched to the shape's own box, so a triangle can be made tall or flat.
- **They're shapes like a box:** the same `shape` layer, with the outline's key in `shape` ("star"). Fill, outline,
  thickness, see-through, size, place, angle, locks, groups, copies and layers work unchanged. Rounded corners are
  the box's alone.
- **The engine's own pen draws them** (`drawShape` in `nodes.ts`, a box told how to draw itself), so the editor, a
  download, a small picture and a file the worker draws all come from the one list, and nothing new is loaded. A
  click lands on the shape itself, not on the empty corners of its box.
- **A new one starts as wide for its height as it's meant to look** (`aspect`): a star regular, an arrow long. One
  that squashing would spoil (a star, a burst, a heart, a plus, a pentagon, a hexagon, an octagon) starts with
  Keep shape on, which a click lets go.
- **A tile in the panel is the same outline** as an SVG path (`shapePath`), so the tile can't drift from the shape.
- **The Assistant adds one by its key** (`add_shape` with `shape: "star"`), and reads it back by that key.
- **A design as an email** draws one as part of a picture, as it does a circle.

## Trying a font

The Font box on a box of words opens a list of every font, each written in its own letters. Part 11, from the
owner's notes of 2 Dec 2026.

- **Resting the pointer on a font shows the picked words on the page in it.** Moving off the list, or shutting it,
  puts them back. Arrowing through the list tries each font the same way.
- **Nothing changes until one is clicked** (or Enter is pressed on the one being tried). A try isn't in the
  drawing: the editor hands the page a copy with that one box's font swapped (`fontTry` in `editor.tsx`). So
  there's nothing to save, nothing for Undo, and the small pictures don't flicker.
- **The weight comes with it.** A font with no weight like the words' own is tried, and kept, in its nearest
  (`nearestWeight`).
- **The brand kit's font and heading font come first,** marked. A font from somewhere else (one Match my website
  found) stays in the list at the end while the words are in it.
- **Typing finds a font by name.** The cursor starts in the box (click, then type), and Enter keeps the only one
  found.
- **The fonts' letters are asked for when the list opens,** not with the editor (`fontsReady`): most visits never
  open it. Until a font arrives its name shows in the stand-in.

## Size and place

At the top of the right-hand panel when one thing is picked: its width, height, X, Y and angle, to read and to
type. Part 10, from the owner's notes of 2 Dec 2026.

- **Pixels on a design to post, inches on one to print,** until the person picks the other (see "Inches or
  pixels"). The drawing keeps its own units either way, 96 to an
  inch; `shownLength` and `lengthTyped` (`sizes.ts`) turn them into what's shown and back. X and Y are how far the
  thing's top left corner is from the page's, before it's turned.
- **The page says the size while a thing is resized, and the angle while it's turned,** in a small dark label
  under the thing: "320 × 180", "2.5 × 1.25 in", "45°". Several things picked show the size of the block of them.
  The label is `stage.ts`'s (`measure`), and shows only during the drag.
- **A typed size.** Words take a width, and stand as tall as their lines need. A line takes a length. A picture, an
  icon and a QR code always keep their shape, so typing one side works out the other (`sizedTo`).
- **Keep shape** is the link between a shape's width and height: `lockRatio` on the shape. With it on,
  typing one side works out the other, and on the page the shape resizes by its corners only. It's off for a new
  box, circle or triangle, as shapes always were, and on for a new star, heart and the like (see "Shapes").
- **A typed angle turns the thing about its middle** (`turnedAboutMiddle`), as the round handle does, so its X and
  Y change with it and come back when it's turned back. Angles are kept from -180 to 180 (`tidyTurn`).
- **A lock beside X, Y or the angle holds just that** (`lockX`, `lockY`, `lockTurn`). Held left to right, a thing
  can't be dragged, nudged with the arrow keys, lined up or snapped that way, and still moves up and down
  (`heldMove`). Held both ways it can't be dragged at all. With its angle held, the round handle goes; several
  things picked can't be turned while one of them is held. The box beside a closed lock is greyed.
- **A hold is not Lock.** A locked thing can't be moved, resized or turned at all (see "Locked things"). A held
  thing can still be resized, typed in and recolored, and resizing it from its left or its top still moves that
  side.
- **Fit box to words** brings a box of words in to its widest line (`fitWidthOf`; the browser measures the line,
  `wordsWidthOf`). Words on the left stay where they start, centered ones keep their middle and ones on the right
  keep where they end, turned or not (`widthInPlace`). One Undo takes it back.
- **The Assistant** sets `lockX`, `lockY`, `lockTurn` and `lockRatio` in a `change` step, and reads them back as
  `held` on a thing. Sizes, places and angles it could always set; a step's `rotation` now turns a thing about its
  middle too, unless the same step says where it goes (before part 10 it swung about its top left corner). It
  can't fit a box to its words exactly: only a browser measures words, so it sets a width by numbers.

## Size and place for several things

Several things picked, or a group, start the right-hand panel with the same Size and place: the owner's note of
2 Dec 2026 ("all the sizing and locking etc changes should be available to grouped objects as well"). A group is
still only a mark on each thing, so none of this is kept anywhere new: every number typed changes the things
themselves.

- **The numbers are those of the box they fill together,** straight on the page, as the page drew them
  (`boxOfAll`, since only the page knows how tall words came out). The editor reads it after each drawing
  (`block`), in whole pixels or inches like one thing's. Locked things in a group aren't counted, since they
  don't move; a group locked whole is counted whole, with every box greyed.
- **A typed X or Y moves them all** by as much, so the box's left side or top lands on the number.
- **A typed width or height resizes them in step** from the box's top left corner: every thing by the same
  amount, its place with it (`scaledAbout`), so they keep their places and shapes among themselves. Words grow by
  their size and keep their lines. Keep shape shows as always on. They go no smaller than the smallest of them can
  (words 4 units tall, a box of words 20 wide, a shape one unit), and no bigger than the biggest (`scaleLimits`).
- **A typed angle turns them as one** about the middle of the box they fill (`turnedAbout`). Their angle is the
  bottom one's: each turns by what that one has to. The page says the same angle while the round handle turns
  them.
- **Typing is worked out from where they started.** "45" is one turn of 45 degrees, not 4 and then 41 more about
  a middle that had moved, and a size typed digit by digit is rounded once (`blockFrom`, in `editor.tsx`). It
  holds for as long as the things are still as the last digit left them.
- **A lock beside X, Y or the angle holds every one of them** (`lockX`, `lockY`, `lockTurn` on each). It shows
  closed when any of them is held that way, and its box is greyed: pressing it then lets them all go.
- **Fit boxes to words** shows when one of them is a box of words, and fits every one that isn't locked.
- **Lock is at the panel's foot,** as it is for one thing. See "Locked things" for a group locked whole.
- **The Assistant** does the same with the steps it has: it reads every thing's place, size and holds
  (`design_get_design`) and sets them thing by thing in one `change`. It has no step for a group as one.

## Inches or pixels

**Show sizes in** is a switch at the foot of Size and place, for one thing and for several, and under the
page's size with nothing picked: Pixels or Inches. From the owner's note of 2 Dec 2026 ("need a setting to choose
between inches or pixels for the sizes of things").

- **It starts as the page's own measure:** pixels on a design to post, inches on one to print.
- **It changes what's read and typed, and nothing in the design.** Width, height, X and Y in the panel, and the
  size the page says beside a thing as it's resized (`showIn` on the stage). The drawing's units, the design's
  size, a download and a print shop's file are as they were.
- **An inch is 96 pixels, both ways** (`UNITS_PER_INCH`). A post 1080 wide reads 11.25 inches; a flyer 8.5
  inches wide reads 816 pixels. While sizes show in the measure the page isn't its own, a line under the switch
  says so, and with nothing picked the page's size is said both ways ("That’s 816 × 1056 pixels.").
- **Inches to two decimals, pixels whole,** as before. A number typed is turned back into the page's units
  (`lengthTyped`).
- **A word's size, a line's thickness and rounded corners stay in the page's units.** They read like a
  document's point sizes on every design, and always have.
- **The pick is the person's own, kept in their browser** (`useShownUnit` in `editor/units.ts`, in the device
  store, per person and per business). There are two: one for pages measured in pixels and one for pages
  measured in inches. So reading a flyer in pixels leaves posts as they were, and a design with pages of both
  kinds keeps each page's. Where nothing can be kept (a private window), the pick lasts while the editor is open.
- **Not a setting of the design, and not one the Assistant sets.** It's how one person reads the page. The
  Assistant works in the page's own units, as it always has.

## Icons

206 simple line drawings in seven kinds (Contact, Marks and arrows, Business, Home and trades, Food and fun, Nature
and weather, People and health), found by a plain word: "phone", "star", "house".

- **They're from Lucide,** the set the app's own buttons use, under its ISC license (kept in `icons.ts`).
  `scripts/design-icons.mjs` picks them, names them in our words and flattens each to one outline of moves, lines
  and curves on a 24 by 24 grid. `icons.ts` is written by it and never by hand: core's lint runs its `--check`.
- **An icon layer holds the icon's key and a color.** It's drawn as a round-ended line a twelfth of its box thick
  (`drawIcon` in `nodes.ts`), by the editor and the worker alike, with no SVG reader.
- **A new icon comes in the brand color when there is one,** and then follows the brand kit like words in the
  brand color do.
- **It's picked anywhere in its box,** not only on its thin lines, and resizes by its corners so it keeps its shape.
- **An icon's key is kept in saved drawings.** Never rename, reuse or remove one: a drawing that holds a key the
  list has lost can't be saved again.

## Graphics

59 small drawings to dress a page with, in six kinds: Seals and labels, Ribbons and banners, Lines and dividers,
Backdrops, Doodles, and Borders and wreaths. **Graphics** in the rail lists them, each tile the graphic itself;
a word finds one ("ribbon", "seal", "arrow"), and the row of kinds narrows the list.

- **Every one is ours, drawn by the sums in `graphics.ts`.** Nothing is traced, adapted or brought in: no
  library's drawings, no other product's. A graphic is a list of parts on a square one unit to a side, each an
  outline that's filled or drawn as a round-ended line.
- **A graphic layer (`kind: 'graphic'`) holds the graphic's key, its box and its colors.** It's stretched to its
  box and drawn by the engine's pen (`drawGraphic` in `nodes.ts`), by the editor and the worker alike. No SVG
  reader, and nothing new to load.
- **Up to three colors.** `color` is its main one. A graphic with a second or a third says what each starts as
  (a seal's ring is white, bunting's flags gold and red), and `color2` and `color3` are kept only once a person
  picks another. The panel shows a picker for each color the graphic has, and no more.
- **Shading comes from the one color.** A ribbon's folded tails are its main color made deeper (`shade`), so one
  pick recolors the whole ribbon. Nothing keeps a shade.
- **A new graphic comes in the brand color when there is one,** and then follows the brand kit like an icon
  does. Its second and third colors are kept as picked and follow nothing.
- **A line's thickness is a share of the box's shorter side,** so a graphic looks the same at any size.
- **Some start keeping their shape** (`keeps`: a seal, a wreath, a crown) and resize by their corners. A ribbon,
  a line or a blob stretches freely. **Keep shape** in the panel changes either.
- **A long graphic comes in wide.** A ribbon or a line starts six tenths of the page wide; the others three
  tenths of its shorter side.
- **It's picked anywhere in its box,** like an icon, so a thin line is easy to catch.
- **See-through, it fades as one thing.** A ribbon's band never shows the tail under it.
- **Another graphic can take its place** (the Assistant's `change` with `graphic`): same place, same width, the
  new one's shape, its middle where it was. Second and third colors start again as the new one's own.
- **The tiles are small SVGs made from the same list** (`graphicTile`), in the brand color.
- **A graphic becomes a picture in an email,** as a shape that isn't a plain box does.
- **An editor newer than its API doesn't offer them.** An API from before part 14 would refuse a drawing with a
  graphic in it. `design.design.get` says `graphics: true` when it knows them, and the rail shows Graphics only
  then.
- **The Assistant adds one by a step** (`add_graphic`, by key or by a word for what it shows) and changes its
  colors, size and place like any other thing's. It refuses a second or third color for a graphic that hasn't
  one, and says how many it has.

## Frames and photo grids

A frame is a shape that holds a picture. A photo grid is several of them laid out together: a collage. **Frames**
in the rail lists both: a frame in every shape but a line (a box, a rounded box, a circle and the 16 drawn
shapes), and 14 grids, each tile a small picture of its layout.

- **An empty frame is a shape marked `forPicture`.** It's a pale box, circle or star (`FRAME_FILL`) with no fill
  or outline of its own to set: the panel offers Choose a picture, its shape, and corners for a box.
- **A filled frame is a picture marked `inFrame`,** cut to the frame's shape (`frame`). Putting a picture in and
  taking it out change which of the two the thing is (`frameFilled`, `frameEmptied`). Its id, its box, its turn
  and its group stay, so a grid stays a grid.
- **A frame keeps its own box, whatever shape the picture is.** As much of the picture as fits fills it, about
  its middle, worked out as it's drawn (`frameShows`). So a picture in a frame is never stretched, and a frame
  resizes freely, by its sides too. Keep shape holds it, as for a shape.
- **Choose the part that shows** opens the Crop box held to the frame's own shape. Only the part changes
  (`frameCropped`); the frame stays where it is and as big. Show as much as fits takes the choice back.
- **A chosen picture goes in the frame that's picked** (`frameToFill`): from Your pictures, the logo, a free
  photo or a picture the AI made. A filled frame takes the new one in place of its own. With a photo grid picked
  whole, it goes in the grid's next empty frame, in reading order, so a grid fills by clicking pictures one after
  another. With nothing like that picked, a picture is a new thing on the page, as before. A locked frame is left
  alone.
- **A double-click on an empty frame** picks it alone, even inside a grid, and opens Pictures. On a filled one it
  opens Choose the part that shows.
- **Take the picture out** leaves the empty frame where it was. **Choose another picture** opens Pictures.
- **The picture mark in an empty frame is drawn only on the page being worked on** (`marks`). A download, a PDF
  and a file the worker draws show the pale shape alone, so a frame left empty never prints a symbol.
- **A photo grid is box frames in one group.** Nothing new is kept in a drawing for it. A new one fills the page a
  little in from its edges (`gridBoxOn`), with an even gap between its frames and none at its own edges
  (`gridBoxes`). It's picked, moved, resized and turned as one, like any group; a double-click reaches one frame.
- **The 14 layouts** (`PHOTO_GRIDS`): two side by side, two one above the other, three side by side, three in a
  column, four, one big with two beside or under it (either way round), one big with three under or beside it,
  one beside two columns, six, and nine.
- **Any picture can be cut to a drawn shape,** not only one in a frame: Cut to in the panel offers Its box, A
  circle, and a list of the drawn shapes. A plain picture cut to a star is stretched to its box like any plain
  picture; a frame is what fits a picture without stretching.
- **Rounded corners are for a box only,** on a frame as on a picture.
- **In an email, a frame is a picture of what the page shows,** filled or empty, like a cropped picture.
- **Change size carries a frame over as a frame:** its box is laid out for the new page, and the picture fits
  itself again.
- **An editor newer than its API doesn't offer them.** An API from before part 14b would drop `forPicture` and
  `inFrame` from a saved drawing and refuse a picture cut to a star. `design.design.get` says `frames: true`
  when it knows them; the rail shows Frames, and the panel the drawn shapes under Cut to, only then.
- **The Assistant adds a frame or a grid by a step** (`add_frame`, `add_grid`), with pictures already in them
  when it says which, and puts a picture in a frame, swaps it or takes it out with `change`. See "The Assistant
  changes a design".

## Charts

A chart is a few names and numbers, drawn. **Charts** in the rail lists ten kinds, each tile a small picture of
the chart it starts as. Seven are for a few numbers: columns, bars, a line, an area, a pie, a donut and a funnel.
Three are for one number: a bar, a ring and a row of dots that are part full ("72%", "9 of 10").

- **Every one is ours, drawn by the sums in `charts.ts`.** No charting library, in the editor or the worker.
  `chartMarks` lays a chart out in its box as a list of plain marks (boxes, outlines, lines, slices, arcs, dots
  and words), and `drawChart` in `nodes.ts` puts each on with the engine's pen. The editor, a download, a PDF
  and the worker's files all come from the one list.
- **A chart layer (`kind: 'chart'`) holds its kind, its names and numbers, and how it looks.** `data` is up to
  12 names and numbers (`CHART_POINTS_MOST`), in the order they're drawn. Nothing that's worked out is kept:
  not a ruler, not a slice's angle, not a word's size.
- **It's laid out again for whatever box it's dragged to.** A chart resizes freely, by its sides too, and its
  words grow and shrink with it (`chartWordSize`). Names a little too long for their columns, or for a pie's
  list, all shrink together, down to seven tenths of that size; one still too long is cut with "…". Words are
  measured in the chart's own font by whoever draws it. Keep shape holds it, as for a shape.
- **A new chart has a few plain numbers to type over** (`chartStart`): four seasons, six months, three kinds of
  job. They're ours, plainly not the business's, and they're there so the chart can be seen before it's filled.
- **The panel has a row for each name and number.** Type in a box, press Add a row, or the ✕ to take one out.
  A number is read as a person types one (`typedNumber`): "1,200", "$45", "72%". One that isn't a number is
  marked and left as it was.
- **Rows pasted from a spreadsheet fill the chart.** Paste into any box: one row fills that row, and more than
  one take the place of them all (`chartDataFromText`). A name and a number to a line, with a tab, a comma or a
  few spaces between. The panel says how many it filled in.
- **A one-number chart is out of 100 unless it says** (`of`). Out of 100 it reads as a percent; out of anything
  else it says both, "$7,200 of $10,000". Dots are out of ten unless they say, a whole number up to 100
  (`CHART_DOTS_MOST`), and always say both.
- **One color, or a color for each.** `color` is its main one. Columns, bars, a line and an area are that color
  throughout. A pie, a donut and a funnel are shades of it, the color itself first, so neighbors can be told
  apart (`chartColors`). **A color for each** (`many`) gives every column, bar, slice or step its own, from our
  set of ten (`CHART_SET`), the chart's own color first.
- **Its words have a color of their own** (`ink`), which its faint lines share. Words are never written on a
  column, a slice or a step: they sit beside, above or under it, on the page's own color, so one ink reads
  everywhere.
- **A pie and a donut list their slices beside them,** or under them in a box that isn't wide: a dot of the
  slice's color, its name, and its share of the whole as a percent.
- **Names and numbers each show or hide** (`names`, `numbers`). **Before** and **After** are written round
  every number ("$", "%", " jobs"; up to six letters each). A pie and a donut show shares, so they have no
  Before and After.
- **Its words are in one font,** regular for names and bold for numbers (`chartWeights`). **Word size** makes
  them from half to twice what the chart would pick (`scale`).
- **A new chart comes in the brand color and the brand font,** and then follows the brand kit as an icon and a
  box of words do (`colorFrom`, `fontFrom`). Its ink and a color for each follow nothing.
- **Another kind can take its place** (the panel's Kind; the Assistant's `change` with `chart`), keeping its
  names and numbers (`chartDataFor`, `chartSwapped`). A list made one number keeps its first; one number made a
  list keeps it as the first of the new kind's starting list. The box is reshaped about its middle only when
  the two kinds' shapes differ a lot: a long, low bar made a pie.
- **It's picked anywhere in its box,** and see-through it fades as one thing, like a graphic.
- **The font list tries a font on a chart** before it's kept, as for words.
- **The tiles are small SVGs made from the same marks** (`chartTile`), without their words, in the brand color.
- **A chart becomes a picture in an email,** as a graphic does.
- **Change size carries it over as a chart:** its box is laid out for the new page, and it lays itself out
  again.
- **An editor newer than its API doesn't offer them.** An API from before part 15 would refuse a drawing with a
  chart in it. `design.design.get` says `charts: true` when it knows them, and the rail shows Charts only then.
- **The Assistant adds one by a step** (`add_chart`) and changes its numbers, kind, colors and what shows with
  `change`. It must be given the numbers: it never puts a chart down with numbers of its own. See "The
  Assistant changes a design".

## Tables

A table is rows and columns of words: a price list, opening hours, what's in each package. **Tables** in the
rail lists ten ready-made ones, each tile a small picture of the table it starts as: a colored heading (plain,
striped or boxed), simple lines, striped, boxed cells, in a box, no lines, names down the side, and a heading
with names down the side.

- **A table layer (`kind: 'table'`) holds its words and how it looks.** `cells` is its rows, top to bottom,
  each a list of its cells, left to right: up to 20 rows of 8 (`TABLE_ROWS_MOST`, `TABLE_COLS_MOST`), 200
  letters to a cell. Every row has as many cells as the first. Nothing that's worked out is kept: not a
  column's width, a row's height or where a word wraps.
- **Its looks are four settings, and a ready-made table is a choice of them** (`TABLE_LOOKS`): how the first
  row stands out (`header`: like the rest, in bold, or on a band of the table's color), the first column in
  bold (`side`), every other row tinted (`stripes`), and its lines (`lines`: none, between rows, round every
  cell, or between rows with a frame round it). Each is changed alone in the panel afterwards.
- **It's laid out by `tableLayout` and nowhere else.** Every column gets the room its widest words need, and a
  column of prices is never squeezed for a long description beside it: one column takes at most 62% of the
  table. When they all fit, what's left over is shared evenly. When they don't, words go onto more lines, at
  spaces; a word too long for a line of its own is cut with "…".
- **Its words have a size of their own** (`size`, in the page's units, like a box of words'). They don't shrink
  to fit a box.
- **A table is never shorter than its words.** `height` is the least it's tall. A row is as tall as its
  tallest cell, and when the table is taller than its rows need, they share the room evenly. Nothing is ever
  cut off at the bottom: whoever draws it draws every row (`tableLayout`'s `needs`).
- **`tableHeightAfter` says how tall it is after a change,** for the editor and the Assistant both. A height
  said (a handle dragged, a number typed) is taken, or what its words need when that's more. Anything else
  (words typed, a row added, a size or a font picked, made narrower) keeps it as airy as it was: a snug table
  stays snug, and one whose rows were given more room keeps that share. The editor measures in the table's own
  font (`measureIn` in `stage.ts`); the server guesses (`roughMeasure`), and the editor puts it right the next
  time the table is changed there.
- **Dragged by a corner, it grows words and all; by a side, it only stretches.** A side handle makes it wider
  or narrower and the words wrap again; the bottom makes its rows airier, and stops at its words. **Keep
  shape** leaves it its corners only, and then a typed width changes its words' size too.
- **Typed into on the page.** Double-click a cell, or press Enter with the table picked for its first cell. A
  box sits over the cell, in its font and size, turned as the table is, with the cell's words selected to type
  over. Every letter is in the drawing at once, so the row grows as the words wrap, and Undo takes a cell's
  typing back in one step. While typing, a click on another cell moves there, and the table can't be dragged.
- **Tab goes to the next cell and Shift+Tab back** (`tableNext`). Tab past the last cell adds a row. Enter goes
  down a row, as in a spreadsheet, and is done after the last. Esc is done. A new line in a cell isn't typed;
  words wrap by themselves.
- **Rows pasted from a spreadsheet fill the cells** from the one they're pasted in (`tableFromText`,
  `tablePasted`): tabs between cells, a line to a row. The table grows to hold them, up to its most rows and
  columns, and Undo takes them back in one step. One cell's worth of words pastes as words.
- **The panel counts its rows and columns,** with a button to add one at the end or take the last out. While a
  cell is typed in, four more: a row under this one, a column after this one, and this row or this column
  taken out. They don't take the cursor out of the cell.
- **Each column's words sit left, in the middle or right** (`aligns`; left unless it says). A new price list
  starts with its last column on the right. The panel has a button for each column that goes round the three.
- **One color, and a color for its words** (`color`, `ink`). The color is the heading's band and the stripes'
  tint. On the band, words are white or the table's ink, whichever reads better there (`tableReadsOn`). Lines
  are the ink, fainter.
- **One font,** regular and bold (`chartWeights`): the heading and the names down the side are what's bold.
- **A new table has plain words to type over** (`tableStart`): a price list of four rows of three, or opening
  hours for a table with no heading. It's 76% of the page wide (60% with two columns), its words 3% of the
  page's shorter side, and one with many rows starts smaller so it fits (`newTable`).
- **A new table comes in the brand color and the brand font,** and follows the brand kit as a chart does
  (`colorFrom`, `fontFrom`). Its ink follows nothing.
- **Drawn by the page's one drawing code.** `tableMarks` lays it out as the same plain marks a chart is made
  of, and `drawTable` in `nodes.ts` puts them on (`drawMarks`, which a chart shares). The editor, a download, a
  PDF and the worker's files all come from the one list. The cell being typed in is left out of the picture
  while the box is over it (`typing`).
- **It's picked anywhere in its box,** and see-through it fades as one thing.
- **The font list tries a font on a table** before it's kept, as for words.
- **The tiles are small SVGs made from the same marks** (`tableTile`), with a bar for each cell's words.
- **Its words are found by Search everything** (`wordsIn`).
- **A table becomes a picture in an email,** as a chart does.
- **Change size carries it over as a table:** its box and its words' size are scaled for the new page.
- **An editor newer than its API doesn't offer them.** `design.design.get` says `tables: true` when it knows
  them, and the rail shows Tables only then.
- **The Assistant adds one by a step** (`add_table`) and changes its words and its look with `change`. It must
  be given the words: it never puts a table down with words of its own. See "The Assistant changes a design".

## Motion

A design can move. Each thing can come in, do something while it shows and go out; each page shows for a few
seconds and can give way to the next in a way of its own. **Play**, along the top, shows it, laid over the
page. A picture, a PDF and anything the worker draws show every thing at rest, exactly as before.

- **A thing's motion is five optional parts** (`motion` on any layer, `Motion` in `motion.ts`): how it comes in
  (`in`), when that starts in seconds after its page does (`at`), what it does while it shows (`loop`), how it
  goes out (`out`), and its speed (`pace`: `slow` or `fast`; medium is left out). A thing with none of them has
  no `motion` at all (`tidyMotion`), so a drawing from before motion reads as it did. Four more say exactly
  when and how ("Exact timing", below).
- **Twenty ways in** (`MOTION_INS`): fade, rise, drop, from the left, from the right, grow, settle, pop,
  bounce, spin, swing, flip, unfold, fly in, drift, and five for words alone: typed, letter by letter, word by
  word, line by line and hop. **A way out is a way in played backwards,** under a name of its own (Rise is
  Sink, Grow is Shrink).
- **Eight things to do while it shows** (`MOTION_LOOPS`): pulse, float, sway, turn, blink, shake, heartbeat and
  wobble. It starts as the thing finishes coming in, from rest, so nothing jumps.
- **A way for words on anything else is kept as Rise** (`WORD_MOTION_ELSE`). A drawing never holds a way its
  thing can't play.
- **A page shows for five seconds unless it says** (`seconds`, 1 second to 3 minutes), **and gives way to the next page by
  `turn`:** fade, slide over, push, push up, zoom or wipe. A turn takes 0.7 seconds, and never more than half
  of the page coming. Left out, the next page is simply there. A turn is the page's that leaves.
- **Where a thing is at a moment is worked out, never kept** (`poseAt`). It answers how far the thing has
  moved, turned and grown from where it rests and how much of it shows; `posedAttrs` makes that what the
  engine is told. A short move is a share of the page's shorter side, so it looks the same on a card and a
  poster.
- **Words that come in a piece at a time are drawn a letter at a time, and only while they do** (`lettersAt`,
  `letterPose`, `playLetters` in `nodes.ts`). At rest they're the engine's own drawing again. Nothing lays the
  words out twice, and each letter lands exactly where the whole line has it, kerning and all (`tuckedAt`). An
  underline waits for its words.
- **A film is a design's pages one after another** (`filmOf` in `film.ts`), and `filmAt` says what shows at a
  moment: one page and how far into its own time it is, or two while one gives way to the other. A page that's
  given way to starts its own clock once it has arrived, so nothing comes in under a turn. The page leaving is
  held at its last moment.
- **The frame is the page it starts on.** A page of another size is put whole in its middle (`fitIn`), on
  black.
- **One copy of the drawing.** `drawFilm` in `stage.ts` lays every page out once with `layOutPage`, as for a
  file, and a moment is those same shapes put where the sums say (`posePage`). Only the pages showing keep a
  full-size canvas, so a design of twelve big pages plays in the room two take.
- **Play plays from the page that's showing to the last** (`player.tsx`): pause, a bar to drag through it, how
  far in it is, and Stop. Esc stops; the space bar pauses. It plays the design as it was when Play was pressed.
  Play is off while there's one page and nothing on it moves (`canPlay`).
- **Motion, the second tab of the panel on the right, sets it** (`motion-panel.tsx`, drawn by `side.tsx`). With
  something picked: Comes in, While it shows, Goes out, when each starts and how long it takes, Ramp and Speed.
  Several things picked change together. With nothing picked it's the page: how long it shows, Everything comes
  in, and how it goes to the next page. Until part 18 it was an item in the rail on the left.
- **Everything comes in sets every thing on the page at once** (`withPageAnimated`): one after another from the
  top of the page down, left to right along a row, a fifth of a second apart, or closer on a page with a great
  deal on it. Grouped things come in together.
- **A tile plays itself while the pointer is on it,** by the same sums the page plays by. Its sample is a small
  square, or a few letters, moved by `poseAt`, `letterPose` and `turnPlan`.
- **Picking a way plays just that part of the page, once** (`motionLook`, `comingInLook`, `turnLook`), and then
  the page is back. Taking a motion off plays nothing.
- **An editor newer than its API doesn't offer it.** `design.design.get` says `motion: true` when it keeps
  motion, and Play and Motion show only then.
- **The Assistant sets all of it by steps:** `comeIn`, `startAt`, `whileShown`, `goOut` and `pace` on a thing
  (and `comeInFor`, `goOutAt`, `goOutFor` and `ramp`, in "Exact timing"), and `seconds`, `turn` and `comeIn` on
  `change_page`. See "The Assistant changes a design".

## QR codes

A square code that opens a link when a phone's camera reads it: a booking page on a yard sign, a review page on a
receipt, the phone number on a truck.

- **A QR layer holds the link, a color and what's behind it** (a color, or nothing). The squares are worked out
  from the link wherever it's drawn (the `qrcode` package, medium error correction), by the editor (`stage.ts`)
  and the worker (`draw.ts`), and handed to core's `drawQr`. Nothing is stored but the link.
- **The link is plain.** The code opens it directly, for as long as the link itself works. Nothing goes through
  HandsFreeOS, so nothing breaks if the add-on is turned off, and nothing is counted.
- **A bare web address gets `https://` put on it** (`qrLinkOf`); `tel:`, `mailto:` and `sms:` links stay as typed.
  A link holds up to 300 letters, so the code stays easy to scan.
- **The panel offers the business's website and its phone number** (as a `tel:` link) with one click. Any other
  link is pasted: a booking page's, a form's, a review page's.
- **With a color behind it the code keeps a quiet edge** four squares wide, as the standard asks. With nothing
  behind it the page is its quiet edge, and the panel says it only scans on a pale page.
- **A code that can't be made** (no link yet) is drawn as an empty box, so the page still shows where it goes.

## Cropping a picture

- **A picture layer can show part of its picture:** `crop`, the part as shares of the whole (`x`, `y`, `width`,
  `height`, each 0 to 1). Left out, all of it shows.
- **Crop opens a box** (the right-hand panel, or a double-click on the picture) with the whole picture and a
  frame over the part that shows. Drag the frame, drag a corner, or pick a shape: Any shape, Its own shape, Square,
  Tall 4:5, Wide 16:9, Story 9:16. The arrow keys move it, and with Shift they change its size.
- **Cropping never zooms.** The picture stays as big on the page and where it was; only its box changes to the
  part that shows (`cropped` in `things.ts`). That holds for a turned picture too. Show all of it brings the rest
  back.
- **Cut to: Its box, A circle, or a drawn shape.** `frame: 'oval'` cuts the picture to an oval as big as its box,
  a circle when the box is square; a drawn shape's key (`star`, `heart`: see "Shapes") cuts it to that shape,
  stretched to the box. Rounded corners are for a box only.
- **A picture in a frame is cropped the frame's way:** see "Frames and photo grids".
- **A new picture swapped in shows whole.** The old crop was of the old picture.
- **In an email, a cropped picture or one cut to a shape is a picture of what the page shows,** drawn like any other
  part that can't be a row of its own.

## Word effects

Thirteen of them, each with how much, and most with a color of its own. One at a time.

| Effect       | Key         | What it is                                                                        |
| ------------ | ----------- | --------------------------------------------------------------------------------- |
| Shadow       | `shadow`    | A blurred shadow, down and to the right                                           |
| Glow         | `glow`      | A blur of color all round                                                         |
| Outline      | `outline`   | An edge round the letters                                                         |
| Hollow       | `hollow`    | The letters' edges alone, in the words' own color                                 |
| Highlight    | `highlight` | A band of color behind each line                                                  |
| Soft shadow  | `soft`      | A wide, faint shadow straight below: the words look lifted off the page           |
| Solid shadow | `solid`     | A copy with a hard edge, down and to the right                                    |
| Block        | `block`     | Depth behind the letters, like blocks seen from a little above                    |
| Trail        | `trail`     | Three fainter copies trailing off behind                                          |
| Color split  | `split`     | A copy to the left in the effect's color, and one to the right in its opposite    |
| Neon         | `neon`      | Pale letters, edged and glowing in the words' own color                           |
| Sticker      | `sticker`   | A thick edge all round, and a little shadow under the whole                       |
| Shifted fill | `shifted`   | The letters' edge in the words' own color, their fill in the effect's a step away |

- **A box of words holds one effect or none:** `effect: { kind, color, amount }`, with `amount` from 0 to 1.
- **A key is kept in drawings and said to the Assistant.** Add to the end of `TEXT_EFFECTS`; never rename or
  reuse one. A test holds the list.
- **Each starts in a color that suits the words** (`newEffect`): a pale outline on dark words, a dark one on pale.
- **Hollow and neon have no color of their own.** They're in the words' own, so the panel offers none
  (`effectHasColor`).
- **They're sized from the words' own size** (`effectAttrs` in `nodes.ts`), so an effect looks the same on a
  business card and a banner, and a file matches the screen.
- **An outline and a sticker's edge are drawn behind the letters,** so a thick one never eats into them.
- **Words drawn more than once are the engine's own drawing, each time** (`drawWords`). A solid shadow, a block,
  a trail, a color split and a shifted fill ask the engine to draw the words once for each copy, inked the copy's
  way: its lines, spacing, lining up and underline are never worked out a second time here.
- **A block is a copy for every pixel of its depth,** counted in the pixels it's drawn in, so it's one solid depth
  on the screen and in a file four times the size. Never more than 200.
- **See-through words fade as one thing.** Words with copies carry an edge too thin to see, so the engine draws
  them off to one side and fades the whole: no copy shows through the letters. A blurred shadow is the engine's
  own, and does show through see-through letters, as Shadow always has.
- **The panel shows each on a tile:** two letters in the picked words' own font and color, on the page's color,
  with the effect as it first comes. The tiles are drawn by the page's own drawing code (`wordsShots` in
  `stage.ts`), never a second way in CSS.
- **Words with an effect become a picture in an email.** An email's own words can't carry one.

## Curved words

A box of words bends into an arch, a dip or a full ring, or rides waves. Two sliders under Effect: **Curve** and
**Wavy**, and with wavy words **How many waves**. **Straighten** takes either off.

- **A box says how far it bends as `curve`, from -1 to 1** (`curve.ts`). Above 0 the words arch, their middle
  highest; 0.5 is half way round a circle and 1 is all the way. Below 0 they dip the same way. Left out, or under
  0.01 either way, is straight.
- **Or it says how wavy it is as `wave`, from -1 to 1, and how many waves cross it as `waves`,** 1 to 8, two
  when it's left out. Above 0 the first wave rises; below 0 it falls.
- **Words are curved or wavy, never both.** Each slider takes the other's setting off (`curvedTo`, `wavyTo`), and
  a drawing that says both is curved.
- **A bent box's `width` is still its width on the page:** the arc's frame (the whole ring's width from half way
  round), or how far the waves run. So picking, snapping, lining up, a typed size, a group and Make it an email
  read a bent box like any other. Its height is the frame's (`bentTall`), worked out, never kept.
- **What changes is how long a line can be before it wraps** (`room`): the length of the arc or of the waves,
  which is longer than the frame is wide.
- **Bending keeps the lines' room and the box's place.** A slider changes `width` so `room` stays what it was, and
  keeps the middle of the box's top edge where it was. Words that fit still fit, and Straighten gives back the
  box they started in.
- **Letters on an arc are spaced along the edge of them nearest the middle of the circle:** their feet when they
  arch, their tops when they dip. That is where they're closest together, so they never crowd however tight the
  curve, and they fan apart from there.
- **More lines sit inside the first,** each on a smaller circle of its own. An arch's first line is against the
  outer edge, and a dip's last. Wavy lines all ride the same waves, one under the other.
- **Waves are capped so letters stay readable.** At their most wavy they rise seven tenths of the letters' size,
  are never steeper than 0.65, and never turn tighter at a crest than half the letters' size. So more waves across
  the same box are lower ones.
- **Every letter is the engine's own drawing, moved onto the arc** (`bendLetters` in `nodes.ts`). The engine draws
  bent words a letter at a time and asks before each one where to put its pen. Font, spacing, lining up and
  wrapping are never worked out a second time.
- **Bent words are always drawn in passes** (`drawWords`): every letter's edge, then every letter's fill. Left to
  itself the engine would finish each letter before the next, and a thick outline would cover the letter before
  it. They carry the edge too thin to see, so a shadow is the whole word's and see-through words fade as one.
- **Underline and Highlight go round with the words.** The engine's own underline is straight, so it's off for
  bent words and drawn with them: one arc round a curve, short straight pieces along waves.
- **A bent line wraps a little past its room** (`wrapAt`, 8% more). Drawn a letter at a time, a line is a little
  longer than the same line straight, by font. Without it, words that just fit would drop to a second line the
  moment they bent. A line longer than its room is drawn together to fit, so words never run past the ends of
  their arc.
- **Curved words are picked on their arc, not anywhere in its frame.** A ring of words round a logo lets a click
  through to the logo. Wavy words are picked anywhere in their frame.
- **The engine is told the frame** (`selfRectFunc`), so its handles, the snapping lines and the size it says while
  a box is dragged are the frame's. `wordsWide`, `wordsTallOf` and `setWordsWide` are how the editor reads and
  sets a box of words' size on the page; it never reads the engine's own width for one.
- **Fit to words gives a bent box room for its widest line and no more,** and keeps its middle.
- **An editor newer than its API doesn't offer them.** An API from before part 13b would drop `curve`, `wave`
  and `waves` from a save without a word. `design.design.get` says `curvedWords: true` when it keeps them, and
  the sliders show only then, or on words that are bent already.
- **The Assistant bends words by a step** (`change` with `curve`, or `wave` and `waves`), as the sliders do. It
  refuses both in one step, and how many waves for words that aren't wavy.
- **Bent words become a picture in an email.** An email's own words are always straight.

## Ready-made looks for words

Twelve looks in the Words panel, each a font, a weight, a color and an effect that go together: Poster, Neon
sign, Sticker, Elegant, Retro, Pop, Open letters, Marker, Speed, Color split, Raised and Misprint. Press one and
its sample words are on the page, sized like a heading, ready to type over.

- **Ours, written as code** (`looks.ts`): nothing traced, adapted or brought in from anywhere, sample words
  included.
- **Words made from a look are ordinary words.** Nothing remembers which look they came from, so every setting
  changes like any other words', and a look can change later without changing a design already made.
- **A look in the brand color follows the brand kit** (Sticker, Open letters, Speed, Raised): the words carry
  `colorFrom: 'brand'`, and Speed's trail does too. With no brand color yet they're HandsFreeOS's blue and follow
  nothing.
- **The others are in colors of their own,** picked to read on most pages. A look made for a dark page (Neon
  sign) still wants one.
- **Each tile is the look's own sample, drawn by the page's own drawing code,** as small as fits. A sample is at
  most ten letters so it reads there.
- **The Assistant asks for one by its key** (`add_words` with `look`). Its words are a headline unless the step
  says `style`, and a font, color or effect said in the same step wins over the look's.
- **A key is said to the Assistant.** Add to the end of `WORD_LOOK_KEYS`; never rename or reuse one. A test holds
  the list.

## 3D

A shape or a box of words given depth: turned and tipped so a side of it shows, over a soft shadow. **Make it 3D**
is in the panel on the right, for words and for any shape but a line or a frame.

- **A thing says its 3D as `threeD`:** `{ depth, turn, tilt, color?, shadow }` (`ThreeD` in `doc.ts`). `depth`
  and `shadow` go from 0 to 1. `turn` and `tilt` are degrees, 60 at most either way (`THREE_D_TURN_MOST`): past
  that there'd be little face left. Left out, the thing is flat.
- **Turn above 0 is to the right, so its left side shows. Tilt above 0 is up, so its underside shows.** It
  starts as `THREE_D_NEW`: a little depth, showing below and to the right, over a soft shadow.
- **It's drawn the way a plan is: nothing gets smaller further away** (`threed.ts`, pure). A turned face is the
  same face made narrower and slanted (`threeDFace`), and its back sits a step away from its face
  (`threeDBack`). There's no camera, no 3D library and nothing for the worker to load: the browser and the
  worker draw it with the same few lines in `nodes.ts`.
- **Depth is the thing's outline again and again,** a copy for every pixel of the way from its back to its face,
  in its sides' color, then the face on top (`drawSolidShape`, `drawSolidWords`). It's counted in the pixels
  it's drawn in, as Block's is, so it's one solid depth on the screen and in a file four times the size. Never
  more than 200 copies.
- **How deep is a share of the thing's own size** (`threeDDeep`): its words' size, or a shape's shorter side
  (`threeDBase`). So a thing made bigger is as deep as it looked before.
- **Its sides are a shade of its own color until one is picked** (`threeDSide`): darker, as a side out of the
  light is, or paler where the thing is nearly black. A shape with no fill goes by its outline's color. A side
  color that's picked is kept as picked: it doesn't follow the brand kit. **Use a shade of its own color** hands
  it back.
- **The face stays in the thing's own box,** turned about its middle. The box, its handles, snapping, lining up,
  a typed size and what a click picks are the flat thing's. Depth and shadow hang outside the box, as an effect's
  shadow does.
- **The shadow is the engine's own,** straight below whichever way the thing faces (`threeDShadow`), so it reads
  as lifted off the page. 0 is none.
- **Seen straight on, no depth shows:** with no turn and no tilt, the back is right behind the face. The panel
  says so, and to turn or tilt it a little.
- **Words in 3D show without an effect.** Ticking Make it 3D takes the words' effect off, and picking an effect
  makes them flat again. A drawing that says both is drawn in 3D. Curved and wavy words can be 3D: their letters
  are still the engine's own, moved onto the arc.
- **A shape's outline is its face's edge,** in its own color. Each copy behind carries an edge as wide in the
  sides' color, so the sides are as wide as the face with its edge.
- **See-through 3D things fade as one thing.** They carry the edge too thin to see ("Word effects"), so no copy
  shows through the face.
- **Not for a line, a frame, a picture, an icon, a graphic, a chart or a table** (`takesThreeD`). A line has no
  face to turn, and the others aren't one outline in one color. `threeD` on one of them is never read.
- **An editor newer than its API doesn't offer it.** An API from before part 22 would drop `threeD` from a save
  without a word. `design.design.get` says `threeD: true` when it keeps it, and Make it 3D shows only then, or on
  a thing that's 3D already.
- **The Assistant makes a thing 3D by a step:** `change` with `threeD: true`, and with `threeDDepth`,
  `threeDTurn`, `threeDTilt`, `threeDColor` and `threeDShadow` for any of them. `threeD: false` makes it flat. It
  refuses 3D for a thing that can't be, `threeD: false` with anything to set, and 3D with an effect in one step.
  3D takes words' effect off and an effect takes their 3D off, as in the editor. It reads a thing's 3D back with
  the rest (`threeD` in `design_get_design`).
- **A 3D thing is a picture in an email.** An email's own words, buttons and bands are flat.

## Free photos

Photos from Unsplash, searched inside the editor: Pictures → Free photos. A business may use them free, on anything
it makes, with no credit needed on the design.

- **Off until HandsFreeOS has a key.** The worker reads HandsFreeOS's own Unsplash key from `ADDON_PLATFORM_KEYS`
  under `design.unsplash` (`accessKey`); setting `UNSPLASH_ACCESS_KEY` alone fills it. Without it the search
  answers `on: false` and the editor shows Your pictures alone. The API refuses to start with the key in its
  environment.
- **The worker asks Unsplash** (`design.photos.search`, an action; the Assistant's `design_search_photos`): a few
  words, a shape (any, wide, tall, square) and a page of 24, up to ten pages. Only when the person presses Search,
  never as they type. Unsplash's strictest content filter is on.
- **An answer is kept for an hour** in the worker's memory, and asked for once. A new app at Unsplash may ask 50
  times an hour for everyone together, until Unsplash approves it for more.
- **A photo on a design is its address, not a copy:** `picture: { from: 'stock', id, url, width, height, by,
byLink }`. It is always shown from Unsplash's own address (`images.unsplash.com`), as its rules ask, sized on the
  way (`stockPhotoSrc`). A drawing with any other address is refused, and so is one of Unsplash's paid photos,
  which live at another address.
- **Unsplash is told when a photo is chosen.** A save or a change that adds a photo the design didn't hold emits
  `design.photo.used`, and the worker asks the photo's `download_location`, as the rules ask. Three tries, then
  it's left: it's a count for the photographer.
- **Who took it is said.** The right-hand panel shows "Photo by Ana Lima on Unsplash", both linked with
  `utm_source=handsfreeos&utm_medium=referral`. The Assistant says who took a photo when it offers one.
- **The worker draws it from the same address,** and from nowhere else: only `https://images.unsplash.com/…`, with
  no redirect followed (`libraryPhoto` in `draw.ts`). A photo that can't be had fails the file.
- **Refusals a person reads:** `photos_busy` (Unsplash's asks for the hour are used up) and `photos_failed`.
- **Whether it's on is asked as the editor opens,** once for as long as the page is open (`photosStart` in
  `rail.tsx`), and this browser remembers the answer (`rememberedOn`), so Pictures shows Your pictures and Free
  photos the moment it's clicked. Until 3 Dec 2026 it was asked each time Pictures opened, and the two lists came a
  second after the panel did (the owner saw it). A start that comes back `photos_busy` or `photos_failed` still
  offers Free photos, and a search says why.
- **Development and the browser tests use a stand-in library:** three made-up photos, whatever is asked for.
- **Save to Your pictures** still keeps a whole page as one picture, photo and all: a finished design, never the
  photo by itself. Nothing copies a free photo alone into Your pictures.

## Finding a design

Search everything finds a design or one of the business's templates by its name, and by the words written on it.

- **The add-on answers the search** (`design.search`, `manifest.search`; see "Search" in
  `docs/addon-architecture.md`): one kind, Designs. Core runs it inside `search.everything` and `search.kind` and
  nowhere else (`route: false`).
- **The words are read out of each drawing as the search runs,** one statement, with no column of their own. A
  business holds tens of designs, not thousands.
- **A name match comes first.** A design found only by its words says "Words on it", with the box of words that
  found it, marked. Words on any page count.
- **A template says it's one,** before its size. A removed design shows only with Include archived. Only mine
  keeps to the designs the person started.
- **Core's own group of designs is left out when the add-on answered** (`covers`), so a design never shows twice.
  Someone without Use Design Studio still finds designs by name there, as records.
- **A hit opens the editor.**

## Saving

- **It saves as the person works:** 1.5 seconds after the last change, and at most every 5 seconds while changes
  keep coming. Leaving by the browser's Back sends what isn't saved on the way out, and closing the tab with
  something unsaved asks first.
- **Every save carries the revision it was changed from.** `design.design.save` refuses a save from an older one
  (`design_changed_elsewhere`, 409) and says who changed it and when. The editor then offers Reload. Two people
  can't change one design at once.
- **A drawing is at most 300 KB and 200 things** (`design_too_big`, 413). Pictures aren't in it, only their paths.
- **History is told once a sitting.** `design.design.saved` is emitted on a design's first save, when someone else
  picks it up, and when the same person comes back after 30 minutes. Saves in between write no event, outbox or
  audit row, so saving every few seconds doesn't flood them.
- **The Changed time is a person's.** `changed_at` moves when someone saves, renames or brings a version back. The
  brand kit's catch-up and a small picture don't move it, so Designs stays in the order people worked.

## Earlier versions

- **One is kept as a sitting starts:** the drawing as the last sitting left it, with who had changed it and when.
  A sitting is the same thing as for history: someone else picking the design up, or the same person back after 30
  minutes. A design started from a template or a copy keeps how it started. A blank page is never kept.
- **The newest 30 are kept** (`DESIGN_LIMITS.versions`). The oldest goes as one more is kept.
- **⋯ → Earlier versions** lists them, the newest first, and draws the one picked. **Bring this version back** puts
  it in place of what's there (`design.version.restore`), after keeping what was there as a version too, so
  bringing one back never loses anything. The revision moves on, so another open editor is asked to reload.
- **It comes back in the brand kit as it is now.** What followed the kit then follows it today.
- **It comes back in the size it was.** A version from before a change of size brings that size back with it, page
  by page ("Pages of different sizes" says how a version remembers).
- **They go with their design.** Archiving a design keeps them; deleting the add-on's data for good removes them.
- **A change the Assistant makes always keeps what was there first,** whenever the last sitting was, so its work
  can always be taken back ("The Assistant changes a design").

## Small pictures

- **After a save,** the editor draws a JPEG at most 480 pixels on its long side and sends it with
  `design.design.keep_preview`, which keeps it only if it shows the current revision. The Designs page asks for
  them with `design.design.previews`, up to 48 at a time, so the list itself stays small.
- **A design whose picture is missing or behind** (the brand kit changed, or the Assistant made it) gets one from
  the Designs page itself: it reads the design, draws it, shows it, and keeps it with `keep_preview`.
- **Outside the editor, pictures are drawn by `draw.ts`,** one after another, with the editor's own drawing code
  fetched on first use. A ready-made template's picture is drawn the same way and kept only while the page is open.
- **The phone can't draw one, so the worker keeps it.** When a phone looks at a design's first page and the small
  picture is missing or behind, the worker makes one from the page it just drew and keeps it with `keep_preview`
  (see "On the phone"). The command takes the system for that reason.

## Getting a file

Download draws the file in the browser, from the same drawing the editor shows.

- **PNG** (sharpest), **JPG** (smaller) or **PDF** (every page in one file, at its real size). A design to post
  comes out at exactly its pixels. A design to print comes out at 300 dots an inch, or as many as fit under 16
  million pixels: a letter page is 2,550 × 3,300, and a poster comes out at 192 dots an inch. The dialog says the
  size before the download.
- **More than one page:** every page or the one showing. Several pictures come down as one zip file (`zip.ts`,
  stored, not squeezed: the pictures already are).
- **Pages of different sizes each come out at their own.** A PDF's pages are each their own size, and each picture
  in a zip is its page's. The dialog then says "Each page comes out at its own size", and a PDF says the sharpness
  of its biggest page, which is the least sharp. Print edges are offered when a page that's coming down is in
  inches, and every page in the file gets them at its own size.
- **See-through background** (PNG) leaves the page's own color out.
- **Print edges** (PDF, a design in inches) carries the picture an eighth of an inch past the cut on every side
  and marks each corner, as a print shop asks. The edges are the page's own edges mirrored outward, so nothing the
  person drew is stretched or cut. The file's trim and bleed boxes say where the cut is.
- **A PDF's pages are pictures,** JPGs at the download's sharpness. Words aren't kept as words in it yet.
- **Save to Your pictures** keeps the finished design in the business's library, where a campaign email, a form or
  a booking page can pick it. It's shown to people who may add pictures there. The library keeps pictures at most
  `PICTURE_MAX_SIDE` on their long side, so a big print design is saved smaller than its download. The Assistant
  asks the worker for the same thing ("In Your pictures", below).
- **A newsletter by email:** use Make it an email (below), so its words stay words. Or save an Email header to Your
  pictures and put it at the top of a campaign email above the words and a button. An email that is only a picture
  often lands in spam, and the screens say so.

## A video

Download has a fourth kind, **Video**: the design playing ("Motion", above), as a file. It's made in the browser
like every download, and nothing is sent anywhere.

- **It's what Play shows.** `makeVideo` in the editor's `video.ts` asks `drawFilm` for the same film the player
  plays, draws it a picture at a time, thirty a second (`VIDEO_FPS`), and hands each to the browser's own video
  maker (WebCodecs). mediabunny puts the file together; it's loaded only when a video is asked for.
- **An MP4 wherever the browser can make one** (H.264, which phones and feeds take), with the parts a player reads
  first at the front. **A WebM where it can't** (VP9, then VP8), and the dialog says so before the download. A
  browser that can make neither is told to use Chrome or Edge, and the button is off.
- **How big** is `videoSizeOf` in core's `video.ts`, from the page the video starts on. A design to post comes out
  at its own pixels. A small page (a flyer in inches, a business card) is brought up until its shorter side is
  1,080, and a big one down until its longer side is 1,920. Both sides are always even, which the makers ask.
- **The first page fills the frame exactly.** `drawFilm` is told the size in pixels (`size`), not a scale, and
  stretches each way by its own hair, so no line of black shows along an edge.
- **More than one page:** all of them one after another, or the page that's showing alone. Pages of other sizes
  sit whole in the first one's frame, on black, as they play.
- **Three minutes at most** (`VIDEO_SECONDS_MOST`): the file is put together in the browser's memory. A longer
  design is told how long it is and what to do, and the button is off.
- **A design where nothing moves still makes a video,** of it standing still for its seconds. The dialog says so,
  and where to make things move.
- **It says how far along it is,** in the button and on a bar, and **Stop** gives it up: nothing is downloaded,
  and the dialog stays open. Leaving the editor stops it too.
- **It keeps going in a tab that isn't being looked at.** Between pictures it waits on a message, not a timer,
  which a browser slows to a crawl in the background.
- **Save to Your pictures isn't offered for a video.** The library keeps pictures.
- **A design's sound goes in it** ("Sound", below).

## Sound

A design can have **one sound under the whole of it**: a jingle, a song, a voice. It's heard in Play and in a
video, and nowhere else: a picture, a PDF and a print are what they were.

- **It's added under Music, on the left** (`MusicPanel` in `music-panel.tsx`), beside Videos: Add a sound, and
  a file from the computer. An MP3, M4A or AAC file (and the web's own `.weba`), up to 25 MB and ten minutes
  (`SOUND_SECONDS_MOST`). What's taken is told by how the file's name ends (`soundKindOf`), because a browser
  calls an M4A three different things. A WAV or an OGG isn't taken yet: core's files don't keep them. With a
  sound there, Music says which it is, and has Use another and Remove.
- **How it plays is under Motion, on the right, with nothing picked** (`Sound` in `motion-panel.tsx`): how
  loud, when it starts, which part, its fades and its beat. Music's Change how it plays opens it. Motion only
  sets a sound: its Add music or a sound, and Change the sound, open Music. The owner asked for it on the left
  on 3 Dec 2026 ("music and sound should be on the left side menu like videos"); until then both were under
  Motion.
- **The file is one of core's files, on the design's own record.** A design is a record, so the editor uploads
  with core's `file.begin_upload` and `file.confirm`, to the same bucket every record's files are in. There's no
  table and no migration for it, and the file shows with the design's other files. Adding one takes
  `records.write`, as any file on a record does; someone without it is told who to ask.
- **The drawing keeps which file, and how it's played** (`sound` on the drawing, `DesignSound` in `sound.ts`):
  the file's id, its name, how long it is, and only what a person changed from the usual: how loud (`volume`),
  where in the sound it starts (`from`), stopping dead instead of fading (`fade: false`), and starting again
  when it runs out (`again`). So it's undone, saved, versioned and copied like everything else in a drawing.
  When in the design it starts, where in itself it stops and how long it fades are in "Exact timing", below.
- **`design.design.get` says where the file is** (`soundFile`: its bucket and place), looked up as the person
  asking: a ready sound file on one of this business's designs. A copy of a design plays the sound of the
  design it was copied from. When the file is gone the answer is null, and Music and Motion both say so: Music
  has Use another, and each has Remove.
- **What's heard at each moment is worked out once, in core** (`soundParts`, `soundAt`, `soundVolumeAt`,
  `soundRamps`): the stretches of the file that play, where each starts, and how loud. Play and a video both
  ask it, so the file sounds like what was played.
- **It fades away over the design's last second** (`SOUND_FADE_SECONDS`) unless it's told not to. A sound longer
  than the design is cut where the design ends. A shorter one runs out and the rest is quiet, unless it starts
  again. The panel says which of these will happen. A sound that plays to its own end isn't faded: the file
  ends the way it was made to.
- **A page played or downloaded on its own is heard with the part of the sound that's under it**
  (`secondsBefore`), so page three alone sounds as it does when the whole design plays.
- **In Play the pictures keep the time.** The player has the browser play the file, and puts it where core says
  it should be whenever it drifts (`DRIFT_MOST`). Pause stops it, the bar's sound button turns it off and on,
  and a look at one change plays without it. A browser that won't start a sound by itself shows it turned off,
  and one press turns it on.
- **In a video it's mixed by the browser** (`mixed` in the editor's `video.ts`): the file is read out whole, the
  stretches are laid down at their moments with the volume and the fade, and the result goes in beside the
  pictures a second at a time. It's packed as AAC wherever the browser can (what every phone and app plays),
  and as Opus where it can't, and the dialog says first that some phones and apps won't play that. A browser
  that can put no sound in a video makes it silent, and the dialog says that first too.
- **A design with a sound can be played even when nothing moves** (`canPlay`): one still page with a song under
  it is a video people make.
- **The Assistant reads a design's sound** (`sound` on `design_get_design`, with `fileGone` when its file was
  deleted) **and changes how it's played:** `change_sound` (volume, soundFrom, fadeOut, playAgain, the parts in
  "Exact timing" and the beat in "The music's beat") and `remove_sound`. It can't add one: it has no file to give. Its refusal says a
  person adds one, and where.
- **Removing a sound leaves its file on the design's record.** Undo, an earlier version and a copy of the
  design all still play it. The file is deleted where any record's file is, or with the design.

## Exact timing

When a thing moves and when the sound is heard can be set to the hundredth of a second, in boxes under Motion.
Nothing here changes a design that was made before: a time nobody gave is what it always was.

- **Four more parts of a thing's motion** (`Motion` in `motion.ts`): how long coming in takes (`inFor`), when it
  starts going out in seconds after its page starts (`outAt`), how long going out takes (`outFor`), and its
  ramp (`ramp`). Times are 0.1 to 10 seconds, kept to a hundredth: fine enough to land on a beat of any song,
  and where a drag along the timeline lines up with something else. Each is kept only with the way it times,
  and dropped with it (`tidyMotion`).
- **A time left out is the way's own** (`comesInFor`, `goesOutFor`): the way's time at its pace, as before.
  Speed still sets what a thing does while it shows.
- **Left alone, a thing goes out just in time to be gone as its page ends. Told when (`outAt`), it's gone from
  then until the page ends** (`motionSpan`). It never starts going out before it has come in.
- **A ramp is how the speed changes on the way:** Steady, Speeds up, Slows down, or Slow at both ends
  (`MOTION_RAMPS`: `steady`, `up`, `down`, `both`). Left out, each way moves as it was made to, which is fast
  and then gently to rest. **It means the same going out as coming in:** Speeds up leaves slowly and is gone
  fast (`leaving`).
- **A ramp never changes where a thing starts or lands.** A way that goes from away to rest follows the ramp
  (`along`). A way with a shape of its own (a bounce, a pop, a swing, a fade, letters one after another) keeps
  its shape, and the ramp hurries or holds back the time it's played in (`rampTime`).
- **The boxes are under each part** (`motion-panel.tsx`): Starts after and Takes under Comes in, the same two
  under Goes out, then Ramp, a tile for each that plays itself. A time someone typed has a small round arrow
  beside it that puts the way's own back. The times showing are the first picked thing's that has them, and a
  time typed is given to every thing picked.
- **A thing's times are counted in its page's own time,** which starts once the page has arrived
  (`pagePlays` in `film.ts`: a page's seconds, less the turn that brings it).
- **Three more parts of a sound** (`DesignSound` in `sound.ts`): when in the design it starts (`at`, seconds
  from the design's start), where in itself it stops (`to`), and how long it fades in (`fadeIn`). And its fade
  out can be given a length (`fadeOut`). Fades are up to 30 seconds.
- **The fade in is counted from when the sound starts,** so a page played or downloaded on its own comes up
  exactly as it does in the whole design. **The fade out ends when the sound is last heard:** the end of what's
  playing, where it's told to stop, or its own end.
- **A fade out nobody gave a length is a second where the sound is cut short, and none where it plays to its
  own end** (`soundFades`, `SoundHeard.cut`). One that was given a length is that long wherever the sound ends,
  even a length of one second, so `fadeOut: 1` is kept. No fade out is `fade: false`, however it was asked for.
- **A fade in is never longer than half the part that plays, and a fade out never longer than half of what's
  heard.** Where the two meet, the sound is as quiet as both say. A sound that stops by itself under a page
  played on its own is counted from when it started (`SoundHeard.ended`), so it goes down there as it does in
  the whole design.
- **How loud it is at any moment is three numbers multiplied** (`soundRamps`): how loud it's set, how far up
  its fade in, how far down its fade out. The player asks `soundVolumeAt`; a video's sound is mixed with one
  gain for the first two and another for the third, so the two are exactly alike even where the fades meet.
- **The Sound section has a box for each:** Starts at (in the design), From and To under Which part plays (in
  the sound itself), and Fades in over and Fades out over. The Fade out box shows what will happen when nobody
  has said. A sound that starts after the design ends is said to be one that's never heard.
- **The Assistant sets all of it by steps:** `comeInFor`, `goOutAt`, `goOutFor` and `ramp` on a thing (0, or
  `own` for a ramp, puts the way's own back), and `soundAt`, `soundTo` (0 is the sound's own end),
  `fadeInSeconds` and `fadeOutSeconds` on `change_sound`. A time or a ramp with nothing to time is refused with
  what to say as well; so is a stop outside the sound or before its start, and two different answers about
  the fade out. It reads a thing's `motion` as kept, and a sound's `soundAt`, `soundTo`, `fadeInSeconds` and
  `fadeOutSeconds`.

## The timeline

The whole design laid out along time, under the page: its pages one after another, each thing on the page with a
block for when it comes in and one for when it goes out, and the sound with its shape. Everything "Exact timing"
has a box for can be dragged here instead.

- **It's opened with Timeline, beside Play,** and only where a design can move (`motion` on `design.design.get`).
  Open or shut, and lining up on or off, are remembered for the person in their browser (`useTimelinePrefs`,
  `@/lib/device-store`), not in the design.
- **Nothing in it is new to a drawing.** Every block and edge is a number the Motion panel has a box for, so a
  drag makes the change that box would (`MotionChange`, `SoundChange`, a page's seconds) and a drawing can't
  tell which of the two made it. What's shown and what each drag means are worked out once, in core's
  `timeline.ts` (`timelineOf`, `thingGripTo`, `soundGripTo`, `pageEndTo`); `timeline.tsx` only draws it and
  takes the hand.
- **The top three rows stay in view:** the ruler, Pages and Sound. Under them is a row for each thing on the
  page that's showing, the one in front first, as Layers lists them. A click on a row picks its thing and opens
  Motion.
- **A thing's blocks:** the blue block is its coming in, the grey bar after it is while it shows (with what it
  does then written on it), and the block at the bar's end is its going out. A thing that doesn't move has an
  empty row that says so.
- **A drag on a block moves when it happens. A drag on either end changes how long it takes:** the end by
  itself, the start with its other end left where it was.
- **A way out dragged to its page's end follows the page again** (`outAt` put back to nothing), so making the
  page longer later still has it leave at the end. Dragged anywhere sooner, it's gone from then on.
- **The sound's row:** a drag on the block moves when it starts; its left edge cuts the start of the sound off
  (the block's start and the part that plays move together, so what's heard later doesn't shift); its right
  edge is where it stops; the two round handles on top are how long it fades in and out. The shape drawn in it
  is the sound's own loudness (`soundShape` in the editor's `sound.ts`, a hundred peaks a second, drawn against
  its loudest moment and as tall as the sound is set loud), and a sound that starts again shows a mark at each
  start. A click on the block opens Sound under Motion.
- **A page's right edge in the Pages row is how long it shows,** 1 second to 3 minutes. The striped start of a page is
  the time the page before takes to give way to it; a thing's times are counted from after that.
- **Lining up.** A drag lands on what's near (`timelineSnaps`): the start and end of every other block on the
  page, where each page starts and its own time begins, the design's end, and the sound's start, its end and
  where its fades meet full loudness. Within 7 pixels it lands on it exactly, and a line shows which. Anywhere
  else it lands on a tenth of a second (`TIMELINE_STEP`), and so does every drag with the lining-up button
  off. Alt held while dragging puts it anywhere, to the hundredth. What's dragged never lines up with itself.
  A sound's beats are lined up with too: "The music's beat", below.
- **One drag is one step to undo,** however long it took (`whole` on the editor's `change`).
- **Keys:** with a block or an edge in focus, the arrows move it a tenth of a second, Shift a whole one, and Alt
  changes its end. Keys pressed in the timeline are the timeline's: Delete and the arrows never reach the
  page.
- **The ruler goes to a moment.** A click or a drag along it shows the design held at that moment, in the
  player, paused. The page that moment is on becomes the page that's showing, so the rows under the line are
  its things. The line and the clock follow Play too.
- **The player and the timeline share one clock** (`clock.ts`): the player says where it is and the timeline
  moves its line, without the editor drawing itself again for every picture.
- **A change made on the timeline stops whatever is playing:** it's to the design as it is.
- **Zoom:** in, out and Fit the whole design. A zoom keeps the middle of what's in view where it was. The scale
  doesn't change under a hand that's dragging.
- **Said as finely as it's kept:** the clock reads to a hundredth (`clockTime`), and what a drag is doing is
  said beside it in words (`secondsExact`).
- **The Assistant doesn't use the timeline.** It sets the same numbers by the steps in "Exact timing".

## The music's beat

A song's beat is marked along the timeline, and a drag lands on it: a thing comes in on the beat, a page gives
way on it. It's from the owner's note of 3 Dec 2026: "music should have a beat identifier that shows on the
timeline so we can time things to the beat of the music".

- **A beat is two numbers on the sound** (`beat` on `DesignSound`, `SoundBeat` in `sound.ts`): how many a
  minute (`bpm`, 40 to 240) and where in the sound's own file the first one falls (`first`, in seconds). Both
  are kept to a hundredth, which leaves the marks on the music ten minutes in. A sound with no `beat` has no
  marks. It's undone, saved, versioned and copied with the rest of the drawing.
- **It only marks time.** Nothing about how the sound is heard reads it: Play and a video are what they were.
- **The browser finds it by listening, as the sound is added** (`findBeat` in `beat.ts`, called by `soundBeat`
  in the editor's `sound.ts`). The file is read out at 8,000 samples a second while it uploads, so a song
  arrives with its beat marked and adding it is still one step to undo. The message says how many a minute.
- **How it's found.** The first three minutes are listened to (`BEAT_LISTEN_MOST`). How suddenly the sound gets
  louder, 200 times a second, is compared with itself a little later to find the gap it keeps coming back at;
  then every gap that goes with that one (half of it, twice it, a third, three times) is tried, and the one
  whose marks have the most of the song's getting louder on them is the beat. A whole number of beats a minute
  is taken where it fits as well, since most music is made at one. The first beat is where the music comes in,
  not in the quiet before it.
- **A sound with no steady beat gets none:** a voice, rain, one long note, a chord that swells, hits that keep
  to no time (`SURE_FROM`, `AGREES_FROM`, `LOUDER_FROM`). No marks is right more often than wrong marks, and a
  person can always type one.
- **It finds a beat from 60 to 200 a minute.** A slower or a faster song is found at twice or half its beat,
  and its marks are on the music either way. Half as many and Twice as many put it right in one press.
- **The Beat part of the Sound section** (`Beat` in `motion-panel.tsx`): Beats a minute, First beat at, Half as
  many, Twice as many, Find it again and Take the beat off. With none marked it's Find the beat, which listens
  to the sound the design has, and Set it myself, which starts from 120 a minute at the sound's start. A sound
  with no beat found says so, and says to type it.
- **Where the beats fall in the design is worked out once, in core** (`soundBeats`): they're the sound's own,
  so moving the sound moves them, cutting its start off leaves them on the music, and a sound that starts again
  starts its beats again. None are marked before the first, so a song's quiet opening has no marks.
- **The timeline marks them** as thin lines over the sound's shape and faintly down every row
  (`TimelineSound.beats`, `beatsShown` in `timeline.ts`). Where the lines sit on the loud moments of the
  shape, the beat is right; where they don't, First beat at moves them.
- **Too close together to tell apart, every second one is marked, then every fourth, and so on** (`BEAT_ROOM`,
  8 pixels), counted from the sound's first beat. Zooming in only ever adds marks between the ones that were
  there.
- **A drag lands on a beat that's near** (`snappedTo`), and the words beside the clock end with "on the beat".
  That's a thing's block or either end of it, the sound's own edges and its fades, the ruler, and a page's
  right edge, which lines up with nothing else. The whole sound dragged doesn't: its beats go with it.
- **Only marks that are drawn are landed on,** and a beat's reach is never more than a quarter of the way to
  the next mark (`BEAT_REACH`), so there's always room between two beats to put something off them. Something
  else that's nearer wins. With the lining-up button off, or Alt held, nothing lands on a beat.
- **The Assistant reads a beat and sets one it's told** (`bpm` and `firstBeat` on `change_sound`, and the same
  two when it reads a design's `sound`). A `bpm` of 0 takes the beat off. It can't hear the sound, so it can't
  find a beat: it's refused a first beat with no beat to place, and told the person can press Find the beat.
- **An editor newer than its API** saves a beat the API drops, for the few minutes between the two going out.
  The marks are gone on the next open, and Find the beat puts them back. Nothing else is lost, so there's no
  word for it on `design.design.get`.

## Video clips

A video clip from the person's own computer on a page: a picture that moves. It's the first of four the owner
asked for on 3 Dec 2026 ("all 4": clips, stock videos and music, mockups, 3D). It plays in Play and in a video of
the design, and everywhere else it's a still picture.

- **A clip is a picture** (`DesignClip` in `clips.ts`, the `from: 'clip'` member of `DesignPicture`). So it's
  moved, sized, turned, cropped, cut to a shape, put in a frame, grouped, locked, layered and given a motion like
  any picture, with no code of its own for any of them. Layers calls it "Video clip".
- **Videos, on the left, adds one** (`VideosPanel` in `rail.tsx`): an MP4, a MOV or a WebM, up to 25 MB (what
  core's files keep) and three minutes (`CLIP_SECONDS_MOST`, as long as a video of a design can be). The kind is
  told from how the file's name ends (`clipKindOf`): a phone's MOV is called three things by browsers.
- **Two files are kept, both core's, on the design's own record:** the clip, and a still of it (its `poster`, a
  JPEG up to 1,920 across, taken a moment into the clip so it isn't a black first frame). `addClipFile` in the
  editor's `clip.ts` reads the clip in the browser, makes the still and uploads both. No table, no bucket.
- **A clip the browser can't play is refused,** saying what to do (some phone videos are HEVC). So is one that's
  too big, too long or the wrong kind, each in its own words.
- **A drawing keeps** the two files' ids, the clip's name, how long it is, its size in its own pixels, and only
  what a person picked: `start`, `end` and `again`. Left out, it plays from its own start to its own end, once.
- **It goes on the page that's showing, or into a frame that's picked,** and a page shorter than the clip is made
  as long as it in the same step, so one Undo takes both back. That's why a page can now show for up to three
  minutes (`PAGE_SECONDS_MOST`, 30 seconds before), and a thing can leave that late (`MOTION_AT_MOST`).
- **In this design** lists the clips the design holds. A click puts one on another page with no second upload.
  A clip whose file is gone isn't offered.
- **A clip starts when its page starts.** What shows at each moment is worked out once, in core (`clipAt`): the
  part from `start` to `end` plays, then it holds its last picture (a twentieth of a second before its end,
  `CLIP_HELD_BEFORE`, where a file always has one) or starts again. The player and a video both ask it.
- **The Clip part of Motion** (`Clip` in `motion-panel.tsx`), with a clip picked: From and To, in seconds of the
  clip itself, and what becomes of it on its page (`clipFate`): it plays for as long as the page shows, the page
  ends first (and a button shows the page for as long as the part), or it runs out first and holds, where Start
  again when it runs out is offered.
- **At rest it's the still.** The page in the editor, a small picture, a PNG, a JPG, a PDF, the worker's files
  and the phone all draw the poster, by the one drawing code: `srcOf` answers `clip-still:<the still's id>`, and
  whoever draws says where that is. The browser's `loadPicture` asks `clip-files.ts`; the worker's
  `picturesFrom` is handed the places by `readToDraw`.
- **Where the files are is said by the API, never kept in a drawing** (`clipFiles` on `design.design.get` and
  `design.version.get`, from `clipFilesOf`): only ready files of the right kind on one of this business's own
  designs. The editor notes them before it draws (`noteClipFiles`). A still is fetched once and drawn from its
  bytes, so its address never runs out and a page with a clip can still be saved as a picture.
- **A clip or a still that isn't there draws as plain gray,** never as an error, and Motion says the clip's file
  was deleted.
- **Play plays it** (`ClipPlayers` in `clip.ts`): one silent `<video>` for each clip thing on the pages being
  played, kept at the moment core says. It's nudged back when it drifts a quarter of a second, and is drawn
  straight onto the page by `posePage`, which is handed each frame (`ClipFrameOf`). Paused or dragged along the
  bar, each is put at its exact moment. A clip that didn't load plays as its still, and a message says so.
- **A video of the design has the clip's own pictures, exactly** (`clipReels` in `video.ts`): mediabunny reads
  each clip's frames at the moments the film asks for, so nothing is dropped or doubled however slow the
  computer is. A clip that can't be read stops the video with a message naming it; a video is never made with a
  frozen clip in it.
- **A clip is silent for now.** Music or a voice is the design's sound.
- **The Assistant reads a clip and says which part plays** (`is: video`, with `clip`, `clipSeconds`, `clipFrom`,
  and `clipTo`, `clipAgain` and `fileGone` when they apply; `clipFrom`, `clipTo` and `clipAgain` on `change`,
  where `clipTo: 0` is back to its own end). `add_clip` with `clipOf` puts a clip the design holds on a page as
  well, whole, and makes a shorter page as long as it, as In this design does; `clipOf` on `add_frame`, or on
  `change` of a frame, puts it in the frame. It moves, sizes, crops, copies and removes one like a picture. A
  new one it adds only from the free library ("Free videos and music"); it can't take one from the person's
  computer, or watch one.
- **An editor newer than its API never offers a clip:** Videos shows only when `design.design.get` says
  `clips: true`. An older API would drop the picture and leave a thing with nothing in it.

## Free videos and music

Stock videos and music from Coverr, searched inside the editor: Videos → Free videos, and Music → Free music,
both on the left. It's the second of the four the owner asked for on 3 Dec 2026, on the library the owner picked
that night ("Coverr, on its free plan first"). A business may use them free, on anything it makes, with no
credit needed on the design.

- **Off until HandsFreeOS has a key.** The worker reads HandsFreeOS's own Coverr key from `ADDON_PLATFORM_KEYS`
  under `design.coverr` (`apiKey`); setting `COVERR_API_KEY` alone fills it. Without it a search answers
  `on: false`, the editor shows neither Free videos nor Free music, and bringing one in is refused
  (`stock_off`). The API refuses to start with the key in its environment.
- **Coverr's word in writing comes before the key.** Its license page (4 Nov 2026) allows a paid app on every
  tier; its older Terms speak of "non-commercial use of the Website". The owner asks Coverr to confirm its API
  may be used in a paid app like ours, and the key goes in after. Don't turn it on for businesses before that.
- **The worker asks Coverr** (`design.videos.search` and `design.music.search`, both actions; the Assistant's
  `design_search_videos` and `design_search_music`): a few words and a page of 24, up to ten pages, and for a
  video a shape (any, wide, tall), one of Coverr's categories, an order (popular, newest, trending) and whether
  videos made with AI are in it (`is_ai_generated:false` when they're left out); for a song a kind of music and
  an instrument (`genres:` and `instruments:`, in Coverr's own words) and an order (popular, newest). Only when
  the person presses Search or changes a choice, never as they type. With nothing to look for it answers the
  ones picked most, which is what Free videos opens on. A video over three minutes and a song over ten are
  dropped: a design couldn't keep them.
- **A category is Coverr's own list** (`/categories/<id>/videos`), which takes no order, so Order waits while
  one is picked. The categories come from `design.videos.categories` (the Assistant's `design_video_categories`),
  kept for a day. Coverr has no list of its kinds of music or instruments, so Free music offers the ones its
  songs listed so far are filed under, the most common first. Coverr can't narrow by length or mood.
- **Coverr's paid videos and songs come to a paid key.** HandsFreeOS moved to Coverr's Pro plan on 3 Dec 2026
  (the owner, after asking whether Plus would find more: only Pro and Ultimate keys are "Production" keys, with
  paid access and 2,000 asks an hour). Nothing asks for paid ones by name: with no `is_premium` filter, Coverr
  answers its paid ones too to a key with paid access, their files without the mark across the picture, and only
  its free ones to any other key. So nothing changes if the key loses paid access, and a paid one is offered like
  the rest. Until 3 Dec the worker asked for free ones only (`is_premium:false`).
- **An answer is kept for an hour** in the worker's memory, and asked for once. Each video or song it found is
  remembered for the hour too, so bringing one in asks Coverr nothing more. A Demo key may ask 50 times an hour
  for everyone together; a Production key, 2,000.
- **Coverr's answers aren't always the shape its docs show.** Its docs show a video's length as a number; its
  own website's data writes it as text (`"15.240000"`), and with the real key every video of a search was
  dropped, so Free videos found nothing for anything, while Free music worked (3 Dec 2026). `stockVideoFrom`
  reads a number written either way, and a name spelled either way (`max_width` or `maxWidth`). When Coverr
  answers a page and not one of them can be read, the worker says so in its log, with the names of the first
  one's values and what kind each is, never a value: its addresses carry our key's token. The stand-in
  library's videos write their length as text too.
- **One brought in is a copy, kept as the design's own** (`design.stock.keep`, an action; the Assistant's
  `design_bring_in_free_media`). Coverr's file addresses stop working within a day, so a design never holds
  one. The worker fetches the file, checks it, and keeps it with core's `file.store` on the design's own
  record, exactly as a clip or a sound from the person's computer is kept. From there on it is a clip ("Video
  clips") or the design's sound ("Sound"), with nothing of its own but one mark: `stock`, Coverr's id for it.
- **A video** is fetched from the address that counts it as chosen at Coverr (`mp4_download`, as its rules ask;
  its plain address and a ping otherwise), 25 MB at most, and told to be an MP4 or a WebM by its own first bytes
  (`mediaKindOf`). ffmpeg reads how long and how big it really is and takes the still of its first picture
  (`readVideo` in `media.ts`), the way the editor does for a person's own clip. Where ffmpeg isn't there (a
  laptop, the browser tests) Coverr's own numbers and its own still stand in.
- **A song** is the copy Coverr plays first, when that's the whole song; otherwise its best copy, a WAV, turned
  into an MP3 (`toMp3`), since core's files keep no WAV. An MP3 or an M4A is kept as it is. The editor then
  listens for its beat before the song lands ("The music's beat"), so adding it is one step to undo.
- **Two at once, for everyone together** (`AT_ONCE`): each file is held whole in the worker's memory for a
  moment, and the worker's machine has 512 MB. A third is told to try again in a few minutes (`stock_busy`).
- **A video can take most of a minute to bring in** (20 to 50 seconds on 3 Dec 2026, with the real key). The
  worker's log says each one brought in, with how long each step took (`ms`: found, fetched, read, kept) and how
  big its file was; one that couldn't be is said with the step it stopped at (the first with no time beside it)
  and its rule, or what broke. Look there first when bringing one in is slow or fails: Fly → handsfreeos-worker
  → Live logs, "design: one from the video library couldn’t be brought in".
- **While one comes in, it says so where the person is looking:** the tile shows a spinner, "Bringing it in" and
  "Can take a minute", and a song's line says "Bringing it in. It can take a minute." in place of what it's like.
  One that couldn't be brought in says why at the top of the list until another is picked or searched for, and
  in a note at the foot of the screen that stays 10 seconds. Until 3 Dec 2026 that note was the only sign, for
  under three seconds, and the owner saw the spinner go with "nothing happened".
- **Whether free videos and music are on is asked as the editor opens** (`askFreeStart`), once for as long as the
  page is open, and this browser remembers the answer, so Videos and Music show their two lists the moment
  they're clicked.
- **Free videos, in Videos** (`FreeVideos` in `stock.tsx`): where it's set up and the person may add files,
  Videos has two lists, Your videos and Free videos. Each tile is a still shown from Coverr's own address, how
  long it is, and a small copy that plays under the pointer. A click brings it in, onto the page that's showing
  or into a frame that's picked, and a shorter page is made as long as it, as with a person's own clip. One at
  a time; a full page is said before anything is copied in.
- **A free video can be watched larger before it's added** (`WatchVideo` in `stock.tsx`): the play button in a
  tile's corner opens a window that plays the same small copy, bigger and without sound, with how long it is,
  its shape and where it's from. Add to page there brings it in as a click on the tile does, and waits while
  another is coming in. Nothing is counted as chosen at Coverr until Add to page. The owner asked to watch one
  before bringing it in (3 Dec 2026).
- **Free videos and Free music can be narrowed** (the owner asked for categories and filters, 3 Dec 2026). Under
  the search box, Free videos has its shapes, then Category (Coverr's, with All categories first) and Order
  (Popular, Newest, Trending; Coverr's own order while a category is picked), and "Leave out videos made with
  AI". Free music has Kind of music and Instrument (Any first, then the ones its songs so far are filed under)
  and Order (Popular, Newest). Each change asks again at once with the words last searched for. When nothing is
  found with a choice made, it says so ("Nothing found with these choices…").
- **Free music, in Music** (`FreeSongs` in `stock.tsx`, shown by `MusicPanel`): where it's set up and the
  person may add files, Music has two lists, Your sound and Free music, the way Videos does. Free music opens
  on the songs picked most, with a search. Each song says its kinds, how it feels and how long it is, and plays
  from Coverr's own address before it's picked. Use brings it in as the design's sound, in place of any it has;
  the others wait until it's here, and then Your sound shows it. Until 3 Dec 2026 this was a window opened by
  Find free music under Motion → Sound.
- **Where it came from is said, with a link,** wherever one is offered ("Free videos come from Coverr.") and on
  one that's picked ("Video from Coverr" under Motion; "Music from Coverr" under Music and Motion), linked with
  `utm_source=handsfreeos&utm_medium=referral`. The Assistant is told to say it when it offers one.
- **A browser asks Coverr only for a still and a sample,** a still with no referrer sent. One that won't load
  leaves a plain tile, or says the song wouldn't play; it can still be brought in.
- **Files are fetched safely** (`createSafeFetch`): https only, public addresses only, each redirect checked, a
  size limit and 45 seconds. An address Coverr answers is still an address from outside.
- **Refusals a person reads:** `stock_off` (409); `stock_busy` (429: Coverr's asks for the hour are used up, or
  two are being brought in); `stock_failed` (502); `stock_gone` and `stock_design_gone` (404); `stock_not_yours`
  (403: the person may not add files to a record); and `stock_too_big`, `stock_too_long` and `stock_unreadable`
  (422), each naming the video or the song.
- **The Assistant brings one in on a Confirm card, then adds it with a step.** `design_bring_in_free_media`
  answers `clip` or `sound`. `add_clip` with `clip`, or `add_sound` with `sound`, puts it in the design exactly
  as answered; `clip` on `add_frame`, or on `change` of a frame, puts it in the frame. The step is refused
  unless every file it names is a ready video, still or sound on one of this business's own designs
  (`designFilesThere`), so a made-up file never reaches a drawing. It reads `freeFrom: Coverr` on a clip or a
  sound that came from there. It can't watch a video or hear a song: titles, kinds and moods are what it goes
  by.
- **Development and the browser tests use a stand-in library** (`stock-stand-ins.ts`): three videos and two
  songs whatever is asked for, each a real two-second file, at addresses that lead nowhere
  (`free-media.invalid`).
- **Nothing is fetched in bulk, and no file is handed on by itself.** One at a time, as a person picks, into a
  design. Coverr's license forbids a library made of its files.

## A design on a customer

⋯ → **Put on a customer** keeps the design as a file on a customer or a company: every page as one PDF, or the
first page as a PNG. The command takes a lead or a record (a job, say) too, which is how the Assistant puts one
there; the box itself searches customers and companies.

- **`design.design.attach`** checks the person could add a file there themselves (`records.write`) and that the
  record is theirs to see, then says what was asked for (`design.file.asked`) with the file's id already made.
- **The worker draws it** (`files.ts`): the event queues one `design.draw` job, of the heavy kind. It reads the
  design as it is then, in the brand kit as it is then, draws it, uploads it and keeps it with core's `file.store`.
  So it's under Files on their page and on their timeline, and core's search reads it like any other file.
- **Safe to run again.** The file's id and its place in Storage are fixed when it's asked for, so a job tried
  again keeps one file.
- **The file doesn't follow the design.** A later change to the design leaves it as it was. Put it there again for
  a new one.
- **A template can't go on a customer** (`design_attach_template`): start a design from it first.
- **A blank is filled for whoever the file goes on,** as they are when the worker draws it, and the box says so
  when the design has one. On a company's file a person's details are left out. See "One for each customer".

## One for each customer

One design, a copy for each of many: thank-you cards with each first name, certificates, postcards with each
address on the back.

- **A blank is written the way the rest of HandsFreeOS writes one:** `{{person.first_name}}`, or
  `{{person.first_name | default:"neighbor"}}` to say what to write for someone with none. There are twelve
  (`DESIGN_BLANKS` in `blanks.ts`): first name, last name, full name, email, phone, street address, city, state,
  ZIP code, company, and a lead's title and a record's name for the Assistant. They're parsed with core's own
  `parseTag` and filled with core's `render`, so there is no second way to write one.
- **Adding one.** Words → **A customer's details** puts a blank on the page as a box of words, or **Name and
  mailing address** puts three lines for a postcard's back. A box's own panel has **Add a customer's detail**, which
  adds one at the end of its words. A person can also just type one. Until the design is made for somebody, it
  shows as typed.
- **Filling** (`fillWords`, `filledDoc`). Only our own blanks are filled; any other braces stay as typed. Someone
  with nothing on file for a blank, and no default written in, gets nothing there: the spaces around it close up,
  a comma left hanging goes, and a line left with no letter or number is taken out, so an address with no street
  has no empty line. A line with nothing missing comes out exactly as typed. A filled drawing is drawn, never
  saved.
- **What fills them** (`readFills` in `ops/fill.ts`), from core's own tables as they are then: a customer's own
  details and their company's name; a company's name; a lead's title, its customer's details and its company's
  name; a record's name. Phone numbers are written the way the business's screens write them.
- **⋯ → Make one for each customer** (`many-dialog.tsx`) says which blanks the design fills, or that it has none
  and where to add them. The person searches customers, narrows by Everyone, Clients or Leads and by a tag, and
  ticks up to 100. **How it comes out** shows each ticked customer's own copy, one at a time, and a note says who
  has nothing on file for which blank before anything is made.
- **What you get:**
  - **One PDF:** a page for each customer (each of a design's pages, for each), to print.
  - **Pictures:** a JPG for each, named for its customer, in one zip file. One customer and one page is just the
    picture.
  - **On each one's page:** a PDF under Files on each customer's page, and on their timeline.
- **The browser draws a download,** like every download here: each customer's copy from the same drawing code, at
  the download's size, up to 200 pages in one go. It reads the customers again just before drawing, so someone
  changed since they were ticked comes out as they are now, and the person is told how many were left out
  because they're gone.
- **The worker draws the files.** `design.design.attach_many` (the Assistant's `design_put_on_each`, on a Confirm
  card) checks what `design.design.attach` checks, for all of them at once and all or none, then says what was
  asked for once for each (`design.file.asked`). Each is the same one `design.draw` job a single file is, which
  fills the design for whoever it goes on (`filledFor` in the worker's `files.ts`). Nothing new is queued or drawn
  a second way. The command takes companies, leads and records too; the box ticks customers.
- **`design.fill.list`** is the editor's read of what each ticked customer fills a blank with. It reads as the
  person, so one who isn't theirs to see doesn't come back. It isn't one of the Assistant's tools.
- **Elsewhere a blank stays as typed:** in a plain Download, in Save to Your pictures, on the phone and in a
  design's small picture. In an email it's handled as "A design as an email" says.

## In Your pictures

The editor's Save to Your pictures draws in the browser and uploads, as the person. Where nobody is at a browser,
the worker draws it.

- **`design.design.keep_picture`** (the Assistant's `design_keep_as_picture`, on a Confirm card) takes a design
  and a page, counted from 1, and with `onProduct` keeps the page shown on a product ("On a product"). It checks the person could add a picture themselves (`design_keep_forbidden`), that
  the design has that page (`design_page_gone`) and that the library has room (`picture_library_full`), then says
  what was asked for (`design.picture.asked`) with the picture's id already made.
- **The worker draws it** in the same `design.draw` job that draws files: the page as it is then, in the brand kit
  as it is then, no bigger than the library keeps. It's made into the copy everyone sees the way an upload is (a
  WebP) and kept with core's `picture.store`.
- **`picture.store` is core's,** for any picture the system made: it takes one already in the business's own
  folder of the `pictures` bucket, at the place named for it, and keeps it ready at once. A job tried again keeps
  one picture. It says what it shows, for people who can't see it: the page's biggest words.
- **It's there in about a minute.** `read_picture_list` shows it once it's ready. The picture doesn't follow the
  design: a later change leaves it as it was.

## A 5-star review as a post

A customer's new public 5-star review with words is drawn on the **Customer review** template (`post-review`) and
handed to AI Social Media Content Creator, which writes a post around it (the owner said yes, 2026-12-04). Core's
`packages/core/src/addons/design/review.ts` works out the design; the worker's half is
`apps/worker/src/addons/design/review.ts`.

- **Heard:** `review.received` (core's), passed to the add-on only for 5 stars left for everyone (`wantsReview`).
  Design Studio first asks Content Creator whether it wants posts from reviews now, and in what sizes
  (`socialcontent.review_posts`, which it shares): off, the main offer not live, no network with posts in its plan,
  or Content Creator not on at all, and nothing is drawn.
- **Drawn** (`design.review.make`, system only): the review is read again, and only a public 5-star one from Google
  or the business's own page, with at least 12 letters of words, is drawn (`design_review_unfit` otherwise). The
  template gets the review's own words (`reviewQuoteShown`: cut at a sentence's end, else a word's with "…", at 220
  letters) and "Maria G., Google review" (`reviewWhoLine`), in the brand kit. Each size asked for is a page of its own
  size ("Pages of different sizes"): Instagram's 1080 × 1440 and the other networks' 1080 × 1350. It's an ordinary
  design in Designs, named "Maria’s 5-star review", that a person changes like any other. Each page's picture id is
  made here and carried on `design.review.made`, after a check that the library has room.
- **Kept and handed over:** `design.review.made` queues the `design.draw` job, which draws each page and keeps it in
  Your pictures (as "In Your pictures" does; one already kept is left alone), then asks Content Creator's
  `socialcontent.content.from_review` with each picture's id and size. A design removed meanwhile is drawn all the
  same: the post was asked for. Content Creator turned off since: the design and pictures stay, for a person to use.

## On a product

A page of a design shown on a thing it could be printed on, to show a customer before anything is printed. It's a
picture to look at: nothing in the design changes, and nothing is ordered.

- **Seven products:** a T-shirt, a mug, a yard sign, a truck door, a tote bag, a framed poster and business cards
  (`MOCKUPS` in `mockups.ts`). Each has a key (`shirt`, `mug`, `yard-sign`, `truck-door`, `tote`, `poster`,
  `cards`), a name, a color of its own until one is picked, and how big a design starts on it.
- **Every product is drawn by our own code,** with a canvas's pen: its shape, its shading, and the room it stands
  in. No photo of a real product is used and nothing is brought in, so there's nothing to license and nothing to
  download.
- **One drawing, two canvases.** `drawMockup(pen, ask, scale, picture)` draws the room and the product in its
  color, then the page on it, then the product's folds and shine over the page. The editor hands it the browser's
  canvas and the worker hands it its own, so a picture the Assistant keeps matches the one a person downloads.
- **Where the page goes** is `mockupPlace`. A yard sign, a framed poster and business cards take the page's own
  shape, within what such a thing is made as (a sign from square to twice as wide as tall, say), and the page
  covers them. On a shirt, a mug, a truck door and a tote bag the page sits whole in the part that's printed, and
  on the mug it's wrapped round the curve in upright strips. A page of another shape is never stretched.
- **The size** is 30 to 100, a percent of the room the page has on the product. A shirt's print hangs from the
  chest: smaller is shorter, never lower.
- **In the editor:** ⋯ → See it on a product. A tile for each product shows the page on it; the one picked is drawn
  big. Under it, the product's color (the brand kit's colors first), How big the design is, and Page on a design
  with more than one. Each product remembers its own color and size while the window is open.
- **The page is drawn once,** the way a file of it is (`drawCanvas` in `editor/stage.ts`), and every product is
  drawn from that picture. Picking another product, a color or a size draws only the product again.
- **Download picture** hands the person a PNG of the scene, 3,200 by 2,400 pixels. **Save to Your pictures** keeps
  one 2,000 by 1,500 in the business's library, for people who can add to it. Both are named for what they show:
  "Spring flyer on a mug.png".
- **The Assistant** asks for one with `design_keep_as_picture`: `onProduct` (a key), `productColor` (hex, or
  white, black or brand) and `designSize`. The command reads the color, tidies the ask (`tidyMockup`) and says it
  in `design.picture.asked` as `mockup`; the worker's `design.draw` job draws the page, then the product
  (`drawOnProduct`), and keeps it with `picture.store`. A color it can't read is refused
  (`design_mockup_color`), and so is a color or a size with no product (`design_mockup_no_product`).
- **It says what it shows,** for people who can't see it: the page's biggest words and what they're on ("Bayou
  Plumbing on a yard sign").

## Files the worker draws

`apps/worker/src/addons/design/draw.ts` draws a design's pages as pictures, or as one PDF, wherever no browser is
drawing.

- **The same drawing code, the same engine.** Core's `nodes.ts` is handed Konva on the worker's own canvas
  (`@napi-rs/canvas`), set up once the way `konva/skia-backend` does it. Nothing is laid out a second way.
- **Fonts come from Google as files,** once for as long as the worker runs. A face Google doesn't have falls back
  to the font's upright one, then its regular weight. Tests hand it fonts from the files the worker ships.
- **Pictures are read from Storage with the worker's own key,** after checking each path is under the business's
  own id. One that can't be read fails the file, so a file is never missing something without saying.
- **Held to 8 million pixels a page** (`workerSizeOf`): a card and a letter page come out as sharp as a download,
  a poster a little less. Drawing is in the worker's own process, one heavy job at a time.

## A design as an email

The owner, 1 Dec 2026: "could the picture be converted to an html template for email so it's not picture only?",
then picked "Turn any design into an email" on a card. Any design, of any size, can become a campaign email whose
words are words, whose buttons are buttons and whose links work.

- **Two ways in.** **Make it an email** on the editor's top bar puts the design in an email campaign that's still
  being written (`make-email-dialog.tsx`): it lists them, asks where each button goes, and says how many parts
  become pictures, then sends `campaign.update_email` (the subject stays; a campaign without one takes the design's
  name). **Use a design** sits in a campaign's email beside Design it (the `campaign.email` slot,
  `campaign-email-slot.tsx`): the design picked fills the blocks editor, and nothing is kept until **Save the email**.
  With no email campaign being written, the dialog says to start one in Campaigns.
- **Core decides, the browser draws** (`emailFromDesign` in `email.ts`, pure and tested; `email/make-email.ts`). The
  editor lays the design out off-screen (`measureDesign` in `stage.ts`), because only the drawing engine knows how
  tall a box of words really is. The page is read top to bottom in rows (things whose heights overlap); a row whose
  things sit apart side by side becomes two or three columns; a row of more is one picture. Then:
  - a box of words becomes words, its size scaled to an email's 600 pixels (never under 14), bold from semi bold up,
    its italic, colour, font and lining up kept (a narrow box goes by where it sits on the page);
  - a filled box with one line of up to 40 characters on it, and nothing else, becomes a filled button in its colour;
    where it goes is asked (guessed from its words: a phone number is `tel:`, an email `mailto:`, else the website);
  - a line, or a box 6 units thin and at least 30% across, becomes a line in its colour;
  - a picture from Your pictures, not turned or rounded, is used as it is, at its own width;
  - a filled box at least half the page across is a band of colour behind the rows it reaches (the page's own colour
    too, when it isn't white); the room a band has above and below its words is kept as spaces in its colour;
  - a frame, filled or empty, is never a band, a button or a picture used as it is: it's part of a picture of the
    page, like a circle;
  - words or a box in 3D ("3D") are never words, a button or a band: they're part of a picture of the page too;
  - anything else (words over a photo, a turned thing, the logo, a circle) becomes a picture of that part of the
    page: drawn at twice its email size, kept in Your pictures with its words as the words read out for it.
    Gaps between rows become spaces, less the 12 pixels blocks leave under them. Past the 40-block limit, spaces go
    first, then the last rows become one picture.
- **Who can.** Anyone who uses Design Studio and manages campaigns (`workflows.manage`). A design with parts that
  become pictures needs someone who may add to Your pictures (core's `canAddPictures`); the dialog says so and who
  to ask. A design where nothing stays words is refused, with why (an email of only pictures often lands in spam).
- **Fonts.** An email asks for a design's Google font, which iPhones and Apple Mail show; Gmail and Outlook show a
  common one of its kind. The dialog says so before anything is made.
- **Blanks.** Words that stay words keep the blanks a campaign fills by itself (`EMAIL_BLANKS`: first name, last
  name, full name, email, phone, city), exactly as typed, and the campaign fills them for each person. Any other
  blank is taken out (`wordsForEmail`), because a campaign skips a step whose email has a blank it doesn't know. A
  part that becomes a picture is the same for everyone, so a blank on it shows its default, or nothing. The dialog
  says so when the design has blanks.

## A design from words

Someone says what a flyer or a post should say, and `design.design.make` (the Assistant's `design_make_design`)
lays it out. Nobody drags anything.

- **What it takes:** a size (a ready one, or the person's own), and for each page a headline and, as wanted, a
  small line above it, a line under it, up to six points, an offer, what to do next, and one of the business's own
  pictures from Your pictures. Up to 12 pages: both sides of a card, or a carousel's slides. `MAKE_LIMITS` holds
  how long each may be.
- **Three looks** (`DESIGN_LOOKS`): a band of the brand color across the top, a clean white page, or bold, the
  whole page in the brand color. Left out, a post is bold and paper gets the band (`lookFor`).
- **It's in the brand.** The logo (or the business's name where there's no logo), the brand color and font, and
  the phone and website along the bottom, unless told to leave them off. Everything in the brand's color or font
  follows the brand kit afterwards, as a ready-made template's does. It's drawn with the templates' own pieces
  (`starters/sketch.ts`).
- **Words are placed by a careful guess.** Only a browser can measure words, so `compose.ts` guesses how tall each
  box comes out and makes everything smaller, together, until the page is guessed to hold it. Nothing is ever
  under 8.5 units.
- **When it won't fit,** things are left out in this order: the points, the line under the headline, the small
  line, the picture, the offer. The answer says so (`leftOut`), and says when the words came out small (`small`),
  so the Assistant tells the person. A page read in the hand (paper up to nine inches across) may be half its
  usual size before it counts as small; anything else, seven tenths.
- **A picture must be ready and the business's own** (`design_picture_gone` says which page's isn't).
- **It waits on a Confirm card** that says where it's kept (Design Studio, under Designs), the size, the look, what
  goes with it and what each page says. A "post" there is a size, so the card names the place: it isn't a post on
  Content Creator's calendar. The new design opens in the editor, to finish by eye.
- **Asked while a design is open in the editor, it's made on that one** (the owner's ask, 3 Dec 2026), not on a new
  one. The made pages take the place of its pages, in its own size and with its own name, and any size asked for is
  left aside. What was on it is kept in Earlier versions first (a blank one isn't worth keeping), so the card's title
  is "Make it on <name>?" and it warns when something is there now (`replaced`). It's told as
  `design.design.changed`, not `made`, and the open editor shows it at once, as it does any change the Assistant
  makes. `design.design.made` is the event.
- **The open design is filled in by the worker, not left to the model** (the owner's ask again, 4 Dec 2026: asked on
  a blank design, it had made a new one in another size). `ai.fromScreen` on `design_make_design`,
  `design_use_ready_made` and `design_use_template` gives the call the screen's design id whenever the model left
  `designId` out (`withScreenId` in `addons/ai.ts`). Only `newDesign: true` makes a new design while one is open,
  which the model sets when the person asks for a new or separate design, or another size; a `designId` given with it
  is left aside. `design_start_design` is told not to start another blank one there.
- **A template asked for on the open design goes on it too.** `design.starter.use` and `design.template.use` take
  the open `designId` (`templateOnOpen`): the template's pages are laid out again for the open design's size the way
  Change size does it (`withPagesSized`), the design keeps its name, what was on it is kept in Earlier versions, and
  the card says "Put it on <name>?", where, the size, and the same warning. Told as `design.design.changed`, not
  `starter.used` or `template.used`, which stay the events of a new design from a template.

## The Assistant changes a design

`design.design.change` (the Assistant's `design_change_design`) changes a drawing a step at a time, in place of
dragging things about the page.

- **It reads first.** `design_get_design` lists what's on every page, front first: each thing's id, what it is,
  its words or its shape, and where it is and how big, in the page's own units, with the page's size. A long
  design is cut to fit, saying how much was left off (`outlineToRead`).
- **A step does one thing** (`DESIGN_STEP_KINDS`): add words, a shape (a box, a circle, a line or a drawn one by its key: see "Shapes"), a picture from Your pictures, the logo, an
  icon (by what it shows: "phone"), a QR code for a link, a free photo exactly as `design_search_photos`
  answered it, a frame (`add_frame`, in any shape but a line, empty or with a picture said), a photo grid
  (`add_grid`, by its layout's key, with up to nine pictures said in reading order), a chart (`add_chart`, by
  its kind, with its names and numbers) or a table (`add_table`, with its words, in a ready-made look); change a thing (its words, font, size, bold, italic, underline, lining up, spacing, color, fill,
  outline, corners, place, size, turn, how see-through, lock, which ways it's held (left to right, up and down,
  its angle, its shape), what it's in front of, where it lines up on the page; an effect on words; 3D for words and for a shape ("3D"); a picture's crop, to a square, tall, wide or story shape around its middle, and its
  cut, a box, an oval or a drawn shape; a frame's picture, put in, swapped or taken out (`takeOut`); a chart's kind, names and numbers, colors and
  what shows; a table's words, its look, where each column's words sit and their size; which icon; a
  QR code's link); group things or take their group apart; copy or remove a
  thing; add, copy, recolor, move or remove a page; change how the design's sound is played (`change_sound`)
  or take it off (`remove_sound`: see "Sound"). A color or a font said as `brand` follows the brand kit.
- **Up to 40 steps in one change** (`DESIGN_STEPS_MOST`), done in order, **all or none.** A step that can't be done
  refuses the whole change with which step and why (`design_step_refused`): "Step 3: there's no thing with that id
  on this design…". A change that would leave something too far off the page is refused too
  (`design_change_wont_keep`).
- **It waits on a Confirm card** that lists what each step does, in words (`said`).
- **What was there is kept first,** as an earlier version ("As it was left"), every time. So Earlier versions can
  always bring it back.
- **A frame is read as one** (`is: 'frame'`, with `empty: true`, or a picture with `inFrame: true`), with what
  it's cut to, so the Assistant knows where a picture can go. A picture said for a frame goes in it, where the
  frame is and as big; a width and a height said with it change the frame, never the picture's shape. A frame's
  crop is only `whole`: the part that shows is chosen by eye, in the editor. An empty frame has no color or
  outline to change, and the refusal says to put a picture in it or add a shape.
- **A grid's pictures are `pictureIds`** (Your pictures) **then `photos`** (free ones), up to as many as it has
  frames; more is refused, saying how many it holds. A grid past the page's 200 things is refused whole.
- **A chart's numbers are the person's own.** `add_chart` without `data` is refused, saying to ask for the
  names and numbers; the step's description tells the model never to make them up. A one-number kind takes one
  number and may say what it's out of (`of`; 0 takes it off again, back to a percent); a list takes up to 12
  and refuses `of`. Dots take a whole number up to 100.
- **A chart is read as one** (`is: 'chart'`): its kind, its names and numbers, what it's out of, its colors,
  what it hides and what's written before and after. So the Assistant can change one number and send the rest
  back as they were: `data` is always the whole list.
- **Only a chart takes a chart's parts.** Names, numbers, Before, After, ink or word size said for anything
  else is refused, saying what the thing is.
- **A table's words are the person's own.** `add_table` without `cells` is refused, saying to use the person's
  own prices, hours and dates. `cells` is always the whole table, row by row; a row shorter or longer than the
  first is refused, saying which row and to use "" for an empty cell.
- **A table's look is a ready-made one, or its parts** (`table`, by its key; `header`, `side`, `stripes`,
  `lines`, `aligns`). Said together, the parts win over the look's own. `aligns` names fewer columns than it
  has, or as many; more is refused.
- **A table's `size` is its words' size,** and it's made as tall as they need by a guess at how wide words come
  out (`tableHeightAfter`). A height said shorter than that isn't taken, without a refusal. Bold, italic,
  underline, spacing or a single lining-up said for a table is refused: its heading and its side are what's
  bold, and `aligns` lines up its columns.
- **A table is read as one** (`is: 'table'`): its words, its look, where its columns' words sit, its colors and
  its words' size. Only a table takes a table's parts; `ink` is a chart's and a table's.
- **It places by numbers, never by eye.** The Assistant can't see the page. Its descriptions say so, and the
  editor is where a person looks and nudges.
- **The editor shows it at once.** See "The Assistant beside the editor" under "The editor".

## AI words

A box of words written, or written again, for the person, a few ways to pick from.

- **In the editor:** a box of words starts its right-hand panel with AI words. Type what the words should say and
  press Write, or press Shorter, Longer, Friendlier, Punchier or Fix spelling for the words already there. Up to
  three ways come back. Pressing one puts it in the box as one change, so Undo brings the old words back. Nothing
  changes until one is pressed.
- **The worker asks the model** (`design.words.write`, an action; the Assistant's `design_write_words`). It's told
  the business's name and line of work, what kind of box it is (a heading, a subheading or body words, by its size
  on the page: `wordsKindOf`), the words in it, up to 12 of the page's other words, and what to do.
- **What a person typed is quoted,** so the model reads it as words and never as orders.
- **What's offered** (`wordsOptions`): each way tidied, none twice, three at most. A rewrite that came back as the
  words already there isn't offered. Fix spelling is one way, and words with nothing wrong come back as they are:
  the editor then says there's nothing to fix.
- **It never makes things up.** The model is told not to invent a price, a discount, a date, a phone number, a web
  address, a license, a guarantee, an award or a number of years, and to keep every fact that's there.
- **It counts as the add-on's use of the AI,** inside the business's daily limit and out of its balance. The
  refusals say what to do: `design_words_ask_needed`, `design_words_needed`, `budget_reached`, `wallet_empty`,
  `ai_not_configured`, `ai_busy`, `ai_failed`.
- **Nothing is saved by asking.** The editor saves the one picked, as the person's own change. The Assistant puts
  one on a design with `design_change_design`.

## AI pictures

A picture made from a few words, and a picture with its background taken away. Both land in Your pictures.

- **In the editor:** Pictures → Make a picture asks what it should show and in which shape (Square, Wide or Tall),
  and its button says the price. A picture from Your pictures that's picked has Remove background in the right-hand
  panel, with its price too. Both show only to people who can add to Your pictures, and only where the worker says
  it's set up (`design.pictures.can`, an action, asked once).
- **Asking writes an ask down** (`design.picture.make`, `design.picture.cut_out`) in `addon_design.picture_asks`
  and says so (`design.aipicture.asked`). Nothing is made inside the request. The ask's id is the id the picture
  will have in Your pictures.
- **The worker makes it in a job of its own** (`design.aipicture`), keeps it with core's `picture.store`, and says
  how it ended (`design.picture.finish`, the system's alone): `ready`, or `failed` with why, in words for the
  person.
- **The editor looks every three seconds** while one waits (`design.picture.asks`), and the person keeps working.
  A made picture goes on the page that's showing. A cut-out takes the place of the picture it was cut from, as one
  change that Undo takes back. When the page is full, words are being typed on it, or the picture is gone from the
  page, the new one is in Your pictures and the editor says so.
- **Make a picture is OpenAI's image model,** the one Content Creator uses (the worker's `pictures.ts`): 1024 ×
  1024, 1536 × 1024 or 1024 × 1536. It's asked for a picture with no words, letters, logos or watermarks, since a
  design's words are typed on top and image models still garble them.
- **Remove background is a cut-out model, never an image model** (the owner's pick, 2 Dec 2026): fal.ai's hosted
  Bria RMBG 2.0 (`cutouts.ts`). An image model would draw the whole picture again and change faces, logos and
  small details. Only the answer's see-through layer is used, laid over the picture as it was, so every pixel that
  stays is the real photo's.
- **Nothing is kept at fal.** One request carries the picture (`sync_mode`, with `X-Fal-Store-IO: 0`). An answer
  that comes back as a file is fetched from fal's own file host and nowhere else.
- **Only a picture from Your pictures** can have its background removed. A free photo stays at Unsplash, and the
  logo is the brand kit's.
- **A picture made costs the business 9¢ and a background removed 3¢,** the prices of `ai.image` and `ai.cutout`
  (`AI_PICTURE_RATES`), charged once the picture is kept and by the ask's id, so a job tried again lands on the same
  line. One that fails is never charged. A made picture costs HandsFreeOS about 6¢ and a cut-out $0.018, and both
  are priced at the card's usual 1.5×.
- **Off until HandsFreeOS has the keys.** Make a picture needs `OPENAI_API_KEY`. Remove background needs `FAL_KEY`,
  read as `ADDON_PLATFORM_KEYS`' `design.fal` (`key`). Both live in the worker alone, and the API refuses to start
  with either. Without a key, the editor doesn't offer that button.
- **Three may wait at once** in a business, and a full library takes no more. An ask nobody took up is let go
  after 15 minutes, so it holds nothing back.
- **A busy service is tried three times,** then the ask fails and says so. A reason trying again won't change (the
  AI turned it down, nothing to cut away, the balance has run out) fails it at once.
- **Safe to run again.** A job tried again after its picture was uploaded keeps that one: nothing is made twice.
- **Refusals a person reads:** `design_picture_forbidden`, `design_pictures_waiting`, `design_picture_gone` and
  `picture_library_full` when asking; and on an ask that failed, why, in words (`AI_PICTURE_REFUSALS`).
- **Development and the browser tests use stand-ins:** a plain two-color picture, and an oval kept from the
  picture's middle.

## Change size

A design laid out for a page of another size: ⋯ → Change size, or Change size under Size in the panel with
nothing picked. The size is picked the way a new design's is, then what gets it (`design.design.resize`; the
Assistant's `design_resize_design`).

- **The design itself, every page.** This is what it starts on from the ⋯ menu. It's one change in the editor, so
  Undo takes it back and Redo makes it again, and it saves like any other change.
- **Only the page that's showing,** offered when there's more than one page, and what it starts on from the
  panel. The other pages stay as they are ("Pages of different sizes").
- **A copy.** The design it was made from stays as it is, and a template's copy is a template. It's named for its
  size: "Spring flyer (Square post)". What isn't saved yet is saved first, and the copy opens in the editor.
- **Nothing is rearranged, so nothing comes out broken** (`resize.ts`, pure). Every page is made bigger or smaller,
  all together, until it fits the new page, and set in its middle. Words keep their lines, and everything keeps
  its place beside everything else.
- **Whatever reached an edge still does.** A background, a band of color or a photo to the edge is stretched to
  the same edge of the new page, as far past it as it ran. A picture stretched that way shows a little less of
  itself rather than being squashed.
- **Words, icons, QR codes, turned things and pictures cut to a circle or a drawn shape are never stretched.** A
  line never gets thicker.
- **A box frame that reached an edge still does,** and its picture fits itself to the frame's new shape as it's
  drawn. Nothing is cropped for it.
- **A very different shape leaves room** (a story made into a wide post). The box says so before anything
  changes, and so does the Assistant's card (`resizeLeavesRoom`: the design fills under two thirds of the page).
- **No AI, and nothing charged.**
- **The size it already is is refused** (`design_size_same`), in words for what was asked: the design, the page,
  or the copy. The design itself can take another name for the same measurements (a Flyer made a Newsletter); a
  copy can't, since it would be the design again.
- **The Assistant does all three with one tool.** Left as it is, `design_resize_design` makes a copy. With
  `copy: false` the design itself changes, every page or only `page` (counted from 1), on a card that says what
  it is, what it will be and which pages. What it was is kept as an earlier version first, since the editor's
  Undo doesn't reach a change made outside it. An open editor is told, and shows the new size without a reload.
  A copy of one page is refused (`design_copy_whole_only`), and so is a page that isn't there
  (`design_size_page_gone`).

## Pages of different sizes

One design can hold a square post, a story and a flyer: each page may say a size of its own.

- **A page's size is in the drawing:** `size` on the page, as `{ sizeKey, unit, width, height }` (`PageOwnSize` in
  `doc.ts`). A ready size's key must be that size, and a size of the person's own keeps the same limits as a new
  design's. A page that says none is the design's size, which is how every drawing kept before part 12 reads.
- **The design's own size is its first page's.** The design's row (`size_key`, `unit`, `width`, `height`) always
  says the first page's size, however that page came to be first: its size changed, a page was moved in front of
  it, the first page was removed, or an earlier version came back. `sizedToKeep` (`ops/common.ts`) does it for
  every command that writes a drawing.
- **Earlier versions remember without being asked.** A version kept before part 12 says no sizes, so it means
  "the design's size". When the design's size is about to change, `sizedToKeep` first writes the old size onto
  every page of the kept versions that says none. A version read afterwards still says what it was drawn for.
- **The editor says every page's size.** It writes the design's size onto each page as it opens, on the
  Assistant's catch-up and on a version brought back (`withSizesSaid`), so a change of size is a plain change to
  the drawing and Undo covers it. The page that's showing decides the paper, the rulers' units and the fit to the
  screen.
- **An editor newer than its API offers only a copy.** A push to `main` reaches the browser minutes before it
  reaches the API, and an API from before part 12 would drop a page's size from a save without a word.
  `design.design.get` says `pageSizes: true` when it keeps them, and Change size offers the design itself and one
  page only then.
- **The panel says the size** with nothing picked: "Story · 1080 × 1920", and "This design has pages of 2 sizes."
  when they differ.
- **Everything that draws a page asks for that page's size** (`pageSizeOn`, `sizeOnPage` in `sizes.ts`): the
  editor, the strip, a small picture, Download, Make one for each customer, Earlier versions, a file the worker
  draws, the phone's picture, the brand kit's catch-up (a new logo is placed on its own page), and the Assistant's
  steps, which place by numbers on the page they're on.
- **The Assistant is told.** `design_get_design` says a page's `size`, `width` and `height` when the page says a
  size of its own.
- **A copy in another size is one size all through.** Each page is laid out from its own size, and none of the
  copy's pages says a size of its own.
- **Make it an email reads the page that's showing, at its size.** Use a design, from a campaign's own email,
  reads the first page. The phone frames each page in its own shape.

## On the phone

The phone app shows a design, shares it and changes its words. Starting one, moving things about, pictures, pages,
templates and downloads stay in the editor on a computer, and the phone's screens say so. It's the add-on's one row
in More (`ui.phone`: Designs, and one design at `a/design/<id>`). A link to a design opens the phone's screen; a
link to Templates opens the web.

- **It needs signal.** The phone keeps none of it: nothing is added to what syncs (`sync-config.yaml` is
  untouched), and each screen asks HandsFreeOS. With no signal a screen says it needs signal, with Try again.
- **Designs** lists the business's designs, the last changed first, 24 at a time (`design.design.list`), each with
  its small picture (`design.design.previews`), its size and when it changed. Search narrows them by name. A
  design with no small picture yet says "Open it to see it". The business's own templates aren't listed.
- **A phone can't draw a design.** The drawing engine runs in a browser and in the worker. So the worker draws a
  page as a picture when a phone asks: `design.page.draw`, a worker action for anyone with `design.use`
  (`POST /v1/addons/design/actions/design.page.draw`). It answers with the picture itself.
  - **To look at:** a JPG, its longer side 1,440 pixels at most.
  - **To share:** a PNG of up to 4 million pixels (a letter page at about 200 dots an inch). One over 2.5 MB, a
    page full of photos say, goes as a JPG instead.
  - **Drawn, sent and forgotten.** Nothing is put in Storage, so there's nothing to clean up when a design is
    removed or the add-on's data is deleted.
  - **One at a time.** Asks wait their turn in the worker. With four already there, the one being drawn among
    them, the next is told to try again in a moment (`design_draw_busy`). A page that can't be drawn says so
    (`design_draw_failed`).
  - **As the design is now,** in the brand kit as it is now. A page removed since the phone last looked answers
    with the last page there is.
- **Share** asks for the page on screen as the sharper picture, puts it in the phone's cache under the design's
  name ("Spring flyer.png", "Proof card 2.png") and hands it to the phone's share sheet: a text, an email,
  Photos, Files or a printer. The app asks for no access to the person's photos.
- **Words** lists the page's boxes of words in the order they're read: top to bottom, and left to right among
  boxes that start on the same line (`wordsBoxes`). Each says whether it's a heading, a subheading or body words.
  Empty boxes are left out.
  - **Changing them is a change in steps** (`design.design.change`), a step for each box whose words changed.
    Only the words change: nothing moves, and what the design was is kept as an earlier version first.
  - **Undo, on the note that follows,** sends the old words back the same way.
  - **Words typed on one page stay typed** while another is looked at. Save words saves them all.
  - **A locked box is shown and can't be changed.** It's unlocked in the editor.
  - **An empty box isn't saved.** A box is taken off the page in the editor, not by clearing its words.
  - **Longer words take more room.** The box grows down the page as it does in the editor, so the screen asks the
    person to look at the picture after saving.
- **It keeps the small picture up to date.** A first page drawn to look at, for a design whose small picture is
  missing or behind, is kept as that small picture too. So a design reworded on the phone shows its new words on
  Designs, on the phone and the web alike.
- **It comes as an update to the app,** with no new build from the stores: nothing native is new.

## The Assistant

- **Runs on its own:** listing designs and templates, listing the ready-made templates (their keys, names, kinds
  and sizes, not the drawings), reading one design (its size, its pages, and everything on each page by id),
  listing its earlier versions, writing a box's words a few ways (`design_write_words`), looking for free
  photos (`design_search_photos`), free videos (`design_search_videos`) and free music
  (`design_search_music`), which change nothing, asking what AI pictures are set up
  (`design_can_make_pictures`), and reading how the ones asked for came out (`design_read_ai_pictures`).
- **Waits on a Confirm card:** starting a blank design, starting from a ready-made template or one of the
  business's own, making a whole design from words, changing one in steps (words in a ready-made look, every
  word effect, curved and wavy words, 3D shapes and words and every graphic among them), renaming, copying, saving as a
  template, bringing an earlier version back, putting a design on a customer as a PDF or a PNG, putting one on
  each of up to 100 customers, companies, leads or records with their own details filled in
  (`design_put_on_each`), keeping one in Your pictures (as it is, or shown on a product), changing a design's size or making a copy in another size, removing one,
  bringing a free video or song into a design as its own copy (`design_bring_in_free_media`), and the two
  that spend money: making a picture with AI and removing a picture's background, each on a card that says the
  cost.
- **It writes a blank as words.** A step's text may hold `{{person.first_name}}`; the change and put-on-each
  tools name every blank. `design_put_on_each` answers with the blanks the design has, so with none it can say
  every copy is the same, and with who had nothing on file for a blank, so it can say whose copy leaves it out.
- **A picture takes a minute, so the Assistant asks and then reads.** It's told to read the ask until it's ready,
  then put the picture on a design with a step. It never sees the picture.
- **Never:** saving a drawing, the small picture, one earlier version's drawing, the editor's copy of the
  brand kit, and the editor's read of what each customer fills a blank with (`notForTheAssistant` in `server.ts`,
  with why). The worker's word on a finished picture
  (`design.picture.finish`) is the system's alone.
- **Still only in the browser:** Make it an email and Use a design (the checklist's gap `design-3`). The worker
  could measure and draw one now, but drawing is a queued job, and a job has no way yet to tell the person how it
  ended ("nothing on this design can stay as words", say). See "Not yet".
- **It can't download to the person's computer.** Putting the PDF or PNG on a customer's page is its way to hand
  a file over.
- **It can't see a product's picture.** It asks for one by the product's key and says it shows roughly how the
  design would look; See it on a product in the editor shows it.
- **It can't add a sound or a clip from the person's computer.** The file is picked there. A free song or
  video it brings in, then adds with `add_sound` or `add_clip` ("Free videos and music"). It reads a design's
  sound, changes how it's played and takes it off, in steps on the same card.
- **`design.brand.follow` is the add-on's own work,** run by the worker as the system. No person and no Assistant
  runs it.
- **The phone's page picture isn't one of its tools.** `design.page.draw` answers with a picture, which the
  Assistant can neither see nor pass on (`apps/worker/test/assistant-addon-actions.test.ts` lists it, with why).
  It hands a design over as a picture with `design_keep_as_picture`, or as a file on a customer. Changing words
  from the phone is `design.design.change`, which it already does as `design_change_design`.

## Rules worth knowing before changing anything

- **Hidden until the owner says.** The catalogue status stays `development`. Going to `available` is the owner's
  call, planned for after part 3. Nothing on the website or the Add-ons page names it before then.
- **Free, and never added by default.** `billing: { model: 'free' }`, and no code installs it for a business.
- **Nothing of Canva's.** No name close to it, no "Magic" feature names, no templates, pictures or screens traced
  from it, and no bringing in its files. Names stay plain: Save as a template, Download, Save to Your pictures.
- **Ready-made templates are drawn by us, as code, from scratch.** Never traced, exported, adapted or brought in
  from anywhere. Their words are written here too. No stock photos.
- **A template's key is kept on events and said to the Assistant.** Never rename or reuse one; a test holds the
  list. The same goes for a kind (`flyer`, `newsletter`, `social`, `card`, `postcard`, `sign`).
- **A word effect's key is kept in drawings, and a look's is said to the Assistant.** Add to the end of
  `TEXT_EFFECTS` or `WORD_LOOK_KEYS`; never rename or reuse one. A test holds each list.
- **Never draw an effect a second way.** A tile, a file and the page all come from `effectAttrs` and `drawWords`
  in `nodes.ts`. A CSS shadow that looks about right would drift from what's downloaded.
- **A template uses the brand's colors by role, never by value.** Draw with `BRAND`, `SOFT`, `DEEP`, `BRAND_TEXT`,
  `ON_BRAND` and `ON_DEEP` from `sketch.ts`. A hex typed in for a brand color would stay behind when the kit
  changes, and the test above fails.
- **The catch-up never counts as a change.** `design.brand.follow` doesn't move the revision, the Changed time
  (`changed_at`) or the person, keeps no version and writes no event. Moving the revision would make an open
  editor's next save a conflict. The table's own `updated_at` still moves on every write; no screen reads it.
- **The templates stay off every signed-in page's weight.** The manifest imports only `manifest.ts` and
  `pages.ts`, and `schemas.ts` only the templates' kinds (`starters/def.ts`). The drawings reach the browser as
  data from `design.starter.list`, never as code.
- **The server never trusts a drawing.** Every save is parsed by `DesignDoc` and checked by `checkDoc`: its size,
  its count, and every picture's path.
- **Unsplash's rules are the price of free photos.** Show a photo from its own address, never a copy. Tell it when
  one is chosen. Say who took it, with the links. Search only when asked, and keep answers. Keep "Unsplash" out of
  any name of ours. Its key lives in the worker alone. `photos.ts` in core has them all.
- **Pexels and Pixabay belong to Canva.** Don't build on them.
- **A background is removed by a cut-out model, never by an image model** (the owner, 2 Dec 2026). The real photo's
  pixels stay as they were. Don't swap it for one that draws the picture again.
- **A removed background costs 3¢, and a picture made 9¢** (the owner, 2 Dec 2026). The cut-out has its own line
  on the card, `ai.cutout`, at the usual 1.5× of what the cut-out service charges. Don't fold it back into
  `ai.image`.
- **Provider keys stay in the worker.** `OPENAI_API_KEY`, `UNSPLASH_ACCESS_KEY` and `FAL_KEY` are refused by the
  API at start.
- **Whoever asks for an AI picture must be able to add a picture to Your pictures themselves,** since that's where
  the worker keeps it. The commands check `canAddPictures` before they ask.
- **An AI picture is charged once, when it's kept,** never when it's asked for and never for one that failed.
- **Change size never rearranges.** It scales everything together and stretches only what reached an
  edge. Moving things by guesswork made broken designs in every tool that tried it.
- **The design's row says its first page's size.** Anything that writes a drawing goes through `sizedToKeep`,
  which also tells the kept versions the old size before it changes. Write `doc` without it and a design's card,
  its small picture and its earlier versions can come out the wrong size.
- **Never draw a page at the design's size.** Ask for the page's own (`pageSizeOn`, `sizeOnPage`). A page that
  says no size is the design's, and that's the only time the design's size is a page's.
- **A QR code's link is never rewritten.** No redirect through HandsFreeOS, so a printed code works for as long as
  its link does.
- **The icons file is written by its script.** Add an icon in `scripts/design-icons.mjs` and run it.
- **A size's key, a layer's `kind`, an icon's key, an effect's `kind` and the drawing's `v` are kept in saved data,** in designs and in their earlier
  versions alike. Never rename or reuse one. When the drawing changes shape, add a `dataMigrations` step and bump `dataVersion`; those run only on
  install, so a change to live drawings must also bring an old one up when it's read.
- **One copy of the drawing code.** Sizes, the drawing's shape, layout, what a new thing starts as, how a thing is
  made into a shape (`nodes.ts`) and how a PDF is laid out (`pdf.ts`) live in core and are pure. The editor, a
  download, a small picture and a file the worker draws all use them. A file is never drawn a second way.
- **The engine is handed in, never imported by core.** Konva is imported by `editor/stage.ts` in the web app and
  `draw.ts` in the worker, and nowhere else; pdf-lib by the Download box and `draw.ts`. Core and the API never load
  either. The editor stays behind `next/dynamic` with `ssr: false`.
- **A file is drawn from fonts and pictures that are really there.** A picture that can't be read fails the file
  rather than leaving a hole in it.
- **A version is kept once a sitting, never on every save,** and only the newest 30. Bringing one back keeps what
  was there first, and so does every change the Assistant makes.
- **The Assistant changes a drawing only through steps,** never by saving a whole one. A change is all or none,
  waits on a Confirm card that says each step in words, and keeps what was there first.
- **A step's `do`, a look's name and an AI words `how` are said to the Assistant and kept on events.** Never rename
  or reuse one.
- **What a person types for AI words is quoted to the model,** and the model is told never to invent a price, a
  date, a number or a promise. Asking saves nothing: the person picks.
- **Drawing is a queued job, one at a time.** Nothing draws a design inside a request or the Assistant's turn: a
  command says what was asked for, and the `design.draw` job draws it.
- **One thing draws while someone waits: a page for a phone** (`design.page.draw`). It's held small (1,440 pixels
  to look at, 4 million to share), drawn one at a time with no more than four in line, and it keeps nothing.
  Don't add a second, and don't make this one bigger: the worker has one shared CPU and 512 MB, and answers calls
  and texts from the same process.
- **The phone never draws a design a second way.** It shows the worker's picture. No layout code of its own.
- **The phone changes words and nothing else.** Anything that moves a thing belongs to the editor, where the
  person sees the page while they do it.
- **Whoever keeps a design in Your pictures must be able to add a picture there themselves.** The worker keeps it,
  so the command checks `canAddPictures` before it asks.
- **Whoever puts a design on a record must be able to add a file there themselves.** The worker keeps the file,
  so the command checks `records.write` and that the record is theirs to see before it asks.
- **Screens branch on a refusal's `rule`,** never its words: `design_changed_elsewhere`, `design_too_big`,
  `design_picture_not_yours`, `design_size_needed`, `design_size_out_of_range`, `design_not_template`,
  `design_already_template`, `design_remove_forbidden`, `design_starter_gone`, `design_version_gone`,
  `design_attach_forbidden`, `design_attach_gone`, `design_attach_template`, `design_picture_gone`,
  `design_step_refused`, `design_change_wont_keep`, `design_keep_forbidden`, `design_page_gone`,
  `design_words_ask_needed`, `design_words_needed`, `photos_busy`, `photos_failed`, `design_size_same`,
  `design_picture_forbidden`, `design_pictures_waiting`, `design_draw_busy`, `design_draw_failed`.
- **Removing is for people who may archive records,** and the Assistant asks first. Nothing deletes a design for
  good.
- **Saves stay quiet.** Don't emit an event on every save, and don't make the editor save more often than every 5
  seconds.
- **The bigger brand kit is core's, never the add-on's.** More colors, the heading font and more logos live in
  `settings.look` and are written only by the look commands. Design Studio reads them; it keeps no copy.
- **Only the main color and the main logo are followed.** The more colors and more logos are offered and kept as
  picked. Making them follow would change designs when someone only tidied their kit.
- **`fontFrom` is `brand` or `heading`, kept in saved drawings.** Never rename one. A drawing saved before part 8
  has `brand` on its headings, which keep following the kit's font until someone sets them to the heading font.
- **The main logo is never a light one.** It stands on white. A white logo lives among the more logos.
- **`lockX`, `lockY`, `lockTurn` and `lockRatio` are kept in saved drawings.** Never rename or reuse one. They're
  left out when off, so a drawing saved before part 10 reads as it did and `v` stays 1.
- **A hold stops moving, never changing.** `lockX` and `lockY` are checked wherever a thing is moved by hand: the
  drag, the arrow keys, Line up and snapping (`heldMove`, and `stage.ts`). A new way to move a thing by hand checks
  them too. A typed number, a resize and the Assistant's steps still go through.
- **A group has no size, place or angle of its own in the drawing.** What the panel says of several things is read
  off the things (`boxOfAll`, the bottom one's angle), and what's typed changes each of them (`scaledAbout`,
  `turnedAbout`). Saved drawings and the Assistant's steps know only things, so nothing new is kept for a group.
- **Sizes are shown and typed through `sizes.ts`** (`shownLength`, `lengthTyped`, `sizeShown`), so the panel and
  the label on the page say the same number for the same thing.
- **A drawn shape's key is kept in saved drawings and said to the Assistant.** Never rename or reuse one; a test
  holds the list. A new one goes at the end of `DRAWN_SHAPE_KEYS`. Changing an outline changes every saved design
  that has that shape, so fix one only when it's wrong.
- **A shape is drawn from `shapes.ts` and nowhere else.** The page, the tile, a download and the worker's file all
  read that one outline. Don't draw a shape with an engine shape of its own (a star node, a path node): the worker
  would need it too, and the two would drift.
- **A bent box of words is read by its frame, never by the engine's own width.** Bent, the engine's width is where
  a line wraps, not how wide the box is. Read and set a box of words' size on the page with `wordsWide`,
  `wordsTallOf`, `setWordsWide` and `nodeBox`. Work a bend out in `curve.ts` and nowhere else.
- **Bent words are the engine's own letters, moved.** Don't lay a line out a second time, and don't draw bent words
  with an engine shape of its own (a text-on-a-path node): the worker would need it too, and the two would drift.
- **`curve`, `wave` and `waves` are kept in saved drawings and said to the Assistant.** Never rename or reuse one,
  and never change what a number means: every saved design with bent words would bend another way.
- **A graphic's key is kept in saved drawings and said to the Assistant.** Never rename, reuse or remove one; a
  test holds the list. A new one goes at the end of its kind in `DESIGN_GRAPHICS`. Changing a graphic's parts
  changes every saved design that has it, so fix one only when it's wrong.
- **A graphic is drawn from `graphics.ts` and nowhere else,** by sums of our own. Don't bring one in from a
  library, a file or another product, and don't draw one with an engine shape of its own (a path node, an SVG
  picture): the worker would need it too, and the two would drift.
- **What a graphic's second and third colors start as is in the list (`more`), never in the drawing.** A drawing
  keeps `color2` or `color3` only when a person picked one, so a graphic's own colors can be put right for every
  design at once.
- **A frame is a mark on a shape or a picture** (`forPicture`, `inFrame`), never a kind of thing of its own, and
  a photo grid is a group of frames. Don't add a `frame` or a `grid` kind, and don't keep a grid's layout in the
  drawing: every tool that reads shapes, pictures and groups already works on them.
- **Filling and emptying a frame go through `frameFilled` and `frameEmptied`,** which keep its id, box, turn and
  group. Swap the thing in with `withLayerReplaced`; don't remove one and add another, or a grid loses its frame's
  place in the pile and Undo takes two steps.
- **What a frame shows is worked out as it's drawn** (`frameShows`), never kept. A frame's `crop` is the part a
  person chose, of the whole picture; the frame's own shape is fitted inside that each time. Don't write a
  frame's fitted crop back into the drawing: resizing the frame would then lose the rest of the picture.
- **An empty frame's picture mark is the editor's alone** (`marks`). The worker and a download never pass it.
- **A grid's key is said to the Assistant.** Never rename or reuse one; a test holds the list. A new one goes at
  the end of `PHOTO_GRID_KEYS`. A grid's cells are in reading order: the first picture goes in the first.
- **`PICTURE_FRAMES` is kept in saved drawings.** It's `box`, `oval` and the drawn shapes' keys, so a new drawn
  shape is a new cut too. Never rename or remove one.
- **A chart's kind is kept in saved drawings and said to the Assistant.** Never rename, reuse or remove one; a
  test holds the list. A new one goes at the end of `CHART_KINDS`.
- **A chart is laid out by `chartMarks` and nowhere else,** by sums of our own. Don't bring in a charting
  library, in the editor or the worker: the two would stop drawing the same chart. A new kind is a new function
  there that pushes marks, and a new sort of mark is drawn in `drawChart` and in the tile's `markSvg` both.
- **Nothing a chart works out is kept in the drawing:** not its ruler, a slice's angle, a shade or a word's
  size. A drawing keeps what a person set, and the chart is laid out again each time it's drawn.
- **`charts.ts` never reads `doc.ts`.** The drawing's shapes are built from its kinds and limits, so it's the
  other way round. What a chart on a page needs from both lives in `things.ts`.
- **The Assistant never makes up a chart's numbers.** `add_chart` refuses without `data`, and its description
  says so. Don't give the step a default list. The plain numbers a new chart starts with are for a person
  pressing a tile in the editor, who sees them and types over them.
- **A one-number chart holds exactly one name and number,** and only it has `of`. The drawing's shape, the panel
  and the steps all hold to it (`chartChecked`), so a kind swap goes through `chartDataFor`.
- **`drawn-tables.ts` is the tables a page draws; `tables.ts` is the add-on's database tables.** Don't mix them
  up, and don't put one's work in the other.
- **A table is never shorter than its words, and no word is cut off at the bottom.** `tableLayout` never
  shrinks a row. Don't make its words fit its box by making them smaller: its size is what the person set.
- **Every change to a table's words, size, font, heading, side or width goes through `tableHeightAfter`.** The
  editor does it for every change at once (`withTablesTall` in `editor.tsx`), and the steps for theirs. A new
  way to change a table goes through one of the two.
- **A table's look keys, and its `header`, `lines` and `aligns` words, are kept in saved drawings or said to the
  Assistant.** Never rename, reuse or remove one; a test holds the lists. A new one goes at the end.
- **The Assistant never makes up a table's words.** `add_table` refuses without `cells`. The words a new table
  starts with are for a person pressing a tile, who sees them and types over them.
- **`drawn-tables.ts` never reads `doc.ts`,** as `charts.ts` doesn't.
- **A chart's marks and a table's are drawn by one loop** (`drawMarks`). A new sort of mark is drawn there and
  in both tiles' `markSvg`.
- **A way in, a thing to do while it shows, a pace and a page turn are kept in saved drawings and said to the
  Assistant.** Never rename, reuse or remove one; a test holds each list. A new one goes at the end of
  `MOTION_INS`, `MOTION_LOOPS` or `PAGE_TURNS`.
- **Nothing a motion works out is kept in the drawing:** not where a thing is at a moment, how long a way in
  takes, or when a page starts. A drawing keeps what a person picked.
- **Never move a thing a second way.** The page, a tile and a video all ask `poseAt`,
  `letterPose` and `turnPlan`. Don't write a CSS animation or a tween that looks about right: it would drift
  from what's played and downloaded.
- **A design that plays is laid out once.** `posePage` only puts shapes somewhere else and draws. Don't lay
  words out again for a frame, and don't make a node per letter: a long page would stutter, and the letters
  would stop landing where the line has them.
- **Stills never move.** `layOutPage` draws every thing at rest, and so do a file, a small picture, the phone
  and the worker. Don't pose a page for any of them.
- **A design plays in the browser, never in the worker.** The worker has one shared CPU and 512 MB (see "Files
  the worker draws"); a film is hundreds of pictures.
- **`motion.ts` never reads `doc.ts`,** as `charts.ts` doesn't. What a drawing's motion needs from both lives in
  `film.ts`.
- **A video is the film, never a second drawing of it.** `makeVideo` draws with `drawFilm` and nothing else.
  Don't record the player's canvas or the screen: a slow computer would drop pictures, and the file would be
  the size of someone's window.
- **A video is made in the browser, and its file never goes through the API or the worker.** It can be 100 MB.
- **A video's sides are even, and it's an MP4 first.** Don't offer a size or a kind `videoSizeOf` and `planWith`
  don't choose: an odd side is refused by H.264, and a WebM is refused by half the places a video is posted.
- **mediabunny is loaded with `import()` inside `video.ts` only.** It mustn't land in the editor's first load.
- **What's heard is worked out in core's `sound.ts`, once.** The player and a video both ask `soundParts`,
  `soundAt` and `soundRamps`. Don't time a sound a second way in either: the file would stop sounding like
  what was played. `sound.ts` never reads `doc.ts`, as `motion.ts` doesn't.
- **A time nobody gave is the way's own, for good.** `inFor`, `outAt`, `outFor` and `ramp` left out must play
  exactly as a design from before them does: a test holds every way's own times. Don't change a way's own time
  or its own ramp to tidy the sums.
- **A ramp never moves where a thing starts or lands,** and means the same going out as coming in. A new ramp
  goes at the end of `MOTION_RAMPS`; a key is never renamed or reused.
- **A sound's fade out with no length isn't a second everywhere.** It's a second where the sound is cut short
  and none at the file's own end. Don't drop a `fadeOut` of 1 as "the usual": it says the fade is a second
  wherever the sound ends.
- **A sound's fade in is worked out from the sound alone,** never from how long the thing playing is, so a page
  on its own sounds as it does in the whole design.
- **A sound is added on the left, under Music, and set on the right, under Motion.** The owner asked for both on
  3 Dec 2026: Motion on the right, and music and sound on the left like videos. Ask before putting adding back
  under Motion, or the settings on the left.
- **A sound's file is core's, on the design's record.** Don't add a table, a bucket or an upload route for it,
  and don't keep its bytes or its address in the drawing: a drawing keeps the file's id, and
  `design.design.get` finds where it is each time, as the person asking.
- **A sound's place is never trusted from a drawing.** `soundFileOf` answers only a ready sound file on one of
  this business's own designs. Don't answer a file by its id alone: a drawing could name a customer's file.
- **Removing a sound never deletes its file.** Undo, an earlier version and a copy still point at it.
- **A sound's parts as a drawing keeps them (`file`, `name`, `seconds`, `volume`, `from`, `fade`, `again`, `at`,
  `to`, `fadeIn`, `fadeOut`) and as the Assistant says them (`volume`, `soundFrom`, `fadeOut`, `playAgain`,
  `soundAt`, `soundTo`, `fadeInSeconds`, `fadeOutSeconds`) are never renamed or reused.** The same goes for a
  motion's (`inFor`, `outAt`, `outFor`, `ramp`; `comeInFor`, `goOutAt`, `goOutFor`, `ramp`). The Assistant's
  `fadeOut` is whether; `fadeOutSeconds` is how long.
- **A sound's beat only marks time.** `sound.beat` (`bpm`, `first`; `bpm` and `firstBeat` to the Assistant, none
  of them renamed or reused) is read by the timeline and nothing else. Don't let what's heard, a video or a
  thing's motion read it: a beat put right would then change a design that was finished.
- **A beat is found in the browser that has the file, by `findBeat`.** Don't send a song anywhere to have its
  beat found, and don't bring a library in for it. No marks is better than wrong marks: a change to the finder
  keeps every sound in the test that has no beat without one.
- **Only beats the timeline has drawn are landed on,** and never from further than a quarter of the way to the
  next (`beatsShown`, `snappedTo`). Don't line a drag up with a mark a person can't see.
- **A video's sound is AAC first.** Opus is only for a browser that can't make AAC, and the dialog says so.
- **A clip is a picture, and what it shows when is core's.** Don't give a clip its own kind of thing, and
  don't time one a second way: the player and a video both ask `clipAt`. `clips.ts` never reads `doc.ts`.
- **A clip's files are core's, on the design's record, and their places are never trusted from a drawing.**
  `clipFilesOf` answers only a ready video or JPEG on one of this business's own designs; the worker's
  `readToDraw` looks the same way. Don't answer a file by its id alone.
- **Removing a clip never deletes its files.** Undo, an earlier version, a copy and another page still point at
  them.
- **A still picture of a clip is its poster, drawn by the one drawing code.** Don't draw a video's frame into a
  PNG, a PDF or a small picture: the worker and the phone couldn't match it.
- **A video is never made with a clip standing still.** A clip that can't be read stops it (`VideoClipUnread`).
- **A clip's parts as a drawing keeps them (`file`, `poster`, `name`, `seconds`, `width`, `height`, `start`,
  `end`, `again`) and as the Assistant says them (`clip`, `clipSeconds`, `clipFrom`, `clipTo`, `clipAgain`,
  `fileGone`, and `add_clip` with `clipOf`) are never renamed or reused.**
- **Coverr's rules are the price of free videos and music.** Bring one in as a copy on the design's record, one
  at a time, as a person picks. Never keep one of its file addresses, fetch in bulk, or hand a file on by
  itself. Ask only for what's free there. Tell it when a video is chosen. Say where it came from, with the
  link. Search only when asked, and keep answers. Keep "Coverr" out of any name of ours. Its key lives in the
  worker alone. `stock.ts` in core has them all.
- **Free videos and music stay off until Coverr has said in writing that a paid app may use its API.** Its
  license page allows it and its older Terms read otherwise (found 3 Dec 2026). The owner sends the note; the key
  follows the answer.
- **A free video is a clip, and a free song is the sound.** Don't give either a kind of its own, a table or a
  bucket. One mark (`stock`) says where it came from; everything else is "Video clips" and "Sound".
- **A product is drawn by `mockups.ts` alone, for the browser and the worker both.** Don't draw one a second
  way, and don't lay a page on one anywhere but `drawMockup`: the Assistant's picture and the person's must
  match.
- **Every product is our own drawing.** No photo of a real product, no mockup file from a library or another
  design tool, and nothing traced from one. A new product is drawn the same way, and goes at the end of the
  list.
- **A product's key, and `mockup`'s parts in `design.picture.asked` (`product`, `color`, `size`), are never
  renamed or reused.** The Assistant says the keys (`onProduct`, `productColor`, `designSize`), and a job
  queued before a deploy still carries them.
- **`mockups.ts` never reads a drawing.** It's handed the page as a picture. So a product works for anything
  that can be drawn, and `doc.ts` can change without it.
- **A product's picture is something to show, never a proof.** Its words say so. Don't call it a preview of
  what a printer will make, and don't offer to order one.
- **3D is drawn by `nodes.ts` from `threed.ts`'s numbers, for the browser and the worker both.** Don't bring in a
  3D library or a camera, and don't draw depth a second way: a file must match the screen.
- **`threed.ts` never reads a drawing.** It's handed numbers and a color. `doc.ts` says which things take 3D
  (`takesThreeD`) and what their depth is a share of (`threeDBase`).
- **`threeD` and its parts (`depth`, `turn`, `tilt`, `color`, `shadow`) are kept in drawings, and the step's
  `threeD`, `threeDDepth`, `threeDTurn`, `threeDTilt`, `threeDColor` and `threeDShadow` are said to the
  Assistant.** Never rename or reuse one, and never change which way a turn or a tilt goes: saved designs would
  face the other way.
- **A 3D thing's box is its flat one.** Don't grow a box to hold its depth or its shadow: picking, snapping,
  groups, Change size and Make it an email all read the box.
- **Words are 3D or have an effect, never both.** Each takes the other off, in the editor and in a step.
- **A step never takes a file's word for itself.** `add_clip` with `clip` and `add_sound` with `sound` are
  checked against `designFilesThere`. Don't let a file's id from a step reach a drawing unchecked.
- **Bringing one in is a person's yes, each time.** It keeps files and tells the library, so the Assistant's
  `design_bring_in_free_media` stays on a Confirm card, and nothing brings one in by itself.
- **`stock` on a clip and on a sound, `clip` and `sound` on a step, `add_sound`, `freeFrom`, and the names of the
  three tools are never renamed or reused.**
- **A page shows for up to three minutes, and never less in a later release.** Saved designs hold pages that
  long.
- **A locked thing is picked alone.** Nothing can be done to it with other things, so it never joins them: not by
  Shift and a click, a dragged box, or Ctrl or ⌘ with A. Only its own group brings it along, and leaves it where
  it is.
- **Trying a font never touches the drawing.** It's a copy handed to the page. Don't make a try a change that's
  undone after: it would save, flicker the small pictures, and leave steps in Undo.
- **A blank's path is kept in saved drawings.** Never rename or reuse one; a test holds the list. A new one goes
  at the end of `DESIGN_BLANKS`.
- **A blank is written and filled core's way** (`parseTag`, `render`). Don't add a second way to write one, and
  don't fill one anywhere but `fillWords`: the editor's picture, a download and the worker's file must say the
  same.
- **Braces that aren't one of our blanks are left as typed,** and a filled drawing is never saved.
- **Only the blanks a campaign fills stay in an email.** `EMAIL_BLANKS` must be core's own (`TEMPLATE_VARIABLES`);
  a test holds it. One a campaign doesn't know would stop that email being sent.
- **One file, one job.** Many files are many `design.file.asked` events, each its own `design.draw` job. Don't
  draw many in one job, and don't draw a download for many in the worker: only `design.page.draw` draws while
  someone waits.
- **All or none, up to 100.** When one of them isn't there, or isn't the person's to see, nobody gets a file.
- **A review's words are drawn as written.** Only cut short with an ellipsis, never changed, and the reviewer is a
  first name and an initial (`reviewerShown`). Design Studio never names a network: Content Creator says the sizes and
  matches each network's picture by its size.

## Where part 1 differs from the plan

- **The browser draws the file,** not the worker. One engine in one place was enough to make the file match the
  screen, and it needs no queue. The worker draws files when part 3 adds PDF.
- **It saves at most every 5 seconds,** not 10. Events are told once a sitting, so history stays short.
- **The business's own templates and Save to Your pictures came forward** from parts 2 and 3, with the Newsletter
  and Email header sizes, so a business can keep a newsletter template and reuse it each month (the owner, 1 Dec
  2026).
- **One page per design.** More pages are part 3.

## Where part 2 differs from the plan

- **42 templates, not "about 40",** and they're code rather than rows, so they need no migration and no seed, and
  every business gets a new one the moment it ships.
- **The browser draws their pictures,** like every other picture here. Nothing is stored for them.
- **Following is automatic.** The plan had a person mark a layer as "brand color". Instead a thing set to the
  kit's own color or font follows, and any other stops, so there's no new control to learn.
- **Designs made in part 1 follow nothing.** Their colors were plain values. Setting one to the brand color again
  in the editor makes it follow.

## Where part 3 differs from the plan

- **The browser still draws a download,** PDF included. It's instant and matches the screen. The worker draws the
  files nobody is at a browser for: a design put on a customer now, and the Assistant's and the phone's later.
- **A new column, not a dropped trigger.** The Changed time is `changed_at`, set by the commands. Dropping the
  table's `updated_at` trigger would have needed the owner's Terminal.
- **Attaching is asked from the editor,** not from the customer's page. Core's customer pages have no slot for it
  yet, and an add-on never reaches into them.
- **Content Creator picks from Your pictures in its own post sheet** (From Your pictures, beside Add your photo). A
  copy of the picture is kept on the post, like a photo the person added. It doesn't touch Design Studio: a design
  gets there through Save to Your pictures.
- **A PDF's pages are pictures.** Words as words, and a print shop's colors (CMYK), aren't in it.

## Where part 4 differs from the plan

- **A design is made from what each page says,** not from one sentence. The Assistant turns the person's sentence
  into a headline, points and the rest, and the layout is ours: three looks, drawn with the templates' own pieces.
  The model never places anything, so a made design can't come out broken.
- **Changes are steps with numbers,** not a drawing the model writes. The Assistant reads each thing's id and
  place, and says what to change. It can't see the page, and says so.
- **AI words is in the right-hand panel,** at the top for a box of words, not a button on the page.
- **The Assistant keeps a design in Your pictures** through a new core command, `picture.store`, for a picture the
  system made. Part 6's AI pictures will use the same one.
- **Making a design an email stays in the browser.** The plan meant to move it to the worker here. The worker can
  measure and draw one, but only in a queued job, and a job can't yet tell the person how it ended. It waits for
  that (gap `design-3`).

## Where part 5 differs from the plan

- **Unsplash,** picked by the owner on 2 Dec 2026. Its photos stay at its own address, so nothing of them is
  stored here.
- **A picture inside a shape is a circle or an oval.** Other shapes (a star, a letter) wait until someone asks.
  (Part 14b added the drawn shapes.)
- **A QR code takes any link,** with the website and the phone number one click away. Picking a booking page or a
  form from a list waits: an add-on can't read core's pages of links yet, and a pasted link does the job.
- **Grouping came with picking several things,** which the plan didn't name and grouping needs.
- **No migration.** Everything new is inside the drawing, and old drawings read as they are.

## Where part 6 differs from the plan

- **Remove background is its own service,** fal.ai's cut-out model, picked by the owner on 2 Dec 2026. The image
  model the plan assumed draws the whole picture again.
- **Make it another size (now Change size) uses no AI.** It's a rule: scale everything together, and stretch what reached an edge.
  It's free, it's instant, and it can't come out broken. A very different shape leaves room, and says so.
- **A picture is made in a job, with an ask the editor reads.** It takes up to a couple of minutes, too long for a
  request. This is also the first job here that tells the person how it ended.
- **A cut-out costs 3¢, not the 9¢ of a picture made** (the owner's pick, 2 Dec 2026). It first shipped at one
  price for both, which was simpler to say and five times what a cut-out costs HandsFreeOS. It has its own line on
  the card now (`ai.cutout`, migration 20261027039600), at the usual 1.5×.

## Where part 7 differs from the plan

- **The worker draws for the phone while it waits,** not in a queued job (the owner, 2 Dec 2026). A job would
  have needed somewhere to keep each picture and a sweep to clear them, and the person would wait several seconds
  longer to see a design. The pictures are small and drawn one at a time.
- **Share sends a picture, not a PDF.** A picture is what a text or a post takes. A PDF comes from the editor.
- **Words are changed in a list under the picture,** not by pressing them on the page. The phone doesn't know
  where each box sits in the picture, and a list works with a thumb.
- **No migration, and nothing new to sync.**

## Where part 8 differs from the plan

- **Headings follow the heading font by a mark of their own** (`fontFrom: 'heading'`), so the kit can change it
  everywhere at once. Designs made before part 8 keep their headings in the kit's font; nothing rewrites them.
- **The more colors and logos are offered, not followed.** The plan didn't say either way.
- **A white logo can be kept,** which the main logo never could. It's the commonest reason to have a second logo.
- **Forms, booking pages and the customer's pages use it now.** Posts and the email builder don't yet: see "Not
  yet".
- **No migration, and nothing new on the phone.** The phone shows no brand kit.

## Where part 9 differs from the plan

- **The list is customers ticked on screen,** found by search, Everyone, Clients or Leads, and a tag. The plan
  said "a list of customers or records"; the command takes companies, leads and records too, which is how the
  Assistant makes one for each of those. No spreadsheet is read.
- **Blanks are core's own `{{…}}`,** not a new kind of thing on the page, so one typed by hand or by the Assistant
  works, and a design made into an email keeps the ones a campaign fills.
- **The browser draws the one PDF and the pictures; the worker draws the files on each page,** through the job it
  already had. Nothing new is queued.
- **"Put on a customer" fills blanks too.** One customer is just the smallest list.
- **No migration, and nothing new on the phone.**

## Where part 10 differs from the plan

- **Part 10 wasn't in the first plan.** It's the first of the owner's notes of 2 Dec 2026, after all nine parts
  were live: the angle while turning, the size while resizing and typed, Keep shape, a lock for X, Y and the
  angle, and Fit box to words. The rest of those notes are parts 11 and 12, and the two after (see the plan).
- **A lock holds against moving by hand, not against a typed number.** The owner asked to "lock one of the x or y
  axis and or the angle"; a person who types a new X means it, so the box is greyed until the lock is opened
  rather than refusing.
- **Pictures, icons and QR codes always keep their shape,** so Keep shape is shown on for them and can't be turned
  off. A picture changes shape by cropping.
- **The Assistant's turn changed with it.** A step's `rotation` turns a thing about its middle, as the handle and
  the Angle box do. It used to turn about the top left corner, which swung the thing across the page.
- **No migration, and nothing new on the phone.** The new marks are inside the drawing.

## Where part 11 differs from the plan

- **Part 11 wasn't in the first plan.** It's from the owner's notes of 2 Dec 2026: group several things, lock a
  thing, more shapes, and a font list that shows the words in a font before it's picked. Grouping and Lock were
  there since part 5 and part 1; what was missing was a way to reach them on the page, so this part adds the
  dragged box, the right-click menu and a locked thing that says it's locked.
- **A locked thing can be clicked.** It used to ignore the pointer, which read as broken. It's picked alone and
  shows a lock; it still can't be dragged, and a drag on it picks what's on top of it.
- **Sixteen shapes drawn here, not a library of them.** Each is a few points in `shapes.ts`. Nothing is loaded,
  and nothing is anyone else's.
- **The font list is our own list, not the browser's.** A browser's own drop-down can't show each font in its
  letters or say which one the pointer is on.
- **No migration, and nothing new on the phone.** A new shape is a new word in the drawing's `shape`; the phone
  shows the worker's picture.
- **Groups got what one thing has, the same day.** The owner tried parts 10 and 11 on a group and found no guide
  lines, no size or place to type and no lock that kept it one thing. Several things dragged together now snap
  as one, the panel has Size and place for them, and a group locked whole is picked and unlocked whole.

## Where part 12 differs from the plan

- **Part 12 wasn't in the first plan.** It's from the owner's notes of 2 Dec 2026: "resize the whole design with
  the standard options or with a custom size" and "different sized pages in the same project/design". Until now a
  design's size was fixed when it started, and another size meant a copy.
- **Make it another size became Change size.** One box does both, with a choice of what gets the new size. The
  copy is still there, and still what the Assistant's tool does unless it's told otherwise, so nothing that asked
  for a copy before changes a design now.
- **A page's size is kept in the drawing, not in a table of its own.** The drawing's `v` stays 1: a page that says
  no size reads as it always did. No migration, and no `dataMigrations` step.
- **The design's row follows its first page** rather than being a size of its own. One size on the row keeps
  Designs, search and the phone's list as they were.
- **A tab left open from before part 12 drops a page's own size when it saves.** It doesn't know the word. It's
  asked to reload as soon as anyone else saves, and the earlier version has the sizes.

## Where part 13 differs from the plan

- **Part 13 wasn't in the first plan.** It's from the owner's second batch of notes of 2 Dec 2026, "text
  effects", with a screenshot of what to cover. What it shows is covered our own way: our names, our drawing, our
  looks, nothing traced.
- **Eight effects were added to the five, not nine new ones.** Shadow, Outline, Hollow and Highlight were already
  there. The eight are the looks the five couldn't make.
- **No new kind of thing in a drawing.** An effect's `kind` may hold eight more values, and a look leaves ordinary
  words. The drawing's `v` stays 1: no migration, and no `dataMigrations` step.
- **An API from before part 13 refuses a drawing with a new effect,** since it doesn't know the key. The browser
  gets a push minutes before the API does, so for those minutes a save with a new effect says it couldn't save,
  and saves once the API is there. Nothing is lost or dropped.
- **Curved words are their own part.** Words on an arc change the box a thing fills, which picking, snapping,
  typed sizes and Make it an email all read.

## Where part 13b differs from the plan

- **Not in the plan.** The owner's notes of 2 Dec 2026 on words asked for a curve; the same day they asked that
  curved words go all the way to a full circle and anywhere in between, and be wavy as well.
- **One number for a curve, not a shape picked from a list.** Arch, dip, half circle and ring are all places on
  one slider, so anywhere in between is there too.
- **Wavy is a second slider, not a second kind of curve.** Words are one or the other, so each slider takes the
  other's setting off.
- **Letters are placed along the bend; their shapes aren't warped.** Each letter stays the font's own, turned to
  stand on its arc or its wave.
- **No new kind of thing in a drawing.** A box of words may carry `curve`, or `wave` and `waves`, which an older
  drawing lacks. The drawing's `v` stays 1: no migration, and no `dataMigrations` step.

## Where part 14 differs from the plan

- **Not in the plan.** It's from the owner's second batch of notes of 2 Dec 2026: "element categories we can
  add. create multiple of each", with a screenshot of the kinds to cover. Graphics is the first of them; what it
  shows is covered our own way: our drawings, our names, our kinds.
- **Drawn by code, not brought in as pictures.** A set of drawings from somewhere else would need a license, a
  reader for its files in the editor and the worker both, and a check that none of it was another product's.
  Ours are a list of outlines the page's own pen draws.
- **A new kind of thing in a drawing, `graphic`.** An older drawing has none, and the drawing's `v` stays 1: no
  migration, and no `dataMigrations` step. An API from before part 14 doesn't know the kind, which is why the
  editor asks before offering it.
- **Frames and photo grids are their own part (14b).** A frame changes what a picture is cut to, which Crop and
  a download both read.

## Where part 14b differs from the plan

- **Not in the plan.** It's the next two of the owner's second batch of notes of 2 Dec 2026 ("element
  categories we can add. create multiple of each"), covered our own way: our shapes, our layouts, our names.
- **No new kind of thing.** A frame is a shape or a picture with a mark on it, and a grid is a group. So
  locking, lining up, typed sizes, the right-click menu, Layers, Change size and the phone's picture all work on
  them with nothing added.
- **The frames are the shapes we already draw.** No frames shaped like letters, phones or torn paper: each would
  be a drawing brought in or traced. A new drawn shape is a new frame for free.
- **A grid's frames are plain boxes with an even gap.** Rounding them, or making one a circle, is each frame's
  own setting once it's on the page.
- **A picture is put in by picking, not by dragging.** Pick the frame, click the picture. Dragging a picture
  from the list onto a frame waits (see "Not yet").
- **Nothing new is kept but three marks:** `forPicture` on a shape, `inFrame` and `lockRatio` on a picture, and
  the drawn shapes' keys as cuts. The drawing's `v` stays 1: no migration, and no `dataMigrations` step. An API
  from before part 14b would drop the marks, which is why the editor asks before offering them.

## Where part 15 differs from the plan

- **Not in the plan.** It's the next of the owner's second batch of notes of 2 Dec 2026 ("element categories we
  can add. create multiple of each"), covered our own way: our kinds, our names, our colors, our drawing.
- **Tables are their own part (15b).** The plan's line is "Charts and tables". A table is words in a grid of
  cells, typed into on the page; a chart is numbers drawn. They share nothing but the rail.
- **Drawn by code, not by a charting library.** A library would draw to its own canvas or to SVG, in a browser.
  The worker draws a page with no browser, and the two have to make the same picture. Marks the page's own pen
  draws do that with nothing new to load.
- **Ten kinds, and no more settings than a flyer needs.** No axis titles, no second set of numbers side by
  side, no stacked bars, no legends to place. A chart here says one thing on a flyer or a post; a report belongs
  in a spreadsheet.
- **The numbers are typed or pasted, never linked.** A chart doesn't read the business's own figures, a sheet
  or a file (see "Not yet").
- **A new kind of thing in a drawing, `chart`.** An older drawing has none, and the drawing's `v` stays 1: no
  migration, and no `dataMigrations` step. An API from before part 15 doesn't know the kind, which is why the
  editor asks before offering it.

## Where part 15b differs from the plan

- **Not in the plan.** It's the other half of the plan's line "Charts and tables", from the owner's second
  batch of notes of 2 Dec 2026.
- **Typed on the page, not in the panel.** A chart's numbers are typed in rows in the panel. A table's cells
  are where they show, so that's where they're typed, as a box of words is.
- **Its words have a size, and the table fits them.** The first build sized the words from the box and cut
  them with "…" when rows ran out of room. Words went missing as a person typed, so it was turned round before
  it shipped: a size of their own, a row that grows, and a height that's a least.
- **Ten looks out of four settings.** No cell's own color, no merged cells, no column widths set by hand. A
  table here is a price list or opening hours on a flyer; a spreadsheet does the rest.
- **A new kind of thing in a drawing, `table`.** An older drawing has none, and the drawing's `v` stays 1: no
  migration, and no `dataMigrations` step. An API from before part 15b doesn't know the kind, which is why the
  editor asks before offering it.
- **A number box now says what the thing is when it's left** (`Num` in `props.tsx`). Before, a number typed
  that wasn't taken as it was stayed in the box. A table is the first thing to turn a typed height down.
- **Show sizes in came with it** (see "Inches or pixels"): the owner asked for it while tables were being built.

## Where part 16 differs from the plan

- **Not in the plan.** It's from the owner's notes of 2 Dec 2026: "we will be introducing animations and
  audio", "Text animations" and "more animations".
- **A thing has a way in, not a timeline.** No keyframes and no tracks. A thing says how it comes in and when;
  what it does at each moment is worked out. That's enough for a post that moves, and it keeps a drawing small.
- **A page turn belongs to the page that leaves,** so a page copied or moved takes its own way of leaving
  with it.
- **Motion is its own item in the rail,** not a row in the panel on the right. It has forty-odd tiles, and the
  right side is already long for a box of words. (Part 18 moved it to the right all the same, as a tab of its
  own: see "Where part 18 differs from the plan".)
- **No new kind of thing, and the drawing's `v` stays 1.** Motion is optional parts on what's already there: no
  migration, and no `dataMigrations` step. An API from before part 16 would drop them on a save, which is why
  the editor asks before offering it.
- **The file comes next.** Part 16 plays a design in the editor. A video to download is part 16b, and sound is
  part 16c.

## Where part 16b differs from the plan

- **Not in the plan.** It's from the owner's note of 2 Dec 2026: "Add the ability to make videos as well because
  we will be introducing animations and audio".
- **Sound is its own part (16c).** A sound has to be kept somewhere before a design can carry it, and nothing in
  the business's library keeps sounds yet. A video is useful without one.
- **A fourth kind in Download, not a button of its own.** A video is another file of the same design, and the
  dialog already asks which pages.
- **mediabunny, not mp4-muxer.** mp4-muxer is the smaller library, and its own page says it's been taken over by
  mediabunny. mediabunny is MPL-2.0: free to use as it comes, and only changes to its own files would have to be
  published. It's used unchanged.
- **No worker and no table.** Nothing is kept, so there's no migration.

## Where part 16c differs from the plan

- **Not in the plan.** It's the "audio" in the owner's note of 2 Dec 2026, and the second half of part 16b.
- **No table and no migration.** Part 16b put sound off because a design had nowhere to keep one. A design is a
  record, and a record keeps files, so the sound is one of them.
- **One sound for the whole design, from a file of the person's own.** A sound for each page, several at once,
  a voice recorded in the editor and a library of music to pick from are all later, and the library waits on
  the owner's pick of where the music comes from.
- **Ten minutes at most, though core's files would keep longer.** A video's sound is mixed in the browser's
  memory, where the whole file is read out first.
- **Opus in an MP4 where the browser can't make AAC,** which is Chrome on Linux and Firefox. The other choices
  were no sound at all, or a WebM that fewer places take.
- **The Assistant can't add a sound.** It can change how one is played and take it off.

## Where part 17a differs from the plan

- **Not in the plan.** It's the owner's note of 3 Dec 2026: when animations start, how long they last, a speed
  ramp or a slow ramp, and the same for a sound's start, end and fades. The timeline from the same note is
  part 17b, and the beat marks part 17c.
- **Boxes first, the timeline after.** Every time the timeline will drag is a number in the drawing, so the
  numbers and their boxes came first.
- **One ramp for a thing, for its way in and its way out.** A ramp for each is one more pick for something few
  people would set two ways.
- **A sound's end is said in the sound's own time** (To, under Which part plays), not the design's, so it means
  the same for a sound that starts again: each time round stops there.
- **Part 16c's Fade out at the end tick is now a number of seconds.** 0 is what unticked was.

## Where part 17b differs from the plan

- **Not in the plan.** It's the "some form of an editor" in the owner's note of 3 Dec 2026: when animations and
  the sound start and end, on a timeline.
- **Two parts, not one.** The timeline is this part. Finding a song's beats and marking them on it is part 17c.
- **Times are kept to a hundredth of a second now, not a tenth.** A drag that lines up with another block lands
  on it exactly, and a beat is rarely on a tenth. A design made before reads the same: a tenth is a hundredth
  too.
- **It shows one page's things at a time,** with every page in the Pages row. A row for every thing on every
  page would be a list too long to find anything in.
- **A going out that ends with the page isn't given a time.** It keeps following the page, as one nobody timed
  does.
- **The ruler holds the design at a moment in the player,** which opens paused. There's no second way of
  drawing a still moment on the page being worked on.
- **One height, whatever the page holds,** so the page above doesn't jump when the page shown changes.

## Where part 17c differs from the plan

- **Not in the plan.** It's the last of the owner's note of 3 Dec 2026: "music should have a beat identifier
  that shows on the timeline so we can time things to the beat of the music".
- **Built after part 18,** which the owner asked for while this was under way. It's the add-on's `0.18.1`.
- **One steady beat for a whole song.** A song that speeds up or slows down has its marks drift, and a person
  moves them by hand. Following a beat that changes is a much bigger build.
- **Beats, not bars.** Which beat is the first of four isn't found, so every mark is alike.
- **Found in the browser, by sums of our own.** Nothing is brought in to do it and nothing is sent anywhere:
  the song never leaves the person's computer except as the file they added.
- **A beat can be typed, halved and doubled.** No finder is right about every song, and the common miss is
  half or twice the beat.
- **A page's end lines up with beats.** In part 17b it lined up with nothing, because everything after it
  moves with it. The sound doesn't.
- **No word for it on `design.design.get`.** A beat dropped by an older API costs a press of Find the beat.

## Where part 18 differs from the plan

- **Not in the plan.** It's the owner's note of 3 Dec 2026: "motion shouldn't be a left collumn it should be on
  the right column where all the colors and size settings are when you have an item/object selected and it
  should be on a second tab you can select from the top".
- **Built before part 17c,** the music's beats. The owner asked for this while 17c was under way.
- **Two tabs, Look and Motion.** The first needed a name once there were two, and "Look" says what it holds
  beside "Motion": how a thing looks, and how it moves. The owner hasn't picked the name.
- **The tab stays put.** It doesn't go back to Look when something else is picked, so several things can be
  given their motion one after another. A click on a thing's row in the timeline, and Add a sound there, open
  Motion. (Add a sound opens Music on the left as well, since "Where Music on the left differs from the plan".)
- **Nothing in a drawing changed, and nothing the Assistant does.** Only where a person finds Motion. The
  Assistant's notes and its checklist say the new place.

## Where part 19 differs from the plan

- **Not in the plan.** It's the first of the four the owner picked on 3 Dec 2026 ("all 4"): a person's own video
  clips, then stock videos and music, mockups, and 3D. It's the add-on's `0.19.0`.
- **A clip is a picture, not a new kind of thing.** Everything a picture does came with it, and the Assistant's
  steps for a picture work on one.
- **It starts when its page starts.** A clip that starts later on its page is a later part: today the page is
  cut to fit, or the clip is cut to the part that matters.
- **It's silent.** A clip's own sound needs mixing with the design's sound, in Play and in a video, and is its
  own part.
- **A still of it is always its first picture,** wherever it's set to start playing.
- **No row of its own on the timeline.** Which part plays is two boxes under Motion.
- **25 MB at most,** which is what core's files keep. A bigger clip is told to be saved smaller.
- **A page can show for three minutes now,** up from 30 seconds, so a long clip is seen whole.
- **No migration.** The clip and its still are core's files on the design's record, as the sound is.

## Where part 20 differs from the plan

- **Not in the plan.** It's the second of the four the owner picked on 3 Dec 2026, on the library the owner
  picked the same night: Coverr, on its free plan first. Paying for more is the owner's call, on its own ask.
  It's the add-on's `0.20.0`.
- **A copy, where a free photo is an address.** Unsplash asks that a photo is shown from its own address.
  Coverr's addresses stop working within a day, and its license allows a copy in what a person makes.
- **Brought in by the worker, not the browser.** The key and the fetch stay in the worker, and ffmpeg there
  reads the file, so the editor never downloads and uploads 25 MB to do it.
- **One library for both.** Videos and music come from the same key, switch on together, and share the worker's
  code.
- **25 MB and three minutes at most for a video, and ten minutes for a song,** as for a person's own. A bigger
  one is refused by name; nothing is made smaller for the person.
- **A free video is silent,** like every clip for now.
- **The Assistant can add a video and a sound now,** from the free library. It could add neither before.
- **No migration.** The files are core's, on the design's record.
- **Not tried against Coverr itself yet.** There was no key when it was built: the worker's tests stand in for
  the library by the answers its documents describe. What its real answers hold (the kinds of file, how big
  they are, whether a song's first copy is whole, whether a browser may show its stills, what it says past its
  limit) is checked with the key before it's turned on.

## Where part 21 differs from the plan

- **It's the plan's step 21** ("a design shown on a shirt, a mug, a yard sign or a truck door, on base pictures
  we draw"), the third of the four the owner picked on 3 Dec 2026. It's the add-on's `0.21.0`.
- **Seven products, not four.** A tote bag, a framed poster and business cards came with the four named: each is
  the same drawing code with another shape.
- **Drawn by code each time, not kept as base pictures.** So a product comes in any color, at any size, from the
  browser and the worker alike, with no files to ship.
- **A window, not a new kind of thing on a page.** A product isn't put on a design: it's a picture made of one,
  to download or keep.
- **The Assistant's way is one it had.** `design_keep_as_picture` took three more inputs; there's no new tool, no
  new command and no new job.
- **No migration.**

## Where part 22 differs from the plan

- **It's the plan's step 22** ("3D shapes and words. Depth, a turn and a shadow, drawn by us"), the last of the
  four the owner picked on 3 Dec 2026. It's the add-on's `0.22.0`.
- **A tilt came with the turn.** Turned alone, a thing shows only a side; tipped too, it shows its top or its
  underside, which is what makes it read as solid.
- **Drawn flat-on, with no perspective.** Nothing gets smaller further away. That keeps one drawing for the
  browser and the worker with nothing new to load, and it's how lettering on a sign or a logo is usually drawn.
- **A setting on a thing, not a new kind of thing.** Words and shapes stay words and shapes, so everything else
  about them works as before.
- **The Assistant's way is one it had.** `change` took six more parts; there's no new tool and no new command.
- **No migration.**

## Where Music on the left differs from the plan

- **Not in the plan.** It's the owner's note of 3 Dec 2026, after trying free music with the real key: "music and
  sound should be on the left side menu like videos".
- **Music is its own item on the left, after Videos,** with the same two lists: Your sound, and Free music where
  it's set up. Free music was a window before; now it's a list in the panel, like Free videos.
- **How a sound plays stayed under Motion, on the right.** The owner's note of the same day put Motion there
  ("Where part 18 differs from the plan"), and how loud a sound is, its timing, its fades and its beat are how
  the design moves. A clip is the same: added on the left, cut under Motion. Each side has a button that opens
  the other.
- **Add a sound in the timeline opens both:** Music on the left to add one, and Motion on the right, where its
  settings show once it's there.
- **Nothing in a drawing changed, and nothing the Assistant does.** Only where a person finds it. The
  Assistant's notes, its refusals and its checklist say the new place. No migration.

## Not yet

- 3D with perspective (a far edge drawn smaller), a light that can be moved, and sides that shade from light to
  dark. A thing's sides are one color.
- 3D for a picture, an icon, a graphic, a chart, a table, a frame or a line, and for several things as one
  solid.
- An effect on 3D words, a bevel or rounded edges, and a face with a picture or a pattern on it.
- A side color that follows the brand kit, and a shadow that falls to one side or has a color of its own.
- A 3D thing turned by dragging it on the page, and a turn past 60 degrees. The sliders turn it.
- A thing that spins in 3D as it plays. It moves as it would flat, keeping its turn.
- 3D on the phone's list of things to change, and a ready-made template or a design made from words that uses
  it. The phone shows it.
- A product's picture on the phone, more products (a hat, a hoodie, a banner, a van's side, a window sign), the
  back of a shirt, a person wearing or holding one, and a choice of rooms.
- A design placed by hand on a product: moved, turned, or put on a sleeve or a pocket. It's in the middle of the
  part that's printed, at the size picked.
- Several products in one picture, a product's picture of every page at once, and a product's picture put on a
  customer's page as a file.
- A product's picture the Assistant can see, and one it puts back on a design.
- Ordering a print from a product's picture. Nothing is sent to a printer.
- Free videos and music on the phone, and a video the Assistant can watch or a song it can hear.
- A free video over 25 MB made smaller to fit, a part of one picked before it's brought in, and a song cut to
  length on the way in.
- Coverr's paid videos and songs, which need its paid plan (the owner's call), and a second library.
- Free music found by a list of kinds, moods or tempos to tick, and a list sorted any way but by most picked.
- One copy of a free video shared by two designs: brought into each, it's kept twice.
- A clip's own sound, and a clip that starts partway through its page.
- A row for a clip on the timeline, to drag its start and its end, and a clip's part picked by watching it.
- A still of a clip taken from where it starts playing, or picked by the person. It's the clip's first picture.
- A clip over 25 MB or three minutes, a clip from a link, and a clip recorded in the editor.
- A clip played faster or slower, backward, or with a see-through background.
- A clip from the person's computer added by the Assistant, a clip swapped or watched by it, and a clip playing
  on the phone. The phone shows its still.
- A WAV or an OGG as a design's sound: core's files don't keep them.
- A sound for one page, and more than one sound at once.
- A beat that speeds up or slows down through a song, bars (which beat is the first of four), and a beat found
  in a song slower than 60 or faster than 200 a minute without a press of Half as many or Twice as many.
- The whole sound dragged until one of its beats lands on something, and things moved to the beat all at once.
- A beat found by the Assistant, on the phone, or for a sound added before part 17c without a press of Find the
  beat.
- On the timeline: a row for every page's things at once, several sounds, a sound for one page, dragging
  several blocks together, and making the timeline taller or shorter by hand.
- A ramp for the way in and another for the way out, a ramp drawn by hand, and a ramp for what a thing does
  while it shows.
- A sound that gets louder and quieter partway through, and a fade that isn't a straight line.
- A voice recorded in the editor, and a library of music to pick from (waits on the owner's pick of a source).
- A sound added by the Assistant or on the phone, and a design's sound on the phone at all.
- A video longer than three minutes, a GIF, and a video with a see-through background.
- A video the Assistant, the phone or the worker makes, and a video put on a customer or kept in the business's
  library. A person downloads one in a browser.
- Picking a video's size or how sharp it is. It comes out at the page's own shape, in full HD at most.
- A motion drawn by hand: a path to follow, keyframes, or one thing's motion copied to another.
- A thing that comes in when another is clicked, or links between pages. A design plays straight through.
- A chart that draws itself in, bar by bar, and a table that fills in row by row. They move as one thing.
- Motion in a small picture, on the phone, on a customer's file or in an email. They show every thing at rest.
- Ready-made templates that move, and a design made from words that does.
- The Show sizes in pick kept with the person's account, so it follows them to another computer. It's kept in
  the browser.
- Millimeters, centimeters and points to show sizes in, and a ruler along the page's edges.
- A cell with a color, a font or a size of its own, and words in bold or italic inside a cell. A table has one
  color, one ink, one font and one size.
- Cells joined across columns or rows, and a column's width or a row's height set by hand. Columns take the
  room their words need.
- A row or a column dragged to another place, and a table sorted by a column.
- A new line typed in a cell. Words wrap by themselves.
- Sums: a total row that adds up, or a number worked out from others.
- A picture, an icon or a tick in a cell.
- A customer's details in a table's cells (One for each customer fills boxes of words).
- A table filled from the business's own price list, products or hours, or from a spreadsheet's link.
- A table as a real table in an email. It's a picture there, as a chart is.
- Tables on the phone's list of things to change. The phone shows them; it changes words.
- A ready-made template with a table in it, and a design made from words that uses one.
- A chart drawn from the business's own figures (jobs booked, money in, reviews), from a spreadsheet's link or
  from a file. The numbers are typed or pasted.
- Two or more sets of numbers on one chart (this year beside last), stacked columns, and a line with a second
  line.
- A color picked for one column, bar or slice alone. It's one color, shades of it, or our set.
- A title, a legend or an axis's name as part of the chart. Add a box of words.
- A scatter of points, a radar, a gauge, a map, and a pictogram made of icons.
- Charts on the phone's list of things to change. The phone shows them; it changes words.
- A ready-made template with a chart in it, and a design made from words that uses one.
- A picture dragged from the list, or from the computer, onto a frame. Pick the frame, then click the picture.
- A picture moved or made bigger inside its frame on the page itself. Choose the part that shows does it in a box.
- A frame that holds a color or a graphic.
- Frames in the shape of a letter, a number, a phone or a torn edge, and a person's own frame shapes.
- A grid of the person's own layout, a gap or rounded corners set for a whole grid at once, and a grid that
  lays itself out again when a frame is removed. Each frame is resized on its own.
- Pictures swapped between two frames by dragging one onto the other.
- A ready-made template with frames in it, and a design made from words that uses a grid.
- Frames on the phone's list of things to change. The phone shows them; it changes words.
- A person's own graphics, brought in as an SVG, and graphics drawn by AI.
- Drawn pictures of things (a house, a van, a cake) and people. The graphics are decoration; an icon or a free
  photo shows a thing.
- A graphic's line made thicker or thinner, its parts moved, or one part's color alone. It has up to three
  colors, and that's all that's set.
- A gradient or a pattern in a graphic, and a graphic that repeats to fill a page.
- Graphics on the phone's list of things to change. The phone shows them; it changes words.
- Words along a path drawn by hand, and words warped into a shape (letters stretched to fill a flag or a bulge).
  Curved and wavy words turn each letter; they don't change its shape.
- Curved and wavy words both at once: waves that go round a ring.
- More than one effect on the same words, and an effect on part of a box of words.
- An effect's tile showing it as it's tuned. A tile shows the effect as it first comes.
- A ready-made look put on words already on the page, and a business's own looks, kept to use again. A look adds
  new words; copy a box of words to use its settings again.
- Looks that pair a heading with a line under it, as one thing.
- Picking which pages change size, other than all of them or the one showing. Change one at a time.
- A page's size changed by dragging the paper's edge, and turning a page on its side with one button. Type the
  size the other way round.
- Change size moving things about for a very different shape. It leaves room, and the person moves them.
- Print edges for some pages of a PDF and not others. With a page in inches among them, every page gets them.
- A group's own angle and size, remembered: a group is a mark on each thing, so its angle is its bottom thing's
  and its box is always straight on the page.
- Snapping while several things are resized or turned, and snapping to an even gap between things.

- Lines with arrowheads, and shapes with words inside them that move as one. A shape and a box of words can be
  grouped.
- Rounded corners on a drawn shape, and a star with more or fewer points. Each is one outline.
- A person's own shape, drawn with a pen or brought in as an SVG.
- Trying a color, a size or an effect on the page before it's kept, the way a font is tried. An effect's tile
  shows it in small.
- The right-click menu on the pages strip, in Layers, and on the phone.
- A dragged box that picks only what's wholly inside it.
- The numbers in the panel following a drag as it happens. The label on the page does; the panel catches up when
  the drag ends.
- Typed sizes, places and angles for several things at once. One thing picked has them.
- A lock for a thing's size alone, and a hold the Assistant's own steps respect. Its steps place by numbers.
- The Assistant fitting a box to its words exactly, and Fit box to words for the height of a box: words already
  stand as tall as their lines need.
- Posts (the Content Creator) and the email builder using the heading font, the more colors or the more logos.
  They read the kit's main color, font and logo.
- Following one of the kit's more colors, so a design changes when that color does. They're kept as picked.
- Bringing older designs' headings over to the heading font in one go. A person sets each, or starts a new design.
- Naming a color or a logo ("Dark blue", "White mark"). They're shown as they look.
- The brand kit on the phone.
- The Assistant making a design into an email. It reads a design's words and writes a campaign's email in blocks
  itself; Make it an email and Use a design are the person's, in the browser.
- The Assistant picking a weight other than regular or bold, and seeing the page: it places by numbers.
- A design made from words with more than one picture a page, or in a layout of the person's own. It's a start to
  finish by eye in the editor.
- AI words for a whole page at once, or in another language than the page's.
- Putting a design on a customer from the customer's own page. It's asked from the editor.
- Words kept as words in a PDF, and print colors (CMYK). A PDF's pages are pictures at 300 dots an inch.
- Print edges on a file the worker draws. They're in the browser's Download.
- Ready-made templates of more than one page.
- An italic the worker draws when Google has none for that font: it falls back to upright.
- Ready-made templates with photos in them, and ones made for more lines of work than the trades' yard sign.
- Searching the ready-made templates by a word. There are 42, sorted by kind.
- Following one of the kit's shades from the editor. A person can set a thing to the brand color itself; the soft
  and deep shades come only on a ready-made template.
- A QR code picked from a list of the business's booking pages, forms and review page, and counting its scans.
- Free photos in the ready-made templates, and searching them by color.
- Cropping by eye for the Assistant: it crops to a shape around the picture's middle.
- More than one effect on a box of words.
- Changing part of a picture with AI: taking one thing out of a photo, or making a photo wider.
- Removing the background of a free photo or the logo. Only a picture in Your pictures.
- Telling someone who left the editor that their picture is ready. It's in Your pictures when they come back.
- The price list naming a design's picture. A picture made here is charged as `ai.image`, which the Balance page's
  price list calls "A photo-style picture the AI makes for a post" (`packages/core/src/queries/wallet.ts`), and a
  background removed as `ai.cutout`, which that list doesn't show yet. Change those words and add that line when
  Design Studio is offered, not before: they'd name a thing nobody can see yet.
- On the phone: starting a design, the editor, pictures, pages, templates and earlier versions. Sharing a PDF, or
  every page at once. Pinching the picture bigger. Asking before leaving with words typed and not saved. Designs
  with no signal.
- Ticking companies, leads or records in Make one for each customer. The Assistant puts one on each of those.
- A list read from a spreadsheet, and blanks for details a business keeps in fields of its own.
- A picture or a QR code of each customer's own. A blank is words.
- More than 100 at a time, more than 200 pages in one download, and print edges on the PDF for many.
- Sending each customer their copy by email or text in one go. A campaign email fills its own blanks.
- Blanks filled in a plain Download, in Save to Your pictures or on the phone, and ready-made templates that come
  with blanks.
- Telling the person when every file is on its page. Each shows on its customer's timeline as it lands.
- Everyone uploading pictures. Adding to Your pictures is for people who may change how the business's pages look
  (core's `canAddPictures`), and so is Save to Your pictures. Anyone else designs with the pictures already there
  and downloads the file.
- Reusable email templates in Campaigns. Core has none: a newsletter is kept as a design template, and made into
  each month's campaign email with Make it an email or Use a design.
- Words laid over a photo staying words in an email. Outlook can't show words on a picture, so that part of a design
  stays a picture.
- Two people in one design at once. The second to save is asked to reload.
