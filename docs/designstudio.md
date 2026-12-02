# Design Studio

An add-on (`design`) where a business makes its own flyers, social posts, newsletters, business cards, postcards,
posters and signs, in its own brand. A person picks a size, puts words, pictures and shapes on the page, and downloads
a picture or a PDF to post or print. Or they start from a ready-made template that already wears their logo, color,
font and details. A design holds up to 12 pages, keeps its earlier versions, and goes on a customer's page as a
file. Any design can be saved as a template of their own, and the next one started from it.

The owner's decisions and the build order are in `HANDSFREEOS_DESIGN_STUDIO_IMPLEMENTATION_PLAN.md`. Built: part 1,
the editor; part 2, the ready-made templates and following the brand kit; part 3, pages, PDF, earlier versions
and files the worker draws; and part 4, the Assistant making and changing designs, and AI words. The add-on is in
`development`,
offered to nobody; staff give it to a business from Admin → Businesses. It is free, and nothing adds it for a
business.

## Where things are

| What                                                            | Where                                                                                |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| The manifest: permission, kind of record, events, menu          | `packages/core/src/addons/design/manifest.ts`                                        |
| The tables (and their Drizzle mirror)                           | `supabase/migrations/…_addon_design.sql`, `…_design_pages_versions.sql`, `tables.ts` |
| The ready sizes, a size typed in, and how big a file comes out  | `sizes.ts` (pure; the web, the server and the worker all use it)                     |
| The drawing: its shape, its limits, fonts and a thing's name    | `doc.ts` (pure)                                                                      |
| Lining up, snapping, where a new picture goes, and zoom         | `layout.ts` (pure)                                                                   |
| New words, pictures, shapes and pages, and changing a drawing   | `things.ts` (pure)                                                                   |
| Drawing a thing, and laying a page out off-screen               | `nodes.ts` (pure; whoever draws hands the engine in)                                 |
| A design as a PDF, with a print shop's edges                    | `pdf.ts` (pure; whoever makes the file hands the writer in)                          |
| Following the brand kit: its colors, and catching a drawing up  | `brand.ts` (pure)                                                                    |
| The ready-made templates, and their words by line of work       | `starters/` (pure; read only by the server)                                          |
| The pages' words, and every refusal's                           | `words.ts`                                                                           |
| The pages' names in the side menu                               | `pages.ts`                                                                           |
| Shapes and limits of what's sent                                | `schemas.ts`                                                                         |
| Starting, renaming, saving, copying, templates, removing        | `ops/commands.ts`                                                                    |
| Bringing an earlier version back, and putting one on a record   | `ops/commands.ts`                                                                    |
| Reading: the lists, one design, its versions, the kit           | `ops/queries.ts`                                                                     |
| What they share (loading a design, the kit, checking)           | `ops/common.ts`                                                                      |
| A design made from words: the three looks, and what fits        | `compose.ts` (pure; read only by the server)                                         |
| Changing a drawing a step at a time, and reading it as a list   | `steps.ts` (pure; read only by the server)                                           |
| AI words: what's asked of the model, and what's offered back    | `write.ts` (pure)                                                                    |
| Where the Assistant finds each page                             | `ai-places.ts`                                                                       |
| The worker's half: the kit's catch-up, drawing, and AI words    | `apps/worker/src/addons/design/` (`draw.ts`, `files.ts`, `words.ts`)                 |
| The Designs and Templates pages, and New design                 | `apps/web/src/addons/design/`, routes under `a/design/`                              |
| Drawing a small picture outside the editor                      | `apps/web/src/addons/design/draw.ts`                                                 |
| The editor, its pages strip, AI words, Download and its dialogs | `apps/web/src/addons/design/editor/`                                                 |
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
  picture or a shape, each with a place, a size, a turn, how see-through it is and whether it's locked. The first
  layer is at the back. Every page and every thing has an id of its own across the whole drawing. `DesignDoc` (zod)
  is the only shape a save accepts, and it's checked again on the server.
- **Units.** A design to post is measured in pixels, and the page is exactly that many units. A design to print is
  measured in inches, and the page is 96 units an inch, so type sizes read like a document's.
- **Pictures.** A picture layer points at a picture in Your pictures, or at the brand kit's logo, by its path in
  Storage. A save refuses a path that isn't under the business's own id (`design_picture_not_yours`). Uploading a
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
  website, address, license number), Pictures (Your pictures, and upload), Shapes (a box, a rounded box, a circle, a
  line), Brand kit (the logo, the brand color, the brand font, the page's color) and Layers.
- **In the middle:** the page. Click a thing to pick it. Drag to move it; it snaps to the page's middle and edges
  and to other things. Drag a corner to resize, and the round handle to turn. Double-click words, or press Enter,
  to type over them.
- **On the right:** what can change about the thing picked, or the page's color when nothing is. A box of words
  starts with AI words (see "AI words").
- **Keys:** arrows nudge (Shift for a bigger step), Delete removes, Ctrl or ⌘ with Z, Y, C, V and D undo, redo,
  copy, paste and copy in place, Escape lets go.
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

A design holds up to 12 pages, all the design's own size: both sides of a card, a carousel's slides, a
newsletter's pages.

- **The strip under the page** shows each page as a small picture with its number. Pressing one shows it. Beside
  them: move earlier, move later, copy, remove (never the last one) and Add a page.
- **A new page starts on the paper of the one it comes after,** still following the brand kit where that one does.
  A copy has ids of its own.
- **A thing is added to the page that's showing.** Changing, moving and removing a thing find its page on their own
  (`things.ts`), so the rest of the editor never asks which page.
- **Undo covers pages too.** Removing a page says so, and Undo brings it back.
- **The small picture on Designs is the first page.** The card says how many pages when there's more than one.
- **The ready-made templates are one page each.**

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

## Getting a file

Download draws the file in the browser, from the same drawing the editor shows.

- **PNG** (sharpest), **JPG** (smaller) or **PDF** (every page in one file, at its real size). A design to post
  comes out at exactly its pixels. A design to print comes out at 300 dots an inch, or as many as fit under 16
  million pixels: a letter page is 2,550 × 3,300, and a poster comes out at 192 dots an inch. The dialog says the
  size before the download.
- **More than one page:** every page or the one showing. Several pictures come down as one zip file (`zip.ts`,
  stored, not squeezed: the pictures already are).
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

## In Your pictures

The editor's Save to Your pictures draws in the browser and uploads, as the person. Where nobody is at a browser,
the worker draws it.

- **`design.design.keep_picture`** (the Assistant's `design_keep_as_picture`, on a Confirm card) takes a design
  and a page, counted from 1. It checks the person could add a picture themselves (`design_keep_forbidden`), that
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
  - anything else (words over a photo, a turned thing, the logo, a circle) becomes a picture of that part of the
    page: drawn at twice its email size, kept in Your pictures with its words as the words read out for it.
    Gaps between rows become spaces, less the 12 pixels blocks leave under them. Past the 40-block limit, spaces go
    first, then the last rows become one picture.
- **Who can.** Anyone who uses Design Studio and manages campaigns (`workflows.manage`). A design with parts that
  become pictures needs someone who may add to Your pictures (core's `canAddPictures`); the dialog says so and who
  to ask. A design where nothing stays words is refused, with why (an email of only pictures often lands in spam).
- **Fonts.** An email asks for a design's Google font, which iPhones and Apple Mail show; Gmail and Outlook show a
  common one of its kind. The dialog says so before anything is made.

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
- **It waits on a Confirm card** that says the size, the look, what goes with it and what each page says. The new
  design opens in the editor, to finish by eye. `design.design.made` is the event.

## The Assistant changes a design

`design.design.change` (the Assistant's `design_change_design`) changes a drawing a step at a time, in place of
dragging things about the page.

- **It reads first.** `design_get_design` lists what's on every page, front first: each thing's id, what it is,
  its words or its shape, and where it is and how big, in the page's own units, with the page's size. A long
  design is cut to fit, saying how much was left off (`outlineToRead`).
- **A step does one thing** (`DESIGN_STEP_KINDS`): add words, a shape, a picture from Your pictures or the logo;
  change a thing (its words, font, size, bold, italic, underline, lining up, spacing, color, fill, outline,
  corners, place, size, turn, how see-through, lock, what it's in front of, where it lines up on the page); copy or
  remove a thing; add, copy, recolor, move or remove a page. A color or a font said as `brand` follows the brand kit.
- **Up to 40 steps in one change** (`DESIGN_STEPS_MOST`), done in order, **all or none.** A step that can't be done
  refuses the whole change with which step and why (`design_step_refused`): "Step 3: there's no thing with that id
  on this design…". A change that would leave something too far off the page is refused too
  (`design_change_wont_keep`).
- **It waits on a Confirm card** that lists what each step does, in words (`said`).
- **What was there is kept first,** as an earlier version ("As it was left"), every time. So Earlier versions can
  always bring it back.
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

## The Assistant

- **Runs on its own:** listing designs and templates, listing the ready-made templates (their keys, names, kinds
  and sizes, not the drawings), reading one design (its size, its pages, and everything on each page by id),
  listing its earlier versions, and writing a box's words a few ways (`design_write_words`).
- **Waits on a Confirm card:** starting a blank design, starting from a ready-made template or one of the
  business's own, making a whole design from words, changing one in steps, renaming, copying, saving as a
  template, bringing an earlier version back, putting a design on a customer as a PDF or a PNG, keeping one in
  Your pictures, and removing one.
- **Never:** saving a drawing, the small picture, one earlier version's drawing, and the editor's copy of the
  brand kit (`notForTheAssistant` in `server.ts`, with why).
- **Still only in the browser:** Make it an email and Use a design (the checklist's gap `design-3`). The worker
  could measure and draw one now, but drawing is a queued job, and a job has no way yet to tell the person how it
  ended ("nothing on this design can stay as words", say). See "Not yet".
- **It can't download to the person's computer.** Putting the PDF or PNG on a customer's page is its way to hand
  a file over.
- **`design.brand.follow` is the add-on's own work,** run by the worker as the system. No person and no Assistant
  runs it.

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
- **A size's key, a layer's `kind` and the drawing's `v` are kept in saved data,** in designs and in their earlier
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
- **Drawing is a queued job, one at a time.** Nothing draws a design inside a request, an action or the Assistant's
  turn: a command says what was asked for, and the `design.draw` job draws it.
- **Whoever keeps a design in Your pictures must be able to add a picture there themselves.** The worker keeps it,
  so the command checks `canAddPictures` before it asks.
- **Whoever puts a design on a record must be able to add a file there themselves.** The worker keeps the file,
  so the command checks `records.write` and that the record is theirs to see before it asks.
- **Screens branch on a refusal's `rule`,** never its words: `design_changed_elsewhere`, `design_too_big`,
  `design_picture_not_yours`, `design_size_needed`, `design_size_out_of_range`, `design_not_template`,
  `design_already_template`, `design_remove_forbidden`, `design_starter_gone`, `design_version_gone`,
  `design_attach_forbidden`, `design_attach_gone`, `design_attach_template`, `design_picture_gone`,
  `design_step_refused`, `design_change_wont_keep`, `design_keep_forbidden`, `design_page_gone`,
  `design_words_ask_needed`, `design_words_needed`.
- **Removing is for people who may archive records,** and the Assistant asks first. Nothing deletes a design for
  good.
- **Saves stay quiet.** Don't emit an event on every save, and don't make the editor save more often than every 5
  seconds.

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

## Not yet

- The Assistant making a design into an email. It reads a design's words and writes a campaign's email in blocks
  itself; Make it an email and Use a design are the person's, in the browser.
- The Assistant picking a weight other than regular or bold, and seeing the page: it places by numbers.
- A design made from words with more than one picture a page, or in a layout of the person's own. It's a start to
  finish by eye in the editor.
- AI words for a whole page at once, or in another language than the page's.
- Putting a design on a customer from the customer's own page. It's asked from the editor.
- Words kept as words in a PDF, and print colors (CMYK). A PDF's pages are pictures at 300 dots an inch.
- Print edges on a file the worker draws. They're in the browser's Download.
- Pages of different sizes in one design, and ready-made templates of more than one page.
- An italic the worker draws when Google has none for that font: it falls back to upright.
- Ready-made templates with photos in them, and ones made for more lines of work than the trades' yard sign.
- Searching the ready-made templates by a word. There are 42, sorted by kind.
- Following one of the kit's shades from the editor. A person can set a thing to the brand color itself; the soft
  and deep shades come only on a ready-made template.
- Cropping a picture, grouping, icons, QR codes, stock photos, pictures inside shapes and word effects: part 5.
- AI pictures, removing a background, and Make it another size: part 6.
- The phone app: part 7. Designs are on the web only, and the Assistant says so.
- A bigger brand kit, and many designs from a list: parts 8 and 9.
- Finding a design by the words on it. Designs are found by name, as records, in Search everything. The add-on
  doesn't answer `manifest.search` yet.
- Everyone uploading pictures. Adding to Your pictures is for people who may change how the business's pages look
  (core's `canAddPictures`), and so is Save to Your pictures. Anyone else designs with the pictures already there
  and downloads the file.
- Reusable email templates in Campaigns. Core has none: a newsletter is kept as a design template, and made into
  each month's campaign email with Make it an email or Use a design.
- Words laid over a photo staying words in an email. Outlook can't show words on a picture, so that part of a design
  stays a picture.
- Two people in one design at once. The second to save is asked to reload.
