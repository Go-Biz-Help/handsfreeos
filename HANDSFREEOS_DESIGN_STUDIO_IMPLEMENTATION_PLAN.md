# Design Studio: the plan

A new add-on, **Design Studio** (id `design`, in Marketing): an editor where a business makes its own flyers, social
posts, newsletters, business cards, postcards, posters and signs, in its own brand. Asked for by the owner on 1 Dec
2026:

> Research the features of Canva and a plan on building a replica as an add-on in HandsFreeOS. Come up with some
> names that we can choose for the add-on as well. It will be a free add-on but not installed by default.

The rules and what's built are in `docs/designstudio.md`. The screen boards the owner reviewed are in
`design/designstudio`. The research this plan came from (what Canva offers, with its sources) is in the project's
"Design add-on: Canva research and build plan" document.

## Decisions (the owner, 2026-12-01)

| Question                        | Answer                                                                                                                                                                                                                                       |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. The name                     | **Design Studio.** Plain, and it matches how the other add-ons are named. "AI" stays out of the name until the AI parts ship.                                                                                                                |
| 2. The price                    | **Free, and not added by default.** An owner or admin adds it from the Add-ons page once it's offered. Nothing installs it for a business.                                                                                                   |
| 3. Screens before code          | **Yes.** Eight boards were drawn and reviewed first (`design/designstudio`).                                                                                                                                                                 |
| 4. Where to start               | **Part 1, the editor**, as one pull request. The add-on stays hidden from every business until the owner says.                                                                                                                               |
| 5. Newsletters and templates    | **It must work for newsletter templates** (a customer asked: "We can use this for templates, right?"). Part 1 carries a Newsletter size, an Email header size, and the business's own templates.                                             |
| 6. Its own name, look and words | **Nothing of Canva's:** no name close to it, no "Magic" feature names, no templates or screens copied from it. See "Staying clear of Canva".                                                                                                 |
| 7. Nothing advertised early     | **The website and the Add-ons page name it only when it's built and the owner says.**                                                                                                                                                        |
| 8. A design as an email         | **"Turn any design into an email"** (picked on a card, 1 Dec): Make it an email turns a design into a campaign email whose words stay words and buttons stay buttons, stacked in rows. See "A design as an email" in `docs/designstudio.md`. |

Picks the build follows until the owner changes them:

| Choice                           | The pick                                                                                                 | The other way                                   |
| -------------------------------- | -------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| When it goes on the Add-ons page | After part 3, when the first version is whole                                                            | After part 1, to get early use                  |
| Who can use it                   | Everyone in the business makes designs. Owners and admins remove them                                    | Owners and admins only                          |
| What AI extras cost              | The usual usage price from the business's balance (a photo-style picture is 9¢ in Content Creator today) | A few free each month, paid for by HandsFreeOS  |
| Stock photos                     | Unsplash, from part 5 (picked 2 Dec 2026). Pexels and Pixabay belong to Canva, so not those              | None, or Pexels                                 |
| The phone app                    | See, share and change words, in part 7                                                                   | A full editor on the phone, a much bigger build |
| Two people in one design at once | Left out. One person changes a design at a time                                                          | Built later, if businesses ask for it           |

## What it is, and what it isn't

- **What it is.** A person picks a ready size or a template, changes the words and pictures, and downloads a file or
  uses the design in HandsFreeOS. Templates arrive already in the business's logo, color, font and details.
- **What it isn't.** No video, animation, presentations, documents, whiteboards or websites: each is a product of
  its own. No ordering prints: the file goes to any print shop. No posting to social networks: that is Content
  Creator's job. No bringing in Canva files or templates.
- **Where it can beat Canva for our customers.** No setup, because templates fill themselves from what HandsFreeOS
  already knows. A design belongs to the business's records, shows in search and can carry a task. A finished
  design is one press away from a campaign email, a form or a booking page.

## How it fits

- **Started with the generator** (`pnpm addon:new design`), in `development`, offered to nobody.
  `billing: { model: 'free' }`.
- **One row in the side menu,** named after the add-on, with Designs and Templates popping out. The editor opens
  full screen from a design.
- **A design is a record** of the add-on's kind `design_design`, so search, tasks, files and timelines work on it
  unchanged. Its drawing sits in the add-on's own table, `addon_design.designs`.
- **Every change is a command.** Saving as the person works is paced, and its event is told once a sitting, so
  history isn't flooded.
- **The drawing engine is Konva** (MIT license, no key). It runs in the browser only.
- **It builds on what's there:** the brand kit, Your pictures, the brand kit's Google fonts, records, and the
  Assistant. A finished design reaches emails, forms and booking pages through core's Your pictures.
- **It never touches another add-on.** Content Creator learns to pick a post's picture from Your pictures in part
  3, in its own code.
- **The Assistant** lists and reads designs on its own. Starting, renaming, copying, templates and removing wait
  on a Confirm card. Removing archives, and never deletes.
- **AI words and pictures** (parts 4 and 6) count as the add-on's use and come out of the business's balance. A
  photo library is a provider, so its key lives in the worker.

## The parts

Each part is its own pull request, and carries the usual: the Assistant can do what the screen does (coverage and
the checklist), tests, the API client refreshed, and `docs/designstudio.md` kept true. Migrations are numbered above
the newest file and go to the live database before the merge.

1. **The editor (built).** The add-on's shell, the Designs page, New design with the ready sizes and a size of your
   own, words, pictures and shapes, move, resize, turn, snap, line up, layers, lock, copy, undo and redo, saving as
   you go, and PNG and JPG download. Brought forward for newsletters: the Newsletter and Email header sizes, Save
   as a template, the Templates page with Use this template, and Save to Your pictures.
2. **Templates (built).** About 40 ready-made starters, sorted by the business's line of work, that fill from the
   brand kit and the business's details. Layers that follow the brand kit ("brand color", "brand font", "logo"), so
   changing the kit changes every design that still follows it.
3. **Files and pages (built).** PDF with print edges, see-through PNG, more than one page (a two-sided card, a carousel, a
   newsletter of several pages), earlier versions, and attaching a design to a customer or a job. Content Creator
   learns to pick a post's picture from Your pictures. The worker draws these files.
4. **The Assistant and AI words (built).** Make a design from a sentence, and change what's on one, through operations
   made for it. Write or rewrite the words in a box.
5. **More to add (built).** Cropping, grouping, icons, QR codes for the business's own links, free stock photos,
   pictures inside shapes, and word effects. Finding a design by the words on it (`manifest.search`).
6. **AI pictures (built).** Make a picture, remove a background, and Make it another size.
7. **Phone (built).** See and share designs, and change their words.
8. **Bigger brand kit (built).** More colors, a heading font and more logos. Built in core, so forms, emails and
   posts can use them too.
9. **Many at once (built).** One design filled for each of many customers, companies, leads or records.

Parts 1 to 3 make the first version a business can use. The owner decides when it goes on the Add-ons page.

### Round 2: the owner's notes (2 Dec 2026)

With all nine parts live, the owner used the editor and sent eleven notes: show the angle when turning; videos,
with animations and audio; resize the whole design, to a ready size or one typed in; group things; lock a thing;
pages of different sizes in one design; the AI teammate makes a design both it and the person can edit; show a
thing's size while resizing, type a size, lock its shape, lock X or Y and the angle; more shapes; fonts that
preview on hover and change only on a click; and a button that fits a box to its words.

Group, Lock, a copy in another size and the Assistant making and changing designs were already built, so
this round makes them easier to find and fills what's missing. The owner picked "merge each when green" for these
parts.

10. **Size and place (built).** The angle shown while turning and the size while resizing, typed width, height, X,
    Y and angle, Keep shape, a lock for X, Y and the angle, and Fit box to words.
11. **Picking and more to pick from (built).** Drag a box to pick several things, a right-click menu with Group
    and Lock, click a locked thing to pick it and unlock it, 16 more shapes, and a font list that previews on hover.
12. **Sizes (built).** Change a design's own size in place, and pages of different sizes in one design.

The same day the owner sent a second batch: more kinds of things to add, several of each (shapes, graphics,
animations, photos, videos, audio, charts, forms, sheets, tables, frames, grids, mockups, 3D), animations for
words, more effects for words, and more animations. They came as pictures of another tool's lists. Those say what
to cover, never how it looks or what it's called ("Staying clear of Canva", below). With the notes still open
from the first batch, the order is:

13. **More for words (built).** Eight more word effects, each on a tile that shows it, and twelve ready-made
    looks. Our own names and our own drawing of each. Curved words come next, as their own part.

    13b. **Curved and wavy words (built).** Words bent into an arch, a dip or a full ring, and anywhere in between,
    or set along waves. The owner asked for the full circle and the waves while it was being built.

14. **Graphics (built).** 59 small drawings of our own in six kinds, each in up to three colors: seals and
    labels, ribbons and banners, lines and dividers, backdrops, doodles, and borders and wreaths. Drawn here by
    code, like the shapes; nothing brought in.

    14b. **Frames and photo grids (built).** A shape that waits for a picture and cuts it to itself, in every shape
    we draw but a line, and 14 layouts of them for a collage.

15. **Charts (built).** Ten kinds of our own, drawn from the names and numbers a person types or pastes in:
    columns, bars, a line, an area, a pie, a donut and a funnel for a few numbers, and a bar, a ring and dots
    that are part full for one.

    15b. **Tables (built).** Rows and columns of words typed on the page, in ten ready-made looks: a price list,
    opening hours, what's in each package. With it, Show sizes in: a switch between inches and pixels for the
    sizes of things, which the owner asked for while it was being built.

16. **Animations (built).** Twenty ways for a thing to come in and go out, five of them for words alone, eight
    things to do while it shows, six ways for one page to give way to the next, and Play, which shows the design
    moving on the page itself.

    16b. **A video to download (built).** Download makes an MP4 of the design playing, in the browser, from the
    same pictures Play shows.

    16c. **Sound on a design (built).** One sound of the business's own under the whole design, heard in Play
    and in the video. The file is kept with the design's own files.

17. **A timeline.** From the owner's note of 3 Dec 2026: when each animation starts, how long it lasts and its
    ramp; when the sound starts and ends, how loud it is and how long it fades in and out; and a song's beats
    marked on a timeline, to time things to.

    17a. **Exact timing (built).** Every one of those times as a number in a box under Motion, a ramp for each
    thing, and the sound's start, end and fades.

    17b. **The timeline itself (built).** The pages, each thing's coming in and going out, and the sound as
    blocks to drag along it.

    17c. **The music's beats (built).** Found in a song, marked on the timeline, and something a drag lines up
    with.

18. **Motion on the right (built).** From the owner's note of 3 Dec 2026: Motion isn't a column on the left. It's
    the second of two tabs along the top of the panel on the right, where a thing's colors and size are. Built
    before 17c, at the owner's ask.

On 3 Dec 2026 the owner picked what comes next, all four of what was offered ("all 4"):

19. **Your own video clips (built).** A clip from the computer on a page, cut to the part that matters, playing
    in Play and in the video.
20. **Stock videos and music.** A library to pick from. Which one is the owner's pick, on its own card: nothing
    is bought or signed up for before it. Never Pexels or Pixabay.
21. **Mockups.** A design shown on a shirt, a mug, a yard sign or a truck door, on base pictures we draw.
22. **3D shapes and words.** Depth, a turn and a shadow, drawn by us.

Then, each after the owner's picks: whether forms and sheets belong in a design at all, and AI designs (what's
missing from what the Assistant makes and changes today).

## Part 1 as built

- **Where it differs from the first plan.** The browser draws the downloaded file, from the same code that draws
  the editor, so the file matches the screen with no queue; the worker draws files from part 3. It saves at most
  every 5 seconds (the plan said 10), with history told once a sitting. The business's own templates and Save to
  Your pictures came forward from parts 2 and 3.
- **For a newsletter.** Start from Newsletter (a letter page to print or attach) or Email header (the picture at
  the top of a campaign email). Save it as a template, and next month press Use this template. Save to Your
  pictures puts the finished picture where a campaign email can pick it.
- **What it found in core.** Campaigns has no reusable email templates, so the picture is picked again in each
  campaign. An email of only a picture often lands in spam, and the screens say to put words and a button under
  it. Adding to Your pictures is for people who may change how the business's pages look, so other people design
  with the pictures already there.
- **Still to come for the Assistant.** It can't put words, pictures or shapes on a page until part 4. Its checklist
  holds those items as open gaps.
- **A design as an email (after part 1, the owner's pick of 1 Dec).** The owner asked whether "the picture could be
  converted to an html template for email so it's not picture only". Make it an email (in the editor) and Use a
  design (in a campaign's email) read a design into a campaign email's blocks; campaign emails gained words' size,
  colour and font, button colours, bands of colour and columns so the email keeps the design's look. Words over a
  photo stay part of the photo, because Outlook can't show words on a picture.

## Part 2 as built

- **42 ready-made templates,** drawn by us as code: 8 flyers, 7 newsletters and email headers, 18 social posts, 3
  business cards, 3 postcards, and a poster and 2 yard signs. Each arrives in the business's logo, color and font,
  with its phone, website and address, and words for its line of work.
- **Following the brand kit.** Everything on a template in the brand's color or font follows the kit, and so does
  anything a person sets to the brand color or font in the editor. Change the kit, and those designs change with
  it. A design from part 1 follows nothing until a thing on it is set to the brand color again.
- **Where it differs from the first plan.** The templates are code, not rows: no migration, and every business
  gets a new one the day it ships. Their pictures are drawn in the browser. Nobody marks a layer by hand: the kit's
  own color or font follows, any other doesn't.
- **What's left for later parts.** Templates with photos (part 5's photo library), more templates made for one
  line of work, and following a shade of the brand color from the editor.

## Part 3 as built

- **Pages.** A design holds up to 12, all its own size, in a strip under the page: add, copy, move and remove.
  Designs says how many a design has.
- **Files.** Download has PNG, JPG and PDF, every page or the one showing (several pictures come as one zip), a
  see-through background for a PNG, and print edges for a PDF of a design in inches: an eighth of an inch past the
  cut, with marks at each corner.
- **Earlier versions.** The drawing each sitting left is kept, the newest 30. ⋯ → Earlier versions shows one and
  brings it back, keeping what was there first.
- **On a customer.** ⋯ → Put on a customer keeps the design as a PDF or a PNG on a customer or a company (and,
  through the Assistant, a lead or a record such as a job). The worker draws it, and it's under their Files and on
  their timeline in about a minute.
- **The worker draws.** The same drawing code as the editor, handed the same engine on the worker's own canvas,
  with fonts from Google as files. Core holds the one copy; the web and the worker each hand it their engine.
- **Content Creator** has From Your pictures in a post's sheet, in its own code.
- **Where it differs from the first plan.** The browser still draws a download; the worker draws what nobody is at
  a browser for. The Changed time is a new column (`changed_at`) rather than a dropped trigger. Attaching is asked
  from the editor, since core's customer pages have no slot for it. A PDF's pages are pictures.
- **For the Assistant.** It lists a design's earlier versions on its own, and brings one back or puts a design on a
  customer on a Confirm card. Changing a drawing, pages included, is part 4, which also closes keeping a design in
  Your pictures. Making one an email stays in the browser (see "Part 4 as built").

## Part 4 as built

- **A design from words.** The Assistant says a size and what each page says: a headline and, as wanted, a small
  line above it, a line under it, up to six points, an offer, what to do next and a picture from Your pictures. It
  comes out in one of three looks, in the brand kit's logo, color and font, with the phone and website along the
  bottom. What won't fit is left out and said. It opens in the editor to finish by eye.
- **Changing a design in steps.** The Assistant reads what's on each page by id, then adds, changes, copies or
  removes words, shapes, pictures, the logo and pages, up to 40 steps at a time, all or none. The design as it was
  is kept in Earlier versions every time.
- **AI words.** A box of words starts its panel with AI words: say what it should say and press Write, or Shorter,
  Longer, Friendlier, Punchier or Fix spelling. Up to three ways come back, and pressing one puts it in the box.
  It counts toward the business's daily AI limit and its balance.
- **The Assistant beside the editor.** Ask HandsFreeOS along the top opens it, the editor moves over, and what the
  Assistant changes shows on the page at once. Undo takes it back.
- **In Your pictures.** The Assistant keeps a page of a design in Your pictures. The worker draws it, and core has
  a new command (`picture.store`) for a picture the system made.
- **Where it differs from the first plan.** The model never places anything: we lay a made design out, and a
  change is steps with numbers. AI words is in the right-hand panel. Making a design an email stays in the
  browser: the worker can draw one only in a queued job, which can't yet tell the person how it ended.
- **Every change waits on a Confirm card.** Writing words a few ways runs on its own, since nothing is saved.

## Part 5 as built

- **Free photos, from Unsplash** (the owner's pick on a card, 2 Dec 2026). Pictures → Free photos searches them
  inside the editor. A photo stays at Unsplash's own address and is never copied; Unsplash is told when one is
  chosen; and who took it shows beside it. Off until HandsFreeOS's key is set in the worker (`UNSPLASH_ACCESS_KEY`).
  A new key may search 50 times an hour for everyone together until Unsplash approves it for more.
- **Icons.** 206 line icons from the set the app's own buttons use (Lucide, ISC license), found by a plain word,
  in the brand color.
- **QR codes.** For any link, with the business's website and phone number one click away. The code opens the
  link itself, so a printed one keeps working.
- **Cropping, and a circle.** Crop shows part of a picture without resizing it, free or held to a shape. Cut to →
  A circle is the first "picture inside a shape".
- **Picking several things, and groups.** Shift and a click, then move, resize, line up, copy or remove them as
  one. Group keeps them together.
- **Word effects.** Shadow, Glow, Outline, Hollow and Highlight, each with a color and how much.
- **Search everything finds a design by the words on it,** on any page, and says which words.
- **The Assistant does each of these** in its steps, and looks for free photos itself (`design_search_photos`).
  It crops to a shape around a picture's middle, since it can't see the page.
- **Where it differs from the first plan.** Other shapes to put a picture in wait until asked for. A QR code's
  link is pasted, not picked from a list of booking pages and forms: an add-on can't read those yet. No migration:
  everything new lives inside the drawing.

## Part 6 as built

- **Make a picture.** Pictures → Make a picture: what it should show, a shape (Square, Wide or Tall), and a button
  that says the price. OpenAI's image model draws it in about a minute while the person keeps working. It goes on
  the page and into Your pictures.
- **Remove background** (the owner's pick on a card, 2 Dec 2026: a cut-out service, fal.ai). On a picked picture
  from Your pictures. The real photo is kept and only its background is taken away; the new picture takes the
  first one's place on the page and is kept beside it in Your pictures. Off until HandsFreeOS's key is set in the
  worker (`FAL_KEY`).
- **Make it another size.** ⋯ → Make it another size makes a copy for another page: everything is made bigger or
  smaller together, and whatever reached an edge still does. No AI, and free.
- **What they cost.** A picture made is 9¢ from the business's balance, the price of `ai.image`, and a background
  removed is 3¢, the price of `ai.cutout` (it shipped at 9¢ and was given its own line the same day),
  charged once it's kept. One that fails is never charged.
- **The Assistant does each of these,** on a Confirm card that says the cost for the two that have one.
- **Where it differs from the first plan.** Remove background is its own service, not the image model. Make it
  another size is a rule, not AI. A picture is made in a job the editor reads the ask of. One migration: the table
  of asks.

## Part 7 as built

- **Designs, in More.** The business's designs with their small pictures, the last changed first, and a search by
  name. It needs signal: the phone keeps none of it.
- **One design.** A page of it as a picture, its other pages a press away, its size and who changed it last.
- **Share.** The page on screen goes as a sharp picture through the phone's own share sheet: a text, an email,
  Photos, Files or a printer.
- **Words.** Each box of words on the page, in the order it's read, to type over. Save words changes what the boxes
  say and nothing else, and Undo on the note that follows puts them back. What the design was is kept as an earlier
  version. A locked box is shown and left alone.
- **The worker draws for the phone.** A phone can't draw a design, so it asks the worker for a page as a picture
  (`design.page.draw`). It's drawn small, one at a time, and nothing is kept of it. A first page drawn this way
  also brings the design's small picture up to date.
- **It comes as an update to the app,** with no new build from the stores.
- **Where it differs from the first plan.** The worker draws while the phone waits, not in a queued job. Share
  sends a picture, not a PDF. Words are changed in a list under the picture, not by pressing them on the page. No
  migration, and nothing new to sync.
- **For the Assistant.** Nothing new to do: it already lists and reads designs and changes their words in steps.
  Its checklist has the phone's screens, and its places say what the phone has and what stays on the web.

## Part 8 as built

- **More colors.** Up to six beside the main one, in Settings → Workspace → Brand kit. They show wherever a color
  is picked: in the editor, and on a form's and a booking page's design. Buttons stay in the main color.
- **A heading font.** Headings on designs, forms, booking pages, invoices, estimates and documents to sign use it.
  Everything else stays in the brand's font. New headings and a template's bold words follow it, so changing it in
  Settings changes them all.
- **More logos.** Up to four beside the main one, like a white one for dark backgrounds or a small mark. The editor
  offers them. Any one that shows on white can be made the main logo. Pages and emails keep using the main logo.
- **The Assistant** sets the colors and the heading font, takes a logo off or makes one the main logo, and puts
  words in the heading font on a design. Uploading a logo stays a person's.
- **Where it differs from the first plan.** Only the main color and main logo are followed by designs; the others
  are offered and kept as picked. A white logo can be kept, though never as the main one. Posts and the email
  builder don't use the bigger kit yet. No migration, and nothing new on the phone.

## Part 9 as built

- **Blanks.** A box of words can hold a customer's own details: first name, last name, full name, email, phone,
  street address, city, state, ZIP code and company. They're added from Words → A customer's details, or from a
  box's own panel, and written the way a campaign email writes one, like `{{person.first_name}}`.
- **Make one for each customer.** From the editor's ⋯ menu: tick up to 100 customers, found by search, by
  Everyone, Clients or Leads, and by a tag. Each one's copy shows before anything is made, with a note saying who
  has nothing on file for a blank.
- **What comes out.** One PDF with a page for each, a JPG for each in one zip file, or a PDF under Files on each
  customer's page.
- **Nothing on file.** The blank leaves nothing behind, and an empty line is taken out, so an address with no
  street still reads right. `{{person.first_name | default:"neighbor"}}` writes something in its place.
- **Put on a customer** fills a design's blanks for that customer too.
- **As an email,** a design keeps the blanks a campaign fills, and leaves the others out.
- **The Assistant** puts a blank in a box's words and puts one design on each of many customers, companies, leads
  or records, on a Confirm card.
- **Where it differs from the first plan.** The list is customers ticked on screen, not a spreadsheet. The box
  ticks customers; companies, leads and records are the Assistant's. The browser draws the downloads and the
  worker draws the files on each page, through the job it already had. No migration, and nothing new on the phone.

## Part 10 as built

- **Said on the page.** Resizing shows the size under the thing, and turning shows the angle: "320 × 180",
  "2.5 × 1.25 in", "45°". Pixels on a design to post, inches on one to print.
- **Typed in the panel.** Width, height, X, Y and angle, at the top of the right-hand panel for the thing picked.
  A typed angle turns it about its middle.
- **Keep shape.** A box or a circle keeps its width and height in step, typed or dragged. Pictures, icons and QR
  codes always do.
- **A lock for X, for Y and for the angle.** Held left to right, a thing can't be dragged, nudged, lined up or
  snapped that way, and still moves up and down. With the angle held it can't be turned.
- **Fit box to words.** A box of words comes in to its widest line, with the words staying where they are.
- **The Assistant** sets the holds and Keep shape in a change, and reads them on each thing.
- **Where it differs from the notes.** A lock holds against moving by hand, not against a typed number: the box
  is greyed until the lock is opened. No migration, and nothing new on the phone.

## Part 11 as built

- **A box dragged on the page picks what it touches.** From empty paper, or from beside the page. Groups come
  whole, and Shift adds to what was picked.
- **A right-click menu.** Copy, Group or Ungroup, Lock, the four ways to bring a thing forward or send it back, and
  Remove. On empty paper: Pick everything and Paste. On a locked thing: Unlock.
- **A locked thing says so.** A click picks it, alone, with a small lock at its corner that unlocks it. The panel
  says it's locked, with Unlock beside it. Layers has a lock on every row.
- **Sixteen more shapes,** drawn here: a triangle, a right triangle, a diamond, a pentagon, a hexagon, an octagon,
  a star, a burst, an arrow, a two-way arrow, a chevron, a heart, a speech bubble, a plus, a slanted box and a
  trapezoid. Filled and outlined like a box. The Assistant adds one by its name.
- **A font list that tries before it changes.** Each font is written in its own letters. Resting on one shows the
  words on the page in it, and nothing changes until it's clicked. Typing finds a font by name.
- **Where it differs from the notes.** Grouping and Lock were already there, so this part made them easy to reach
  on the page rather than building them again. No migration, and nothing new on the phone.
- **Groups work like one thing** (the owner's two notes of 2 Dec, after trying it). Several things dragged
  together snap and show the guide lines. Picked together, or grouped, they have Size and place in the panel:
  a width, height, X, Y and angle to type, and the locks beside X, Y and the angle. A group that's locked stays
  one thing: a click picks all of it, and one lock unlocks it.

## Part 12 as built

- **Change size.** ⋯ → Change size, or the Size line in the panel with nothing picked. Pick a ready size or type
  one, then what gets it: the design itself (every page), only the page that's showing, or a copy.
- **The design itself changes at once,** and Undo takes it back. Everything keeps its place and is made bigger or
  smaller to fit, and backgrounds stretch to the new edges, as a copy in another size always did.
- **Pages of different sizes.** Each page may have a size of its own. The strip shows each in its shape, the panel
  says the size of the one showing, and a new page is the size of the page it comes after.
- **Every file comes out right.** A PDF's pages are each their own size, pictures in a zip are each their page's,
  and so are a file on a customer, one for each customer, earlier versions and the phone's picture.
- **A design's own size is its first page's,** on Designs, in search and on the phone.
- **The Assistant** changes a design's size in place, every page or one, with the tool that made a copy
  (`design_resize_design`, `copy: false`), on a card. What the design was is kept in Earlier versions first.
- **Where it differs from the notes.** Make it another size became Change size, with the copy as one of its three
  choices. No migration: a page's size is kept in the drawing, and a page that says none is the design's size.

## Part 13 as built

- **Eight more word effects:** Soft shadow, Solid shadow, Block, Trail, Color split, Neon, Sticker and Shifted
  fill, beside Shadow, Glow, Outline, Hollow and Highlight. Each has how much, and all but Hollow and Neon a color
  of its own.
- **Each effect is on a tile that shows it:** two letters in the picked words' own font and color, on the page's
  color. The tile is drawn by the same code as the page and the files, so it's what you get.
- **Ready-made looks.** Words → Ready-made looks: twelve of our own (Poster, Neon sign, Sticker, Elegant, Retro,
  Pop, Open letters, Marker, Speed, Color split, Raised, Misprint), each a font, a color and an effect that go
  together. One click adds its sample words, ready to type over. Four are in the brand color and follow the kit.
- **The same on screen, in a download, a PDF, a file on a customer and the phone's picture.** Depth stays solid
  however big the file, and see-through words never show their copies through the letters.
- **The Assistant** puts any effect on words (`effect`), and adds words in a look (`add_words` with `look`), on
  the card it already uses for changing a design.
- **Where it differs from the notes.** The notes' picture showed nine effects, a curve and twelve styles. Four of
  the nine were already here, so eight were added for the looks the first five couldn't make. The twelve looks
  are ours. Curved words are a part of their own: they change the box a thing fills. No migration.

## Part 13b as built

- **Curved words.** A Curve slider on a box of words: right arches them, left dips them, and all the way either
  side is a full ring, with anywhere in between. The box stays where it is, and words that fit still fit.
- **Wavy words.** A Wavy slider beside it: right for waves that rise first, left for waves that fall first, and
  How many waves from 1 to 8. More waves across the same words are lower ones, so letters stay readable.
- **Curved or wavy, never both.** Each slider takes the other off, and Straighten takes off either and gives back
  the box the words started in.
- **Letters never crowd.** On a curve they're spaced where they're closest together, so even a tight ring reads.
- **Everything else still works on them:** every effect, underline, lining up, more than one line, see-through,
  turning, snapping, typed sizes, groups, locks and Fit to words.
- **The same on screen, in a download, a PDF, a file on a customer and the phone's picture.** In an email they
  become a picture.
- **The Assistant** curves words (`curve`) and makes them wavy (`wave`, `waves`), on the card it already uses for
  changing a design.
- **Where it differs from the notes.** The notes' picture showed one Curve setting. The owner then asked for a
  full circle, anywhere in between, and wavy too, so there are two sliders. Letters are turned to follow the
  bend; they aren't stretched into a shape. No migration.

## Part 14 as built

- **Graphics, in the rail.** A list of 59, each tile the graphic itself. A word finds one ("ribbon", "seal",
  "arrow"), and a row of six kinds narrows it. Press one and it's on the page.
- **Six kinds.** Seals and labels (10), Ribbons and banners (6), Lines and dividers (11), Backdrops (11), Doodles
  (17), and Borders and wreaths (4).
- **Ours, every one.** Each is worked out by code in `graphics.ts`: outlines filled or drawn as lines. Nothing is
  traced or brought in, so there's no license to keep and nothing to load.
- **Up to three colors.** A new one comes in the brand color and follows the brand kit after. One with a second
  or third color (a seal's ring, bunting's flags, confetti) has a picker for each. A ribbon's folded tails are
  its one color made deeper, so one pick recolors all of it.
- **A thing like any other.** It moves, resizes, turns, snaps, locks, groups, fades, copies and takes a typed
  size. A seal or a wreath keeps its shape as it's resized, a ribbon or a line stretches, and Keep shape changes
  either.
- **The same on screen, in a download, a PDF, a file on a customer and the phone's picture.** In an email it
  becomes a picture.
- **The Assistant** adds one by its key or a word for what it shows (`add_graphic`), swaps one for another, and
  sets its colors, on the card it already uses for changing a design.
- **Where it differs from the notes.** The notes asked for several of each kind of thing, with a picture of
  another tool's list. Graphics is the first kind; the drawings, their names and their six kinds are ours. Frames
  and photo grids follow as part 14b. No migration.

## Part 14b as built

- **Frames, in the rail.** A frame in each of 19 shapes: a box, a rounded box, a circle and the 16 drawn shapes
  (a star, a heart, a hexagon). Press one and a pale shape is on the page, waiting for a picture.
- **Pick the frame, click a picture.** From Your pictures, the logo, a free photo or one the AI made. It's cut
  to the frame's shape and fills it. A double-click on an empty frame opens Pictures for it.
- **Never stretched.** A frame is whatever size and shape it's dragged to, and shows as much of its picture as
  fits, about the middle. Choose the part that shows moves that; Choose another picture swaps it; Take the
  picture out leaves the frame.
- **Photo grids.** 14 layouts, from two side by side to nine, with one-big-and-some-small ones between. A grid is
  its frames in a group: moved and resized as one, and filled by clicking pictures one after another.
- **Any picture can be cut to a drawn shape** too: Cut to offers the shapes beside Its box and A circle.
- **Things like any other.** Frames snap, lock, group, fade, copy, turn and take typed sizes. The pale shape is
  what a download shows for a frame left empty; its picture mark is on the working page only.
- **The same on screen, in a download, a PDF, a file on a customer and the phone's picture.** In an email a frame
  is part of a picture.
- **The Assistant** adds a frame or a grid, with pictures in them when it's told which (`add_frame`, `add_grid`),
  and fills, swaps and empties frames with the step it already has, on the card it already uses.
- **Where it differs from the notes.** The notes asked for several of each kind, with a picture of another
  tool's list. The frames are the shapes we already draw, and the layouts and their names are ours: nothing
  shaped like a phone, a letter or torn paper, which would each be a drawing brought in. No migration.

## Part 15 as built

- **Charts, in the rail.** Ten kinds, each tile a small picture of the chart. Seven for a few numbers: Column,
  Bar, Line, Area, Pie, Donut and Funnel. Three for one number: a Progress bar, a Progress ring and Progress
  dots ("72%", "9 of 10"). Press one and it's on the page with a few plain numbers to type over.
- **Names and numbers, in the panel.** A row for each, up to 12. Type them, add and remove rows, or paste rows
  copied from a spreadsheet and they fill the chart.
- **Ours, every one.** Each is laid out by code in `charts.ts` and drawn by the page's own pen. No charting
  library, so the editor, a download, a PDF and the worker's files are the same chart.
- **How it looks.** One color, or a color for each column, bar, slice or step from our set of ten. A pie, a
  donut and a funnel in one color are shades of it. Names and numbers each show or hide, "$" or "%" goes before
  or after the numbers, and the words have their own color, font and size.
- **In the brand.** A new chart comes in the brand color and the brand font and follows the brand kit after.
- **A thing like any other.** It moves, resizes, turns, snaps, locks, groups, fades, copies and takes a typed
  size. Made wider or taller it lays itself out again, words and all. Another kind takes its place and keeps
  the numbers.
- **The same on screen, in a download, a PDF, a file on a customer and the phone's picture.** In an email it
  becomes a picture.
- **The Assistant** adds a chart from the numbers it's given (`add_chart`), never from numbers of its own, and
  changes its numbers, kind, colors and what shows, on the card it already uses for changing a design.
- **Where it differs from the notes.** The notes asked for several of each kind of thing, with a picture of
  another tool's list. The kinds, their names and their colors are ours. Tables follow as part 15b. The numbers
  are typed or pasted, never read from the business's own figures. No migration.

## Part 15b as built

- **Tables, in the rail.** Ten ready-made ones, each tile a small picture of the table: a colored heading
  (plain, striped or boxed), simple lines, striped, boxed cells, in a box, no lines, names down the side, and a
  heading with names down the side. Press one and it's on the page with plain words to type over.
- **Typed on the page.** Double-click a cell, or press Enter with the table picked. Tab goes to the next cell
  and Shift+Tab back; Tab past the last cell adds a row. Enter goes down a row. Esc is done.
- **It grows with its words.** Words too long for their cell go onto more lines and the row grows. A table is
  never shorter than its words, so nothing is cut off. Every column gets the room its words need, and a column
  of prices isn't squeezed by a long description beside it.
- **Rows pasted from a spreadsheet** fill the cells from the one they're pasted in, and the table grows to hold
  them. Up to 20 rows of 8.
- **Rows and columns.** The panel adds one at the end or takes the last out; while a cell is typed in, a row
  under it or a column after it, or that row or column taken out.
- **How it looks.** The first row like the rest, in bold, or on a band of the table's color. The first column
  in bold. Striped rows. Lines: none, between rows, round every cell, or a box. Each column's words on the left,
  in the middle or on the right. One color, a color for its words, a font, and a size for its words.
- **In the brand.** A new table comes in the brand color and the brand font and follows the brand kit after.
- **A thing like any other.** It moves, turns, snaps, locks, groups, fades, copies and takes a typed size.
  Dragged by a corner it grows words and all; by a side it's wider or narrower and its words wrap again; by its
  bottom its rows are airier.
- **The same on screen, in a download, a PDF, a file on a customer and the phone's picture.** In an email it
  becomes a picture. Search everything finds a design by a table's words.
- **The Assistant** adds a table from the words it's given (`add_table`), never from words of its own, and
  changes its words, its look and its words' size, on the card it already uses for changing a design.
- **Show sizes in.** A switch at the foot of Size and place, and under the page's size: Pixels or Inches, at 96
  pixels to an inch. It changes what's read and typed and the size said beside a thing as it's resized, and
  nothing in the design. Each person's pick is kept in their own browser, one for designs to post and one for
  designs to print.
- **Where it differs from the notes.** The notes asked for several of each kind of thing, with a picture of
  another tool's list. The ten looks and their names are ours. A table's words are typed or pasted, never read
  from the business's own price list. No migration.

## Part 16 as built

- **Play, along the top.** The design plays on the page itself, from the page that's showing to the last, with
  pause, a bar to drag through it and Stop. Esc stops it.
- **Motion, in the rail.** With something picked: how it comes in, what it does while it shows, how it goes
  out, when it starts and how fast. Every way is a tile that plays itself under the pointer, and picking one
  plays that part of the page once.
- **Twenty ways in and out.** Fade, rise, drop, from the left or right, grow, settle, pop, bounce, spin, swing,
  flip, unfold, fly in and drift, and for words: typed, letter by letter, word by word, line by line and hop.
  Going out is the same ways backwards.
- **Eight things to do while it shows:** pulse, float, sway, turn, blink, shake, heartbeat and wobble.
- **The whole page at once.** With nothing picked, Everything comes in sets every thing on the page, one after
  another from the top down. Grouped things come in together.
- **Pages.** Each shows for five seconds unless it's given another time, 1 to 30, and can give way to the next
  by a fade, a slide, a push, a push up, a zoom or a wipe.
- **Stills are untouched.** A picture, a PDF, a file on a customer, an email and the phone show every thing in
  its place, as before.
- **The Assistant** sets all of it on the card it already uses for changing a design: how a thing comes in,
  goes out and moves, when and how fast; how long a page shows and how it turns; and a whole page coming in.
- **Where it differs from the notes.** The notes came with pictures of another tool's lists of animations.
  The ways, their names and how each moves are ours, worked out by sums of our own. No timeline and no
  keyframes: a thing says how it comes in and when. No migration. The video file is part 16b and sound is
  part 16c.

## Part 16b as built

- **Video, a fourth kind in Download.** The design playing, as a file: every page one after another, or the
  page that's showing alone.
- **An MP4,** which phones and feeds take, at the page's own shape: a post at its own pixels, a small page
  brought up to full HD and a big one brought down to it.
- **Made in the browser,** a picture at a time from the same film Play shows, so the file is what was watched.
  Nothing is sent anywhere, and the worker is never asked.
- **It says how far along it is,** and Stop gives it up. A ten-second post takes a couple of seconds to make.
- **Three minutes at most.** A longer design is told so, and what to do, before anything is made.
- **Where a browser can't make an MP4** it makes a WebM and says so first. Where it can make neither it says to
  use Chrome or Edge.
- **Where it differs from the notes.** The note asked for videos "because we will be introducing animations
  and audio". The video is here and sound is its own part, 16c: a sound has to be kept somewhere before a
  design can carry it. No migration.

## Part 16c as built

- **One sound under the whole design:** a jingle, a song or a voice, from a file on the person's computer. An
  MP3, M4A or AAC file, up to 25 MB and ten minutes.
- **Added under Motion, with nothing picked on the page.** Under it: how loud, where in the sound it starts,
  fading out at the end, and starting again when it runs out. The panel says what will happen when the sound
  and the design aren't the same length.
- **Heard in Play,** in step with the pictures, with a button to turn it off and on.
- **In the video,** mixed in the browser: the dialog says "with its sound". A page downloaded alone carries the
  part of the sound that's under it.
- **Kept as one of the design's own files,** where any record's files are. Removing the sound leaves the file,
  so undo, an earlier version and a copy all still play it.
- **The Assistant** reads a design's sound, changes how it's played and takes it off. It can't add one.
- **Where it differs from the notes.** The note said "animations and audio". This is one sound for the whole
  design, from the person's own file. A sound for each page, several at once, a recorded voice and a library
  of music are later; the library waits on the owner's pick of where the music comes from. No migration.

## Part 17a as built

- **How long, and when.** Under Comes in: Starts after, and Takes. Under Goes out: Starts after, and Takes. A
  time nobody typed is the way's own, and a small round arrow puts it back. Left alone, a thing still goes out
  just in time to be gone as its page ends.
- **Ramp:** Steady, Speeds up, Slows down, or Slow at both ends, each on a tile that plays itself. It means the
  same going out as coming in.
- **The sound:** Starts at (when in the design), From and To (which part of the sound plays), Fades in over and
  Fades out over, in seconds. A fade out nobody set is a second where the sound is cut short, and none where it
  plays to its own end.
- **Play and the video agree,** fades included: both ask core for how loud the sound is at each moment.
- **The Assistant** sets and reads every one of them.
- **Where it differs from the note.** The note asked for "some form of an editor" for timing. This is the
  numbers and their boxes; the timeline to drag them on is 17b, and the beat marks 17c. One ramp for a thing,
  not one each way. No migration.

## Part 17b as built

- **Timeline, beside Play,** opens it under the page: a ruler, a row for the pages, a row for the sound, and a
  row for each thing on the page that's showing.
- **Drag a block to change when it happens, or an end of it to change how long it takes.** A thing's coming in
  and going out are a block each. A page's right edge is how long it shows.
- **The sound** is a block with its own shape drawn in it: drag it to change when it starts, its edges to cut
  its start or its end, and the two round handles to set how long it fades in and out.
- **Things line up.** A drag lands exactly on the start or end of anything near, with a line to show it. Alt
  held puts it anywhere. Times are kept to a hundredth of a second now, so what lines up is exactly together.
- **Click or drag along the ruler** to see the design at any moment. A line shows the moment, and follows Play.
- **One drag is one step to undo.** Arrow keys nudge a block a tenth of a second.
- **Where it differs from the note.** The beat marks are 17c. It shows one page's things at a time, with every
  page in the Pages row. The Assistant doesn't drag: it sets the same numbers by its steps. No migration.

## Part 17c as built

- **A song's beat is found as it's added,** by the browser listening to it, and the message says how many beats
  a minute it heard. A sound with no steady beat gets none.
- **The beats are thin lines down the timeline,** over the sound's own shape, so it's plain when they're on the
  music.
- **A drag lands on a beat that's near, and says "on the beat":** a thing's block or an end of it, a page's
  right edge, and the sound's own edges and fades. Alt held puts it anywhere.
- **Under Sound, a part called Beat:** Beats a minute, First beat at, Half as many, Twice as many, Find it
  again and Take the beat off. With none marked: Find the beat, and Set it myself.
- **The Assistant** reads a beat and sets one the person tells it. It can't hear a song, so it can't find one.
- **Where it differs from the note.** One steady beat for the whole song: a song that changes speed drifts off
  its marks. Every mark is alike, with none for the first of a bar. Built after part 18. No migration.

## Part 18 as built

- **Two tabs along the top of the panel on the right: Look and Motion.** Look is what was there: a thing's size,
  place, colors and the rest, or the page's with nothing picked. Motion is what was on the left: how what's
  picked moves, and with nothing picked the page's own motion and the design's sound.
- **The tab stays as it was left** while other things are picked. A click on a thing's row in the timeline, and
  Add a sound there, open Motion.
- **Motion is gone from the left,** which now only holds what can be added to a page, the brand kit and Layers.
- **Where it differs from the note.** Nothing asked for is left out. The first tab needed a name, and it's
  "Look" until the owner picks another. Nothing in a drawing changed. No migration.

## Part 19 as built

- **Videos, on the left: Add a video clip.** An MP4, a MOV or a WebM from the computer, up to 25 MB and three
  minutes. It goes on the page that's showing, or into a frame that's picked.
- **A clip is a picture that moves:** it's moved, sized, cropped, cut to a shape, layered and animated like any
  picture.
- **It starts when its page starts,** and a page shorter than the clip is made as long as it. A page can show
  for up to three minutes now.
- **Under Motion, with the clip picked:** From and To cut it to the part that matters. It says what happens
  against the page, offers to show the page for as long as the clip, and can start the clip again when it runs
  out.
- **Play plays it, and Download's video has it,** frame for frame. A picture, a PDF, a small picture and the
  phone show the clip's first picture.
- **The clips a design holds are listed under Videos,** to put on another page without adding the file again.
- **The Assistant** reads a clip, sets which part plays, and puts a clip the design holds on another page. It
  can't add a new one or watch one.
- **Where it differs from the ask.** A clip plays without its own sound for now, has no row of its own on the
  timeline, and its still is always its first picture. No migration.

## Part 20 as built

- **The owner picked Coverr, on its free plan first** (3 Dec 2026), from a comparison of the libraries a paid app
  may build on. Pexels and Pixabay are Canva's and stayed out.
- **Videos, on the left, has a second list: Free videos.** It opens on the ones picked most, with a search and a
  shape to keep to. A tile shows a still, how long the video is, and plays a small copy under the pointer.
- **A click brings one in as the design's own clip.** The worker fetches it, checks it, takes its still and
  keeps both on the design, so it never depends on the library again. From there it's a clip like any other.
- **Motion → Sound has Find free music.** A window lists songs with their kinds and moods, each can be heard
  first, and Use this song puts it under the design, with its beat found.
- **Where it came from is said, with a link:** where one is offered, and on one that's picked.
- **The Assistant** looks for free videos and music on its own, brings one in on a Confirm card, and adds it
  with a step. It couldn't add a clip or a sound before.
- **Off until the key is in.** `COVERR_API_KEY` on the worker turns both on. Before that, Coverr is asked to
  confirm in writing that a paid app may use its API.
- **Where it differs from the ask.** 25 MB and three minutes at most for a video, as for a person's own; a free
  video is silent like every clip; nothing on the phone yet. No migration. It was built without a key, so its
  real answers are checked once the key is in.

## Part 21 as built

- **⋯ → See it on a product** opens a window with seven products: a T-shirt, a mug, a yard sign, a truck door, a
  tote bag, a framed poster and business cards. Each tile shows the page on it, and the one picked is drawn big.
- **Every product is drawn by our own code,** in any color: nothing is a photo and nothing is brought in. A
  sign, a poster and a card take the page's own shape; on the others the page sits whole where it's printed, and
  on the mug it wraps round.
- **The product's color and how big the design is** are picked under the picture, the brand kit's colors
  first. Each product keeps its own while the window is open.
- **Download picture** gives a PNG, 3,200 by 2,400 pixels. **Save to Your pictures** keeps one in the
  business's library, to use in an email, a form or a booking page.
- **The Assistant** keeps one in Your pictures on a Confirm card: `design_keep_as_picture` with `onProduct`,
  `productColor` and `designSize`. The worker draws it from the same code.
- **Where it differs from the ask.** Seven products where four were named. It's a picture of a design, not a
  thing on a page. Nothing on the phone yet, and no placing by hand. No migration.

## Part 22 as built

- **Make it 3D** is in the panel on the right, for a box of words and for any shape but a line or a frame. It
  gives the thing depth, turns and tips it so a side shows, and puts a soft shadow under it.
- **Five things to set:** Depth, Turn, Tilt, Side color and Shadow under it. The sides start as a shade of the
  thing's own color.
- **Drawn by our own code,** with no 3D library: a turned face, then its outline again and again back to where
  its back is. The browser and the worker draw it the same, so a file, a video and a product's picture match
  the page.
- **Words in 3D show without an effect.** Making words 3D takes their effect off, and picking an effect makes
  them flat again. Curved and wavy words can be 3D.
- **The Assistant** makes a thing 3D with a step on a Confirm card: `change` with `threeD`, and `threeDDepth`,
  `threeDTurn`, `threeDTilt`, `threeDColor` and `threeDShadow`.
- **Where it differs from the ask.** A tilt came with the turn. There's no perspective, so nothing gets smaller
  further away. Not for pictures, icons, graphics, charts or tables. No migration.

## Music on the left, as built

- **The owner's note, 3 Dec 2026:** "music and sound should be on the left side menu like videos". Until then a
  sound was added, and free music found, under Motion on the right.
- **Music is an item on the left, after Videos,** with two lists like it: Your sound (Add a sound from the
  computer, which sound the design has, Use another, Remove) and Free music (a search, a play button on each
  song, and Use).
- **How the sound plays is still under Motion, on the right:** how loud, when it starts, which part, its fades
  and its beat. Change how it plays, under Music, opens it; Motion's own button opens Music.
- **Where it differs from the note.** The settings weren't moved to the left: the owner put Motion on the right
  the same day, and they're part of it. Nothing in a drawing changed. No migration.

## Staying clear of Canva

The add-on takes the idea of an easy design tool, which nobody owns, and nothing of Canva's own. This is care, not
legal advice.

| What          | The rule                                                                                             |
| ------------- | ---------------------------------------------------------------------------------------------------- |
| Name          | Nothing close to Canva or Canvas                                                                     |
| Feature names | No "Magic" names. Ours stay plain: Write it for me, Remove background, Change size                   |
| Look          | HandsFreeOS's own colors, icons and layout. Screens come from our own boards, never from screenshots |
| Templates     | Drawn by us from scratch. Never traced, exported or adapted. No bringing in Canva files or links     |
| Fonts         | The Google fonts the app already offers                                                              |
| Icons         | The icon set the app already uses                                                                    |
| Photos        | The business's own, AI pictures, or a free library used under its rules                              |
| Website words | Any "like Canva" line on the website gets a lawyer's look first                                      |

Two facts about the photo library:

- **Pexels and Pixabay belong to Canva.** Pexels' API rules ask for a visible link and credit to the photographer,
  and forbid copying its core function. Building this on a library Canva owns is a risk, so part 5 doesn't.
- **Unsplash's license forbids compiling its photos into a similar or competing service.** Searching photos inside
  an editor is a different use. Its API rules were read for part 5 and are kept in
  `packages/core/src/addons/design/photos.ts`: show a photo from its own address, tell it when one is chosen, say
  who took it, and keep its name out of ours.

The name got a quick web look, not a trademark search. Do a real one before the website carries it.
