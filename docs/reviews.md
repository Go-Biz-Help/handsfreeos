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
  review the layout shows on a page of its own, `?show=all`).
- **Which reviews:** the sources (Google, Facebook, the business's own page), at least N stars (a Facebook
  recommendation passes any; a "doesn't recommend" only at 1), only ones with words, how many, and ones picked to go
  first, which still follow the rest. Worked out in one place, `pickWidgetReviews`, for the preview, the public page and
  the Assistant.
- **The top** always says the true average and count for the sources shown (`widgetSummaryOf`, from the totals of every
  public review, `reviewWidgetTotals`), and a filtered layout says so under it ("Showing reviews 4 stars and up").
- **Look:** a form's `FormDesign` (light or dark, colours, font, text size, corners, spacing, button style), with Match
  my website (`/v1/reviews/website-style`) and the brand kit; null is the business's look. Drawn by the same
  `FormLookFrame` and `ReviewWidgetView` in the editor's preview and on the site.
- **On the site:** `/r/<site>/w/<id>?embed=1` in an iframe, with `/embed/v1/reviews.js` (the form's height script) so the
  box fits. It's framed only by the sites listed under Add to your site (`lib/reviews/frame.ts`, like a form's), and
  `reviewWidgetSnippet` writes the code. Changes are live at Save; there's no draft to publish. Taking one off
  (`review_widget.archive`) makes its page a 404 at once.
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
