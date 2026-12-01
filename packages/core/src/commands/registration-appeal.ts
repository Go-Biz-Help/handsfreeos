/**
 * A texting brand turned down over its legal name or EIN (Twilio's 30795), and the IRS letter that answers it (the
 * owner, 30 Nov 2026; core's messaging/irs-letter.ts says what Twilio allows).
 *
 * - **The letter.** The worker reads what the business uploads with the AI and keeps it (`registration.record_letter`);
 *   the registration's checks compare the name and EIN with it, and a new EIN needs one to send now.
 * - **The appeal.** When the name and EIN match the letter and the brand was still turned down, the EIN is too new for
 *   the carriers' databases. Twilio support then checks the letter by hand, for $10, and there's no API for it, so an
 *   appeal is a support ticket HandsFreeOS staff act on: the business asks (`registration.appeal.request`), or it opens
 *   on its own when the brand fails with the letter already there and the EIN new (the business picked "Send now
 *   with your IRS letter", knowing). Its $10 is a texting fee: a new EIN pays it with the registration (the owner,
 *   30 Nov 2026), so the appeal can go to Twilio the moment it opens, and it goes onto the balance if the brand is
 *   approved without it. Asked for without that, it's a fee of its own, paid before staff send it to Twilio.
 * - **Staff** mark it sent to Twilio (`registration.appeal.mark_sent`) or turned down (`…turn_down`); the worker's
 *   three-hourly check asks Twilio about the brand meanwhile, and marks the appeal approved when the brand is.
 */
import { and, desc, eq, inArray } from 'drizzle-orm';
import { rows, sql } from '@hfos/db/client';
import {
  registrationAppeals,
  registrationLetters,
  telephonyRegistrations,
  textingFees,
  usageLedger,
  workspaces,
} from '@hfos/db/schema';
import { HfosError } from '../errors';
import { userIdOf } from '../kernel/actor';
import { defineCommand } from '../kernel/define';
import type { CommandContext } from '../kernel/types';
import {
  appealTicketText,
  BRAND_APPEAL_CENTS,
  BRAND_APPEAL_TAKES,
  compareLegalName,
  dayWords,
  einIsNew,
  einReadyOn,
  einIssuedOnOf,
  formatEin,
  IRS_LETTER_KIND_WORDS,
  IrsLetterReadingSchema,
  takenForAppeal,
  taxIdRejection,
  type IrsLetterReading,
} from '../messaging/irs-letter';
import { isOurOwnBusiness, unsettledTextingFee, unusedAppealFees } from '../messaging/store';
import { money } from '../money/format';
import { TEXTING_FEES } from '../money/texting-fees';
import { unusedAppealCreditKey } from '../money/usage-keys';
import {
  RegistrationAppealDecideInput,
  RegistrationAppealDecideOutput,
  RegistrationAppealRequestInput,
  RegistrationAppealRequestOutput,
  RegistrationAppealTurnDownInput,
  RegistrationRecordLetterInput,
  RegistrationRecordLetterOutput,
} from '../schemas/telephony';
import { replyOnTicket } from './support';

const inWorkspace = (i: { workspaceId: string }) => ({
  kind: 'workspace' as const,
  workspaceId: i.workspaceId,
});
const onPlatform = () => ({ kind: 'platform' as const });

/** A letter's reading as stored, or null when it no longer reads as one. */
export const readingOf = (raw: unknown): IrsLetterReading | null => {
  const parsed = IrsLetterReadingSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
};

export const registrationRecordLetter = defineCommand({
  name: 'registration.record_letter',
  description:
    'Worker: keep an IRS letter a business added for its texting registration, already stored, with what the AI read off it.',
  risk: 1,
  input: RegistrationRecordLetterInput,
  output: RegistrationRecordLetterOutput,
  permission: 'channels.manage',
  scope: inWorkspace,
  emits: ['registration_letter.added'],
  actors: ['system'],
  async handler(ctx, input) {
    const workspaceId = ctx.scope.workspaceId!;
    const [row] = await ctx.tx
      .insert(registrationLetters)
      .values({
        id: input.letterId,
        workspaceId,
        objectPath: input.objectPath,
        name: input.name,
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
        reading: input.reading as never,
        uploadedBy: input.uploadedBy,
      })
      .returning({ id: registrationLetters.id, createdAt: registrationLetters.createdAt });
    if (!row) throw HfosError.forbidden();
    await ctx.emit({
      type: 'registration_letter.added',
      entityType: 'registration_letter',
      entityId: row.id,
      payload: { letterId: row.id, kind: input.reading.kind },
      after: { kind: input.reading.kind, name: input.name },
    });
    return {
      letterId: row.id,
      name: input.name,
      uploadedAt: row.createdAt.toISOString(),
      reading: input.reading,
    };
  },
});

/** The business's latest letter, or the one named. */
async function letterFor(ctx: CommandContext, workspaceId: string, letterId?: string) {
  const [row] = await ctx.tx
    .select()
    .from(registrationLetters)
    .where(
      and(
        eq(registrationLetters.workspaceId, workspaceId),
        ...(letterId ? [eq(registrationLetters.id, letterId)] : []),
      ),
    )
    .orderBy(desc(registrationLetters.createdAt))
    .limit(1);
  return row ?? null;
}

/**
 * Whether the EIN being sent is new (under 90 days, by the IRS letter's date over the one typed): what decides that the
 * registration pays for Twilio's hand check up front. Never for a sole proprietor, who has no EIN to check.
 */
export async function einNewFor(
  ctx: CommandContext,
  workspaceId: string,
  business: {
    businessType?: string | null;
    einIssuedOn?: string | null;
    irsLetterId?: string | null;
    einOld?: boolean | null;
  },
): Promise<boolean> {
  if (business.businessType === 'sole_proprietor') return false;
  const letter = business.irsLetterId
    ? await letterFor(ctx, workspaceId, business.irsLetterId)
    : null;
  const reading = letter ? readingOf(letter.reading) : null;
  return einIsNew({
    einIssuedOn: business.einIssuedOn ?? null,
    irsLetter: reading,
    einOld: business.einOld ?? false,
  });
}

/**
 * Twilio's hand check, paid with a new EIN's registration and not needed (the carriers approved the brand without
 * it): its $10 goes onto the business's balance, once (`unusedAppealCreditKey`). One never paid, on a fee of its
 * own, is simply called off. HandsFreeOS's own business pays nothing, so it has nothing to get back.
 */
export async function settleUnusedAppeal(ctx: CommandContext, workspaceId: string): Promise<void> {
  const unused = await unusedAppealFees(ctx.tx, workspaceId);
  if (!unused.length) return;
  const [ws] = await ctx.tx
    .select({ organizationId: workspaces.organizationId })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId));
  if (!ws) return;
  for (const fee of unused) {
    if (fee.status === 'paid' && fee.cents > 0)
      await ctx.tx
        .insert(usageLedger)
        .values({
          workspaceId,
          organizationId: ws.organizationId,
          kind: 'credit',
          amountCents: fee.cents,
          subject:
            'Twilio’s hand check of your EIN wasn’t needed: the carriers approved your brand',
          idempotencyKey: unusedAppealCreditKey(fee.id),
          meta: { reason: 'unused brand appeal', textingFeeId: fee.id },
        })
        .onConflictDoNothing();
    else if (fee.onlyAppeal && ['pending', 'open', 'failed'].includes(fee.status))
      await ctx.tx
        .update(textingFees)
        .set({ status: 'cancelled', closedAt: new Date() })
        .where(eq(textingFees.id, fee.id));
  }
}

/** The appeal waiting for staff or with Twilio, when there is one. */
export async function openAppeal(ctx: CommandContext, workspaceId: string) {
  const [row] = await ctx.tx
    .select()
    .from(registrationAppeals)
    .where(
      and(
        eq(registrationAppeals.workspaceId, workspaceId),
        inArray(registrationAppeals.status, ['waiting', 'sent']),
      ),
    );
  return row ?? null;
}

type BrandRow = typeof telephonyRegistrations.$inferSelect;

/** The brand step that stands, newest first. */
async function latestBrand(ctx: CommandContext, workspaceId: string): Promise<BrandRow | null> {
  const [row] = await ctx.tx
    .select()
    .from(telephonyRegistrations)
    .where(
      and(
        eq(telephonyRegistrations.workspaceId, workspaceId),
        eq(telephonyRegistrations.kind, 'a2p_brand'),
      ),
    )
    .orderBy(desc(telephonyRegistrations.createdAt))
    .limit(1);
  return row ?? null;
}

/**
 * Why this brand can't be appealed with this letter, said so the business knows what to do instead, or null when it
 * can. A brand whose name or EIN differs from the letter is corrected and sent again (free, three times), not appealed.
 */
function appealRefusal(brand: BrandRow | null, reading: IrsLetterReading | null): HfosError | null {
  if (!brand || brand.status !== 'rejected' || !taxIdRejection(brand.rejectionReason))
    return HfosError.rule(
      'appeal_not_needed',
      409,
      'Only a brand the carriers turned down over its legal name or EIN can be appealed, and this one wasn’t. Settings → Texting & calls shows where your registration stands.',
    );
  if (!reading)
    return HfosError.rule(
      'appeal_needs_letter',
      409,
      'Add your IRS letter first (a CP 575 or 147C): Twilio checks it by hand. Add it in Settings → Texting & calls, under what the carriers said.',
    );
  if (!takenForAppeal(reading.kind))
    return HfosError.rule(
      'appeal_wrong_letter',
      409,
      `Twilio only takes a CP 575 or a 147C letter for its hand check, and this is ${IRS_LETTER_KIND_WORDS[reading.kind] === 'document' ? 'neither' : `your ${IRS_LETTER_KIND_WORDS[reading.kind]}`}. Add one of those in Settings → Texting & calls. Can’t find yours? The IRS sends a 147C if you call 800-829-4933.`,
    );
  const sent = (brand.submission ?? {}) as { legalName?: string; ein?: string | null };
  const ein = formatEin(sent.ein);
  if (reading.ein && ein !== reading.ein)
    return HfosError.rule(
      'appeal_mismatch',
      409,
      `Your IRS letter says your EIN is ${reading.ein}, but we sent ${ein ?? 'none'}. That’s why the carriers turned it down, so correct it and send it again instead: that’s free. Press Fix and send again in Settings → Texting & calls.`,
    );
  if (
    reading.legalName &&
    sent.legalName &&
    compareLegalName(sent.legalName, reading.legalName) !== 'same'
  )
    return HfosError.rule(
      'appeal_mismatch',
      409,
      `Your IRS letter says “${reading.legalName}”, but we sent “${sent.legalName}”. That’s most likely why the carriers turned it down, so correct it and send it again instead: that’s free. Press Fix and send again in Settings → Texting & calls.`,
    );
  return null;
}

/**
 * Opens an appeal and its ticket, with its $10 as a texting fee (none for HandsFreeOS's own business). Shared by the
 * business's ask and by the brand failing with the letter already there (`automatic`).
 */
async function startAppeal(
  ctx: CommandContext,
  workspaceId: string,
  brand: BrandRow,
  letter: typeof registrationLetters.$inferSelect,
  reading: IrsLetterReading,
  automatic: boolean,
): Promise<{
  appealId: string;
  ticketNumber: number;
  fee: { id: string; amountCents: number } | null;
}> {
  const sent = (brand.submission ?? {}) as { legalName?: string; ein?: string | null };
  const [ws] = await ctx.tx
    .select({ name: workspaces.name })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId));
  const legalName = sent.legalName ?? reading.legalName ?? ws?.name ?? 'This business';

  // Its $10, passed on at cost (the owner, 30 Nov 2026), and collected like every texting fee: the card that paid one
  // before, or a page. Staff send the appeal to Twilio once it's paid. A new EIN paid it with the registration, so
  // that payment is the one it uses, and there's nothing more to pay.
  let fee: { id: string; amountCents: number } | null = null;
  let made = false;
  const prepaid = (await unusedAppealFees(ctx.tx, workspaceId))[0];
  if (prepaid) fee = { id: prepaid.id, amountCents: prepaid.cents };
  else if (!(await isOurOwnBusiness(ctx.tx, workspaceId))) {
    if (await unsettledTextingFee(ctx.tx, workspaceId, 'registration'))
      throw HfosError.rule(
        'texting_fee_due',
        409,
        'A texting fee is still waiting to be paid. Pay it in Settings → Texting & calls first, then ask for the hand check.',
      );
    const line = TEXTING_FEES.brand_appeal;
    const [row] = await ctx.tx
      .insert(textingFees)
      .values({
        workspaceId,
        purpose: 'registration',
        lines: [{ key: line.key, name: line.name, cents: line.cents }],
        amountCents: line.cents,
        requestedBy: automatic ? null : userIdOf(ctx.actor),
      })
      .returning({ id: textingFees.id });
    if (!row) throw HfosError.forbidden();
    fee = { id: row.id, amountCents: line.cents };
    made = true;
  }

  const words = appealTicketText({
    businessName: ws?.name ?? legalName,
    legalName,
    ein: formatEin(sent.ein) ?? reading.ein,
    brandSid: brand.providerSid,
    accountSid: null,
    letterKind: reading.kind,
    issuedOn: reading.issuedOn,
    automatic,
  });
  const [opened] = await rows<{ appeal_id: string; ticket_id: string; ticket_number: string }>(
    ctx.tx,
    sql`select appeal_id, ticket_id, ticket_number from private.open_registration_appeal(
      ${workspaceId}::uuid, ${brand.id}::uuid, ${letter.id}::uuid, ${brand.providerSid}, ${fee?.id ?? null}::uuid,
      ${letter.uploadedBy}::uuid, ${words.subject}, ${words.body})`,
  );
  if (!opened)
    throw HfosError.notFound(
      'That business isn’t there, or you’re no longer in it, so nothing was sent. Pick a business from your list and try again.',
    );
  const ticketNumber = Number(opened.ticket_number);
  if (fee && made)
    await ctx.emit({
      type: 'texting_fee.due',
      entityType: 'texting_fee',
      entityId: fee.id,
      payload: { textingFeeId: fee.id, amountCents: fee.amountCents, purpose: 'registration' },
      after: { owed: money(fee.amountCents), for: TEXTING_FEES.brand_appeal.name },
    });
  await ctx.emit({
    type: 'support_ticket.opened',
    entityType: 'support_ticket',
    entityId: opened.ticket_id,
    payload: { number: ticketNumber, channel: 'in_app' },
  });
  await ctx.emit({
    type: 'registration_appeal.requested',
    entityType: 'registration_appeal',
    entityId: opened.appeal_id,
    payload: { appealId: opened.appeal_id, ticketNumber, automatic },
    after: { ticket: ticketNumber, automatic, fee: fee ? money(fee.amountCents) : null },
  });
  return { appealId: opened.appeal_id, ticketNumber, fee };
}

export const registrationAppealRequest = defineCommand({
  name: 'registration.appeal.request',
  description: `Ask Twilio to check the business’s IRS letter by hand, when the carriers turned its texting brand down over its legal name or EIN and the name and EIN match the letter: the EIN is too new for their databases. Costs ${money(BRAND_APPEAL_CENTS)} (a texting fee, paid before HandsFreeOS sends it to Twilio, or already paid when a new EIN's registration included it; Twilio keeps it even if it says no) and takes ${BRAND_APPEAL_TAKES}. Opens a support ticket; owners and admins are emailed when Twilio answers.`,
  risk: 2,
  input: RegistrationAppealRequestInput,
  output: RegistrationAppealRequestOutput,
  permission: 'channels.manage',
  scope: inWorkspace,
  emits: ['texting_fee.due', 'support_ticket.opened', 'registration_appeal.requested'],
  async handler(ctx, input) {
    const workspaceId = ctx.scope.workspaceId!;
    const open = await openAppeal(ctx, workspaceId);
    if (open)
      throw HfosError.rule(
        'appeal_open',
        409,
        open.status === 'sent'
          ? `Twilio is already checking your IRS letter by hand (ticket #${open.ticketNumber ?? ''}). It takes ${BRAND_APPEAL_TAKES}, and you’ll get an email when they answer.`
          : `You’ve already asked for this (ticket #${open.ticketNumber ?? ''}). HandsFreeOS sends it to Twilio once its ${money(BRAND_APPEAL_CENTS)} is paid.`,
      );
    const brand = await latestBrand(ctx, workspaceId);
    const letter = await letterFor(ctx, workspaceId, input.letterId);
    const reading = letter ? readingOf(letter.reading) : null;
    const refusal = appealRefusal(brand, reading);
    if (refusal) throw refusal;
    return startAppeal(ctx, workspaceId, brand!, letter!, reading!, false);
  },
});

/** The brand approved while its appeal was open: the appeal is done, and the profile steps it stands on count. */
async function closeApprovedAppeal(ctx: CommandContext, workspaceId: string, appealId: string) {
  await ctx.tx
    .update(registrationAppeals)
    .set({ status: 'approved', decidedAt: new Date() })
    .where(eq(registrationAppeals.id, appealId));
  // Twilio's hand check approves the brand; the customer profile and trust product it was built on may still read
  // as turned down from the first check, and the campaign builds on the brand alone.
  await ctx.tx
    .update(telephonyRegistrations)
    .set({ status: 'approved', approvedAt: new Date(), rejectionReason: null })
    .where(
      and(
        eq(telephonyRegistrations.workspaceId, workspaceId),
        inArray(telephonyRegistrations.kind, ['a2p_customer_profile', 'a2p_trust_product']),
        eq(telephonyRegistrations.status, 'rejected'),
      ),
    );
  await ctx.emit({
    type: 'registration_appeal.approved',
    entityType: 'registration_appeal',
    entityId: appealId,
    payload: { appealId },
    after: { status: 'approved' },
  });
}

/**
 * After the carriers' answer on a brand (`registration.update_status`): a brand turned down over its EIN, with the IRS
 * letter already there and the EIN new, opens its appeal on its own (the business picked "Send now with your IRS
 * letter"); a brand approved while its appeal was with Twilio closes the appeal, and the profile steps it stands on
 * count as approved. Never throws for the appeal: the carriers' answer is recorded either way.
 */
export async function afterBrandAnswer(
  ctx: CommandContext,
  brand: BrandRow,
  status: string,
  rejectionReason: string | null,
): Promise<void> {
  const workspaceId = ctx.scope.workspaceId!;
  const open = await openAppeal(ctx, workspaceId);
  if (status === 'approved') {
    if (open && open.registrationId === brand.id)
      await closeApprovedAppeal(ctx, workspaceId, open.id);
    // A new EIN's hand check, paid up front and not taken to Twilio, goes onto the balance.
    await settleUnusedAppeal(ctx, workspaceId);
    return;
  }
  if (status !== 'rejected' || open || !taxIdRejection(rejectionReason)) return;
  const letter = await letterFor(ctx, workspaceId);
  const reading = letter ? readingOf(letter.reading) : null;
  const sent = (brand.submission ?? {}) as {
    einIssuedOn?: string | null;
    irsLetterId?: string;
    einOld?: boolean;
  };
  // Only for the letter the registration was sent with, and a new EIN: an older one turned down is looked at first.
  if (!letter || !reading || !letter.uploadedBy || sent.irsLetterId !== letter.id) return;
  if (!einIsNew({ einIssuedOn: sent.einIssuedOn ?? null, irsLetter: reading, einOld: sent.einOld }))
    return;
  if (appealRefusal({ ...brand, status: 'rejected', rejectionReason }, reading)) return;
  try {
    await startAppeal(
      ctx,
      workspaceId,
      { ...brand, status: 'rejected', rejectionReason },
      letter,
      reading,
      true,
    );
  } catch (e) {
    // A fee still waiting, say: the business asks from its Texting page instead.
    if (!(e instanceof HfosError)) throw e;
  }
}

/** Staff's view of an appeal, read the way the ticket panel reads it. */
interface StaffAppealRow {
  id: string;
  workspace_id: string;
  business_name: string;
  status: 'waiting' | 'sent' | 'approved' | 'turned_down' | 'withdrawn';
  automatic: boolean;
  legal_name: string | null;
  ein: string | null;
  brand_sid: string | null;
  account_sid: string | null;
  rejection_reason: string | null;
  letter_id: string;
  letter_name: string;
  letter_reading: unknown;
  fee_status: string | null;
  ticket_number: string | number | null;
  requested_at: Date | string;
  sent_at: Date | string | null;
  decided_at: Date | string | null;
  note: string | null;
}

export async function staffAppeal(
  ctx: { tx: CommandContext['tx'] },
  by: { appealId?: string; ticketId?: string },
): Promise<StaffAppealRow | null> {
  const [row] = await rows<StaffAppealRow & Record<string, unknown>>(
    ctx.tx,
    sql`select * from private.registration_appeal_for_staff(${by.appealId ?? null}::uuid, ${by.ticketId ?? null}::uuid)`,
  );
  return row ?? null;
}

/** Decides an appeal as the support person (the SQL checks support.reply), or says why it couldn't. */
async function decideAppeal(
  ctx: CommandContext,
  appealId: string,
  status: 'sent' | 'turned_down',
  note: string | undefined,
) {
  const [row] = await rows<{
    workspace_id: string;
    organization_id: string;
    ticket_id: string | null;
    status: StaffAppealRow['status'];
    decided: boolean;
  }>(
    ctx.tx,
    sql`select * from private.decide_registration_appeal(${appealId}::uuid, ${status}::app.registration_appeal_status, ${note ?? null})`,
  );
  if (!row) throw HfosError.notFound('That appeal isn’t there anymore. Refresh the ticket.');
  if (!row.decided)
    throw HfosError.rule(
      'appeal_decided',
      409,
      row.status === 'withdrawn'
        ? 'The business sent its registration again since asking, so there’s nothing to send Twilio. Refresh the ticket.'
        : row.status === 'approved'
          ? 'Twilio already approved this brand. Refresh the ticket to see it.'
          : `This appeal is already ${row.status === 'sent' ? 'with Twilio' : 'closed'}. Refresh the ticket to see it.`,
    );
  return row;
}

export const registrationAppealMarkSent = defineCommand({
  name: 'registration.appeal.mark_sent',
  description:
    'Support: say a business’s brand appeal is filed with Twilio support, with its IRS letter. The business is told on the ticket, and HandsFreeOS checks the brand every few hours until Twilio answers.',
  risk: 2,
  input: RegistrationAppealDecideInput,
  output: RegistrationAppealDecideOutput,
  permission: 'support.reply',
  scope: onPlatform,
  emits: ['support_ticket.replied', 'platform.registration_appeal_decided'],
  async handler(ctx, input) {
    const view = await staffAppeal(ctx, { appealId: input.appealId });
    if (
      view &&
      view.status === 'waiting' &&
      view.fee_status &&
      !['paid', 'waived'].includes(view.fee_status)
    )
      throw HfosError.rule(
        'appeal_fee_unpaid',
        409,
        `The business hasn’t paid the ${money(BRAND_APPEAL_CENTS)} for this yet, so don’t send it to Twilio. It pays in Settings → Texting & calls, and this ticket shows Paid once it has.`,
      );
    const row = await decideAppeal(ctx, input.appealId, 'sent', input.note);
    if (row.ticket_id)
      await replyOnTicket(ctx, {
        ticketId: row.ticket_id,
        internal: false,
        status: 'waiting_on_customer',
        body: `We sent your IRS letter to Twilio and asked them to check your brand by hand. That usually takes ${BRAND_APPEAL_TAKES}. We check on it every few hours, and once they approve it your texting campaign goes to the carriers on its own. Nothing else is needed from you.`,
      });
    await ctx.emit({
      type: 'platform.registration_appeal_decided',
      entityType: 'registration_appeal',
      entityId: input.appealId,
      payload: {
        appealId: input.appealId,
        workspaceId: row.workspace_id,
        organizationId: row.organization_id,
        status: 'sent',
      },
      after: { status: 'sent' },
    });
    return { appealId: input.appealId, status: 'sent' as const };
  },
});

export const registrationAppealTurnDown = defineCommand({
  name: 'registration.appeal.turn_down',
  description:
    'Support: say Twilio turned down a business’s brand appeal, with what Twilio answered. The business is told on the ticket, with when it can send again for free.',
  risk: 2,
  input: RegistrationAppealTurnDownInput,
  output: RegistrationAppealDecideOutput,
  permission: 'support.reply',
  scope: onPlatform,
  emits: ['support_ticket.replied', 'platform.registration_appeal_decided'],
  async handler(ctx, input) {
    const view = await staffAppeal(ctx, { appealId: input.appealId });
    const row = await decideAppeal(ctx, input.appealId, 'turned_down', input.note);
    const reading = view ? readingOf(view.letter_reading) : null;
    const issued = reading ? einIssuedOnOf({ irsLetter: reading }) : null;
    const ready = issued ? einReadyOn(issued) : null;
    if (row.ticket_id)
      await replyOnTicket(ctx, {
        ticketId: row.ticket_id,
        internal: false,
        body: [
          'Twilio looked at your IRS letter and couldn’t approve your brand yet. What they said:',
          '',
          input.note,
          '',
          ready
            ? `Your EIN is 90 days old on ${dayWords(ready)}, when the carriers’ databases should list it. Send your registration again then from Settings → Texting & calls: that’s free.`
            : 'Once your EIN is 90 days old, the carriers’ databases should list it. Send your registration again then from Settings → Texting & calls: that’s free.',
        ].join('\n'),
      });
    await ctx.emit({
      type: 'platform.registration_appeal_decided',
      entityType: 'registration_appeal',
      entityId: input.appealId,
      payload: {
        appealId: input.appealId,
        workspaceId: row.workspace_id,
        organizationId: row.organization_id,
        status: 'turned_down',
      },
      after: { status: 'turned_down' },
    });
    return { appealId: input.appealId, status: 'turned_down' as const };
  },
});

/** Withdraws an appeal still waiting for staff: the business is sending its registration again instead. */
export async function withdrawWaitingAppeal(ctx: CommandContext, workspaceId: string) {
  await ctx.tx
    .update(registrationAppeals)
    .set({ status: 'withdrawn' })
    .where(
      and(
        eq(registrationAppeals.workspaceId, workspaceId),
        eq(registrationAppeals.status, 'waiting'),
      ),
    );
}

/** The refusal while Twilio checks the letter: nothing may be sent over it meanwhile. */
export async function refuseWhileAppealing(ctx: CommandContext, workspaceId: string) {
  const open = await openAppeal(ctx, workspaceId);
  if (open?.status === 'sent')
    throw HfosError.rule(
      'appeal_with_twilio',
      409,
      `Twilio is checking your IRS letter by hand, so this can’t be sent again until they answer. It takes ${BRAND_APPEAL_TAKES}, and you’ll get an email then.`,
    );
}
