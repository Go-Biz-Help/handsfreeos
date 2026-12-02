import { composeFromChoices } from '@hfos/core';
import * as React from 'react';

import { api, unwrap } from '@/lib/api';
import { useNetwork } from '@/lib/network';

/** An email's From: the addresses that can send, and the one it would go from anyway. */
export interface ComposeFrom {
  readonly choices: ReturnType<typeof composeFromChoices>;
  /** The thread they're already on's address, else the business's default. */
  readonly usual: string | null;
}

/** Who it's for: a customer (New message), or a conversation (its own box). */
export type ComposeFromFor = { readonly personId: string } | { readonly conversationId: string };

/** What was last heard, by business and customer or conversation, so coming back doesn't ask again. */
const heard = new Map<string, ComposeFrom>();

/**
 * The addresses an email can go from (email.compose_options), the person's own among them (M19; the owner,
 * 2026-12-02: "why can't i send a new email as chris@…"): New message's From, and a conversation's box, where their own
 * address in a team thread takes the email to their own conversation with the customer. Whether a domain still
 * verifies isn't kept on the phone, so it's asked of HandsFreeOS with signal, as the web does. Until then, or with no
 * signal, there's no choice and the email goes from the address the phone's copy picks, as it always did.
 */
export function useComposeFrom(
  workspaceId: string,
  target: ComposeFromFor | null,
  asking: boolean,
): ComposeFrom | null {
  const { online } = useNetwork();
  const personId = target && 'personId' in target ? target.personId : null;
  const conversationId = target && 'conversationId' in target ? target.conversationId : null;
  const key = `${workspaceId}:${personId ?? ''}:${conversationId ?? ''}`;
  const [got, setGot] = React.useState<{ key: string; from: ComposeFrom | null }>(() => ({
    key,
    from: heard.get(key) ?? null,
  }));
  React.useEffect(() => {
    if (!asking || !online || (!personId && !conversationId)) return;
    let cancelled = false;
    api
      .POST('/v1/queries/email.compose_options', {
        body: conversationId
          ? { workspaceId, conversationId }
          : { workspaceId, personId: personId! },
      })
      .then((r) => {
        const opts = unwrap(r);
        const from = { choices: composeFromChoices(opts.addresses), usual: opts.fromAddressId };
        heard.set(key, from);
        if (!cancelled) setGot({ key, from });
      })
      .catch(() => {
        // No choice this time: it goes from the address the phone's copy picks.
      });
    return () => {
      cancelled = true;
    };
  }, [workspaceId, personId, conversationId, key, asking, online]);
  if (!asking || (!personId && !conversationId)) return null;
  return got.key === key ? got.from : (heard.get(key) ?? null);
}
