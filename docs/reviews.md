# Reviews

What customers said about a business, in one list on **Reviews** (`/app/w/<id>/reviews`), every plan. The build order
and the parts still to come are in `HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md`.

## Where reviews come from

- **Google Business Profile and Facebook Pages** (M16). The business signs in through the worker's OAuth
  (`apps/worker/src/http/oauth.ts`), the worker reads their reviews every hour (`apps/worker/src/reviews/sync.ts`), and
  a Google review can be answered from here (the answer is kept first and posted after). They stay Google's and
  Facebook's: leaving HandsFreeOS loses none of them. Google is not switched on in production yet: see the plan's "What
  was there already".
- **The business's own review page** (part 1): `/r/<site>` on the business's pages address, its own domain too
  (`/r/` is in `PUBLIC_PREFIXES`, `packages/core/src/hosting/branded-paths.ts`). For businesses that aren't local, or
  want reviews of their own. Kept in `app.reviews` with provider `own` and no connection.

## The review page

- Stars first (`apps/web/src/components/reviews/public-review.tsx`, words in `packages/core/src/reviews/words.ts`).
  - 4 or 5 stars: **Post on Google** (when Settings → Workspace has a review link) and **Write it here instead**.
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

## Private feedback

`shared = false`: told to the business, never shown on a website. It has the reviewer's email and phone, for the team
only. It's left out of the average, the count and the unanswered list (`review.list`'s `summary.privateFeedback` counts
it), and can't be answered as a review (`review_not_answerable`): the way back is their phone or email.

## Hiding one from the website

`review.hide` (with a reason: spam, rude, not about the business, private details, not a real customer) and
`review.show` work on own reviews only. Hiding never deletes; the team still sees it. The website layouts that honour it
come in part 4, and so does the button for it, so the screens don't offer it yet.

## Rules worth knowing before changing anything

1. **Google is offered to everyone** (the owner, 2026-12-04). Low stars also get a private box first, but the Google
   button and a public review stay on every path. Google's policy forbids asking only happy customers for reviews, and
   the FTC treats it as deceptive. Never build a flow that hides the Google choice from anybody.
2. **Own reviews show right away** (the owner, 2026-12-04). There is no approval queue. The business can hide one with
   a reason and show it again; holding back honest bad reviews breaks the FTC's rules.
3. **Website layouts filter by stars, honestly** (the owner, 2026-12-04). A layout can show "at least N stars", but its
   average and count stay the true ones for the sources shown, and it never says "all reviews" when it's filtered.
4. **No star snippets** (the owner, 2026-12-04). Google has ignored review markup a business puts on its own site about
   itself since September 2019, so the layouts don't add it.
5. **Core, not an add-on.** Reviews are on every plan.
