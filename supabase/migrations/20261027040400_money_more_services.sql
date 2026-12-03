-- =============================================================================
-- Admin → Money, every service HandsFreeOS runs on (20261027040400).
--
--        The owner, 3 Dec 2026: "every platform that makes handsfeeos work
--        should be on this page and the balance tracking etc".
--
--        - Zoom's Developer Pack credits are paid ahead, like Anthropic's, so
--          staff can type in what's left and the page counts it down by the
--          Zoom meetings we measure (provider `zoom`).
--        - Platform bills gain LiveKit (the video calls plan; each call is
--          already counted as use), Google Cloud (maps) and Opinly (the blog).
--
-- Only widens two checks, each dropped and added back in one statement.
-- =============================================================================

alter table platform.provider_balances
  drop constraint provider_balances_provider_check,
  add constraint provider_balances_provider_check
    check (provider in ('twilio', 'deepgram', 'fal', 'anthropic', 'openai', 'zoom'));

alter table platform.platform_bills
  drop constraint platform_bills_service_check,
  add constraint platform_bills_service_check check (
    service ~ '^(vercel|supabase|fly|expo|postmark|github|apple|google_play|cloudflare|livekit|google_cloud|opinly|custom\.[a-z0-9][a-z0-9-]{0,39})$'
  );
