import { replySubject } from './composer';

/**
 * Reply and Reply all on an email in the thread, as in any mail app (the owner, 2 Dec 2026). Reply answers the
 * customer under that email's subject, in its thread in their mail. Reply all copies in everyone else who was on it:
 * not the customer (it goes to them) and not the business's own addresses.
 */
export interface RepliedEmail {
  readonly fromAddress: string | null;
  readonly toAddresses: readonly string[];
  readonly ccAddresses: readonly string[];
  readonly subject: string | null;
}

const clean = (a: string | null | undefined) => (a ?? '').trim().toLowerCase();

/**
 * Everyone on the email but the customer, the business's own address among them: the people Reply all copies in
 * once the business's own are taken out (`replyAllCopies`).
 */
export function replyAllPeople(item: RepliedEmail, customer: string | null): string[] {
  const them = clean(customer);
  const all = [item.fromAddress, ...item.toAddresses, ...item.ccAddresses].map(clean);
  return [...new Set(all)].filter((a) => a && a !== them);
}

/**
 * Whether Reply all is offered: somebody else was on it besides the customer and the business's one address (the
 * one it came in on, or went from).
 */
export const offersReplyAll = (item: RepliedEmail, customer: string | null): boolean =>
  replyAllPeople(item, customer).length > 1;

/** Who Reply all copies in: everyone on it but the customer and the business's own addresses. */
export function replyAllCopies(
  item: RepliedEmail,
  customer: string | null,
  ours: Iterable<string | null | undefined>,
): string[] {
  const own = new Set([...ours].map(clean));
  return replyAllPeople(item, customer).filter((a) => !own.has(a));
}

/** The subject a reply to it goes under: "Re: Your quote". */
export const replySubjectOf = (item: RepliedEmail): string => replySubject(item.subject) ?? '';

export const REPLY_WORDS = {
  reply: 'Reply',
  replyAll: 'Reply all',
  /** Above the message box while it answers one email. */
  replyingTo: (all: boolean, subject: string | null) =>
    `${all ? 'Replying to all on' : 'Replying to'} “${subject?.trim() || '(no subject)'}”`,
  stopReplying: 'Stop replying to this email',
  /**
   * Above the box after New message opened a conversation they already have (the owner, 2 Dec 2026: "why is it a
   * reply box? i didn't hit reply"): it goes as a new email, under its own subject.
   */
  fresh: 'New email, not a reply to the ones above',
  makeReply: 'Make it a reply instead',
} as const;
