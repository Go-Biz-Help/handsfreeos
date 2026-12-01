import { and, desc, eq, gt, ne } from 'drizzle-orm';
import { rows, sql } from '@hfos/db/client';
import {
  registrationAppeals,
  registrationChecks,
  registrationDrafts,
  registrationLetters,
  registrationPolicies,
  registrationReviews,
  telephonyRegistrations,
  textingFees,
} from '@hfos/db/schema';
import { readingOf, staffAppeal } from '../commands/registration-appeal';
import { appealTicketText, formatEin } from '../messaging/irs-letter';
import { unusedAppealFees } from '../messaging/store';
import { HfosError } from '../errors';
import { defineQuery } from '../kernel/define';
import {
  RegistrationAppealForStaffInput,
  RegistrationAppealForStaffOutput,
  RegistrationAppealGetInput,
  RegistrationAppealGetOutput,
  RegistrationLetterGetInput,
  RegistrationLetterGetOutput,
  RegistrationGetDraftInput,
  RegistrationGetDraftOutput,
  RegistrationGetPoliciesInput,
  RegistrationGetPoliciesOutput,
  RegistrationLastCheckInput,
  RegistrationLastCheckOutput,
  RegistrationReviewForStaffInput,
  RegistrationReviewForStaffOutput,
  RegistrationReviewGetInput,
  RegistrationReviewGetOutput,
} from '../schemas/telephony';

/** The texting registration's answers as they were left, for the wizard to pick up where it stopped. */
export const registrationGetDraft = defineQuery({
  name: 'registration.get_draft',
  description:
    'The texting registration’s answers saved while it was being filled in, or nothing when none are saved.',
  input: RegistrationGetDraftInput,
  output: RegistrationGetDraftOutput,
  permission: 'channels.manage',
  scope: (i) => ({ kind: 'workspace', workspaceId: i.workspaceId }),
  async handler(ctx, input) {
    const [row] = await ctx.tx
      .select({ answers: registrationDrafts.answers, updatedAt: registrationDrafts.updatedAt })
      .from(registrationDrafts)
      .where(eq(registrationDrafts.workspaceId, input.workspaceId));
    return {
      answers: row ? (row.answers as Record<string, unknown>) : null,
      savedAt: row ? row.updatedAt.toISOString() : null,
    };
  },
});

/**
 * What texting approval's last step (Before it goes) last found when it checked the registration's details: each row
 * it showed, what wasn't green, and when (`registration.record_check`, written by the worker's check). The step checks
 * again each time it opens; this is the last one, for the Assistant to say what stands in the way.
 */
export const registrationLastCheck = defineQuery({
  name: 'registration.last_check',
  description:
    'What the texting registration’s last step found the last time it checked: each row (the website, privacy policy, terms, where customers agree…), what wasn’t green, when, and whether the registration was sent since.',
  input: RegistrationLastCheckInput,
  output: RegistrationLastCheckOutput,
  permission: 'channels.manage',
  scope: (i) => ({ kind: 'workspace', workspaceId: i.workspaceId }),
  async handler(ctx, input) {
    const [row] = await ctx.tx
      .select()
      .from(registrationChecks)
      .where(eq(registrationChecks.workspaceId, input.workspaceId));
    if (!row) return { check: null };
    const [later] = await ctx.tx
      .select({ id: telephonyRegistrations.id })
      .from(telephonyRegistrations)
      .where(
        and(
          eq(telephonyRegistrations.workspaceId, input.workspaceId),
          gt(telephonyRegistrations.submittedAt, row.checkedAt),
        ),
      )
      .limit(1);
    return {
      check: {
        checkedAt: row.checkedAt.toISOString(),
        allGreen: row.allGreen,
        notGreen: row.notGreen,
        checks: row.checks as Record<string, unknown>[],
        sentSince: !!later,
      },
    };
  },
});

/**
 * The business's own privacy policy and terms as texting approval last handed them back: whole, with the part about
 * texts in place (`registration.record_policy`). The wizard shows them again instead of reading the pages a second
 * time; each says the address it was made for, so one made for a page the business has since changed isn't shown.
 */
export const registrationGetPolicies = defineQuery({
  name: 'registration.get_policies',
  description:
    'The business’s own privacy policy and terms as they were last handed back whole with the part about texts added, each with the address it was read from and when; nothing for one that hasn’t been made.',
  input: RegistrationGetPoliciesInput,
  output: RegistrationGetPoliciesOutput,
  permission: 'channels.manage',
  scope: (i) => ({ kind: 'workspace', workspaceId: i.workspaceId }),
  async handler(ctx, input) {
    const kept = await ctx.tx
      .select()
      .from(registrationPolicies)
      .where(eq(registrationPolicies.workspaceId, input.workspaceId));
    const of = (kind: 'privacy' | 'terms') => {
      const row = kept.find((r) => r.kind === kind);
      return row
        ? {
            sourceUrl: row.sourceUrl,
            pasted: row.pasted,
            blocks: row.blocks as never,
            changes: row.changes as never,
            madeAt: row.madeAt.toISOString(),
          }
        : null;
    };
    return { privacy: of('privacy'), terms: of('terms') };
  },
});

/** A review row as the screens show it. */
const reviewOut = (r: {
  id: string;
  status: 'waiting' | 'approved' | 'sent_back' | 'withdrawn';
  kind: string;
  requestedAt: Date;
  decidedAt: Date | null;
  decisionNote: string | null;
  ticketNumber: number | null;
  sentAt: Date | null;
}) => ({
  reviewId: r.id,
  status: r.status,
  kind: r.kind as 'a2p_10dlc' | 'toll_free_verification',
  requestedAt: r.requestedAt.toISOString(),
  decidedAt: r.decidedAt?.toISOString() ?? null,
  decisionNote: r.decisionNote,
  ticketNumber: r.ticketNumber,
  sentAt: r.sentAt?.toISOString() ?? null,
});

/**
 * The business's latest ask for HandsFreeOS to check its texting registration (registration.request_review), for the
 * wizard and the Texting page: waiting, approved and sent, or sent back with what to change. One it withdrew (by
 * sending all green, or asking again) isn't shown.
 */
export const registrationReviewGet = defineQuery({
  name: 'registration.review.get',
  description:
    'Whether HandsFreeOS is checking the texting registration by hand, approved it, or sent it back (and what it said).',
  input: RegistrationReviewGetInput,
  output: RegistrationReviewGetOutput,
  permission: 'channels.manage',
  scope: (i) => ({ kind: 'workspace', workspaceId: i.workspaceId }),
  async handler(ctx, input) {
    const [row] = await ctx.tx
      .select()
      .from(registrationReviews)
      .where(
        and(
          eq(registrationReviews.workspaceId, input.workspaceId),
          ne(registrationReviews.status, 'withdrawn'),
        ),
      )
      .orderBy(desc(registrationReviews.requestedAt))
      .limit(1);
    if (!row) return { review: null };
    // A decision the registration has moved on from (sent since, by the business or by this approval) is history:
    // the wizard shouldn't greet a fix after a carrier's answer with an old "sent back".
    if (row.status !== 'waiting' && row.decidedAt) {
      const [later] = await ctx.tx
        .select({ id: telephonyRegistrations.id })
        .from(telephonyRegistrations)
        .where(
          and(
            eq(telephonyRegistrations.workspaceId, input.workspaceId),
            gt(telephonyRegistrations.submittedAt, row.decidedAt),
          ),
        )
        .limit(1);
      if (later && (row.status === 'sent_back' || row.sentAt)) return { review: null };
    }
    return { review: reviewOut(row) };
  },
});

/** Staff: the registration a ticket asks them to check (by the check, or by its ticket), with everything it'd send. */
export const registrationReviewForStaff = defineQuery({
  name: 'registration.review.for_staff',
  description:
    'Support: the texting registration a ticket asks HandsFreeOS to check, with what wasn’t green and the details as they’d be sent.',
  input: RegistrationReviewForStaffInput,
  output: RegistrationReviewForStaffOutput,
  permission: 'support.read',
  scope: () => ({ kind: 'platform' }),
  async handler(ctx, input) {
    const [r] = await rows<{
      id: string;
      workspace_id: string;
      business_name: string;
      kind: string;
      status: 'waiting' | 'approved' | 'sent_back' | 'withdrawn';
      submission: Record<string, unknown>;
      not_green: string[];
      note: string | null;
      ticket_number: string | number | null;
      requested_at: Date | string;
      decided_at: Date | string | null;
      decision_note: string | null;
      sent_at: Date | string | null;
    }>(
      ctx.tx,
      sql`select * from private.registration_review_for_staff(${input.reviewId ?? null}::uuid, ${input.ticketId ?? null}::uuid)`,
    );
    if (!r) {
      // A ticket that isn't a registration check has none; a check that's gone is worth saying so.
      if (input.ticketId) return { review: null };
      throw HfosError.notFound('That registration check isn’t there anymore.');
    }
    const at = (v: Date | string | null) => (v ? new Date(v) : null);
    return {
      review: {
        ...reviewOut({
          id: r.id,
          status: r.status,
          kind: r.kind,
          requestedAt: at(r.requested_at)!,
          decidedAt: at(r.decided_at),
          decisionNote: r.decision_note,
          ticketNumber: r.ticket_number === null ? null : Number(r.ticket_number),
          sentAt: at(r.sent_at),
        }),
        workspaceId: r.workspace_id,
        businessName: r.business_name,
        note: r.note,
        notGreen: r.not_green,
        submission: r.submission,
      },
    };
  },
});

/** The latest IRS letter the business added for its texting registration, with what the AI read off it. */
export const registrationLetterGet = defineQuery({
  name: 'registration.letter.get',
  description:
    'The latest IRS letter (CP 575 or 147C) the business added for its texting registration, with what the AI read off it: which letter, the legal name, the EIN and its date. Null when none was added.',
  input: RegistrationLetterGetInput,
  output: RegistrationLetterGetOutput,
  permission: 'channels.manage',
  scope: (i) => ({ kind: 'workspace', workspaceId: i.workspaceId }),
  async handler(ctx, input) {
    const [row] = await ctx.tx
      .select()
      .from(registrationLetters)
      .where(eq(registrationLetters.workspaceId, input.workspaceId))
      .orderBy(desc(registrationLetters.createdAt))
      .limit(1);
    const reading = row ? readingOf(row.reading) : null;
    return {
      letter:
        row && reading
          ? {
              letterId: row.id,
              name: row.name,
              uploadedAt: row.createdAt.toISOString(),
              reading,
            }
          : null,
    };
  },
});

/** A business's latest appeal of its texting brand, as its Texting page and the Assistant say where it stands. */
export const registrationAppealGet = defineQuery({
  name: 'registration.appeal.get',
  description:
    'Where the business’s ask for Twilio to check its IRS letter by hand stands (a texting brand turned down over a new EIN): waiting for its fee and HandsFreeOS, sent to Twilio, approved, or turned down with Twilio’s answer. Null when it never asked. `prepaid` says its $10 is paid already, with a new EIN’s registration.',
  input: RegistrationAppealGetInput,
  output: RegistrationAppealGetOutput,
  permission: 'channels.manage',
  scope: (i) => ({ kind: 'workspace', workspaceId: i.workspaceId }),
  async handler(ctx, input) {
    const [row] = await ctx.tx
      .select({ appeal: registrationAppeals, feeStatus: textingFees.status })
      .from(registrationAppeals)
      .leftJoin(textingFees, eq(textingFees.id, registrationAppeals.feeId))
      .where(eq(registrationAppeals.workspaceId, input.workspaceId))
      .orderBy(desc(registrationAppeals.requestedAt))
      .limit(1);
    const prepaid = (await unusedAppealFees(ctx.tx, input.workspaceId)).some(
      (f) => f.status === 'paid' || f.status === 'waived',
    );
    if (!row) return { appeal: null, prepaid };
    const a = row.appeal;
    return {
      prepaid,
      appeal: {
        appealId: a.id,
        status: a.status,
        automatic: a.automatic,
        requestedAt: a.requestedAt.toISOString(),
        sentAt: a.sentAt?.toISOString() ?? null,
        decidedAt: a.decidedAt?.toISOString() ?? null,
        note: a.status === 'turned_down' ? a.note : null,
        ticketNumber: a.ticketNumber,
        feeDue: !!row.feeStatus && !['paid', 'waived', 'cancelled'].includes(row.feeStatus),
      },
    };
  },
});

/** Staff: the appeal a ticket is about, with everything Twilio needs and what to paste. */
export const registrationAppealForStaff = defineQuery({
  name: 'registration.appeal.for_staff',
  description:
    'Support: the texting brand appeal a ticket is about: the business, its legal name and EIN as sent, the brand and subaccount ids Twilio needs, the IRS letter as the AI read it, whether its fee is paid, and the words to paste into the Twilio support ticket.',
  input: RegistrationAppealForStaffInput,
  output: RegistrationAppealForStaffOutput,
  permission: 'support.read',
  scope: () => ({ kind: 'platform' }),
  async handler(ctx, input) {
    const r = await staffAppeal(ctx, input);
    if (!r) {
      if (input.ticketId) return { appeal: null };
      throw HfosError.notFound('That appeal isn’t there anymore.');
    }
    const reading = readingOf(r.letter_reading) ?? {
      kind: 'other' as const,
      legalName: null,
      ein: null,
      issuedOn: null,
    };
    const at = (v: Date | string | null) => (v ? new Date(v).toISOString() : null);
    const legalName = r.legal_name ?? reading.legalName ?? r.business_name;
    return {
      appeal: {
        appealId: r.id,
        status: r.status,
        automatic: r.automatic,
        requestedAt: at(r.requested_at)!,
        sentAt: at(r.sent_at),
        decidedAt: at(r.decided_at),
        note: r.note,
        ticketNumber: r.ticket_number === null ? null : Number(r.ticket_number),
        workspaceId: r.workspace_id,
        businessName: r.business_name,
        legalName,
        ein: r.ein,
        brandSid: r.brand_sid,
        accountSid: r.account_sid,
        rejectionReason: r.rejection_reason,
        letterId: r.letter_id,
        letterName: r.letter_name,
        reading,
        feeStatus: r.fee_status,
        forTwilio: appealTicketText({
          businessName: r.business_name,
          legalName,
          ein: formatEin(r.ein) ?? reading.ein,
          brandSid: r.brand_sid,
          accountSid: r.account_sid,
          letterKind: reading.kind,
          issuedOn: reading.issuedOn,
          automatic: r.automatic,
        }).forTwilio,
      },
    };
  },
});
