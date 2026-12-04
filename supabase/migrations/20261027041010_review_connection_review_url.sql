-- =============================================================================
-- Google's own "write a review" link for a connected place (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md, part 3).
--
--        Connecting Google reads the place's `metadata.newReviewUri` and keeps it on the connection. The business's
--        review page offers it for "Post on Google" when Settings → Workspace has no review link of its own, so it
--        works without hunting for the link. A link typed in Settings → Workspace always wins.
--
--        Kept on the connection, not written into the workspace's settings: the worker never changes a business's
--        settings, and disconnecting Google takes the link away with the rest of what it read.
-- =============================================================================

alter table app.review_connections
  add column review_url text
    check (review_url is null or (review_url ~ '^https://' and length(review_url) <= 500));

-- The team reads it with the rest of the connection; only the worker writes it.
grant select (review_url) on app.review_connections to authenticated;
