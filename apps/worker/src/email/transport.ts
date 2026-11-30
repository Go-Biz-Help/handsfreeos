/**
 * What the worker needs to send a workspace's email and set up its own domains. Postmark implements it in
 * production; locally the mail lands in Mailpit and domains verify themselves, so the same paths run.
 */

export interface EmailAttachment {
  readonly name: string;
  readonly contentType: string;
  readonly content: Buffer;
  /** For images the HTML shows inline (cid:). */
  readonly contentId?: string;
}

export interface OutboundEmail {
  readonly from: { readonly address: string; readonly name: string };
  readonly to: readonly string[];
  readonly cc: readonly string[];
  readonly replyTo: string | null;
  readonly subject: string;
  readonly text: string;
  readonly html: string;
  /** Our own Message-ID, angle brackets included: the customer's reply points back at it. */
  readonly messageIdHeader: string;
  readonly inReplyTo: string | null;
  readonly references: readonly string[];
  readonly attachments: readonly EmailAttachment[];
  /** Comes back on the delivery, bounce and complaint events (strings, 10 fields at most). */
  readonly metadata: Readonly<Record<string, string>>;
  /** More headers: a campaign email's `List-Unsubscribe` and `List-Unsubscribe-Post`. */
  readonly headers?: readonly { readonly name: string; readonly value: string }[];
  /**
   * A campaign email, one of many: Postmark's broadcast stream, never the one-to-one stream (whose approval
   * says "no bulk sends").
   */
  readonly bulk?: boolean;
  /**
   * The business's own server at the mail service (Postmark Part O), so its bounces and complaints count against
   * nobody else. Absent, the email goes through the shared server.
   */
  readonly server?: SendingServer;
}

/** A business's own sending server: its token, and its campaign stream once it has one. */
export interface SendingServer {
  readonly token: string;
  /** Null sends the business's campaign email through the shared server's Broadcasts stream. */
  readonly broadcastStream: string | null;
}

/**
 * Each business's own sending server at the mail service (Postmark Part O). Every call is safe to repeat: what is
 * already there is found again, not made twice.
 */
export interface EmailServers {
  /**
   * The business's server, found again by its name or made: its id and token. Refused with `SERVER_REFUSALS.full`
   * when the plan has no room, or only the room kept for receiving domains is left.
   */
  open(workspaceId: string, businessName: string): Promise<{ id: string; token: string }>;
  /**
   * Its Broadcasts stream, made where it's missing, with our own unsubscribe link rather than the service's. Null
   * when campaign email has no stream on the shared server either.
   */
  openBroadcast(token: string): Promise<string | null>;
  /**
   * Our events webhook (delivery, bounce, spam complaint) on its one-to-one stream, and on its Broadcasts stream
   * when it has one: added where it's missing, and given the current password where it has an old one.
   */
  hookEvents(token: string, broadcastStream: string | null): Promise<void>;
  /**
   * What the events webhook is now (its address and credentials), as a digest: a server hooked up with a different
   * one is hooked up again, so changing the webhook password reaches every business's server.
   */
  readonly hookDigest: string;
  /** The server goes, for a business that's deleted. One the account may not remove through the API stays. */
  close(serverId: string): Promise<void>;
}

export interface SentEmail {
  readonly providerMessageId: string;
  readonly messageIdHeader: string;
}

export interface EmailTransport {
  readonly name: 'postmark' | 'smtp';
  send(email: OutboundEmail): Promise<SentEmail>;
}

/** A workspace domain as the mail service sees it: the DNS records to add and what it has verified. */
export interface DomainState {
  readonly providerDomainId: string;
  readonly dkimHost: string | null;
  readonly dkimValue: string | null;
  readonly returnPathHost: string | null;
  readonly returnPathValue: string | null;
  readonly dkimVerified: boolean;
  readonly returnPathVerified: boolean;
}

export interface EmailDomains {
  create(domain: string): Promise<DomainState>;
  get(providerDomainId: string): Promise<DomainState>;
  /** Asks the service to look for the DNS records now; a record that isn't there yet is not an error. */
  verify(providerDomainId: string): Promise<DomainState>;
  remove(providerDomainId: string): Promise<void>;
  /**
   * Whether the domain's mail comes to the service (M19): its MX names the service's inbound host. Null when DNS
   * didn't answer, which says nothing either way.
   */
  receives(domain: string): Promise<boolean | null>;
  /**
   * Whether the claim's token is published at the domain's ownership host (`_hfos-verify.<domain>`, M19): the
   * business that set the name up is this one. Null when DNS didn't answer.
   */
  owns(domain: string, token: string): Promise<boolean | null>;
  /**
   * Where the domain's mail goes now and where its DNS is managed, for the business email step: the names its MX
   * records and its name servers point at ([] for none). Each null when DNS didn't answer. `mxRecords` are the MX
   * records with their priorities, for the guided setup's old records to delete; `missing` says DNS knows no such
   * name at all.
   */
  hosts(domain: string): Promise<{
    mx: string[] | null;
    ns: string[] | null;
    mxRecords?: { exchange: string; priority?: number }[] | null;
    missing?: boolean;
  }>;
  /**
   * A server of the service's own that receives the domain's mail and posts it to our inbound webhook (M19), made
   * or found again (a retry, or a domain that received before). Returns its id. Refusals are permanent
   * `EmailError`s: see `INBOUND_REFUSALS`.
   */
  openInbound(domain: string): Promise<string>;
  /** The domain's server stops receiving: removed, or unhooked where the service won't let us remove it. */
  closeInbound(serverId: string): Promise<void>;
}

/** Why the service wouldn't receive a domain's mail (Postmark's codes; the local stand-in uses the same). */
export const INBOUND_REFUSALS = {
  /** Another server, in any account, already receives the domain. */
  elsewhere: '602',
  /** The account's plan has no room for another server. */
  full: '614',
  /**
   * The domain's MX doesn't point at Postmark yet. Postmark takes a domain only once it does, so this is no refusal:
   * the domain waits for its MX, and gets its server when the MX check finds it.
   */
  noMx: '610',
} as const;

/** Why the service wouldn't make a business its own sending server. */
export const SERVER_REFUSALS = {
  /** No room on the plan, or only the room kept for receiving domains (Postmark's code; ours uses the same). */
  full: INBOUND_REFUSALS.full,
} as const;

/** A refusal. Permanent ones (a bad address, a stopped recipient) are recorded on the message; the rest retry. */
export class EmailError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly permanent: boolean,
    readonly httpStatus?: number,
  ) {
    super(message);
    this.name = 'EmailError';
  }
}

export const isPermanentEmailError = (e: unknown): e is EmailError =>
  e instanceof EmailError && e.permanent;

/** `"Lone Star HVAC" <lone-star@mail.handsfreeos.com>` (quotes and angle brackets in names removed). */
export const mailbox = (name: string, address: string): string =>
  `"${name.replace(/["<>\\]/g, '').trim() || address}" <${address}>`;
