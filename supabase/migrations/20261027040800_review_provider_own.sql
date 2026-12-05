-- =============================================================================
-- Reviews a business collects itself (the owner, 2026-12-04): "an internal
-- review system where it's not on GBP because some businesses are online, not
-- local". They're kept beside the Google and Facebook ones as provider 'own'.
--
-- On its own, because a value added to an enum can't be used in the same
-- transaction: 20261027040810_own_reviews.sql uses it.
-- =============================================================================

alter type app.review_provider add value if not exists 'own';
