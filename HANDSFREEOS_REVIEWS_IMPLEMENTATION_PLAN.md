# Reviews: Google, your own reviews, and reviews on your website

The owner's ask (2026-12-04): "make sure they can connect to their Google Business Profile reviews and automatically
request a review when the business would want. Also need an internal review system where it's not on GBP because
some businesses are online, not local. Also need to build different layouts with a design feature similar to forms
so that they can be embedded on a website."

## What was there already (M16)

- **Reviews** (`/app/w/<id>/reviews`): connect a Google Business Profile or a Facebook Page through the worker's
  OAuth (`apps/worker/src/http/oauth.ts`, `reviews/google.ts`), read their reviews every hour (`reviews/sync.ts`),
  and answer Google ones from here. The tables are `app.review_connections` and `app.reviews`
  (`20260929000200_reviews.sql`).
- **Review link** in Settings → Workspace (`settings.links.review`), sent by `{{links.review}}` in workflows, and the
  recipe "Appointment follow-up + review".
- Google was never switched on in production: the worker has no `GOOGLE_REVIEWS_OAUTH_CLIENT_ID` and
  `GOOGLE_REVIEWS_OAUTH_CLIENT_SECRET`, and Google has to approve the Cloud project for the Business Profile APIs
  first. "Reviews: Google Business Profile" in `docs/operations.md` is the owner's part.

## The owner's decisions

1. **Unhappy customers (2026-12-04, card):** "Google for everyone, private box too". Everybody who opens the review
   page can post on Google. Low stars (1 to 3) also get a box to tell the business privately first, with Google
   (and a public review on the page) still offered under it. Never hide the Google choice from anybody: Google's
   policy forbids asking only happy customers, and the FTC treats it as deceptive.
2. **Own reviews show right away (2026-12-04, card):** "Right away, hide only bad ones". A review written on the
   business's own page shows on its website at once; the business can hide one with a reason (spam, rude, not about
   the business, private details, not a real customer) and show it again. No approval queue: holding back honest bad
   reviews breaks the FTC's rules.
3. **Filter a layout by stars (2026-12-04, the owner's words):** "They should be able to filter reviews that show by
   the stars". Each website layout has "Show reviews with at least N stars". Its average and count stay the true ones,
   so a filtered layout never reads as all of them.
4. **Core, not an add-on** (Claude's reading, told to the owner): it grows the Reviews page every plan has.

## Parts, each its own pull request

### Part 1: your own review page (the internal reviews)

- `app.review_provider` gains `own`. An own review has no connection (`connection_id` null), `shared` false when it
  was told privately (private feedback), the reviewer's contact details kept for the business only, and can be hidden
  from the business's website with a reason (spam, rude, not about the business, private details, not a real
  customer). Hiding never deletes it.
- **The page:** `/r/<site>` on the business's pages address (a branded domain too). Stars first. 4 or 5 stars: "Post
  on Google" (when there's a review link) and "Write it here". 1 to 3 stars: "Tell us what happened" (private), with
  "Post a public review instead" and "Post on Google" under it. Signed out, through the worker
  (`/public/review/:site`), with the honeypot, Turnstile and per-address limits forms use.
- **Reviews page:** own reviews in the list ("On your page"), private feedback marked Private and kept out of the
  average, an answer to an own review shown under it on the website, and Hide / Show. A "Your review page" card with
  the link, Copy, a QR code and Open.
- Commands: `review.submit_own` (system), `review.hide`, `review.show`; `review.reply` takes own reviews (kept
  here, nothing to post). The worker tells the business: a bell and push for private feedback, and the alerts the
  Assistant set up for low stars.

### Part 2: asking for reviews on their own

- **Ask for reviews** on the Reviews page: on or off (off to start), which moments (an appointment marked done, an
  invoice paid, an order delivered, a lead won), how long after (2 hours to start), text or email (text when they
  agreed to texts, else email), one reminder 3 days later if they haven't opened it, and never the same person more
  than once in 90 days (or after they've reviewed).
- `app.review_asks`: each ask, its moment, its link's public half, when it went, was opened, and what came of it
  (posted here, chose Google, told privately). The link is `/r/<site>/<public_ref><code>`, its code signed the way a
  booking's change-or-cancel link is (booking/links.ts), so nothing secret is kept and the reminder can rebuild it. A
  review that comes through it is a real customer's (`reviews.ask_id`). Built that way rather than with a hashed key
  (2026-12-04).
- The worker arms an ask from the moment's event and sends it like a reminder (booking/deliver.ts: consent, STOP,
  quiet hours, a fixed clientId). A customer's page gets **Ask for a review** to send one now.

### Part 3: Google fills itself in

- Connecting Google keeps the place's `metadata.newReviewUri` on the connection (`review_connections.review_url`),
  and the review page offers it for "Post on Google" when Settings → Workspace's review link is empty, so it works
  without hunting for the link. A typed link wins. Kept on the connection rather than written into the workspace's
  settings, because the worker never changes a business's settings (2026-12-04).
- The owner's steps in `docs/operations.md`, "Reviews: Google Business Profile".

### Part 4: reviews on the business's website

- `app.review_widgets`: a name, a layout, what it shows (sources, the fewest stars, only ones with words, how many,
  hand-picked), a Leave a review button, and a design like a form's (`FormDesign`'s colours, font, corners, text size;
  its "inside the boxes" and "box outlines" colours are the cards and their edges), the sites allowed to show it.
- Layouts: **Grid** (a wall of cards), **Carousel** (slides on its own or with arrows), **List**, **Badge** (a small
  "4.9 ★ from 132 reviews" that opens the reviews) and **Spotlight** (one big review at a time).
- An editor like a form's: Layout, What shows, Design (with Match my website and the brand kit), and Add to your site
  (the snippet, `/embed/v1/reviews.js`, and the sites allowed). The live preview is the public page, as forms do.
- Honest by design: the average and the count are always the true ones for the sources shown, and a widget never says
  "all reviews" when it's filtered. Google's reviews say they're from Google.
- Hide from my website on Reviews (the button part 1 held back), with a reason. A review hidden for its words still
  counts its stars in the average; spam and the like don't (2026-12-04, so hiding never improves the number).
- Built 4 Dec 2026: see "On your website" in `docs/reviews.md`. The embedding extras below come after it.

### Extras the owner said yes to (2026-12-04), each its own pull request after parts 1 to 4

- **AI answer drafts:** a new public review gets a drafted answer in the business's voice, waiting for OK. **Built 4
  Dec 2026:** new Google reviews and own-page reviews get one, with Post answer and Dismiss on Reviews, Draft it for me
  in every answer box, and an Answer drafts switch (on to start). See "Answer drafts" in `docs/reviews.md`.
- **Low-star alerts** by push (and text, for whoever turns it on), without the Assistant's alert set up first.
- **One gentle reminder** on an ask nobody opened (part 2 already plans it).
- **A 5-star review as a social post:** Design Studio's template with the review, sent to Content Creator. **Built 4
  Dec 2026:** a new public 5-star review with words, from Google or the business's own page, is drawn on the Customer
  review template in each size the plan's networks take, kept in Your pictures, and written into a thank-you post for
  each network, waiting for an OK. Content Creator's switch is Settings → Posting → 5-star reviews as posts. New Google
  reviews now emit `review.received` too. See "Posts from 5-star reviews" in `docs/reviews.md`.
- **Team leaderboard:** which team member customers name most in reviews.
- **QR code and NFC card** that open the review page in person (the QR is in part 1; the card is a printable link).
- **More review sites in one list:** Facebook is there; Yelp and Trustpilot where their APIs allow it.

### Embedding extras the owner said yes to (2026-12-04), in part 4 or right after it

- Layouts: slider, grid, wall of cards, floating badge ("4.9 ★ from 120 reviews"), and a small pop-up that shows
  recent reviews one at a time.
- A **Leave a review** button that opens the review page.
- Filters by stars, source, keyword or team member, and pinning favourites to the top.
- Brand colours and fonts filled in (Match my website, the brand kit), light and dark.
- One snippet anywhere. WordPress gets a small plugin; Wix and Squarespace take no outside blocks without their own
  app review, so they get click-by-click "paste it here" guides.
- View and click counts for each layout.
- **Built 4 Dec 2026** (the owner picked these first, then AI answer drafts, then 5-star posts): the floating badge and
  the pop-up (left or right corner), "that mention" words and team members, view and click counts, the WordPress plugin
  and the site builders' steps. The slider, grid and wall were already the carousel and grid; light and dark and the
  brand kit came with part 4. See "On your website" in `docs/reviews.md`.
- Google star snippets: **skipped (the owner's pick, 2026-12-04, card).** Google has ignored review markup a business
  puts on its own site about itself (LocalBusiness and Organization) since September 2019, so the stars wouldn't show.
  Don't add review markup to the layouts.
