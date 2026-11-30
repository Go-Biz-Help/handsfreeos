import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { publicEnv } from '../env';

let client: SupabaseClient | undefined;

/**
 * Browser Supabase client (auth only; data always goes through the HandsFreeOS API).
 *
 * supabase-js judges a sign-in's time left by the computer's clock, so on one an hour fast every sign-in looks spent.
 * Its own renewal timer then renewed twice every 30 seconds, and the live connection, which asks for a token every 25
 * seconds, renewed once more: about 6 renewals a minute, all day (30 Nov 2026). So its timer is off, and both the timer
 * and the live connection's token come from lib/supabase/token, which judges by the server's clock.
 */
export function supabaseBrowser(): SupabaseClient {
  client ??= createBrowserClient(publicEnv.supabaseUrl, publicEnv.supabasePublishableKey, {
    auth: { experimental: { passkey: true }, autoRefreshToken: false },
    realtime: {
      // supabase-js's own answer here is its session read, which renews whenever the computer's clock says so. Signed
      // out, the publishable key, as supabase-js sends.
      accessToken: async () => {
        const { browserAccessToken } = await import('./token');
        return (await browserAccessToken()) ?? publicEnv.supabasePublishableKey;
      },
    },
  });
  return client;
}
