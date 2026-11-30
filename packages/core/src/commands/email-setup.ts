/**
 * The business email step (messaging/email-setup.ts): onboarding's "Your business email" stop, and Home's "Set up
 * your business email". Each screen saves on its own Next:
 *
 * - The address (`sender`). The free one on the shared subdomain is renamed from the random letters it was made
 *   with and made the default at once; an address that has sent mail keeps its name (replies point at it), so a new
 *   one takes over. On the business's own domain, the domain is added (its records start being made) and keeps a plan:
 *   once its records check out, the team address is made and becomes the default on its own (applyDomainPlan, from
 *   email_domain.record). Until then the cleaned-up free address carries the mail.
 * - The records (`records`): whether the domain's mail comes here too.
 * - An address just for the person (`own`), on the domain, made with the rest once it verifies.
 *
 * Each part runs the command it already has where there is one, in this transaction, with its own checks and events.
 */
import { and, eq } from 'drizzle-orm';
import { rows, sql } from '@hfos/db/client';
import { emailAddresses, emailDomainLookups, emailDomains } from '@hfos/db/schema';
import { HfosError } from '../errors';
import { requireHuman } from '../kernel/actor';
import { defineCommand } from '../kernel/define';
import { executeCommandWithin, scopeCan } from '../kernel/execute';
import type { CommandContext } from '../kernel/types';
import {
  EMAIL_GUIDED_WORDS,
  emailGuidedDomain,
  emailGuidedLeft,
  emailGuidedPlan,
  emailGuidedProblems,
  emailGuidedSender,
  emailGuidedSignatureToSave,
  emailGuidedTeamSignatureToSave,
  type EmailGuidedAnswers,
} from '../messaging/email-guided';
import {
  emailDomainPlanHasWork,
  emailSetupDomainOf,
  emailSetupOffersReceiving,
  emailSetupProblems,
  type EmailDomainPlan,
  type EmailSetupAnswers,
  type EmailSetupState,
} from '../messaging/email-setup';
import { loadEmailSetupState } from '../messaging/email-setup-load';
import {
  emailDomainName,
  isConsumerMailDomain,
  isHandsFreeOsDomain,
  normalizeEmailDomain,
} from '../schemas/email';
import {
  EmailDomainSendStepsInput,
  EmailDomainSendStepsOutput,
  EmailSetupApplyInput,
  EmailSetupApplyOutput,
  EmailSetupLookUpInput,
  EmailSetupLookUpOutput,
  EmailSetupRecordLookupInput,
  EmailSetupRecordLookupOutput,
  EmailSetupSaveInput,
  EmailSetupSaveOutput,
} from '../schemas/email-setup';
import { cleanSignatureText } from '../messaging/signature';
import { cleanSignatureHtml } from '../messaging/signature-clean';
import { applyDomainPlan, emailAddressCreate, emailAddressUpdate, emailDomainAdd } from './email';
import { emailSignatureSave, emailTeamSignatureSave } from './email-signature';

const inWorkspace = (i: { workspaceId: string }) => ({
  kind: 'workspace' as const,
  workspaceId: i.workspaceId,
});

/** How many times a day a business can email its domain's steps. */
export const EMAIL_STEPS_PER_DAY = 10;

const clean = (plan: EmailDomainPlan): EmailDomainPlan =>
  JSON.parse(JSON.stringify(plan)) as EmailDomainPlan;

/** A domain's plan changed: kept on the domain, with its event. Nothing when it's the same. */
async function setPlan(
  ctx: CommandContext,
  d: { readonly id: string; readonly domain: string; readonly plan: EmailDomainPlan },
  next: EmailDomainPlan,
) {
  const after = clean(next);
  if (JSON.stringify(clean(d.plan)) === JSON.stringify(after)) return;
  const [row] = await ctx.tx
    .update(emailDomains)
    .set({ plan: after })
    .where(eq(emailDomains.id, d.id))
    .returning({ id: emailDomains.id });
  if (!row) throw HfosError.forbidden();
  // The history says a signature is planned, never its words.
  const told = (p: EmailDomainPlan) =>
    p.teamSignature
      ? { ...p, teamSignature: { text: !!p.teamSignature.text, html: !!p.teamSignature.html } }
      : p;
  await ctx.emit({
    type: 'email_domain.planned',
    entityType: 'email_domain',
    entityId: d.id,
    payload: { domain: d.domain },
    before: { plan: told(d.plan) },
    after: { domain: d.domain, plan: told(after) },
  });
}

/** Another domain's records were on their way for the team address: now they won't switch anything. */
async function dropOtherPlans(ctx: CommandContext, state: EmailSetupState, keep: string | null) {
  for (const d of state.domains)
    if (d.id !== keep && d.status !== 'verified' && emailDomainPlanHasWork(d.plan))
      await setPlan(ctx, d, {});
}

/**
 * The free address on the shared subdomain, with this name and the name customers see, and the default when asked.
 * Renamed from the random letters it was made with; an address that has sent mail keeps its name, so a new one takes
 * over beside it. Returns the address.
 */
async function useFree(
  ctx: CommandContext,
  state: EmailSetupState,
  localPart: string,
  displayName: string,
  isDefault: boolean,
): Promise<string> {
  const ws = ctx.scope.workspaceId!;
  const address = `${localPart}@${state.sharedDomain}`;
  const [have] = await ctx.tx
    .select({ id: emailAddresses.id })
    .from(emailAddresses)
    .where(and(eq(emailAddresses.workspaceId, ws), eq(emailAddresses.address, address)));
  const update = (emailAddressId: string, rename: boolean) =>
    executeCommandWithin(ctx, emailAddressUpdate, {
      workspaceId: ws,
      emailAddressId,
      displayName,
      ...(rename ? { localPart } : {}),
      ...(isDefault ? { isDefault: true } : {}),
    });
  if (have) {
    await update(have.id, false);
    return address;
  }
  if (state.free)
    try {
      await update(state.free.id, true);
      return address;
    } catch (e) {
      // It has sent mail, so replies point at it: it keeps its name, and a new one takes over.
      if (!(e instanceof HfosError) || e.rule !== 'email_address_in_use') throw e;
    }
  await executeCommandWithin(ctx, emailAddressCreate, {
    workspaceId: ws,
    localPart,
    displayName,
    isDefault,
  });
  return address;
}

interface Saved {
  changes: string[];
  emailDomainId: string | null;
}

async function saveSender(
  ctx: CommandContext,
  state: EmailSetupState,
  answers: EmailSetupAnswers,
  out: Saved,
) {
  const ws = ctx.scope.workspaceId!;
  const name = answers.name.trim();
  const freeLocal = answers.freeLocal.trim().toLowerCase();
  if (answers.with !== 'domain') {
    await dropOtherPlans(ctx, state, null);
    const address = await useFree(ctx, state, freeLocal, name, true);
    out.changes.push(`Emails go out from ${address}`);
    return;
  }
  const domain = normalizeEmailDomain(answers.domain);
  const local = answers.local.trim().toLowerCase();
  const d = emailSetupDomainOf(state, { domain });
  let id = d?.id ?? null;
  if (!id) {
    const made = await executeCommandWithin(ctx, emailDomainAdd, { workspaceId: ws, domain });
    id = made.output.emailDomainId;
    out.changes.push(`Adds ${domain}, and makes its records`);
  }
  out.emailDomainId = id;
  await dropOtherPlans(ctx, state, id);
  await setPlan(
    ctx,
    { id, domain, plan: d?.plan ?? {} },
    {
      ...(d?.plan ?? {}),
      team: { localPart: local, displayName: name },
    },
  );
  if (d?.status === 'verified') {
    out.changes.push(...(await applyDomainPlan(ctx, id)));
    return;
  }
  // Until the records are in, the free address carries the mail, without its random letters. A name someone else
  // has keeps the one it has: the domain's address takes over soon.
  if (!state.sender?.domain)
    try {
      await useFree(ctx, state, freeLocal, name, true);
    } catch (e) {
      if (
        !(e instanceof HfosError) ||
        (e.rule !== 'email_address_taken' && e.rule !== 'email_local_part_reserved')
      )
        throw e;
    }
  out.changes.push(`Emails go out from ${local}@${domain} once its records are in`);
}

/** The domain the answers name, as the business has it, or a refusal that says to pick it first. */
function domainOf(state: EmailSetupState, answers: EmailSetupAnswers) {
  const d = answers.with === 'domain' ? emailSetupDomainOf(state, answers) : null;
  if (!d)
    throw HfosError.rule(
      'email_setup_no_domain',
      409,
      'Pick your domain under “Which address should customers see?” first, then come back to this screen.',
    );
  return d;
}

async function saveRecords(
  ctx: CommandContext,
  state: EmailSetupState,
  answers: EmailSetupAnswers,
  out: Saved,
) {
  const d = domainOf(state, answers);
  out.emailDomainId = d.id;
  if (answers.receive === null || !emailSetupOffersReceiving(d) || d.receiving !== 'off') return;
  const { receive: _, ...rest } = d.plan;
  await setPlan(ctx, d, { ...rest, receive: answers.receive });
  if (d.status === 'verified') out.changes.push(...(await applyDomainPlan(ctx, d.id)));
  else if (answers.receive)
    out.changes.push(`Mail to ${d.domain} comes here once its records are in`);
}

async function saveOwn(
  ctx: CommandContext,
  state: EmailSetupState,
  answers: EmailSetupAnswers,
  out: Saved,
) {
  // Only on the business's own domain, and only once: someone with an address of their own keeps it.
  if (answers.with !== 'domain' || state.mine) return;
  const d = domainOf(state, answers);
  out.emailDomainId = d.id;
  const { own: _, ...rest } = d.plan;
  const me = requireHuman(ctx).userId;
  const local = answers.mineLocal.trim().toLowerCase();
  await setPlan(ctx, d, answers.mine ? { ...rest, own: { localPart: local, userId: me } } : rest);
  if (!answers.mine) return;
  if (d.status === 'verified') out.changes.push(...(await applyDomainPlan(ctx, d.id)));
  else out.changes.push(`Makes ${local}@${d.domain} for you once its records are in`);
}

export const emailSetupSave = defineCommand({
  name: 'email_setup.save',
  description:
    'Set up the address the business’s emails (booking confirmations, reminders, invoices, the AI teammate’s) go out from, one screen at a time. sender: a free address on mail.handsfreeos.com, made the default now, or a team address on the business’s own domain, which is added and becomes the default on its own once its DNS records check out (mail goes from the free address until then). records: whether the domain’s mail comes to the Inbox too. own: an address on the domain just for you, which only you read and booking emails never use.',
  risk: 2,
  input: EmailSetupSaveInput,
  output: EmailSetupSaveOutput,
  permission: 'channels.manage',
  scope: inWorkspace,
  emits: [
    'email_domain.planned',
    'email_address.created',
    'email_address.updated',
    'email_domain.receiving_requested',
  ],
  async handler(ctx, input) {
    const me = requireHuman(ctx).userId;
    const ws = ctx.scope.workspaceId!;
    const state = await loadEmailSetupState(ctx.tx, ws, me);
    const problems = emailSetupProblems(input.part, input.email, state);
    if (problems.length)
      throw HfosError.validation(
        problems.map((p) => ({ path: p.path, message: p.message })),
        problems[0]!.message,
      );
    const out: Saved = { changes: [], emailDomainId: null };
    if (input.part === 'sender') await saveSender(ctx, state, input.email, out);
    else if (input.part === 'records') await saveRecords(ctx, state, input.email, out);
    else await saveOwn(ctx, state, input.email, out);
    const [now] = await ctx.tx
      .select({ address: emailAddresses.address })
      .from(emailAddresses)
      .where(and(eq(emailAddresses.workspaceId, ws), eq(emailAddresses.isDefault, true)));
    return { workspaceId: ws, ...out, sender: now?.address ?? state.sender?.address ?? '' };
  },
});

/**
 * The guided setup's "Set it up" (messaging/email-guided.ts): every answer at once, checked again here. Nothing
 * about the business's email changed before this.
 *
 * - A free address: renamed and made the one customers hear from, as the older step does.
 * - The business's own website name: added when it's new, with a plan of what to make once its records check out
 *   (the address customers hear from, the other addresses, where its mail arrives). A name whose records already
 *   check out gets all of it now. Until then the free address carries the mail.
 *
 * It only adds. An address that's already set up keeps who reads it, and none is removed: those stay in Settings →
 * Email, where its own person is asked.
 */
async function applyGuided(
  ctx: CommandContext,
  state: EmailSetupState,
  answers: EmailGuidedAnswers,
  out: Saved,
) {
  const ws = ctx.scope.workspaceId!;
  const me = requireHuman(ctx).userId;
  const name = answers.name.trim();
  const freeLocal = answers.freeLocal.trim().toLowerCase();
  if (answers.with !== 'domain') {
    await dropOtherPlans(ctx, state, null);
    const address = await useFree(ctx, state, freeLocal, name, true);
    out.changes.push(`Emails go out from ${address}`);
    return;
  }
  const domain = emailGuidedDomain(answers.domain);
  const d = emailSetupDomainOf(state, { domain });
  let id = d?.id ?? null;
  if (!id) {
    const made = await executeCommandWithin(ctx, emailDomainAdd, { workspaceId: ws, domain });
    id = made.output.emailDomainId;
    out.changes.push(`Adds ${domain}, and makes its records`);
  }
  out.emailDomainId = id;
  await dropOtherPlans(ctx, state, id);
  // The team's signature goes with the plan, for the team's addresses it makes once the records are in.
  const team = emailGuidedTeamSignatureToSave(answers);
  const plan = {
    ...emailGuidedPlan(answers, state, me),
    ...(team
      ? {
          teamSignature: {
            text: cleanSignatureText(team.text),
            html: cleanSignatureHtml(team.html).html,
          },
        }
      : {}),
  };
  await setPlan(ctx, { id, domain, plan: d?.plan ?? {} }, plan);
  if (d?.status === 'verified') {
    out.changes.push(...(await applyDomainPlan(ctx, id)));
    return;
  }
  // Until the records are in, the free address carries the mail, without its random letters. A name someone else
  // has keeps the one it has: the website name's address takes over soon.
  if (!state.sender?.domain && freeLocal)
    try {
      await useFree(ctx, state, freeLocal, name, true);
    } catch (e) {
      if (
        !(e instanceof HfosError) ||
        (e.rule !== 'email_address_taken' &&
          e.rule !== 'email_local_part_reserved' &&
          e.code !== 'validation')
      )
        throw e;
    }
  const sender = emailGuidedSender(answers, state);
  if (sender) out.changes.push(`Emails go out from ${sender.address} once its records are in`);
  for (const a of plan.addresses ?? [])
    out.changes.push(`Makes ${a.localPart}@${domain} once its records are in`);
  if (plan.receive) out.changes.push(`Mail to ${domain} comes here once its records are in`);
}

/**
 * The last question, each through its own command when a box is filled; skipped or left empty, each stays as it was.
 *
 * - The team's: on the free address and the team's addresses the answers name that are there already. Those still to
 *   be made get it from the plan as they're made (applyDomainPlan).
 * - Their own: someone who doesn't work the inbox has none to save.
 */
async function saveGuidedSignature(
  ctx: CommandContext,
  state: EmailSetupState,
  answers: EmailGuidedAnswers,
  out: Saved,
) {
  const ws = ctx.scope.workspaceId!;
  const team = emailGuidedTeamSignatureToSave(answers);
  if (team) {
    const domain = answers.with === 'domain' ? emailGuidedDomain(answers.domain) : null;
    const named = domain
      ? answers.addresses
          .filter((a) => a.reader === 'team' && a.local.trim())
          .map((a) => `${a.local.trim().toLowerCase()}@${domain}`)
      : [];
    const there = await ctx.tx
      .select({
        id: emailAddresses.id,
        address: emailAddresses.address,
        owner: emailAddresses.ownerUserId,
      })
      .from(emailAddresses)
      .where(eq(emailAddresses.workspaceId, ws));
    const ids = there
      .filter((a) => !a.owner && (a.id === state.free?.id || named.includes(a.address)))
      .map((a) => a.id);
    let changed = false;
    for (const emailAddressId of ids) {
      const saved = await executeCommandWithin(ctx, emailTeamSignatureSave, {
        workspaceId: ws,
        emailAddressId,
        ...team,
      });
      changed ||= saved.output.changed;
    }
    // Still to be made, they get it from the plan.
    const later = named.some((n) => !there.some((a) => a.address === n));
    if (changed || later) out.changes.push('Saves the team’s email signature');
  }
  const signature = emailGuidedSignatureToSave(answers);
  if (!signature || !scopeCan(ctx.scope, 'inbox.use')) return;
  const saved = await executeCommandWithin(ctx, emailSignatureSave, {
    workspaceId: ws,
    ...signature,
  });
  if (saved.output.changed) out.changes.push('Saves your email signature');
}

export const emailSetupApply = defineCommand({
  name: 'email_setup.apply',
  description:
    'The guided email setup’s “Set it up”: every answer at once. with free: the free address on mail.handsfreeos.com, renamed and made the one customers hear from now. with domain: the business’s own website name, added when new, with the addresses to make there (addresses: local is the name before the @, reader is me for one only you read or team, aiReads lets the AI teammate read your own), the one customers hear from (sender, an address the team reads), the name customers see (name), and whether its mail comes to HandsFreeOS (receive). signature is your own email signature (text, html), optional on either path: saved when a box is filled and skipped is false; left out, it stays as it is. Until the name’s DNS records check out, mail goes from the free address; then everything is made on its own. It only adds: an address already set up keeps who reads it, and none is removed.',
  risk: 2,
  input: EmailSetupApplyInput,
  output: EmailSetupApplyOutput,
  permission: 'channels.manage',
  scope: inWorkspace,
  emits: [
    'email_domain.added',
    'email_domain.planned',
    'email_address.created',
    'email_address.updated',
    'email_address.ai_reads_changed',
    'email_domain.receiving_requested',
  ],
  async handler(ctx, input) {
    const me = requireHuman(ctx).userId;
    const ws = ctx.scope.workspaceId!;
    const state = await loadEmailSetupState(ctx.tx, ws, me);
    const problems = emailGuidedProblems('review', input.email, state);
    if (problems.length)
      throw HfosError.validation(
        problems.map((p) => ({ path: p.path, message: p.message })),
        problems[0]!.message,
      );
    const out: Saved = { changes: [], emailDomainId: null };
    await applyGuided(ctx, state, input.email, out);
    await saveGuidedSignature(ctx, state, input.email, out);
    const [now] = await ctx.tx
      .select({ address: emailAddresses.address })
      .from(emailAddresses)
      .where(and(eq(emailAddresses.workspaceId, ws), eq(emailAddresses.isDefault, true)));
    const [d] = out.emailDomainId
      ? await ctx.tx
          .select({
            status: emailDomains.status,
            receiving: emailDomains.receiving,
            plan: emailDomains.plan,
          })
          .from(emailDomains)
          .where(eq(emailDomains.id, out.emailDomainId))
      : [];
    return {
      workspaceId: ws,
      ...out,
      sender: now?.address ?? state.sender?.address ?? '',
      left: emailGuidedLeft(d ? { status: d.status, receiving: d.receiving, plan: {} } : null),
    };
  },
});

/** How many website names a business can look up in an hour: plenty for typing one in, and no more. */
export const EMAIL_LOOKUPS_PER_HOUR = 40;

export const emailSetupLookUp = defineCommand({
  name: 'email_setup.look_up',
  description: `Look a website name up before adding it, for the guided email setup’s first question: where its mail goes today and where its DNS records are looked after. Changes nothing about the business’s email. The answer is in email_setup.get’s state.lookup a few seconds later. Up to ${EMAIL_LOOKUPS_PER_HOUR} an hour.`,
  risk: 1,
  input: EmailSetupLookUpInput,
  output: EmailSetupLookUpOutput,
  permission: 'channels.manage',
  scope: inWorkspace,
  emits: ['email_domain.lookup_requested'],
  async handler(ctx, input) {
    const me = requireHuman(ctx).userId;
    const ws = ctx.scope.workspaceId!;
    const W = EMAIL_GUIDED_WORDS;
    const refuse = (message: string) =>
      HfosError.validation([{ path: 'domain', message }], message);
    const r = emailDomainName.safeParse(emailGuidedDomain(input.domain));
    if (!r.success) throw refuse(W.domainMissing);
    if (isConsumerMailDomain(r.data)) throw refuse(W.consumerDomain(r.data));
    if (isHandsFreeOsDomain(r.data)) throw refuse(W.ourDomain);
    const [asked] = await rows<{ n: number }>(
      ctx.tx,
      sql`select count(*)::int as n from app.events
          where workspace_id = ${ws} and event_type = 'email_domain.lookup_requested'
            and created_at > now() - interval '1 hour'`,
    );
    if ((asked?.n ?? 0) >= EMAIL_LOOKUPS_PER_HOUR)
      throw HfosError.rule(
        'email_lookup_limit',
        429,
        `That’s ${EMAIL_LOOKUPS_PER_HOUR} website names looked up in the last hour, which is the most. Carry on without it: the last step still shows what to change. Or try again in an hour.`,
      );
    await ctx.emit({
      type: 'email_domain.lookup_requested',
      entityType: 'workspace',
      entityId: ws,
      payload: { domain: r.data, by: me },
      broadcast: false,
    });
    return { domain: r.data, askedAt: new Date().toISOString() };
  },
});

export const emailSetupRecordLookup = defineCommand({
  name: 'email_setup.record_lookup',
  description:
    'Worker: what DNS said about a website name a business looked up in the guided email setup.',
  risk: 1,
  input: EmailSetupRecordLookupInput,
  output: EmailSetupRecordLookupOutput,
  permission: 'channels.manage',
  scope: inWorkspace,
  emits: [],
  actors: ['system'],
  async handler(ctx, input) {
    const ws = ctx.scope.workspaceId!;
    const found = {
      domain: input.domain,
      mailHost: input.mailHost ?? null,
      dnsHost: input.dnsHost ?? null,
      mxRecords: input.mxRecords ?? null,
      lookedAt: new Date(),
    };
    await ctx.tx
      .insert(emailDomainLookups)
      .values({ workspaceId: ws, ...found })
      .onConflictDoUpdate({ target: emailDomainLookups.workspaceId, set: found });
    return { domain: input.domain };
  },
});

export const emailDomainSendSteps = defineCommand({
  name: 'email_domain.send_steps',
  description: `Email the DNS records for one of the business’s domains, with the steps for where it’s managed, to you or to whoever looks after the domain. Up to ${EMAIL_STEPS_PER_DAY} a day.`,
  risk: 2,
  input: EmailDomainSendStepsInput,
  output: EmailDomainSendStepsOutput,
  permission: 'channels.manage',
  scope: inWorkspace,
  emits: ['email_domain.steps_requested'],
  async handler(ctx, input) {
    const me = requireHuman(ctx).userId;
    const ws = ctx.scope.workspaceId!;
    const [d] = await ctx.tx
      .select({
        id: emailDomains.id,
        domain: emailDomains.domain,
        dkimHost: emailDomains.dkimHost,
      })
      .from(emailDomains)
      .where(and(eq(emailDomains.id, input.emailDomainId), eq(emailDomains.workspaceId, ws)));
    if (!d)
      throw HfosError.notFound(
        'That domain isn’t there anymore. It may have been removed. Refresh and try again.',
      );
    if (!d.dkimHost)
      throw HfosError.rule(
        'email_steps_not_ready',
        409,
        `The records for ${d.domain} are still being made. Try again in a minute.`,
      );
    const [asked] = await rows<{ n: number }>(
      ctx.tx,
      sql`select count(*)::int as n from app.events
          where workspace_id = ${ws} and event_type = 'email_domain.steps_requested'
            and created_at > now() - interval '1 day'`,
    );
    if ((asked?.n ?? 0) >= EMAIL_STEPS_PER_DAY)
      throw HfosError.rule(
        'email_steps_limit',
        429,
        `The steps for your domains went out ${EMAIL_STEPS_PER_DAY} times today, which is the most a day. Copy the records from this screen instead, or try again tomorrow.`,
      );
    await ctx.emit({
      type: 'email_domain.steps_requested',
      entityType: 'email_domain',
      entityId: d.id,
      payload: { domain: d.domain, to: input.to, by: me },
    });
    return { emailDomainId: d.id, to: input.to };
  },
});
