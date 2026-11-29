import type { EmailSignature } from '@hfos/core';
import * as React from 'react';

import { api, unwrap } from '@/lib/api';
import { useNetwork } from '@/lib/network';

/** What was last heard, by business, so opening another thread doesn't ask again. */
const heard = new Map<string, EmailSignature | null>();

/**
 * The person's own email signature in this business (email_signature.get), for the email composer's Signature button
 * (core's messaging/signature.ts). It isn't kept on the phone, so it's asked of HandsFreeOS with signal. Until then
 * there's no button, and an email still gets their signature when it's set to go on every email: message.send decides.
 */
export function useMySignature(workspaceId: string, asking: boolean): EmailSignature | null {
  const { online } = useNetwork();
  const [got, setGot] = React.useState<EmailSignature | null>(() => heard.get(workspaceId) ?? null);
  React.useEffect(() => {
    if (!asking || !online) return;
    let cancelled = false;
    api
      .POST('/v1/queries/email_signature.get', { body: { workspaceId } })
      .then((r) => {
        const s = unwrap(r);
        const mine = s.saved ? { text: s.text, html: s.html, auto: s.auto } : null;
        heard.set(workspaceId, mine);
        if (!cancelled) setGot(mine);
      })
      .catch(() => {
        // No button this time: the email still goes with their signature when it's on for every email.
      });
    return () => {
      cancelled = true;
    };
  }, [workspaceId, asking, online]);
  return got;
}
