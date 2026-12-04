-- =============================================================================
-- AI answer drafts for reviews (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md, "Extras the owner said yes to").
--
--        A new public review (Google, or one written on the business's own
--        page) gets an answer drafted in the business's voice, kept beside it
--        until a person posts it, changes it or dismisses it. Nothing is ever
--        posted without a person: the draft is only words on Reviews.
--
--        `reply_draft`: the drafted answer, and when it was drafted. Only the
--        worker writes one (review.save_draft); a person clears it by posting
--        an answer or dismissing it.
--
--        `draft_answers` on the Reviews page's settings: on to start, so a
--        business hears nothing until it has a draft waiting. Turning it off
--        stops new drafts; Draft it for me still writes one when asked.
--
--        The AI's tokens count as their own line on the business's statement.
-- =============================================================================

alter type app.ai_usage_source add value if not exists 'reviews';

alter table app.reviews
  add column reply_draft text check (reply_draft is null or char_length(reply_draft) between 1 and 4000),
  add column reply_drafted_at timestamptz;

-- Posting an answer (review.reply) and Dismiss (review.dismiss_draft) clear it, as the person.
grant update (reply_draft, reply_drafted_at) on app.reviews to authenticated;

-- The table holds the Reviews page's settings: asking for reviews, and now answer drafts.
alter table app.review_ask_settings
  add column draft_answers boolean not null default true;
grant update (draft_answers) on app.review_ask_settings to authenticated;
