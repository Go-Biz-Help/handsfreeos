import type { EmailSignature } from '@hfos/core';
import * as React from 'react';

import { api, unwrap } from '@/lib/api';
import { useNetwork } from '@/lib/network';

/** The signature an email goes with, by what the phone knows of it. */
export interface SenderSignature extends EmailSignature {
  /** A team address's own, on every email from it. */
  readonly team: boolean;
}

/** What was last heard, by business and address, so opening another thread doesn't ask again. */
const heard = new Map<string, SenderSignature | null>();

/**
 * The signature an email from this address goes with (email_signature.get), for the email composer's Signature button
 * (core's messaging/signature.ts): a team address's own (the owner, 29 Nov 2026), or the person's own. It isn't kept
 * on the phone, so it's asked of HandsFreeOS with signal. Until then there's no button, and an email still gets its
 * signature when it's set to go on every email: message.send decides.
 */
export function useMySignature(
  workspaceId: string,
  asking: boolean,
  fromAddressId: string | null = null,
): SenderSignature | null {
  const { online } = useNetwork();
  const key = `${workspaceId}:${fromAddressId ?? ''}`;
  const [got, setGot] = React.useState<{ key: string; sig: SenderSignature | null }>(() => ({
    key,
    sig: heard.get(key) ?? null,
  }));
  React.useEffect(() => {
    if (!asking || !online) return;
    let cancelled = false;
    api
      .POST('/v1/queries/email_signature.get', {
        body: { workspaceId, ...(fromAddressId ? { emailAddressId: fromAddressId } : {}) },
      })
      .then((r) => {
        const s = unwrap(r);
        const sig = s.saved ? { text: s.text, html: s.html, auto: s.auto, team: !!s.team } : null;
        heard.set(key, sig);
        if (!cancelled) setGot({ key, sig });
      })
      .catch(() => {
        // No button this time: the email still goes with its signature when it's on for every email.
      });
    return () => {
      cancelled = true;
    };
  }, [workspaceId, fromAddressId, key, asking, online]);
  // Another address: what was heard for it, until it's asked.
  return got.key === key ? got.sig : (heard.get(key) ?? null);
}
