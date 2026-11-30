import { z } from 'zod';
import { uuid } from './common';
import { phoneRequired } from './telephony';

/**
 * My cell phone (M10): the number "Call" rings first. HandsFreeOS confirms it with a call from one of the person's
 * business numbers ("Press 1"); only the worker marks it verified.
 */
export const UserPhoneStartVerificationInput = z.object({
  /** The business whose number places the verification call. */
  workspaceId: uuid,
  /** The person's own cell. */
  phone: phoneRequired,
});
export const UserPhoneStartVerificationOutput = z.object({
  userPhoneId: uuid,
  e164: z.string(),
  /** calling: the verification call is on its way; verified: this cell already is (nothing rings). */
  status: z.enum(['calling', 'verified']),
  /** The business number the call comes from. */
  callerId: z.string(),
});

/** My cell phone as the person set it: verified, or waiting for them to press 1 (null when there is none). */
export const UserPhoneGetInput = z.object({});
export const UserPhoneGetOutput = z.object({
  phone: z
    .object({
      id: uuid,
      e164: z.string(),
      /** When they pressed 1 on the call; null until they do. */
      verifiedAt: z.iso.datetime().nullable(),
      /** The last verification call HandsFreeOS placed to it. */
      lastVerificationAt: z.iso.datetime().nullable(),
    })
    .nullable(),
});

// ---------- worker-only (system actor) ----------
export const UserPhoneRecordCallInput = z.object({
  workspaceId: uuid,
  userPhoneId: uuid,
});
export const UserPhoneVerifyInput = z.object({
  workspaceId: uuid,
  userPhoneId: uuid,
});
export const UserPhoneRefOutput = z.object({ userPhoneId: uuid, changed: z.boolean() });

/**
 * Where calls ring for you (30 Nov 2026): HandsFreeOS on a computer, your own confirmed cell, or both, for one
 * business. Just yours; each person picks their own. Leave one out to keep it as it is.
 */
export const CallRingsSetInput = z
  .object({
    workspaceId: uuid,
    /** HandsFreeOS on a computer, in any browser where you turned calls on. */
    computer: z.boolean().optional(),
    /** The HandsFreeOS app on your phones (1.0.1 and later), like a normal call. */
    app: z.boolean().optional(),
    /** Your own cell (My cell phone), once it's confirmed. */
    cell: z.boolean().optional(),
  })
  .refine((v) => v.computer !== undefined || v.app !== undefined || v.cell !== undefined, {
    message:
      'Say what should ring for you: HandsFreeOS on a computer, the HandsFreeOS app, your cell, or any mix.',
    path: ['computer'],
  });
export const CallRingsOut = z.object({
  computer: z.boolean(),
  app: z.boolean(),
  cell: z.boolean(),
});
export const CallRingsSetOutput = z.object({ rings: CallRingsOut, changed: z.boolean() });

/**
 * Where calls ring for you as its box shows it: whose it is, their pick and their cell. Your own, except for the
 * founder working in a customer's business as its owner, who sees that business owner's (30 Nov 2026).
 */
export const CallRingsGetInput = z.object({ workspaceId: uuid });
export const CallRingsGetOutput = z.object({
  person: z.object({
    userId: uuid,
    name: z.string(),
    /** False when it's the business owner's, which the founder sees and changes for them. */
    yours: z.boolean(),
  }),
  rings: CallRingsOut,
  /** Whether they set a pick at all for this business. */
  picked: z.boolean(),
  /** Their cell: a confirmed one, otherwise the one waiting to be confirmed; null when there is none. */
  cell: z
    .object({
      e164: z.string(),
      /** When they pressed 1 on the call; null until they do. */
      verifiedAt: z.iso.datetime().nullable(),
    })
    .nullable(),
});
