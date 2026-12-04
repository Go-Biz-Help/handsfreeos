# Reviews

What customers said about a business, in one list on **Reviews** (`/app/w/<id>/reviews`), every plan. The build order
and the parts still to come are in `HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md`.

## Where reviews come from

- **Google Business Profile and Facebook Pages** (M16). The business signs in through the worker's OAuth
  (`apps/worker/src/http/oauth.ts`), the worker reads their reviews every hour (`apps/worker/src/reviews/sync.ts`), and
  a Google review can be answered from here (the answer is kept first and posted after). They stay Google's and
  Facebook's: leaving HandsFreeOS loses none of them. Google is not switched on in production yet: "Reviews: Google
  Business Profile" in `docs/operations.md` has the steps, and the plan's "What was there already" says why.
- **The business's own review page** (part 1): `/r/<site>` on the business's pages address, its own domain too
  (`/r/` is in `PUBLIC_PREFIXES`, `packages/core/src/hosting/branded-paths.ts`). For businesses that aren't local, or
  want reviews of their own. Kept in `app.reviews` with provider `own` and no connection.

## The review page

- Stars first (`apps/web/src/components/reviews/public-review.tsx`, words in `packages/core/src/reviews/words.ts`).
  - 4 or 5 stars: **Post on Google** (when there's a Google link) and **Write it here instead**. The link is
    Settings → Workspace's review link, or else the one Google gave for the place when it was connected
    (`review_connections.review_url`, from its `newReviewUri`; `googleReviewLinkOf` in core). Only https.
  - 1 to 3 stars: **Tell them what happened**, privately, with **Post a public review here** and **Post on Google**
    under it.
- Signed out, through the worker: `GET` and `POST /public/review/:site` (`apps/worker/src/http/reviews.ts`). It uses
  forms' honeypot, Turnstile check and per-address limits. `private.review_route` finds the business by its booking
  site's name.
- `review.submit_own` (system only) keeps it. It matches the customer only when exactly one has that email or phone,
  and emits `review.received`. The worker (`onReviewReceived`, `apps/worker/src/handlers/reviews.ts`) then:
  - for a public one, sends the low-star alerts the Assistant set up (`alertOnReview`);
  - for a private one, makes a task, due today, to get back to them, with their words, phone and email.
- A new Google or Facebook review the hourly read brings, posted in the last 3 days, emits `review.received` too
  (`review.arrived`, system only, from `apps/worker/src/reviews/sync.ts`), so add-ons hear of every new review. The
  sync already sends its alerts and drafts its answer, so `onReviewReceived` leaves those to it. The years of reviews
  the first read of a new place brings tell nobody.
- The Reviews page has a **Your review page** card with the link, Copy, Open and a QR code to download, and points to
  Settings → Calendars → Booking site when there's no pages address yet.

## Asking for reviews

Reviews → **Ask for reviews** (`app.review_ask_settings`, off to start) sends customers their own link to the review
page after the moments the business ticks: a job or appointment marked done, an invoice paid, an order done, a deal
won. Each ask is a row in `app.review_asks`.

- **Arming.** The worker hears the moment's event (`appointment.completed`, `invoice.paid`, `order.status_changed` to
  done, `lead.won`) and runs `review_ask.arm`, which holds the rules: asking on, that moment ticked, the customer not
  archived and reachable, not asked in the last 90 days, and not already reviewed (a shared own review, or an ask that
  ended in a review or a trip to Google). One ask per moment per thing, whatever runs twice. After a job, with
  Automations' Thank-you after the job on, it waits at least a day so the customer doesn't get two messages in a row.
- **Sending.** When it's due, it goes like a reminder (booking/deliver.ts): a text when they've agreed to texts and
  texting is ready, else an email; quiet hours wait; STOP is never overridden; a fixed clientId sends it once. What
  stopped it is kept as `skip_reason` and shown on Reviews.
- **The reminder.** Three days later, someone who hasn't opened it gets one reminder, the way the ask went, when the
  reminder is on.
- **The link.** `/r/<site>/<public_ref><code>`, signed like a booking's change-or-cancel link (booking/links.ts). The
  page says hello by first name. It's counted as opened when the page, open in their browser, says so (a phone's link
  preview loads the page but runs nothing), and a Google click is noted the same way. A review sent through it carries
  `reviews.ask_id` and the ask's `outcome`. A link that doesn't check out still opens the plain page.
- **By hand.** A customer's ⋯ menu has **Ask for a review** (`review_ask.send`): it goes now, but not while one is
  waiting for them or within 3 days of the last.

## Private feedback

`shared = false`: told to the business, never shown on a website. It has the reviewer's email and phone, for the team
only. It's left out of the average, the count and the unanswered list (`review.list`'s `summary.privateFeedback` counts
it), and can't be answered as a review (`review_not_answerable`): the way back is their phone or email.

## Answer drafts

Each new public review the business can answer from here gets an answer drafted in its voice, waiting on Reviews for a
person's OK (the owner said yes, 2026-12-04: "AI reply drafts to OK").

- **Which reviews:** a Google review read in the last 3 days that nobody answered on Google yet, and a review left for
  everyone on the business's own page. Not Facebook's (an app can't answer them), nothing told privately, and not the
  years of reviews the first read of a newly connected place brings.
- **How:** the worker's `review.draft_answer` job (`apps/worker/src/reviews/drafts.ts`), one per review, scheduled by
  the sync and by `review.received`. The AI gets the business profile and its tone of voice (`groundingBrief`) and
  core's `REVIEW_ANSWER_SYSTEM` (`packages/core/src/reviews/answer-draft.ts`): short, thanks by first name, sorry and a
  way back for a complaint, never an offer, never confirming someone is a client, the review's own language. An answer
  with a blank left in it, like [Name], is never kept. The draft is kept by `review.save_draft` (system) in
  `app.reviews.reply_draft`. Its tokens are the business's AI use, source `reviews`, inside its daily limit and
  balance; out of either, there's simply no draft.
- **On Reviews:** the draft sits in its box under the review, waiting for your OK: change it, then **Post answer**
  (`review.reply`, which clears it), or **Dismiss** (`review.dismiss_draft`). "N answers drafted" shows only those.
- **Draft it for me** in any answer box: `POST /v1/reviews/draft-answer` on the worker (signed in, reviews.manage)
  hands back an answer and keeps nothing; only Answer posts it.
- **The switch:** Reviews → Answer drafts, on to start (`review.set_answer_drafts`, kept as
  `app.review_ask_settings.draft_answers`). Off stops new drafts; drafts waiting stay, and Draft it for me still works.
- **The Assistant** sees each draft in `list_reviews` (`draftedAnswer`), posts one with `answer_review`, and can dismiss
  one or flip the switch.

## Posts from 5-star reviews

A new public 5-star review with words, from Google or the business's own page, becomes a thank-you post on each
network in AI Social Media Content Creator's plan, around a picture of the review that Design Studio draws, each
waiting for an OK (the owner said yes, 2026-12-04: "Design Studio's template with the review, sent to Content
Creator"). It works while both add-ons are on, and Content Creator's switch is Settings → Posting → **5-star reviews as
posts**, on to start. Reviews only says a review arrived (`review.received`); the rest is the add-ons'.
"A 5-star review as a post" in `docs/designstudio.md` and "Posts from 5-star reviews" in `docs/socialcontent.md` have
how. Facebook's recommendations have no stars, so they never become posts.

## Hiding one from the website

`review.hide` (with a reason: spam, rude, not about the business, private details, not a real customer) and
`review.show` work on own reviews only: **Hide from my website** on the review, on Reviews. Hiding never deletes; the
team still sees it, marked Hidden from your website. Google's and Facebook's reviews stay on Google and Facebook.

A review hidden for its words (rude, private details) still counts its stars in the average, on Reviews and on the
website, so hiding never improves the number. Spam, not about the business and not a real customer were never a
customer's review of it, so they aren't counted (`REVIEW_HIDDEN_NOT_COUNTED`, core's `reviews/widgets.ts`).

## On your website

Reviews → **On your website**: layouts of reviews a business puts on its own site (`app.review_widgets`, part 4).

- **Layouts:** Grid, Carousel (arrows; it slides), List, Spotlight (one big review at a time, moving on every 8 seconds
  unless the visitor is reading or prefers things still) and Badge (a small "4.8 ★ from 132 reviews" that opens every
  review the layout shows on a page of its own, `?show=all`). In a corner of every page instead (the embedding extras,
  `isCornerLayout`): **Floating badge** (the badge, which opens the reviews in a panel over the page) and **Pop-up**
  (recent reviews one at a time in a small card, after 3 seconds, every 8 seconds unless the visitor is reading or
  prefers things still; closed, it stays closed for the visit). `corner` is bottom left or bottom right.
- **Which reviews:** the sources (Google, Facebook, the business's own page), at least N stars (a Facebook
  recommendation passes any; a "doesn't recommend" only at 1), only ones with words, only ones that mention a word or a
  team member's name (`keywords`, up to 10: whole words, any case, accents ignored, so "Mike" finds "Mike’s" but not
  "Mikey"; the editor offers the team's first names), how many, and ones picked to go first, which still follow the
  rest. Worked out in one place, `pickWidgetReviews` (with `mentionsMatcher`), for the preview, the public page and the
  Assistant.
- **The top** always says the true average and count for the sources shown (`widgetSummaryOf`, from the totals of every
  public review, `reviewWidgetTotals`), and a filtered layout says so under it ("Showing reviews 4 stars and up, that
  mention “Mike”"). A word filter never changes the average either.
- **Look:** a form's `FormDesign` (light or dark, colours, font, text size, corners, spacing, button style), with Match
  my website (`/v1/reviews/website-style`) and the brand kit; null is the business's look. Drawn by the same
  `FormLookFrame` and `ReviewWidgetView` in the editor's preview and on the site.
- **On the site:** `/r/<site>/w/<id>?embed=1` in an iframe, with `/embed/v1/reviews.js` (the form's height script) so the
  box fits. It's framed only by the sites listed under Add to your site (`lib/reviews/frame.ts`, like a form's), and
  `reviewWidgetSnippet` writes the code. Changes are live at Save; there's no draft to publish. Taking one off
  (`review_widget.archive`) makes its page a 404 at once.
- **In a corner:** a floating badge or pop-up is one line, pasted once for every page:
  `/embed/v1/reviews-float.js` with `data-src` the layout's page (`lib/reviews/float-script.ts`). It puts
  `/r/<site>/w/<id>?embed=1&float=1` in a frame fixed to the corner and keeps the frame just the size of what shows
  (the page says its size, corner and when it was closed: `hfos:reviews-float`), so the rest of the site stays
  clickable. Which corner is the layout's own, so changing it needs no new code; switching between a corner layout and
  one in a spot does, and the editor says so. In-page code pasted before a switch shows a floating badge as the badge
  and a pop-up as the spotlight; opened on its own, any of them is a list.
- **Putting it on a site builder:** Add to your site's Your site is on gives click-by-click steps for WordPress, Wix,
  Squarespace, GoHighLevel, Webflow and anything else (`REVIEW_WIDGET_BUILDERS`, core's `reviews/install.ts`; the
  Assistant's places map gives the same words). Wix and Squarespace take no outside blocks without their own app review,
  so they get paste-it-here steps, with what their plans allow. WordPress gets a small plugin,
  `/embed/v1/handsfreeos-reviews.zip` (`lib/reviews/wp-plugin.ts`, this app's address written in): a
  `[handsfreeos_reviews url="…"]` shortcode for one spot, and Settings → HandsFreeOS Reviews → On every page for a
  corner layout. It takes only a layout's own address and keeps nothing about visitors.
- **Views and clicks:** `app.review_widget_days`, a row a day (UTC) per layout. The layout's page says it was seen, and
  each click through it (Leave a review, a review on Google or Facebook, opening a badge), from the visitor's own
  browser and only inside another site's frame (`widget-counts.tsx`), to the worker's
  `POST /public/review/:site/w/:id/seen`, as a form's views are counted. The editor and the list show the last 30 days
  (`reviewWidgetSeen`). A layout taken down counts nothing; nothing in it says who.
- **Never on the site:** private feedback, a hidden review, contact details, or whether a review is hidden. The worker's
  `GET /public/review/:site/w/:id` drops them before anything leaves.

## Rules worth knowing before changing anything

1. **Google is offered to everyone** (the owner, 2026-12-04). Low stars also get a private box first, but the Google
   button and a public review stay on every path. Google's policy forbids asking only happy customers for reviews, and
   the FTC treats it as deceptive. Never build a flow that hides the Google choice from anybody.
2. **Own reviews show right away** (the owner, 2026-12-04). There is no approval queue. The business can hide one with
   a reason and show it again; holding back honest bad reviews breaks the FTC's rules.
3. **Website layouts filter by stars, honestly** (the owner, 2026-12-04). A layout can show "at least N stars", but its
   average and count stay the true ones for the sources shown, and it never says "all reviews" when it's filtered.
   Hiding a review for its words never takes its stars out of the average.
4. **No star snippets** (the owner, 2026-12-04). Google has ignored review markup a business puts on its own site about
   itself since September 2019, so the layouts don't add it.
5. **Core, not an add-on.** Reviews are on every plan.
6. **Every ask opens the business's own page** (the owner, 2026-12-04, with rule 1). Asks never go only to customers
   who seem happy, and the page they open offers Google to everyone.
7. **An answer drafted by the AI never posts itself** (the owner, 2026-12-04: drafts "to OK"). It is words on Reviews
   until a person presses Post answer, and it never offers a refund or anything else, or confirms someone is a client.
8. **A post from a review never changes their words** (the owner, 2026-12-04). The picture shows them as written, cut
   short only with an ellipsis, with their first name and an initial, never their whole name; the post thanks them
   and waits for a person's OK like every post.
