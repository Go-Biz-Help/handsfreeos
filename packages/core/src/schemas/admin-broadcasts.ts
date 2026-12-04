/**
 * Admin → Broadcasts (20261027039900): HandsFreeOS writing to the people who use it. Browser-safe.
 */
import { z } from 'zod';
import {
  BROADCAST_BUSINESSES,
  BROADCAST_EMAIL_STATUSES,
  BROADCAST_KINDS,
  BROADCAST_LIMITS as L,
  BROADCAST_PEOPLE,
  BROADCAST_STATUSES,
} from '../broadcasts/words';
import { isoDateTime, uuid } from './common';

const text = (max: number, what: string) =>
  z
    .string()
    .trim()
    .max(max, `Keep the ${what} under ${max.toLocaleString('en-US')} characters.`);

/** The message keeps its own line breaks; only the ends are trimmed. */
const BroadcastBody = z
  .string()
  .max(L.body, `Keep the message under ${L.body.toLocaleString('en-US')} characters.`)
  .transform((s) => s.replace(/\r\n?/g, '\n').trim());

const ButtonUrl = z
  .string()
  .trim()
  .max(L.buttonUrl, 'That link is too long.')
  .refine(
    (s) => s === '' || /^https:\/\/[^\s]+$/.test(s),
    'Give the button a full web address, starting https://',
  );

export const BroadcastKindSchema = z.enum(BROADCAST_KINDS);
export const BroadcastPeopleSchema = z.enum(BROADCAST_PEOPLE);
export const BroadcastBusinessesSchema = z.enum(BROADCAST_BUSINESSES);

/** Who a broadcast is for, as the editor picks it. */
export const BroadcastAudience = z.object({
  people: BroadcastPeopleSchema,
  businesses: BroadcastBusinessesSchema,
  /** The businesses picked by name (`businesses: 'picked'`); ignored otherwise. */
  workspaceIds: z
    .array(uuid)
    .max(L.workspaces, `Pick at most ${L.workspaces} businesses.`)
    .default([]),
});

export const BroadcastSaveInput = z.object({
  /** Left out, a new draft. */
  broadcastId: uuid.optional(),
  kind: BroadcastKindSchema,
  sendEmail: z.boolean(),
  sendApp: z.boolean(),
  subject: text(L.subject, 'subject'),
  fromName: text(L.fromName, 'From name'),
  title: text(L.title, 'notification title'),
  /** The notification's own short words; left empty, the start of the message. */
  notificationText: text(L.notificationText, 'notification text').default(''),
  body: BroadcastBody,
  buttonLabel: text(L.buttonLabel, 'button words'),
  buttonUrl: ButtonUrl,
  audience: BroadcastAudience,
});

export const BroadcastIdInput = z.object({ broadcastId: uuid });

export const BroadcastSendInput = z.object({
  broadcastId: uuid,
  /** When it goes out; left out, now. */
  sendAt: isoDateTime.optional(),
});

export const BroadcastView = z.object({
  id: uuid,
  kind: BroadcastKindSchema,
  sendEmail: z.boolean(),
  sendApp: z.boolean(),
  subject: z.string(),
  fromName: z.string(),
  title: z.string(),
  notificationText: z.string(),
  body: z.string(),
  buttonLabel: z.string(),
  buttonUrl: z.string(),
  audience: z.object({
    people: BroadcastPeopleSchema,
    businesses: BroadcastBusinessesSchema,
    workspaceIds: z.array(uuid),
    /** The picked businesses' names, for the editor's chips; a business since deleted is left out. */
    workspaces: z.array(z.object({ id: uuid, name: z.string() })),
  }),
  status: z.enum(BROADCAST_STATUSES),
  sendAt: isoDateTime.nullable(),
  pausedReason: z.string().nullable(),
  startedAt: isoDateTime.nullable(),
  finishedAt: isoDateTime.nullable(),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
  /** Who wrote it, and who pressed Send. */
  createdBy: z.string().nullable(),
  sentBy: z.string().nullable(),
});
export type BroadcastView = z.infer<typeof BroadcastView>;

export const BroadcastCounts = z.object({
  recipients: z.int(),
  emailed: z.int(),
  failed: z.int(),
  unsubscribed: z.int(),
  waiting: z.int(),
  notified: z.int(),
});
export type BroadcastCounts = z.infer<typeof BroadcastCounts>;

export const BroadcastSaveOutput = z.object({ broadcast: BroadcastView });
export const BroadcastSendOutput = z.object({
  broadcast: BroadcastView,
  /** How many people it's for, as of pressing Send (written down for good as it starts). */
  people: z.int(),
});
export const BroadcastCancelOutput = z.object({ broadcast: BroadcastView });
export const BroadcastTestOutput = z.object({
  /** Where the test email went: the staff member's own address. */
  sentTo: z.string(),
});
export const BroadcastDeleteOutput = z.object({ deleted: z.boolean() });

export const BroadcastListInput = z.object({
  limit: z.int().min(1).max(200).default(100),
});
export const BroadcastListOutput = z.object({
  broadcasts: z.array(BroadcastView.extend({ counts: BroadcastCounts })),
});

export const BroadcastGetOutput = z.object({
  broadcast: BroadcastView,
  counts: BroadcastCounts,
  /** Who it went to (the first 500), with how their email went. Empty until it starts. */
  recipients: z.array(
    z.object({
      userId: uuid,
      name: z.string(),
      email: z.string(),
      emailStatus: z.enum(BROADCAST_EMAIL_STATUSES),
      emailError: z.string().nullable(),
      emailedAt: isoDateTime.nullable(),
      notifiedAt: isoDateTime.nullable(),
    }),
  ),
  /** The address it's sent from, and where replies go. */
  fromAddress: z.string(),
  replyTo: z.string(),
});

export const BroadcastAudienceCountOutput = z.object({
  people: z.int(),
  /** Of them, people who unsubscribed from news emails. */
  unsubscribed: z.int(),
});

export const BroadcastBusinessesInput = z.object({
  search: z.string().trim().max(100).default(''),
});
export const BroadcastBusinessesOutput = z.object({
  businesses: z.array(z.object({ id: uuid, name: z.string(), owners: z.string() })),
});

/** The page a broadcast's notification opens: the words alone. */
export const AnnouncementView = z.object({
  id: uuid,
  kind: BroadcastKindSchema,
  title: z.string(),
  body: z.string(),
  buttonLabel: z.string(),
  buttonUrl: z.string(),
  sentAt: isoDateTime,
});
export type AnnouncementView = z.infer<typeof AnnouncementView>;
export const AnnouncementGetOutput = z.object({ announcement: AnnouncementView });
