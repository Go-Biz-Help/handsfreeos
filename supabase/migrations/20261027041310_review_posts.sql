-- =============================================================================
-- A 5-star review as a social post (HANDSFREEOS_REVIEWS_IMPLEMENTATION_PLAN.md,
-- "Extras"; the owner, 4 Dec 2026; docs/socialcontent.md, "Posts from 5-star
-- reviews").
--
--        A new public 5-star review with words is drawn by Design Studio from
--        its review template, and AI Social Media Content Creator writes a
--        post around the picture for each network in its plan, waiting for an
--        OK like every post.
--
--        `content.from_review` is the review a post was made from: the job
--        that writes them asks it before writing one, so a job tried again
--        never writes a second post for the same review on a network (the
--        unique index), and the post can say where it came from.
--
--        `settings.review_posts` is the switch in Settings → Posting, on until
--        an owner or admin turns it off.
--
--        Only adds columns and an index, so the running code keeps working.
-- =============================================================================

alter table addon_socialcontent.content
  add column from_review uuid;

create unique index content_from_review_once
  on addon_socialcontent.content (workspace_id, from_review, network)
  where from_review is not null;

alter table addon_socialcontent.settings
  add column review_posts boolean not null default true;
