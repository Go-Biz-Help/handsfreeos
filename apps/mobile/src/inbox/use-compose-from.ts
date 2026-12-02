import { composeFromChoices } from '@hfos/core';
import * as React from 'react';

import { api, unwrap } from '@/lib/api';
import { useNetwork } from '@/lib/network';

/** New message's From, for an email: the addresses that can send, and the one it would go from anyway. */
export interface ComposeFrom {
  readonly choices: ReturnType<typeof composeFromChoices>;
  /** The thread they're already on's address, else the business's default. */
  readonly usual: string | null;
}

/** What was last heard, by business and customer, so picking them again doesn't ask again. */
const heard = new Map<string, ComposeFrom>();

/**
 * The addresses New message can start an email from (email.compose_options), the person's own among them (M19; the
 * owner, 2026-12-02: "why can't i send a new email as chris@…"). Whether a domain still verifies isn't kept on the
 * phone, so it's asked of HandsFreeOS with signal, as the web's dialog does. Until then, or with no signal, there's no
 * choice and the email opens on the thread they're already on, as it always did.
 */
export function useComposeFrom(
  workspaceId: string,
  personId: string | null,
  asking: boolean,
): ComposeFrom | null {
  const { online } = useNetwork();
  const key = `${workspaceId}:${personId ?? ''}`;
  const [got, setGot] = React.useState<{ key: string; from: ComposeFrom | null }>(() => ({
    key,
    from: heard.get(key) ?? null,
  }));
  React.useEffect(() => {
    if (!asking || !online || !personId) return;
    let cancelled = false;
    api
      .POST('/v1/queries/email.compose_options', { body: { workspaceId, personId } })
      .then((r) => {
        const opts = unwrap(r);
        const from = { choices: composeFromChoices(opts.addresses), usual: opts.fromAddressId };
        heard.set(key, from);
        if (!cancelled) setGot({ key, from });
      })
      .catch(() => {
        // No choice this time: the email opens on the thread they're already on.
      });
    return () => {
      cancelled = true;
    };
  }, [workspaceId, personId, key, asking, online]);
  if (!asking || !personId) return null;
  return got.key === key ? got.from : (heard.get(key) ?? null);
}
