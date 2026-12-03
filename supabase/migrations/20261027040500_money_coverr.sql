-- =============================================================================
-- Admin → Money: Coverr on Platform bills (20261027040500).
--
--        The owner, 3 Dec 2026: "i upgraded to pro, also add coverr to the
--        money page if it's not on there it was 19.44 a month". Coverr is
--        Design Studio's free videos and music.
--
-- Only widens one check, dropped and added back in one statement.
-- =============================================================================

alter table platform.platform_bills
  drop constraint platform_bills_service_check,
  add constraint platform_bills_service_check check (
    service ~ '^(vercel|supabase|fly|expo|postmark|github|apple|google_play|cloudflare|livekit|google_cloud|opinly|coverr|custom\.[a-z0-9][a-z0-9-]{0,39})$'
  );
