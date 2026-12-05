# AI Social Media Content Creator

An add-on (`socialcontent`) that studies creators in the business's niche and niches like it, finds the posts that did
far better than the posts around them, and works out why, so the business can plan its own content.

The owner's decisions and the build order are in `HANDSFREEOS_CONTENT_CREATOR_IMPLEMENTATION_PLAN.md`; the numbers
below (decision 1, and so on) are its decisions. Built: the add-on, its tables, the standout math, the work queue and
the web pages (part 1); the extension reading Instagram, with the AI helper and problem reports when a read goes wrong
(part 2); the AI's notes, the Playbook and ideas (part 3); watching Instagram videos, opt-in (part 4); the phone's
pages (part 5); reading Facebook and LinkedIn (part 6); and writing the business's own posts on a Calendar, with
designed, photo-style and its own pictures (part 8, below under "Making posts"); and putting OK'd posts up on
Facebook and LinkedIn through the extension (part 9, "Posting"), and on Instagram with the person's videos (part 10);
and reading how its own posts did, with the ones that did well in the Playbook (part 11, "Its own posts' numbers");
and the Calendar and its posts on the phone (part 12, under "On the phone"); and a schedule it learns, AI picks or
I pick on each network (part 13, "The schedule"); and setting itself up with no press, from niches to the
best creators to writing (part 14, "Setting up on its own").
The add-on is in `development`,
offered to nobody; staff give it to a business from Admin → Businesses.

## Where things are

| What                                                     | Where                                                                                                                  |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| The manifest, its permissions, events and pages          | `packages/core/src/addons/socialcontent/manifest.ts`                                                                   |
| The tables (and their Drizzle mirror)                    | `supabase/migrations/20261027023800_addon_socialcontent.sql`, `tables.ts`                                              |
| What the reading computer is doing (`work.progress`)     | `supabase/migrations/20261027023900_socialcontent_progress.sql`                                                        |
| Which posts stand out, and who has done well             | `standouts.ts` (pure; web, phone and server all use it)                                                                |
| Reading a link to someone's page, and each network       | `networks.ts`                                                                                                          |
| The pages' words                                         | `words.ts`                                                                                                             |
| What the AI is asked about niches, and how it's checked  | `niches-ai.ts`                                                                                                         |
| People's operations: settings, niches, creators, posts   | `ops/research.ts`                                                                                                      |
| The extension's operations: take work, save what it read | `ops/reading.ts`                                                                                                       |
| The worker's operations: niches, searches, the schedule  | `ops/worker.ts`, and `apps/worker/src/addons/socialcontent/`                                                           |
| What the AI helper is asked about a read, and its check  | `helper.ts`, and the worker's `apps/worker/src/addons/socialcontent/`                                                  |
| What the AI is asked about standouts, and its checks     | `notes-ai.ts`; the asks run in the worker's `socialcontent/notes.ts`                                                   |
| The Playbook, ideas and Try watching                     | `ops/notes.ts`                                                                                                         |
| The extension's reading                                  | `apps/extension/src/research/` (its README's 0.127.0 section)                                                          |
| Instagram's reads; Facebook's and LinkedIn's; Threads'   | `instagram-read.ts`; `page-read.ts`; `follow-read.ts` (Threads and X)                                                  |
| Watching a video in the reading tab                      | `apps/extension/src/research/watch.ts`                                                                                 |
| The web pages                                            | `apps/web/src/addons/socialcontent/`, routes under `a/socialcontent/`                                                  |
| What it's doing, on the Creators page                    | `activity-card.tsx` there; the extension's `Progress` in `research/read.ts`                                            |
| The phone's pages                                        | `apps/mobile/src/addons/socialcontent/`, routes under `a/socialcontent/`                                               |
| The Assistant's checklist for its screens                | `packages/core/src/assistant/ledger/socialcontent.json`                                                                |
| The business's own posts: the table, plan and post kind  | `supabase/migrations/20261027025000_socialcontent_calendar.sql`                                                        |
| The plan, its open days, and what a post still needs     | `calendar.ts` (pure)                                                                                                   |
| What the AI is asked to write and design, and its checks | `posts-ai.ts`; the shapes on the wire in `content-shapes.ts`                                                           |
| The main offer and its lists, as the AI reads them       | `offer-ai.ts` (`offerForContent`); the worker's `socialcontent/business.ts`                                            |
| The notice while the offer isn't live                    | `offer-notice.tsx` in the web's folder; `OfferNotLive` in the phone's `kit.tsx`                                        |
| People's posts: calendar, save, OK, skip, remove         | `ops/content.ts`; the worker's keep in `ops/worker.ts`                                                                 |
| Writing, filling the calendar, and making pictures       | the worker's `socialcontent/content.ts`                                                                                |
| Drawing a designed picture                               | the worker's `socialcontent/draw.ts` (Inter from `@fontsource/inter`)                                                  |
| OpenAI's photo-style pictures                            | `apps/worker/src/pictures.ts`                                                                                          |
| How its pictures look: logo, fonts, layouts (shared)     | `picture-look.ts` and `design-names.ts` (pure); `20261027037400_socialcontent_picture_look.sql`                        |
| Fixing a picture's words, and words on your own photo    | the worker's `socialcontent/content.ts` (`redrawPicturesNow`, `ownPhotoWordsNow`); `draw.ts` (`drawLogo`, `stampLogo`) |
| One of Your pictures on a post, for the Assistant        | the worker's `socialcontent/content.ts` (`fromPicturesNow`)                                                            |
| The Calendar page and a post's sheet                     | `calendar-page.tsx` and `post-sheet.tsx` in the web's folder                                                           |
| Posting: where a post goes, its words as they go up      | `calendar.ts` (`placesFor`, `postText`, `POSTING`)                                                                     |
| Posting: next post due, how it went, Post it now, Redo   | `ops/posting.ts`; `supabase/migrations/20261027025100_socialcontent_posting.sql`                                       |
| Picking many posts: OK, hide, delete, mark, check, pick  | `ops/picked.ts`; `20261027027600_socialcontent_hide_and_look.sql`                                                      |
| Redo on many waiting posts: written again, one job each  | the worker's `socialcontent/content.ts` (`rewriteManyNow`, `runRewrite`)                                               |
| The Calendar's looks, filters and what's picked (shared) | `calendar-looks.ts` (pure, used by the web and the phone)                                                              |
| The web's Select bar, Pick menu, Week and Month          | `calendar-picking.tsx` and `calendar-grids.tsx` in the web's folder                                                    |
| The extension checking if a post went up                 | `apps/extension/src/research/look.ts`                                                                                  |
| The extension putting a post up                          | `apps/extension/src/research/posting.ts` and `post-here.ts`                                                            |
| Your link: kept, checked, where it goes, what AI is told | `links.ts` (pure); `ops/links.ts`; `20261027036000_socialcontent_links.sql`                                            |
| Your link on the Playbook, and a post's Link row         | `link-card.tsx` and `post-sheet.tsx` in the web's folder; `link.tsx` in phone's                                        |
| The extension writing the link as the first comment      | `apps/extension/src/research/post-comment.ts`; `firstComment` in `posting.ts`                                          |
| Its own posts' numbers: when they're read, doing well    | `own.ts` (pure); `ops/own.ts`; `20261027025200_socialcontent_own_numbers.sql`                                          |
| The schedule: open places, the hours it learned, moves   | `schedule.ts` (pure); `ops/schedule.ts`; the worker's `socialcontent.times` job                                        |
| Who set a post's time (`placed_by`)                      | `supabase/migrations/20261027026200_socialcontent_schedule.sql`                                                        |
| The extension reading its own posts' numbers             | `apps/extension/src/research/own.ts`                                                                                   |
| Setting up on its own: who it picks, swaps, the steps    | `picking.ts` (pure; web, phone, server and worker); `ops/setup.ts`                                                     |
| What the AI is asked about how close a creator is        | `match-ai.ts`; the asks run in the worker's `socialcontent/setup.ts`                                                   |
| The setup steps, who picked a creator, their match       | `supabase/migrations/20261027026300_socialcontent_setup.sql`                                                           |
| The setup steps on the Creators page                     | `setup-card.tsx` in the web's folder; `setup.tsx` in the phone's                                                       |

## How it works

- **Niches.** **Suggest niches** has the AI read the business's profile and knowledge base and name its own niche
  (kept ticked when there isn't one yet) and 3 to 5 like it, each with why and the words to search each network for
  creators in it. The own niche is the field the business itself is in, as a creator in that field posts about it
  (what it makes, sells, does or teaches), never its customers' trade: a CRM and automation company's is like "AI, CRM
  and automation", not its customers' "home services" (the owner's ask, 9 Nov 2026). At most one of the others is
  about the customers' world, and its why says so. A skipped own niche gives way to the next suggestion's: only an own niche that isn't skipped counts as
  the business having one (`hasOwnNiche`). When the AI names as its own niche one already kept, that one becomes the
  business's own (ticked if it was only suggested; one someone skipped stays skipped). A suggested niche waits for someone to tick it (**Search it**) or **Skip** it. Anyone can add one;
  the AI then writes its searches (`socialcontent.niche.added`), and when it can't, the niche's own name is searched.
- **Finding creators.** Once a month, and on **Find creators now**, each ticked niche is searched on each network
  studied. The reading computer reads each creator's profile: those with 5,000+ followers who posted in the last 30
  days are **Suggested** to tick; the rest are kept as not fitting, so they aren't read again (decisions 4 and 5).
  On Instagram, whose hashtags' pages send to its search page now, a search reads who posted what that page shows;
  when its answers show nobody, what the page holds itself (its own data, the answers it loaded), then its grid,
  which draws only on screen, so it's read in front only while the person is away (decision 120). A search that
  showed nobody at all ends saying so, with a problem report, never as done with nobody. When Instagram's answer for
  a profile, or for its posts, says it isn't there, the profile page itself is read (the data it came with, then its
  description for followers, name and bio), and when they last posted from the posts its grid links to (a post's code
  says when it was posted; in front only while the person is away, when the grid isn't drawn behind another window).
  A studied creator's posts are then asked for by their account's number (from the page's own name for itself when
  Instagram's profile answer isn't there), then by their name; when neither list comes, the posts the page holds, else
  each post its grid links to, one at a time back to the read's start, and a problem report says which ways didn't
  come (extension 0.130.0, 10 Nov 2026, after both ticked creators' posts reads ended with nothing). Their page is
  scrolled in front, only while the person is away, for up to 50 of their posts (0.131.0).
  Someone kept as not fitting only because their profile didn't say when they last posted, with 5,000+ followers, is
  read again by the next search, and suggested when they fit. Profiles that still wouldn't open are counted (**Couldn’t open N profiles**),
  and a search where none opened, or most didn't, ends saying so with a problem report, never as done (9 Nov 2026,
  after two searches showed 30 accounts and read none).
- **On Threads and X** (part 17, decision 41; extension 0.139.0, `follow-read.ts`), by their pages: a search reads
  the network's top posts for each of the niche's searches (X's Top, Threads' default search) and gathers their
  writers, then on X its people search; their profiles give followers, bio and link, when they last posted and their
  latest posts' likes and replies. A studied creator's own posts are read from their profile, scrolled back to the
  read's start: never a repost or a reply to someone else, and a pinned post at the top (older than the one under it)
  is kept as pinned and never stops it. Likes and replies are kept; views aren't read. An older niche, with searches
  written before the two were read, is searched there by its name.
- **What it's doing** (the owner's ask, 9 Nov 2026: "so we can know the work it's done"). The Creators page shows,
  on top, whether the reading computer is there (when it last asked for work, and its extension's version; quiet past
  10 minutes; it asks twice a minute, and the time is written again once it's 2 minutes old, `readerSeen`, not on
  every ask), what it's doing now (the words it's searching, the searches done, the accounts the searches showed,
  the profiles and posts it read), how many more wait, and the last three things it did, each with what it found or
  why it didn't work. The extension says how a read is going as it goes (`socialcontent.work.progress`, into
  `work.progress`), and HandsFreeOS adds who a search suggested and who didn't fit. Settings → What it's doing shows
  the same facts on each row.
- **Studying.** A ticked creator's posts are read back 12 months; anyone added from a link is studied straight away,
  whatever their size. Each studied creator is read again once a week: new posts, and the numbers of posts from 60
  days before the last read, since those still grow (decisions 8 and 11).
- **Standouts.** Every time a creator's posts are saved, all of them are weighed again: each post against the median
  of up to 10 posts on each side of it, on views and on likes plus comments. 2 times or more on either is a standout,
  and it says which (decisions 6 and 7). The Standouts page lists them, newest first.
- **The reading computer.** One person's computer reads for the whole business, in Chrome with the HandsFreeOS Social
  extension (decisions 1 and 12). An owner or admin picks it in Settings, which has **Download HandsFreeOS Social**:
  the same button as Social Outreach's, with the extension's version and when it was last updated (docs/outreach.md,
  decision 189). What it's asked to do is a queue
  (`addon_socialcontent.work`): find creators for a niche on a network, read a profile, read posts. Only that
  computer takes work, one at a time: reading a creator someone ticked or added first, then searches for new
  creators, then the weekly and monthly reads, each oldest first, as a search takes a good part of the day's room on
  a network. Searches use at most 300 of a network's 400 a day (from extension 0.129.0); the rest is kept for the
  creators someone ticks or adds, so one ticked late in the day is still read within minutes while that computer
  has Chrome open. What it took and never finished goes back to waiting after 2 hours, and anyone can **Stop** what
  hasn't finished.
- **Notes on standouts** (part 3, decision 10). When posts are saved, the worker's notes job runs a minute later (once
  per business, and once more after when posts are saved while it runs, so none is missed): up to 15 standouts with
  no notes, 5 to an ask, each shown to the AI beside the posts around it that did about normal. Each note says why it worked, its hook, format and topic, the techniques
  used, and how the business could use it. Creators' captions are quoted as data, never instructions.
- **The Playbook** is written from the notes once 3 standouts are noted, and again each time 5 more are, or on
  **Write it again**: a summary and sections of what to do and why, each with standouts as examples.
- **Ideas** come from the Playbook each time it's new while fewer than 5 new ones wait, or on **Get ideas**: a title,
  hook, format, network, outline and why, based on standouts. Each can be saved, marked used, skipped or put back.
- **Watching videos** (part 4, decision 9; Instagram's for now). Off until an owner or admin turns it on in Settings,
  after a notice that it uses about 10 to 20 times the AI; **Try it on a few videos** watches up to 5 of the newest
  standout videos once without turning it on. The reading computer opens the post, gets its video file from
  Instagram's video servers, takes up to 12 frames (about 512 wide) and the first 2 minutes of sound, and sends them
  to the worker's `socialcontent.post.watch`, where what's said is heard (charged as speech) and the AI looks at the
  frames and reads the words. Nothing is kept but the AI's notes: the hook, what's on screen, what's said, the pacing,
  why it worked.
- **On the phone** (part 5). Its one row at the top of More opens its first screen, which lists Creators (how many
  are studied and wait to be ticked), Standouts (how many), the Playbook, Ideas and Settings, as the web's side menu
  pops them out of its one row. Each page does what the web's does, at phone size: Creators has what it's doing, the
  niches, adding a creator from a link, the three lists, and a studied creator's posts in a sheet; Standouts keeps to
  a network (chips) or one creator (a sheet to pick from), and a link's `?network=` and `?creator=` open it that way;
  Settings asks again in a sheet, with the notice, before watching videos is turned on, and says the extension goes
  on a computer rather than offering the download. Nothing is kept on the phone: each screen asks with signal, says
  it needs signal with none, and Creators and Settings ask again every half minute while they're open. Its commands
  are online commands in the phone's contract (`packages/core/test/contract/mobile-contract.json`); the worker's
  actions (Suggest niches, Write it again, Get ideas) go through `workerPost`, as on the web.
- **The Calendar on the phone** (part 12). Its first screen lists the Calendar too, at the web's own address
  (`a/socialcontent/calendar`). It does what the web's does: Fill the calendar, OK the week, Write a post, the
  Fill on its own switch, when it filled and fills again with the plan and who puts posts up, each day's posts and open days (Write one), No day yet,
  and Lately with each post's latest numbers and what didn't go up, the List, Week and Month looks, the filters,
  and Select with its bar and Pick sheet (see "Picking many posts"). A post opens on its own screen at `calendar?post=<id>`, as the
  web's sheet does, so a link to one opens it there too. That screen changes everything the sheet does (title,
  network, format, a day in the next two weeks and a time in the business's time zone, where on Facebook, hook,
  words, hashtags, slides, script), shows where it went up and How it did, makes its picture again, takes the
  person's own photos (made smaller first, to 2048 px) or video (up to 25 MB) from the phone, OKs it or takes the OK
  back, Post it now, Skip it, Remove (owners and admins), and Write it again. Pressing a picture opens the post's pictures full screen, to
  swipe between (and pinch to zoom on iPhone). On a network the extension doesn't post on yet, Share the words
  hands them to the phone's share sheet. The day and clock words (`dayShown`, `timeShown`, `filledLine`,
  `planShown`) live in core's words, shared with the web. Its commands (`socialcontent.content.save`, `.approve`,
  `.approve_week`, `.post_now`, `.skip`, `.remove`, `.redo`, `.approve_many`, `.hide`, `.remove_many`,
  `.mark_posted`, `.look`) are online commands; uploads ask `file.begin_upload` and `file.confirm`
  straight away (as an anytime command would only be queued) and put the file in storage between. The screens ask
  again every 20 seconds (the Calendar) and 15 (a post) while open, so a picture being made or a post going up shows
  when it's done.

## Making posts

Part 8 (decisions 13 to 20). The business's own posts, written by the AI from the Playbook and its ideas, on a
**Calendar** page beside the others. Posting them through the extension is parts 9 and 10 (below under "Posting").

- **A Social post is a record** of a kind this add-on manages (`socialcontent_post`, "Social posts"), so its pictures
  are core files on it, it has a timeline and search finds it. What only a post has is its row in
  `addon_socialcontent.content`: the network, format (picture, carousel, video or words only), words, hook, hashtags,
  slides or script, what its picture shows and how it's made, its pictures (file ids, in order), where on Facebook it
  goes, when it goes, and its state (waiting for an OK, OK'd, posting, posted, didn't post, skipped). The kind is made
  when the add-on is turned on; the migration made it for businesses that already had it.
- **The plan** is in Settings → Posting (owners and admins), on the web and the phone: for each of Instagram, Facebook,
  LinkedIn, Threads and X, **AI picks** or **I pick** (part 13, below under "The schedule"). Threads and X start off
  (decision 41): while off, their row suggests 5 a week, with **Post 5 a week** to turn one on. Settings also takes the Facebook
  Page's link and where Facebook posts go (the profile, the Page or both), which each Facebook post starts with, and
  the **Fill on its own** switch (below).
- **The Calendar** shows today and the next 14 days, day by day: each post with its picture, title, first line and
  state, and each open place in the plan (a place with no post, or only a skipped one) with **Write one**, saying when
  AI picks is trying a new time there. Pressing anywhere on an open place writes its post, on List, Week and the
  phone, and Month shows them as dashed **Open** chips that do the same (the owner, 15 Nov). Today's open places show
  too while they're at least 30 minutes off (`CALENDAR.todayLeadMs`; `openSlots(…, today: true)`, which only
  `calendar.get` asks), so deleting or hiding today's post opens its place again; filling still starts tomorrow.
  **Fill the calendar** has the worker write a post for every open day from tomorrow on: 5 at a time, 30 seconds
  apart, from saved ideas first, then new ones, then the Playbook alone. After the first fill it tops up once a week
  on its own (`socialcontent.calendar`, re-armed when the add-on is turned back on). **Write a post** takes the next
  open day; **Write the post** on an idea does the same for the idea's network and marks it used.
- **Write a post asks two things first** (the owner, 14 Nov), in a window on the web and a sheet on the phone:
  **which networks**, one or more, starting on the first with posts in the plan (`firstPlannedNetwork`), and **how
  the AI writes it**: **AI on its own**, or **My direction** with a box for what the post is about (`ask`, 500
  characters at most, `CALENDAR.askMost`). The worker action takes `networks` and writes a post for each, about the
  same thing, all at once; each is written in its network's way (Threads within 500 characters, X within 280,
  Instagram always with a picture) and goes on that network's next open day. One that fails is named in the answer
  (`missed`) while the others are kept. AI on its own is planned the way Fill the calendar plans each post
  (`planWrites` for one place): the kind the weekly mix needs next, a waiting idea of that kind or the next line from
  the lists, and the next look, so it's the same for every network picked. On the web, one post opens once
  written; several are listed in a window, as on the phone's sheet below. The answer also lists each post written (`posts`: its network, title,
  `postAt`, and `ownPhoto` when it waits for the person's own photo, so no picture is made for it).
- **The phone's Write a post sheet says how it went** (the owner, 30 Nov: they pressed Write post, saw nothing, and
  pressed it again, writing 8 posts on one day). Pressed, the sheet stays up: Writing N posts… with a spinner and
  about how long. Written, it lists each post with its network, day and time, and Needs your photo where that's so,
  says which day they're on, offers Try again for any network the AI missed, and See them on the Calendar opens
  their week. Refused, it says why, with Try again and the choices kept. Closed while it writes, the writing carries
  on, the Calendar's Write a post button spins (still pressable, to see how it goes) and a message says how it went.
- **Post now on what Write a post wrote** (the owner, 30 Nov: "need a post now option on the posts in the content
  calendar especialy after we use the write post feature"): on the phone's sheet and the web's window, each post has
  **Post now**, and two or more that can go have **Post all N now**, each answered on its own row (Going up in a
  minute or two, Posted, or the refusal's words). One waiting for the person's own photo has none until the photo's on
  it; one that can't go yet is greyed with what it's missing. Both screens decide this alike, from `writtenRow` in
  `written.ts`, reading the post as the Calendar has it now.
- **Fill on its own** (the owner, 11 Nov): a switch on the Calendar (web and phone) and in Settings → Posting, on
  until an owner or admin turns it off (`settings.auto_fill`, from `20261027025800_socialcontent_auto_fill.sql`).
  Off, a fill under way stops before its next post, the weekly top-up writes nothing and isn't queued again, and
  Fill the calendar is hidden (`socialcontent_fill_off` if it's asked for anyway); the posts already written stay,
  and Write a post still works. Turned on again, the worker hears `socialcontent.settings.saved` (`fillTurnedOn`)
  and fills the open days right away.
- **Writing** asks Claude for the post in the network's way (Instagram's hook and up to 5 hashtags, all Instagram takes, Facebook like a
  neighbour, LinkedIn a lesson and a question, Threads like a conversation with one topic tag, X short with 1 or 2
  hashtags), as the business, never inventing results, prices or reviews, nor anything of the owner's own life
  (`OWNER_LIFE_UNKNOWN`, docs/outreach.md decision 165). Its answer is checked (`checkedPost`):
  Instagram never gets words alone, a carousel needs 2 slides, hashtags are kept apart from the words, and the AI picks
  how the picture is made. **Write it again** takes what to change.
- **Threads and X** (decision 41): X takes 280 characters and Threads 500, tags included (`POSTING.textMost`,
  `postLength`). The writer's words are cut at a sentence to fit beside the tags (`shortWords`), never a carousel
  (`formatFor` makes it a picture), and words alone about half the time there (`LOOKS.shortText`), apart from the
  other networks' mix. A longer tip gets a **chain** of up to 4 more posts under it (`content.chain`, `chainFor`),
  edited on the post's screen beside a character count; empty on every other network. A post whose words and tags, or
  a post of its chain, run past what the network takes can't be OK'd until shortened (`stillNeeds`).
- **The AI writes picture posts and words alone, never videos** (the owner, 11 Nov): its formats are `AI_FORMATS`
  (picture, carousel, words only), an idea taken from a video standout becomes a picture or carousel post, and an
  answer that still says video is kept as a picture post. A video post is only ever the person's own, when they pick
  Video on a post. Video drafts the AI wrote before, with no video added, are written again as picture posts on the
  same day by the next fill.
- **The main offer comes first** (the owner's picks of 11 Nov, 4a and 7b; docs/main-offer.md, "For your posts and messages"):
  the add-on declares `uses: ['main_offer']`, so Settings → Main offer comes with it. No post or idea is written until
  the offer is live, as in Social Outreach: Write a post, Write it again, Fill the calendar and Suggest ideas are
  refused (`socialcontent_offer_not_live`), the weekly top-up and the nightly ideas write nothing, and the Calendar and
  Ideas hide those buttons and say why, with **Open Main offer** (`offerLive` from `socialcontent.calendar.get` and
  `socialcontent.idea.list`). The research and the Playbook go on. When a version goes live, the worker hears
  `main_offer.published` and fills the calendar at once, if it was filled before and Fill on its own is on.
- **Its information** comes from the business profile from setup (what it sells and who it serves), up to 30 short
  answers from the Knowledge base (FAQs and facts, `businessText`), the live main offer (its parts, never the price)
  and the lists for content (what makes you different, features and benefits, your voice, never say and the rest),
  the Playbook and the idea it's written from. Ideas read the offer and the lists too.
- **Pictures** (decisions 14, 39 and 40), made in the worker's `socialcontent.pictures` job, one post at a time:
  - **Their shape** (the owner, 15 Nov: Instagram pictures weren't the shape Instagram shows, then "apparently 3:4 is
    the default for instagram now", and their pick of 3:4 over square): Instagram's are 1080 by 1440 (3:4), every
    other network's 1080 by 1350 (4:5), every page of a carousel alike (`pictureShapeOf` and `PICTURE_SIZES` in
    `calendar.ts`, so changing Instagram's shape is one line). OpenAI is asked for that shape and its picture cut to
    it; the check sees each picture whole in its shape; the web and the phone show them in it. The shape is kept in
    the post's design (`design.shape`). Instagram posts not up yet whose AI pictures aren't in its shape have them
    made again on their own, the way they had them, keeping their words (`remakeLeft`): after any post's pictures are
    made, with the weekly read, and when the add-on comes on. Like **Make it again**, new pictures take an OK back;
    hidden posts wait until they're shown, and people's own pictures are left alone.
  - **Designed by the AI** (tips, steps, quotes, claims and a carousel's slides): Claude picks one font and three
    colours for the whole design (from colours that go with the business's colour, `paletteFor`, kept readable) and
    a layout and words for each page; the worker draws each page as a PNG in its shape (`draw.ts`). The layouts and
    fonts are under "Variety" below. Words are drawn, never left to an image model, so they're spelled right; emoji
    are left out. Charged as the AI's words, like any ask.
  - **Photo with words, by the AI**: OpenAI's image model (`OPENAI_IMAGE_MODEL`, GPT-Image-2.6 Sunburst) makes a
    lifelike photo with no words from the AI's description, cropped to its shape, and Claude designs the words over
    it in the photo or framed layout, like a picture made in Canva (decision 39); on a carousel it goes under the first
    slide. When it's busy, GPT-Image-2.6 Flare tries once (`OPENAI_IMAGE_BACKUP_MODEL`); it plans at `high`
    (`OPENAI_IMAGE_COMPLEXITY`; the owner, 16 Nov: "we don't need speed we need quality"). Charged 9¢ each on the balance (`ai.image`), and only when the balance has room; the
    charge keeps OpenAI's real cost beside it. A photo that still can't be made on the last try leaves the picture
    designed without it. Without `OPENAI_API_KEY` posts get designed pictures only. See "Photo-style pictures: the
    image models" in docs/operations.md.
  - **OpenAI's whole graphic** (decision 40): now and then a single picture with a photo is made by OpenAI words and
    all, like a Canva graphic, with the exact words and the business's colours (`graphicPromptFor`). It's kept only
    when the check passes it; otherwise the photo is made again without words and the words are drawn over it. Each
    OpenAI picture is charged 9¢ when it's made, kept or not. Under "Variety" below.
  - **Checked before it's kept** (decision 40, `check-ai.ts`): Claude looks at every picture made, beside the words
    each page should say: a page with a photo whole, at full size (`CHECKS.photoWidth`, since at half a bent laptop
    or a wrong finger is a few dots: the owner, 17 Nov), the others made smaller (540 by 675), enough to read every
    word. It fails one with a word misspelt, garbled, extra, cut off
    or too small, words overlapping, a mistake image AIs make in a photo, or a look no business owner would post. A
    drawn design that fails is tried up to twice more (`CHECKS.retries`), and the one with the fewest problems is
    kept: a problem with the words or layout is designed again, told each problem (`fixAsk`); a mistake in the photo
    itself has the photo made again, told what to avoid (`photoFixAsk`), at another 9¢ each time, under the same
    design when only the photo was wrong. When a new photo can't be made, the one before stays. The answer is kept on
    the design (`check`, with the photo's problems under `photo`), and `checked: 4` marks a picture made under this
    check. When the check can't be asked, a drawn design is kept and a graphic isn't. What the check still found on a
    kept picture shows beside it on the post, on the web and the phone, so the owner looks closely before an OK
    (`pictureFlags`, the post's `pictureFlags`, words `post.pictureFlagged`).
  - **The photo mistakes it looks for** (the owner, 15 Nov: "the phone in her hand is just a blank white screen",
    `PHOTO_MISTAKES`): a phone, laptop, TV or other screen in use that's blank, white, grey or black, even when the
    post is about waiting; wrong, extra or joined fingers, or hands holding things in ways they can't; warped faces,
    eyes or teeth; people or things that melt together, float, bend or are doubled; made-up writing on signs,
    screens, boxes or clothes; words, numbers, icons or app screens that are part of the photo, even faint ones
    showing through behind the page's own words; any thing bent out of its real shape (the owner, 17 Nov: "look at the
    laptop on this image. the ai should have noticed how the shape of it is all wonky", a laptop on a truck's dash
    with a bent lid and a base running into the dash, which check 3 passed). For that it goes over the photo one thing
    at a time before judging it, each person, hand and object, asking whether a camera could have taken it so:
    straight edges straight, parts the right size for each other, parts joined where they should be (a laptop's lid
    meeting its base along one hinge), resting on something that could hold it; and it lists what it went over
    (`photoLooked`, asked first so it looks, never kept). Any writing in the photo counts as a photo mistake, since only a new
    photo fixes it (16 Nov: 9 of 23 remade photos still failed, mostly on faint writing the check had blamed on the
    layout). The post writer is told never to describe a blank screen, words in the scene or the words laid over it
    (`WRITE_SYSTEM`), and every photo and graphic OpenAI makes is told a screen in use glows with soft, blurred colour
    and nothing readable, or faces away, even when the scene says otherwise, and that every object keeps its real
    shape (`PHOTO_LOOKS_REAL`). The faint writing
    came from the scenes themselves: all 9 still failing said "Overlay text reads '…'" or "with the words '…'
    overlaid", or filled a screen with apps, and the image model drew those words faintly while told to draw none. So
    a photo is asked for from the scene without them (`sceneWithoutWords`): quoted words, parts about words over the
    photo, and what a screen shows (unless the screen is the scene's subject) are left out, sentence by sentence, and
    a sentence with too little left goes. Older posts' scenes are cleaned the same way when their photo is made
    again. A graphic that fails for a photo mistake
    passes it on to the photo made in its place. Photo-style pictures on any network on posts not up yet are made
    again under this check by the same catch-up as Instagram's shape (`remakeLeft`) when they were made before the
    photo mistakes check (`checked` under 2), or made under an older check and still failed it (the owner's pick, 16
    Nov). Ones that passed an older check are checked again under this one first, their kept pictures as they are
    (`recheck`, `recheckKept`), and stay, marked `checked: 4`, when they pass; one that fails is made again, a new
    photo told what was wrong under the same design when only the photo was, else designed again told the problems
    (the owner, 17 Nov). A re-check costs one look, not a new photo.
    The check is told only the words a page's layout draws (items only on list and before and after pages, a mark
    only on number pages: `wordsOfPage`) and what the layout draws on purpose, such as a myth's crossed-out heading
    (`pageToCheck`). Words are shrunk to fit their room, past their usual smallest size if need be, before any are
    left out; a page that still can't fit them all fails as if the check had said so (`withCutWords`). A page's
    words over their most (`POST_LIMITS`, which the designer is told, the footer's 60 characters included) are cut
    at a sentence's end, else a word's, never mid-word (`clipWords`: footers cut at 60 letters read "Visit the li",
    16 Nov). After the
    first 39 posts (13 Nov), 9 designs had failed only for a mark or items their layout never draws, or for the body
    that list and before and after pages left out; they now draw it.
  - **Your own**: **Add your photo** uploads to the post's files, and **From Your pictures** picks one from the
    business's library (Settings → Workspace → Your pictures) and keeps a copy of it on the post the same way, so a
    finished design saved there can be a post's picture. The Assistant does the same with
    `socialcontent_add_your_picture` (`socialcontent.content.from_pictures`, the worker's `fromPicturesNow`): the
    worker copies the library's WebP onto the post's files and puts it after its pictures, or in their place with
    `instead`, as Your own. It refuses while the post's pictures are being made. A video post needs the person's own video: they
    record it from the script and add it with **Add your video** (up to 25 MB, core's most for a file), which takes
    the place of one it had (part 10). Core's files take MP4, QuickTime and WebM videos for this (`ATTACHMENT_TYPES`,
    and the attachments bucket from `20261027025150_attachments_take_videos.sql`).
    The sheet's **Make it again**, **Switch to designed** and **Switch to photo-style** make it again, with what to
    change. Pressing a picture opens the post's pictures full screen (`PictureViewer`), with arrows or the arrow keys
    between them.
- **The OK** (decision 15). Every post waits for an OK: **OK it** on one, or **OK the week** for every post going in
  the next 7 days that has everything it needs (words, its pictures or 2 slides, a video's own video, a day at least a minute ahead, and on
  Facebook where it goes, with the Page's link when it goes to the Page). What one still needs is shown on the post
  and said by OK the week. Changing an OK'd post takes the OK back; **Skip it** opens its day again.
- **Removing a post** (the owner, 11 Nov: "give me the option to delete a post from the calendar page so when i click
  fill calendar it writes one in to fill it"). An owner or admin presses the bin on a post's row on the Calendar, or
  **Remove** in its sheet (and on the phone's post screen), and says **Remove it** when asked. It comes off the
  calendar for good and never goes up, and its day is open again, so **Fill the calendar** or **Write one** puts a new
  post there. `socialcontent.content.remove` archives its record through core's `custom_record.archive`: an add-on's
  records are never deleted (docs/deleting.md), and archiving is `records.archive`'s, so the team (who can't) still
  has Skip it, and the refusal says so (`socialcontent_remove_forbidden`). A post that went up or is going up can't be
  removed. The Assistant removes one on a Confirm card (`socialcontent_remove_own_post`). It's an online command on
  the phone.

## How your pictures look

Design tools, part 6 (`HANDSFREEOS_DESIGN_TOOLS_IMPLEMENTATION_PLAN.md`, decision 9; the owner's ideas 13 to 16).

- **Settings → How your pictures look** is for owners and admins (`socialcontent.manage`). It's kept in
  `addon_socialcontent.settings.picture_look`, read forgivingly by `pictureLookOf`, and saved with
  `socialcontent.settings.save`'s `pictureLook`, only the parts that change. Each change saves at once.
  - **Your logo**: the brand kit's logo on every page (unset, since pictures never carried it before), on the last
    page only, or never (`logoOnPage`). It sits in a small white box in the bottom right corner, at most 210 by 50
    (`drawLogo` in `draw.ts`), and a page with it draws its footer to the left of it. OpenAI's whole graphics get it
    stamped in the same corner (`stampLogo`). Which pages have it is kept on the design (`logoOn`), and the check is
    told it's there on purpose (`LOGO_ON_PURPOSE`). With no logo in the brand kit none goes on, and the card says
    where to add one.
  - **Fonts**: **Like my brand kit** (unset) uses the design font nearest the brand kit's font (`designFontForKit`):
    Inter is modern; Playfair Display and serif fonts like Lora are classic; condensed ones like Oswald are loud; round
    ones like Nunito and Poppins are friendly; any other is modern. With no font in the kit it picks from all four,
    as before. **Pick fonts** ticks any of the four (Inter, Playfair Display, Oswald, Poppins), at least one.
  - **Layouts**: **All of them** (unset, ones added later too), or **Pick layouts**, keeping at least one of Bold,
    Clean, Split or Sticky note (a page with only a heading needs one) and Photo or Framed (a picture with a photo
    needs one). The last of each can't be unticked, and a list of all 12 is kept as unset (`pictureLookChanged`).
  - The design AI is told only the fonts and layouts allowed (`designSystemFor`, `designSchemaFor`, `designChoices`),
    and its answer is held to them (`checkedDesign`'s `allowed`): a layout it can't use becomes the first allowed of
    its kind, and a font the first allowed. With everything allowed, it's told exactly what it was before. The
    colours still come from the brand kit's colour. New pictures follow the look; ones already made stay as they are
    until **Make it again**.
- **Change the words** (the owner's idea 15). On a post's drawn pictures, **Change the words** shows each picture's
  words, only the parts its layout draws (`pageFields`): the kicker, heading, body and footer, a big number's or a
  highlight's mark, and a list's or a before and after's items. **Draw it again** draws them from the same design
  (`socialcontent.content.redraw`, the worker's `redrawPicturesNow`). It asks no AI, makes no photo and runs no
  check, so it costs nothing. Like any new pictures, they take the OK back, and the design is marked `edited`. It
  isn't offered when OpenAI made the words with its whole graphic, or on a photo-style picture made before part 6,
  whose photo wasn't kept (`pictureWordsOf` is null; `socialcontent_words_not_drawn`). Photo-style pictures now keep
  their photo as a file on the post for this (`design.photoFile`, never among the pictures that go up).
- **Words on your own photo** (the owner's idea 14). On a picture post with one photo of the person's own, **Put words
  on it** has the design AI lay the post's words over it, in the photo or framed layout, with the business's colours,
  fonts and logo (`socialcontent.content.own_photo` with `words: true`, the worker's `ownPhotoWordsNow`, then the
  pictures job with `own`). What to change goes with it. The photo is turned upright and cut to the network's shape
  (`ownPhotoFor`). It's never sent to OpenAI and never made again. The check is told it's the business's own photo
  (`OWN_PHOTO_ON_PURPOSE`) and its photo problems are dropped (`withoutPhotoProblems`), so writing that's really in
  it, like a van's name, is fine. The post stays Your own (`pictureWay` own, with the photo's file as `design.own`),
  and its words can be changed by hand like any drawn picture. **Post it plain** (`words: false`) puts the photo back
  as it was. Adding or removing its pictures by hand drops the design.
- **The Assistant** does all three: `socialcontent_save_settings` (`pictureLook`, on a Confirm card),
  `socialcontent_fix_picture_words` and `socialcontent_words_on_own_photo` (on their own, like Make it again).
  `socialcontent_get_own_post` gives a post's `pictureWords` and `ownPhotoId`. The phone has the card and the buttons
  too.

## Variety

Decisions 34 to 40 (the owner, 12 Nov: "the calendar is mostly the same topic ... we need more variety", then "the
designs always look the same", then the picks of 19:00 UTC, "1a 2a 3a 4a 5a&b depending on results ... 6a 7a 8a").
The plans are pure, in core (`variety.ts`, `research-ai.ts`, the designs in `posts-ai.ts`, the check and graphics in
`check-ai.ts`); the worker asks.

- **A kind for each post** (decision 36): of every 10, about 4 **tips**, 2 **customer problems**, 2 **stories** and 2
  about **the offer**, each the kind furthest behind its share of the last 10, never the same kind twice in a row
  (`nextAngles`). The AI is told what each kind does (`ANGLE_FOR_AI`).
- **A topic for each post** (decision 34): a line from the main offer's For your posts and messages lists, the kind's lists
  taking turns (`ANGLE_LISTS`), a list with a line not used lately first, then its line used longest ago
  (`pickTopic`). The writer sees the business's last 20 posts (`<recent_posts>`) and never opens the way one did.
  Posts and ideas keep their kind and topic (`angle`, `topic_list`, `topic`), shown as a badge and an About line on
  the post and the idea, on the web and the phone.
- **What each open day is written from** (`planWrites`): a saved idea for the network first; otherwise the kind the
  mix needs, then a waiting idea of that kind, then a line from the lists, then an older idea with no kind.
- **Ideas refill on their own** (decision 35): when fewer than 5 wait, the calendar and the nightly job have 10 more
  written, each planned as a kind and a line first (`planIdeas`, one idea a slot).
- **The drafts from before are written again** (decision 37): the AI's drafts with no kind that nobody changed, ahead
  or with no day, 5 a run, on the same days and times (`oldDrafts`). Migration 026500 runs the calendar half an hour
  after it's applied, and Fill the calendar runs while any wait.
- **News and facts found online** (decision 38): once a week (`socialcontent.research`, the first time before the
  first fill) Claude's own web search looks up to 5 times for news and true facts in the business's line of work and
  its customers' world (the plain search, `web_search_20250305`: the newer one filters results in code, so they never
  came back as pages, and the first week's look kept nothing), then a second ask turns its notes into up to 10 ideas, each a tip pointing at a page the
  search really found (`checkedFacts`), so a link is never made up. An idea keeps its page (`source_url`,
  `source_name`, shown as "Found on"), and a post written from one names the source in plain words. Every other tip
  is one while one waits, so about 2 in 10 posts. Each search is charged 2¢ (`ai.web_search`); with the search off
  for the organisation, it keeps nothing.
- **Creators' posts that match** (decision 38): the writer is shown the 3 studied creators' posts sharing the most
  words with its topic and idea, standouts first (`examplesFor`), to learn hooks and shape from, never to copy.
- **How it's shown** (decision 39, `nextLook`): words alone on Facebook or LinkedIn when none of the last 9 posts was;
  otherwise a carousel or one picture, taking turns, about half each; and a photo under the words when photos are
  behind 3 in 10 posts with pictures and the post before had none. A person's Write a post with words of what they
  want leaves it to the AI.
- **Layouts** (decision 39): bold, clean, split, number (one big stat), list (items with ticks), quote, myth
  (crossed out, then the truth), before and after, note (a handwritten sticky note), highlight (words painted over),
  and with a photo, photo (it fills the page) or framed (above a band of words). A carousel keeps one font and set
  of colours and mixes layouts. A layout missing what it needs is drawn bold or clean (`checkedDesign`).
- **Fonts** (decision 39): modern (Inter), classic (Playfair Display headings), loud (Oswald, in capitals) and
  friendly (Poppins), with Caveat for notes, all shipped with the worker (@fontsource).
- **Never the same twice in a row** (decision 39, `designChoices`): the design AI is told the first layouts of the
  business's last two pictures, never to start with them, a shuffled few others to try (so pictures made at the same
  time differ too) and a font unlike the last. `checkedDesign` swaps a repeat anyway.
- **OpenAI's whole graphics, depending on how they do** (decision 40, the owner: "open ai doesn’t misspell words much
  anymore (the system should have built in quality control though to make sure things look right)"): a single picture
  with a photo, with a heading of up to 9 words and a kicker of up to 4 (`fitsGraphic`), is OpenAI's whole graphic
  every other time while fewer than 2 of the last 4 tries failed the check; after 2 fail, it waits 4 photo posts
  before trying again (`graphicDue`, from each design's `graphic`). Carousels and longer words are always drawn.

## The schedule

Part 13 (decisions 21 to 27, the owner's picks of 12 Nov). Each network's plan is one of two, picked in Settings →
Posting on the web and the phone (`NetworkPlan` in `calendar.ts`; the math in `schedule.ts`, which the web, the phone
and the worker share):

- **I pick**: the times on each weekday, up to 3 a day (`week`, Sunday first). Each time is a place on the Calendar,
  less the nearest one for each post already that day.
- **AI picks** (the start, 3, 3 and 2 a week, between 7 AM and 8 PM): how many a week (0 to 21), the most a day (1 to 3,
  or spread out: one a day until there are more posts than days), and the hours it posts between (at least an hour
  apart). Each week, Monday to Sunday, gets its number, spread out weekdays first (`perWeekday`, from `WEEKDAYS_FOR`);
  each post already in that week takes the nearest spread day's place, so a post moved by hand isn't written again, and
  spread days already past are let go. Each open place goes at the best hour it knows that day (`timesFor`), two on a
  day at least 2 hours apart when the hours have room.
- **What it learns** (decisions 23 and 25): each hour's average of how many times its normal a post did there, in the
  business's time zone (`learnTimes`). A creator's post counts by its views against its neighbours where Instagram
  shows them, else likes plus comments (as standouts are weighed); the business's own by its latest read (7 days,
  else 2) against the middle of its own latest posts in that place on the same number (`ownSamples`). One of its own
  counts as 3 of the creators'; from 10 of its own with numbers on a network, only its own count there. Each hour
  starts as if one post did its normal there, a post at the next hour counts half, one post counts for 5 times its
  normal at most, and an hour needs about 2 posts to be trusted. With nothing learned it starts near the plan's one
  time from before (9 AM, 12 PM and 8 AM). It's worked out again from the posts each time, never kept, so every screen
  and the worker agree (`learnedTimesOf` in `ops/schedule.ts`). Settings shows its best hours so far and what from.
- **Still learning** (decision 26): about 1 in 5 of the AI's places go at the hour between the plan's hours it knows
  least about. Which ones is fixed by the network, the day and the place's number (`seedOf`), so the same day gives the
  same hours everywhere; the Calendar says "A new time, to keep learning" on them.
- **Moving to a better hour** (decision 27): the worker's `socialcontent.times` job puts each post AI picks placed that
  hasn't gone up, OK'd ones too (keeping the OK), at the hour it now has for that day (`movesFor`, then
  `socialcontent.content.retime`). It runs 10 minutes after a creator's posts are saved or one of its own posts'
  numbers are read (`socialcontent.content.read`), and right after the plan is saved. A post a person set the time of
  (`placed_by = 'person'`: changing its time on its sheet or screen, or writing one at a time that isn't a plan's
  place), one going up within half an hour, and I pick's networks are never moved; a post changed meanwhile isn't
  either, as the move names the time it had.
- **Update the calendar** (the owner, 2 Dec): when a network's posts a week, its plan or I pick's times change, the
  posts already waiting no longer fit. Saving the change asks "Update your calendar now?" on the web and the phone,
  saying how many posts would move, to later days or closer together, and the last day one would go
  (`socialcontent.calendar.reshuffle_preview`); Update the calendar runs `socialcontent.calendar.reshuffle`. It lays the
  waiting posts AI picks placed (drafts and OK'd ones, keeping the OK) out again on the plan in the order they were in,
  from today on (`reshuffleFor` in `schedule.ts`, with the same `timesFor` hours, so the worker's moves agree after).
  It lays them out as if the plan had always been this one (the owner: "if it would have posted 1 post on mon, wed,
  fri. it should just now post one on wed and fri ignoring monday and tues"): what went up, is going up or didn't go
  stays where it is, earlier days' count for nothing, today's fill only today's places, and today's place goes at the
  best hour still more than half an hour off (where `movesFor` leaves it). Fewer a week spreads them into the weeks
  ahead; more packs them closer, and the open days after them fill as usual. Posts a person set the time of and ones
  going up within half an hour stay where they are and count toward their week; skipped ones don't. A day never gets
  more than 3 with what went up that day. Nothing is deleted, and 0 a week moves nothing. The
  Calendar shows a notice with the same button while a network has more waiting than its plan has room for
  (`overPlan` on `socialcontent.calendar.get`), and Not now hides it until the page opens again. Hours alone never ask.

## Setting up on its own

Part 14 (decisions 28 to 33, the owner's picks of 12 Nov: "the initial setup should be more autonomous ... this should
all be adjustable by the user"). The worker's `socialcontent.setup` job (`advanceSetup` in its `socialcontent/setup.ts`)
takes the next step each time something it waits on happens, and checks again every 6 hours until it has written:

1. **Starts** once the add-on is on and an owner or admin picks the reading computer (decision 28;
   `socialcontent.settings.saved` with `readerPicked`, and on turning the add-on on).
2. **Niches** (decision 29): with none ticked, it has the AI suggest them and ticks the business's own and the 2
   closest (`socialcontent.niches.put` with `pickClosest: 2`), never the one about its customers' world. The rest wait
   for a person.
3. **Finding creators**: it searches each ticked niche, as Find creators now does.
4. **Picking the best 10** (decision 30) once no search or profile read is left. The AI scores how close each
   suggested creator is to what the business does, 0 to 10, from their bio and latest posts' captions (`match-ai.ts`,
   12 to an ask, up to 120 a run; kept in `creators.match` and `match_why`). Of those 6 or closer on a network, the
   closest 20 are weighed: their profiles are read first when not in the last 14 days (or never with their latest
   posts, from extension 0.136.0), then those with 5,000+ followers and a post in the last 30 days are scored by how
   close plus up to 3 for the best likes and comments for their followers among them (`engagement`: the middle of
   their latest posts', from at least 3), and the best are studied, up to 10 on each network counting those already
   studied (`pickCreators`, then `socialcontent.creators.pick`). Creator research stays Instagram only for now.
5. **Notes and the Playbook** come as they always do, once the posts are read.
6. **Writing** (decision 32) starts once the Playbook is written or 3 days have passed since setup started, and only
   once the main offer is live and its For your posts and messages lists are all filled (`writeWaitsOn`). With no Playbook and
   no idea yet, the first fill writes from the main offer's lists. Each post still waits for an OK (decision 33).

Each step taken is marked once, with its first time, in `settings.setup` (`socialcontent.setup.mark`), so it never runs
twice; businesses that had niches or a fill before part 14 were marked as set up by the migration. The Creators page
shows the steps on the web and the phone (`setupSteps`, worked out in core from `overview.setup`), each with where it
stands and a button to fix what one waits on (Settings, Main offer, For your posts and messages), until every step is done or off.

- **Swapping out quiet creators** (decision 31): each month, before the search, the creators the AI picked whose
  posts were read and who haven't posted in 45 days, or have fewer than 1 standout in 30 posts once 30 are read, are
  skipped, with why ("Swapped out by the AI: …"), their waiting reads stopped, and others picked once the searches
  end (`swapsFor`).
- **Adjustable** (the owner's ask): Settings → Picking creators → **Pick creators on its own** (`settings.auto_pick`,
  on to start). Off, it neither ticks niches nor picks or swaps creators: people tick who to study, and the step says
  so. Fill on its own still decides whether it writes. Anyone can study, skip or stop studying any creator as before.

## Posting

Parts 9, 10 and 16 (decisions 15 to 17 and 41). An OK'd post goes up at its time from the business's reading computer,
in Chrome with the HandsFreeOS Social extension, while Chrome is open there: Facebook and LinkedIn from 0.132.0,
Instagram from 0.133.0, Threads and X from 0.138.0. The post's sheet offers **Copy the words** on any network the extension doesn't post on.

- **Each minute, before any reading,** the extension asks for the next post due (`socialcontent.post.next`) on the
  networks it posts on with no warning today. HandsFreeOS hands it the OK'd post whose time has come, soonest first
  (Facebook last of those due at the same time, since it goes to two places and waits on Business Suite, so the rest
  never wait behind it: the owner's 12 PM posts of 16 Nov 2026),
  with its words as they go up (`postText`: the words, a blank line, then the hashtags, within what the network
  takes: on Instagram no more than 5 hashtags, words included, all Instagram takes (#622 thought a caption with more
  went up without its words; the real reason captions went missing was the box never being left, below);
  words written a line to a paragraph, with no blank line anywhere, get one between each, as decision 158 in
  `docs/outreach.md` asks, except on Threads and X, and the writer saves them that way too: `withParagraphs`),
  its pictures (or the person's video, on a video post), the places it still goes, and the Page's link. It's
  taken (`posting`), so it goes up once.
- **Where it goes** (`placesFor`): on Facebook the person's profile, the business's Page, or both, in that order
  (decision 17); on LinkedIn and Instagram their feed. Each place it went up is kept (`posted_to`, with its link when the network
  shows one), so trying again never puts it up twice there.
- **Putting it up** (the extension's `research/posting.ts` and `post-here.ts`): the pictures are fetched from
  HandsFreeOS's storage on the person's own sign-in; the network's box is opened, the words typed, the pictures added
  (its file field, pasting, its photo button with the file picker held back, or dropping them), Next pressed when the
  box asks, then Post. A Facebook Page's post goes through Meta Business Suite's Create post for the Page, so the
  person's profile is never switched to the Page while Social Outreach works as them; Instagram is taken off what it
  posts to there (a tick, or the Instagram account in Post to, which Business Suite picks for a Page with Instagram
  linked), and after Publish it waits up to 90 seconds, then looks on the Page for the post before saying it didn't
  go up (extension 0.140.5, after two Page posts on 14 Nov were marked as failed while still publishing). A Page of Facebook's newer kind is opened there by its own number, not the one in its link (extension
  0.139.2). LinkedIn's newer box takes the pictures in a window of its own (Upload from computer, then Next). Its link comes from the network (LinkedIn's View post), else from the top of the profile, the Page or
  their own posts by its first words.
- **Looking for it on the page that lists it** (extension 0.147.3; `lookOn` in `research/posting.ts`): Facebook draws
  a profile's or a Page's posts only once they're scrolled near, and nothing in a window hidden behind another. The
  owner's Page posts of 15 and 16 Nov 2026 were looked for while every post there still said "Loading...", so four that
  may have gone up were marked as not. Now the first post still loading is scrolled into view and waited on, by the
  clock, till the newest four are drawn, for up to 30 seconds; when they never draw it looks once more with the window
  in front, only while the person is away (decision 120). If it still can't see them, it says Facebook didn't load the
  Page's posts so it couldn't check, never that the post isn't there. Check if it posted looks the same way, further
  back (the newest 12). From extension 0.147.6 a post counts as there when its words match, with or without a link
  (`postShown`): Facebook leaves a new post's own link empty until it's pointed at, and cuts long words short with "…"
  before See more, which is left off before comparing. On 17 Nov 2026 the owner's 12 PM Page post was the first on
  the Page and still marked as not posted for both reasons. From extension 0.147.10 (migration 028900) a look a person
  asked for (Check if it posted, or Check again: `look_asked`, handed to the extension as `asked`) brings the window
  in front right away when the Page's posts didn't draw behind theirs, as a Check does (decision 120), and puts their
  window back after. On 18 Nov 2026 the owner's Check if it posted found the Page's newest post but said Facebook
  didn't load the Page's posts for the one under it: behind their window Facebook draws its newest post and nothing
  past it. A look on its own (10 minutes after a post that may have gone up) still comes in front only while they're
  away. A window Chrome doesn't show is waited on 10 seconds (`POSTS_HIDDEN_MS`), not 30, before that.
- **Behind the person's windows** (extension 0.146.0): the posting window sits beside theirs, mostly hidden while they
  work, where Chrome slows a page's timers to once a minute. The hands wait by the clock, never by how many looks they
  took, and the background wakes a hidden posting window, as its own timers aren't slowed. Before, a Page post's
  90 seconds after Publish, counted as 225 looks, could take nearly four hours, and every post due after it waited
  (on 16 Nov 2026 the 12 PM LinkedIn and Instagram posts went up at 1:52 and 1:53 PM).
- **Instagram** (part 10): first, anything Instagram asks over the page with a **Not Now** (Turn on Notifications,
  which hid Create on 21 Nov 2026) is closed with it, never with Turn On (extension 0.150.2); then **Create** on its
  home page (then **Post** when it asks which kind), the pictures or the person's video into Create new post, **OK**
  when it says a video goes up as a reel, **Original** under cropping's **Select crop** (else 4:5: Instagram starts on a square, which cut the bottom off a 4:5 picture's words; extension
  0.140.1), **Next** past cropping and editing, then the words in the caption box, the box left, and **Share**. Its link comes from the person's own newest posts, as
  Instagram's page asks for them, by its first words.
  - **The caption box is left before Share** (extension 0.160.5, `igLeaveCaption`). Instagram's caption box (Lexical)
    hands its words to the post only when it loses the focus (its `PolarisCreationLexicalUpdateOnBlurPlugin`). A
    person's press on Share moves the focus first; a script's click doesn't, so every Instagram post from 16 Nov to
    2 Dec 2026 went up with no caption and no hashtags, though the box and its count showed them. Tried in
    Instagram's own Create new post on 2 Dec 2026 (closed with Discard): the caption it would share stayed empty
    until the box was left, then held all the words. In a window behind the person's, where the box may never have
    had the focus, the box is told it was left (a `blur` event), which Instagram takes the same way. The steps say
    `caption:left` or `caption:told`.
- **Threads and X** (part 16, decision 41; `post-short.ts`): X's compose page (x.com/compose/post) or Threads' home
  page ("What's new?", else Create): the words in its first box, the pictures, then each post of the chain in a box of
  its own after **Add post** (X) or **Add to thread** (Threads), then **Post** (**Post all** with a chain). Its link
  comes from the note the network shows once it went, else from the top of the person's own profile by its first words.
  A Post the network keeps off (the words run past what it takes) is never pressed.
- **How it went** (`socialcontent.post.went`): up everywhere is **Posted**, with **See it on your profile**, **your
  Page** or **LinkedIn**; any place that didn't take it is **Didn't post**, saying why and where. A network's warning
  before anything was pressed stops posting and reading there for the day, for both social add-ons, and the post goes
  back to waiting.
- **Never twice:** once Post is pressed in a place it's never pressed there again on its own. One taken that hasn't
  said how it went within 20 minutes is marked as didn't post ("it may have gone up"), never retried. One still
  waiting a day past its time (the computer was off) is marked as didn't post too.
- **Post it now** (`socialcontent.content.post_now`, risk 2: the Assistant asks first) puts a draft or an OK'd post up
  now: its time becomes now, and it counts as the OK. On a post that didn't post the same command is **Try again** (see
  "Picking many posts"). Places it already went up in are left out. Since the owner's ask of 30 Nov it's on the
  Calendar too, as **Post now** under every post waiting to go up (`canPostNow`: a draft or OK'd one, not hidden, on a
  network the extension posts on), and beside OK it on a draft's own screen. A post that can't go is greyed, saying
  what it's missing rather than failing (`postNowNeeds`: its picture still being made, or `stillNeeds` but for a day,
  since now is its day; `stillNeeds` asks for a day last so that works). The command refuses in the same words.
- **Redo posts** (the owner, 15 Nov, after Instagram posts went up cut square): on the Calendar, on the web and the
  phone, **Select**, pick posts that went up or didn't go up (`canRedo`), then **Redo** on the bar
  (`socialcontent.content.redo`, risk 2: the Assistant asks first; no cap since the owner's second design, sent 500 at
  a time) puts them up again: the first on each network now, the rest one every 30 minutes on that network
  (`redoTimes`, `POSTING.redoEveryMs`), so a network never sees a burst. Each counts as the OK, and its time counts as
  the person's (`placed_by = 'person'`), so AI picks never moves it. One that **didn't go up** keeps where it went, so
  only the rest is tried again. One that **went up** goes up again everywhere it went: its places, link, numbers and
  next read are cleared, since they were the old post's, and the bar tells the person to delete the old one on the
  network, as HandsFreeOS can't take posts down. It says which it couldn't redo and why (one going up right now, one
  skipped, a draft or OK'd one, or what one still needs). What didn't go up now shows under **Lately** (it was **Went
  up lately**, and a post that went up nowhere dropped off the Calendar once its day passed).
- **The Calendar** says how many are OK'd and going up, whose computer puts them up, and warns when none is picked or
  it hasn't checked in for 10 minutes (`postingLines`, shared with the phone).
- **When a place doesn't work,** a problem report goes to Admin → Problem reports with job `post.profile`,
  `post.page` or `post.feed`: what the hands did, step by step, and the page's outline. Never a name.

## Your link

The owner, 24 Nov 2026: "the content creator posts are mentioning a link but there is not link in the post. i want the
option to put a link in the playbook and choose to put the link in the post, say it is in the bio, or put in the first
comment after the post is public". The AI wrote "link in bio" and "tap the link below" with no link anywhere.

- **The link** is set once for the business, at the top of the Playbook page, on the web and the phone
  (`socialcontent.link.save`, risk 1, `socialcontent.manage`: owners and admins; everyone sees it). It's checked as a
  web address and kept with `https://` in front when typed without (`cleanLink`); a null or empty one takes it off.
- **Where it goes, per network** (the owner's pick on a card, 24 Nov: a choice per network): **In the post** (on a line
  of its own after the words, before the hashtags, never cut), **Link in bio** (the words say so; the business keeps
  it in its bio itself) or **First comment** (written under the post once it's up; on Threads and X, the last reply in
  its chain). Until picked: Instagram's in the bio, as a link in an Instagram post can't be tapped; elsewhere in the
  post (`DEFAULT_LINK_PLACES`).
- **A post carries it only when its words point to it** (`content.link_place`). The AI is told, for each post, whether
  it may carry one and where it goes (`linkForAi`, the link quoted as data), and answers `link: true` when it points to
  it. What it writes is checked (`checkedPost`): with no link to carry, every sentence that points to one is left out
  of the words, hook, slides and chain (`withoutLinkTalk`), and a designed picture's words too. Only a call to go
  somewhere counts (`mentionsLink`: "link in bio", "link below", "click the link", a web address), never a link the
  post talks about ("send customers a booking link").
- **A post can't be OK'd while its link doesn't add up** (`stillNeeds`): one that carries a link when the business has
  none, or whose words point to one it doesn't carry. The post's sheet has a **Link** row (No link, In the post, Link in
  bio, First comment) to fix it, on the web and the phone.
- **Posts written before there was a link** carry it as soon as one is added, when their words point to one, in the
  place their words say (bio, first comment) or else the network's (`carryLink`). Their OK stays: their words haven't
  changed.
- **The first comment** (the owner's pick, 24 Nov: from the person's own profile, a Page's post too): the extension
  writes it under the post once it's up (`comment` on `socialcontent.post.next`; extension 0.153.0), on the post's own
  page, or on Facebook from the profile or Page where the post was found by its words. Once, never again. It says
  whether it went (`comment` on each place in `socialcontent.post.went`; an older build saying nothing counts as it
  didn't), and the sheet says so, with **Copy link** when it didn't. One that didn't go sends a problem report with job
  `comment.profile`, `comment.page` or `comment.feed`.

## Picking many posts

The owner's design (15 Nov), on the web and the phone. The Calendar has three looks, **List** (today and the next two
weeks, with Lately; the default), **Week** and **Month**; weeks start Monday. Each person's last look is kept (a
cookie on the web, the phone's own store), and the address carries `?look=&day=` on the web. `calendar.get` takes
`from` and `days` (1 to 42), so a week asks 7 days and a month the 6 weeks it shows; `recent` is the 30 days before
`from`. With no day picked, a week or month is asked for as `look` alone, and the server finds the one with today in
it (the business's time zone is its to know), so the screen asks once (speed audit, Nov 2026). The looks, ranges,
filters and what's picked are worked out once, in `calendar-looks.ts`.

- **Filters**: All, Waiting for your OK, OK'd, Posted, Didn't post and Hidden, each with its count (`shows`,
  `filterCounts`). A hidden post shows only under Hidden, with a Hidden badge and a dashed edge.
- **Select** puts a tick beside each post, each day, each week on Month, Lately, and one for everything shown.
  **Pick** adds Today, This week or This month, a kind in what's shown, or a kind at any date (everything, waiting,
  past, didn't post, hidden), which asks `socialcontent.content.pick` (up to 500, saying when there are more). Clear
  what's picked empties it.
- **The bar** says how many are picked and what they are (`summaryOf`), and offers only what fits them, with each
  button's count: **OK** (waiting ones: `.approve_many`), **Redo** (past ones go up again: `.redo`, with "Also redo
  the N that posted" before any that went up are included; waiting and OK'd ones are written again, below), **Check if posted** (`.look`), **Mark posted** (didn't post ones:
  `.mark_posted`), **Hide** or **Show again** (`.hide`, `hide: false` to show), and **Delete** (`.remove_many`).
  Every command takes up to 500 posts and says which it left alone and why; the screens send more in turns
  (`inTurns`).
- **Redo on posts waiting to go up** (the owner, 15 Nov: "should also have a redo option when selecting the posts")
  has the AI write drafts and OK'd posts again in new words (`canRewrite`). It asks first in a window (a sheet on the
  phone), then the worker action `socialcontent.content.rewrite_many` queues one `socialcontent.rewrite` job a post,
  20 seconds apart (`REWRITE_GAP_MS`), so the page needn't stay open. Each is written again as **Write it again**
  does (`rewriteOne`), so an OK'd one waits for an OK again. One that went up, was hidden or was deleted before its
  turn is left as it is; one already queued isn't queued twice. It waits for the main offer to be live, as writing
  does.
- **Hide** keeps the posts under Hidden. One not up yet is skipped too, so it never goes up while hidden; showing it
  again doesn't OK it again.
- **Delete** is for owners and admins (`records.archive`, as removing one is). It asks first, says it doesn't take
  posts down from the networks, and offers **Hide instead**. A post that went up can be deleted now; one going up
  right now can't. Others see who can.
- **A post that didn't post** shows why, then **Try again** (`.post_now`), **Check if it posted** (`.look`) and **Mark
  as posted** (`.mark_posted`, after asking, with its link if there is one, so its numbers are read). Checking asks the
  reading computer, which looks for it on the network by its first words (`socialcontent.post.look_next` and
  `.looked`, extension 0.140.6). It says Checking… while it looks, then that it isn't there and when it checked (and
  Mark as posted reads "Mark as posted anyway", and the check stays as **Check again**: the owner, 17 Nov 2026, as the
  Page posts the check had missed before extension 0.147.3 showed no way to look again), or why it couldn't look.
  Found, it's marked as posted with its link. It also looks once on its own, 10 minutes after a post that may have gone up is marked as didn't post
  (`LOOK.afterFailMs`).
- **The Assistant** does all of these (`socialcontent_pick_own_posts`, `_approve_own_posts`, `_hide_own_posts`,
  `_remove_own_posts`, `_mark_own_posts_posted`, `_check_own_posts`, `_rewrite_own_posts`); OK, Delete and Mark posted wait on a Confirm
  card.

## Its own posts' numbers

Part 11 (decision 19). About 2 and 7 days after a post went up, the reading computer reads its numbers in each place
it went up with a link, from 0.134.0 of the extension; at 7 days it's weighed against the business's own other posts
there, and one that did well goes into the Playbook beside the creators' standouts.

- **When** (`nextCheckAt`, `checkDue` in `own.ts`): going up sets `checks_due_at` for 2 days after it first went up
  anywhere; once every place has its 2-day read, for 7 days; then none. A 2-day read missed until the 7th day is left
  out, and the 7-day read takes its place. Only places that went up with a link are read.
- **Each minute, after posting,** the extension asks for the next post whose read is due (`socialcontent.own.next`,
  reader only), on the networks it posts on with no warning today. It's put off half an hour as it's handed out
  (`OWN.takenMs`), so a read never answered is simply asked again; reading twice changes nothing.
- **Reading** (the extension's `research/own.ts`): it opens the post by its link. On Instagram it reads the post's own
  answer by the number in its link (views on a video, likes, comments, shares), as a creator's post is read; on
  Facebook and LinkedIn the post's own page by the network's reader (reactions as likes, and comments: neither shows
  views or shares there). A warning stops it there for the day, for both social add-ons, with nothing said.
- **What it showed** (`socialcontent.own.read`): kept by place and read in `numbers`, each read once; a place that
  couldn't be read keeps why. The post's sheet shows **How it did** ("After 2 days: 1,240 views · 86 likes"), and the
  Calendar lists **Went up lately** (the 30 days before its days) with each post's latest line (`numbersLines`,
  shared with the phone).
- **Doing well** (`ownDoneWell`): at the 7-day read each place is weighed against the business's own posts there with
  their 7-day numbers, by the same rule as a creator's standouts (`STANDOUT`: 2 times the middle of up to 10 on each
  side, at least 4 that show the same number, and the least numbers a standout needs). The best place is kept
  (`done_well`), and `socialcontent.content.done_well` has the worker write the Playbook again, from the creators'
  noted standouts and up to 10 of the business's own posts that did well (`<own_posts>`, examples `O1`…), shown as
  **Your post** among its examples.

## When a read goes wrong

The same help Social Outreach's steps get (decision 142 in docs/outreach.md), for a read instead of a step:

- When the reading computer can't read a creator's profile or posts, or a search, its tab sends a view of the page
  (one numbered line per thing on screen, everything a person wrote hidden as "[2 words]") to the worker's
  `socialcontent.helper.look`. The AI sorts it (in the way, moved, refused, a warning, unclear) and takes one move at
  a time to clear the way: a pop-up's Close, Escape, a scroll, a wait. Never a press, a sign-in, a follow or a like
  (core's `mayClear`, and `checkedReadLook` here).
- When it cleared something, the read is tried once more. Otherwise a problem report goes to Admin → Problem reports
  with addon `socialcontent` and job `read.find`, `read.profile` or `read.posts`: the network's answer's status and
  the names of its parts, the page's outline and what the helper said and did. Never a name. A warning or a refusal
  is sorted as the network's limit; the rest need a fix, and the fix-it check reads them like any other.
- The work says why it failed in words the business reads on Settings → What it's doing. Signed out, or a page it can't
  read, rests that network's reading for 30 minutes; a warning stops it for the day for both social add-ons.

## Posts from 5-star reviews

A customer's new public 5-star review with words becomes a thank-you post on each network with posts in the plan,
around a picture of the review Design Studio draws (the owner said yes, 2026-12-04). Core's half is
`packages/core/src/addons/socialcontent/reviews.ts` and `ops/reviews.ts`; the worker's is
`apps/worker/src/addons/socialcontent/reviews.ts`. Design Studio's half is "A 5-star review as a post" in
`docs/designstudio.md`.

- **The switch:** Settings → Posting → **5-star reviews as posts** (`settings.review_posts`, on to start; owners and
  admins change it). It works while Design Studio is on too.
- **Asked first** (`socialcontent.review_posts`, shared): on, or why not (`off`, `offer` while the main offer isn't
  live, `no_networks` with no posts in the plan), and the picture sizes the plan's networks take, each once
  (`reviewPostNetworks`, `reviewPostSizes`): Instagram 3:4, the rest 4:5.
- **Handed over** (`socialcontent.content.from_review`, a `takesAsks` for system actors): it checks again that it's
  on and that the review is a public 5-star one, keeps only pictures ready in Your pictures, and emits
  `socialcontent.review.asked`. The worker's `socialcontent.review` job, one for each review, does the rest.
- **Written:** for each network, the AI writes the post the way Write a post does with My direction: told to thank
  them by first name for the review they left on Google or the review page, that the picture already shows it, so
  not to copy it out, and to quote no more than a few of their words, exactly (`reviewPostAsk`). It's a story post
  built on the main offer, like every post, in the business's voice.
- **Its picture** is a copy of Design Studio's in its network's size, among the post's files (`way: 'own'`), as From
  Your pictures does: never one the AI makes, never a carousel or words alone.
- **When it goes** (`reviewPostAt`): the plan's next open place when it's 3 days off or nearer; otherwise the soonest
  day of the next 7 with fewer than 3 posts on that network, at the plan's time that day, an hour later (then earlier)
  while another post is within the hour, inside AI picks' hours. With none, it waits with no day for a person to give
  it one. Either way it waits for an OK.
- **Once a network:** `content.from_review` is the review a post came from, held by a unique index with the network,
  so a job run again writes nothing twice, and gives a post that lost its picture on the way the picture.

## Rules worth knowing before changing anything

- **One extension for both social add-ons, never mixing them** (decision 1). It does this add-on's work only where
  it's on, and only through `socialcontent.*` operations. The pace on each network and a network's "stopped for the
  day" belong to the extension (the same browser, the same account), not to either add-on's tables, so add-ons never
  share data. It stays loaded by hand, never a Chrome Web Store extension.
- **Everything is read through the extension** (decision 3): no network's API and no paid data service. On
  Instagram it reads the answers Instagram's own pages load, asked for from inside its reading tab on the person's
  signed-in account, after opening each page as a person would, at a person's pace (6 to 12 seconds between pages, 3
  to 7 between answers, at most 400 a network a day, of which searches use at most 300). On Facebook and LinkedIn, which load no such answers, it reads
  the pages themselves with the extension's own readers (Social Outreach's), scrolling as a person does: the post
  search, then the people (Facebook: pages) search, for creators; a profile; and someone's posts (a Facebook profile
  itself, a LinkedIn member's recent activity). Neither network shows a post's views to others, so their standouts
  go by reactions plus comments. A LinkedIn post's time comes from its own number.
- **A post is judged against its neighbours, never the creator's best ever.** Followers and engagement grow, so the
  owner's rule is the posts around it: 5 posts where one has 100 likes and comments and the rest 20 to 50 makes the
  100 the one to learn from. The middle number (median) is used so one other big hit nearby doesn't hide a standout.
  A post needs at least 4 neighbours showing the same number, and at least 10 likes and comments or 500 views; posts
  under 7 days old wait and aren't anyone's neighbour. The numbers live once, in `STANDOUT`.
- **The server keeps the standout answer; screens only show it.** It's worked out again for all of a creator's posts
  on every save, since each post's neighbours change.
- **Creators are research, not customers.** They live in the add-on's own tables, never as people or records, and
  nothing here messages them.
- **One list per business** (decision 12): anyone who uses the add-on picks niches and creators; owners and admins
  (`socialcontent.manage`) pick the networks and whose computer reads, and that person must be able to use the add-on.
- **Only the reading computer takes work and saves what it read** (`socialcontent_not_reader` for anyone else). The
  queue holds one open job of a kind about the same thing at a time (a partial unique index), so asking twice never
  reads twice.
- **The extension's every-minute asks keep no command receipt** (`receipt: false` on `socialcontent.work.next`,
  `.own.next` and `.post.look_next`). Each is safe to send twice: work under way comes back first, and a read or a
  look handed out and never answered is asked again later. A receipt for each one went to every phone of the
  person's, about 4,000 rows a day that no screen reads. `socialcontent.post.next` keeps its receipt: sent twice
  without one, it would hand out two posts.
- **Only networks the extension reads can be picked** (`CONTENT_NETWORK_INFO[n].ready`: Instagram, Facebook and
  LinkedIn). The rest show as coming later (decision 2). LinkedIn's creators are read weekly and monthly on their own,
  like the others (the owner's pick, 8 Nov).
- **A creator a person ticked, added or skipped is theirs** (decision 31): `creators.picked_by` says who picked one
  (`ai` or `person`; ticking one the AI picked makes it the person's). The AI picks only from Suggested and swaps
  out only its own picks, so it never drops one a person chose or brings back one they skipped.
- **Setting up never writes before the main offer is live and its lists are filled** (decision 32), and every post
  it writes waits for an OK (decision 33).
- **A time a person set is theirs** (decision 27): AI picks moves only the posts it placed, never one a person set
  the time of, and never on I pick's networks. Moving keeps a post's OK, by the owner's pick (7b, 12 Nov).
- **Updating the calendar never deletes a post and waits for the person** (the owner, 2 Dec): changing posts a week
  only asks; the posts move when a person presses Update the calendar (risk 1, a Confirm card from the Assistant), and
  only the AI's waiting posts move, in their order.
- **At most 3 posts a day on one network**, whoever picks (decision 21): more from one account risks a network's
  limits.
- **Nothing the business posts goes up without a person's OK** (decision 15). The AI writes drafts; OKing one is risk
  2, so the Assistant asks first. Changing an OK'd post takes its OK back. The worker writes posts and pictures only
  through its own commands (`socialcontent.content.put`, `.pictured`), which make the record through core's
  `custom_record.create`, so the system may run that command (and `custom_record.update`) for an add-on.
- **Every post and idea is built on the main offer and its lists** (`OFFER_FOR_CONTENT`, in both `WRITE_SYSTEM` and
  `IDEAS_SYSTEM`): they're quoted as data in their own blocks, the price is never quoted, and never say is a hard
  rule. Nothing is written until the offer is live; the add-on reads the offer and never writes it.
- **Words on pictures are drawn by the worker, except OpenAI's whole graphics** (decisions 14 and 40): OpenAI's
  photos are asked for with no words in them and the words are laid over them (decision 39); a whole graphic, words
  and all, is kept only when the check passes it, and how often one is tried follows how the last ones did.
- **A business's own photo is never sent to OpenAI, never changed, and never failed for what's in it** (design tools,
  part 6). Words go over it only when someone asks, and Post it plain puts it back.
- **Fixing a picture's words by hand never asks an AI** (design tools, part 6): Draw it again draws the same design
  with the new words, at no cost.
- **Every picture is checked before it's kept** (decision 40): a design that fails is designed again, or its photo
  made again when the mistake is in the photo (the owner, 15 Nov), up to twice more (16 Nov), and what still fails
  shows beside the picture; a graphic that fails is never kept, and a graphic the check couldn't look at isn't kept
  either.
- **A fact found online always keeps the page the search really found** (decision 38): the facts ask may only point
  at pages from the search's own results, and a post names its source in plain words, never adding a number or claim
  the fact doesn't give.
- **The mix, topics and looks are worked out in core, not left to the AI** (decisions 34 to 40): the AI is told the
  kind, topic and look, and what comes back is held to them (`checkedPost`, `checkedDesign`).
- **A post goes up once in each place** (part 9). Once Post is pressed in a place it's never pressed there again on
  its own; one that may have gone up is the person's to look at, and Post it now leaves out the places it went up in.
  The one exception is the person's own **Redo posts** on one that went up (the owner, 15 Nov): it goes up again
  everywhere, and the old one is theirs to delete on the network.
- **A post never promises a link it won't have** (the owner, 24 Nov): the AI points to the business's link only when
  the post carries it, says where it is, and never types the address itself; what it writes is checked in core, and a
  post whose words and link don't agree can't be OK'd. The first comment is written once, from the person's own
  account, and never again.
- **HandsFreeOS never takes a post down from a network** (the owner, 15 Nov). Deleting posts takes them off the
  Calendar only, and says so; Hide keeps them. Only owners and admins delete; anyone who uses the add-on hides.
- **A hidden post never goes up**: hiding one not up yet skips it, and showing it again leaves it for a person to OK.
- **Mark as posted is only for a post that didn't post**, and only a person does it, after asking: it's their word
  that it's up on the network. Check if it posted is the way to let HandsFreeOS look.
- **A Page's post never switches the person's profile:** it goes through Meta Business Suite, so Social Outreach,
  working at the same time, stays the person.
- **The business's own posts are weighed only against its own** (part 11): in the same place, by their 7-day numbers,
  never against creators', so a small business's good post counts as one.
- **A post from a review is a thank-you, never a copy of it** (the owner, 2026-12-04). The AI quotes no more than a
  few of their words, exactly; the picture is Design Studio's, the person's own, never remade; and it waits for an OK.
- **Watching videos is opt-in** (decision 9, part 4): a switch that starts off, a notice that it uses more AI, and a
  way to try it on a few videos first. Only networks marked `watches` are watched (Instagram). The video is fetched
  only from Instagram's video servers, and the worker takes a watch only from the reading computer, for work it took.

## Not yet

- Videos over 25 MB: core's most for a file. A longer video needs making smaller first (phones offer it when
  sharing).
- Posting's boxes are built from the networks' usual words and roles, not yet from page outlines of them: the first
  problem reports (`post.*`) will say what to fix.
- Reading a Facebook or LinkedIn post's shares and views: neither shows them on the post's own page.
- Removing a post's older AI pictures: a picture made again replaces them on the post, but the old files stay among
  its files, since deleting a file is a person's step.
- TikTok and YouTube (part 7).
- Changing the words on a photo-style picture made before design tools part 6: its photo wasn't kept, so it needs
  Make it again first.
- Words over a carousel of the person's own photos: words go over one photo.
- Reading a Threads or X post's views and reposts: the readers take likes and replies (part 17). X's own count (a link as 23 characters, some emoji as 2) isn't followed: the writer leaves
  room, and a post X keeps off is said, never pressed.
- LinkedIn company pages' posts (members' posts are read), and watching Facebook's and LinkedIn's videos.
