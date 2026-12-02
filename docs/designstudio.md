# Design Studio

An add-on (`design`) where a business makes its own flyers, social posts, newsletters, business cards, postcards,
posters and signs, in its own brand. A person picks a size, puts words, pictures and shapes on the page, and downloads
a picture to post or print. Or they start from a ready-made template that already wears their logo, color, font
and details. Any design can be saved as a template of their own, and the next one started from it.

The owner's decisions and the build order are in `HANDSFREEOS_DESIGN_STUDIO_IMPLEMENTATION_PLAN.md`. Built: part 1,
the editor, and part 2, the ready-made templates and following the brand kit. The add-on is in `development`,
offered to nobody; staff give it to a business from Admin → Businesses. It is free, and nothing adds it for a
business.

## Where things are

| What                                                           | Where                                                              |
| -------------------------------------------------------------- | ------------------------------------------------------------------ |
| The manifest: permission, kind of record, events, menu         | `packages/core/src/addons/design/manifest.ts`                      |
| The table (and its Drizzle mirror)                             | `supabase/migrations/20261027039200_addon_design.sql`, `tables.ts` |
| The ready sizes, a size typed in, and how big a download is    | `sizes.ts` (pure; the web and the server both use it)              |
| The drawing: its shape, its limits, fonts and a thing's name   | `doc.ts` (pure)                                                    |
| Lining up, snapping, where a new picture goes, and zoom        | `layout.ts` (pure)                                                 |
| New words, pictures and shapes, copies, and changing a drawing | `things.ts` (pure)                                                 |
| Following the brand kit: its colors, and catching a drawing up | `brand.ts` (pure)                                                  |
| The ready-made templates, and their words by line of work      | `starters/` (pure; read only by the server)                        |
| The pages' words, and every refusal's                          | `words.ts`                                                         |
| The pages' names in the side menu                              | `pages.ts`                                                         |
| Shapes and limits of what's sent                               | `schemas.ts`                                                       |
| Starting, renaming, saving, copying, templates, removing       | `ops/commands.ts`                                                  |
| Reading: the lists, one design, small pictures, the kit        | `ops/queries.ts`                                                   |
| What they share (loading a design, the kit, checking)          | `ops/common.ts`                                                    |
| Where the Assistant finds each page                            | `ai-places.ts`                                                     |
| The worker's half: the catch-up when the brand kit changes     | `apps/worker/src/addons/design/`                                   |
| The Designs and Templates pages, and New design                | `apps/web/src/addons/design/`, routes under `a/design/`            |
| Drawing a small picture outside the editor                     | `apps/web/src/addons/design/draw.ts`                               |
| The editor                                                     | `apps/web/src/addons/design/editor/`                               |
| The Assistant's checklist for its screens                      | `packages/core/src/assistant/ledger/design.json`                   |
| The screen boards the owner reviewed                           | `design/designstudio/`                                             |

## How it works

- **A design is a record.** Each is a record of the add-on's kind `design_design`, so its name, timeline, tasks,
  files and search are core's. One row in `addon_design.designs` holds the rest: its size, its drawing (`doc`), its
  `revision`, its small picture, and who made and last changed it.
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
- **The drawing.** `doc` is `{ version, pages: [{ background, layers }] }`. A layer is words, a picture or a shape,
  each with a place, a size, a turn, how see-through it is and whether it's locked. The first layer is at the back.
  `DesignDoc` (zod) is the only shape a save accepts, and it's checked again on the server.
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
  the zoom, and Download.
- **On the left:** Words (a heading, a subheading, body words, and the business's own details: name, phone,
  website, address, license number), Pictures (Your pictures, and upload), Shapes (a box, a rounded box, a circle, a
  line), Brand kit (the logo, the brand color, the brand font, the page's color) and Layers.
- **In the middle:** the page. Click a thing to pick it. Drag to move it; it snaps to the page's middle and edges
  and to other things. Drag a corner to resize, and the round handle to turn. Double-click words, or press Enter,
  to type over them.
- **On the right:** what can change about the thing picked, or the page's color when nothing is.
- **Keys:** arrows nudge (Shift for a bigger step), Delete removes, Ctrl or ⌘ with Z, Y, C, V and D undo, redo,
  copy, paste and copy in place, Escape lets go.
- **New words go under the lowest words already on the page**, so a heading, a subheading and body words added one
  after another don't land on top of each other.
- **Undo is the drawing before.** Every change answers a new drawing (`things.ts`), and the editor keeps the last 100. Changes to one thing within 1.2 seconds are one step, so dragging a slider is one undo.

`stage.ts` is the only file that talks to Konva. It builds the nodes from a drawing, for the editor and for a file
alike (`drawFile`), which is why a download matches the screen.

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

- **PNG** (sharpest) or **JPG** (smaller). A design to post comes out at exactly its pixels. A design to print
  comes out at 300 dots an inch, or as many as fit under 16 million pixels: a letter page is 2,550 × 3,300, and a
  poster comes out at 192 dots an inch. The dialog says the size before the download.
- **Save to Your pictures** keeps the finished design in the business's library, where a campaign email, a form or
  a booking page can pick it. It's shown to people who may add pictures there. The library keeps pictures at most
  `PICTURE_MAX_SIDE` on their long side, so a big print design is saved smaller than its download.
- **A newsletter by email:** use Make it an email (below), so its words stay words. Or save an Email header to Your
  pictures and put it at the top of a campaign email above the words and a button. An email that is only a picture
  often lands in spam, and the screens say so.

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

## The Assistant

- **Runs on its own:** listing designs and templates, listing the ready-made templates (their keys, names, kinds
  and sizes, not the drawings), and reading one design (its size, the words on it and its link).
- **Waits on a Confirm card:** starting a blank design, starting from a ready-made template or one of the
  business's own, renaming, copying, saving as a template, and removing one.
- **Never:** saving a drawing, the small picture, and the editor's copy of the brand kit (`notForTheAssistant` in
  `server.ts`, with why). The Assistant can't put words, pictures or shapes on a page yet; that is part 4, through
  operations made for it. Its checklist lists each of those items as an open gap (`design-1`, `design-2`). Make it
  an email and Use a design run only in the browser too (`design-3`): the Assistant can read a design's words and
  write an email in blocks itself, but can't make a design into one until the worker draws (part 3).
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
- **The catch-up never counts as a change.** `design.brand.follow` doesn't move the revision, the time or the
  person, and writes no event. Moving the revision would make an open editor's next save a conflict.
- **The templates stay off every signed-in page's weight.** The manifest imports only `manifest.ts` and
  `pages.ts`, and `schemas.ts` only the templates' kinds (`starters/def.ts`). The drawings reach the browser as
  data from `design.starter.list`, never as code.
- **The server never trusts a drawing.** Every save is parsed by `DesignDoc` and checked by `checkDoc`: its size,
  its count, and every picture's path.
- **A size's key, a layer's `kind` and the drawing's `version` are kept in saved data.** Never rename or reuse
  one. When the drawing changes shape, add a `dataMigrations` step and bump `dataVersion`; those run only on
  install, so a change to live drawings must also bring an old one up when it's read.
- **One copy of the drawing code.** Sizes, the drawing's shape, layout and what a new thing starts as live in core
  and are pure. The editor and a file are drawn by the same node-building code. A file is never drawn a second way.
- **Konva stays in `editor/stage.ts`,** and the editor stays behind `next/dynamic` with `ssr: false`. Nothing in
  core, the API or the worker imports it.
- **Screens branch on a refusal's `rule`,** never its words: `design_changed_elsewhere`, `design_too_big`,
  `design_picture_not_yours`, `design_size_needed`, `design_size_out_of_range`, `design_not_template`,
  `design_already_template`, `design_remove_forbidden`, `design_starter_gone`.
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

## Not yet

- A "Changed" time that only a person's change moves. The commands set `updated_at` themselves, but the table's
  trigger stamps it on every write, the brand kit's catch-up and a small picture included. Dropping that trigger
  (`designs_updated_at`) is a database change, so it goes with part 3's migration.
- Ready-made templates with photos in them, and ones made for more lines of work than the trades' yard sign.
- Searching the ready-made templates by a word. There are 42, sorted by kind.
- Following one of the kit's shades from the editor. A person can set a thing to the brand color itself; the soft
  and deep shades come only on a ready-made template.
- More than one page, PDF with print edges, see-through PNG, earlier versions, attaching a design to a customer or
  a job, and Content Creator picking from Your pictures: part 3.
- The Assistant making or changing a drawing, and AI words: part 4.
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
