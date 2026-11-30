import { z } from 'zod';
import { displayName, email, isoDateTime, uuid } from './common';
import { ListInput, UserRef } from './crm';
import { LookSocialLink } from '../look/look';

/** Mirrors private.email_local_part_reserved: names that would read as HandsFreeOS itself on the shared subdomain. */
export const RESERVED_LOCAL_PARTS: readonly string[] = [
  'abuse',
  'admin',
  'administrator',
  'alerts',
  'billing',
  'bounce',
  'bounces',
  'hello',
  'help',
  'hostmaster',
  'inbound',
  'info',
  'mail',
  'mailer-daemon',
  'no-reply',
  'noreply',
  'postmaster',
  'replies',
  'reply',
  'root',
  'security',
  'support',
  'team',
  'webmaster',
  'www',
];

/** Free mailbox providers: nobody can verify them, so a business sends from a domain it owns instead. */
export const CONSUMER_MAIL_DOMAINS: readonly string[] = [
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'msn.com',
  'icloud.com',
  'me.com',
  'aol.com',
  'proton.me',
  'protonmail.com',
];

/** How many domains of its own a workspace can add. */
export const MAX_EMAIL_DOMAINS = 3;

// The shapes the SQL checks enforce on email_domains.domain and email_addresses.local_part.
const DOMAIN_PATTERN = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const LOCAL_PART_PATTERN = /^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$/;

/** What someone typed in the domain box, reduced to the domain: "https://LoneStarHVAC.com/contact" → "lonestarhvac.com". */
export function normalizeEmailDomain(value: string): string {
  const bare = value
    .trim()
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, '');
  // Everything from the first / ? or # is a path, a query or a fragment. Cut there by position: a pattern running to
  // the end from each of them gets slow on a long, odd tail (many #s and a line break).
  const path = bare.search(/[/?#]/);
  return (path < 0 ? bare : bare.slice(0, path)).replace(/\.$/, '');
}

export const isHandsFreeOsDomain = (domain: string): boolean =>
  /(^|\.)handsfreeos\.com$/.test(domain);
/** HandsFreeOS's own domain. Only HandsFreeOS's own business may send and receive on it, never a subdomain (M19). */
export const HANDSFREEOS_DOMAIN = 'handsfreeos.com';
/** Where a domain's MX points for its mail to arrive in HandsFreeOS (M19). */
export const INBOUND_MX_HOST = 'inbound.postmarkapp.com';
export const isConsumerMailDomain = (domain: string): boolean =>
  CONSUMER_MAIL_DOMAINS.some((d) => domain === d || domain.endsWith(`.${d}`));
export const isReservedLocalPart = (localPart: string): boolean =>
  RESERVED_LOCAL_PARTS.includes(localPart.toLowerCase());

export const emailDomainName = z
  .string()
  .max(300)
  .transform(normalizeEmailDomain)
  .pipe(
    z
      .string()
      .min(1, 'Enter your domain, like lonestarhvac.com.')
      .max(253, 'That domain is too long.')
      .regex(DOMAIN_PATTERN, 'Enter a domain like lonestarhvac.com.'),
  );

export const emailLocalPart = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, 'Enter the part before the @.')
  .max(64, 'Keep it under 64 characters.')
  .regex(
    LOCAL_PART_PATTERN,
    'Use letters, numbers, dots, dashes and underscores, starting and ending with a letter or number.',
  )
  .refine((v) => !/[._-]{2}/.test(v), {
    error: 'Don’t put two dots, dashes or underscores in a row.',
  });

/** One MX record: the mail server it names and its priority (lowest is tried first). */
export const EmailMxRecord = z.object({
  host: z.string().max(254),
  priority: z.int().min(0).max(65535),
});
export type EmailMxRecord = z.infer<typeof EmailMxRecord>;
/** How many MX records are kept for a name: more than any mail service asks for. */
export const EMAIL_MX_RECORDS_MAX = 20;

export const emailDomainStatus = z.enum(['pending', 'verified', 'failed']);
/** Whether a domain's mail arrives here (M19): people ask (pending), the worker says on or lapsed. */
export const emailReceivingStatus = z.enum(['off', 'pending', 'on', 'lapsed']);
export const mailboxProvider = z.enum(['microsoft', 'google']);
export const mailboxStatus = z.enum([
  'pending',
  'active',
  'reauth_required',
  'error',
  'disconnected',
]);
export const suppressionReason = z.enum(['hard_bounce', 'spam_complaint', 'manual']);

// ---------- domains ----------
export const EmailDomainAddInput = z.object({ workspaceId: uuid, domain: emailDomainName });
export const EmailDomainRefInput = z.object({ workspaceId: uuid, emailDomainId: uuid });
export const EmailDomainRefOutput = z.object({ emailDomainId: uuid });

const dnsHost = z.string().trim().max(255).nullable().optional();
/** Worker-only: what Postmark said about a domain. Omitted fields keep what is stored. */
export const EmailDomainRecordInput = z.object({
  workspaceId: uuid,
  emailDomainId: uuid,
  providerDomainId: z.string().trim().min(1).max(64).optional(),
  dkimHost: dnsHost,
  dkimValue: z.string().trim().max(4000).nullable().optional(),
  returnPathHost: dnsHost,
  returnPathValue: dnsHost,
  dkimVerified: z.boolean().optional(),
  returnPathVerified: z.boolean().optional(),
  /**
   * Whether the claim's token was at `_hfos-verify.<domain>` (M19). Null or absent when nobody looked (it was found
   * before) or DNS didn't answer. Until it has been found, the domain is not verified.
   */
  ownershipFound: z.boolean().nullable().optional(),
  error: z.string().trim().min(1).max(2000).nullable().optional(),
  /**
   * Where the domain's mail goes now (from its MX: none, google, microsoft…) and where its DNS is managed (from its
   * name servers: godaddy, cloudflare…), for the business email step. Absent keeps what is stored.
   */
  mailHost: z.string().trim().min(1).max(40).optional(),
  dnsHost: z.string().trim().min(1).max(40).optional(),
  /** Its MX records as DNS gives them now, for the guided setup's old records to delete. Absent keeps what is stored. */
  mxRecords: z.array(EmailMxRecord).max(EMAIL_MX_RECORDS_MAX).optional(),
});
export const EmailDomainRecordOutput = z.object({
  emailDomainId: uuid,
  status: emailDomainStatus,
  changed: z.boolean(),
});

/** Turning receiving on or off, or what the worker saw of the MX. `changed` is false for a repeat. */
export const EmailDomainReceivingOutput = z.object({
  emailDomainId: uuid,
  receiving: emailReceivingStatus,
  changed: z.boolean(),
});
/**
 * Worker-only (M19): the Postmark server that now receives the domain's mail, or none any more, or why Postmark
 * wouldn't receive it (receiving goes back off, and Settings → Email says why).
 */
export const EmailDomainRecordInboundInput = z.object({
  workspaceId: uuid,
  emailDomainId: uuid,
  serverId: z.string().trim().min(1).max(64).nullable(),
  error: z.string().trim().min(1).max(2000).optional(),
});
export const EmailDomainRecordInboundOutput = z.object({
  emailDomainId: uuid,
  receiving: emailReceivingStatus,
});
/** Worker-only: whether the domain's MX points at Postmark. Null when DNS didn't answer, which changes nothing. */
export const EmailDomainRecordReceivingInput = z.object({
  workspaceId: uuid,
  emailDomainId: uuid,
  mxFound: z.boolean().nullable(),
  /** Where its mail goes now and its MX records, as this check saw them. Absent (DNS didn't answer) keeps what is stored. */
  mailHost: z.string().trim().min(1).max(40).optional(),
  mxRecords: z.array(EmailMxRecord).max(EMAIL_MX_RECORDS_MAX).optional(),
});

// ---------- sending addresses ----------
export const EmailAddressCreateInput = z.object({
  workspaceId: uuid,
  localPart: emailLocalPart,
  /** Absent or null: the shared subdomain. */
  emailDomainId: uuid.nullable().optional(),
  displayName,
  isDefault: z.boolean().default(false),
  /** The person whose own address it is (M19): only they send from it, and its mail is theirs alone. */
  ownerUserId: uuid.nullable().optional(),
});
export const EmailAddressCreateOutput = z.object({ emailAddressId: uuid, address: z.string() });
export const EmailAddressUpdateInput = z.object({
  workspaceId: uuid,
  emailAddressId: uuid,
  displayName: displayName.optional(),
  isDefault: z.boolean().optional(),
  localPart: emailLocalPart.optional(),
  /**
   * Who reads it (M19). A person's id gives a team address to them. Null hands one back to the team, which only
   * its own person does while they work here; their old mail stays theirs. Once they have left, an owner decides
   * (email_address.reassign).
   */
  ownerUserId: uuid.nullable().optional(),
  /**
   * The team address that becomes the default in the same go, when the one being given to a person is the
   * default today: a person's own address can't send for the business.
   */
  defaultToId: uuid.optional(),
});
export const EmailAddressUpdateOutput = z.object({
  emailAddressId: uuid,
  address: z.string(),
  updated: z.array(z.string()),
});
/** One address removed. The mail it carried stays; what comes after goes to the default address. */
/** "Let the AI teammate read this mail": its own person's switch on their own address. */
export const EmailAddressSetAiReadsInput = z.object({
  workspaceId: uuid,
  emailAddressId: uuid,
  /** On: it reads mail that comes in to this address and drafts answers only its person sees. */
  aiReads: z.boolean(),
});
export const EmailAddressSetAiReadsOutput = z.object({
  emailAddressId: uuid,
  address: z.string(),
  aiReads: z.boolean(),
  /** False when it was already that way. */
  changed: z.boolean(),
});
export const EmailAddressRemoveInput = z.object({ workspaceId: uuid, emailAddressId: uuid });
export const EmailAddressRemoveOutput = z.object({
  emailAddressId: uuid,
  address: z.string(),
  /** How many threads it carried, which stay where they are. */
  threads: z.number().int(),
});

/**
 * What becomes of the address of someone who has left, and of their mail on it (M19): the team's, another
 * person's, or removed with it.
 */
export const EmailAddressReassignInput = z
  .object({
    workspaceId: uuid,
    emailAddressId: uuid,
    to: z.enum(['team', 'person', 'remove']),
    /** Who gets it, when `to` is person. */
    userId: uuid.optional(),
  })
  .refine((v) => (v.to === 'person') === !!v.userId, {
    path: ['userId'],
    message: 'Pick who gets the address.',
  });
export const EmailAddressReassignOutput = z.object({
  emailAddressId: uuid,
  to: z.enum(['team', 'person', 'remove']),
  /** How many threads went with it. */
  threads: z.number().int(),
});

// ---------- connected mailboxes ----------
export const MailboxConnectInput = z.object({
  workspaceId: uuid,
  provider: mailboxProvider,
  /** A team mailbox (info@) rather than one person's. */
  shared: z.boolean().default(false),
});
/** `state` goes to the worker's /oauth/<provider>/start once; only its hash is stored. */
export const MailboxConnectOutput = z.object({ connectionId: uuid, state: z.string() });
export const MailboxRefInput = z.object({ workspaceId: uuid, connectionId: uuid });
export const MailboxRefOutput = z.object({ connectionId: uuid });

// worker-only (system actor)
export const MailboxActivateInput = z.object({
  workspaceId: uuid,
  connectionId: uuid,
  accountEmail: email,
  displayName: z.string().trim().max(200).nullable().optional(),
  scopes: z.array(z.string().trim().min(1).max(200)).max(50),
  /** Sealed by the worker; stored as is and never echoed. */
  tokenEnc: z.string().min(1).max(20_000),
  tokenKeyId: z.string().trim().min(1).max(100),
  tokenExpiresAt: isoDateTime.nullable(),
});
export const MailboxFailInput = z.object({
  workspaceId: uuid,
  connectionId: uuid,
  status: z.enum(['reauth_required', 'error']),
  error: z.string().trim().min(1).max(2000),
});
export const MailboxSystemOutput = z.object({
  connectionId: uuid,
  status: mailboxStatus,
  changed: z.boolean(),
});

// ---------- mail from people we don't know ----------
export const EmailClaimUnmatchedInput = z.object({
  workspaceId: uuid,
  unmatchedId: uuid,
  personId: uuid,
});
export const EmailClaimUnmatchedOutput = z.object({ unmatchedId: uuid, personId: uuid });
export const EmailUnmatchedRefInput = z.object({ workspaceId: uuid, unmatchedId: uuid });
export const EmailUnmatchedRefOutput = z.object({ unmatchedId: uuid });

// ---------- suppressions ----------
export const EmailSuppressionAddInput = z.object({ workspaceId: uuid, address: email });
export const EmailSuppressionReleaseInput = z.object({ workspaceId: uuid, suppressionId: uuid });
export const EmailSuppressionRefOutput = z.object({ suppressionId: uuid });

// ---------- queries ----------
export const EmailAddressOut = z.object({
  id: uuid,
  address: z.string(),
  localPart: z.string(),
  displayName: z.string(),
  isDefault: z.boolean(),
  emailDomainId: uuid.nullable(),
  /** Null for the shared subdomain. */
  domain: z.string().nullable(),
  /** Mail can go out from it now: the shared subdomain, or a verified domain. */
  usable: z.boolean(),
  /** The person whose own address it is (M19); null is the team's. */
  ownerUserId: uuid.nullable().optional(),
  ownerName: z.string().nullable().optional(),
  /** Its person no longer works here: an owner decides what becomes of it (email_address.reassign). */
  ownerLeft: z.boolean().optional(),
  /** It is the reader's own: only they hand it back to the team or remove it. */
  mine: z.boolean().optional(),
  /** It has carried no mail the reader can see, so it can still be renamed. */
  renamable: z.boolean().optional(),
  /**
   * The reader's own address, and they let the AI teammate read its mail and draft answers only they see. Always
   * false on anyone else's address: whether a person lets it read their mail is theirs to know.
   */
  aiReads: z.boolean().optional(),
  /** A team address's own signature (20261027038000), used by whoever writes from it; null on a person's own. */
  signature: z.object({ text: z.string(), html: z.string() }).nullable().optional(),
});
export const EmailDomainOut = z.object({
  id: uuid,
  domain: z.string(),
  status: emailDomainStatus,
  dkimHost: z.string().nullable(),
  dkimValue: z.string().nullable(),
  returnPathHost: z.string().nullable(),
  returnPathValue: z.string().nullable(),
  dkimVerifiedAt: isoDateTime.nullable(),
  returnPathVerifiedAt: isoDateTime.nullable(),
  lastCheckedAt: isoDateTime.nullable(),
  lastError: z.string().nullable(),
  createdAt: isoDateTime,
  /** Whether its mail arrives here (M19), and when the worker last found and looked for its MX. */
  receiving: emailReceivingStatus,
  mxVerifiedAt: isoDateTime.nullable(),
  mxCheckedAt: isoDateTime.nullable(),
  /** Why Postmark wouldn't receive its mail the last time it was asked (M19). */
  receivingError: z.string().nullable(),
  /**
   * The TXT record that says this business set the domain up (M19): its host and value, and when it was found.
   * Null host for handsfreeos.com, which only HandsFreeOS's own business can hold, so it proves nothing.
   */
  ownershipHost: z.string().nullable(),
  ownershipToken: z.string(),
  ownershipProvedAt: isoDateTime.nullable(),
  /** Where its records are looked after, as a key `dnsHostFor` names ("Records at SiteGround"). None from an older API. */
  dnsHost: z.string().nullable().optional(),
});
export const MailboxOut = z.object({
  id: uuid,
  provider: mailboxProvider,
  accountEmail: z.string().nullable(),
  displayName: z.string().nullable(),
  userId: uuid.nullable(),
  userName: z.string().nullable(),
  shared: z.boolean(),
  status: mailboxStatus,
  lastSyncedAt: isoDateTime.nullable(),
  lastError: z.string().nullable(),
  connectedAt: isoDateTime.nullable(),
  /** A shared mailbox's own signature (20261027038000), used by whoever writes through it; null on a person's own. */
  signature: z.object({ text: z.string(), html: z.string() }).nullable().optional(),
});
export const EmailSetupStatusInput = z.object({ workspaceId: uuid });
export const EmailSetupStatusOutput = z.object({
  sharedDomain: z.string(),
  /** Whether this business can turn receiving on (M19): every business can since step 6. */
  receivingOpen: z.boolean(),
  /** Where a domain's MX points for its mail to arrive here. */
  inboundMxHost: z.string(),
  addresses: z.array(EmailAddressOut),
  /**
   * The business's AI teammate, for the switch that lets it read a person's own mail: its name, and whether it is
   * working (in training or on its own). Null when the business has none yet.
   */
  aiTeammate: z.object({ name: z.string(), on: z.boolean() }).nullable().optional(),
  domains: z.array(EmailDomainOut),
  mailboxes: z.array(MailboxOut),
  counts: z.object({
    /** Addresses mail cannot go to right now. */
    suppressions: z.number().int(),
    /** Mail from unknown senders waiting to be claimed or dismissed. */
    unmatched: z.number().int(),
  }),
  /** The business's name and what an email's footer shows (How your emails look, design tools part 5). */
  emailLook: z
    .object({
      name: z.string(),
      contact: z.object({
        address: z.array(z.string()),
        phone: z.string().nullable(),
        website: z.string().nullable(),
        socials: z.array(LookSocialLink),
      }),
    })
    .optional(),
});

/** Where new mail from each sender goes, as people chose (M19). */
export const EmailSenderRuleListInput = z.object({ workspaceId: uuid });
export const EmailSenderRuleListOutput = z.object({
  items: z.array(
    z.object({
      address: z.string(),
      folder: z.enum(['inbox', 'other', 'spam']),
      createdAt: isoDateTime,
      createdBy: UserRef,
    }),
  ),
});

export const EmailSuppressionListInput = ListInput.extend({
  workspaceId: uuid,
  includeReleased: z.boolean().default(false),
});
export const EmailSuppressionOut = z.object({
  id: uuid,
  address: z.string(),
  reason: suppressionReason,
  origin: z.string().nullable(),
  createdAt: isoDateTime,
  createdBy: UserRef,
  releasedAt: isoDateTime.nullable(),
  releasedBy: UserRef,
});
export const EmailSuppressionListOutput = z.object({
  items: z.array(EmailSuppressionOut),
  nextCursor: z.string().nullable(),
});

export const EmailUnmatchedListInput = ListInput.extend({ workspaceId: uuid });
export const EmailUnmatchedOut = z.object({
  id: uuid,
  fromAddress: z.string(),
  fromName: z.string().nullable(),
  subject: z.string().nullable(),
  snippet: z.string().nullable(),
  receivedAt: isoDateTime,
  /** Which of the workspace's addresses it was sent to. */
  toAddress: z.string().nullable(),
});
export const EmailUnmatchedListOutput = z.object({
  items: z.array(EmailUnmatchedOut),
  nextCursor: z.string().nullable(),
});
