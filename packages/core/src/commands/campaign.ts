/**
 * Automations' "Outreach campaigns" (stage 5): making one, changing its drafts, approving them all, and pausing,
 * resuming, re-pacing or cancelling it while it sends. Owners and admins (`workflows.manage`), like the other things
 * that write to many customers at once.
 *
 * Making it picks its people and writes down who's left out and why; the worker then drafts each text
 * (`campaign.created`) and, once approved, sends them a few an hour (`campaign.approved`, `campaign.resumed`).
 *
 * An email campaign is one email: the worker drafts its subject and body once, and a person changes it with
 * `campaign.update_email`. It needs the business's postal address, which every email shows (CAN-SPAM).
 *
 * A call campaign is one opening line: the worker drafts it once, a person changes it with `campaign.update_call`,
 * and once approved the AI teammate rings each person (only those who agreed to calls in writing). It can keep
 * adding people (`keepAdding`, `campaign.set_keep_adding`): anyone who later fits and agrees to calls joins, and
 * it doesn't finish on its own while it does.
 */
import { and, eq, inArray, ne, sql as dsql } from 'drizzle-orm';
import { rows, sql, type Tx } from '@hfos/db/client';
import { campaignRecipients, campaigns, pipelineStages } from '@hfos/db/schema';
import { campaignAudience, closedStageWords } from '../campaigns/audience';
import { emailBlockPictures, emailBlocksText } from '../campaigns/email-blocks';
import { businessPostalAddress } from '../campaigns/postal-address';
import { HfosError } from '../errors';
import { requireHuman } from '../kernel/actor';
import { defineCommand } from '../kernel/define';
import {
  CampaignCreateInput,
  CampaignCreateOutput,
  CampaignRecipientOutput,
  CampaignRecipientRef,
  CampaignRef,
  CampaignSetKeepAddingInput,
  CampaignSetPaceInput,
  CampaignStateOutput,
  CampaignUpdateCallInput,
  CampaignUpdateDraftInput,
  CampaignUpdateEmailInput,
  EmailUnsubscribeRecordInput,
  EmailUnsubscribeRecordOutput,
  type CampaignStatus,
} from '../schemas/campaign';

const inWorkspace = (i: { workspaceId: string }) => ({
  kind: 'workspace' as const,
  workspaceId: i.workspaceId,
});

type CampaignRow = typeof campaigns.$inferSelect;

const STATUS_WORDS: Readonly<Record<string, string>> = {
  drafting: 'still being written',
  review: 'waiting for approval',
  sending: 'sending',
  paused: 'paused',
  done: 'finished',
  cancelled: 'cancelled',
};
/** What to do instead, for a campaign that can't be `what` while it's `status`. */
function nextStep(status: string, what: string): string {
  if (status === 'done' || status === 'cancelled')
    return what === 'cancelled'
      ? 'Nothing more will go out.'
      : 'Start a new campaign to reach them again.';
  if (status === 'drafting')
    return what === 'approved'
      ? 'Wait for the drafts to finish, then approve it.'
      : 'It hasn’t started sending yet.';
  if (status === 'review') return 'It hasn’t started sending yet. Approve it to start.';
  if (what === 'approved') return status === 'paused' ? 'Resume it to keep sending.' : '';
  return 'It was already approved, so what it sends is set. Cancel it and start a new one to change that.';
}
const wrongState = (status: string, what: string) =>
  HfosError.conflict(
    `It’s ${STATUS_WORDS[status] ?? status}, so it can’t be ${what}. ${nextStep(status, what)}`.trim(),
    'campaign_state',
  );

/** The campaign, locked for this change. */
async function lockCampaign(tx: Tx, ws: string, id: string): Promise<CampaignRow> {
  const [c] = await tx
    .select()
    .from(campaigns)
    .where(and(eq(campaigns.workspaceId, ws), eq(campaigns.id, id)))
    .for('update');
  if (!c)
    throw HfosError.notFound(
      'That campaign isn’t there anymore. It may have been deleted. Refresh and try again.',
    );
  return c;
}

export const campaignCreate = defineCommand({
  name: 'campaign.create',
  description:
    'Start an outreach campaign: one text to every customer with one of the tags or an open deal in one of the stages, written per person by the AI from your goal, one email to them all, or an AI call to each who agreed to calls in writing. Nothing goes until someone approves it.',
  risk: 2,
  input: CampaignCreateInput,
  output: CampaignCreateOutput,
  permission: 'workflows.manage',
  scope: inWorkspace,
  emits: ['campaign.created'],
  async handler(ctx, input) {
    const me = requireHuman(ctx).userId;
    const ws = ctx.scope.workspaceId!;
    if (input.offerId) {
      const [offer] = await rows(
        ctx.tx,
        sql`select 1 from app.offers where id = ${input.offerId} and workspace_id = ${ws} and archived_at is null`,
      );
      if (!offer)
        throw HfosError.notFound(
          'That promotion isn’t running anymore. Pick another promotion, or leave it out.',
        );
    }
    // The screen offers open stages only: a won or lost deal isn't someone to reach out to.
    if (input.audience.stageIds.length) {
      const [closed] = await ctx.tx
        .select({ name: pipelineStages.name, kind: pipelineStages.kind })
        .from(pipelineStages)
        .where(
          and(
            eq(pipelineStages.workspaceId, ws),
            inArray(pipelineStages.id, input.audience.stageIds),
            ne(pipelineStages.kind, 'open'),
          ),
        )
        .limit(1);
      if (closed) {
        const message = closedStageWords(closed);
        throw HfosError.validation([{ path: 'audience.stageIds', message }], message);
      }
    }
    if (input.keepAdding && input.channel !== 'call') {
      const message =
        'Only a call campaign keeps adding people. Send it as calls, or leave that off.';
      throw HfosError.validation([{ path: 'keepAdding', message }], message);
    }
    const email = input.channel === 'email';
    // Exact words the caller already has: the one text, or the email's subject and body.
    const words = input.words;
    if (words) {
      const missing =
        input.channel === 'call'
          ? {
              path: 'words',
              message:
                'A call is always worded on the line. Leave the words out, or send texts or an email.',
            }
          : email && (!words.subject || !words.body)
            ? {
                path: words.subject ? 'words.body' : 'words.subject',
                message: 'An email needs its subject and its words.',
              }
            : !email && !words.text
              ? { path: 'words.text', message: 'Write the text everyone gets.' }
              : null;
      if (missing) throw HfosError.validation([missing], missing.message);
    }
    if (email && !(await businessPostalAddress(ctx.tx, ws)))
      throw HfosError.rule(
        'no_postal_address',
        409,
        'Add your business address in Settings → Payments first. Every campaign email has to show it.',
      );
    const people = await campaignAudience(ctx.tx, ws, input.audience, new Date(), input.channel);
    const recipients = people.filter((p) => p.skipReason === null).length;
    // One that keeps adding people may start with nobody: they join as they fit and agree.
    if (recipients === 0 && !input.keepAdding)
      throw HfosError.conflict(
        !people.length
          ? 'Nobody has those tags or is in those stages. Pick other tags or stages.'
          : `${
              email
                ? 'Everyone it picks is left out: no email, unsubscribed, bounced or emailed lately.'
                : input.channel === 'call'
                  ? 'Everyone it picks is left out: no written consent to calls, called lately, mid-conversation or booked.'
                  : 'Everyone it picks is left out: no texting consent, texted lately, mid-conversation or booked.'
            } Pick more tags or stages to reach more people.`,
        'campaign_empty',
      );
    const [c] = await ctx.tx
      .insert(campaigns)
      .values({
        workspaceId: ws,
        name: input.name,
        goal: input.goal,
        audience: { tagIds: input.audience.tagIds, stageIds: input.audience.stageIds },
        perHour: input.perHour,
        offerId: input.offerId,
        channel: input.channel,
        keepAdding: input.keepAdding,
        createdBy: me,
        // An email's own words stand, and nothing is asked of the AI for them.
        ...(email && words ? { emailSubject: words.subject, emailBody: words.body } : {}),
      })
      .returning({ id: campaigns.id });
    if (!c) throw HfosError.forbidden();
    const text = !email && words?.text ? words.text : null;
    if (people.length)
      await rows(
        ctx.tx,
        // A text's own words are everyone's draft at once, ready for review: the AI writes nothing.
        sql`insert into app.campaign_recipients (workspace_id, campaign_id, person_id, status, skip_reason, draft)
            select ${ws}, ${c.id}, x.person_id,
              case when x.reason is not null then 'skipped'
                   when ${text}::text is not null then 'ready'
                   else 'drafting' end,
              x.reason,
              case when x.reason is null then ${text}::text end
            from unnest(array[${sql.join(
              people.map((p) => sql`${p.personId}`),
              sql`, `,
            )}]::uuid[], array[${sql.join(
              people.map((p) => sql`${p.skipReason}`),
              sql`, `,
            )}]::text[]) as x(person_id, reason)`,
      );
    const skipped = people.length - recipients;
    await ctx.emit({
      type: 'campaign.created',
      entityType: 'campaign',
      entityId: c.id,
      payload: { campaignId: c.id, recipients, skipped, channel: input.channel },
      after: {
        name: input.name,
        channel: input.channel,
        recipients,
        skipped,
        ...(input.keepAdding ? { keepAdding: true } : {}),
      },
    });
    return { campaignId: c.id, recipients, skipped };
  },
});

/** A recipient whose draft a person may still change: its campaign is being drafted or waiting for approval. */
async function openRecipient(tx: Tx, ws: string, recipientId: string) {
  const [r] = await tx
    .select({
      id: campaignRecipients.id,
      status: campaignRecipients.status,
      campaignId: campaignRecipients.campaignId,
      campaignStatus: campaigns.status,
      channel: campaigns.channel,
    })
    .from(campaignRecipients)
    .innerJoin(campaigns, eq(campaigns.id, campaignRecipients.campaignId))
    .where(and(eq(campaignRecipients.workspaceId, ws), eq(campaignRecipients.id, recipientId)))
    .for('update');
  if (!r) throw HfosError.notFound('That person isn’t in this campaign any more.');
  if (r.campaignStatus !== 'review' && r.campaignStatus !== 'drafting')
    throw wrongState(r.campaignStatus, 'changed');
  return r;
}

export const campaignUpdateDraft = defineCommand({
  name: 'campaign.update_draft',
  description: 'Change the text one person in an outreach campaign will get, before it’s approved.',
  risk: 1,
  input: CampaignUpdateDraftInput,
  output: CampaignRecipientOutput,
  permission: 'workflows.manage',
  scope: inWorkspace,
  emits: ['campaign.draft_edited'],
  async handler(ctx, input) {
    requireHuman(ctx);
    const ws = ctx.scope.workspaceId!;
    const r = await openRecipient(ctx.tx, ws, input.recipientId);
    if (r.channel === 'email')
      throw HfosError.conflict(
        'An email campaign sends one email to everyone. Change that instead.',
        'campaign_channel',
      );
    if (r.channel === 'call')
      throw HfosError.conflict(
        'A call campaign opens every call the same way. Change that instead.',
        'campaign_channel',
      );
    if (r.status !== 'ready' && r.status !== 'drafting')
      throw HfosError.conflict(
        'That person is left out of this campaign, so there’s no text to change for them.',
        'recipient_state',
      );
    await ctx.tx
      .update(campaignRecipients)
      .set({ draft: input.draft, edited: true, status: 'ready' })
      .where(eq(campaignRecipients.id, r.id));
    await ctx.emit({
      type: 'campaign.draft_edited',
      entityType: 'campaign',
      entityId: r.campaignId,
      payload: { campaignId: r.campaignId, recipientId: r.id, _broadcast: false },
    });
    return { recipientId: r.id, status: 'ready' as const };
  },
});

export const campaignUpdateEmail = defineCommand({
  name: 'campaign.update_email',
  description:
    'Change the one email an email campaign sends (its subject and words, or its blocks: words, pictures, buttons, lines, spaces and columns, each lined up left, centre or right, with words’ size, boldness, colour and font, a button’s colour, and a band of colour behind any block), before it’s approved. {first_name} becomes each person’s first name.',
  risk: 1,
  input: CampaignUpdateEmailInput,
  output: CampaignStateOutput,
  permission: 'workflows.manage',
  scope: inWorkspace,
  emits: ['campaign.email_edited'],
  async handler(ctx, input) {
    requireHuman(ctx);
    const ws = ctx.scope.workspaceId!;
    const c = await lockCampaign(ctx.tx, ws, input.campaignId);
    if (c.channel !== 'email')
      throw HfosError.conflict(
        c.channel === 'call'
          ? 'This campaign makes calls, not an email. Change what the calls are about instead.'
          : 'This campaign sends texts, not an email. Change each person’s text instead.',
        'campaign_channel',
      );
    if (c.status !== 'review' && c.status !== 'drafting') throw wrongState(c.status, 'changed');
    // In blocks, its words are worked out from them; its pictures must be the business's own.
    const blocks = input.blocks ?? null;
    for (const p of blocks ? emailBlockPictures(blocks) : [])
      if (!p.picture.path.startsWith(`${ws}/`))
        throw HfosError.validation([
          { path: p.path, message: 'Pick a picture from Your pictures (Settings → Workspace).' },
        ]);
    const body = blocks ? emailBlocksText(blocks) : input.body!;
    await ctx.tx
      .update(campaigns)
      .set({ emailSubject: input.subject, emailBody: body, emailBlocks: blocks, emailEdited: true })
      .where(eq(campaigns.id, c.id));
    await ctx.emit({
      type: 'campaign.email_edited',
      entityType: 'campaign',
      entityId: c.id,
      payload: { campaignId: c.id, _broadcast: false },
      after: {
        name: c.name,
        subject: input.subject,
        ...(blocks ? { blocks: blocks.length } : {}),
      },
    });
    return { campaignId: c.id, status: c.status as CampaignStatus };
  },
});

export const campaignUpdateCall = defineCommand({
  name: 'campaign.update_call',
  description:
    'Change what the AI says it’s calling about on every call of a call campaign, before it’s approved. It finishes “I’m calling …”.',
  risk: 1,
  input: CampaignUpdateCallInput,
  output: CampaignStateOutput,
  permission: 'workflows.manage',
  scope: inWorkspace,
  emits: ['campaign.call_edited'],
  async handler(ctx, input) {
    requireHuman(ctx);
    const ws = ctx.scope.workspaceId!;
    const c = await lockCampaign(ctx.tx, ws, input.campaignId);
    if (c.channel !== 'call')
      throw HfosError.conflict(
        c.channel === 'email'
          ? 'This campaign sends an email, not calls. Change the email instead.'
          : 'This campaign sends texts, not calls. Change each person’s text instead.',
        'campaign_channel',
      );
    if (c.status !== 'review' && c.status !== 'drafting') throw wrongState(c.status, 'changed');
    await ctx.tx
      .update(campaigns)
      .set({ callOpening: input.opening, callEdited: true })
      .where(eq(campaigns.id, c.id));
    await ctx.emit({
      type: 'campaign.call_edited',
      entityType: 'campaign',
      entityId: c.id,
      payload: { campaignId: c.id, _broadcast: false },
      after: { name: c.name, opening: input.opening },
    });
    return { campaignId: c.id, status: c.status as CampaignStatus };
  },
});

export const campaignRemoveRecipient = defineCommand({
  name: 'campaign.remove_recipient',
  description: 'Take one person out of an outreach campaign before it’s approved.',
  risk: 1,
  input: CampaignRecipientRef,
  output: CampaignRecipientOutput,
  permission: 'workflows.manage',
  scope: inWorkspace,
  emits: ['campaign.recipient_removed'],
  async handler(ctx, input) {
    requireHuman(ctx);
    const ws = ctx.scope.workspaceId!;
    const r = await openRecipient(ctx.tx, ws, input.recipientId);
    // Only someone still set to get it: marking a person who was left out "removed" would lose why they were.
    if (r.status !== 'ready' && r.status !== 'drafting')
      throw HfosError.conflict(
        'That person is already left out of this campaign.',
        'recipient_state',
      );
    await ctx.tx
      .update(campaignRecipients)
      .set({ status: 'removed' })
      .where(eq(campaignRecipients.id, r.id));
    await ctx.emit({
      type: 'campaign.recipient_removed',
      entityType: 'campaign',
      entityId: r.campaignId,
      payload: { campaignId: r.campaignId, recipientId: r.id, _broadcast: false },
    });
    return { recipientId: r.id, status: 'removed' as const };
  },
});

export const campaignApprove = defineCommand({
  name: 'campaign.approve',
  description:
    'Approve every draft in an outreach campaign and start sending, a few an hour in open hours.',
  risk: 3,
  input: CampaignRef,
  output: CampaignStateOutput,
  permission: 'workflows.manage',
  scope: inWorkspace,
  emits: ['campaign.approved'],
  async handler(ctx, input) {
    const me = requireHuman(ctx).userId;
    const ws = ctx.scope.workspaceId!;
    const c = await lockCampaign(ctx.tx, ws, input.campaignId);
    if (c.status === 'sending') return { campaignId: c.id, status: 'sending' as const };
    if (c.status !== 'review') throw wrongState(c.status, 'approved');
    if (c.channel === 'email' && !(c.emailSubject?.trim() && c.emailBody?.trim()))
      throw HfosError.conflict(
        c.emailSubject?.trim()
          ? 'The email has no words yet. Write it, then approve.'
          : 'The email has no subject yet. Add one, then approve.',
        'campaign_no_email',
      );
    if (c.channel === 'call' && !c.callOpening?.trim())
      throw HfosError.conflict(
        'Say what the calls are about, then approve. It finishes “I’m calling …”.',
        'campaign_no_opening',
      );
    const approved = await ctx.tx
      .update(campaignRecipients)
      .set({ status: 'approved' })
      .where(and(eq(campaignRecipients.campaignId, c.id), eq(campaignRecipients.status, 'ready')))
      .returning({ id: campaignRecipients.id });
    // One that keeps adding people may go with nobody yet: they're called as they join.
    if (!approved.length && !c.keepAdding)
      throw HfosError.conflict(
        'Everyone was taken out or left out, so there’s nobody to send to. Cancel this campaign, or start a new one with other tags or stages.',
        'campaign_empty',
      );
    const now = new Date();
    await ctx.tx
      .update(campaigns)
      .set({ status: 'sending', approvedBy: me, approvedAt: now, startedAt: now })
      .where(eq(campaigns.id, c.id));
    await ctx.emit({
      type: 'campaign.approved',
      entityType: 'campaign',
      entityId: c.id,
      payload: { campaignId: c.id, approved: approved.length },
      after: { name: c.name, approved: approved.length, perHour: c.perHour, channel: c.channel },
    });
    return { campaignId: c.id, status: 'sending' as const };
  },
});

/** Pause, resume or cancel: a status change and its event. */
function stateCommand(o: {
  readonly name: `campaign.${string}`;
  readonly description: string;
  readonly event: string;
  readonly from: readonly CampaignStatus[];
  readonly to: CampaignStatus;
  readonly what: string;
}) {
  return defineCommand({
    name: o.name,
    description: o.description,
    risk: 1,
    input: CampaignRef,
    output: CampaignStateOutput,
    permission: 'workflows.manage',
    scope: inWorkspace,
    emits: [o.event],
    async handler(ctx, input) {
      requireHuman(ctx);
      const ws = ctx.scope.workspaceId!;
      const c = await lockCampaign(ctx.tx, ws, input.campaignId);
      if (c.status === o.to) return { campaignId: c.id, status: o.to };
      if (!o.from.includes(c.status as CampaignStatus)) throw wrongState(c.status, o.what);
      await ctx.tx
        .update(campaigns)
        .set({
          status: o.to,
          pausedReason: null,
          ...(o.to === 'cancelled' ? { finishedAt: new Date() } : {}),
        })
        .where(eq(campaigns.id, c.id));
      if (o.to === 'cancelled')
        await ctx.tx
          .update(campaignRecipients)
          .set({ status: 'skipped', skipReason: 'not_sent' })
          .where(
            and(
              eq(campaignRecipients.campaignId, c.id),
              inArray(campaignRecipients.status, ['drafting', 'ready', 'approved']),
            ),
          );
      await ctx.emit({
        type: o.event,
        entityType: 'campaign',
        entityId: c.id,
        payload: { campaignId: c.id },
        after: { name: c.name },
      });
      return { campaignId: c.id, status: o.to };
    },
  });
}

export const campaignPause = stateCommand({
  name: 'campaign.pause',
  description: 'Stop an outreach campaign sending for now; what’s left waits until it’s resumed.',
  event: 'campaign.paused',
  from: ['sending'],
  to: 'paused',
  what: 'paused',
});

export const campaignResume = stateCommand({
  name: 'campaign.resume',
  description: 'Start a paused outreach campaign sending again, at its pace.',
  event: 'campaign.resumed',
  from: ['paused'],
  to: 'sending',
  what: 'resumed',
});

export const campaignCancel = stateCommand({
  name: 'campaign.cancel',
  description:
    'Stop an outreach campaign for good. Texts already sent stay sent; nobody else gets one.',
  event: 'campaign.cancelled',
  from: ['drafting', 'review', 'sending', 'paused'],
  to: 'cancelled',
  what: 'cancelled',
});

export const campaignSetPace = defineCommand({
  name: 'campaign.set_pace',
  description: 'Change how many texts an hour an outreach campaign sends.',
  risk: 1,
  input: CampaignSetPaceInput,
  output: CampaignStateOutput,
  permission: 'workflows.manage',
  scope: inWorkspace,
  emits: ['campaign.pace_changed'],
  async handler(ctx, input) {
    requireHuman(ctx);
    const ws = ctx.scope.workspaceId!;
    const c = await lockCampaign(ctx.tx, ws, input.campaignId);
    if (c.status === 'done' || c.status === 'cancelled') throw wrongState(c.status, 're-paced');
    await ctx.tx
      .update(campaigns)
      .set({ perHour: input.perHour, updatedAt: dsql`now()` })
      .where(eq(campaigns.id, c.id));
    await ctx.emit({
      type: 'campaign.pace_changed',
      entityType: 'campaign',
      entityId: c.id,
      payload: { campaignId: c.id, perHour: input.perHour },
      before: { perHour: c.perHour },
      after: { name: c.name, perHour: input.perHour, channel: c.channel },
    });
    return { campaignId: c.id, status: c.status as CampaignStatus };
  },
});

export const campaignSetKeepAdding = defineCommand({
  name: 'campaign.set_keep_adding',
  description:
    'Turn on or off whether a call campaign keeps adding people: on, anyone who later gets one of its tags or reaches one of its stages, and agrees to calls in writing, joins and is called at its pace; off, it finishes once everyone it has is called.',
  risk: 2,
  input: CampaignSetKeepAddingInput,
  output: CampaignStateOutput,
  permission: 'workflows.manage',
  scope: inWorkspace,
  emits: ['campaign.keep_adding_changed'],
  async handler(ctx, input) {
    requireHuman(ctx);
    const ws = ctx.scope.workspaceId!;
    const c = await lockCampaign(ctx.tx, ws, input.campaignId);
    if (c.channel !== 'call')
      throw HfosError.conflict(
        'Only a call campaign keeps adding people. Start a call campaign for that.',
        'campaign_channel',
      );
    if (c.status === 'done' || c.status === 'cancelled')
      throw HfosError.conflict(
        `It’s ${STATUS_WORDS[c.status]}, so nobody more joins it. Start a new call campaign to reach more people.`,
        'campaign_state',
      );
    if (c.keepAdding === input.on) return { campaignId: c.id, status: c.status as CampaignStatus };
    await ctx.tx
      .update(campaigns)
      .set({ keepAdding: input.on, updatedAt: dsql`now()` })
      .where(eq(campaigns.id, c.id));
    await ctx.emit({
      type: 'campaign.keep_adding_changed',
      entityType: 'campaign',
      entityId: c.id,
      payload: { campaignId: c.id, on: input.on },
      before: { keepAdding: c.keepAdding },
      after: { name: c.name, keepAdding: input.on },
    });
    return { campaignId: c.id, status: c.status as CampaignStatus };
  },
});

export const emailUnsubscribeRecord = defineCommand({
  name: 'email_unsubscribe.record',
  description:
    'Worker: someone unsubscribed from this business’s campaign email. No campaign emails them again; their other email (confirmations, receipts, replies) still goes.',
  risk: 1,
  input: EmailUnsubscribeRecordInput,
  output: EmailUnsubscribeRecordOutput,
  permission: 'inbox.use',
  scope: inWorkspace,
  emits: ['email.unsubscribed'],
  actors: ['system'],
  async handler(ctx, input) {
    const ws = ctx.scope.workspaceId!;
    const [made] = await rows<{ id: string }>(
      ctx.tx,
      sql`insert into app.email_unsubscribes (workspace_id, address, campaign_id, source)
          values (${ws}, ${input.address}, ${input.campaignId}, ${input.source})
          on conflict (workspace_id, address) do nothing
          returning id`,
    );
    if (!made) return { created: false };
    await ctx.emit({
      type: 'email.unsubscribed',
      entityType: 'email_unsubscribe',
      entityId: made.id,
      payload: { campaignId: input.campaignId, source: input.source },
      after: { address: input.address, source: input.source },
    });
    return { created: true };
  },
});

export const campaignCommands = [
  campaignCreate,
  campaignUpdateDraft,
  campaignUpdateEmail,
  campaignUpdateCall,
  campaignRemoveRecipient,
  campaignApprove,
  campaignPause,
  campaignResume,
  campaignCancel,
  campaignSetPace,
  campaignSetKeepAdding,
  emailUnsubscribeRecord,
] as const;
